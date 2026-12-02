import { describe, expect, it } from 'vitest';
import {
	checklist,
	currentMonth,
	monthLine,
	monthState,
	nameOfMonth,
	nextStep,
	type MonthFacts
} from './home.ts';

function facts(month: number, values: Partial<MonthFacts> = {}): MonthFacts {
	return { month, closed: false, paypalPayments: 0, toCategorize: 0, checkBatches: 0, ...values };
}

describe('monthState', () => {
	it.each([
		[facts(1), 'not_started'],
		[facts(1, { paypalPayments: 3 }), 'in_progress'],
		[facts(1, { checkBatches: 1 }), 'in_progress'],
		[facts(1, { closed: true, paypalPayments: 3 }), 'closed']
	] as const)('%j is %s', (input, expected) => {
		expect(monthState(input)).toBe(expected);
	});
});

describe('currentMonth', () => {
	it('is the earliest month in progress', () => {
		const months = [
			facts(9, { closed: true }),
			facts(10, { paypalPayments: 20 }),
			facts(11, { paypalPayments: 14 }),
			facts(12)
		];
		expect(currentMonth(months)?.month).toBe(10);
	});

	it('is the first month not started when none is in progress', () => {
		expect(currentMonth([facts(1, { closed: true }), facts(2), facts(3)])?.month).toBe(2);
	});

	it('is null when every month is closed', () => {
		expect(currentMonth([facts(1, { closed: true })])).toBeNull();
	});
});

describe('checklist and nextStep', () => {
	it('starts with the import', () => {
		expect(nextStep(facts(11))).toEqual({
			key: 'import',
			label: 'Next step: import the November PayPal file'
		});
	});

	it('names how many payments wait', () => {
		const november = facts(11, { paypalPayments: 14, toCategorize: 12, checkBatches: 1 });
		expect(checklist(november).map((step) => [step.label, step.done])).toEqual([
			['Import the PayPal file', true],
			['Record checks from the bank statement', true],
			['Categorize 12 payments', false],
			['Close month and export', false]
		]);
		expect(nextStep(november)?.label).toBe('Next step: categorize 12 November payments');
		expect(nextStep({ ...november, toCategorize: 1 })?.label).toBe(
			'Next step: categorize 1 November payment'
		);
	});

	it('offers the checks before the payments', () => {
		expect(nextStep(facts(11, { paypalPayments: 14, toCategorize: 12 }))?.key).toBe('checks');
	});

	it('offers nothing when only closing is left', () => {
		expect(nextStep(facts(11, { paypalPayments: 14, checkBatches: 1 }))).toBeNull();
	});
});

describe('monthLine', () => {
	it('lists what the month holds', () => {
		expect(monthLine(facts(11, { paypalPayments: 14, toCategorize: 12, checkBatches: 1 }))).toBe(
			'14 PayPal payments, 1 deposit batch, 12 to categorize'
		);
		expect(monthLine(facts(12))).toBe('');
	});

	it('names a month', () => {
		expect(nameOfMonth(3)).toBe('March');
	});
});
