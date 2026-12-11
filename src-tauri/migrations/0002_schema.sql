-- The v1 data model (docs/SPEC.md section 6).
--
-- Conventions:
-- - Money is INTEGER cents. Never REAL.
-- - Dates are TEXT 'YYYY-MM-DD'. Timestamps are TEXT from datetime('now') (UTC).
-- - Account codes are TEXT, so '420.2' and '420.31' stay exact.
-- - Every table has created_at and updated_at. The code in src/lib/db/ sets updated_at on change.
-- - Foreign keys are enforced (sqlx turns PRAGMA foreign_keys on).
-- - Never add columns for PayPal's Balance, Bank Name or Bank Account (docs/privacy.md).

-- settings: 0001 created it without created_at. SQLite cannot add a column with a
-- non-constant default, so the table is rebuilt here and its rows are kept.
CREATE TABLE settings_new (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO settings_new (key, value, created_at, updated_at)
SELECT key, value, updated_at, updated_at FROM settings;

DROP TABLE settings;

ALTER TABLE settings_new RENAME TO settings;

-- The second label on each split line (magazine, web, books). A table, not a fixed
-- list, because the organization can change it.
CREATE TABLE classes (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Chart of accounts. letter_role says how an account appears on year-end letters.
CREATE TABLE accounts (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'income' CHECK (kind IN ('income', 'expense')),
  letter_role TEXT NOT NULL DEFAULT 'none' CHECK (
    letter_role IN (
      'contribution',
      'contribution_org',
      'contribution_matching_org',
      'value',
      'none'
    )
  ),
  default_class TEXT REFERENCES classes (code),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Maps the category text in the editor's coded sheet ("420 - donation") to an account.
CREATE TABLE sheet_categories (
  category TEXT PRIMARY KEY COLLATE NOCASE,
  account_code TEXT NOT NULL REFERENCES accounts (code),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- What each value of the PayPal report's Description column means (docs/SPEC.md 4.1).
-- income: a payment. refund: money going back, linked to an earlier payment.
-- not_money_in: transfers, conversions and holds, which are counted but never stored.
-- confirmed = 0 marks a value that was assumed and not yet seen in the editor's own report.
CREATE TABLE paypal_descriptions (
  description TEXT PRIMARY KEY COLLATE NOCASE,
  role TEXT NOT NULL CHECK (role IN ('income', 'refund', 'not_money_in')),
  confirmed INTEGER NOT NULL DEFAULT 0 CHECK (confirmed IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- A person or organization that made at least one payment. The mailing address is optional.
CREATE TABLE donors (
  id INTEGER PRIMARY KEY,
  display_name TEXT NOT NULL,
  greeting TEXT,
  type TEXT NOT NULL DEFAULT 'person' CHECK (type IN ('person', 'organization')),
  address_line1 TEXT,
  address_line2 TEXT,
  city TEXT,
  state TEXT,
  postal_code TEXT,
  country TEXT,
  letter_method TEXT NOT NULL DEFAULT 'paper' CHECK (letter_method IN ('paper', 'email')),
  notes TEXT,
  merged_into_id INTEGER REFERENCES donors (id),
  -- 1 once the editor has said whether this is a person or an organization. Until then the
  -- organization keywords decide what the app asks (docs/SPEC.md 5.5).
  type_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (type_confirmed IN (0, 1)),
  -- A donor with the same name and another email: shown as "Possible match" until answered.
  possible_match_donor_id INTEGER REFERENCES donors (id) ON DELETE SET NULL,
  -- The import that created this donor, so undoing the import can remove it.
  import_batch_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE donor_emails (
  id INTEGER PRIMARY KEY,
  donor_id INTEGER NOT NULL REFERENCES donors (id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX donor_emails_donor_id ON donor_emails (donor_id);

-- A PayPal plan (renews automatically) or a one-time product.
-- letter_description completes "you received ..." on a letter.
CREATE TABLE plans (
  id INTEGER PRIMARY KEY,
  paypal_plan_id TEXT UNIQUE,
  name TEXT NOT NULL UNIQUE,
  -- The name on screen, in plain words. `name` is PayPal's name, kept for matching.
  short_name TEXT NOT NULL CHECK (trim(short_name) <> ''),
  kind TEXT NOT NULL CHECK (kind IN ('subscription', 'recurring_donation', 'one_time')),
  letter_description TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- The price list, versioned by date. valid_to NULL means "still in use".
-- value_cents is the part that is not a contribution; the contribution is price_cents - value_cents.
CREATE TABLE plan_prices (
  id INTEGER PRIMARY KEY,
  plan_id INTEGER NOT NULL REFERENCES plans (id) ON DELETE CASCADE,
  valid_from TEXT NOT NULL,
  valid_to TEXT,
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  value_cents INTEGER NOT NULL,
  value_account TEXT REFERENCES accounts (code),
  contribution_account TEXT REFERENCES accounts (code),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (plan_id, valid_from),
  CHECK (value_cents BETWEEN 0 AND price_cents),
  CHECK (valid_to IS NULL OR valid_to >= valid_from),
  CHECK (value_cents = 0 OR value_account IS NOT NULL),
  CHECK (value_cents = price_cents OR contribution_account IS NOT NULL)
);

-- Group rates per subscriber. Reference data only in v1. tier_max NULL means "or more".
CREATE TABLE group_rates (
  id INTEGER PRIMARY KEY,
  tier_min INTEGER NOT NULL CHECK (tier_min >= 1),
  tier_max INTEGER,
  format TEXT NOT NULL CHECK (format IN ('print', 'pdf', 'both')),
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  valid_from TEXT NOT NULL,
  valid_to TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (tier_min, format, valid_from),
  CHECK (tier_max IS NULL OR tier_max >= tier_min),
  CHECK (valid_to IS NULL OR valid_to >= valid_from)
);

-- A PayPal subscription ID (I-...) that the editor has linked to a plan.
-- An ID with no row here is "not linked to a plan yet".
CREATE TABLE subscriptions (
  subscription_id TEXT PRIMARY KEY,
  plan_id INTEGER NOT NULL REFERENCES plans (id),
  donor_id INTEGER REFERENCES donors (id),
  -- The payment whose confirmation created this link. Undoing that confirmation, or the
  -- payment's import, removes the link.
  linked_by_payment_id INTEGER,
  linked_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- One imported file. Undo deletes the batch's payments (see docs/SPEC.md section 6).
-- row_counts is a JSON object, for example {"new": 84, "duplicates": 0}.
CREATE TABLE import_batches (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('paypal_csv', 'coded_sheet')),
  file_name TEXT NOT NULL,
  imported_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_counts TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(row_counts)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE months (
  id INTEGER PRIMARY KEY,
  year INTEGER NOT NULL,
  month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  closed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (year, month)
);

-- A group of checks deposited together, compared with one deposit on the bank statement.
CREATE TABLE check_batches (
  id INTEGER PRIMARY KEY,
  deposit_date TEXT NOT NULL,
  -- The deposit on the bank statement. NULL when the editor did not type it (D63).
  expected_total_cents INTEGER,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'saved')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- One incoming amount: a PayPal transaction or one check.
-- date_local and tax_year are in the payment's own time zone, never converted to UTC.
-- external_id is the PayPal Transaction ID; it is what makes a second import skip duplicates.
-- Refunds have a negative gross_cents and point at the original payment.
-- For a check, date_local is the date written on the check, and tax_year comes from it
-- unless the editor sets the year herself (tax_year_overridden = 1). The deposit date is
-- on the check batch.
-- suggestion_code, suggestion_params and suggested_plan_id record why the app suggested a
-- split or asked for a decision. suggestion_params holds the values of the reason as JSON
-- (plan IDs, amounts, dates). The sentence is built from them when a screen shows it. "Similar payments" share a code, a plan and a description.
CREATE TABLE payments (
  id INTEGER PRIMARY KEY,
  source TEXT NOT NULL CHECK (source IN ('paypal', 'check')),
  external_id TEXT,
  date_local TEXT NOT NULL,
  time_local TEXT,
  time_zone TEXT NOT NULL,
  tax_year INTEGER NOT NULL,
  gross_cents INTEGER NOT NULL,
  fee_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  payer_name_raw TEXT,
  payer_email_raw TEXT,
  description_raw TEXT,
  reference_txn_id TEXT,
  invoice_id TEXT,
  note TEXT,
  check_number TEXT,
  check_batch_id INTEGER REFERENCES check_batches (id),
  refund_of_payment_id INTEGER REFERENCES payments (id),
  donor_id INTEGER REFERENCES donors (id),
  status TEXT NOT NULL DEFAULT 'needs_decision' CHECK (
    status IN ('needs_decision', 'suggested', 'confirmed', 'excluded')
  ),
  tax_year_overridden INTEGER NOT NULL DEFAULT 0 CHECK (tax_year_overridden IN (0, 1)),
  suggestion_code TEXT,
  suggestion_params TEXT,
  suggested_plan_id INTEGER REFERENCES plans (id),
  import_batch_id INTEGER REFERENCES import_batches (id),
  month_id INTEGER REFERENCES months (id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (source, external_id)
);

CREATE INDEX payments_tax_year ON payments (tax_year);

CREATE INDEX payments_status ON payments (status);

CREATE INDEX payments_donor_id ON payments (donor_id);

CREATE INDEX payments_reference_txn_id ON payments (reference_txn_id);

CREATE INDEX payments_import_batch_id ON payments (import_batch_id);

CREATE INDEX payments_month_id ON payments (month_id);

CREATE INDEX payments_check_batch_id ON payments (check_batch_id);

-- A split line: one part of a payment. The lines of a confirmed payment must add up to
-- its gross_cents. That rule is checked in code (src/lib/domain), because lines are
-- edited one at a time.
CREATE TABLE allocations (
  id INTEGER PRIMARY KEY,
  payment_id INTEGER NOT NULL REFERENCES payments (id) ON DELETE CASCADE,
  account_code TEXT NOT NULL REFERENCES accounts (code),
  class TEXT REFERENCES classes (code),
  amount_cents INTEGER NOT NULL,
  value_description TEXT,
  source TEXT NOT NULL CHECK (source IN ('suggested', 'user', 'plan', 'imported')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX allocations_payment_id ON allocations (payment_id);

CREATE INDEX allocations_account_code ON allocations (account_code);

-- A year-end letter. version 1 = contributions only, version 2 = includes a subscription.
-- snapshot is the frozen content once the letter is sent.
CREATE TABLE letters (
  id INTEGER PRIMARY KEY,
  donor_id INTEGER NOT NULL REFERENCES donors (id),
  tax_year INTEGER NOT NULL,
  version INTEGER NOT NULL CHECK (version IN (1, 2)),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'ready', 'sent', 'corrected')),
  sent_at TEXT,
  method TEXT CHECK (method IN ('paper', 'email')),
  snapshot TEXT,
  corrects_letter_id INTEGER REFERENCES letters (id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX letters_donor_year ON letters (donor_id, tax_year);
