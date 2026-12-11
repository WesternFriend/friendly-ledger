# Screen: Close month

Status: approved by the product owner on 11 December 2026 and built for issue #20. Not clicked through by the product owner yet.

Sources: the design canvas (layout), `SPEC.md` sections 4.2 and 7 (screen 5), `examples.md` section G, decisions D27, D30 and D65 to D67, and `glossary.md`.

Route: `/close?month=2026-11`. No sidebar entry: Home's next step button leads here.

Design: artboard `CloseMonth` ("Close month and export for the workbook"). Compared on 11 December 2026: the differences are listed at the end.

## Purpose

When a month is categorized, the editor exports the PayPal sheet she sends the bookkeeper, then closes the month. A closed month can be reopened.

## Which month

The month comes from the address: `?month=2026-11`. Without it, the screen shows the month Home is working on. A month that holds no payments shows "November 2026 has no payments yet." and a link back to Home.

## Layout

From top to bottom:

1. A link "‹ Home".
2. The title "Close November 2026" and one line under it (see "States").
3. On the right of the title: "Export .xlsx" and the main button, "Close November" or "Reopen November".
4. A message under the title, when there is one (see "States").
5. Two panels side by side: "November totals" on the left, and the export preview on the right.

## States

| State                | Line under the title                                                              | Export .xlsx | Main button           |
| -------------------- | --------------------------------------------------------------------------------- | ------------ | --------------------- |
| Open, ready          | "All payments are categorized. Export the PayPal sheet, then close the month."    | On           | "Close November", on  |
| Open, payments to do | "Categorize these payments first. Then you can export the sheet and close."       | Off          | "Close November", off |
| Open, deposit is off | "All payments are categorized. Fix the deposit below before closing the month."   | On           | "Close November", off |
| Closed               | "This month is closed and sent to the bookkeeper. Reopen it to change a payment." | On           | "Reopen November", on |

When "Close November" is off, the reasons are listed under the title, one line each, with a link:

- "12 payments still need to be categorized." Link: "Categorize payments" (`/categorize`). The count includes checks marked "Split…".
- "The deposit of Nov 21, 2026 is $50.00 short of the bank statement." Or "… is $50.00 more than the bank statement." Link: "Open checks" (`/checks`). One line for each deposit with a deposit date in the month whose checks do not add up to the bank statement amount (decision D66). A deposit with no bank statement amount is not compared, so it does not block closing.

When the month holds no saved deposit, an information line, which does not block closing: "No deposits are recorded for November. If checks came in, record them before closing." Link: "Record checks".

## Close and Reopen

- "Close November" closes the month at once. It does not ask first: reopening undoes it.
- After closing, a message under the title: "November is closed. Its payments are locked, so the letters and the export stay in step." The button becomes "Reopen November".
- "Reopen November" opens the month again at once. Message: "November is open again. Export the sheet again after you change a payment."
- Closing does not export, and exporting does not close. The line under the title says the usual order.
- A closed month locks its payments and deposits: Categorize, Record checks and Import refuse changes with their own messages (D27).
- When closing fails, the message is "The month could not be closed. Nothing was changed." Reopening: "The month could not be reopened. Nothing was changed."
- When the reasons changed since the screen opened (for example a payment was imported in another window), closing is refused with the same reason lines.

## November totals

PayPal payments only, from their split lines:

- One row for each account used in the month, by code: "400 · Subscriptions" and the total, `$1,215.00`.
- A row "PayPal fees" with the total of the fees, `-$162.41`, under a line.
- Under the panel: "PayPal payments only. Checks stay in the bank sheet of the workbook."

Payments that are not categorized yet are not in the totals.

## Export preview

- Heading "Export preview" and, on the right, the number of rows: "84 rows".
- A table with the columns of the editor's sheet: date, from / (TO), category, class, amount, PayPal fee. Dates as `11/14/2026` and amounts as `45.00` and `-2.28`, as the sheet shows them.
- Split lines are shown in a muted color, and start with ":: split ::" as text, so the difference does not depend on color.
- Under the table: "Split lines start with ":: split ::" and carry no fee, as in your current sheet."
- When payments are marked as not income: "2 payments marked as not income are not in the sheet." (D65)
- While payments are still to do, the preview shows the categorized payments only, under the line "The preview shows only the payments categorized so far."

## The exported file

Rules in decision D65 and examples G1 to G5:

- One sheet, named "PayPal November 2026", with plain cells: no bold, frozen or sized columns. The first row holds the column names: date, from / (TO), category, class, amount, PayPal fee.
- One row for each split line of each confirmed PayPal payment of the month, in date order, then time, then the order of the lines.
- The first line of a payment carries its PayPal fee. Each further line starts with ":: split :: " before the name, and its fee is 0.
- date: a real date cell, shown as `m/d/yyyy` (D30).
- from / (TO): the donor's name.
- category: the category text that maps to the line's account in the coded-sheet mapping (`SPEC.md` 4.2). An account with no category text gets the code and the name, `420.31 · Special Giving- Major Gifts`.
- class: the line's class, such as `magazine`.
- amount and PayPal fee: number cells shown with two decimals. A refund has negative amounts.
- Checks are never in the sheet (G2).

"Export .xlsx" opens the Mac's save dialog with the name `PayPal November 2026.xlsx`. The file goes where the editor chooses. Nothing is sent over the network.

- After saving: "Saved PayPal November 2026.xlsx." Cancel in the dialog changes nothing and shows no message.
- When saving fails: "The file could not be saved. Choose another folder and try again."

## Home

Home links here (see `home.md`):

- The next step button offers closing once the import and the categorizing are done: "Next step: close and export November". A month without a saved deposit can be closed too.
- A closed month on Home shows "This month is closed and sent to the bookkeeper. Reopen it to change a payment.", with the button "Reopen November".

## Accessibility

- The reasons and messages under the title are in a live region (`role="status"`), so a screen reader hears them after a click.
- A button that is off says why: the reason lines are linked to it with `aria-describedby`.
- The preview is a real table with column headers.

## Open questions for the product owner

- Rows that are not money in today: the column name "from / (TO)" suggests the editor writes money going out with "(TO)". Refunds are written with the donor's name and negative amounts until she says how she writes them.
- Payments marked as not income are left out of the sheet. Does the bookkeeper need them?
- Which category text to use for the accounts that have none yet (410, 420.31, 420.32, 420.33, 430, 450).

## Differences from the canvas

Compared with the artboard `CloseMonth` on 11 December 2026.

- The artboard says "All payments are coded." The screen says "categorized" (glossary).
- The artboard's button is "Export for workbook (.xlsx)". The screen says "Export .xlsx", as in the issue and `SPEC.md` section 7.
- The artboard's closed message says "You can reopen it from Home". Reopen is on this screen and on Home, so the message leaves that out.
- The artboard names the accounts in short ("420 · Individuals"). The screen uses the names from Settings.
- The artboard shows the fee total as a positive `$162.41`. The screen shows it negative, as PayPal and the sheet do.
- Built, not on the artboard: the states with payments to do and a deposit that is off, the reasons and their links, the line about deposits, the messages after export, close and reopen, and the line about payments marked as not income.
