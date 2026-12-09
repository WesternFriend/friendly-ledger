# Release checklists

## Who does what

- The developer holds the Apple Developer ID, and signs and notarizes each release.

## Before first install

Do all of these before the editor installs the app for the first time.

- [ ] Backup before migration: the app copies the database file before it applies migrations (`SPEC.md` section 9, decision D10). Postponed until after the December 7 prototype, because the prototype holds fake data only.
- [x] Move the repository to the Western Friend GitHub organization (done 9 December 2026). Update `repository` in `src-tauri/Cargo.toml` (done) and the updater URL (when the updater is added).
- [ ] Build a universal binary (Apple silicon and Intel), unless the editor's Mac is known by then.
- [ ] Sign with the Apple Developer ID and notarize.
- [ ] Tag the release. From this tag on, migrations are frozen (decision D19).
- [ ] Confirm the open questions in `SPEC.md` section 11 that change stored data: the PayPal Description values, the fee account, and the check date rule.
