// Saving and reading deposit batches of checks (docs/screens/checks.md, docs/SPEC.md 5.3).
// A check is a payment with source "check". A check with one account is confirmed when its
// batch is saved, because the editor chose the account on the row. A check marked "Split"
// is saved as "needs decision" and gets its split lines on the Categorize screen (D44).

import {
	checkUses,
	donorKey,
	sameNameMessage,
	SPLIT,
	type CheckAccount,
	type CheckEntry,
	type CheckUse,
	type SavedCheck
} from '#lib/domain/checks.ts';
import { formatDate } from '#lib/domain/import-plan.ts';
import { nameOfMonth } from '#lib/domain/home.ts';
import { placeholders, type Sql, type Statement } from './sql.ts';

export interface BatchSummary {
	id: number;
	depositDate: string;
	/** The deposit on the bank statement. null when it was not typed (decision D63). */
	expectedCents: number | null;
	totalCents: number;
	checks: number;
}

export interface BatchView extends BatchSummary {
	entries: CheckEntry[];
}

export interface DonorOption {
	id: number;
	name: string;
	/** What tells two donors with one name apart: an email, or the last payment. */
	hint: string;
}

export interface CheckChoices {
	/** Every income account, for "Other account…". */
	accounts: CheckAccount[];
	/** The everyday choices in plain words. */
	uses: CheckUse[];
	/** The accounts for subscriptions, and the subscription types to choose from (D89). */
	subscriptionAccounts: string[];
	subscriptionTypes: { id: number; name: string }[];
	/** Every donor, oldest first. */
	donors: DonorOption[];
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

interface StoredCheck {
	id: number;
	dateLocal: string;
	donorName: string;
	donorId: number | null;
	checkNumber: string | null;
	amountCents: number;
	status: string;
	lines: number;
	accountCode: string | null;
	planId: number | null;
}

function loadStored(sql: Sql, batchId: number): Promise<StoredCheck[]> {
	return sql.select<StoredCheck>(
		`SELECT payments.id, payments.date_local AS dateLocal,
		        COALESCE(donors.display_name, payments.payer_name_raw, '') AS donorName,
		        payments.donor_id AS donorId, payments.check_number AS checkNumber,
		        payments.gross_cents AS amountCents, payments.status,
		        payments.plan_id AS planId,
		        (SELECT COUNT(*) FROM allocations WHERE payment_id = payments.id) AS lines,
		        (SELECT account_code FROM allocations WHERE payment_id = payments.id
		         ORDER BY sort_order, id LIMIT 1) AS accountCode
		 FROM payments LEFT JOIN donors ON donors.id = payments.donor_id
		 WHERE payments.check_batch_id = ? ORDER BY payments.id`,
		[batchId]
	);
}

/** A check with one account that is confirmed. Any other check shows as "Split". */
function hasOneAccount(check: StoredCheck): boolean {
	return check.status === 'confirmed' && check.lines === 1 && check.accountCode !== null;
}

export async function loadBatch(sql: Sql, batchId: number): Promise<BatchView | null> {
	const [summary] = await sql.select<BatchSummary>(
		`${SUMMARY} WHERE check_batches.id = ? GROUP BY check_batches.id`,
		[batchId]
	);
	if (!summary) return null;
	const stored = await loadStored(sql, batchId);
	return {
		...summary,
		entries: stored.map((check) => ({
			id: check.id,
			dateLocal: check.dateLocal,
			donorName: check.donorName,
			donorChoice: check.donorId,
			checkNumber: check.checkNumber,
			amountCents: check.amountCents,
			accountCode: hasOneAccount(check) ? (check.accountCode ?? SPLIT) : SPLIT,
			planId: hasOneAccount(check) ? check.planId : null
		}))
	};
}

/** The donors a check can go to, oldest first, each with a hint that tells namesakes apart. */
async function loadDonors(sql: Sql): Promise<DonorOption[]> {
	const rows = await sql.select<{
		id: number;
		name: string;
		email: string | null;
		lastPayment: string | null;
	}>(
		`SELECT donors.id, donors.display_name AS name,
		        (SELECT email FROM donor_emails WHERE donor_id = donors.id ORDER BY id LIMIT 1) AS email,
		        (SELECT MAX(date_local) FROM payments WHERE donor_id = donors.id) AS lastPayment
		 FROM donors WHERE donors.merged_into_id IS NULL ORDER BY donors.id`
	);
	return rows.map((row) => {
		const paid = row.lastPayment ? `last paid ${formatDate(row.lastPayment)}` : 'no payments yet';
		return {
			id: row.id,
			name: row.name,
			hint: row.email ? `${row.email} · ${paid}` : paid
		};
	});
}

export async function loadCheckChoices(sql: Sql): Promise<CheckChoices> {
	const [accounts, settings, donors, valueAccounts, subscriptionTypes] = await Promise.all([
		sql.select<CheckAccount>(
			"SELECT code, name FROM accounts WHERE active = 1 AND kind = 'income' ORDER BY code"
		),
		sql.select<{ key: string; value: string }>(
			`SELECT key, value FROM settings
			 WHERE key IN ('contribution_account', 'organization_account')`
		),
		loadDonors(sql),
		sql.select<{ code: string }>("SELECT code FROM accounts WHERE letter_role = 'value'"),
		sql.select<{ id: number; name: string }>(
			`SELECT id, short_name AS name FROM plans
			 WHERE active = 1 AND kind = 'subscription' ORDER BY id`
		)
	]);
	const setting = (key: string) => settings.find((row) => row.key === key)?.value ?? null;
	const uses = checkUses(
		{
			contributionAccount: setting('contribution_account'),
			organizationAccount: setting('organization_account')
		},
		accounts
	);
	return {
		accounts,
		uses,
		subscriptionAccounts: valueAccounts.map((row) => row.code),
		subscriptionTypes,
		donors
	};
}

/**
 * Every saved check with a number and a donor, for the note about a check entered twice
 * (examples D7), earliest deposit first, with the number trimmed.
 */
export function loadSavedChecks(sql: Sql): Promise<SavedCheck[]> {
	return sql.select<SavedCheck>(
		`SELECT payments.check_batch_id AS batchId, check_batches.deposit_date AS depositDate,
		        payments.donor_id AS donorId, TRIM(payments.check_number) AS checkNumber
		 FROM payments
		 JOIN check_batches ON check_batches.id = payments.check_batch_id
		 WHERE payments.source = 'check' AND payments.donor_id IS NOT NULL AND TRIM(COALESCE(payments.check_number, '')) <> ''
		 ORDER BY check_batches.deposit_date, payments.id`
	);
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
			throw new Error(`${nameOfMonth(month)} ${year} is closed. Reopen it to change this deposit.`);
		}
	}
}

