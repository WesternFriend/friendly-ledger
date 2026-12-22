// Expected values come from docs/examples.md section H. All names and addresses are fake.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	applyAnswers,
	contactRows,
	addressText,
	isMatched,
	matchColumns,
	planContacts,
	readContactFile,
	type Address,
	type KnownContact
} from './contact-import.ts';
import { spreadsheetFile } from './xlsx-table.test-helper.ts';

const text = readFileSync(
	path.resolve(import.meta.dirname, '../../../tests/fixtures/contacts.csv'),
	'utf8'
);
const none: Address = { line1: '', line2: '', city: '', state: '', postalCode: '', country: '' };
const alexAddress: Address = {
	...none,
	line1: '1 Example Street',
	city: 'Faketown',
	state: 'CA',
	postalCode: '90000'
};

const csv = (content: string) => new TextEncoder().encode(content);

function table(bytes: Uint8Array) {
	const file = readContactFile(bytes);
	if (!file.ok) throw new Error('The file could not be read.');
	return file.table;
}

function rows(bytes: Uint8Array) {
	const read = table(bytes);
	return contactRows(read, matchColumns(read));
}

describe('readContactFile', () => {
	it('reads the rows and columns that hold anything', () => {
		const read = table(csv(`,\n${text}`));
		expect(read.rows).toHaveLength(6);
		expect(read.columns.map((column) => column.label)).toEqual([
			'Subscriber Number',
			'Name',
			'Address Line 1',
			'Address Line 2',
			'City',
			'State',
			'Zip Code',
			'Country',
			'Notes'
		]);
	});

	it('names a column without a heading by its letter, and leaves out an empty one', () => {
		expect(table(csv('ID,,\n1,,Faketown\n')).columns).toEqual([
			{ index: 0, label: 'ID' },
			{ index: 2, label: 'Column C' }
		]);
	});

	it('puts a cell with line breaks on one line', () => {
		expect(table(csv('Street\n" 1 Example  Street\r\n Unit 2\n"\n')).rows).toEqual([
			['1 Example Street, Unit 2']
		]);
	});

	it('H5: refuses a file whose accented letters are lost', () => {
		const latin1 = new Uint8Array(Buffer.from(text, 'latin1'));
		expect(readContactFile(latin1)).toEqual({ ok: false, reason: 'unreadable_letters' });
	});

	it('H5: cannot read an empty file or an older .xls file', () => {
		expect(() => readContactFile(csv(''))).toThrow();
		expect(() => readContactFile(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).toThrow();
	});
});

describe('matchColumns', () => {
	it("H3: chooses only a heading that is the field's own name, once", () => {
		const read = table(csv('ID,NAME,Street,City,City,ZIP Code\n1,a,b,c,d,e\n'));
		const match = matchColumns(read);
		expect(match).toEqual({
			subscriberNumber: null,
			name: 1,
			email: null,
			line1: null,
			line2: null,
			city: null,
			state: null,
			postalCode: 5,
			country: null
		});
		expect(isMatched(match)).toBe(false);
		const chosen = { ...match, subscriberNumber: 0, line1: 2 };
		expect(isMatched(chosen)).toBe(true);
		expect(contactRows(read, chosen)).toEqual([
			{
				subscriberNumber: '1',
				name: 'a',
				emails: [],
				address: { ...none, line1: 'b', postalCode: 'e' }
			}
		]);
	});
});

let nextId = 0;
function person(name: string, details: Partial<KnownContact> = {}): KnownContact {
	nextId += 1;
	return { id: nextId, name, subscriberNumber: '', emails: [], address: none, ...details };
}

/** Rows of number, name, email and street. */
function sheet(...lines: string[]) {
	return rows(csv(['Subscriber number,Name,Email,Address line 1', ...lines].join('\n')));
}

describe('planContacts', () => {
	it.each([
		['H2: a CSV file', csv(text)],
		['H4: an Excel file', spreadsheetFile()]
	])('%s finds donors by number and adds the others', (_, bytes) => {
		const devon = person('Devon Sample', {
			subscriberNumber: '1002',
			address: { ...none, line1: '8 Old Road', country: 'USA' }
		});
		const plan = planContacts(rows(bytes), [
			person('Alex Sample', { subscriberNumber: '1001', address: alexAddress }),
			devon,
			person('Peña Fictional', { subscriberNumber: '1003' }),
			person('Taylor Fictional', { subscriberNumber: '1004', address: alexAddress }),
			person('Robin Example', { subscriberNumber: '1005' })
		]);
		expect(plan).toMatchObject({ same: 2, noName: 0, repeated: ['Peña Fictional'], questions: [] });
		expect(plan.added.map((row) => row.name)).toEqual(['Nobody Example']);
		expect(plan.updates).toHaveLength(1);
		expect(plan.updates[0]).toMatchObject({ donor: devon, foundBy: 'number', emails: [] });
		expect(addressText(plan.updates[0]?.address ?? none)).toBe(
			'2 Example Street, Suite 5, Back door, Faketown, OR 00001'
		);
	});

	it('sees a change when only the split into lines is different', () => {
		const file = rows(
			csv('Subscriber number,Name,Address line 1,Address line 2\n1,Alex,1 Example Street,Unit 5\n')
		);
		const address = { ...none, line1: '1 Example Street, Unit 5' };
		const plan = planContacts(file, [person('Alex', { subscriberNumber: '1', address })]);
		expect(plan).toMatchObject({ same: 0, updates: [{ subscriberNumber: null }] });
	});

	it('H6: finds a PayPal donor by email and gives the number, address and new email', () => {
		const alex = person('Alex Sample', { emails: ['alex@example.com'] });
		const plan = planContacts(
			sheet('1001,alex sample,ALEX@example.com; alex@example.org,1 Example Street'),
			[alex]
		);
		expect(plan).toMatchObject({ added: [], questions: [], emailsLeftOut: [] });
		expect(plan.updates).toEqual([
			{
				donor: alex,
				nameInFile: 'alex sample',
				foundBy: 'email',
				subscriberNumber: '1001',
				emails: ['alex@example.org'],
				address: { ...none, line1: '1 Example Street' }
			}
		]);
	});

	it('H7: only asks about a person with the same name', () => {
		const alex = person('Alex Sample', { emails: ['alex@example.com'] });
		const other = person('Alex Sample', { subscriberNumber: '7' });
		const plan = planContacts(sheet('1001,alex sample,other@example.org,1 Example Street'), [
			alex,
			other
		]);
		expect(plan).toMatchObject({ added: [], updates: [] });
		// The one with another number is somebody else.
		expect(plan.questions.map((question) => question.donors)).toEqual([[alex]]);

		expect(applyAnswers(plan, [null])).toEqual({ added: [], updates: [] });
		expect(applyAnswers(plan, ['new']).added).toHaveLength(1);
		expect(applyAnswers(plan, [alex.id]).updates).toMatchObject([
			{ donor: alex, foundBy: 'name', subscriberNumber: '1001', emails: ['other@example.org'] }
		]);
	});

	it('H10: asks when the email is found but the name is different', () => {
		const robin = person('Robin Example', { emails: ['home@example.com'] });
		const sam = person('Sam Example');
		const plan = planContacts(sheet('2,Sam Example,home@example.com sam@example.com,2 Road'), [
			robin,
			sam
		]);
		expect(plan).toMatchObject({ added: [], updates: [], emailsLeftOut: [] });
		expect(plan.questions).toMatchObject([{ foundBy: 'email', donors: [robin, sam] }]);

		expect(applyAnswers(plan, [null])).toEqual({ added: [], updates: [] });
		expect(applyAnswers(plan, [robin.id]).updates).toMatchObject([
			{ donor: robin, subscriberNumber: '2', emails: ['sam@example.com'] }
		]);
		// Robin's email never moves to somebody else.
		expect(applyAnswers(plan, ['new']).added).toMatchObject([{ emails: ['sam@example.com'] }]);
		expect(applyAnswers(plan, [sam.id]).updates).toMatchObject([
			{ donor: sam, emails: ['sam@example.com'] }
		]);
	});

	it('H10: the row of the person who has the email still finds them', () => {
		const robin = person('Robin Example', { emails: ['home@example.com'] });
		const file = sheet('1,Robin Example,,', '2,Sam Example,home@example.com,');
		expect(planContacts(file, [robin]).questions).toMatchObject([
			{ foundBy: 'name', donors: [robin] },
			{ foundBy: 'email', donors: [robin] }
		]);
		// Once Robin has the number, Sam is somebody else.
		const known = planContacts(file, [{ ...robin, subscriberNumber: '1' }]);
		expect(known).toMatchObject({
			questions: [],
			same: 1,
			added: [{ name: 'Sam Example', emails: [] }],
			emailsLeftOut: ['home@example.com']
		});
	});

	it('H10: a row without a name that is found by email is not a question', () => {
		const robin = person('Robin Example', { emails: ['home@example.com'] });
		const plan = planContacts(sheet('1,,home@example.com,'), [robin]);
		expect(plan).toMatchObject({ questions: [], updates: [{ donor: robin }] });
	});

	it('H8: two people with one email are both added, without the email', () => {
		const plan = planContacts(
			sheet('1,Robin Example,home@example.com,', '2,Sam Example,home@example.com,'),
			[person('Robin Example', { emails: ['home@example.com'] })]
		);
		expect(plan.emailsLeftOut).toEqual(['home@example.com']);
		expect(plan.added).toMatchObject([{ name: 'Sam Example', emails: [] }]);
		expect(plan.questions).toHaveLength(1);
	});

	it('H8: an email never moves to another person, and two numbers are two people', () => {
		const robin = person('Robin Example', { subscriberNumber: '1', emails: ['home@example.com'] });
		const plan = planContacts(sheet('2,Sam Example,home@example.com,'), [robin]);
		expect(plan).toMatchObject({
			updates: [],
			added: [{ name: 'Sam Example', emails: [] }],
			emailsLeftOut: ['home@example.com']
		});
	});

	it('saves nothing for a number on two rows, or for two rows that find one person', () => {
		const lee = person('Lee Imaginary', { emails: ['lee@example.com', 'lee@example.org'] });
		const plan = planContacts(
			sheet(
				'5,New One,,',
				'5,New Two,,',
				'6,Lee Imaginary,lee@example.com,',
				'7,Lee Imaginary,lee@example.org,',
				'8,,,'
			),
			[lee]
		);
		expect(plan).toMatchObject({ added: [], updates: [], questions: [], noName: 1 });
		expect(plan.repeated).toEqual(['New One', 'New Two', 'Lee Imaginary']);
	});
});
