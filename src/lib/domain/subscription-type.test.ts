import { describe, expect, it } from 'vitest';
import { hasSubscriptionLine, planForLines } from './subscription-type.ts';
import type { PlanPrice } from './suggestions.ts';

const line = (accountCode: string, amountCents: number) => ({ accountCode, amountCents });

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

const PRICES = [
	price(1, 4500, 4500),
	price(2, 9000, 4500),
	price(3, 3900, 3900),
	price(4, 3900, 3900)
];
const planOf = (...lines: { accountCode: string; amountCents: number }[]) =>
	planForLines(PRICES, '2026-10-05', lines);

describe('subscription type (D89)', () => {
	it('B13: a payment is a subscription when any line is', () => {
		const accounts = [
			{ code: '400', letterRole: 'value' },
			{ code: '420', letterRole: 'contribution' }
		];
		expect(hasSubscriptionLine([line('400', 4500)], accounts)).toBe(true);
		expect(hasSubscriptionLine([line('420', 4500), line('400', 4500)], accounts)).toBe(true);
		expect(hasSubscriptionLine([line('420', 9000)], accounts)).toBe(false);
		expect(hasSubscriptionLine([], accounts)).toBe(false);
	});

	it('B13: fills in the type when one subscription has this price and split', () => {
		expect(planOf(line('400', 4500), line('420', 4500))).toBe(2);
		expect(planOf(line('400', 4500))).toBe(1);
	});

	it('B13: picks nothing when two share the price, or none fits', () => {
		expect(planOf(line('400', 3900))).toBeNull();
		expect(planOf(line('400', 5000), line('420', 4000))).toBeNull();
		expect(planOf(line('420', 9000))).toBeNull();
		expect(planForLines(PRICES, '2025-10-05', [line('400', 4500)])).toBeNull();
	});
});
