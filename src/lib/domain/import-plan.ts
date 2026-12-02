// Decides what an import will do, before anything is saved (docs/SPEC.md sections 4.1, 5.5
// and 5.6, docs/screens/import.md). Pure code: the rows of the file and what the app already
// knows in, a plan out. The preview shows the plan, and "Import" saves exactly that plan.

import { formatCents } from './money.ts';
import {
	convertedUsdCents,
	fallbackKey,
	type PayPalPayment,
	type RowOutcome
} from './paypal-csv.ts';
import {
	divideRounded,
	looksLikeOrganization,
	suggestSplit,
	type SuggestedLine,
	type Suggestion,
	type SuggestionCode,
	type SuggestionRules
} from './suggestions.ts';

export interface KnownDonor {
	id: number;
	displayName: string;
	emails: readonly string[];
	type: 'person' | 'organization';
	/** True once the editor has said whether this is a person or an organization. */
	typeConfirmed: boolean;
}

/** A payment already in the app that a refund in the file may point at. */
export interface KnownOriginal {
	id: number;
	dateLocal: string;
	grossCents: number;
	/** The currency of grossCents. The lines are always in US dollars. */
	currency: string;
	/** The stored payment's donor. A refund in a file takes the same donor (examples C1). */
	donorId?: number | null;
	confirmed: boolean;
	lines: readonly { accountCode: string; classCode: string | null; amountCents: number }[];
	/**
	 * The payment's tax year when the donor's letter for that year was sent, otherwise null.
	 * A refund in a later year then needs a decision (examples C4).
	 */
	sentLetterYear: number | null;
}

export interface ImportContext {
	/** Transaction IDs of the PayPal payments already stored. */
	existingTransactionIds: ReadonlySet<string>;
	/** fallbackKey() of the stored payments that have no Transaction ID. */
	existingFallbackKeys: ReadonlySet<string>;
	/**
	 * Transaction IDs of stored payments in another currency, in an open month, that have no
	 * US dollar amount yet. A conversion row in this file fills it in.
	 */
	waitingForConversion: ReadonlySet<string>;
	/** Closed months as "YYYY-MM". */
	closedMonths: ReadonlySet<string>;
	donors: readonly KnownDonor[];
	/** Subscription ID to the plan it is linked to. */
	subscriptionPlans: ReadonlyMap<string, number>;
	/** Stored payments by Transaction ID, for the refunds in the file. */
	originals: ReadonlyMap<string, KnownOriginal>;
	rules: SuggestionRules;
}

/** A donor this import will create. */
export interface NewDonor {
	/** A number that stands for the donor inside the plan. Negative, so it is never a real ID. */
	key: number;
	displayName: string;
	email: string | null;
	/**
	 * A donor with the same name and another email: a stored donor's ID, or the key of another
	 * new donor. Never matched automatically.
	 */
	possibleMatchRef: number | null;
	looksLikeOrganization: boolean;
}

export type RefundCode =
	| 'refund'
	| 'refund_original_missing'
	| 'refund_original_not_confirmed'
	| 'refund_partial_split'
	| 'refund_other_currency'
	| 'refund_letter_sent';

export interface PlannedSuggestion extends Omit<Suggestion, 'code'> {
	code: SuggestionCode | RefundCode;
}

export interface PlannedPayment {
	payment: PayPalPayment;
	/** A stored donor's ID, a NewDonor key (negative), or null when the row names nobody. */
	donorRef: number | null;
	/** The payment a refund takes back: stored already, or another row of this file. */
	refundOf: { stored: number } | { rowNumber: number } | null;
	convertedUsdCents: number | null;
	suggestion: PlannedSuggestion;
}

export interface PlanSummary {
	contributionOnly: number;
	subscriptionOnly: number;
	subscriptionAndContribution: number;
	/** Refunds with a suggestion. Refunds that need a decision are counted there. */
	refunds: number;
	/** Why payments need a decision, most common first. */
	needsDecision: { code: PlannedSuggestion['code']; label: string; count: number }[];
	/** Subscription IDs in the file that are not linked to a plan yet. */
	newSubscriptions: number;
	possibleMatches: number;
}

