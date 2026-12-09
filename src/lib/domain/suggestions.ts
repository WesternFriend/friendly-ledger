// Suggests how to split a PayPal payment (docs/SPEC.md section 5.1, docs/examples.md section B).
// Pure code: a payment and the price list in, a suggestion out. Nothing is saved here, and a
// suggestion is never applied without the editor confirming it.

import { formatCents } from './money.ts';
import { reasonText, type ReasonParams } from './reasons.ts';

/** One row of the price list: what a plan costs between two dates and how that price splits. */
export interface PlanPrice {
	planId: number;
	/** PayPal's name of the plan. */
	planName: string;
	/** The plan's name on screen, used in reasons. */
	shortName: string;
	kind: 'subscription' | 'recurring_donation' | 'one_time';
	/** YYYY-MM-DD, first day the price applies. */
	validFrom: string;
	/** YYYY-MM-DD, last day the price applies. null means it still applies. */
	validTo: string | null;
	priceCents: number;
	/** The part that pays for what the donor received. The rest is a contribution. */
	valueCents: number;
	valueAccount: string | null;
	contributionAccount: string | null;
}

/** The data the rules work from. All of it is editable in Settings, so none of it is fixed here. */
export interface SuggestionRules {
	planPrices: readonly PlanPrice[];
	/** Each account's default class, or null when it has none. */
	accountClasses: ReadonlyMap<string, string | null>;
	/** Where a contribution from a person goes (420 in the seed data). */
	contributionAccount: string;
	/** Where a contribution from an organization goes (420.2 in the seed data). */
	organizationAccount: string;
	/** Words that make a payer name look like an organization (SPEC section 5.5). */
	organizationKeywords: readonly string[];
}

export interface PaymentToSuggest {
	/** YYYY-MM-DD in the payment's own time zone. */
	dateLocal: string;
	/** In the payment's own currency. */
	grossCents: number;
	/** PayPal's fee in the payment's own currency. Negative or zero. */
	feeCents: number;
	currency: string;
	/** null when the file had no Transaction ID for the row (examples A7). */
	transactionId: string | null;
	/** "unknown" means the PayPal Description value is not in the list (examples A9). */
	role: 'income' | 'unknown';
	/** The I-... ID of a recurring payment, or null for a one-time payment. */
	subscriptionId: string | null;
	/** The plan this subscription ID is linked to, or null when it is not linked yet. */
	linkedPlanId: number | null;
	payerName: string | null;
	/** What the editor said this donor is, or null when she has not been asked yet. */
	donorType: 'person' | 'organization' | null;
}

/**
 * Why a payment got its suggestion. Stored with the payment. "Similar payments" share a code,
 * so these names must not change once data exists.
 */
export type SuggestionCode =
	| 'linked_plan'
	| 'linked_plan_amount_differs'
	| 'linked_plan_no_price'
	| 'price_match'
	| 'price_match_plans_differ'
	| 'recurring_no_price_match'
	| 'one_time'
	| 'one_time_at_subscription_price'
	| 'organization'
	| 'unknown_description'
	| 'no_transaction_id'
	| 'other_currency'
	| 'not_money_in';

export interface SuggestedLine {
	accountCode: string;
	classCode: string | null;
	amountCents: number;
	/** "plan" for a linked subscription, "suggested" otherwise. */
	source: 'plan' | 'suggested';
}

export interface Suggestion {
	status: 'suggested' | 'needs_decision';
	code: SuggestionCode;
	/** The values of the reason. Stored with the payment; the sentence is built from them. */
	params: ReasonParams;
	/** The reason in plain words, built from the code and the values (reasons.ts). */
	reason: string;
	/**
	 * The plan the suggestion comes from. For "price_match" the subscription is linked to this
	 * plan when the editor confirms. null when no single plan applies.
	 */
	planId: number | null;
	/**
	 * For "suggested": the split, which adds up to the gross amount. For "needs_decision": the
	 * first choice to offer, or empty when the app offers none. The fee is never part of a split.
	 */
	lines: SuggestedLine[];
}

export function isValidOn(price: PlanPrice, date: string): boolean {
	return price.validFrom <= date && (price.validTo === null || date <= price.validTo);
}

function pricesOn(rules: SuggestionRules, date: string): PlanPrice[] {
	return rules.planPrices.filter((price) => isValidOn(price, date));
}

function line(
	rules: SuggestionRules,
	accountCode: string,
	amountCents: number,
	source: SuggestedLine['source']
): SuggestedLine {
	return {
		accountCode,
		classCode: rules.accountClasses.get(accountCode) ?? null,
		amountCents,
		source
	};
}

