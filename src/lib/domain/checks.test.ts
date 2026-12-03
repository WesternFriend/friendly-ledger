import { describe, expect, it } from 'vitest';
import {
	balanceLabel,
	batchBalance,
	checkUses,
	opensAsOther,
	parseCheckAmount,
	parseCheckDate,
	readCheckRow,
	SPLIT,
	whoFirst,
	whoQuestion,
	type CheckDraft
} from './checks.ts';

describe('parseCheckDate', () => {
	it.each([
		['11/02', '2026-11-21', '2026-11-02'],
		['11/2', '2026-11-21', '2026-11-02'],
		[' 11/21 ', '2026-11-21', '2026-11-21'],
		['11/02/26', '2026-11-21', '2026-11-02'],
		['11/02/2026', '2026-11-21', '2026-11-02'],
		// A check is written before it is deposited: December belongs to the year before.
		['12/28', '2027-01-05', '2026-12-28'],
		['1/3', '2027-01-05', '2027-01-03'],
		// A typed year is kept as typed, even after the deposit.
		['12/28/27', '2027-01-05', '2027-12-28'],
		// Feb 29 exists only in a leap year.
		['2/29', '2028-03-10', '2028-02-29'],
		['2/29', '2027-03-10', null],
		['2/29/2027', '2027-03-10', null],
		['13/01', '2026-11-21', null],
		['11/31', '2026-12-05', null],
		['November 2', '2026-11-21', null],
		['', '2026-11-21', null],
		['11/02', '', null]
	])('%j in a deposit of %s is %j', (input, deposit, expected) => {
		expect(parseCheckDate(input, deposit)).toBe(expected);
	});
});

describe('parseCheckAmount', () => {
	it.each([
		['75', 7500],
		['75.00', 7500],
		['$1,250.00', 125_000],
		['0.29', 29],
		['0', null],
		['-5', null],
		['7.555', null],
		['abc', null],
		['', null]
	])('%j is %j', (input, expected) => {
		expect(parseCheckAmount(input)).toBe(expected);
	});
});

describe('readCheckRow', () => {
	const draft = (values: Partial<CheckDraft> = {}): CheckDraft => ({
		id: null,
		donorChoice: '',
		date: '11/12',
		donor: ' Pat Example ',
		number: '902',
		amount: '75',
		accountCode: '420',
		...values
	});

	it('reads a full row', () => {
		expect(readCheckRow(draft(), '2026-11-21', 1)).toEqual({
			kind: 'ok',
			entry: {
				id: null,
				donorChoice: null,
				dateLocal: '2026-11-12',
				donorName: 'Pat Example',
				checkNumber: '902',
				amountCents: 7500,
				accountCode: '420'
			}
		});
	});

	it('a check number is optional', () => {
		const row = readCheckRow(draft({ number: '' }), '2026-11-21', 0);
		expect(row.kind === 'ok' && row.entry.checkNumber).toBeNull();
	});

	it('a row with nothing typed is blank, whatever its account', () => {
		expect(
			readCheckRow(draft({ date: '', donor: ' ', number: '', amount: '' }), '2026-11-21', 0)
		).toEqual({ kind: 'blank' });
	});

	it.each([
		[{ date: '11-12' }, 'Enter the date on the check as month/day, for example 11/02.'],
		[{ donor: '' }, 'Enter the name on the check.'],
		[{ amount: 'seventy' }, 'Enter the amount, for example 75 or 75.00.'],
		[{ amount: '0' }, 'Enter the amount, for example 75 or 75.00.'],
		[{ accountCode: '' }, 'Choose what the check was for.']
	])('%j gives "%s"', (values, message) => {
		expect(readCheckRow(draft(values), '2026-11-21', 1)).toEqual({ kind: 'error', message });
	});

	it('asks for the deposit date when a date cannot get its year', () => {
		expect(readCheckRow(draft(), '', 1)).toEqual({
			kind: 'error',
			message: 'Enter the deposit date first.'
		});
	});
});

