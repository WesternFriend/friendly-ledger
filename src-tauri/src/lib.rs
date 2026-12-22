mod backup;
mod export;

use std::path::PathBuf;
use std::sync::{LazyLock, Mutex};

use serde_json::Value;

use tauri::Manager;
use tauri_plugin_dialog::DialogExt;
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

/// The name of the checkout's folder, the one that holds `src-tauri`.
#[cfg(any(debug_assertions, test))]
fn checkout_folder(manifest_dir: &str) -> String {
    std::path::Path::new(manifest_dir)
        .parent()
        .and_then(|path| path.file_name())
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default()
}

/// `friendly-ledger-dev-<folder>.db`, the folder being the checkout that holds `src-tauri`.
/// Characters other than letters, digits, `-` and `_` become `-`.
#[cfg(any(debug_assertions, test))]
fn dev_file_name(manifest_dir: &str) -> String {
    let folder: String = checkout_folder(manifest_dir)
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

/// The window title of a debug build: the checkout's folder and its dev port (D81), so a
/// person running several worktrees can tell the windows apart (issue #52).
#[cfg(any(debug_assertions, test))]
fn dev_window_title(title: &str, manifest_dir: &str, dev_port: Option<u16>) -> String {
    let folder = checkout_folder(manifest_dir);
    match dev_port {
        Some(port) => format!("{title} · {folder} · :{port}"),
        None => format!("{title} · {folder}"),
    }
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
    let database = database_path(&app).map_err(migrate::MigrateError::Open)?;
    migrate::migrate_with_backup(pool, &database, &migrations.0, &stamp())
        .await
        .map(|outcome| outcome.created)
}

/// The database file. The SQL plugin keeps it in the app's config folder (its `path_mapper`).
fn database_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let folder = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?;
    Ok(folder.join(DATABASE_URL.trim_start_matches("sqlite:")))
}

/// The local date and time that names a copy: `2026-12-11-160500`.
fn stamp() -> String {
    chrono::Local::now().format("%Y-%m-%d-%H%M%S").to_string()
}

/// The open database, or an error for the developer.
async fn open_pool(instances: &DbInstances) -> Result<sqlx::SqlitePool, String> {
    match instances.0.read().await.get(DATABASE_URL.as_str()) {
        Some(DbPool::Sqlite(pool)) => Ok(pool.clone()),
        _ => Err("The database is not open.".into()),
    }
}

/// Copies the database to the folders chosen in Settings (D74). Called before each import.
/// A failed copy is remembered for Home and does not stop the import.
#[tauri::command]
async fn back_up_now(
    app: tauri::AppHandle,
    instances: tauri::State<'_, DbInstances>,
) -> Result<(), String> {
    let pool = open_pool(&instances).await?;
    backup::back_up_now(&pool, &database_path(&app)?, &stamp()).await
}

/// The chosen folders, with their newest copy, for Settings and Home.
#[tauri::command]
async fn backup_status(
    app: tauri::AppHandle,
    instances: tauri::State<'_, DbInstances>,
) -> Result<Vec<backup::FolderStatus>, String> {
    let pool = open_pool(&instances).await?;
    backup::status(&pool, &database_path(&app)?).await
}

/// Shows the Mac's folder dialog and saves the folder as backup folder 1 or 2. Returns false
/// when the editor cancels. Rust shows the dialog, so the web side never names a path (D67).
#[tauri::command]
async fn choose_backup_folder(
    app: tauri::AppHandle,
    instances: tauri::State<'_, DbInstances>,
    slot: usize,
) -> Result<bool, String> {
    let key = slot_key(slot)?;
    let Some(chosen) = app.dialog().file().blocking_pick_folder() else {
        return Ok(false);
    };
    let path = chosen.into_path().map_err(|error| error.to_string())?;
    let pool = open_pool(&instances).await?;
    backup::set_folder(&pool, key, &path.to_string_lossy())
        .await
        .map_err(|error| error.to_string())?;
    Ok(true)
}

#[tauri::command]
async fn remove_backup_folder(
    instances: tauri::State<'_, DbInstances>,
    slot: usize,
) -> Result<(), String> {
    let pool = open_pool(&instances).await?;
    backup::remove_folder(&pool, slot_key(slot)?)
        .await
        .map_err(|error| error.to_string())
}

fn slot_key(slot: usize) -> Result<&'static str, String> {
    slot.checked_sub(1)
        .and_then(|index| backup::FOLDER_KEYS.get(index).copied())
        .ok_or_else(|| format!("There is no backup folder {slot}."))
}

/// The backup the editor picked for a restore, held here so the web side never names a path.
struct ChosenBackup(Mutex<Option<PathBuf>>);

/// Shows the Mac's file dialog in backup folder 1. Returns the time the picked file was
/// saved (`2026-12-11-160500`), or None when the editor cancels.
#[tauri::command]
async fn choose_backup(
    app: tauri::AppHandle,
    instances: tauri::State<'_, DbInstances>,
    chosen: tauri::State<'_, ChosenBackup>,
) -> Result<Option<String>, String> {
    let mut dialog = app
        .dialog()
        .file()
        .add_filter("Friendly Ledger backup", &["db"]);
    let pool = open_pool(&instances).await?;
    if let Some(folder) = backup::status(&pool, &database_path(&app)?)
        .await?
        .into_iter()
        .find(|folder| folder.slot == 1 && folder.found)
    {
        dialog = dialog.set_directory(folder.path);
    }
    let Some(picked) = dialog.blocking_pick_file() else {
        return Ok(None);
    };
    let path = picked.into_path().map_err(|error| error.to_string())?;
    let saved = backup::modified_stamp(&path).map_err(|error| error.to_string())?;
    *chosen.0.lock().map_err(|error| error.to_string())? = Some(path);
    Ok(Some(saved))
}

