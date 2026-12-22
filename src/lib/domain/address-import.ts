// Reads the editor's address spreadsheet, matches its columns, and works out what an import
// would change (docs/screens/address-import.md, D85, docs/examples.md section H). Pure code:
// a file, a match and donors in, a plan out.

import { parseCsv } from './paypal-csv.ts';
import { columnName } from './xlsx.ts';
import { readXlsxTable } from './xlsx-table.ts';

/** The app's fields, with the names they have on the Donor page. */
export const ADDRESS_FIELDS = [
	{ key: 'subscriberNumber', label: 'Subscriber number', required: true },
	{ key: 'name', label: 'Name', required: false },
	{ key: 'line1', label: 'Address line 1', required: true },
	{ key: 'line2', label: 'Address line 2', required: false },
	{ key: 'city', label: 'City', required: false },
	{ key: 'state', label: 'State', required: false },
	{ key: 'postalCode', label: 'ZIP code', required: false },
	{ key: 'country', label: 'Country', required: false }
] as const;

/** The column in the file for each field, by position, or null when the file has none. */
export type ColumnMatch = Record<(typeof ADDRESS_FIELDS)[number]['key'], number | null>;

export interface Address {
	line1: string;
	line2: string;
	city: string;
	state: string;
	postalCode: string;
	country: string;
}

export interface AddressRow {
	subscriberNumber: string;
	/** The name in the file, or empty. Only shown for comparison, never saved. */
	name: string;
	address: Address;
}

export interface AddressTable {
	/** The columns that hold anything, by position. A column without a heading is "Column C". */
	columns: { index: number; label: string }[];
	/** The rows under the headings that hold anything. */
	rows: string[][];
}

export type AddressFile =
	/** The file was saved in an older text format, so accented letters are lost. */
	{ ok: false; reason: 'unreadable_letters' } | { ok: true; table: AddressTable };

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
export function readAddressFile(bytes: Uint8Array): AddressFile {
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

/**
 * The columns whose heading is a field's own name, in any capitals. The editor chooses the
 * rest. A heading that is there twice is left to her too.
 */
export function matchColumns({ columns }: AddressTable): ColumnMatch {
	const find = (label: string): number | null => {
		const [column, second] = columns.filter(
			(item) => item.label.toLowerCase() === label.toLowerCase()
		);
		return column && !second ? column.index : null;
	};
	return Object.fromEntries(
		ADDRESS_FIELDS.map(({ key, label }) => [key, find(label)])
	) as ColumnMatch;
}

/** True when the fields an import cannot do without have a column. */
export function isMatched(match: ColumnMatch): boolean {
	return ADDRESS_FIELDS.every(({ key, required }) => !required || match[key] !== null);
}

export function addressRows({ rows }: AddressTable, match: ColumnMatch): AddressRow[] {
	return rows.map((row) => {
		const value = (key: keyof ColumnMatch) => {
			const index = match[key];
			return index === null ? '' : (row[index] ?? '');
		};
		return {
			subscriberNumber: value('subscriberNumber'),
			name: value('name'),
			address: {
				line1: value('line1'),
				line2: value('line2'),
				city: value('city'),
				state: value('state'),
				postalCode: value('postalCode'),
				country: value('country')
			}
		};
	});
}

/** A donor with a subscriber number. */
export interface NumberedDonor {
	id: number;
	name: string;
	subscriberNumber: string;
	address: Address;
}

export interface AddressChange {
	donorId: number;
	donorName: string;
	subscriberNumber: string;
	nameInFile: string;
	before: Address;
	after: Address;
}

export interface AddressPlan {
	/** The donors whose address would change, by name. */
	changes: AddressChange[];
	/** Donors whose address is already the one in the file. */
	same: number;
	/** Rows whose number no donor has. Normal: her spreadsheet has more people than the app. */
	notInApp: number;
	/** Donors whose row has no street address. Their address stays as it is. */
	noAddress: string[];
	/** Donors whose number is on more than one row. The app cannot tell which row is right. */
	repeated: string[];
}

/** The address on one line, or empty. */
export function addressText(address: Address): string {
	const region = [address.state, address.postalCode].filter(Boolean).join(' ');
	const place = [address.city, region].filter(Boolean).join(', ');
	return [address.line1, address.line2, place, address.country].filter(Boolean).join(', ');
}

/** Each line is compared, because the letter prints them on lines of their own. */
function isSameAddress(one: Address, other: Address): boolean {
	return (Object.keys(one) as (keyof Address)[]).every((key) => one[key] === other[key]);
}

export function planAddresses(
	rows: readonly AddressRow[],
	donors: readonly NumberedDonor[]
): AddressPlan {
	const byNumber = new Map<string, AddressRow[]>();
	for (const row of rows) {
		const others = byNumber.get(row.subscriberNumber);
		if (others) others.push(row);
		else byNumber.set(row.subscriberNumber, [row]);
	}
	const known = new Set(donors.map((donor) => donor.subscriberNumber));
	const plan: AddressPlan = {
		changes: [],
		same: 0,
		notInApp: rows.filter((row) => !known.has(row.subscriberNumber)).length,
		noAddress: [],
		repeated: []
	};
	for (const donor of donors) {
		const [row, second] = byNumber.get(donor.subscriberNumber) ?? [];
		if (row === undefined) continue;
		if (second !== undefined) plan.repeated.push(donor.name);
		else if (row.address.line1 === '') plan.noAddress.push(donor.name);
		else if (isSameAddress(row.address, donor.address)) plan.same += 1;
		else {
			plan.changes.push({
				donorId: donor.id,
				donorName: donor.name,
				subscriberNumber: donor.subscriberNumber,
				nameInFile: row.name,
				before: donor.address,
				after: row.address
			});
		}
	}
	return plan;
}
