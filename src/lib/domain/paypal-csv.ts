// Reads a PayPal monthly or custom statement (docs/SPEC.md section 4.1, docs/examples.md
// section A), as downloaded or after Excel has saved it again.
// Pure code: text in, rows out. Nothing here touches the database or the screen.

import { toCents } from './money.ts';

/** What a value of the Description column means. The list is data (the paypal_descriptions table). */
export type DescriptionRole = 'income' | 'refund' | 'not_money_in';

export const REQUIRED_COLUMNS = [
	'Date',
	'Time',
	'Time Zone',
	'Description',
	'Currency',
	'Gross',
	'Fee',
	'Transaction ID',
	'From Email Address',
	'Name',
	'Reference Txn ID'
] as const;

// Used when the file has them. Balance and Bank Account are never read. Bank Name is only
// checked for being filled in, which marks a transfer to the bank; its value is never kept
// (docs/privacy.md).
export const OPTIONAL_COLUMNS = ['Invoice ID', 'Bank Name'] as const;

type Column = (typeof REQUIRED_COLUMNS)[number] | (typeof OPTIONAL_COLUMNS)[number];

export interface PayPalPayment {
	/** Line in the file, counting the header as 1. For messages such as "row 14 could not be read". */
	rowNumber: number;
	/** YYYY-MM-DD, in the file's own time zone. Never converted. */
	dateLocal: string;
	/** HH:MM:SS, in the file's own time zone. */
	timeLocal: string;
	timeZone: string;
	/** The calendar year of dateLocal. */
	taxYear: number;
	description: string;
	currency: string;
	grossCents: number;
	feeCents: number;
	/** null when the file has no Transaction ID for the row (examples A7). */
	transactionId: string | null;
	payerEmail: string | null;
	payerName: string | null;
	invoiceId: string | null;
	/** Reference Txn ID when it starts with "I-". */
	subscriptionId: string | null;
	/** Reference Txn ID otherwise: the parent payment, such as the original of a refund. */
	parentTransactionId: string | null;
}

export type RowOutcome =
	/** A payment to store. role "unknown" means the Description value is not in the list. */
	| { kind: 'payment'; role: 'income' | 'refund' | 'unknown'; payment: PayPalPayment }
	/** Transfers, conversions and holds. Counted in the preview, never stored. */
	| {
			kind: 'not_money_in';
			rowNumber: number;
			description: string;
			currency: string;
			grossCents: number;
			/** The payment this row belongs to, for example the payment a currency conversion is for. */
			parentTransactionId: string | null;
	  }
	/** An unknown Description value with a negative amount. Listed as "not imported, please check". */
	| { kind: 'unknown_negative'; rowNumber: number; description: string; grossCents: number }
	| { kind: 'unreadable'; rowNumber: number; reason: string };

export type PayPalCsvResult =
	/**
	 * A required column is missing. Nothing may be saved (examples A6). looksLikeStatement is
	 * false when fewer than half of the required columns were found (examples A6a).
	 */
	| { ok: false; missingColumns: string[]; header: string[]; looksLikeStatement: boolean }
	| { ok: true; rows: RowOutcome[] };

/**
 * Splits CSV text into rows of fields. Handles quoted fields ("12,345.67"), doubled quotes
 * inside them, and both kinds of line ending.
 */
export function parseCsv(text: string): string[][] {
	const rows: string[][] = [];
	let row: string[] = [];
	let field = '';
	let quoted = false;
	const source = text.startsWith('﻿') ? text.slice(1) : text;

	for (let index = 0; index < source.length; index += 1) {
		const char = source.charAt(index);
		if (quoted) {
			if (char !== '"') {
				field += char;
			} else if (source.charAt(index + 1) === '"') {
				field += '"';
				index += 1;
			} else {
				quoted = false;
			}
		} else if (char === '"') {
			quoted = true;
		} else if (char === ',') {
			row.push(field);
			field = '';
		} else if (char === '\n') {
			row.push(field);
			rows.push(row);
			row = [];
			field = '';
		} else if (char !== '\r') {
			field += char;
		}
	}
	if (field !== '' || row.length > 0) {
		row.push(field);
		rows.push(row);
	}
	return rows;
}

