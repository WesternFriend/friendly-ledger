// Runs the real migration files against an in-memory SQLite database (Node's built-in
// node:sqlite), so the schema and the seed data are tested without starting Tauri.
// Expected values come from docs/SPEC.md (sections 3.3 to 3.5, 4.5, 10) and docs/examples.md.

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { formatCents } from '../domain/money';

const MIGRATIONS_DIR = path.resolve(import.meta.dirname, '../../../src-tauri/migrations');
const LIB_RS = path.resolve(import.meta.dirname, '../../../src-tauri/src/lib.rs');

const migrationFiles = readdirSync(MIGRATIONS_DIR)
	.filter((name) => name.endsWith('.sql'))
	.sort((a, b) => a.localeCompare(b));

function readMigration(name: string): string {
	return readFileSync(path.join(MIGRATIONS_DIR, name), 'utf8');
}

function migrate(db: DatabaseSync, upTo = migrationFiles.length): void {
	for (const name of migrationFiles.slice(0, upTo)) db.exec(readMigration(name));
}

type Row = Record<string, string | number | null>;

let db: DatabaseSync;

function all(sql: string, ...params: (string | number)[]): Row[] {
	return db.prepare(sql).all(...params) as Row[];
}

function setting(key: string): string {
	const row = all('SELECT value FROM settings WHERE key = ?', key)[0];
	if (!row) throw new Error(`Missing setting: ${key}`);
	return String(row.value);
}

function one(sql: string): Row {
	const row = all(sql)[0];
	if (!row) throw new Error(`No rows for: ${sql}`);
	return row;
}

function fill(template: string, values: Record<string, string>): string {
	return template.replaceAll(/\{(\w+)\}/g, (_, name: string) => {
		const value = values[name];
		if (value === undefined) throw new Error(`No value for {${name}}`);
		return value;
	});
}

beforeEach(() => {
	db = new DatabaseSync(':memory:');
	migrate(db);
});

describe('migration files', () => {
	it('are numbered 0001, 0002, ... without gaps', () => {
		expect(migrationFiles.map((name) => name.slice(0, 5))).toEqual(
			migrationFiles.map((_, index) => `${String(index + 1).padStart(4, '0')}_`)
		);
	});

	it('are all registered in lib.rs, in order, with matching version numbers', () => {
		const source = readFileSync(LIB_RS, 'utf8');
		const registered = [
			...source.matchAll(/version: (\d+),[\s\S]*?include_str!\("\.\.\/migrations\/([^"]+)"\)/g)
		].map((match) => ({ version: Number(match[1]), file: match[2] }));
		expect(registered).toEqual(migrationFiles.map((file, index) => ({ version: index + 1, file })));
	});

	it('enforce foreign keys', () => {
		expect(all('PRAGMA foreign_keys')).toEqual([{ foreign_keys: 1 }]);
		expect(all('PRAGMA foreign_key_check')).toEqual([]);
		expect(() => {
			db.exec("INSERT INTO sheet_categories (category, account_code) VALUES ('x', '999')");
		}).toThrow();
	});

	it('keep existing settings when 0002 rebuilds the settings table', () => {
		const old = new DatabaseSync(':memory:');
		migrate(old, 1);
		old.exec("INSERT INTO settings (key, value) VALUES ('appearance', 'light')");
		for (const name of migrationFiles.slice(1)) old.exec(readMigration(name));
		expect(old.prepare("SELECT value FROM settings WHERE key = 'appearance'").get()).toEqual({
			value: 'light'
		});
	});

	it('give every table created_at and updated_at', () => {
		const tables = all(
			"SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
		).map((row) => String(row.name));
		expect(tables.length).toBeGreaterThan(10);
		for (const table of tables) {
			const columns = all(`PRAGMA table_info(${table})`).map((row) => row.name);
			expect(columns, table).toEqual(expect.arrayContaining(['created_at', 'updated_at']));
		}
	});

	it('store money only in INTEGER columns ending in _cents', () => {
		const columns = all(
			`SELECT m.name AS table_name, p.name AS column_name, p.type AS type
			 FROM sqlite_master m, pragma_table_info(m.name) p
			 WHERE m.type = 'table'`
		);
		const money = columns.filter((column) => String(column.column_name).endsWith('_cents'));
		expect(money.length).toBeGreaterThan(5);
		expect(money.filter((column) => column.type !== 'INTEGER')).toEqual([]);
		expect(
			columns.filter((column) => ['REAL', 'NUMERIC', 'FLOAT'].includes(String(column.type)))
		).toEqual([]);
	});

	it('never store the PayPal columns the privacy rules exclude', () => {
		const columns = all('PRAGMA table_info(payments)').map((row) => String(row.name));
		expect(columns.filter((name) => /bank|balance/i.test(name))).toEqual([]);
	});
});

