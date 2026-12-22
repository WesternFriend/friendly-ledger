// What the Donors and Donor screens read and save (docs/screens/donors.md and donor-detail.md).
// Contribution totals come from the same code as the letters, so both screens always agree.

import { summarizeLetter } from '../domain/letter.ts';
import { loadYearPayments } from './letters.ts';
import type { Sql } from './sql.ts';

export interface DonorListRow {
	id: number;
	name: string;
	emails: string[];
	noAddress: boolean;
	possibleMatch: boolean;
	/** False for a contact who never paid: only imported, or left by a payment that moved (D87). */
	hasPayments: boolean;
	totalCents: number;
}

interface DonorRow {
	id: number;
	display_name: string;
	subscriber_number: string | null;
	greeting: string | null;
	address_line1: string | null;
	address_line2: string | null;
	city: string | null;
	state: string | null;
	postal_code: string | null;
	country: string | null;
	possible_match_donor_id: number | null;
	merged_into_id: number | null;
}

function isBlank(value: string | null): boolean {
	return (value ?? '').trim() === '';
}

function byName(a: { name: string }, b: { name: string }): number {
	return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
}

async function loadEmails(sql: Sql): Promise<Map<number, string[]>> {
	const rows = await sql.select<{ donor_id: number; email: string }>(
		'SELECT donor_id, email FROM donor_emails ORDER BY id'
	);
	const byDonor = new Map<number, string[]>();
	for (const row of rows) {
		const list = byDonor.get(row.donor_id) ?? [];
		list.push(row.email);
		byDonor.set(row.donor_id, list);
	}
	return byDonor;
}

/** Donors marked "Possible match" and not answered yet: the same rule as Home and Letters. */
async function loadPossibleMatchIds(sql: Sql): Promise<Set<number>> {
	const rows = await sql.select<{ id: number }>(
		`SELECT id FROM donors
		 WHERE possible_match_donor_id IS NOT NULL AND merged_into_id IS NULL`
	);
	return new Set(rows.map((row) => row.id));
}

/** Donors with a payment of any year and status, also through a donor merged into them. */
async function loadPayerIds(sql: Sql): Promise<Set<number>> {
	const rows = await sql.select<{ id: number }>(
		`SELECT DISTINCT COALESCE(donors.merged_into_id, donors.id) AS id
		 FROM payments JOIN donors ON donors.id = payments.donor_id`
	);
	return new Set(rows.map((row) => row.id));
}

/** Contribution totals of a tax year by donor, as the letters count them. */
async function loadTotals(sql: Sql, year: number): Promise<Map<number, number>> {
	const payments = await loadYearPayments(sql, year);
	const totals = new Map<number, number>();
	for (const [donorId, list] of payments) totals.set(donorId, summarizeLetter(list).totalCents);
	return totals;
}

/** Every donor that was not merged into another, sorted by name. */
export async function loadDonorList(sql: Sql, year: number): Promise<DonorListRow[]> {
	const [donors, emails, matches, payers, totals] = await Promise.all([
		sql.select<DonorRow>('SELECT * FROM donors WHERE merged_into_id IS NULL'),
		loadEmails(sql),
		loadPossibleMatchIds(sql),
		loadPayerIds(sql),
		loadTotals(sql, year)
	]);
	return donors
		.map((donor) => ({
			id: donor.id,
			name: donor.display_name,
			emails: emails.get(donor.id) ?? [],
			noAddress: isBlank(donor.address_line1),
			possibleMatch: matches.has(donor.id),
			hasPayments: payers.has(donor.id),
			totalCents: totals.get(donor.id) ?? 0
		}))
		.sort((a, b) => byName(a, b) || a.id - b.id);
}

/** The donors whose name or any email contains the search text, ignoring case. */
export function searchDonors(donors: readonly DonorListRow[], text: string): DonorListRow[] {
	const needle = text.trim().toLowerCase();
	if (needle === '') return [...donors];
	return donors.filter(
		(donor) =>
			donor.name.toLowerCase().includes(needle) ||
			donor.emails.some((email) => email.toLowerCase().includes(needle))
	);
}

export interface DonorFields {
	name: string;
	/** The number of the donor in the editor's contact spreadsheet (D85). */
	subscriberNumber: string;
	greeting: string;
	addressLine1: string;
	addressLine2: string;
	city: string;
	state: string;
	postalCode: string;
	country: string;
}

export interface PaymentLine {
	accountCode: string;
	accountName: string;
	className: string | null;
	amountCents: number;
}

