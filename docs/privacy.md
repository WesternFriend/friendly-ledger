# Privacy and data handling

This page explains what Friendly Ledger stores, where, and who can see it. It is written for the organization's board and staff, and it is also the rule set developers check new features against.

## In short

- All data stays on one computer: the editor's Mac.
- The app has no account, no cloud service and no tracking.
- Backups go to places the editor chooses: an external drive and her iCloud Drive.
- The source code is public. No personal or financial data is ever in it.

## What the app stores

| Data                     | Example                                                          | Why it is needed                                     |
| ------------------------ | ---------------------------------------------------------------- | ---------------------------------------------------- |
| Donor name               | Ruth Example                                                     | Letters and matching payments to people              |
| Email addresses          | ruth@example.com                                                 | Matching PayPal payments to donors                   |
| Mailing address          | street, city, state, ZIP                                         | Printing letters                                     |
| Subscriber number        | 1001                                                             | Finding a person in the editor's contact spreadsheet |
| Payment details          | date, amount, PayPal fee, PayPal transaction ID, subscription ID | Coding payments and letter totals                    |
| Check details            | date, amount, check number                                       | Same                                                 |
| Account codes and splits | 400 $45, 420 $45                                                 | Bookkeeping export and letters                       |
| Letters                  | the text as sent, date sent                                      | Records of what each donor received                  |
| Settings                 | organization name, EIN, signer, price list                       | Letters and suggestions                              |

The names, emails, addresses and subscriber numbers are kept for everyone in the contact spreadsheet the editor imports, also for people who never paid (D87).

## What the app never stores

- Social Security numbers or other government ID numbers.
- Bank account or routing numbers. (The PayPal report has "Bank Name" and "Bank Account" columns. The app ignores them and does not save them.)
- Credit card numbers.
- PayPal or bank passwords, or API keys.

## Where the data lives

- **The database:** one SQLite file in the app's data folder on the Mac (`~/Library/Application Support/<app identifier>/`).
- **Protection at rest:** macOS FileVault disk encryption. It should be turned on (System Settings › Privacy & Security › FileVault). The app does not add its own encryption in v1.
- **Imported files:** the app reads PayPal CSVs and contact files the editor chooses. It does not move, change or delete them.
- **Exports:** files the editor creates on purpose (the monthly sheet, letter PDFs). They are saved where she chooses and are her responsibility after that.

## Network use

The app connects to the internet only for:

1. **Checking for updates**, from the project's GitHub releases. This sends no personal data. The app asks `https://github.com/WesternFriend/friendly-ledger/releases/latest/download/latest.json` once when it starts and when the editor presses "Check for updates" in Settings (D77). Only when she presses "Install and restart" does it download the new version, from the same release on GitHub (GitHub sends the file from its own download servers). The request is made by the app's Rust side, not by the window, so the Content Security Policy below does not change.
2. **Links the editor clicks**, such as "Open in PayPal". These open in her normal browser.

There is no analytics, no crash reporting service, and no other network traffic. A new feature that needs the network must be added to this list first and agreed with Western Friend.

The app window enforces this with a Content Security Policy (`app.security.csp` in `src-tauri/tauri.conf.json`). The window may load scripts, styles, fonts and images only from the app's own files, and may talk only to the app itself. Anything else is blocked, even if a bug or a malicious file tried to load it. A change to the policy needs the same agreement as a new network use. Test it in a built app, on every screen: no automatic check shows a mistake. Two exceptions, and why:

- Styles may be inline (`'unsafe-inline'`). The page shell has an inline style, and Tauri's build would otherwise switch this off by adding nonces (`dangerousDisableAssetCspModification` keeps it). Scripts stay strict: Tauri allows only the app's own scripts by their hash.
- Images may be `data:` URLs, for the app's own small icons.

## Backups

- Before the app updates how the records are stored (a migration), it copies the database file to a `backups` folder next to it, in the app's data folder. These copies hold the same donor data as the database and stay on the Mac. Delete them with the data folder.
- Copies of the database file go to up to two folders the editor chooses in Settings: an external drive and an iCloud Drive folder (the 3-2-1 rule: the original plus two copies, one of them off-site). A copy is made before each import and when the app closes. Each folder keeps the newest 30 copies (D74). The app writes the files to the folder and nothing else: it uses no cloud service of its own and no network. iCloud Drive syncs the folder as it syncs any file.
- Before a restore, the current records are copied to the `backups` folder next to the database, as before a migration.
- iCloud Drive is Apple's service, tied to the editor's Apple account. Turning on Advanced Data Protection for iCloud adds end-to-end encryption for those backups.
- Anyone with a backup file can read the donor data in it. Keep the external drive somewhere safe.

## Who can see the data

- The editor, on her computer.
- The bookkeeper sees what the editor exports to her, as today.
- Developers do **not** receive real data. Bugs are reproduced with fake data. If real data is ever needed to find a problem, the editor shares only the minimum, and it is deleted afterwards.

## In the code repository

- The repository is public. It must contain no real names, emails, addresses, amounts tied to people, or exported files.
- Test fixtures in `tests/fixtures/` use invented names, `example.com` emails and made-up IDs.
- `.gitignore` blocks database files, CSV, XLSX and PDF files outside the fixtures and docs folders.

## Removing data

- A donor can be removed from the app on request. Their payments stay in the records (they are part of the books), but the name and address can be replaced with "Removed donor".
- Uninstalling the app does not delete the data folder. To remove everything, delete the app's data folder and the backup copies.

## Rule for new features

Before adding a feature, check:

1. Does it store a new kind of personal data? Add it to the table above, with the reason.
2. Does it use the network? Add it to "Network use" and get agreement first.
3. Could it put real data into the repository, logs or error messages? Then it must not.