describe('schema rules', () => {
	function insertPayment(externalId: string | null): void {
		db.prepare(
			`INSERT INTO payments (source, external_id, date_local, time_zone, tax_year, gross_cents)
			 VALUES ('paypal', ?, '2026-09-08', 'America/Los_Angeles', 2026, 1500)`
		).run(externalId);
	}

	it('refuse a second payment with the same Transaction ID (examples A5)', () => {
		insertPayment('FAKE0000000000001');
		expect(() => {
			insertPayment('FAKE0000000000001');
		}).toThrow();
		expect(all('SELECT COUNT(*) AS n FROM payments')).toEqual([{ n: 1 }]);
	});

	it('start a payment as "needs decision" and delete its split lines with it', () => {
		insertPayment('FAKE0000000000002');
		const payment = one('SELECT id, status FROM payments');
		expect(payment.status).toBe('needs_decision');
		db.prepare(
			`INSERT INTO allocations (payment_id, account_code, class, amount_cents, source)
			 VALUES (?, '420', 'magazine', 1500, 'user')`
		).run(Number(payment.id));
		db.exec('DELETE FROM payments');
		expect(all('SELECT COUNT(*) AS n FROM allocations')).toEqual([{ n: 0 }]);
	});

	it('keep account codes as exact text', () => {
		expect(all("SELECT typeof(code) AS type, code FROM accounts WHERE code LIKE '420.3%'")).toEqual(
			[
				{ type: 'text', code: '420.31' },
				{ type: 'text', code: '420.32' },
				{ type: 'text', code: '420.33' }
			]
		);
	});

	it('refuse a price whose value is more than the price', () => {
		expect(() => {
			db.exec(
				`INSERT INTO plan_prices (plan_id, valid_from, price_cents, value_cents, value_account)
				 SELECT id, '2027-01-01', 4500, 5000, '400' FROM plans LIMIT 1`
			);
		}).toThrow();
	});
});

describe('seed: chart of accounts (SPEC 3.5)', () => {
	it('has the income accounts with their letter roles', () => {
		expect(
			all("SELECT code, name, letter_role FROM accounts WHERE kind = 'income' ORDER BY code")
		).toEqual([
			{ code: '400', name: 'Subscriptions', letter_role: 'value' },
			{ code: '410', name: 'Ad Revenue', letter_role: 'none' },
			{ code: '420', name: 'Contributions- Individuals', letter_role: 'contribution' },
			{ code: '420.2', name: 'Contributions- Quaker Meetings', letter_role: 'contribution_org' },
			{ code: '420.31', name: 'Special Giving- Major Gifts', letter_role: 'contribution' },
			{ code: '420.32', name: 'Special- Gifts that Earn Match', letter_role: 'contribution' },
			{
				code: '420.33',
				name: 'Special- Major Gifts, Matching',
				letter_role: 'contribution_matching_org'
			},
			{ code: '430', name: 'YM Subsidies', letter_role: 'none' },
			{ code: '450', name: 'Interest Inc.', letter_role: 'none' },
			{ code: '465', name: 'Sales - Backlist', letter_role: 'none' }
		]);
	});

	it('has the classes magazine, web and books', () => {
		expect(all('SELECT code FROM classes ORDER BY sort_order').map((row) => row.code)).toEqual([
			'magazine',
			'web',
			'books'
		]);
	});

	it('codes a book sale as 465 with class books and no letter role (examples B9)', () => {
		expect(all("SELECT letter_role, default_class FROM accounts WHERE code = '465'")).toEqual([
			{ letter_role: 'none', default_class: 'books' }
		]);
	});

	it('keeps the PayPal fee account as a setting that points at a real expense account', () => {
		expect(all('SELECT kind FROM accounts WHERE code = ?', setting('paypal_fee_account'))).toEqual([
			{ kind: 'expense' }
		]);
	});

	it("maps the coded sheet's category text to accounts, ignoring case", () => {
		expect(
			all('SELECT category, account_code FROM sheet_categories ORDER BY account_code')
		).toEqual([
			{ category: '400 - subscription', account_code: '400' },
			{ category: '420 - donation', account_code: '420' },
			{ category: '420.2 · Contributions- Quaker Meetings', account_code: '420.2' },
			{ category: '465 - books, back list', account_code: '465' }
		]);
		expect(
			all("SELECT account_code FROM sheet_categories WHERE category = '420 - Donation'")
		).toEqual([{ account_code: '420' }]);
	});
});

