# Screen: Year-end letters

Status: built on 11 December 2026 for issue #25. "Export the year" added on 12 December 2026 for issue #15. Printing, the recipient list and "Mark as sent" added on 12 December 2026 for issue #26.

Sources: `SPEC.md` sections 3.2, 4.4, 4.5, 6 and 7 (screen 6), decisions D9, D11, D13, D16, D24, D28, D37, D54 and D76, examples E and F, and `glossary.md`. Where the canvas and the spec disagree, the spec wins. The differences are listed at the end.

Route: `/letters`. Sidebar label: "Year-end letters".

Design: artboard `Letters` ("Year-end letters: pre-flight and list"). Compared on 11 December 2026: the artboard is behind. See "Differences from the canvas".

Where it stands: Built (#25, #26), with "Export the year" (#15). Artboard behind: see the spec page.

## Purpose

The editor sees who gets a letter for the tax year, checks that the year is ready, and opens each letter to read it. Then she saves the letters as one PDF, prints and mails them, and marks them as sent. She can also save the recipient list for her address database.

The editor can also export every categorized payment of the year to a spreadsheet (see "Export the year").

## Layout

From top to bottom:

1. Title "Year-end letters for 2026", with the year menu beside it when more than one tax year holds payments. On the right: the button "Export the year".
2. The line: "Export the year" saves every categorized payment of 2026 as an Excel file (.xlsx). It has money in and money out, PayPal and checks, one row per split line.
3. The message after an export, when there is one.
4. The line "One letter for each donor, with their contribution total for 2026. The letters are built from the payments you have categorized."
5. The rule, as one line: "Who gets a letter: every donor whose 2026 contribution total is more than $0.00." There is no setting for it (D54, D72).
6. Two columns: "Before you send" on the left, the letter list on the right. In a narrow window the checklist comes first.

## Tax year

The year shown at the start is last year, because letters for a year go out in January of the next. When last year holds no payments, it is the latest year that does. The menu lists every tax year that holds payments, newest first.

A payment's tax year is the one stored with it (`payments.tax_year`). For PayPal it comes from the date in the payment's own time zone (D16). For a check it is the date on the check (D29). The screen never works out a year from a date again.

## Who gets a letter

A donor gets a letter when their contribution total for the year is more than $0.00 (D54, D72).

The contribution total is the sum of the donor's split lines whose account counts as a contribution on letters:

- Only confirmed payments count. Payments that are suggested or need a decision are counted in the checklist instead.
- A refund counts in the tax year of the payment it takes back, and takes from that payment (D28). A $100.00 contribution refunded in full adds nothing (E10, C1).
- The PayPal fee never reduces the total (B12).
- Every account whose letter role is a contribution counts, for the donor who paid it: 420, 420.2, 420.31, 420.32 and 420.33. Every donor with a contribution gets a letter, organizations included (D69). The app has no special handling for them. The editor decides whether to print or send each letter.
- Amounts come only from the split lines saved when the payment was categorized. A later change to the price list never changes them.
- The rule looks at the line, not at the donor (D37).

Donors that were merged count as the donor they were merged into.

The letter goes to the payer, the donor of the payment (`SPEC.md` 3.2).

## Which version

| Version | Name on screen          | When                                                                                                    |
| ------- | ----------------------- | ------------------------------------------------------------------------------------------------------- |
| 1       | Contributions only      | No payment of the year has both a value part and a contribution part.                                   |
| 2       | Includes a subscription | At least one payment has both, whatever the amount (D24, E11). A refund is taken off its payment first. |

The value part is the lines whose account has the letter role "value" (400).

## Before you send

A checklist. Each item has a mark with its own shape, with its word shown under it ("To do", "Done", "Check", "Information"), so it does not depend on color.

| Item                         | Mark when open  | Blocks printing | Mark when done |
| ---------------------------- | --------------- | --------------- | -------------- |
| Payments still to categorize | ✕ "To do"       | Yes             | ✓ "Done"       |
| What a donor received        | ✕ "To do"       | Yes             | not shown      |
| Possible matches             | ? "Check"       | No              | not shown      |
| Donors with no address       | i "Information" | No              | not shown      |

"Blocks printing": while such an item is open, the PDFs cannot be saved and the letters cannot be marked as sent (see "Printing and sending"). Previewing a letter and the recipient list are never blocked.

### Payments still to categorize

Counts the payments of the tax year that are suggested or need a decision, with the same year rule as the totals: a refund counts in the tax year of the payment it takes back (D68). Excluded payments ("Not income") do not count.

- Open: "**12 payments** from 2026 are not categorized yet. Their contributions are not in the totals below. Open Categorize payments, confirm or decide each one, then come back here." Link: "Categorize payments".
- Done: "All 2026 payments are categorized."

### What a donor received

A payment with a value part and a contribution part needs the words for what the donor received (D21). They come from the subscription type the editor chose (D89), or else the plan its subscription ID is linked to, or else the plan the app suggested. A payment split by hand, such as a Patron subscription paid by check (D4), has only the type she chose. The words are read from the plan each time a letter is shown, so a change to a plan's words changes the letters that are not sent yet. `allocations.value_description` is not used yet. Words that are empty or only spaces count as missing.

- Open: "**1 payment** includes a subscription, but the app does not know what the donor received. Its letter cannot say it." Under it, one line for each payment: "Pat Example · $90.00 on Mar 3, 2026". Each line opens the payment on Categorize.
- The item says "Open the payment and choose the subscription type."
- Shown only when at least one such payment exists.

### Possible matches

A donor created at import with the same name as another donor and a different email is marked "Possible match" until the editor answers on Categorize payments (`SPEC.md` 5.5). If they are one person, each donor would get a letter with part of the total. This is the same rule as "Needs your attention" on Home.

- "**2 donors** may be the same person as another donor with the same name. One person with two donors gets two letters, each with part of the total. Open Categorize payments and answer "Same person" or "New donor" for each." Under it, the names. Link: "Categorize payments".
- Only when that donor or the donor it may match gets a letter.
- Two donors the editor called different people are not listed.

### Donors with no address

- "**7 donors** have no address. Their letters leave the address out." (`SPEC.md` 4.4: a missing address never blocks a letter.)
- Only donors who get a letter.

### Under the checklist

- While an item that blocks printing is open: "You can read every letter now. Printing waits until the items marked To do are done."
- When none is open: "The letters are ready."

## Letter list

Heading: "148 letters", or "1 letter". Under it: "Total of all letters: $12,345.00".

| Column             | Shows                                             |
| ------------------ | ------------------------------------------------- |
| Donor              | The donor's name.                                 |
| Contribution total | `$1,250.00`, right aligned                        |
| Version            | "Contributions only" or "Includes a subscription" |
| Address            | "Yes" or "None"                                   |
| Status             | "Draft", or "Sent on Jan 12, 2027"                |

- Sorted by donor name, A to Z.
- The donor name is a link to the letter's preview (`letter-preview.md`). The whole row does not take clicks, so the keyboard order stays one link per row.
- Under the table: "Open a letter to read it as it will be printed."
- A sent letter shows the total and the version it was sent with, from its stored copy. It stays in the list even when a later change would give the donor another total or no letter.

Empty state, when no donor gets a letter: "No donor has a contribution in 2026 yet. Letters appear here when payments are categorized as contributions." With a link "Categorize payments".

## Printing and sending

Three buttons above the letter list, in this order (D76):

1. **"Save letters for printing (PDF)"**: one PDF with every letter that is not sent yet, in the order of the list. Each letter starts on a new page. The suggested file name is "Letters 2026.pdf". The Mac's save dialog asks where to save it.
2. **"Save recipient list (CSV)"**: see "Recipient list".
3. **"Mark as sent…"**: see "Mark as sent".

Buttons 1 and 3 are disabled while an item that blocks printing is open (the line under the checklist says why), and when every letter is sent. Then the line under the buttons says "Every 2026 letter is sent."

The PDF is made on the Mac, with no network (`privacy.md`). It is black on white in every theme, with no highlight. The letter is set in Times, so the line breaks can differ from the screen (D76). A letter that does not fit on one page goes on to a second.

After a save:

- "Saved Letters 2026.pdf." with the name the editor chose.
- When she cancels the dialog, nothing is shown.
- When it fails: "The PDF could not be saved. Nothing was changed."
- When a letter holds a character Times cannot print: "The letter for Pat Example has a character the PDF cannot print: "ễ". Change it on the donor page, then try again." No file is saved (D76).

### Recipient list

A CSV file with one row for each donor who gets a letter, sent or not, in the order of the list (`SPEC.md` 4.4). The editor uses it with her address database for envelopes. The suggested file name is "Letter recipients 2026.csv".

| Column             | Shows                                                                               |
| ------------------ | ----------------------------------------------------------------------------------- |
| Name               | The donor's name. For a sent letter, the name it was sent with.                     |
| Email              | The donor's emails, joined by "; ". Empty for a donor with no email (a check).      |
| Contribution total | `1250.00`: dollars and cents, no dollar sign or comma, so a spreadsheet can add it. |
| Letter version     | "Contributions only" or "Includes a subscription".                                  |

The file is UTF-8 and starts with a byte-order mark, so Excel on the Mac reads accented names correctly. The first row holds the column names. A value with a comma, a quote or a line break is put in quotes, as CSV does. Saved messages: "Saved Letter recipients 2026.csv." and "The recipient list could not be saved. Nothing was changed."

### Mark as sent

"Mark as sent…" marks every letter of the year that is not sent yet. The editor uses it after she has printed and mailed the letters. It first asks:

> **Mark 148 letters as sent?**
> Each letter keeps the copy it has now, dated today, December 12, 2026. A sent letter never changes, and its payments can no longer be changed on Categorize payments. This cannot be undone.
>
> [Mark as sent] [Cancel]

The copy is dated the day the letters are marked as sent. A PDF printed earlier shows the day it was printed. That is fine: sending takes time after printing (decided by the product owner on 12 December 2026).

Then, for each letter, the app stores its copy (`letters.snapshot`) with the date, the status `sent` and the method `paper`. The list shows "Sent on Dec 12, 2026". The message: "148 letters are marked as sent." When it fails: "The letters could not be marked as sent. Nothing was changed."

A sent letter never changes. A later change to the donor, to Settings or to a plan's words does not change it. Its payments are read-only on Categorize payments ("This payment is in a letter that was sent."). A payment that was not counted in the letter, such as one imported later, stays open.

A letter for a donor that appears after the others were sent (for example after a late payment is categorized) is "Draft". The PDF and "Mark as sent" then hold only that letter.

## Export the year

Decision D79, example J1. The button exports the year shown in the year menu. It is there whatever the checklist says, and also when no donor gets a letter.

- It opens the Mac's save dialog with the name `Payments 2026.xlsx`. The file goes where the editor chooses. Nothing is sent over the network.
- One sheet, "Payments 2026", with plain cells. The first row holds the column names: Date, Source, Name, Account, Class, Amount, Fee, Check number.
- One row for each split line of each confirmed payment of the tax year, PayPal and checks, money in and money out, in date order, then time, then the order of the lines.
- Date: a real date cell, shown as `m/d/yyyy`. For a check, the date on the check.
- Source: "PayPal" or "Check".
- Name: the donor's name, or the payer's name from PayPal when there is no donor.
- Account: the code and the name from Settings, `420 · Contributions- Individuals`.
- Amount and Fee: number cells with two decimals. Money out and refunds are negative. The payment's fee is on its first line and 0.00 on the others, so the column adds up to the year's fees.
- Check number: empty for PayPal.
- The tax year is the one stored with each payment. A refund is in its own tax year here, not in the year of the payment it takes back as on the letters.
- Payments not categorized yet, and payments marked as not income, are not in the file. The checklist counts the payments still to categorize.

Messages:

- After saving: "Saved Payments 2026.xlsx." Cancel in the dialog changes nothing and shows no message.
- When the year has no categorized payment: "No payments from 2026 are categorized yet. There is nothing to export." No dialog opens.
- When saving fails: "The file could not be saved. Choose another folder and try again."
- The messages are in a live region (`role="status"`). The line under the title is linked to the button with `aria-describedby`.

## Loading and errors

- While loading: "Loading the letters…"
- When the data cannot be read: "The letters could not be loaded. Nothing was changed." with "Try again".

## Not built here

- Corrected letters for a letter already sent (D70, D72).
- A separate PDF for each donor in one step. The Letter preview saves one donor's PDF.
- Undoing "Mark as sent".
- Listing each payment under the total (the setting `letter_list_payments`): off as set up, and not built.
- The letter wording editor and the signature image: Settings, not built.

## Defaults

The product owner approved these on 11 December 2026:

1. **A payment with a value and a contribution but no plan** (a Patron check, D4): a "To do" item in the checklist, as above. The editor fixes it with "Subscription type" on Categorize (D89, 22 December 2026).
2. **The tax year at the start:** last year, or the latest year with payments.
3. **The refund rule:** a refund counts in the tax year of the payment it takes back (D28, D68). The "effect on the letter" on the Categorize screen counts a refund in its own year. The two differ only for a refund in January of a December payment.

Removed for simplicity on 11 December 2026, after the product owner's review:

- The checklist item "price list confirmed" (`SPEC.md` section 7) and its button. Letters use the amounts saved when each payment was categorized, so a later price change cannot change a letter.
- Settings that left organizations out of letters. Organizations are treated like any donor (D69).

## Differences from the canvas

| The artboard shows                                                   | This page says                                                                     |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| "Everyone who gave a gift", "Gifts", "gift portion"                  | "contribution", the glossary word                                                  |
| A choice between "Everyone" and "Only a single gift of $250 or more" | One line with the rule and a link to the setting (D54: no minimum)                 |
| "Review" under the payments item                                     | "Categorize payments", the screen name                                             |
| "Export PDFs for printing" and "Export recipient list (CSV)"         | "Save letters for printing (PDF)", "Save recipient list (CSV)" and "Mark as sent…" |
| No year export                                                       | "Export the year" beside the year menu (D79)                                       |
| Columns "Send by", "Goods value", statuses Ready and Sent            | Columns Version and Address. Statuses "Draft" and "Sent on …"                      |
| "Letter template and signer set" as a done item                      | Not an item: the template and the signer are seeded and always set                 |
| No item for a payment with no plan                                   | The item, as above                                                                 |
| "2026 subscription values confirmed. View price list"                | Not an item: removed for simplicity, see "Defaults"                                |
| "Compare" link for duplicates                                        | A link to Categorize payments, where the question is answered                      |
