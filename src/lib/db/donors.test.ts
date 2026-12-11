// Runs the Donors and Donor screen reads and the donor save against a real SQLite database with
// the real migrations. All names, emails and amounts are fake.

import { beforeEach, describe, expect, it } from 'vitest';
import { loadDonor, loadDonorList, saveDonor, searchDonors, type DonorFields } from './donors.ts';
import { loadLetters } from './letters.ts';
import { createTestSql, type TestSql } from './test-sql.ts';

let sql: TestSql;

beforeEach(() => {
	sql = createTestSql();
});

function lastId(): number {
	return sql.all<{ id: number }>('SELECT last_insert_rowid() AS id')[0]?.id ?? 0;
}

function donor(
	name: string,
	options: { emails?: string[]; street?: string; matchOf?: number; mergedInto?: number } = {}
): number {
	sql.run(
		`INSERT INTO donors (display_name, address_line1, possible_match_donor_id, merged_into_id)
		 VALUES (?, ?, ?, ?)`,
		[name, options.street ?? null, options.matchOf ?? null, options.mergedInto ?? null]
	);
	const id = lastId();
	for (const email of options.emails ?? []) {
		sql.run('INSERT INTO donor_emails (donor_id, email) VALUES (?, ?)', [id, email]);
	}
	return id;
}

function pay(input: {
	donorId: number;
	date: string;
	lines: [string, number, string?][];
	taxYear?: number;
	status?: string;
	refundOf?: number;
}): number {
	const gross = input.lines.reduce((sum, [, cents]) => sum + cents, 0);
	sql.run(
		`INSERT INTO payments (source, date_local, time_zone, tax_year, gross_cents, donor_id, status,
		   refund_of_payment_id)
		 VALUES ('paypal', ?, 'America/Los_Angeles', ?, ?, ?, ?, ?)`,
		[
			input.date,
			input.taxYear ?? Number(input.date.slice(0, 4)),
			gross,
			input.donorId,
			input.status ?? 'confirmed',
			input.refundOf ?? null
		]
	);
	const id = lastId();
	for (const [index, [account, cents, klass]] of input.lines.entries()) {
		sql.run(
			`INSERT INTO allocations (payment_id, account_code, class, amount_cents, source, sort_order)
			 VALUES (?, ?, ?, ?, 'user', ?)`,
			[id, account, klass ?? null, cents, index]
		);
	}
	return id;
}

const FIELDS: DonorFields = {
	name: 'Casey Sample',
	greeting: '',
	addressLine1: '',
	addressLine2: '',
	city: '',
	state: '',
	postalCode: '',
	country: ''
};

describe('loadDonorList', () => {
	it('lists donors by name with the flags and the year total, without merged donors', async () => {
		const casey = donor('Casey Sample', { emails: ['casey@example.com'], street: '1 Fake St' });
		const robin = donor('Robin Placeholder', { emails: ['robin@example.com'] });
		const robin2 = donor('Robin Placeholder', { emails: ['r.p@example.org'], matchOf: robin });
		const old = donor('Casey S.', { mergedInto: casey });
		pay({ donorId: casey, date: '2026-03-03', lines: [['420', 10_000]] });
		pay({ donorId: old, date: '2026-04-04', lines: [['420', 2500]] });
		pay({ donorId: casey, date: '2025-05-05', lines: [['420', 99_900]] });
		pay({ donorId: robin, date: '2026-06-06', lines: [['400', 4500]] });

		const list = await loadDonorList(sql, 2026);
		expect(list).toEqual([
			{
				id: casey,
				name: 'Casey Sample',
				emails: ['casey@example.com'],
				noAddress: false,
				possibleMatch: false,
				totalCents: 12_500
			},
			{
				id: robin,
				name: 'Robin Placeholder',
				emails: ['robin@example.com'],
				noAddress: true,
				possibleMatch: true,
				totalCents: 0
			},
			{
				id: robin2,
				name: 'Robin Placeholder',
				emails: ['r.p@example.org'],
				noAddress: true,
				possibleMatch: true,
				totalCents: 0
			}
		]);
	});

	it('shows the same total as the Year-end letters screen, with a refund (D28)', async () => {
		const casey = donor('Casey Sample');
		const original = pay({ donorId: casey, date: '2026-12-20', lines: [['420', 10_000]] });
		pay({
			donorId: casey,
			date: '2027-01-05',
			taxYear: 2027,
			refundOf: original,
			lines: [['420', -4000]]
		});
		pay({ donorId: casey, date: '2026-07-07', lines: [['420', 5000]], status: 'suggested' });

		const [row] = await loadDonorList(sql, 2026);
		const letters = await loadLetters(sql, 2026);
		expect(row?.totalCents).toBe(6000);
		expect(letters.letters[0]?.totalCents).toBe(row?.totalCents);
	});
});

describe('searchDonors', () => {
	const rows = [
		{ id: 1, name: 'Casey Sample', emails: ['casey@example.com'] },
		{ id: 2, name: 'Robin Placeholder', emails: ['rp@example.org', 'robin.p@example.net'] }
	].map((row) => ({ ...row, noAddress: true, possibleMatch: false, totalCents: 0 }));

	it('matches part of the name, ignoring case and outer spaces', () => {
		expect(searchDonors(rows, '  SAMP ').map((row) => row.id)).toEqual([1]);
	});

	it('matches any of the emails', () => {
		expect(searchDonors(rows, 'example.net').map((row) => row.id)).toEqual([2]);
	});

	it('keeps every donor for an empty search, and none when nothing matches', () => {
		expect(searchDonors(rows, ' ')).toHaveLength(2);
		expect(searchDonors(rows, 'nobody')).toEqual([]);
	});
});

