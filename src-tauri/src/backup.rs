//! Copies of the database in the folders chosen in Settings, and restoring one (decision D74).
//!
//! A copy is made with the same `VACUUM INTO` routine as the copy before migrations (D64).
//! The functions here take a pool and paths, so the tests can run them without the app.
//! Nothing here uses the network: iCloud Drive is a folder like any other.

use std::path::{Path, PathBuf};

use sqlx::SqlitePool;
use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};

use crate::migrate;

/// How many copies each folder keeps. Fixed, not a setting (D74).
pub const KEEP: usize = 30;

/// The settings that hold the two folders.
pub const FOLDER_KEYS: [&str; 2] = ["backup_folder_1", "backup_folder_2"];

/// The folders whose last copy failed, one per line. Empty when the last copies worked.
const FAILED_KEY: &str = "backup_failed";

/// `friendly-ledger-2026-12-11-160500.db`.
pub fn copy_name(stem: &str, stamp: &str) -> String {
    format!("{stem}-{stamp}.db")
}

/// The stamp of a file the app named for this database, `2026-12-11-160500`, or None for any
/// other file. Strict, so `friendly-ledger-dev-…` is not taken for a copy of `friendly-ledger`.
fn stamp_of<'a>(name: &'a str, stem: &str) -> Option<&'a str> {
    let stamp = name
        .strip_prefix(stem)?
        .strip_prefix('-')?
        .strip_suffix(".db")?;
    let shape_ok = stamp.len() == 17
        && stamp.char_indices().all(|(index, character)| match index {
            4 | 7 | 10 => character == '-',
            _ => character.is_ascii_digit(),
        });
    shape_ok.then_some(stamp)
}

/// The copies of this database in a folder, oldest first.
pub fn copies(folder: &Path, stem: &str) -> Vec<(String, PathBuf)> {
    let Ok(entries) = std::fs::read_dir(folder) else {
        return Vec::new();
    };
    let mut copies: Vec<(String, PathBuf)> = entries
        .filter_map(Result::ok)
        .filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_file()))
        .filter_map(|entry| {
            let name = entry.file_name().into_string().ok()?;
            let stamp = stamp_of(&name, stem)?.to_string();
            Some((stamp, entry.path()))
        })
        .collect();
    copies.sort();
    copies
}

/// Deletes all but the newest `keep` copies. Other files in the folder are never touched.
pub fn prune(folder: &Path, stem: &str, keep: usize) -> std::io::Result<()> {
    let copies = copies(folder, stem);
    let extra = copies.len().saturating_sub(keep);
    for (_, path) in &copies[..extra] {
        std::fs::remove_file(path)?;
    }
    Ok(())
}

/// What happened in one folder.
#[derive(Debug, PartialEq)]
pub enum FolderResult {
    Copied(PathBuf),
    /// The folder cannot be found, for example a drive that is not plugged in.
    NotFound,
    Failed(String),
}

fn stem_of(database: &Path) -> &str {
    database
        .file_stem()
        .and_then(|stem| stem.to_str())
        .unwrap_or("database")
}

/// Copies the database into each folder that can be found, then prunes that folder.
pub async fn copy_to_folders(
    pool: &SqlitePool,
    database: &Path,
    folders: &[PathBuf],
    stamp: &str,
) -> Vec<FolderResult> {
    let stem = stem_of(database);
    let mut results = Vec::new();
    for folder in folders {
        // `back_up` would make a missing folder again, so a drive that is not plugged in
        // would get a folder on the Mac's own disk at its old place.
        if !folder.is_dir() {
            results.push(FolderResult::NotFound);
            continue;
        }
        let target = folder.join(copy_name(stem, stamp));
        let result = match migrate::back_up(pool, &target).await {
            Ok(()) => match prune(folder, stem, KEEP) {
                Ok(()) => FolderResult::Copied(target),
                Err(error) => FolderResult::Failed(error.to_string()),
            },
            Err(error) => FolderResult::Failed(error),
        };
        results.push(result);
    }
    results
}

async fn get_setting(pool: &SqlitePool, key: &str) -> Result<Option<String>, sqlx::Error> {
    sqlx::query_scalar("SELECT value FROM settings WHERE key = ?")
        .bind(key)
        .fetch_optional(pool)
        .await
}

pub async fn set_setting(pool: &SqlitePool, key: &str, value: &str) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO settings (key, value) VALUES (?, ?)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')",
    )
    .bind(key)
    .bind(value)
    .execute(pool)
    .await
    .map(|_| ())
}

