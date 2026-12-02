# Screens: Settings and Price list

Status: built for the demo on 11 December 2026, read-only. Not reviewed by the product owner yet.

Sources: the design canvas (layout), `SPEC.md` sections 3.3 to 3.5, 7 and 10, and `glossary.md`.

Routes: `/settings` and `/settings/prices`. Sidebar label: "Settings".

## Settings

The screen shows the stored values as text and tables. Nothing can be changed yet, except the appearance. Intro: "These values were set up for Western Friend. You can read them here. Changing them in the app comes later."

Sections, in order:

1. **Appearance:** Dark, Light or Match macOS. This choice is saved.
2. **Organization:** legal name, publication name, EIN, time zone for payment dates.
3. **Letters:** signer, signer title, who gets a letter, the minimum yearly contribution for a letter, and whether each payment is listed under the total.
4. **Chart of accounts:** the income accounts with code, name, letter role and default class. Under the table: the account for PayPal fees, the accounts for a contribution from a person and from an organization, and the classes.
5. **Plans and prices:** how many plans there are, and "Open price list".
6. **PayPal subscriptions:** each linked subscription ID with its donor, its plan and "Open in PayPal". Empty state: "No subscription is linked to a plan yet."
7. **PayPal types:** each Description value with its meaning (Income, Refund, Not money in) and whether it was checked against a real file.
8. **Organization keywords.**

## Price list

Title: "2026 price list", for this year. A note explains price, value and contribution.

- **Plans**, grouped as Subscriptions, Monthly donations and One-time products: the plan as PayPal names it, its short name, price, value, contribution and a note.
  - The short name is a text field, and the only value that can be changed here. It is the name of the plan in Categorize (decision D46). A change is saved when she leaves the field, with the message "Saved. The plan is now shown as "Patron print"." An empty name is refused. A hint above the tables says: "Write it so it fits in a sentence, for example: the ___ price."
  - A plan with a value and a contribution: "The letter states the value."
  - A plan that is all contribution: "All of it is a contribution."
  - A plan with no contribution: "No contribution, so no letter."
  - A plan with no price this year: "No price for 2026 yet."
- **Group rates, for each subscriber:** the table of `SPEC.md` 3.4, with the note that the app does not suggest group orders.

## Differences from the canvas

- Not built: editing any value, the settings file import and export, the letter wording editor, the signature image, picking a plan for a subscription ID, the column mapping, backups, "Copy to 2027" and "Confirm 2026 values".
- The canvas says "Gift portion". The screen says "Contribution" (`glossary.md`).
- The canvas says the letter states the value for payments over $75. The app does it for any amount (decision D24).
- The canvas says the app suggests a group order from a check amount. That is shelved (`SPEC.md` 3.4).
