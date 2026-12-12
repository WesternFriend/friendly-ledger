import { invoke } from '@tauri-apps/api/core';
import Database from '@tauri-apps/plugin-sql';
import type { Sql } from './sql.ts';

let db: Promise<Database> | null = null;

// The Rust side decides the database file (src-tauri/src/lib.rs): debug builds use their own
// file. Asking for it here keeps the name in step with the one the migrations are applied to.
// `Database.load` only opens the file. `migrate_database` then copies it to `backups/` and
// applies the pending migrations (decision D64). If the copy fails, nothing is migrated and
// this fails with `{ kind, detail }`, which `openProblem()` turns into a message.
// A debug build fills a new database with fake data (`dev-seed.ts`, D75).
async function open(): Promise<Database> {
	const url = await invoke<string>('database_url');
	const db = await Database.load(url);
	const created = await invoke<boolean>('migrate_database');
	if (import.meta.env.DEV && created) {
		const { seedDevDatabase } = await import('./dev-seed.ts');
		await seedDevDatabase(openedSql(db));
	}
	return db;
}

// `appSql` waits for `getDb()`, which is still opening here, so the seed gets its own.
function openedSql(db: Database): Sql {
	return {
		select: (sql, params = []) => db.select(sql, params),
		transaction: (statements) => invoke('run_transaction', { statements })
	};
}

export function getDb(): Promise<Database> {
	db ??= open().catch((error: unknown) => {
		db = null;
		throw error;
	});
	return db;
}
