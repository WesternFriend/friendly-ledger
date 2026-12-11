# Scaffolding instructions: Friendly Ledger

These are step-by-step instructions for a coding agent to set up the project before feature work starts. Read `SPEC.md` and `AGENTS.md` first. Do not build any features in this step. The goal is an empty app that starts, talks to SQLite, runs a test, and is ready for development.

The repository already exists. It contains `SPEC.md`, `AGENTS.md`, this file, and an exported HTML file of the design canvas. Keep all of them.

## 0. Prerequisites (macOS)

Check each one and stop to ask the human if something is missing:

- Node.js, current LTS (`node -v`).
- npm (`npm -v`). Use npm unless the human says otherwise.
- Rust stable (`rustc -V`, `cargo -V`).
- Node and Rust are pinned in `mise.toml`. Run `mise install`, then run every command through `mise exec --` so those versions are used.
- Xcode Command Line Tools (`xcode-select -p`).

Why: Tauri builds a native Rust app around the web UI, so it needs both toolchains.

## 1. Move the design file

Move the exported design canvas into `docs/design/` (keep its file name). Move `SPEC.md` into `docs/` only if the human agrees; otherwise leave it in the root. `AGENTS.md` stays in the root, because agents look for it there.

## 2. Create the SvelteKit 3 app in the existing folder

```sh
npx sv create .
```

Answers:

- Template: **SvelteKit minimal**.
- Type checking: **TypeScript**.
- Add-ons: `prettier`, `eslint`, `vitest`. Nothing else.
  - **Do not add drizzle, lucia, or any add-on that creates server code.** Why: the app runs inside Tauri as a static site with no Node server. Server-side database code would have nowhere to run.
- Package manager: **npm**.

If the CLI refuses a non-empty folder, create it in a temporary folder and move the files in, keeping the existing files.

## 3. Make SvelteKit a static SPA

```sh
npm install -D @sveltejs/adapter-static
```

SvelteKit 3 has no `svelte.config.js`. Its options are passed to the `sveltekit()` plugin in `vite.config.ts`. Replace `adapter-auto` there:

```ts
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [
		sveltekit({
			// Keep the compilerOptions the scaffold created.
			adapter: adapter({ fallback: 'index.html' })
		})
	]
});
```

`src/routes/+layout.ts`:

```ts
// Tauri serves static files and has no server. Render everything in the client.
export const ssr = false;
export const prerender = false;
```

Why `fallback: 'index.html'`: with SSR off, every route is rendered in the browser. The fallback page lets Tauri load any route, such as `/settings`, directly.

## 4. Add Tauri 2

```sh
npm install -D @tauri-apps/cli@latest
npx tauri init
```

Answers for `tauri init`:

- App name: `Friendly Ledger`
- Window title: `Friendly Ledger`
- Web assets location: `../build`
- Dev server URL: `http://localhost:1420`
- Frontend dev command: `npm run dev`
- Frontend build command: `npm run build`

Then edit `src-tauri/tauri.conf.json`:

- `productName`: `Friendly Ledger`
- `identifier`: `org.westernfriend.friendlyledger`
  - **Ask the human to confirm this value before the first build that the editor installs.** It must never change after that. Why: macOS stores the app's database in a folder named after the identifier. A new identifier means the app looks in a new, empty folder.
- Main window: `width` 1280, `height` 800, `minWidth` 1024, `minHeight` 700.

`vite.config.ts`: add the settings Tauri recommends, so the dev server port is fixed and Tauri's own messages stay visible:

```ts
export default defineConfig({
	plugins: [sveltekit({/* adapter and compilerOptions from step 3 */})],
	clearScreen: false,
	server: { port: 1420, strictPort: true }
	// test: keep the block the scaffold created
});
```

Keep any existing Vitest settings the scaffold created; merge rather than replace.

## 5. Add Tauri plugins

```sh
npx tauri add sql
npx tauri add opener
```

Then make sure the SQL plugin uses SQLite only, in `src-tauri/Cargo.toml`:

```toml
tauri-plugin-sql = { version = "2", features = ["sqlite"] }
```

Why each plugin:

- `sql`: SQLite access from the frontend, with versioned migrations.
- `opener`: opens "Open in PayPal" links in the user's normal browser, where she is signed in.

Do not add other plugins yet. File imports use a normal `<input type="file">` and `File.text()`, which works in the webview without extra permissions. Add `dialog`, `fs`, `updater` later, when a feature needs them.

Check `src-tauri/capabilities/default.json` includes at least:

```json
"permissions": [
  "core:default",
  "opener:default",
  "sql:default",
  "sql:allow-execute"
]
```

Why: Tauri 2 blocks plugin calls unless a capability allows them.

## 6. Migrations

Create `src-tauri/migrations/0001_init.sql` with **only** a small settings table for now, so the migration path is proven without designing the schema yet:

