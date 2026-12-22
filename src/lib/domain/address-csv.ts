// Reads the editor's address spreadsheet, saved as CSV, and works out what an import would
// change (docs/screens/address-import.md, D85, docs/examples.md section H). Pure code: text
// and donors in, a plan out.

import { parseCsv } from './paypal-csv.ts';

/** The headings the file must have, as they are on the Donor page. Capitals do not matter. */
export const REQUIRED_HEADINGS = [
	'Subscriber number',
	'Address line 1',
	'City',
	'State',
	'ZIP code'
] as const;

/** Used when the file has them. The name is only shown for comparison, never saved. */
export const OPTIONAL_HEADINGS = ['Name', 'Address line 2', 'Country'] as const;

type Heading = (typeof REQUIRED_HEADINGS)[number] | (typeof OPTIONAL_HEADINGS)[number];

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
	/** The name in the file, or empty. */
	name: string;
	address: Address;
}

export type AddressFile =
	| { ok: false; reason: 'missing_columns'; columns: string[] }
	/** The file was saved in an older text format, so accented letters are lost. */
	| { ok: false; reason: 'unreadable_letters' }
	| { ok: true; rows: AddressRow[] };

/** The rows that hold anything. Spaces at the ends of a value are removed. */
export function parseAddresses(text: string): AddressFile {
	if (text.includes('\u{FFFD}')) return { ok: false, reason: 'unreadable_letters' };
	const [header = [], ...body] = parseCsv(text);
	const headings = header.map((value) => value.trim().toLowerCase());
	const columns = REQUIRED_HEADINGS.filter((name) => !headings.includes(name.toLowerCase()));
	if (columns.length > 0) return { ok: false, reason: 'missing_columns', columns };

	const rows = body
		.filter((row) => row.some((value) => value.trim() !== ''))
		.map((row): AddressRow => {
			const value = (heading: Heading) =>
				(row[headings.indexOf(heading.toLowerCase())] ?? '').trim();
			return {
				subscriberNumber: value('Subscriber number'),
				name: value('Name'),
				address: {
					line1: value('Address line 1'),
					line2: value('Address line 2'),
					city: value('City'),
					state: value('State'),
					postalCode: value('ZIP code'),
					country: value('Country')
				}
			};
		});
	return { ok: true, rows };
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

export function planAddresses(
	rows: readonly AddressRow[],
	donors: readonly NumberedDonor[]
): AddressPlan {
	const byNumber = new Map<string, AddressRow[]>();
	for (const row of rows) {
		byNumber.set(row.subscriberNumber, [...(byNumber.get(row.subscriberNumber) ?? []), row]);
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
		else if (addressText(row.address) === addressText(donor.address)) plan.same += 1;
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