/**
 * The donor of each check. A donor the editor chose is used as it is. A name alone is used
 * only when exactly one donor has it: with two or more, the save stops, because a check has
 * no email to tell them apart (examples D5). "new", or a name nobody has, creates a donor.
 * Names are compared with donorKey, the same way the screen shows "Matched".
 */
async function matchDonors(
	sql: Sql,
	entries: readonly CheckEntry[]
): Promise<{ donorIds: number[]; created: Statement[] }> {
	const byName = new Map<string, number[]>();
	for (const donor of await loadDonors(sql)) {
		byName.set(donorKey(donor.name), [...(byName.get(donorKey(donor.name)) ?? []), donor.id]);
	}
	const fresh = new Map<string, number>();
	const created: Statement[] = [];
	let next = await nextId(sql, 'donors');
	const create = (name: string): number => {
		const key = donorKey(name);
		const existing = fresh.get(key);
		if (existing !== undefined) return existing;
		const id = next;
		next += 1;
		fresh.set(key, id);
		created.push({
			sql: 'INSERT INTO donors (id, display_name) VALUES (?, ?)',
			params: [id, name.trim()]
		});
		return id;
	};
	const donorIds = entries.map((entry) => {
		if (typeof entry.donorChoice === 'number') return entry.donorChoice;
		if (entry.donorChoice === 'new') return create(entry.donorName);
		const matches = byName.get(donorKey(entry.donorName)) ?? [];
		if (matches.length > 1) throw new Error(sameNameMessage(entry.donorName));
		return matches[0] ?? create(entry.donorName);
	});
	return { donorIds, created };
}

/**
 * Removes donors that only the earlier version of a batch used: no payments, no emails, no
 * number or address from her contacts (D87) and nothing else pointing at them. A name typed wrong and then fixed leaves no donor behind.
 */
