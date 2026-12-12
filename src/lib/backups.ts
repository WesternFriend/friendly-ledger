// The backup commands of the Rust side (src-tauri/src/backup.rs, decision D74). Rust shows the
// folder and file dialogs, so this side never names a path. Nothing uses the network.

import { invoke } from '@tauri-apps/api/core';
import type { FolderStatus } from '#lib/domain/backups.ts';

/** Copies the records to the chosen folders. A failed copy is remembered for Home. */
export async function backUpNow(): Promise<void> {
	await invoke('back_up_now');
}

export async function backupStatus(): Promise<FolderStatus[]> {
	return invoke<FolderStatus[]>('backup_status');
}

/** Shows the folder dialog. False when the editor cancelled. */
export async function chooseBackupFolder(slot: number): Promise<boolean> {
	return invoke<boolean>('choose_backup_folder', { slot });
}

export async function removeBackupFolder(slot: number): Promise<void> {
	await invoke('remove_backup_folder', { slot });
}

/** Shows the file dialog. The time the picked file was saved, or null when cancelled. */
export async function chooseBackup(): Promise<string | null> {
	return invoke<string | null>('choose_backup');
}

/** Restores the picked backup. The database is then closed: load the window again, which
 * opens it as at any start. */
export async function restoreBackup(): Promise<void> {
	await invoke('restore_backup');
}