/** A short name for each reason a payment needs a decision, for the preview's list. */
const DECISION_LABELS: Record<string, string> = {
	linked_plan_amount_differs: 'Amount differs from the plan price',
	linked_plan_no_price: 'The plan has no price on that date',
	price_match_plans_differ: 'Two plans share the price and split it differently',
	recurring_no_price_match: 'Recurring payment that matches no plan price',
	one_time_at_subscription_price: 'One-time payment at a subscription price',
	organization: 'The payer is or looks like an organization',
	unknown_description: 'PayPal type not recognized',
	no_transaction_id: 'No PayPal transaction ID',
	other_currency: 'Not in US dollars',
	not_money_in: 'Not money in',
	refund_original_missing: 'Refund of a payment that is not in the app',
	refund_original_not_confirmed: 'Refund of a payment that is not categorized yet',
	refund_partial_split: 'Partial refund of a split payment',
	refund_other_currency: 'Refund in another currency than its payment',
	refund_letter_sent: 'Refund of an earlier year, after its letter was sent'
};

function summarize(
	payments: readonly PlannedPayment[],
	newDonors: readonly NewDonor[],
	context: ImportContext
): PlanSummary {
	const valueAccounts = new Set(context.rules.planPrices.map((price) => price.valueAccount));
	const summary: PlanSummary = {
		contributionOnly: 0,
		subscriptionOnly: 0,
		subscriptionAndContribution: 0,
		refunds: 0,
		needsDecision: [],
		newSubscriptions: 0,
		possibleMatches: newDonors.filter((donor) => donor.possibleMatchRef !== null).length
	};
	const reasons = new Map<PlannedSuggestion['code'], number>();
	const unlinked = new Set<string>();
	for (const { payment, suggestion } of payments) {
		const id = payment.subscriptionId;
		if (id !== null && !context.subscriptionPlans.has(id)) unlinked.add(id);
		if (suggestion.status === 'needs_decision') {
			reasons.set(suggestion.code, (reasons.get(suggestion.code) ?? 0) + 1);
			continue;
		}
		const hasValue = suggestion.lines.some((line) => valueAccounts.has(line.accountCode));
		const hasOther = suggestion.lines.some((line) => !valueAccounts.has(line.accountCode));
		if (suggestion.code === 'refund') summary.refunds += 1;
		else if (hasValue && hasOther) summary.subscriptionAndContribution += 1;
		else if (hasValue) summary.subscriptionOnly += 1;
		else summary.contributionOnly += 1;
	}
	summary.newSubscriptions = unlinked.size;
	summary.needsDecision = [...reasons]
		.map(([code, count]) => ({ code, label: DECISION_LABELS[code] ?? code, count }))
		.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
	return summary;
}

export interface ImportPlan {
	payments: PlannedPayment[];
	newDonors: NewDonor[];
	duplicates: PayPalPayment[];
	/**
	 * US dollar amounts this file brings for payments stored earlier without one (examples
	 * A12b). Saving the plan stores the amount and suggests the payment's lines again.
	 */
	conversions: { transactionId: string; convertedUsdCents: number }[];
	/** Rows dated in a closed month. They are not imported (examples A12a). */
	closedMonths: { month: string; count: number }[];
	notMoneyIn: { description: string; count: number }[];
	/** The same rows one by one, in file order, for "Show them". Never stored. */
	notMoneyInRows: {
		rowNumber: number;
		description: string;
		currency: string;
		grossCents: number;
	}[];
	/** Description values not in the list, with a positive amount. Stored as needs decision. */
	unknownTypes: { description: string; count: number }[];
	unknownNegative: { rowNumber: number; description: string; grossCents: number }[];
	unreadable: { rowNumber: number; reason: string }[];
	/** What the app suggests for the new payments, in the groups the preview shows. */
	summary: PlanSummary;
	/** First and last date among the readable rows, or null for an empty file. */
	dateRange: { from: string; to: string } | null;
	/** Rows with data, of any kind. */
	rowCount: number;
}

const MONTH_NAMES = [
	'January',
	'February',
	'March',
	'April',
	'May',
	'June',
	'July',
	'August',
	'September',
	'October',
	'November',
	'December'
] as const;

/** "2026-10" or "2026-10-02" becomes "October". */
export function monthName(isoDate: string): string {
	return MONTH_NAMES[Number(isoDate.slice(5, 7)) - 1] ?? '';
}

