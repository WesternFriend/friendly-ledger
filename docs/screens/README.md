# Screens

One page for each screen: what it shows and does, with its fields, states and exact messages. Build a screen from its page here, not from the canvas alone.

## Three sides that must agree

Each screen exists three times: as an artboard on the design canvas, as a spec page in this folder, and as a route in the app. The three must say the same thing.

- **The spec page leads.** Change it first, then the app and the artboard.
- **One artboard, one spec page, one route.** A screen that gets its own route gets its own page and its own artboard.
- **A difference is written down.** While one side is behind, the table below says which, and the spec page lists what differs under "Differences from the canvas".
- Each spec page names its artboard in a line that starts with "Design:".

The canvas is kept outside this repository. `docs/design/design.html` is an export of it and can be older than the canvas. An artboard is named by its file on the canvas, without the ending: `PriceList`.

## Where each screen stands

Checked on 3 December 2026.

| Screen                   | Route                      | Spec page             | Artboard        | State                                                                                                                                              |
| ------------------------ | -------------------------- | --------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home                     | `/`                        | `home.md`             | `Main`          | Built. Artboard behind: "close and export" and "Reopen".                                                                                           |
| Import                   | `/import`                  | `import.md`           | `Import`        | Artboard and spec page in step. App behind: four changes wait for the work on the Import screen. See below.                                        |
| Categorize               | `/categorize`              | `categorize.md`       | `CategorizeV2`  | Spec page and app in step. Artboard behind: "‹ Back" and "Forward ›" (11 December); the organization question is gone (D72). `Review` is archived. |
| Record checks            | `/checks`                  | `checks.md`           | `Checks`        | Spec page and app in step. Artboard behind: column order, the date field (D61), "?", "(optional)", example D7.                                     |
| Settings                 | `/settings`                | `settings.md`         | `Settings`      | Artboard behind: the keywords, the threshold and the payment-list checkbox are gone (D72).                                                         |
| Price list               | `/settings/prices`         | `price-list.md`       | `PriceList`     | Artboard behind: the "Group rates" card is gone (D72).                                                                                             |
| Donors                   | `/donors`                  | `donors.md`           | None yet        | Built (#23). No artboard yet.                                                                                                                      |
| Donor                    | `/donors/2026/12`          | `donor-detail.md`     | None yet        | Built (#23). No artboard yet.                                                                                                                      |
| Year-end letters         | `/letters`                 | `letters.md`          | `Letters`       | Built (#25). Artboard behind: see the spec page. PDFs and sending come with #26.                                                                   |
| Letter preview           | `/letters/2026/12`         | `letter-preview.md`   | `LetterPreview` | Built (#25). Artboard behind: see the spec page. PDFs and sending come with #26.                                                                   |
| Close month              | `/close`                   | `close-month.md`      | `CloseMonth`    | Built. Artboard behind: five differences in the spec page.                                                                                         |
| First-time setup         | `/setup`                   | None yet              | `SetupImport`   | Not in v1 (D71): the earlier months are categorized in the app. The route is a placeholder.                                                        |
| Records cannot be opened | None (replaces any screen) | `database-problem.md` | None yet        | Built (D64). No artboard yet.                                                                                                                      |

## Open differences

Import, compared on 3 December 2026. The artboard and the spec page agree. The app is behind in four places, which wait for the work on the Import screen:

| The spec page and the artboard say                                                                                                    | The app still does                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| New donors and new PayPal subscriptions are one line under the groups: "Also in this file: …". The groups add up to the new payments. | Lists "New subscriptions" and "New donors" as two rows of the groups. |
| The heading has the count: "What the app suggests for the 84 new payments".                                                           | "What the app suggests for the new payments".                         |
| After the import: "75 have a suggestion. 9 need your decision."                                                                       | Only "84 payments imported."                                          |
| The history has the heading "Earlier imports".                                                                                        | "Import history".                                                     |

When a screen changes, update its row in the same commit.
