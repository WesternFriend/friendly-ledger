// Whether a month can be closed (docs/screens/close-month.md, decision D66). Pure code: counts
// in, the reasons in plain words out. No reasons means the month can be closed.

export interface CloseFacts {
	/** "November 2026". */
	label: string;
	/** Payments of the month, PayPal and checks, in any state. */
	payments: number;
	/** Payments that are suggested or need a decision. */
	toCategorize: number;
}

/** Why the month cannot be closed, one sentence each. Empty when it can. */
export function closeReasons(facts: CloseFacts): string[] {
	if (facts.payments === 0) return [`${facts.label} has no payments yet.`];
	if (facts.toCategorize === 0) return [];
	return [
		facts.toCategorize === 1
			? '1 payment still needs to be categorized.'
			: `${facts.toCategorize} payments still need to be categorized.`
	];
}

/** "1 payment marked as not income is not in the sheet." Empty for none. */
export function notIncomeLine(count: number): string {
	if (count === 0) return '';
	return count === 1
		? '1 payment marked as not income is not in the sheet.'
		: `${count} payments marked as not income are not in the sheet.`;
}
