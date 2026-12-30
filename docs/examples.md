# Worked examples

Each example gives an input and the exact expected result. They define correct behavior and should become unit or integration tests. All names, emails and IDs are fake.

If code and an example disagree, the example is right, unless `SPEC.md` was changed later. In that case, update the example in the same change.

Prices and accounts are from `SPEC.md` (2026 price list, chart of accounts). Money is shown in dollars here and stored as integer cents in the app.

---

## A. Parsing the PayPal CSV

### A1. Amounts

| CSV value     | Column  | Stored as (cents)           |
| ------------- | ------- | --------------------------- |
| `15`          | Gross   | 1500                        |
| `15.00`       | Gross   | 1500                        |
| `-0.80`       | Fee     | -80                         |
| `"12,345.67"` | Balance | not stored (column ignored) |
| `1,250.00`    | Gross   | 125000                      |

### A2. Dates and tax year

The `Time Zone` column is `America/Los_Angeles`. The date and time in the file are already local to that zone, so no conversion is needed.

| Date       | Time       | Stored date | Tax year |
| ---------- | ---------- | ----------- | -------- |
| `9/8/26`   | `4:05:00`  | 2026-09-08  | 2026     |
| `12/31/26` | `23:30:00` | 2026-12-31  | 2026     |
| `1/1/27`   | `0:15:00`  | 2027-01-01  | 2027     |

Wrong: converting `12/31/26 23:30` to UTC (2027-01-01 07:30) and assigning tax year 2027.

### A3. Empty rows

A file with 1 data row followed by 46 rows of only commas imports **1** payment and reports no errors.

### A4. Subscription ID

Row with `Description` = `Subscription Payment` and `Reference Txn ID` = `I-TEST00000001`: stored with `reference_txn_id = I-TEST00000001`, recognized as a subscription payment.

### A5. Importing the same file twice

First import of a file with 84 payments: 84 new.
Second import of the same file: 0 new, 84 "already imported, skipped (same Transaction ID)". No payment exists twice.

### A6. Missing column

A CSV without a `Transaction ID` column: import stops before saving anything and shows the column mapping step. Nothing is written to the database.

### A6a. A file that is not a PayPal statement

A file where fewer than half of the required columns are found (5 or fewer of the 11), for example a bank export.
Expected: "This file doesn't look like a PayPal statement." The column mapping step is not shown, and nothing is saved.

### A7. Row with no Transaction ID

A row with money in `Gross` but an empty `Transaction ID`: the payment is imported with status **Needs your decision** and the reason "No PayPal transaction ID." It is never suggested or confirmed automatically.

Importing the same file again: the row has the same date, time, gross and email as the stored one, so it is skipped as already imported. It does not exist twice.

### A8. Rows that are not money in

A file with one `General Withdrawal` row (gross -$1,500.00) and one `Subscription Payment` row: **1** payment is stored. The preview says "1 row is not money in" and lists `General Withdrawal`. Importing the file again counts the withdrawal again; nothing is stored for it either time.

### A9. Description value the app does not know

- `Mystery Credit`, gross $30.00: stored with status **Needs your decision** and the reason "PayPal type not recognized." The preview names `Mystery Credit` as a new value.
- `Mystery Debit`, gross -$10.00: a payment out (example A14). Stored with status **Needs your decision**, no donor.

### A10. Reference Txn ID

- `I-TEST00000001`: a subscription ID.
- `FAKE0000000000004` (anything not starting with `I-`): the Transaction ID of the parent payment, for example the original payment of a refund.

### A11. A file that Excel saved again

PayPal writes `09/08/2026`, `04:05:00` and `15.00`. After Excel saves the file, the same row has `9/8/26`, `4:05:00` and `15`, and the file ends with rows of only commas. Both files import the same payment: 2026-09-08, 1500 cents.

A row whose Transaction ID reads `1.23457E+16`: the row is not imported. The preview lists it with the reason "This ID looks changed by Excel. Import the original file from PayPal." The other rows of the file import as usual.

### A11a. Transfer to the bank

A row with `Bank Name` and `Bank Account` filled in and a Description value the app does not know: counted as not money in, not stored. The bank name and account are never saved, for this row or any other.

### A12. Donor matching at import

Stored donor "Taylor Fictional" with the email `taylor@example.com`.

| Row's name       | Row's email            | Result                                                           |
| ---------------- | ---------------------- | ---------------------------------------------------------------- |
| Taylor Fictional | `Taylor@Example.com`   | Same donor, automatically (emails match whatever their capitals) |
| Taylor Fictional | `taylor.f@example.com` | "Possible match" with Confirm / New donor. Never automatic       |
| Tyler Fictional  | `taylor@example.com`   | Same donor, automatically (the email decides)                    |
| Someone New      | `new@example.com`      | A new donor is created                                           |

### A12a. Rows in a closed month

October 2026 is closed. A file holds 3 new payments dated in October and 40 dated in November.
Expected: the 40 November payments are imported. The 3 October payments are not. The preview says: "3 payments are in October, which is closed. Reopen October to import them."

After October is reopened, importing the same file again adds the 3 payments and skips the 40 as duplicates.

### A13. Undoing an import

A batch of 10 payments created 6 donors. 4 payments are confirmed, and confirming them created 2 subscription links. One of the 6 donors also has a payment from an earlier batch.

Undo: the dialog says "4 payments are confirmed. Their categorization will be lost." After undo, the 10 payments, 5 donors and 2 subscription links are gone. The donor with the earlier payment stays.

If one of the 10 payments is in a closed month, undo is not offered: "This import has payments in a closed month.

### A14. A payment out

