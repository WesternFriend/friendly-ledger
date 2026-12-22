// What the Year-end letters and Letter preview screens read, and "Mark as sent", which stores
// a copy of each letter (docs/screens/letters.md and letter-preview.md, decision D76). The
// rules are in src/lib/domain/letter.ts. A sent letter is read only from its stored copy.

import {
	buildLetter,
	summarizeLetter,
	type LetterDocument,
	type LetterDonor,
	type LetterSnapshot,
	type LetterSummary,
	type LetterTemplates,
	type YearPayment
} from '../domain/letter.ts';
import type { Recipient } from '../domain/recipients.ts';
import { placeholders, type Sql, type Statement } from './sql.ts';

interface DonorRow {
	id: number;
	display_name: string;
	greeting: string | null;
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
	totalCents: number;
	version: 1 | 2;
	hasAddress: boolean;
	/** The day the letter was marked as sent (YYYY-MM-DD), or null for a draft. */
	sentAt: string | null;
}

export interface MissingDescription {
	/** The payment's ID. */
	id: number;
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
	/**
	 * Donors still marked "Possible match" (same name, other email) where either donor gets a
	 * letter: the same rule as Home's "Needs your attention".
	 */
	possibleMatches: { donorId: number; name: string }[];
	/** Donors who get a letter and have no address. */
	noAddress: number;
}

