// The rules of the Record checks screen (docs/screens/checks.md, docs/SPEC.md 5.3).
// Pure code: what the editor typed in, checks and messages out.

import { BOOKS_ACCOUNT, SUBSCRIPTION_ACCOUNT } from './answers.ts';
import { formatDate } from './import-plan.ts';
import { formatCents, toCents } from './money.ts';

function isRealDate(year: number, month: number, day: number): boolean {
	const date = new Date(Date.UTC(year, month - 1, day));
	return (
		date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
	);
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Reads the date on a check from its date field, which gives YYYY-MM-DD with the year
 * (decision D61). Returns the date, or null when it is empty or not a real date.
 */
export function parseCheckDate(input: string): string | null {
	const match = ISO_DATE.exec(input.trim());
	if (!match) return null;
	const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
	return year >= 2000 && isRealDate(year, month, day) ? match[0] : null;
}

/** How a typed name is compared with a donor's name: capitals and outer spaces do not count. */
export function donorKey(name: string): string {
	return name.trim().toLowerCase();
}

/** Reads an amount of money above zero, in cents. null when it is not one. */
export function parseCheckAmount(input: string): number | null {
	try {
		const cents = toCents(input);
		return cents > 0 ? cents : null;
	} catch {
		return null;
	}
}

/** The account choice of a check that needs more than one split line (decision D44). */
export const SPLIT = 'split';

/** Why a check marked "Split" waits on the Categorize screen. Stored with the check. */
export { SPLIT_REASON } from './reasons.ts';

/** One row as the editor typed it. */
export interface CheckDraft {
	/** The stored check this row came from, or null for a new row. */
	id: number | null;
	date: string;
	donor: string;
	/** "" (by name), "new", or the ID of the donor the editor chose. */
	donorChoice: string;
	number: string;
	amount: string;
	/** An account code, SPLIT, or "" when not chosen yet. */
	accountCode: string;
	/** The subscription type as a plan ID, or "" when not chosen. */
	planId: string;
}

/** One check, ready to save. */
export interface CheckEntry {
	/** The stored check to change, or null for a new check. */
	id: number | null;
	/** The date written on the check, YYYY-MM-DD. */
	dateLocal: string;
	donorName: string;
	/** A donor's ID, "new" for a new donor, or null to find the donor by name. */
	donorChoice: number | 'new' | null;
	checkNumber: string | null;
	amountCents: number;
	/** An account code, or SPLIT. */
	accountCode: string;
	/** The subscription type (D89), or null: not chosen, or not a subscription. */
	planId: number | null;
}

export type CheckRow =
	| { kind: 'blank' }
	| { kind: 'ok'; entry: CheckEntry }
	/** `who`: the name on the check, when the editor must first choose between donors. */
	| { kind: 'error'; message: string; who?: string };

/** An account a check can go to. */
export interface CheckAccount {
	code: string;
	name: string;
}

/** What a check was for, in plain words, with the account it goes to. */
export interface CheckUse extends CheckAccount {
	label: string;
}

/**
 * The everyday choices for a check, in plain words (decision D55). Any other income account
 * is behind "Other account…" on the screen. A choice whose account does not exist, or that
 * repeats the account of an earlier choice, is left out.
 */
export function checkUses(
	settings: { contributionAccount: string | null; organizationAccount: string | null },
	accounts: readonly CheckAccount[]
): CheckUse[] {
	const wanted: [string, string | null][] = [
		['A contribution', settings.contributionAccount],
		['A contribution from a meeting or organization', settings.organizationAccount],
		['A subscription', SUBSCRIPTION_ACCOUNT],
		['A book purchase', BOOKS_ACCOUNT]
	];
	const uses: CheckUse[] = [];
	for (const [label, code] of wanted) {
		const account = accounts.find((entry) => entry.code === code);
		if (account && !uses.some((use) => use.code === account.code)) uses.push({ label, ...account });
	}
	return uses;
}

/**
 * True for a stored account that has no plain-word choice: the check then opens as
 * "Other account…" with that account chosen.
 */
export function opensAsOther(accountCode: string, uses: readonly CheckUse[]): boolean {
	if (accountCode === '' || accountCode === SPLIT) return false;
	return !uses.some((use) => use.code === accountCode);
}

/** "Two donors are named Pat Example. Which one wrote this check?" */
export function whoQuestion(name: string, count: number): string {
	const many = count === 2 ? 'Two' : String(count);
	return `${many} donors are named ${name.trim()}. Which one wrote this check?`;
}

/** Shown beside Save while that question is open. */
export function whoFirst(name: string): string {
	return `Choose who wrote the ${name.trim()} check first.`;
}

/** The message for a name that more than one donor has. The app never picks one itself. */
export function sameNameMessage(name: string): string {
	return `More than one donor is named ${name.trim()}. Choose which one this is.`;
}

function readChoice(choice: string): CheckEntry['donorChoice'] {
	if (choice === '') return null;
	return choice === 'new' ? 'new' : Number(choice);
}

/** True while the editor still has to choose between donors with the name on the check. */
function needsWho(donor: string, sameName: number, donorChoice: string): boolean {
	return donor !== '' && sameName > 1 && donorChoice === '';
}

/** The first thing wrong with what was typed, or null. */
function rowProblem(typed: {
	donor: string;
	amountCents: number | null;
	accountCode: string;
}): string | null {
	if (typed.donor === '') return 'Enter the name on the check.';
	if (typed.amountCents === null) return 'Enter the amount, for example 75 or 75.00.';
	return typed.accountCode === '' ? 'Choose what the check was for.' : null;
}

function readPlan(planId: string): number | null {
	return planId === '' ? null : Number(planId);
}

/**
 * Checks one row. A row with nothing typed in it is blank, and is not saved. sameName is how
 * many donors have the name on the check.
 */
export function readCheckRow(draft: CheckDraft, sameName: number): CheckRow {
	const typed = [draft.date, draft.donor, draft.number, draft.amount].map((text) => text.trim());
	if (typed.every((text) => text === '')) return { kind: 'blank' };
	const [date = '', donor = '', number = '', amount = ''] = typed;
	const dateLocal = parseCheckDate(date);
	if (dateLocal === null)
		return { kind: 'error', message: 'Enter the date on the check, with the year.' };
	const amountCents = parseCheckAmount(amount);
	const { accountCode, donorChoice } = draft;
	if (needsWho(donor, sameName, donorChoice)) {
		return { kind: 'error', message: sameNameMessage(donor), who: donor };
	}
	const problem = rowProblem({ donor, amountCents, accountCode });
	if (problem !== null || amountCents === null) {
		return { kind: 'error', message: problem ?? '' };
	}
	return {
		kind: 'ok',
		entry: {
			id: draft.id,
			dateLocal,
			donorName: donor,
			donorChoice: readChoice(donorChoice),
			checkNumber: number === '' ? null : number,
			amountCents,
			accountCode,
			planId: readPlan(draft.planId)
		}
	};
}

export interface BatchBalance {
	totalCents: number;
	/** null: the bank statement amount is not entered yet. */
	matches: boolean | null;
	title: string;
	text: string;
}

/** Compares the checks entered with the deposit on the bank statement. */
export function batchBalance(
	expectedCents: number | null,
	amounts: readonly number[]
): BatchBalance {
	const totalCents = amounts.reduce((sum, cents) => sum + cents, 0);
	if (expectedCents === null) {
		return {
			totalCents,
			matches: null,
			title: 'Not compared with the bank statement.',
			text: 'Type the deposit on the bank statement to compare it with the checks.'
		};
	}
	const difference = expectedCents - totalCents;
	if (difference === 0) {
		return {
			totalCents,
			matches: true,
			title: 'The checks match the bank statement.',
			text: 'You can save them.'
		};
	}
	return {
		totalCents,
		matches: false,
		title:
			difference > 0
				? `${formatCents(difference)} short of the bank statement.`
				: `${formatCents(-difference)} more than the bank statement.`,
		text: 'A missing check or a typing mistake is the usual cause.'
	};
}

/**
 * Why Save is disabled, in the line beside it: the first thing missing. null when the deposit
 * can be saved. The bank statement amount is optional (decision D63), but one typed must be
 * an amount: `expected` is the field as typed.
 */
export function saveBlocker(state: {
	depositDate: string;
	expected: string;
	rows: readonly CheckRow[];
}): string | null {
	if (parseCheckDate(state.depositDate) === null) return 'Enter the deposit date to save.';
	if (state.expected.trim() !== '' && parseCheckAmount(state.expected) === null) {
		return 'Enter the deposit on the bank statement as an amount, for example 1250.00, or leave it empty.';
	}
	const who = state.rows.find((row) => row.kind === 'error' && row.who !== undefined);
	if (who?.kind === 'error' && who.who !== undefined) return whoFirst(who.who);
	if (state.rows.some((row) => row.kind === 'error')) return 'Fix the checks marked ⚠ to save.';
	if (!state.rows.some((row) => row.kind === 'ok')) return 'Enter at least one check to save.';
	return null;
}

/**
 * "Matches", "$50.00 short" or "$50.00 more", for the list of deposits. "Not compared" for a
 * deposit saved without a bank statement amount (decision D63).
 */
export function balanceLabel(expectedCents: number | null, totalCents: number): string {
	if (expectedCents === null) return 'Not compared';
	const difference = expectedCents - totalCents;
	if (difference === 0) return 'Matches the bank statement';
	return difference > 0
		? `${formatCents(difference)} short`
		: `${formatCents(-difference)} more than the bank statement`;
}

/**
 * A saved check with a number and a donor, for the note about a check entered twice. The
 * database gives them earliest deposit first, with the number trimmed.
 */
export interface SavedCheck {
	batchId: number;
	/** The deposit date of its batch, YYYY-MM-DD. */
	depositDate: string;
	donorId: number;
	checkNumber: string;
}

/** One row of the open deposit, with the donor it goes to. */
export interface RowIdentity {
	/** The number as typed. */
	number: string;
	/** The stored name of the donor, or the name as typed for a new donor. */
	donor: string;
	/** The donor the row goes to, or null for a new donor. */
	donorId: number | null;
}

/** The donor the editor chose, or the one donor with the name. undefined for a new donor. */
function chosenDonor<T extends { id: number }>(
	donorChoice: string,
	namesakes: readonly T[]
): T | undefined {
	if (donorChoice === 'new') return undefined;
	if (donorChoice === '') return namesakes[0];
	return namesakes.find((entry) => String(entry.id) === donorChoice);
}

/**
 * Who a row goes to, for the note about a check entered twice: the donor the editor chose,
 * or the one donor with the name, with the donor's stored name. A new donor keeps the name as
 * typed. null while she still has to choose between namesakes: the donor is not known yet.
 */
export function rowIdentity(
	row: Pick<CheckDraft, 'donor' | 'donorChoice' | 'number'>,
	namesakes: readonly { id: number; name: string }[]
): RowIdentity | null {
	if (needsWho(row.donor.trim(), namesakes.length, row.donorChoice)) return null;
	const donor = chosenDonor(row.donorChoice, namesakes);
	return {
		number: row.number,
		donor: donor?.name ?? row.donor,
		donorId: donor?.id ?? null
	};
}

/**
 * Who a row is, for comparing rows of one deposit: the donor, or for a new donor the name,
 * because saving makes one new donor of each name. null when the row has no number or no name.
 */
function rowKey(row: RowIdentity): string | null {
	const number = row.number.trim();
	if (number === '' || row.donor.trim() === '') return null;
	const who = row.donorId === null ? `new:${donorKey(row.donor)}` : `donor:${row.donorId}`;
	return `${who}|${number}`;
}

/** The end of each note: what to do if it is the same check. */
const SAME_CHECK = 'If it is the same check, remove this row.';

/**
 * The note under each row about a check that may be entered twice (examples D7), or null.
 * A row matches a saved check with the same number and donor, in any deposit but the open
 * one, or an earlier row of the open deposit. The open deposit's saved checks are left out:
 * its rows on the screen stand for them, so a check is never compared with itself.
 * openBatchId is null for a new deposit.
 */
export function repeatNotes(
	rows: readonly (RowIdentity | null)[],
	saved: readonly SavedCheck[],
	openBatchId: number | null
): (string | null)[] {
	const earlier = new Map<string, number>();
	return rows.map((row, index) => {
		const key = row === null ? null : rowKey(row);
		if (row === null || key === null) return null;
		const first = `Check no. ${row.number.trim()} from ${row.donor.trim()}`;
		const before = earlier.get(key);
		if (before !== undefined) {
			return `${first} is already in this deposit, as check ${before + 1}. ${SAME_CHECK}`;
		}
		earlier.set(key, index);
		if (row.donorId === null) return null;
		// The first match is the earliest deposit: the database gives them in that order.
		const match = saved.find(
			(check) =>
				check.batchId !== openBatchId &&
				check.donorId === row.donorId &&
				check.checkNumber === row.number.trim()
		);
		return match
			? `${first} is already saved, in the deposit of ${formatDate(match.depositDate)}. ${SAME_CHECK}`
			: null;
	});
}

/** The line beside Save while one or more checks may be entered twice. */
export function repeatLine(positions: readonly number[]): string | null {
	if (positions.length === 0) return null;
	if (positions.length === 1) {
		return `Check ${positions[0]} may be entered twice. Look at the note under it before you save.`;
	}
	return `${positions.length} checks may be entered twice. Look at the notes under them before you save.`;
}
