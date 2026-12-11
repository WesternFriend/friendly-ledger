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
	totalCents: number;
}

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

/** The donors of a "Possible match" pair that is not answered yet: both sides of each pair. */
async function loadPossibleMatchIds(sql: Sql): Promise<Set<number>> {
	const rows = await sql.select<{ id: number; match_id: number }>(
		`SELECT id, possible_match_donor_id AS match_id FROM donors
		 WHERE possible_match_donor_id IS NOT NULL AND merged_into_id IS NULL`
	);
	return new Set(rows.flatMap((row) => [row.id, row.match_id]));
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
	const [donors, emails, matches, totals] = await Promise.all([
		sql.select<DonorRow>('SELECT * FROM donors WHERE merged_into_id IS NULL'),
		loadEmails(sql),
		loadPossibleMatchIds(sql),
		loadTotals(sql, year)
	]);
	return donors
		.map((donor) => ({
			id: donor.id,
			name: donor.display_name,
			emails: emails.get(donor.id) ?? [],
			noAddress: isBlank(donor.address_line1),
			possibleMatch: matches.has(donor.id),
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

export interface DonorView {
	id: number;
	year: number;
	fields: DonorFields;
	emails: string[];
	/** The other donor of an unanswered "Possible match", or null. */
	possibleMatch: { id: number; name: string } | null;
	payments: DonorPayment[];
	totalCents: number;
	/** True when the donor gets a letter for the year. */
	getsLetter: boolean;
	/** Stored letters, newest year first. */
	letters: DonorLetter[];
}

interface PaymentRow {
	id: number;
	date_local: string;
	gross_cents: number;
	status: string;
	refund_of_payment_id: number | null;
	account_code: string | null;
	account_name: string | null;
	class_name: string | null;
	amount_cents: number | null;
}

async function loadPayments(sql: Sql, donorId: number, year: number): Promise<DonorPayment[]> {
	// The same year rule as the letters: a refund counts in its payment's year (D28).
	const rows = await sql.select<PaymentRow>(
		`SELECT payments.id, payments.date_local, payments.gross_cents, payments.status,
		        payments.refund_of_payment_id, allocations.account_code,
		        accounts.name AS account_name, classes.name AS class_name, allocations.amount_cents
		 FROM payments
		 JOIN donors ON donors.id = payments.donor_id
		 LEFT JOIN payments AS original ON original.id = payments.refund_of_payment_id
		 LEFT JOIN allocations ON allocations.payment_id = payments.id
		 LEFT JOIN accounts ON accounts.code = allocations.account_code
		 LEFT JOIN classes ON classes.code = allocations.class
		 WHERE COALESCE(donors.merged_into_id, donors.id) = ?
		   AND COALESCE(original.tax_year, payments.tax_year) = ?
		 ORDER BY payments.date_local, payments.id, allocations.sort_order, allocations.id`,
		[donorId, year]
	);
	const payments = new Map<number, DonorPayment>();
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
	return [...payments.values()];
}

/** One donor for one tax year. null when the donor is unknown or was merged into another. */
export async function loadDonor(
	sql: Sql,
	donorId: number,
	year: number
): Promise<DonorView | null> {
	const [donor] = await sql.select<DonorRow>('SELECT * FROM donors WHERE id = ?', [donorId]);
	if (donor?.merged_into_id !== null) return null;

	const [emails, matches, payments, yearPayments, letters] = await Promise.all([
		sql.select<{ email: string }>('SELECT email FROM donor_emails WHERE donor_id = ? ORDER BY id', [
			donorId
		]),
		sql.select<{ id: number; name: string }>(
			// Either side of an unanswered pair.
			`SELECT id, display_name AS name FROM donors
			 WHERE merged_into_id IS NULL
			   AND (id = ? OR possible_match_donor_id = ?)
			   AND id <> ?
			 ORDER BY id LIMIT 1`,
			[donor.possible_match_donor_id, donorId, donorId]
		),
		loadPayments(sql, donorId, year),
		loadYearPayments(sql, year),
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
	const summary = summarizeLetter(yearPayments.get(donorId) ?? []);

	return {
		id: donor.id,
		year,
		fields: {
			name: donor.display_name,
			greeting: donor.greeting ?? '',
			addressLine1: donor.address_line1 ?? '',
			addressLine2: donor.address_line2 ?? '',
			city: donor.city ?? '',
			state: donor.state ?? '',
			postalCode: donor.postal_code ?? '',
			country: donor.country ?? ''
		},
		emails: emails.map((row) => row.email),
		possibleMatch: matches[0] ?? null,
		payments,
		totalCents: summary.totalCents,
		getsLetter: summary.getsLetter,
		letters: letters.map((row) => ({
			taxYear: row.tax_year,
			version: row.version,
			status: row.status,
			sentAt: row.sent_at
		}))
	};
}

export type SaveDonorResult = { ok: true } | { ok: false; reason: 'name_missing' };

function orNull(value: string): string | null {
	const trimmed = value.trim();
	return trimmed === '' ? null : trimmed;
}

/**
 * Saves the name, greeting and address. Spaces at the ends are removed and an empty field is
 * stored as NULL. A sent letter is not touched: it keeps its stored copy.
 */
export async function saveDonor(
	sql: Sql,
	donorId: number,
	fields: DonorFields
): Promise<SaveDonorResult> {
	const name = orNull(fields.name);
	if (name === null) return { ok: false, reason: 'name_missing' };
	await sql.transaction([
		{
			sql: `UPDATE donors SET display_name = ?, greeting = ?, address_line1 = ?, address_line2 = ?,
			        city = ?, state = ?, postal_code = ?, country = ?, updated_at = datetime('now')
			      WHERE id = ?`,
			params: [
				name,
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
