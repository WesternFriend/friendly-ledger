// What Settings and Home say about the backups (docs/screens/settings.md "Backups",
// docs/screens/home.md, decision D74). The folders and copies come from the Rust side.

import { formatDate } from './import-plan.ts';

/** One chosen backup folder, as the `backup_status` command returns it. */
export interface FolderStatus {
	/** 1 or 2, the row in Settings. */
	slot: number;
	path: string;
	/** The folder's last part: "Backup drive". */
	name: string;
	found: boolean;
	/** The local date and time of the newest copy: "2026-12-11-160500". */
	newest: string | null;
	/** The last copy in this folder failed. */
	failed: boolean;
}

/** Home warns when a chosen folder has no copy from this many days. Fixed, not a setting. */
export const OLD_AFTER_DAYS = 7;

/** Why a restore was refused, as the `restore_backup` command returns it. */
export type RestoreError =
	| { kind: 'not_backup'; detail: string }
	| { kind: 'newer'; detail: number }
	| { kind: 'keep_current'; detail: string }
	| { kind: 'other'; detail: string };

function parts(stamp: string): number[] {
	const [year = 0, month = 1, day = 1, time = 0] = stamp.split('-').map(Number);
	return [year, month, day, Math.floor(time / 10000), Math.floor(time / 100) % 100];
}

/** "Dec 11, 2026, 4:05 pm" for "2026-12-11-160500". */
export function formatStamp(stamp: string): string {
	const [year = 0, month = 1, day = 1, hour = 0, minute = 0] = parts(stamp);
	const pad = (value: number) => String(value).padStart(2, '0');
	const clock = `${hour % 12 === 0 ? 12 : hour % 12}:${pad(minute)} ${hour < 12 ? 'am' : 'pm'}`;
	const date = formatDate(`${year}-${pad(month)}-${pad(day)}`);
	return `${date}, ${clock}`;
}

function isOld(stamp: string, now: Date): boolean {
	const [year = 0, month = 1, day = 1, hour = 0, minute = 0] = parts(stamp);
	const made = new Date(year, month - 1, day, hour, minute);
	return now.getTime() - made.getTime() > OLD_AFTER_DAYS * 24 * 60 * 60 * 1000;
}

/** Home's line: "Last backup: Dec 11, 2026, 4:05 pm", from the newest copy in any folder. */
export function lastBackupLine(folders: readonly FolderStatus[]): string {
	const newest = folders
		.map((folder) => folder.newest)
		.filter((stamp) => stamp !== null)
		.sort((a, b) => a.localeCompare(b))
		.at(-1);
	return newest ? `Last backup: ${formatStamp(newest)}` : 'No backup yet.';
}

/** The help of Home's row "Backups need a look", or null when the backups are fine. */
export function backupWarning(folders: readonly FolderStatus[], now: Date): string | null {
	if (folders.length === 0) {
		return 'No backup folder is chosen. Choose an external drive and an iCloud Drive folder.';
	}
	const failed = folders.find((folder) => folder.found && folder.failed);
	if (failed) return `The last backup to “${failed.name}” failed. Close the app to try again.`;
	const old = folders.find((folder) => folder.newest === null || isOld(folder.newest, now));
	if (old) {
		return `“${old.name}” has no copy from the last ${OLD_AFTER_DAYS} days. Plug in the drive, then close the app.`;
	}
	return null;
}

/** The state line of a folder in Settings. */
export function folderLine(folder: FolderStatus): string {
	if (!folder.found) return 'This folder cannot be found. Is the drive plugged in?';
	if (folder.newest) return `Last copy: ${formatStamp(folder.newest)}`;
	return 'No copy yet. One is made when you close the app.';
}

/** The message when a restore is refused. */
export function restoreMessage(error: unknown): string {
	const kind = (error as Partial<RestoreError> | null)?.kind;
	switch (kind) {
		case 'not_backup':
			return 'This file is not a backup of Friendly Ledger, or it is damaged. Nothing was changed.';
		case 'newer':
			return 'This backup is from a newer version of Friendly Ledger. Update the app first. Nothing was changed.';
		case 'keep_current':
			return 'Your current records could not be kept as a backup, so nothing was restored.';
		case 'other':
		case undefined:
			return 'The backup could not be restored. Close the app and open it again.';
	}
}