A row `Express Checkout Payment`, gross -$49.00, fee $0.00, name "Sample Web Hosting", email `billing@samplewebhosting.example.com`, dated Dec 18, 2026. "Express Checkout Payment" has the role income, but the amount is negative (decision D78).

Expected at import:

- Stored as a payment out: gross -4900 cents, no donor, status **Needs your decision**, reason "Payment out of the PayPal balance. Choose the expense account." No donor is created for "Sample Web Hosting".
- The preview counts it among the new payments, and lists it under "Needs your decision" as "Payment out".

Expected on Categorize:

- The heading reads "What was this payment out of $49.00 for?" The answers are the active expense accounts, one card each, for example "Maintenance Technical/Web" with the accounts line "630.41 Maintenance Technical/Web -$49.00" and "Not on a letter". The split editor lists only expense accounts.
- Confirming "Maintenance Technical/Web" stores one line: 630.41, -4900 cents. Confirming with an income account, such as 420, is refused.

Expected on letters: nothing changes. No donor has this payment, and no contribution total includes it.

Not payments out: a refund or chargeback (section C), and a row that is not money in, such as `General Withdrawal` (A8) or a row with Bank Name filled in (A11a).

---

## B. Suggestions and splits

Source labels on split lines: **Suggested** (by price or type), **Linked plan**, **You decided**, **Imported from spreadsheet**.

### B1. Patron Print, subscription not linked yet

Input: `Subscription Payment`, gross $90.00, fee -$2.28, `Reference Txn ID` = `I-TEST00000002` (not linked to any plan).

Expected suggestion:

| Account                        | Class    | Amount | Letter role  |
| ------------------------------ | -------- | ------ | ------------ |
| 400 Subscriptions              | magazine | $45.00 | value        |
| 420 Contributions- Individuals | magazine | $45.00 | contribution |

Reason shown: "$90.00 is the Patron print subscription price, which splits 50% subscription and 50% contribution." Reasons always use the plan's short name, as the Price list shows it, with "the" before it. PayPal's name of the plan is only in "Details". A reason gives the clue and does not repeat the question in the heading.
Status: Suggested.

When the editor confirms: status becomes Confirmed, and `I-TEST00000002` is linked to Patron Subscription - Print. "Undo" of that confirm puts the payment back to Suggested and removes the link it created. A link that existed before the confirm stays.

### B2. The next renewal of the same subscription

One year later, a payment of $90.00 with `Reference Txn ID` = `I-TEST00000002`.
Expected: the same split, suggested from the linked plan. Reason: "The PayPal subscription is linked to this plan, and $90.00 is its price."

### B3. Price that two products share

Input: subscription payment of $39.00, not linked. Both Basic Subscription - PDF and International Subscription - PDF cost $39.00.
Expected: 400 Subscriptions $39.00, no contribution. Reason: "$39.00 is the price of the Basic PDF subscription and the International PDF subscription." The result is the same for either product, so the app does not ask which one. It may ask the editor to link the subscription to a plan, but the split does not wait for it.

If two plans share a price but split it differently, the app cannot choose: status **Needs your decision**, with the reason "$39.00 is the price of the A and the B, which split differently."

### B4. Basic subscription

Input: subscription payment of $45.00.
Expected: 400 Subscriptions $45.00. No contribution. Reason: "$45.00 is the Basic print subscription price." This payment never causes a letter.

### B5. Monthly donation plan

Input: subscription payment of $15.00, `I-TEST00000003`, linked to the plan "Monthly donation ($15)" with kind `recurring_donation`.
Expected: 420 Contributions- Individuals $15.00.

Before it is linked, $15.00 equals the price of the plan "Monthly donation ($15)", so it is suggested as 420 $15.00 with the reason "$15.00 is the Monthly $15 contribution price." Confirming links the subscription to that plan.

### B5a. Recurring payment that matches no price

Input: subscription payment of $50.00, `I-TEST00000008`, not linked. No plan costs $50.00.
Expected: status **Needs your decision**, no automatic split. Reason: "Recurring payment of $50.00 matches no plan price." First choice offered: 420 Contributions- Individuals $50.00 (a recurring contribution). Confirming it asks which plan to link, or to create one.

Why: a subscriber still paying a previous year's price would otherwise be suggested as a contribution, which puts a wrong amount on a letter.

### B5b. Linked subscription at a different amount

`I-TEST00000002` is linked to Patron Subscription - Print ($90.00 on the payment date). A payment of $85.00 arrives.
Expected: status **Needs your decision**. Reason: "The Patron print subscription costs $90.00 on this date, but this payment is $85.00."

If the linked plan has no price list entry on the payment date: **Needs your decision**, with the reason "The Patron print subscription has no price on this date."

A payment dated in 2027, after a 2027 price of $96.00 was entered with the 2026 entry ended: $96.00 is suggested from the 2027 entry, and a late 2026-dated payment of $90.00 still matches the 2026 entry.

### B5c. Monthly payments of one PayPal subscription

Input: subscription payment of $20.00 on Oct 14, 2026, `I-TEST00000009`, not linked. The same subscription paid $20.00 on Sep 14, 2026. $20.00 is also the price of the two Low-income subscriptions.
Expected: 420 Contributions- Individuals $20.00, status Suggested, no plan to link. Reason: "This PayPal subscription also paid $20.00 on Sep 14, 2026. A magazine subscription renews once a year."

