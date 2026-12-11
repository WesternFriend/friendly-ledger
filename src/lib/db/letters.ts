// What the Year-end letters and Letter preview screens read (docs/screens/letters.md and
// letter-preview.md). The rules are in src/lib/domain/letter.ts. Nothing here writes a letter:
// storing letters, PDFs and "Mark as sent" come with issue #26.

import {
	buildLetter,
	DEFAULT_LETTER_RULES,
	summarizeLetter,
	type LetterDocument,
	type LetterDonor,
	type LetterRules,
	type LetterSummary,
	type LetterTemplates,
	type YearPayment
} from '../domain/letter.ts';
import { placeholders, type Sql } from './sql.ts';

/** The setting that records when the editor checked a year's price list. */
export function pricesCheckedKey(year: number): string {
	return `letter_prices_checked_${year}`;
}

interface DonorRow {
	id: number;
	display_name: string;
	greeting: string | null;
	type: string;
	address_line1: string | null;
	address_line2: string | null;
	city: string | null;
	state: string | null;
	postal_code: string | null;
	country: string | null;
}

export interface LetterRow {
	donorId: number;
	name: string;
	organization: boolean;
	totalCents: number;
	version: 1 | 2;
	hasAddress: boolean;
}

export interface MissingDescription {
	donorId: number;
	name: string;
	dateLocal: string;
	paidCents: number;
}

export interface LettersChecklist {
	/** Payments of the year that are suggested or need a decision. */
	toCategorize: number;
	/** Payments with a value and a contribution whose plan is not known. */
	missingDescriptions: MissingDescription[];
	/** When the editor checked the year's price list, as stored (UTC). null when not checked. */
	pricesCheckedAt: string | null;
	/** True when a price or a plan's letter words changed after the check. */
	pricesChangedAfterCheck: boolean;
	/** Names held by more than one donor, where one of them gets a letter. */
	duplicateNames: { name: string; donors: number }[];
	/** Donors who get a letter and have no address. */
	noAddress: number;
	/** Donors whose contributions the rules leave out (organizations, open question 5). */
	organizationsLeftOut: string[];
}

export interface LettersView {
	year: number;
	/** Every tax year that holds payments, newest first. */
	years: number[];
	minContributionCents: number;
	letters: LetterRow[];
	totalCents: number;
	checklist: LettersChecklist;
}

/** The year shown at the start: last year, or else the latest year that holds payments. */
export function startYear(years: readonly number[], today: string): number {
	const lastYear = Number(today.slice(0, 4)) - 1;
	if (years.includes(lastYear) || years.length === 0) return lastYear;
	return Math.max(...years);
}

export async function listTaxYears(sql: Sql): Promise<number[]> {
	const rows = await sql.select<{ tax_year: number }>(
		'SELECT DISTINCT tax_year FROM payments ORDER BY tax_year DESC'
	);
	return rows.map((row) => row.tax_year);
}

export async function loadLetterRules(sql: Sql): Promise<LetterRules> {
	const rows = await sql.select<{ key: string; value: string }>(
		`SELECT key, value FROM settings WHERE key IN ('letter_min_contribution_cents',
		   'letter_include_organization_contributions', 'letter_include_matching_contributions')`
	);
	const values = new Map(rows.map((row) => [row.key, row.value]));
	const min = Number(values.get('letter_min_contribution_cents'));
	return {
		minContributionCents: Number.isInteger(min) ? min : DEFAULT_LETTER_RULES.minContributionCents,
		includeOrganizationContributions:
			values.get('letter_include_organization_contributions') === 'true',
		includeMatchingContributions: values.get('letter_include_matching_contributions') === 'true'
	};
}

interface LineRow {
	payment_id: number;
	donor_id: number;
	date_local: string;
	gross_cents: number;
	refund_of_payment_id: number | null;
	description: string | null;
	letter_role: string | null;
	amount_cents: number | null;
}

/**
 * The confirmed payments that count for a tax year, by donor. A refund counts in the tax year
 * of the payment it takes back (D28). A merged donor counts as the donor it was merged into.
 * The tax year is the one stored with the payment (D16, D29): it is never worked out again.
 */
