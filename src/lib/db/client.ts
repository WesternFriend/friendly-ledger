import { invoke } from '@tauri-apps/api/core';
import Database from '@tauri-apps/plugin-sql';

let db: Promise<Database> | null = null;

// The Rust side decides the database file (src-tauri/src/lib.rs): debug builds use their own
// file. Asking for it here keeps the name in step with the one the migrations are registered for.
async function open(): Promise<Database> {
	const url = await invoke<string>('database_url');
	return Database.load(url);
}

export function getDb(): Promise<Database> {
	db ??= open().catch((error: unknown) => {
		db = null;
		throw error;
	});
	return db;
}
