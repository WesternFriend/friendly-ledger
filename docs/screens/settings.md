# Screen: Settings

Status: built for the demo on 11 December 2026. On 3 December 2026 the product owner asked for the values to be editable. Not clicked through by the product owner yet.

Sources: the design canvas (layout), `SPEC.md` sections 3.3 to 3.5, 7 and 10, and `glossary.md`.

Route: `/settings`. Sidebar label: "Settings". The Price list at `/settings/prices` is described in `price-list.md`.

Design: artboard `Settings` ("Settings: configuration"). Compared on 3 December 2026: the differences are listed at the end.

Where it stands: Artboard behind: the keywords, the threshold and the payment-list checkbox are gone (D72). Not on the artboard: "Backups" (D74), opening at Backups from Home's backup notice, and "Updates" (D77), and the closing paragraph (D86).

## Settings

Intro, one line: "Changes save automatically. They apply to new imports and to payments you haven't confirmed yet."

At the top, in order:

1. **Appearance:** Dark, Light or Match macOS. This choice is saved.
2. **Organization:** legal name, publication name and EIN as text fields. The time zone for payment dates can only be read: it decides the tax year of every payment.
3. **Letters:** the note "A letter uses these values until it is marked as sent. A sent letter does not change." Then signer and signer title as text fields, and "Closing paragraph" as a larger text field (D86). Under it: "Your own words, the same in every letter. The app writes the paragraphs above it: the contribution total, what the donor received, and the EIN. Those are needed for taxes, so they cannot be changed here."
4. **Plans and prices:** how many plans there are, and "Open price list".
5. **Backups:** the two backup folders and "Restore from a backup". See "Backups" below.
6. **Updates:** the version she has and "Check for updates". See "Updates" below.

Then one heading, "Advanced", which is closed until she opens it. Under it: "Set up once for Western Friend. You will rarely need to change these."

7. **Chart of accounts:** the income accounts with code, name (text field), letter role (text) and default class (menu). The code and the letter role cannot be changed here (decision D51), and accounts cannot be added or removed. Under the table, three menus in this order: "A contribution from a person goes to", "A contribution from an organization goes to" and "PayPal fees go to". Then the classes as text. The two contribution menus offer only accounts whose letter role is a contribution, so a choice here cannot take contributions off the letters. Under them: "These menus only offer accounts that count as contributions on letters."
8. **PayPal subscriptions:** each linked subscription ID with its donor, its plan and "Open in PayPal". Empty state: "No subscription is linked to a plan yet." It cannot be changed here.
9. **PayPal types:** each Description value with its meaning (Income, Refund, Not money in) and the column "Seen in a real file": "Yes" or "Not yet (a guess)". It cannot be changed here.

### Saving

There is no Save button. A field is saved when she leaves it, and a menu or checkbox when she changes it. The section then shows "Saved." When a change is refused, the field goes back to what it was (the closing paragraph keeps her text, so she can fix it), and the section says why and ends with "Nothing was changed."

| Refused                                 | Message                                                                                                |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| An empty name, signer, title or closing | "The legal name cannot be empty." (with the name of the field)                                         |
| An EIN in another shape                 | "The EIN has two digits, a hyphen and seven digits, for example 12-3456789."                           |
| A total that is not an amount           | "The total must be an amount, for example 45.00."                                                      |
| An amount below zero                    | "The total cannot be below zero."                                                                      |
| An empty account name                   | "The name of an account cannot be empty."                                                              |
| A character the letter PDF cannot print | "The closing paragraph has a character the letter PDF cannot print: "☮"." (with the name of the field) |
| Anything else that could not be saved   | "The change could not be saved."                                                                       |

### What a change affects

Decision D50. Tests in `src/lib/db/categorize.test.ts` hold the first three points.

- After a change of a price, a value, an account name or class or a contribution account, the app suggests again for every PayPal payment that is not confirmed. Categorize therefore always matches Settings.
- Left as they are: confirmed payments, payments marked as not income, payments in a closed month, and a payment with a split line she entered herself or imported from her spreadsheet.
- When the value was saved but the payments could not be updated, the section says: "The change was saved, but the payments you have not confirmed could not be updated. Close the app, open it again and save this value once more." The field keeps the new value.
- A suggestion can turn into a question. A $90.00 payment suggested as the Patron print subscription goes to "Needs your decision" when that price becomes $96.00, because $90.00 is no longer a price.
- Refunds and checks are not suggested again. A refund keeps the lines taken from its payment, and the app suggests nothing for a check.
- The next import uses the new values.
- A plan keeps its own contribution account. The menu "A contribution from a person goes to" changes plain contributions, not the contribution part of a Patron subscription.

### Letters

Letters are built when they are shown, so a new signer, name or EIN changes every letter that is not sent yet. A letter that is marked as sent keeps its stored copy (`letters.snapshot`, `SPEC.md` section 6) and never changes. A test shows that a sent letter stays the same after the signer changes (`src/lib/db/letters.test.ts`).