describe('seed: plans and 2026 prices (SPEC 3.3)', () => {
	const PRICES = `
		SELECT plans.name AS name, plans.kind AS kind, price_cents, value_cents,
		       price_cents - value_cents AS contribution_cents, value_account, contribution_account
		FROM plan_prices JOIN plans ON plans.id = plan_prices.plan_id`;

	it('has the whole price table: price, value, contribution', () => {
		const rows = all(`${PRICES} WHERE plans.kind = 'subscription' ORDER BY plan_prices.id`);
		expect(
			rows.map((row) => [row.name, row.price_cents, row.value_cents, row.contribution_cents])
		).toEqual([
			['Basic Subscription - Print', 4500, 4500, 0],
			['Basic Subscription - PDF', 3900, 3900, 0],
			['Basic Subscription - Both Print & PDF', 5700, 5700, 0],
			['Patron Subscription - Print', 9000, 4500, 4500],
			['Patron Subscription - PDF', 7800, 3900, 3900],
			['Patron Subscription - Both Print & PDF', 11400, 5700, 5700],
			['Low-income Subscription - Print', 2000, 2000, 0],
			['Low-income Subscription - PDF', 2000, 2000, 0],
			['Low-income Sub. - Both Print & PDF', 3000, 3000, 0],
			['International Subscription - Print', 6500, 6500, 0],
			['International Subscription - PDF', 3900, 3900, 0],
			['International Sub. - Both Print & PDF', 8500, 8500, 0]
		]);
	});

	it('puts all subscription value in 400 and starts every price on 2026-01-01, still valid', () => {
		expect(
			all(
				`SELECT DISTINCT value_account, valid_from, valid_to
				 FROM plan_prices JOIN plans ON plans.id = plan_prices.plan_id
				 WHERE plans.kind = 'subscription'`
			)
		).toEqual([{ value_account: '400', valid_from: '2026-01-01', valid_to: null }]);
	});

	it('$90.00 is only Patron Print: $45.00 to 400 and $45.00 to 420 (examples B1)', () => {
		expect(all(`${PRICES} WHERE price_cents = 9000`)).toEqual([
			{
				name: 'Patron Subscription - Print',
				kind: 'subscription',
				price_cents: 9000,
				value_cents: 4500,
				contribution_cents: 4500,
				value_account: '400',
				contribution_account: '420'
			}
		]);
	});

	it('every Patron price is exactly half value and half contribution, to 420 (decision D8)', () => {
		const patron = all(`${PRICES} WHERE plans.name LIKE 'Patron%'`);
		expect(patron).toHaveLength(3);
		for (const row of patron) {
			expect(Number(row.value_cents) * 2, String(row.name)).toBe(row.price_cents);
			expect(row.contribution_account, String(row.name)).toBe('420');
		}
	});

	it('only Patron subscriptions have a contribution part (examples E1 to E4)', () => {
		const withContribution = all(
			`${PRICES} WHERE plans.kind = 'subscription' AND price_cents > value_cents`
		);
		expect(withContribution.map((row) => String(row.name).startsWith('Patron'))).toEqual([
			true,
			true,
			true
		]);
	});

	it('prices shared by two products split the same way (examples B3)', () => {
		const shared = all(
			`SELECT price_cents, COUNT(*) AS products,
			        COUNT(DISTINCT value_cents || '/' || value_account || '/' || COALESCE(contribution_account, '')) AS splits
			 FROM plan_prices GROUP BY price_cents HAVING COUNT(*) > 1 ORDER BY price_cents`
		);
		expect(shared).toEqual([
			{ price_cents: 2000, products: 2, splits: 1 },
			{ price_cents: 3900, products: 2, splits: 1 }
		]);
		expect(all(`${PRICES} WHERE price_cents = 3900`).map((row) => row.contribution_cents)).toEqual([
			0, 0
		]);
	});

	it('the $15 monthly donation is a recurring donation, all of it to 420 (examples B5)', () => {
		expect(all(`${PRICES} WHERE plans.kind = 'recurring_donation'`)).toEqual([
			{
				name: 'Monthly donation ($15)',
				kind: 'recurring_donation',
				price_cents: 1500,
				value_cents: 0,
				contribution_cents: 1500,
				value_account: null,
				contribution_account: '420'
			}
		]);
		expect(all(`${PRICES} WHERE plans.kind = 'subscription' AND price_cents = 1500`)).toEqual([]);
	});

	it('"One year of magazine" exists with no invented price (open question 7)', () => {
		expect(
			all(
				`SELECT plans.kind AS kind, COUNT(plan_prices.id) AS prices
				 FROM plans LEFT JOIN plan_prices ON plan_prices.plan_id = plans.id
				 WHERE plans.name = 'One year of magazine'`
			)
		).toEqual([{ kind: 'one_time', prices: 0 }]);
	});

	it('every price points at accounts with the right letter role', () => {
		expect(
			all(
				`SELECT DISTINCT v.letter_role AS value_role, c.letter_role AS contribution_role
				 FROM plan_prices
				 LEFT JOIN accounts v ON v.code = value_account
				 LEFT JOIN accounts c ON c.code = contribution_account
				 ORDER BY 1, 2`
			)
		).toEqual([
			{ value_role: null, contribution_role: 'contribution' },
			{ value_role: 'value', contribution_role: null },
			{ value_role: 'value', contribution_role: 'contribution' }
		]);
	});
});

