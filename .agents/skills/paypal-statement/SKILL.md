---
name: paypal-statement
description: Use when touching the PayPal importer in Friendly Ledger - src/lib/domain/paypal-csv.ts, import-plan.ts, src/lib/db/import.ts, the Import screen, or the PayPal fixtures - or when a question is about PayPal CSV columns, Description values, Reference Txn ID, or files changed by Excel.
---

# The PayPal statement

The source of truth is `docs/SPEC.md` section 4.1, with examples in `docs/examples.md` section A and decision D32. This skill is the summary. If it and the spec disagree, the spec is right, and this file needs an update.

## What the file is

A PayPal **monthly or custom statement** in CSV form. It is not the Activity Download report, so it has no Status, Note, Subject or Item Title column. Do not add support for those.

A statement lists only what changed the PayPal balance. Pending and denied payments are not in it. Transfers to the bank, currency conversions, holds and fee adjustments are in it, and are expected.

## The 18 columns

```
Date, Time, Time Zone, Description, Currency, Gross, Fee, Net, Balance, Transaction ID,
From Email Address, Name, Bank Name, Bank Account, Shipping and Handling Amount, Sales Tax,
Invoice ID, Reference Txn ID
```

| Use               | Columns                                                                                                              |
| ----------------- | -------------------------------------------------------------------------------------------------------------------- |
| Required          | Date, Time, Time Zone, Description, Currency, Gross, Fee, Transaction ID, From Email Address, Name, Reference Txn ID |
| Used when present | Invoice ID                                                                                                           |
| **Never stored**  | Balance, Bank Name, Bank Account                                                                                     |
| Not used          | Net, Shipping and Handling Amount, Sales Tax                                                                         |

Bank Name may be checked for "is it filled in", which marks a row with an unknown Description value as a transfer to the bank. Its value is never kept, logged or shown.

Header check:

- A required column is missing: stop. Nothing is saved (example A6).
- Fewer than half of the required columns are found: "This file doesn't look like a PayPal statement." (example A6a).

## Two forms of the same file

|                  | As downloaded from PayPal         | After Excel saved it again          |
| ---------------- | --------------------------------- | ----------------------------------- |
| Date             | `MM/DD/YYYY`                      | `M/D/YY` (two-digit years are 20YY) |
| Time             | `HH:MM:SS`                        | `H:MM:SS`                           |
| Amounts          | Two decimals, `"1,250.00"` quoted | No trailing zeros: `15`, `54.1`     |
| End of file      | Nothing extra                     | Many rows of only commas. Skip them |
| Long numeric IDs | Unchanged                         | Can become `1.23457E+16`            |

Both forms must import to the same payments (example A11). A Transaction ID in Excel's number form (`digits`, optional decimals, `E+`, digits) stops that row with the reason "This ID looks changed by Excel. Import the original file from PayPal." Do not widen that check to "digits, E, digits": a real ID can look like `123456789012345E2`.

## Dates and money

- The date and time are in the file's own time zone (America/Los_Angeles). Never convert them. The tax year is the calendar year of that local date: December 31 at 23:30 is still that year (example A2).
- Money is integer cents through `toCents()`. No floats.

## Description values have a role

The role of each Description value is data, in the `paypal_descriptions` table: `income`, `refund` or `not_money_in`. Matching ignores capitals.

- `income`: stored as a payment and given a suggestion.
- `refund`: stored as its own payment in its own month, linked to the original.
- `not_money_in`: counted in the preview, never stored.
- Unknown value, positive amount: stored as Needs your decision, "PayPal type not recognized." (example A9).
- Any other row with a negative amount, whatever its value (income or unknown): a **payment out** (D78, example A14). Stored with `is_payment_out = 1`, no donor, Needs your decision. The refund and not-money-in roles and the Bank Name rule come first.

Only "Subscription Payment" has been seen in the editor's file. PayPal does not document a statement's Description values, so the other seeded values are guesses with `confirmed = 0`. Do not treat them as facts, and do not hard-code a Description value in code.

## Reference Txn ID

- Starts with `I-`: the **subscription ID** of a recurring payment. It is linked to a plan once, by the editor. The file has no plan ID.
- Anything else: the Transaction ID of a **parent** payment. For a refund, the payment it takes back. For a currency conversion, the payment that was converted.

## Special rows

- **No Transaction ID:** imported as Needs your decision with "No PayPal transaction ID." On a second import, the same date, time, gross and email count as the same row (example A7).
- **Other currency:** the payment goes to Needs your decision with the reason "Payments in other currencies are not supported yet." and cannot be confirmed. Its conversion rows are not money in and are not stored.
- **Closed month:** rows dated in a closed month are not imported (example A12a).
- **Duplicates:** the Transaction ID decides. Importing the same file twice adds nothing (example A5).

## Where things are

| What                                | Where                                                                                                           |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Reading the file (pure)             | `src/lib/domain/paypal-csv.ts`                                                                                  |
| Deciding what an import does (pure) | `src/lib/domain/import-plan.ts`                                                                                 |
| Saving, history, undo               | `src/lib/db/import.ts`                                                                                          |
| The screen                          | `src/routes/import/+page.svelte`, spec in `docs/screens/import.md`                                              |
| Fixtures                            | `tests/fixtures/paypal-statement.csv` and `paypal-statement-excel.csv`, described in `tests/fixtures/README.md` |

When you add a row to one fixture, add the same row to the other in its Excel form, and update the row table in the README and the counts in the tests. Fixture rows are invented: see the `fake-data` skill.

## Still open

Whether she downloads a monthly or a custom statement, whether she opens it in Excel first, and her real list of Description values (`docs/SPEC.md` section 11). Keep these configurable. Do not guess.
