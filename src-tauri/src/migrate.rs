//! Applies the migrations, after copying the database when one is pending (decision D64).
//! The SQL plugin would apply them inside `Database.load` with no chance to copy the file
//! first, so the app applies them here instead, with the same sqlx migrator and table.

use std::path::{Path, PathBuf};

use sqlx::migrate::{Migration as SqlxMigration, MigrationType, Migrator};
use sqlx::{SqlSafeStr, SqlitePool};
use tauri_plugin_sql::Migration;

/// What went wrong, for the web side, which writes the sentence the editor reads.
#[derive(Debug, serde::Serialize, PartialEq)]
#[serde(tag = "kind", content = "detail", rename_all = "snake_case")]
pub enum MigrateError {
    /// The database could not be read, so nothing was copied or migrated.
    Open(String),
    /// The copy could not be made, so no migration ran.
    Backup(String),
    /// The copy was made (or none was needed), but a migration failed.
    Migration(String),
}

/// What happened, for the tests.
#[derive(Debug, PartialEq)]
pub struct Outcome {
    /// The copy made before migrating, if one was needed.
    pub backup: Option<PathBuf>,
    /// True when no migration had been applied before: the database is new.
    pub created: bool,
}

pub fn migrator(migrations: Vec<Migration>) -> Migrator {
    Migrator::with_migrations(
        migrations
            .into_iter()
            .map(|migration| {
                // Same type, description and SQL as the plugin used, so the checksums and the
                // rows in _sqlx_migrations of databases it migrated stay valid.
                SqlxMigration::new(
                    migration.version,
                    migration.description.into(),
                    MigrationType::from(migration.kind),
                    migration.sql.into_sql_str(),
                    false,
                )
            })
            .collect(),
    )
}

/// The versions already applied, highest last. Empty for a new database.
async fn applied_versions(pool: &SqlitePool) -> Result<Vec<i64>, sqlx::Error> {
    let table: Option<String> = sqlx::query_scalar(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = '_sqlx_migrations'",
    )
    .fetch_optional(pool)
    .await?;
    if table.is_none() {
        return Ok(Vec::new());
    }
    sqlx::query_scalar("SELECT version FROM _sqlx_migrations WHERE success ORDER BY version")
        .fetch_all(pool)
        .await
}

/// `backups/friendly-ledger-2026-12-11-143005-schema-3.db`, beside the database file.
pub fn backup_path(database: &Path, stamp: &str, schema: i64) -> PathBuf {
    let folder = database
        .parent()
        .unwrap_or_else(|| Path::new("."))
        .join("backups");
    let stem = database
        .file_stem()
        .and_then(|stem| stem.to_str())
        .unwrap_or("database");
    folder.join(format!("{stem}-{stamp}-schema-{schema}.db"))
}

/// A copy already made of this database at this schema version, if there is one. A migration
/// that fails stays pending, so without this every start would write another full copy. The
/// database cannot change between those starts, because the app does not open it after a failed
/// migration, so the first copy still holds everything.
fn existing_copy(database: &Path, schema: i64) -> Option<PathBuf> {
    let folder = backup_path(database, "", schema).parent()?.to_path_buf();
    let stem = database.file_stem()?.to_str()?;
    let prefix = format!("{stem}-");
    let suffix = format!("-schema-{schema}.db");
    std::fs::read_dir(folder)
        .ok()?
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .find(|path| {
            path.file_name()
                .and_then(|name| name.to_str())
                .is_some_and(|name| name.starts_with(&prefix) && name.ends_with(&suffix))
        })
}

/// Copies the database with SQLite's `VACUUM INTO`: one consistent file, written inside a read
/// transaction, so recent changes still in the WAL file are included.
pub(crate) async fn back_up(pool: &SqlitePool, target: &Path) -> Result<(), String> {
    let folder = target.parent().ok_or("The backup has no folder.")?;
    std::fs::create_dir_all(folder).map_err(|error| error.to_string())?;
    if target.exists() {
        return Err(format!("{} already exists.", target.display()));
    }
    let target_text = target
        .to_str()
        .ok_or("The backup path is not valid text.")?;
    if let Err(error) = sqlx::query("VACUUM INTO ?")
        .bind(target_text)
        .execute(pool)
        .await
    {
        // A half-written file must not pass for a backup.
        let _ = std::fs::remove_file(target);
        return Err(error.to_string());
    }
    Ok(())
}

