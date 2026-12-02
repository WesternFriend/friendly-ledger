// Reading and changing payments for the Categorize screen (docs/screens/categorize.md,
// docs/SPEC.md sections 5.1, 5.2 and 5.5). Every change is one transaction.

import { suggestRefund, type KnownOriginal } from '#lib/domain/import-plan.ts';
import {
	checkSplit,
	splitTotalCents,
	suggestSplit,
	type PlanPrice
} from '#lib/domain/suggestions.ts';
import { loadDescriptionRoles, loadRules } from './rules.ts';
import { placeholders, type Sql, type Statement } from './sql.ts';

export type PaymentStatus = 'needs_decision' | 'suggested' | 'confirmed' | 'excluded';
export type LineSource = 'suggested' | 'user' | 'plan' | 'imported';

export interface PaymentLine {
	accountCode: string;
	classCode: string | null;
	amountCents: number;
	source: LineSource;
}

type DonorType = 'person' | 'organization';

export interface PaymentDonor {
	id: number;
	displayName: string;
	type: DonorType;
	typeConfirmed: boolean;
	/** True when the import that brought this payment also created the donor. */
	isNew: boolean;
	possibleMatch: { id: number; displayName: string; email: string | null } | null;
}

export interface PaymentView {
	id: number;
	dateLocal: string;
	timeLocal: string | null;
	timeZone: string;
	/** The year whose letter this payment belongs to. */
	taxYear: number;
	/**
	 * The donor's contribution total for the tax year from their other confirmed payments.
	 * 0 for a payment with no donor.
	 */
	otherContributionCents: number;
	description: string | null;
	grossCents: number;
	feeCents: number;
	currency: string;
	convertedUsdCents: number | null;
	transactionId: string | null;
	payerName: string | null;
	payerEmail: string | null;
	status: PaymentStatus;
	suggestionCode: string | null;
	suggestionReason: string | null;
	suggestedPlanId: number | null;
	/** The I-... ID of a recurring payment. */
	subscriptionId: string | null;
	linkedPlanId: number | null;
	linkedPlanName: string | null;
	/** The payment a refund takes back, with the amounts that give its US dollar amount. */
	refundOf: {
		dateLocal: string;
		grossCents: number;
		feeCents: number;
		currency: string;
		convertedUsdCents: number | null;
	} | null;
	donor: PaymentDonor | null;
	lines: PaymentLine[];
}

export interface MonthSummary {
	year: number;
	month: number;
	closed: boolean;
	/** Payments that are suggested or need a decision. */
	todo: number;
	total: number;
}

export interface Choices {
	accounts: { code: string; name: string; letterRole: string; defaultClass: string | null }[];
	classes: { code: string; name: string }[];
	plans: { id: number; name: string; letterDescription: string | null }[];
	/** The letter paragraph for a payment that is part subscription, part contribution. */
	subscriptionSentence: string;
	planPrices: readonly PlanPrice[];
	organizationKeywords: readonly string[];
	contributionAccount: string;
	organizationAccount: string;
}

export async function listMonths(sql: Sql): Promise<MonthSummary[]> {
	const rows = await sql.select<{
		year: number;
		month: number;
		status: string;
		todo: number;
		total: number;
	}>(
		`SELECT months.year, months.month, months.status,
		        COALESCE(SUM(payments.status IN ('suggested', 'needs_decision')), 0) AS todo,
		        COUNT(payments.id) AS total
		 FROM months JOIN payments ON payments.month_id = months.id
		 GROUP BY months.id ORDER BY months.year, months.month`
	);
	return rows.map((row) => ({
		year: row.year,
		month: row.month,
		closed: row.status === 'closed',
		todo: row.todo,
		total: row.total
	}));
}

/** How many payments in open months are suggested or need a decision. */
export async function countTodo(sql: Sql): Promise<number> {
	const [row] = await sql.select<{ todo: number }>(
		`SELECT COUNT(*) AS todo FROM payments LEFT JOIN months ON months.id = payments.month_id
		 WHERE payments.status IN ('suggested', 'needs_decision')
		   AND COALESCE(months.status, 'open') = 'open'`
	);
	return row?.todo ?? 0;
}

