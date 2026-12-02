# Screen: Home

Status: built for the demo on 11 December 2026. Not reviewed by the product owner yet.

Sources: the design canvas (layout), `SPEC.md` section 7 and `glossary.md`. Where the canvas and the spec disagree, the spec wins. The differences are listed at the end.

Route: `/`. Sidebar label: "Home".

## Purpose

The editor sees where each month stands and what to do next.

## Layout

- Title "Tax year 2026" with the line "Work through one month at a time. Letters go out in January."
- One button with the next step, for example "Next step: categorize 12 November payments".
- The twelve months of the tax year.
- "What is left" for the current month.
- "Needs your attention".

The tax year shown is the year of the earliest open month that holds payments. When there is no such month, it is this year.

## Months

Each month shows its state, its name and what it holds ("14 PayPal payments, 1 deposit batch, 12 to categorize").

| State       | When                                             |
| ----------- | ------------------------------------------------ |
| Closed      | The month is closed.                             |
| In progress | The month is open and holds payments or a batch. |
| Not started | The month holds nothing.                         |

Each state has a mark beside its name, so it does not depend on color.

The current month has a stronger border. It is the earliest month in progress that still needs its import or its categorizing. Closing a month is not built yet, so a month that is categorized does not hold Home back. When no month needs work, it is the month after the last month that holds anything.

## What is left

The checklist of the current month, in the order the editor works:

| Step                                  | Done when                                                  |
| ------------------------------------- | ---------------------------------------------------------- |
| Import the PayPal file                | The month holds a PayPal payment.                          |
| Record checks from the bank statement | A deposit batch with a deposit date in the month is saved. |
| Categorize 12 payments                | The month holds payments and none is left to do.           |
| Close month and export                | The month is closed. Shown as "Not available yet".         |

A step that is not done links to its screen. The next step button offers the import, then the categorizing, then the checks. The checks come last because a month may have none. When no month holds anything, the button says "Next step: import a PayPal file".

## Needs your attention

A row is shown only when its count is above zero. Each row has the count, one line of help and a button.

| Row                                               | Counts                                                                                         | Button          |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------- | --------------- |
| Payments to categorize                            | Payments in open months that are suggested or need a decision, checks marked "Split…" included | "Categorize"    |
| PayPal subscriptions are not linked to a plan     | Subscription IDs on those payments with no plan yet                                            | "Open payments" |
| New donors may be the same people as other donors | Donors with a "Possible match" that is not answered                                            | "Open payments" |
| Deposit batches do not match the bank statement   | Saved deposit batches whose checks do not add up to the bank statement amount                  | "Open checks"   |

Empty state: "Nothing needs your attention."

## Differences from the canvas

- The canvas groups the closed months into one card. The screen shows all twelve months.
- Not built: the totals by account, the backup status, the year-end letters card and the time estimate.
- The canvas sends "Link plans" to Settings and "Compare" to Donors. Both are answered on the payment in Categorize, so the buttons go there.
- The canvas says "gift". The screen says "contribution" (`glossary.md`).
