import { describe, expect, it } from 'vitest';
import { closeReasons, depositsOff, notIncomeLine } from './close-month.ts';

const ready = { label: 'November 2026', payments: 84, toCategorize: 0, depositsOff: [] };

describe('closeReasons', () => {
	it('lets a categorized month with matching deposits close', () => {
		expect(closeReasons(ready)).toEqual([]);
	});

	it('G6: refuses a month with payments to do', () => {
		expect(closeReasons({ ...ready, toCategorize: 12 })).toEqual([
			'12 payments still need to be categorized.'
		]);
		expect(closeReasons({ ...ready, toCategorize: 1 })).toEqual([
			'1 payment still needs to be categorized.'
		]);
	});

	it('G7: refuses a month with a deposit that does not match the bank statement', () => {
		const deposit = { depositDate: '2026-11-21', expectedCents: 125_000, checksCents: 120_000 };
		expect(closeReasons({ ...ready, depositsOff: [deposit] })).toEqual([
			'The deposit of Nov 21, 2026 is $50.00 short of the bank statement.'
		]);
		expect(closeReasons({ ...ready, depositsOff: [{ ...deposit, checksCents: 130_000 }] })).toEqual(
			['The deposit of Nov 21, 2026 is $50.00 more than the bank statement.']
		);
	});

	it('gives every reason at once', () => {
		const deposit = { depositDate: '2026-11-21', expectedCents: 125_000, checksCents: 120_000 };
		expect(closeReasons({ ...ready, toCategorize: 2, depositsOff: [deposit] })).toEqual([
			'2 payments still need to be categorized.',
			'The deposit of Nov 21, 2026 is $50.00 short of the bank statement.'
		]);
	});

	it('G8: refuses a month with no payments', () => {
		expect(closeReasons({ ...ready, payments: 0 })).toEqual(['November 2026 has no payments yet.']);
	});
});

describe('notIncomeLine', () => {
	it('G4: counts the payments left out of the sheet', () => {
		expect(notIncomeLine(0)).toBe('');
		expect(notIncomeLine(1)).toBe('1 payment marked as not income is not in the sheet.');
		expect(notIncomeLine(2)).toBe('2 payments marked as not income are not in the sheet.');
	});
});

describe('depositsOff', () => {
	it('G7: keeps the deposits that do not match, and never one with no bank total', () => {
		const short = { depositDate: '2026-11-21', expectedCents: 125_000, checksCents: 120_000 };
		expect(
			depositsOff([
				short,
				{ depositDate: '2026-11-07', expectedCents: 5000, checksCents: 5000 },
				{ depositDate: '2026-11-28', expectedCents: null, checksCents: 7500 }
			])
		).toEqual([short]);
	});
});
