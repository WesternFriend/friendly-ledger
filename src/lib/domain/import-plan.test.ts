// Expected values come from docs/examples.md sections A and C. The fixtures hold fake data only.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { splitTotalCents } from './suggestions.ts';
import {
	closedMonthNotice,
	formatAmount,
	formatDate,
	planImport,
	suggestRefund,
	type ImportContext,
	type KnownOriginal
} from './import-plan.ts';
import {
	readPayPalCsv,
	type DescriptionRole,
	type PayPalPayment,
	type RowOutcome
} from './paypal-csv.ts';
import type { PlanPrice } from './suggestions.ts';

const FIXTURES = path.resolve(import.meta.dirname, '../../../tests/fixtures');

const ROLES: [string, DescriptionRole][] = [
	['Subscription Payment', 'income'],
	['Donation Payment', 'income'],
	['Website Payment', 'income'],
	['Mobile Payment', 'income'],
	['Payment Refund', 'refund'],
	['Chargeback', 'refund'],
	['General Withdrawal', 'not_money_in'],
	['User Initiated Withdrawal', 'not_money_in'],
	['General Currency Conversion', 'not_money_in'],
	['Hold on Balance for Dispute Investigation', 'not_money_in'],
	['Reversal of General Account Hold', 'not_money_in']
];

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

function context(overrides: Partial<ImportContext> = {}): ImportContext {
	return {
		existingTransactionIds: new Set(),
		existingFallbackKeys: new Set(),
		waitingForConversion: new Set(),
		closedMonths: new Set(),
		donors: [],
		subscriptionPlans: new Map(),
		originals: new Map(),
		rules: {
			planPrices: [
				price(1, 'Basic Subscription - Print', 4500, 4500),
				price(4, 'Patron Subscription - Print', 9000, 4500),
				price(13, 'Monthly donation ($15)', 1500, 0)
			],
			accountClasses: new Map([
				['400', 'magazine'],
				['420', 'magazine']
			]),
			contributionAccount: '420',
			organizationAccount: '420.2',
			organizationKeywords: ['Meeting', 'Friends', 'Foundation']
		},
		...overrides
	};
}

let nextRow = 2;

function incomeRow(overrides: Partial<PayPalPayment> = {}): RowOutcome {
	const rowNumber = nextRow++;
	return {
		kind: 'payment',
		role: 'income',
		payment: {
			rowNumber,
			dateLocal: '2026-11-03',
			timeLocal: '10:00:00',
			timeZone: 'America/Los_Angeles',
			taxYear: 2026,
			description: 'Donation Payment',
			currency: 'USD',
			grossCents: 10000,
			feeCents: -250,
			transactionId: `FAKE${String(rowNumber).padStart(13, '0')}`,
			payerEmail: 'new@example.com',
			payerName: 'Someone New',
			invoiceId: null,
			subscriptionId: null,
			parentTransactionId: null,
			...overrides
		}
	};
}

function fixtureRows(name: string): RowOutcome[] {
	const result = readPayPalCsv(readFileSync(path.join(FIXTURES, name), 'utf8'), ROLES);
	if (!result.ok) throw new Error('The fixture has a missing column.');
	return result.rows;
}

describe('duplicates (examples A5, A7)', () => {
	const rows = fixtureRows('paypal-statement.csv');
	const first = planImport(rows, context());

	it('imports every payment of a new file', () => {
		// 31 income, 2 refunds and 1 unknown type.
		expect(first.payments).toHaveLength(34);
		expect(first.duplicates).toHaveLength(0);
		expect(first.rowCount).toBe(41);
		expect(first.dateRange).toEqual({ from: '2026-10-01', to: '2027-01-01' });
	});

	it('A5 and A7: the same file again adds nothing', () => {
		const ids = first.payments.flatMap(({ payment }) => payment.transactionId ?? []);
		const noId = first.payments.filter(({ payment }) => payment.transactionId === null);
		const again = planImport(
			rows,
			context({
				existingTransactionIds: new Set(ids),
				existingFallbackKeys: new Set(
					noId.map(({ payment }) =>
						[
							payment.dateLocal,
							payment.timeLocal,
							payment.grossCents,
							(payment.payerEmail ?? '').toLowerCase()
						].join('|')
					)
				)
			})
		);
		expect(again.payments).toHaveLength(0);
		expect(again.duplicates).toHaveLength(34);
		expect(again.newDonors).toHaveLength(0);
	});

	it('skips a Transaction ID that appears twice in one file', () => {
		const row = incomeRow();
		const plan = planImport([row, row], context());
		expect(plan.payments).toHaveLength(1);
		expect(plan.duplicates).toHaveLength(1);
	});

	it('counts what is not imported, by reason', () => {
		expect(first.notMoneyIn.map((entry) => entry.count).reduce((a, b) => a + b, 0)).toBe(6);
		expect(first.notMoneyInRows).toHaveLength(6);
		expect(first.notMoneyInRows.slice(0, 3)).toEqual([
			{ rowNumber: 11, description: 'General Withdrawal', currency: 'USD', grossCents: -150_000 },
			{
				rowNumber: 18,
				description: 'General Currency Conversion',
				currency: 'EUR',
				grossCents: -4851
			},
			{
				rowNumber: 19,
				description: 'General Currency Conversion',
				currency: 'USD',
				grossCents: 5410
			}
		]);
		expect(formatAmount(-4851, 'EUR')).toBe('-48.51 EUR');
		expect(formatAmount(5410, 'USD')).toBe('$54.10');
		expect(first.unknownTypes).toEqual([{ description: 'Mystery Credit', count: 1 }]);
		expect(first.unknownNegative).toMatchObject([{ description: 'Fee Adjustment' }]);
		expect(first.unreadable).toEqual([]);
	});
});

