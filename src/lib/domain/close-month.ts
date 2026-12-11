// Whether a month can be closed (docs/screens/close-month.md, decision D66). Pure code: counts
// in, the reasons in plain words out. No reasons means the month can be closed.

import { formatDate } from './import-plan.ts';
import { formatCents } from './money.ts';

/** A saved deposit of the month whose checks do not add up to the bank statement. */
export interface DepositOff {
	/** YYYY-MM-DD. */
	depositDate: string;
	/** The bank statement amount. */
	expectedCents: number;
	/** The checks entered. */
	checksCents: number;
}

/** A saved deposit of the month. expectedCents is null when no bank total was typed (D63). */
export interface SavedDeposit {
	depositDate: string;
	expectedCents: number | null;
	checksCents: number;
}

/**
 * The deposits whose checks do not add up to the bank statement. A deposit with no bank
 * total is "Not compared", never "does not match", so it does not block closing.
 */
export function depositsOff(deposits: readonly SavedDeposit[]): DepositOff[] {
	return deposits.flatMap(({ depositDate, expectedCents, checksCents }) =>
		expectedCents === null || expectedCents === checksCents
			? []
			: [{ depositDate, expectedCents, checksCents }]
	);
}

export interface CloseFacts {
	/** "November 2026". */
	label: string;
	/** Payments of the month, PayPal and checks, in any state. */
	payments: number;
	/** Payments that are suggested or need a decision. */
	toCategorize: number;
	depositsOff: readonly DepositOff[];
}

/** "The deposit of Nov 21, 2026 is $50.00 short of the bank statement." */
export function depositReason(deposit: DepositOff): string {
	const difference = deposit.expectedCents - deposit.checksCents;
	const amount = formatCents(Math.abs(difference));
	const where = difference > 0 ? 'short of' : 'more than';
	return `The deposit of ${formatDate(deposit.depositDate)} is ${amount} ${where} the bank statement.`;
}

/** Why the month cannot be closed, one sentence each. Empty when it can. */
export function closeReasons(facts: CloseFacts): string[] {
	if (facts.payments === 0) return [`${facts.label} has no payments yet.`];
	const reasons: string[] = [];
	if (facts.toCategorize > 0) {
		reasons.push(
			facts.toCategorize === 1
				? '1 payment still needs to be categorized.'
				: `${facts.toCategorize} payments still need to be categorized.`
		);
	}
	for (const deposit of facts.depositsOff) reasons.push(depositReason(deposit));
	return reasons;
}

/** "1 payment marked as not income is not in the sheet." Empty for none. */
export function notIncomeLine(count: number): string {
	if (count === 0) return '';
	return count === 1
		? '1 payment marked as not income is not in the sheet.'
		: `${count} payments marked as not income are not in the sheet.`;
}