## Backups

Home's "Backups need a look" row opens Settings scrolled to this section.

Decision D74. A section of Settings, under "Plans and prices". Intro: "A copy of your records is made before each import and when you close the app. Choose an external drive and a folder in iCloud Drive, so your records survive a lost or broken laptop."

Two rows, "Backup folder 1" and "Backup folder 2". Each row shows:

- The folder, or "Not chosen".
- Its state, in one line:

| State                        | Line                                                    |
| ---------------------------- | ------------------------------------------------------- |
| The folder holds a copy      | "Last copy: Dec 11, 2026, 4:05 pm"                      |
| The folder holds no copy yet | "No copy yet. One is made when you close the app."      |
| The folder cannot be found   | "This folder cannot be found. Is the drive plugged in?" |

- The button "Choose folder…", which opens the Mac's folder dialog. Cancelling it changes nothing.
- When a folder is chosen, the button "Remove". The copies already in the folder stay there.

The app finds the folder by its path. A drive that is not plugged in is skipped, and the other folder still gets its copy. A copy is never made in a folder that cannot be found: the app does not make the folder again.

### When a copy is made

- Before each import, when she presses the import button. If no copy can be made, the import still goes ahead.
- When the app closes.

A copy is named with the local date and time: `friendly-ledger-2026-12-11-160500.db`. It is a complete copy of the records, written with SQLite's backup (`VACUUM INTO`), so changes still in progress are included.

### Old copies

Each folder keeps the newest 30 copies. After a new copy is made in a folder, the older ones are deleted. Only files the app named are counted or deleted. Anything else in the folder is never touched. The `backups` folder next to the database (D64) is not pruned.

### Restore

The button "Restore from a backup…" opens the Mac's file dialog in Backup folder 1. She picks a copy. Cancelling changes nothing. The section then shows:

"Backup from Dec 11, 2026, 4:05 pm (the time the file was saved). Restoring replaces all your records with the ones in this backup. Your records as they are now are kept as a backup first."

Buttons "Restore and reopen" and "Cancel". After "Restore and reopen" the app copies the current records to the `backups` folder next to the database (`friendly-ledger-2026-12-11-161200-before-restore.db`). Then it puts the chosen copy in place and opens Home again. A backup from an earlier version of the app is updated on the way, as at any start (D64).

| Refused                                                 | Message                                                                                              |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| The file is not a Friendly Ledger backup, or is damaged | "This file is not a backup of Friendly Ledger, or it is damaged. Nothing was changed."               |
| The backup is from a newer version of the app           | "This backup is from a newer version of Friendly Ledger. Update the app first. Nothing was changed." |
| The current records could not be kept first             | "Your current records could not be kept as a backup, so nothing was restored."                       |
| Anything else                                           | "The backup could not be restored. Close the app and open it again."                                 |

To undo a restore, restore the `-before-restore` copy. "Restore from a backup…" can open any folder.

## Updates

Decision D77. A section of Settings, under "Backups".

- The line "You have version 0.1.0."
- The button "Check for updates". While it checks, the button says "Checking…" and cannot be pressed.

| Result                 | What she sees                                                                                  |
| ---------------------- | ---------------------------------------------------------------------------------------------- |
| A new version is ready | The message at the top of the window (`update.md`). The section says "Version 0.2.0 is ready." |
| She has the newest one | "You have the newest version."                                                                 |
| The check failed       | "The app could not check for updates. Check your internet connection and try again."           |

The app checks only from this button and once at each start. The check asks the project's GitHub releases for the newest version and sends no personal data (`docs/privacy.md`).

## Price list

The Price list has its own page: `price-list.md`.

## Differences from the canvas

Compared with the artboard `Settings` on 3 December 2026. The sections, their order, the fields and the "Advanced" group are the same. The product owner chose to keep the screen's wording where the two differ:

- Appearance: the screen's help line is "Choose how the app looks. Letters are always printed dark on white." The artboard says "Match macOS follows your Mac's light or dark setting."
- Time zone: the screen explains "PayPal reports Pacific time. A payment at 11 pm on December 31 counts in that year." The artboard says it decides the tax year and cannot be changed here.
- Chart of accounts: the screen's column is "Letter role" and the role "Value, stated on the letter". The artboard says "On letters" and "Value, stated on letters". The intro is shorter on the artboard.
- The intros of "PayPal subscriptions" and "PayPal types" are worded differently, and the first column of "PayPal types" is "Description in the PayPal file" on the screen.
- Not on the artboard: the "Backups" section (D74) and the "Updates" section (D77).
- Built, not on the artboard: the empty states, the loading state and the message when the database cannot be read.
- Not built: adding or removing an account, a plan, a class or a PayPal type, changing an account code, a letter role or the time zone and picking a plan for a subscription ID. Not in v1 (decision D70): the settings file import and export, the signature image, the column mapping and the list of payments under the total. Removed (decision D72): the letter threshold setting and the organization keywords.
