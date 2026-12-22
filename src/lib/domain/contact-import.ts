// Reads the editor's contact spreadsheet, matches its columns, and works out what an import
// would add and change (docs/screens/contact-import.md, D85, D87, docs/examples.md section H).
// Pure code: a file, a match and the people in the app in, a plan out.

import { donorKey } from './checks.ts';
import { parseCsv } from './paypal-csv.ts';
import { columnName } from './xlsx.ts';
import { readXlsxTable } from './xlsx-table.ts';

/** The app's fields, with the names they have on the Donor page. */
export const CONTACT_FIELDS = [
	{ key: 'subscriberNumber', label: 'Subscriber number', required: true },
	{ key: 'name', label: 'Name', required: true },
	{ key: 'email', label: 'Email', required: false },
	{ key: 'line1', label: 'Address line 1', required: false },
	{ key: 'line2', label: 'Address line 2', required: false },
	{ key: 'city', label: 'City', required: false },
	{ key: 'state', label: 'State', required: false },
	{ key: 'postalCode', label: 'ZIP code', required: false },
	{ key: 'country', label: 'Country', required: false }
] as const;

/** The column in the file for each field, by position, or null when the file has none. */
export type ColumnMatch = Record<(typeof CONTACT_FIELDS)[number]['key'], number | null>;

export interface Address {
	line1: string;
	line2: string;
	city: string;
	state: string;
	postalCode: string;
	country: string;
}

export interface ContactRow {
	subscriberNumber: string;
	/** The name in the file. Saved only for a new contact: a donor in the app keeps its name. */
	name: string;
	emails: string[];
	address: Address;
}

export interface ContactTable {
	/** The columns that hold anything, by position. A column without a heading is "Column C". */
	columns: { index: number; label: string }[];
	/** The rows under the headings that hold anything. */
	rows: string[][];
}