export async function loadChoices(sql: Sql): Promise<Choices> {
	const [accounts, classes, plans, rules, templates] = await Promise.all([
		sql.select<{ code: string; name: string; letter_role: string; default_class: string | null }>(
			`SELECT code, name, letter_role, default_class FROM accounts
			 WHERE active = 1 AND kind = 'income' ORDER BY code`
		),
		sql.select<{ code: string; name: string }>(
			'SELECT code, name FROM classes WHERE active = 1 ORDER BY sort_order'
		),
		sql.select<{ id: number; name: string; letter_description: string | null }>(
			'SELECT id, name, letter_description FROM plans WHERE active = 1 ORDER BY id'
		),
		loadRules(sql),
		sql.select<{ value: string }>(
			"SELECT value FROM settings WHERE key = 'letter_v2_subscription_sentence'"
		)
	]);
	return {
		accounts: accounts.map((row) => ({
			code: row.code,
			name: row.name,
			letterRole: row.letter_role,
			defaultClass: row.default_class
		})),
		classes,
		plans: plans.map((row) => ({
			id: row.id,
			name: row.name,
			letterDescription: row.letter_description
		})),
		subscriptionSentence: templates[0]?.value ?? '',
		planPrices: rules.planPrices,
		organizationKeywords: rules.organizationKeywords,
		contributionAccount: rules.contributionAccount,
		organizationAccount: rules.organizationAccount
	};
}

interface PaymentRow {
	id: number;
	date_local: string;
	time_local: string | null;
	time_zone: string;
	tax_year: number;
	other_contribution_cents: number;
	description_raw: string | null;
	gross_cents: number;
	fee_cents: number;
	currency: string;
	converted_usd_cents: number | null;
	external_id: string | null;
	payer_name_raw: string | null;
	payer_email_raw: string | null;
	status: PaymentStatus;
	suggestion_code: string | null;
	suggestion_reason: string | null;
	suggested_plan_id: number | null;
	reference_txn_id: string | null;
	import_batch_id: number | null;
	linked_plan_id: number | null;
	linked_plan_name: string | null;
	original_date: string | null;
	original_gross: number | null;
	original_fee: number | null;
	original_currency: string | null;
	original_converted: number | null;
	donor_id: number | null;
	donor_name: string | null;
	donor_type: DonorType | null;
	donor_type_confirmed: number | null;
	donor_batch_id: number | null;
	match_id: number | null;
	match_name: string | null;
	match_email: string | null;
}

interface LineRow {
	payment_id: number;
	account_code: string;
	class: string | null;
	amount_cents: number;
	source: LineSource;
}

const PAYMENT_SELECT = `
	SELECT payments.id, payments.date_local, payments.time_local, payments.time_zone,
	       payments.description_raw, payments.gross_cents, payments.fee_cents, payments.currency,
	       payments.converted_usd_cents, payments.external_id, payments.payer_name_raw,
	       payments.payer_email_raw, payments.status, payments.suggestion_code,
	       payments.suggestion_reason, payments.suggested_plan_id, payments.reference_txn_id,
	       payments.import_batch_id, payments.tax_year,
	       (SELECT COALESCE(SUM(allocations.amount_cents), 0)
	        FROM payments AS other
	        JOIN allocations ON allocations.payment_id = other.id
	        JOIN accounts ON accounts.code = allocations.account_code
	        WHERE other.donor_id = payments.donor_id AND other.tax_year = payments.tax_year
	          AND other.id <> payments.id AND other.status = 'confirmed'
	          AND accounts.letter_role = 'contribution') AS other_contribution_cents,
	       subscriptions.plan_id AS linked_plan_id, plans.name AS linked_plan_name,
	       original.date_local AS original_date, original.gross_cents AS original_gross,
	       original.fee_cents AS original_fee, original.currency AS original_currency,
	       original.converted_usd_cents AS original_converted,
	       donors.id AS donor_id, donors.display_name AS donor_name, donors.type AS donor_type,
	       donors.type_confirmed AS donor_type_confirmed, donors.import_batch_id AS donor_batch_id,
	       match.id AS match_id, match.display_name AS match_name,
	       (SELECT email FROM donor_emails WHERE donor_id = match.id ORDER BY id LIMIT 1) AS match_email
	FROM payments
	LEFT JOIN subscriptions ON subscriptions.subscription_id = payments.reference_txn_id
	LEFT JOIN plans ON plans.id = subscriptions.plan_id
	LEFT JOIN payments AS original ON original.id = payments.refund_of_payment_id
	LEFT JOIN donors ON donors.id = payments.donor_id
	LEFT JOIN donors AS match ON match.id = donors.possible_match_donor_id`;

