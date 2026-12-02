// What the Settings and Price list screens show. Read-only for now: the values come from the
// seed data (docs/SPEC.md section 10) and from what the editor did in Categorize.

import type { Sql } from './sql.ts';

export interface AccountRow {
	code: string;
	name: string;
	kind: string;
	letterRole: string;
	defaultClass: string | null;
}

export interface SubscriptionLink {
	subscriptionId: string;
	donorName: string | null;
	planName: string;
}

export interface SettingsView {
	/** Every stored setting by key. */
	values: Record<string, string>;
	organizationKeywords: string[];
	accounts: AccountRow[];
	classes: { code: string; name: string }[];
	paypalTypes: { description: string; role: string; confirmed: boolean }[];
	subscriptionLinks: SubscriptionLink[];
	planCounts: { subscription: number; recurringDonation: number; oneTime: number };
}

function parseList(json: string | undefined): string[] {
	try {
		const parsed: unknown = JSON.parse(json ?? '[]');
		return Array.isArray(parsed) ? parsed.filter((entry) => typeof entry === 'string') : [];
	} catch {
		return [];
	}
}

export async function loadSettingsView(sql: Sql): Promise<SettingsView> {
	const [settings, accounts, classes, types, links, plans] = await Promise.all([
		sql.select<{ key: string; value: string }>('SELECT key, value FROM settings'),
		sql.select<AccountRow>(
			`SELECT code, name, kind, letter_role AS letterRole, default_class AS defaultClass
			 FROM accounts WHERE active = 1 ORDER BY code`
		),
		sql.select<{ code: string; name: string }>(
			'SELECT code, name FROM classes WHERE active = 1 ORDER BY sort_order, code'
		),
		sql.select<{ description: string; role: string; confirmed: number }>(
			'SELECT description, role, confirmed FROM paypal_descriptions ORDER BY role, description'
		),
		sql.select<SubscriptionLink>(
			`SELECT subscriptions.subscription_id AS subscriptionId, donors.display_name AS donorName,
			        plans.name AS planName
			 FROM subscriptions JOIN plans ON plans.id = subscriptions.plan_id
			 LEFT JOIN donors ON donors.id = subscriptions.donor_id
			 ORDER BY subscriptions.linked_at DESC, subscriptions.subscription_id`
		),
		sql.select<{ kind: string; plans: number }>(
			'SELECT kind, COUNT(*) AS plans FROM plans WHERE active = 1 GROUP BY kind'
		)
	]);
	const values = Object.fromEntries(settings.map((row) => [row.key, row.value]));
	const countOf = (kind: string) => plans.find((row) => row.kind === kind)?.plans ?? 0;
	return {
		values,
		organizationKeywords: parseList(values.organization_keywords),
		accounts,
		classes,
		paypalTypes: types.map((row) => ({ ...row, confirmed: row.confirmed === 1 })),
		subscriptionLinks: links,
		planCounts: {
			subscription: countOf('subscription'),
			recurringDonation: countOf('recurring_donation'),
			oneTime: countOf('one_time')
		}
	};
}

export interface PriceRow {
	planId: number;
	planName: string;
	/** The plan's name on screen, in plain words. */
	shortName: string;
	kind: string;
	/** null: the plan has no price in this year. */
	priceCents: number | null;
	valueCents: number | null;
	valueAccount: string | null;
	contributionAccount: string | null;
}

export interface GroupRateRow {
	tierMin: number;
	tierMax: number | null;
	printCents: number | null;
	pdfCents: number | null;
	bothCents: number | null;
}

export interface PriceList {
	year: number;
	prices: PriceRow[];
	groupRates: GroupRateRow[];
}

/** The prices in use on December 31 of the year, which is the newest list of that year. */
export async function loadPriceList(sql: Sql, year: number): Promise<PriceList> {
	const day = `${year}-12-31`;
	const [prices, rates] = await Promise.all([
		sql.select<PriceRow>(
			`SELECT plans.id AS planId, plans.name AS planName, plans.short_name AS shortName,
			        plans.kind, plan_prices.price_cents AS priceCents,
			        plan_prices.value_cents AS valueCents, plan_prices.value_account AS valueAccount,
			        plan_prices.contribution_account AS contributionAccount
			 FROM plans LEFT JOIN plan_prices ON plan_prices.plan_id = plans.id
			   AND plan_prices.valid_from <= ? AND (plan_prices.valid_to IS NULL OR plan_prices.valid_to >= ?)
			 WHERE plans.active = 1 ORDER BY plans.id`,
			[day, day]
		),
		sql.select<GroupRateRow>(
			`SELECT tier_min AS tierMin, tier_max AS tierMax,
			        MAX(CASE WHEN format = 'print' THEN price_cents END) AS printCents,
			        MAX(CASE WHEN format = 'pdf' THEN price_cents END) AS pdfCents,
			        MAX(CASE WHEN format = 'both' THEN price_cents END) AS bothCents
			 FROM group_rates WHERE valid_from <= ? AND (valid_to IS NULL OR valid_to >= ?)
			 GROUP BY tier_min, tier_max ORDER BY tier_min`,
			[day, day]
		)
	]);
	return { year, prices, groupRates: rates };
}

/** Saves the name a plan has on screen. PayPal's name of the plan is never changed here. */
export async function savePlanShortName(
	sql: Sql,
	planId: number,
	shortName: string
): Promise<void> {
	const name = shortName.trim();
	if (name === '') throw new Error('The short name cannot be empty.');
	await sql.transaction([
		{
			sql: "UPDATE plans SET short_name = ?, updated_at = datetime('now') WHERE id = ?",
			params: [name, planId]
		}
	]);
}