describe('seed: group rates (SPEC 3.4)', () => {
	it('has the three tiers for print, PDF and both', () => {
		const rows = all(
			'SELECT tier_min, tier_max, format, price_cents FROM group_rates ORDER BY tier_min, id'
		);
		expect(rows.map((row) => [row.tier_min, row.tier_max, row.format, row.price_cents])).toEqual([
			[1, 4, 'print', 4500],
			[1, 4, 'pdf', 3900],
			[1, 4, 'both', 5700],
			[5, 15, 'print', 3700],
			[5, 15, 'pdf', 3100],
			[5, 15, 'both', 5200],
			[16, null, 'print', 3200],
			[16, null, 'pdf', 2600],
			[16, null, 'both', 4600]
		]);
	});

	it('the 1 to 4 tier equals the Basic prices', () => {
		expect(
			all(
				`SELECT COUNT(*) AS n FROM group_rates
				 JOIN plan_prices ON plan_prices.price_cents = group_rates.price_cents
				 JOIN plans ON plans.id = plan_prices.plan_id AND plans.name LIKE 'Basic%'
				 WHERE tier_min = 1`
			)
		).toEqual([{ n: 3 }]);
	});
});

describe('seed: organization and letter settings (SPEC 4.5 and 10)', () => {
	it('has the organization details', () => {
		expect(setting('org_legal_name')).toBe('Friends Bulletin Corporation');
		expect(setting('org_publication_name')).toBe('Western Friend');
		expect(setting('org_ein')).toBe('93-1156843');
		expect(setting('time_zone')).toBe('America/Los_Angeles');
		expect(setting('letter_signer_name')).toBe('Caitlin Churchill');
		expect(setting('letter_signer_title')).toBe('Editor / Executive Director');
	});

	it('leaves the minimum for a letter at $0 until the editor confirms it (examples E7)', () => {
		expect(setting('letter_min_contribution_cents')).toBe('0');
	});

	const organization = () => ({
		publication_name: setting('org_publication_name'),
		legal_name: setting('org_legal_name'),
		ein: setting('org_ein')
	});

	it('version 1 opening matches examples F1', () => {
		expect(
			fill(setting('letter_v1_opening'), {
				...organization(),
				year: '2026',
				total: formatCents(18000)
			})
		).toBe(
			'Thank you for your generous contribution to Western Friend in 2026 in the amount of $180.00. You received no goods or services in exchange for this contribution.'
		);
	});

	it('version 2 wording matches examples F2, using the Patron Print price row', () => {
		const patron = one(
			`SELECT price_cents, value_cents, letter_description
			 FROM plan_prices JOIN plans ON plans.id = plan_prices.plan_id
			 WHERE plans.name = 'Patron Subscription - Print'`
		);
		const price = Number(patron.price_cents);
		const value = Number(patron.value_cents);

		expect(
			fill(setting('letter_v2_opening'), {
				...organization(),
				year: '2026',
				total: formatCents(price - value + 25000)
			})
		).toBe(
			'Thank you for your generous contributions to Western Friend in 2026 in the amount of $295.00.'
		);

		const subscriptionSentence = fill(setting('letter_v2_subscription_sentence'), {
			contribution: formatCents(price - value),
			paid: formatCents(price),
			date: 'November 14, 2026',
			description: String(patron.letter_description),
			value: formatCents(value)
		});
		expect(`${subscriptionSentence} ${setting('letter_v2_other_contributions_sentence')}`).toBe(
			'This total includes $45.00 from your subscription payment of $90.00 on November 14, 2026. In exchange for that payment you received a one-year Patron print subscription to Western Friend, with an estimated value of $45.00. You received no goods or services in exchange for your other contributions.'
		);
	});

	it('the organization paragraph matches the current letter and includes the EIN', () => {
		expect(fill(setting('letter_organization_paragraph'), organization())).toBe(
			'Western Friend is published under the 501(c)3 nonprofit status of Friends Bulletin Corporation, EIN 93-1156843.'
		);
	});
});

