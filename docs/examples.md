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

A row with money in `Gross` but an empty `Transaction ID`: the payment is imported with status **Needs decision** and the reason "No PayPal transaction ID." It is never suggested or confirmed automatically.

Importing the same file again: the row has the same date, time, gross and email as the stored one, so it is skipped as already imported. It does not exist twice.

### A8. Rows that are not money in

A file with one `General Withdrawal` row (gross -$1,500.00) and one `Subscription Payment` row: **1** payment is stored. The preview says "1 row is not money in" and lists `General Withdrawal`. Importing the file again counts the withdrawal again; nothing is stored for it either time.

### A9. Description value the app does not know

- `Mystery Credit`, gross $30.00: stored with status **Needs decision** and the reason "PayPal type not recognized." The preview names `Mystery Credit` as a new value.
- `Mystery Debit`, gross -$10.00: not stored. The preview lists it under "Not imported, please check".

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

### A12b. Payment in another currency

Three rows:

| Description                 | Currency | Gross  | Fee   | Transaction ID      | Reference Txn ID    |
| --------------------------- | -------- | ------ | ----- | ------------------- | ------------------- |
| Donation Payment            | EUR      | 50.00  | -1.49 | `FAKE0000000000016` |                     |
| General Currency Conversion | EUR      | -48.51 | 0     | `FAKE0000000000041` | `FAKE0000000000016` |
| General Currency Conversion | USD      | 54.10  | 0     | `FAKE0000000000017` | `FAKE0000000000016` |

Expected: one payment is stored, in EUR. The two conversion rows are counted as not money in and are not stored. Only rows with "Currency Conversion" in the Description count as the conversion: a hold on the same payment does not.

The split lines are in US dollars. They add up to the gross amount in dollars:

- US dollars received × (foreign gross ÷ foreign net), rounded to cents.
- Here: $54.10 × 50.00 ÷ 48.51 = $55.76. (The foreign net is 50.00 - 1.49 = 48.51.)

The usual suggestion rules then run on $55.76. This one-time payment from a person is **Suggested** as 420 Contributions- Individuals $55.76, with the reason:

"This payment is in EUR. PayPal converted it to $54.10 after its fee. Before the fee that is $55.76 ($54.10 × 50.00 ÷ 48.51). One-time payment, no subscription."

The editor can change the lines. Confirm needs lines that add up to $55.76, not to 50.00.

If the file has no conversion row in US dollars for the payment: status **Needs decision**, no lines, and the payment cannot be confirmed. Reason: "This payment is in EUR, not US dollars. It cannot be confirmed until a file with PayPal's conversion row is imported."

A later file that has the conversion rows, with or without the payment row: the stored payment gets its dollar amount and becomes **Suggested** as above. The payment row is counted as already imported. The preview says: "1 earlier payment in another currency gets its US dollar amount from this file. The app then suggests its accounts." With no new payments in the file, the button reads "Save the US dollar amounts".

### A13. Undoing an import

A batch of 10 payments created 6 donors. 4 payments are confirmed, and confirming them created 2 subscription links. One of the 6 donors also has a payment from an earlier batch.

Undo: the dialog says "4 payments are confirmed. Their categorization will be lost." After undo, the 10 payments, 5 donors and 2 subscription links are gone. The donor with the earlier payment stays.

If one of the 10 payments is in a closed month, undo is not offered: "This import has payments in a closed month.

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

Reason shown: "Matched by price: $90.00 is the Patron Subscription - Print price, which splits 50% subscription and 50% contribution." Reasons always use the plan name as it is in Settings.
Status: Suggested.

When the editor confirms: status becomes Confirmed, and `I-TEST00000002` is linked to Patron Subscription - Print. "Undo" of that confirm puts the payment back to Suggested and removes the link it created. A link that existed before the confirm stays.

### B2. The next renewal of the same subscription

One year later, a payment of $90.00 with `Reference Txn ID` = `I-TEST00000002`.
Expected: the same split, suggested from the linked plan. Reason: "Linked subscription: Patron Subscription - Print."

### B3. Price that two products share

Input: subscription payment of $39.00, not linked. Both Basic Subscription - PDF and International Subscription - PDF cost $39.00.
Expected: 400 Subscriptions $39.00, no contribution. Reason: "Matched by price: $39.00 is the price of Basic Subscription - PDF and International Subscription - PDF." The result is the same for either product, so the app does not ask which one. It may ask the editor to link the subscription to a plan, but the split does not wait for it.

