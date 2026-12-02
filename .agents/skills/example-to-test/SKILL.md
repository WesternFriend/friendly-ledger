---
name: example-to-test
description: Use when writing or changing a test for a domain rule in Friendly Ledger, when adding an entry to docs/examples.md, or when code and an example disagree. Covers how to turn an examples.md entry (A1, B5a, C2 and so on) into a Vitest test, and what to do on a conflict.
---

# Turn an example into a test

`docs/examples.md` holds worked examples with exact expected results. They are the acceptance tests of the app, written by the product owner.

**If code and an example disagree, the example is right.** Change the code. If you think the example itself is wrong, stop and ask the human. Never change an example to match the code without saying so in your report.

## Steps

1. **Find the rule's home.** Pure rules live in `src/lib/domain/` (no Svelte, no Tauri, no database). The test sits next to the file: `suggestions.ts` and `suggestions.test.ts`.
2. **Name the test after the example.** Start the title with its ID, so a failing test points at the doc:

   ```ts
   it('B5a: a recurring payment that matches no price needs a decision', () => {
   ```

3. **Copy the expected values exactly.** Amounts become integer cents (`$90.00` is `9000`). Messages are compared as whole strings, including the full stop. Do not use `toContain` for a message the example quotes in full.
4. **Use the example's own inputs.** If the example says `I-TEST00000002`, use that ID.
5. **Assert the whole result where it is small.** `toEqual` on the full object catches fields that should be empty. Use `toMatchObject` only when the rest is covered elsewhere.
6. **One example can need several tests.** A sentence such as "It is never suggested or imported silently" is its own assertion.

## Which kind of test

| The example is about                               | Test it in                                                        |
| -------------------------------------------------- | ----------------------------------------------------------------- |
| Parsing, suggestions, splits, letters, totals      | `src/lib/domain/*.test.ts`, with plain objects                    |
| What ends up stored (import, undo, confirm, links) | `src/lib/db/*.test.ts`, with `createTestSql()` from `test-sql.ts` |
| The schema or the seed data                        | `src/lib/db/migrations.test.ts`                                   |
| A whole file                                       | The fixtures in `tests/fixtures/` (see the `fake-data` skill)     |

`createTestSql()` gives a real SQLite database with the real migrations applied. Do not mock the database.

## When you add behaviour that no example covers

Write the example first, in `docs/examples.md`, in the same style: inputs, the expected result, and one line of "Why" when the rule is not obvious. Give it the next free ID in its section (`A12a` between `A12` and `A13` is fine). List the new example in your report, so the product owner can accept or correct it.

## Rules that the linter enforces

- No `parseFloat` and no `.toFixed()`. Use `toCents()` and `formatCents()` from `src/lib/domain/money.ts`.
- No real data in a test. See the `fake-data` skill.

Run `mise exec -- npm run test` and `mise exec -- npm run lint` before you finish.
