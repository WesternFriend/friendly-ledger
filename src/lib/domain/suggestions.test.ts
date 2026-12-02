// Tests from docs/examples.md section B. If code and an example disagree, the example is right.

import { describe, expect, it } from 'vitest';
import {
	checkSplit,
	queueOrder,
	sourceLabel,
	splitChoices,
	splitTotalCents,
	statusLabel,
	usdGrossCents,
	looksLikeOrganization,
	suggestSplit,
	type PaymentToSuggest,
	type PlanPrice,
	type SuggestionRules
} from './suggestions.ts';

const PLAN = {
	basicPrint: 1,
	basicPdf: 2,
	patronPrint: 4,
	internationalPdf: 11,
	monthlyDonation: 13
} as const;

function price(
	planId: number,
	planName: string,
	priceCents: number,
	valueCents: number
): PlanPrice {
	return {
		planId,
		planName,
		kind: valueCents === 0 ? 'recurring_donation' : 'subscription',
		validFrom: '2026-01-01',
		validTo: null,
		priceCents,
		valueCents,
		valueAccount: valueCents === 0 ? null : '400',
		contributionAccount: valueCents === priceCents ? null : '420'
	};
}

// The same numbers as the 2026 seed price list (src-tauri/migrations/0003_seed_western_friend.sql).
const PRICES_2026: PlanPrice[] = [
	price(PLAN.basicPrint, 'Basic Subscription - Print', 4500, 4500),
	price(PLAN.basicPdf, 'Basic Subscription - PDF', 3900, 3900),
	price(PLAN.patronPrint, 'Patron Subscription - Print', 9000, 4500),
	price(PLAN.internationalPdf, 'International Subscription - PDF', 3900, 3900),
	price(PLAN.monthlyDonation, 'Monthly donation ($15)', 1500, 0)
];

function rulesWith(planPrices: PlanPrice[]): SuggestionRules {
	return {
		planPrices,
		accountClasses: new Map([
			['400', 'magazine'],
			['420', 'magazine'],
			['420.2', null]
		]),
		contributionAccount: '420',
		organizationAccount: '420.2',
		organizationKeywords: [
			'Meeting',
			'Friends',
			'Church',
			'Quaker',
			'Foundation',
			'Fund',
			'Trust',
			'Society',
			'Association'
		]
	};
}

const RULES = rulesWith(PRICES_2026);

function payment(overrides: Partial<PaymentToSuggest>): PaymentToSuggest {
	return {
		dateLocal: '2026-10-02',
		grossCents: 9000,
		feeCents: -228,
		currency: 'USD',
		convertedUsdCents: null,
		transactionId: 'FAKE0000000000003',
		role: 'income',
		subscriptionId: null,
		linkedPlanId: null,
		payerName: 'Alex Sample',
		donorType: 'person',
		...overrides
	};
}

