-- Seed data for Western Friend (docs/SPEC.md section 10). Everything here stays editable in the app.
-- Sources: chart of accounts 3.5, price list 3.3, group rates 3.4, letter wording 4.5.

INSERT INTO classes (code, name, sort_order) VALUES
  ('magazine', 'Magazine', 1),
  ('web', 'Web', 2),
  ('books', 'Books', 3);

-- Names keep the editor's spelling. default_class is set only where her coded sheet shows one.
INSERT INTO accounts (code, name, kind, letter_role, default_class) VALUES
  ('400', 'Subscriptions', 'income', 'value', 'magazine'),
  ('410', 'Ad Revenue', 'income', 'none', NULL),
  ('420', 'Contributions- Individuals', 'income', 'contribution', 'magazine'),
  ('420.2', 'Contributions- Quaker Meetings', 'income', 'contribution_org', NULL),
  ('420.31', 'Special Giving- Major Gifts', 'income', 'contribution', NULL),
  ('420.32', 'Special- Gifts that Earn Match', 'income', 'contribution', NULL),
  ('420.33', 'Special- Major Gifts, Matching', 'income', 'contribution_matching_org', NULL),
  ('430', 'YM Subsidies', 'income', 'none', NULL),
  ('450', 'Interest Inc.', 'income', 'none', NULL),
  ('465', 'Sales - Backlist', 'income', 'none', 'books'),
  ('620.9', 'Online Sales Fees', 'expense', 'none', NULL);

INSERT INTO sheet_categories (category, account_code) VALUES
  ('400 - subscription', '400'),
  ('420 - donation', '420'),
  ('465 - books, back list', '465'),
  ('420.2 · Contributions- Quaker Meetings', '420.2');