describe('summary for the preview', () => {
	it('groups the fixture file as the preview shows it', () => {
		const { summary, payments } = planImport(fixtureRows('paypal-statement.csv'), context());
		const decisions = summary.needsDecision.reduce((sum, entry) => sum + entry.count, 0);
		expect(
			summary.contributionOnly +
				summary.subscriptionOnly +
				summary.subscriptionAndContribution +
				summary.refunds +
				decisions
		).toBe(payments.length);
		expect(summary.subscriptionAndContribution).toBeGreaterThan(0);
		expect(summary.subscriptionOnly).toBeGreaterThan(0);
		expect(summary.contributionOnly).toBeGreaterThan(0);
		expect(summary.needsDecision[0]?.count).toBeGreaterThanOrEqual(
			summary.needsDecision.at(-1)?.count ?? 0
		);
		expect(summary.needsDecision.map((entry) => entry.label)).toContain('No PayPal transaction ID');
		expect(summary.newSubscriptions).toBeGreaterThan(5);
	});
});

describe('A12a: rows in a closed month', () => {
	const october = [incomeRow({ dateLocal: '2026-10-05' }), incomeRow({ dateLocal: '2026-10-31' })];
	const november = incomeRow({ dateLocal: '2026-11-01' });

	it('holds back the closed month and imports the rest', () => {
		const plan = planImport(
			[...october, november],
			context({ closedMonths: new Set(['2026-10']) })
		);
		expect(plan.payments.map(({ payment }) => payment.dateLocal)).toEqual(['2026-11-01']);
		expect(plan.closedMonths).toEqual([{ month: '2026-10', count: 2 }]);
		expect(plan.newDonors).toHaveLength(1);
	});

	it('imports them once the month is reopened, and skips the others as duplicates', () => {
		const plan = planImport(
			[...october, november],
			context({
				existingTransactionIds: new Set(
					november.kind === 'payment' ? [november.payment.transactionId ?? ''] : []
				)
			})
		);
		expect(plan.payments).toHaveLength(2);
		expect(plan.duplicates).toHaveLength(1);
		expect(plan.closedMonths).toEqual([]);
	});

	it('says it in the words of the example', () => {
		expect(closedMonthNotice({ month: '2026-10', count: 3 })).toBe(
			'3 payments are in October, which is closed. Reopen October to import them.'
		);
		expect(closedMonthNotice({ month: '2026-10', count: 1 })).toBe(
			'1 payment is in October, which is closed. Reopen October to import it.'
		);
	});
});