/// True when the database holds an applied migration whose SQL has changed since. Migrations never
/// change after the first release tag (D56), so only a database made by an earlier test build,
/// such as `v0.1.0-rc.1`, does this. The migrator would refuse it.
async fn has_edited_migration(pool: &SqlitePool, migrator: &Migrator) -> Result<bool, sqlx::Error> {
    if applied_versions(pool).await?.is_empty() {
        return Ok(false);
    }
    let applied: Vec<(i64, Vec<u8>)> =
        sqlx::query_as("SELECT version, checksum FROM _sqlx_migrations WHERE success")
            .fetch_all(pool)
            .await?;
    Ok(applied.iter().any(|(version, checksum)| {
        migrator
            .iter()
            .find(|migration| migration.version == *version)
            .is_some_and(|migration| migration.checksum.as_ref() != checksum.as_slice())
    }))
}

/// Sets aside a database made by a test build (D82), so the app starts with a new one instead of
/// refusing to open. The database is copied to `backups/` as
/// `friendly-ledger-2026-12-11-143005-test-build.db`, then the file and its `-wal` and `-shm`
/// files are removed. Any other database, or none, is left as it is. Run before the SQL plugin
/// opens the file. Returns the copy, if one was made.
pub async fn set_aside_test_build(
    database: &Path,
    migrator: &Migrator,
    stamp: &str,
) -> Result<Option<PathBuf>, String> {
    if !database.exists() {
        return Ok(None);
    }
    let pool = sqlx::sqlite::SqlitePoolOptions::new()
        .max_connections(1)
        .connect_with(sqlx::sqlite::SqliteConnectOptions::new().filename(database))
        .await
        .map_err(|error| error.to_string())?;
    let edited = has_edited_migration(&pool, migrator).await;
    let copy = match edited {
        Ok(true) => {
            let stem = database
                .file_stem()
                .and_then(|stem| stem.to_str())
                .unwrap_or("database");
            let target = backup_path(database, "", 0)
                .with_file_name(format!("{stem}-{stamp}-test-build.db"));
            back_up(&pool, &target).await.map(|()| Some(target))
        }
        Ok(false) => Ok(None),
        Err(error) => Err(error.to_string()),
    };
    pool.close().await;
    let copy = copy?;
    if copy.is_some() {
        for suffix in ["", "-wal", "-shm"] {
            let mut file = database.as_os_str().to_owned();
            file.push(suffix);
            match std::fs::remove_file(&file) {
                Err(error) if error.kind() != std::io::ErrorKind::NotFound => {
                    return Err(error.to_string());
                }
                _ => {}
            }
        }
    }
    Ok(copy)
}

