// The year's export (docs/screens/letters.md, decision D79): every confirmed payment of a tax
// year, PayPal and checks, money in and money out, one row per split line.
// Pure code: plain data in, rows and cells out. Money stays in integer cents.

import type { Cell, SheetData } from './xlsx.ts';

export const YEAR_COLUMNS = [
	'Date',
	'Source',
	'Name',
	'Account',
	'Class',
	'Amount',
	'Fee',
	'Check number'
] as const;

export type PaymentSource = 'paypal' | 'check';

export interface YearLine {
	accountCode: string;
	class: string;
	amountCents: number;
}

/** A confirmed payment of the tax year, with its split lines in their order. */
export interface YearExportPayment {
	id: number;
	source: PaymentSource;
	/** YYYY-MM-DD, in the payment's own time zone. For a check, the date on the check. */
	dateLocal: string;
	/** HH:MM:SS, or empty. */
	timeLocal: string;
	/** The donor's name. */
	name: string;
	feeCents: number;
	/** Empty for PayPal. */
	checkNumber: string;
	lines: readonly YearLine[];
}

export interface YearRow {
	/** YYYY-MM-DD. Written as a real date cell. */
	date: string;
	/** "PayPal" or "Check". */
	source: string;
	name: string;
	/** "420 · Contributions- Individuals". */
	account: string;
	class: string;
	amountCents: number;
	/** The payment's fee on its first line, 0 on the others, so the column adds up. */
	feeCents: number;
	checkNumber: string;
}

const SOURCE_NAMES: Record<PaymentSource, string> = { paypal: 'PayPal', check: 'Check' };

function byDateAndTime(a: YearExportPayment, b: YearExportPayment): number {
	return (
		a.dateLocal.localeCompare(b.dateLocal) || a.timeLocal.localeCompare(b.timeLocal) || a.id - b.id
	);
}

/**
 * The rows, in date and time order, then the order of the lines. A payment with no lines has
 * no rows. accountNames maps "420" to "Contributions- Individuals".
 */
export function yearRows(
	payments: readonly YearExportPayment[],
	accountNames: ReadonlyMap<string, string>
): YearRow[] {
	return payments.toSorted(byDateAndTime).flatMap((payment) =>
		payment.lines.map((line, index) => {
			const name = accountNames.get(line.accountCode);
			return {
				date: payment.dateLocal,
				source: SOURCE_NAMES[payment.source],
				name: payment.name,
				account: name === undefined ? line.accountCode : `${line.accountCode} · ${name}`,
				class: line.class,
				amountCents: line.amountCents,
				feeCents: index === 0 ? payment.feeCents : 0,
				checkNumber: payment.checkNumber
			};
		})
	);
}

/** "Payments 2026": the sheet's name and, with ".xlsx", the file's name. */
export function yearTitle(year: number): string {
	return `Payments ${year}`;
}

/** The sheet as cells: date cells, text, and money in cents. */
export function yearSheetData(year: number, rows: readonly YearRow[]): SheetData {
	return {
		name: yearTitle(year),
		columns: YEAR_COLUMNS,
		rows: rows.map((row): Cell[] => [
			{ kind: 'date', date: row.date },
			{ kind: 'text', text: row.source },
			{ kind: 'text', text: row.name },
			{ kind: 'text', text: row.account },
			{ kind: 'text', text: row.class },
			{ kind: 'cents', cents: row.amountCents },
			{ kind: 'cents', cents: row.feeCents },
			{ kind: 'text', text: row.checkNumber }
		])
	};
}