/**
 * Where a contribution line goes. A donor marked as an organization gets the organization
 * account (420.2) in place of the ordinary contribution account (420). Subscription value
 * lines and other accounts are never changed.
 */
function contributionAccountFor(
	payment: PaymentToSuggest,
	rules: SuggestionRules,
	account: string = rules.contributionAccount
): string {
	const swap = payment.donorType === 'organization' && account === rules.contributionAccount;
	return swap ? rules.organizationAccount : account;
}

/** Adds the sentence that says why a contribution line uses the organization account. */
function withOrganizationNote(
	suggestion: Suggestion,
	payment: PaymentToSuggest,
	rules: SuggestionRules
): Suggestion {
	const account = rules.organizationAccount;
	const used =
		payment.donorType === 'organization' &&
		account !== rules.contributionAccount &&
		suggestion.lines.some((entry) => entry.accountCode === account);
	if (!used) return suggestion;
	return reasoned(rules, {
		...suggestion,
		params: { ...suggestion.params, organizationAccount: account }
	});
}

/** True while the editor has not said what this donor is and the name has a keyword. */
function looksLikeUnansweredOrganization(
	payment: PaymentToSuggest,
	rules: SuggestionRules
): boolean {
	return (
		payment.donorType === null &&
		looksLikeOrganization(payment.payerName, rules.organizationKeywords)
	);
}

function askAboutOrganization(payment: PaymentToSuggest, rules: SuggestionRules): Suggestion {
	return reasoned(rules, {
		status: 'needs_decision',
		code: 'organization',
		params: {},
		planId: null,
		lines: [line(rules, rules.organizationAccount, payment.grossCents, 'suggested')]
	});
}

/** The split lines a price list entry gives: the value part first, then the contribution part. */
function linesFromPrice(
	rules: SuggestionRules,
	price: PlanPrice,
	source: SuggestedLine['source'],
	payment: PaymentToSuggest
): SuggestedLine[] {
	const lines: SuggestedLine[] = [];
	const contributionCents = price.priceCents - price.valueCents;
	if (price.valueCents > 0 && price.valueAccount !== null) {
		lines.push(line(rules, price.valueAccount, price.valueCents, source));
	}
	if (contributionCents > 0 && price.contributionAccount !== null) {
		const account = contributionAccountFor(payment, rules, price.contributionAccount);
		lines.push(line(rules, account, contributionCents, source));
	}
	return lines;
}

function sameSplit(a: PlanPrice, b: PlanPrice): boolean {
	return (
		a.valueCents === b.valueCents &&
		a.valueAccount === b.valueAccount &&
		a.contributionAccount === b.contributionAccount
	);
}

/**
 * True when the name contains one of the keywords as a whole word, in any capitals.
 * "Sample Family Foundation" matches "Foundation". "Pat Fundy" does not match "Fund".
 */
export function looksLikeOrganization(name: string | null, keywords: readonly string[]): boolean {
	if (name === null) return false;
	const words = (text: string): string =>
		` ${text
			.toLowerCase()
			.split(/[^\p{L}\p{N}]+/u)
			.filter((word) => word !== '')
			.join(' ')} `;
	const nameWords = words(name);
	return keywords.some((keyword) => {
		const keywordWords = words(keyword);
		return keywordWords.trim() !== '' && nameWords.includes(keywordWords);
	});
}

/** Step 1: the subscription ID is already linked to a plan. */
function suggestLinked(
	payment: PaymentToSuggest,
	planId: number,
	rules: SuggestionRules
): Suggestion {
	const price = pricesOn(rules, payment.dateLocal).find((entry) => entry.planId === planId);
	if (!price) {
		return reasoned(rules, {
			status: 'needs_decision',
			code: 'linked_plan_no_price',
			params: { planIds: [planId] },
			planId,
			lines: []
		});
	}
	const params = { planIds: [planId], priceCents: price.priceCents };
	if (price.priceCents !== payment.grossCents) {
		return reasoned(rules, {
			status: 'needs_decision',
			code: 'linked_plan_amount_differs',
			params: { ...params, amountCents: payment.grossCents },
			planId,
			lines: []
		});
	}
	return reasoned(rules, {
		status: 'suggested',
		code: 'linked_plan',
		params,
		planId,
		lines: linesFromPrice(rules, price, 'plan', payment)
	});
}