| Earlier payment, same ID                                        | This payment           | Expected                                |
| --------------------------------------------------------------- | ---------------------- | --------------------------------------- |
| $25.00 on Sep 14, 2026                                          | $25.00 on Oct 14, 2026 | Suggested, 420 $25.00                   |
| $30.00 on Sep 14, 2026, linked to Low-income Sub. - Both        | $30.00 on Oct 14, 2026 | Suggested, 420 $30.00, despite the link |
| $20.00 on Aug 14, 2026, nothing in September                    | $20.00 on Oct 14, 2026 | Suggested, 420 $20.00                   |
| $15.00 on Sep 14, 2026, linked to "Monthly donation ($15)" (B5) | $15.00 on Oct 14, 2026 | The linked plan, as in B5               |
| $45.00 on Oct 14, 2026                                          | $45.00 on Oct 14, 2027 | 400 $45.00, as in B4                    |
| None                                                            | $25.00 on Oct 14, 2026 | Needs your decision, as in B5a          |
| $25.00 on Sep 14, 2026                                          | $40.00 on Oct 14, 2026 | Needs your decision, as in B5a          |
| $45.00 on Sep 14, 2026, another ID                              | $45.00 on Oct 14, 2026 | 400 $45.00, as in B4                    |

When the subscription is linked to a yearly plan, the reason names the link, because it may be wrong. For the $30.00 row: "This PayPal subscription is linked to the Low-income print and PDF subscription, but it also paid $30.00 on Sep 14, 2026. A magazine subscription renews once a year."

Why: a monthly contribution at a yearly price would otherwise be suggested as a subscription, and it would be missing from the letter.

### B6. A plain donation

Input: `Description` = a donation type, no `I-` reference, $100.00, payer is a person.
Expected: 420 Contributions- Individuals $100.00, status Suggested, reason "One-time payment, no subscription."

### B7. A donation at a subscription price

Input: one-time payment (no `I-` reference) of $90.00 from a person.
Expected: status **Needs your decision**, no automatic split. Reason: "$90.00 is the Patron print subscription price, but it came as a one-time payment, not a renewal." Includes the "Open in PayPal" link.

Why: people sometimes give round amounts like $45 or $90, and a wrong guess changes a tax letter.

Only subscription prices count. A one-time payment of $15.00 equals the Monthly donation ($15) price, but both are contributions, so it stays Suggested as 420 $15.00.

### B8. Payment from a Quaker meeting

Input: one-time payment of $500.00 from "Fake Valley Friends Meeting".
Expected: status **Suggested**, 420 $500.00, reason "One-time payment, no subscription.", like any one-time payment. The app does not guess from the payer's name (decision D72).

The editor picks the quick choice "A contribution from a meeting or organization". The line becomes 420.2 Contributions- Quaker Meetings $500.00, and she confirms. The quick choice is offered for every payment.

### B8a. Organization on a subscription or a recurring plan

Removed (decision D72). A meeting's payment gets the same suggestion as anyone's. The editor changes the contribution line to 420.2 herself.

### B9. Book sale

Editor codes a $21.00 payment as 465 Sales - Backlist, class books.
Expected: letter role none. Appears in the monthly export. Never appears on a letter.

### B10. Lines that do not add up

Payment $90.00. Editor chooses "400 only" (400 $45.00).
Expected: "Remaining: $45.00" in red, blocking message "The lines add up to $45.00, not $90.00", Confirm button disabled.

### B11. Matching gift

A $500.00 check from "Fake Corp Matching Program" coded as 420.33 Special- Major Gifts, Matching, linked to the matching organization as donor.
Expected: counts toward the matching organization's total. It does **not** appear on the letter of the employee whose gift was matched.

### B12. PayPal fee

Payment $90.00, fee -$2.28.
Expected: the donor's contribution is $45.00 (from B1). The fee does not reduce it. The fee appears in the monthly export and totals only.

### B13. The subscription type of any payment

A one-time payment of $90.00. The editor chooses 400 $45.00 and 420 $45.00.
Expected: "Subscription type" is shown and says "Patron print subscription", because only that one has this price and split. Confirm saves it with the payment and links nothing. The letter says "a one-year Patron print subscription to Western Friend".

- All of $45.00 on 400: "Basic print subscription".
- All of $39.00 on 400: "Not chosen yet", because two subscriptions cost $39.00.
- 400 $50.00 and 420 $40.00: "Not chosen yet", because no price fits.
- All of $90.00 on 420: the menu is not shown.
- A type she chose is used in the letter before a linked or suggested plan.

---

## C. Refunds

### C1. Full refund

Original payment: $100.00 donation, confirmed as 420, in March.
Refund row in May: gross -$100.00, `Reference Txn ID` = the original Transaction ID.
Expected: the refund is linked to the original, and it goes to the original's donor. The donor's contribution total for the year is $0.00 from this pair. If that was the donor's only contribution, they get no letter.

### C2. Partial refund

Original: $100.00 donation (420). Refund: -$40.00 linked to it.
Expected: contribution total $60.00 from this pair.

### C3. Refund of a payment in a closed month

Original: $100.00 contribution in March, and March is closed. Refund in May.
Expected: the refund is stored in May and linked to the original. The donor's contribution total drops by $100.00. March stays closed and its export does not change.

### C4. Refund of an earlier year's payment

Original: $100.00 contribution in December 2025, and the 2025 letter was sent. Refund in January 2026.
Expected: status **Needs your decision**. Reason: "Refund of a 2025 payment. The 2025 letter was already sent." The 2025 letter is not changed.

The rule looks at the letter, not at the year alone: when the 2025 letter was not sent yet, the refund is suggested as in C1.

### C5. Refund in another currency

