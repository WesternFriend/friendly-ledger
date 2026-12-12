mod export;

use std::sync::LazyLock;

use serde_json::Value;
use tauri::Manager;
use tauri_plugin_sql::{DbInstances, DbPool, Migration, MigrationKind};

mod migrate;

// Debug builds use their own database file, so `npm run db:reset` can never touch a real
// database (docs/decisions/D20.md). Each checkout or worktree gets its own file, named after
// its folder, so two branches with different migrations never share one (D75). This is the
// only place the file name is decided: the web side asks for it with the `database_url`
// command. `scripts/db-reset.js` works out the same name.
static DATABASE_URL: LazyLock<String> = LazyLock::new(|| {
    #[cfg(debug_assertions)]
    {
        format!("sqlite:{}", dev_file_name(env!("CARGO_MANIFEST_DIR")))
    }
    #[cfg(not(debug_assertions))]
    {
        "sqlite:friendly-ledger.db".to_string()
    }
});

/// `friendly-ledger-dev-<folder>.db`, the folder being the checkout that holds `src-tauri`.
/// Characters other than letters, digits, `-` and `_` become `-`.
#[cfg(any(debug_assertions, test))]
fn dev_file_name(manifest_dir: &str) -> String {
    let folder = std::path::Path::new(manifest_dir)
        .parent()
        .and_then(|path| path.file_name())
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();
    let folder: String = folder
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '-'
            }
        })
        .collect();
    format!("friendly-ledger-dev-{folder}.db")
}

#[tauri::command]
fn database_url() -> String {
    DATABASE_URL.clone()
}

/// The migrations, held until the web side asks for them to be applied.
struct Migrations(sqlx::migrate::Migrator);

/// Applies the pending migrations, after copying the database to `backups/` when it already
/// holds records (decision D64). Returns true when the database was new (no migration applied
/// before), so a debug build can fill it with fake data (D75). The web side calls this right after `Database.load`, which
/// opens the file but no longer migrates it. Calling it again does nothing once nothing is
/// pending.
#[tauri::command]
async fn migrate_database(
    app: tauri::AppHandle,
    instances: tauri::State<'_, DbInstances>,
    migrations: tauri::State<'_, Migrations>,
) -> Result<bool, migrate::MigrateError> {
    let instances = instances.0.read().await;
    let Some(DbPool::Sqlite(pool)) = instances.get(DATABASE_URL.as_str()) else {
        return Err(migrate::MigrateError::Open(
            "The database is not open.".into(),
        ));
    };
    // The SQL plugin keeps the file in the app's config folder (its `path_mapper`).
    let folder = app
        .path()
        .app_config_dir()
        .map_err(|error| migrate::MigrateError::Open(error.to_string()))?;
    let file = DATABASE_URL.trim_start_matches("sqlite:");
    let stamp = chrono::Local::now().format("%Y-%m-%d-%H%M%S").to_string();
    migrate::migrate_with_backup(pool, &folder.join(file), &migrations.0, &stamp)
        .await
        .map(|outcome| outcome.created)
}

#[derive(serde::Deserialize)]
struct Statement {
    sql: String,
    #[serde(default)]
    params: Vec<Value>,
}

/// Runs the statements in one database transaction: all of them are saved, or none.
/// The SQL plugin's own `execute` uses a connection pool, so a BEGIN and a COMMIT sent as
/// separate calls can land on different connections. An import must never be half saved.
/// Errors are returned as text for the developer; the screen shows its own plain message.
#[tauri::command]
async fn run_transaction(
    instances: tauri::State<'_, DbInstances>,
    statements: Vec<Statement>,
) -> Result<(), String> {
    let instances = instances.0.read().await;
    let Some(DbPool::Sqlite(pool)) = instances.get(DATABASE_URL.as_str()) else {
        return Err("The database is not open.".into());
    };
    run_statements(pool, statements).await
}