describe('unlinked subscription payment (SPEC 5.1 step 2)', () => {
	it('B1: suggests the Patron Print split by price, and names the plan to link', () => {
		const result = suggestSplit(payment({ subscriptionId: 'I-TEST00000002' }), RULES);
		expect(result).toEqual({
			status: 'suggested',
			code: 'price_match',
			reason:
				'Matched by price: $90.00 is the Patron Subscription - Print price, which splits 50% subscription and 50% contribution.',
			planId: PLAN.patronPrint,
			lines: [
				{ accountCode: '400', classCode: 'magazine', amountCents: 4500, source: 'suggested' },
				{ accountCode: '420', classCode: 'magazine', amountCents: 4500, source: 'suggested' }
			]
		});
	});

	it('B3: a price two plans share gives one split and does not ask which plan', () => {
		const result = suggestSplit(
			payment({ subscriptionId: 'I-TEST00000004', grossCents: 3900 }),
			RULES
		);
		expect(result).toEqual({
			status: 'suggested',
			code: 'price_match',
			reason:
				'Matched by price: $39.00 is the price of Basic Subscription - PDF and International Subscription - PDF.',
			planId: null,
			lines: [{ accountCode: '400', classCode: 'magazine', amountCents: 3900, source: 'suggested' }]
		});
	});

	it('asks when two plans share a price but split it differently', () => {
		const rules = rulesWith([...PRICES_2026, price(20, 'Sample Patron Plan', 3900, 2000)]);
		const result = suggestSplit(
			payment({ subscriptionId: 'I-TEST00000004', grossCents: 3900 }),
			rules
		);
		expect(result).toMatchObject({
			status: 'needs_decision',
			code: 'price_match_plans_differ',
			reason:
				'$39.00 is the price of Basic Subscription - PDF, International Subscription - PDF and Sample Patron Plan, and they split differently. Choose the plan.',
			planId: null,
			lines: []
		});
	});

	it('B4: a Basic subscription is all subscription, with no contribution', () => {
		const result = suggestSplit(
			payment({ subscriptionId: 'I-TEST00000005', grossCents: 4500 }),
			RULES
		);
		expect(result.reason).toBe('Matched by price: $45.00 is the Basic Subscription - Print price.');
		expect(result.planId).toBe(PLAN.basicPrint);
		expect(result.lines).toEqual([
			{ accountCode: '400', classCode: 'magazine', amountCents: 4500, source: 'suggested' }
		]);
	});

	it('B5: $15.00 matches the Monthly donation plan before it is linked', () => {
		const result = suggestSplit(
			payment({ subscriptionId: 'I-TEST00000003', grossCents: 1500 }),
			RULES
		);
		expect(result).toEqual({
			status: 'suggested',
			code: 'price_match',
			reason: 'Matched by price: $15.00 is the Monthly donation ($15) price.',
			planId: PLAN.monthlyDonation,
			lines: [{ accountCode: '420', classCode: 'magazine', amountCents: 1500, source: 'suggested' }]
		});
	});

	it('B5a: a recurring payment that matches no price needs a decision', () => {
		const result = suggestSplit(
			payment({ subscriptionId: 'I-TEST00000008', grossCents: 5000 }),
			RULES
		);
		expect(result).toEqual({
			status: 'needs_decision',
			code: 'recurring_no_price_match',
			reason: 'Recurring payment of $50.00 matches no plan price.',
			planId: null,
			// The first choice offered, not an automatic split.
			lines: [{ accountCode: '420', classCode: 'magazine', amountCents: 5000, source: 'suggested' }]
		});
	});

	it('shows amounts when the split is not a whole percent', () => {
		const rules = rulesWith([price(21, 'Sample Plan', 10000, 3333)]);
		const result = suggestSplit(
			payment({ subscriptionId: 'I-TEST00000009', grossCents: 10000 }),
			rules
		);
		expect(result.reason).toBe(
			'Matched by price: $100.00 is the Sample Plan price, which splits $33.33 subscription and $66.67 contribution.'
		);
	});
});

describe('linked subscription (SPEC 5.1 step 1)', () => {
	const linked = { subscriptionId: 'I-TEST00000002', linkedPlanId: PLAN.patronPrint };

	it('B2: a renewal gets the same split from the linked plan', () => {
		const result = suggestSplit(payment({ ...linked, dateLocal: '2026-12-02' }), RULES);
		expect(result).toEqual({
			status: 'suggested',
			code: 'linked_plan',
			reason: 'Linked subscription: Patron Subscription - Print.',
			planId: PLAN.patronPrint,
			lines: [
				{ accountCode: '400', classCode: 'magazine', amountCents: 4500, source: 'plan' },
				{ accountCode: '420', classCode: 'magazine', amountCents: 4500, source: 'plan' }
			]
		});
	});

	it('B5: a linked monthly donation is all contribution', () => {
		const result = suggestSplit(
			payment({
				subscriptionId: 'I-TEST00000003',
				linkedPlanId: PLAN.monthlyDonation,
				grossCents: 1500
			}),
			RULES
		);
		expect(result.status).toBe('suggested');
		expect(result.lines).toEqual([
			{ accountCode: '420', classCode: 'magazine', amountCents: 1500, source: 'plan' }
		]);
	});

	it('B5b: a different amount needs a decision', () => {
		const result = suggestSplit(payment({ ...linked, grossCents: 8500 }), RULES);
		expect(result).toEqual({
			status: 'needs_decision',
			code: 'linked_plan_amount_differs',
			reason: 'Amount $85.00 differs from the plan price $90.00 on this date.',
			planId: PLAN.patronPrint,
			lines: []
		});
	});

	describe('B5b: a 2027 price of $96.00, with the 2026 entry ended', () => {
		const rules = rulesWith([
			{
				...price(PLAN.patronPrint, 'Patron Subscription - Print', 9000, 4500),
				validTo: '2026-12-31'
			},
			{
				...price(PLAN.patronPrint, 'Patron Subscription - Print', 9600, 4800),
				validFrom: '2027-01-01'
			}
		]);

		it.each([
			{ dateLocal: '2027-01-01', grossCents: 9600, status: 'suggested', part: 4800 },
			{ dateLocal: '2026-12-31', grossCents: 9000, status: 'suggested', part: 4500 }
		])('$dateLocal: $grossCents cents is $status', ({ dateLocal, grossCents, status, part }) => {
			const result = suggestSplit(payment({ ...linked, dateLocal, grossCents }), rules);
			expect(result.status).toBe(status);
			expect(result.lines.map((line) => line.amountCents)).toEqual([part, part]);
		});

		it('the old price on a 2027 date needs a decision', () => {
			const result = suggestSplit(
				payment({ ...linked, dateLocal: '2027-01-01', grossCents: 9000 }),
				rules
			);
			expect(result.reason).toBe('Amount $90.00 differs from the plan price $96.00 on this date.');
		});

		it('a date before the first price needs a decision', () => {
			const result = suggestSplit(payment({ ...linked, dateLocal: '2025-12-31' }), RULES);
			expect(result).toMatchObject({
				status: 'needs_decision',
				code: 'linked_plan_no_price',
				reason: 'The linked plan Patron Subscription - Print has no price on this date.',
				lines: []
			});
		});
	});
});

