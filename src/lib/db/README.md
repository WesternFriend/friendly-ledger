# db

The only code that talks to `tauri-plugin-sql`. It exposes small typed functions (repositories) to the UI.

UI code imports from `#lib/db/*` (with the file extension, for example `#lib/db/settings.ts`), never from `@tauri-apps/plugin-sql` directly, so there is one place to change if the database layer changes later.