async function loadYearPayments(sql: Sql, year: number): Promise<Map<number, YearPayment[]>> {
	const rows = await sql.select<LineRow>(
		`SELECT payments.id AS payment_id,
		        COALESCE(donors.merged_into_id, donors.id) AS donor_id,
		        payments.date_local, payments.gross_cents, payments.refund_of_payment_id,
		        COALESCE(linked.letter_description, suggested.letter_description) AS description,
		        accounts.letter_role, allocations.amount_cents
		 FROM payments
		 JOIN donors ON donors.id = payments.donor_id
		 LEFT JOIN payments AS original ON original.id = payments.refund_of_payment_id
		 LEFT JOIN subscriptions
		   ON subscriptions.subscription_id = COALESCE(original.reference_txn_id, payments.reference_txn_id)
		 LEFT JOIN plans AS linked ON linked.id = subscriptions.plan_id
		 LEFT JOIN plans AS suggested
		   ON suggested.id = COALESCE(original.suggested_plan_id, payments.suggested_plan_id)
		 LEFT JOIN allocations ON allocations.payment_id = payments.id
		 LEFT JOIN accounts ON accounts.code = allocations.account_code
		 WHERE payments.status = 'confirmed'
		   AND COALESCE(original.tax_year, payments.tax_year) = ?
		 ORDER BY payments.id, allocations.sort_order, allocations.id`,
		[year]
	);
	const byPayment = new Map<number, YearPayment & { donorId: number }>();
	for (const row of rows) {
		let payment = byPayment.get(row.payment_id);
		if (payment === undefined) {
			payment = {
				id: row.payment_id,
				donorId: row.donor_id,
				dateLocal: row.date_local,
				grossCents: row.gross_cents,
				refundOfId: row.refund_of_payment_id,
				lines: [],
				description: row.description
			};
			byPayment.set(row.payment_id, payment);
		}
		if (row.letter_role !== null && row.amount_cents !== null) {
			(payment.lines as { letterRole: string; amountCents: number }[]).push({
				letterRole: row.letter_role,
				amountCents: row.amount_cents
			});
		}
	}
	const byDonor = new Map<number, YearPayment[]>();
	for (const { donorId: donor, ...payment } of byPayment.values()) {
		const list = byDonor.get(donor) ?? [];
		list.push(payment);
		byDonor.set(donor, list);
	}
	return byDonor;
}

async function loadDonors(sql: Sql, ids: readonly number[]): Promise<Map<number, DonorRow>> {
	if (ids.length === 0) return new Map();
	const rows = await sql.select<DonorRow>(
		`SELECT id, display_name, greeting, type, address_line1, address_line2, city, state,
		        postal_code, country
		 FROM donors WHERE id IN (${placeholders(ids.length)})`,
		[...ids]
	);
	return new Map(rows.map((row) => [row.id, row]));
}

function hasAddress(donor: DonorRow): boolean {
	return (donor.address_line1 ?? '').trim() !== '';
}

function byName(a: { name: string }, b: { name: string }): number {
	return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
}

interface YearLetters {
	rules: LetterRules;
	summaries: Map<number, LetterSummary>;
	donors: Map<number, DonorRow>;
	/** Donors who get a letter, sorted by name. */
	letters: LetterRow[];
}

async function loadYearLetters(sql: Sql, year: number): Promise<YearLetters> {
	const [rules, payments] = await Promise.all([loadLetterRules(sql), loadYearPayments(sql, year)]);
	const summaries = new Map<number, LetterSummary>();
	for (const [donorId, list] of payments) summaries.set(donorId, summarizeLetter(list, rules));
	const donors = await loadDonors(sql, [...summaries.keys()]);
	const letters: LetterRow[] = [];
	for (const [donorId, summary] of summaries) {
		const donor = donors.get(donorId);
		if (!summary.getsLetter || donor === undefined) continue;
		letters.push({
			donorId,
			name: donor.display_name,
			organization: donor.type === 'organization',
			totalCents: summary.totalCents,
			version: summary.version,
			hasAddress: hasAddress(donor)
		});
	}
	letters.sort((a, b) => byName(a, b) || a.donorId - b.donorId);
	return { rules, summaries, donors, letters };
}

async function loadPriceCheck(
	sql: Sql,
	year: number
): Promise<{ checkedAt: string | null; changed: boolean }> {
	const [checked] = await sql.select<{ value: string }>(
		'SELECT value FROM settings WHERE key = ?',
		[pricesCheckedKey(year)]
	);
	if (checked === undefined) return { checkedAt: null, changed: false };
	const [changed] = await sql.select<{ n: number }>(
		`SELECT COUNT(*) AS n FROM plan_prices JOIN plans ON plans.id = plan_prices.plan_id
		 WHERE plan_prices.valid_from <= ? AND COALESCE(plan_prices.valid_to, '9999-12-31') >= ?
		   AND (plan_prices.updated_at > ? OR plans.updated_at > ?)`,
		[`${year}-12-31`, `${year}-01-01`, checked.value, checked.value]
	);
	return { checkedAt: checked.value, changed: (changed?.n ?? 0) > 0 };
}

async function loadDuplicateNames(
	sql: Sql,
	letterDonors: ReadonlySet<number>
): Promise<{ name: string; donors: number }[]> {
	const rows = await sql.select<{ name: string; ids: string }>(
		`SELECT MIN(display_name) AS name, group_concat(id) AS ids FROM donors
		 WHERE merged_into_id IS NULL
		 GROUP BY lower(trim(display_name)) HAVING COUNT(*) > 1`
	);
	return rows
		.map((row) => ({ name: row.name, ids: row.ids.split(',').map(Number) }))
		.filter((row) => row.ids.some((id) => letterDonors.has(id)))
		.map((row) => ({ name: row.name, donors: row.ids.length }))
		.sort(byName);
}

