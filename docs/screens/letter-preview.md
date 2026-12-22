# Screen: Letter preview

Status: built on 11 December 2026 for issue #25. The PDF and sent letters added on 12 December 2026 for issue #26.

Sources: `SPEC.md` sections 3.1, 4.4, 4.5 and 7 (screen 7), decisions D13, D21, D24 and D76, examples E and F, and `glossary.md`. Where the canvas and the spec disagree, the spec wins. The differences are listed at the end.

Route: `/letters/2026/12`, the tax year and the donor's ID. Opened from the letter list on the Year-end letters screen (`letters.md`). The sidebar keeps "Year-end letters" selected.

Design: artboard `LetterPreview` ("Letter preview: contribution only vs. Patron"). Compared on 11 December 2026: the artboard is behind. See "Differences from the canvas".

Where it stands: Built (#25, #26). The closing paragraph comes from Settings (D86). Artboard behind: see the spec page.

## Purpose

The editor reads one donor's letter as it will be printed, and sees which parts the app filled in. She can save this one letter as a PDF, for example to email it to the donor herself.

## Layout

Two columns. On the left, a narrow panel about the letter. On the right, the letter on a white sheet.

The sheet is always light, in both themes (D18): it uses the paper tokens (`--paper-bg`, `--paper-text`, `--paper-rule`) and the letter font (`--font-letter`). The panel on the left follows the theme.

## The panel

From top to bottom:

1. The link "Back to letters", to `/letters`. It opens the year shown at the start, not the year of this letter.
2. Heading: the donor's name.
3. For a sent letter only: "Sent on Jan 12, 2027. This letter keeps the copy it was sent with. Changes to the donor or to Settings do not change it."
4. The version, in one line:
   - "Version 1: contributions only."
   - "Version 2: includes a subscription. The letter says what the donor received for each payment that includes one."
5. "Contribution total for 2026: $295.00".
6. The payments counted, as a small table: date (`Nov 14, 2026`), paid, contribution. A refund is taken off the payment it belongs to, and that payment shows "Refunded in part or in full" under its date. A refund whose payment is not counted shows its own negative amounts and "Refund". Under the table: "Only categorized payments are counted."
7. The checkbox "Highlight what the app fills in", on at the start.
8. "Where each part comes from":
   - "Donor: the name, the greeting, and the address when there is one."
   - "Categorized payments: the contribution total, and for version 2 each payment that includes a subscription."
   - "Settings: the heading, the organization's name and EIN, the closing paragraph and the signer. Change them in Settings." The last sentence is a link to Settings.
   - "Price list: what the donor received, for version 2."
9. For version 2 only, a note: "Check with the accountant: the wording for payments that include a subscription is new." (D13)
10. The button "Save PDF" (see "PDF").
11. "Previous letter" and "Next letter" buttons, in the order of the letter list. A button is disabled at the start or the end of the list.

## The letter

A letter that is not sent is built when it is shown, from the current settings (`settings.md`, "Letters"). Nothing is stored.

A sent letter is shown from the copy stored when it was marked as sent (`letters.snapshot`, D76): the same words, date, address, total and payments as on that day. The panel shows the totals and payments from that copy too. Nothing about it is built again.

From top to bottom, as in `SPEC.md` 4.5:

1. The heading (`letter_heading`), large and centered, with a rule under it.
2. The date: today, in letter format: "December 11, 2026".
3. The address block, only when the donor has an address: the name, the address lines, then "City, ST 12345", then the country when one is set. Without an address the letter goes from the date to the greeting (`SPEC.md` 4.4).
4. "Dear {greeting}," using the donor's greeting, or the donor's name when there is no greeting.
5. The opening paragraph:
   - Version 1: `letter_v1_opening` (F1).
   - Version 2: `letter_v2_opening`, then one paragraph for each payment that includes a subscription, oldest first, from `letter_v2_subscription_sentence` (F2). The sentence `letter_v2_other_contributions_sentence` ends the last of them only when the donor has other contributions, that is, when the total is more than the contribution parts of those payments (F4).
6. The organization paragraph (`letter_organization_paragraph`).
7. The closing paragraph (`letter_closing_paragraph`), which the editor writes in Settings (D86). Each line she started is a paragraph.
8. The sign-off (`letter_sign_off`), space for the signature, then the signer's name and title.

The placeholders are filled in as follows:

| Placeholder          | Value                                                    |
| -------------------- | -------------------------------------------------------- |
| `{publication_name}` | Setting `org_publication_name`                           |
| `{legal_name}`       | Setting `org_legal_name`                                 |
| `{ein}`              | Setting `org_ein`                                        |
| `{year}`             | The tax year                                             |
| `{total}`            | The contribution total, `$295.00`                        |
| `{contribution}`     | The payment's contribution part, after refunds           |
| `{paid}`             | What the donor paid, after refunds                       |
| `{date}`             | The payment's date in letter format, `November 14, 2026` |
| `{description}`      | The plan's letter description (D21)                      |
| `{value}`            | The payment's value part, after refunds                  |

A placeholder the app does not know stays as it is, so a typo in the wording shows on the preview.

### Highlight

With "Highlight what the app fills in" on, every filled-in value has a light yellow background: the date, the address block, the greeting, the year, the amounts, the payment dates and the descriptions. A screen reader hears the text without change. The highlight is for the screen only: the PDF never has it.

The highlight color is a paper token, the same in both themes.

### When the letter cannot be complete

When a payment that includes a subscription has no subscription type and no plan (see `letters.md`, "What a donor received"), its paragraph cannot say what the donor received. The panel then shows, in place of the version line: "This letter is not complete. A payment includes a subscription, but the app does not know what the donor received. Open it and choose the subscription type:" (or "2 payments include …"), then one line for each payment, which opens it on Categorize: "$90.00 on Mar 3, 2026" (D89). The sheet shows `[what the donor received]` in that place, highlighted.

### A donor with no letter

When the donor gets no letter for the year (for example after a refund), the page says: "Pat Example gets no 2026 letter. Their contribution total is $0.00." with the link "Back to letters".

## PDF

"Save PDF" saves this one letter as a PDF, made on the Mac with no network, black on white, without the highlight. The suggested file name is the donor's name and the year: "Pat Example 2026 letter.pdf". It is the same page as in the PDF for printing (`letters.md`, "Printing and sending"), set in Times, so the line breaks can differ from the screen.

- A sent letter's PDF is made from its stored copy, at any time.
- A letter that is not sent: the button is disabled while the Year-end letters checklist has an item that blocks printing, or while this letter is not complete. The line under it says: "You can save the PDF when the items marked To do on Year-end letters are done."
- Saved: "Saved Pat Example 2026 letter.pdf." Failed: "The PDF could not be saved. Nothing was changed." A character Times cannot print: the same message as on Year-end letters.

## Loading and errors

- While loading: "Loading the letter…"
- When the data cannot be read: "The letter could not be loaded. Nothing was changed." with "Try again".

## Not built here

- Changing the wording on this page: the closing is changed in Settings, the rest is fixed (D86).
- "Mark as sent" for one letter: the Year-end letters screen marks them all.
- The signature image: the space is left empty.

## Differences from the canvas

| The artboard shows                                          | This page says                                               |
| ----------------------------------------------------------- | ------------------------------------------------------------ |
| A list of two donors on the left to switch between          | One donor per page, with "Previous letter" and "Next letter" |
| "your Patron subscription payment"                          | "your subscription payment", from the template (D21)         |
| The date "January 2027"                                     | Today's date in letter format                                |
| "Contributions only (420)" and "400 + 420" under the donors | The version line, the total and the payments counted         |
| "Edit wording" and "Export PDF" buttons                     | "Save PDF" only. The closing is in Settings (D86)            |
| "[Letterhead details to come: …]" under the heading         | Not shown: the heading is the setting (open question 2)      |
