// docs/examples.md section I: the price list.

import { describe, expect, it } from 'vitest';
import {
	changeSplit,
	dayBefore,
	letterBadge,
	parseDay,
	savedText,
	statesValue,
	type PriceSplit
} from './prices.ts';

const patron: PriceSplit = { priceCents: 9000, valueCents: 4500 };
const basic: PriceSplit = { priceCents: 4500, valueCents: 4500 };
const monthly: PriceSplit = { priceCents: 1500, valueCents: 0 };

function changed(
	before: PriceSplit | null,
	part: 'price' | 'value' | 'contribution',
	cents: number
) {
	const result = changeSplit(before, part, cents);
	if (!result.ok) throw new Error(result.message);
	return result.split;
}

describe('changeSplit', () => {
	it('I1: a monthly plan can get a value, and the contribution is the rest', () => {
		const after = changed(monthly, 'value', 1000);
		expect(after).toEqual({ priceCents: 1500, valueCents: 1000 });
		expect(letterBadge(after)).toBe('States value');
		expect(savedText(monthly, after, 'value')).toBe('Saved. Value $10.00, contribution $5.00.');
	});

	it('I2: a new contribution leaves the price and changes the value', () => {
		expect(changed(patron, 'contribution', 3000)).toEqual({ priceCents: 9000, valueCents: 6000 });
	});

	it('I3: a part above the price is refused, with the price in the message', () => {
		expect(changeSplit(monthly, 'value', 2000)).toEqual({
			ok: false,
			message: 'The value can be at most the price, $15.00.'
		});
		expect(changeSplit(monthly, 'contribution', 1501)).toEqual({
			ok: false,
			message: 'The contribution can be at most the price, $15.00.'
		});
	});

	it('I4: a new price keeps the share of each part', () => {
		const half = changed(patron, 'price', 10000);
		expect(half).toEqual({ priceCents: 10000, valueCents: 5000 });
		expect(savedText(patron, half, 'price')).toBe(
			'Saved. Value $50.00, contribution $50.00 (still half and half).'
		);
		const noContribution = changed(basic, 'price', 5000);
		expect(noContribution).toEqual({ priceCents: 5000, valueCents: 5000 });
		expect(savedText(basic, noContribution, 'price')).toBe(
			'Saved. Value $50.00, contribution $0.00 (still no contribution).'
		);
		const allContribution = changed(monthly, 'price', 2000);
		expect(allContribution).toEqual({ priceCents: 2000, valueCents: 0 });
		expect(savedText(monthly, allContribution, 'price')).toBe(
			'Saved. Value $0.00, contribution $20.00 (still all contribution).'
		);
	});

	it('I5: another share is kept in whole cents', () => {
		const after = changed({ priceCents: 1500, valueCents: 1000 }, 'price', 2000);
		expect(after).toEqual({ priceCents: 2000, valueCents: 1333 });
		expect(savedText({ priceCents: 1500, valueCents: 1000 }, after, 'price')).toBe(
			'Saved. Value $13.33, contribution $6.67 (same share as before).'
		);
	});

	it('I6: the first price of a plan starts with no contribution', () => {
		const first = changed(null, 'price', 4500);
		expect(first).toEqual({ priceCents: 4500, valueCents: 4500 });
		expect(savedText(null, first, 'price')).toBe('Saved. Value $45.00, contribution $0.00.');
		expect(letterBadge(first)).toBe('No letter');
		expect(changeSplit(null, 'value', 1000)).toEqual({
			ok: false,
			message: 'Enter a price first.'
		});
	});

	it('refuses a price of zero and an amount below zero', () => {
		expect(changeSplit(patron, 'price', 0)).toEqual({
			ok: false,
			message: 'The price cannot be zero.'
		});
		expect(changeSplit(patron, 'value', -1)).toEqual({
			ok: false,
			message: 'The value cannot be below zero.'
		});
	});

	it('names the letter effect of a split', () => {
		expect(letterBadge(patron)).toBe('States value');
		expect(letterBadge(basic)).toBe('No letter');
		expect(letterBadge(monthly)).toBe('All contribution');
	});

	it('I7: a letter states a value only for a plan with a value and a contribution', () => {
		expect(statesValue(patron)).toBe(true);
		expect(statesValue(basic)).toBe(false);
		expect(statesValue(monthly)).toBe(false);
	});
});

describe('days', () => {
	it('reads a real day and refuses anything else', () => {
		expect(parseDay(' 2027-01-01 ')).toBe('2027-01-01');
		expect(parseDay('2027-02-30')).toBeNull();
		expect(parseDay('')).toBeNull();
		expect(parseDay('0202-01-01')).toBeNull();
	});

	it('gives the day before, across a year and a leap day', () => {
		expect(dayBefore('2027-01-01')).toBe('2026-12-31');
		expect(dayBefore('2028-03-01')).toBe('2028-02-29');
	});
});