pub async fn delete_setting(pool: &SqlitePool, key: &str) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM settings WHERE key = ?")
        .bind(key)
        .execute(pool)
        .await
        .map(|_| ())
}

/// The setting that holds the stamp of the last copy made in a folder. Home reads it while the
/// folder cannot be found, so an unplugged drive is not taken for one with no copy.
fn newest_key(key: &str) -> String {
    format!("{key}_newest")
}

/// Saves a chosen folder, and forgets the last copy made in the one it replaces.
pub async fn set_folder(pool: &SqlitePool, key: &str, folder: &str) -> Result<(), sqlx::Error> {
    delete_setting(pool, &newest_key(key)).await?;
    set_setting(pool, key, folder).await
}

pub async fn remove_folder(pool: &SqlitePool, key: &str) -> Result<(), sqlx::Error> {
    delete_setting(pool, &newest_key(key)).await?;
    delete_setting(pool, key).await
}

/// The chosen folders with their setting, in order. A folder that is not chosen is left out.
async fn chosen_folders(pool: &SqlitePool) -> Result<Vec<(&'static str, PathBuf)>, sqlx::Error> {
    let mut folders = Vec::new();
    for key in FOLDER_KEYS {
        if let Some(folder) = get_setting(pool, key)
            .await?
            .filter(|value| !value.is_empty())
        {
            folders.push((key, PathBuf::from(folder)));
        }
    }
    Ok(folders)
}

/// Makes a copy in each chosen folder and remembers the last copy and which ones failed, for
/// Home. Errors are text for the developer: a failed copy never stops the import or the closing.
pub async fn back_up_now(pool: &SqlitePool, database: &Path, stamp: &str) -> Result<(), String> {
    let text = |error: sqlx::Error| error.to_string();
    let chosen = chosen_folders(pool).await.map_err(text)?;
    let paths: Vec<PathBuf> = chosen.iter().map(|(_, path)| path.clone()).collect();
    let results = copy_to_folders(pool, database, &paths, stamp).await;
    let mut failed = Vec::new();
    for ((key, path), result) in chosen.iter().zip(&results) {
        match result {
            FolderResult::Copied(_) => set_setting(pool, &newest_key(key), stamp)
                .await
                .map_err(text)?,
            FolderResult::Failed(_) => failed.push(path.to_string_lossy().into_owned()),
            FolderResult::NotFound => {}
        }
    }
    set_setting(pool, FAILED_KEY, &failed.join("\n"))
        .await
        .map_err(text)
}

/// One chosen folder, for Settings and Home.
#[derive(Debug, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderStatus {
    /// 1 or 2, the row in Settings.
    pub slot: usize,
    pub path: String,
    /// The folder's last part, "Backup drive".
    pub name: String,
    pub found: bool,
    /// The stamp of the newest copy, `2026-12-11-160500`.
    pub newest: Option<String>,
    /// The last copy in this folder failed.
    pub failed: bool,
}

pub async fn status(pool: &SqlitePool, database: &Path) -> Result<Vec<FolderStatus>, String> {
    let failed = get_setting(pool, FAILED_KEY)
        .await
        .map_err(|error| error.to_string())?
        .unwrap_or_default();
    let mut folders = Vec::new();
    for (index, key) in FOLDER_KEYS.iter().enumerate() {
        let Some(path) = get_setting(pool, key)
            .await
            .map_err(|error| error.to_string())?
            .filter(|value| !value.is_empty())
        else {
            continue;
        };
        let folder = PathBuf::from(&path);
        let found = folder.is_dir();
        // The folder's own newest copy, or the last one the app made there while it cannot be
        // found (a drive not plugged in).
        let newest = if found {
            copies(&folder, stem_of(database))
                .pop()
                .map(|(stamp, _)| stamp)
        } else {
            get_setting(pool, &newest_key(key))
                .await
                .map_err(|error| error.to_string())?
        };
        folders.push(FolderStatus {
            slot: index + 1,
            name: folder
                .file_name()
                .map(|name| name.to_string_lossy().into_owned())
                .unwrap_or_else(|| path.clone()),
            found,
            newest,
            failed: failed.lines().any(|line| line == path),
            path,
        });
    }
    Ok(folders)
}

/// Why a restore was refused. The web side writes the sentence the editor reads.
#[derive(Debug, PartialEq, serde::Serialize)]
#[serde(tag = "kind", content = "detail", rename_all = "snake_case")]
pub enum RestoreError {
    /// Not a Friendly Ledger database, or damaged.
    NotBackup(String),
    /// Made by a newer version of the app, with migrations this one does not know.
    Newer(i64),
    /// The current records could not be copied first, so nothing was restored.
    KeepCurrent(String),
    Other(String),
}

