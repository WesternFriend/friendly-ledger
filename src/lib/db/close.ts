// Closing and reopening a month, and what the Close month screen reads
// (docs/screens/close-month.md, decisions D27, D65 and D66).

import { closeReasons, type DepositOff } from '#lib/domain/close-month.ts';
import {
	categoryNamer,
	sheetRows,
	sheetTitle,
	sheetTotals,
	type SheetPayment,
	type SheetRow,
	type SheetTotals
} from '#lib/domain/coded-sheet.ts';
import { nameOfMonth } from '#lib/domain/home.ts';
import type { Sql } from './sql.ts';

export interface CloseView {
	year: number;
	month: number;
	/** "November 2026". */
	label: string;
	/** "PayPal November 2026": the sheet's name, and the file's name with ".xlsx". */
	title: string;
	closed: boolean;
	/** Why the month cannot be closed. Empty when it can, or when it is closed. */
	reasons: string[];
	/** Payments of the month, PayPal and checks, in any state. */
	payments: number;
	toCategorize: number;
	/** PayPal payments marked as not income: not in the sheet. */
	notIncome: number;
	/** Saved deposits with a deposit date in the month. */
	deposits: number;
	/** The sheet's rows: the confirmed PayPal payments. */
	rows: SheetRow[];
	totals: SheetTotals;
	/** "Subscriptions" for "400", for the totals. */
	accountNames: Record<string, string>;
}

/** Refused to close, with the reasons in plain words. */
export class MonthNotReady extends Error {
	constructor(readonly reasons: string[]) {
		super(reasons.join(' '));
		this.name = 'MonthNotReady';
	}
}

function monthKey(year: number, month: number): string {
	return `${year}-${String(month).padStart(2, '0')}`;
}

function monthLabel(year: number, month: number): string {
	return `${nameOfMonth(month)} ${year}`;
}

interface Counts {
	closed: number;
	payments: number;
	toCategorize: number;
	notIncome: number;
}

async function loadCounts(sql: Sql, year: number, month: number): Promise<Counts> {
	const [row] = await sql.select<Counts>(
		`SELECT COALESCE(MAX(months.status = 'closed'), 0) AS closed,
		        COUNT(payments.id) AS payments,
		        COALESCE(SUM(payments.status IN ('suggested', 'needs_decision')), 0) AS toCategorize,
		        COALESCE(SUM(payments.source = 'paypal' AND payments.status = 'excluded'), 0) AS notIncome
		 FROM months LEFT JOIN payments ON payments.month_id = months.id
		 WHERE months.year = ? AND months.month = ?`,
		[year, month]
	);
	return row ?? { closed: 0, payments: 0, toCategorize: 0, notIncome: 0 };
}

interface Deposits {
	count: number;
	off: DepositOff[];
}

async function loadDeposits(sql: Sql, year: number, month: number): Promise<Deposits> {
	const rows = await sql.select<DepositOff>(
		`SELECT deposit_date AS depositDate, expected_total_cents AS expectedCents,
		        (SELECT COALESCE(SUM(gross_cents), 0) FROM payments
		         WHERE check_batch_id = check_batches.id) AS checksCents
		 FROM check_batches
		 WHERE status = 'saved' AND substr(deposit_date, 1, 7) = ?
		 ORDER BY deposit_date, id`,
		[monthKey(year, month)]
	);
	return {
		count: rows.length,
		off: rows.filter((row) => row.expectedCents !== row.checksCents)
	};
}

