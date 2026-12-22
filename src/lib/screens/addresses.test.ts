// The Import addresses screen against a real SQLite database (docs/screens/address-import.md).
// All names and addresses are fake.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { createTestSql, type TestSql } from '#lib/db/test-sql.ts';
import { AddressesScreen } from './addresses.svelte.ts';

const text = readFileSync(
	path.resolve(import.meta.dirname, '../../../tests/fixtures/addresses.csv'),
	'utf8'
);
const read = (content = text) => Promise.resolve(new TextEncoder().encode(content));
const readFixture = () => read();

let sql: TestSql;
let screen: AddressesScreen;
let backups: number;
const backUp = () => {
	backups += 1;
	return Promise.resolve();
};

beforeEach(() => {
	sql = createTestSql();
	screen = new AddressesScreen(sql);
	backups = 0;
	sql.run(`INSERT INTO donors (id, display_name, subscriber_number, address_line1, address_line2, country)
	         VALUES (1, 'Alex S.', '1001', '8 Old Road', 'Unit 2', 'USA'), (2, 'No Number', NULL, NULL, NULL, NULL)`);
	sql.run(`INSERT INTO donors (id, display_name, subscriber_number, merged_into_id)
	         VALUES (3, 'Devon Merged', '1002', 2)`);
});

function donors() {
	return sql.all(
		'SELECT id, display_name, address_line1, address_line2, city, postal_code, country FROM donors ORDER BY id'
	);
}

describe('AddressesScreen', () => {
	it('previews without saving, then replaces the whole address and never the name', async () => {
		const before = donors();
		await screen.chooseFile('addresses.csv', readFixture);
		await screen.preview();
		expect(screen.step).toMatchObject({ name: 'preview', fileName: 'addresses.csv' });
		expect(donors()).toEqual(before);

		await screen.runImport(backUp);
		expect(screen.step).toEqual({ name: 'done', count: 1 });
		expect(backups).toBe(1);
		expect(donors()).toEqual([
			{
				id: 1,
				display_name: 'Alex S.',
				address_line1: '1 Example Street',
				address_line2: null,
				city: 'Faketown',
				postal_code: '90000',
				country: null
			},
			...before.slice(1)
		]);
	});

	it('H3: waits for the needed columns, and keeps the choice when she goes back', async () => {
		const other = text.replace('Subscriber Number', 'ID').replace('Address Line 1', 'Street');
		await screen.chooseFile('a.csv', () => read(other));
		expect(screen.step.name).toBe('columns');
		expect(screen.matched).toBe(false);
		await screen.preview();
		expect(screen.step.name).toBe('columns');

		screen.match.subscriberNumber = 0;
		screen.match.line1 = 2;
		expect(screen.matched).toBe(true);
		await screen.preview();
		expect(screen.step).toMatchObject({ name: 'preview', plan: { changes: [{ donorId: 1 }] } });

		screen.changeColumns();
		expect(screen.step.name).toBe('columns');
		expect(screen.match).toMatchObject({ subscriberNumber: 0, line1: 2, city: 4 });
	});

	it('H5: explains a file it cannot use', async () => {
		await screen.chooseFile('a.csv', () => read(text.replace('ñ', '\u{FFFD}')));
		expect(screen.step).toEqual({ name: 'unreadable-letters' });
		await screen.chooseFile('addresses.csv', readFixture);
		await screen.preview();
		await screen.chooseFile('a.csv', () => Promise.reject(new Error('gone')));
		expect(screen.step).toEqual({ name: 'choose' });
		expect(screen.error).toBe('The file could not be read. Nothing was saved.');
	});

	it('keeps the preview when the addresses could not be saved', async () => {
		await screen.chooseFile('addresses.csv', readFixture);
		await screen.preview();
		sql.transaction = () => Promise.reject(new Error('disk busy'));
		await screen.runImport(backUp);
		expect(screen.error).toBe('The addresses could not be saved. Nothing was changed.');
		expect(screen.step.name).toBe('preview');
		expect(screen.busy).toBe(false);
	});
});
