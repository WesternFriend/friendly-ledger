---
name: ux-review
description: Use when asked to review the user experience of Friendly Ledger, or of one screen, before a review with the editor, after a screen is built, or when something "feels off". Walks through every screen and state in the running app with seeded fake data and reports what to improve - usability, accessibility, visual grouping, hierarchy, density, clarity of purpose, flow and sequencing - ranked by how much each one hurts the editor. Reports findings; does not change code.
---

# Reviewing the user experience

The goal is to take a screen from "it works" to "it is obvious, calm and hard to get wrong". The reviewer looks at the real app, screen by screen and state by state, as the editor would use it, and writes down what gets in her way.

A review finds and ranks problems. It does not fix them. Fixes come later, one issue at a time, spec page first (`AGENTS.md`).

## 1. Know who you are reviewing for

Read these before opening the app:

- `docs/month-in-the-life.md`: who the editor is and what a normal month looks like. She is careful, not an accountant, not technical, and uses the app a few hours a month. She forgets the details between visits.
- `docs/SPEC.md` section 2 (users and UX principles) and the "MVP boundary".
- `docs/glossary.md` and the `ui-copy` skill: the words and the writing style.
- The screen's page in `docs/screens/`. It is the agreed design. A finding that contradicts it is a proposal to change the spec, so say so.
- `docs/decisions/`: a finding that would reverse a decision must name it.

Three questions frame everything:

1. **What is she here to do on this screen?** One sentence. If you cannot write it, that is the first finding.
2. **What must she see first, and what must she never miss?** Money totals, things that need her decision, things that cannot be undone.
3. **What is the next step?** After this screen, where does she go, and does the screen tell her?

## 2. Get the app running with data

Each checkout has its own dev database, filled with fake data when it is new (D75): one PayPal import, most suggestions confirmed, a few payments in "Needs your decision".

- To start fresh: close the app, then `mise exec -- npm run db:reset`.
- To see the app yourself: `mise exec -- npm run tauri dev`. A new dev database is seeded on that first start.
- An agent using computer use cannot reach the `tauri dev` window, because a bare debug binary has no app identity. Use a debug app bundle, which computer use can see. It opens the same dev database, but its web side is a production build, so it does not seed. Seed first, then open the bundle:

  1. `mise exec -- npm run db:reset`, then `mise exec -- npm run tauri dev`. Wait until the window shows the seeded payments, then quit it.
  2. `mise exec -- npm run tauri build -- --debug --bundles app`. The output ends with the path of `Friendly Ledger.app`.
  3. `open "<that path>"`, then `request_access` for "Friendly Ledger" (`org.westernfriend.friendlyledger`).
  4. Use the `app_*` tools. `app_screenshot` shows the window and lists its links, fields and buttons with their accessible names, which is also the accessibility check. `app_click` moves between screens. `app_key` with `tab` walks the keyboard order.
  5. Quit the app (`app_menu` "Friendly Ledger" > "Quit Friendly Ledger") when the review is done.

- For more data: `mise exec -- npm run fake:paypal -- --months 3 --edge-cases` writes a fake statement to `fake-data/` to import on the Import screen.
- Review in **dark mode** (the default) and once in **light mode** (Settings), and at the **smallest window size** (1024 × 700) as well as a large one.

## 3. Walk every screen and every state

The screen list is `docs/screens/README.md`. For each screen, list its states from its spec page before looking. Typical states:

| State              | How to reach it                                                   |
| ------------------ | ----------------------------------------------------------------- |
| First use / empty  | Quit the app, `db:reset`, then open the debug bundle (not `tauri dev`, which seeds) |
| Normal             | The seeded data                                                   |
| Lots of data       | Import a few fake months                                          |
| Needs attention    | Payments in "Needs your decision", a donor with "Possible match"  |
| Done / nothing to do | Confirm everything in a month, close it                         |
| Error              | What the spec page lists (a bad file, a failed save)              |
| In progress        | Loading, saving, a long import                                    |

Do the editor's real tasks end to end, not screen by screen only: import a month, categorize it, close it, check a donor, look at a letter. Most problems live between screens: a message that does not say where to go next, a number that differs from the same number elsewhere, a button whose name changes.

For each screen and state, take a screenshot, then go through the lenses in [references/checklist.md](references/checklist.md). Not every lens finds something on every screen. Do not invent findings to fill a lens.

## 4. Judge each finding

For each problem, write down:

- **Where:** screen, state, element. Attach the screenshot.
- **What happens:** what the editor sees or does, in plain words.
- **Why it matters:** which task it slows, what mistake it invites, who it excludes. Name the principle (for example "two related totals are far apart, so she compares across the screen") rather than only "bad hierarchy".
- **Severity:**
  - **Blocker:** she cannot finish a task, or the app invites a wrong amount on a letter or in the books.
  - **Major:** she can finish, but slowly, or only after a mistake and a recovery, or not at all with a keyboard or screen reader.
  - **Minor:** friction she notices every time but works around.
  - **Polish:** small inconsistencies, alignment, spacing, wording.
- **Smallest fix:** the least change that solves it. Prefer removing or rewording over adding. A fix that adds a setting, a mode, or a new screen needs a reason (`AGENTS.md`, "Keep the app simple"): write it as a question for the human, not a recommendation.
- **Confidence:** "seen" (you watched it happen) or "suspected" (needs the editor to confirm). Questions for the editor are a useful output: the review with her is where they get answered.

Rank by severity, then by how often she meets the problem (every month beats once a year).

## 5. Write the report

One Markdown file, outside the repository (the session's scratchpad), because it holds screenshots and opinions that are not yet decisions. Structure:

1. **Summary:** the three to five findings that matter most, one line each.
2. **Flows:** for each task walked end to end, what worked and what did not.
3. **Findings by screen:** a table per screen (where, what, why, severity, smallest fix, confidence), with screenshot links.
4. **Across screens:** patterns that repeat (the same badge styled three ways, the same word used for two ideas).
5. **Questions for the editor:** things only she can answer, phrased so she can answer in one sentence.
6. **What works well:** keep this short, but name it, so a later change does not undo it.

Give the report to the human. Accepted findings become issues with the `retro` skill. Anything only a person can check (how it feels on her Mac) goes on the milestone's Manual QA issue.

## What not to do

- Do not change code during a review.
- Do not judge the app against a generic product. It is a small tool for one careful person, used a few hours a month. "Calm and obvious" beats "powerful".
- Do not report taste as a problem. A finding names who is hurt and how.
- Do not use real names or amounts in the report or screenshots. Use the seeded fake data only (`fake-data` skill).
