mod export;

use serde_json::Value;
use tauri::Manager;
use tauri_plugin_sql::{DbInstances, DbPool, Migration, MigrationKind};

mod migrate;

// Debug builds use their own database file, so `npm run db:reset` can never touch a real
// database (docs/decisions.md, D20). This is the only place the file name is decided:
// the web side asks for it with the `database_url` command.
const DATABASE_URL: &str = if cfg!(debug_assertions) {
    "sqlite:friendly-ledger-dev.db"
} else {
    "sqlite:friendly-ledger.db"
};

#[tauri::command]
fn database_url() -> &'static str {
    DATABASE_URL
}

/// The migrations, held until the web side asks for them to be applied.
struct Migrations(sqlx::migrate::Migrator);

/// Applies the pending migrations, after copying the database to `backups/` when it already
/// holds records (decision D64). The web side calls this right after `Database.load`, which
/// opens the file but no longer migrates it. Calling it again does nothing once nothing is
/// pending.
#[tauri::command]
async fn migrate_database(
    app: tauri::AppHandle,
    instances: tauri::State<'_, DbInstances>,
    migrations: tauri::State<'_, Migrations>,
) -> Result<(), migrate::MigrateError> {
    let instances = instances.0.read().await;
    let Some(DbPool::Sqlite(pool)) = instances.get(DATABASE_URL) else {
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
        .map(|_| ())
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
    let Some(DbPool::Sqlite(pool)) = instances.get(DATABASE_URL) else {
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
