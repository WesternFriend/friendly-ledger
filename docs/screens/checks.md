# Screen: Record checks

Status: built for the demo on 11 December 2026. Changed after the editor's check-in on 11 December 2026: the date on a check has a year and a calendar (decision D61), "Check no." comes before the name, and the line beside Save says what is missing. Also on 11 December 2026: a deposit can have any date, so the earlier checks of the year can be typed in (decision D62), a check already saved is pointed out under its row (example D7), and "Deposit on bank statement" is optional (decision D63). On 3 December 2026 the product owner compared it with the artboard and settled the wording: plain words for what a check was for, a question for two donors with one name, and no "batch" on screen (decision D55). Not clicked through by the product owner yet.

Sources: the design canvas (layout), `SPEC.md` sections 4.3 and 5.3, `examples.md` section D, decisions D41 to D45, D55, D61 to D63 and D90, and `glossary.md`.

Route: `/checks`. Sidebar label: "Record checks".

Design: artboard `Checks` ("Record checks: match the bank statement"). Compared on 3 December 2026: the differences are listed at the end.

Where it stands: Spec page and app in step. "Import checks" (D90) is not tried with the editor's real file yet. Artboard behind: "Import checks", "Subscription type" (D89), column order, the date field (D61), "?", "(optional)", example D7.

## Purpose

The editor types in the checks of one bank deposit and sees at once whether they add up to the deposit on the bank statement.

The docs and the code call the group of checks a "deposit batch" (`glossary.md`). The screens say "deposit". The word "batch" is never shown.

## List of deposits

- Title "Record checks" and the button "New deposit".
- A table, "Deposits", newest deposit first: deposit date, number of checks, checks entered, bank statement amount, and how they compare ("Matches the bank statement", "$50.00 short" or "$50.00 more than the bank statement"). A deposit saved without a bank statement amount shows "Not entered" and "Not compared", with no ✓ or ⚠. "Open" opens a deposit to change it.
- Empty state: "No deposits yet. Start one with New deposit." (It no longer waits for the bank statement: the amount is optional, decision D63.)
- After saving: "Saved the deposit of Nov 21, 2026: 8 checks, $1,250.00."

## One deposit

- Title "Record checks". Under it the heading "New deposit", or "Deposit of Nov 21, 2026" for a saved one.
- Help: "Enter each check from the stack. Tab moves to the next field. Enter adds a new row."
- Two fields at the top: "Deposit date" and "Deposit on bank statement (optional)".
- "Deposit on bank statement" is optional (decision D63). With it, the app compares the checks with the bank statement. Without it, the deposit is saved and not compared. She can add the amount later by opening the deposit again.
- The deposit date can be any date, also in an earlier month of the year. The checks of January to November 2026 are typed in this way, one deposit at a time, with each deposit's real date (decision D62). Only a closed month refuses a deposit.
- Beside "Deposit on bank statement", a small "?" button. Pointing at it or moving to it with Tab shows: "Type the deposit total from the bank statement, if you have it. The app adds up the checks you enter and compares the two, so a missing check or a typing mistake shows before you save. Without it, the deposit is saved but not compared." Escape hides it. (Added because the editor and the developer took the field for a total the app works out, at the check-in on 11 December 2026.)

### The band

The band is a row of its own under the two fields. It shows "Checks entered" and one message, and changes as she types. It does not repeat the bank statement amount: the field above shows it.

| State                                         | Message                                                                                                                               |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| No bank statement amount                      | "Not compared with the bank statement. Type the deposit on the bank statement to compare it with the checks." Neutral, not a warning. |
| A bank statement amount that is not an amount | No message. The line beside Save asks for an amount.                                                                                  |
| The amounts are equal                         | "✓ The checks match the bank statement. You can save them."                                                                           |
| The checks add up to less                     | "$50.00 short of the bank statement. A missing check or a typing mistake is the usual cause."                                         |
| The checks add up to more                     | "$50.00 more than the bank statement. A missing check or a typing mistake is the usual cause."                                        |

### The rows

One row for each check. The columns: "Date on the check", "Check no.", "Name on the check", "Amount" and "What it was for".

