// What the Settings and Price list screens show and save. The values start as the seed data
// (docs/SPEC.md section 10). After a change of a price, an account or a keyword, the app
// suggests again for the payments that are not confirmed (docs/decisions.md, D50).

import { toCents } from '#lib/domain/money.ts';
import {
	changeSplit,
	savedText,
	statesValue,
	type PricePart,
	type PriceSplit
} from '#lib/domain/prices.ts';
import { resuggestOpenPayments } from './categorize.ts';
import type { Sql, Statement } from './sql.ts';

/** A change the app refuses. The message is written for the editor and is shown as it is. */
export class Refused extends Error {}

/** The value was saved, but suggesting again for the open payments failed. */
export class SavedNotApplied extends Error {}

const SAVED_NOT_APPLIED =
	'The change was saved, but the payments you have not confirmed could not be updated. Close the app, open it again and save this value once more.';

async function suggestAgain(sql: Sql): Promise<void> {
	try {
		await resuggestOpenPayments(sql);
	} catch {
		throw new SavedNotApplied(SAVED_NOT_APPLIED);
	}
}

function setSetting(key: string, value: string): Statement {
	return {
		sql: `INSERT INTO settings (key, value) VALUES (?, ?)
		      ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
		params: [key, value]
	};
}

const PART_NAMES: Record<PricePart, string> = {
	price: 'The price',
	value: 'The value',
	contribution: 'The contribution'
};

/** A money field of a form, as cents. Refuses text that is not an amount, and amounts below zero. */
function amountOf(input: string, name: string): number {
	let cents: number;
	try {
		cents = toCents(input);
	} catch {
		throw new Refused(`${name} must be an amount, for example 45.00.`);
	}
	if (cents < 0) throw new Refused(`${name} cannot be below zero.`);
	return cents;
}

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
	/** Completes "you received ..." on a letter. null: not written yet. */
	letterDescription: string | null;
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
			        plans.letter_description AS letterDescription,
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
	if (name === '') throw new Refused('The short name cannot be empty.');
	await sql.transaction([
		{
			sql: "UPDATE plans SET short_name = ?, updated_at = datetime('now') WHERE id = ?",
			params: [name, planId]
		}
	]);
}

const TEXT_SETTINGS = {
	org_legal_name: 'The legal name',
	org_publication_name: 'The publication name',
	org_ein: 'The EIN',
	letter_signer_name: 'The signer',
	letter_signer_title: 'The signer title'
} as const;

export type TextSetting = keyof typeof TEXT_SETTINGS;

const EIN_PATTERN = /^\d{2}-\d{7}$/;

/** Saves one line of text of the organization or the letters. */
export async function saveTextSetting(sql: Sql, key: TextSetting, input: string): Promise<void> {
	const value = input.trim();
	if (value === '') throw new Refused(`${TEXT_SETTINGS[key]} cannot be empty.`);
	if (key === 'org_ein' && !EIN_PATTERN.test(value)) {
		throw new Refused('The EIN has two digits, a hyphen and seven digits, for example 12-3456789.');
	}
	await sql.transaction([setSetting(key, value)]);
}

/**
 * Saves the amount a donor's yearly contribution total must be more than to get a letter.
 * "0" means every donor with a contribution (docs/decisions.md, D54).
 */
export async function saveLetterMinimum(sql: Sql, input: string): Promise<void> {
	const cents = amountOf(input, 'The total');
	await sql.transaction([setSetting('letter_min_contribution_cents', String(cents))]);
}

export async function saveLetterListPayments(sql: Sql, listed: boolean): Promise<void> {
	await sql.transaction([setSetting('letter_list_payments', listed ? 'true' : 'false')]);
}

/**
 * Saves the words that make the app ask "Is this an organization?". Spaces around a word and
 * a word that is already in the list (capitals ignored) are dropped.
 */
export async function saveOrganizationKeywords(sql: Sql, words: readonly string[]): Promise<void> {
	const kept: string[] = [];
	for (const word of words.map((entry) => entry.trim())) {
		const known = kept.some((entry) => entry.toLowerCase() === word.toLowerCase());
		if (word !== '' && !known) kept.push(word);
	}
	await sql.transaction([setSetting('organization_keywords', JSON.stringify(kept))]);
	await suggestAgain(sql);
}

interface StoredPrice {
	id: number;
	price_cents: number;
	value_cents: number;
	value_account: string | null;
	contribution_account: string | null;
}

/** The price row of a plan in use on December 31 of the year, if there is one. */
async function storedPrice(sql: Sql, planId: number, year: number): Promise<StoredPrice | null> {
	const day = `${year}-12-31`;
	const rows = await sql.select<StoredPrice>(
		`SELECT id, price_cents, value_cents, value_account, contribution_account FROM plan_prices
		 WHERE plan_id = ? AND valid_from <= ? AND (valid_to IS NULL OR valid_to >= ?)
		 ORDER BY valid_from DESC LIMIT 1`,
		[planId, day, day]
	);
	return rows[0] ?? null;
}

/** The accounts a part usually goes to: the first value account, and the contribution setting. */
async function usualAccounts(
	sql: Sql
): Promise<{ value: string | null; contribution: string | null }> {
	const [settings, valueAccounts] = await Promise.all([
		sql.select<{ value: string }>("SELECT value FROM settings WHERE key = 'contribution_account'"),
		sql.select<{ code: string }>(
			`SELECT code FROM accounts WHERE active = 1 AND kind = 'income' AND letter_role = 'value'
			 ORDER BY code LIMIT 1`
		)
	]);
	return { value: valueAccounts[0]?.code ?? null, contribution: settings[0]?.value ?? null };
}

/**
 * The accounts of a split. A part that is new for the plan takes the account that part
 * usually goes to. Refuses a part that has no account to go to.
 */
async function splitAccounts(
	sql: Sql,
	row: StoredPrice | null,
	split: PriceSplit
): Promise<[string | null, string | null]> {
	const usual = await usualAccounts(sql);
	// A part of $0.00 gets no account. Two plans with the same price and the same parts then
	// stay the same for the suggestions, which compare the accounts too.
	const hasValue = split.valueCents > 0;
	const hasContribution = split.valueCents < split.priceCents;
	const valueAccount = row?.value_account ?? (hasValue ? usual.value : null);
	const contributionAccount =
		row?.contribution_account ?? (hasContribution ? usual.contribution : null);
	if (hasValue && valueAccount === null) {
		throw new Refused('No account holds the value of a subscription. Set one up first.');
	}
	if (hasContribution && contributionAccount === null) {
		throw new Refused('No account is set for contributions. Choose one in Settings first.');
	}
	return [valueAccount, contributionAccount];
}

/**
 * A plan whose letter states a value needs words for "you received ..." (decision D53): a
 * plan with both a value and a contribution.
 */
export const DESCRIPTION_NEEDED = 'Add what the subscriber receives, for the letter.';
export const DESCRIPTION_IN_USE = 'The letter needs these words while the plan states a value.';

async function letterDescriptionOf(sql: Sql, planId: number): Promise<string> {
	const rows = await sql.select<{ letter_description: string | null }>(
		'SELECT letter_description FROM plans WHERE id = ?',
		[planId]
	);
	return (rows[0]?.letter_description ?? '').trim();
}

/**
 * Saves what the subscriber receives, in the words of the letter: "a one-year print
 * subscription to Western Friend". It cannot be emptied while the plan states a value.
 */
export async function savePlanLetterDescription(
	sql: Sql,
	planId: number,
	year: number,
	input: string
): Promise<void> {
	const text = input.trim();
	const price = await storedPrice(sql, planId, year);
	const stated =
		price !== null && statesValue({ priceCents: price.price_cents, valueCents: price.value_cents });
	if (text === '' && stated) throw new Refused(DESCRIPTION_IN_USE);
	await sql.transaction([
		{
			sql: "UPDATE plans SET letter_description = ?, updated_at = datetime('now') WHERE id = ?",
			params: [text === '' ? null : text, planId]
		}
	]);
}

/** One part of a price as the editor typed it. */
export interface PriceChange {
	part: PricePart;
	input: string;
}

/**
 * Changes one part of a plan's price in the price list of the year: the price, the value or
 * the contribution (docs/examples.md section I). The row in use on December 31 is changed in
 * place (docs/decisions.md, D49). A plan with no price that year gets its first one, from
 * January 1. Returns the message for the editor, with the new value and contribution.
 */
export async function savePlanPrice(
	sql: Sql,
	planId: number,
	year: number,
	{ part, input }: PriceChange
): Promise<string> {
	const cents = amountOf(input, PART_NAMES[part]);
	const row = await storedPrice(sql, planId, year);
	const before = row ? { priceCents: row.price_cents, valueCents: row.value_cents } : null;
	const change = changeSplit(before, part, cents);
	if (!change.ok) throw new Refused(change.message);
	if (statesValue(change.split) && (await letterDescriptionOf(sql, planId)) === '') {
		throw new Refused(DESCRIPTION_NEEDED);
	}
	const accounts = await splitAccounts(sql, row, change.split);
	const params = [change.split.priceCents, change.split.valueCents, ...accounts];
	await sql.transaction([
		row
			? {
					sql: `UPDATE plan_prices SET price_cents = ?, value_cents = ?, value_account = ?,
					        contribution_account = ?, updated_at = datetime('now') WHERE id = ?`,
					params: [...params, row.id]
				}
			: {
					sql: `INSERT INTO plan_prices (price_cents, value_cents, value_account,
					        contribution_account, plan_id, valid_from) VALUES (?, ?, ?, ?, ?, ?)`,
					params: [...params, planId, `${year}-01-01`]
				}
	]);
	await suggestAgain(sql);
	return savedText(before, change.split, part);
}

export interface AccountChange {
	name: string;
	defaultClass: string | null;
}

/**
 * Changes the name and the default class of an account. Never its code, and never its letter
 * role: a new role would change every letter of the year (docs/decisions.md, D51).
 */
export async function saveAccount(sql: Sql, code: string, change: AccountChange): Promise<void> {
	const name = change.name.trim();
	if (name === '') throw new Refused('The name of an account cannot be empty.');
	if (change.defaultClass !== null) {
		const classes = await sql.select<{ code: string }>(
			'SELECT code FROM classes WHERE code = ? AND active = 1',
			[change.defaultClass]
		);
		if (classes.length === 0) throw new Refused('Choose a class from the list.');
	}
	await sql.transaction([
		{
			sql: `UPDATE accounts SET name = ?, default_class = ?, updated_at = datetime('now')
			      WHERE code = ?`,
			params: [name, change.defaultClass, code]
		}
	]);
	await suggestAgain(sql);
}

// Fees go to an expense account. A suggested contribution goes to an account that is on
// letters as a contribution, so a choice here cannot take contributions off the letters.
const ACCOUNT_SETTINGS = {
	paypal_fee_account: "kind = 'expense'",
	contribution_account: "kind = 'income' AND letter_role LIKE 'contribution%'",
	organization_account: "kind = 'income' AND letter_role LIKE 'contribution%'"
} as const;

export type AccountSetting = keyof typeof ACCOUNT_SETTINGS;

/** Saves which account PayPal fees or a suggested contribution go to. */
export async function saveAccountSetting(
	sql: Sql,
	key: AccountSetting,
	code: string
): Promise<void> {
	const accounts = await sql.select<{ code: string }>(
		`SELECT code FROM accounts WHERE code = ? AND active = 1 AND ${ACCOUNT_SETTINGS[key]}`,
		[code]
	);
	if (accounts.length === 0) throw new Refused('Choose an account from the list.');
	await sql.transaction([setSetting(key, code)]);
	if (key !== 'paypal_fee_account') await suggestAgain(sql);
}