describe('a name that more than one donor has (examples D5)', () => {
	const draft = (donorChoice: string): CheckDraft => ({
		id: null,
		date: '11/12',
		donor: 'Pat Example',
		donorChoice,
		number: '',
		amount: '75',
		accountCode: '420'
	});

	it('asks the editor to choose, and never picks one', () => {
		expect(readCheckRow(draft(''), '2026-11-21', 2)).toEqual({
			kind: 'error',
			message: 'More than one donor is named Pat Example. Choose which one this is.',
			who: 'Pat Example'
		});
		expect(whoQuestion(' Pat Example ', 2)).toBe(
			'Two donors are named Pat Example. Which one wrote this check?'
		);
		expect(whoQuestion('Pat Example', 3)).toBe(
			'3 donors are named Pat Example. Which one wrote this check?'
		);
		expect(whoFirst('Pat Example')).toBe('Choose who wrote the Pat Example check first.');
	});

	it('takes the donor she chose, or a new donor', () => {
		const chosen = readCheckRow(draft('7'), '2026-11-21', 2);
		expect(chosen.kind === 'ok' && chosen.entry.donorChoice).toBe(7);
		const fresh = readCheckRow(draft('new'), '2026-11-21', 2);
		expect(fresh.kind === 'ok' && fresh.entry.donorChoice).toBe('new');
	});
});

describe('a check that needs a split (examples D4)', () => {
	it('is read with the split choice as its account', () => {
		const row = readCheckRow(
			{
				id: 12,
				date: '11/12',
				donor: 'Pat Example',
				donorChoice: '',
				number: '311',
				amount: '90',
				accountCode: SPLIT
			},
			'2026-11-21',
			1
		);
		expect(row.kind === 'ok' && row.entry).toMatchObject({ id: 12, accountCode: 'split' });
	});
});

describe('batchBalance', () => {
	it('matches', () => {
		expect(batchBalance(125_000, [100_000, 25_000])).toEqual({
			totalCents: 125_000,
			matches: true,
			title: 'The checks match the bank statement.',
			text: 'You can save them.'
		});
	});

	it('says how much is missing or too much', () => {
		expect(batchBalance(125_000, [120_000])).toMatchObject({
			matches: false,
			title: '$50.00 short of the bank statement.',
			text: 'A missing check or a typing mistake is the usual cause.'
		});
		expect(batchBalance(125_000, [130_000]).title).toBe('$50.00 more than the bank statement.');
	});

	it('waits for the bank statement amount', () => {
		expect(batchBalance(null, [7500])).toMatchObject({ totalCents: 7500, matches: null });
	});

	it('labels a batch in the list', () => {
		expect(balanceLabel(125_000, 125_000)).toBe('Matches the bank statement');
		expect(balanceLabel(125_000, 120_000)).toBe('$50.00 short');
		expect(balanceLabel(125_000, 130_000)).toBe('$50.00 more than the bank statement');
	});
});

describe('checkUses (examples D6)', () => {
	const accounts = [
		{ code: '400', name: 'Subscriptions' },
		{ code: '410', name: 'Ad Revenue' },
		{ code: '420', name: 'Contributions- Individuals' },
		{ code: '420.2', name: 'Contributions- Quaker Meetings' },
		{ code: '465', name: 'Sales - Backlist' }
	];
	const settings = { contributionAccount: '420', organizationAccount: '420.2' };

	it('offers the everyday choices in plain words, each with its account', () => {
		expect(checkUses(settings, accounts)).toEqual([
			{ label: 'A contribution', code: '420', name: 'Contributions- Individuals' },
			{
				label: 'A contribution from a meeting or organization',
				code: '420.2',
				name: 'Contributions- Quaker Meetings'
			},
			{ label: 'A subscription', code: '400', name: 'Subscriptions' },
			{ label: 'A book purchase', code: '465', name: 'Sales - Backlist' }
		]);
	});

	it('follows the accounts chosen in Settings', () => {
		const uses = checkUses(
			{ contributionAccount: '420.2', organizationAccount: '420.2' },
			accounts
		);
		// One account is offered once, under its first name.
		expect(uses.map((use) => [use.label, use.code])).toEqual([
			['A contribution', '420.2'],
			['A subscription', '400'],
			['A book purchase', '465']
		]);
	});

	it('opens a check on any other account as "Other account…"', () => {
		const uses = checkUses(settings, accounts);
		expect(opensAsOther('410', uses)).toBe(true);
		expect(opensAsOther('420', uses)).toBe(false);
		expect(opensAsOther(SPLIT, uses)).toBe(false);
		expect(opensAsOther('', uses)).toBe(false);
	});

	it('leaves out a choice whose account does not exist', () => {
		const uses = checkUses({ contributionAccount: null, organizationAccount: '999' }, accounts);
		expect(uses.map((use) => use.code)).toEqual(['400', '465']);
	});
});