function removeUnusedDonors(donorIds: readonly number[]): Statement[] {
	if (donorIds.length === 0) return [];
	return [
		{
			sql: `DELETE FROM donors WHERE id IN (${placeholders(donorIds.length)})
			        AND subscriber_number IS NULL AND address_line1 IS NULL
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
	/** null: saved without a bank statement amount, and not compared (decision D63). */
	expectedCents: number | null;
	entries: readonly CheckEntry[];
}

const ONE_LINE = `INSERT INTO allocations (payment_id, account_code, class, amount_cents, source)
	VALUES (?, ?, (SELECT default_class FROM accounts WHERE code = ?), ?, 'user')`;

/**
 * The split lines and status of one check. One account: one line, confirmed. "Split": the
 * check waits in "needs decision" with no lines. A split check that is already categorized
 * keeps its lines when its amount did not change.
 */
function lineStatements(entry: CheckEntry, paymentId: number, stored?: StoredCheck): Statement[] {
	const clear: Statement = {
		sql: 'DELETE FROM allocations WHERE payment_id = ?',
		params: [paymentId]
	};
	const status = (value: string, code: string | null, planId: number | null = null): Statement => ({
		sql: `UPDATE payments SET status = ?, suggestion_code = ?, suggestion_params = NULL,
		        plan_id = ?, updated_at = datetime('now') WHERE id = ?`,
		params: [value, code, planId, paymentId]
	});
	if (entry.accountCode !== SPLIT) {
		return [
			clear,
			{
				sql: ONE_LINE,
				params: [paymentId, entry.accountCode, entry.accountCode, entry.amountCents]
			},
			status('confirmed', null, entry.planId)
		];
	}
	const kept = stored && !hasOneAccount(stored) && stored.amountCents === entry.amountCents;
	return kept ? [] : [clear, status('needs_decision', 'check_split')];
}

interface Placement {
	paymentId: number;
	donorId: number | null;
	batchId: number;
	year: number;
	month: number;
	timeZone: string;
}

/** Stores one check: a change to the stored check, or a new payment. */
function checkStatement(entry: CheckEntry, place: Placement, isStored: boolean): Statement {
	const values = [
		entry.dateLocal,
		Number(entry.dateLocal.slice(0, 4)),
		entry.amountCents,
		entry.donorName,
		entry.checkNumber,
		place.donorId,
		place.year,
		place.month
	];
	if (isStored) {
		return {
			sql: `UPDATE payments SET date_local = ?, tax_year = ?, gross_cents = ?,
			        payer_name_raw = ?, check_number = ?, donor_id = ?,
			        month_id = (SELECT id FROM months WHERE year = ? AND month = ?),
			        updated_at = datetime('now') WHERE id = ?`,
			params: [...values, place.paymentId]
		};
	}
	return {
		sql: `INSERT INTO payments (
		        date_local, tax_year, gross_cents, payer_name_raw, check_number, donor_id,
		        month_id, id, source, description_raw, time_zone, check_batch_id)
		      VALUES (?, ?, ?, ?, ?, ?, (SELECT id FROM months WHERE year = ? AND month = ?),
		        ?, 'check', 'Check', ?, ?)`,
		params: [...values, place.paymentId, place.timeZone, place.batchId]
	};
}

/** What a batch held before this save. Nothing for a new batch. */
async function loadEarlier(
	sql: Sql,
	batchId: number | null
): Promise<{ depositDates: string[]; stored: Map<number, StoredCheck> }> {
	if (batchId === null) return { depositDates: [], stored: new Map() };
	const [batch, checks] = await Promise.all([loadBatch(sql, batchId), loadStored(sql, batchId)]);
	return {
		depositDates: batch ? [batch.depositDate] : [],
		stored: new Map(checks.map((check) => [check.id, check]))
	};
}

/**
 * Saves a deposit batch and its checks in one step, or nothing. A check's tax year comes
 * from the date on the check, and its month from the deposit date, which is the month of
 * the bank statement (decision D41). Saving a batch again changes its checks in place and
 * removes the ones that are no longer in it. Returns the batch ID.
 */
export async function saveBatch(sql: Sql, batch: BatchToSave): Promise<number> {
	const { depositDate, expectedCents, entries } = batch;
	if (!/^\d{4}-\d{2}-\d{2}$/.test(depositDate)) throw new Error('Enter the deposit date.');
	if (entries.length === 0) throw new Error('Enter at least one check.');
	const { depositDates, stored } = await loadEarlier(sql, batch.id);
	await assertOpen(sql, [depositDate, ...depositDates]);

	const batchId = batch.id ?? (await nextId(sql, 'check_batches'));
	const [zone] = await sql.select<{ value: string }>(
		"SELECT value FROM settings WHERE key = 'time_zone'"
	);
	const { donorIds, created } = await matchDonors(sql, entries);
	const [year, month] = [Number(depositDate.slice(0, 4)), Number(depositDate.slice(5, 7))];
	const timeZone = zone?.value ?? 'America/Los_Angeles';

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
		...created
	];
	const kept = new Set<number>();
	let nextPayment = await nextId(sql, 'payments');
	for (const [index, entry] of entries.entries()) {
		const before = stored.get(entry.id ?? 0);
		const paymentId = before?.id ?? nextPayment;
		if (before) kept.add(before.id);
		else nextPayment += 1;
		const place = { paymentId, donorId: donorIds[index] ?? null, batchId, year, month, timeZone };
		statements.push(
			checkStatement(entry, place, before !== undefined),
			...lineStatements(entry, paymentId, before)
		);
	}
	const removed = [...stored.keys()].filter((id) => !kept.has(id));
	statements.push(
		...removed.map((id) => ({ sql: 'DELETE FROM payments WHERE id = ?', params: [id] })),
		...removeUnusedDonors([...stored.values()].flatMap((check) => check.donorId ?? []))
	);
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
