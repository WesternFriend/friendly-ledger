// The one rule of the price list: price = value + contribution, for every plan
// (docs/examples.md section I). Pure code. The kind of a plan never changes the rule.

import { formatCents } from './money.ts';

/** The contribution is the rest: priceCents - valueCents. */
export interface PriceSplit {
	priceCents: number;
	valueCents: number;
}

export type PricePart = 'price' | 'value' | 'contribution';

export type SplitChange = { ok: true; split: PriceSplit } | { ok: false; message: string };

const PART_NAMES: Record<PricePart, string> = {
	price: 'The price',
	value: 'The value',
	contribution: 'The contribution'
};

/**
 * The value at a new price, keeping its share of the price. Whole cents, rounded half up:
 * $90.00 with a $45.00 value becomes $100.00 with $50.00.
 */
function valueAtPrice(before: PriceSplit, priceCents: number): number {
	const doubled = 2 * before.valueCents * priceCents + before.priceCents;
	return Math.floor(doubled / (2 * before.priceCents));
}

/**
 * Changes one part of a price. A new value or contribution leaves the price as it is, and the
 * other part is the rest. A new price keeps the share of each part. `before` is null for a
 * plan with no price yet: its first price starts with no contribution.
 */
export function changeSplit(
	before: PriceSplit | null,
	part: PricePart,
	cents: number
): SplitChange {
	if (cents < 0) return { ok: false, message: `${PART_NAMES[part]} cannot be below zero.` };
	if (part === 'price') {
		if (cents === 0) return { ok: false, message: 'The price cannot be zero.' };
		const valueCents = before ? valueAtPrice(before, cents) : cents;
		return { ok: true, split: { priceCents: cents, valueCents } };
	}
	if (!before) return { ok: false, message: 'Enter a price first.' };
	if (cents > before.priceCents) {
		const name = PART_NAMES[part];
		return {
			ok: false,
			message: `${name} can be at most the price, ${formatCents(before.priceCents)}.`
		};
	}
	const valueCents = part === 'value' ? cents : before.priceCents - cents;
	return { ok: true, split: { priceCents: before.priceCents, valueCents } };
}

function shareText(split: PriceSplit): string {
	if (split.valueCents === split.priceCents) return 'still no contribution';
	if (split.valueCents === 0) return 'still all contribution';
	return split.valueCents * 2 === split.priceCents ? 'still half and half' : 'same share as before';
}

/** "Saved. Value $50.00, contribution $50.00 (still half and half)." */
export function savedText(before: PriceSplit | null, after: PriceSplit, part: PricePart): string {
	const contribution = after.priceCents - after.valueCents;
	const result = `Saved. Value ${formatCents(after.valueCents)}, contribution ${formatCents(contribution)}`;
	return part === 'price' && before ? `${result} (${shareText(after)}).` : `${result}.`;
}

/**
 * A letter states a value only for a plan with both parts: a value and a contribution. A plan
 * with no contribution is on no letter, and a plan that is all contribution gave nothing back.
 */
export function statesValue(split: PriceSplit): boolean {
	return split.valueCents > 0 && split.valueCents < split.priceCents;
}

/** What the split means for a letter, in two words. */
export function letterBadge(split: PriceSplit): string {
	if (statesValue(split)) return 'States value';
	return split.valueCents === 0 ? 'All contribution' : 'No letter';
}

/** A day as YYYY-MM-DD, or null when the text is not a real day. */
export function parseDay(input: string): string | null {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim());
	if (!match) return null;
	const day = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
	// A year before 2000 is a half-typed year, as on the Checks screen (D61).
	const real = Number(match[1]) >= 2000 && day.toISOString().slice(0, 10) === match[0];
	return real ? match[0] : null;
}

/** The day before a day: "2027-01-01" gives "2026-12-31". */
export function dayBefore(day: string): string {
	const date = new Date(`${day}T00:00:00Z`);
	date.setUTCDate(date.getUTCDate() - 1);
	return date.toISOString().slice(0, 10);
}

/** Added to the saved message when a change starts before today (docs/decisions.md, D73). */
export const PAST_CHANGE_NOTE =
	'Payments you already confirmed keep their amounts. Check them in Categorize if they should change.';