function toDonor(row: PaymentRow): PaymentDonor | null {
	if (row.donor_id === null) return null;
	return {
		id: row.donor_id,
		displayName: row.donor_name ?? '',
		type: row.donor_type ?? 'person',
		typeConfirmed: row.donor_type_confirmed === 1,
		isNew: row.donor_batch_id !== null && row.donor_batch_id === row.import_batch_id,
		possibleMatch:
			row.match_id === null
				? null
				: { id: row.match_id, displayName: row.match_name ?? '', email: row.match_email }
	};
}

function toView(row: PaymentRow, lines: readonly LineRow[]): PaymentView {
	const reference = row.reference_txn_id;
	return {
		id: row.id,
		dateLocal: row.date_local,
		timeLocal: row.time_local,
		timeZone: row.time_zone,
		taxYear: row.tax_year,
		otherContributionCents: row.other_contribution_cents,
		description: row.description_raw,
		grossCents: row.gross_cents,
		feeCents: row.fee_cents,
		currency: row.currency,
		convertedUsdCents: row.converted_usd_cents,
		transactionId: row.external_id,
		payerName: row.payer_name_raw,
		payerEmail: row.payer_email_raw,
		status: row.status,
		suggestionCode: row.suggestion_code,
		suggestionReason: row.suggestion_reason,
		suggestedPlanId: row.suggested_plan_id,
		subscriptionId: reference?.startsWith('I-') ? reference : null,
		linkedPlanId: row.linked_plan_id,
		linkedPlanName: row.linked_plan_name,
		refundOf:
			row.original_date === null || row.original_gross === null
				? null
				: {
						dateLocal: row.original_date,
						grossCents: row.original_gross,
						feeCents: row.original_fee ?? 0,
						currency: row.original_currency ?? 'USD',
						convertedUsdCents: row.original_converted
					},
		donor: toDonor(row),
		lines: lines
			.filter((line) => line.payment_id === row.id)
			.map((line) => ({
				accountCode: line.account_code,
				classCode: line.class,
				amountCents: line.amount_cents,
				source: line.source
			}))
	};
}

async function loadViews(
	sql: Sql,
	where: string,
	params: (string | number)[]
): Promise<PaymentView[]> {
	const rows = await sql.select<PaymentRow>(
		`${PAYMENT_SELECT} WHERE ${where} ORDER BY payments.date_local, payments.time_local, payments.id`,
		params
	);
	if (rows.length === 0) return [];
	const lines = await sql.select<LineRow>(
		`SELECT payment_id, account_code, class, amount_cents, source FROM allocations
		 WHERE payment_id IN (${placeholders(rows.length)}) ORDER BY sort_order, id`,
		rows.map((row) => row.id)
	);
	return rows.map((row) => toView(row, lines));
}

/** The payments of one month, oldest first. */
export function listPayments(sql: Sql, year: number, month: number): Promise<PaymentView[]> {
	return loadViews(
		sql,
		'payments.month_id = (SELECT id FROM months WHERE year = ? AND month = ?)',
		[year, month]
	);
}

/** What a confirmation changed, so "Undo" can put it back. */
export interface ConfirmUndo {
	paymentId: number;
	status: PaymentStatus;
	lines: PaymentLine[];
	/** The subscription link this confirmation created, or null when it created none. */
	createdLink: string | null;
	dateLocal: string;
	grossCents: number;
	currency: string;
}

