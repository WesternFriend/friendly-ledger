# Screen: Import PayPal payments

Status: approved by the product owner on 2 December 2026, with the changes from the review folded in. Built for the prototype, except choosing columns by hand in step 2: a file with a missing column is stopped with the column names, and the mapping menus come later.

Sources: the design canvas (layout and flow), `SPEC.md` sections 4.1, 5.5 and 5.6, and `examples.md` section A. Where the canvas and the spec disagree, the spec wins. The differences are listed at the end.

Route: `/import`. Sidebar label: "Import".

## Purpose

The editor brings one PayPal report into the app, sees what will happen before anything is saved, and can take a whole import back later.

## Steps

The screen is one flow with four steps, shown as a row at the top: **1. Choose file**, **2. Check columns**, **3. Preview**, **4. Import**. Intro text under the title: "Nothing is saved until you choose "Import". You can undo a whole import later."

### 1. Choose file

- One button, "Choose PayPal file", opens the macOS file picker for `.csv` files. The app reads the file and never moves, changes or deletes it.
- Under the button, shown until the first import is done: "Use the file as downloaded from PayPal. Opening and saving it in Excel can change it."
- Below it: the import history (see "Import history").
- Empty state, when nothing was ever imported: "No imports yet. Download the month's report from PayPal, then choose the file here."

### 2. Check columns

The app compares the file's header with the PayPal statement header in `SPEC.md` 4.1. This step is shown only when something needs the editor.

- All required columns found: the step is ticked and skipped.
- Fewer than half of the required columns are found (5 or fewer of the 11): the flow stops with "This file doesn't look like a PayPal statement." and "Choose a different file". The mapping is not shown (example A6a).
- A required column is missing: the flow stops here. Nothing is saved. The screen lists each missing column with a menu of the file's own columns, so the editor can say which one holds it ("Which column has the Transaction ID?"). "Continue" stays disabled until every required column is mapped. The mapping is remembered as a setting and shown again when the header changes.
- Required columns: Date, Time, Time Zone, Description, Currency, Gross, Fee, Transaction ID, From Email Address, Name, Reference Txn ID.
- Optional column, used when present: Invoice ID.
- Never saved: Balance, Bank Name, Bank Account. Bank Name is only checked for being filled in, which marks a transfer to the bank. Not used: Net, Shipping and Handling Amount, Sales Tax.

### 3. Preview

Header: the file name, the date range of its rows, and the number of rows with data ("Nov 1 to Nov 30, 2026 · 112 rows"). A link: "Choose a different file".

Three counts, each with "Show them" to list the rows in a table under the counts ("Hide them" closes it). New payments and duplicates show date, payer, description or Transaction ID, and amount. Rows that are not money in show the row number in the file, the description and the amount. Bank Name, Bank Account and Balance are never shown, and nothing of those rows is stored.

| Count        | Label                       | Text under it                                                                 |
| ------------ | --------------------------- | ----------------------------------------------------------------------------- |
| New payments | "New payments"              | "Will be added to the 2026 records." (the tax year or years of the rows)      |
| Duplicates   | "Already imported, skipped" | "Same PayPal Transaction ID as an earlier import."                            |
| Not money in | "Not money in, skipped"     | "Transfers to the bank and PayPal holds." Lists the Description values found. |

Notices, shown only when they apply:

