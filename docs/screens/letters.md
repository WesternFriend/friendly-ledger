# Screen: Year-end letters

Status: specified on 11 December 2026 for issue #25. Not built yet.

Sources: `SPEC.md` sections 3.2, 4.4, 4.5 and 7 (screen 6), decisions D9, D13, D16, D24, D28, D37 and D54, examples E and F, and `glossary.md`. Where the canvas and the spec disagree, the spec wins. The differences are listed at the end.

Route: `/letters`. Sidebar label: "Year-end letters".

Design: artboard `Letters` ("Year-end letters: pre-flight and list"). Compared on 11 December 2026: the artboard is behind. See "Differences from the canvas".

## Purpose

The editor sees who gets a letter for the tax year, checks that the year is ready, and opens each letter to read it.

This screen does not export or send anything yet. Printing (PDFs), the recipient list and "Mark as sent" come with issue #26. Until then the screen shows no buttons for them.

## Layout

From top to bottom:

1. Title "Year-end letters for 2026", with the year menu beside it when more than one tax year holds payments.
2. The line "One letter for each donor, with their contribution total for 2026. The letters are built from the payments you have categorized."
3. The rule, as one line: "Who gets a letter: every donor whose 2026 contribution total is more than $0.00." Then the link "Change in Settings". The amount is the setting "Letters go to donors whose yearly contribution total is more than" (D54).
4. Two columns: "Before you send" on the left, the letter list on the right. In a narrow window the checklist comes first.

## Tax year

The year shown at the start is last year, because letters for a year go out in January of the next. When last year holds no payments, it is the latest year that does. The menu lists every tax year that holds payments, newest first.

A payment's tax year is the one stored with it (`payments.tax_year`). For PayPal it comes from the date in the payment's own time zone (D16). For a check it is the date on the check, or the year the editor set (D29). The screen never works out a year from a date again.

## Who gets a letter

A donor gets a letter when their contribution total for the year is more than the setting (D54). With the setting at $0.00, any contribution gets a letter.

The contribution total is the sum of the donor's split lines whose account counts as a contribution on letters:

- Only confirmed payments count. Payments that are suggested or need a decision are counted in the checklist instead.
- A refund counts in the tax year of the payment it takes back, and takes from that payment (D28). A $100.00 contribution refunded in full adds nothing (E10, C1).
- The PayPal fee never reduces the total (B12).
- Accounts with the letter role "contribution" always count (420, 420.31, 420.32).
- Accounts with the letter role "contribution from an organization" (420.2) and "contribution from a matching organization" (420.33) do not count for now. Open question 5 asks whether meetings and matching organizations get letters. Each has a setting, off as set up. See "To confirm".
- The rule looks at the line, not at the donor (D37).

Donors that were merged count as the donor they were merged into.

The letter goes to the payer, the donor of the payment (`SPEC.md` 3.2).

## Which version

| Version | Name on screen          | When                                                                                                    |
| ------- | ----------------------- | ------------------------------------------------------------------------------------------------------- |
| 1       | Contributions only      | No payment of the year has both a value part and a contribution part.                                   |
| 2       | Includes a subscription | At least one payment has both, whatever the amount (D24, E11). A refund is taken off its payment first. |

The value part is the lines whose account has the letter role "value" (400).

## Before you send

A checklist. Each item has a mark with its own shape and a word, so it does not depend on color.

| Item                         | Mark when open  | Blocks printing | Mark when done |
| ---------------------------- | --------------- | --------------- | -------------- |
| Payments still to categorize | ✕ "To do"       | Yes             | ✓ "Done"       |
| What a donor received        | ✕ "To do"       | Yes             | not shown      |
| Price list checked           | ✕ "To do"       | Yes             | ✓ "Done"       |
| Possible duplicate donors    | ? "Check"       | No              | not shown      |
| Donors with no address       | i "Information" | No              | not shown      |
| Organizations                | i "Information" | No              | not shown      |

"Blocks printing" is for issue #26: it stores which items must be done before PDFs can be made. Previewing a letter is never blocked.

### Payments still to categorize

Counts the payments of the tax year that are suggested or need a decision. Excluded payments ("Not income") do not count.

- Open: "**12 payments** from 2026 are not categorized yet. Their contributions are not in the totals below." Link: "Categorize payments".
- Done: "All 2026 payments are categorized."

### What a donor received

A payment with a value part and a contribution part needs the words for what the donor received (D21). They come from the payment's plan: the plan its subscription ID is linked to, or else the plan the app suggested. A payment split by hand, such as a Patron subscription paid by check (D4), has no plan.

- Open: "**1 payment** includes a subscription, but the app does not know what the donor received. Its letter cannot say it." Under it, one line for each payment: "Pat Example · $90.00 on Mar 3, 2026". Each line opens the donor's letter.
- The screen offers no fix yet. See "To confirm".
- Shown only when at least one such payment exists.