If two plans share a price but split it differently, the app cannot choose: status **Needs decision**, with the reason "$39.00 is the price of A and B, and they split differently. Choose the plan."

### B4. Basic subscription

Input: subscription payment of $45.00.
Expected: 400 Subscriptions $45.00. No contribution. Reason: "Matched by price: $45.00 is the Basic Subscription - Print price." This payment never causes a letter.

### B5. Monthly donation plan

Input: subscription payment of $15.00, `I-TEST00000003`, linked to the plan "Monthly donation ($15)" with kind `recurring_donation`.
Expected: 420 Contributions- Individuals $15.00.

Before it is linked, $15.00 equals the price of the plan "Monthly donation ($15)", so it is suggested as 420 $15.00 with the reason "Matched by price: $15.00 is the Monthly donation ($15) price." Confirming links the subscription to that plan.

### B5a. Recurring payment that matches no price

Input: subscription payment of $50.00, `I-TEST00000008`, not linked. No plan costs $50.00.
Expected: status **Needs decision**, no automatic split. Reason: "Recurring payment of $50.00 matches no plan price." First choice offered: 420 Contributions- Individuals $50.00 (a recurring contribution). Confirming it asks which plan to link, or to create one.

Why: a subscriber still paying a previous year's price would otherwise be suggested as a contribution, which puts a wrong amount on a letter.

### B5b. Linked subscription at a different amount

`I-TEST00000002` is linked to Patron Subscription - Print ($90.00 on the payment date). A payment of $85.00 arrives.
Expected: status **Needs decision**. Reason: "Amount $85.00 differs from the plan price $90.00 on this date."

If the linked plan has no price list entry on the payment date: **Needs decision**, with the reason "The linked plan Patron Subscription - Print has no price on this date."

A payment dated in 2027, after a 2027 price of $96.00 was entered with the 2026 entry ended: $96.00 is suggested from the 2027 entry, and a late 2026-dated payment of $90.00 still matches the 2026 entry.

### B6. A plain donation

Input: `Description` = a donation type, no `I-` reference, $100.00, payer is a person.
Expected: 420 Contributions- Individuals $100.00, status Suggested, reason "One-time payment, no subscription."

### B7. A donation at a subscription price

Input: one-time payment (no `I-` reference) of $90.00 from a person.
Expected: status **Needs decision**, no automatic split. Reason: "$90.00 is also the Patron Subscription - Print price. Check whether this is a contribution or a subscription." Includes the "Open in PayPal" link.

Why: people sometimes give round amounts like $45 or $90, and a wrong guess changes a tax letter.

Only subscription prices count. A one-time payment of $15.00 equals the Monthly donation ($15) price, but both are contributions, so it stays Suggested as 420 $15.00.

### B8. Payment from a Quaker meeting

Organizations are decided per line, not per payment. A contribution line from a donor marked as an organization goes to 420.2 Contributions- Quaker Meetings in place of 420. A subscription value line stays 400 for any payer.

Input: one-time payment of $500.00 from "Fake Valley Friends Meeting" (donor type `organization`, confirmed by the editor).
Expected: status **Suggested**, 420.2 Contributions- Quaker Meetings $500.00. Reason: "One-time payment, no subscription. The donor is an organization, so the contribution goes to 420.2."

The first time, before the donor is marked: "Meeting" and "Friends" are organization keywords, so the donor shows "Looks like an organization" and the payment goes to **Needs decision** with the reason "The payer looks like an organization. Check which account fits." The first choice offered is 420.2 $500.00. Keywords match whole words in any capitals: "Sample Family Foundation" matches, "Pat Fundy" and "Chris Trustman" do not.

When the editor answers "Yes, an organization", the donor is marked and its payments that are not confirmed yet get the suggestion above. When she answers "No, a person", they are suggested as for any person, and the keywords are not asked again for this donor.

### B8a. Organization on a subscription or a recurring plan

The donor "Fake Valley Friends Meeting" is marked as an organization.