/** Step 2: a recurring payment whose subscription ID is not linked yet. */
function suggestByPrice(payment: PaymentToSuggest, rules: SuggestionRules): Suggestion {
	const amountCents = payment.grossCents;
	const matches = pricesOn(rules, payment.dateLocal).filter(
		(price) => price.priceCents === amountCents
	);
	const [first] = matches;
	if (!first) {
		return reasoned(rules, {
			status: 'needs_decision',
			code: 'recurring_no_price_match',
			params: { amountCents },
			planId: null,
			lines: [line(rules, contributionAccountFor(payment, rules), amountCents, 'suggested')]
		});
	}
	const planIds = matches.map((price) => price.planId);
	if (!matches.every((price) => sameSplit(price, first))) {
		return reasoned(rules, {
			status: 'needs_decision',
			code: 'price_match_plans_differ',
			params: { planIds, amountCents },
			planId: null,
			lines: []
		});
	}
	return reasoned(rules, {
		status: 'suggested',
		code: 'price_match',
		params: { planIds, amountCents, valueCents: first.valueCents },
		// Two plans at one price give the same split, so the app does not ask which (examples B3).
		planId: matches.length === 1 ? first.planId : null,
		lines: linesFromPrice(rules, first, 'suggested', payment)
	});
}

/** Step 3: a one-time payment. A contribution, unless something contradicts it. */
function suggestOneTime(payment: PaymentToSuggest, rules: SuggestionRules): Suggestion {
	const amountCents = payment.grossCents;
	const subscriptionPrices = pricesOn(rules, payment.dateLocal).filter(
		(price) => price.kind === 'subscription' && price.priceCents === amountCents
	);
	if (subscriptionPrices.length > 0) {
		return reasoned(rules, {
			status: 'needs_decision',
			code: 'one_time_at_subscription_price',
			params: { planIds: subscriptionPrices.map((price) => price.planId), amountCents },
			planId: null,
			lines: []
		});
	}
	if (looksLikeUnansweredOrganization(payment, rules)) return askAboutOrganization(payment, rules);
	return reasoned(rules, {
		status: 'suggested',
		code: 'one_time',
		params: {},
		planId: null,
		lines: [line(rules, contributionAccountFor(payment, rules), amountCents, 'suggested')]
	});
}

/**
 * What a payment's split lines must add up to. null means the payment cannot be confirmed:
 * it is in another currency, which the app does not support yet (SPEC section 4.1).
 */
export function splitTotalCents(payment: { currency: string; grossCents: number }): number | null {
	return payment.currency === 'USD' ? payment.grossCents : null;
}

/** The rules for a payment in US dollars, in the order of SPEC section 5.1. */
function suggestByRules(payment: PaymentToSuggest, rules: SuggestionRules): Suggestion {
	if (payment.grossCents <= 0) {
		return needsDecision('not_money_in');
	}
	if (payment.role === 'unknown') {
		return needsDecision('unknown_description');
	}
	if (payment.subscriptionId === null) return suggestOneTime(payment, rules);
	// A recurring payment from a name that looks like an organization waits for the answer too.
	if (looksLikeUnansweredOrganization(payment, rules)) return askAboutOrganization(payment, rules);
	if (payment.linkedPlanId !== null) return suggestLinked(payment, payment.linkedPlanId, rules);
	return suggestByPrice(payment, rules);
}

export { OTHER_CURRENCY_REASON } from './reasons.ts';

/** A plan's name on screen, by plan ID, for the reason sentences. */
function shortNames(rules: SuggestionRules): Map<number, string> {
	return new Map(rules.planPrices.map((price) => [price.planId, price.shortName]));
}

/** Adds the reason sentence to a suggestion, from its code and values. */
function reasoned(rules: SuggestionRules, suggestion: Omit<Suggestion, 'reason'>): Suggestion {
	return {
		...suggestion,
		reason: reasonText(suggestion.code, suggestion.params, shortNames(rules))
	};
}

/** A decision that names no plan, so its sentence needs no rules. */
function needsDecision(code: SuggestionCode): Suggestion {
	const params = {};
	return {
		status: 'needs_decision',
		code,
		params,
		reason: reasonText(code, params, new Map()),
		planId: null,
		lines: []
	};
}

/**
 * Suggests a split for one PayPal payment of money in. Refunds are not handled here
 * (examples section C): a zero or negative amount only gets "needs decision".
 */
export function suggestSplit(payment: PaymentToSuggest, rules: SuggestionRules): Suggestion {
	if (payment.transactionId === null) {
		return needsDecision('no_transaction_id');
	}
	if (payment.currency !== 'USD') {
		return needsDecision('other_currency');
	}
	return withOrganizationNote(suggestByRules(payment, rules), payment, rules);
}

