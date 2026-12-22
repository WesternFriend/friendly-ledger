// Expected values come from docs/examples.md section H. All names and addresses are fake.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	addressRows,
	addressText,
	isMatched,
	matchColumns,
	planAddresses,
	readAddressFile,
	type Address
} from './address-import.ts';
import { spreadsheetFile } from './xlsx-table.test-helper.ts';

const text = readFileSync(
	path.resolve(import.meta.dirname, '../../../tests/fixtures/addresses.csv'),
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
	const file = readAddressFile(bytes);
	if (!file.ok) throw new Error('The file could not be read.');
	return file.table;
}

function rows(bytes: Uint8Array) {
	const read = table(bytes);
	return addressRows(read, matchColumns(read));
}

describe('readAddressFile', () => {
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
		expect(readAddressFile(latin1)).toEqual({ ok: false, reason: 'unreadable_letters' });
	});

	it('H5: cannot read an empty file or an older .xls file', () => {
		expect(() => readAddressFile(csv(''))).toThrow();
		expect(() => readAddressFile(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).toThrow();
	});
});

describe('matchColumns', () => {
	it("H3: chooses only a heading that is the field's own name, once", () => {
		const read = table(csv('ID,NAME,Street,City,City,ZIP Code\n1,a,b,c,d,e\n'));
		const match = matchColumns(read);
		expect(match).toEqual({
			subscriberNumber: null,
			name: 1,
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
		expect(addressRows(read, chosen)).toEqual([
			{ subscriberNumber: '1', name: 'a', address: { ...none, line1: 'b', postalCode: 'e' } }
		]);
	});
});

describe('planAddresses', () => {
	it.each([
		['H2: a CSV file', csv(text)],
		['H4: an Excel file', spreadsheetFile()]
	])('%s changes only donors with one row and a street address', (_, bytes) => {
		const donor = (id: number, name: string, subscriberNumber: string, address = none) => ({
			id,
			name,
			subscriberNumber,
			address
		});
		const plan = planAddresses(rows(bytes), [
			donor(1, 'Alex Sample', '1001', alexAddress),
			donor(2, 'Devon Sample', '1002', { ...none, line1: '8 Old Road', country: 'USA' }),
			donor(3, 'Peña Fictional', '1003'),
			donor(4, 'Taylor Fictional', '1004', alexAddress),
			donor(5, 'Robin Example', '1005')
		]);
		expect(plan).toMatchObject({
			same: 1,
			notInApp: 1,
			noAddress: ['Taylor Fictional'],
			repeated: ['Peña Fictional']
		});
		expect(plan.changes).toHaveLength(1);
		expect(plan.changes[0]).toMatchObject({ donorId: 2, nameInFile: 'Devon Sample' });
		expect(addressText(plan.changes[0]?.after ?? none)).toBe(
			'2 Example Street, Suite 5, Back door, Faketown, OR 00001'
		);
	});

	it('sees a change when only the split into lines is different', () => {
		const file = rows(
			csv('Subscriber number,Address line 1,Address line 2\n1,1 Example Street,Unit 5\n')
		);
		const address = { ...none, line1: '1 Example Street, Unit 5' };
		const plan = planAddresses(file, [{ id: 1, name: 'Alex', subscriberNumber: '1', address }]);
		expect(plan).toMatchObject({ same: 0, changes: [{ donorId: 1 }] });
	});
});
