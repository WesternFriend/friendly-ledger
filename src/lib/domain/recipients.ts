// The recipient list: a CSV file of the donors who get a letter, for the editor's address
// database (docs/screens/letters.md, "Recipient list"; SPEC.md 4.4).

import { decimalCents } from './money.ts';

export interface Recipient {
	name: string;
	emails: readonly string[];
	totalCents: number;
	version: 1 | 2;
}

/** One CSV value, in quotes when it holds a comma, a quote or a line break. */
export function csvField(value: string): string {
	return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

export function versionName(version: 1 | 2): string {
	return version === 2 ? 'Includes a subscription' : 'Contributions only';
}

/**
 * The whole file: a byte-order mark, so Excel on the Mac reads accented names as UTF-8, then a
 * row of column names and one row per recipient, lines ending in CRLF.
 */
export function recipientsCsv(recipients: readonly Recipient[]): string {
	const rows = [
		['Name', 'Email', 'Contribution total', 'Letter version'],
		...recipients.map((recipient) => [
			recipient.name,
			recipient.emails.join('; '),
			decimalCents(recipient.totalCents),
			versionName(recipient.version)
		])
	];
	return (
		'\uFEFF' + rows.map((row) => `${row.map((value) => csvField(value)).join(',')}\r\n`).join('')
	);
}
