# Screen: When the records cannot be opened

Status: built on 11 December 2026 for issue #17. Not clicked through by the product owner yet.

Sources: decisions D10 and D64, `SPEC.md` section 9.

Design: no artboard yet.

Where it stands: Built (D64). No artboard yet.

Route: none. The message replaces whatever screen was open. The sidebar stays.

## Purpose

When the app starts, it opens the database and applies any pending migrations (changes to how the records are stored). Before it applies one, it copies the database to the `backups` folder next to it (D64). If either step fails, the editor must not go on working: she sees what happened and what to do, in place of the screen.

## Layout

1. A heading.
2. An error notice (`notice error`, `role="alert"`) with the lines below, one paragraph each.
3. "Details for the developer", closed at the start. It holds the error text from the app, which is not meant for the editor.

## Messages

The copy could not be made (`kind: "backup"`). Nothing was migrated.

- Heading: "The app could not copy your records"
- "This version of the app updates how your records are stored. It makes a copy of them first, and the copy could not be made."
- "Nothing was updated. Your records are as you left them."
- "Check that the Mac has free disk space. Then quit the app and open it again. If this message comes back, contact the developer."

A migration failed, or a migration already applied was changed since it ran (`kind: "migration"`). Each migration is saved whole or not at all. A copy exists only when a migration was pending: a changed migration with nothing pending makes no copy, so the "backups" folder may hold no copy from this start.

- Heading: "The app could not update your records"
- "This version of the app updates how your records are stored, and the update did not finish."
- "Before an update, the app copies your records to the "backups" folder next to the database."
- "Do not use the app until this is fixed. Contact the developer."

The database could not be opened or read (`kind: "open"`), or anything else went wrong. Nothing was copied or migrated.

- Heading: "The app could not open your records"
- "Quit the app and open it again. If this message comes back, contact the developer."

## Backup copies

- Folder: `backups/` next to the database file, in `~/Library/Application Support/org.westernfriend.friendlyledger/`.
- Name: the database file name, the local date and time, and the schema version before the update: `friendly-ledger-2026-12-11-143005-schema-3.db`.
- A copy is made only when a migration is pending and the database already has migrations applied. A new database has nothing to copy.
- An earlier copy is never overwritten.
- When `backups/` already holds a copy of the database at the same schema version, no new copy is made. A migration that fails stays pending, so without this rule every start would write another full copy. The database cannot change between those starts: the app shows this message instead of opening it.

## Differences from the canvas

- The canvas has no artboard for this state yet. It needs one: the heading, the red notice and the folded "Details for the developer".