describe('A12: donor matching', () => {
	const taylor = {
		id: 7,
		displayName: 'Taylor Fictional',
		emails: ['taylor@example.com'],
		type: 'person' as const,
		typeConfirmed: false
	};
	const plan = planImport(
		[
			incomeRow({ payerName: 'Taylor Fictional', payerEmail: 'Taylor@Example.com' }),
			incomeRow({ payerName: 'Taylor Fictional', payerEmail: 'taylor.f@example.com' }),
			incomeRow({ payerName: 'Tyler Fictional', payerEmail: 'taylor@example.com' }),
			incomeRow({ payerName: 'Someone New', payerEmail: 'new@example.com' }),
			incomeRow({ payerName: 'Someone New', payerEmail: 'NEW@example.com' }),
			incomeRow({ payerName: 'Fake Valley Friends Meeting', payerEmail: 'clerk@example.com' }),
			incomeRow({ payerName: null, payerEmail: null })
		],
		context({ donors: [taylor] })
	);
	const refs = plan.payments.map((planned) => planned.donorRef);

	it('matches by email whatever the capitals, and whatever the name', () => {
		expect(refs[0]).toBe(7);
		expect(refs[2]).toBe(7);
	});

	it('never matches by name alone: it creates a donor with a possible match', () => {
		expect(plan.newDonors[0]).toEqual({
			key: -1,
			displayName: 'Taylor Fictional',
			email: 'taylor.f@example.com',
			possibleMatchRef: 7,
			looksLikeOrganization: false
		});
		expect(refs[1]).toBe(-1);
	});

	it('creates one donor for two rows with the same new email', () => {
		expect(refs[3]).toBe(-2);
		expect(refs[4]).toBe(-2);
		expect(plan.newDonors[1]).toMatchObject({ displayName: 'Someone New', possibleMatchRef: null });
	});

	it('marks a name with an organization keyword, and sends the payment to needs decision', () => {
		expect(plan.newDonors[2]).toMatchObject({ looksLikeOrganization: true });
		expect(plan.payments[5]?.suggestion).toMatchObject({
			status: 'needs_decision',
			code: 'organization'
		});
	});

	it('leaves a row with no name and no email without a donor', () => {
		expect(refs[6]).toBeNull();
		expect(plan.newDonors).toHaveLength(3);
	});

	it('does not ask about organizations again once the editor has answered', () => {
		const church = {
			id: 9,
			displayName: 'Jo Friends',
			emails: ['jo@example.com'],
			type: 'person' as const,
			typeConfirmed: true
		};
		const answered = planImport(
			[incomeRow({ payerName: 'Jo Friends', payerEmail: 'jo@example.com' })],
			context({ donors: [church] })
		);
		expect(answered.payments[0]?.suggestion.code).toBe('one_time');
	});
});

describe('suggestions in the plan', () => {
	it('B2: uses the plan a subscription is already linked to', () => {
		const plan = planImport(
			[incomeRow({ grossCents: 9000, subscriptionId: 'I-TEST00000002' })],
			context({ subscriptionPlans: new Map([['I-TEST00000002', 4]]) })
		);
		expect(plan.payments[0]?.suggestion).toMatchObject({
			status: 'suggested',
			code: 'linked_plan',
			planId: 4
		});
	});

	it('A12b: the EUR payment of the fixture shows the converted amount', () => {
		const plan = planImport(fixtureRows('paypal-statement.csv'), context());
		const euro = plan.payments.find(({ payment }) => payment.currency === 'EUR');
		expect(euro?.convertedUsdCents).toBe(5410);
		expect(euro?.suggestion).toMatchObject({
			status: 'suggested',
			reason:
				'This payment is in EUR. PayPal converted it to $54.10 after its fee. Before the fee that is $55.76 ($54.10 × 50.00 ÷ 48.51). One-time payment, no subscription.'
		});
		expect(euro?.suggestion.lines.map((line) => line.amountCents)).toEqual([5576]);
	});

	it('A7: the fixture row with no Transaction ID needs a decision', () => {
		const plan = planImport(fixtureRows('paypal-statement.csv'), context());
		const noId = plan.payments.filter(({ payment }) => payment.transactionId === null);
		expect(noId.map((planned) => planned.suggestion.reason)).toEqual(['No PayPal transaction ID.']);
	});
});

