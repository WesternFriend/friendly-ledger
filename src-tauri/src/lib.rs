use tauri_plugin_sql::{Migration, MigrationKind};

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
        .invoke_handler(tauri::generate_handler![database_url])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
