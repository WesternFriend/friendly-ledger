// Exports a fake tax year against a real SQLite database and reads the file back
// (docs/screens/letters.md, example J1, decision D79).

import { beforeEach, describe, expect, it } from 'vitest';
import { yearSheetData } from '#lib/domain/year-export.ts';
import { columnName, writeXlsx } from '#lib/domain/xlsx.ts';
import { readXlsx } from '#lib/domain/xlsx-reader.test-helper.ts';
import { createTestSql, type TestSql } from './test-sql.ts';
import { loadYearExport } from './year-export.ts';

let sql: TestSql;
let nextId = 1;

interface Line {
	account: string;
	class: string;
	cents: number;
}

/** A payment with its split lines. Fake names only. */
function payment(fields: {
	name: string;
	/** A payment out (D78): no donor, the payee's name from PayPal. */
	paymentOut?: boolean;
	date: string;
	taxYear?: number;
	gross: number;
	fee?: number;
	status?: string;
	source?: 'paypal' | 'check';
	checkNumber?: string;
	lines?: Line[];
}): void {
	const id = nextId++;
	if (!fields.paymentOut) {
		sql.run('INSERT INTO donors (id, display_name) VALUES (?, ?)', [id, fields.name]);
	}
	sql.run(
		`INSERT INTO payments (id, source, external_id, date_local, time_local, time_zone, tax_year,
		   gross_cents, fee_cents, payer_name_raw, donor_id, status, check_number, is_payment_out)
		 VALUES (?, ?, ?, ?, '10:00:00', 'America/Los_Angeles', ?, ?, ?, ?, ?, ?, ?, ?)`,
		[
			id,
			fields.source ?? 'paypal',
			`FAKE${String(id).padStart(13, '0')}`,
			fields.date,
			fields.taxYear ?? 2026,
			fields.gross,
			fields.fee ?? 0,
			fields.name,
			fields.paymentOut ? null : id,
			fields.status ?? 'confirmed',
			fields.checkNumber ?? null,
			fields.paymentOut ? 1 : 0
		]
	);
	for (const [index, line] of (fields.lines ?? []).entries()) {
		sql.run(
			`INSERT INTO allocations (payment_id, account_code, class, amount_cents, source, sort_order)
			 VALUES (?, ?, ?, ?, 'user', ?)`,
			[id, line.account, line.class, line.cents, index]
		);
	}
}

/** The J1 year. */
function fixtureYear(): void {
	payment({
		name: 'Margaret Example',
		date: '2026-11-14',
		gross: 9000,
		fee: -228,
		lines: [
			{ account: '400', class: 'magazine', cents: 4500 },
			{ account: '420', class: 'magazine', cents: 4500 }
		]
	});
	payment({
		name: 'Jordan Example',
		source: 'check',
		checkNumber: '1042',
		date: '2026-03-02',
		gross: 12_000,
		lines: [
			{ account: '400', class: 'magazine', cents: 4500 },
			{ account: '420', class: 'magazine', cents: 7500 }
		]
	});
	payment({
		name: 'Fake Hosting Co',
		paymentOut: true,
		date: '2026-06-10',
		gross: -2500,
		lines: [{ account: '630.42', class: 'web', cents: -2500 }]
	});
	payment({
		name: 'Casey Example',
		date: '2026-11-25',
		gross: -1500,
		lines: [{ account: '420', class: 'web', cents: -1500 }]
	});
	payment({
		name: 'Ash Example',
		date: '2026-07-01',
		gross: 4000,
		fee: -146,
		status: 'excluded'
	});
	payment({
		name: 'Robin Example',
		date: '2026-08-01',
		gross: 3000,
		fee: -117,
		status: 'suggested',
		lines: [{ account: '420', class: 'web', cents: 3000 }]
	});
	payment({
		name: 'Sam Sample',
		date: '2025-12-31',
		taxYear: 2025,
		gross: 5000,
		lines: [{ account: '420', class: 'web', cents: 5000 }]
	});
}