const DATE_PATTERN = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/;
const TIME_PATTERN = /^(\d{1,2}):(\d{2}):(\d{2})$/;

function pad(value: number): string {
	return String(value).padStart(2, '0');
}

/** "9/8/26" and "09/08/2026" become "2026-09-08". Two-digit years are 20YY. Throws on a date that does not exist. */
export function parsePayPalDate(input: string): string {
	const match = DATE_PATTERN.exec(input.trim());
	if (!match) throw new Error(`Not a date: "${input}"`);
	const month = Number(match[1]);
	const day = Number(match[2]);
	const yearText = match[3] ?? '';
	const year = yearText.length === 2 ? 2000 + Number(yearText) : Number(yearText);
	// Date.UTC is used only to learn how many days the month has.
	const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
	if (month < 1 || month > 12 || day < 1 || day > daysInMonth) {
		throw new Error(`Not a date: "${input}"`);
	}
	return `${year}-${pad(month)}-${pad(day)}`;
}

/** "4:05:00" becomes "04:05:00". */
export function parsePayPalTime(input: string): string {
	const match = TIME_PATTERN.exec(input.trim());
	if (!match) throw new Error(`Not a time: "${input}"`);
	const [hours, minutes, seconds] = [Number(match[1]), Number(match[2]), Number(match[3])];
	if (hours > 23 || minutes > 59 || seconds > 59) throw new Error(`Not a time: "${input}"`);
	return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

/**
 * What stands in for the Transaction ID when a row has none: the same date, time, gross and
 * email count as the same row on a second import (examples A7).
 */
export function fallbackKey(
	payment: Pick<PayPalPayment, 'dateLocal' | 'timeLocal' | 'grossCents' | 'payerEmail'>
): string {
	return [
		payment.dateLocal,
		payment.timeLocal,
		payment.grossCents,
		(payment.payerEmail ?? '').toLowerCase()
	].join('|');
}

type Cells = (column: Column) => string;

function textOrNull(value: string): string | null {
	return value === '' ? null : value;
}

// How Excel shows a long ID that looks like a number, for example "1.23457E+16".
const EXCEL_NUMBER_PATTERN = /^\d+(?:\.\d+)?E\+\d+$/i;

function readTransactionId(value: string): string | null {
	if (EXCEL_NUMBER_PATTERN.test(value)) {
		throw new Error('This ID looks changed by Excel. Import the original file from PayPal.');
	}
	return textOrNull(value);
}

function readPayment(cell: Cells, rowNumber: number): PayPalPayment {
	const dateLocal = parsePayPalDate(cell('Date'));
	const reference = cell('Reference Txn ID');
	const isSubscription = reference.startsWith('I-');
	return {
		rowNumber,
		dateLocal,
		timeLocal: parsePayPalTime(cell('Time')),
		timeZone: cell('Time Zone'),
		taxYear: Number(dateLocal.slice(0, 4)),
		description: cell('Description'),
		currency: cell('Currency'),
		grossCents: toCents(cell('Gross')),
		feeCents: cell('Fee') === '' ? 0 : toCents(cell('Fee')),
		transactionId: readTransactionId(cell('Transaction ID')),
		payerEmail: textOrNull(cell('From Email Address')),
		payerName: textOrNull(cell('Name')),
		invoiceId: textOrNull(cell('Invoice ID')),
		subscriptionId: isSubscription ? reference : null,
		parentTransactionId: isSubscription ? null : textOrNull(reference)
	};
}

function classify(
	payment: PayPalPayment,
	roles: ReadonlyMap<string, DescriptionRole>,
	hasBankName: boolean
): RowOutcome {
	const { rowNumber, description, grossCents, currency, parentTransactionId } = payment;
	const notMoneyIn: RowOutcome = {
		kind: 'not_money_in',
		rowNumber,
		description,
		currency,
		grossCents,
		parentTransactionId
	};
	const role = roles.get(description.toLowerCase());
	if (role === 'not_money_in') return notMoneyIn;
	if (role) return { kind: 'payment', role, payment };
	// A statement fills in the bank columns on transfers to the bank.
	if (hasBankName) return notMoneyIn;
	if (grossCents < 0) return { kind: 'unknown_negative', rowNumber, description, grossCents };
	return { kind: 'payment', role: 'unknown', payment };
}

function readRow(
	cell: Cells,
	rowNumber: number,
	roles: ReadonlyMap<string, DescriptionRole>
): RowOutcome {
	try {
		return classify(readPayment(cell, rowNumber), roles, cell('Bank Name') !== '');
	} catch (error) {
		const reason = error instanceof Error ? error.message : 'This row could not be read.';
		return { kind: 'unreadable', rowNumber, reason };
	}
}

/**
 * Reads a PayPal statement. `descriptionRoles` maps each known Description value to its role;
 * capitals are ignored. Rows of only commas are skipped (examples A3).
 */
export function readPayPalCsv(
	text: string,
	descriptionRoles: Iterable<readonly [string, DescriptionRole]>
): PayPalCsvResult {
	const [headerRow = [], ...dataRows] = parseCsv(text);
	const header = headerRow.map((name) => name.trim());
	const missingColumns = REQUIRED_COLUMNS.filter((column) => !header.includes(column));
	if (missingColumns.length > 0) {
		const found = REQUIRED_COLUMNS.length - missingColumns.length;
		return {
			ok: false,
			missingColumns,
			header,
			looksLikeStatement: found * 2 >= REQUIRED_COLUMNS.length
		};
	}

	const roles = new Map<string, DescriptionRole>();
	for (const [description, role] of descriptionRoles) roles.set(description.toLowerCase(), role);

	const rows: RowOutcome[] = [];
	for (const [index, fields] of dataRows.entries()) {
		if (fields.every((field) => field.trim() === '')) continue;
		const cell: Cells = (column) => (fields[header.indexOf(column)] ?? '').trim();
		// The header is line 1, so the first data row is line 2.
		rows.push(readRow(cell, index + 2, roles));
	}
	return { ok: true, rows };
}

/** PayPal's Description of the two rows that show a currency conversion. */
const CONVERSION = /currency conversion/i;

/**
 * The payments in another currency, by Transaction ID, with the sign of their amount: +1 for
 * money in, -1 for a refund. Stored payments are money in.
 */
function foreignSigns(
	rows: readonly RowOutcome[],
	stored?: ReadonlySet<string>
): Map<string, number> {
	const foreign = new Map<string, number>();
	for (const id of stored ?? []) foreign.set(id, 1);
	for (const row of rows) {
		if (row.kind === 'payment' && row.payment.currency !== 'USD' && row.payment.transactionId) {
			foreign.set(row.payment.transactionId, Math.sign(row.payment.grossCents));
		}
	}
	return foreign;
}

/**
 * What PayPal converted each payment in another currency to, in US dollar cents, keyed by the
 * payment's Transaction ID (examples A12b). A statement shows a conversion as two rows that
 * are not money in, both pointing at the payment: minus the foreign amount, plus the dollars.
 * For a refund the signs are the other way round, and the amount here is negative. Only
 * conversion rows count: a hold or its reversal can point at the same payment.
 * `storedForeign` holds the IDs of stored payments in another currency, for a file that has
 * the conversion rows of a payment imported earlier.
 */
export function convertedUsdCents(
	rows: readonly RowOutcome[],
	storedForeign?: ReadonlySet<string>
): Map<string, number> {
	const foreign = foreignSigns(rows, storedForeign);
	const converted = new Map<string, number>();
	for (const row of rows) {
		if (row.kind !== 'not_money_in' || row.currency !== 'USD') continue;
		if (!CONVERSION.test(row.description)) continue;
		const parent = row.parentTransactionId ?? '';
		if (row.grossCents !== 0 && foreign.get(parent) === Math.sign(row.grossCents)) {
			converted.set(parent, (converted.get(parent) ?? 0) + row.grossCents);
		}
	}
	return converted;
}
