// What the Home screen shows for each month of the tax year (docs/screens/home.md).
// Pure code: counts in, states and the next step out.

import { monthName } from './import-plan.ts';

/** The counts of one month. A month with nothing in it has zeros. */
export interface MonthFacts {
	/** 1 to 12. */
	month: number;
	closed: boolean;
	/** PayPal payments stored for the month. */
	paypalPayments: number;
	/** Payments, PayPal or check, that are suggested or need a decision. */
	toCategorize: number;
	/** Payments, PayPal or check, that are confirmed or marked as not income. */
	done: number;
	/** Saved deposit batches with a deposit date in the month. */
	checkBatches: number;
}

export type MonthState = 'closed' | 'in_progress' | 'to_do' | 'not_started';

/** "To do" holds payments with none of them done yet. "In progress" has some work done. */
export function monthState(facts: MonthFacts): MonthState {
	if (facts.closed) return 'closed';
	if (facts.paypalPayments === 0 && facts.checkBatches === 0) return 'not_started';
	return facts.done > 0 || facts.toCategorize === 0 ? 'in_progress' : 'to_do';
}

export const STATE_LABELS: Record<MonthState, string> = {
	closed: 'Closed',
	in_progress: 'In progress',
	to_do: 'To do',
	not_started: 'Not started'
};

/** An open month that holds something. */
function isOpenWithWork(facts: MonthFacts): boolean {
	const state = monthState(facts);
	return state === 'in_progress' || state === 'to_do';
}

/** "November" for 11. */
export function nameOfMonth(month: number): string {
	return monthName(`0000-${String(month).padStart(2, '0')}`);
}

/**
 * The month the editor is working on: the earliest open month that holds something. A month
 * that is categorized but not closed stays there, because closing is its next step. After
 * that: the month that follows the last month with anything in it, when it is not started.
 * null when no month holds anything, or when all twelve are closed.
 */
export function currentMonth(months: readonly MonthFacts[]): MonthFacts | null {
	const waiting = months.find((facts) => isOpenWithWork(facts));
	if (waiting) return waiting;
	const last = months.findLastIndex((facts) => monthState(facts) !== 'not_started');
	if (last === -1) return null;
	return months[last + 1] ?? null;
}

export type StepKey = 'import' | 'categorize' | 'checks' | 'close';

export interface Step {
	key: StepKey;
	label: string;
	done: boolean;
}

function plural(count: number, one: string, many: string): string {
	return `${count} ${count === 1 ? one : many}`;
}

/** The checklist of one month, in the order the editor works. */
export function checklist(facts: MonthFacts): Step[] {
	const { paypalPayments, toCategorize, checkBatches, closed } = facts;
	return [
		{ key: 'import', label: 'Import the PayPal file', done: paypalPayments > 0 },
		{
			key: 'categorize',
			label:
				toCategorize > 0
					? `Categorize ${plural(toCategorize, 'payment', 'payments')}`
					: 'Categorize payments',
			done: (paypalPayments > 0 || checkBatches > 0) && toCategorize === 0
		},
		{ key: 'checks', label: 'Record checks from the bank statement', done: checkBatches > 0 },
		{ key: 'close', label: 'Close month and export', done: closed }
	];
}

/**
 * The one next step for the month: the import, then the categorizing, then the closing.
 * Recording checks is never offered, because a month can have no checks: the Close month
 * screen reminds the editor when a month has no deposit. A closed month has no next step.
 */
export function nextStep(
	facts: MonthFacts
): { key: Exclude<StepKey, 'checks'>; label: string } | null {
	if (facts.closed) return null;
	const steps = checklist(facts);
	const order = ['import', 'categorize', 'close'] as const;
	const key = order.find((entry) => steps.some((step) => step.key === entry && !step.done));
	if (key === undefined) return null;
	const month = nameOfMonth(facts.month);
	const labels = {
		import: `import the ${month} PayPal file`,
		categorize: `categorize ${facts.toCategorize} ${month} ${facts.toCategorize === 1 ? 'payment' : 'payments'}`,
		close: `close and export ${month}`
	};
	return { key, label: `Next step: ${labels[key]}` };
}

/** "12 to categorize, 1 deposit batch": what waits in a month, without repeating its payments. */
export function monthLine(facts: MonthFacts): string {
	const parts: string[] = [];
	if (facts.toCategorize > 0 && !facts.closed) parts.push(`${facts.toCategorize} to categorize`);
	if (facts.checkBatches > 0) {
		parts.push(plural(facts.checkBatches, 'deposit', 'deposits'));
	}
	return parts.join(', ');
}
