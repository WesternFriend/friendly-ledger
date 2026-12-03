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

| Screen           | Route              | Spec page       | Artboard        | State                                                                                                                         |
| ---------------- | ------------------ | --------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Home             | `/`                | `home.md`       | `Main`          | Compared. The artboard uses one mark for "In progress" and "To do", and shows closing, which is not built. See the spec page. |
| Import           | `/import`          | `import.md`     | `Import`        | Differences listed in the spec page.                                                                                          |
| Categorize       | `/categorize`      | `categorize.md` | `CategorizeV2`  | In step for the one-at-a-time view. The old design, `Review`, is on the Archive page of the canvas.                           |
| Record checks    | `/checks`          | `checks.md`     | `Checks`        | Differences listed in the spec page.                                                                                          |
| Settings         | `/settings`        | `settings.md`   | `Settings`      | Canvas behind: the app has fields that save, and the "Advanced" heading.                                                      |
| Price list       | `/settings/prices` | `price-list.md` | `PriceList`     | In step, apart from one message, example text in two fields and the colors of the labels. See the spec page.                  |
| Donors           | `/donors`          | None yet        | None yet        | Not built. The route is a placeholder.                                                                                        |
| Year-end letters | `/letters`         | None yet        | `Letters`       | Not built. The route is a placeholder.                                                                                        |
| Letter preview   | None yet           | None yet        | `LetterPreview` | Not built.                                                                                                                    |
| Close month      | `/close`           | None yet        | `CloseMonth`    | Not built. The route is a placeholder.                                                                                        |
| First-time setup | `/setup`           | None yet        | `SetupImport`   | Not built. The route is a placeholder.                                                                                        |

When a screen changes, update its row in the same commit.
