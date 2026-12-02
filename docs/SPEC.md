# Friendly Ledger: product and technical spec (v1)

This file is the handover from the design phase. It is written for a developer or coding agent who was not part of the design conversations. Read it fully before writing code. The UX designs are in the exported design canvas (HTML file) in this repository. Where this spec and the designs disagree, this spec wins.

## 1. What the app is

Friendly Ledger is a local-first desktop app for a small US nonprofit publication, Western Friend (legal entity: Friends Bulletin Corporation, a 501(c)(3)). It has one main user: the editor, who is not an accountant.

It does two jobs:

1. **Monthly income coding.** The editor imports the month's PayPal report, records checks from the bank statement, and assigns each payment to chart-of-accounts codes (with splits). The app exports the coded PayPal sheet in the format her bookkeeper already uses. This replaces work she does by hand in a spreadsheet today.
2. **Year-end donation acknowledgment letters.** Because every payment is already coded, the app can produce a correct thank-you letter for each donor in January, including the IRS-required wording.

The app is generic in code. Everything specific to Western Friend (names, accounts, prices, letter text) lives in configuration and seed data, so other small organizations could use it later.

The code is open source. The repository moves to the Western Friend GitHub organization before the first release. **No personal or financial data may ever be committed**: test fixtures use fake data only.

Checks are slightly more frequent than PayPal payments (the readership skews older), so check entry is a core flow, not a side feature.

### Timeline

- Testable prototype: Monday, December 7, 2026 (internal demo to the product owner). It must:
  - import the fake PayPal CSV: preview with counts, duplicates skipped, unknown types flagged;
  - show the Categorize screen: suggestions with reasons, split editor with account and class, Patron split, linking a subscription, Open in PayPal links, the Needs decision queue, bulk confirm;
  - keep everything after a restart.
- Check-in with the editor: Friday, December 11, 2026. The same prototype, run with the fake CSV, to collect her feedback and answers to the open questions. Letters are not part of either date.
- Design for up to 5,000 payments and 2,000 donors per year (real numbers to confirm).
- Ready for real use: first week of January 2027, so letters can be printed and mailed by January 31.

## 2. Users and UX principles

- One user, a few sessions per month, heavy use in December and January. Assume she forgets details between sessions.
- Plain language. No accounting jargon without a one-line explanation next to it.
- **Suggest, never silently decide.** Every automatic classification is a suggestion with a visible reason ("Matched by price: $90.00 is the Patron Subscription - Print price") until the editor confirms it.
- **Show the consequence.** When splitting a payment, show live how it affects the donor's letter.
- **Show where each decision came from:** "Suggested", "Linked plan", "You decided", or "Imported from spreadsheet". There are no user-made rules in v1.
- **The design canvas is a guide** for layout and flow. This spec and `glossary.md` win for behavior and wording. The Import and Categorize screens are specified in `docs/screens/`.
- **Everything is undoable** except sent letters and closed months (closed months can be reopened explicitly). This means two things: a confirmed payment can be changed at any time until its month is closed, and the last action (confirm, bulk confirm, merge, import) has an "Undo" message. There is no general undo history.
- **One clear next step** on the Home screen.
- Accessibility: WCAG AA contrast, full keyboard use, visible focus, body text 15 to 16 px, no meaning by color alone.
- **Dark mode by default.** Settings offers Dark (default), Light, and Match macOS. The design canvas shows the light theme; the same layouts apply to both. Letters and PDFs are always light, because they are printed. Color tokens for both themes are in `SCAFFOLD.md`, step 9.

## 3. Domain rules

### 3.1 IRS rules (summary, not legal advice)

- A donor needs a written acknowledgment for any single contribution of $250 or more to deduct it. One annual summary letter may cover many contributions.
- **Quid pro quo:** if a donor pays more than $75 and receives goods or services (for example a subscription), the letter must describe what they received and give a good-faith estimate of its value. Only the amount above that value is a contribution. The app describes every payment that has both a value part and a contribution part, whatever its amount (decision D24): the disclosure is required above $75 and harmless below it.
- If nothing was received in return, the letter says so ("no goods or services").
- PayPal fees do not reduce the donor's contribution amount.
- The organization's accountant should review the letter wording before first use.

### 3.2 Who gets a letter

- Rule: **a donor gets a letter if their payments in the tax year include any contribution portion.** Letters show the cumulative total for the year.
- Plain subscriptions (no contribution portion) get no letter. This covers Basic, Low-income, International and group subscriptions.
- Monthly donors (for example $15 or $45 per month) get one letter with their total.
- All letters are sent once, at year end (target: by January 31).
- The letter goes to the **payer**, even for gift subscriptions delivered to someone else.
- The meeting notes also say "donations of $45 or less do not receive letters". This may mean a minimum yearly contribution total. Add a setting **"Minimum yearly contribution for a letter"** (default $0, so it changes nothing until confirmed) and confirm the value with the editor.
- The current letters state the contribution amount only, not the subscription amount.