Original: a payment of 50.00 EUR on Nov 4, 2026. Refund of -50.00 EUR.
Expected: status **Needs your decision**, no lines. Reason: "Refund of the 50.00 EUR payment on Nov 4, 2026. The refund or the payment is not in US dollars, and the app does not work out such a refund yet." (Outside the MVP: `SPEC.md` section 11, question 19.)

Partial refunds of a split payment (for example a Patron payment) go to **Needs your decision**. The editor decides which line the refund reduces. (Rule to confirm with the editor; refunds are rare.)

---

## D. Checks

### D1. Batch matches the bank statement

Deposit total on the bank statement: $1,250.00. Checks entered: $100, $250, $75, $40, $500, $75, $60, $150.
Expected: total $1,250.00, message "The checks match the bank statement." Save enabled.

### D2. Batch is short

Same batch, but one $75.00 check typed as $25.00.
Expected: total $1,200.00, message "$50.00 short of the bank statement." No row is highlighted: marking an amount that is unusual for a donor is outside the MVP. The editor can still save ("Save anyway"); the month shows a warning on Home until fixed.

### D2a. No bank statement amount

The same batch as D1, with "Deposit on bank statement" left empty.
Expected: total $1,250.00, message "Not compared with the bank statement. Type the deposit on the bank statement to compare it with the checks." No ✓ and no ⚠. Save is enabled and says "Save checks". The saved deposit shows "Not entered" and "Not compared" in the list of deposits, and Home does not count it as a deposit that does not match. Opening it again shows the field empty, and typing $1,250.00 then makes it match as in D1.
Why: in the January to November catch-up she often will not have the statement at hand (decision D63).

### D3. Check written in one year and deposited in the next

Check dated 12/30/2026, in a deposit batch dated 1/4/2027.
Expected: tax year 2026, from the date on the check. The editor can change the year by hand, and the app then leaves it alone. (Default to confirm with the editor and the accountant.)

### D4. Patron subscription paid by check

A check of $90.00 from Pat Example, entered in a deposit batch with the choice "Split… (decide in Categorize)".
Expected when the batch is saved: the check is stored with status **Needs your decision** and no lines. Reason: "This check needs a split. Enter the accounts and amounts." It is listed on the Categorize screen.

The editor confirms it there with two lines: 400 Subscriptions $45.00 and 420 Contributions- Individuals $45.00. Pat's contribution total goes up by $45.00, not by $90.00.

Saving the deposit batch again with the same amount keeps the two lines. Changing the amount of the check sends it back to **Needs your decision** with no lines.

A check with one account (for example "A contribution", 420 for all of it) is stored as **Confirmed** with one line when the batch is saved.

### D5. Two donors with the same name

Two donors are named Pat Example. A check from "Pat Example" is entered.
Expected: the app never picks one. Under the row it asks "Two donors are named Pat Example. Which one wrote this check?" with one choice for each donor and "A new donor". Each donor has a hint: the email and the date of the last payment ("pat@example.com · last paid Nov 12, 2026"), or "no payments yet". Nothing is chosen at the start. The deposit cannot be saved until the editor chooses, and beside the button it says "Choose who wrote the Pat Example check first."

With one donor of that name, the check goes to that donor ("Existing donor"). With none, a donor is created when the deposit is saved ("New donor").

### D6. What a check was for, in plain words

The menu "What it was for" starts at "Choose…". With the accounts as set up:

| Choice                                        | Account                                         |
| --------------------------------------------- | ----------------------------------------------- |
| A contribution                                | 420 · Contributions- Individuals                |
| A contribution from a meeting or organization | 420.2 · Contributions- Quaker Meetings          |
| A subscription                                | 400 · Subscriptions                             |
| A book purchase                               | 465 · Sales - Backlist                          |
| Other account…                                | She picks any income account from a second menu |
| Split… (decide in Categorize)                 | None yet (D4)                                   |

Expected: the account of the choice is shown under the menu. The first two follow the accounts chosen in Settings. A check saved to 410 with "Other account…" opens again as "Other account…" with 410 chosen. A check with no choice cannot be saved: "Choose what the check was for."

### D7. A check that is already saved

A deposit of Mar 3, 2026 is saved. It holds check no. 1042 from Alex Sample, $50.00, and Alex Sample is the only donor with that name. The editor starts a new deposit of Apr 7, 2026.

- She types check no. 1042 from "alex sample " (other capitals, a space at the end).
  Expected: under the row, "⚠ Check 1: Check no. 1042 from Alex Sample is already saved, in the deposit of Mar 3, 2026. If it is the same check, remove this row." Save is enabled and says "Save anyway". Beside it: "Check 1 may be entered twice. Look at the note under it before you save."
- She saves anyway. Expected: both checks are stored. The app never removes or changes a check itself.
- Check no. " 1042 " (spaces around it) matches too. "01042", "1043" or no number does not.
- The same check number from Sam Sample, or from Alex Sample marked "A new donor", does not match.
- Two rows of the new deposit, check 2 and check 4, both no. 77 from Robin Sample, a new donor. Expected: only check 4 has a note: "Check no. 77 from Robin Sample is already in this deposit, as check 2. If it is the same check, remove this row." The two rows become one new donor when saved, so they count as the same donor.
- She opens the deposit of Mar 3, 2026 again. Expected: no note under check no. 1042. A check is never compared with itself, and the rows of an open deposit are compared with each other as they are on the screen, not as they were saved.

Why: typing January to November 2026 by hand makes double entry likely (decision D62). Two checks with one number from one donor are almost always a mistake, but the editor decides.

### D8. The subscription type of a check

A check of $45.00 with "A subscription".
Expected: the row asks for the subscription type. She chooses "Basic print subscription". The type is saved with the check and is there when the deposit is opened again. When she changes the row to "A contribution" or "Split…", no type is saved.