describe('one-time payment (SPEC 5.1 step 3)', () => {
	it('B6: a plain donation from a person is a contribution', () => {
		expect(suggestSplit(payment({ grossCents: 10000 }), RULES)).toEqual({
			status: 'suggested',
			code: 'one_time',
			reason: 'One-time payment, no subscription.',
			planId: null,
			lines: [
				{ accountCode: '420', classCode: 'magazine', amountCents: 10000, source: 'suggested' }
			]
		});
	});

	it('B7: a donation at a subscription price needs a decision, with no split', () => {
		expect(suggestSplit(payment({ grossCents: 9000 }), RULES)).toEqual({
			status: 'needs_decision',
			code: 'one_time_at_subscription_price',
			reason:
				'$90.00 is also the Patron Subscription - Print price. Check whether this is a contribution or a subscription.',
			planId: null,
			lines: []
		});
	});

	it('a one-time $15.00 stays suggested: the monthly donation price contradicts nothing', () => {
		expect(suggestSplit(payment({ grossCents: 1500 }), RULES).status).toBe('suggested');
	});

	it('a price that is no longer valid on the payment date does not block the suggestion', () => {
		const rules = rulesWith([
			{
				...price(PLAN.patronPrint, 'Patron Subscription - Print', 9000, 4500),
				validTo: '2026-06-30'
			}
		]);
		expect(suggestSplit(payment({ grossCents: 9000 }), rules).status).toBe('suggested');
	});

	it('B8: a payment from a donor marked as an organization goes to the organization account', () => {
		const result = suggestSplit(
			payment({
				grossCents: 50000,
				payerName: 'Fake Valley Friends Meeting',
				donorType: 'organization'
			}),
			RULES
		);
		expect(result).toEqual({
			status: 'suggested',
			code: 'one_time',
			reason:
				'One-time payment, no subscription. The donor is an organization, so the contribution goes to 420.2.',
			planId: null,
			lines: [{ accountCode: '420.2', classCode: null, amountCents: 50000, source: 'suggested' }]
		});
	});

	it('B8a: an organization that pays a Patron subscription keeps 400 and gets 420.2', () => {
		const result = suggestSplit(
			payment({
				subscriptionId: 'I-TEST00000010',
				linkedPlanId: PLAN.patronPrint,
				payerName: 'Fake Valley Friends Meeting',
				donorType: 'organization'
			}),
			RULES
		);
		expect(result).toEqual({
			status: 'suggested',
			code: 'linked_plan',
			reason:
				'Linked subscription: Patron Subscription - Print. The donor is an organization, so the contribution goes to 420.2.',
			planId: PLAN.patronPrint,
			lines: [
				{ accountCode: '400', classCode: 'magazine', amountCents: 4500, source: 'plan' },
				{ accountCode: '420.2', classCode: null, amountCents: 4500, source: 'plan' }
			]
		});
	});

	it('B8a: an organization on a monthly donation plan gets 420.2', () => {
		const result = suggestSplit(
			payment({
				subscriptionId: 'I-TEST00000011',
				grossCents: 1500,
				payerName: 'Sample Family Foundation',
				donorType: 'organization'
			}),
			RULES
		);
		expect(result.status).toBe('suggested');
		expect(result.reason).toBe(
			'Matched by price: $15.00 is the Monthly donation ($15) price. The donor is an organization, so the contribution goes to 420.2.'
		);
		expect(result.lines).toEqual([
			{ accountCode: '420.2', classCode: null, amountCents: 1500, source: 'suggested' }
		]);
	});

	it('B8a: an organization that pays a Basic subscription changes nothing', () => {
		const result = suggestSplit(
			payment({ subscriptionId: 'I-TEST00000012', grossCents: 4500, donorType: 'organization' }),
			RULES
		);
		expect(result.reason).toBe('Matched by price: $45.00 is the Basic Subscription - Print price.');
		expect(result.lines.map((entry) => entry.accountCode)).toEqual(['400']);
	});

	it('B8a: a recurring payment from a name that looks like an organization waits for the answer', () => {
		const result = suggestSplit(
			payment({
				subscriptionId: 'I-TEST00000010',
				linkedPlanId: PLAN.patronPrint,
				payerName: 'Fake Valley Friends Meeting',
				donorType: null
			}),
			RULES
		);
		expect(result).toMatchObject({
			status: 'needs_decision',
			code: 'organization',
			reason: 'The payer looks like an organization. Check which account fits.'
		});
	});

	it('B8a: an organization at a subscription price still needs a decision', () => {
		const result = suggestSplit(payment({ grossCents: 9000, donorType: 'organization' }), RULES);
		// As in B7: no lines, and nothing about the organization added to the reason.
		expect(result).toEqual({
			status: 'needs_decision',
			code: 'one_time_at_subscription_price',
			reason:
				'$90.00 is also the Patron Subscription - Print price. Check whether this is a contribution or a subscription.',
			planId: null,
			lines: []
		});
	});

	it('a donor the editor confirmed as a person is not asked about again', () => {
		const result = suggestSplit(
			payment({ grossCents: 50000, payerName: 'Jo Church', donorType: 'person' }),
			RULES
		);
		expect(result.code).toBe('one_time');
	});

	it('B8: the first time, the name alone sends it to needs decision', () => {
		const result = suggestSplit(
			payment({ grossCents: 50000, payerName: 'Fake Valley Friends Meeting', donorType: null }),
			RULES
		);
		expect(result).toMatchObject({
			status: 'needs_decision',
			code: 'organization',
			reason: 'The payer looks like an organization. Check which account fits.'
		});
		expect(result.lines[0]?.accountCode).toBe('420.2');
	});
});

