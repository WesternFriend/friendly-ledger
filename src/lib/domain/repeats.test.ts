// Tests from docs/examples.md B5c. If code and an example disagree, the example is right.

import { describe, expect, it } from 'vitest';
import { questionHeading } from './answers.ts';
import { paidShortlyBefore, type RecurringPayment } from './repeats.ts';
import { suggestSplit, type PlanPrice, type SuggestionRules } from './suggestions.ts';

const LOW_INCOME_BOTH = 9;
const MONTHLY = 13;

function price(planId: number, shortName: string, priceCents: number): PlanPrice {
	const isMonthly = planId === MONTHLY;
	return {
		planId,
		planName: shortName,
		shortName,
		kind: isMonthly ? 'recurring_donation' : 'subscription',
		validFrom: '2026-01-01',
		validTo: null,
		priceCents,
		valueCents: isMonthly ? 0 : priceCents,
		valueAccount: isMonthly ? null : '400',
		contributionAccount: isMonthly ? '420' : null
	};
}

const RULES: SuggestionRules = {
	planPrices: [
		price(1, 'Basic print subscription', 4500),
		price(7, 'Low-income print subscription', 2000),
		price(8, 'Low-income PDF subscription', 2000),
		price(LOW_INCOME_BOTH, 'Low-income print and PDF subscription', 3000),
		price(MONTHLY, 'Monthly $15 contribution', 1500)
	],
	accountClasses: new Map([
		['400', 'magazine'],
		['420', 'magazine']
	]),
	contributionAccount: '420'
};

function paid(
	dateLocal: string,
	grossCents: number,
	subscriptionId = 'I-TEST00000009'
): RecurringPayment {
	return { subscriptionId, dateLocal, grossCents, currency: 'USD' };
}

function suggest(
	payment: RecurringPayment,
	earlier: RecurringPayment[],
	linkedPlanId: number | null = null
) {
	return suggestSplit(
		{
			...payment,
			feeCents: -80,
			transactionId: 'FAKE0000000000003',
			role: 'income',
			linkedPlanId,
			paidBefore: paidShortlyBefore(payment, earlier),
			payerName: 'Alex Sample'
		},
		RULES
	);
}

describe('B5c: monthly payments of one PayPal subscription', () => {
	it('suggests a contribution at the price of a yearly subscription, and links no plan', () => {
		expect(suggest(paid('2026-10-14', 2000), [paid('2026-09-14', 2000)])).toEqual({
			status: 'suggested',
			code: 'monthly_contribution',
			params: { amountCents: 2000, earlierDate: '2026-09-14' },
			reason:
				'This PayPal subscription also paid $20.00 on Sep 14, 2026. A magazine subscription renews once a year.',
			planId: null,
			lines: [{ accountCode: '420', classCode: 'magazine', amountCents: 2000, source: 'suggested' }]
		});
	});

	it('suggests a contribution at an amount that is no plan price', () => {
		const result = suggest(paid('2026-10-14', 2500), [paid('2026-09-14', 2500)]);
		expect(result).toMatchObject({ status: 'suggested', code: 'monthly_contribution' });
	});

	it('comes before a link to a yearly plan, and the reason names the link', () => {
		const result = suggest(paid('2026-10-14', 3000), [paid('2026-09-14', 3000)], LOW_INCOME_BOTH);
		expect(result).toMatchObject({
			code: 'monthly_contribution',
			reason:
				'This PayPal subscription is linked to the Low-income print and PDF subscription, but it also paid $30.00 on Sep 14, 2026. A magazine subscription renews once a year.',
			planId: null,
			lines: [{ accountCode: '420', amountCents: 3000 }]
		});
	});

	it('allows for a missed month', () => {
		const result = suggest(paid('2026-10-14', 2000), [paid('2026-08-14', 2000)]);
		expect(result.code).toBe('monthly_contribution');
	});

	it('leaves a recurring contribution plan as it is, linked or not', () => {
		const earlier = [paid('2026-09-14', 1500)];
		expect(suggest(paid('2026-10-14', 1500), earlier, MONTHLY).code).toBe('linked_plan');
		expect(suggest(paid('2026-10-14', 1500), earlier)).toMatchObject({
			code: 'price_match',
			planId: MONTHLY
		});
	});

	it('leaves a yearly renewal, another ID, another amount and a first payment as they are', () => {
		expect(suggest(paid('2027-10-14', 4500), [paid('2026-10-14', 4500)]).code).toBe('price_match');
		expect(
			suggest(paid('2026-10-14', 4500), [paid('2026-09-14', 4500, 'I-TEST00000010')]).code
		).toBe('price_match');
		expect(suggest(paid('2026-10-14', 4000), [paid('2026-09-14', 2500)]).code).toBe(
			'recurring_no_price_match'
		);
		expect(suggest(paid('2026-10-14', 2500), []).code).toBe('recurring_no_price_match');
	});

	it('has its own heading', () => {
		expect(
			questionHeading({
				status: 'suggested',
				grossCents: 2000,
				currency: 'USD',
				suggestionCode: 'monthly_contribution',
				refundOf: null,
				planShortName: null
			})
		).toBe('This looks like a monthly contribution');
	});
});

describe('paidShortlyBefore', () => {
	const before = (date: string, ...earlier: string[]) =>
		paidShortlyBefore(
			paid(date, 2000),
			earlier.map((day) => paid(day, 2000))
		);

	it('counts calendar months, across short months and the end of a year', () => {
		expect(before('2026-03-01', '2026-02-28')).toBe('2026-02-28');
		expect(before('2026-02-28', '2026-01-31')).toBe('2026-01-31');
		expect(before('2027-01-14', '2026-12-14')).toBe('2026-12-14');
	});

	it('goes back six months and no further', () => {
		expect(before('2026-10-14', '2026-04-01')).toBe('2026-04-01');
		expect(before('2026-10-14', '2026-03-31')).toBeNull();
	});

	it('names the latest, and leaves out the same month and later payments', () => {
		expect(before('2026-10-14', '2026-09-14', '2026-08-14')).toBe('2026-09-14');
		expect(before('2026-10-14', '2026-10-13', '2026-10-14', '2026-11-14')).toBeNull();
	});

	it('finds nothing for a one-time payment or another currency', () => {
		const oneTime = { ...paid('2026-10-14', 2000), subscriptionId: null };
		expect(paidShortlyBefore(oneTime, [{ ...oneTime, dateLocal: '2026-09-14' }])).toBeNull();
		expect(
			paidShortlyBefore(paid('2026-10-14', 2000), [
				{ ...paid('2026-09-14', 2000), currency: 'EUR' }
			])
		).toBeNull();
	});
});