describe('seed: PayPal Description values and organization keywords (SPEC 4.1 and 5.1)', () => {
	function descriptions(role: string): string[] {
		return all(
			'SELECT description FROM paypal_descriptions WHERE role = ? ORDER BY description',
			role
		).map((row) => String(row.description));
	}

	it('gives every seeded Description value a role', () => {
		expect(descriptions('income')).toEqual([
			'Donation Payment',
			'Express Checkout Payment',
			'General Payment',
			'Mobile Payment',
			'Standard web checkout payment',
			'Subscription Payment',
			'Website Payment'
		]);
		expect(descriptions('refund')).toEqual(['Chargeback', 'Payment Refund', 'Payment Reversal']);
		expect(descriptions('not_money_in')).toEqual([
			'Bank deposit to PayPal account',
			'General account hold',
			'General Authorization',
			'General authorizations',
			'General Currency Conversion',
			'General Withdrawal',
			'General withdrawal - bank account',
			'Hold on available balance',
			'Hold on Balance for Dispute Investigation',
			'Manual withdrawal',
			'Reversal of General Account Hold',
			'User Initiated Withdrawal'
		]);
	});

	it('marks only the value seen in the real report as confirmed', () => {
		expect(all('SELECT description FROM paypal_descriptions WHERE confirmed = 1')).toEqual([
			{ description: 'Subscription Payment' }
		]);
	});

	it('finds a Description value whatever its capitals', () => {
		expect(
			all("SELECT role FROM paypal_descriptions WHERE description = 'subscription payment'")
		).toEqual([{ role: 'income' }]);
	});

	it('stores the organization keywords as a JSON list', () => {
		expect(JSON.parse(setting('organization_keywords'))).toEqual([
			'Meeting',
			'Friends',
			'Church',
			'Quaker',
			'Foundation',
			'Fund',
			'Trust',
			'Society',
			'Association'
		]);
	});

	it('keeps the code and the values of a suggestion on the payment', () => {
		db.exec(
			`INSERT INTO payments (source, external_id, date_local, time_zone, tax_year, gross_cents,
			   status, suggestion_code, suggestion_params, suggested_plan_id)
			 SELECT 'paypal', 'FAKE0000000000009', '2026-11-14', 'America/Los_Angeles', 2026, 9000,
			   'suggested', 'price_match', '{"amountCents":9000}', id
			 FROM plans WHERE name = 'Patron Subscription - Print'`
		);
		expect(
			all(
				'SELECT suggestion_code, tax_year_overridden FROM payments WHERE suggested_plan_id IS NOT NULL'
			)
		).toEqual([{ suggestion_code: 'price_match', tax_year_overridden: 0 }]);
	});
});
