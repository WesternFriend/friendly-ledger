// The editor's coded PayPal sheet (SPEC.md 4.2, decision D65): one row per split line of each
// confirmed PayPal payment, the fee on the first line, ":: split ::" lines with fee 0.
// Pure code: plain data in, rows and totals out. Money stays in integer cents.

import { decimalCents } from './money.ts';
import type { Cell, SheetData } from './xlsx.ts';

export const SPLIT_PREFIX = ':: split :: ';

export const SHEET_COLUMNS = [
	'date',
	'from / (TO)',
	'category',
	'class',
	'amount',
	'PayPal fee'
] as const;

export interface SheetLine {
	accountCode: string;
	class: string;
	amountCents: number;
}

/** A confirmed PayPal payment of the month, with its split lines in their order. */
export interface SheetPayment {
	id: number;
	/** YYYY-MM-DD, in the payment's own time zone. */
	dateLocal: string;
	/** HH:MM:SS, or empty. */
	timeLocal: string;
	/** The donor's name. */
	name: string;
	feeCents: number;
	lines: readonly SheetLine[];
}

export interface SheetRow {
	/** YYYY-MM-DD. Written as a real date cell. */
	date: string;
	from: string;
	/** The account of the line. Not a column: the category text stands for it. */
	accountCode: string;
	category: string;
	class: string;
	amountCents: number;
	feeCents: number;
	/** A second or later line of a payment. */
	split: boolean;
}

/** One text of the coded-sheet mapping: "420 - donation" for account 420. */
export interface SheetCategory {
	category: string;
	accountCode: string;
}

export interface AccountName {
	code: string;
	name: string;
}

/**
 * The category text for each account. When two texts map to one account, the first in
 * alphabetical order wins. An account with no text gets its code and name:
 * "420.31 · Special Giving- Major Gifts".
 */
export function categoryNamer(
	categories: readonly SheetCategory[],
	accounts: readonly AccountName[]
): (accountCode: string) => string {
	const texts = new Map<string, string>();
	const sorted = categories.toSorted((a, b) => a.category.localeCompare(b.category, 'en'));
	for (const { category, accountCode } of sorted) {
		if (!texts.has(accountCode)) texts.set(accountCode, category);
	}
	const names = new Map(accounts.map((account) => [account.code, account.name]));
	return (accountCode) => {
		const text = texts.get(accountCode);
		if (text !== undefined) return text;
		const name = names.get(accountCode);
		return name === undefined ? accountCode : `${accountCode} · ${name}`;
	};
}

function byDateAndTime(a: SheetPayment, b: SheetPayment): number {
	return (
		a.dateLocal.localeCompare(b.dateLocal) || a.timeLocal.localeCompare(b.timeLocal) || a.id - b.id
	);
}

/** The rows of the sheet, in date and time order. A payment with no lines has no rows. */
export function sheetRows(
	payments: readonly SheetPayment[],
	categoryOf: (accountCode: string) => string
): SheetRow[] {
	return payments.toSorted(byDateAndTime).flatMap((payment) =>
		payment.lines.map((line, index) => ({
			date: payment.dateLocal,
			from: index === 0 ? payment.name : `${SPLIT_PREFIX}${payment.name}`,
			accountCode: line.accountCode,
			category: categoryOf(line.accountCode),
			class: line.class,
			amountCents: line.amountCents,
			feeCents: index === 0 ? payment.feeCents : 0,
			split: index > 0
		}))
	);
}

export interface AccountTotal {
	accountCode: string;
	cents: number;
}

export interface SheetTotals {
	/** By account code, in code order. */
	accounts: AccountTotal[];
	feeCents: number;
}

/** Account codes compare as numbers part by part: 420 < 420.2 < 420.31 < 465. */
function byCode(a: string, b: string): number {
	return a.localeCompare(b, 'en', { numeric: true });
}

/** The month's totals by account, and the fees, from the same rows as the sheet. */
export function sheetTotals(rows: readonly SheetRow[]): SheetTotals {
	const sums = new Map<string, number>();
	let feeCents = 0;
	for (const row of rows) {
		sums.set(row.accountCode, (sums.get(row.accountCode) ?? 0) + row.amountCents);
		feeCents += row.feeCents;
	}
	const accounts = [...sums]
		.map(([accountCode, cents]) => ({ accountCode, cents }))
		.toSorted((a, b) => byCode(a.accountCode, b.accountCode));
	return { accounts, feeCents };
}

/** "2026-11-14" becomes "11/14/2026", as the sheet shows a date cell. */
export function sheetDate(isoDate: string): string {
	const [year = '', month = '', day = ''] = isoDate.split('-');
	return `${Number(month)}/${Number(day)}/${year}`;
}

/** A row as the export preview shows it: "11/14/2026", "45.00", "-2.28". */
export function previewRow(row: SheetRow): string[] {
	return [
		sheetDate(row.date),
		row.from,
		row.category,
		row.class,
		decimalCents(row.amountCents),
		decimalCents(row.feeCents)
	];
}

const WIDTHS = [11, 34, 38, 10, 10, 11];

/** "PayPal November 2026": the sheet's name and, with ".xlsx", the file's name. */
export function sheetTitle(monthName: string, year: number): string {
	return `PayPal ${monthName} ${year}`;
}

/** The sheet as cells: date cells, text, and money in cents. */
export function sheetData(title: string, rows: readonly SheetRow[]): SheetData {
	return {
		name: title,
		columns: SHEET_COLUMNS.map((header, index) => ({ header, width: WIDTHS[index] ?? 10 })),
		rows: rows.map((row): Cell[] => [
			{ kind: 'date', date: row.date },
			{ kind: 'text', text: row.from },
			{ kind: 'text', text: row.category },
			{ kind: 'text', text: row.class },
			{ kind: 'cents', cents: row.amountCents },
			{ kind: 'cents', cents: row.feeCents }
		])
	};
}