| Payment                                              | Expected lines                     | Reason ends with                                                   |
| ---------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------ |
| $90.00, linked to Patron Subscription - Print        | 400 $45.00 + 420.2 $45.00          | "The donor is an organization, so the contribution goes to 420.2." |
| $15.00, matches the Monthly donation ($15) price     | 420.2 $15.00                       | The same sentence                                                  |
| $45.00, matches the Basic Subscription - Print price | 400 $45.00                         | Nothing added: there is no contribution line                       |
| One-time $90.00 (a subscription price)               | None. **Needs decision**, as in B7 | Nothing added                                                      |

A recurring payment from a name that looks like an organization, before the editor has answered: **Needs decision** with "The payer looks like an organization. Check which account fits.", whatever plan it is linked to. After the answer it gets its plan's split.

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
Expected: status **Needs decision**. Reason: "Refund of a 2025 payment. The 2025 letter was already sent." The 2025 letter is not changed.

The rule looks at the letter, not at the year alone: when the 2025 letter was not sent yet, the refund is suggested as in C1.

### C5. Refund of a payment in another currency

Original: A12b, 50.00 EUR, confirmed as 420 $55.76.

- Full refund of -50.00 EUR. Expected: **Suggested**, one line 420 for -$55.76. Reason: "Refund of the 50.00 EUR payment on Oct 2, 2026. It takes back the same accounts." Confirm needs lines that add up to -$55.76.
- Partial refund of -20.00 EUR. Expected: one line 420 for -$22.30. That is the same share of the dollars: $55.76 × 20.00 ÷ 50.00, rounded to cents.

A refund whose payment is not in the app, or has no dollar amount, uses its own conversion rows in the same way as A12b, with the signs the other way round. A refund in another currency than its payment (for example US dollars for a payment in euros) is **Needs decision**: "Refund in USD of the 50.00 EUR payment on Oct 2, 2026. Enter its lines in US dollars."

The dollar amount of the refund comes from the original payment, not from the exchange rate on the day of the refund. A full refund then takes the whole contribution off the letter. (Rule to confirm with the editor.)

Partial refunds of a split payment (for example a Patron payment) go to **Needs decision**. The editor decides which line the refund reduces. (Rule to confirm with the editor; refunds are rare.)

---

## D. Checks

### D1. Batch matches the bank statement

Deposit total on the bank statement: $1,250.00. Checks entered: $100, $250, $75, $40, $500, $75, $60, $150.
Expected: total $1,250.00, message "The batch matches the bank statement." Save enabled.

### D2. Batch is short

Same batch, but one $75.00 check typed as $25.00.
Expected: total $1,200.00, message "$50.00 short of the bank statement." The row whose amount differs from the donor's usual check is highlighted. The editor can still save ("Save anyway"); the month shows a warning on Home until fixed.

### D3. Check written in one year and deposited in the next

Check dated 12/30/2026, in a deposit batch dated 1/4/2027.
Expected: tax year 2026, from the date on the check. The editor can change the year by hand, and the app then leaves it alone. (Default to confirm with the editor and the accountant.)

---

## E. Who gets a letter

Setting "Minimum yearly contribution for a letter" = $0 unless stated.

| #   | Donor's 2026 payments                         | Contribution total | Letter? | Version                     |
| --- | --------------------------------------------- | ------------------ | ------- | --------------------------- |
| E1  | One Basic Print subscription, $45             | $0                 | No      | -                           |
| E2  | One Low-income Print subscription, $20        | $0                 | No      | -                           |
| E3  | One International Print subscription, $65     | $0                 | No      | -                           |
| E4  | One Patron Print subscription, $90            | $45                | Yes     | 2 (includes a subscription) |
| E5  | $15 monthly donation, 12 payments             | $180               | Yes     | 1 (contributions only)      |
| E6  | One $25 donation                              | $25                | Yes     | 1                           |
| E7  | One $25 donation, with the minimum set to $45 | $25                | **No**  | -                           |
| E8  | Patron Print $90 + one $250 donation          | $295               | Yes     | 2                           |
| E9  | One $21 book purchase                         | $0                 | No      | -                           |
| E10 | $100 donation, fully refunded                 | $0                 | No      | -                           |
| E11 | One Patron PDF subscription, $78 (under $100) | $39                | Yes     | 2 (includes a subscription) |

E11: version 2 is used whenever a payment has both a value part and a contribution part, whatever the amount. There is no $75 test in the code.

E7 depends on an open question. The default ($0) must not change behavior until the editor confirms the value.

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