describe('looksLikeOrganization (B8, SPEC 5.5)', () => {
	const keywords = RULES.organizationKeywords;

	it.each([
		['Fake Valley Friends Meeting', true],
		['Sample Family Foundation', true],
		['SAMPLE FAMILY FOUNDATION', true],
		['first church, sampletown', true],
		['Pat Fundy', false],
		['Chris Trustman', false],
		['Alex Sample', false],
		['', false]
	])('%j: %j', (name, expected) => {
		expect(looksLikeOrganization(name, keywords)).toBe(expected);
	});

	it('is false with no name, and ignores empty keywords', () => {
		expect(looksLikeOrganization(null, keywords)).toBe(false);
		expect(looksLikeOrganization('Alex Sample', ['', ' '])).toBe(false);
	});

	it('matches a keyword of several words only as a whole phrase', () => {
		expect(looksLikeOrganization('Sample Yearly Meeting', ['yearly meeting'])).toBe(true);
		expect(looksLikeOrganization('Meeting Yearly Sample', ['yearly meeting'])).toBe(false);
	});
});

describe('other payments', () => {
	it('A9: an unknown PayPal Description value needs a decision', () => {
		const result = suggestSplit(payment({ role: 'unknown', grossCents: 3000 }), RULES);
		expect(result).toEqual({
			status: 'needs_decision',
			code: 'unknown_description',
			reason: 'PayPal type not recognized.',
			planId: null,
			lines: []
		});
	});

	it('A7: a payment with no Transaction ID needs a decision, even at a plan price', () => {
		const result = suggestSplit(
			payment({ transactionId: null, subscriptionId: 'I-TEST00000002' }),
			RULES
		);
		expect(result).toEqual({
			status: 'needs_decision',
			code: 'no_transaction_id',
			reason: 'No PayPal transaction ID.',
			planId: null,
			lines: []
		});
	});

	it('A12b: a payment in another currency with no conversion row cannot be suggested', () => {
		const euro = payment({ currency: 'EUR', grossCents: 5000, feeCents: -149 });
		expect(suggestSplit(euro, RULES)).toEqual({
			status: 'needs_decision',
			code: 'other_currency',
			reason:
				"This payment is in EUR, not US dollars. It cannot be confirmed until a file with PayPal's conversion row is imported.",
			planId: null,
			lines: []
		});
		expect(splitTotalCents(euro)).toBeNull();
	});

	it('A12b: suggests the lines in US dollars and shows the calculation', () => {
		const euro = payment({
			currency: 'EUR',
			grossCents: 5000,
			feeCents: -149,
			convertedUsdCents: 5410
		});
		expect(suggestSplit(euro, RULES)).toEqual({
			status: 'suggested',
			code: 'one_time',
			reason:
				'This payment is in EUR. PayPal converted it to $54.10 after its fee. Before the fee that is $55.76 ($54.10 × 50.00 ÷ 48.51). One-time payment, no subscription.',
			planId: null,
			lines: [{ accountCode: '420', classCode: 'magazine', amountCents: 5576, source: 'suggested' }]
		});
		expect(splitTotalCents(euro)).toBe(5576);
	});

	it.each([
		// $54.10 x 50.00 / 48.51 = 55.7617...
		[{ grossCents: 5000, feeCents: -149, convertedUsdCents: 5410 }, 5576],
		// No fee: the dollars paid out are the gross.
		[{ grossCents: 5000, feeCents: 0, convertedUsdCents: 5410 }, 5410],
		// 10.00 x 3.00 / 2.00 = 15.00, and a half cent rounds up: 0.01 x 3 / 2 = 0.015.
		[{ grossCents: 300, feeCents: -100, convertedUsdCents: 1000 }, 1500],
		[{ grossCents: 3, feeCents: -1, convertedUsdCents: 1 }, 2],
		[{ grossCents: 5000, feeCents: -149, convertedUsdCents: null }, null],
		// A fee as large as the payment leaves nothing to divide by.
		[{ grossCents: 100, feeCents: -100, convertedUsdCents: 0 }, null],
		// The largest whole number a double holds stays exact.
		[
			{ grossCents: 20_394_401, feeCents: -20_394_400, convertedUsdCents: 441_650_591 },
			Number.MAX_SAFE_INTEGER
		]
	])('usdGrossCents(%j) is %j', (input, expected) => {
		expect(usdGrossCents(input)).toBe(expected);
	});

	it('C5: a refund in another currency adds up to its share of the original dollars', () => {
		const original = { currency: 'EUR', grossCents: 5000, feeCents: -149, convertedUsdCents: 5410 };
		const refund = { currency: 'EUR', feeCents: 149, convertedUsdCents: null };
		expect(splitTotalCents({ ...refund, grossCents: -5000, refundOf: original })).toBe(-5576);
		expect(splitTotalCents({ ...refund, grossCents: -2000, refundOf: original })).toBe(-2230);
		// No dollar amount for the original, or no original: nothing to add up to yet.
		expect(
			splitTotalCents({
				...refund,
				grossCents: -5000,
				refundOf: { ...original, convertedUsdCents: null }
			})
		).toBeNull();
		expect(splitTotalCents({ ...refund, grossCents: -5000, refundOf: null })).toBeNull();
	});

	it('a payment in US dollars splits its own gross amount', () => {
		expect(splitTotalCents(payment({ grossCents: 9000 }))).toBe(9000);
	});

	it.each([-4000, 0])('an amount of %i cents never gets a split', (grossCents) => {
		expect(suggestSplit(payment({ grossCents }), RULES)).toEqual({
			status: 'needs_decision',
			code: 'not_money_in',
			reason: 'This amount is not money in.',
			planId: null,
			lines: []
		});
	});

	it('B12: every suggested split adds up to the gross amount, and the fee plays no part', () => {
		const payments = [
			payment({ subscriptionId: 'I-TEST00000002' }),
			payment({ subscriptionId: 'I-TEST00000002', linkedPlanId: PLAN.patronPrint }),
			payment({ subscriptionId: 'I-TEST00000004', grossCents: 3900 }),
			payment({ subscriptionId: 'I-TEST00000003', grossCents: 1500 }),
			payment({ grossCents: 10000 })
		];
		for (const item of payments) {
			const result = suggestSplit(item, RULES);
			expect(result.status).toBe('suggested');
			expect(checkSplit(item.grossCents, result.lines).canConfirm).toBe(true);
		}
	});
});

