# Screen: Import addresses

Status: built on 22 December 2026, asked for by the editor at the check-in that day.

Sources: `SPEC.md` 4.4, decisions D74, D76 and D85, examples H, and `glossary.md`.

Route: `/donors/addresses`. Opened with the link "Import addresses" on the Donors screen (`donors.md`). The sidebar keeps "Donors" selected.

Design: none yet. There is no artboard.

Where it stands: Built. Not tried with the editor's real spreadsheet yet. No artboard yet.

## Purpose

The editor puts the addresses from her spreadsheet on the donors in one step, so the letters can print them. The app finds each donor by subscriber number (`donor-detail.md`).

## Choose file

At the top: "Back to donors", the title "Import addresses" and "Nothing is saved until you choose "Save addresses"."

The card says that the numbers must be typed on the donors first, that the file is an Excel (.xlsx) or CSV file, and that the first row has the headings. The button is "Choose address file".

The first row that holds anything has the headings. In an Excel file the app reads the first sheet only.

- Accented letters are lost because of how a CSV was saved: "Some letters in this file cannot be read, such as é or ñ." The page says to save it as an Excel file.
- The file cannot be read, is empty, is an older `.xls` file or has a password: "The file could not be read. Nothing was saved."

## Match the columns

Heading: "Match the columns in addresses.xlsx". One menu for each field in the app, with every column of the file that holds anything. A column without a heading is "Column C".

| Field             | Needed | Notes                                                     |
| ----------------- | ------ | --------------------------------------------------------- |
| Subscriber number | Yes    | Compared exactly, without the spaces around it            |
| Name              | No     | Shown beside the donor's name in the preview. Never saved |
| Address line 1    | Yes    |                                                           |
| Address line 2    | No     |                                                           |
| City              | No     |                                                           |
| State             | No     |                                                           |
| ZIP code          | No     |                                                           |
| Country           | No     |                                                           |

- A column whose heading is the field's own name, in any capitals, is chosen already. She chooses the rest. When two columns have that heading, she chooses too.
- This step always shows, also when every column is chosen already.
- Not chosen: "Choose a column" for a needed field, "Not in my file" for the others.
- City, state and ZIP code are not needed, because a spreadsheet can have them in one column. She then chooses that column for City.
- Under Name: "Not saved. It helps you check that each address belongs to the right donor."

Buttons: "Show the addresses", when the needed fields have a column, and "Choose a different file".

## Preview

Heading: "12 addresses to save from addresses.csv". Under it, each line only when it applies:

- "3 donors already have the address in the file."
- "40 rows have a number that no donor in the app has. They are left out." (or "It is left out." for one row). This is normal: her spreadsheet has more people than the app.
- "No street address in the file, so nothing changes for: Taylor Fictional."
- A warning: "The subscriber number is on more than one row, so nothing changes for: Peña Fictional. Keep one row in the spreadsheet, then choose the file again."

Then "Check that each name and address belong together." and a table with the donor, the subscriber number, the name in the file, the address now ("No address" when empty) and the address in the file.

Buttons: "Save addresses", only when something would change, "Change the columns", which keeps what she chose, and "Choose a different file".

## Saving

A backup is made first, as before a PayPal import (D74). Then every address is saved, or none. The whole address is replaced. Names and sent letters never change.

- Saved: "12 addresses saved." with "Back to donors" and "Import another file".
- Failed: "The addresses could not be saved. Nothing was changed." The preview stays.

## Not built here

- Undo, choosing another sheet, splitting or joining columns, and remembering the columns for the next import (D85).
