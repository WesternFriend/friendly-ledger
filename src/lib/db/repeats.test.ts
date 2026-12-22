// Monthly payments of one PayPal subscription (docs/examples.md B5c), from the file to the
// database. The rule itself is tested in src/lib/domain/repeats.test.ts.

import { readFileSync } from 'node:fs';
import { beforeEach, expect, it } from 'vitest';
import { confirmPayments, resuggestOpenPayments } from './categorize.ts';
import { listPayments } from './categorize-read.ts';
import { FIXTURE, find } from './categorize.test-helper.ts';
import { prepareImport, saveImport } from './import.ts';
import { createTestSql, type TestSql } from './test-sql.ts';

const header = readFileSync(FIXTURE, 'utf8').split('\n')[0] ?? '';

/** A $30.00 payment of one subscription, on the 14th of a month of 2026. */
function row(month: number): string {
	return `${String(month).padStart(2, '0')}/14/2026,09:00:00,America/Los_Angeles,Subscription Payment,USD,30.00,-1.00,29.00,"1.00",${idOf(month)},alex@example.com,Alex Sample,,,0.00,0.00,,I-TEST00000009`;
}

const idOf = (month: number) => `FAKE00000000009${String(month).padStart(2, '0')}`;

let sql: TestSql;

beforeEach(() => {
	sql = createTestSql();
});

async function importMonths(...months: number[]): Promise<void> {
	const prepared = await prepareImport(sql, [header, ...months.map(row), ''].join('\n'));
	if (!prepared.ok) throw new Error('The file was not read.');
	await saveImport(sql, 'monthly.csv', prepared.plan);
}

const payment = async (month: number) => find(await listPayments(sql, 2026, month), idOf(month));

const MONTHLY = {
	status: 'suggested',
	suggestionCode: 'monthly_contribution',
	suggestedPlanId: null,
	suggestionReason:
		'This PayPal subscription also paid $30.00 on Sep 14, 2026. A magazine subscription renews once a year.',
	lines: [{ accountCode: '420', amountCents: 3000 }]
};

it('B5c: finds the earlier payment of another import, even when it linked a yearly plan', async () => {
	await importMonths(9);
	const first = await payment(9);
	expect(first.suggestionCode).toBe('price_match');
	await confirmPayments(sql, [
		{ paymentId: first.id, lines: first.lines, linkPlanId: first.suggestedPlanId }
	]);

	await importMonths(10);
	const second = await payment(10);
	expect(second.linkedPlanId).toBe(first.suggestedPlanId);
	expect(second).toMatchObject({
		...MONTHLY,
		suggestionReason:
			'This PayPal subscription is linked to the Low-income print and PDF subscription, but it also paid $30.00 on Sep 14, 2026. A magazine subscription renews once a year.'
	});
});

it('B5c: finds the earlier payment in the same file, in any order', async () => {
	await importMonths(10, 9);
	expect((await payment(9)).suggestionCode).toBe('price_match');
	expect(await payment(10)).toMatchObject(MONTHLY);
});

it('B5c: suggests the same again after a change in Settings (D50)', async () => {
	await importMonths(9, 10);
	await resuggestOpenPayments(sql);
	expect(await payment(10)).toMatchObject(MONTHLY);
});