/// Applies the pending migrations. When the database already holds applied migrations and one
/// is pending, it is copied to `backups/` first, and if the copy fails nothing is migrated.
/// A new database has nothing to protect, so it is not copied. When `backups/` already holds a
/// copy at the same schema version, it is not copied again. `stamp` names the copy.
pub async fn migrate_with_backup(
    pool: &SqlitePool,
    database: &Path,
    migrator: &Migrator,
    stamp: &str,
) -> Result<Outcome, MigrateError> {
    let applied = applied_versions(pool)
        .await
        .map_err(|error| MigrateError::Open(error.to_string()))?;
    let pending = migrator
        .iter()
        .filter(|migration| !migration.migration_type.is_down_migration())
        .any(|migration| !applied.contains(&migration.version));

    let mut backup = None;
    if pending && let Some(&schema) = applied.last() {
        backup = match existing_copy(database, schema) {
            Some(copy) => Some(copy),
            None => {
                let target = backup_path(database, stamp, schema);
                back_up(pool, &target).await.map_err(MigrateError::Backup)?;
                Some(target)
            }
        };
    }

    // Run even when nothing is pending: the migrator also checks that no applied migration was
    // edited since (its checksum), as the SQL plugin did.
    migrator
        .run(pool)
        .await
        .map_err(|error| MigrateError::Migration(error.to_string()))?;
    Ok(Outcome {
        backup,
        created: applied.is_empty(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};
    use tauri_plugin_sql::MigrationKind;

    const STAMP: &str = "2026-12-11-143005";

    fn migration(version: i64, sql: &'static str) -> Migration {
        Migration {
            version,
            description: "test",
            sql,
            kind: MigrationKind::Up,
        }
    }

    fn first() -> Vec<Migration> {
        vec![migration(
            1,
            "CREATE TABLE donors (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
             INSERT INTO donors (name) VALUES ('Alex Sample');",
        )]
    }

    fn first_two() -> Vec<Migration> {
        let mut migrations = first();
        migrations.push(migration(2, "ALTER TABLE donors ADD COLUMN city TEXT;"));
        migrations
    }

    /// A new, empty folder for one test's database file.
    fn folder(name: &str) -> PathBuf {
        let folder = std::env::temp_dir().join(format!(
            "friendly-ledger-migrate-{name}-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&folder);
        std::fs::create_dir_all(&folder).unwrap();
        folder
    }

    async fn open(database: &Path) -> SqlitePool {
        SqlitePoolOptions::new()
            .connect_with(
                SqliteConnectOptions::new()
                    .filename(database)
                    .create_if_missing(true),
            )
            .await
            .unwrap()
    }

    async fn versions(pool: &SqlitePool) -> Vec<i64> {
        applied_versions(pool).await.unwrap()
    }

    fn backups(database: &Path) -> Vec<String> {
        let Ok(entries) = std::fs::read_dir(database.parent().unwrap().join("backups")) else {
            return Vec::new();
        };
        let mut names: Vec<String> = entries
            .map(|entry| entry.unwrap().file_name().into_string().unwrap())
            .collect();
        names.sort();
        names
    }

    #[tokio::test]
    async fn a_pending_migration_makes_a_copy_of_the_old_database() {
        let database = folder("pending").join("friendly-ledger-dev.db");
        let pool = open(&database).await;
        migrate_with_backup(&pool, &database, &migrator(first()), "2026-12-10-090000")
            .await
            .unwrap();

        let outcome = migrate_with_backup(&pool, &database, &migrator(first_two()), STAMP)
            .await
            .unwrap();

        let expected = database
            .parent()
            .unwrap()
            .join("backups/friendly-ledger-dev-2026-12-11-143005-schema-1.db");
        assert_eq!(outcome.backup, Some(expected.clone()));
        assert_eq!(versions(&pool).await, vec![1, 2]);
        // The copy holds the old schema and its rows.
        let copy = open(&expected).await;
        assert_eq!(versions(&copy).await, vec![1]);
        let names: Vec<String> = sqlx::query_scalar("SELECT name FROM donors")
            .fetch_all(&copy)
            .await
            .unwrap();
        assert_eq!(names, vec!["Alex Sample"]);
        let columns: Vec<String> =
            sqlx::query_scalar("SELECT name FROM pragma_table_info('donors')")
                .fetch_all(&copy)
                .await
                .unwrap();
        assert_eq!(columns, vec!["id", "name"]);
    }

    #[tokio::test]
    async fn no_pending_migration_makes_no_copy() {
        let database = folder("none-pending").join("friendly-ledger-dev.db");
        let pool = open(&database).await;
        migrate_with_backup(&pool, &database, &migrator(first_two()), STAMP)
            .await
            .unwrap();

        let outcome = migrate_with_backup(&pool, &database, &migrator(first_two()), STAMP)
            .await
            .unwrap();

        assert_eq!(outcome.backup, None);
        assert!(!outcome.created);
        assert_eq!(backups(&database), Vec::<String>::new());
        assert_eq!(versions(&pool).await, vec![1, 2]);
    }

    #[tokio::test]
    async fn a_new_database_is_migrated_without_a_copy() {
        let database = folder("new").join("friendly-ledger-dev.db");
        let pool = open(&database).await;

        let outcome = migrate_with_backup(&pool, &database, &migrator(first_two()), STAMP)
            .await
            .unwrap();

        assert_eq!(outcome.backup, None);
        assert!(outcome.created);
        assert_eq!(backups(&database), Vec::<String>::new());
        assert_eq!(versions(&pool).await, vec![1, 2]);
    }

    #[tokio::test]
    async fn a_failed_copy_stops_the_migration() {
        let database = folder("failed-copy").join("friendly-ledger-dev.db");
        let pool = open(&database).await;
        migrate_with_backup(&pool, &database, &migrator(first()), STAMP)
            .await
            .unwrap();
        // A file where the backups folder should be, so the folder cannot be made.
        std::fs::write(database.parent().unwrap().join("backups"), "not a folder").unwrap();

        let result = migrate_with_backup(&pool, &database, &migrator(first_two()), STAMP).await;

        assert!(matches!(result, Err(MigrateError::Backup(_))), "{result:?}");
        assert_eq!(versions(&pool).await, vec![1]);
    }

    #[tokio::test]
    async fn a_copy_at_the_same_schema_is_not_made_again() {
        let database = folder("existing-copy").join("friendly-ledger-dev.db");
        let pool = open(&database).await;
        migrate_with_backup(&pool, &database, &migrator(first()), STAMP)
            .await
            .unwrap();
        let earlier = backup_path(&database, "2026-12-10-090000", 1);
        std::fs::create_dir_all(earlier.parent().unwrap()).unwrap();
        std::fs::write(&earlier, "an earlier copy").unwrap();
        // A copy at another schema version, or of another database, does not count.
        std::fs::write(backup_path(&database, STAMP, 11), "schema 11").unwrap();
        std::fs::write(
            earlier.with_file_name("friendly-ledger-2026-12-10-090000-schema-1.db"),
            "the release database",
        )
        .unwrap();

        let outcome = migrate_with_backup(&pool, &database, &migrator(first_two()), STAMP)
            .await
            .unwrap();

        assert_eq!(outcome.backup, Some(earlier.clone()));
        assert_eq!(backups(&database).len(), 3);
        assert_eq!(
            std::fs::read_to_string(&earlier).unwrap(),
            "an earlier copy"
        );
        assert_eq!(versions(&pool).await, vec![1, 2]);
    }

    #[tokio::test]
    async fn a_failing_migration_makes_one_copy_however_often_the_app_starts() {
        let database = folder("failing").join("friendly-ledger-dev.db");
        let pool = open(&database).await;
        migrate_with_backup(&pool, &database, &migrator(first()), STAMP)
            .await
            .unwrap();
        let broken = || {
            let mut migrations = first();
            migrations.push(migration(
                2,
                "ALTER TABLE no_such_table ADD COLUMN city TEXT;",
            ));
            migrator(migrations)
        };

        for stamp in [
            "2026-12-11-090000",
            "2026-12-11-090100",
            "2026-12-12-080000",
        ] {
            let result = migrate_with_backup(&pool, &database, &broken(), stamp).await;
            assert!(
                matches!(result, Err(MigrateError::Migration(_))),
                "{result:?}"
            );
        }

        assert_eq!(
            backups(&database),
            vec!["friendly-ledger-dev-2026-12-11-090000-schema-1.db"]
        );
        assert_eq!(versions(&pool).await, vec![1]);
    }

    #[tokio::test]
    async fn an_edited_migration_is_refused_without_a_copy() {
        let database = folder("edited").join("friendly-ledger-dev.db");
        let pool = open(&database).await;
        migrate_with_backup(&pool, &database, &migrator(first()), STAMP)
            .await
            .unwrap();
        let edited = vec![migration(
            1,
            "CREATE TABLE donors (id INTEGER PRIMARY KEY, name TEXT);",
        )];

        let result = migrate_with_backup(&pool, &database, &migrator(edited), STAMP).await;

        assert!(
            matches!(result, Err(MigrateError::Migration(_))),
            "{result:?}"
        );
        assert_eq!(backups(&database), Vec::<String>::new());
    }

    #[tokio::test]
    async fn a_test_build_database_is_copied_and_removed() {
        let database = folder("test-build").join("friendly-ledger-dev.db");
        let pool = open(&database).await;
        migrate_with_backup(&pool, &database, &migrator(first()), STAMP)
            .await
            .unwrap();
        pool.close().await;
        // The released version of migration 1 differs from the one the test build applied.
        let released = migrator(vec![migration(
            1,
            "CREATE TABLE donors (id INTEGER PRIMARY KEY, name TEXT);",
        )]);

        let copy = set_aside_test_build(&database, &released, STAMP)
            .await
            .unwrap();

        let expected = database
            .parent()
            .unwrap()
            .join("backups/friendly-ledger-dev-2026-12-11-143005-test-build.db");
        assert_eq!(copy, Some(expected.clone()));
        assert!(!database.exists());
        for suffix in ["-wal", "-shm"] {
            assert!(!database.with_extension(format!("db{suffix}")).exists());
        }
        // The copy keeps the test build's rows.
        let copy = open(&expected).await;
        let names: Vec<String> = sqlx::query_scalar("SELECT name FROM donors")
            .fetch_all(&copy)
            .await
            .unwrap();
        assert_eq!(names, vec!["Alex Sample"]);
        // A new database then migrates.
        let pool = open(&database).await;
        let outcome = migrate_with_backup(&pool, &database, &released, STAMP)
            .await
            .unwrap();
        assert!(outcome.created);
    }

    #[tokio::test]
    async fn a_released_database_is_left_alone() {
        let database = folder("released").join("friendly-ledger-dev.db");
        let pool = open(&database).await;
        migrate_with_backup(&pool, &database, &migrator(first()), STAMP)
            .await
            .unwrap();
        pool.close().await;

        // Also when a newer release has a migration this database has not applied yet.
        let copy = set_aside_test_build(&database, &migrator(first_two()), STAMP)
            .await
            .unwrap();

        assert_eq!(copy, None);
        assert!(database.exists());
        assert_eq!(backups(&database), Vec::<String>::new());
    }

    #[tokio::test]
    async fn no_database_is_left_alone() {
        let database = folder("missing").join("friendly-ledger-dev.db");

        let copy = set_aside_test_build(&database, &migrator(first()), STAMP)
            .await
            .unwrap();

        assert_eq!(copy, None);
        assert!(!database.exists());
    }

    #[test]
    fn errors_reach_the_web_side_as_a_kind_and_a_detail() {
        let error = MigrateError::Backup("Disk full".into());
        assert_eq!(
            serde_json::to_value(&error).unwrap(),
            serde_json::json!({ "kind": "backup", "detail": "Disk full" })
        );
    }
}