describe('refunds (examples section C)', () => {
	const original: KnownOriginal = {
		id: 31,
		dateLocal: '2026-03-03',
		grossCents: 10000,
		currency: 'USD',
		confirmed: true,
		lines: [{ accountCode: '420', classCode: 'magazine', amountCents: 10000 }],
		sentLetterYear: null
	};
	const patron: KnownOriginal = {
		...original,
		grossCents: 9000,
		lines: [
			{ accountCode: '400', classCode: 'magazine', amountCents: 4500 },
			{ accountCode: '420', classCode: 'magazine', amountCents: 4500 }
		]
	};

	it('C1: a full refund takes back the same account', () => {
		expect(suggestRefund({ grossCents: -10000, taxYear: 2026 }, original)).toEqual({
			status: 'suggested',
			code: 'refund',
			reason: 'Refund of the $100.00 payment on Mar 3, 2026. It takes back the same accounts.',
			planId: null,
			lines: [
				{ accountCode: '420', classCode: 'magazine', amountCents: -10000, source: 'suggested' }
			]
		});
	});

	it('C2: a partial refund of a one-line payment takes back that part', () => {
		const result = suggestRefund({ grossCents: -4000, taxYear: 2026 }, original);
		expect(result.lines).toEqual([
			{ accountCode: '420', classCode: 'magazine', amountCents: -4000, source: 'suggested' }
		]);
	});

	it('a full refund of a split payment takes back every line', () => {
		const result = suggestRefund({ grossCents: -9000, taxYear: 2026 }, patron);
		expect(result.lines.map((line) => line.amountCents)).toEqual([-4500, -4500]);
	});

	it('a partial refund of a split payment needs a decision', () => {
		expect(suggestRefund({ grossCents: -4000, taxYear: 2026 }, patron)).toMatchObject({
			status: 'needs_decision',
			code: 'refund_partial_split',
			reason: 'Partial refund of a split payment. Choose which line it reduces.'
		});
	});

	it('needs a decision when the original is missing or not categorized yet', () => {
		expect(suggestRefund({ grossCents: -10000, taxYear: 2026 }, null).reason).toBe(
			'Refund of a payment that is not in the app.'
		);
		expect(
			suggestRefund({ grossCents: -10000, taxYear: 2026 }, { ...original, confirmed: false }).reason
		).toBe('Refund of the $100.00 payment on Mar 3, 2026. Categorize that payment first.');
	});

	it('C5: a refund in another currency takes its dollars from the original', () => {
		// A12b: 50.00 EUR, confirmed as one 420 line of $55.76.
		const euro: KnownOriginal = {
			...original,
			dateLocal: '2026-10-02',
			grossCents: 5000,
			currency: 'EUR',
			lines: [{ accountCode: '420', classCode: 'magazine', amountCents: 5576 }]
		};
		expect(suggestRefund({ grossCents: -5000, taxYear: 2026 }, euro)).toEqual({
			status: 'suggested',
			code: 'refund',
			reason: 'Refund of the 50.00 EUR payment on Oct 2, 2026. It takes back the same accounts.',
			planId: null,
			lines: [
				{ accountCode: '420', classCode: 'magazine', amountCents: -5576, source: 'suggested' }
			]
		});
		// 20.00 of 50.00 EUR is the same share of $55.76: $22.30.
		const partial = suggestRefund({ grossCents: -2000, taxYear: 2026 }, euro);
		expect(partial.lines.map((line) => line.amountCents)).toEqual([-2230]);
	});

	it('a refund in another currency than its payment needs a decision', () => {
		const euro: KnownOriginal = { ...original, grossCents: 5000, currency: 'EUR' };
		expect(suggestRefund({ grossCents: -5000, currency: 'USD', taxYear: 2026 }, euro)).toEqual({
			status: 'needs_decision',
			code: 'refund_other_currency',
			reason:
				'Refund in USD of the 50.00 EUR payment on Mar 3, 2026. Enter its lines in US dollars.',
			planId: null,
			lines: []
		});
		expect(
			suggestRefund({ grossCents: -4000, currency: 'EUR', taxYear: 2026 }, original).code
		).toBe('refund_other_currency');
	});

	it('C4: a refund of an earlier year needs a decision once that letter was sent', () => {
		const december: KnownOriginal = { ...original, dateLocal: '2025-12-12', sentLetterYear: 2025 };
		expect(suggestRefund({ grossCents: -10000, taxYear: 2026 }, december)).toEqual({
			status: 'needs_decision',
			code: 'refund_letter_sent',
			reason: 'Refund of a 2025 payment. The 2025 letter was already sent.',
			planId: null,
			lines: []
		});
		// A refund in the same year as the letter is a matter for the letter, not this rule.
		expect(suggestRefund({ grossCents: -10000, taxYear: 2025 }, december).code).toBe('refund');
		// No letter sent yet: the refund is suggested as usual.
		expect(
			suggestRefund({ grossCents: -10000, taxYear: 2026 }, { ...december, sentLetterYear: null })
				.code
		).toBe('refund');
	});

	it('links a refund to a stored payment, or to a row of the same file', () => {
		const plan = planImport(fixtureRows('paypal-statement.csv'), context());
		const refunds = plan.payments.filter((planned) => planned.payment.grossCents < 0);
		expect(refunds).toHaveLength(2);
		for (const refund of refunds) {
			expect(refund.refundOf).toHaveProperty('rowNumber');
			expect(refund.suggestion.code).toBe('refund_original_not_confirmed');
		}

		const stored = planImport(
			[
				{
					kind: 'payment',
					role: 'refund',
					payment: {
						...(incomeRow() as Extract<RowOutcome, { kind: 'payment' }>).payment,
						grossCents: -10000,
						parentTransactionId: 'FAKE0000000000099'
					}
				}
			],
			context({ originals: new Map([['FAKE0000000000099', original]]) })
		);
		expect(stored.payments[0]?.refundOf).toEqual({ stored: 31 });
		expect(stored.payments[0]?.suggestion.status).toBe('suggested');
	});
});

