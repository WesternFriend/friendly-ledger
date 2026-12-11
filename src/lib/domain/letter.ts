// What one payment does to a donor's year-end letter (docs/SPEC.md sections 3.1 and 4.5,
// docs/examples.md sections E and F). Pure code: the letter wording comes in as a template.

import { monthName } from './import-plan.ts';
import { formatCents } from './money.ts';

/** "2026-11-14" becomes "November 14, 2026", the date format of a letter. */
export function letterDate(isoDate: string): string {
	const [year = '', , day = ''] = isoDate.split('-');
	return `${monthName(isoDate)} ${Number(day)}, ${year}`;
}

export interface SubscriptionPayment {
	dateLocal: string;
	/** Everything the donor paid, in US dollars. */
	paidCents: number;
	/** The part that is the value of what the donor received. */
	valueCents: number;
	/** The part that is a contribution. */
	contributionCents: number;
	/** What the donor received, from the plan: "a one-year Patron print subscription to …". */
	description: string;
}

/**
 * The paragraph a letter needs for a payment that is part subscription, part contribution.
 * The template is the setting `letter_v2_subscription_sentence`.
 */
export function subscriptionSentence(template: string, payment: SubscriptionPayment): string {
	const values: Record<string, string> = {
		contribution: formatCents(payment.contributionCents),
		paid: formatCents(payment.paidCents),
		date: letterDate(payment.dateLocal),
		description: payment.description,
		value: formatCents(payment.valueCents)
	};
	return template.replaceAll(/\{(\w+)\}/g, (placeholder, name: string) =>
		Object.hasOwn(values, name) ? (values[name] ?? placeholder) : placeholder
	);
}

export interface LetterLine {
	/** The letter role of the line's account. */
	letterRole: string;
	amountCents: number;
}

export interface LetterEffect {
	/** What this payment adds to the contribution total. Negative for a refund. */
	contributionCents: number;
	valueCents: number;
	/** The donor's contribution total for the year with this payment counted. */
	newTotalCents: number;
	/** True when the letter must describe what the donor received for this payment. */
	needsSubscriptionSentence: boolean;
}

/**
 * The effect of a payment's lines on the letter. `otherPaymentsCents` is the donor's
 * contribution total for the year from the other confirmed payments.
 */
export function letterEffect(
	lines: readonly LetterLine[],
	otherPaymentsCents: number
): LetterEffect {
	let contributionCents = 0;
	let valueCents = 0;
	for (const line of lines) {
		if (line.letterRole === 'contribution') contributionCents += line.amountCents;
		if (line.letterRole === 'value') valueCents += line.amountCents;
	}
	return {
		contributionCents,
		valueCents,
		newTotalCents: otherPaymentsCents + contributionCents,
		needsSubscriptionSentence: contributionCents > 0 && valueCents > 0
	};
}

// ---------------------------------------------------------------------------------------------
// Year-end letters (docs/screens/letters.md and letter-preview.md, examples E and F).

/** The letter roles of the chart of accounts (`accounts.letter_role`). */
export type LetterRole =
	'contribution' | 'contribution_org' | 'contribution_matching_org' | 'value' | 'none';

/** The settings that decide who gets a letter. Open questions 1 and 5 stay settings. */
export interface LetterRules {
	/** "Letters go to donors whose yearly contribution total is more than" (D54). */
	minContributionCents: number;
	/** Count 420.2 lines (letter role `contribution_org`). Off until open question 5 is answered. */
	includeOrganizationContributions: boolean;
	/** Count 420.33 lines (letter role `contribution_matching_org`). Off for the same reason. */
	includeMatchingContributions: boolean;
}

export const DEFAULT_LETTER_RULES: LetterRules = {
	minContributionCents: 0,
	includeOrganizationContributions: false,
	includeMatchingContributions: false
};

/** True when a line of this role adds to the contribution total of a letter. */
export function countsOnLetter(role: string, rules: LetterRules): boolean {
	if (role === 'contribution') return true;
	if (role === 'contribution_org') return rules.includeOrganizationContributions;
	if (role === 'contribution_matching_org') return rules.includeMatchingContributions;
	return false;
}

/** True for a contribution line that the rules leave out of letters (an organization's). */
function leftOut(role: string, rules: LetterRules): boolean {
	return (
		(role === 'contribution_org' || role === 'contribution_matching_org') &&
		!countsOnLetter(role, rules)
	);
}

/**
 * One confirmed payment of the donor for the tax year. A refund belongs to the tax year of the
 * payment it takes back (D28), so the caller gives it with that year's payments.
 */