### 3.3 Subscriptions and prices (2026)

Subscriptions are PayPal plans that renew yearly. Value = the part that is not a contribution.

| Product (as named in PayPal)           | Price | Value | Contribution |
| -------------------------------------- | ----- | ----- | ------------ |
| Basic Subscription - Print             | 45    | 45    | 0            |
| Basic Subscription - PDF               | 39    | 39    | 0            |
| Basic Subscription - Both Print & PDF  | 57    | 57    | 0            |
| Patron Subscription - Print            | 90    | 45    | 45           |
| Patron Subscription - PDF              | 78    | 39    | 39           |
| Patron Subscription - Both Print & PDF | 114   | 57    | 57           |
| Low-income Subscription - Print        | 20    | 20    | 0            |
| Low-income Subscription - PDF          | 20    | 20    | 0            |
| Low-income Sub. - Both Print & PDF     | 30    | 30    | 0            |
| International Subscription - Print     | 65    | 65    | 0            |
| International Subscription - PDF       | 39    | 39    | 0            |
| International Sub. - Both Print & PDF  | 85    | 85    | 0            |

- **Patron is confirmed as 50% contribution** (400 Subscriptions + 420 Contributions, equal halves).
- **No physical items or gifts** come with any subscription or donation (confirmed). The only goods or services are the subscriptions themselves.
- International prices are higher because of postage, not a contribution.
- Some prices collide (39, 20). That is harmless: the colliding products have the same value and no contribution.
- **Recurring donations are also PayPal plans** (for example a $15 monthly plan). They are 100% contribution (account 420). The plan catalog must therefore have a `kind`: `subscription` or `recurring_donation`.
- There is also a one-time product, "One year of magazine" (prices to be confirmed).
- Prices are versioned by year. A price list row has `valid_from` / `valid_to`.

### 3.4 Group rates (paid by check, per subscriber)

| Group size | Print | PDF | Both |
| ---------- | ----- | --- | ---- |
| 1 to 4     | 45    | 39  | 57   |
| 5 to 15    | 37    | 31  | 52   |
| 16 or more | 32    | 26  | 46   |

- 100% to account 400. No letter.
- The group subscription feature was shelved until next year. For v1, store this table as reference data only. The editor codes group orders by hand (account 400).
- Later: suggest a match when a check amount is an exact multiple of a tier rate, with the count inside that tier (for example $296 = 8 x $37 print).
- **Out of scope for v1:** one order with mixed formats; a meeting contribution added on top of a group order. The editor enters these by hand with split lines. Do not auto-suggest them.
- Group orders are sometimes paid through the PayPal donate button with a note. The statement has no note column, so the editor reads the note through "Open in PayPal".

### 3.5 Chart of accounts (income accounts relevant to v1)