async function assertOpen(sql: Sql, paymentIds: readonly number[]): Promise<void> {
	const [row] = await sql.select<{ closed: number }>(
		`SELECT COUNT(*) AS closed FROM payments JOIN months ON months.id = payments.month_id
		 WHERE months.status = 'closed' AND payments.id IN (${placeholders(paymentIds.length)})`,
		[...paymentIds]
	);
	if ((row?.closed ?? 0) > 0)
		throw new Error('This month is closed. Reopen it to change a payment.');
}

function replaceLines(paymentId: number, lines: readonly PaymentLine[]): Statement[] {
	return [
		{ sql: 'DELETE FROM allocations WHERE payment_id = ?', params: [paymentId] },
		...lines.map((line, index) => ({
			sql: `INSERT INTO allocations (payment_id, account_code, class, amount_cents, source, sort_order)
			      VALUES (?, ?, ?, ?, ?, ?)`,
			params: [paymentId, line.accountCode, line.classCode, line.amountCents, line.source, index]
		}))
	];
}

function setStatus(paymentId: number, status: PaymentStatus): Statement {
	return {
		sql: "UPDATE payments SET status = ?, updated_at = datetime('now') WHERE id = ?",
		params: [status, paymentId]
	};
}

/**
 * A refund is suggested from the payment it takes back. When that payment is confirmed, or
 * the confirmation is undone, its refunds that are not confirmed yet get a new suggestion.
 */
async function refundStatements(
	sql: Sql,
	originals: ReadonlyMap<number, KnownOriginal>
): Promise<Statement[]> {
	const ids = [...originals.keys()];
	if (ids.length === 0) return [];
	const refunds = await sql.select<{
		id: number;
		gross_cents: number;
		currency: string;
		tax_year: number;
		original_id: number;
	}>(
		`SELECT payments.id, payments.gross_cents, payments.currency, payments.tax_year,
		        payments.refund_of_payment_id AS original_id
		 FROM payments LEFT JOIN months ON months.id = payments.month_id
		 WHERE payments.refund_of_payment_id IN (${placeholders(ids.length)})
		   AND payments.status IN ('suggested', 'needs_decision')
		   AND COALESCE(months.status, 'open') = 'open'`,
		ids
	);
	return refunds.flatMap((refund) => {
		const original = originals.get(refund.original_id);
		if (!original) return [];
		const suggestion = suggestRefund(
			{ grossCents: refund.gross_cents, currency: refund.currency, taxYear: refund.tax_year },
			original
		);
		return [
			...replaceLines(refund.id, suggestion.status === 'suggested' ? suggestion.lines : []),
			{
				sql: `UPDATE payments SET status = ?, suggestion_code = ?, suggestion_reason = ?,
				        suggested_plan_id = NULL, updated_at = datetime('now') WHERE id = ?`,
				params: [suggestion.status, suggestion.code, suggestion.reason, refund.id]
			}
		];
	});
}

function assertAddsUp(payment: PaymentView, lines: readonly PaymentLine[]): void {
	const total = splitTotalCents(payment);
	if (total === null) {
		throw new Error(
			`This payment is in ${payment.currency}, and the app has no US dollar amount for it yet.`
		);
	}
	const check = checkSplit(total, lines);
	if (!check.canConfirm) throw new Error(check.message ?? 'Add at least one line.');
}

export interface Confirmation {
	paymentId: number;
	lines: readonly PaymentLine[];
	/** The plan to link the payment's subscription ID to, when it is not linked yet. */
	linkPlanId: number | null;
}

/**
 * Confirms payments in one step. Each payment's lines must add up to its amount. Returns what
 * "Undo" needs.
 */