export interface YearPayment {
	id: number;
	dateLocal: string;
	grossCents: number;
	/** For a refund: the payment it takes back. */
	refundOfId: number | null;
	lines: readonly LetterLine[];
	/** What the donor received, from the payment's plan (D21). null when it has no plan. */
	description: string | null;
}

/** A payment as the letter sees it: its refunds are already taken off. */
export interface CountedPayment {
	id: number;
	dateLocal: string;
	/** What the donor paid, after refunds. */
	paidCents: number;
	contributionCents: number;
	valueCents: number;
	/** Contribution lines the rules leave out of letters, after refunds. */
	leftOutCents: number;
	description: string | null;
	/** True when a refund took something off this payment. */
	refunded: boolean;
	/** True for a refund whose payment is not in the list. */
	isRefund: boolean;
}

export interface LetterSummary {
	/** The contribution total stated in the letter. */
	totalCents: number;
	/** True when the donor gets a letter: the total is more than the setting (D54). */
	getsLetter: boolean;
	/** 1: contributions only. 2: includes a subscription (D13, D24). */
	version: 1 | 2;
	/** Payments with both a value part and a contribution part, oldest first. */
	subscriptionPayments: CountedPayment[];
	/** Of those, the ones whose plan is not known, so the letter cannot say what was received. */
	missingDescriptions: CountedPayment[];
	/** Every payment, oldest first, with refunds taken off. */
	payments: CountedPayment[];
	/** Organization contributions the rules leave out (shown on the Letters screen). */
	leftOutCents: number;
}

function count(payment: YearPayment, rules: LetterRules): CountedPayment {
	let contributionCents = 0;
	let valueCents = 0;
	let leftOutCents = 0;
	for (const line of payment.lines) {
		if (countsOnLetter(line.letterRole, rules)) contributionCents += line.amountCents;
		if (line.letterRole === 'value') valueCents += line.amountCents;
		if (leftOut(line.letterRole, rules)) leftOutCents += line.amountCents;
	}
	return {
		id: payment.id,
		dateLocal: payment.dateLocal,
		paidCents: payment.grossCents,
		contributionCents,
		valueCents,
		leftOutCents,
		description: payment.description,
		refunded: false,
		isRefund: payment.refundOfId !== null
	};
}

/** The donor's letter for one tax year, from their confirmed payments of that year. */
export function summarizeLetter(
	payments: readonly YearPayment[],
	rules: LetterRules
): LetterSummary {
	const byId = new Map<number, CountedPayment>();
	const refunds: YearPayment[] = [];
	for (const payment of payments) {
		if (payment.refundOfId === null) byId.set(payment.id, count(payment, rules));
		else refunds.push(payment);
	}
	for (const refund of refunds) {
		const counted = count(refund, rules);
		const original = byId.get(refund.refundOfId ?? -1);
		if (original === undefined) {
			byId.set(refund.id, counted);
			continue;
		}
		original.paidCents += counted.paidCents;
		original.contributionCents += counted.contributionCents;
		original.valueCents += counted.valueCents;
		original.leftOutCents += counted.leftOutCents;
		original.refunded = true;
	}
	const counted = [...byId.values()].sort(
		(a, b) => a.dateLocal.localeCompare(b.dateLocal) || a.id - b.id
	);
	const totalCents = counted.reduce((sum, payment) => sum + payment.contributionCents, 0);
	const subscriptionPayments = counted.filter(
		(payment) => payment.valueCents > 0 && payment.contributionCents > 0
	);
	return {
		totalCents,
		getsLetter: totalCents > rules.minContributionCents,
		version: subscriptionPayments.length > 0 ? 2 : 1,
		subscriptionPayments,
		missingDescriptions: subscriptionPayments.filter((payment) => payment.description === null),
		payments: counted,
		leftOutCents: counted.reduce((sum, payment) => sum + payment.leftOutCents, 0)
	};
}

// ---------------------------------------------------------------------------------------------
// Letter text. The text is a list of segments, so the preview can highlight what the app
// filled in, and a PDF (#26) can print the same letter without it.

export interface Segment {
	text: string;
	/** True for a value the app filled in from the donor or the payments. */
	filled: boolean;
}

export type Paragraph = Segment[];

/** The settings that make up the letter (docs/screens/settings.md, "Letters"). */
export interface LetterTemplates {
	heading: string;
	v1Opening: string;
	v2Opening: string;
	subscriptionSentence: string;
	otherContributionsSentence: string;
	organizationParagraph: string;
	closingParagraph: string;
	signOff: string;
	signerName: string;
	signerTitle: string;
	publicationName: string;
	legalName: string;
	ein: string;
}