A check marked "Split…" gets its type on Categorize. Saving the deposit again without a change to that check keeps its split and its type.

### D9. Checks from a file

A deposit of Nov 21, 2026 is open with one empty row. The editor chooses `checks.xlsx`:

| Date       | Check number | Name         | Amount   | Memo   |
| ---------- | ------------ | ------------ | -------- | ------ |
| 11/12/2026 | 902          | Pat Example  | 75       |        |
| 11/13/2026 |              | Sam Sample   | 1,250.00 | spring |
| Nov 14     | 77           | Robin Sample | $45.00   |        |
|            |              |              |          | total  |

Expected: the four columns are chosen already, and she can change them. "Add 3 checks" fills three rows of the deposit and the empty row goes away. The last row holds nothing in the chosen columns, so it is left out. Nothing is saved.

- "What it was for" is "Choose…" on every row. Save waits until she has chosen for each check.
- Robin's row has no date, because "Nov 14" has no year. The row says "Enter the date on the check, with the year."
- The rest works as if she typed the rows: "Existing donor" or "New donor", the question about two donors with one name (D5), and the note about a check entered twice (D7).
- "11/12/2026", "11/12/26", "2026-11-12" and a date cell of Excel all give Nov 12, 2026. The month comes first, as in the US. "13/2/2026" is not a date, so the field stays empty. A date cell that shows no year, such as "12-Nov", stays empty too: Excel adds the year of the day it was typed, and does not show it.

Why: the date on the check sets the tax year, so the app never guesses one.

---

## E. Who gets a letter

Setting "Letters go to donors whose yearly contribution total is more than" = $0.00 unless stated. The rule is "more than" (decision D54).

| #   | Donor's 2026 payments                         | Contribution total | Letter? | Version                     |
| --- | --------------------------------------------- | ------------------ | ------- | --------------------------- |
| E1  | One Basic Print subscription, $45             | $0                 | No      | -                           |
| E2  | One Low-income Print subscription, $20        | $0                 | No      | -                           |
| E3  | One International Print subscription, $65     | $0                 | No      | -                           |
| E4  | One Patron Print subscription, $90            | $45                | Yes     | 2 (includes a subscription) |
| E5  | $15 monthly donation, 12 payments             | $180               | Yes     | 1 (contributions only)      |
| E6  | One $25 donation                              | $25                | Yes     | 1                           |
| E12 | $15 monthly donation, 3 payments              | $45                | Yes     | 1                           |
| E8  | Patron Print $90 + one $250 donation          | $295               | Yes     | 2                           |
| E9  | One $21 book purchase                         | $0                 | No      | -                           |
| E10 | $100 donation, fully refunded                 | $0                 | No      | -                           |
| E11 | One Patron PDF subscription, $78 (under $100) | $39                | Yes     | 2 (includes a subscription) |

E11: version 2 is used whenever a payment has both a value part and a contribution part, whatever the amount. There is no $75 test in the code.

A donor gets a letter when the yearly contribution total is more than $0.00 (decisions D54 and D72). E7 and E7a are removed with the setting they tested (D72).

More cases for the yearly total. All payments are confirmed.

| #   | Donor's payments                                                                             | 2026 contribution total | 2026 letter?           | Version |
| --- | -------------------------------------------------------------------------------------------- | ----------------------- | ---------------------- | ------- |
| E13 | $100 donation on Dec 20, 2026, refunded in full on Jan 5, 2027 (the 2026 letter is not sent) | $0                      | No                     | -       |
| E14 | $50 donation at 23:30 Pacific on Dec 31, 2026, and $30 at 0:15 Pacific on Jan 1, 2027        | $50                     | Yes                    | 1       |
| E15 | Patron Print $90 refunded in full, and one $50 donation                                      | $50                     | Yes                    | 1       |
| E16 | Fake Valley Friends Meeting: one $500 donation coded 420.2                                   | $500                    | Yes                    | 1       |
| E17 | Sample Family Foundation: a $500 check coded 420.33 Special- Major Gifts, Matching           | $500                    | Yes, to the foundation | 1       |

E13: a refund counts in the tax year of the payment it takes back (decisions D28 and D68), not in its own. The $30 of E14 is on the 2027 letter: the tax year is the one stored with the payment, from the date in its own time zone (A2, decision D16). E15: the refund is taken off its payment first, so that payment has no value part and no contribution part left, and the letter is version 1.

E16 and E17: a contribution counts for the donor who paid it, whatever the contribution account. Every donor with a contribution gets a letter, organizations included, and the editor decides what to send (decision D69). B11 still holds: a matching gift is on the matching organization's letter, never on the letter of the employee whose gift was matched.

---

## F. Letter text

### F1. Version 1 (E5: monthly donor, $180)

> Thank you for your generous contribution to Western Friend in 2026 in the amount of $180.00. You received no goods or services in exchange for this contribution.

### F2. Version 2 (E8: Patron Print + $250 donation, total $295)

> Thank you for your generous contributions to Western Friend in 2026 in the amount of $295.00.
>
> This total includes $45.00 from your subscription payment of $90.00 on November 14, 2026. In exchange for that payment you received a one-year Patron print subscription to Western Friend, with an estimated value of $45.00. You received no goods or services in exchange for your other contributions.

Rules shown by these examples:

- Version 2 uses "contributions" (plural) in the first sentence.
- One subscription paragraph per quid pro quo payment, with its date, total paid, value and contribution part.
- The words for what the donor received ("a one-year Patron print subscription to Western Friend") come from the plan's letter description. The sentence itself names no plan.
- The total in the first sentence is the contribution total only. It never includes subscription value.