export async function confirmPayments(
	sql: Sql,
	confirmations: readonly Confirmation[]
): Promise<ConfirmUndo[]> {
	if (confirmations.length === 0) return [];
	const ids = confirmations.map((entry) => entry.paymentId);
	await assertOpen(sql, ids);
	const current = await loadViews(sql, `payments.id IN (${placeholders(ids.length)})`, ids);
	const byId = new Map(current.map((payment) => [payment.id, payment]));

	const statements: Statement[] = [];
	const undo: ConfirmUndo[] = [];
	const originals = new Map<number, KnownOriginal>();
	// Two payments of one subscription in the same step create the link only once.
	const linkedNow = new Set<string>();
	for (const { paymentId, lines, linkPlanId } of confirmations) {
		const payment = byId.get(paymentId);
		if (!payment) throw new Error('This payment is not in the app any more.');
		assertAddsUp(payment, lines);

		const subscription = payment.subscriptionId;
		const createsLink =
			subscription !== null &&
			linkPlanId !== null &&
			payment.linkedPlanId === null &&
			!linkedNow.has(subscription);
		statements.push(...replaceLines(paymentId, lines), setStatus(paymentId, 'confirmed'));
		if (createsLink) {
			linkedNow.add(subscription);
			statements.push({
				sql: `INSERT INTO subscriptions (subscription_id, plan_id, donor_id, linked_by_payment_id)
				      VALUES (?, ?, ?, ?)`,
				params: [subscription, linkPlanId, payment.donor?.id ?? null, paymentId]
			});
		}
		originals.set(paymentId, {
			id: paymentId,
			dateLocal: payment.dateLocal,
			grossCents: payment.grossCents,
			currency: payment.currency,
			confirmed: true,
			lines,
			sentLetterYear: null
		});
		undo.push({
			paymentId,
			status: payment.status,
			lines: payment.lines,
			createdLink: createsLink ? subscription : null,
			dateLocal: payment.dateLocal,
			grossCents: payment.grossCents,
			currency: payment.currency
		});
	}
	statements.push(...(await refundStatements(sql, originals)));
	await sql.transaction(statements);
	return undo;
}

/** Puts confirmed payments back as they were, and removes the links the confirmation created. */
export async function undoConfirm(sql: Sql, undo: readonly ConfirmUndo[]): Promise<void> {
	if (undo.length === 0) return;
	await assertOpen(
		sql,
		undo.map((entry) => entry.paymentId)
	);
	const statements: Statement[] = [];
	const originals = new Map<number, KnownOriginal>();
	for (const entry of undo) {
		originals.set(entry.paymentId, {
			id: entry.paymentId,
			dateLocal: entry.dateLocal,
			grossCents: entry.grossCents,
			currency: entry.currency,
			confirmed: entry.status === 'confirmed',
			lines: entry.lines,
			// A payment in a sent letter cannot be changed, so it is never confirmed or undone here.
			sentLetterYear: null
		});
		statements.push(
			...replaceLines(entry.paymentId, entry.lines),
			setStatus(entry.paymentId, entry.status)
		);
		if (entry.createdLink !== null) {
			statements.push({
				sql: 'DELETE FROM subscriptions WHERE subscription_id = ? AND linked_by_payment_id = ?',
				params: [entry.createdLink, entry.paymentId]
			});
		}
	}
	statements.push(...(await refundStatements(sql, originals)));
	await sql.transaction(statements);
}

/** "Not right": clears the lines and asks the editor to decide. */
export async function markNotRight(sql: Sql, paymentId: number): Promise<void> {
	await assertOpen(sql, [paymentId]);
	await sql.transaction([...replaceLines(paymentId, []), setStatus(paymentId, 'needs_decision')]);
}

/** "Not income": the payment leaves the queue. restorePayment brings it back. */
export async function markNotIncome(sql: Sql, paymentId: number): Promise<void> {
	await assertOpen(sql, [paymentId]);
	await sql.transaction([...replaceLines(paymentId, []), setStatus(paymentId, 'excluded')]);
}

export async function restorePayment(sql: Sql, paymentId: number): Promise<void> {
	await assertOpen(sql, [paymentId]);
	await sql.transaction([setStatus(paymentId, 'needs_decision')]);
}

/**
 * Works out the suggestion again for payments that are not confirmed yet: all of one donor's,
 * or one payment. `donorType` is the editor's answer, or null when she has not been asked.
 * `convertedUsdCents` is a US dollar amount that the same transaction is about to store.
 */
