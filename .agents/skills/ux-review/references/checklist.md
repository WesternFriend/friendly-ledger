# What to look for

Go through these lenses for each screen and state. Each lens has the questions to ask and the signs of a problem. The examples come from this app.

## 1. Purpose and task fit

Is it clear what this screen is for, and does it do that one job?

- The title says the task, not the data ("Categorize payments", not "Payments").
- The first thing in reading order is what she came for. Supporting detail comes after.
- Every element earns its place. Ask of each one: if it were gone, would she miss it this month? If not, it is a candidate for removal.
- The screen answers "Am I done?" Signs of a problem: she has to scroll or count to know whether anything is left.

## 2. Information hierarchy

Does the eye land on the right things in the right order?

- One clear primary action per screen or panel, styled as the primary button. Two primary-looking buttons side by side is a problem.
- Size, weight and color follow importance: a total that goes on a tax letter outranks a note.
- Headings describe what is under them. A heading with nothing actionable under it is noise.
- Numbers that must be compared sit close together and line up on the decimal point (right-aligned, same font size).
- Warnings and "needs your decision" stand out from information, and information does not look like a warning. Too many highlighted things means nothing is highlighted.

## 3. Grouping (gestalt)

Do things that belong together look like they belong together?

- **Proximity:** related items are closer to each other than to unrelated items. A label is closer to its own field than to the next one.
- **Common region:** a card or panel holds one idea. Two ideas in one card, or one idea split across two cards, confuse.
- **Similarity:** the same kind of thing looks the same everywhere (every badge, every money amount, every "Undo"). The same look for two different kinds of things misleads.
- **Alignment:** a few strong vertical lines. Ragged left edges, labels that do not line up, columns that drift between rows are signs of a problem.
- **Continuity:** the order on screen follows the order of the task (top to bottom, left to right).

## 4. Density and space

Is there the right amount on the screen?

- Too dense: rows run together, she loses her place across a wide table, small text, no breathing room around the main action.
- Too sparse: she scrolls to see what would fit on one screen, or a key total falls below the fold at 1024 × 700.
- Spacing is consistent (one scale of gaps), not a different gap in every place.
- Long tables: zebra or row lines help the eye follow a row. Column headers stay readable. The amount column is not far from the name it belongs to.

## 5. Clarity of words

Does every word help? (Check with the `ui-copy` skill.)

- Glossary words only ("contribution", never "gift"). One word for one idea across all screens.
- Buttons say what happens ("Confirm 12 payments", not "OK" or "Submit").
- Messages say what happened, whether anything was saved, and what to do next.
- No accounting or technical jargon without a short explanation. Codes like `420.2` come with their names.
- Characters used as icons ("i", "?", arrows) must read as icons, or be words. If they look like letters in a sentence, they confuse.

## 6. Flow and sequencing

Does the screen fit the task before it and after it?

- The order of the month (import, categorize, close, export, letters) shows in the app: each screen points to the next step when its job is done.
- She can go back without losing work. A half-done task survives moving to another screen and back.
- No dead ends: an empty state says how to fill it, with a link to where.
- Steps that must happen in order are enforced gently (a disabled button says why), not by an error after the fact.
- Counts agree across screens: "8 need your decision" on Home is 8 on Categorize.

## 7. Feedback and system status

Does she always know what the app is doing and what just happened?

- Every action gets a visible result near where she acted.
- Loading states for anything slower than a moment. Nothing looks frozen.
- Saved changes say so. Unsaved changes are visible, and leaving warns or keeps them.
- Success messages do not linger as if they were still news, and do not vanish before she reads them.

## 8. Error prevention and recovery

For a money app this is the most important lens.

- Actions that change totals on a letter or in the books can be undone, or ask first, and say exactly what will change.
- Irreversible actions (mark a letter as sent, close a month) are visually separated from everyday actions and are never the default focus.
- Inputs prevent wrong values instead of complaining afterwards: money fields take only money, dates only dates.
- Error messages are next to the field, say what is wrong in her words, and keep what she typed.
- Totals that must add up show the difference live while she edits (split lines).

## 9. Consistency

- The same control behaves the same everywhere: the same position for "Back", the same keyboard behavior in every form, the same date and money format.
- Patterns from macOS she already knows (Cmd+S does not need to exist, but Escape closes a dialog and Return confirms it).
- Matches the design canvas (`docs/design/design.html`) and the screen's spec page. Where it differs, note which one is better.

## 10. Accessibility (WCAG 2.2 AA)

- **Contrast:** body text at least 4.5:1, large text and icons and field borders at least 3:1, in both dark and light mode. Muted grey text on a dark surface is the usual failure.
- **Color is never the only signal:** a red amount also has a minus sign or a word; a warning badge also has words.
- **Keyboard:** Tab and Shift+Tab reach every control, in the visual order. Return or Space activates the focused button or link. Escape closes a dialog or menu. Check each key for its own purpose: Return not confirming while focus is in a field or menu is a safeguard (`docs/screens/categorize.md`), not a failure. Focus is always visible, never hidden behind a sticky header. Focus moves to a dialog when it opens and comes back when it closes.
- **Names:** every field has a visible label tied to it; icon-only buttons have an accessible name; tables have header cells; live messages ("Saved.") are announced (`role="status"`).
- **Targets:** at least 24 × 24 pixels, with room between them.
- **Zoom and size:** at 200% text size nothing is cut off or overlaps. At the smallest window size nothing important needs horizontal scrolling.
- **Motion:** nothing moves without reason; motion respects "reduce motion".

## 11. Trust

A financial tool must feel careful.

- Numbers she will copy elsewhere are exact, formatted the same everywhere, and easy to select.
- The app explains every suggestion with a reason before she confirms (`SPEC.md`: "Suggest, never silently decide").
- Nothing changes without her doing it. If a change ripples (a refund follows its payment), the app says so.
- What is final looks final (a closed month, a sent letter): locked, with a short line on why. A closed month also says how to reopen it. A sent letter cannot be reopened, so it only says that it keeps its sent copy.

## 12. Letters and printouts

- Letters and PDFs are always light, whatever the app theme.
- The preview matches the print: same line breaks, nothing cut at the page edge.
- The donor's name, address block and total are where a reader looks first.
