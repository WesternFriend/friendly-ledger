import { describe, expect, it } from 'vitest';
import {
	accountsText,
	answersFor,
	chosenAnswer,
	letterText,
	OTHER,
	paymentKind,
	questionHeading,
	type AnswerInput
} from './answers.ts';
import type { PlanPrice } from './suggestions.ts';

const ACCOUNTS = [
	{ code: '400', name: 'Subscriptions', letterRole: 'value', defaultClass: 'magazine' },
	{ code: '420', name: 'Contributions', letterRole: 'contribution', defaultClass: 'magazine' },
	{ code: '420.2', name: 'Meetings', letterRole: 'contribution_org', defaultClass: 'magazine' },
	{ code: '465', name: 'Book sales', letterRole: 'none', defaultClass: 'books' }
];

function price(planId: number, priceCents: number, valueCents: number): PlanPrice {
	return {
		planId,
		planName: `PayPal plan ${planId}`,
		shortName: `Plan ${planId}`,
		kind: 'subscription',
		validFrom: '2026-01-01',
		validTo: null,
		priceCents,
		valueCents,
		valueAccount: '400',
		contributionAccount: valueCents === priceCents ? null : '420'
	};
}

const BASE: AnswerInput = {
	totalCents: 9000,
	dateLocal: '2026-10-05',
	suggestionCode: null,
	refundLines: null,
	accounts: ACCOUNTS,
	plans: [
		{ id: 1, shortName: 'Basic print subscription' },
		{ id: 2, shortName: 'Patron print subscription' },
		{ id: 3, shortName: 'Basic PDF subscription' },
		{ id: 4, shortName: 'International PDF subscription' }
	],
	planPrices: [
		price(1, 4500, 4500),
		price(2, 9000, 4500),
		price(3, 3900, 3900),
		price(4, 3900, 3900)
	],
	contributionAccount: '420',
	organizationAccount: '420.2'
};

const titles = (input: AnswerInput) => answersFor(input).map((answer) => answer.title);

describe('answersFor: the answers offered for a payment', () => {
	it('offers the plan split under its short name, then the three fixed answers', () => {
		const answers = answersFor(BASE);
		expect(answers.map((answer) => answer.title)).toEqual([
			'Patron print subscription',
			'A contribution',
			'A contribution from a meeting or organization',
			'A subscription only',
			'A book purchase'
		]);
		expect(answers[0]?.lines).toEqual([
			{ accountCode: '400', classCode: 'magazine', amountCents: 4500 },
			{ accountCode: '420', classCode: 'magazine', amountCents: 4500 }
		]);
	});

	it('names a plan with no contribution part in place of "A subscription only"', () => {
		expect(titles({ ...BASE, totalCents: 4500 })).toEqual([
			'Basic print subscription',
			'A contribution',
			'A contribution from a meeting or organization',
			'A book purchase'
		]);
	});

	it('does not name a plan when two plans share the price', () => {
		expect(titles({ ...BASE, totalCents: 3900 })).toEqual([
			'A contribution',
			'A contribution from a meeting or organization',
			'A subscription only',
			'A book purchase'
		]);
	});

	it('B8: always offers the answer for a meeting, right after "A contribution" (D72)', () => {
		const answers = answersFor(BASE);
		const index = answers.findIndex((answer) => answer.id === 'organization');
		expect(answers[index - 1]?.title).toBe('A contribution');
		expect(answers[index]).toMatchObject({
			title: 'A contribution from a meeting or organization',
			lines: [{ accountCode: '420.2', amountCents: 9000 }]
		});
	});

	it('offers "A recurring contribution" only for a recurring payment with no price match', () => {
		const input = { ...BASE, totalCents: 5000, suggestionCode: 'recurring_no_price_match' };
		expect(titles(input)).toEqual([
			'A recurring contribution',
			'A contribution from a meeting or organization',
			'A subscription only',
			'A book purchase'
		]);
	});

	it('offers "The same accounts, taken back" first for a refund, and no second answer like it', () => {
		const refundLines = [{ accountCode: '420', classCode: 'magazine', amountCents: -10000 }];
		expect(titles({ ...BASE, totalCents: -10000, refundLines })).toEqual([
			'The same accounts, taken back',
			'A contribution from a meeting or organization',
			'A subscription only',
			'A book purchase'
		]);
	});

	it('never offers more than five answers for the seeded cases', () => {
		for (const totalCents of [9000, 4500, 3900, 5000]) {
			expect(answersFor({ ...BASE, totalCents }).length).toBeLessThanOrEqual(5);
		}
	});
});

