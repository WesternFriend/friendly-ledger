// Importing contacts from the editor's spreadsheet (docs/screens/contact-import.md, D85, D87).

import {
	planContacts,
	type Address,
	type ContactPlan,
	type ContactRow,
	type KnownContact
} from '../domain/contact-import.ts';
import type { Param, Sql, Statement } from './sql.ts';

async function loadContacts(sql: Sql): Promise<KnownContact[]> {
	const [donors, emails] = await Promise.all([
		sql.select<{ id: number; name: string; number: string } & Address>(
			`SELECT id, display_name AS name, COALESCE(subscriber_number, '') AS number,
			        COALESCE(address_line1, '') AS line1, COALESCE(address_line2, '') AS line2,
			        COALESCE(city, '') AS city, COALESCE(state, '') AS state,
			        COALESCE(postal_code, '') AS postalCode, COALESCE(country, '') AS country
			 FROM donors WHERE merged_into_id IS NULL ORDER BY display_name COLLATE NOCASE, id`
		),
		sql.select<{ donor_id: number; email: string }>(
			'SELECT donor_id, email FROM donor_emails ORDER BY id'
		)
	]);
	const contacts = donors.map(({ id, name, number, ...address }): KnownContact => ({
		id,
		name,
		subscriberNumber: number,
		emails: [],
		address
	}));
	const byId = new Map(contacts.map((contact) => [contact.id, contact]));
	for (const { donor_id, email } of emails) byId.get(donor_id)?.emails.push(email);
	return contacts;
}

/** What an import of these rows would add and change. Saves nothing. */
export async function prepareContacts(sql: Sql, rows: ContactRow[]): Promise<ContactPlan> {
	return planContacts(rows, await loadContacts(sql));
}

function addressParams(address: Address): Param[] {
	const { line1, line2, city, state, postalCode, country } = address;
	return [line1, line2, city, state, postalCode, country].map((value) => value || null);
}

const addEmail = (donorId: number, email: string): Statement => ({
	sql: 'INSERT INTO donor_emails (donor_id, email) VALUES (?, ?)',
	params: [donorId, email]
});

/**
 * Saves the new contacts and the changes, all or none. An address is replaced whole, so no line
 * of the old one is left. A name in the app never changes, and a sent letter keeps its stored
 * copy (D76).
 */
export async function saveContacts(
	sql: Sql,
	{ added, updates }: Pick<ContactPlan, 'added' | 'updates'>
): Promise<void> {
	const [last] = await sql.select<{ id: number }>('SELECT COALESCE(MAX(id), 0) AS id FROM donors');
	const firstId = (last?.id ?? 0) + 1;
	await sql.transaction([
		...added.flatMap((row, index): Statement[] => [
			{
				sql: `INSERT INTO donors (id, display_name, subscriber_number, address_line1,
				        address_line2, city, state, postal_code, country)
				      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				params: [
					firstId + index,
					row.name,
					row.subscriberNumber || null,
					...addressParams(row.address)
				]
			},
			...row.emails.map((email) => addEmail(firstId + index, email))
		]),
		...updates.flatMap(({ donor, subscriberNumber, emails, address }): Statement[] => [
			{
				sql: `UPDATE donors SET subscriber_number = COALESCE(?, subscriber_number),
				        updated_at = datetime('now') WHERE id = ?`,
				params: [subscriberNumber, donor.id]
			},
			...(address
				? [
						{
							sql: `UPDATE donors SET address_line1 = ?, address_line2 = ?, city = ?, state = ?,
							        postal_code = ?, country = ? WHERE id = ?`,
							params: [...addressParams(address), donor.id]
						}
					]
				: []),
			...emails.map((email) => addEmail(donor.id, email))
		])
	]);
}