/** "2026-03-03" becomes "Mar 3, 2026". */
export function formatDate(isoDate: string): string {
	const [year = '', , day = ''] = isoDate.split('-');
	return `${monthName(isoDate).slice(0, 3)} ${Number(day)}, ${year}`;
}

/** "$54.10" for US dollars, and "50.00 EUR" for any other currency. */
export function formatAmount(cents: number, currency: string): string {
	const dollars = formatCents(cents);
	return currency === 'USD' ? dollars : `${dollars.replace('$', '')} ${currency}`;
}

function countBy(values: readonly string[]): { description: string; count: number }[] {
	const counts = new Map<string, number>();
	for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
	return [...counts].map(([description, count]) => ({ description, count }));
}

/** Finds or creates the donor for each row, in file order (SPEC section 5.5). */
class DonorBook {
	readonly created: NewDonor[] = [];
	private readonly byEmail = new Map<string, number>();
	private readonly byName = new Map<string, number>();
	private readonly keywords: readonly string[];

	constructor(donors: readonly KnownDonor[], keywords: readonly string[]) {
		this.keywords = keywords;
		for (const donor of donors) {
			for (const email of donor.emails) this.byEmail.set(email.toLowerCase(), donor.id);
			this.rememberName(donor.displayName, donor.id);
		}
	}

	private rememberName(name: string, ref: number): void {
		const key = name.trim().toLowerCase();
		if (key !== '' && !this.byName.has(key)) this.byName.set(key, ref);
	}

	find(payment: PayPalPayment): number | null {
		const email = payment.payerEmail?.toLowerCase() ?? '';
		const name = payment.payerName?.trim() ?? '';
		if (email === '' && name === '') return null;
		const sameEmail = this.byEmail.get(email);
		if (sameEmail !== undefined) return sameEmail;

		const key = -(this.created.length + 1);
		this.created.push({
			key,
			displayName: name === '' ? email : name,
			email: payment.payerEmail,
			// The same name with another email, or with none, is only ever a "possible match".
			possibleMatchRef: this.byName.get(name.toLowerCase()) ?? null,
			looksLikeOrganization: looksLikeOrganization(name, this.keywords)
		});
		if (email !== '') this.byEmail.set(email, key);
		this.rememberName(name, key);
		return key;
	}
}

function needsDecision(code: RefundCode, reason: string): PlannedSuggestion {
	return { status: 'needs_decision', code, reason, planId: null, lines: [] };
}

/**
 * The US dollar amount of a partial refund of a one-line payment. In US dollars it is the
 * refund's own amount. In another currency it is the same share of the line (examples C5).
 */
function partialCents(
	refund: Pick<PayPalPayment, 'grossCents'>,
	original: KnownOriginal,
	onlyLine: { amountCents: number }
): number {
	if (original.currency === 'USD') return refund.grossCents;
	return divideRounded(onlyLine.amountCents * refund.grossCents, original.grossCents);
}

type RefundRow = Pick<PayPalPayment, 'grossCents' | 'taxYear'> & { currency?: string };

/** Why a refund cannot take its lines from the original, or null when it can. */
function refundBlocker(refund: RefundRow, original: KnownOriginal): PlannedSuggestion | null {
	const sentYear = original.sentLetterYear;
	if (sentYear !== null && refund.taxYear > sentYear) {
		return needsDecision(
			'refund_letter_sent',
			`Refund of a ${sentYear} payment. The ${sentYear} letter was already sent.`
		);
	}
	const what = `Refund of the ${formatAmount(original.grossCents, original.currency)} payment on ${formatDate(original.dateLocal)}.`;
	if (!original.confirmed || original.lines.length === 0) {
		return needsDecision('refund_original_not_confirmed', `${what} Categorize that payment first.`);
	}
	const refundCurrency = refund.currency ?? original.currency;
	if (refundCurrency !== original.currency) {
		// The two amounts cannot be compared, so the app cannot tell which part is taken back.
		return needsDecision(
			'refund_other_currency',
			`Refund in ${refundCurrency} of the ${formatAmount(original.grossCents, original.currency)} payment on ${formatDate(original.dateLocal)}. Enter its lines in US dollars.`
		);
	}
	return null;
}