async fn run_statements(pool: &sqlx::SqlitePool, statements: Vec<Statement>) -> Result<(), String> {
    let mut transaction = pool.begin().await.map_err(|error| error.to_string())?;
    for statement in statements {
        let mut query = sqlx::query(sqlx::AssertSqlSafe(statement.sql));
        for param in statement.params {
            query = match param {
                Value::Null => query.bind(None::<String>),
                Value::Bool(value) => query.bind(value),
                Value::Number(number) => match number.as_i64() {
                    Some(value) => query.bind(value),
                    None => query.bind(number.as_f64().unwrap_or_default()),
                },
                Value::String(value) => query.bind(value),
                other => query.bind(other.to_string()),
            };
        }
        query
            .execute(&mut *transaction)
            .await
            .map_err(|error| error.to_string())?;
    }
    // Dropping the transaction without a commit rolls it back.
    transaction
        .commit()
        .await
        .map_err(|error| error.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Append only. See src-tauri/migrations/README.md for the rules.
    // src/lib/db/migrations.test.ts checks that every file in the folder is listed here.
    let migrations = vec![
        Migration {
            version: 1,
            description: "init",
            sql: include_str!("../migrations/0001_init.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "schema",
            sql: include_str!("../migrations/0002_schema.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 3,
            description: "seed_western_friend",
            sql: include_str!("../migrations/0003_seed_western_friend.sql"),
            kind: MigrationKind::Up,
        },
    ];

    // The migrations are not given to the SQL plugin: it would apply them inside
    // `Database.load`, before the database could be copied. `migrate_database` applies them.
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .manage(Migrations(migrate::migrator(migrations)))
        .invoke_handler(tauri::generate_handler![
            database_url,
            migrate_database,
            run_transaction,
            export::save_export
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn statement(sql: &str, params: Vec<Value>) -> Statement {
        Statement {
            sql: sql.into(),
            params,
        }
    }

    #[test]
    fn each_checkout_gets_its_own_dev_database() {
        assert_eq!(
            dev_file_name("/code/friendly-ledger/src-tauri"),
            "friendly-ledger-dev-friendly-ledger.db"
        );
        assert_eq!(
            dev_file_name("/code/friendly-ledger/.claude/worktrees/donors list/src-tauri"),
            "friendly-ledger-dev-donors-list.db"
        );
    }

    async fn pool() -> sqlx::SqlitePool {
        // One connection, so every statement sees the same in-memory database.
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::query(
            "CREATE TABLE payments (id INTEGER PRIMARY KEY, name TEXT, cents INTEGER NOT NULL)",
        )
        .execute(&pool)
        .await
        .unwrap();
        pool
    }

    async fn rows(pool: &sqlx::SqlitePool) -> Vec<(i64, Option<String>, i64)> {
        sqlx::query_as("SELECT id, name, cents FROM payments ORDER BY id")
            .fetch_all(pool)
            .await
            .unwrap()
    }

    #[tokio::test]
    async fn saves_every_statement_with_its_values() {
        let pool = pool().await;
        let insert = "INSERT INTO payments (id, name, cents) VALUES (?, ?, ?)";
        run_statements(
            &pool,
            vec![
                statement(insert, vec![json!(1), json!("Alex Sample"), json!(9000)]),
                statement(insert, vec![json!(2), Value::Null, json!(-228)]),
            ],
        )
        .await
        .unwrap();
        assert_eq!(
            rows(&pool).await,
            vec![(1, Some("Alex Sample".into()), 9000), (2, None, -228)]
        );
    }

    #[tokio::test]
    async fn saves_nothing_when_one_statement_fails() {
        let pool = pool().await;
        let insert = "INSERT INTO payments (id, name, cents) VALUES (?, ?, ?)";
        let result = run_statements(
            &pool,
            vec![
                statement(insert, vec![json!(1), json!("Alex Sample"), json!(9000)]),
                // The same ID again breaks the primary key.
                statement(insert, vec![json!(1), json!("Devon Sample"), json!(4500)]),
            ],
        )
        .await;
        assert!(result.is_err());
        assert_eq!(rows(&pool).await, vec![]);
    }
}
