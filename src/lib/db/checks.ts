// Saving and reading deposit batches of checks (docs/screens/checks.md, docs/SPEC.md 5.3).
// A check is a payment with source "check". It is confirmed when its batch is saved,
// because the editor chose its account on the row.

import type { CheckEntry } from '#lib/domain/checks.ts';
import { nameOfMonth } from '#lib/domain/home.ts';
import { placeholders, type Sql, type Statement } from './sql.ts';

export interface BatchSummary {
	id: number;
	depositDate: string;
	expectedCents: number;
	totalCents: number;
	checks: number;
}

export interface BatchView extends BatchSummary {
	entries: CheckEntry[];
}

export interface CheckChoices {
	accounts: { code: string; name: string }[];
	/** Donors by name, for the name field. */
	donors: { name: string; organization: boolean }[];
	contributionAccount: string;
	organizationAccount: string;
}

const SUMMARY = `
	SELECT check_batches.id, check_batches.deposit_date AS depositDate,
	       check_batches.expected_total_cents AS expectedCents,
	       COALESCE(SUM(payments.gross_cents), 0) AS totalCents, COUNT(payments.id) AS checks
	FROM check_batches LEFT JOIN payments ON payments.check_batch_id = check_batches.id`;

/** Every deposit batch, newest deposit first. */
export function listBatches(sql: Sql): Promise<BatchSummary[]> {
	return sql.select<BatchSummary>(
		`${SUMMARY} GROUP BY check_batches.id ORDER BY check_batches.deposit_date DESC, check_batches.id DESC`
	);
}

export async function loadBatch(sql: Sql, batchId: number): Promise<BatchView | null> {
	const [summary] = await sql.select<BatchSummary>(
		`${SUMMARY} WHERE check_batches.id = ? GROUP BY check_batches.id`,
		[batchId]
	);
	if (!summary) return null;
	const entries = await sql.select<CheckEntry>(
		`SELECT payments.date_local AS dateLocal,
		        COALESCE(donors.display_name, payments.payer_name_raw, '') AS donorName,
		        payments.check_number AS checkNumber, payments.gross_cents AS amountCents,
		        COALESCE((SELECT account_code FROM allocations WHERE payment_id = payments.id
		                  ORDER BY sort_order, id LIMIT 1), '') AS accountCode
		 FROM payments LEFT JOIN donors ON donors.id = payments.donor_id
		 WHERE payments.check_batch_id = ? ORDER BY payments.id`,
		[batchId]
	);
	return { ...summary, entries };
}

export async function loadCheckChoices(sql: Sql): Promise<CheckChoices> {
	const [accounts, donors, settings] = await Promise.all([
		sql.select<{ code: string; name: string }>(
			"SELECT code, name FROM accounts WHERE active = 1 AND kind = 'income' ORDER BY code"
		),
		sql.select<{ name: string; organization: number }>(
			`SELECT display_name AS name, MAX(type = 'organization') AS organization FROM donors
			 WHERE merged_into_id IS NULL GROUP BY display_name COLLATE NOCASE
			 ORDER BY display_name COLLATE NOCASE`
		),
		sql.select<{ key: string; value: string }>(
			"SELECT key, value FROM settings WHERE key IN ('contribution_account', 'organization_account')"
		)
	]);
	const setting = (key: string, fallback: string) =>
		settings.find((row) => row.key === key)?.value ?? fallback;
	return {
		accounts,
		donors: donors.map((row) => ({ name: row.name, organization: row.organization === 1 })),
		contributionAccount: setting('contribution_account', '420'),
		organizationAccount: setting('organization_account', '420.2')
	};
}

async function nextId(sql: Sql, table: 'check_batches' | 'donors' | 'payments'): Promise<number> {
	const [row] = await sql.select<{ next: number }>(
		`SELECT COALESCE(MAX(id), 0) + 1 AS next FROM ${table}`
	);
	return row?.next ?? 1;
}

/** Throws when the month of one of these deposit dates is closed. */
async function assertOpen(sql: Sql, depositDates: readonly string[]): Promise<void> {
	for (const date of depositDates) {
		const [year, month] = [Number(date.slice(0, 4)), Number(date.slice(5, 7))];
		const [row] = await sql.select<{ status: string }>(
			'SELECT status FROM months WHERE year = ? AND month = ?',
			[year, month]
		);
		if (row?.status === 'closed') {
			throw new Error(
				`${nameOfMonth(month)} ${year} is closed. Reopen it to change this deposit batch.`
			);
		}
	}
}

/** The donor of each name: a stored donor with exactly that name, or a new ID to create. */
async function matchDonors(
	sql: Sql,
	names: readonly string[]
): Promise<{ ids: Map<string, number>; created: Statement[] }> {
	const keys = [...new Set(names.map((name) => name.toLowerCase()))];
	const stored =
		keys.length === 0
			? []
			: await sql.select<{ id: number; name: string }>(
					`SELECT MIN(id) AS id, LOWER(display_name) AS name FROM donors
					 WHERE merged_into_id IS NULL AND LOWER(display_name) IN (${placeholders(keys.length)})
					 GROUP BY LOWER(display_name)`,
					keys
				);
	const ids = new Map(stored.map((row) => [row.name, row.id]));
	const created: Statement[] = [];
	let next = await nextId(sql, 'donors');
	for (const name of names) {
		const key = name.toLowerCase();
		if (ids.has(key)) continue;
		ids.set(key, next);
		created.push({
			sql: 'INSERT INTO donors (id, display_name) VALUES (?, ?)',
			params: [next, name]
		});
		next += 1;
	}
	return { ids, created };
}