describe('checkSplit (B10)', () => {
	it('B10: lines that do not add up block Confirm', () => {
		expect(checkSplit(9000, [{ amountCents: 4500 }])).toEqual({
			totalCents: 4500,
			remainingCents: 4500,
			canConfirm: false,
			message: 'The lines add up to $45.00, not $90.00'
		});
	});

	it('lines that add up allow Confirm', () => {
		expect(checkSplit(9000, [{ amountCents: 4500 }, { amountCents: 4500 }])).toEqual({
			totalCents: 9000,
			remainingCents: 0,
			canConfirm: true,
			message: null
		});
	});

	it('too much is blocked too, with a negative remaining amount', () => {
		const result = checkSplit(9000, [{ amountCents: 9000 }, { amountCents: 100 }]);
		expect(result.remainingCents).toBe(-100);
		expect(result.canConfirm).toBe(false);
		expect(result.message).toBe('The lines add up to $91.00, not $90.00');
	});

	it('no lines cannot be confirmed', () => {
		expect(checkSplit(9000, []).canConfirm).toBe(false);
	});
});

describe('splitChoices: the quick choices for an amount that equals a plan price', () => {
	it('offers the Patron split for $90.00', () => {
		expect(splitChoices(PRICES_2026, '2026-10-02', 9000)).toEqual([
			{
				planName: 'Patron Subscription - Print',
				valueAccount: '400',
				valueCents: 4500,
				contributionAccount: '420',
				contributionCents: 4500
			}
		]);
	});

	it('offers nothing for a price with one part, another amount, or another date', () => {
		expect(splitChoices(PRICES_2026, '2026-10-02', 4500)).toEqual([]);
		expect(splitChoices(PRICES_2026, '2026-10-02', 8500)).toEqual([]);
		expect(splitChoices(PRICES_2026, '2025-10-02', 9000)).toEqual([]);
	});

	it('offers one choice when two plans give the same split', () => {
		const twice = [...PRICES_2026, price(30, 'Sample Patron Copy', 9000, 4500)];
		expect(splitChoices(twice, '2026-10-02', 9000)).toHaveLength(1);
	});
});