async function loadSheetPayments(sql: Sql, year: number, month: number): Promise<SheetPayment[]> {
	const rows = await sql.select<{
		id: number;
		date_local: string;
		time_local: string | null;
		name: string | null;
		fee_cents: number;
		account_code: string | null;
		class: string | null;
		amount_cents: number | null;
	}>(
		`SELECT payments.id, payments.date_local, payments.time_local, payments.fee_cents,
		        COALESCE(donors.display_name, payments.payer_name_raw) AS name,
		        allocations.account_code, allocations.class, allocations.amount_cents
		 FROM payments
		 JOIN months ON months.id = payments.month_id
		 LEFT JOIN donors ON donors.id = payments.donor_id
		 LEFT JOIN allocations ON allocations.payment_id = payments.id
		 WHERE months.year = ? AND months.month = ?
		   AND payments.source = 'paypal' AND payments.status = 'confirmed'
		 ORDER BY payments.id, allocations.sort_order, allocations.id`,
		[year, month]
	);
	const payments = new Map<number, SheetPayment & { lines: SheetPayment['lines'][number][] }>();
	for (const row of rows) {
		let payment = payments.get(row.id);
		if (!payment) {
			payment = {
				id: row.id,
				dateLocal: row.date_local,
				timeLocal: row.time_local ?? '',
				name: row.name ?? '',
				feeCents: row.fee_cents,
				lines: []
			};
			payments.set(row.id, payment);
		}
		if (row.account_code !== null && row.amount_cents !== null) {
			payment.lines.push({
				accountCode: row.account_code,
				class: row.class ?? '',
				amountCents: row.amount_cents
			});
		}
	}
	return [...payments.values()];
}

async function loadNamer(sql: Sql): Promise<{
	categoryOf: (accountCode: string) => string;
	accountNames: Record<string, string>;
}> {
	const [categories, accounts] = await Promise.all([
		sql.select<{ category: string; accountCode: string }>(
			'SELECT category, account_code AS accountCode FROM sheet_categories'
		),
		sql.select<{ code: string; name: string }>('SELECT code, name FROM accounts')
	]);
	return {
		categoryOf: categoryNamer(categories, accounts),
		accountNames: Object.fromEntries(accounts.map((account) => [account.code, account.name]))
	};
}

/** Everything the Close month screen shows for one month. */
export async function loadClose(sql: Sql, year: number, month: number): Promise<CloseView> {
	const [counts, deposits, payments, namer] = await Promise.all([
		loadCounts(sql, year, month),
		loadDeposits(sql, year, month),
		loadSheetPayments(sql, year, month),
		loadNamer(sql)
	]);
	const label = monthLabel(year, month);
	const closed = counts.closed === 1;
	const rows = sheetRows(payments, namer.categoryOf);
	return {
		year,
		month,
		label,
		title: sheetTitle(nameOfMonth(month), year),
		closed,
		reasons: closed
			? []
			: closeReasons({
					label,
					payments: counts.payments,
					toCategorize: counts.toCategorize,
					depositsOff: deposits.off
				}),
		payments: counts.payments,
		toCategorize: counts.toCategorize,
		notIncome: counts.notIncome,
		deposits: deposits.count,
		rows,
		totals: sheetTotals(rows),
		accountNames: namer.accountNames
	};
}

/**
 * Closes the month. The reasons are checked again here, so a payment imported since the
 * screen opened still stops it. Closing a closed month changes nothing.
 */
export async function closeMonth(sql: Sql, year: number, month: number): Promise<void> {
	const view = await loadClose(sql, year, month);
	if (view.closed) return;
	if (view.reasons.length > 0) throw new MonthNotReady(view.reasons);
	await sql.transaction([
		{
			sql: `UPDATE months SET status = 'closed', closed_at = datetime('now'), updated_at = datetime('now')
			      WHERE year = ? AND month = ?`,
			params: [year, month]
		}
	]);
}

/** Opens a closed month again, so its payments and deposits can change (D27). */
export async function reopenMonth(sql: Sql, year: number, month: number): Promise<void> {
	await sql.transaction([
		{
			sql: `UPDATE months SET status = 'open', closed_at = NULL, updated_at = datetime('now')
			      WHERE year = ? AND month = ? AND status = 'closed'`,
			params: [year, month]
		}
	]);
}
