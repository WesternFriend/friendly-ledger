// Expected values come from docs/examples.md sections E and F.

import { describe, expect, it } from 'vitest';
import {
	buildLetter,
	DEFAULT_LETTER_RULES,
	fillTemplate,
	MISSING_DESCRIPTION,
	paragraphText,
	summarizeLetter,
	type LetterDonor,
	type LetterRules,
	type LetterTemplates,
	type YearPayment,
	letterDate,
	letterEffect,
	subscriptionSentence
} from './letter.ts';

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

// Year-end letters: docs/examples.md sections E and F.

const PATRON_PRINT = 'a one-year Patron print subscription to Western Friend';
const PATRON_PDF = 'a one-year Patron PDF subscription to Western Friend';

let nextId = 1;
function payment(
	dateLocal: string,
	lines: [string, number][],
	options: { description?: string | null; refundOfId?: number } = {}
): YearPayment {
	return {
		id: nextId++,
		dateLocal,
		grossCents: lines.reduce((sum, [, cents]) => sum + cents, 0),
		refundOfId: options.refundOfId ?? null,
		lines: lines.map(([letterRole, amountCents]) => ({ letterRole, amountCents })),
		description: options.description ?? null
	};
}
const donation = (date: string, cents: number) => payment(date, [['contribution', cents]]);
const subscription = (date: string, cents: number) => payment(date, [['value', cents]]);
const patron = (date: string, half: number, description: string | null) =>
	payment(
		date,
		[
			['value', half],
			['contribution', half]
		],
		{ description }
	);
const monthly = (count: number) =>
	Array.from({ length: count }, (_, index) =>
		donation(`2026-${String(index + 1).padStart(2, '0')}-08`, 1500)
	);

const AT_45: LetterRules = { ...DEFAULT_LETTER_RULES, minContributionCents: 4500 };

function outcome(payments: YearPayment[], rules: LetterRules = DEFAULT_LETTER_RULES) {
	const summary = summarizeLetter(payments, rules);
	return {
		totalCents: summary.totalCents,
		version: summary.getsLetter ? summary.version : null
	};
}

