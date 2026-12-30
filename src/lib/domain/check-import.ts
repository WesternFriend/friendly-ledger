// Reads the checks in a file the editor made, to fill the rows of a deposit on Record checks
// (docs/screens/checks.md, D90, docs/examples.md D9). Pure code: a table and a match in, rows out.

import { parseCheckAmount, parseCheckDate, type CheckDraft } from './checks.ts';
import { decimalCents } from './money.ts';
import { parsePayPalDate } from './paypal-csv.ts';
import type { FileTable } from './table-file.ts';

/** The columns of Record checks a file can fill. "What it was for" is chosen on the screen. */
export const CHECK_FIELDS = [
	{ key: 'date', label: 'Date on the check', headings: ['date'], required: true },
	{ key: 'number', label: 'Check no.', headings: ['check number'], required: false },
	{ key: 'donor', label: 'Name on the check', headings: ['name'], required: true },
	{ key: 'amount', label: 'Amount', headings: [], required: true }
] as const;

type CheckField = (typeof CHECK_FIELDS)[number]['key'];

/** The column in the file for each field, by position, or null when none is chosen. */
export type CheckColumns = Record<CheckField, number | null>;

/** What a file gives a row of the deposit. */
export type ImportedCheck = Pick<CheckDraft, CheckField>;

/**
 * The columns with a heading the app knows, in any capitals. The editor chooses the rest, also
 * when two columns fit one field.
 */
export function matchCheckColumns({ columns }: FileTable): CheckColumns {
	const find = (names: readonly string[]): number | null => {
		const [column, second] = columns.filter(({ label }) => names.includes(label.toLowerCase()));
		return column && !second ? column.index : null;
	};
	return Object.fromEntries(
		CHECK_FIELDS.map(({ key, label, headings }) => [key, find([label.toLowerCase(), ...headings])])
	) as CheckColumns;
}

export function hasCheckColumns(match: CheckColumns): boolean {
	return CHECK_FIELDS.every(({ key, required }) => !required || match[key] !== null);
}

/**
 * The date for the date field, YYYY-MM-DD, month first as in the US. A date that is not certain,
 * such as one without a year, stays empty and the row asks for it: it sets the tax year (D41).
 */
function readDate(value: string): string {
	try {
		return parseCheckDate(value) ?? parseCheckDate(parsePayPalDate(value)) ?? '';
	} catch {
		return '';
	}
}

/** The amount without "$" and spaces. Anything else stays as it is, and the row asks for it. */
function readAmount(value: string): string {
	const cents = parseCheckAmount(value.replaceAll(/\s/g, ''));
	return cents === null ? value : decimalCents(cents);
}

/** The checks in the file, in its order. A row with nothing in the chosen columns is left out. */
export function importedChecks({ rows }: FileTable, match: CheckColumns): ImportedCheck[] {
	return rows.flatMap((row) => {
		const value = (key: CheckField) => {
			const index = match[key];
			return index === null ? '' : (row[index] ?? '');
		};
		if (CHECK_FIELDS.every(({ key }) => value(key) === '')) return [];
		return [
			{
				date: readDate(value('date')),
				number: value('number'),
				donor: value('donor'),
				amount: readAmount(value('amount'))
			}
		];
	});
}