async function resuggestStatements(
	sql: Sql,
	which: { donorId: number } | { paymentId: number },
	donorType: DonorType | null,
	convertedUsdCents?: number
): Promise<Statement[]> {
	const [column, id] =
		'donorId' in which ? ['payments.donor_id', which.donorId] : ['payments.id', which.paymentId];
	const [payments, rules, roles] = await Promise.all([
		loadViews(
			sql,
			`${column} = ? AND payments.status IN ('suggested', 'needs_decision')
			 AND payments.refund_of_payment_id IS NULL AND payments.gross_cents > 0
			 AND (payments.month_id IS NULL OR payments.month_id NOT IN (SELECT id FROM months WHERE status = 'closed'))`,
			[id]
		),
		loadRules(sql),
		loadDescriptionRoles(sql)
	]);
	const known = new Map(roles.map(([description, role]) => [description.toLowerCase(), role]));
	const statements: Statement[] = [];
	for (const payment of payments) {
		const role = known.get((payment.description ?? '').toLowerCase());
		if (role === 'refund' || role === 'not_money_in') continue;
		const suggestion = suggestSplit(
			{
				dateLocal: payment.dateLocal,
				grossCents: payment.grossCents,
				feeCents: payment.feeCents,
				currency: payment.currency,
				convertedUsdCents: convertedUsdCents ?? payment.convertedUsdCents,
				transactionId: payment.transactionId,
				role: role ?? 'unknown',
				subscriptionId: payment.subscriptionId,
				linkedPlanId: payment.linkedPlanId,
				payerName: payment.payerName,
				donorType
			},
			rules
		);
		statements.push(
			...replaceLines(payment.id, suggestion.status === 'suggested' ? suggestion.lines : []),
			{
				sql: `UPDATE payments SET status = ?, suggestion_code = ?, suggestion_reason = ?,
				        suggested_plan_id = ?, updated_at = datetime('now') WHERE id = ?`,
				params: [
					suggestion.status,
					suggestion.code,
					suggestion.reason,
					suggestion.planId,
					payment.id
				]
			}
		);
	}
	return statements;
}

/**
 * The statements that store PayPal's US dollar amount for payments imported earlier without
 * one, and suggest their lines again (examples A12b). Payments in a closed month are left.
 */
export async function conversionStatements(
	sql: Sql,
	conversions: readonly { transactionId: string; convertedUsdCents: number }[]
): Promise<Statement[]> {
	const statements: Statement[] = [];
	for (const { transactionId, convertedUsdCents } of conversions) {
		const [payment] = await loadViews(
			sql,
			`payments.source = 'paypal' AND payments.external_id = ?
			 AND payments.converted_usd_cents IS NULL
			 AND (payments.month_id IS NULL OR payments.month_id NOT IN (SELECT id FROM months WHERE status = 'closed'))`,
			[transactionId]
		);
		if (!payment) continue;
		const donorType = payment.donor?.typeConfirmed ? payment.donor.type : null;
		statements.push(
			{
				sql: "UPDATE payments SET converted_usd_cents = ?, updated_at = datetime('now') WHERE id = ?",
				params: [convertedUsdCents, payment.id]
			},
			...(await resuggestStatements(sql, { paymentId: payment.id }, donorType, convertedUsdCents))
		);
	}
	return statements;
}

/**
 * Records the editor's answer to "Looks like an organization". It is asked once and kept on
 * the donor. The donor's payments that are not confirmed yet get a new suggestion.
 */
export async function answerDonorType(
	sql: Sql,
	donorId: number,
	type: 'person' | 'organization'
): Promise<void> {
	await sql.transaction([
		{
			sql: "UPDATE donors SET type = ?, type_confirmed = 1, updated_at = datetime('now') WHERE id = ?",
			params: [type, donorId]
		},
		...(await resuggestStatements(sql, { donorId }, type))
	]);
}

/**
 * Answers a "Possible match". "Same person" moves the new donor's emails, payments and
 * subscriptions to the existing donor and removes the new one. "New donor" keeps both.
 */
