# db

The only code that talks to `tauri-plugin-sql`. It exposes small typed functions (repositories) to the UI.

UI code imports from `#lib/db/*` (with the file extension, for example `#lib/db/settings.ts`), never from `@tauri-apps/plugin-sql` directly, so there is one place to change if the database layer changes later.

- `sql.ts`: the `Sql` interface (`select` and `transaction`). `appSql` is the real one. A change that touches several rows goes through `transaction`, which saves all of it or none (`docs/decisions.md`, D33).
- `test-sql.ts`: the same interface on Node's built-in SQLite with the real migrations, for tests only.
- `import.ts`, `categorize.ts`, `checks.ts`, `close.ts`, `rules.ts`, `settings.ts`: the functions the screens call. They take a `Sql`, so each has tests that run against a real database.
