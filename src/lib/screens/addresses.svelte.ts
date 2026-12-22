// The Import addresses screen's state and actions (docs/screens/address-import.md, D83). The
// page in src/routes/donors/addresses/ shows this state. Reading the file and the backup go
// through functions the page passes in, so this module needs no Tauri.
import { prepareAddresses, saveAddresses } from '#lib/db/addresses.ts';
import type { Sql } from '#lib/db/sql.ts';
import type { AddressPlan } from '#lib/domain/address-csv.ts';

export type AddressStep =
	| { name: 'choose' }
	| { name: 'missing-columns'; columns: string[] }
	| { name: 'unreadable-letters' }
	| { name: 'preview'; fileName: string; plan: AddressPlan }
	| { name: 'done'; count: number };

export class AddressesScreen {
	step = $state.raw<AddressStep>({ name: 'choose' });
	busy = $state(false);
	error = $state('');

	constructor(private readonly sql: Sql) {}

	/** Reads the chosen file with `read` and shows what an import would change. Saves nothing. */
	async chooseFile(fileName: string, read: () => Promise<string>): Promise<void> {
		this.busy = true;
		this.error = '';
		try {
			const prepared = await prepareAddresses(this.sql, await read());
			if (prepared.ok) this.step = { name: 'preview', fileName, plan: prepared.plan };
			else if (prepared.reason === 'missing_columns') {
				this.step = { name: 'missing-columns', columns: prepared.columns };
			} else this.step = { name: 'unreadable-letters' };
		} catch {
			this.error = 'The file could not be read. Nothing was saved.';
		} finally {
			this.busy = false;
		}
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
