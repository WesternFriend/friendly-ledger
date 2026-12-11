// Saves an export where the editor chooses: the Rust command `save_export` shows the Mac's
// save dialog and writes the file (decision D67). Nothing is sent over the network.

import { invoke } from '@tauri-apps/api/core';

/** The saved file's name, or null when the editor cancelled the dialog. */
export async function saveExport(fileName: string, bytes: Uint8Array): Promise<string | null> {
	return invoke<string | null>('save_export', { fileName, bytes: Array.from(bytes) });
}
