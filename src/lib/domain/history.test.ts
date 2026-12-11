import { describe, expect, it } from 'vitest';
import {
	canGoBack,
	canGoForward,
	currentOf,
	emptyHistory,
	step,
	visit,
	type History
} from './history.ts';

const seen = (...ids: number[]): History => ids.reduce(visit, emptyHistory);

describe('Back and forward on the Categorize screen', () => {
	it('starts with nowhere to go', () => {
		expect(canGoBack(emptyHistory)).toBe(false);
		expect(canGoForward(emptyHistory)).toBe(false);
		expect(currentOf(emptyHistory)).toBeNull();
	});

	it('goes back to the payments seen before, and forward again', () => {
		let history = seen(1, 2, 3);
		expect(canGoBack(history)).toBe(true);
		expect(canGoForward(history)).toBe(false);
		history = step(step(history, -1), -1);
		expect(currentOf(history)).toBe(1);
		expect(canGoBack(history)).toBe(false);
		history = step(history, 1);
		expect(currentOf(history)).toBe(2);
		expect(canGoForward(history)).toBe(true);
	});

	it('does not record the payment shown now twice', () => {
		expect(seen(1, 2, 2)).toEqual({ ids: [1, 2], at: 1 });
	});

	it('clears what was ahead when she goes on to another payment', () => {
		const history = visit(step(seen(1, 2, 3), -1), 4);
		expect(history).toEqual({ ids: [1, 2, 4], at: 2 });
		expect(canGoForward(history)).toBe(false);
	});

	it('stays put at either end', () => {
		const history = seen(1);
		expect(step(history, -1)).toBe(history);
		expect(step(history, 1)).toBe(history);
	});
});
