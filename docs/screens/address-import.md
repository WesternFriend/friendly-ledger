# Screen: Import addresses

Status: built on 22 December 2026, asked for by the editor at the check-in that day.

Sources: `SPEC.md` 4.4, decisions D74, D76 and D85, examples H, and `glossary.md`.

Route: `/donors/addresses`. Opened with the link "Import addresses" on the Donors screen (`donors.md`). The sidebar keeps "Donors" selected.

Design: none yet. There is no artboard.

Where it stands: Built. The headings are not checked against the editor's real spreadsheet yet. No artboard yet.

## Purpose

The editor puts the addresses from her spreadsheet on the donors in one step, so the letters can print them. The app finds each donor by subscriber number (`donor-detail.md`).

## Choose file

At the top: "Back to donors", the title "Import addresses" and "Nothing is saved until you choose "Save addresses"."

The card says that the numbers must be typed on the donors first, how to save the spreadsheet as CSV, and which headings the first row needs. The button is "Choose address file".

| Heading           | Needed | Notes                                                     |
| ----------------- | ------ | --------------------------------------------------------- |
| Subscriber number | Yes    | Compared exactly, without the spaces around it            |
| Address line 1    | Yes    |                                                           |
| City              | Yes    |                                                           |
| State             | Yes    |                                                           |
| ZIP code          | Yes    |                                                           |
| Name              | No     | Shown beside the donor's name in the preview. Never saved |
| Address line 2    | No     |                                                           |
| Country           | No     |                                                           |

The headings can be in any order and in any capitals. Other columns are ignored.

- A heading is missing: "This file has no column named: City." (or "This file has no columns named: …"). Nothing is saved. She changes the heading in her spreadsheet and chooses the file again.
- Accented letters are lost because of how the file was saved: "Some letters in this file cannot be read, such as é or ñ." The page says to save it as "CSV UTF-8".
- The file cannot be read: "The file could not be read. Nothing was saved."

## Preview

Heading: "12 addresses to save from addresses.csv". Under it, each line only when it applies:

- "3 donors already have the address in the file."
- "40 rows have a number that no donor in the app has. They are left out." (or "It is left out." for one row). This is normal: her spreadsheet has more people than the app.
- "No street address in the file, so nothing changes for: Taylor Fictional."
- A warning: "The subscriber number is on more than one row, so nothing changes for: Peña Fictional. Keep one row in the spreadsheet, then choose the file again."

Then "Check that each name and address belong together." and a table with the donor, the subscriber number, the name in the file, the address now ("No address" when empty) and the address in the file.

Buttons: "Save addresses", only when something would change, and "Choose a different file".

## Saving

A backup is made first, as before a PayPal import (D74). Then every address is saved, or none. The whole address is replaced. Names and sent letters never change.

- Saved: "12 addresses saved." with "Back to donors" and "Import another file".
- Failed: "The addresses could not be saved. Nothing was changed." The preview stays.

## Not built here

- Choosing columns by hand, `.xlsx` files and undo (D85).
