# Screen: Categorize payments

Status: approved by the product owner on 2 December 2026, with the changes from the review folded in. Built for the prototype: one at a time, bulk confirm and the Table view.

Sources: the design canvas (layout and flow), `SPEC.md` sections 3, 5.1, 5.2 and 5.5, `examples.md` section B, and `glossary.md`. Where the canvas and the spec disagree, the spec wins. The differences are listed at the end.

Route: `/categorize`. Sidebar label: "Categorize payments", with the number of payments still to do.

## Purpose

The editor gives each payment its split lines: account, class and amount. The app suggests, shows why, and shows what the choice does to the donor's letter. Nothing counts until she confirms it.

## Layout

- Title "Categorize payments", then the month and position: "November 2026 · 3 of 12".
- A month menu. Default: the earliest open month that has payments to do.
- Two views: **One at a time** (default) and **Table**.
- A filter: "To do" (suggested and needs decision, the default), "Needs decision", "Confirmed", "Not income", "All".

Order of the queue: payments that need a decision first, then suggested ones grouped by reason, each group by date.

## One at a time

### Payment details

- Date, time and zone, and the PayPal type: "Nov 14, 2026, 9:02 Pacific · Subscription Payment".
- Payer name and email.
- Gross amount, large. Under it: "PayPal fee $2.28".
- "Transaction" with the ID and "Open in PayPal ↗".
- For a subscription payment: "Subscription" with the `I-` ID, then "Linked to Patron Subscription - Print" or "Not linked to a plan yet", and "Open subscription ↗".
- The statement has no note column. "Open in PayPal" is how the editor reads a payer's note.
- For a refund: "Refund of the $100.00 payment on Mar 3, 2026", with a link to it.
- Links open in the normal browser.

### Donor

One line under the payer:

| State                            | Text                                                                | Actions                                |
| -------------------------------- | ------------------------------------------------------------------- | -------------------------------------- |
| Email matches a donor            | "Matched to existing donor"                                         | "Change"                               |
| Created by this import           | "New donor"                                                         | "Change"                               |
| Same name, other email           | "Possible match: Robin Placeholder (robin.placeholder@example.com)" | "Same person", "New donor"             |
| Name has an organization keyword | "Looks like an organization"                                        | "Yes, an organization", "No, a person" |

"Same person" adds the email to the existing donor. The organization answer is asked once and kept on the donor.

