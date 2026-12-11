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
	return {
		month,
		closed: false,
		paypalPayments: 0,
		toCategorize: 0,
		done: 0,
		checkBatches: 0,
		...values
	};
}

describe('monthState', () => {
	it.each([
		[facts(1), 'not_started'],
		[facts(1, { paypalPayments: 3, toCategorize: 3 }), 'to_do'],
		[facts(1, { paypalPayments: 3, toCategorize: 2, done: 1 }), 'in_progress'],
		[facts(1, { paypalPayments: 3, done: 3 }), 'in_progress'],
		[facts(1, { checkBatches: 1 }), 'in_progress'],
		[facts(1, { closed: true, paypalPayments: 3 }), 'closed']
	] as const)('%j is %s', (input, expected) => {
		expect(monthState(input)).toBe(expected);
	});
});

describe('currentMonth', () => {
	it('is the earliest open month that holds something', () => {
		const months = [
			facts(9, { closed: true }),
			facts(10, { paypalPayments: 20, toCategorize: 3 }),
			facts(11, { paypalPayments: 14, toCategorize: 14 }),
			facts(12)
		];
		expect(currentMonth(months)?.month).toBe(10);
	});

	it('stays on a categorized month until it is closed, because closing is its next step', () => {
		const months = [
			facts(10, { paypalPayments: 20 }),
			facts(11, { paypalPayments: 14, toCategorize: 14 }),
			facts(12)
		];
		expect(currentMonth(months)?.month).toBe(10);
		expect(
			currentMonth([facts(10, { closed: true, paypalPayments: 20 }), ...months.slice(1)])?.month
		).toBe(11);
	});

	it('is a month that holds only checks, because its import is still to do', () => {
		expect(currentMonth([facts(10, { closed: true }), facts(11, { checkBatches: 1 })])?.month).toBe(
			11
		);
	});

	it('is the month after the last one with anything in it, when all are closed', () => {
		const months = [
			facts(1),
			facts(2, { closed: true }),
			facts(3, { closed: true, paypalPayments: 5 }),
			facts(4)
		];
		expect(currentMonth(months)?.month).toBe(4);
	});

	it('is December when December is categorized but not closed', () => {
		expect(
			currentMonth([facts(11, { closed: true }), facts(12, { paypalPayments: 5 })])?.month
		).toBe(12);
	});

	it('is null when no month holds anything, or every month is closed', () => {
		expect(currentMonth([facts(1), facts(2)])).toBeNull();
		expect(currentMonth([facts(12, { closed: true })])).toBeNull();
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
			['Categorize 12 payments', false],
			['Record checks from the bank statement', true],
			['Close month and export', false]
		]);
		expect(nextStep(november)?.label).toBe('Next step: categorize 12 November payments');
		expect(nextStep({ ...november, toCategorize: 1 })?.label).toBe(
			'Next step: categorize 1 November payment'
		);
	});

	it('offers closing once the import and the categorizing are done, with or without checks', () => {
		expect(nextStep(facts(11, { paypalPayments: 14, toCategorize: 12 }))?.key).toBe('categorize');
		expect(nextStep(facts(11, { paypalPayments: 14 }))).toEqual({
			key: 'close',
			label: 'Next step: close and export November'
		});
		expect(nextStep(facts(11, { paypalPayments: 14, checkBatches: 1 }))?.key).toBe('close');
	});

	it('offers nothing for a closed month', () => {
		expect(nextStep(facts(11, { closed: true, paypalPayments: 14, checkBatches: 1 }))).toBeNull();
	});
});

describe('monthLine', () => {
	it('lists what the month holds', () => {
		expect(monthLine(facts(11, { paypalPayments: 14, toCategorize: 12, checkBatches: 1 }))).toBe(
			'12 to categorize, 1 deposit'
		);
		expect(monthLine(facts(12))).toBe('');
	});

	it('names a month', () => {
		expect(nameOfMonth(3)).toBe('March');
	});
});
