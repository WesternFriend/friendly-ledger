// "‹ Back" and "Forward ›" on the Categorize screen (docs/screens/categorize.md): the payments
// the editor has seen, in order, like the history of a web browser.

export interface History {
	/** Payment IDs in the order she saw them. */
	ids: readonly number[];
	/** The place of the payment shown now in `ids`, or -1 before the first one. */
	at: number;
}

export const emptyHistory: History = { ids: [], at: -1 };

/**
 * Records that a payment is shown. Showing the payment that is already current changes
 * nothing. Showing another one clears what was ahead, as in a browser.
 */
export function visit(history: History, id: number): History {
	if (history.ids[history.at] === id) return history;
	const ids = [...history.ids.slice(0, history.at + 1), id];
	return { ids, at: ids.length - 1 };
}

export function canGoBack(history: History): boolean {
	return history.at > 0;
}

export function canGoForward(history: History): boolean {
	return history.at < history.ids.length - 1;
}

/** One step back or forward. Stays where it is when there is nowhere to go. */
export function step(history: History, by: -1 | 1): History {
	const at = history.at + by;
	return at >= 0 && at < history.ids.length ? { ids: history.ids, at } : history;
}

/** The payment shown at the current place, or null. */
export function currentOf(history: History): number | null {
	return history.ids[history.at] ?? null;
}
