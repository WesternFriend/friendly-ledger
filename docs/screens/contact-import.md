# Screen: Import contacts

Status: built on 22 December 2026. It replaces "Import addresses", built the same day (D85, D87).

Sources: `SPEC.md` 4.4 and 5.5, decisions D74, D76, D85 and D87, examples H, and `glossary.md`.

Route: `/donors/contacts`. Opened with the link "Import contacts" on the Donors screen (`donors.md`). The sidebar keeps "Donors" selected.

Design: none yet. There is no artboard.

Where it stands: Built. Not tried with the editor's real spreadsheet yet. No artboard yet.

## Purpose

The editor puts everyone in her contact spreadsheet in the app in one step. People the app already knows get their subscriber number, email and address. The others are added. Later PayPal payments then find the right person by email.

## Choose file

At the top: "Back to donors", the title "Import contacts" and "Nothing is saved until you choose "Save contacts"."

The card says what the import does, that the file is an Excel (.xlsx) or CSV file, and that the first row has the headings. The button is "Choose contact file".

The first row that holds anything has the headings. In an Excel file the app reads the first sheet only.

- Accented letters are lost because of how a CSV was saved: "Some letters in this file cannot be read, such as é or ñ." The page says to save it as an Excel file.
- The file cannot be read, is empty, is an older `.xls` file or has a password: "The file could not be read. Nothing was saved."

## Match the columns

Heading: "Match the columns in contacts.xlsx". One menu for each field in the app, with every column of the file that holds anything. A column without a heading is "Column C".

| Field             | Needed | Notes                                                               |
| ----------------- | ------ | ------------------------------------------------------------------- |
| Subscriber number | Yes    | Compared exactly, without the spaces around it. A cell may be empty |
| Name              | Yes    | Saved for a new contact. A name in the app never changes            |
| Email             | No     | A cell can hold more than one                                       |
| Address line 1    | No     |                                                                     |
| Address line 2    | No     |                                                                     |
| City              | No     |                                                                     |
| State             | No     |                                                                     |
| ZIP code          | No     |                                                                     |
| Country           | No     |                                                                     |

- A column whose heading is the field's own name, in any capitals, is chosen already. She chooses the rest. When two columns have that heading, she chooses too.
- This step always shows, also when every column is chosen already.
- Not chosen: "Choose a column" for a needed field, "Not in my file" for the others.
- A spreadsheet can have city, state and ZIP code in one column. She then chooses that column for City.
- Under Email: "PayPal payments are matched to people by email. A cell can hold more than one."

Buttons: "Show the contacts", when the needed fields have a column, and "Choose a different file".

## Finding people

For each row, in this order (examples H2 and H6 to H8 and H10):

1. The subscriber number is in the app: that person.
2. An email is in the app: that person, unless the person has another subscriber number. When the name is different, the app asks, because a couple can share an email. Capitals do not count, and a row without a name is not asked about.
3. The name is in the app: the app asks. It never decides by name alone.
4. Otherwise: a new contact.

A person who is found gets the subscriber number if they have none, the emails they do not have, and the address when the row has a street. The whole address is replaced.

## Preview

Heading: "812 contacts to save from contacts.xlsx". Under it, each line only when it applies:

- "3 people already have everything in the file."
- "2 rows have no name. They are left out."
- A warning: "More than one row is for the same person, so nothing is saved for: Peña Fictional. Keep one row in the spreadsheet, then choose the file again."
- A warning: "These emails are on more than one row, or another person in the app has them: home@example.com. The people are saved without them. You can add an email on the donor's page."

Then three parts, each only when it has rows:

- **"Is this the same person?"** Each row says "Same name" or "Same email, different name", and has a menu: "Decide later" (chosen first), "Same person as Alex Sample, alex@example.com" for each person with that email or name, and "A new contact". An email stays with the person who has it, so another answer saves the row without that email. A row she does not decide is left out. She can import the file again later. One person cannot be the answer to two rows.
- **"40 people in the app with new details"**: the name in the app, the name in the file, "Found by" (Subscriber number or Email), and the new details. An address that replaces another shows the old one under it.
- **"772 new contacts"**: the list opens with "Show the new contacts".

Buttons: "Save contacts", only when something would be saved, "Change the columns", which keeps what she chose, and "Choose a different file".

## Saving

A backup is made first, as before a PayPal import (D74). Then everything is saved, or nothing. Names in the app and sent letters never change.

- Saved: "772 contacts added. 40 people updated." with "Back to donors" and "Import another file".
- Failed: "The contacts could not be saved. Nothing was changed." The preview stays.

## Not built here

- Undo, choosing another sheet, splitting or joining columns, and remembering the columns for the next import (D85).
- Removing contacts who are no longer in the spreadsheet.
- Her spreadsheet is only read, never changed.
