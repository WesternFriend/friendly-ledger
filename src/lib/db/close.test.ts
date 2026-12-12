// Runs closing, reopening and the Close month screen's data against a real SQLite database
// (docs/screens/close-month.md, examples G1 to G7).

import { beforeEach, describe, expect, it } from 'vitest';
import { previewRow } from '#lib/domain/coded-sheet.ts';
import { markNotIncome } from './categorize.ts';
import { deleteBatch } from './checks.ts';
import { closeMonth, loadClose, MonthNotReady, reopenMonth } from './close.ts';
import { createTestSql, type TestSql } from './test-sql.ts';

let sql: TestSql;
let nextId = 1;

beforeEach(() => {
	sql = createTestSql();
	nextId = 1;
	sql.run('INSERT INTO months (id, year, month) VALUES (1, 2026, 11)');
});

interface Line {
	account: string;
	class: string;
	cents: number;
}

/** A payment of November with its split lines. Fake names only. */
function payment(fields: {
	name: string;
	date: string;
	time?: string;
	gross: number;
	fee?: number;
	status?: string;
	source?: 'paypal' | 'check';
	batch?: number;
	lines?: Line[];
}): number {
	const id = nextId++;
	sql.run('INSERT INTO donors (id, display_name) VALUES (?, ?)', [id, fields.name]);
	sql.run(
		`INSERT INTO payments (id, source, external_id, date_local, time_local, time_zone, tax_year,
		   gross_cents, fee_cents, payer_name_raw, donor_id, status, check_batch_id, month_id)
		 VALUES (?, ?, ?, ?, ?, 'America/Los_Angeles', 2026, ?, ?, ?, ?, ?, ?, 1)`,
		[
			id,
			fields.source ?? 'paypal',
			`FAKE${String(id).padStart(13, '0')}`,
			fields.date,
			fields.time ?? '10:00:00',
			fields.gross,
			fields.fee ?? 0,
			fields.name,
			id,
			fields.status ?? 'confirmed',
			fields.batch ?? null
		]
	);
	for (const [index, line] of (fields.lines ?? []).entries()) {
		sql.run(
			`INSERT INTO allocations (payment_id, account_code, class, amount_cents, source, sort_order)
			 VALUES (?, ?, ?, ?, 'user', ?)`,
			[id, line.account, line.class, line.cents, index]
		);
	}
	return id;
}

/** The G1 Patron split and the G4 payments. */
function november(): void {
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
		name: 'Casey Example',
		date: '2026-11-03',
		time: '09:00:00',
		gross: 1500,
		fee: -79,
		lines: [{ account: '420', class: 'web', cents: 1500 }]
	});
	payment({
		name: 'Ash Example',
		date: '2026-11-02',
		time: '14:00:00',
		gross: 2100,
		fee: -91,
		lines: [{ account: '465', class: 'books', cents: 2100 }]
	});
	payment({
		name: 'Ash Example',
		date: '2026-11-02',
		time: '08:00:00',
		gross: 4000,
		fee: -146,
		status: 'excluded'
	});
}

/** A saved deposit of Nov 21 with one $100.00 check. */
function deposit(): number {
	sql.run(
		`INSERT INTO check_batches (id, deposit_date, expected_total_cents, status)
		 VALUES (1, '2026-11-21', 10000, 'saved')`
	);
	payment({
		name: 'Pat Example',
		date: '2026-11-12',
		gross: 10_000,
		source: 'check',
		batch: 1,
		lines: [{ account: '420', class: 'magazine', cents: 10_000 }]
	});
	return 1;
}

function status(): string | undefined {
	return sql.all<{ status: string }>('SELECT status FROM months WHERE id = 1')[0]?.status;
}

