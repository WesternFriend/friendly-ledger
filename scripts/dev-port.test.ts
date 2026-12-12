import { describe, expect, it } from 'vitest';
import { devPort } from './dev-port.js';

describe('devPort', () => {
	it('gives the same folder the same port', () => {
		expect(devPort('/a/friendly-ledger')).toBe(devPort('/b/friendly-ledger'));
	});

	it('gives different worktrees different ports', () => {
		const ports = ['friendly-ledger', 'wt-export', 'wt-import', 'wt-letters', 'wt-updater'].map(
			(name) => devPort(`/tmp/${name}`)
		);
		expect(new Set(ports).size).toBe(ports.length);
	});

	it('stays in the range 1420 to 2419', () => {
		for (const name of ['', 'a', 'friendly-ledger-qa-checks-8da559', 'ü']) {
			const port = devPort(`/x/${name}`);
			expect(port).toBeGreaterThanOrEqual(1420);
			expect(port).toBeLessThan(2420);
		}
	});
});