export type ContactFile =
	/** The file was saved in an older text format, so accented letters are lost. */
	{ ok: false; reason: 'unreadable_letters' } | { ok: true; table: ContactTable };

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
export function readContactFile(bytes: Uint8Array): ContactFile {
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
export function matchColumns({ columns }: ContactTable): ColumnMatch {
	const find = (label: string): number | null => {
		const [column, second] = columns.filter(
			(item) => item.label.toLowerCase() === label.toLowerCase()
		);
		return column && !second ? column.index : null;
	};
	return Object.fromEntries(
		CONTACT_FIELDS.map(({ key, label }) => [key, find(label)])
	) as ColumnMatch;
}

/** True when the fields an import cannot do without have a column. */
export function isMatched(match: ColumnMatch): boolean {
	return CONTACT_FIELDS.every(({ key, required }) => !required || match[key] !== null);
}

/** The emails in a cell. It can hold more than one, with a comma, semicolon or space between. */
export function splitEmails(value: string): string[] {
	const emails = value.split(/[\s,;]+/).filter((part) => /^[^@]+@[^@]+$/.test(part));
	return emails.filter(
		(email, index) => emails.findIndex((other) => sameText(other, email)) === index
	);
}

function sameText(one: string, other: string): boolean {
	return one.toLowerCase() === other.toLowerCase();
}

export function contactRows({ rows }: ContactTable, match: ColumnMatch): ContactRow[] {
	return rows.map((row) => {
		const value = (key: keyof ColumnMatch) => {
			const index = match[key];
			return index === null ? '' : (row[index] ?? '');
		};
		return {
			subscriberNumber: value('subscriberNumber'),
			name: value('name'),
			emails: splitEmails(value('email')),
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

/** A person in the app. */
export interface KnownContact {
	id: number;
	name: string;
	/** Empty when the person has none. */
	subscriberNumber: string;
	emails: string[];
	address: Address;
}

/** What a row gives a person who is in the app already. */
export interface ContactUpdate {
	donor: KnownContact;
	nameInFile: string;
	foundBy: 'number' | 'email' | 'name';
	/** The new subscriber number, or null when it stays as it is. */
	subscriberNumber: string | null;
	/** The emails the person does not have yet. */
	emails: string[];
	/** The new address, or null when it stays as it is. */
	address: Address | null;
}

/** A row that shares only a name or only an email with someone in the app. */
export interface ContactQuestion {
	row: ContactRow;
	foundBy: 'email' | 'name';
	/** The person with the email first, then the people with the name. */
	donors: KnownContact[];
}

export interface ContactPlan {
	added: ContactRow[];
	updates: ContactUpdate[];
	/** The app never decides these. Without an answer the row is left out. */
	questions: ContactQuestion[];
	/** People in the app who already have everything in their row. */
	same: number;
	/** Rows for someone new, without a name. */
	noName: number;
	/** Names whose number is on more than one row, or that more than one row would change. */
	repeated: string[];
	/** Emails on more than one row, or that another person in the app has. Not saved. */
	emailsLeftOut: string[];
}

/** The answer to a question: a donor's ID, a new contact, or not decided yet. */
export type ContactAnswer = number | 'new' | null;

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

function updateFor(
	donor: KnownContact,
	row: ContactRow,
	foundBy: ContactUpdate['foundBy']
): ContactUpdate {
	const hasStreet = row.address.line1 !== '';
	return {
		donor,
		nameInFile: row.name,
		foundBy,
		subscriberNumber: donor.subscriberNumber === '' ? row.subscriberNumber || null : null,
		emails: row.emails.filter((email) => !donor.emails.some((own) => sameText(own, email))),
		address: hasStreet && !isSameAddress(row.address, donor.address) ? row.address : null
	};
}

function changesSomething(update: ContactUpdate): boolean {
	return update.subscriberNumber !== null || update.emails.length > 0 || update.address !== null;
}

function groupBy<T>(items: readonly T[], keysOf: (item: T) => string[]): Map<string, T[]> {
	const groups = new Map<string, T[]>();
	for (const item of items) {
		for (const key of keysOf(item)) {
			const group = groups.get(key);
			if (group) group.push(item);
			else groups.set(key, [item]);
		}
	}
	return groups;
}

const emailKeys = ({ emails }: { emails: string[] }) => emails.map((email) => email.toLowerCase());
const numberKeys = ({ subscriberNumber }: { subscriberNumber: string }) =>
	subscriberNumber === '' ? [] : [subscriberNumber];

/** Finds the person in the app for a row, by number first and then by email. */
class ContactBook {
	private readonly byNumber: Map<string, KnownContact[]>;
	private readonly byEmail: Map<string, KnownContact[]>;
	private readonly byName: Map<string, KnownContact[]>;
	private readonly rowsByEmail: Map<string, ContactRow[]>;

	constructor(rows: readonly ContactRow[], donors: readonly KnownContact[]) {
		this.byNumber = groupBy(donors, numberKeys);
		this.byEmail = groupBy(donors, emailKeys);
		this.byName = groupBy(donors, (donor) => [donorKey(donor.name)]);
		this.rowsByEmail = groupBy(rows, emailKeys);
	}

	/** An email that two rows share says nothing about which of the two people has it. */
	private isShared(email: string): boolean {
		return (this.rowsByEmail.get(email.toLowerCase())?.length ?? 0) > 1;
	}

	find(row: ContactRow): { donor: KnownContact; foundBy: 'number' | 'email' } | null {
		const [sameNumber] = this.byNumber.get(row.subscriberNumber) ?? [];
		if (sameNumber) return { donor: sameNumber, foundBy: 'number' };
		const owners = new Set(
			row.emails
				.filter((email) => !this.isShared(email))
				.flatMap((email) => this.byEmail.get(email.toLowerCase()) ?? [])
		);
		const [donor, second] = [...owners];
		if (!donor || second || !this.canBe(donor, row)) return null;
		return { donor, foundBy: 'email' };
	}

	/** People with the same name who could be the one in the row. */
	sameName(row: ContactRow): KnownContact[] {
		return (this.byName.get(donorKey(row.name)) ?? []).filter((donor) => this.canBe(donor, row));
	}

	/** Two different numbers are two people, for example in one household. */
	private canBe(donor: KnownContact, row: ContactRow): boolean {
		return donor.subscriberNumber === '' || row.subscriberNumber === '';
	}

	/** The emails of the row that can be saved for this person, or for a new one. */
	freeEmails(row: ContactRow, donor: KnownContact | null): string[] {
		return row.emails.filter((email) => {
			const [owner] = this.byEmail.get(email.toLowerCase()) ?? [];
			return owner ? owner === donor : !this.isShared(email);
		});
	}
}

interface FoundRow {
	row: ContactRow;
	match: ReturnType<ContactBook['find']>;
	/** Someone with the email of the row and another name, such as the other half of a couple. */
	maybe: KnownContact | null;
}

function findRow(book: ContactBook, row: ContactRow): FoundRow {
	const match = book.find(row);
	const isOtherName =
		match?.foundBy === 'email' &&
		row.name !== '' &&
		donorKey(row.name) !== donorKey(match.donor.name);
	return isOtherName ? { row, match: null, maybe: match.donor } : { row, match, maybe: null };
}

const donorKeys = ({ match }: FoundRow) => (match ? [String(match.donor.id)] : []);

/** Puts a row that nothing speaks against in its place in the plan. */
function placeRow(
	plan: ContactPlan,
	{ row, match, maybe }: FoundRow,
	sameName: KnownContact[]
): void {
	if (match) {
		const update = updateFor(match.donor, row, match.foundBy);
		if (changesSomething(update)) plan.updates.push(update);
		else plan.same += 1;
	} else if (row.name === '') plan.noName += 1;
	else if (maybe) plan.questions.push({ row, foundBy: 'email', donors: [maybe, ...sameName] });
	else if (sameName.length > 0) plan.questions.push({ row, foundBy: 'name', donors: sameName });
	else plan.added.push(row);
}

/** What an import of these rows would add and change. */
export function planContacts(
	rows: readonly ContactRow[],
	donors: readonly KnownContact[]
): ContactPlan {
	const book = new ContactBook(rows, donors);
	const found = rows.map((row) => findRow(book, row));
	const byNumber = groupBy(found, ({ row }) => numberKeys(row));
	const byDonor = groupBy(found, donorKeys);
	const isRepeated = (item: FoundRow) =>
		[
			...numberKeys(item.row).map((key) => byNumber.get(key)),
			...donorKeys(item).map((key) => byDonor.get(key))
		].some((group) => group !== undefined && group.length > 1);

	const repeated = found.filter((item) => isRepeated(item));
	const plan: ContactPlan = {
		added: [],
		updates: [],
		questions: [],
		same: 0,
		noName: 0,
		repeated: [
			...new Set(
				repeated.map(({ row, match }) => match?.donor.name ?? (row.name || row.subscriberNumber))
			)
		],
		emailsLeftOut: []
	};
	const leftOut = new Set<string>();
	// Someone another row found for certain is not asked about again.
	const isFree = (donor: KnownContact) => !byDonor.has(String(donor.id));
	for (const { row, match, ...item } of found.filter((item) => !isRepeated(item))) {
		const maybe = item.maybe && isFree(item.maybe) ? item.maybe : null;
		const emails = book.freeEmails(row, match?.donor ?? maybe);
		for (const email of row.emails) if (!emails.includes(email)) leftOut.add(email.toLowerCase());
		placeRow(plan, { row: { ...row, emails }, match, maybe }, book.sameName(row).filter(isFree));
	}
	plan.emailsLeftOut = [...leftOut];
	return plan;
}

/** The row without the emails that these people have: an email never moves to another person. */
function withoutEmailsOf(donors: readonly KnownContact[], row: ContactRow): ContactRow {
	const taken = new Set(donors.flatMap(emailKeys));
	return { ...row, emails: row.emails.filter((email) => !taken.has(email.toLowerCase())) };
}

/** The plan with the editor's answers, in the order of the questions. */
export function applyAnswers(
	plan: ContactPlan,
	answers: readonly ContactAnswer[]
): Pick<ContactPlan, 'added' | 'updates'> {
	const added = [...plan.added];
	const updates = [...plan.updates];
	for (const [index, { row, foundBy, donors }] of plan.questions.entries()) {
		const answer = answers[index] ?? null;
		if (answer === 'new') added.push(withoutEmailsOf(donors, row));
		const donor = donors.find((item) => item.id === answer);
		if (donor) {
			const others = donors.filter((item) => item !== donor);
			const update = updateFor(donor, withoutEmailsOf(others, row), foundBy);
			if (changesSomething(update)) updates.push(update);
		}
	}
	return { added, updates };
}
