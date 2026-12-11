import { describe, expect, it } from 'vitest';
import { closeReasons, notIncomeLine } from './close-month.ts';

const ready = { label: 'November 2026', payments: 84, toCategorize: 0 };

describe('closeReasons', () => {
	it('lets a categorized month close', () => {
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

	it('G7: refuses a month with no payments', () => {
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