### Price list checked

Letters state the value of a subscription, so the editor checks the year's price list once.

- Open: "Check the 2026 price list. Letters state the value of each subscription." Link: "Open price list". Button: "The 2026 prices are right".
- Done: "2026 price list checked on Dec 11, 2026."
- When a price, a value or a contribution of that year changes after the check, the item is open again: "The 2026 price list changed after you checked it on Dec 11, 2026. Check it again." The button is the same.

The check is stored as a setting, `letter_prices_checked_2026`, holding the date and time.

### Possible duplicate donors

Two donors with the same name may be one person with two emails. Each would get a letter with part of the total.

- "**3 names** belong to more than one donor. If they are one person, they get two letters, each with part of the total." Under it, the names, each with the number of donors: "Pat Example (2 donors)".
- Only names where at least one of the donors gets a letter. Names compare in any capitals.
- The line "Merging donors comes with the Donors screen." The Donors screen (#23) is not built, so there is no link.

### Donors with no address

- "**7 donors** have no address. Their letters leave the address out." (`SPEC.md` 4.4: a missing address never blocks a letter.)
- Only donors who get a letter.

### Organizations

- "**2 organizations** have contributions in 2026: Fake Valley Friends Meeting, Sample Family Foundation. Organizations get no letter for now."
- Shown only while the settings leave out organization contributions, and only when such contributions exist.

### Under the checklist

- While an item that blocks printing is open: "You can read every letter now. Printing waits until the items marked To do are done."
- When none is open: "The letters are ready."

## Letter list

Heading: "148 letters", or "1 letter". Under it: "Total of all letters: $12,345.00".

| Column             | Shows                                                       |
| ------------------ | ----------------------------------------------------------- |
| Donor              | The donor's name. An organization has "Organization" under. |
| Contribution total | `$1,250.00`, right aligned                                  |
| Version            | "Contributions only" or "Includes a subscription"           |
| Address            | "Yes" or "None"                                             |
| Status             | "Draft". #26 adds "Sent".                                   |

- Sorted by donor name, A to Z.
- The donor name is a link to the letter's preview (`letter-preview.md`). The whole row does not take clicks, so the keyboard order stays one link per row.
- Under the table: "Open a letter to read it as it will be printed."

Empty state, when no donor gets a letter: "No donor has a contribution in 2026 yet. Letters appear here when payments are categorized as contributions." With a link "Categorize payments".

## Loading and errors

- While loading: "Loading the 2026 letters…"
- When the data cannot be read: "The letters could not be loaded. Nothing was changed." with "Try again".
- When saving the price list check fails: "The check was not saved. Try again."

## Not built here

- Export PDFs, the recipient list (CSV), "Mark as sent", sent letters and corrected letters: issue #26.
- Listing each payment under the total (the setting `letter_list_payments`): off as set up, and not built.
- The letter wording editor and the signature image: Settings, not built.

## To confirm

Proposed defaults, written down so the product owner can accept or change them:

1. **Organizations (open question 5).** Lines on 420.2 and 420.33 are left out of letter totals until the editor answers. Two settings hold the answer: `letter_include_organization_contributions` and `letter_include_matching_contributions`, both `false`. Why `false`: open question 16 already leaves organizations such as donor-advised funds out of letters, and the checklist names every organization left out, so nothing is left out silently.
2. **Price list checked.** Nothing in the app records this yet. Proposed: one button per tax year, as above, stored in a setting.
3. **A payment with a value and a contribution but no plan** (a Patron check, D4). Proposed: a "To do" item in the checklist, as above. The fix, a way to say which plan a hand-split payment belongs to, is a follow-up issue.
4. **The tax year at the start:** last year, or the latest year with payments.
5. **The refund rule:** a refund counts in the tax year of the payment it takes back (D28). The "effect on the letter" on the Categorize screen counts a refund in its own year. The two differ only for a refund in January of a December payment.

## Differences from the canvas

| The artboard shows                                                   | This page says                                                     |
| -------------------------------------------------------------------- | ------------------------------------------------------------------ |
| "Everyone who gave a gift", "Gifts", "gift portion"                  | "contribution", the glossary word                                  |
| A choice between "Everyone" and "Only a single gift of $250 or more" | One line with the rule and a link to the setting (D54: no minimum) |
| "Review" under the payments item                                     | "Categorize payments", the screen name                             |
| "Export PDFs for printing" and "Export recipient list (CSV)"         | Not shown until #26                                                |
| Columns "Send by", "Goods value", statuses Ready and Sent            | Columns Version and Address. Status "Draft" only until #26         |
| "Letter template and signer set" as a done item                      | Not an item: the template and the signer are seeded and always set |
| No item for a payment with no plan, no organizations item            | Both items, as above                                               |
| "Compare" link for duplicates                                        | No link until the Donors screen exists                             |
