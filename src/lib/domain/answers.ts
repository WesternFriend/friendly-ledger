// The answers of the Categorize screen (docs/screens/categorize.md, "The answers"): each
// answer is a set of split lines in plain words. Pure code, so the list can be tested.

import { formatAmount, formatDate } from './import-plan.ts';
import { letterEffect } from './letter.ts';
import { formatCents } from './money.ts';
import { isValidOn, splitChoices, type PlanPrice } from './suggestions.ts';

/** The last answer: the editor enters the split lines herself. */
export const OTHER = 'other';

export interface AnswerLine {
	accountCode: string;
	classCode: string | null;
	amountCents: number;
}

export interface Answer {
	id: string;
	title: string;
	lines: AnswerLine[];
}

export interface AnswerAccount {
	code: string;
	name: string;
	/** Expense accounts are the answers for a payment out, and only for one (D78). */
	kind?: 'income' | 'expense';
	letterRole: string;
	defaultClass: string | null;
}

export interface AnswerInput {
	/** What the lines must add up to. Negative for a refund. */
	totalCents: number;
	dateLocal: string;
	suggestionCode: string | null;
	/** Money that left the PayPal balance (D78). Its answers are the expense accounts. */
	paymentOut?: boolean;
	/** The lines suggested for a refund, taken from the payment it takes back. */
	refundLines: readonly AnswerLine[] | null;
	accounts: readonly AnswerAccount[];
	plans: readonly { id: number; shortName: string }[];
	planPrices: readonly PlanPrice[];
	contributionAccount: string;
	organizationAccount: string;
}

// The accounts of the two fixed answers (categorize.md, "Decided in the review").
export const SUBSCRIPTION_ACCOUNT = '400';
export const BOOKS_ACCOUNT = '465';

function sameLines(left: readonly AnswerLine[], right: readonly AnswerLine[]): boolean {
	return (
		left.length === right.length &&
		left.every((line, index) => {
			const other = right[index];
			return (
				line.accountCode === other?.accountCode &&
				line.classCode === other.classCode &&
				line.amountCents === other.amountCents
			);
		})
	);
}

/** The plans that cost this amount on this date with no contribution part, by account. */
function wholeValuePlans(input: AnswerInput): Map<string, number[]> {
	const byAccount = new Map<string, number[]>();
	for (const price of input.planPrices) {
		const whole = price.priceCents === input.totalCents && price.valueCents === price.priceCents;
		if (!whole || price.valueAccount === null || !isValidOn(price, input.dateLocal)) continue;
		const ids = byAccount.get(price.valueAccount) ?? [];
		if (!ids.includes(price.planId)) ids.push(price.planId);
		byAccount.set(price.valueAccount, ids);
	}
	return byAccount;
}

/**
 * The answers to offer for one payment, without "Something else…". An answer is left out when
 * an earlier one has the same lines, so the list stays short.
 */
export function answersFor(input: AnswerInput): Answer[] {
	const { totalCents, contributionAccount, organizationAccount } = input;
	const accounts = new Map(input.accounts.map((account) => [account.code, account]));
	const shortName = (planId: number, fallback: string) =>
		input.plans.find((plan) => plan.id === planId)?.shortName ?? fallback;
	const list: Answer[] = [];

	function add(id: string, title: string, parts: { accountCode: string; amountCents: number }[]) {
		if (!parts.every((part) => accounts.has(part.accountCode))) return;
		const lines = parts.map((part) => ({
			...part,
			classCode: accounts.get(part.accountCode)?.defaultClass ?? null
		}));
		if (!list.some((answer) => sameLines(answer.lines, lines))) list.push({ id, title, lines });
	}
	const whole = (accountCode: string) => [{ accountCode, amountCents: totalCents }];

	if (input.paymentOut === true) {
		for (const account of input.accounts) {
			if (account.kind === 'expense')
				add(`expense-${account.code}`, account.name, whole(account.code));
		}
		return list;
	}

	if (input.refundLines !== null && input.refundLines.length > 0) {
		list.push({
			id: 'refund',
			title: 'The same accounts, taken back',
			lines: [...input.refundLines]
		});
	}
	if (input.suggestionCode === 'recurring_no_price_match') {
		add('recurring', 'A recurring contribution', whole(contributionAccount));
	}
	// One answer for each different split among the plans that cost this amount on this date.
	for (const split of splitChoices(input.planPrices, input.dateLocal, totalCents)) {
		add(`plan-${split.planId}`, shortName(split.planId, split.planName), [
			{ accountCode: split.valueAccount, amountCents: split.valueCents },
			{ accountCode: split.contributionAccount, amountCents: split.contributionCents }
		]);
	}
	// A plan with no contribution part is named only when no other plan shares its price.
	for (const [accountCode, planIds] of wholeValuePlans(input)) {
		const [planId] = planIds;
		if (planIds.length === 1 && planId !== undefined) {
			add(`plan-${planId}`, shortName(planId, 'A subscription only'), whole(accountCode));
		}
	}
	add('contribution', 'A contribution', whole(contributionAccount));
	// A Quaker meeting's contribution goes to its own account. The editor picks it (D72).
	add('organization', 'A contribution from a meeting or organization', whole(organizationAccount));
	add('subscription', 'A subscription only', whole(SUBSCRIPTION_ACCOUNT));
	add('books', 'A book purchase', whole(BOOKS_ACCOUNT));
	return list;
}

