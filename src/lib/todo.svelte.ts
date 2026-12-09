import { countTodo } from './db/categorize.ts';
import { appSql } from './db/sql.ts';

const current = $state({ count: 0 });

/** How many payments still wait for the editor. Shown beside "Categorize payments". */
export const todo = {
	get count(): number {
		return current.count;
	}
};

/** Counts again. Call when the app starts and after anything that changes payments. */
export async function refreshTodo(): Promise<void> {
	try {
		current.count = await countTodo(appSql);
	} catch {
		// The count is a hint. The Categorize screen reports a database it cannot read.
	}
}