/// Opens the chosen file read-only and checks that this app can open it.
pub async fn check_backup(chosen: &Path, latest: i64) -> Result<(), RestoreError> {
    let not_backup = |error: sqlx::Error| RestoreError::NotBackup(error.to_string());
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect_with(SqliteConnectOptions::new().filename(chosen).read_only(true))
        .await
        .map_err(not_backup)?;
    let result = async {
        let check: String = sqlx::query_scalar("PRAGMA quick_check")
            .fetch_one(&pool)
            .await
            .map_err(not_backup)?;
        if check != "ok" {
            return Err(RestoreError::NotBackup(check));
        }
        let highest: Option<i64> =
            sqlx::query_scalar("SELECT MAX(version) FROM _sqlx_migrations WHERE success")
                .fetch_one(&pool)
                .await
                .map_err(not_backup)?;
        match highest {
            None => Err(RestoreError::NotBackup("No migration is applied.".into())),
            Some(version) if version > latest => Err(RestoreError::Newer(version)),
            Some(_) => Ok(()),
        }
    }
    .await;
    pool.close().await;
    result
}

/// `backups/friendly-ledger-2026-12-11-161200-before-restore.db`, beside the database.
pub fn before_restore_path(database: &Path, stamp: &str) -> PathBuf {
    let folder = database
        .parent()
        .unwrap_or_else(|| Path::new("."))
        .join("backups");
    folder.join(format!("{}-{stamp}-before-restore.db", stem_of(database)))
}

/// The database's `-wal` and `-shm` files.
fn sidecars(database: &Path) -> [PathBuf; 2] {
    let text = database.as_os_str().to_string_lossy();
    [
        PathBuf::from(format!("{text}-wal")),
        PathBuf::from(format!("{text}-shm")),
    ]
}

/// Puts the chosen copy in place of the database. On success the pool is closed, and the
/// caller must open the database again. When it fails before the copy of the current records
/// is made, the pool stays open and nothing has changed.
pub async fn restore(
    pool: &SqlitePool,
    database: &Path,
    chosen: &Path,
    latest: i64,
    stamp: &str,
) -> Result<PathBuf, RestoreError> {
    check_backup(chosen, latest).await?;
    let kept = before_restore_path(database, stamp);
    migrate::back_up(pool, &kept)
        .await
        .map_err(RestoreError::KeepCurrent)?;

    pool.close().await;
    let other = |error: std::io::Error| RestoreError::Other(error.to_string());
    // An old WAL file applied to the restored file would damage it.
    for sidecar in sidecars(database) {
        match std::fs::remove_file(&sidecar) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => return Err(other(error)),
            _ => {}
        }
    }
    // Copy beside the database first, so a half-written file never takes its place.
    let incoming = database.with_extension("db-restoring");
    std::fs::copy(chosen, &incoming).map_err(other)?;
    std::fs::rename(&incoming, database).map_err(other)?;
    Ok(kept)
}