/**
 * The answer a payment's lines stand for: null with no lines yet, and OTHER for lines that
 * fit no answer, such as a split the editor entered before.
 */
export function chosenAnswer(
	answers: readonly Answer[],
	lines: readonly AnswerLine[]
): string | null {
	if (lines.length === 0) return null;
	return answers.find((answer) => sameLines(answer.lines, lines))?.id ?? OTHER;
}

/** "400 Subscriptions $45.00 · 420 Contributions- Individuals $45.00". */
export function accountsText(
	lines: readonly AnswerLine[],
	accounts: readonly AnswerAccount[]
): string {
	return lines
		.map((line) => {
			const name = accounts.find((account) => account.code === line.accountCode)?.name ?? '';
			return `${line.accountCode} ${name} ${formatCents(line.amountCents)}`.replace('  ', ' ');
		})
		.join(' · ');
}

/** What the lines do to the donor's letter: "$45.00 on Casey's letter" or "Not on a letter". */
export function letterText(
	lines: readonly { accountCode: string; amountCents: number }[],
	accounts: readonly AnswerAccount[],
	donorFirstName: string
): string {
	const roles = lines.map((line) => ({
		letterRole: accounts.find((account) => account.code === line.accountCode)?.letterRole ?? 'none',
		amountCents: line.amountCents
	}));
	const { contributionCents } = letterEffect(roles, 0);
	if (contributionCents === 0) return 'Not on a letter';
	const letter = donorFirstName === '' ? 'the letter' : `${donorFirstName}'s letter`;
	return `${formatCents(contributionCents)} on ${letter}`;
}

export interface HeadingInput {
	status: 'needs_decision' | 'suggested' | 'confirmed' | 'excluded';
	grossCents: number;
	currency: string;
	suggestionCode: string | null;
	paymentOut?: boolean;
	refundOf: { dateLocal: string; grossCents: number; currency: string } | null;
	/** The short name of the plan the suggestion comes from, when it names one plan. */
	planShortName: string | null;
}

function suggestedHeading(input: HeadingInput, amount: string): string {
	if (input.refundOf !== null) {
		const { grossCents, currency, dateLocal } = input.refundOf;
		return `This looks like a refund of the ${formatAmount(grossCents, currency)} payment on ${formatDate(dateLocal)}`;
	}
	const code = input.suggestionCode;
	if (code === 'one_time') return 'This looks like a contribution';
	if (code === 'monthly_contribution') return 'This looks like a monthly contribution';
	if (code !== 'linked_plan' && code !== 'price_match') {
		return `The app has a suggestion for this ${amount}`;
	}
	return input.planShortName === null
		? `This looks like a subscription at ${amount}`
		: `This looks like a renewal: ${input.planShortName}`;
}

/** The heading over the answers: a question, or a statement when the app has a suggestion. */
export function questionHeading(input: HeadingInput): string {
	const amount = formatAmount(input.grossCents, input.currency);
	if (input.status === 'excluded') return `This ${amount} is marked as not income`;
	if (input.status === 'confirmed') return `You categorized this ${amount}`;
	if (input.status === 'suggested') return suggestedHeading(input, amount);
	if (input.paymentOut === true) {
		return `What was this payment out of ${formatAmount(Math.abs(input.grossCents), input.currency)} for?`;
	}
	const isRefund = input.refundOf !== null || (input.suggestionCode ?? '').startsWith('refund');
	return isRefund
		? `What does this refund of ${formatAmount(Math.abs(input.grossCents), input.currency)} take back?`
		: `What was this ${amount} for?`;
}

/** Line 1 of the header, after the date: the kind of payment in plain words. */
export function paymentKind(payment: {
	source: 'paypal' | 'check';
	checkNumber: string | null;
	subscriptionId: string | null;
	suggestionCode: string | null;
	refundOf: object | null;
	paymentOut?: boolean;
}): string {
	if (payment.source === 'check') {
		return payment.checkNumber ? `Check no. ${payment.checkNumber}` : 'Check';
	}
	if (payment.paymentOut === true) return 'Payment out';
	if (payment.refundOf !== null || (payment.suggestionCode ?? '').startsWith('refund')) {
		return 'Refund';
	}
	return payment.subscriptionId === null ? 'One-time PayPal payment' : 'Subscription renewal';
}
