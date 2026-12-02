use serde_json::Value;
use tauri_plugin_sql::{DbInstances, DbPool, Migration, MigrationKind};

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
    transaction.commit().await.map_err(|error| error.to_string())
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

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations(DATABASE_URL, migrations)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![database_url, run_transaction])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
