// The subscription type of a payment coded as a subscription (docs/screens/categorize.md,
// "Subscription type", D89). Pure code.

import { isValidOn, type PlanPrice } from './suggestions.ts';

interface CodedLine {
	accountCode: string;
	amountCents: number;
}

/** True when a line goes to an account for subscriptions, for all or a part of the payment. */
export function hasSubscriptionLine(
	lines: readonly Pick<CodedLine, 'accountCode'>[],
	accounts: readonly { code: string; letterRole: string }[]
): boolean {
	return lines.some((line) =>
		accounts.some((account) => account.code === line.accountCode && account.letterRole === 'value')
	);
}

/**
 * The one subscription whose price and value on this date are the total and the subscription
 * part of these lines. null when none or more than one fits: the app does not pick.
 */
export function planForLines(
	planPrices: readonly PlanPrice[],
	dateLocal: string,
	lines: readonly CodedLine[]
): number | null {
	const totalCents = lines.reduce((sum, line) => sum + line.amountCents, 0);
	const fits = planPrices.filter((price) => {
		const valueCents = lines
			.filter((line) => line.accountCode === price.valueAccount)
			.reduce((sum, line) => sum + line.amountCents, 0);
		return (
			price.kind === 'subscription' &&
			isValidOn(price, dateLocal) &&
			price.priceCents === totalCents &&
			price.valueCents === valueCents &&
			valueCents > 0
		);
	});
	const [first, second] = new Set(fits.map((price) => price.planId));
	return second === undefined ? (first ?? null) : null;
}