/**
 * Removes donors that only the earlier version of a batch used: no payments, no emails and
 * nothing else pointing at them. A name typed wrong and then fixed leaves no donor behind.
 */
function removeUnusedDonors(donorIds: readonly number[]): Statement[] {
	if (donorIds.length === 0) return [];
	return [
		{
			sql: `DELETE FROM donors WHERE id IN (${placeholders(donorIds.length)})
			        AND NOT EXISTS (SELECT 1 FROM payments WHERE donor_id = donors.id)
			        AND NOT EXISTS (SELECT 1 FROM donor_emails WHERE donor_id = donors.id)
			        AND NOT EXISTS (SELECT 1 FROM subscriptions WHERE donor_id = donors.id)
			        AND NOT EXISTS (SELECT 1 FROM letters WHERE donor_id = donors.id)
			        AND NOT EXISTS (SELECT 1 FROM donors AS other
			                        WHERE other.merged_into_id = donors.id
			                           OR other.possible_match_donor_id = donors.id)`,
			params: [...donorIds]
		}
	];
}

async function donorsOf(sql: Sql, batchId: number): Promise<number[]> {
	const rows = await sql.select<{ donor_id: number }>(
		'SELECT DISTINCT donor_id FROM payments WHERE check_batch_id = ? AND donor_id IS NOT NULL',
		[batchId]
	);
	return rows.map((row) => row.donor_id);
}

export interface BatchToSave {
	/** null for a new batch. */
	id: number | null;
	depositDate: string;
	expectedCents: number;
	entries: readonly CheckEntry[];
}

/**
 * Saves a deposit batch and its checks in one step, or nothing. Saving a batch again replaces
 * its checks. Each check becomes a confirmed payment with one split line. Its tax year comes
 * from the date on the check, and its month from the deposit date, which is the month of the
 * bank statement (decision D41). Returns the batch ID.
 */
export async function saveBatch(sql: Sql, batch: BatchToSave): Promise<number> {
	const { depositDate, expectedCents, entries } = batch;
	if (!/^\d{4}-\d{2}-\d{2}$/.test(depositDate)) throw new Error('Enter the deposit date.');
	if (entries.length === 0) throw new Error('Enter at least one check.');
	const earlier = batch.id === null ? null : await loadBatch(sql, batch.id);
	await assertOpen(sql, [depositDate, ...(earlier ? [earlier.depositDate] : [])]);

	const batchId = batch.id ?? (await nextId(sql, 'check_batches'));
	const earlierDonors = batch.id === null ? [] : await donorsOf(sql, batch.id);
	const [zone] = await sql.select<{ value: string }>(
		"SELECT value FROM settings WHERE key = 'time_zone'"
	);
	const { ids, created } = await matchDonors(
		sql,
		entries.map((entry) => entry.donorName)
	);
	const [year, month] = [Number(depositDate.slice(0, 4)), Number(depositDate.slice(5, 7))];

	const statements: Statement[] = [
		{ sql: 'INSERT OR IGNORE INTO months (year, month) VALUES (?, ?)', params: [year, month] },
		{
			sql: `INSERT INTO check_batches (id, deposit_date, expected_total_cents, status)
			      VALUES (?, ?, ?, 'saved')
			      ON CONFLICT (id) DO UPDATE SET deposit_date = excluded.deposit_date,
			        expected_total_cents = excluded.expected_total_cents, status = 'saved',
			        updated_at = datetime('now')`,
			params: [batchId, depositDate, expectedCents]
		},
		{ sql: 'DELETE FROM payments WHERE check_batch_id = ?', params: [batchId] },
		...created
	];
	let paymentId = await nextId(sql, 'payments');
	for (const entry of entries) {
		statements.push(
			{
				sql: `INSERT INTO payments (
				        id, source, date_local, time_zone, tax_year, gross_cents, payer_name_raw,
				        check_number, check_batch_id, donor_id, status, month_id)
				      VALUES (?, 'check', ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed',
				        (SELECT id FROM months WHERE year = ? AND month = ?))`,
				params: [
					paymentId,
					entry.dateLocal,
					zone?.value ?? 'America/Los_Angeles',
					Number(entry.dateLocal.slice(0, 4)),
					entry.amountCents,
					entry.donorName,
					entry.checkNumber,
					batchId,
					ids.get(entry.donorName.toLowerCase()) ?? null,
					year,
					month
				]
			},
			{
				sql: `INSERT INTO allocations (payment_id, account_code, class, amount_cents, source)
				      VALUES (?, ?, (SELECT default_class FROM accounts WHERE code = ?), ?, 'user')`,
				params: [paymentId, entry.accountCode, entry.accountCode, entry.amountCents]
			}
		);
		paymentId += 1;
	}
	statements.push(...removeUnusedDonors(earlierDonors));
	await sql.transaction(statements);
	return batchId;
}

/** Deletes a deposit batch and its checks. */
export async function deleteBatch(sql: Sql, batchId: number): Promise<void> {
	const batch = await loadBatch(sql, batchId);
	if (!batch) return;
	await assertOpen(sql, [batch.depositDate]);
	const donors = await donorsOf(sql, batchId);
	await sql.transaction([
		{ sql: 'DELETE FROM payments WHERE check_batch_id = ?', params: [batchId] },
		{ sql: 'DELETE FROM check_batches WHERE id = ?', params: [batchId] },
		...removeUnusedDonors(donors)
	]);
}
