/**
 * What the editor reads when the database cannot be opened (docs/screens/database-problem.md).
 * The Rust command `migrate_database` fails with `{ kind, detail }` (src-tauri/src/migrate.rs).
 * The detail is for the developer, so it is kept apart from the sentences.
 */
export interface OpenProblem {
	heading: string;
	lines: string[];
	detail: string;
}

const COPIES_GO =
	'Before an update, the app copies your records to the "backups" folder next to the database.';

export function openProblem(error: unknown): OpenProblem {
	const kind = isObject(error) && typeof error.kind === 'string' ? error.kind : null;
	const detail = isObject(error) && typeof error.detail === 'string' ? error.detail : String(error);
	if (kind === 'backup') {
		return {
			heading: 'The app could not copy your records',
			lines: [
				'This version of the app updates how your records are stored. It makes a copy of them first, and the copy could not be made.',
				'Nothing was updated. Your records are as you left them.',
				'Check that the Mac has free disk space. Then quit the app and open it again. If this message comes back, contact the developer.'
			],
			detail
		};
	}
	if (kind === 'migration') {
		return {
			heading: 'The app could not update your records',
			lines: [
				'This version of the app updates how your records are stored, and the update did not finish.',
				COPIES_GO,
				'Do not use the app until this is fixed. Contact the developer.'
			],
			detail
		};
	}
	return {
		heading: 'The app could not open your records',
		lines: ['Quit the app and open it again. If this message comes back, contact the developer.'],
		detail
	};
}

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}
