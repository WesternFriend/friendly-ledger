import { invoke } from '@tauri-apps/api/core';
import { getDb } from './client.ts';

export type Param = string | number | null;

export interface Statement {
	sql: string;
	params?: Param[];
}

/**
 * The two things the app does with the database. The functions in this folder take a Sql, so
 * the tests can run them against a real SQLite database without starting the desktop app.
 * Statements use "?" for values.
 */
export interface Sql {
	select<T>(sql: string, params?: Param[]): Promise<T[]>;
	/** Runs every statement, or none of them. */
	transaction(statements: Statement[]): Promise<void>;
}

export const appSql: Sql = {
	async select<T>(sql: string, params: Param[] = []): Promise<T[]> {
		const db = await getDb();
		return db.select<T[]>(sql, params);
	},
	async transaction(statements: Statement[]): Promise<void> {
		// Opening the database first makes sure the migrations have run.
		await getDb();
		await invoke('run_transaction', { statements });
	}
};

/** "?, ?, ?" for a list of values. */
export function placeholders(count: number): string {
	return Array.from({ length: count }, () => '?').join(', ');
}