"Change" opens a dialog, "Change the donor": a "Donor" menu of all donors by name, each with an email, and a last choice "A new donor named Margaret Example" (the payer's name). Buttons: "Change donor" and "Cancel". Under the menu: "Only this payment moves, with any refund of it. The payer's email stays with the donor it has now, so later payments from that email still go to that donor. If the payment is not confirmed yet, the app suggests its accounts again." A confirmed payment keeps its lines. "Change" is off in a closed month, and it is refused when a refund of the payment is in a closed month. A refund has no "Change": it shows "A refund keeps the donor of the payment it takes back." A donor made with "A new donor named ..." shows as "New donor". (Decision D38: moving the email too, or merging two donors, waits for the Donors screen.)

### Accounts for this payment

Heading: "Accounts for this $90.00". Next to it, the source label: **Suggested**, **Linked plan**, **You decided** or **Imported from spreadsheet**.

The reason, in plain words. The exact texts:

| Case                                                               | Status                                  | Reason                                                                                                                                                                                                                        |
| ------------------------------------------------------------------ | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Linked subscription, amount equals the plan price on that date     | Suggested                               | "Linked subscription: Patron Subscription - Print."                                                                                                                                                                           |
| Linked subscription, other amount                                  | Needs decision                          | "Amount $85.00 differs from the plan price $90.00 on this date."                                                                                                                                                              |
| Unlinked subscription, amount equals one split                     | Suggested                               | "Matched by price: $90.00 is the Patron Subscription - Print price, which splits 50% subscription and 50% contribution." For a plan with no contribution: "Matched by price: $45.00 is the Basic Subscription - Print price." |
| Unlinked subscription, amount equals two plans with the same split | Suggested                               | "Matched by price: $39.00 is the price of Basic Subscription - PDF and International Subscription - PDF."                                                                                                                     |
| Unlinked subscription, two plans at the price split differently    | Needs decision                          | "$39.00 is the price of A and B, and they split differently. Choose the plan."                                                                                                                                                |
| Linked subscription, plan has no price on that date                | Needs decision                          | "The linked plan Patron Subscription - Print has no price on this date."                                                                                                                                                      |
| Unlinked subscription, no price match                              | Needs decision                          | "Recurring payment of $50.00 matches no plan price."                                                                                                                                                                          |
| One-time payment from a person                                     | Suggested                               | "One-time payment, no subscription."                                                                                                                                                                                          |
| One-time payment at a subscription price                           | Needs decision                          | "$90.00 is also the Patron Subscription - Print price. Check whether this is a contribution or a subscription."                                                                                                               |
| The donor is marked as an organization                             | As the rule above gives                 | The rule's reason, then "The donor is an organization, so the contribution goes to 420.2." Contribution lines use 420.2.                                                                                                      |
| The payer looks like an organization, not answered yet             | Needs decision                          | "The payer looks like an organization. Check which account fits."                                                                                                                                                             |
| Unknown PayPal type                                                | Needs decision                          | "PayPal type not recognized."                                                                                                                                                                                                 |
| No Transaction ID                                                  | Needs decision                          | "No PayPal transaction ID."                                                                                                                                                                                                   |
| Not in US dollars, with a conversion row                           | As the rules give for the dollar amount | "This payment is in EUR. PayPal converted it to $54.10 after its fee. Before the fee that is $55.76 ($54.10 × 50.00 ÷ 48.51)." Then the rule's own reason. The lines are in US dollars.                                       |
| Not in US dollars, no conversion row                               | Needs decision                          | "This payment is in EUR, not US dollars. It cannot be confirmed until a file with PayPal's conversion row is imported." Confirm stays disabled.                                                                               |
| Refund, original found                                             | Suggested                               | "Refund of the $100.00 payment on Mar 3, 2026. It takes back the same accounts."                                                                                                                                              |
| Refund, original not found                                         | Needs decision                          | "Refund of a payment that is not in the app."                                                                                                                                                                                 |
| Refund of an earlier year, letter sent                             | Needs decision                          | "Refund of a 2025 payment. The 2025 letter was already sent."                                                                                                                                                                 |
| Partial refund of a split payment                                  | Needs decision                          | "Partial refund of a split payment. Choose which line it reduces."                                                                                                                                                            |

When confirming will link a subscription, the reason adds: "Confirming also links this subscription to Patron Subscription - Print, so renewals match automatically." A link: "See price list".

**Quick choices** (buttons above the lines). They depend on the payment:

- For an amount that equals a plan price: one button per matching split, for example "Patron Subscription - Print: 400 $45.00 + 420 $45.00", "400 only".
- Always: "Contribution (420)", "Subscription (400)", "Books (465)".
- For a donor marked as an organization, or one that looks like one: "Meeting contribution (420.2)" first. The split choices then use 420.2 for the contribution part.
- For a recurring payment with no price match: "Recurring contribution (420)" first.

**Split lines** table: Account, Class, Amount, On the letter.

- Account: a menu of active accounts, shown as "420 · Contributions- Individuals".
- Class: a menu of active classes. It starts with the account's default class.
- Amount: typed as dollars. Parsed without floating-point numbers.
- On the letter: read-only, from the account's letter role: "Contribution", "Subscription value", "Not on the letter", "Contribution from an organization", "Contribution from a matching organization".
- "+ Add a split line" and a remove button per line. At least one line.
- "Remaining: $0.00". When it is not zero it is shown as an error with an icon and text, not by color alone: "The lines add up to $45.00, not $90.00. Add a line for the other $45.00, or pick another choice above." Confirm is disabled (example B10).
- When a payment has both a subscription value and a contribution: "This payment includes a subscription, so the letter names the subscription and its value. The app adds this sentence."

### Linking a subscription

Shown for a subscription ID that is not linked: a "Plan" menu, filled in when the price points to one plan. When two plans share the price, the menu is empty and optional: the split does not wait for it (example B3), and the payment stays on the Home list "New PayPal subscriptions need a plan". For a recurring payment that matches no price, the menu also offers "New plan…".

### Effect on the letter

Heading: "Effect on Margaret's 2026 letter".

- "Adds to the contribution total: $45.00", then "2026 contribution total with this payment: $295.00". A refund says "Takes from". The total counts the donor's other confirmed payments of the tax year, plus the lines on screen. The wording uses no "her" or "his": the app does not know the donor's pronouns.
- "The letter will say:" and the sentence the letter will contain for this payment, when it has both a subscription value and a contribution. The words for what the donor received come from the linked plan, or else the plan chosen in the "Plan" menu. With no plan: "This payment includes a subscription, so the letter names the subscription and its value." When the "Plan" menu is on screen, the text adds: "Choose a plan above to see the sentence."
- "This payment is not on a letter." for payments with no contribution part.
- "The full letter combines all of Margaret's 2026 payments. Only confirmed payments are counted." The "See her letter" link comes with the Letters screen and is not in the prototype.
- For an organization, or when the open questions on letters apply: "Letters for organizations are not decided yet."

It updates as the lines change.

### Actions

- **Confirm** (main button). ⌘↩ (Cmd+Enter) confirms from anywhere. Plain Enter confirms only when the focus is not in a field or a menu, so typing an amount and pressing Enter never confirms by accident. The label says what will happen: "Confirm", or "Confirm and link subscription".
- **Skip for now**: moves on and leaves the payment as it is.
- **Previous**.
- **Not right** (for a suggestion): clears the suggested lines and moves the payment to Needs decision.
- **Not income**: marks the payment as excluded. It leaves the queue and can be restored from the "Not income" filter.
- Hint: "⌘↩ confirms · Tab moves between fields".

After Confirm: the message "Saved." with "Undo", and the next payment is shown. Undo puts the payment back as it was, and removes the subscription link if this confirm created it. When other payments in the month have the same suggestion reason: "14 other Patron Print renewals this month can use the same split." with "Review the 14" and "Not now".

### Bulk confirm

"Review the 14" opens a list: date, payer, amount and the split, with a checkbox per row, all ticked. Buttons: "Confirm 14 payments" and "Cancel". One "Undo" message takes back the whole step. Similar means the same month and the same suggestion reason (`SPEC.md` 5.1). The groups come from the stored suggestion code and plan ID, never from the reason text, so a wording change cannot split or merge groups. Undo also removes the links the step created. Payments that need a decision are never in a bulk confirm.

## Table view

One row per payment: date, payer, amount, the split in short ("400 $45.00 + 420 $45.00"), the source label and the status in words. A "View" menu switches between "One at a time" and "Table". The table follows the month and the filter, in the order of the queue. The line above it reads "November 2026 · 12 payments".

The payer's name is a button that opens the payment in the one-at-a-time view. Rows that share a suggestion reason can be ticked and confirmed together: after the first tick, only suggested payments with the same reason can be ticked. "Review the 3 ticked" opens the same list as bulk confirm, and one "Undo" takes the step back. Payments that need a decision cannot be ticked.

## States

| State                           | What the screen shows                                                                               |
| ------------------------------- | --------------------------------------------------------------------------------------------------- |
| Nothing imported yet            | "No payments yet. Import a PayPal file to start." with a button to Import                           |
| Everything in the month is done | "All 84 November payments are categorized." with links to the next month that has work, and to Home |
| The month is closed             | Payments are read-only: "November is closed. Reopen it from Home to change a payment."              |
| The payment is in a sent letter | Read-only: "This payment is in a letter that was sent."                                             |
| A save fails                    | "This could not be saved. Nothing was changed." with the reason. The form keeps what was typed      |

A confirmed payment in an open month can be opened and changed. Saving keeps it confirmed, with the source label "You decided".

## Accessibility

- Every action works from the keyboard. Focus moves to the next payment's heading after Confirm.
- Messages such as "Saved." and the remaining amount are announced to screen readers.
- Status and errors always have text or an icon, never color alone.
- Colors come from the theme tokens, in both themes.

## Differences from the canvas

- "Over $75 with a subscription…": the app adds the sentence for any amount (decision D24), so the text does not mention $75.
- The canvas uses a real-looking name and IDs in its sample. The app's fixtures use the fake rows in `tests/fixtures/`.
- Added, not on the canvas: the donor line states, "Not right", "Not income", the filter, refunds, the read-only states.
- The reason text "Suggested from the price…" on the canvas is replaced by the wording in `examples.md` B1 ("Matched by price…").

## Decided in the review

1. The fixed quick choices are 420, 400 and 465, plus 420.2 for organizations. The list comes from Settings later.
2. "Possible match" does not block Confirm. The donor shows as "New donor" on Home under "Possible duplicate donors".
3. A refund is confirmed like any payment. It is suggested with the original's accounts as negative lines.
4. The Table view comes after the one-at-a-time view and bulk confirm.
