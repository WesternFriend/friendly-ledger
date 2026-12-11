---
name: fake-data
description: Use when writing or editing fixtures, test data, sample rows in docs, screenshots or seed data in Friendly Ledger, and before committing any CSV, spreadsheet, database or PDF. The repository is public, so every name, email, ID, amount and balance must be invented.
---

# Fake data only

This repository is public. The app handles donors' names, payments and tax letters. Nothing from a real file may be committed: not in fixtures, tests, docs, comments, commit messages, logs or error messages. See `docs/privacy.md`.

## How to invent each kind of value

| Value                 | Use                                                                         | Never                                            |
| --------------------- | --------------------------------------------------------------------------- | ------------------------------------------------ |
| Person's name         | Obviously made up: "Alex Sample", "Devon Sample", "Taylor Fictional"        | A real donor, subscriber or staff name           |
| Organization          | "Fake Valley Friends Meeting", "Sample Family Foundation"                   | A real meeting, church or foundation             |
| Email                 | `name@example.com` (or `example.org`, `example.net`)                        | Any real domain                                  |
| PayPal Transaction ID | `FAKE0000000000001`, counting up                                            | An ID copied from a statement                    |
| Subscription ID       | `I-FAKESUB00001` in fixtures, `I-TEST00000002` in examples                  | A real `I-` ID                                   |
| Invoice ID            | Zeros with a counter                                                        | A real one                                       |
| Bank name and account | "Fake Community Bank", `0000`. The app must still never store them          | A real bank or any digits of a real account      |
| Balance               | Invented, such as `12,345.67`                                               | A balance from a real statement                  |
| Date and time         | Any plausible date. Do not reuse the date and time of a real row            | The exact date and time of a real payment        |
| Amounts               | Prices from the public price list are fine ($45, $90, $15). Invent the fees | Amount, fee and net copied together from one row |
| Address, phone        | Leave empty, or "1 Example Street"                                          | Anything real                                    |

Public facts are fine: the organization's name and EIN, the signer's name and title, the price list, the chart of accounts.

**The rule for a real file:** look at its shape, then write new rows by hand. Do not copy a real row and change a few fields. A date, time and amount together can identify a payment.

## Where data files may live

- `tests/fixtures/`: fake files only. Describe each file and what its rows cover in `tests/fixtures/README.md`.
- `docs/`: short sample rows inside the docs.
- `fake-data/`: statements written by `npm run fake:paypal` for manual testing. Git ignores this folder. Never copy a generated file into `tests/fixtures/`: fixtures are written by hand, row by row, and described in their README.
- Nowhere else. The commit hook (`hk.pkl`, step `no-data-files`) refuses `.csv`, `.xlsx`, `.xls`, `.pdf`, `.db` and `.sqlite` files outside those two folders.

## Fake PayPal statements for manual testing

`npm run fake:paypal` (`scripts/fake-paypal-csv.ts`) writes a statement with Faker. Names look like real people's, so they read naturally on screen. Everything else follows the table above: `example.com`, `example.org` or `example.net` emails, `FAKE` Transaction IDs that include the month (so files for different months never collide), `I-FAKESUB` subscription IDs, prices from the price list, and "Fake Community Bank".

- `--seed` keeps the same payers in every month, so renewals and monthly donors repeat.
- `--months 3` writes a custom statement over three months.
- `--excel` writes the form Excel saves. `--edge-cases` adds an EUR payment, an unknown Description value, a row with no Transaction ID and a chargeback.
- Run with `-- --help` for all options. The test in `scripts/fake-paypal/generate.test.ts` reads the output through the real importer.

## Before you commit

1. Run `git status` and read the list for data files.
2. Search what you are adding for anything that looks real: a domain that is not `example.com`, an ID that does not start with `FAKE`, `I-FAKE` or `I-TEST`.
3. If a real value was committed earlier and not pushed, tell the human. Do not rewrite history on your own.

## If gitleaks stops the commit

Gitleaks runs on every commit and push (`hk.pkl`). Its settings and allow-list are in `.gitleaks.toml` at the repository root. The allow-list covers `tests/fixtures/`, where fake IDs can look like secrets.

- A fake value outside `tests/fixtures/` trips gitleaks: change the value so it no longer looks like a secret, or move the data into a fixture.
- Do not widen the allow-list, add a path to it or skip the hook on your own. Ask the human.
- If `.gitleaks.toml` is missing, gitleaks runs with its defaults. Say so in your report instead of creating the file.

## In code

- No `console` calls in app code: logs can leak names and amounts. The linter enforces it.
- Error messages shown to the editor say what happened in plain words. They never include a donor's name, an email or an amount from the data.
