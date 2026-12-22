// Expected values come from docs/examples.md section H. All names and addresses are fake.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { addressText, parseAddresses, planAddresses, type Address } from './address-csv.ts';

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

function rows() {
	const file = parseAddresses(text);
	if (!file.ok) throw new Error('The fixture could not be read.');
	return file.rows;
}

describe('parseAddresses', () => {
	it('reads the headings in any capitals, ignores other columns and skips empty rows', () => {
		expect(rows()).toHaveLength(6);
		expect(rows()[1]).toEqual({
			subscriberNumber: '1002',
			name: 'Devon Sample',
			address: {
				line1: '2 Example Street, Suite 5',
				line2: 'Back door',
				city: 'Faketown',
				state: 'OR',
				postalCode: '00001',
				country: ''
			}
		});
	});

	it('H3: names the missing headings', () => {
		expect(parseAddresses('Number,Name,City,State\n1,Alex Sample,Faketown,CA\n')).toEqual({
			ok: false,
			reason: 'missing_columns',
			columns: ['Subscriber number', 'Address line 1', 'ZIP code']
		});
		expect(parseAddresses('')).toMatchObject({ ok: false, reason: 'missing_columns' });
	});

	it('H3: refuses a file whose accented letters are lost', () => {
		expect(parseAddresses(text.replaceAll('ñ', '\u{FFFD}'))).toEqual({
			ok: false,
			reason: 'unreadable_letters'
		});
	});
});

describe('planAddresses', () => {
	it('H2: changes only donors with one row and a street address', () => {
		const donor = (id: number, name: string, subscriberNumber: string, address = none) => ({
			id,
			name,
			subscriberNumber,
			address
		});
		const plan = planAddresses(rows(), [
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
});
