// The Import contacts screen against a real SQLite database (docs/screens/contact-import.md).
// All names and addresses are fake.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { loadDonor, saveDonor } from '#lib/db/donors.ts';
import { createTestSql, type TestSql } from '#lib/db/test-sql.ts';
import { writeXlsx, type Cell } from '#lib/domain/xlsx.ts';
import { ContactsScreen } from './contacts.svelte.ts';

const text = readFileSync(
	path.resolve(import.meta.dirname, '../../../tests/fixtures/contacts.csv'),
	'utf8'
);
const read = (content = text) => Promise.resolve(new TextEncoder().encode(content));
const readFixture = () => read();

let sql: TestSql;
let screen: ContactsScreen;
let backups: number;
const backUp = () => {
	backups += 1;
	return Promise.resolve();
};

beforeEach(() => {
	sql = createTestSql();
	screen = new ContactsScreen(sql);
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

/** The Excel file of H11. The numbers are number cells, as when she types them in Excel. */
function addressList(): Uint8Array {
	const text = (value: string): Cell => ({ kind: 'text', text: value });
	return writeXlsx({
		name: 'Addresses',
		columns: ['Subscriber number', 'Name', 'Address line 1'],
		rows: [
			[{ kind: 'cents', cents: 100_100 }, text('Example, Pat'), text('1 Example Street')],
			[{ kind: 'cents', cents: 100_200 }, text('Samuel Sample'), text('2 Example Street')],
			[{ kind: 'cents', cents: 100_300 }, text('Lee Contact'), text('3 Example Street')]
		]
	});
}

describe('ContactsScreen', () => {
	it('previews without saving, then adds and updates, and never changes a name', async () => {
		const before = donors();
		await screen.chooseFile('contacts.csv', readFixture);
		await screen.preview();
		expect(screen.step).toMatchObject({ name: 'preview', fileName: 'contacts.csv' });
		expect(donors()).toEqual(before);

		await screen.runImport(backUp);
		// Devon's number is on a merged donor, which does not count. Devon, Taylor and Nobody are new.
		expect(screen.step).toEqual({ name: 'done', added: 3, updated: 1 });
		expect(backups).toBe(1);
		expect(donors().slice(0, 3)).toEqual([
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

		// The same file again changes nothing.
		await screen.chooseFile('contacts.csv', readFixture);
		await screen.preview();
		expect(screen.result).toEqual({ added: [], updates: [] });
	});

	it('H6 and H7: saves emails, and a row with the same name only after an answer', async () => {
		sql.run("INSERT INTO donor_emails (donor_id, email) VALUES (2, 'no@example.com')");
		const file = [
			'Subscriber number,Name,Email',
			'1,No Number,other@example.org',
			'2,New Person,new@example.com new@example.org'
		].join('\n');
		await screen.chooseFile('a.csv', () => read(file));
		await screen.preview();
		expect(screen.answers).toEqual([null]);
		expect(screen.result).toMatchObject({ added: [{ name: 'New Person' }], updates: [] });

		screen.answers[0] = 2;
		expect(screen.isTaken(2, 0)).toBe(false);
		expect(screen.isTaken(2, 1)).toBe(true);
		await screen.runImport(backUp);
		expect(screen.step).toEqual({ name: 'done', added: 1, updated: 1 });
		expect(
			sql.all(
				`SELECT display_name AS name, subscriber_number AS number, email FROM donor_emails
				 JOIN donors ON donors.id = donor_id ORDER BY donor_emails.id`
			)
		).toEqual([
			{ name: 'No Number', number: '1', email: 'no@example.com' },
			{ name: 'New Person', number: '2', email: 'new@example.com' },
			{ name: 'New Person', number: '2', email: 'new@example.org' },
			{ name: 'No Number', number: '1', email: 'other@example.org' }
		]);
	});

	it('H11: links the address list to the numbers typed on the Donor pages', async () => {
		sql = createTestSql();
		screen = new ContactsScreen(sql);
		sql.run(`INSERT INTO donors (id, display_name)
		         VALUES (1, 'Pat Q Example'), (2, 'sam sample'), (3, 'Robin Placeholder')`);
		sql.run(`INSERT INTO payments (donor_id, source, date_local, tax_year, gross_cents, time_zone)
		         VALUES (1, 'paypal', '2026-11-12', 2026, 7500, 'America/Los_Angeles')`);
		for (const [id, subscriberNumber] of [
			[1, '1001'],
			[2, '1002']
		] as const) {
			const donor = await loadDonor(sql, id, 2026);
			if (!donor) throw new Error('No donor.');
			expect(await saveDonor(sql, id, { ...donor.fields, subscriberNumber })).toEqual({ ok: true });
		}
		const readList = () => Promise.resolve(addressList());

		await screen.chooseFile('list.xlsx', readList);
		await screen.preview();
		expect(screen.result.updates.map((update) => update.foundBy)).toEqual(['number', 'number']);
		await screen.runImport(backUp);
		expect(screen.step).toEqual({ name: 'done', added: 1, updated: 2 });
		expect(
			sql.all(`SELECT id, display_name AS name, subscriber_number AS number, address_line1 AS street,
			                (SELECT COUNT(*) FROM payments WHERE donor_id = donors.id) AS payments
			         FROM donors ORDER BY id`)
		).toEqual([
			{ id: 1, name: 'Pat Q Example', number: '1001', street: '1 Example Street', payments: 1 },
			{ id: 2, name: 'sam sample', number: '1002', street: '2 Example Street', payments: 0 },
			{ id: 3, name: 'Robin Placeholder', number: null, street: null, payments: 0 },
			{ id: 4, name: 'Lee Contact', number: '1003', street: '3 Example Street', payments: 0 }
		]);

		await screen.chooseFile('list.xlsx', readList);
		await screen.preview();
		expect(screen.result).toEqual({ added: [], updates: [] });
	});

	it('H3: waits for the needed columns, and keeps the choice when she goes back', async () => {
		const other = text.replace('Subscriber Number', 'ID').replace('Name', 'Person');
		await screen.chooseFile('a.csv', () => read(other));
		expect(screen.step.name).toBe('columns');
		expect(screen.matched).toBe(false);
		await screen.preview();
		expect(screen.step.name).toBe('columns');

		screen.match.subscriberNumber = 0;
		screen.match.name = 1;
		expect(screen.matched).toBe(true);
		await screen.preview();
		expect(screen.step).toMatchObject({
			name: 'preview',
			plan: { updates: [{ donor: { id: 1 } }] }
		});

		screen.changeColumns();
		expect(screen.step.name).toBe('columns');
		expect(screen.match).toMatchObject({ subscriberNumber: 0, name: 1, city: 4 });
	});

	it('H5: explains a file it cannot use', async () => {
		await screen.chooseFile('a.csv', () => read(text.replace('ñ', '\u{FFFD}')));
		expect(screen.step).toEqual({ name: 'unreadable-letters' });
		await screen.chooseFile('contacts.csv', readFixture);
		await screen.preview();
		await screen.chooseFile('a.csv', () => Promise.reject(new Error('gone')));
		expect(screen.step).toEqual({ name: 'choose' });
		expect(screen.error).toBe('The file could not be read. Nothing was saved.');
	});

	it('keeps the preview when the addresses could not be saved', async () => {
		await screen.chooseFile('contacts.csv', readFixture);
		await screen.preview();
		sql.transaction = () => Promise.reject(new Error('disk busy'));
		await screen.runImport(backUp);
		expect(screen.error).toBe('The contacts could not be saved. Nothing was changed.');
		expect(screen.step.name).toBe('preview');
		expect(screen.busy).toBe(false);
	});
});
