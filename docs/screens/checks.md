# Screen: Record checks

Status: built for the demo on 11 December 2026. Not reviewed by the product owner yet.

Sources: the design canvas (layout), `SPEC.md` sections 4.3 and 5.3, and `glossary.md`. Where the canvas and the spec disagree, the spec wins. The differences are listed at the end.

Route: `/checks`. Sidebar label: "Record checks".

Design: artboard `Checks` ("Record checks: match the bank statement").

## Purpose

The editor types in the checks of one bank deposit and sees at once whether they add up to the deposit on the bank statement.

## List of deposit batches

- Title "Record checks" and the button "New deposit batch".
- A table of the batches, newest deposit first: deposit date, number of checks, checks entered, bank statement amount, and how they compare ("Matches the bank statement", "$50.00 short" or "$50.00 more than the bank statement"). "Open" opens a batch to change it.
- Empty state: "No deposit batches yet. Start one when the bank statement arrives."
- After saving: "Saved the deposit batch of Nov 21, 2026: 8 checks, $1,250.00."

## One deposit batch

- Title "New deposit batch", then "Deposit batch: Nov 21, 2026" once the date is entered.
- Help: "Enter each check from the stack. Tab moves to the next field. Enter adds a new row."
- Two fields at the top: "Deposit date" and "Deposit on bank statement".

### The band

The band shows "Checks entered", "Bank statement" and one message. It changes as she types.

| State                        | Message                                                                                        |
| ---------------------------- | ---------------------------------------------------------------------------------------------- |
| No bank statement amount yet | "Enter the deposit amount from the bank statement. The app then compares it with the checks."  |
| The amounts are equal        | "✓ The batch matches the bank statement. You can save it."                                     |
| The checks add up to less    | "$50.00 short of the bank statement. A missing check or a typing mistake is the usual cause."  |
| The checks add up to more    | "$50.00 more than the bank statement. A missing check or a typing mistake is the usual cause." |

### The rows

One row for each check: check date, name on the check, check number, amount and account.

- **Check date:** typed as month/day ("11/02"). A year can be added ("11/02/26"). With no year, the check takes the year of the deposit. If that date would be after the deposit, it is the year before: "12/28" in a deposit of Jan 5, 2027 is Dec 28, 2026 (decision D42).
- **Name on the check:** the field offers the names of the donors the app knows. Capitals do not count.
  - One donor has the name: the row shows "Matched".
  - No donor has the name: the row shows "New donor", and the donor is created when the batch is saved.
  - More than one donor has the name: the row shows a menu, "Choose which one", with each donor and a hint ("pat@example.com, last payment Nov 3, 2026"), and "New donor". The app never picks one (example D5, decision D45).
- **Check number:** optional.
- **Amount:** above zero.
- **Account:** it starts empty, and the editor chooses it for every check. The app does not guess: a $45.00 check can be a subscription or a contribution.
  - An income account, for a check that goes to one account.
  - "Split…", for a check that needs more than one, such as a Patron subscription (example D4).
- "Remove" takes a row away. "Add a check" adds one. Enter moves to the next row and adds one after the last.
- A row with nothing typed is ignored.

Row messages, shown under the row:

- "Enter the check date as month/day, for example 11/02."
- "Enter the deposit date first."
- "Enter the name on the check."
- "More than one donor is named Pat Example. Choose which one this is."
- "Enter the amount, for example 75 or 75.00."
- "Choose an account."

### Saving

- "Save batch" when the batch matches. "Save anyway" when it does not: the batch is saved and Home lists it under "Needs your attention".
- Save stays disabled until the deposit date, the bank statement amount and at least one check are entered, and no row has a message.
- A check with one account is stored as a confirmed payment with one split line.
- A check marked "Split…" is stored as Needs your decision with the reason "This check needs a split. Enter the accounts and amounts." The editor gives it its split lines on the Categorize screen (decision D44).
- The tax year comes from the date on the check. The month comes from the deposit date (decision D41).
- Saving a batch again changes its checks in place. A split check keeps its lines when its amount did not change. When the amount changed, it needs a decision again.
- Under the buttons: "A check with one account counts as categorized when you save. Choose "Split…" for a check that is part subscription and part contribution: it then waits in Categorize payments."
- "Delete this batch" asks first: "Delete this deposit batch? The batch and its checks are removed. This cannot be undone."
- A batch in a closed month cannot be saved, changed or deleted: "November 2026 is closed. Reopen it to change this deposit batch."

## Differences from the canvas

- Not built: a suggested account from the amount, the hint that an amount looks unusual for a donor, "Attach scans", and choosing the tax year by hand.
- On the canvas only the amount of an entered check can be changed. On the screen every field of every row can be changed.
- The canvas has no way to remove a check or a batch. The screen has both.
