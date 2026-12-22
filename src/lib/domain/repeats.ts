// Finds an earlier payment of the same PayPal subscription (docs/SPEC.md section 5.1,
// docs/examples.md B5c). A magazine subscription renews once a year, so a subscription that paid
// the same amount a few months ago is not one (decision D88). Pure code: only dates and amounts.

export interface RecurringPayment {
	/** The I-... ID. */
	subscriptionId: string | null;
	/** YYYY-MM-DD in the payment's own time zone. */
	dateLocal: string;
	grossCents: number;
	currency: string;
}

/** How many calendar months back an earlier payment counts. */
const MONTHS_BACK = 6;

/** Calendar months since year 0, so two dates can be compared by month. */
function monthNumber(date: string): number {
	return Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));
}

/**
 * The date of the latest payment of the same subscription and amount in one of the six calendar
 * months before this payment, or null when there is none. A payment in the same month does not
 * count: it may be a double charge.
 */
export function paidShortlyBefore(
	payment: RecurringPayment,
	others: readonly RecurringPayment[]
): string | null {
	if (payment.subscriptionId === null) return null;
	let latest: string | null = null;
	for (const other of others) {
		const months = monthNumber(payment.dateLocal) - monthNumber(other.dateLocal);
		const counts =
			other.subscriptionId === payment.subscriptionId &&
			other.grossCents === payment.grossCents &&
			other.currency === payment.currency &&
			months >= 1 &&
			months <= MONTHS_BACK;
		if (counts && (latest === null || other.dateLocal > latest)) latest = other.dateLocal;
	}
	return latest;
}