describe('loadClose', () => {
	it('G1, G2, G4: shows the sheet rows of the confirmed PayPal payments, in date order', async () => {
		november();
		deposit();
		const view = await loadClose(sql, 2026, 11);
		expect(view.rows.map((row) => previewRow(row))).toEqual([
			['11/2/2026', 'Ash Example', '465 - books, back list', 'books', '21.00', '-0.91'],
			['11/3/2026', 'Casey Example', '420 - donation', 'web', '15.00', '-0.79'],
			['11/14/2026', 'Margaret Example', '400 - subscription', 'magazine', '45.00', '-2.28'],
			['11/14/2026', ':: split :: Margaret Example', '420 - donation', 'magazine', '45.00', '0.00']
		]);
		expect(view).toMatchObject({
			label: 'November 2026',
			title: 'PayPal November 2026',
			closed: false,
			reasons: [],
			payments: 5,
			toCategorize: 0,
			notIncome: 1,
			deposits: 1,
			totals: {
				accounts: [
					{ accountCode: '400', cents: 4500 },
					{ accountCode: '420', cents: 6000 },
					{ accountCode: '465', cents: 2100 }
				],
				feeCents: -398
			}
		});
		expect(view.accountNames['420']).toBe('Contributions- Individuals');
	});

	it('G6: lists the payments still to categorize, and leaves them out of the preview', async () => {
		november();
		payment({ name: 'Robin Example', date: '2026-11-20', gross: 2500, status: 'suggested' });
		payment({ name: 'Robin Example', date: '2026-11-21', gross: 2500, status: 'needs_decision' });
		const view = await loadClose(sql, 2026, 11);
		expect(view.reasons).toEqual(['2 payments still need to be categorized.']);
		expect(view.rows).toHaveLength(4);
	});

	it('A14: a payment out is a negative row on its expense account, under the payee name (D78)', async () => {
		const payOut = (status: string) => {
			const id = nextId++;
			sql.run(
				`INSERT INTO payments (id, source, external_id, date_local, time_local, time_zone, tax_year,
				   gross_cents, payer_name_raw, is_payment_out, status, month_id)
				 VALUES (?, 'paypal', ?, '2026-11-18', '09:20:00', 'America/Los_Angeles', 2026, -4900,
				   'Sample Web Hosting', 1, ?, 1)`,
				[id, `FAKE${String(id).padStart(13, '0')}`, status]
			);
			return id;
		};
		const open = payOut('needs_decision');
		expect((await loadClose(sql, 2026, 11)).reasons).toEqual([
			'1 payment still needs to be categorized.'
		]);
		sql.run('DELETE FROM payments WHERE id = ?', [open]);

		const id = payOut('confirmed');
		sql.run(
			`INSERT INTO allocations (payment_id, account_code, class, amount_cents, source, sort_order)
			 VALUES (?, '630.41', 'web', -4900, 'user', 0)`,
			[id]
		);
		const view = await loadClose(sql, 2026, 11);
		expect(view.rows.map((row) => previewRow(row))).toEqual([
			[
				'11/18/2026',
				'Sample Web Hosting',
				'630.41 · Maintenance Technical/Web',
				'web',
				'-49.00',
				'0.00'
			]
		]);
		expect(view.totals.accounts).toEqual([{ accountCode: '630.41', cents: -4900 }]);
	});

	it('G7: a month with no payments cannot be closed', async () => {
		expect((await loadClose(sql, 2026, 10)).reasons).toEqual(['October 2026 has no payments yet.']);
		expect((await loadClose(sql, 2026, 11)).reasons).toEqual([
			'November 2026 has no payments yet.'
		]);
	});
});

describe('closeMonth', () => {
	it('G7: closes a categorized month, and reopenMonth opens it again', async () => {
		november();
		await closeMonth(sql, 2026, 11);
		expect(status()).toBe('closed');
		expect(sql.all('SELECT closed_at IS NOT NULL AS stamped FROM months')).toEqual([
			{ stamped: 1 }
		]);
		expect((await loadClose(sql, 2026, 11)).closed).toBe(true);

		await reopenMonth(sql, 2026, 11);
		expect(sql.all('SELECT status, closed_at FROM months')).toEqual([
			{ status: 'open', closed_at: null }
		]);
	});

	it('G7: a closed month refuses changes to its payments and deposits until reopened', async () => {
		november();
		const batch = deposit();
		await closeMonth(sql, 2026, 11);
		await expect(markNotIncome(sql, 2)).rejects.toThrow(
			'This month is closed. Reopen it to change a payment.'
		);
		await expect(deleteBatch(sql, batch)).rejects.toThrow(
			'November 2026 is closed. Reopen it to change this deposit.'
		);
		await reopenMonth(sql, 2026, 11);
		await markNotIncome(sql, 2);
		expect(sql.all('SELECT status FROM payments WHERE id = 2')).toEqual([{ status: 'excluded' }]);
	});

	it('G6: refuses a month with payments to do, and changes nothing', async () => {
		november();
		payment({ name: 'Robin Example', date: '2026-11-20', gross: 2500, status: 'suggested' });
		const refused = closeMonth(sql, 2026, 11);
		await expect(refused).rejects.toBeInstanceOf(MonthNotReady);
		await expect(refused).rejects.toMatchObject({
			reasons: ['1 payment still needs to be categorized.']
		});
		expect(status()).toBe('open');
	});

	it('closing a closed month changes nothing', async () => {
		november();
		await closeMonth(sql, 2026, 11);
		const before = sql.all('SELECT closed_at FROM months');
		await closeMonth(sql, 2026, 11);
		expect(sql.all('SELECT closed_at FROM months')).toEqual(before);
	});
});
