// The texts of in-app updates (docs/screens/update.md, decision D77).

export function readyLine(version: string, current: string): string {
	return `Version ${version} is ready. You have ${current}.`;
}

/** "Downloading the update… 45%", without the percent while the size is unknown. */
export function downloadingLine(downloaded: number, total: number | undefined): string {
	const line = 'Downloading the update…';
	if (!total) return line;
	const percent = Math.min(100, Math.floor((downloaded / total) * 100));
	return `${line} ${percent}%`;
}

export function failedLine(current: string): string {
	return `The update could not be installed. You still have version ${current}. Try again later.`;
}

export const newestLine = 'You have the newest version.';
export const checkFailedLine =
	'The app could not check for updates. Check your internet connection and try again.';
