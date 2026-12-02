// Runs the deposit batch functions against a real SQLite database (docs/screens/checks.md).

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { CheckEntry } from '#lib/domain/checks.ts';
import { countTodo, listMonths, listPayments } from './categorize.ts';
import { deleteBatch, listBatches, loadBatch, loadCheckChoices, saveBatch } from './checks.ts';
import { loadHome } from './home.ts';
import { prepareImport, saveImport } from './import.ts';
import { createTestSql, type TestSql } from './test-sql.ts';

const FIXTURE = path.resolve(import.meta.dirname, '../../../tests/fixtures/paypal-statement.csv');

let sql: TestSql;

beforeEach(() => {
	sql = createTestSql();
});

function entry(values: Partial<CheckEntry> = {}): CheckEntry {
	return {
		dateLocal: '2026-11-12',
		donorName: 'Pat Example',
		checkNumber: '902',
		amountCents: 7500,
		accountCode: '420',
		...values
	};
}

const november = { id: null, depositDate: '2026-11-21', expectedCents: 12_500 };

function count(table: string, where = '1 = 1'): number {
	return sql.all<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`)[0]?.n ?? 0;
}

describe('saveBatch', () => {
	it('stores each check as a confirmed payment with one split line', async () => {
		const id = await saveBatch(sql, {
			...november,
			entries: [
				entry(),
				entry({
					donorName: 'Fake Friends Meeting',
					amountCents: 5000,
					accountCode: '420.2',
					checkNumber: null
				})
			]
		});
		expect(
			sql.all(
				`SELECT payments.source, payments.date_local, payments.tax_year, payments.gross_cents,
				        payments.fee_cents, payments.currency, payments.check_number, payments.status,
				        payments.time_zone, donors.display_name AS donor, months.year, months.month,
				        allocations.account_code, allocations.class, allocations.amount_cents,
				        allocations.source AS line_source
				 FROM payments JOIN donors ON donors.id = payments.donor_id
				 JOIN months ON months.id = payments.month_id
				 JOIN allocations ON allocations.payment_id = payments.id
				 WHERE payments.check_batch_id = ? ORDER BY payments.id`,
				[id]
			)
		).toEqual([
			{
				source: 'check',
				date_local: '2026-11-12',
				tax_year: 2026,
				gross_cents: 7500,
				fee_cents: 0,
				currency: 'USD',
				check_number: '902',
				status: 'confirmed',
				time_zone: 'America/Los_Angeles',
				donor: 'Pat Example',
				year: 2026,
				month: 11,
				account_code: '420',
				class: 'magazine',
				amount_cents: 7500,
				line_source: 'user'
			},
			{
				source: 'check',
				date_local: '2026-11-12',
				tax_year: 2026,
				gross_cents: 5000,
				fee_cents: 0,
				currency: 'USD',
				check_number: null,
				status: 'confirmed',
				time_zone: 'America/Los_Angeles',
				donor: 'Fake Friends Meeting',
				year: 2026,
				month: 11,
				account_code: '420.2',
				class: null,
				amount_cents: 5000,
				line_source: 'user'
			}
		]);
		expect(await listBatches(sql)).toEqual([
			{ id, depositDate: '2026-11-21', expectedCents: 12_500, totalCents: 12_500, checks: 2 }
		]);
	});

	it('takes the tax year from the check and the month from the deposit', async () => {
		await saveBatch(sql, {
			id: null,
			depositDate: '2027-01-05',
			expectedCents: 7500,
			entries: [entry({ dateLocal: '2026-12-28' })]
		});
		expect(
			sql.all(
				`SELECT payments.tax_year, months.year, months.month FROM payments
				 JOIN months ON months.id = payments.month_id`
			)
		).toEqual([{ tax_year: 2026, year: 2027, month: 1 }]);
	});

	it('uses a stored donor with the same name, in any capitals, and creates the others once', async () => {
		sql.run("INSERT INTO donors (id, display_name) VALUES (7, 'Pat Example')");
		await saveBatch(sql, {
			...november,
			entries: [
				entry({ donorName: 'pat example' }),
				entry({ donorName: 'New Person', amountCents: 2500 }),
				entry({ donorName: 'New Person', amountCents: 2500 })
			]
		});
		expect(count('donors')).toBe(2);
		expect(count('payments', 'donor_id = 7')).toBe(1);
		// A name with an accent matches too: SQLite alone would not fold its capitals.
		sql.run("INSERT INTO donors (id, display_name) VALUES (50, 'Émile Example')");
		await saveBatch(sql, {
			id: null,
			depositDate: '2026-11-28',
			expectedCents: 7500,
			entries: [entry({ donorName: 'émile example' })]
		});
		expect(count('payments', 'donor_id = 50')).toBe(1);
		expect(
			count('payments', "donor_id = (SELECT id FROM donors WHERE display_name = 'New Person')")
		).toBe(2);
	});

	it('saving again replaces the checks and leaves no donor from a mistyped name', async () => {
		const id = await saveBatch(sql, {
			...november,
			entries: [entry({ donorName: 'Pet Example' })]
		});
		await saveBatch(sql, {
			id,
			depositDate: '2026-11-22',
			expectedCents: 7500,
			entries: [entry()]
		});
		expect(sql.all('SELECT display_name FROM donors')).toEqual([{ display_name: 'Pat Example' }]);
		expect(count('payments')).toBe(1);
		expect(count('allocations')).toBe(1);
		expect(await loadBatch(sql, id)).toEqual({
			id,
			depositDate: '2026-11-22',
			expectedCents: 7500,
			totalCents: 7500,
			checks: 1,
			entries: [entry()]
		});
	});

	it('keeps a donor that has other payments or an email', async () => {
		await importFixture();
		const [donor] = sql.all<{ name: string }>(
			`SELECT display_name AS name FROM donors
			 WHERE id IN (SELECT donor_id FROM donor_emails) ORDER BY id LIMIT 1`
		);
		const donors = count('donors');
		const id = await saveBatch(sql, {
			...november,
			entries: [entry({ donorName: donor?.name ?? '' })]
		});
		expect(count('donors')).toBe(donors);
		await deleteBatch(sql, id);
		expect(count('donors')).toBe(donors);
	});

	it('saves nothing when a check has an account that does not exist', async () => {
		await expect(
			saveBatch(sql, { ...november, entries: [entry(), entry({ accountCode: '999' })] })
		).rejects.toThrow();
		expect(count('check_batches')).toBe(0);
		expect(count('payments')).toBe(0);
		expect(count('donors')).toBe(0);
	});

	it('needs a deposit date and a check', async () => {
		await expect(saveBatch(sql, { ...november, entries: [] })).rejects.toThrow(
			'Enter at least one check.'
		);
		await expect(
			saveBatch(sql, { ...november, depositDate: '', entries: [entry()] })
		).rejects.toThrow('Enter the deposit date.');
	});

	it('does not change a closed month', async () => {
		const id = await saveBatch(sql, { ...november, entries: [entry()] });
		sql.run("UPDATE months SET status = 'closed' WHERE year = 2026 AND month = 11");
		const message = 'November 2026 is closed. Reopen it to change this deposit batch.';
		await expect(saveBatch(sql, { ...november, entries: [entry()] })).rejects.toThrow(message);
		// Moving a batch out of a closed month is a change to that month too.
		await expect(
			saveBatch(sql, { id, depositDate: '2026-12-02', expectedCents: 7500, entries: [entry()] })
		).rejects.toThrow(message);
		await expect(deleteBatch(sql, id)).rejects.toThrow(message);
		expect(count('payments')).toBe(1);
	});
});

async function importFixture(): Promise<void> {
	const prepared = await prepareImport(sql, readFileSync(FIXTURE, 'utf8'));
	if (!prepared.ok) throw new Error('The fixture was not read.');
	await saveImport(sql, 'paypal-statement.csv', prepared.plan);
}

describe('checks beside PayPal payments', () => {
	it('stay out of the Categorize screen and its count', async () => {
		await importFixture();
		const [todo, months, payments] = await Promise.all([
			countTodo(sql),
			listMonths(sql),
			listPayments(sql, 2026, 11)
		]);
		await saveBatch(sql, { ...november, entries: [entry()] });
		expect(await countTodo(sql)).toBe(todo);
		expect(await listMonths(sql)).toEqual(months);
		expect(await listPayments(sql, 2026, 11)).toHaveLength(payments.length);
	});

	it('show on Home as a deposit batch, and as off when the total differs', async () => {
		await saveBatch(sql, { ...november, entries: [entry()] });
		const home = await loadHome(sql, '2026-12-03');
		expect(home.months[10]).toMatchObject({ month: 11, checkBatches: 1, paypalPayments: 0 });
		expect(home.attention.batchesOff).toBe(1);
	});

	it('count in the contribution total of the donor, next to a PayPal payment', async () => {
		await importFixture();
		const before = await listPayments(sql, 2026, 10);
		const payment = before.find((entry) => entry.donor !== null);
		if (!payment?.donor) throw new Error('The fixture has no payment with a donor.');
		await saveBatch(sql, {
			...november,
			entries: [entry({ donorName: payment.donor.displayName, dateLocal: '2026-11-12' })]
		});
		const after = (await listPayments(sql, 2026, 10)).find((entry) => entry.id === payment.id);
		expect(after?.otherContributionCents).toBe(payment.otherContributionCents + 7500);
	});
});

describe('deleteBatch and loadCheckChoices', () => {
	it('removes the batch, its checks and the donors only it used', async () => {
		const id = await saveBatch(sql, { ...november, entries: [entry()] });
		await deleteBatch(sql, id);
		expect(
			count('check_batches') + count('payments') + count('allocations') + count('donors')
		).toBe(0);
	});

	it('offers the income accounts and each donor name once', async () => {
		sql.run(
			"INSERT INTO donors (display_name, type) VALUES ('Fake Friends Meeting', 'organization')"
		);
		sql.run("INSERT INTO donors (display_name) VALUES ('Pat Example')");
		sql.run("INSERT INTO donors (display_name) VALUES ('pat example')");
		const choices = await loadCheckChoices(sql);
		expect(choices.accounts.map((account) => account.code)).toContain('420.2');
		expect(choices.accounts.map((account) => account.code)).not.toContain('620.9');
		expect(choices.donors).toEqual(['Fake Friends Meeting', 'Pat Example']);
	});
});