describe('queueOrder: the order of the Categorize queue', () => {
	const item = (id: number, status: string, suggestedPlanId: number | null) => ({
		id,
		status,
		suggestionCode: 'price_match',
		suggestedPlanId,
		grossCents: 9000
	});

	it('puts needs decision first, then suggested payments grouped by reason, then the rest', () => {
		const ordered = queueOrder([
			item(1, 'suggested', 4),
			item(2, 'confirmed', 4),
			item(3, 'suggested', 13),
			item(4, 'needs_decision', null),
			item(5, 'suggested', 4),
			item(6, 'excluded', null)
		]);
		expect(ordered.map((entry) => entry.id)).toEqual([4, 1, 5, 3, 2, 6]);
	});
});

describe('labels of the Table view', () => {
	it('names where the lines came from', () => {
		expect(sourceLabel([])).toBe('');
		expect(sourceLabel(['suggested', 'suggested'])).toBe('Suggested');
		expect(sourceLabel(['plan', 'plan'])).toBe('Linked plan');
		expect(sourceLabel(['imported'])).toBe('Imported from spreadsheet');
		expect(sourceLabel(['plan', 'user'])).toBe('You decided');
		expect(sourceLabel(['plan', 'suggested'])).toBe('Suggested');
	});

	it('names the status as the filter menu does', () => {
		expect(statusLabel('needs_decision')).toBe('Needs decision');
		expect(statusLabel('excluded')).toBe('Not income');
	});
});