/// The local time a file was last saved, as a stamp: `2026-12-11-160500`.
pub fn modified_stamp(path: &Path) -> std::io::Result<String> {
    let modified = std::fs::metadata(path)?.modified()?;
    Ok(chrono::DateTime::<chrono::Local>::from(modified)
        .format("%Y-%m-%d-%H%M%S")
        .to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    const STAMP: &str = "2026-12-11-160500";

    /// A new, empty folder for one test.
    fn folder(name: &str) -> PathBuf {
        let folder = std::env::temp_dir().join(format!(
            "friendly-ledger-backup-{name}-{}",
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
                    .create_if_missing(true)
                    .journal_mode(sqlx::sqlite::SqliteJournalMode::Wal),
            )
            .await
            .unwrap()
    }

    /// A database like the app's: migrations applied, a settings table and one donor.
    async fn make_database(folder: &Path, schema: i64, donor: &str) -> (PathBuf, SqlitePool) {
        std::fs::create_dir_all(folder).unwrap();
        let path = folder.join("friendly-ledger.db");
        let pool = open(&path).await;
        for sql in [
            "CREATE TABLE _sqlx_migrations (version INTEGER PRIMARY KEY, success BOOLEAN NOT NULL)",
            "CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')))",
            "CREATE TABLE donors (name TEXT NOT NULL)",
        ] {
            sqlx::query(sqlx::AssertSqlSafe(sql))
                .execute(&pool)
                .await
                .unwrap();
        }
        for version in 1..=schema {
            sqlx::query("INSERT INTO _sqlx_migrations VALUES (?, 1)")
                .bind(version)
                .execute(&pool)
                .await
                .unwrap();
        }
        sqlx::query("INSERT INTO donors VALUES (?)")
            .bind(donor)
            .execute(&pool)
            .await
            .unwrap();
        (path, pool)
    }

    async fn donors(path: &Path) -> Vec<String> {
        let pool = open(path).await;
        let names = sqlx::query_scalar("SELECT name FROM donors")
            .fetch_all(&pool)
            .await
            .unwrap();
        pool.close().await;
        names
    }

    fn names(folder: &Path) -> Vec<String> {
        let mut names: Vec<String> = std::fs::read_dir(folder)
            .unwrap()
            .map(|entry| entry.unwrap().file_name().into_string().unwrap())
            .collect();
        names.sort();
        names
    }

    #[test]
    fn only_files_the_app_named_count_as_copies() {
        assert_eq!(
            stamp_of("friendly-ledger-2026-12-11-160500.db", "friendly-ledger"),
            Some(STAMP)
        );
        for other in [
            "friendly-ledger-dev-2026-12-11-160500.db",
            "friendly-ledger-2026-12-11-160500-schema-3.db",
            "friendly-ledger-2026-12-11-160500-before-restore.db",
            "friendly-ledger-2026-12-11.db",
            "friendly-ledger-2026-12-11-16050x.db",
            "notes.txt",
        ] {
            assert_eq!(stamp_of(other, "friendly-ledger"), None, "{other}");
        }
    }

    #[tokio::test]
    async fn a_copy_holds_the_records_and_changes_still_in_the_wal_file() {
        let folder = folder("copy");
        let (database, pool) = make_database(&folder.join("app"), 3, "Alex Sample").await;
        let drive = folder.join("Backup drive");
        std::fs::create_dir_all(&drive).unwrap();

        let results = copy_to_folders(&pool, &database, std::slice::from_ref(&drive), STAMP).await;

        let copy = drive.join("friendly-ledger-2026-12-11-160500.db");
        assert_eq!(results, vec![FolderResult::Copied(copy.clone())]);
        assert_eq!(donors(&copy).await, vec!["Alex Sample"]);
    }

    #[tokio::test]
    async fn a_folder_that_cannot_be_found_is_skipped_and_not_made_again() {
        let folder = folder("missing");
        let (database, pool) = make_database(&folder.join("app"), 3, "Alex Sample").await;
        let unplugged = folder.join("Backup drive");
        let icloud = folder.join("iCloud backups");
        std::fs::create_dir_all(&icloud).unwrap();

        let results = copy_to_folders(
            &pool,
            &database,
            &[unplugged.clone(), icloud.clone()],
            STAMP,
        )
        .await;

        assert_eq!(results[0], FolderResult::NotFound);
        assert!(matches!(results[1], FolderResult::Copied(_)));
        assert!(!unplugged.exists());
    }

    #[tokio::test]
    async fn each_folder_keeps_the_newest_copies_and_nothing_else_is_deleted() {
        let folder = folder("prune");
        let (database, pool) = make_database(&folder.join("app"), 3, "Alex Sample").await;
        let drive = folder.join("Backup drive");
        std::fs::create_dir_all(&drive).unwrap();
        // 30 older copies, and files the app did not name.
        for day in 1..=30 {
            let name = copy_name("friendly-ledger", &format!("2026-11-{day:02}-090000"));
            std::fs::write(drive.join(name), "old").unwrap();
        }
        for other in [
            "notes.txt",
            "friendly-ledger-dev-2026-10-01-090000.db",
            "friendly-ledger-2026-10-01-090000-before-restore.db",
        ] {
            std::fs::write(drive.join(other), "keep").unwrap();
        }

        copy_to_folders(&pool, &database, std::slice::from_ref(&drive), STAMP).await;

        let kept = copies(&drive, "friendly-ledger");
        assert_eq!(kept.len(), KEEP);
        assert_eq!(kept[0].0, "2026-11-02-090000");
        assert_eq!(kept[KEEP - 1].0, STAMP);
        let names = names(&drive);
        assert!(names.contains(&"notes.txt".to_string()));
        assert!(names.contains(&"friendly-ledger-dev-2026-10-01-090000.db".to_string()));
        assert!(names.contains(&"friendly-ledger-2026-10-01-090000-before-restore.db".to_string()));
    }

    #[tokio::test]
    async fn the_status_shows_the_newest_copy_and_a_failed_folder() {
        let folder = folder("status");
        let (database, pool) = make_database(&folder.join("app"), 3, "Alex Sample").await;
        let drive = folder.join("Backup drive");
        std::fs::create_dir_all(&drive).unwrap();
        // A file where a copy would go, so the copy into this folder fails.
        let blocked = folder.join("Blocked");
        std::fs::create_dir_all(blocked.join(copy_name("friendly-ledger", STAMP))).unwrap();
        set_setting(&pool, FOLDER_KEYS[0], drive.to_str().unwrap())
            .await
            .unwrap();
        set_setting(&pool, FOLDER_KEYS[1], blocked.to_str().unwrap())
            .await
            .unwrap();

        back_up_now(&pool, &database, STAMP).await.unwrap();
        let status = status(&pool, &database).await.unwrap();

        assert_eq!(
            status[0],
            FolderStatus {
                slot: 1,
                path: drive.to_string_lossy().into_owned(),
                name: "Backup drive".into(),
                found: true,
                newest: Some(STAMP.into()),
                failed: false,
            }
        );
        assert_eq!(status[1].name, "Blocked");
        assert!(status[1].failed);
        assert_eq!(status[1].newest, None);
    }

    #[tokio::test]
    async fn an_unplugged_drive_keeps_the_time_of_its_last_copy() {
        let folder = folder("unplugged");
        let (database, pool) = make_database(&folder.join("app"), 3, "Alex Sample").await;
        let drive = folder.join("Backup drive");
        std::fs::create_dir_all(&drive).unwrap();
        set_folder(&pool, FOLDER_KEYS[0], drive.to_str().unwrap())
            .await
            .unwrap();
        back_up_now(&pool, &database, STAMP).await.unwrap();

        // The drive is unplugged: the folder is gone, and the next copy skips it.
        std::fs::remove_dir_all(&drive).unwrap();
        back_up_now(&pool, &database, "2026-12-12-090000")
            .await
            .unwrap();
        let unplugged = status(&pool, &database).await.unwrap();

        assert!(!unplugged[0].found);
        assert!(!unplugged[0].failed);
        assert_eq!(unplugged[0].newest, Some(STAMP.into()));

        // Another folder starts with no copy.
        set_folder(
            &pool,
            FOLDER_KEYS[0],
            folder.join("Other").to_str().unwrap(),
        )
        .await
        .unwrap();
        assert_eq!(status(&pool, &database).await.unwrap()[0].newest, None);
    }

    #[tokio::test]
    async fn a_restore_keeps_the_current_records_and_puts_the_copy_in_place() {
        let folder = folder("restore");
        let (backup, backup_pool) = make_database(&folder.join("drive"), 2, "Alex Sample").await;
        backup_pool.close().await;
        let (database, pool) = make_database(&folder.join("app"), 3, "Devon Sample").await;
        // The open database has its WAL file.
        assert!(sidecars(&database)[0].exists());

        let kept = restore(&pool, &database, &backup, 3, STAMP).await.unwrap();

        assert!(pool.is_closed());
        assert!(!sidecars(&database)[0].exists());
        assert!(!sidecars(&database)[1].exists());
        assert_eq!(
            kept,
            folder.join("app/backups/friendly-ledger-2026-12-11-160500-before-restore.db")
        );
        assert_eq!(donors(&kept).await, vec!["Devon Sample"]);
        assert_eq!(donors(&database).await, vec!["Alex Sample"]);
        // The chosen copy stays where it was.
        assert_eq!(donors(&backup).await, vec!["Alex Sample"]);
        assert!(!database.with_extension("db-restoring").exists());
    }

    #[tokio::test]
    async fn a_file_that_is_not_a_backup_is_refused_and_nothing_changes() {
        let folder = folder("refused");
        let (database, pool) = make_database(&folder.join("app"), 3, "Devon Sample").await;
        let text = folder.join("notes.db");
        std::fs::write(&text, "not a database").unwrap();
        let (newer, newer_pool) = make_database(&folder.join("newer"), 4, "Alex Sample").await;
        newer_pool.close().await;

        let not_backup = restore(&pool, &database, &text, 3, STAMP).await;
        let from_newer = restore(&pool, &database, &newer, 3, STAMP).await;

        assert!(
            matches!(not_backup, Err(RestoreError::NotBackup(_))),
            "{not_backup:?}"
        );
        assert_eq!(from_newer, Err(RestoreError::Newer(4)));
        assert!(!pool.is_closed());
        assert!(!folder.join("app/backups").exists());
        let names: Vec<String> = sqlx::query_scalar("SELECT name FROM donors")
            .fetch_all(&pool)
            .await
            .unwrap();
        assert_eq!(names, vec!["Devon Sample"]);
    }
}
