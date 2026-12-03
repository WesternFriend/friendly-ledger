# Screens: Settings and Price list

Status: built for the demo on 11 December 2026. On 3 December 2026 the product owner asked for the values to be editable. Not clicked through by the product owner yet.

Sources: the design canvas (layout), `SPEC.md` sections 3.3 to 3.5, 7 and 10, and `glossary.md`.

Routes: `/settings` and `/settings/prices`. Sidebar label: "Settings".

## Settings

Intro: "These values were set up for Western Friend. A change is saved when you leave the field. It is used from then on: payments that are already imported keep the suggestion they have. Letters are the exception: they always use the values shown here."

Sections, in order:

1. **Appearance:** Dark, Light or Match macOS. This choice is saved.
2. **Organization:** legal name, publication name and EIN as text fields. The time zone for payment dates can only be read: it decides the tax year of every payment.
3. **Letters:** signer and signer title as text fields, who gets a letter (text only), the minimum yearly contribution for a letter as a money field, and a checkbox for listing each payment under the total.
4. **Chart of accounts:** the income accounts with code, name (text field), letter role (menu) and default class (menu). The code cannot be changed, and accounts cannot be added or removed. Under the table: menus for the account for PayPal fees and for a contribution from a person and from an organization, and the classes as text.
5. **Plans and prices:** how many plans there are, and "Open price list".
6. **PayPal subscriptions:** each linked subscription ID with its donor, its plan and "Open in PayPal". Empty state: "No subscription is linked to a plan yet." Read only.
7. **PayPal types:** each Description value with its meaning (Income, Refund, Not money in) and whether it was checked against a real file. Read only.
8. **Organization keywords:** each word with "Remove", and a field "New word" with "Add word". A word that is already in the list is not added twice. Empty state: "No words yet. The app will not ask whether a payer is an organization."

### Saving

There is no Save button. A field is saved when she leaves it, and a menu or checkbox when she changes it. The section then shows "Saved." When a change is refused, the field goes back to what it was, and the section says why and ends with "Nothing was changed."

| Refused                               | Message                                                                      |
| ------------------------------------- | ---------------------------------------------------------------------------- |
| An empty name, signer or title        | "The legal name cannot be empty." (with the name of the field)               |
| An EIN in another shape               | "The EIN has two digits, a hyphen and seven digits, for example 12-3456789." |
| A minimum that is not an amount       | "The minimum must be an amount, for example 45.00."                          |
| An amount below zero                  | "The minimum cannot be below zero."                                          |
| An empty account name                 | "The name of an account cannot be empty."                                    |
| Anything else that could not be saved | "The change could not be saved."                                             |

### What a change affects

Tests in `src/lib/db/categorize.test.ts` hold the first two points.

- A payment that is already imported keeps its split lines and its reason. The split lines of a confirmed payment never change.
- The answers offered in Categorize are built when the payment is shown, so they use the new prices, accounts and keywords at once. After a price or account change, the lines of an open suggestion fit none of the new answers. Categorize then shows them under "Something else…", with the new answers beside them.
- When she answers "Is this an organization?", the app suggests again for that donor's open payments, with the values of that moment.
- The next import uses the new values.
- Letters are built when they are shown. A new letter role, signer, name or EIN therefore changes the letters for confirmed payments too. The Chart of accounts section says: "A new letter role also changes the letters for payments you have already confirmed."
- The menus for the contribution accounts accept any income account, also one with the letter role "Not on letters". Contributions suggested to such an account are not on a letter.

## Price list

Title: "2026 price list", for this year. A note explains price, value and contribution.

- **Plans**, grouped as Subscriptions, Monthly donations and One-time products: the plan as PayPal names it, its short name, price, value, contribution and a note.
  - The short name is a text field. It is the name of the plan in Categorize (decision D46). A change is saved when she leaves the field, with the message "Saved. The plan is now shown as "Patron print"." An empty name is refused. A hint above the tables says: "Write it so it fits in a sentence, for example: the ___ price."
  - The price and the value are money fields. The contribution is the price minus the value, and is not a field. Both are saved together when she leaves either field, with the message "Saved. Payments that are already imported keep the suggestion they have." The price list row in use on December 31 of the year is changed in place.
  - A plan with no contribution (value equal to price) stays that way when only its price is changed: the value changes with the price, and the message says "Saved. The value changed with the price, because this plan has no contribution."
  - Refused, with "Nothing was changed.": "The price cannot be zero.", "The value cannot be more than the price. Lower the value first.", "The price must be an amount, for example 45.00." and, for a plan that is all contribution, "All of this plan is a contribution, so its value stays at zero."
  - A plan that gets a contribution for the first time uses the account for a contribution from a person.
  - A plan with a value and a contribution: "The letter states the value."
  - A plan that is all contribution: "All of it is a contribution."
  - A plan with no contribution: "No contribution, so no letter."
  - A plan with no price this year: "No price for 2026 yet." Its price cannot be set here.
- **Group rates, for each subscriber:** the table of `SPEC.md` 3.4, with the note that the app does not suggest group orders.

## Differences from the canvas

- Not built: adding or removing an account, a plan, a class or a PayPal type, changing an account code or the time zone, a first price for a plan that has none, the group rates, the settings file import and export, the letter wording editor, the signature image, picking a plan for a subscription ID, the column mapping, backups, "Copy to 2027" and "Confirm 2026 values".
- The canvas says "Gift portion". The screen says "Contribution" (`glossary.md`).
- The canvas says the letter states the value for payments over $75. The app does it for any amount (decision D24).
- The canvas says the app suggests a group order from a check amount. That is shelved (`SPEC.md` 3.4).