export interface DonorPayment {
	id: number;
	dateLocal: string;
	grossCents: number;
	status: string;
	isRefund: boolean;
	lines: PaymentLine[];
}

export interface DonorLetter {
	taxYear: number;
	version: 1 | 2;
	status: 'draft' | 'ready' | 'sent';
	sentAt: string | null;
}

export interface DonorYear {
	year: number;
	/** Newest first. */
	payments: DonorPayment[];
	/** Only confirmed payments count, as on the letters. */
	totalCents: number;
}

export interface DonorView {
	id: number;
	/** The year Year-end letters starts on: the only year that can show "not sent yet". */
	lettersYear: number;
	fields: DonorFields;
	emails: string[];
	/** The donor this one may be the same person as, while not answered, or null. */
	possibleMatch: { id: number; name: string } | null;
	/** Every tax year with a payment of the donor, newest first. */
	years: DonorYear[];
	/** True when the donor gets a letter for the letters year. */
	getsLetter: boolean;
	/** Stored letters, newest year first. */
	letters: DonorLetter[];
}

interface PaymentRow {
	id: number;
	tax_year: number;
	date_local: string;
	gross_cents: number;
	status: string;
	refund_of_payment_id: number | null;
	account_code: string | null;
	account_name: string | null;
	class_name: string | null;
	amount_cents: number | null;
}

/** Every payment of the donor by tax year, newest first. */
async function loadPayments(sql: Sql, donorId: number): Promise<Map<number, DonorPayment[]>> {
	// The same year rule as the letters: a refund counts in its payment's year (D28).
	const rows = await sql.select<PaymentRow>(
		`SELECT payments.id, COALESCE(original.tax_year, payments.tax_year) AS tax_year,
		        payments.date_local, payments.gross_cents, payments.status,
		        payments.refund_of_payment_id, allocations.account_code,
		        accounts.name AS account_name, classes.name AS class_name, allocations.amount_cents
		 FROM payments
		 JOIN donors ON donors.id = payments.donor_id
		 LEFT JOIN payments AS original ON original.id = payments.refund_of_payment_id
		 LEFT JOIN allocations ON allocations.payment_id = payments.id
		 LEFT JOIN accounts ON accounts.code = allocations.account_code
		 LEFT JOIN classes ON classes.code = allocations.class
		 WHERE COALESCE(donors.merged_into_id, donors.id) = ?
		 ORDER BY 2 DESC, payments.date_local DESC, payments.id DESC,
		          allocations.sort_order, allocations.id`,
		[donorId]
	);
	const payments = new Map<number, DonorPayment>();
	const byYear = new Map<number, DonorPayment[]>();
	for (const row of rows) {
		let payment = payments.get(row.id);
		if (payment === undefined) {
			payment = {
				id: row.id,
				dateLocal: row.date_local,
				grossCents: row.gross_cents,
				status: row.status,
				isRefund: row.refund_of_payment_id !== null,
				lines: []
			};
			payments.set(row.id, payment);
			const list = byYear.get(row.tax_year) ?? [];
			list.push(payment);
			byYear.set(row.tax_year, list);
		}
		if (row.account_code !== null && row.amount_cents !== null) {
			payment.lines.push({
				accountCode: row.account_code,
				accountName: row.account_name ?? '',
				className: row.class_name,
				amountCents: row.amount_cents
			});
		}
	}
	return byYear;
}

function toFields(donor: DonorRow): DonorFields {
	return {
		name: donor.display_name,
		subscriberNumber: donor.subscriber_number ?? '',
		greeting: donor.greeting ?? '',
		addressLine1: donor.address_line1 ?? '',
		addressLine2: donor.address_line2 ?? '',
		city: donor.city ?? '',
		state: donor.state ?? '',
		postalCode: donor.postal_code ?? '',
		country: donor.country ?? ''
	};
}

/**
 * One donor with all of their payments. `lettersYear` is the year Year-end letters starts on.
 * null when the donor is unknown or was merged into another.
 */
