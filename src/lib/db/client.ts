import { invoke } from '@tauri-apps/api/core';
import Database from '@tauri-apps/plugin-sql';

let db: Promise<Database> | null = null;

// The Rust side decides the database file (src-tauri/src/lib.rs): debug builds use their own
// file. Asking for it here keeps the name in step with the one the migrations are applied to.
// `Database.load` only opens the file. `migrate_database` then copies it to `backups/` and
// applies the pending migrations (decision D61). If the copy fails, nothing is migrated and
// this fails with `{ kind, detail }`, which `openProblem()` turns into a message.
async function open(): Promise<Database> {
	const url = await invoke<string>('database_url');
	const db = await Database.load(url);
	await invoke('migrate_database');
	return db;
}

export function getDb(): Promise<Database> {
	db ??= open().catch((error: unknown) => {
		db = null;
		throw error;
	});
	return db;
}