describe('loadDonor', () => {
	it('shows emails, the possible match, the year payments with lines, and the total', async () => {
		const robin = donor('Robin Placeholder', { emails: ['robin@example.com'] });
		const casey = donor('Casey Sample', {
			emails: ['casey@example.com', 'casey@example.org'],
			matchOf: robin
		});
		const old = donor('Casey S.', { mergedInto: casey });
		const first = pay({
			donorId: casey,
			date: '2026-11-14',
			lines: [
				['400', 4500, 'magazine'],
				['420', 4500, 'magazine']
			]
		});
		const second = pay({ donorId: old, date: '2026-02-01', lines: [['420', 2000]] });
		const third = pay({ donorId: casey, date: '2026-03-01', lines: [], status: 'needs_decision' });
		pay({ donorId: casey, date: '2025-03-01', lines: [['420', 1000]] });

		const view = await loadDonor(sql, casey, 2026);
		expect(view?.emails).toEqual(['casey@example.com', 'casey@example.org']);
		expect(view?.possibleMatch).toEqual({ id: robin, name: 'Robin Placeholder' });
		expect(view?.payments).toEqual([
			{
				id: second,
				dateLocal: '2026-02-01',
				grossCents: 2000,
				status: 'confirmed',
				isRefund: false,
				lines: [
					{
						accountCode: '420',
						accountName: 'Contributions- Individuals',
						className: null,
						amountCents: 2000
					}
				]
			},
			{
				id: third,
				dateLocal: '2026-03-01',
				grossCents: 0,
				status: 'needs_decision',
				isRefund: false,
				lines: []
			},
			{
				id: first,
				dateLocal: '2026-11-14',
				grossCents: 9000,
				status: 'confirmed',
				isRefund: false,
				lines: [
					{
						accountCode: '400',
						accountName: 'Subscriptions',
						className: 'Magazine',
						amountCents: 4500
					},
					{
						accountCode: '420',
						accountName: 'Contributions- Individuals',
						className: 'Magazine',
						amountCents: 4500
					}
				]
			}
		]);
		expect(view?.totalCents).toBe(6500);
		expect(view?.getsLetter).toBe(true);

		// The other side of the pair sees it too.
		expect((await loadDonor(sql, robin, 2026))?.possibleMatch).toEqual({
			id: casey,
			name: 'Casey Sample'
		});
	});

	it('is null for an unknown or merged donor', async () => {
		const casey = donor('Casey Sample');
		const old = donor('Casey S.', { mergedInto: casey });
		expect(await loadDonor(sql, 999, 2026)).toBeNull();
		expect(await loadDonor(sql, old, 2026)).toBeNull();
	});

	it('lists stored letters, newest year first', async () => {
		const casey = donor('Casey Sample');
		sql.run(
			`INSERT INTO letters (donor_id, tax_year, version, status, sent_at, method, snapshot)
			 VALUES (?, 2025, 1, 'sent', '2026-01-12', 'paper', 'frozen copy')`,
			[casey]
		);
		sql.run(`INSERT INTO letters (donor_id, tax_year, version) VALUES (?, 2026, 2)`, [casey]);
		const view = await loadDonor(sql, casey, 2026);
		expect(view?.letters).toEqual([
			{ taxYear: 2026, version: 2, status: 'draft', sentAt: null },
			{ taxYear: 2025, version: 1, status: 'sent', sentAt: '2026-01-12' }
		]);
	});
});

describe('saveDonor', () => {
	it('saves trimmed fields and stores empty ones as empty', async () => {
		const casey = donor('Casey Smple', { street: '1 Old Rd' });
		const result = await saveDonor(sql, casey, {
			...FIELDS,
			name: '  Casey Sample ',
			greeting: 'Casey',
			addressLine1: ' 12 Fake Street ',
			city: 'Faketown',
			state: 'CA',
			postalCode: '90000',
			country: '  '
		});
		expect(result).toEqual({ ok: true });
		expect(
			sql.all(
				`SELECT display_name, greeting, address_line1, address_line2, city, state, postal_code,
				        country FROM donors WHERE id = ?`,
				[casey]
			)
		).toEqual([
			{
				display_name: 'Casey Sample',
				greeting: 'Casey',
				address_line1: '12 Fake Street',
				address_line2: null,
				city: 'Faketown',
				state: 'CA',
				postal_code: '90000',
				country: null
			}
		]);
		const [row] = await loadDonorList(sql, 2026);
		expect(row?.noAddress).toBe(false);
	});

	it('refuses an empty name and saves nothing', async () => {
		const casey = donor('Casey Sample');
		expect(await saveDonor(sql, casey, { ...FIELDS, name: '   ', city: 'Faketown' })).toEqual({
			ok: false,
			reason: 'name_missing'
		});
		expect(sql.all('SELECT display_name, city FROM donors WHERE id = ?', [casey])).toEqual([
			{ display_name: 'Casey Sample', city: null }
		]);
	});

	it('leaves the frozen copy of a sent letter unchanged', async () => {
		const casey = donor('Casey Sample');
		sql.run(
			`INSERT INTO letters (donor_id, tax_year, version, status, sent_at, method, snapshot)
			 VALUES (?, 2025, 1, 'sent', '2026-01-12', 'paper', 'Dear Casey Sample, ...')`,
			[casey]
		);
		await saveDonor(sql, casey, { ...FIELDS, name: 'Casey Q. Sample', addressLine1: '1 New Rd' });
		expect(sql.all('SELECT status, snapshot FROM letters WHERE donor_id = ?', [casey])).toEqual([
			{ status: 'sent', snapshot: 'Dear Casey Sample, ...' }
		]);
	});
});