```sql
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

Register it in `src-tauri/src/lib.rs`:

```rust
use tauri_plugin_sql::{Migration, MigrationKind};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migrations = vec![Migration {
        version: 1,
        description: "init",
        sql: include_str!("../migrations/0001_init.sql"),
        kind: MigrationKind::Up,
    }];

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:friendly-ledger.db", migrations)
                .build(),
        )
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

Later, decision D64 took the migrations away from the plugin: the app now copies the database to `backups/` and then applies them itself (`src-tauri/src/migrate.rs`). The list of `Migration` entries in `lib.rs` stays the same.

Rules for all future migrations (copy into a comment at the top of the migrations folder, in a `README.md`):

- One file per version: `0002_....sql`, `0003_....sql`.
- Append only. Never edit a migration that has been in a build the editor installed.
- Money columns are `INTEGER` cents.

The real schema (SPEC.md section 6) is the first development task, not part of scaffolding.

## 7. Folder structure

Create these folders with a short `README.md` or `index.ts` in each, so the intent is clear:

```
src/
  lib/
    domain/        Pure TypeScript: money, CSV parsing, matching, letter rules.
                   No Svelte, no Tauri imports. Fully unit-tested.
    db/            The only code that talks to tauri-plugin-sql.
                   Exposes small typed functions (repositories) to the UI.
    components/    Shared Svelte components (buttons, badges, money input, split editor).
    styles/        Design tokens as CSS custom properties (see step 9).
  routes/
    +layout.svelte     App shell with the sidebar from the designs.
    +page.svelte       Home
    import/            Import PayPal
    categorize/        Categorize payments
    checks/            Record checks
    donors/            Donors
    letters/           Year-end letters
    close/             Close month and export
    settings/          Settings (and settings/prices)
    setup/             First-time setup
tests/
  fixtures/        Fake data only.
src-tauri/
  migrations/
```

Each route gets a placeholder page with its title only.

Why `domain/` is separate: the rules that matter most (parsing, matching, letter eligibility) can then be tested with Vitest in Node, without starting Tauri.

## 8. Database access layer

Create `src/lib/db/client.ts`:

```ts
import Database from '@tauri-apps/plugin-sql';

let db: Database | null = null;

export async function getDb(): Promise<Database> {
	if (!db) db = await Database.load('sqlite:friendly-ledger.db');
	return db;
}
```