/** Suggests the lines of a refund from the payment it takes back (examples section C). */
export function suggestRefund(
	refund: RefundRow,
	original: KnownOriginal | null
): PlannedSuggestion {
	if (original === null) {
		return needsDecision('refund_original_missing', 'Refund of a payment that is not in the app.');
	}
	const blocker = refundBlocker(refund, original);
	if (blocker) return blocker;
	const what = `Refund of the ${formatAmount(original.grossCents, original.currency)} payment on ${formatDate(original.dateLocal)}.`;
	const isFull = -refund.grossCents === original.grossCents;
	const [onlyLine] = original.lines;
	if (!isFull && (original.lines.length > 1 || !onlyLine)) {
		return needsDecision(
			'refund_partial_split',
			'Partial refund of a split payment. Choose which line it reduces.'
		);
	}
	const lines: SuggestedLine[] =
		isFull || !onlyLine
			? original.lines.map((line) => ({
					...line,
					amountCents: -line.amountCents,
					source: 'suggested'
				}))
			: [
					{
						...onlyLine,
						amountCents: partialCents(refund, original, onlyLine),
						source: 'suggested'
					}
				];
	return {
		status: 'suggested',
		code: 'refund',
		reason: `${what} It takes back the same accounts.`,
		planId: null,
		lines
	};
}

interface Sorted {
	fresh: Extract<RowOutcome, { kind: 'payment' }>[];
	duplicates: PayPalPayment[];
	closed: string[];
}

/** Splits the payments of the file into new ones, duplicates and rows in a closed month. */
function sortPayments(rows: readonly RowOutcome[], context: ImportContext): Sorted {
	const sorted: Sorted = { fresh: [], duplicates: [], closed: [] };
	const seenIds = new Set(context.existingTransactionIds);
	const seenKeys = new Set(context.existingFallbackKeys);
	for (const row of rows) {
		if (row.kind !== 'payment') continue;
		const { payment } = row;
		const id = payment.transactionId;
		const key = fallbackKey(payment);
		const isDuplicate = id === null ? seenKeys.has(key) : seenIds.has(id);
		if (isDuplicate) {
			sorted.duplicates.push(payment);
			continue;
		}
		const month = payment.dateLocal.slice(0, 7);
		if (context.closedMonths.has(month)) {
			sorted.closed.push(month);
			continue;
		}
		if (id === null) seenKeys.add(key);
		else seenIds.add(id);
		sorted.fresh.push(row);
	}
	return sorted;
}

function dateRangeOf(rows: readonly RowOutcome[]): ImportPlan['dateRange'] {
	const dates = rows.flatMap((row) => (row.kind === 'payment' ? [row.payment.dateLocal] : []));
	if (dates.length === 0) return null;
	dates.sort((a, b) => a.localeCompare(b));
	return { from: dates[0] ?? '', to: dates.at(-1) ?? '' };
}

/** Finds the payment a refund takes back: stored already, or another row of the same file. */
function planRefund(
	payment: PayPalPayment,
	context: ImportContext,
	rowsById: ReadonlyMap<string, PayPalPayment>
): Pick<PlannedPayment, 'refundOf' | 'suggestion'> {
	const parent = payment.parentTransactionId ?? '';
	const stored = context.originals.get(parent);
	if (stored)
		return { refundOf: { stored: stored.id }, suggestion: suggestRefund(payment, stored) };
	const inFile = rowsById.get(parent);
	if (!inFile) return { refundOf: null, suggestion: suggestRefund(payment, null) };
	// An original in the same file cannot be confirmed yet.
	const original: KnownOriginal = {
		id: 0,
		dateLocal: inFile.dateLocal,
		grossCents: inFile.grossCents,
		currency: inFile.currency,
		confirmed: false,
		lines: [],
		sentLetterYear: null
	};
	return {
		refundOf: { rowNumber: inFile.rowNumber },
		suggestion: suggestRefund(payment, original)
	};
}

