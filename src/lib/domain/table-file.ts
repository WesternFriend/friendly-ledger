// Reads a spreadsheet the editor made, an .xlsx or CSV file, as a table with headings. Used by
// Import contacts and by the check import on Record checks (D85, D90). Pure code: bytes in, a table out.

import { parseCsv } from './paypal-csv.ts';
import { columnName } from './xlsx.ts';
import { readXlsxTable } from './xlsx-table.ts';

export interface FileTable {
	/** The columns that hold anything, by position. A column without a heading is "Column C". */
	columns: { index: number; label: string }[];
	/** The rows under the headings that hold anything. */
	rows: string[][];
}

export type TableFile =
	/** The file was saved in an older text format, so accented letters are lost. */
	{ ok: false; reason: 'unreadable_letters' } | { ok: true; table: FileTable };

function startsWith(bytes: Uint8Array, start: readonly number[]): boolean {
	return start.every((byte, index) => bytes[index] === byte);
}

/** A value on one line. A line break inside a cell becomes a comma, as in an address. */
function clean(value: string): string {
	return value
		.split(/[\n\r]+/)
		.map((line) => line.replaceAll(/\s+/g, ' ').trim())
		.filter(Boolean)
		.join(', ');
}

/**
 * The table in a CSV or .xlsx file. The first row that holds anything has the headings. The
 * content says which kind it is, not the file's name. Throws when the file holds no table.
 */
export function readTableFile(bytes: Uint8Array): TableFile {
	// An older .xls file or one with a password.
	if (startsWith(bytes, [0xd0, 0xcf])) throw new Error('Not an .xlsx or CSV file');
	let cells: string[][];
	// "PK": a zip file, which every .xlsx file is.
	if (startsWith(bytes, [0x50, 0x4b])) cells = readXlsxTable(bytes);
	else {
		const text = new TextDecoder().decode(bytes);
		if (text.includes('\u{FFFD}')) return { ok: false, reason: 'unreadable_letters' };
		cells = parseCsv(text);
	}
	const [headings, ...rows] = cells
		.map((row) => row.map((value) => clean(value)))
		.filter((row) => row.some(Boolean));
	if (!headings) throw new Error('The file is empty');

	const width = Math.max(headings.length, ...rows.map((row) => row.length));
	const columns = Array.from({ length: width }, (_, index) => {
		const heading = headings[index] ?? '';
		const used = heading !== '' || rows.some((row) => (row[index] ?? '') !== '');
		return { index, label: heading === '' ? `Column ${columnName(index)}` : heading, used };
	})
		.filter(({ used }) => used)
		.map(({ index, label }) => ({ index, label }));
	return { ok: true, table: { columns, rows } };
}
