import { describe, expect, it } from 'vitest';
import { downloadingLine, failedLine, readyLine } from './updates.ts';

describe('update texts', () => {
	it('names the new version and the one she has', () => {
		expect(readyLine('0.2.0', '0.1.0')).toBe('Version 0.2.0 is ready. You have 0.1.0.');
	});

	it('shows the percent once the size is known', () => {
		expect(downloadingLine(0, undefined)).toBe('Downloading the update…');
		expect(downloadingLine(450, 1000)).toBe('Downloading the update… 45%');
		expect(downloadingLine(1200, 1000)).toBe('Downloading the update… 100%');
	});

	it('says which version she still has after a failure', () => {
		expect(failedLine('0.1.0')).toBe(
			'The update could not be installed. You still have version 0.1.0. Try again later.'
		);
	});
});