| When                                                          | Text                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A Description value is not in the app's list, positive amount | "New PayPal type: "Mystery Credit" (1 payment). These go to Needs decision. You can say what the type means in Settings."                                                                                                                                                                                                                                                                                          |
| A Description value is not in the app's list, negative amount | "Not imported, please check: "Mystery Debit" (1 row, -$10.00)."                                                                                                                                                                                                                                                                                                                                                    |
| A row is not in USD                                           | "1 payment is not in US dollars. Its lines are in US dollars, from PayPal's conversion." Without a conversion row: "1 payment is not in US dollars and has no conversion row. It goes to Needs decision." When the file has the conversion row of a payment imported earlier: "1 earlier payment in another currency gets its US dollar amount from this file. The app then suggests its accounts." (example A12b) |
| Rows dated in a closed month                                  | "3 payments are in October, which is closed. Reopen October to import them." These rows are not imported and not counted as new (example A12a).                                                                                                                                                                                                                                                                    |
| A row has no Transaction ID                                   | "1 payment has no PayPal transaction ID. It goes to Needs decision."                                                                                                                                                                                                                                                                                                                                               |
| A Transaction ID that Excel turned into a number              | "1 row was not imported: This ID looks changed by Excel. Import the original file from PayPal."                                                                                                                                                                                                                                                                                                                    |
| A row cannot be read (bad date or amount)                     | "2 rows could not be read", with the row numbers and the reason. Import stays possible for the other rows.                                                                                                                                                                                                                                                                                                         |
| The seeded Description values are still unconfirmed           | No notice. This is a setting, not a problem with the file.                                                                                                                                                                                                                                                                                                                                                         |

"What the app suggests for the new payments", with the line "You confirm each one in Categorize payments." One row per group, with a count:

| Group                         | Meaning                                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------------------ |
| Contribution only             | One-time payments with nothing that contradicts a contribution, and recurring contribution plans |
| Subscription only             | A subscription with no contribution part (Basic, Low-income, International)                      |
| Subscription and contribution | Patron subscriptions, split from the price list                                                  |
| Refunds                       | Linked to the original payment when it is found                                                  |
| Needs decision                | No safe suggestion. The most common reasons are listed with counts                               |
| New subscriptions             | Subscription IDs not linked to a plan yet. "You look each one up in PayPal once."                |
| New donors                    | Payers the app has not seen before, and "Possible match" cases                                   |

Buttons: "Back", and the main button "Import 84 payments" (with the real count). When there are no new payments, the main button is disabled and the text says "Nothing new in this file." One exception: a file that brings the US dollar amount of an earlier payment in another currency. The button then reads "Save the US dollar amounts".

Empty rows at the end of the file are skipped without a message.

### 4. Import

- Everything is saved in one step: the import batch, the payments, their suggested split lines, and the new donors. If anything fails, nothing is saved, and the screen says "The import did not finish. Nothing was saved." with the reason in plain words.
- Then: "84 payments imported." with two buttons: "Categorize payments" (main) and "Import another file". An "Undo" message for the import is shown. For a file with dollar amounts only, the heading is "The US dollar amounts are saved.", and with both, a line under the heading says "1 earlier payment now has its US dollar amount."

## Import history

A table under step 1: file name, date imported, date range, new payments, duplicates skipped, and "Undo".

- Undo asks first: "Undo this import? Its 84 payments will be removed." If some are confirmed: "4 payments are confirmed. Their categorization will be lost." It also removes the donors and subscription links the import created (`SPEC.md` 5.6). US dollar amounts the import gave to earlier payments stay: they are PayPal's own figures.
- Undo is not offered when a payment of the batch is in a closed month or a sent letter. The row says why: "This import has payments in a closed month."

## Rules the screen must keep

- Nothing is written before "Import".
- The same file twice adds nothing (examples A5, A7).
- Tax year and date come from the file's own time zone (examples A2).
- No row is imported as income without a known Description role (examples A8, A9).

## Differences from the canvas

- The canvas says "gift" ("All gift", "Subscription + gift"). The glossary word is "contribution".
- The canvas says "You confirm each one in Review". The screen is called "Categorize payments".
- The canvas mentions "your rule "Donate button"". There are no stored rules in v1 (decision D26).
- The canvas says "A backup is made before every import." Backups are postponed until after the prototype (`release.md`), so the prototype does not show this line.
- The canvas reasons use the item title. A PayPal statement has no Item Title column, so reasons come from the amount and the PayPal type.
- Added, not on the canvas: the Excel message, unknown Description values, refunds, new donors, rows that cannot be read.

## Decided in the review

1. "Possible match" donors are decided later, on the Categorize screen.
2. The mapping from step 2 is remembered for the next import.
3. One file per import. A custom statement that covers several months is still one file.
4. When backups are added, the line "A backup is made before every import." comes back (`release.md`).
