// What "Export the year" on the Year-end letters screen reads (docs/screens/letters.md,
// decision D79). The rows are built in src/lib/domain/year-export.ts.

import {
	yearRows,
	type PaymentSource,
	type YearExportPayment,
	type YearLine,
	type YearRow
} from '#lib/domain/year-export.ts';
import type { Sql } from './sql.ts';

/**
 * The rows of the year's export: every confirmed payment whose stored tax year is the year
 * (D16, D29), from every source, whatever its sign or account. Payments that are not
 * categorized yet, or marked as not income, are left out.
 */
export async function loadYearExport(sql: Sql, year: number): Promise<YearRow[]> {
	const [rows, accounts] = await Promise.all([
		sql.select<{
			id: number;
			source: PaymentSource;
			date_local: string;
			time_local: string | null;
			name: string | null;
			fee_cents: number;
			check_number: string | null;
			account_code: string | null;
			class: string | null;
			amount_cents: number | null;
		}>(
			`SELECT payments.id, payments.source, payments.date_local, payments.time_local,
			        payments.fee_cents, payments.check_number,
			        COALESCE(donors.display_name, payments.payer_name_raw) AS name,
			        allocations.account_code, allocations.class, allocations.amount_cents
			 FROM payments
			 LEFT JOIN donors ON donors.id = payments.donor_id
			 LEFT JOIN allocations ON allocations.payment_id = payments.id
			 WHERE payments.tax_year = ? AND payments.status = 'confirmed'
			 ORDER BY payments.id, allocations.sort_order, allocations.id`,
			[year]
		),
		sql.select<{ code: string; name: string }>('SELECT code, name FROM accounts')
	]);
	const payments = new Map<number, YearExportPayment & { lines: YearLine[] }>();
	for (const row of rows) {
		let payment = payments.get(row.id);
		if (!payment) {
			payment = {
				id: row.id,
				source: row.source,
				dateLocal: row.date_local,
				timeLocal: row.time_local ?? '',
				name: row.name ?? '',
				feeCents: row.fee_cents,
				checkNumber: row.check_number ?? '',
				lines: []
			};
			payments.set(row.id, payment);
		}
		if (row.account_code !== null && row.amount_cents !== null) {
			payment.lines.push({
				accountCode: row.account_code,
				class: row.class ?? '',
				amountCents: row.amount_cents
			});
		}
	}
	return yearRows(
		[...payments.values()],
		new Map(accounts.map((account) => [account.code, account.name]))
	);
}
