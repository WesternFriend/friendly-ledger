// The Import contacts screen's state and actions (docs/screens/contact-import.md, D83). The
// page in src/routes/donors/contacts/ shows this state. Reading the file and the backup go
// through functions the page passes in, so this module needs no Tauri.
import { prepareContacts, saveContacts } from '#lib/db/contacts.ts';
import type { Sql } from '#lib/db/sql.ts';
import {
	applyAnswers,
	contactRows,
	isMatched,
	matchColumns,
	type ColumnMatch,
	type ContactAnswer,
	type ContactPlan
} from '#lib/domain/contact-import.ts';
import { readTableFile, type FileTable } from '#lib/domain/table-file.ts';

export type ContactStep =
	| { name: 'choose' }
	| { name: 'unreadable-letters' }
	| { name: 'columns'; fileName: string; table: FileTable }
	| { name: 'preview'; fileName: string; table: FileTable; plan: ContactPlan }
	| { name: 'done'; added: number; updated: number };

export class ContactsScreen {
	step = $state.raw<ContactStep>({ name: 'choose' });
	/** The editor's choice on the columns step. Kept when she comes back from the preview. */
	match = $state<ColumnMatch>(matchColumns({ columns: [], rows: [] }));
	busy = $state(false);
	error = $state('');

	/** One answer for each question of the preview, in the same order. null: not decided. */
	answers = $state<ContactAnswer[]>([]);

	/** The subscriber number and the name have a column. */
	matched = $derived(isMatched(this.match));
	/** What "Save contacts" would save now. */
	result = $derived(
		this.step.name === 'preview'
			? applyAnswers(this.step.plan, this.answers)
			: { added: [], updates: [] }
	);

	constructor(private readonly sql: Sql) {}

	/** Reads the chosen file with `read` and shows its columns. Saves nothing. */
	async chooseFile(fileName: string, read: () => Promise<Uint8Array>): Promise<void> {
		this.busy = true;
		this.error = '';
		// An earlier preview is gone, so a file that cannot be read never saves the one before it.
		this.step = { name: 'choose' };
		try {
			const file = readTableFile(await read());
			if (file.ok) {
				this.match = matchColumns(file.table);
				this.step = { name: 'columns', fileName, table: file.table };
			} else this.step = { name: 'unreadable-letters' };
		} catch {
			this.error = 'The file could not be read. Nothing was saved.';
		} finally {
			this.busy = false;
		}
	}

	/** Shows what an import with the chosen columns would change. Saves nothing. */
	async preview(): Promise<void> {
		if (this.step.name !== 'columns' || !this.matched) return;
		const { fileName, table } = this.step;
		this.busy = true;
		this.error = '';
		try {
			const plan = await prepareContacts(this.sql, contactRows(table, this.match));
			this.answers = plan.questions.map(() => null);
			this.step = { name: 'preview', fileName, table, plan };
		} catch {
			this.error = 'The donors could not be loaded. Nothing was saved.';
		} finally {
			this.busy = false;
		}
	}

	changeColumns(): void {
		if (this.step.name !== 'preview') return;
		const { fileName, table } = this.step;
		this.error = '';
		this.step = { name: 'columns', fileName, table };
	}

	/** True when another question already has this donor as its answer. */
	isTaken(donorId: number, question: number): boolean {
		return this.answers.some((answer, index) => answer === donorId && index !== question);
	}

	/** Saves the previewed contacts. `backUp` copies the records first (D74). */
	async runImport(backUp: () => Promise<void>): Promise<void> {
		if (this.step.name !== 'preview') return;
		const { result } = this;
		this.busy = true;
		this.error = '';
		try {
			// A failed copy does not stop the import, as on Import: Home shows it.
			await backUp().catch(() => null);
			await saveContacts(this.sql, result);
			this.step = { name: 'done', added: result.added.length, updated: result.updates.length };
		} catch {
			this.error = 'The contacts could not be saved. Nothing was changed.';
		} finally {
			this.busy = false;
		}
	}
}
