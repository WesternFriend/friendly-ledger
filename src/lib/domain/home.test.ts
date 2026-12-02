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
	it('is the earliest month in progress that still has payments to categorize', () => {
		const months = [
			facts(9, { closed: true }),
			facts(10, { paypalPayments: 20, toCategorize: 3 }),
			facts(11, { paypalPayments: 14, toCategorize: 14 }),
			facts(12)
		];
		expect(currentMonth(months)?.month).toBe(10);
	});

	it('moves on when a month is categorized, with or without checks', () => {
		const months = [
			facts(10, { paypalPayments: 20 }),
			facts(11, { paypalPayments: 14, toCategorize: 14 }),
			facts(12)
		];
		expect(currentMonth(months)?.month).toBe(11);
	});

	it('is a month that holds only checks, because its import is still to do', () => {
		expect(
			currentMonth([facts(10, { paypalPayments: 20 }), facts(11, { checkBatches: 1 })])?.month
		).toBe(11);
	});

	it('is the month after the last one with anything in it, when all are categorized', () => {
		const months = [
			facts(1),
			facts(2, { closed: true }),
			facts(3, { paypalPayments: 5 }),
			facts(4)
		];
		expect(currentMonth(months)?.month).toBe(4);
	});

	it('is the last month in progress when December is categorized', () => {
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

	it('offers the payments before the checks, because a month may have no checks', () => {
		expect(nextStep(facts(11, { paypalPayments: 14, toCategorize: 12 }))?.key).toBe('categorize');
		expect(nextStep(facts(11, { paypalPayments: 14 }))).toEqual({
			key: 'checks',
			label: 'Next step: record the November checks'
		});
	});

	it('offers nothing when only closing is left', () => {
		expect(nextStep(facts(11, { paypalPayments: 14, checkBatches: 1 }))).toBeNull();
	});
});

describe('monthLine', () => {
	it('lists what the month holds', () => {
		expect(monthLine(facts(11, { paypalPayments: 14, toCategorize: 12, checkBatches: 1 }))).toBe(
			'12 to categorize, 1 deposit batch'
		);
		expect(monthLine(facts(12))).toBe('');
	});

	it('names a month', () => {
		expect(nameOfMonth(3)).toBe('March');
	});
});
