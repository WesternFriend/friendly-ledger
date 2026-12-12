import { describe, expect, it } from 'vitest';
import {
	backupWarning,
	folderLine,
	formatStamp,
	lastBackupLine,
	restoreMessage,
	type FolderStatus
} from './backups.ts';

const drive: FolderStatus = {
	slot: 1,
	path: '/Volumes/Backup drive',
	name: 'Backup drive',
	found: true,
	newest: '2026-12-11-160500',
	failed: false
};
const icloud: FolderStatus = {
	slot: 2,
	path: '/Users/editor/Library/Mobile Documents/com~apple~CloudDocs/Ledger backups',
	name: 'Ledger backups',
	found: true,
	newest: '2026-12-10-090200',
	failed: false
};
const now = new Date(2026, 11, 12, 10, 0);

describe('backups', () => {
	it('formats the time of a copy', () => {
		expect(formatStamp('2026-12-11-160500')).toBe('Dec 11, 2026, 4:05 pm');
		expect(formatStamp('2026-01-02-000900')).toBe('Jan 2, 2026, 12:09 am');
		expect(formatStamp('2026-07-04-120000')).toBe('Jul 4, 2026, 12:00 pm');
	});

	it('shows the newest copy of any folder on Home', () => {
		expect(lastBackupLine([icloud, drive])).toBe('Last backup: Dec 11, 2026, 4:05 pm');
		expect(lastBackupLine([{ ...drive, newest: null }])).toBe('No backup yet.');
		expect(lastBackupLine([])).toBe('No backup yet.');
	});

	it('warns when no folder is chosen', () => {
		expect(backupWarning([], now)).toBe(
			'No backup folder is chosen. Choose an external drive and an iCloud Drive folder.'
		);
	});

	it('says nothing when every folder has a recent copy', () => {
		expect(backupWarning([drive, icloud], now)).toBeNull();
	});

	it('warns at once when the last copy failed in a folder that was found', () => {
		expect(backupWarning([drive, { ...icloud, failed: true }], now)).toBe(
			'The last backup to “Ledger backups” failed. Close the app to try again.'
		);
	});

	it('does not count a drive that is not plugged in as a failure', () => {
		expect(backupWarning([{ ...drive, found: false, failed: true }, icloud], now)).toBeNull();
	});

	it('warns when a folder has no copy from the last 7 days, or none', () => {
		const old = { ...drive, found: false, newest: '2026-12-05-095900' };
		const warning =
			'“Backup drive” has no copy from the last 7 days. Plug in the drive, then close the app.';
		expect(backupWarning([old, icloud], now)).toBe(warning);
		expect(backupWarning([{ ...drive, newest: null }, icloud], now)).toBe(warning);
		expect(backupWarning([{ ...old, newest: '2026-12-05-100100' }, icloud], now)).toBeNull();
	});

	it('gives each folder in Settings a state line', () => {
		expect(folderLine(drive)).toBe('Last copy: Dec 11, 2026, 4:05 pm');
		expect(folderLine({ ...drive, newest: null })).toBe(
			'No copy yet. One is made when you close the app.'
		);
		expect(folderLine({ ...drive, found: false })).toBe(
			'This folder cannot be found. Is the drive plugged in?'
		);
	});

	it('explains a refused restore', () => {
		expect(restoreMessage({ kind: 'newer', detail: 4 })).toBe(
			'This backup is from a newer version of Friendly Ledger. Update the app first. Nothing was changed.'
		);
		expect(restoreMessage({ kind: 'not_backup', detail: 'file is not a database' })).toBe(
			'This file is not a backup of Friendly Ledger, or it is damaged. Nothing was changed.'
		);
		expect(restoreMessage('boom')).toBe(
			'The backup could not be restored. Close the app and open it again.'
		);
	});
});