export async function loadDonor(
	sql: Sql,
	donorId: number,
	lettersYear: number
): Promise<DonorView | null> {
	const [donor] = await sql.select<DonorRow>('SELECT * FROM donors WHERE id = ?', [donorId]);
	if (donor?.merged_into_id !== null) return null;

	const [emails, matches, byYear, letters] = await Promise.all([
		sql.select<{ email: string }>('SELECT email FROM donor_emails WHERE donor_id = ? ORDER BY id', [
			donorId
		]),
		sql.select<{ id: number; name: string }>(
			`SELECT id, display_name AS name FROM donors WHERE id = ? AND merged_into_id IS NULL`,
			[donor.possible_match_donor_id]
		),
		loadPayments(sql, donorId),
		sql.select<{
			tax_year: number;
			version: 1 | 2;
			status: DonorLetter['status'];
			sent_at: string | null;
		}>(
			`SELECT tax_year, version, status, sent_at FROM letters
			 WHERE donor_id = ? ORDER BY tax_year DESC, id DESC`,
			[donorId]
		)
	]);
	// Totals come from the letters code, one tax year at a time, so both screens agree.
	const yearsShown = [...new Set([...byYear.keys(), lettersYear])];
	const summaries = new Map(
		await Promise.all(
			yearsShown.map(async (year) => {
				const payments = await loadYearPayments(sql, year);
				return [year, summarizeLetter(payments.get(donorId) ?? [])] as const;
			})
		)
	);

	return {
		id: donor.id,
		lettersYear,
		fields: toFields(donor),
		emails: emails.map((row) => row.email),
		possibleMatch: matches[0] ?? null,
		years: [...byYear].map(([year, payments]) => ({
			year,
			payments,
			totalCents: summaries.get(year)?.totalCents ?? 0
		})),
		getsLetter: summaries.get(lettersYear)?.getsLetter ?? false,
		letters: letters.map((row) => ({
			taxYear: row.tax_year,
			version: row.version,
			status: row.status,
			sentAt: row.sent_at
		}))
	};
}

export type SaveDonorResult =
	| { ok: true }
	| { ok: false; reason: 'name_missing' }
	/** Another donor already has the subscriber number. */
	| { ok: false; reason: 'number_taken' };

function orNull(value: string): string | null {
	const trimmed = value.trim();
	return trimmed === '' ? null : trimmed;
}

/**
 * Saves the name, subscriber number, greeting and address. Spaces at the ends are removed and
 * an empty field is stored as NULL. A sent letter is not touched: it keeps its stored copy.
 */
export async function saveDonor(
	sql: Sql,
	donorId: number,
	fields: DonorFields
): Promise<SaveDonorResult> {
	const name = orNull(fields.name);
	if (name === null) return { ok: false, reason: 'name_missing' };
	const subscriberNumber = orNull(fields.subscriberNumber);
	if (subscriberNumber !== null) {
		const [taken] = await sql.select<{ id: number }>(
			`SELECT id FROM donors
			 WHERE subscriber_number = ? AND id <> ? AND merged_into_id IS NULL`,
			[subscriberNumber, donorId]
		);
		if (taken !== undefined) return { ok: false, reason: 'number_taken' };
	}
	await sql.transaction([
		{
			sql: `UPDATE donors SET display_name = ?, subscriber_number = ?, greeting = ?, address_line1 = ?,
			        address_line2 = ?, city = ?, state = ?, postal_code = ?, country = ?, updated_at = datetime('now')
			      WHERE id = ?`,
			params: [
				name,
				subscriberNumber,
				orNull(fields.greeting),
				orNull(fields.addressLine1),
				orNull(fields.addressLine2),
				orNull(fields.city),
				orNull(fields.state),
				orNull(fields.postalCode),
				orNull(fields.country),
				donorId
			]
		}
	]);
	return { ok: true };
}

export type AddEmailResult = { ok: true } | { ok: false; reason: 'not_an_email' | 'email_taken' };

/** Adds an email to a donor. Later PayPal payments from it go to this donor. */
export async function addDonorEmail(
	sql: Sql,
	donorId: number,
	input: string
): Promise<AddEmailResult> {
	const email = input.trim();
	if (!/^[^\s@,;]+@[^\s@,;]+$/.test(email)) return { ok: false, reason: 'not_an_email' };
	const [taken] = await sql.select('SELECT id FROM donor_emails WHERE email = ?', [email]);
	if (taken !== undefined) return { ok: false, reason: 'email_taken' };
	await sql.transaction([
		{ sql: 'INSERT INTO donor_emails (donor_id, email) VALUES (?, ?)', params: [donorId, email] }
	]);
	return { ok: true };
}

/** Removes an email from a donor. The payments that came with it stay. */
export async function removeDonorEmail(sql: Sql, donorId: number, email: string): Promise<void> {
	await sql.transaction([
		{ sql: 'DELETE FROM donor_emails WHERE donor_id = ? AND email = ?', params: [donorId, email] }
	]);
}
