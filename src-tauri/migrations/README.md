# Migrations

SQLite migrations for Friendly Ledger. They are registered in `src-tauri/src/lib.rs` and applied at startup by the `migrate_database` command (`src-tauri/src/migrate.rs`), not by `tauri-plugin-sql`. When a migration is pending, the command first copies the database to `backups/` next to it, and runs no migration if the copy fails (decision D64).

Rules:

- One file per version: `0002_....sql`, `0003_....sql`.
- Append only once released. Migrations become frozen at the first release tag: `v` and a semantic version without a pre-release part, such as `v1.0.0` (decisions D19 and D56). A pre-release tag such as `v0.1.0-rc.1` does not freeze them, and tags never use build metadata (`+build.1`). Before that, edit freely and run `npm run db:reset`.
- Money columns are `INTEGER` cents.

To add a migration, create the next numbered file and add a matching `Migration` entry (with the next `version`) to the list in `lib.rs`.

Notes:

- Seed data for one organization goes in its own migration (`0003_seed_western_friend.sql`), separate from the schema.
- `src/lib/db/migrations.test.ts` runs every file here against an in-memory database and checks that each one is registered in `lib.rs`. Run `npm run test` after adding a migration.
- The app records a checksum of each migration it has applied. Editing an applied migration, even its whitespace, stops the app from starting on that database. Before the first release, `npm run db:reset` deletes this checkout's development database (`friendly-ledger-dev-<folder>.db`, used by debug builds only, D75) so the app can build it again.