/// Restores the backup picked with `choose_backup`. On success the database is closed, and
/// the web side reloads the window, which opens and migrates it as at any start.
#[tauri::command]
async fn restore_backup(
    app: tauri::AppHandle,
    instances: tauri::State<'_, DbInstances>,
    chosen: tauri::State<'_, ChosenBackup>,
    migrations: tauri::State<'_, Migrations>,
) -> Result<(), backup::RestoreError> {
    let other = backup::RestoreError::Other;
    let path = chosen
        .0
        .lock()
        .map_err(|error| other(error.to_string()))?
        .take()
        .ok_or_else(|| other("No backup is chosen.".into()))?;
    let latest = migrations
        .0
        .iter()
        .map(|migration| migration.version)
        .max()
        .unwrap_or(0);
    let database = database_path(&app).map_err(other)?;
    let mut instances = instances.0.write().await;
    let Some(DbPool::Sqlite(pool)) = instances.get(DATABASE_URL.as_str()) else {
        return Err(other("The database is not open.".into()));
    };
    let pool = pool.clone();
    let result = backup::restore(&pool, &database, &path, latest, &stamp()).await;
    if pool.is_closed() {
        // `Database.load` opens it again after the reload.
        instances.remove(DATABASE_URL.as_str());
    }
    result.map(|_| ())
}

/// The copy made when the app closes (D74). A plugin, registered before the SQL plugin, so its
/// `Exit` handler runs while the database is still open: the SQL plugin closes it on `Exit`.
/// `Exit` comes both when the window is closed and on Cmd+Q, which sends no `ExitRequested`.
/// Errors are remembered for Home by `back_up_now`.
fn backup_on_close() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::new("backup-on-close")
        .on_event(|app, event| {
            if let tauri::RunEvent::Exit = event {
                tauri::async_runtime::block_on(async {
                    let Some(instances) = app.try_state::<DbInstances>() else {
                        return;
                    };
                    let (Ok(pool), Ok(database)) =
                        (open_pool(&instances).await, database_path(app))
                    else {
                        return;
                    };
                    let _ = backup::back_up_now(&pool, &database, &stamp()).await;
                });
            }
        })
        .build()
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
        Migration {
            version: 4,
            description: "subscriber_number",
            sql: include_str!("../migrations/0004_subscriber_number.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 5,
            description: "payment_plan",
            sql: include_str!("../migrations/0005_payment_plan.sql"),
            kind: MigrationKind::Up,
        },
    ];

    // The migrations are not given to the SQL plugin: it would apply them inside
    // `Database.load`, before the database could be copied. `migrate_database` applies them.
    tauri::Builder::default()
        .setup(|app| {
            // A database from a test build is set aside before the SQL plugin opens it (D82).
            // If that fails, the app goes on, and opening the database reports the problem.
            if let Ok(database) = database_path(app.handle()) {
                let migrations = app.state::<Migrations>();
                let _ = tauri::async_runtime::block_on(migrate::set_aside_test_build(
                    &database,
                    &migrations.0,
                    &stamp(),
                ));
            }
            // Release builds keep the plain title.
            #[cfg(debug_assertions)]
            {
                // Only `tauri dev` loads the window from the dev server. A debug app bundle
                // (`tauri build --debug`) serves its own files, so it has no port to show.
                let port = if tauri::is_dev() {
                    app.config()
                        .build
                        .dev_url
                        .as_ref()
                        .and_then(|url| url.port())
                } else {
                    None
                };
                for window in app.webview_windows().values() {
                    let title =
                        dev_window_title(&window.title()?, env!("CARGO_MANIFEST_DIR"), port);
                    window.set_title(&title)?;
                }
            }
            Ok(())
        })
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        // In-app updates, always after the editor says yes (D77). The check and the download
        // run here in Rust, so the window's network rules do not change.
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(backup_on_close())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .manage(Migrations(migrate::migrator(migrations)))
        .manage(ChosenBackup(Mutex::new(None)))
        .invoke_handler(tauri::generate_handler![
            database_url,
            migrate_database,
            run_transaction,
            export::save_export,
            back_up_now,
            backup_status,
            choose_backup_folder,
            remove_backup_folder,
            choose_backup,
            restore_backup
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

    #[test]
    fn a_dev_window_names_its_checkout_and_port() {
        assert_eq!(
            dev_window_title(
                "Friendly Ledger",
                "/code/import-copy-18/src-tauri",
                Some(1423)
            ),
            "Friendly Ledger · import-copy-18 · :1423"
        );
        assert_eq!(
            dev_window_title("Friendly Ledger", "/code/friendly-ledger/src-tauri", None),
            "Friendly Ledger · friendly-ledger"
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
