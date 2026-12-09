// What one payment does to a donor's year-end letter (docs/SPEC.md sections 3.1 and 4.5,
// docs/examples.md sections E and F). Pure code: the letter wording comes in as a template.

import { monthName } from './import-plan.ts';
import { formatCents } from './money.ts';

/** "2026-11-14" becomes "November 14, 2026", the date format of a letter. */
export function letterDate(isoDate: string): string {
	const [year = '', , day = ''] = isoDate.split('-');
	return `${monthName(isoDate)} ${Number(day)}, ${year}`;
}

export interface SubscriptionPayment {
	dateLocal: string;
	/** Everything the donor paid, in US dollars. */
	paidCents: number;
	/** The part that is the value of what the donor received. */
	valueCents: number;
	/** The part that is a contribution. */
	contributionCents: number;
	/** What the donor received, from the plan: "a one-year Patron print subscription to …". */
	description: string;
}

/**
 * The paragraph a letter needs for a payment that is part subscription, part contribution.
 * The template is the setting `letter_v2_subscription_sentence`.
 */
export function subscriptionSentence(template: string, payment: SubscriptionPayment): string {
	const values: Record<string, string> = {
		contribution: formatCents(payment.contributionCents),
		paid: formatCents(payment.paidCents),
		date: letterDate(payment.dateLocal),
		description: payment.description,
		value: formatCents(payment.valueCents)
	};
	return template.replaceAll(/\{(\w+)\}/g, (placeholder, name: string) =>
		Object.hasOwn(values, name) ? (values[name] ?? placeholder) : placeholder
	);
}

export interface LetterLine {
	/** The letter role of the line's account. */
	letterRole: string;
	amountCents: number;
}

export interface LetterEffect {
	/** What this payment adds to the contribution total. Negative for a refund. */
	contributionCents: number;
	valueCents: number;
	/** The donor's contribution total for the year with this payment counted. */
	newTotalCents: number;
	/** True when the letter must describe what the donor received for this payment. */
	needsSubscriptionSentence: boolean;
}

/**
 * The effect of a payment's lines on the letter. `otherPaymentsCents` is the donor's
 * contribution total for the year from the other confirmed payments.
 */
export function letterEffect(
	lines: readonly LetterLine[],
	otherPaymentsCents: number
): LetterEffect {
	let contributionCents = 0;
	let valueCents = 0;
	for (const line of lines) {
		if (line.letterRole === 'contribution') contributionCents += line.amountCents;
		if (line.letterRole === 'value') valueCents += line.amountCents;
	}
	return {
		contributionCents,
		valueCents,
		newTotalCents: otherPaymentsCents + contributionCents,
		needsSubscriptionSentence: contributionCents > 0 && valueCents > 0
	};
}
