// The Import contacts screen against a real SQLite database (docs/screens/contact-import.md).
// All names and addresses are fake.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { createTestSql, type TestSql } from '#lib/db/test-sql.ts';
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
