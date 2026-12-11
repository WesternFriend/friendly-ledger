# Screen: Donors

Status: built on 11 December 2026 for issue #23.

Sources: `SPEC.md` sections 4.4, 5.5, 6 and 7 (screen 11), decisions D17, D28 and D72, and `glossary.md`.

Route: `/donors`. Sidebar label: "Donors".

Design: none yet. `SPEC.md` 7 lists the screen as "Not designed yet". There is no artboard.

Where it stands: Built (#23). No artboard yet.

## Purpose

The editor finds a donor and sees which donors need a look: those with no address and those marked "Possible match". A click opens the donor for the year shown (`donor-detail.md`).

## Layout

From top to bottom:

1. Title "Donors".
2. A search field, labeled "Search by name or email".
3. The donor list.

## Tax year

The totals are for the year the Year-end letters screen starts on (`letters.md`, "Tax year"): last year, or else the latest year that holds payments. There is no year menu. Every donor is listed, whatever the year.

Decided on the human's behalf on 11 December 2026, for review: no year menu, because the issue asks only for "the year's contribution total" and the editor uses this list for the letters year. A menu can be added if real use needs one.

## Donor list

One row per donor, sorted by name. Donors that were merged into another donor are not listed.

| Column             | Shows                                                                                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Donor              | The name, as a link to the donor. Under it, the first email in small muted text.                                                                 |
| Notes              | The flags, as text with a mark: "i No address" and "? Possible match". Empty when neither applies.                                               |
| 2026 contributions | The donor's contribution total for the year, the same amount as on the Year-end letters screen. `$0.00` when the donor has no contribution then. |

The flags:

- **No address:** the first address line is empty. The same rule as "Donors with no address" on the Year-end letters screen. A missing address is information only: it never blocks a letter (D17).
- **Possible match:** the import found another donor with the same name and another email (`SPEC.md` 5.5), and the editor has not answered yet. Only the donor the import marked shows the flag, not the donor it may match. This is the same rule as Home and Year-end letters, so the counts agree (decided on the human's behalf on 11 December 2026, for review). The editor answers on Categorize payments, with "Same person" or "New donor".

## Search

The list narrows as the editor types. A donor stays in the list when the text is part of the name or of one of the donor's emails. Upper and lower case do not matter. Leading and trailing spaces are ignored.

- No donor matches: "No donor matches "robin"."

## Empty and loading

- No donors yet: "No donors yet. Donors are added when you import a PayPal file or record checks."
- Loading: "Loading donors…"
- Error: "The donors could not be loaded. Nothing was changed." with "Try again".

## Not built here

- Merging donors: a separate issue.
- Sorting, filters other than the search, and exports.
- Donor type (person or organization): removed by D72.