/** Builds the plan for one file. Nothing is saved here. */
export function planImport(rows: readonly RowOutcome[], context: ImportContext): ImportPlan {
	const { fresh, duplicates, closed } = sortPayments(rows, context);
	const converted = convertedUsdCents(rows, context.waitingForConversion);
	const conversions = [...context.waitingForConversion].flatMap((transactionId) => {
		const amount = converted.get(transactionId);
		return amount === undefined ? [] : [{ transactionId, convertedUsdCents: amount }];
	});
	const donors = new DonorBook(context.donors, context.rules.organizationKeywords);
	const donorsById = new Map(context.donors.map((donor) => [donor.id, donor]));
	const rowsById = new Map<string, PayPalPayment>();
	for (const { payment } of fresh) {
		if (payment.transactionId !== null) rowsById.set(payment.transactionId, payment);
	}

	// Donors of the payments first, so a refund can take the donor of the payment it takes
	// back, whatever email it names and wherever its row is in the file.
	const donorByRow = new Map<number, number | null>();
	for (const { role, payment } of fresh) {
		if (role !== 'refund') donorByRow.set(payment.rowNumber, donors.find(payment));
	}
	const refundDonor = (payment: PayPalPayment): number | null => {
		const parent = payment.parentTransactionId ?? '';
		// The editor may have moved a stored payment to another donor.
		const ofStored = context.originals.get(parent)?.donorId;
		const inFile = rowsById.get(parent);
		const ofFile = inFile ? donorByRow.get(inFile.rowNumber) : undefined;
		return ofStored ?? ofFile ?? donors.find(payment);
	};

	const payments = fresh.map(({ role, payment }): PlannedPayment => {
		const amount =
			payment.transactionId === null ? null : (converted.get(payment.transactionId) ?? null);
		if (role === 'refund') {
			return {
				payment,
				donorRef: refundDonor(payment),
				convertedUsdCents: amount,
				...planRefund(payment, context, rowsById)
			};
		}
		const donorRef = donorByRow.get(payment.rowNumber) ?? null;
		const base = { payment, donorRef, convertedUsdCents: amount };
		const donor = donorRef !== null && donorRef > 0 ? donorsById.get(donorRef) : undefined;
		const suggestion = suggestSplit(
			{
				dateLocal: payment.dateLocal,
				grossCents: payment.grossCents,
				feeCents: payment.feeCents,
				currency: payment.currency,
				convertedUsdCents: amount,
				transactionId: payment.transactionId,
				role,
				subscriptionId: payment.subscriptionId,
				linkedPlanId: context.subscriptionPlans.get(payment.subscriptionId ?? '') ?? null,
				payerName: payment.payerName,
				donorType: donor?.typeConfirmed ? donor.type : null
			},
			context.rules
		);
		return { ...base, refundOf: null, suggestion };
	});

	const used = new Set(payments.map((planned) => planned.donorRef));
	const newDonors = donors.created.filter((donor) => used.has(donor.key));
	return {
		payments,
		newDonors,
		summary: summarize(payments, newDonors, context),
		duplicates,
		conversions,
		closedMonths: countBy(closed)
			.map(({ description, count }) => ({ month: description, count }))
			.sort((a, b) => a.month.localeCompare(b.month)),
		notMoneyIn: countBy(
			rows.flatMap((row) => (row.kind === 'not_money_in' ? [row.description] : []))
		),
		notMoneyInRows: rows.flatMap((row) =>
			row.kind === 'not_money_in'
				? [
						{
							rowNumber: row.rowNumber,
							description: row.description,
							currency: row.currency,
							grossCents: row.grossCents
						}
					]
				: []
		),
		unknownTypes: countBy(
			fresh.flatMap((row) => (row.role === 'unknown' ? [row.payment.description] : []))
		),
		unknownNegative: rows.flatMap((row) =>
			row.kind === 'unknown_negative'
				? [{ rowNumber: row.rowNumber, description: row.description, grossCents: row.grossCents }]
				: []
		),
		unreadable: rows.flatMap((row) =>
			row.kind === 'unreadable' ? [{ rowNumber: row.rowNumber, reason: row.reason }] : []
		),
		dateRange: dateRangeOf(rows),
		rowCount: rows.length
	};
}

/** "3 payments are in October, which is closed. Reopen October to import them." */
export function closedMonthNotice(entry: { month: string; count: number }): string {
	const name = monthName(entry.month);
	const subject = entry.count === 1 ? '1 payment is' : `${entry.count} payments are`;
	const object = entry.count === 1 ? 'it' : 'them';
	return `${subject} in ${name}, which is closed. Reopen ${name} to import ${object}.`;
}