describe('summarizeLetter: who gets a letter (section E)', () => {
	it('E1: a Basic Print subscription gets no letter', () => {
		expect(outcome([subscription('2026-02-01', 4500)])).toEqual({ totalCents: 0, version: null });
	});

	it('E2: a Low-income Print subscription gets no letter', () => {
		expect(outcome([subscription('2026-02-01', 2000)])).toEqual({ totalCents: 0, version: null });
	});

	it('E3: an International Print subscription gets no letter', () => {
		expect(outcome([subscription('2026-02-01', 6500)])).toEqual({ totalCents: 0, version: null });
	});

	it('E4: a Patron Print subscription gets version 2 with $45', () => {
		expect(outcome([patron('2026-11-14', 4500, PATRON_PRINT)])).toEqual({
			totalCents: 4500,
			version: 2
		});
	});

	it('E5: twelve $15 payments get version 1 with $180', () => {
		expect(outcome(monthly(12))).toEqual({ totalCents: 18_000, version: 1 });
	});

	it('E6: one $25 donation gets version 1', () => {
		expect(outcome([donation('2026-05-01', 2500)])).toEqual({ totalCents: 2500, version: 1 });
	});

	it('E7: one $25 donation with the setting at $45 gets no letter', () => {
		expect(outcome([donation('2026-05-01', 2500)], AT_45)).toEqual({
			totalCents: 2500,
			version: null
		});
	});

	it('E7a: exactly $45 is not more than $45', () => {
		expect(outcome(monthly(3), AT_45)).toEqual({ totalCents: 4500, version: null });
	});

	it('E12: three $15 payments get version 1 with $45', () => {
		expect(outcome(monthly(3))).toEqual({ totalCents: 4500, version: 1 });
	});

	it('E8: Patron Print and a $250 donation make $295, version 2', () => {
		expect(
			outcome([donation('2026-03-03', 25_000), patron('2026-11-14', 4500, PATRON_PRINT)])
		).toEqual({ totalCents: 29_500, version: 2 });
	});

	it('E9: a $21 book purchase gets no letter', () => {
		expect(outcome([payment('2026-10-03', [['none', 2100]])])).toEqual({
			totalCents: 0,
			version: null
		});
	});

	it('E10 and C1: a donation refunded in full gets no letter', () => {
		const original = donation('2026-03-10', 10_000);
		const refund = payment('2026-05-02', [['contribution', -10_000]], { refundOfId: original.id });
		expect(outcome([original, refund])).toEqual({ totalCents: 0, version: null });
	});

	it('E11: a Patron PDF under $100 still gets version 2', () => {
		expect(outcome([patron('2026-06-01', 3900, PATRON_PDF)])).toEqual({
			totalCents: 3900,
			version: 2
		});
	});

	it('C2: a partial refund takes from the total', () => {
		const original = donation('2026-03-10', 10_000);
		const refund = payment('2026-05-02', [['contribution', -4000]], { refundOfId: original.id });
		expect(outcome([original, refund])).toEqual({ totalCents: 6000, version: 1 });
	});

	it('E13: a refund in January takes from the December payment it belongs to', () => {
		// The database gives the refund with the 2026 payments (D28): see db/letters.test.ts.
		const original = donation('2026-12-20', 10_000);
		const refund = payment('2027-01-05', [['contribution', -10_000]], { refundOfId: original.id });
		expect(outcome([original, refund])).toEqual({ totalCents: 0, version: null });
	});

	it('E15: a Patron payment refunded in full no longer makes version 2', () => {
		const original = patron('2026-02-01', 4500, PATRON_PRINT);
		const refund = payment(
			'2026-02-10',
			[
				['value', -4500],
				['contribution', -4500]
			],
			{ refundOfId: original.id }
		);
		const summary = summarizeLetter(
			[original, refund, donation('2026-04-01', 5000)],
			DEFAULT_LETTER_RULES
		);
		expect(summary.totalCents).toBe(5000);
		expect(summary.version).toBe(1);
		expect(summary.subscriptionPayments).toEqual([]);
		expect(summary.payments[0]).toMatchObject({ paidCents: 0, refunded: true });
	});

	it('E16: an organization contribution (420.2) counts for no letter for now', () => {
		const summary = summarizeLetter(
			[payment('2026-04-01', [['contribution_org', 50_000]])],
			DEFAULT_LETTER_RULES
		);
		expect(summary).toMatchObject({ totalCents: 0, getsLetter: false, leftOutCents: 50_000 });
	});

	it('E16: with the setting on, the organization gets version 1 with $500', () => {
		const rules = { ...DEFAULT_LETTER_RULES, includeOrganizationContributions: true };
		expect(outcome([payment('2026-04-01', [['contribution_org', 50_000]])], rules)).toEqual({
			totalCents: 50_000,
			version: 1
		});
	});

	it('E17: a matching gift (420.33) counts for no letter for now', () => {
		const summary = summarizeLetter(
			[payment('2026-04-01', [['contribution_matching_org', 50_000]])],
			DEFAULT_LETTER_RULES
		);
		expect(summary).toMatchObject({ totalCents: 0, getsLetter: false, leftOutCents: 50_000 });
		const rules = { ...DEFAULT_LETTER_RULES, includeMatchingContributions: true };
		expect(
			outcome([payment('2026-04-01', [['contribution_matching_org', 50_000]])], rules)
		).toEqual({ totalCents: 50_000, version: 1 });
	});

	it('B12: the PayPal fee does not reduce the contribution', () => {
		// The fee is not a split line: only the lines count.
		expect(outcome([patron('2026-11-14', 4500, PATRON_PRINT)]).totalCents).toBe(4500);
	});

	it('lists a payment with a value and a contribution but no plan', () => {
		const check = patron('2026-03-03', 4500, null);
		const summary = summarizeLetter([check], DEFAULT_LETTER_RULES);
		expect(summary.missingDescriptions.map((entry) => entry.id)).toEqual([check.id]);
	});
});

const TEMPLATES: LetterTemplates = {
	heading: 'Western Friend',
	v1Opening:
		'Thank you for your generous contribution to {publication_name} in {year} in the amount of {total}. You received no goods or services in exchange for this contribution.',
	v2Opening:
		'Thank you for your generous contributions to {publication_name} in {year} in the amount of {total}.',
	subscriptionSentence: TEMPLATE,
	otherContributionsSentence:
		'You received no goods or services in exchange for your other contributions.',
	organizationParagraph:
		'{publication_name} is published under the 501(c)3 nonprofit status of {legal_name}, EIN {ein}.',
	closingParagraph: 'Thanks again for your steady support of Western Friend.',
	signOff: 'In gratitude,',
	signerName: 'Caitlin Churchill',
	signerTitle: 'Editor / Executive Director',
	publicationName: 'Western Friend',
	legalName: 'Friends Bulletin Corporation',
	ein: '93-1156843'
};