export interface LettersView {
	year: number;
	/** Every tax year that holds payments, newest first. */
	years: number[];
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
export async function loadYearPayments(
	sql: Sql,
	year: number
): Promise<Map<number, YearPayment[]>> {
	const rows = await sql.select<LineRow>(
		`SELECT payments.id AS payment_id,
		        COALESCE(donors.merged_into_id, donors.id) AS donor_id,
		        payments.date_local, payments.gross_cents, payments.refund_of_payment_id,
		        COALESCE(chosen.letter_description, linked.letter_description,
		          suggested.letter_description) AS description,
		        accounts.letter_role, allocations.amount_cents
		 FROM payments
		 JOIN donors ON donors.id = payments.donor_id
		 LEFT JOIN payments AS original ON original.id = payments.refund_of_payment_id
		 LEFT JOIN subscriptions
		   ON subscriptions.subscription_id = COALESCE(original.reference_txn_id, payments.reference_txn_id)
		 LEFT JOIN plans AS chosen ON chosen.id = COALESCE(original.plan_id, payments.plan_id)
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
		`SELECT id, display_name, greeting, address_line1, address_line2, city, state,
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

interface SentLetter {
	sentAt: string;
	snapshot: LetterSnapshot;
}

/** The sent letters of a tax year by donor, from their stored copies. */
async function loadSentLetters(sql: Sql, year: number): Promise<Map<number, SentLetter>> {
	const rows = await sql.select<{ donor_id: number; sent_at: string | null; snapshot: string }>(
		`SELECT donor_id, sent_at, snapshot FROM letters
		 WHERE tax_year = ? AND status = 'sent' AND json_valid(snapshot) ORDER BY id`,
		[year]
	);
	return new Map(
		rows.map((row) => [
			row.donor_id,
			{
				sentAt: (row.sent_at ?? '').slice(0, 10),
				snapshot: JSON.parse(row.snapshot) as LetterSnapshot
			}
		])
	);
}

interface YearLetters {
	/** The confirmed payments of the year by donor. */
	payments: Map<number, YearPayment[]>;
	summaries: Map<number, LetterSummary>;
	sent: Map<number, SentLetter>;
	donors: Map<number, DonorRow>;
	/** Donors who get a letter, sorted by name. A sent letter comes from its stored copy. */
	letters: LetterRow[];
}

async function loadYearLetters(sql: Sql, year: number): Promise<YearLetters> {
	const [payments, sent] = await Promise.all([
		loadYearPayments(sql, year),
		loadSentLetters(sql, year)
	]);
	const summaries = new Map<number, LetterSummary>();
	for (const [donorId, list] of payments) summaries.set(donorId, summarizeLetter(list));
	const donors = await loadDonors(sql, [...summaries.keys()]);
	const letters: LetterRow[] = [];
	for (const [donorId, { sentAt, snapshot }] of sent) {
		letters.push({
			donorId,
			name: snapshot.name,
			totalCents: snapshot.summary.totalCents,
			version: snapshot.summary.version,
			hasAddress: snapshot.letter.address !== null,
			sentAt
		});
	}
	for (const [donorId, summary] of summaries) {
		const donor = donors.get(donorId);
		if (!summary.getsLetter || donor === undefined || sent.has(donorId)) continue;
		letters.push({
			donorId,
			name: donor.display_name,
			totalCents: summary.totalCents,
			version: summary.version,
			hasAddress: hasAddress(donor),
			sentAt: null
		});
	}
	letters.sort((a, b) => byName(a, b) || a.donorId - b.donorId);
	return { payments, summaries, sent, donors, letters };
}

/** True while an item that blocks printing is open (letters.md, "Before you send"). */
export function printingBlocked(checklist: LettersChecklist): boolean {
	return checklist.toCategorize > 0 || checklist.missingDescriptions.length > 0;
}

async function loadPossibleMatches(
	sql: Sql,
	letterDonors: ReadonlySet<number>
): Promise<{ donorId: number; name: string }[]> {
	const rows = await sql.select<{ id: number; name: string; match_id: number }>(
		`SELECT id, display_name AS name, possible_match_donor_id AS match_id FROM donors
		 WHERE possible_match_donor_id IS NOT NULL AND merged_into_id IS NULL`
	);
	return rows
		.filter((row) => letterDonors.has(row.id) || letterDonors.has(row.match_id))
		.map((row) => ({ donorId: row.id, name: row.name }))
		.sort((a, b) => byName(a, b) || a.donorId - b.donorId);
}

async function loadYear(
	sql: Sql,
	year: number
): Promise<YearLetters & { checklist: LettersChecklist }> {
	const [yearLetters, todo] = await Promise.all([
		loadYearLetters(sql, year),
		sql.select<{ n: number }>(
			// The same year rule as the totals: a refund counts in its payment's year (D68).
			`SELECT COUNT(*) AS n FROM payments
			 LEFT JOIN payments AS original ON original.id = payments.refund_of_payment_id
			 WHERE COALESCE(original.tax_year, payments.tax_year) = ?
			   AND payments.status IN ('suggested', 'needs_decision')`,
			[year]
		)
	]);
	const { letters, summaries, donors } = yearLetters;
	const letterDonors = new Set(letters.map((letter) => letter.donorId));

	const missingDescriptions: MissingDescription[] = [];
	for (const [donorId, summary] of summaries) {
		const name = donors.get(donorId)?.display_name ?? '';
		// A sent letter is not printed again, so its payments no longer block printing.
		if (!summary.getsLetter || yearLetters.sent.has(donorId)) continue;
		for (const payment of summary.missingDescriptions) {
			missingDescriptions.push({
				id: payment.id,
				donorId,
				name,
				dateLocal: payment.dateLocal,
				paidCents: payment.paidCents
			});
		}
	}
	missingDescriptions.sort((a, b) => byName(a, b) || a.dateLocal.localeCompare(b.dateLocal));

	return {
		...yearLetters,
		checklist: {
			toCategorize: todo[0]?.n ?? 0,
			missingDescriptions,
			possibleMatches: await loadPossibleMatches(sql, letterDonors),
			noAddress: letters.filter((letter) => !letter.hasAddress).length
		}
	};
}

/** Everything the Year-end letters screen shows for one tax year. */
export async function loadLetters(sql: Sql, year: number): Promise<LettersView> {
	const [years, { letters, checklist }] = await Promise.all([
		listTaxYears(sql),
		loadYear(sql, year)
	]);
	return {
		year,
		years,
		letters,
		totalCents: letters.reduce((sum, letter) => sum + letter.totalCents, 0),
		checklist
	};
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
	summary: LetterSummary;
	/** null when the donor gets no letter for the year. */
	letter: LetterDocument | null;
	/** The day the letter was marked as sent, or null. A sent letter is its stored copy. */
	sentAt: string | null;
	/** True when the PDF of a letter that is not sent must wait for the checklist. */
	blocked: boolean;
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
	const [{ letters, summaries, donors, sent, checklist }, templates] = await Promise.all([
		loadYear(sql, year),
		loadTemplates(sql)
	]);
	const donor = donors.get(donorId) ?? (await loadDonors(sql, [donorId])).get(donorId);
	if (donor === undefined) return null;
	const around = neighbours(letters, donorId);
	const stored = sent.get(donorId);
	if (stored !== undefined) {
		const { snapshot } = stored;
		return {
			year,
			donorId,
			name: snapshot.name,
			summary: snapshot.summary,
			letter: snapshot.letter,
			sentAt: stored.sentAt,
			blocked: false,
			...around
		};
	}
	const summary = summaries.get(donorId) ?? summarizeLetter([]);
	const letter = summary.getsLetter
		? buildLetter({ templates, donor: letterDonor(donor), year, today, summary })
		: null;
	return {
		year,
		donorId,
		name: donor.display_name,
		summary,
		letter,
		sentAt: null,
		blocked: printingBlocked(checklist) || (letter?.incomplete ?? false),
		...around
	};
}

/** The donors before and after this one in the letter list. */
function neighbours(
	letters: readonly LetterRow[],
	donorId: number
): { previousDonorId: number | null; nextDonorId: number | null } {
	const index = letters.findIndex((letter) => letter.donorId === donorId);
	return {
		previousDonorId: index > 0 ? (letters[index - 1]?.donorId ?? null) : null,
		nextDonorId: index === -1 ? null : (letters[index + 1]?.donorId ?? null)
	};
}

function letterDonor(donor: DonorRow): LetterDonor {
	return {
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
}

/** A letter not sent yet, with what its stored copy would hold. */
interface DraftLetter {
	donorId: number;
	snapshot: LetterSnapshot;
}

/**
 * The letters of the year that are not sent yet, in the order of the list, built for `today`.
 * Refused while an item that blocks printing is open.
 */
async function draftLetters(sql: Sql, year: number, today: string): Promise<DraftLetter[]> {
	const [{ letters, summaries, donors, payments, checklist }, templates] = await Promise.all([
		loadYear(sql, year),
		loadTemplates(sql)
	]);
	if (printingBlocked(checklist)) {
		throw new Error('Printing waits until the items marked To do are done.');
	}
	const drafts: DraftLetter[] = [];
	for (const row of letters) {
		const donor = donors.get(row.donorId);
		const summary = summaries.get(row.donorId);
		if (row.sentAt !== null || donor === undefined || summary === undefined) continue;
		drafts.push({
			donorId: row.donorId,
			snapshot: {
				name: donor.display_name,
				summary,
				letter: buildLetter({ templates, donor: letterDonor(donor), year, today, summary }),
				paymentIds: (payments.get(row.donorId) ?? []).map((payment) => payment.id)
			}
		});
	}
	return drafts;
}

/** The letters for the PDF for printing: every letter not sent yet, in the order of the list. */
export async function lettersToPrint(
	sql: Sql,
	year: number,
	today: string
): Promise<{ name: string; letter: LetterDocument }[]> {
	const drafts = await draftLetters(sql, year, today);
	return drafts.map(({ snapshot }) => ({ name: snapshot.name, letter: snapshot.letter }));
}

/**
 * "Mark as sent": stores a copy of every letter of the year that is not sent yet, dated
 * `today`, and locks it (D76). Returns how many letters were marked. A donor whose letter is
 * already sent is never given a second one.
 */
export async function markLettersSent(sql: Sql, year: number, today: string): Promise<number> {
	const drafts = await draftLetters(sql, year, today);
	const statements: Statement[] = drafts.map(({ donorId, snapshot }) => ({
		sql: `INSERT INTO letters (donor_id, tax_year, version, status, sent_at, method, snapshot)
		      SELECT ?, ?, ?, 'sent', ?, 'paper', ?
		      WHERE NOT EXISTS (SELECT 1 FROM letters
		                        WHERE donor_id = ? AND tax_year = ? AND status = 'sent')`,
		params: [
			donorId,
			year,
			snapshot.summary.version,
			today,
			JSON.stringify(snapshot),
			donorId,
			year
		]
	}));
	if (statements.length > 0) await sql.transaction(statements);
	return statements.length;
}

/** The recipient list: every donor who gets a letter, sent or not, in the order of the list. */
export async function loadRecipients(sql: Sql, year: number): Promise<Recipient[]> {
	const { letters } = await loadYearLetters(sql, year);
	const rows = await sql.select<{ donor_id: number; email: string }>(
		`SELECT COALESCE(donors.merged_into_id, donors.id) AS donor_id, donor_emails.email
		 FROM donor_emails JOIN donors ON donors.id = donor_emails.donor_id
		 ORDER BY donor_emails.id`
	);
	const emails = new Map<number, string[]>();
	for (const row of rows)
		emails.set(row.donor_id, [...(emails.get(row.donor_id) ?? []), row.email]);
	return letters.map((letter) => ({
		name: letter.name,
		emails: emails.get(letter.donorId) ?? [],
		totalCents: letter.totalCents,
		version: letter.version
	}));
}
