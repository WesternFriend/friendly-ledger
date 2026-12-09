// Test helper: the Sql interface on top of Node's built-in SQLite, with the real migration
// files applied. Not used by the app.

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Param, Sql, Statement } from './sql.ts';

const MIGRATIONS_DIR = path.resolve(import.meta.dirname, '../../../src-tauri/migrations');

export interface TestSql extends Sql {
	/** Runs one statement right away. For setting up a test. */
	run(sql: string, params?: Param[]): void;
	all<T>(sql: string, params?: Param[]): T[];
}

export function createTestSql(): TestSql {
	const db = new DatabaseSync(':memory:');
	db.exec('PRAGMA foreign_keys = ON');
	const files = readdirSync(MIGRATIONS_DIR)
		.filter((name) => name.endsWith('.sql'))
		.sort((a, b) => a.localeCompare(b));
	for (const name of files) db.exec(readFileSync(path.join(MIGRATIONS_DIR, name), 'utf8'));

	const all = <T>(sql: string, params: Param[] = []): T[] => db.prepare(sql).all(...params) as T[];
	return {
		all,
		run(sql: string, params: Param[] = []): void {
			db.prepare(sql).run(...params);
		},
		select<T>(sql: string, params: Param[] = []): Promise<T[]> {
			return Promise.resolve(all<T>(sql, params));
		},
		transaction(statements: Statement[]): Promise<void> {
			db.exec('BEGIN');
			try {
				for (const { sql, params = [] } of statements) db.prepare(sql).run(...params);
				db.exec('COMMIT');
			} catch (error) {
				db.exec('ROLLBACK');
				return Promise.reject(error instanceof Error ? error : new Error(String(error)));
			}
			return Promise.resolve();
		}
	};
}
