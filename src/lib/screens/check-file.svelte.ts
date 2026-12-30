// "Import checks" on Record checks: reads a file and matches its columns (docs/screens/checks.md,
// D90). It saves nothing: the checks become rows of the open deposit, as if she typed them.
import {
	hasCheckColumns,
	importedChecks,
	matchCheckColumns,
	type CheckColumns,
	type ImportedCheck
} from '#lib/domain/check-import.ts';
import { readTableFile, type FileTable } from '#lib/domain/table-file.ts';

export class CheckFile {
	/** The file whose columns are being matched, or null. */
	open = $state.raw<{ name: string; table: FileTable } | null>(null);
	match = $state<CheckColumns>(matchCheckColumns({ columns: [], rows: [] }));
	error = $state('');
	/** What the last import did. */
	added = $state('');

	/** The needed columns are chosen. */
	matched = $derived(hasCheckColumns(this.match));
	checks = $derived(this.open ? importedChecks(this.open.table, this.match) : []);

	/** Counts the chosen files, so a slow read of an earlier one is ignored. */
	private latest = 0;

	constructor(private readonly addChecks: (checks: ImportedCheck[]) => void) {}

	/** Reads the chosen file with `read`. True when its columns can be matched. */
	async choose(name: string, read: () => Promise<Uint8Array>): Promise<boolean> {
		this.latest += 1;
		const current = this.latest;
		this.open = null;
		this.error = '';
		this.added = '';
		try {
			const bytes = await read();
			if (current !== this.latest) return false;
			const file = readTableFile(bytes);
			if (file.ok) {
				this.match = matchCheckColumns(file.table);
				this.open = { name, table: file.table };
				return true;
			}
			this.error =
				'Some letters in this file cannot be read, such as é or ñ. No checks were added. Save the spreadsheet as an Excel (.xlsx) file and choose the new file.';
		} catch {
			if (current === this.latest) this.error = 'The file could not be read. No checks were added.';
		}
		return false;
	}

	/** Adds the checks to the deposit. */
	add(): void {
		if (!this.open || !this.matched || this.checks.length === 0) return;
		const { checks } = this;
		this.addChecks(checks);
		const count = checks.length === 1 ? '1 check' : `${checks.length} checks`;
		this.added = `${count} added from ${this.open.name}. Not saved yet. Look at each row and choose what the check was for.`;
		this.open = null;
	}
}