### F3. Two Patron payments in one year

A donor with two Patron PDF payments ($78 each): contribution total $78.00. The letter has two subscription paragraphs, or one combined paragraph listing both dates. (Format to confirm with the editor; the total must be $78.00 either way.)

Until the editor answers, the app writes two paragraphs, one for each payment, oldest first.

### F4. Version 2 with no other contributions (E4: Patron Print only, $45)

> Thank you for your generous contributions to Western Friend in 2026 in the amount of $45.00.
>
> This total includes $45.00 from your subscription payment of $90.00 on November 14, 2026. In exchange for that payment you received a one-year Patron print subscription to Western Friend, with an estimated value of $45.00.

The sentence "You received no goods or services in exchange for your other contributions." is left out, because there are none: the total is the contribution part of the Patron payment. It ends the last subscription paragraph only when the total is more than the contribution parts of those payments, as in F2. (Unconfirmed: part of the accountant review, open question 10.)

### F5. Greeting and address

| Donor                                                       | Greeting line    | Address block                                      |
| ----------------------------------------------------------- | ---------------- | -------------------------------------------------- |
| Pat Example, greeting "Pat", no address                     | Dear Pat,        | None. The letter goes from the date to "Dear Pat," |
| Sam Sample, no greeting, 12 Fake Street, Faketown, CA 90000 | Dear Sam Sample, | Sam Sample / 12 Fake Street / Faketown, CA 90000   |

### F6. A closing with two paragraphs

The closing in Settings is "It was a good year.", an empty line, and "See you in 2027.". For the donor in F1, the letter has the opening of F1, the organization paragraph, then "It was a good year." and "See you in 2027." as two paragraphs.

---

## G. Monthly export (coded sheet format)

### G1. Patron split

PayPal payment on 11/14/2026, $90.00, fee -$2.28, coded 400 $45 + 420 $45, class magazine.

Expected export rows:

The date column holds real date cells, displayed as `m/d/yyyy`, not text.

| date       | from / (TO)                  | category           | class    | amount | PayPal fee |
| ---------- | ---------------------------- | ------------------ | -------- | ------ | ---------- |
| 11/14/2026 | Margaret Example             | 400 - subscription | magazine | 45.00  | -2.28      |
| 11/14/2026 | :: split :: Margaret Example | 420 - donation     | magazine | 45.00  | 0.00       |

The fee appears on the first line only. Split lines start with `:: split :: `.

### G2. Only PayPal payments

Checks never appear in the PayPal export. They stay on the bank side of the editor's workbook.

### G3. Category text for each account

The coded-sheet mapping holds "400 - subscription" (400), "420 - donation" (420), "465 - books, back list" (465) and "420.2 · Contributions- Quaker Meetings" (420.2).
A PayPal payment on 11/20/2026 from Robin Example, $500.00, fee -$11.99, coded 420.31 / magazine.

Expected export row:

| date       | from / (TO)   | category                             | class    | amount | PayPal fee |
| ---------- | ------------- | ------------------------------------ | -------- | ------ | ---------- |
| 11/20/2026 | Robin Example | 420.31 · Special Giving- Major Gifts | magazine | 500.00 | -11.99     |

Why: 420.31 has no category text, so the sheet shows its code and its name (decision D65). When two texts map to one account, the first in alphabetical order is used.

### G4. Order of the rows, and payments left out

November holds, as PayPal payments: Casey Example on 11/3/2026 at 9:00, $15.00, fee -$0.79, 420 / web, confirmed; Ash Example on 11/2/2026 at 14:00, $21.00, fee -$0.91, 465 / books, confirmed; Ash Example on 11/2/2026 at 8:00, $40.00, fee -$1.46, marked as not income; and a check of $100.00 in a November deposit.

Expected export rows, in date and time order:

| date      | from / (TO)   | category               | class | amount | PayPal fee |
| --------- | ------------- | ---------------------- | ----- | ------ | ---------- |
| 11/2/2026 | Ash Example   | 465 - books, back list | books | 21.00  | -0.91      |
| 11/3/2026 | Casey Example | 420 - donation         | web   | 15.00  | -0.79      |

The payment marked as not income has no split lines and is not in the sheet. The screen says "1 payment marked as not income is not in the sheet." The check is not in the sheet (G2).
November totals: 420 · Contributions- Individuals $15.00, 465 · Sales - Backlist $21.00, PayPal fees -$1.70.

### G5. A refund

A refund on 11/25/2026 of Casey Example's $15.00 payment, gross -$15.00, fee $0.00, confirmed with the line 420 / web -$15.00.

Expected export row:

| date       | from / (TO)   | category       | class | amount | PayPal fee |
| ---------- | ------------- | -------------- | ----- | ------ | ---------- |
| 11/25/2026 | Casey Example | 420 - donation | web   | -15.00 | 0.00       |

(How the editor writes a refund in her sheet is not known yet: decision D65.)

### G6. A month with payments to do cannot be closed

November has 12 payments that are suggested or need a decision.
Expected: closing is refused with "12 payments still need to be categorized." Nothing changes. With 1 payment: "1 payment still needs to be categorized."

### G7. Close and reopen

All of November's payments are confirmed. Closing marks November as closed. Categorize, Record checks and Import then refuse changes to November. Reopening marks it as open again, and the payments can be changed.
A month with no payments cannot be closed: "November 2026 has no payments yet."

---

## H. First-time setup import

### H1. Matching rows with different dates

