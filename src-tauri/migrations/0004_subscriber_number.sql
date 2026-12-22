-- The editor's own number for a person, from her address spreadsheet (decision D85). Text, not
-- a number, so it is kept exactly as typed. The app checks that no two donors share one: a
-- merged donor keeps its number for undo, so the database cannot.
ALTER TABLE donors ADD COLUMN subscriber_number TEXT;
