// The rules of the Record checks screen (docs/screens/checks.md, docs/SPEC.md 5.3).
// Pure code: what the editor typed in, checks and messages out.

import { BOOKS_ACCOUNT, SUBSCRIPTION_ACCOUNT } from './answers.ts';
import { formatCents, toCents } from './money.ts';

function isRealDate(year: number, month: number, day: number): boolean {
	const date = new Date(Date.UTC(year, month - 1, day));
	return (
		date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
	);
}

function iso(year: number, month: number, day: number): string {
	const pad = (value: number) => String(value).padStart(2, '0');
	return `${year}-${pad(month)}-${pad(day)}`;
}

const CHECK_DATE = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/;

/**
 * Reads the date written on a check: "11/2", "11/02/26" or "11/02/2026". Returns
 * YYYY-MM-DD, or null when it is not a date.
 *
 * A date with no year takes the year of the deposit. A check cannot be deposited before it
 * was written, so when that date would be after the deposit, it is the year before: "12/28"
 * in a deposit of Jan 5, 2027 is Dec 28, 2026. This matters because the tax year comes from
 * the date on the check (decision D42).
 */
export function parseCheckDate(input: string, depositDate: string): string | null {
	const match = CHECK_DATE.exec(input.trim());
	if (!match) return null;
	const [month, day] = [Number(match[1]), Number(match[2])];
	const typedYear = match[3];
	if (typedYear !== undefined) {
		const year = typedYear.length === 2 ? 2000 + Number(typedYear) : Number(typedYear);
		return isRealDate(year, month, day) ? iso(year, month, day) : null;
	}
	const depositYear = Number(depositDate.slice(0, 4));
	if (!Number.isInteger(depositYear) || depositYear < 2000) return null;
	const sameYear = iso(depositYear, month, day);
	const year = sameYear > depositDate ? depositYear - 1 : depositYear;
	return isRealDate(year, month, day) ? iso(year, month, day) : null;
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

function dateMessage(date: string, depositDate: string): string {
	return depositDate === '' && date !== ''
		? 'Enter the deposit date first.'
		: 'Enter the date on the check as month/day, for example 11/02.';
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

/**
 * Checks one row. A row with nothing typed in it is blank, and is not saved. sameName is how
 * many donors have the name on the check.
 */
export function readCheckRow(draft: CheckDraft, depositDate: string, sameName: number): CheckRow {
	const typed = [draft.date, draft.donor, draft.number, draft.amount].map((text) => text.trim());
	if (typed.every((text) => text === '')) return { kind: 'blank' };
	const [date = '', donor = '', number = '', amount = ''] = typed;
	const dateLocal = parseCheckDate(date, depositDate);
	if (dateLocal === null) return { kind: 'error', message: dateMessage(date, depositDate) };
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
			accountCode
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
			title: 'Enter the deposit amount from the bank statement.',
			text: 'The app then compares it with the checks.'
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

/** "Matches", "$50.00 short" or "$50.00 more", for the list of deposits. */
export function balanceLabel(expectedCents: number, totalCents: number): string {
	const difference = expectedCents - totalCents;
	if (difference === 0) return 'Matches the bank statement';
	return difference > 0
		? `${formatCents(difference)} short`
		: `${formatCents(-difference)} more than the bank statement`;
}
