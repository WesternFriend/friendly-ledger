import { beforeEach, describe, expect, it } from 'vitest';
import { seedDevDatabase } from './dev-seed.ts';
import { createTestSql, type TestSql } from './test-sql.ts';

let sql: TestSql;

beforeEach(() => {
	sql = createTestSql();
});

describe('seedDevDatabase', () => {
	it('imports the fake statement and confirms every suggestion, leaving the decisions open', async () => {
		await seedDevDatabase(sql);

		const counts = await sql.select<{ status: string; count: number }>(
			'SELECT status, COUNT(*) AS count FROM payments GROUP BY status ORDER BY status'
		);
		// 24 suggestions are confirmed. The refund and the chargeback follow the payments they
		// take back once those are confirmed, so 26 in all. 10 still need a decision, 2 of them
		// payments out (D78).
		expect(counts).toEqual([
			{ status: 'confirmed', count: 26 },
			{ status: 'needs_decision', count: 10 }
		]);
		const refunds = await sql.select<{ status: string }>(
			'SELECT status FROM payments WHERE gross_cents < 0 AND is_payment_out = 0'
		);
		expect(refunds.map((row) => row.status)).toEqual(['confirmed', 'confirmed']);
	});
});
