// Importing addresses by subscriber number (docs/screens/address-import.md, D85).

import {
	parseAddresses,
	planAddresses,
	type AddressFile,
	type AddressPlan
} from '../domain/address-csv.ts';
import type { Sql } from './sql.ts';

export type PreparedAddresses =
	Extract<AddressFile, { ok: false }> | { ok: true; plan: AddressPlan };

/** What an import of this file would change. Saves nothing. */
export async function prepareAddresses(sql: Sql, text: string): Promise<PreparedAddresses> {
	const file = parseAddresses(text);
	if (!file.ok) return file;
	const donors = await sql.select<{
		id: number;
		name: string;
		number: string;
		line1: string;
		line2: string;
		city: string;
		state: string;
		postalCode: string;
		country: string;
	}>(
		`SELECT id, display_name AS name, subscriber_number AS number,
		        COALESCE(address_line1, '') AS line1, COALESCE(address_line2, '') AS line2,
		        COALESCE(city, '') AS city, COALESCE(state, '') AS state,
		        COALESCE(postal_code, '') AS postalCode, COALESCE(country, '') AS country
		 FROM donors WHERE subscriber_number IS NOT NULL AND merged_into_id IS NULL
		 ORDER BY display_name COLLATE NOCASE, id`
	);
	return {
		ok: true,
		plan: planAddresses(
			file.rows,
			donors.map(({ id, name, number, ...address }) => ({
				id,
				name,
				subscriberNumber: number,
				address
			}))
		)
	};
}

/**
 * Saves the addresses of the plan, all or none. The whole address is replaced, so no line of
 * the old one is left. A sent letter is not touched: it keeps its stored copy (D76).
 */
export async function saveAddresses(sql: Sql, plan: AddressPlan): Promise<void> {
	await sql.transaction(
		plan.changes.map(({ donorId, after }) => ({
			sql: `UPDATE donors SET address_line1 = ?, address_line2 = ?, city = ?, state = ?,
			        postal_code = ?, country = ?, updated_at = datetime('now') WHERE id = ?`,
			params: [
				after.line1,
				after.line2 || null,
				after.city || null,
				after.state || null,
				after.postalCode || null,
				after.country || null,
				donorId
			]
		}))
	);
}
