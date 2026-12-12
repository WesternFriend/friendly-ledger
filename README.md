# friendly-ledger

A desktop app for small nonprofits to code PayPal and check income and send year-end donation acknowledgment letters. Local-first, built with Tauri, SvelteKit and SQLite.

The app runs entirely on the user's computer. SvelteKit 3 is built as a static single-page app and shown inside a Tauri window; data lives in a local SQLite file. See [docs/SPEC.md](docs/SPEC.md) for the product and technical spec, and [AGENTS.md](AGENTS.md) for the rules that apply to every change.

This repository is public. Never commit personal or financial data. Test fixtures use fake data only.

## Prerequisites (macOS)

- Node.js (current LTS) and npm.
- Rust (stable).
- Xcode Command Line Tools (`xcode-select --install`).

Node and Rust versions are pinned in `mise.toml` and managed with [mise](https://mise.jdx.dev/). Run `mise install` in this folder once. If mise is not activated in your shell, put `mise exec --` in front of the commands below (for example `mise exec -- npm run test`), so the pinned versions are used.

## Commands

Run `npm install` once, then:

- `npm run tauri dev`: run the desktop app with hot reload.
- `npm run test`: unit tests.
- `npm run check`: Svelte and TypeScript checks.
- `npm run lint`: Prettier and ESLint checks (`npm run format` fixes formatting).
- `npm run tauri build`: build the macOS app bundle.
- `npm run db:reset`: delete the development database, so the app builds it again from the migrations. Close the app first.
- `npm run fake:paypal`: write a fake PayPal statement to `fake-data/` for trying the import screen by hand. Add `-- --help` to see the options (month, number of months, Excel form, edge cases).

`npm run tauri dev` uses its own database file, `friendly-ledger-dev-<folder>.db`, named after the checkout's folder, so each worktree has its own. A new one is filled with the fake PayPal statement from `tests/fixtures/`, with its suggestions confirmed. The built app uses `friendly-ledger.db`. The reset script only knows the first one (D75). Each checkout also serves on its own port, worked out from the folder name, so several worktrees can run the app at once (D81).

## Layout

- `src/lib/domain/`: pure TypeScript rules (money, parsing, matching, letters), fully unit-tested.
- `src/lib/db/`: the only code that talks to SQLite.
- `src/lib/components/`, `src/lib/styles/`: shared components and design tokens.
- `src/routes/`: one folder per screen.
- `src-tauri/`: the Tauri (Rust) shell and the SQLite migrations.
- `tests/fixtures/`: fake sample data.
- `scripts/`: small development scripts.
- `docs/design/`: the exported design canvas.

## App icon

The icon is drawn in `src-tauri/app-icon.svg`. After changing it, run `npm run tauri icon src-tauri/app-icon.svg` to rebuild the files in `src-tauri/icons/`. The command also creates `android/` and `ios/` folders there, which this project does not use.