Create `src/lib/db/settings.ts` with `getSetting(key)` and `setSetting(key, value)`. UI code imports from `#lib/db/*` with the file extension (for example `#lib/db/settings.ts`), never from `@tauri-apps/plugin-sql` directly. SvelteKit 3 uses the `#lib` alias (a Node subpath import in `package.json`) where older versions used `$lib`. Why: one place to change if the database layer changes later (for example adding Drizzle's `sqlite-proxy`).

## 9. Design tokens, dark mode and app shell

**The app opens in dark mode by default.** Both users prefer it. Settings will offer: Dark (default), Light, Match macOS. The design canvas shows the light theme; the layout and components are the same in both.

Rules:

- Components use only the CSS custom properties below, never hard-coded colors. Why: then both themes work without changing components.
- **Letters and PDF output are always light** (dark text on white), in both themes. Why: they are printed on paper. The letter preview inside the app is a white page even in dark mode.
- Every text and background pair must meet WCAG AA (4.5:1 for body text). The values below were chosen to pass; check any new pair.

Set up `src/lib/styles/tokens.css` and import it in `+layout.svelte`:

```css
:root {
	--font-ui: Inter, system-ui, sans-serif;
	--font-letter: 'Source Serif 4', Georgia, serif;
	--radius: 8px;
	--radius-card: 10px;

	/* Paper: letters and PDF previews, same in both themes */
	--paper-bg: #ffffff;
	--paper-text: #1c1f23;
	--paper-rule: #c9cfd6;
}

/* Dark is the default theme */
:root,
:root[data-theme='dark'] {
	color-scheme: dark;
	--bg: #15181c;
	--surface: #1d2126;
	--surface-2: #252a30; /* table headers, inset panels */
	--border: #323840;
	--border-strong: #48505a;
	--text: #e8eaed;
	--text-muted: #a3abb5;
	--accent: #2d74a8; /* primary button background, white text */
	--accent-soft: #1e3445; /* selected nav item, info panels */
	--accent-text: #9ccaf0; /* links, selected nav text */
	--focus: #9ccaf0;
	--ok-bg: #16351f;
	--ok-text: #86d9a0;
	--warn-bg: #3a2a12;
	--warn-text: #f2c46b;
	--error-bg: #3d1a1a;
	--error-text: #f5a3a3;
}

:root[data-theme='light'] {
	color-scheme: light;
	--bg: #f7f7f5;
	--surface: #ffffff;
	--surface-2: #fafaf8;
	--border: #e3e3de;
	--border-strong: #c9cfd6;
	--text: #1c1f23;
	--text-muted: #5b6470;
	--accent: #1f5f8b;
	--accent-soft: #e8f0f6;
	--accent-text: #17496b;
	--focus: #1f5f8b;
	--ok-bg: #dcfce7;
	--ok-text: #166534;
	--warn-bg: #fef3c7;
	--warn-text: #92400e;
	--error-bg: #fee2e2;
	--error-text: #991b1b;
}

body {
	margin: 0;
	font-family: var(--font-ui);
	background: var(--bg);
	color: var(--text);
	font-variant-numeric: tabular-nums;
}
:focus-visible {
	outline: 2px solid var(--focus);
	outline-offset: 2px;
}
```

Theme switching:

- Store the choice in the `settings` table (`appearance`: `dark` | `light` | `system`). Default `dark`.
- Set `document.documentElement.dataset.theme` to `dark` or `light`. For `system`, follow `matchMedia('(prefers-color-scheme: dark)')` and listen for changes.
- To avoid a white flash on startup, set `"theme": "Dark"` on the main window in `tauri.conf.json` and give `src/app.html` `<html data-theme="dark">` before the setting loads.

Bundle the fonts locally (for example `@fontsource/inter` and `@fontsource/source-serif-4`) instead of loading Google Fonts. Why: the app should work offline and not contact third parties.

Build the sidebar layout in `+layout.svelte` with links to all routes: Home, Import, Categorize payments, Record checks, Donors, Year-end letters, Settings. Use real `<a>` and `<nav>` elements.

## 10. Smoke test page

On Home, temporarily show:

- The app version.
- A "Write test setting" button that calls `setSetting('smoke_test', new Date().toISOString())` and then reads it back.

This proves the full path: webview, Tauri, SQL plugin, migration, file on disk. Remove it when Home is built.

## 11. Tests

- Add `src/lib/domain/money.ts` with `toCents(input: string): number` (handles "15", "15.00", "-0.80", "12,345.67") and `formatCents(cents: number): string` ("$1,250.00").
- Add `src/lib/domain/money.test.ts` covering those cases.
- Add `tests/fixtures/paypal-statement.csv` with the header from SPEC.md 4.1, three fake rows (a subscription payment with an `I-` reference, a plain donation, a refund), and five empty comma-only rows at the end. Use fake names, `example.com` emails and made-up IDs.

Why money first: every other feature depends on it, and floating-point mistakes are the easiest way to get a wrong total on a tax letter.

## 12. Repository hygiene

`.gitignore` additions:

```
# Tauri / Rust
src-tauri/target/
src-tauri/gen/

# Never commit real data
*.db
*.sqlite
*.sqlite3
*.db-journal
*.db-wal
*.db-shm
/data/
/backups/
*.xlsx
!tests/fixtures/*.xlsx
*.csv
!tests/fixtures/*.csv
*.pdf
!docs/**/*.pdf
```

Why the broad CSV/XLSX/PDF rules: this repository is public, and the most likely leak is someone dropping a real PayPal export or a generated letter into the folder.

Also add:

- `LICENSE`: ask the human which license. Apache-2.0 is the suggested default; Western Friend must agree, since it is their repository.
- `README.md`: one paragraph on what the app is, prerequisites, and these commands:
  - `npm run tauri dev`: run the desktop app with hot reload.
  - `npm run test`: unit tests.
  - `npm run check`: Svelte and TypeScript checks.
  - `npm run lint`
- `package.json` scripts: add `"tauri": "tauri"` if the CLI did not.

## 13. Not now

Leave these for later, when a feature needs them:

- Updater plugin, code signing and notarization, CI release workflow.
- PDF generation, XLSX import/export libraries.
- The real database schema and seed data.
- Drizzle or any ORM.

## 14. Done when

All of these pass:

- [ ] `npm run tauri dev` opens a 1280x800 window titled "Friendly Ledger" with the sidebar and placeholder pages, **in dark mode**, with no white flash on startup.
- [ ] A temporary theme switch on Home toggles Dark / Light / Match macOS, and the choice survives a restart.
- [ ] Clicking every sidebar link shows the right placeholder page.
- [ ] The smoke test button writes and reads a setting, and the value survives an app restart.
- [ ] `npm run test` passes the money tests.
- [ ] `npm run check` and `npm run lint` pass.
- [ ] `npm run tauri build` produces a macOS app bundle (unsigned is fine for now).
- [ ] `git status` shows no database, CSV, XLSX or PDF files outside `tests/fixtures/` and `docs/`.
- [ ] `tauri.conf.json` identifier has been confirmed by the human.

Report back to the human with: the confirmed identifier, the license choice, anything that did not match these instructions, and the exact versions of Node, Rust, SvelteKit and Tauri used.
