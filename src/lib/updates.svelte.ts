// In-app updates (decision D77, docs/screens/update.md). The updater plugin makes the request
// and checks the signature in Rust, so this side uses no network itself. Nothing is installed
// until the editor presses "Install and restart".

import { relaunch } from '@tauri-apps/plugin-process';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { downloadingLine, failedLine, readyLine } from '#lib/domain/updates.ts';

type Phase = 'ready' | 'downloading' | 'failed';

const current = $state<{ found: Update | null; phase: Phase; line: string }>({
	found: null,
	phase: 'ready',
	line: ''
});

/** The update waiting for the editor's answer, for the message at the top of the window. */
export const update = {
	get found(): Update | null {
		return current.found;
	},
	get phase(): Phase {
		return current.phase;
	},
	/** What the message says now: ready, downloading or failed. */
	get line(): string {
		return current.line;
	}
};

/** Asks for the newest version. True when one is ready; it is then shown at the top of the
 * window. Throws when the check fails. */
export async function checkForUpdate(): Promise<boolean> {
	const found = await check();
	if (!found) return false;
	current.found = found;
	current.phase = 'ready';
	current.line = readyLine(found.version, found.currentVersion);
	return true;
}

/** The check when the app starts. A failure, such as no internet, shows nothing. */
export async function checkAtStart(): Promise<void> {
	try {
		await checkForUpdate();
	} catch {
		// Said nothing on purpose: the editor did not ask (docs/screens/update.md).
	}
}

/** Downloads, checks the signature, installs and opens the new version. */
export async function installAndRestart(): Promise<void> {
	const found = current.found;
	if (!found) return;
	current.phase = 'downloading';
	current.line = downloadingLine(0, undefined);
	let downloaded = 0;
	let total: number | undefined;
	try {
		await found.downloadAndInstall((event) => {
			if (event.event === 'Started') total = event.data.contentLength;
			if (event.event === 'Progress') downloaded += event.data.chunkLength;
			current.line = downloadingLine(downloaded, total);
		});
	} catch {
		current.phase = 'failed';
		current.line = failedLine(found.currentVersion);
		return;
	}
	await relaunch();
}

/** "Not now": closes the message. The app asks again at the next start. */
export function notNow(): void {
	current.found = null;
}