Coded sheet row: 9/10/2026, "person a", 420 - donation, magazine, 15, -0.80.
PayPal row: 9/8/26, gross 15, fee -0.80.
Expected: matched (same gross and fee, dates 2 days apart). The PayPal payment gets 420 / magazine / $15.00, status Confirmed, source "imported from spreadsheet".

### H2. Typo in the sheet

Coded sheet row dated 10/5/1962, $45.00, fee -1.39.
Expected: not matched automatically (date more than 5 days from any PayPal row). Listed under "In your sheet, not in PayPal" with the note "Date is outside the tax year." The editor can match it by hand.

### H3. Read only

After the setup import, the editor's spreadsheet file is unchanged (same bytes, same modified time).

## I. Price list

The rule is the same for every plan: price = value + contribution. The kind of a plan (subscription, monthly donation, one-time product) only sorts the list. Tests: `src/lib/domain/prices.test.ts` and `src/lib/db/reference.test.ts`.

### I1. A monthly plan gets a value

"Monthly donation ($15)": price $15.00, value $0.00, contribution $15.00. The editor enters the value 10.
The plan already has its words for the letter (I7).
Expected: value $10.00, contribution $5.00, price $15.00. The value goes to account 400. On the letter: "States value". Message: "Saved. Value $10.00, contribution $5.00."

### I2. A new contribution

Patron print: price $90.00, value $45.00. The editor enters the contribution 30.
Expected: value $60.00, contribution $30.00, price $90.00.

### I3. A part above the price

"Monthly donation ($15)": the editor enters the value 20.
Expected: refused. "The value can be at most the price, $15.00. Nothing was changed." The field shows $0.00 again.

### I4. A new price keeps the share

| Plan                     | Before                            | New price | Expected                          | Message ends with           |
| ------------------------ | --------------------------------- | --------- | --------------------------------- | --------------------------- |
| Patron print             | value $45.00, contribution $45.00 | $100.00   | value $50.00, contribution $50.00 | "(still half and half)."    |
| Basic print              | value $45.00, contribution $0.00  | $50.00    | value $50.00, contribution $0.00  | "(still no contribution)."  |
| Monthly $15 contribution | value $0.00, contribution $15.00  | $20.00    | value $0.00, contribution $20.00  | "(still all contribution)." |

### I5. Another share

A plan with price $15.00 and value $10.00 gets the price $20.00.
Expected: value $13.33, contribution $6.67. The value is rounded to whole cents, and the contribution is the rest. Message: "Saved. Value $13.33, contribution $6.67 (same share as before)."

### I6. The first price of a plan

A plan has no price for 2026, and nothing in "On the letter: you received". With "Changes start on" set to January 1, 2026, the editor enters the price 45. (Every seeded plan has a price, so a test adds this plan itself.)
Expected: a price from January 1, 2026: price $45.00, value $45.00, contribution $0.00, value account 400. On the letter: "No letter". Before a price exists, a value is refused: "Enter a price first."

### I7. A plan that states a value needs words for the letter

A letter states a value only for a plan with both parts: a value above $0.00 and a contribution above $0.00. Today these are the three Patron plans. Only such a plan needs the words, and only its row shows the field "On the letter: you received".

"Monthly donation ($15)" has no words. The editor enters the value 10, which would leave a contribution of $5.00.
Expected: refused. "Add what the subscriber receives, for the letter. Nothing was changed." The value stays $0.00, and the field "On the letter: you received" appears on the row. A new price of $20.00 is still accepted, because the plan stays all contribution.

She fills the field with "a year of Western Friend" and enters the value 10 again.
Expected: value $10.00, contribution $5.00.

Accepted with no words, because the plan is then on no letter:

- "Monthly donation ($15)" gets the value 15: value $15.00, contribution $0.00.
- A plan with no price gets its first price (I6).

Entering a contribution of 5 on either of them afterwards is refused with the message above.

Emptying the field of Patron print is refused: "The letter needs these words while the plan states a value. Nothing was changed."

### I8. A new price keeps the old one

"Patron print" costs $90.00 (value $45.00, contribution $45.00) since January 1, 2026, with no end. The editor sets "Changes start on" to January 1, 2027 and enters the price 100.
Expected: the 2026 price is unchanged (price $90.00, value $45.00, the same accounts, from January 1, 2026) and now ends on December 31, 2026. A new price starts on January 1, 2027: price $100.00, value $50.00, contribution $50.00, with no end. An open payment dated in 2026 is still suggested at $90.00. Typing the same amount again ("90" for $90.00) adds no new price.

### I9. A correction on the day a price started

"Patron print" costs $90.00 since January 1, 2026. The editor sets "Changes start on" to January 1, 2026 and enters the price 96.
Expected: that price is corrected in place, with no new price added.

---

## J. Year export

### J1. A year of PayPal, checks and a payment out

The 2026 tax year holds:

- PayPal, 11/14/2026, Margaret Example, $90.00, fee -$2.28, confirmed: 400 / magazine $45.00 and 420 / magazine $45.00 (G1).
- A check dated 3/2/2026, Jordan Example, check number 1042, $120.00, confirmed: 400 / magazine $45.00 and 420 / magazine $75.00.
- PayPal, 6/10/2026, a payment out to Fake Hosting Co, -$25.00, fee $0.00, confirmed: 630.42 / web -$25.00.
- PayPal, 11/25/2026, a refund of a $15.00 payment from Casey Example, -$15.00, fee $0.00, confirmed: 420 / web -$15.00.
- PayPal, 7/1/2026, Ash Example, $40.00, fee -$1.46, marked as not income.
- PayPal, 8/1/2026, Robin Example, $30.00, fee -$1.17, suggested, not confirmed yet.

