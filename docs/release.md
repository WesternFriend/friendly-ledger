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

## Making a release

The release workflow (`.github/workflows/release.yml`) builds, signs and notarizes the app when a release tag is pushed. The one-time setup of the certificate, the secrets and the `release` environment is in issue #2.

1. [ ] Pick the version: `v` and a semantic version, such as `v1.0.0` (D56). For a test build, add a pre-release part, such as `v0.1.0-rc.1`. A test build does not freeze migrations.
2. [ ] Set the same version, without the `v`, in `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`. Merge that change into `main`. The workflow stops if the tag and the two files disagree.
3. [ ] Tag the merged commit on `main` and push the tag:
   ```bash
   git tag v1.0.0 && git push origin v1.0.0
   ```
4. [ ] Approve the run in the Actions tab. It waits for approval before it can read the signing secrets.
5. [ ] When the run finishes, open the draft release on GitHub. Download the `.dmg` and check it on a Mac (see "Checking a build" below).
6. [ ] Write the release notes in the draft, in plain language. The editor reads them.
7. [ ] Publish the release. A test build is published as a pre-release.

### Checking a build

Open the `.dmg`, then run these with the app in the mounted disk image:

```bash
codesign --verify --deep --strict --verbose=2 "/Volumes/Friendly Ledger/Friendly Ledger.app"
```

```bash
spctl --assess --type execute --verbose "/Volumes/Friendly Ledger/Friendly Ledger.app"
```

```bash
lipo -archs "/Volumes/Friendly Ledger/Friendly Ledger.app/Contents/MacOS/friendly-ledger"
```

Expected: "valid on disk", "source=Notarized Developer ID", and "x86_64 arm64". Then open the app with a double-click. No security warning should appear.
