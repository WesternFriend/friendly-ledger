// Why a payment got its suggestion, in plain words. The payment stores only the suggestion
// code and its values. The sentence is built here when a screen shows it, so a change of
// wording or of a plan's short name shows on every payment at once (decision D48).

import { formatAmount, formatDate } from './import-plan.ts';
import { formatCents } from './money.ts';

/** The values of one reason. Stored with the payment as JSON, so the names must not change. */
export interface ReasonParams {
	/** The plans the reason names. */
	planIds?: number[];
	/** The amount of the payment. */
	amountCents?: number;
	/** The plan's price on the payment's date. */
	priceCents?: number;
	/** The part of the price that is the value of the subscription. */
	valueCents?: number;
	/** The date the same subscription paid this amount before. */
	earlierDate?: string;
	/** A refund: the payment it takes back. */
	originalCents?: number;
	originalCurrency?: string;
	originalDate?: string;
	/** A refund of an earlier year: the year whose letter was sent. */
	sentYear?: number;
}

/** Why a payment in another currency waits in "Needs your decision" and cannot be confirmed. */
export const OTHER_CURRENCY_REASON = 'Payments in other currencies are not supported yet.';

/** Why a check marked "Split…" waits for its lines. */
export const SPLIT_REASON = 'This check needs a split. Enter the accounts and amounts.';

/** "A", "A and B", "A, B and C". */
function listNames(names: readonly string[]): string {
	if (names.length <= 1) return names.join('');
	return `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`;
}

/** The short names of the plans, each with "the". A plan that is gone is left out. */
function plansOf(params: ReasonParams, shortNames: ReadonlyMap<number, string>): string[] {
	return (params.planIds ?? []).flatMap((id) => {
		const name = shortNames.get(id);
		return name === undefined ? [] : [`the ${name}`];
	});
}

/** "the Patron print subscription price" or "the price of the A and the B". */
function priceOf(names: readonly string[]): string {
	if (names.length === 0) return 'a plan price';
	return names.length === 1 ? `${names[0] ?? ''} price` : `the price of ${listNames(names)}`;
}

/** ", which splits 50% subscription and 50% contribution" for a price with both parts. */
function splitClause(priceCents: number, valueCents: number): string {
	const contributionCents = priceCents - valueCents;
	if (valueCents === 0 || contributionCents === 0) return '';
	const isWholePercent = (valueCents * 100) % priceCents === 0;
	if (!isWholePercent) {
		return `, which splits ${formatCents(valueCents)} subscription and ${formatCents(contributionCents)} contribution`;
	}
	const valuePercent = (valueCents * 100) / priceCents;
	return `, which splits ${valuePercent}% subscription and ${100 - valuePercent}% contribution`;
}

function refundOf(params: ReasonParams): string {
	const amount = formatAmount(params.originalCents ?? 0, params.originalCurrency ?? 'USD');
	return `Refund of the ${amount} payment on ${formatDate(params.originalDate ?? '')}.`;
}

type Writer = (params: ReasonParams, plans: string[]) => string;

const amountOf = (params: ReasonParams) => formatCents(params.amountCents ?? 0);
const priceCentsOf = (params: ReasonParams) => formatCents(params.priceCents ?? 0);

// One sentence for each suggestion code. A reason gives the clue and never repeats the
// question in the heading of the Categorize screen.
const WRITERS: Record<string, Writer> = {
	linked_plan: (params) =>
		`The PayPal subscription is linked to this plan, and ${priceCentsOf(params)} is its price.`,
	linked_plan_amount_differs: (params, plans) =>
		`${capital(plans[0] ?? 'the linked plan')} costs ${priceCentsOf(params)} on this date, but this payment is ${amountOf(params)}.`,
	linked_plan_no_price: (_, plans) =>
		`${capital(plans[0] ?? 'the linked plan')} has no price on this date.`,
	price_match: (params, plans) =>
		`${amountOf(params)} is ${priceOf(plans)}${splitClause(params.amountCents ?? 0, params.valueCents ?? 0)}.`,
	price_match_plans_differ: (params, plans) =>
		`${amountOf(params)} is ${priceOf(plans)}, which split differently.`,
	recurring_no_price_match: (params) =>
		`Recurring payment of ${amountOf(params)} matches no plan price.`,
	monthly_contribution: (params, plans) => {
		const link = plans[0] === undefined ? '' : `is linked to ${plans[0]}, but it `;
		return `This PayPal subscription ${link}also paid ${amountOf(params)} on ${formatDate(params.earlierDate ?? '')}. A magazine subscription renews once a year.`;
	},
	one_time: () => 'One-time payment, no subscription.',
	one_time_at_subscription_price: (params, plans) =>
		`${amountOf(params)} is ${priceOf(plans)}, but it came as a one-time payment, not a renewal.`,
	unknown_description: () => 'PayPal type not recognized.',
	no_transaction_id: () => 'No PayPal transaction ID.',
	other_currency: () => OTHER_CURRENCY_REASON,
	not_money_in: () => 'This amount is not money in.',
	payment_out: () => 'Payment out of the PayPal balance. Choose the expense account.',
	check_split: () => SPLIT_REASON,
	refund: (params) => `${refundOf(params)} It takes back the same accounts.`,
	refund_original_missing: () => 'Refund of a payment that is not in the app.',
	refund_original_not_confirmed: (params) => `${refundOf(params)} Categorize that payment first.`,
	refund_partial_split: () => 'Partial refund of a split payment. Choose which line it reduces.',
	refund_other_currency: (params) =>
		`${refundOf(params)} The refund or the payment is not in US dollars, and the app does not work out such a refund yet.`,
	refund_letter_sent: (params) =>
		`Refund of a ${params.sentYear ?? ''} payment. The ${params.sentYear ?? ''} letter was already sent.`
};

function capital(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * The reason sentence for a suggestion code and its values. `shortNames` gives each plan's
 * name on screen. An unknown code gives no sentence.
 */
export function reasonText(
	code: string,
	params: ReasonParams,
	shortNames: ReadonlyMap<number, string>
): string {
	const writer = WRITERS[code];
	if (!writer) return '';
	return writer(params, plansOf(params, shortNames));
}

/** Reads the values stored with a payment. Anything that is not an object gives no values. */
export function parseReasonParams(json: string | null): ReasonParams {
	if (json === null || json === '') return {};
	try {
		const parsed: unknown = JSON.parse(json);
		return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? parsed : {};
	} catch {
		return {};
	}
}