The 2025 tax year holds one confirmed PayPal payment from Sam Sample on 12/31/2025, $50.00, 420 / web.

"Export the year" for 2026 saves `Payments 2026.xlsx` with one sheet, "Payments 2026":

| Date       | Source | Name             | Account                           | Class    | Amount | Fee   | Check number |
| ---------- | ------ | ---------------- | --------------------------------- | -------- | ------ | ----- | ------------ |
| 3/2/2026   | Check  | Jordan Example   | 400 · Subscriptions               | magazine | 45.00  | 0.00  | 1042         |
| 3/2/2026   | Check  | Jordan Example   | 420 · Contributions- Individuals  | magazine | 75.00  | 0.00  | 1042         |
| 6/10/2026  | PayPal | Fake Hosting Co  | 630.42 · misc online service fees | web      | -25.00 | 0.00  |              |
| 11/14/2026 | PayPal | Margaret Example | 400 · Subscriptions               | magazine | 45.00  | -2.28 |              |
| 11/14/2026 | PayPal | Margaret Example | 420 · Contributions- Individuals  | magazine | 45.00  | 0.00  |              |
| 11/25/2026 | PayPal | Casey Example    | 420 · Contributions- Individuals  | web      | -15.00 | 0.00  |              |

Totals: amount $170.00, fee -$2.28.

Why: only confirmed payments are in the file. The payment marked as not income has no split lines, and the suggested one is not categorized yet. The 2025 payment is in the 2025 export. The fee is on a payment's first line only, so the Fee column adds up to the year's fees (D79).

---

## H. Subscriber numbers and addresses

### H1. One number, one donor

Casey Sample has subscriber number 1001. Typing 1001 for Robin Placeholder is refused: "Another donor already has this subscriber number. Nothing was saved."

When two donors become one, the donor that stays keeps its number. When it has none, it takes the number of the other one. Undoing the merge gives both numbers back.

### H2. Finding people by number

The file `tests/fixtures/contacts.csv`, which has no emails:

| Donor in the app | Number | In the file                  | Result                                   |
| ---------------- | ------ | ---------------------------- | ---------------------------------------- |
| Alex Sample      | 1001   | The same address             | Nothing changes                          |
| Devon Sample     | 1002   | Another address              | The whole address is replaced            |
| Peña Fictional   | 1003   | Two rows                     | Nothing changes. The preview names Peña  |
| Taylor Fictional | 1004   | A row with no street address | Nothing changes. The old address is kept |
| Robin Example    | 1005   | No row                       | Nothing changes                          |
| (nobody)         | 9999   | Nobody Example               | A new contact                            |

Why two rows change nothing: the app cannot tell which one is right.

### H3. Matching the columns

Headings in the file: "ID", "NAME", "Street", "City", "City", "ZIP Code".
Expected: Name and ZIP code are chosen already. Subscriber number is not, so she cannot continue yet. City is not chosen either, because two columns have that heading.

### H4. The same spreadsheet as an Excel file

The file of H2 saved as `.xlsx` gives the same result as the CSV. In an Excel file the ZIP code 00001 is the number 1 with the format 00000. Expected: "OR 00001" on the letter, not "OR 1".

### H5. A file the app cannot use

A CSV whose accented letters are lost is refused, so no broken name or street reaches a letter.

### H6. Finding a PayPal donor by email

"Alex Sample" came from PayPal with alex@example.com and has no number. The row: 1001, "alex sample", "ALEX@example.com; alex@example.org", 1 Example Street.
Expected: the donor is found by email. It gets the number 1001, the email alex@example.org and the address. The name stays "Alex Sample".

### H7. The same name is a question

"Alex Sample" is in the app with alex@example.com. The row "alex sample" has the number 1001 and other@example.org.
Expected: the app asks. "Same person": the donor gets the number and the second email. "A new contact": a second Alex Sample. No answer: nothing is saved for this row. A donor "Alex Sample" with the number 7 is not offered, because two numbers are two people.

### H8. One email for two people

Rows 1 "Robin Example" and 2 "Sam Example" both have home@example.com.
Expected: neither gets the email from the file, and the preview names it. The same when home@example.com belongs to a donor with another subscriber number: it stays with that donor.

### H9. Contacts without payments

Lee Contact was imported and never paid.
Expected: the Donors list does not show Lee, and says "1 contact without payments is not in this list." Searching "lee" finds Lee. Lee gets no letter.

### H10. The email is found, but the name is different

"Robin Example" is in the app with home@example.com and has no number. The row: 2, "Sam Example", "home@example.com sam@example.com".
Expected: the app asks. "Same person as Robin Example": Robin gets the number 2 and sam@example.com. "A new contact": Sam is added with sam@example.com only, because home@example.com stays with Robin. No answer: nothing is saved for this row.
Why: a couple can share an email. Robin must not get Sam's number and address.

### H11. Numbers typed first, then the address list

Three donors came from PayPal: "Pat Q Example", "sam sample" and "Robin Placeholder". The editor types the subscriber numbers 1001 and 1002 for Pat and Sam on their Donor pages. Then she imports an Excel file with the numbers, names and addresses, and no emails:

| Subscriber number | Name          | Address line 1   |
| ----------------- | ------------- | ---------------- |
| 1001              | Example, Pat  | 1 Example Street |
| 1002              | Samuel Sample | 2 Example Street |
| 1003              | Lee Contact   | 3 Example Street |

Expected: Pat and Sam get their addresses, found by number. Their names stay "Pat Q Example" and "sam sample", and their payments stay with them. Lee Contact is added with the number 1003. Robin does not change. The same file again changes nothing.
