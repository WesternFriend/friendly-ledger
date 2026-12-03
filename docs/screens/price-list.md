# Screen: Price list

Status: built for the demo on 11 December 2026. On 3 December 2026 the product owner clicked through it and asked for one rule for every plan and a calmer table. The text below is the result. Not clicked through again yet.

Sources: `SPEC.md` sections 3.3 and 3.4, `examples.md` section I, decisions D46, D49, D50, D52 and D53, and `glossary.md`.

Design: artboard `PriceList` ("Price list: price = value + contribution (dark)"). Compared on 3 December 2026: the small differences are listed at the end.

Route: `/settings/prices`. Opened from Settings with "Open price list". A line at the top leads back: "Settings › Price list".

## Purpose

The editor sees what each plan costs and how much of it is a contribution, and changes it when a price changes.

## Layout

From top to bottom:

1. Title "2026 price list", for this year.
2. The note "Why two numbers?": "The price is what the subscriber pays. The value is what the subscription is worth. When someone pays more than the value, the rest is a contribution they can deduct. A Patron subscription works this way: it is a Basic subscription plus a contribution."
3. One line: "Changes save automatically. They apply to new imports and to payments you haven't confirmed yet."
4. The card "Plans", with one table.
5. The card "Group rates, for each subscriber".

## Plans

A hint above the table: "The price is always the value plus the contribution. Name: write it so it fits in a sentence, for example: the ___ price."

One table for all plans, so the columns line up. A heading row starts each group: "Subscriptions", "Monthly donations", "One-time products". The group only sorts the plans. It never changes what can be entered.

| Column        | Shows                                                                                                                                                                           |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan          | The short name as a text field. Under it, small and gray: "PayPal: Patron Subscription - Print". Then, for a plan that states a value, the field "On the letter: you received". |
| Price         | A money field.                                                                                                                                                                  |
| Value         | A money field.                                                                                                                                                                  |
| Contribution  | A money field.                                                                                                                                                                  |
| On the letter | A short label: "States value", "All contribution" or "No letter". "No price yet" with no price.                                                                                 |

The short name is the name of the plan in Categorize (decision D46). The field is wide enough for "International print and PDF subscription".

| Label            | When                                    |
| ---------------- | --------------------------------------- |
| States value     | The plan has a value and a contribution |
| All contribution | The value is $0.00                      |
| No letter        | The contribution is $0.00               |
| No price yet     | The plan has no price this year         |

## On the letter: you received

A letter states a value only for a plan with both parts: a value above $0.00 and a contribution above $0.00. Its letter says "In exchange for that payment you received a one-year Patron print subscription to Western Friend" (`SPEC.md` 4.5). Such a plan needs the words. Without them the sentence would end after "you received" (decision D53, example I7).

- The field is under the name of the plan, with the label "On the letter: you received". Example text: "a one-year Patron print subscription to Western Friend".
- It is shown only on a plan that states a value. Today these are the three Patron plans. It is also shown right after a change was refused because the words are missing, until an amount of that plan is saved.
- A plan with no contribution (Basic, Low-income, International, "One year of magazine") is on no letter. It shows no field and needs no words, also for its first price. A plan that is all contribution shows none either.
- A change that gives a plan both parts while the field is empty is refused: "Add what the subscriber receives, for the letter. Nothing was changed." The field then appears on that row.
- The field cannot be emptied while the plan states a value: "The letter needs these words while the plan states a value. Nothing was changed."
- Saved: "Saved. The letter will say what the subscriber received."

## The price rule

One rule for every plan (decision D52, `examples.md` section I): the price is the value plus the contribution.

- **A new value:** the price stays, and the contribution is the rest.
- **A new contribution:** the price stays, and the value is the rest.
- **A new price:** each part keeps its share. A plan with no contribution keeps none. A plan that is all contribution stays all contribution. Patron stays half and half: $90.00 to $100.00 gives $50.00 and $50.00. Any other share is kept in whole cents.
- **A plan with no price this year:** the price field is empty and the two other fields are off. Entering a price gives the plan its first price, from January 1 of the year, with no contribution. She can then enter a contribution, which needs the words for the letter first.
- **Accounts:** a part that is new for a plan goes to the account that part usually goes to. A value goes to the first account with the letter role "Value" (400). A contribution goes to the account for a contribution from a person.

The price list row in use on December 31 of the year is changed in place (decision D49).

## Saving

There is no Save button. A field is saved when she leaves it. The message appears in a row under the plan that was changed, not at the end of the card. A screen reader hears the same message.

| Change                  | Message                                                             |
| ----------------------- | ------------------------------------------------------------------- |
| Short name              | "Saved. The plan is now shown as "Patron print"."                   |
| Value or contribution   | "Saved. Value $10.00, contribution $5.00."                          |
| Price, no contribution  | "Saved. Value $50.00, contribution $0.00 (still no contribution)."  |
| Price, all contribution | "Saved. Value $0.00, contribution $20.00 (still all contribution)." |
| Price, half and half    | "Saved. Value $50.00, contribution $50.00 (still half and half)."   |
| Price, another share    | "Saved. Value $13.33, contribution $6.67 (same share as before)."   |
| First price of a plan   | "Saved. Value $45.00, contribution $0.00."                          |

A change that is refused puts the field back to what it was. The message ends with "Nothing was changed."

| Refused                                          | Message                                                       |
| ------------------------------------------------ | ------------------------------------------------------------- |
| A value above the price                          | "The value can be at most the price, $15.00."                 |
| A contribution above the price                   | "The contribution can be at most the price, $15.00."          |
| A price of zero                                  | "The price cannot be zero."                                   |
| An amount below zero                             | "The value cannot be below zero." (with the field name)       |
| Text that is not an amount                       | "The price must be an amount, for example 45.00."             |
| A value or contribution with no price            | "Enter a price first."                                        |
| Both parts, with no words for the letter         | "Add what the subscriber receives, for the letter."           |
| Emptying the words of a plan that states a value | "The letter needs these words while the plan states a value." |
| An empty short name                              | "The short name cannot be empty."                             |
| Anything else that could not be saved            | "The change could not be saved."                              |

After a change of a price, a value or a contribution, the app suggests again for the payments that are not confirmed (decision D50, `settings.md`, "What a change affects").

## Group rates, for each subscriber

The table of `SPEC.md` 3.4: group size, and the rate for print, PDF and both. Note: "Paid by check. All of it goes to 400 · Subscriptions, and there is no letter. The app does not suggest group orders: choose the account by hand." The rates cannot be changed here. Empty state: "No group rates for 2026 yet."

## States

| State                       | Shows                                                              |
| --------------------------- | ------------------------------------------------------------------ |
| Loading                     | "Loading…"                                                         |
| The database cannot be read | "The database could not be read. Close the app and open it again." |

## Differences from the canvas

Compared with the artboard `PriceList` on 3 December 2026. The layout, the rule, the field for the letter and the refusals are the same.

- After the words for the letter are saved, the artboard says "Saved. The letter will say: you received a year of Western Friend." The screen says "Saved. The letter will say what the subscriber received."
- The artboard shows example text in the empty field for the letter ("a one-year … subscription to Western Friend") and "$0.00" in an empty price field. The screen shows none.
- The artboard colors the label "States value" blue and "All contribution" green. The screen uses one plain label for all.
- Not on the artboard: the loading state, the message when the database cannot be read, and the empty state of the group rates.
- Not built, and not on the artboard: adding or removing a plan, changing the group rates, dated prices.
