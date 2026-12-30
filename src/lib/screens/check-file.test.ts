// "Import checks" with the Record checks screen and a real SQLite database (docs/examples.md D9).
// All names, numbers and amounts are fake.
import { beforeEach, describe, expect, it } from 'vitest';
import { createTestSql, type TestSql } from '#lib/db/test-sql.ts';
import { CheckFile } from './check-file.svelte.ts';
import { ChecksScreen } from './checks.svelte.ts';

const read = (text: string) => () => Promise.resolve(new TextEncoder().encode(text));
const CHECKS =
	'Date,Check number,Name,Amount\n11/12/2026,902,pat example,75\n1/2/2027,903,Sam Sample,50\n';

let sql: TestSql;
let screen: ChecksScreen;
let file: CheckFile;

beforeEach(async () => {
	sql = createTestSql();
	sql.run("INSERT INTO donors (id, display_name) VALUES (7, 'Pat Example')");
	screen = new ChecksScreen(sql);
	await screen.load();
	screen.startBatch();
	file = new CheckFile((checks) => {
		screen.addImported(checks);
	});
});

const stored = () =>
	sql.all(
		`SELECT donor_id, date_local, tax_year, check_number, gross_cents, status
		 FROM payments ORDER BY id`
	);

describe('CheckFile', () => {
	it('D9: fills the deposit, and saves only after she chose what each check was for', async () => {
		expect(await file.choose('checks.csv', read(CHECKS))).toBe(true);
		expect(file.checks).toHaveLength(2);
		file.add();
		expect(file.added).toBe(
			'2 checks added from checks.csv. Not saved yet. Look at each row and choose what the check was for.'
		);
		const draft = screen.draft;
		if (!draft) throw new Error('No deposit is open.');
		expect(draft.rows.map((row) => screen.donorTag(row))).toEqual(['Existing donor', 'New donor']);
		draft.depositDate = '2026-11-21';
		expect(screen.canSave).toBe(false);
		expect(screen.read[0]).toEqual({ kind: 'error', message: 'Choose what the check was for.' });
		expect(stored()).toEqual([]);

		for (const row of draft.rows) screen.pickUse(row, '420');
		await screen.save();
		expect(screen.error).toBe('');
		expect(stored()).toEqual([
			{
				donor_id: 7,
				date_local: '2026-11-12',
				tax_year: 2026,
				check_number: '902',
				gross_cents: 7500,
				status: 'confirmed'
			},
			{
				donor_id: 8,
				date_local: '2027-01-02',
				tax_year: 2027,
				check_number: '903',
				gross_cents: 5000,
				status: 'confirmed'
			}
		]);

		// The same file in another deposit: each check has the note about one entered twice (D7).
		screen.startBatch();
		await file.choose('checks.csv', read(CHECKS));
		file.add();
		expect(screen.repeats.every((note) => note?.includes('is already saved'))).toBe(true);
	});

	it('keeps the rows she typed, and waits for the needed columns', async () => {
		const typed = screen.draft?.rows[0];
		if (!typed) throw new Error('No row.');
		typed.donor = 'Typed Sample';
		await file.choose('a.csv', read(CHECKS.replace('Name', 'Payer')));
		expect(file.matched).toBe(false);
		file.add();
		expect(screen.draft?.rows).toHaveLength(1);
		file.match.donor = 2;
		file.add();
		expect(screen.draft?.rows.map((row) => row.donor)).toEqual([
			'Typed Sample',
			'pat example',
			'Sam Sample'
		]);
	});

	it('ignores a slow read of an earlier file', async () => {
		const slow = Promise.withResolvers<Uint8Array>();
		const broken = Promise.withResolvers<Uint8Array>();
		const a = file.choose('a.csv', () => slow.promise);
		const b = file.choose('b.csv', () => broken.promise);
		expect(await file.choose('c.csv', read(CHECKS))).toBe(true);
		slow.resolve(new TextEncoder().encode('Date\n1'));
		broken.reject(new Error('gone'));
		expect(await Promise.all([a, b])).toEqual([false, false]);
		expect(file.open?.name).toBe('c.csv');
		expect(file.matched).toBe(true);
		expect(file.error).toBe('');
	});

	it('explains a file it cannot use, and adds nothing', async () => {
		expect(await file.choose('a.csv', read('Date,Name\n1,Pe\u{FFFD}a'))).toBe(false);
		expect(file.error).toMatch(/^Some letters in this file cannot be read/);
		expect(await file.choose('a.csv', () => Promise.reject(new Error('gone')))).toBe(false);
		expect(file.error).toBe('The file could not be read. No checks were added.');
		file.add();
		expect(screen.draft?.rows).toHaveLength(1);
	});
});