| Code   | Name                           | Letter role                                                                       |
| ------ | ------------------------------ | --------------------------------------------------------------------------------- |
| 400    | Subscriptions                  | value (stated on Patron letters, not a contribution)                              |
| 410    | Ad Revenue                     | none                                                                              |
| 420    | Contributions- Individuals     | contribution                                                                      |
| 420.2  | Contributions- Quaker Meetings | contribution (organization donor)                                                 |
| 420.31 | Special Giving- Major Gifts    | contribution                                                                      |
| 420.32 | Special- Gifts that Earn Match | contribution (donor's own part)                                                   |
| 420.33 | Special- Major Gifts, Matching | contribution from the **matching organization**, never on the individual's letter |
| 430    | YM Subsidies                   | none (to confirm)                                                                 |
| 450    | Interest Inc.                  | none                                                                              |
| 465    | Sales - Backlist               | none (bookstore)                                                                  |

- Each split line also has a **class**: `magazine`, `web`, `books` (list is configurable).
- PayPal fees post to an expense account, probably 620.9 Online Sales Fees (to confirm). Expense accounts are otherwise out of scope.
- The full chart has many expense accounts. v1 only needs income accounts plus the fee account.

## 4. Data sources

### 4.1 PayPal CSV (monthly, the main source for PayPal payments)

The editor's file is a PayPal **monthly or custom statement** (https://developer.paypal.com/reports/monthly-custom-statements, read 2 December 2026). It is not the Activity Download report. A statement has exactly these 18 columns:

```
Date,Time,Time Zone,Description,Currency,Gross,Fee,Net,Balance,Transaction ID,From Email Address,Name,Bank Name,Bank Account,Shipping and Handling Amount,Sales Tax,Invoice ID,Reference Txn ID
```

Example row:

```
9/8/26,4:05:00,America/Los_Angeles,Subscription Payment,USD,15,-0.80,14.20,"12,345.67",FAKE0000000000001,person@example.com,Person,,,0,0,00000000000000000000000000000001,I-FAKESUB00001
```

Parsing rules:

- A statement includes only transactions that change the PayPal balance. Pending items (uncaptured authorizations, pending eChecks, unresolved disputes) are not in it, so there is no Status column and none is needed. Refunds and reversals do appear. The columns are fixed: Note and Item Title cannot be added, and "Open in PayPal" is the way to read a payer's note.
- PayPal's reports can change. So the header check is strict, and the meaning of each Description value is data, not code.
- **Her file has been through Excel.** PayPal writes `MM/DD/YYYY` dates and two-decimal amounts. Her sample has short dates such as `9/8/26`, amounts such as `15` and rows of only commas at the end, which is what Excel does when it saves a CSV again. The importer accepts both forms.
  - Excel can also turn an ID into a number such as `1.23457E+16`. A Transaction ID that looks like that stops the row, with the reason "This ID looks changed by Excel. Import the original file from PayPal."
  - The Import screen says once: "Use the file as downloaded from PayPal. Opening and saving it in Excel can change it."
- Dates are `MM/DD/YYYY` or `M/D/YY`. Times are in the `Time Zone` column (America/Los_Angeles). **Assign the tax year in that time zone**, not UTC and not the computer's local time.
- `Description` holds the PayPal payment type (for example "Subscription Payment").
- `Gross` may have no decimals ("15"). `Fee` is negative. `Balance` has thousands separators. Store money as **integer cents**.
- `Reference Txn ID` is the parent transaction. A value starting with `I-` is a **subscription ID**. Anything else is a parent Transaction ID, such as the original payment of a refund.
- There is **no plan ID** in the export. Plans are identified by linking each `I-...` subscription ID to a plan once (see 5.2).
- `Invoice ID` looks generated by the website. Keep it; it may later link to website orders.
- The file ends with many empty rows (only commas). Skip them.
- `Transaction ID` is unique. Use it to skip duplicates when a file is imported twice.
- A row with an empty `Transaction ID` goes to "Needs decision" with the reason "No PayPal transaction ID." It is never imported silently. On a second import, a row with the same date, time, gross and email counts as the same row and is skipped.
- Ignore: Balance, Bank Name, Bank Account, Shipping and Handling Amount, Sales Tax. Bank Name and Bank Account are filled in on transfers to the bank. The importer may use "Bank Name is not empty" as a sign that a row with an unknown Description value is a transfer, but it never saves either value.
- **Description values have a role**, kept in a table the editor can change (`paypal_descriptions`): income, refund, or not money in. A statement shows everything that moves the balance, so transfers to the bank, currency conversions, fee adjustments and holds are expected. Only "Subscription Payment" has been seen in her file. PayPal does not document the Description values of a statement, so the other seeded values are guesses, marked unconfirmed, until she sends her real list.

  | Role                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Seeded Description values                                                                                                                                                      |
  | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | income                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Subscription Payment, Donation Payment, Website Payment, Express Checkout Payment, General Payment, Mobile Payment                                                             |
  | refund                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Payment Refund, Payment Reversal, Chargeback                                                                                                                                   |
  | not money in                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | General Withdrawal, User Initiated Withdrawal, General Currency Conversion, Hold on Balance for Dispute Investigation, Reversal of General Account Hold, General Authorization |
  | The seed also holds the names from PayPal's transaction event code reference (https://developer.paypal.com/reports/reference/t-codes/, read 2 December 2026) where they differ: "Standard web checkout payment" (income), and "General authorizations", "General withdrawal - bank account", "Manual withdrawal", "Bank deposit to PayPal account", "General account hold" and "Hold on available balance" (not money in). That reference writes the names in sentence case ("Subscription payment"), and does not list "Website Payment" or "User Initiated Withdrawal", so matching ignores capitals and those two stay as guesses. |
  - Rows that are not money in are **not stored**. The preview counts them and lists their Description values.
  - An unknown value with a positive Gross is stored as "Needs decision" with the reason "PayPal type not recognized." The preview names the new value so it can be added to the table.
  - An unknown value with a negative Gross is not stored. The preview lists it as "not imported, please check".

- **Refunds** are stored as their own payment in the month they happened, linked to the original payment. The fee is stored as PayPal gives it. A refund reduces the original payment's contribution for letter totals, even when the original is in a closed month; the closed month itself does not change. If the original is in an earlier tax year whose letter was sent, the refund goes to "Needs decision" with the reason "Refund of a 2025 payment. The 2025 letter was already sent." (with the real year).
- **Donors are created at import** (see 5.5).
- **Other currencies.** The payment is stored in its own currency, and its split lines are always in US dollars. A statement shows the currency conversion as two more rows with the payment's Transaction ID in `Reference Txn ID`: minus the foreign net amount, plus the US dollars. The lines add up to the gross amount in dollars: US dollars received × (foreign gross ÷ foreign net), rounded to cents. The suggestion rules run on that amount, and the reason shows the calculation first (example A12b). The editor can change the lines. Without a conversion row the payment stays in "Needs decision" and cannot be confirmed. The conversion rows are not stored, and only rows of the same file count: an import never changes a payment of another import. A refund in another currency goes to "Needs decision" (example C5).
- **Closed months.** Rows dated in a closed month are not imported, so an import cannot change a month already sent to the bookkeeper. The preview says "3 payments are in October, which is closed. Reopen October to import them."
- **Not a PayPal statement.** When fewer than half of the required columns are found, the app says "This file doesn't look like a PayPal statement." and does not offer the column mapping.
- Validate headers on import. If a required column is missing, show a mapping step. Otherwise there is no mapping UI.

### 4.2 The editor's coded PayPal sheet (her current spreadsheet format)

This is what she sends the bookkeeper monthly today. The app must **export** this format (v1) and **import** it once for the first-time setup (v1).

| date       | from / (TO)          | category               | class    | amount | PayPal fee |
| ---------- | -------------------- | ---------------------- | -------- | ------ | ---------- |
| 9/10/2026  | person a             | 420 - donation         | magazine | 15     | -0.80      |
| 10/3/2026  | person c             | 465 - books, back list | books    | 21     | -0.91      |
| 12/24/2024 | person e             | 400 - subscription     | magazine | 45     | -1.39      |
| 12/24/2024 | :: split :: person e | 420 - donation         | magazine | 45     | 0          |

- Her workbook stores real Excel dates. The export writes **date cells**, displayed as `m/d/yyyy`.
- Split lines start with `:: split ::` and carry fee 0. The fee is on the first line only.
- Category strings are not exactly the chart names (for example "420 - donation" vs "420 · Contributions- Individuals"). Keep a mapping from category strings to account codes.
- Her dates may differ from PayPal's by a few days (recording date). Hand-entered data has typos (the sample has a year of 1962).

### 4.3 The bank workbook (checks)

- She has one large Excel workbook with several sheets, including bank debits and credits for all platforms. Her bank cannot export CSV.
- The coded PayPal transactions are on a separate sheet.
- **Ownership rule to avoid double counting:** PayPal payments come only from the PayPal CSV. Checks and other non-PayPal income come from the bank side. The app never reads PayPal lines from the bank side as income, and ignores PayPal-to-bank transfers.
- v1: checks are typed in the Record checks screen, matched against the deposit total on the bank statement. Importing checks from the workbook is a possible later step (waiting on a sample of that sheet).

### 4.4 Donor mailing addresses

- Addresses are **not** in the PayPal report or the transaction records. They live in a separate database.
- **v1 does not import addresses.** Why: matching a second database to donors is the most complex part of letters and is not needed to prove the app.
- Each donor has an **optional** mailing address, typed by hand in the donor screen. It carries over to later years.
- The letter prints the address block only when the donor has an address. Otherwise the letter starts with the date and greeting. A missing address never blocks a letter.
- The Letters screen exports a **recipient list** (CSV: name, email, contribution total, letter version) for every donor who gets a letter. The editor can use it with her address database for envelopes or labels.
- Later: an address import from that database (match by email first, then name).

### 4.5 Sample letter (current wording, seed for template)

```
Western Friend                         <- heading, prominent; final letterhead TBD

{letter_date}

{donor_name}            <- address block: only if the donor has an address
{street_address}
{city}, {state} {zip}

Dear {greeting},

Thank you for your generous contribution to Western Friend in {year} in the amount of {total}. You received no goods or services in exchange for this contribution.

Western Friend is published under the 501(c)3 nonprofit status of Friends Bulletin Corporation, EIN 93-1156843.

Thanks again for your steady support of Western Friend. I am glad to join you in supporting this long-standing publishing venture, which helps keep Friends in the West connected with each other – and with Friends beyond our region as well – during this tumultuous moment in history.

In gratitude,

{signature_image}

Caitlin Churchill
Editor / Executive Director
```

The PDF must include the EIN and match this layout (confirmed in the meeting).

There must be **two versions**:

1. **Contributions only:** as above.
2. **Includes a subscription (Patron):** the first paragraph says "contributions" and the total, then adds a locked paragraph per quid pro quo payment, for example: "This total includes $45.00 from your subscription payment of $90.00 on November 14, 2026. In exchange for that payment you received a one-year Patron print subscription to Western Friend, with an estimated value of $45.00. You received no goods or services in exchange for your other contributions."

The words for what the donor received ("a one-year Patron print subscription to Western Friend") come from the plan's `letter_description`, so the template names no plan.

The required sentences are locked in the template editor. Everything else (heading, closing paragraph, signer) is editable in Settings. Optional setting: list each payment under the total (off by default).

## 5. Matching and suggestion logic

### 5.1 Order of suggestions for a PayPal payment

1. **Linked subscription:** `Reference Txn ID` is an `I-...` ID already linked to a plan. Split by the plan's price list entry. Highest confidence.
   - The price is the plan's price list entry valid on the payment date. Older entries stay in `plan_prices`, so past prices still match.
   - If the amount differs from that price: "Needs decision", with the reason "Amount $X differs from the plan price $Y on this date."
   - If the plan has no price on that date: "Needs decision".
2. **Price match on an unlinked subscription payment:** amount equals a plan price. Suggest that plan's split. On confirm, also link the `I-...` ID to the plan, so renewals match automatically.
   - If two plans share the price and split it the same way, suggest that split and link no plan. If they split it differently: "Needs decision".
   - If the amount matches no plan price: "Needs decision", with a recurring contribution (420) offered as the first choice. Why: a subscriber still paying an old price must not be suggested as a contribution.
3. **No subscription ID:** suggest a contribution (420, or 420.2 for a donor marked as an organization) only if nothing contradicts it. Send to "Needs decision" if the amount equals a single subscription price on the payment date (plans of kind subscription only; not group rates, not multiples), or if the payer looks like an organization and the editor has not answered yet (see 5.5).
4. Otherwise: "Needs decision".

**Similar payments.** The Categorize screen can confirm several payments in one step. Similar means: not yet confirmed, in the same month, with the same suggestion reason. "Same reason" compares stored values, never the reason text: the suggestion code, the plan ID, and the amount when no single plan applies (a price two plans share). The editor sees the list first. It is a bulk confirm, not a stored rule, and it is never based on the payer alone.

**Payment status changes:**

| From                      | To                          | When                                                                                      |
| ------------------------- | --------------------------- | ----------------------------------------------------------------------------------------- |
| (import)                  | suggested                   | A safe suggestion exists                                                                  |
| (import)                  | needs_decision              | No safe suggestion                                                                        |
| suggested                 | confirmed                   | Editor confirms (or bulk confirm)                                                         |
| suggested                 | needs_decision              | Editor clicks "Not right"                                                                 |
| needs_decision            | confirmed                   | Editor enters split lines that add up                                                     |
| suggested, needs_decision | excluded                    | Editor marks it "Not income"                                                              |
| excluded                  | needs_decision              | Editor restores it                                                                        |
| suggested, needs_decision | suggested or needs_decision | Editor answers the organization question or changes the donor, and the app suggests again |
| confirmed                 | confirmed                   | Editor edits the split (month open)                                                       |

All changes are blocked while the payment's month is closed or the payment is in a sent letter.

Always show the reason for a suggestion in plain words. Reasons name plans exactly as Settings does.

The rules are in `src/lib/domain/suggestions.ts`. Each result has a code (for example `price_match`), which is stored with the payment and is what "the same suggestion reason" compares.

### 5.2 Subscription links (`I-...` to plan)

- Table of subscription ID, payer, plan, linked date.
- Unknown IDs show "Not linked to a plan yet" with an **Open in PayPal** link so the editor can look up the plan in her browser.
- No PayPal API in v1 (no API key available). Links, as far as we know (verify with a real ID):
  - Transaction: `https://www.paypal.com/activity/payment/{transaction_id}`
  - Subscription: `https://www.paypal.com/billing/subscriptions/{subscription_id}`

### 5.3 Checks

- Entered in a deposit batch with the deposit total from the bank statement. The app shows matched or how much it is off.
- Each check stores the date written on it, and the batch stores the deposit date. The tax year comes from the **date on the check**, and the editor can override it. (Default until confirmed with the editor and the accountant: open question 12.)
- Group-rate multiples are suggested as above.

### 5.4 First-time setup import

- Inputs: PayPal CSV for the year so far, and her coded PayPal sheet for the same period.
- Match rows by same gross and same fee, dates within 5 days. Copy codes and splits onto matched PayPal payments.
- Unmatched PayPal rows go to "Needs decision". Unmatched sheet rows are listed for checking (often typos).
- Her spreadsheet is only read, never changed.

### 5.5 Donors at import

- A donor is created at import, so the Categorize screen can show it.
- Match order: (1) email, exact and case-insensitive, against all of a donor's emails: automatic. (2) Same name with a different or missing email: shown as "Possible match" with Confirm / New donor. Never automatic.
- One person with two emails: the editor merges the donors, and the donor keeps both emails. Later payments from either email then match automatically.
- **Organizations:** a keyword list in Settings (seeded: Meeting, Friends, Church, Quaker, Foundation, Fund, Trust, Society, Association) suggests "Looks like an organization". Keywords match whole words, in any capitals, so "Fund" does not match "Fundy". The editor confirms once, and the donor then stays marked. The keyword match alone sends the payment to "Needs decision", for one-time and recurring payments, until she answers.
- **Organizations are decided per line.** A contribution line from a donor marked as an organization uses 420.2 in place of 420: on one-time payments, on recurring donation plans and on the contribution half of a Patron subscription. A subscription value line stays 400 for any payer. The reason then ends with "The donor is an organization, so the contribution goes to 420.2." Both account codes are settings.

### 5.6 Import undo

Undo deletes the batch's payments, the donors the batch created that have no other payments, and the subscription links created by confirming payments in the batch. If any payment in the batch is confirmed, the undo dialog says how many and that their categorization will be lost. Undo is blocked if any payment is in a closed month or a sent letter.

An import never changes a payment of another import. Undo therefore returns the database to the state before the import, and a test compares every table to check it.

## 6. Data model (starting point)

All money as integer cents. All tables have `created_at`, `updated_at`.

The schema is in `src-tauri/migrations/0002_schema.sql`, and the seed data (section 10) is in `0003_seed_western_friend.sql`. If this list and the migrations disagree, the migrations are right. Account codes are text (`420.31`), dates are text (`YYYY-MM-DD`).

- `donors`: id, display_name, greeting, type (`person` | `organization`), emails (separate table `donor_emails` for many), optional address fields (all nullable), letter_method (`paper` | `email`), notes, merged_into_id.
- `payments`: id, source (`paypal` | `check`), external_id (PayPal Transaction ID, unique per source), date_local, time_local, time_zone, tax_year, gross_cents, fee_cents, currency, payer_name_raw, payer_email_raw, description_raw, reference_txn_id, invoice_id, note, check_number, check_batch_id, refund_of_payment_id (a refund points at the original payment), donor_id, status (`needs_decision` | `suggested` | `confirmed` | `excluded`), tax_year_overridden, suggestion_code, suggestion_reason, suggested_plan_id (why the app suggested a split or asked for a decision), import_batch_id, month_id. For a check, date_local is the date written on the check.
- `allocations`: id, payment_id, account_code, class, amount_cents, value_description (for letters), source (`suggested` | `user` | `plan` | `imported`), sort_order. Sum of allocations must equal gross; this is checked in code, not by the database.
- `accounts`: code, name, kind (`income` | `expense`), letter_role (`contribution` | `contribution_org` | `contribution_matching_org` | `value` | `none`), default_class, active.
- `classes`: code, name, sort_order, active. The configurable list of classes (`magazine`, `web`, `books`).
- `paypal_descriptions`: description, role (`income` | `refund` | `not_money_in`), confirmed. What each value of the PayPal Description column means (section 4.1).
- `sheet_categories`: category, account_code. Maps the category text in the editor's coded sheet to an account (section 4.2).
- `plans`: id, paypal_plan_id (optional), name, kind (`subscription` | `recurring_donation` | `one_time`), letter_description, active.
- `plan_prices`: plan_id, valid_from, valid_to (empty = still in use), price_cents, value_cents, value_account, contribution_account. The contribution is price minus value.
- `group_rates`: tier_min, tier_max (empty = "or more"), format (`print` | `pdf` | `both`), price_cents, valid_from, valid_to.
- `subscriptions`: subscription_id (`I-...`), plan_id, donor_id, linked_by_payment_id (the payment whose confirmation created the link, so undo can remove it), linked_at. An ID with no row is "not linked to a plan yet".
- `check_batches`: id, deposit_date, expected_total_cents, status (`open` | `saved`).
- `import_batches`: id, kind (`paypal_csv` | `coded_sheet`), file_name, imported_at, row_counts (JSON). Undo = delete the batch's payments if none are in a closed month or sent letter. Donors keep the ID of the batch that created them (`import_batch_id`), and a new donor with the same name as another keeps that donor's ID (`possible_match_donor_id`) until the editor answers. `type_confirmed` on a donor records that she has said whether it is a person or an organization. A payment in another currency keeps `converted_usd_cents`.
- `months`: id, year, month, status (`open` | `closed`), closed_at.
- `letters`: id, donor_id, tax_year, version, status (`draft` | `ready` | `sent` | `corrected`), sent_at, method, snapshot (frozen rendered content), corrects_letter_id.
- `settings`: key/value for organization details, signer, letter template parts, time zone, PayPal fee account, minimum yearly contribution for a letter, organization keywords, appearance, backup folder.

## 7. Screens (v1)

See the design canvas for layouts. Each screen below exists there.

1. **Home:** months of the tax year (closed / in progress / not started), the current month's checklist (import, checks, categorize, close and export), "Needs your attention" list, totals by account, backup status.
2. **Import PayPal:** choose file, header check, preview (new, duplicates skipped, not money in, suggestions by type, new subscriptions), confirm. Import history with undo.
3. **Categorize payments:** one at a time (default) and table view. Payment details with Open in PayPal links, donor match, suggestion with reason, split editor with account + class + amount + letter role, quick choices, live "effect on the letter" preview, blocking error when lines do not add up. Offer to apply the same split to similar payments.
4. **Record checks:** deposit batch, fast keyboard entry, running total vs bank statement.
5. **Close month and export:** totals by account, export preview in the coded-sheet format, export .xlsx, close/reopen month.
6. **Year-end letters:** who gets a letter, pre-flight checklist (uncoded payments, possible duplicate donors, price list confirmed; missing addresses are information only, not a blocker), letter list with status, export PDFs for print, export recipient list (CSV), mark as sent (locks the letter).
7. **Letter preview:** both versions, highlight of filled-in fields.
8. **Settings:** organization (legal name, publication name, EIN, return address, time zone), letters (signer, signature image, templates, who gets a letter), chart of accounts with letter roles, plans and prices (link to price list), PayPal subscription links, PayPal report format, backups, export/import settings file.
9. **Price list:** per year, editable value per product, computed contribution, group rate table.
10. **First-time setup import** (5.4).
11. Not designed yet: Donors list, donor detail, donor merge. Keep them simple: list with flags (missing address, possible duplicate), detail with payments and letters, side-by-side merge with undo.

## 8. Out of scope for v1

- PayPal API.
- Expense accounts and full bookkeeping.
- Importing checks from the bank workbook (later, after seeing a sample).
- Mixed-format group orders and contributions on top of group orders (manual split only).
- Sending email from the app. **v1 stops at PDF letters** (one combined PDF for printing plus one PDF per donor). Email is a stretch goal.
- Group-rate matching (shelved until next year; see 3.4).
- Importing addresses from the separate address database (see 4.4). Addresses are optional and typed by hand in v1.
- Multiple users or sync between computers.

## 9. Technical decisions

- **Stack:** SvelteKit 3 (TypeScript) + Tauri 2 + SQLite. Tool versions are pinned in `mise.toml`.
- **SvelteKit 3 as a static SPA:** configured in `vite.config.ts` (SvelteKit 3 has no `svelte.config.js`). `adapter-static`, `ssr = false`, `prerender = false` for every route. No `+page.server.ts`, no form actions, no server hooks. Tauri has no Node server.
- **Database:** `tauri-plugin-sql` with SQLite. Migrations are an append-only, versioned list applied at startup in a transaction. Never edit a released migration. Migrations become frozen at the first release tag (decision D19). Debug builds use their own database file, `friendly-ledger-dev.db`.
- If developing in the browser before Tauri is added, put all data access behind a small repository interface, so the Tauri implementation can replace a temporary one without touching UI code. Adding Tauri early is recommended, because the data layer depends on it.
- **App identifier:** choose it once in `tauri.conf.json` (for example `org.westernfriend.friendlyledger` or a neutral `app.friendlyledger`) and never change it. It decides the data folder; changing it makes existing data appear lost.
- **Backups:** copy the database file automatically before migrations, before every import, and after each session. Follow the 3-2-1 rule agreed in the meeting: the original, a copy on an external drive, and a copy in an iCloud Drive folder. The user picks the backup folders in Settings. Show last backup time on Home. Provide restore.
- **Platform:** the editor uses a **Mac**. Build and test for macOS first.
- **Updates:** `tauri-plugin-updater` with signed releases on GitHub (`tauri-action` in CI). Sign with a paid Apple Developer ID certificate and notarize, so the app installs without security warnings. The developer holds the Apple Developer ID and signs and notarizes the app. Build a universal binary (Apple silicon and Intel) until the editor's Mac is known. See `docs/release.md`.
- **Open source hygiene:** add `*.db`, `*.sqlite`, real CSV/XLSX exports and backup folders to `.gitignore`. Fixtures in `tests/fixtures/` contain fake names, emails and IDs only.
- **Money:** integer cents everywhere. Format only at display.
- **Time zone:** tax year from the payment's own time zone (America/Los_Angeles for PayPal).
- **Privacy:** no SSNs or bank account numbers stored. Rely on OS disk encryption (FileVault/BitLocker) for data at rest.
- **Exports:** .xlsx for the bookkeeper sheet, PDF for letters.

## 10. Seed data

Seed on first run (and keep editable): the chart of accounts in 3.5, the price list in 3.3, group rates in 3.4, the letter template in 4.5, organization details (Friends Bulletin Corporation, Western Friend, EIN 93-1156843, signer Caitlin Churchill, Editor / Executive Director), time zone America/Los_Angeles, category-string mapping for the coded sheet ("400 - subscription" to 400, "420 - donation" to 420, "465 - books, back list" to 465, "420.2 · Contributions- Quaker Meetings" to 420.2).

## 11. Open questions (do not guess; leave configurable)

1. Minimum yearly contribution for a letter: $0 or $45? (see 3.2)
2. Exact letterhead content (the editor will send heading and address details).
3. How does the editor address envelopes today: from her address database (labels or mail merge), or with window envelopes? If window envelopes, the address on the letter becomes important and the address import may move up (see 4.4).
4. Which account receives PayPal fees (620.9 or 620.1).
5. Do Quaker meetings (420.2) and matching organizations (420.33) receive letters? Does 430 ever?
6. Low-income subscription value on records: price paid or Basic price (no letter either way).
7. "One year of magazine" prices and how it appears in PayPal.
8. Does she download a **monthly statement** or a **custom statement** from PayPal? Monthly statements fit her routine and are the simplest instruction to give.
9. Structure of the bank workbook's check rows (one row per check, or deposit totals only).
10. Accountant review of the version 2 letter, with the wording as it is now (decision D21). Descriptions to confirm: "a one-year Patron print subscription", "a one-year Patron PDF subscription", "a one-year Patron print and PDF subscription".
11. **How do 2026's checks get into the app before the January letters?** This is the biggest schedule risk. Options: (a) import the check rows from her workbook (needs a fake-data sample of that sheet); (b) type January to November checks by hand, if there are few; (c) this year the app writes letters for PayPal donors only, and check donors are handled the old way. Until answered: build the PayPal steps as planned, and do not start (a) without a sample.
12. Which date sets a check's tax year? Built as: the date on the check, with an override (5.3). Confirm with the editor and the accountant.
13. Which Description values appear in a year of her statements? (A list of the values only, no other data.) Until answered: the seeded list in 4.1, marked unconfirmed.
14. Does she open the PayPal file in Excel before saving it? If so, ask her to keep the original download for the app.
15. What does she do today when a payment from an earlier year is refunded after its letter was sent? Until answered: "Needs decision" (4.1).
16. Do donor-advised funds, PayPal Giving Fund or employer giving platforms occur? Until answered: mark such donors as organizations, categorize them as contributions, and leave them out of letters.
17. Real yearly volumes: PayPal payments, checks, donors, letters.
18. The editor's macOS version and chip.
19. Do payments or refunds in another currency happen at all? The editor says everything is in US dollars. Until a real example is seen: a refund in another currency goes to "Needs decision", and nothing more is built. How PayPal shows the conversion rows of such a refund is not known.
20. Conversion rows are found by the text "Currency Conversion" in the Description, not by a row in the editable descriptions table. Fine for now.
21. Examples A12b (the part about a missing conversion), C1 (the refund's donor) and C5 were worded by the coding agent, not by the editor. They are unconfirmed.

### MVP boundary

Any case that the main flow does not need goes to "Needs decision" with a plain reason, and the editor handles it by hand. No automation, no special logic and no new examples for it.

This covers: other currencies, refunds of payments in other files or earlier years, refund conversions, group orders, organizations beyond the 420.2 swap, and unusual PayPal types.

The currency and refund code that exists is tested and stays, but it is frozen: no further work on it. Ask the human before starting anything that is not in the build order.

## 12. Suggested build order

**Prototype for Monday, December 7** (steps 1 to 4, with fake data): the editor should be able to import a fake PayPal CSV, see suggestions, and code payments with splits. Packaging and signing can wait.

1. Project setup: SvelteKit 3 static + Tauri 2, identifier fixed, SQLite with migration runner, backup-before-migration. (Backup-before-migration is postponed until after the prototype. It must be done before the editor's first install: see `docs/release.md`.)
2. Settings and seed data: accounts, price list, group rates, organization.
3. PayPal CSV import with parsing rules, duplicate skipping, import batches and undo. Unit tests with the sample row.
4. Categorize screen: suggestions (5.1), split editor, subscription linking.
5. Checks entry.
6. Close month and export to the coded-sheet format. Test against the sample sheet layout.
7. First-time setup import and matching.
8. Donors list, detail (with the optional address), merge.
9. Letters: rules, both template versions, PDF export, mark as sent, frozen snapshots.
10. Packaging, signing, updater.

Write tests for: CSV parsing (dates, decimals, empty rows, time zones at year boundaries), price and group-rate matching, allocation sums, letter eligibility, and letter text for both versions.