- **Date on the check:** a date field with month, day and year, like "Deposit date". It can be typed or chosen from the calendar. The app does not work out the year (decision D61).
- An empty date field looks empty. A date that is only partly typed stays visible. (The Mac shows today's date in gray in an empty date field, which looked like a date already entered and kept Save disabled with no reason given.)
- **Name on the check:** the field offers the names of the donors the app knows. Capitals do not count. A label beside the name says who the check goes to:
  - "Existing donor": one donor has the name.
  - "New donor": no donor has the name. The donor is created when the deposit is saved.
- **Check no.:** optional.
- **Amount:** above zero.
- **What it was for:** see below.
- "Remove" takes a row away. "Add a check" adds one. Enter moves to the next row and adds one after the last.
- A row with nothing typed is ignored.

### Import checks

The button "Import checks", above the rows of a deposit, fills rows from a file (example D9, decision D90). Beside it: "Adds the checks of this deposit from an Excel (.xlsx) or CSV file. The first row must have the headings."

One file is for one deposit. In an Excel file the app reads the first sheet only.

After she chooses a file, a dialog opens: "Match the columns in checks.xlsx". One menu for each field, with every column of the file that holds anything:

| Field             | Needed | Headings the app chooses by itself |
| ----------------- | ------ | ---------------------------------- |
| Date on the check | Yes    | "Date on the check", "Date"        |
| Check no.         | No     | "Check no.", "Check number"        |
| Name on the check | Yes    | "Name on the check", "Name"        |
| Amount            | Yes    | "Amount"                           |

- Capitals do not count. When two columns fit one field, she chooses.
- Not chosen: "Choose a column" for a needed field, "Not in my file" for "Check no.".
- Under the menus: "Choose the columns for the date, the name and the amount to continue." When they are chosen: "Nothing is saved until you save the deposit."
- Buttons: "Add 8 checks" and "Cancel".

The checks are added under the rows she already typed. Then: "8 checks added from checks.xlsx. Not saved yet. Look at each row and choose what the check was for." Each row then works as if she typed it, with the same labels, messages and notes.

- "What it was for" is not read from the file. She chooses it for every check (decision D44).
- A date the app cannot read for certain, such as one without a year, stays empty. An amount it cannot read stays as it is in the file. The row then asks for it.
- Accented letters are lost: "Some letters in this file cannot be read, such as é or ñ. No checks were added. Save the spreadsheet as an Excel (.xlsx) file and choose the new file."
- The file cannot be read: "The file could not be read. No checks were added."

### What it was for

A menu in plain words (example D6). It starts at "Choose…", and the editor chooses for every check. The app does not guess: a $45.00 check can be a subscription or a contribution (decision D44).

| Choice                                        | The check goes to                                           |
| --------------------------------------------- | ----------------------------------------------------------- |
| A contribution                                | The account for a contribution from a person (420)          |
| A contribution from a meeting or organization | The account for a contribution from an organization (420.2) |
| A subscription                                | 400 · Subscriptions                                         |
| A book purchase                               | 465 · Sales - Backlist                                      |
| Other account…                                | Any income account, chosen from a second menu               |
| Split… (decide in Categorize)                 | No account yet, for a check that needs more than one (D4)   |

- Under the menu, small: the account of the choice, "420 · Contributions- Individuals". For "Split…": "Saved as "Needs your decision"."
- The first two choices follow the accounts chosen in Settings.
- "Other account…" shows a second menu, "Choose an account", with every income account by code and name. A saved check whose account has no plain-word choice opens as "Other account…" with that account chosen.

### Subscription type

While the account of a row is one for subscriptions, a line under it has the menu "Subscription type" (example D8, decision D89). It starts at "Not chosen yet" and lists the subscriptions of the price list. It is optional. The app does not fill it in, as with "What it was for". A "Split…" check gets its type on Categorize.

### Two donors with one name

The app never picks one (example D5, decision D45). Under the row it asks: "Two donors are named Pat Example. Which one wrote this check?"

- One choice for each donor, with a hint: "pat@example.com · last paid Nov 3, 2026". A donor with no email shows only the last payment, and one with no payments "no payments yet".
- The last choice is "A new donor".
- Nothing is chosen at the start. Save stays disabled, and beside it: "Choose who wrote the Pat Example check first."
- The question stays under the row after she chose, so she can change the answer.

### Row messages

Shown under the row:

- "Enter the date on the check, with the year."
- "Enter the name on the check."
- "Enter the amount, for example 75 or 75.00."
- "Choose what the check was for." Also shown while "Other account…" has no account yet.

### A check that may be entered twice

Typing months of checks by hand makes it easy to enter one check twice (example D7, decision D62). Under a row, the app points out a check with the same check number and the same donor as another check:

- A check already saved, in any deposit: "Check no. 1042 from Alex Sample is already saved, in the deposit of Mar 3, 2026. If it is the same check, remove this row." With more than one, the earliest deposit is named.
- An earlier row of this deposit: "Check no. 1042 from Alex Sample is already in this deposit, as check 2. If it is the same check, remove this row." Only the later row says it.

Shown as "⚠ Check 4:" and the text, in a row of its own under the check, like a row message but in the style of a note.

- The same donor is the donor the row goes to: the one donor with the name, or the one the editor chose between namesakes. A row for a new donor never matches a saved check. Two rows of this deposit for the same new name are one new donor, so they match each other. A row still waiting for the choice between namesakes matches nothing until she chooses.
- Check numbers are compared as typed, without the spaces before and after. "1042" and "01042" are different numbers. A row with no check number never matches.
- A saved deposit that is opened again is compared with the other deposits only. Its own rows are compared with each other, as they are now on the screen, so a check is never compared with itself.
- It is a note, not a block. Two checks with one number from one donor are almost always a mistake, but the editor decides. Save stays enabled. There is no question to confirm: the screen asks nothing before "Save anyway" either, and the note stays under the row until the row changes.
- While a note shows, Save says "Save anyway". When nothing else is missing, the line beside it says: "Check 4 may be entered twice. Look at the note under it before you save." With more: "3 checks may be entered twice. Look at the notes under them before you save." A row far down the list can be out of sight when she clicks Save, so the line names it.

### Saving

- "Save checks" when the checks match the bank statement and no check may be entered twice. "Save anyway" when a check may be entered twice (see above), or when they do not match: the deposit is saved and Home lists it under "Needs your attention" ("1 deposit does not match the bank statement").
- Save stays disabled until the deposit date and at least one check are entered, and no row has a message or an open question. The bank statement amount is not needed (decision D63). A deposit without it says "Save checks", like one that matches.
- While Save is disabled, the line beside the buttons says the first thing missing:

  | What is missing                               | Line                                                                                            |
  | --------------------------------------------- | ----------------------------------------------------------------------------------------------- |
  | The deposit date                              | "Enter the deposit date to save."                                                               |
  | A bank statement amount that is not an amount | "Enter the deposit on the bank statement as an amount, for example 1250.00, or leave it empty." |
  | The choice between two donors                 | "Choose who wrote the Pat Example check first."                                                 |
  | A row has a message                           | "Fix the checks marked ⚠ to save."                                                              |
  | A check                                       | "Enter at least one check to save."                                                             |

- When nothing is missing and no check may be entered twice, the line is: "Checks with one choice are confirmed when saved. "Split…" checks go to Categorize."
- A check with one account is stored as a confirmed payment with one split line.
- A check marked "Split…" is stored as Needs your decision with the reason "This check needs a split. Enter the accounts and amounts." The editor gives it its split lines on the Categorize screen (decision D44).
- The tax year comes from the date on the check. The month comes from the deposit date (decision D41).
- Saving a deposit again changes its checks in place. A split check keeps its lines when its amount did not change. When the amount changed, it needs a decision again.
- "Cancel" leaves without saving.
- "Delete this deposit" asks first: "Delete this deposit? The deposit and its checks are removed. This cannot be undone." The buttons are "Delete deposit" and "Keep it".
- A deposit in a closed month cannot be saved, changed or deleted: "November 2026 is closed. Reopen it to change this deposit."

## Differences from the canvas

Compared with the artboard `Checks` on 3 December 2026.

- The artboard has the help line "Enter the checks from one bank deposit. The total should match the deposit on your bank statement." under the title. The screen has that kind of line on the list of deposits, and "Enter each check from the stack…" on a deposit.
- When the checks do not match, the band on the artboard ends with "Usually a missing check or a typing mistake." The screen says "A missing check or a typing mistake is the usual cause."
- On the artboard the line beside Save is shown only while the question about a donor is open. The screen shows the shorter line the rest of the time.
- The artboard names the accounts in short ("420 Contributions"). The screen uses the names from Settings.
- The artboard has the columns in the order date, name, check no. The screen has date, check no., name (the editor's check-in, 11 December 2026).
- The artboard shows the check date as "11/02". The screen has a date field with a year and a calendar (decision D61).
- The "?" beside "Deposit on bank statement" is not on the artboard.
- On the artboard "Deposit on bank statement" is needed. On the screen it is optional (decision D63).
- The note under a check that may be entered twice is not on the artboard (example D7).
- "Import checks" is not on the artboard.
- Built, not on the artboard: every field of every row can be changed, "Add a check" and "Remove", the list of deposits, "Cancel", "Delete this deposit", the messages under a row, and the closed month.
- Not built: "Attach scans", choosing the tax year by hand, and marking an amount that is unusual for a donor (outside the MVP, and no longer on the artboard).