-- PayPal Description values. Only 'Subscription Payment' has been seen in the editor's report.
-- The rest are assumed until she confirms them (confirmed = 0): the names older PayPal
-- reports use, and the ones in PayPal's transaction event code reference
-- (https://developer.paypal.com/reports/reference/t-codes/, read 2 December 2026).
-- Matching ignores capitals, so 'Subscription payment' finds 'Subscription Payment'.
INSERT INTO paypal_descriptions (description, role, confirmed) VALUES
  ('Subscription Payment', 'income', 1),
  ('Donation Payment', 'income', 0),
  ('Website Payment', 'income', 0),
  ('Express Checkout Payment', 'income', 0),
  ('General Payment', 'income', 0),
  ('Mobile Payment', 'income', 0),
  ('Standard web checkout payment', 'income', 0),
  ('Payment Refund', 'refund', 0),
  ('Payment Reversal', 'refund', 0),
  ('Chargeback', 'refund', 0),
  ('General Withdrawal', 'not_money_in', 0),
  ('User Initiated Withdrawal', 'not_money_in', 0),
  ('General Currency Conversion', 'not_money_in', 0),
  ('Hold on Balance for Dispute Investigation', 'not_money_in', 0),
  ('Reversal of General Account Hold', 'not_money_in', 0),
  ('General Authorization', 'not_money_in', 0),
  ('General authorizations', 'not_money_in', 0),
  ('General withdrawal - bank account', 'not_money_in', 0),
  ('Manual withdrawal', 'not_money_in', 0),
  ('Bank deposit to PayPal account', 'not_money_in', 0),
  ('General account hold', 'not_money_in', 0),
  ('Hold on available balance', 'not_money_in', 0);

-- Plans, named as in PayPal, each with a short name for the screen. A short name
-- must fit in a sentence after "the": "the Patron print subscription price". letter_description is what the version 2 letter says the donor
-- received, so the letter wording has no plan names in it.
INSERT INTO plans (name, short_name, kind, letter_description) VALUES
  ('Basic Subscription - Print', 'Basic print subscription', 'subscription', 'a one-year print subscription to Western Friend'),
  ('Basic Subscription - PDF', 'Basic PDF subscription', 'subscription', 'a one-year PDF subscription to Western Friend'),
  ('Basic Subscription - Both Print & PDF', 'Basic print and PDF subscription', 'subscription', 'a one-year print and PDF subscription to Western Friend'),
  ('Patron Subscription - Print', 'Patron print subscription', 'subscription', 'a one-year Patron print subscription to Western Friend'),
  ('Patron Subscription - PDF', 'Patron PDF subscription', 'subscription', 'a one-year Patron PDF subscription to Western Friend'),
  ('Patron Subscription - Both Print & PDF', 'Patron print and PDF subscription', 'subscription', 'a one-year Patron print and PDF subscription to Western Friend'),
  ('Low-income Subscription - Print', 'Low-income print subscription', 'subscription', 'a one-year print subscription to Western Friend'),
  ('Low-income Subscription - PDF', 'Low-income PDF subscription', 'subscription', 'a one-year PDF subscription to Western Friend'),
  ('Low-income Sub. - Both Print & PDF', 'Low-income print and PDF subscription', 'subscription', 'a one-year print and PDF subscription to Western Friend'),
  ('International Subscription - Print', 'International print subscription', 'subscription', 'a one-year print subscription to Western Friend'),
  ('International Subscription - PDF', 'International PDF subscription', 'subscription', 'a one-year PDF subscription to Western Friend'),
  ('International Sub. - Both Print & PDF', 'International print and PDF subscription', 'subscription', 'a one-year print and PDF subscription to Western Friend'),
  ('Monthly donation ($15)', 'Monthly $15 contribution', 'recurring_donation', NULL),
  -- Prices are an open question (SPEC section 11, item 7), so this plan has no price rows yet.
  ('One year of magazine', 'One year of magazine', 'one_time', NULL);

-- 2026 price list. Patron is 50% subscription value (400) and 50% contribution (420).
-- A monthly donation is 100% contribution.
INSERT INTO plan_prices (plan_id, valid_from, price_cents, value_cents, value_account, contribution_account)
SELECT plans.id, '2026-01-01', price.price_cents, price.value_cents, price.value_account, price.contribution_account
FROM (
  SELECT 'Basic Subscription - Print' AS name, 4500 AS price_cents, 4500 AS value_cents, '400' AS value_account, NULL AS contribution_account
  UNION ALL SELECT 'Basic Subscription - PDF', 3900, 3900, '400', NULL
  UNION ALL SELECT 'Basic Subscription - Both Print & PDF', 5700, 5700, '400', NULL
  UNION ALL SELECT 'Patron Subscription - Print', 9000, 4500, '400', '420'
  UNION ALL SELECT 'Patron Subscription - PDF', 7800, 3900, '400', '420'
  UNION ALL SELECT 'Patron Subscription - Both Print & PDF', 11400, 5700, '400', '420'
  UNION ALL SELECT 'Low-income Subscription - Print', 2000, 2000, '400', NULL
  UNION ALL SELECT 'Low-income Subscription - PDF', 2000, 2000, '400', NULL
  UNION ALL SELECT 'Low-income Sub. - Both Print & PDF', 3000, 3000, '400', NULL
  UNION ALL SELECT 'International Subscription - Print', 6500, 6500, '400', NULL
  UNION ALL SELECT 'International Subscription - PDF', 3900, 3900, '400', NULL
  UNION ALL SELECT 'International Sub. - Both Print & PDF', 8500, 8500, '400', NULL
  UNION ALL SELECT 'Monthly donation ($15)', 1500, 0, NULL, '420'
) AS price
JOIN plans ON plans.name = price.name;

-- Group rates per subscriber, paid by check. Reference data only in v1.
INSERT INTO group_rates (tier_min, tier_max, format, price_cents, valid_from) VALUES
  (1, 4, 'print', 4500, '2026-01-01'),
  (1, 4, 'pdf', 3900, '2026-01-01'),
  (1, 4, 'both', 5700, '2026-01-01'),
  (5, 15, 'print', 3700, '2026-01-01'),
  (5, 15, 'pdf', 3100, '2026-01-01'),
  (5, 15, 'both', 5200, '2026-01-01'),
  (16, NULL, 'print', 3200, '2026-01-01'),
  (16, NULL, 'pdf', 2600, '2026-01-01'),
  (16, NULL, 'both', 4600, '2026-01-01');

-- Organization details and settings. OR IGNORE keeps a value that is already set.
-- Open questions stay as settings: the minimum for a letter is $0 and the fee account
-- is 620.9 until the editor confirms them (SPEC section 11, items 1 and 4).
INSERT OR IGNORE INTO settings (key, value) VALUES
  ('org_legal_name', 'Friends Bulletin Corporation'),
  ('org_publication_name', 'Western Friend'),
  ('org_ein', '93-1156843'),
  ('time_zone', 'America/Los_Angeles'),
  ('paypal_fee_account', '620.9'),
  ('letter_min_contribution_cents', '0'),
  ('letter_list_payments', 'false'),
  -- Whole words in a payer's name that suggest an organization. A JSON list.
  ('organization_keywords', '["Meeting","Friends","Church","Quaker","Foundation","Fund","Trust","Society","Association"]'),
  -- The accounts the app suggests for a contribution from a person and from an organization.
  ('contribution_account', '420'),
  ('organization_account', '420.2'),
  ('letter_signer_name', 'Caitlin Churchill'),
  ('letter_signer_title', 'Editor / Executive Director'),
  -- Editable parts of the letter.
  ('letter_heading', 'Western Friend'),
  ('letter_organization_paragraph', '{publication_name} is published under the 501(c)3 nonprofit status of {legal_name}, EIN {ein}.'),
  ('letter_closing_paragraph', 'Thanks again for your steady support of Western Friend. I am glad to join you in supporting this long-standing publishing venture, which helps keep Friends in the West connected with each other – and with Friends beyond our region as well – during this tumultuous moment in history.'),
  ('letter_sign_off', 'In gratitude,'),
  -- Required wording. The template editor shows these locked.
  ('letter_v1_opening', 'Thank you for your generous contribution to {publication_name} in {year} in the amount of {total}. You received no goods or services in exchange for this contribution.'),
  ('letter_v2_opening', 'Thank you for your generous contributions to {publication_name} in {year} in the amount of {total}.'),
  ('letter_v2_subscription_sentence', 'This total includes {contribution} from your subscription payment of {paid} on {date}. In exchange for that payment you received {description}, with an estimated value of {value}.'),
  ('letter_v2_other_contributions_sentence', 'You received no goods or services in exchange for your other contributions.');
