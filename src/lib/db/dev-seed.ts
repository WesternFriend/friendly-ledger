import fakeStatement from '../../../tests/fixtures/paypal-statement.csv?raw';
import { prepareImport, saveImport } from './import.ts';
import type { Sql } from './sql.ts';

/**
 * Fills a new development database with the fake PayPal statement from the tests, through the
 * same import the editor uses, so every screen has something to show (D75). Debug builds only:
 * `client.ts` loads this file only when `import.meta.env.DEV` is true, so a release build
 * never holds it. The data is invented (tests/fixtures/README.md).
 */
export async function seedDevDatabase(sql: Sql): Promise<void> {
	const prepared = await prepareImport(sql, fakeStatement);
	if (!prepared.ok) throw new Error('The fake statement could not be read.');
	await saveImport(sql, 'paypal-statement.csv (fake data)', prepared.plan);
}
