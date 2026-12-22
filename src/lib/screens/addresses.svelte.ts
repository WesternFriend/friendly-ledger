// The Import addresses screen's state and actions (docs/screens/address-import.md, D83). The
// page in src/routes/donors/addresses/ shows this state. Reading the file and the backup go
// through functions the page passes in, so this module needs no Tauri.
import { prepareAddresses, saveAddresses } from '#lib/db/addresses.ts';
import type { Sql } from '#lib/db/sql.ts';
import {
	addressRows,
	isMatched,
	matchColumns,
	readAddressFile,
	type AddressPlan,
	type AddressTable,
	type ColumnMatch
} from '#lib/domain/address-import.ts';

export type AddressStep =
	| { name: 'choose' }
	| { name: 'unreadable-letters' }
	| { name: 'columns'; fileName: string; table: AddressTable }
	| { name: 'preview'; fileName: string; table: AddressTable; plan: AddressPlan }
	| { name: 'done'; count: number };

export class AddressesScreen {
	step = $state.raw<AddressStep>({ name: 'choose' });
	/** The editor's choice on the columns step. Kept when she comes back from the preview. */
	match = $state<ColumnMatch>(matchColumns({ columns: [], rows: [] }));
	busy = $state(false);
	error = $state('');

	/** The subscriber number and the street have a column. */
	matched = $derived(isMatched(this.match));

	constructor(private readonly sql: Sql) {}

	/** Reads the chosen file with `read` and shows its columns. Saves nothing. */
	async chooseFile(fileName: string, read: () => Promise<Uint8Array>): Promise<void> {
		this.busy = true;
		this.error = '';
		// An earlier preview is gone, so a file that cannot be read never saves the one before it.
		this.step = { name: 'choose' };
		try {
			const file = readAddressFile(await read());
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
			const plan = await prepareAddresses(this.sql, addressRows(table, this.match));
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

	/** Saves the previewed addresses. `backUp` copies the records first (D74). */
	async runImport(backUp: () => Promise<void>): Promise<void> {
		if (this.step.name !== 'preview') return;
		const { plan } = this.step;
		this.busy = true;
		this.error = '';
		try {
			// A failed copy does not stop the import, as on Import: Home shows it.
			await backUp().catch(() => null);
			await saveAddresses(this.sql, plan);
			this.step = { name: 'done', count: plan.changes.length };
		} catch {
			this.error = 'The addresses could not be saved. Nothing was changed.';
		} finally {
			this.busy = false;
		}
	}
}