describe('A14: the answers for a payment out', () => {
	const accounts = [
		...ACCOUNTS,
		{
			code: '610.2',
			name: 'Travel for Fellow',
			kind: 'expense' as const,
			letterRole: 'none',
			defaultClass: null
		},
		{
			code: '630.41',
			name: 'Maintenance Technical/Web',
			kind: 'expense' as const,
			letterRole: 'none',
			defaultClass: 'web'
		}
	];
	const answers = answersFor({ ...BASE, totalCents: -4900, paymentOut: true, accounts });

	it('offers one answer for each expense account, and nothing else', () => {
		expect(answers).toEqual([
			{
				id: 'expense-610.2',
				title: 'Travel for Fellow',
				lines: [{ accountCode: '610.2', classCode: null, amountCents: -4900 }]
			},
			{
				id: 'expense-630.41',
				title: 'Maintenance Technical/Web',
				lines: [{ accountCode: '630.41', classCode: 'web', amountCents: -4900 }]
			}
		]);
	});

	it('says what the answer is and that it is not on a letter', () => {
		const lines = answers[1]?.lines ?? [];
		expect(accountsText(lines, accounts)).toBe('630.41 Maintenance Technical/Web -$49.00');
		expect(letterText(lines, accounts, 'Sample')).toBe('Not on a letter');
	});

	it('asks what the payment out was for', () => {
		expect(
			questionHeading({
				status: 'needs_decision',
				grossCents: -4900,
				currency: 'USD',
				suggestionCode: 'payment_out',
				paymentOut: true,
				refundOf: null,
				planShortName: null
			})
		).toBe('What was this payment out of $49.00 for?');
	});
});

describe('chosenAnswer', () => {
	const answers = answersFor(BASE);

	it('is nothing for a payment with no lines', () => {
		expect(chosenAnswer(answers, [])).toBeNull();
	});

	it('finds the answer with the same lines', () => {
		expect(chosenAnswer(answers, answers[0]?.lines ?? [])).toBe('plan-2');
	});

	it('is "Something else" for lines that fit no answer', () => {
		const lines = [{ accountCode: '420', classCode: 'books', amountCents: 9000 }];
		expect(chosenAnswer(answers, lines)).toBe(OTHER);
	});
});

describe('the words on an answer', () => {
	const [patron, contribution, , subscription] = answersFor(BASE);

	it('lists the accounts with their names and amounts', () => {
		expect(accountsText(patron?.lines ?? [], ACCOUNTS)).toBe(
			'400 Subscriptions $45.00 · 420 Contributions $45.00'
		);
	});

	it('says what goes on the letter', () => {
		expect(letterText(patron?.lines ?? [], ACCOUNTS, 'Casey')).toBe("$45.00 on Casey's letter");
		expect(letterText(contribution?.lines ?? [], ACCOUNTS, '')).toBe('$90.00 on the letter');
		expect(letterText(subscription?.lines ?? [], ACCOUNTS, 'Casey')).toBe('Not on a letter');
	});

	it('puts an organization contribution on its letter like any contribution', () => {
		const lines = [{ accountCode: '420.2', amountCents: 9000 }];
		expect(letterText(lines, ACCOUNTS, '')).toBe('$90.00 on the letter');
	});
});

describe('questionHeading', () => {
	const base = {
		status: 'needs_decision' as const,
		grossCents: 9000,
		currency: 'USD',
		suggestionCode: null,
		refundOf: null,
		planShortName: null
	};

	it('asks a question when the editor must decide', () => {
		expect(questionHeading(base)).toBe('What was this $90.00 for?');
		expect(
			questionHeading({ ...base, grossCents: -4000, suggestionCode: 'refund_partial_split' })
		).toBe('What does this refund of $40.00 take back?');
	});

	it('makes a statement when the app has a suggestion', () => {
		const suggested = { ...base, status: 'suggested' as const };
		expect(
			questionHeading({
				...suggested,
				suggestionCode: 'linked_plan',
				planShortName: 'Patron print subscription'
			})
		).toBe('This looks like a renewal: Patron print subscription');
		expect(questionHeading({ ...suggested, grossCents: 3900, suggestionCode: 'price_match' })).toBe(
			'This looks like a subscription at $39.00'
		);
		expect(questionHeading({ ...suggested, suggestionCode: 'one_time' })).toBe(
			'This looks like a contribution'
		);
		expect(
			questionHeading({
				...suggested,
				grossCents: -10000,
				suggestionCode: 'refund',
				refundOf: { dateLocal: '2026-03-03', grossCents: 10000, currency: 'USD' }
			})
		).toBe('This looks like a refund of the $100.00 payment on Mar 3, 2026');
	});

	it('says what was done for a finished payment', () => {
		expect(questionHeading({ ...base, status: 'confirmed' })).toBe('You categorized this $90.00');
		expect(questionHeading({ ...base, status: 'excluded' })).toBe(
			'This $90.00 is marked as not income'
		);
	});
});

describe('paymentKind', () => {
	const paypal = {
		source: 'paypal' as const,
		checkNumber: null,
		subscriptionId: null,
		suggestionCode: null,
		refundOf: null
	};

	it('names the kind of payment in plain words', () => {
		expect(paymentKind(paypal)).toBe('One-time PayPal payment');
		expect(paymentKind({ ...paypal, subscriptionId: 'I-FAKE' })).toBe('Subscription renewal');
		expect(paymentKind({ ...paypal, paymentOut: true })).toBe('Payment out');
		expect(paymentKind({ ...paypal, suggestionCode: 'refund_original_missing' })).toBe('Refund');
		expect(paymentKind({ ...paypal, source: 'check', checkNumber: '902' })).toBe('Check no. 902');
	});
});
