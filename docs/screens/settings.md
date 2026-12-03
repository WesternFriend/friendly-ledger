# Screen: Settings

Status: built for the demo on 11 December 2026. On 3 December 2026 the product owner asked for the values to be editable. Not clicked through by the product owner yet.

Sources: the design canvas (layout), `SPEC.md` sections 3.3 to 3.5, 7 and 10, and `glossary.md`.

Route: `/settings`. Sidebar label: "Settings". The Price list at `/settings/prices` is described in `price-list.md`.

Design: artboard `Settings` ("Settings: configuration"). The artboard is behind the app: see `README.md` in this folder.

## Settings

Intro, one line: "Changes save automatically. They apply to new imports and to payments you haven't confirmed yet."

At the top, in order:

1. **Appearance:** Dark, Light or Match macOS. This choice is saved.
2. **Organization:** legal name, publication name and EIN as text fields. The time zone for payment dates can only be read: it decides the tax year of every payment.
3. **Letters:** the note "A letter uses these values until it is marked as sent. A sent letter does not change." Then signer and signer title as text fields, who gets a letter (text only), the money field "Letters go to donors whose yearly contribution total is more than" ($0.00 as set up, which means every donor with a contribution; decision D54), and a checkbox for listing each payment under the total.
4. **Plans and prices:** how many plans there are, and "Open price list".

Then one heading, "Advanced", which is closed until she opens it. Under it: "Set up once for Western Friend. You will rarely need to change these."

5. **Chart of accounts:** the income accounts with code, name (text field), letter role (text) and default class (menu). The code and the letter role cannot be changed here (decision D51), and accounts cannot be added or removed. Under the table: menus for the account for PayPal fees and for a contribution from a person and from an organization, and the classes as text. The two contribution menus offer only accounts whose letter role is a contribution, so a choice here cannot take contributions off the letters.
6. **Organization keywords:** each word with "Remove", and a field "New word" with "Add word". A word that is already in the list is not added twice. Empty state: "No words yet. The app will not ask whether a payer is an organization."
7. **PayPal subscriptions:** each linked subscription ID with its donor, its plan and "Open in PayPal". Empty state: "No subscription is linked to a plan yet." It cannot be changed here.
8. **PayPal types:** each Description value with its meaning (Income, Refund, Not money in) and whether it was checked against a real file. It cannot be changed here.

### Saving

There is no Save button. A field is saved when she leaves it, and a menu or checkbox when she changes it. The section then shows "Saved." When a change is refused, the field goes back to what it was, and the section says why and ends with "Nothing was changed."

| Refused                               | Message                                                                      |
| ------------------------------------- | ---------------------------------------------------------------------------- |
| An empty name, signer or title        | "The legal name cannot be empty." (with the name of the field)               |
| An EIN in another shape               | "The EIN has two digits, a hyphen and seven digits, for example 12-3456789." |
| A total that is not an amount         | "The total must be an amount, for example 45.00."                            |
| An amount below zero                  | "The total cannot be below zero."                                            |
| An empty account name                 | "The name of an account cannot be empty."                                    |
| Anything else that could not be saved | "The change could not be saved."                                             |

### What a change affects

Decision D50. Tests in `src/lib/db/categorize.test.ts` hold the first three points.

- After a change of a price, a value, an account name or class, a contribution account or a keyword, the app suggests again for every PayPal payment that is not confirmed. Categorize therefore always matches Settings.
- Left as they are: confirmed payments, payments marked as not income, payments in a closed month, and a payment with a split line she entered herself or imported from her spreadsheet.
- When the value was saved but the payments could not be updated, the section says: "The change was saved, but the payments you have not confirmed could not be updated. Close the app, open it again and save this value once more." The field keeps the new value.
- A suggestion can turn into a question. A $90.00 payment suggested as the Patron print subscription goes to "Needs your decision" when that price becomes $96.00, because $90.00 is no longer a price.
- Refunds and checks are not suggested again. A refund keeps the lines taken from its payment, and the app suggests nothing for a check.
- The next import uses the new values.
- A plan keeps its own contribution account. The menu "A contribution from a person goes to" changes plain contributions, not the contribution part of a Patron subscription.

### Letters

Letters are built when they are shown, so a new signer, name or EIN changes every letter that is not sent yet. A letter that is marked as sent keeps its stored copy (`letters.snapshot`, `SPEC.md` section 6) and never changes. The Letters screen is not built yet. When it is, a test must show that a sent letter stays the same after a change in Settings.

## Price list

The Price list has its own page: `price-list.md`.

## Differences from the canvas

- Not built: adding or removing an account, a plan, a class or a PayPal type, changing an account code, a letter role or the time zone, changing the group rates, the settings file import and export, the letter wording editor, the signature image, picking a plan for a subscription ID, the column mapping, backups, "Copy to 2027" and "Confirm 2026 values".
- The canvas says "Gift portion". The screen says "Contribution" (`glossary.md`).
- The canvas says the letter states the value for payments over $75. The app does it for any amount (decision D24).
- The canvas says the app suggests a group order from a check amount. That is shelved (`SPEC.md` 3.4).
