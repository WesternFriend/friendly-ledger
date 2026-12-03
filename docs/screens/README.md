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

| Screen           | Route              | Spec page       | Artboard        | State                                                                                                                                                                 |
| ---------------- | ------------------ | --------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home             | `/`                | `home.md`       | `Main`          | In step. Designed, not built: a closed month with "Reopen it".                                                                                                        |
| Import           | `/import`          | `import.md`     | `Import`        | Artboard redone and compared with the spec page. Open differences below. The app is not compared yet.                                                                 |
| Categorize       | `/categorize`      | `categorize.md` | `CategorizeV2`  | In step, by the product owner's account of the artboard: it was not read again after its last change. The old design, `Review`, is on the Archive page of the canvas. |
| Record checks    | `/checks`          | `checks.md`     | `Checks`        | In step on the decisions of 3 December 2026 (D55). Small wording differences are in the spec page.                                                                    |
| Settings         | `/settings`        | `settings.md`   | `Settings`      | In step. The wording the product owner chose to keep is in the spec page.                                                                                             |
| Price list       | `/settings/prices` | `price-list.md` | `PriceList`     | In step.                                                                                                                                                              |
| Donors           | `/donors`          | None yet        | None yet        | Not built. The route is a placeholder.                                                                                                                                |
| Year-end letters | `/letters`         | None yet        | `Letters`       | Not built. The route is a placeholder.                                                                                                                                |
| Letter preview   | None yet           | None yet        | `LetterPreview` | Not built.                                                                                                                                                            |
| Close month      | `/close`           | None yet        | `CloseMonth`    | Not built. The route is a placeholder.                                                                                                                                |
| First-time setup | `/setup`           | None yet        | `SetupImport`   | Not built. The route is a placeholder.                                                                                                                                |

## Open differences

Import, artboard against spec page, compared on 3 December 2026. Nothing is changed yet: the work on the Import preview waits for the product owner.

| Difference                                                                                                                                                                                                                                                                                                                         | Side to change      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| "New subscriptions" and "New donors" are one line under the groups on the artboard: "Also in this file: 6 new donors (1 possible match), and 3 new PayPal subscriptions. You look each subscription up in PayPal once." The spec page lists them as two rows of the groups. On the artboard the groups add up to the new payments. | Spec page, then app |
| After the import the artboard adds "75 have a suggestion. 9 need your decision." The spec page has only "84 payments imported."                                                                                                                                                                                                    | Spec page, then app |
| The artboard's heading is "What the app suggests for the 84 new payments". The spec page has no count in it.                                                                                                                                                                                                                       | Spec page, then app |
| The notices on the artboard say "Needs decision". The status is "Needs your decision".                                                                                                                                                                                                                                             | Artboard            |
| The artboard shows the line about Excel together with earlier imports. The spec page shows it only until the first import is done.                                                                                                                                                                                                 | Decide              |
| The artboard writes the date of an import as "11/4/2026". The app writes dates as "Nov 4, 2026".                                                                                                                                                                                                                                   | Artboard            |
| "Not money in, skipped" on the artboard does not list the Description values found.                                                                                                                                                                                                                                                | Artboard            |
| The artboard names the history "Earlier imports". The spec page gives it no heading.                                                                                                                                                                                                                                               | Spec page           |

When a screen changes, update its row in the same commit.