export async function answerPossibleMatch(
	sql: Sql,
	donorId: number,
	samePerson: boolean
): Promise<void> {
	const [donor] = await sql.select<{ possible_match_donor_id: number | null }>(
		'SELECT possible_match_donor_id FROM donors WHERE id = ?',
		[donorId]
	);
	const existing = donor?.possible_match_donor_id ?? null;
	if (existing === null) return;
	if (!samePerson) {
		await sql.transaction([
			{ sql: 'UPDATE donors SET possible_match_donor_id = NULL WHERE id = ?', params: [donorId] }
		]);
		return;
	}
	await sql.transaction([
		{ sql: 'UPDATE donor_emails SET donor_id = ? WHERE donor_id = ?', params: [existing, donorId] },
		{ sql: 'UPDATE payments SET donor_id = ? WHERE donor_id = ?', params: [existing, donorId] },
		{
			sql: 'UPDATE subscriptions SET donor_id = ? WHERE donor_id = ?',
			params: [existing, donorId]
		},
		{
			sql: 'UPDATE donors SET possible_match_donor_id = ? WHERE possible_match_donor_id = ?',
			params: [existing, donorId]
		},
		{ sql: 'DELETE FROM donors WHERE id = ?', params: [donorId] }
	]);
}

export interface DonorChoice {
	id: number;
	displayName: string;
	email: string | null;
}

/** The donors a payment can be moved to, by name. */
export function listDonors(sql: Sql): Promise<DonorChoice[]> {
	return sql.select<DonorChoice>(
		`SELECT donors.id, donors.display_name AS displayName,
		        (SELECT email FROM donor_emails WHERE donor_id = donors.id ORDER BY id LIMIT 1) AS email
		 FROM donors WHERE donors.merged_into_id IS NULL
		 ORDER BY donors.display_name COLLATE NOCASE, donors.id`
	);
}

/**
 * "Change" on the donor line: moves one payment to another donor, or to a new donor named
 * after the payer. Only this payment moves. The payer's email stays with the donor it had,
 * so later imports still match that donor. A payment that is not confirmed yet gets a new
 * suggestion, because the donor decides where a contribution goes (examples B8).
 */
export async function changeDonor(
	sql: Sql,
	paymentId: number,
	target: number | 'new'
): Promise<void> {
	await assertOpen(sql, [paymentId]);
	// A payment and its refunds stay with one donor, so the pair still adds up to nothing on
	// that donor's letter (examples C1).
	const [self] = await sql.select<{ original: number | null }>(
		'SELECT refund_of_payment_id AS original FROM payments WHERE id = ?',
		[paymentId]
	);
	if (self && self.original !== null) {
		throw new Error(
			'This is a refund. Change the donor of the payment it takes back, and the refund moves with it.'
		);
	}
	const refunds = await sql.select<{ id: number; closed: number }>(
		`SELECT payments.id, COALESCE(months.status = 'closed', 0) AS closed
		 FROM payments LEFT JOIN months ON months.id = payments.month_id
		 WHERE payments.refund_of_payment_id = ?`,
		[paymentId]
	);
	if (refunds.some((refund) => refund.closed === 1)) {
		throw new Error('A refund of this payment is in a closed month. Reopen that month first.');
	}
	const statements: Statement[] = [];
	let donorId: number;
	let donorType: DonorType | null = null;
	if (target === 'new') {
		const [next] = await sql.select<{ id: number }>(
			'SELECT COALESCE(MAX(id), 0) + 1 AS id FROM donors'
		);
		donorId = next?.id ?? 1;
		statements.push({
			// The donor takes the payment's import batch, so the screen says "New donor" and
			// undoing that import removes the donor with its payment.
			sql: `INSERT INTO donors (id, display_name, import_batch_id)
			      SELECT ?, COALESCE(payer_name_raw, payer_email_raw, 'No name'), import_batch_id
			      FROM payments WHERE id = ?`,
			params: [donorId, paymentId]
		});
	} else {
		const [donor] = await sql.select<{ type: DonorType; type_confirmed: number }>(
			'SELECT type, type_confirmed FROM donors WHERE id = ?',
			[target]
		);
		if (!donor) throw new Error('This donor is no longer in the list.');
		donorId = target;
		donorType = donor.type_confirmed === 1 ? donor.type : null;
	}
	statements.push(
		{
			sql: `UPDATE payments SET donor_id = ?, updated_at = datetime('now')
			      WHERE id = ? OR refund_of_payment_id = ?`,
			params: [donorId, paymentId, paymentId]
		},
		...(await resuggestStatements(sql, { paymentId }, donorType))
	);
	await sql.transaction(statements);
}