export interface SplitCheck {
	totalCents: number;
	/** Gross minus the lines. 0 when the split is complete. */
	remainingCents: number;
	canConfirm: boolean;
	/** The blocking message, or null when the lines add up. */
	message: string | null;
}

/** Checks that split lines add up to the payment before it can be confirmed (examples B10). */
export function checkSplit(
	grossCents: number,
	lines: readonly { amountCents: number }[]
): SplitCheck {
	let totalCents = 0;
	for (const { amountCents } of lines) totalCents += amountCents;
	const remainingCents = grossCents - totalCents;
	const canConfirm = lines.length > 0 && remainingCents === 0;
	const message =
		remainingCents === 0
			? null
			: `The lines add up to ${formatCents(totalCents)}, not ${formatCents(grossCents)}`;
	return { totalCents, remainingCents, canConfirm, message };
}

/**
 * Payments with the same key have "the same suggestion reason" and can be confirmed together
 * (SPEC section 5.1). The key uses stored values, never the reason text: the code, the plan,
 * and the amount when no single plan applies.
 */
export function similarKey(payment: {
	suggestionCode: string | null;
	suggestedPlanId: number | null;
	grossCents: number;
}): string {
	const { suggestionCode, suggestedPlanId, grossCents } = payment;
	return [suggestionCode ?? '', suggestedPlanId ?? `amount:${grossCents}`].join('|');
}

export interface SplitChoice {
	planId: number;
	planName: string;
	valueAccount: string;
	valueCents: number;
	contributionAccount: string;
	contributionCents: number;
}

/**
 * The different two-part splits among the plans that cost this amount on this date. The
 * Categorize screen offers one quick choice for each.
 */
export function splitChoices(
	planPrices: readonly PlanPrice[],
	dateLocal: string,
	grossCents: number
): SplitChoice[] {
	const choices = new Map<string, SplitChoice>();
	for (const price of planPrices) {
		const contributionCents = price.priceCents - price.valueCents;
		const { valueAccount, contributionAccount, valueCents } = price;
		const applies = isValidOn(price, dateLocal) && price.priceCents === grossCents;
		const hasBothParts = valueCents > 0 && contributionCents > 0;
		if (!applies || !hasBothParts || valueAccount === null || contributionAccount === null)
			continue;
		const key = `${valueAccount}|${valueCents}|${contributionAccount}`;
		if (choices.has(key)) continue;
		choices.set(key, {
			planId: price.planId,
			planName: price.planName,
			valueAccount,
			valueCents,
			contributionAccount,
			contributionCents
		});
	}
	return [...choices.values()];
}

/**
 * The order of the Categorize queue: payments that need a decision first, then suggested ones
 * grouped by reason, then the rest. Inside a group the given order (by date) is kept.
 */
export function queueOrder<
	T extends {
		status: string;
		suggestionCode: string | null;
		suggestedPlanId: number | null;
		grossCents: number;
	}
>(payments: readonly T[]): T[] {
	const rank = (payment: T): number =>
		['needs_decision', 'suggested'].indexOf(payment.status) + 1 || 3;
	const firstSeen = new Map<string, number>();
	for (const [index, payment] of payments.entries()) {
		const key = similarKey(payment);
		if (!firstSeen.has(key)) firstSeen.set(key, index);
	}
	const group = (payment: T): number =>
		payment.status === 'suggested' ? (firstSeen.get(similarKey(payment)) ?? 0) : 0;
	return payments
		.map((payment, index) => ({ payment, index }))
		.sort(
			(a, b) =>
				rank(a.payment) - rank(b.payment) ||
				group(a.payment) - group(b.payment) ||
				a.index - b.index
		)
		.map((entry) => entry.payment);
}

/**
 * Where a payment's lines came from, in the words of the Categorize screen. Any line the
 * editor typed makes the whole split hers.
 */
export function sourceLabel(sources: readonly string[]): string {
	if (sources.length === 0) return '';
	if (sources.includes('user')) return 'You decided';
	if (sources.every((source) => source === 'plan')) return 'Linked plan';
	if (sources.every((source) => source === 'imported')) return 'Imported from spreadsheet';
	return 'Suggested';
}

const STATUS_LABELS: Record<string, string> = {
	suggested: 'Suggested',
	needs_decision: 'Needs your decision',
	confirmed: 'Confirmed',
	excluded: 'Not income'
};

/** A payment's status in words, as the filter menu names it. */
export function statusLabel(status: string): string {
	return STATUS_LABELS[status] ?? status;
}
