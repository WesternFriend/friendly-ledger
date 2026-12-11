import { describe, expect, it } from 'vitest';
import { openProblem } from './open-problem.ts';

describe('openProblem', () => {
	it('says nothing was updated when the copy failed', () => {
		const problem = openProblem({ kind: 'backup', detail: 'No space left on device' });
		expect(problem.heading).toBe('The app could not copy your records');
		expect(problem.lines).toContain('Nothing was updated. Your records are as you left them.');
		expect(problem.detail).toBe('No space left on device');
	});

	it('points to the backups folder when an update failed', () => {
		const problem = openProblem({ kind: 'migration', detail: 'near "TABLE": syntax error' });
		expect(problem.heading).toBe('The app could not update your records');
		expect(problem.lines).toContain(
			'Before an update, the app copies your records to the "backups" folder next to the database.'
		);
	});

	it('does not blame the disk when the database could not be read', () => {
		const problem = openProblem({ kind: 'open', detail: 'The database is not open.' });
		expect(problem.heading).toBe('The app could not open your records');
	});

	it('keeps a raw error out of the sentences', () => {
		const problem = openProblem(new Error('unable to open database file'));
		expect(problem.heading).toBe('The app could not open your records');
		expect(problem.lines.join(' ')).not.toContain('unable to open');
		expect(problem.detail).toBe('Error: unable to open database file');
	});
});
