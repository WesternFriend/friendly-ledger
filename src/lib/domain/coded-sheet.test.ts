import { describe, expect, it } from 'vitest';
import {
	categoryNamer,
	previewRow,
	sheetDate,
	sheetRows,
	sheetTotals,
	type SheetPayment
} from './coded-sheet.ts';

// The seeded coded-sheet mapping (SPEC.md 10) and the chart of accounts (SPEC.md 3.5).
const CATEGORIES = [
	{ category: '400 - subscription', accountCode: '400' },
	{ category: '420 - donation', accountCode: '420' },
	{ category: '465 - books, back list', accountCode: '465' },
	{ category: '420.2 · Contributions- Quaker Meetings', accountCode: '420.2' }
];
const ACCOUNTS = [
	{ code: '400', name: 'Subscriptions' },
	{ code: '420', name: 'Contributions- Individuals' },
	{ code: '420.31', name: 'Special Giving- Major Gifts' },
	{ code: '465', name: 'Sales - Backlist' }
];
const categoryOf = categoryNamer(CATEGORIES, ACCOUNTS);

function payment(fields: Partial<SheetPayment> & Pick<SheetPayment, 'lines'>): SheetPayment {
	return {
		id: 1,
		dateLocal: '2026-11-14',
		timeLocal: '',
		name: 'Pat Example',
		feeCents: 0,
		...fields
	};
}

describe('the coded PayPal sheet', () => {
	it('G1: a Patron split has the fee on the first line and a split line with fee 0', () => {
		const rows = sheetRows(
			[
				payment({
					name: 'Margaret Example',
					feeCents: -228,
					lines: [
						{ accountCode: '400', class: 'magazine', amountCents: 4500 },
						{ accountCode: '420', class: 'magazine', amountCents: 4500 }
					]
				})
			],
			categoryOf
		);
		expect(rows.map((row) => previewRow(row))).toEqual([
			['11/14/2026', 'Margaret Example', '400 - subscription', 'magazine', '45.00', '-2.28'],
			['11/14/2026', ':: split :: Margaret Example', '420 - donation', 'magazine', '45.00', '0.00']
		]);
		expect(rows.map((row) => row.split)).toEqual([false, true]);
		expect(rows[0]?.date).toBe('2026-11-14');
	});

	it('G3: an account with no category text gets its code and name', () => {
		const rows = sheetRows(
			[
				payment({
					dateLocal: '2026-11-20',
					name: 'Robin Example',
					feeCents: -1199,
					lines: [{ accountCode: '420.31', class: 'magazine', amountCents: 50_000 }]
				})
			],
			categoryOf
		);
		expect(rows.map((row) => previewRow(row))).toEqual([
			[
				'11/20/2026',
				'Robin Example',
				'420.31 · Special Giving- Major Gifts',
				'magazine',
				'500.00',
				'-11.99'
			]
		]);
	});

	it('G3: when two texts map to one account, the first in alphabetical order is used', () => {
		const namer = categoryNamer(
			[...CATEGORIES, { category: '420 - contribution', accountCode: '420' }],
			ACCOUNTS
		);
		expect(namer('420')).toBe('420 - contribution');
		expect(namer('400')).toBe('400 - subscription');
	});

	it('G4: rows are in date and time order, and a payment with no lines is left out', () => {
		const payments = [
			payment({
				id: 1,
				dateLocal: '2026-11-03',
				timeLocal: '09:00:00',
				name: 'Casey Example',
				feeCents: -79,
				lines: [{ accountCode: '420', class: 'web', amountCents: 1500 }]
			}),
			payment({
				id: 2,
				dateLocal: '2026-11-02',
				timeLocal: '14:00:00',
				name: 'Ash Example',
				feeCents: -91,
				lines: [{ accountCode: '465', class: 'books', amountCents: 2100 }]
			}),
			// Marked as not income: no split lines.
			payment({
				id: 3,
				dateLocal: '2026-11-02',
				timeLocal: '08:00:00',
				name: 'Ash Example',
				feeCents: -146,
				lines: []
			})
		];
		const rows = sheetRows(payments, categoryOf);
		expect(rows.map((row) => previewRow(row))).toEqual([
			['11/2/2026', 'Ash Example', '465 - books, back list', 'books', '21.00', '-0.91'],
			['11/3/2026', 'Casey Example', '420 - donation', 'web', '15.00', '-0.79']
		]);
		expect(sheetTotals(rows)).toEqual({
			accounts: [
				{ accountCode: '420', cents: 1500 },
				{ accountCode: '465', cents: 2100 }
			],
			feeCents: -170
		});
	});

	it('G5: a refund is written with negative amounts', () => {
		const rows = sheetRows(
			[
				payment({
					dateLocal: '2026-11-25',
					name: 'Casey Example',
					lines: [{ accountCode: '420', class: 'web', amountCents: -1500 }]
				})
			],
			categoryOf
		);
		expect(rows.map((row) => previewRow(row))).toEqual([
			['11/25/2026', 'Casey Example', '420 - donation', 'web', '-15.00', '0.00']
		]);
	});

	it('orders the totals by account code as numbers', () => {
		const rows = sheetRows(
			[
				payment({
					lines: [
						{ accountCode: '465', class: 'books', amountCents: 100 },
						{ accountCode: '420.31', class: 'magazine', amountCents: 200 },
						{ accountCode: '420', class: 'magazine', amountCents: 300 },
						{ accountCode: '420', class: 'web', amountCents: 400 }
					]
				})
			],
			categoryOf
		);
		expect(sheetTotals(rows).accounts.map((total) => total.accountCode)).toEqual([
			'420',
			'420.31',
			'465'
		]);
		expect(sheetTotals(rows).accounts[0]).toEqual({ accountCode: '420', cents: 700 });
	});

	it('writes a date without leading zeros', () => {
		expect(sheetDate('2026-01-05')).toBe('1/5/2026');
		expect(sheetDate('2026-12-24')).toBe('12/24/2026');
	});
});