describe('formatDate', () => {
	it.each([
		['2026-03-03', 'Mar 3, 2026'],
		['2026-12-31', 'Dec 31, 2026']
	])('%s is %s', (input, expected) => {
		expect(formatDate(input)).toBe(expected);
	});
});

describe('rows that point at another row', () => {
	const header = readFileSync(path.join(FIXTURES, 'paypal-statement.csv'), 'utf8').split('\n')[0];
	const line = (cells: string): string => `11/04/2026,10:10:10,America/Los_Angeles,${cells}`;
	function planOf(lines: string[], overrides: Partial<ImportContext> = {}) {
		const result = readPayPalCsv([header, ...lines].join('\n'), ROLES);
		if (!result.ok) throw new Error('The rows were not read.');
		return planImport(result.rows, context(overrides));
	}
	const euro = line(
		'Donation Payment,EUR,50.00,-1.49,48.51,"1.00",FAKE0000000000016,quinn@example.com,Quinn Abroad,,,0.00,0.00,,'
	);
	const conversion = [
		line(
			'General Currency Conversion,EUR,-48.51,0.00,-48.51,"1.00",FAKE0000000000041,,,,,0.00,0.00,,FAKE0000000000016'
		),
		line(
			'General Currency Conversion,USD,54.10,0.00,54.10,"1.00",FAKE0000000000017,,,,,0.00,0.00,,FAKE0000000000016'
		)
	];
	const hold = [
		line(
			'Hold on Balance for Dispute Investigation,USD,-54.10,0.00,-54.10,"1.00",FAKE0000000000050,,,,,0.00,0.00,,FAKE0000000000016'
		),
		line(
			'Reversal of General Account Hold,USD,54.10,0.00,54.10,"1.00",FAKE0000000000051,,,,,0.00,0.00,,FAKE0000000000016'
		)
	];

	it('A12b: a hold and its reversal are not a conversion', () => {
		const plan = planOf([euro, ...conversion, ...hold]);
		expect(plan.payments[0]?.convertedUsdCents).toBe(5410);
		expect(planOf([euro, ...hold]).payments[0]?.convertedUsdCents).toBeNull();
		// The same for a payment stored earlier.
		const waiting = { waitingForConversion: new Set(['FAKE0000000000016']) };
		expect(planOf(hold, waiting).conversions).toEqual([]);
		expect(planOf(conversion, waiting).conversions).toEqual([
			{ transactionId: 'FAKE0000000000016', convertedUsdCents: 5410 }
		]);
	});

	it('a refund in another currency reads its own conversion rows', () => {
		const plan = planOf([
			line(
				'Payment Refund,EUR,-20.00,0.50,-19.50,"1.00",FAKE0000000000060,other@example.org,Quinn Abroad,,,0.00,0.00,,FAKE0000000000099'
			),
			line(
				'General Currency Conversion,USD,-21.70,0.00,-21.70,"1.00",FAKE0000000000061,,,,,0.00,0.00,,FAKE0000000000060'
			),
			line(
				'General Currency Conversion,EUR,19.50,0.00,19.50,"1.00",FAKE0000000000062,,,,,0.00,0.00,,FAKE0000000000060'
			)
		]);
		const [refund] = plan.payments;
		expect(refund?.convertedUsdCents).toBe(-2170);
		// -$21.70 x 20.00 / 19.50 = -$22.26, for a refund whose payment is not in the app.
		expect(
			splitTotalCents({
				currency: 'EUR',
				grossCents: -2000,
				feeCents: 50,
				convertedUsdCents: -2170,
				refundOf: null
			})
		).toBe(-2226);
	});

	it('C1: a refund in the same file takes the donor of its payment, whatever email it names', () => {
		const payment = line(
			'Donation Payment,USD,100.00,-3.00,97.00,"1.00",FAKE0000000000070,donor@example.com,Pat Sample,,,0.00,0.00,,'
		);
		const refund = line(
			'Payment Refund,USD,-100.00,3.00,-97.00,"1.00",FAKE0000000000071,office@example.org,Pat Sample,,,0.00,0.00,,FAKE0000000000070'
		);
		for (const lines of [
			[payment, refund],
			[refund, payment]
		]) {
			const plan = planOf(lines);
			expect(plan.newDonors).toHaveLength(1);
			expect(new Set(plan.payments.map((planned) => planned.donorRef)).size).toBe(1);
		}
	});
});
