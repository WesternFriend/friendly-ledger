---
name: add-migration
description: Use when adding or changing a database migration, table, column or seed data in Friendly Ledger (anything under src-tauri/migrations/, or a schema change a feature needs). Covers file naming, the freeze at the first release tag, db:reset, registering the file in lib.rs, and the tests to run.
---

# Add or change a migration

The full rules are in `src-tauri/migrations/README.md` and `docs/decisions/` (D19, D20, D56). This is the short version, in the order to follow.

## 1. Check whether migrations are frozen

Migrations are frozen from the first release tag on (D56). A release tag is `v` and a semantic version without a pre-release part. List them with:

```bash
git tag --list 'v*' | grep -E '^v[0-9]+[.][0-9]+[.][0-9]+$'
```

A pre-release tag such as `v0.1.0-rc.1` is a test build and does not count. Tags never use build metadata (`v1.0.0+build.1`), so a tag with a "+" is not a release tag. If you find one, ask the human.

- **No release tag yet:** you may edit `0002_schema.sql` and `0003_seed_western_friend.sql` directly. Prefer that to a new file, so the schema stays readable.
- **A release tag exists:** never edit an existing file, not even its whitespace. The app stores a checksum of each applied migration and will not start if one changes. Add a new file.

If you cannot tell, ask the human. Do not guess.

## 2. Write the SQL

- New file name: the next number, four digits, then a short name: `0004_add_check_images.sql`.
- Schema goes in schema files. Seed data for one organization goes in its own file (`0003_seed_western_friend.sql`).
- Money columns are `INTEGER` cents. Never `REAL`.
- Dates are `TEXT` as `YYYY-MM-DD`. Booleans are `INTEGER` with `CHECK (x IN (0, 1))`.
- Every table has `created_at` and `updated_at`.
- Add a short comment above a column when its meaning is not obvious from its name.
- Check the new data against `docs/privacy.md`. Bank names, account numbers, balances and card numbers are never stored.

## 3. Register a new file

Add a `Migration` entry with the next `version` to the list in `src-tauri/src/lib.rs`. The description is the file name without the number. A test fails if a file is not registered.

## 4. Update what describes the schema

- `docs/SPEC.md` section 6 (data model).
- `src/lib/db/migrations.test.ts`: add a test for a new rule, constraint or seed value.
- The functions in `src/lib/db/` that read or write the table, and their tests.

## 5. Run

```sh
mise exec -- npm run test        # runs every migration file against a real SQLite database
mise exec -- npm run db:reset    # only before the first release, after editing an applied file
(cd src-tauri && mise exec -- cargo check)
```

`db:reset` deletes only this checkout's `friendly-ledger-dev-<folder>.db`, the debug build's database (D75). The next start builds it again with fake data. It never touches `friendly-ledger.db`. Close the app first.

## 6. Say it in your report

Tell the human that the schema changed and that they need `npm run db:reset` before starting the app again.