const PAT: LetterDonor = { name: 'Pat Example', greeting: 'Pat', address: null };

function letterFor(payments: YearPayment[], donor: LetterDonor = PAT) {
	return buildLetter({
		templates: TEMPLATES,
		donor,
		year: 2026,
		today: '2027-01-12',
		summary: summarizeLetter(payments, DEFAULT_LETTER_RULES)
	});
}

describe('buildLetter: letter text (section F)', () => {
	it('F1: version 1 for the monthly donor, $180', () => {
		const letter = letterFor(monthly(12));
		expect(letter.body.map(paragraphText)).toEqual([
			'Thank you for your generous contribution to Western Friend in 2026 in the amount of $180.00. You received no goods or services in exchange for this contribution.',
			'Western Friend is published under the 501(c)3 nonprofit status of Friends Bulletin Corporation, EIN 93-1156843.',
			'Thanks again for your steady support of Western Friend.'
		]);
		expect(letter.incomplete).toBe(false);
	});

	it('F2: version 2 for Patron Print and a $250 donation, $295', () => {
		const letter = letterFor([
			donation('2026-03-03', 25_000),
			patron('2026-11-14', 4500, PATRON_PRINT)
		]);
		expect(letter.body.slice(0, 2).map(paragraphText)).toEqual([
			'Thank you for your generous contributions to Western Friend in 2026 in the amount of $295.00.',
			'This total includes $45.00 from your subscription payment of $90.00 on November 14, 2026. In exchange for that payment you received a one-year Patron print subscription to Western Friend, with an estimated value of $45.00. You received no goods or services in exchange for your other contributions.'
		]);
	});

	it('F3: two Patron PDF payments make two paragraphs and a $78 total', () => {
		const letter = letterFor([
			patron('2026-09-01', 3900, PATRON_PDF),
			patron('2026-01-15', 3900, PATRON_PDF)
		]);
		const text = letter.body.map(paragraphText);
		expect(text[0]).toBe(
			'Thank you for your generous contributions to Western Friend in 2026 in the amount of $78.00.'
		);
		expect(text[1]).toContain('on January 15, 2026.');
		expect(text[2]).toContain('on September 1, 2026.');
		expect(text[2]).not.toContain('other contributions');
	});

	it('F4: version 2 with no other contributions leaves out the last sentence', () => {
		const letter = letterFor([patron('2026-11-14', 4500, PATRON_PRINT)]);
		expect(letter.body.slice(0, 2).map(paragraphText)).toEqual([
			'Thank you for your generous contributions to Western Friend in 2026 in the amount of $45.00.',
			'This total includes $45.00 from your subscription payment of $90.00 on November 14, 2026. In exchange for that payment you received a one-year Patron print subscription to Western Friend, with an estimated value of $45.00.'
		]);
	});

	it('F5: a greeting and no address', () => {
		const letter = letterFor(monthly(1));
		expect(paragraphText(letter.greeting)).toBe('Dear Pat,');
		expect(letter.address).toBeNull();
	});

	it('F5: no greeting, with an address', () => {
		const letter = letterFor(monthly(1), {
			name: 'Sam Sample',
			greeting: null,
			address: {
				line1: '12 Fake Street',
				line2: null,
				city: 'Faketown',
				state: 'CA',
				postalCode: '90000',
				country: null
			}
		});
		expect(paragraphText(letter.greeting)).toBe('Dear Sam Sample,');
		expect(letter.address?.map(paragraphText)).toEqual([
			'Sam Sample',
			'12 Fake Street',
			'Faketown, CA 90000'
		]);
	});

	it('dates the letter today, in letter format', () => {
		expect(paragraphText(letterFor(monthly(1)).date)).toBe('January 12, 2027');
	});

	it('marks the filled-in values and not the settings', () => {
		const [opening] = letterFor([donation('2026-03-03', 2500)]).body;
		expect(opening?.filter((segment) => segment.filled).map((segment) => segment.text)).toEqual([
			'2026',
			'$25.00'
		]);
	});

	it('says what is missing when a payment has no plan', () => {
		const letter = letterFor([patron('2026-03-03', 4500, null)]);
		expect(letter.incomplete).toBe(true);
		expect(paragraphText(letter.body[1] ?? [])).toContain(`you received ${MISSING_DESCRIPTION},`);
	});
});

describe('fillTemplate', () => {
	it('keeps a placeholder it does not know', () => {
		expect(
			paragraphText(fillTemplate('{year} {signer}', { year: { text: '2026', filled: true } }))
		).toBe('2026 {signer}');
	});
});
