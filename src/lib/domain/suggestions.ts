// Suggests how to split a PayPal payment (docs/SPEC.md section 5.1, docs/examples.md section B).
// Pure code: a payment and the price list in, a suggestion out. Nothing is saved here, and a
// suggestion is never applied without the editor confirming it.

import { formatCents } from './money.ts';

/** One row of the price list: what a plan costs between two dates and how that price splits. */
export interface PlanPrice {
	planId: number;
	planName: string;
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
	/** The US dollars PayPal paid out for a payment in another currency, when the file shows it. */
	convertedUsdCents: number | null;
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
	/** Shown to the editor in plain words. */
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

function isValidOn(price: PlanPrice, date: string): boolean {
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
	return {
		...suggestion,
		reason: `${suggestion.reason} The donor is an organization, so the contribution goes to ${account}.`
	};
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
	return {
		status: 'needs_decision',
		code: 'organization',
		reason: 'The payer looks like an organization. Check which account fits.',
		planId: null,
		lines: [line(rules, rules.organizationAccount, payment.grossCents, 'suggested')]
	};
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

/** "A", "A and B", "A, B and C". */
function listNames(names: readonly string[]): string {
	if (names.length <= 1) return names.join('');
	return `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`;
}

/** "the Patron Subscription - Print price" or "the price of A and B". */
function priceOf(prices: readonly PlanPrice[]): string {
	const names = prices.map((price) => price.planName);
	return names.length === 1 ? `the ${names[0] ?? ''} price` : `the price of ${listNames(names)}`;
}

/** ", which splits 50% subscription and 50% contribution" for a price with both parts. */
function splitClause(price: PlanPrice): string {
	const contributionCents = price.priceCents - price.valueCents;
	if (price.valueCents === 0 || contributionCents === 0) return '';
	const isWholePercent = (price.valueCents * 100) % price.priceCents === 0;
	if (!isWholePercent) {
		return `, which splits ${formatCents(price.valueCents)} subscription and ${formatCents(contributionCents)} contribution`;
	}
	const valuePercent = (price.valueCents * 100) / price.priceCents;
	return `, which splits ${valuePercent}% subscription and ${100 - valuePercent}% contribution`;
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
		const name = rules.planPrices.find((entry) => entry.planId === planId)?.planName;
		return {
			status: 'needs_decision',
			code: 'linked_plan_no_price',
			reason: name
				? `The linked plan ${name} has no price on this date.`
				: 'The linked plan has no price on this date.',
			planId,
			lines: []
		};
	}
	if (price.priceCents !== payment.grossCents) {
		return {
			status: 'needs_decision',
			code: 'linked_plan_amount_differs',
			reason: `Amount ${formatCents(payment.grossCents)} differs from the plan price ${formatCents(price.priceCents)} on this date.`,
			planId,
			lines: []
		};
	}
	return {
		status: 'suggested',
		code: 'linked_plan',
		reason: `Linked subscription: ${price.planName}.`,
		planId,
		lines: linesFromPrice(rules, price, 'plan', payment)
	};
}

/** Step 2: a recurring payment whose subscription ID is not linked yet. */
function suggestByPrice(payment: PaymentToSuggest, rules: SuggestionRules): Suggestion {
	const amount = formatCents(payment.grossCents);
	const matches = pricesOn(rules, payment.dateLocal).filter(
		(price) => price.priceCents === payment.grossCents
	);
	const [first] = matches;
	if (!first) {
		return {
			status: 'needs_decision',
			code: 'recurring_no_price_match',
			reason: `Recurring payment of ${amount} matches no plan price.`,
			planId: null,
			lines: [line(rules, contributionAccountFor(payment, rules), payment.grossCents, 'suggested')]
		};
	}
	if (!matches.every((price) => sameSplit(price, first))) {
		return {
			status: 'needs_decision',
			code: 'price_match_plans_differ',
			reason: `${amount} is ${priceOf(matches)}, and they split differently. Choose the plan.`,
			planId: null,
			lines: []
		};
	}
	return {
		status: 'suggested',
		code: 'price_match',
		reason: `Matched by price: ${amount} is ${priceOf(matches)}${splitClause(first)}.`,
		// Two plans at one price give the same split, so the app does not ask which (examples B3).
		planId: matches.length === 1 ? first.planId : null,
		lines: linesFromPrice(rules, first, 'suggested', payment)
	};
}

/** Step 3: a one-time payment. A contribution, unless something contradicts it. */
function suggestOneTime(payment: PaymentToSuggest, rules: SuggestionRules): Suggestion {
	const amount = formatCents(payment.grossCents);
	const subscriptionPrices = pricesOn(rules, payment.dateLocal).filter(
		(price) => price.kind === 'subscription' && price.priceCents === payment.grossCents
	);
	if (subscriptionPrices.length > 0) {
		return {
			status: 'needs_decision',
			code: 'one_time_at_subscription_price',
			reason: `${amount} is also ${priceOf(subscriptionPrices)}. Check whether this is a contribution or a subscription.`,
			planId: null,
			lines: []
		};
	}
	if (looksLikeUnansweredOrganization(payment, rules)) return askAboutOrganization(payment, rules);
	return {
		status: 'suggested',
		code: 'one_time',
		reason: 'One-time payment, no subscription.',
		planId: null,
		lines: [line(rules, contributionAccountFor(payment, rules), payment.grossCents, 'suggested')]
	};
}

/** Rounds a division of whole numbers to the nearest whole number, halves away from zero. */
export function divideRounded(numerator: number, denominator: number): number {
	const sign = Math.sign(numerator) * Math.sign(denominator);
	const [top, bottom] = [Math.abs(numerator), Math.abs(denominator)];
	// No doubling of the numerator: that could pass the largest whole number a double holds.
	const remainder = top % bottom;
	const roundUp = remainder >= bottom - remainder ? 1 : 0;
	return sign * (Math.floor(top / bottom) + roundUp);
}

/**
 * The gross amount in US dollars of a payment in another currency (examples A12b):
 * the dollars PayPal paid out x (foreign gross / foreign net), rounded to cents. null when the
 * file has no conversion row, or the amounts cannot give an answer.
 */
export function usdGrossCents(payment: {
	grossCents: number;
	feeCents: number;
	convertedUsdCents: number | null;
}): number | null {
	const netCents = payment.grossCents + payment.feeCents;
	if (payment.convertedUsdCents === null) return null;
	// Money in has three positive amounts, and a refund three negative ones.
	const sign = Math.sign(payment.grossCents);
	if (sign === 0 || Math.sign(netCents) !== sign) return null;
	if (Math.sign(payment.convertedUsdCents) !== sign) return null;
	const product = payment.convertedUsdCents * payment.grossCents;
	if (!Number.isSafeInteger(product)) return null;
	const usd = divideRounded(product, netCents);
	return Number.isSafeInteger(usd) ? usd : null;
}

/** The amounts of a payment that say what it is worth in US dollars. */
export interface DollarSource {
	currency: string;
	grossCents: number;
	feeCents: number;
	convertedUsdCents: number | null;
}

/**
 * The US dollar amount of a refund in another currency (examples C5): the same share of the
 * original's dollar amount as the refund is of the original's foreign amount. A full refund
 * is then exactly minus the original's lines. null when the original has no dollar amount.
 */
function refundUsdCents(refundGrossCents: number, original: DollarSource): number | null {
	const originalUsd = usdGrossCents(original);
	if (originalUsd === null) return null;
	const product = originalUsd * refundGrossCents;
	return Number.isSafeInteger(product) ? divideRounded(product, original.grossCents) : null;
}

/**
 * What a payment's split lines must add up to: always US dollars. null means the payment
 * cannot be confirmed yet, because it is in another currency and has no conversion row.
 * A refund in another currency takes its dollar amount from the payment it takes back, or
 * else from its own conversion row.
 */
export function splitTotalCents(
	payment: DollarSource & { refundOf?: DollarSource | null }
): number | null {
	if (payment.currency === 'USD') return payment.grossCents;
	const original = payment.refundOf;
	if (payment.grossCents < 0 && original?.currency === payment.currency) {
		// The original's dollars come first (D39). Without them, the refund's own conversion.
		return refundUsdCents(payment.grossCents, original) ?? usdGrossCents(payment);
	}
	return usdGrossCents(payment);
}

/** "50.00" for an amount in a currency that is not US dollars. */
function plainAmount(cents: number): string {
	return formatCents(cents).replace('$', '');
}

/** The rules for a payment in US dollars, in the order of SPEC section 5.1. */
function suggestByRules(payment: PaymentToSuggest, rules: SuggestionRules): Suggestion {
	if (payment.grossCents <= 0) {
		return needsDecision('not_money_in', 'This amount is not money in.');
	}
	if (payment.role === 'unknown') {
		return needsDecision('unknown_description', 'PayPal type not recognized.');
	}
	if (payment.subscriptionId === null) return suggestOneTime(payment, rules);
	// A recurring payment from a name that looks like an organization waits for the answer too.
	if (looksLikeUnansweredOrganization(payment, rules)) return askAboutOrganization(payment, rules);
	if (payment.linkedPlanId !== null) return suggestLinked(payment, payment.linkedPlanId, rules);
	return suggestByPrice(payment, rules);
}

function needsDecision(code: SuggestionCode, reason: string): Suggestion {
	return { status: 'needs_decision', code, reason, planId: null, lines: [] };
}

/**
 * A payment in another currency is suggested in US dollars: the rules run on its gross amount
 * in dollars, and the reason shows the calculation first.
 */
function suggestOtherCurrency(payment: PaymentToSuggest, rules: SuggestionRules): Suggestion {
	const usd = usdGrossCents(payment);
	if (usd === null || payment.convertedUsdCents === null) {
		return needsDecision(
			'other_currency',
			`This payment is in ${payment.currency}, not US dollars. It cannot be confirmed until a file with PayPal's conversion row is imported.`
		);
	}
	const received = formatCents(payment.convertedUsdCents);
	const net = plainAmount(payment.grossCents + payment.feeCents);
	const note = `This payment is in ${payment.currency}. PayPal converted it to ${received} after its fee. Before the fee that is ${formatCents(usd)} (${received} × ${plainAmount(payment.grossCents)} ÷ ${net}).`;
	const inDollars = {
		...payment,
		grossCents: usd,
		feeCents: payment.convertedUsdCents - usd,
		currency: 'USD'
	};
	const suggestion = withOrganizationNote(suggestByRules(inDollars, rules), payment, rules);
	return { ...suggestion, reason: `${note} ${suggestion.reason}` };
}

/**
 * Suggests a split for one PayPal payment of money in. Refunds are not handled here
 * (examples section C): a zero or negative amount only gets "needs decision".
 */
export function suggestSplit(payment: PaymentToSuggest, rules: SuggestionRules): Suggestion {
	if (payment.transactionId === null) {
		return needsDecision('no_transaction_id', 'No PayPal transaction ID.');
	}
	if (payment.currency !== 'USD') return suggestOtherCurrency(payment, rules);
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
	needs_decision: 'Needs decision',
	confirmed: 'Confirmed',
	excluded: 'Not income'
};

/** A payment's status in words, as the filter menu names it. */
export function statusLabel(status: string): string {
	return STATUS_LABELS[status] ?? status;
}
