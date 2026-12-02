---
name: ui-copy
description: Use when writing or changing any text a person reads in Friendly Ledger - labels, buttons, messages, reasons, empty states, letter wording, and the docs in docs/. Covers the glossary words, the writing style, money and date formats, and how to check the text.
---

# Writing text for the app and its docs

The reader is an editor of a small magazine, not an accountant and not a developer. English may not be the first language of everyone who reads the docs. Write so that a careful reader understands each sentence the first time.

## 1. Use the glossary word

`docs/glossary.md` has one word for each idea. Read it before writing. The ones that go wrong most often:

| Write                 | Not                                |
| --------------------- | ---------------------------------- |
| contribution          | gift, donation (in UI and letters) |
| payment               | transaction, entry                 |
| split line            | allocation (that is the code name) |
| categorize            | review, code, classify             |
| needs your decision   | flagged, exception, error          |
| donor, payer          | customer, user                     |
| plan, subscription ID | product, profile                   |

"Donation" stays only where it is a name PayPal or the editor uses, such as the "Monthly donation ($15)" plan or the "420 - donation" category in her sheet.

## 2. Style

- Short, direct sentences. One idea per sentence.
- Say what happened and what to do next: "3 payments are in October, which is closed. Reopen October to import them."
- No em dashes. Use a full stop, a comma or a colon.
- No accounting jargon without a short explanation.
- No filler and no stock phrases: write "use", not "leverage"; "help", not "empower"; leave out "simply", "just", "seamlessly", "please note".
- Sentence case for labels and buttons: "Import another file". Screen names are the exception: "Categorize payments".
- A button says what it does: "Confirm and link subscription", not "OK".
- Never blame the editor, and never show a raw error. Say that nothing was saved when that is true: "The import did not finish. Nothing was saved."
- Status and errors are never shown by color alone. Add text or an icon.
- Handle one and many: "1 payment is", "3 payments are".

## 3. Formats

| Thing              | Format                                                     |
| ------------------ | ---------------------------------------------------------- |
| Money              | `$1,250.00`, always two decimals. Negative: `-$0.80`       |
| Date in the UI     | `Nov 14, 2026`                                             |
| Date in a letter   | `November 14, 2026`                                        |
| Date in the export | A real date cell shown as `m/d/yyyy`                       |
| Account            | `420 · Contributions- Individuals` (the editor's spelling) |
| Time               | `9:02 Pacific`                                             |

Use `formatCents()` from `src/lib/domain/money.ts` and `formatDate()` from `src/lib/domain/import-plan.ts`. Never format money with `.toFixed()`.

## 4. Exact texts are part of the spec

Messages and reasons quoted in `docs/examples.md` and `docs/screens/*.md` are exact. Tests compare them as whole strings. If you change a text:

1. Change it in the screen spec or the example first.
2. Change the code and the test.
3. List the change in your report, so the product owner can accept it.

A reason shown for a suggestion names a plan exactly as Settings does ("Patron Subscription - Print"). Do not shorten plan names.

## 5. Suggestions always carry a reason

Nothing is categorized silently. Every suggestion shows why, in one plain sentence, and the editor confirms it.

## 6. Check

```sh
mise exec -- npx prettier --check docs src
mise exec -- npm run test
```

The commit hook (`hk.pkl`) also runs `typos` and `vale` on docs and Svelte files.

## 7. Vale holds the rules as checks

The style above is enforced by the Vale rules in `.vale/styles/FriendlyLedger/`: the glossary words, em dashes, clichés and buzzwords, sentence length, money and ordinal formats, names and link text. Each rule file starts with a comment that says why it exists. Read `.vale/README.md` first: it explains the levels (errors fail the commit, warnings are shown only) and how to allow one exception.

```sh
mise exec -- vale docs README.md AGENTS.md src
```

- Fix the text. Do not switch a rule off or lower its level to get past it.
- A word Vale should accept goes in `.vale/styles/config/vocabularies/FriendlyLedger/accept.txt`.
- When `docs/glossary.md` changes, update `Glossary.yml` in the same commit.
- The cliché and buzzword lists live in `Cliches.yml` and `Buzzwords.yml`. They are the list to follow. The examples in section 2 are only a reminder.
