// Money is integer cents everywhere. These functions never go through floating-point
// dollars, so "0.29" is always 29 cents and totals on tax letters stay exact.

const MONEY_PATTERN = /^(-?)\$?(\d+)(?:\.(\d{1,2}))?$/;

/**
 * Parses a money string such as "15", "15.00", "-0.80" or "12,345.67" into integer cents.
 * Throws if the input is not a plain amount with at most two decimals.
 */
export function toCents(input: string): number {
	const match = MONEY_PATTERN.exec(input.trim().replaceAll(',', ''));
	if (!match) throw new Error(`Not a money amount: "${input}"`);
	const [, sign, dollars, fraction = ''] = match;
	const cents = Number(dollars) * 100 + Number(fraction.padEnd(2, '0'));
	if (!Number.isSafeInteger(cents)) throw new Error(`Money amount is too large: "${input}"`);
	return sign && cents !== 0 ? -cents : cents;
}

/** Formats integer cents for display: 125000 becomes "$1,250.00", -80 becomes "-$0.80". */
export function formatCents(cents: number): string {
	if (!Number.isSafeInteger(cents)) throw new Error(`Not a whole number of cents: ${cents}`);
	const abs = Math.abs(cents);
	const dollars = Math.floor(abs / 100).toLocaleString('en-US');
	const fraction = String(abs % 100).padStart(2, '0');
	return `${cents < 0 ? '-' : ''}$${dollars}.${fraction}`;
}

/**
 * Integer cents as a plain decimal, for a spreadsheet cell or the export preview: 4500 becomes
 * "45.00", -228 becomes "-2.28". No dollar sign and no thousands separators.
 */
export function decimalCents(cents: number): string {
	if (!Number.isSafeInteger(cents)) throw new Error(`Not a whole number of cents: ${cents}`);
	const abs = Math.abs(cents);
	const fraction = String(abs % 100).padStart(2, '0');
	return `${cents < 0 ? '-' : ''}${Math.floor(abs / 100)}.${fraction}`;
}