export interface LetterAddress {
	line1: string | null;
	line2: string | null;
	city: string | null;
	state: string | null;
	postalCode: string | null;
	country: string | null;
}

export interface LetterDonor {
	name: string;
	greeting: string | null;
	address: LetterAddress | null;
}

export interface LetterDocument {
	heading: string;
	date: Paragraph;
	/** The address block, one paragraph per line. null when the donor has no address. */
	address: Paragraph[] | null;
	greeting: Paragraph;
	body: Paragraph[];
	signOff: string;
	signerName: string;
	signerTitle: string;
	/** True when a payment's plan is not known, so a part of the letter is missing. */
	incomplete: boolean;
}

/** Stands in for what the donor received when the payment has no plan. */
export const MISSING_DESCRIPTION = '[what the donor received]';

/**
 * Fills the placeholders of a template. A placeholder with no value stays as it is, so a
 * typo in the wording shows on the preview.
 */
export function fillTemplate(template: string, values: Record<string, Segment>): Paragraph {
	const paragraph: Paragraph = [];
	let last = 0;
	for (const match of template.matchAll(/\{(\w+)\}/g)) {
		const name = match[1] ?? '';
		const value = Object.hasOwn(values, name) ? values[name] : undefined;
		if (value === undefined) continue;
		if (match.index > last)
			paragraph.push({ text: template.slice(last, match.index), filled: false });
		paragraph.push(value);
		last = match.index + match[0].length;
	}
	if (last < template.length) paragraph.push({ text: template.slice(last), filled: false });
	return paragraph;
}

const filled = (text: string): Segment => ({ text, filled: true });
const plain = (text: string): Segment => ({ text, filled: false });

function present(value: string | null): value is string {
	return value !== null && value.trim() !== '';
}

/** "Faketown, CA 90000", leaving out the parts that are empty. */
function cityLine(address: LetterAddress): string {
	const region = [address.state, address.postalCode].filter(present).join(' ');
	return [address.city, region].filter(present).join(', ');
}

function addressBlock(donor: LetterDonor): Paragraph[] | null {
	const address = donor.address;
	if (address === null || !present(address.line1)) return null;
	const lines = [donor.name, address.line1, address.line2, cityLine(address), address.country];
	return lines.filter(present).map((line) => [filled(line)]);
}

/** The text plain, for tests and for a check of the whole letter. */
export function paragraphText(paragraph: Paragraph): string {
	return paragraph.map((segment) => segment.text).join('');
}

/** The letter of one donor for one tax year, built from the current settings. */
export function buildLetter(input: {
	templates: LetterTemplates;
	donor: LetterDonor;
	year: number;
	/** Today, YYYY-MM-DD: the date of the letter. */
	today: string;
	summary: LetterSummary;
}): LetterDocument {
	const { templates, donor, year, today, summary } = input;
	const organization: Record<string, Segment> = {
		publication_name: plain(templates.publicationName),
		legal_name: plain(templates.legalName),
		ein: plain(templates.ein)
	};
	const opening = fillTemplate(summary.version === 2 ? templates.v2Opening : templates.v1Opening, {
		...organization,
		year: filled(String(year)),
		total: filled(formatCents(summary.totalCents))
	});

	const body: Paragraph[] = [opening];
	if (summary.version === 2) {
		const subscriptionCents = summary.subscriptionPayments.reduce(
			(sum, payment) => sum + payment.contributionCents,
			0
		);
		for (const [index, payment] of summary.subscriptionPayments.entries()) {
			const paragraph = fillTemplate(templates.subscriptionSentence, {
				...organization,
				contribution: filled(formatCents(payment.contributionCents)),
				paid: filled(formatCents(payment.paidCents)),
				date: filled(letterDate(payment.dateLocal)),
				description: filled(payment.description ?? MISSING_DESCRIPTION),
				value: filled(formatCents(payment.valueCents))
			});
			const last = index === summary.subscriptionPayments.length - 1;
			if (last && summary.totalCents > subscriptionCents) {
				paragraph.push(plain(` ${templates.otherContributionsSentence}`));
			}
			body.push(paragraph);
		}
	}
	body.push(
		fillTemplate(templates.organizationParagraph, organization),
		fillTemplate(templates.closingParagraph, organization)
	);

	return {
		heading: templates.heading,
		date: [filled(letterDate(today))],
		address: addressBlock(donor),
		greeting: [
			plain('Dear '),
			filled(present(donor.greeting) ? donor.greeting : donor.name),
			plain(',')
		],
		body,
		signOff: templates.signOff,
		signerName: templates.signerName,
		signerTitle: templates.signerTitle,
		incomplete: summary.missingDescriptions.length > 0
	};
}
