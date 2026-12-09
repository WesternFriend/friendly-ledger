// Expected values come from docs/examples.md sections E and F.

import { describe, expect, it } from 'vitest';
import { letterDate, letterEffect, subscriptionSentence } from './letter.ts';

const TEMPLATE =
	'This total includes {contribution} from your subscription payment of {paid} on {date}. In exchange for that payment you received {description}, with an estimated value of {value}.';

describe('letterDate', () => {
	it('writes the month in full', () => {
		expect(letterDate('2026-11-14')).toBe('November 14, 2026');
		expect(letterDate('2026-03-03')).toBe('March 3, 2026');
	});
});

describe('subscriptionSentence', () => {
	it('F2: fills in the Patron Print payment', () => {
		expect(
			subscriptionSentence(TEMPLATE, {
				dateLocal: '2026-11-14',
				paidCents: 9000,
				valueCents: 4500,
				contributionCents: 4500,
				description: 'a one-year Patron print subscription to Western Friend'
			})
		).toBe(
			'This total includes $45.00 from your subscription payment of $90.00 on November 14, 2026. In exchange for that payment you received a one-year Patron print subscription to Western Friend, with an estimated value of $45.00.'
		);
	});

	it('leaves a placeholder it does not know as it is', () => {
		expect(
			subscriptionSentence('{paid} {constructor} {other}', {
				dateLocal: '2026-11-14',
				paidCents: 9000,
				valueCents: 4500,
				contributionCents: 4500,
				description: ''
			})
		).toBe('$90.00 {constructor} {other}');
	});
});

describe('letterEffect', () => {
	it('E1: a plain subscription adds nothing', () => {
		expect(letterEffect([{ letterRole: 'value', amountCents: 4500 }], 0)).toEqual({
			contributionCents: 0,
			valueCents: 4500,
			newTotalCents: 0,
			needsSubscriptionSentence: false
		});
	});

	it('E8: Patron Print after a $250 contribution makes $295', () => {
		expect(
			letterEffect(
				[
					{ letterRole: 'value', amountCents: 4500 },
					{ letterRole: 'contribution', amountCents: 4500 }
				],
				25_000
			)
		).toEqual({
			contributionCents: 4500,
			valueCents: 4500,
			newTotalCents: 29_500,
			needsSubscriptionSentence: true
		});
	});

	it('E11: Patron PDF under $100 still needs the sentence', () => {
		const effect = letterEffect(
			[
				{ letterRole: 'value', amountCents: 3900 },
				{ letterRole: 'contribution', amountCents: 3900 }
			],
			0
		);
		expect(effect.newTotalCents).toBe(3900);
		expect(effect.needsSubscriptionSentence).toBe(true);
	});

	it('C2: a partial refund takes from the total', () => {
		const effect = letterEffect([{ letterRole: 'contribution', amountCents: -4000 }], 10_000);
		expect(effect.newTotalCents).toBe(6000);
		expect(effect.needsSubscriptionSentence).toBe(false);
	});

	it('leaves out lines that are not on a personal letter', () => {
		const effect = letterEffect(
			[
				{ letterRole: 'contribution_org', amountCents: 5000 },
				{ letterRole: 'none', amountCents: 2100 }
			],
			0
		);
		expect(effect.contributionCents).toBe(0);
		expect(effect.newTotalCents).toBe(0);
	});
});