/** Everything the Year-end letters screen shows for one tax year. */
export async function loadLetters(sql: Sql, year: number): Promise<LettersView> {
	const [years, yearLetters, todo, prices] = await Promise.all([
		listTaxYears(sql),
		loadYearLetters(sql, year),
		sql.select<{ n: number }>(
			`SELECT COUNT(*) AS n FROM payments
			 WHERE tax_year = ? AND status IN ('suggested', 'needs_decision')`,
			[year]
		),
		loadPriceCheck(sql, year)
	]);
	const { letters, summaries, donors } = yearLetters;
	const letterDonors = new Set(letters.map((letter) => letter.donorId));

	const missingDescriptions: MissingDescription[] = [];
	const organizationsLeftOut: string[] = [];
	for (const [donorId, summary] of summaries) {
		const name = donors.get(donorId)?.display_name ?? '';
		if (summary.leftOutCents > 0) organizationsLeftOut.push(name);
		if (!summary.getsLetter) continue;
		for (const payment of summary.missingDescriptions) {
			missingDescriptions.push({
				donorId,
				name,
				dateLocal: payment.dateLocal,
				paidCents: payment.paidCents
			});
		}
	}
	missingDescriptions.sort((a, b) => byName(a, b) || a.dateLocal.localeCompare(b.dateLocal));
	organizationsLeftOut.sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));

	return {
		year,
		years,
		minContributionCents: yearLetters.rules.minContributionCents,
		letters,
		totalCents: letters.reduce((sum, letter) => sum + letter.totalCents, 0),
		checklist: {
			toCategorize: todo[0]?.n ?? 0,
			missingDescriptions,
			pricesCheckedAt: prices.checkedAt,
			pricesChangedAfterCheck: prices.changed,
			duplicateNames: await loadDuplicateNames(sql, letterDonors),
			noAddress: letters.filter((letter) => !letter.hasAddress).length,
			organizationsLeftOut
		}
	};
}

/** Records that the editor checked the year's price list. */
export async function markPricesChecked(sql: Sql, year: number): Promise<void> {
	await sql.transaction([
		{
			sql: `INSERT INTO settings (key, value) VALUES (?, datetime('now'))
			      ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
			params: [pricesCheckedKey(year)]
		}
	]);
}

const TEMPLATE_KEYS = {
	heading: 'letter_heading',
	v1Opening: 'letter_v1_opening',
	v2Opening: 'letter_v2_opening',
	subscriptionSentence: 'letter_v2_subscription_sentence',
	otherContributionsSentence: 'letter_v2_other_contributions_sentence',
	organizationParagraph: 'letter_organization_paragraph',
	closingParagraph: 'letter_closing_paragraph',
	signOff: 'letter_sign_off',
	signerName: 'letter_signer_name',
	signerTitle: 'letter_signer_title',
	publicationName: 'org_publication_name',
	legalName: 'org_legal_name',
	ein: 'org_ein'
} as const satisfies Record<keyof LetterTemplates, string>;

export async function loadTemplates(sql: Sql): Promise<LetterTemplates> {
	const rows = await sql.select<{ key: string; value: string }>(
		`SELECT key, value FROM settings WHERE key IN (${placeholders(Object.keys(TEMPLATE_KEYS).length)})`,
		Object.values(TEMPLATE_KEYS)
	);
	const values = new Map(rows.map((row) => [row.key, row.value]));
	const entries = Object.entries(TEMPLATE_KEYS).map(([field, key]) => [
		field,
		values.get(key) ?? ''
	]);
	return Object.fromEntries(entries) as LetterTemplates;
}

export interface LetterView {
	year: number;
	donorId: number;
	name: string;
	organization: boolean;
	summary: LetterSummary;
	/** null when the donor gets no letter for the year. */
	letter: LetterDocument | null;
	/** The donors before and after this one in the letter list. */
	previousDonorId: number | null;
	nextDonorId: number | null;
}

/** One donor's letter for one tax year. `today` (YYYY-MM-DD) is the letter's date. */
export async function loadLetter(
	sql: Sql,
	year: number,
	donorId: number,
	today: string
): Promise<LetterView | null> {
	const [{ letters, summaries, donors, rules }, templates] = await Promise.all([
		loadYearLetters(sql, year),
		loadTemplates(sql)
	]);
	const donor = donors.get(donorId) ?? (await loadDonors(sql, [donorId])).get(donorId);
	if (donor === undefined) return null;
	const summary = summaries.get(donorId) ?? summarizeLetter([], rules);
	const letterDonor: LetterDonor = {
		name: donor.display_name,
		greeting: donor.greeting,
		address: hasAddress(donor)
			? {
					line1: donor.address_line1,
					line2: donor.address_line2,
					city: donor.city,
					state: donor.state,
					postalCode: donor.postal_code,
					country: donor.country
				}
			: null
	};
	const index = letters.findIndex((letter) => letter.donorId === donorId);
	return {
		year,
		donorId,
		name: donor.display_name,
		organization: donor.type === 'organization',
		summary,
		letter: summary.getsLetter
			? buildLetter({ templates, donor: letterDonor, year, today, summary })
			: null,
		previousDonorId: index > 0 ? (letters[index - 1]?.donorId ?? null) : null,
		nextDonorId: index === -1 ? null : (letters[index + 1]?.donorId ?? null)
	};
}