beforeEach(() => {
	sql = createTestSql();
	nextId = 1;
	fixtureYear();
});

describe('J1: the year export', () => {
	it('has one row per split line of each confirmed payment of the year, in date order', async () => {
		const rows = await loadYearExport(sql, 2026);
		expect(rows).toEqual([
			{
				date: '2026-03-02',
				source: 'Check',
				name: 'Jordan Example',
				account: '400 · Subscriptions',
				class: 'magazine',
				amountCents: 4500,
				feeCents: 0,
				checkNumber: '1042'
			},
			{
				date: '2026-03-02',
				source: 'Check',
				name: 'Jordan Example',
				account: '420 · Contributions- Individuals',
				class: 'magazine',
				amountCents: 7500,
				feeCents: 0,
				checkNumber: '1042'
			},
			{
				date: '2026-06-10',
				source: 'PayPal',
				name: 'Fake Hosting Co',
				account: '630.42 · misc online service fees',
				class: 'web',
				amountCents: -2500,
				feeCents: 0,
				checkNumber: ''
			},
			{
				date: '2026-11-14',
				source: 'PayPal',
				name: 'Margaret Example',
				account: '400 · Subscriptions',
				class: 'magazine',
				amountCents: 4500,
				feeCents: -228,
				checkNumber: ''
			},
			{
				date: '2026-11-14',
				source: 'PayPal',
				name: 'Margaret Example',
				account: '420 · Contributions- Individuals',
				class: 'magazine',
				amountCents: 4500,
				feeCents: 0,
				checkNumber: ''
			},
			{
				date: '2026-11-25',
				source: 'PayPal',
				name: 'Casey Example',
				account: '420 · Contributions- Individuals',
				class: 'web',
				amountCents: -1500,
				feeCents: 0,
				checkNumber: ''
			}
		]);
	});

	it('writes the file with date cells, two-decimal money and the totals of J1', async () => {
		const bytes = writeXlsx(yearSheetData(2026, await loadYearExport(sql, 2026)));
		const { sheetName, cells } = readXlsx(bytes);
		const row = (number: number): string[] =>
			[0, 1, 2, 3, 4, 5, 6, 7].map(
				(index) => cells.get(`${columnName(index)}${number}`)?.value ?? ''
			);

		expect(sheetName).toBe('Payments 2026');
		expect(row(1)).toEqual([
			'Date',
			'Source',
			'Name',
			'Account',
			'Class',
			'Amount',
			'Fee',
			'Check number'
		]);
		// Dates are Excel serial numbers: 46083 is March 2, 2026.
		expect(row(2)).toEqual([
			'46083',
			'Check',
			'Jordan Example',
			'400 · Subscriptions',
			'magazine',
			'45.00',
			'0.00',
			'1042'
		]);
		expect(row(4)).toEqual([
			'46183',
			'PayPal',
			'Fake Hosting Co',
			'630.42 · misc online service fees',
			'web',
			'-25.00',
			'0.00',
			''
		]);
		expect(row(5).slice(5, 7)).toEqual(['45.00', '-2.28']);
		expect(row(8)).toEqual(['', '', '', '', '', '', '', '']);
		expect(cells.get('A2')).toMatchObject({ type: 'number', format: 'm/d/yyyy' });
		expect(cells.get('F2')).toMatchObject({ type: 'number', format: '0.00' });
		expect(cells.get('G5')).toMatchObject({ type: 'number', format: '0.00' });

		const total = (column: string): number =>
			[2, 3, 4, 5, 6, 7].reduce(
				(sum, number) => sum + Number(cells.get(`${column}${number}`)?.value.replace('.', '')),
				0
			);
		expect(total('F')).toBe(17_000);
		expect(total('G')).toBe(-228);
	});

	it('leaves out other tax years', async () => {
		const rows = await loadYearExport(sql, 2025);
		expect(rows.map((row) => [row.name, row.amountCents])).toEqual([['Sam Sample', 5000]]);
	});
});
