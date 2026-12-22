// What the Settings and Price list screens show and save. The values start as the seed data
// (docs/SPEC.md section 10). After a change of a price, an account or a keyword, the app
// suggests again for the payments that are not confirmed (docs/decisions/D50.md).

import { toCents } from '#lib/domain/money.ts';
import { unprintable } from '#lib/domain/pdf.ts';
import {
	changeSplit,
	dayBefore,
	parseDay,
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
	accounts: AccountRow[];
	classes: { code: string; name: string }[];
	paypalTypes: { description: string; role: string; confirmed: boolean }[];
	subscriptionLinks: SubscriptionLink[];
	planCounts: { subscription: number; recurringDonation: number };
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
		accounts,
		classes,
		paypalTypes: types.map((row) => ({ ...row, confirmed: row.confirmed === 1 })),
		subscriptionLinks: links,
		planCounts: {
			subscription: countOf('subscription'),
			recurringDonation: countOf('recurring_donation')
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
	/** The day the price shown started. null: the plan has no price on the date. */
	validFrom: string | null;
	/** null: the plan has no price on the date. */
	priceCents: number | null;
	valueCents: number | null;
	valueAccount: string | null;
	contributionAccount: string | null;
}

export interface PriceList {
	/** The day the prices are in use, and the day a change starts (docs/decisions/D73.md). */
	date: string;
	prices: PriceRow[];
}

/** The prices in use on a day, YYYY-MM-DD. */
export async function loadPriceList(sql: Sql, day: string): Promise<PriceList> {
	const prices = await sql.select<PriceRow>(
		`SELECT plans.id AS planId, plans.name AS planName, plans.short_name AS shortName,
			        plans.letter_description AS letterDescription,
			        plans.kind, plan_prices.valid_from AS validFrom, plan_prices.price_cents AS priceCents,
			        plan_prices.value_cents AS valueCents, plan_prices.value_account AS valueAccount,
			        plan_prices.contribution_account AS contributionAccount
			 FROM plans LEFT JOIN plan_prices ON plan_prices.plan_id = plans.id
			   AND plan_prices.valid_from <= ? AND (plan_prices.valid_to IS NULL OR plan_prices.valid_to >= ?)
			 WHERE plans.active = 1 ORDER BY plans.id`,
		[day, day]
	);
	return { date: day, prices };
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
	letter_signer_title: 'The signer title',
	letter_closing_paragraph: 'The closing paragraph'
} as const;

export type TextSetting = keyof typeof TEXT_SETTINGS;

const EIN_PATTERN = /^\d{2}-\d{7}$/;

/** Saves a text of the organization or the letters. */
export async function saveTextSetting(sql: Sql, key: TextSetting, input: string): Promise<void> {
	const value = input.trim().replaceAll('\t', ' ');
	if (value === '') throw new Refused(`${TEXT_SETTINGS[key]} cannot be empty.`);
	if (key === 'org_ein' && !EIN_PATTERN.test(value)) {
		throw new Refused('The EIN has two digits, a hyphen and seven digits, for example 12-3456789.');
	}
	// The letter PDF cannot print every character (D76). A line break starts a new paragraph.
	const characters = unprintable(value.replaceAll(/[\r\n]/g, ' '));
	if (characters.length > 0) {
		throw new Refused(
			`${TEXT_SETTINGS[key]} has a character the letter PDF cannot print: "${characters.join('", "')}".`
		);
	}
	await sql.transaction([setSetting(key, value)]);
}

interface StoredPrice {
	id: number;
	valid_from: string;
	valid_to: string | null;
	price_cents: number;
	value_cents: number;
	value_account: string | null;
	contribution_account: string | null;
}

/** The price row of a plan in use on a day, if there is one. */
async function storedPrice(sql: Sql, planId: number, day: string): Promise<StoredPrice | null> {
	const rows = await sql.select<StoredPrice>(
		`SELECT id, valid_from, valid_to, price_cents, value_cents, value_account, contribution_account FROM plan_prices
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
	day: string,
	input: string
): Promise<void> {
	const text = input.trim();
	const price = await storedPrice(sql, planId, day);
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

/** The day a plan's next price starts, after a day, if it has one. */
async function nextStart(sql: Sql, planId: number, day: string): Promise<string | null> {
	const rows = await sql.select<{ valid_from: string }>(
		`SELECT valid_from FROM plan_prices WHERE plan_id = ? AND valid_from > ?
		 ORDER BY valid_from LIMIT 1`,
		[planId, day]
	);
	return rows[0]?.valid_from ?? null;
}

/**
 * Changes one part of a plan's price from a day on: the price, the value or the contribution
 * (docs/examples.md section I). An older price is never overwritten (docs/decisions/D73.md):
 * the row in use ends the day before, and a new row starts on the day and lasts until the
 * plan's next change. On the day the row in use started, that row is corrected in place.
 * Returns the message for the editor, with the new value and contribution.
 */
export async function savePlanPrice(
	sql: Sql,
	planId: number,
	day: string,
	{ part, input }: PriceChange
): Promise<string> {
	if (parseDay(day) === null) throw new Refused('Choose a day for the change.');
	const cents = amountOf(input, PART_NAMES[part]);
	const row = await storedPrice(sql, planId, day);
	const before = row ? { priceCents: row.price_cents, valueCents: row.value_cents } : null;
	const change = changeSplit(before, part, cents);
	if (!change.ok) throw new Refused(change.message);
	// The same amounts typed again, for example "90" for $90.00: nothing to save, and no new row.
	const same =
		before?.priceCents === change.split.priceCents && before.valueCents === change.split.valueCents;
	if (same) return savedText(before, change.split, part);
	if (statesValue(change.split) && (await letterDescriptionOf(sql, planId)) === '') {
		throw new Refused(DESCRIPTION_NEEDED);
	}
	const accounts = await splitAccounts(sql, row, change.split);
	const params = [change.split.priceCents, change.split.valueCents, ...accounts];
	const insert = (validTo: string | null): Statement => ({
		sql: `INSERT INTO plan_prices (price_cents, value_cents, value_account,
		        contribution_account, plan_id, valid_from, valid_to) VALUES (?, ?, ?, ?, ?, ?, ?)`,
		params: [...params, planId, day, validTo]
	});
	let statements: Statement[];
	if (row?.valid_from === day) {
		statements = [
			{
				sql: `UPDATE plan_prices SET price_cents = ?, value_cents = ?, value_account = ?,
				        contribution_account = ?, updated_at = datetime('now') WHERE id = ?`,
				params: [...params, row.id]
			}
		];
	} else if (row) {
		statements = [
			{
				sql: `UPDATE plan_prices SET valid_to = ?, updated_at = datetime('now') WHERE id = ?`,
				params: [dayBefore(day), row.id]
			},
			insert(row.valid_to)
		];
	} else {
		const next = await nextStart(sql, planId, day);
		statements = [insert(next === null ? null : dayBefore(next))];
	}
	await sql.transaction(statements);
	await suggestAgain(sql);
	return savedText(before, change.split, part);
}

export interface AccountChange {
	name: string;
	defaultClass: string | null;
}

/**
 * Changes the name and the default class of an account. Never its code, and never its letter
 * role: a new role would change every letter of the year (docs/decisions/D51.md).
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
