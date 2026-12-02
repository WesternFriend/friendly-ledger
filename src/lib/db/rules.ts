// Loads the data the suggestion rules work from: the price list, the accounts and the
// organization keywords. All of it is editable, so it is read each time it is needed.

import type { DescriptionRole } from '#lib/domain/paypal-csv.ts';
import type { PlanPrice, SuggestionRules } from '#lib/domain/suggestions.ts';
import type { Sql } from './sql.ts';

interface PriceRow {
	plan_id: number;
	name: string;
	short_name: string;
	kind: PlanPrice['kind'];
	valid_from: string;
	valid_to: string | null;
	price_cents: number;
	value_cents: number;
	value_account: string | null;
	contribution_account: string | null;
}

function parseKeywords(json: string | undefined): string[] {
	if (json === undefined) return [];
	const parsed: unknown = JSON.parse(json);
	return Array.isArray(parsed)
		? parsed.filter((item): item is string => typeof item === 'string')
		: [];
}

export async function loadRules(sql: Sql): Promise<SuggestionRules> {
	const [prices, accounts, settings] = await Promise.all([
		sql.select<PriceRow>(
			`SELECT plan_prices.plan_id, plans.name, plans.short_name, plans.kind, plan_prices.valid_from,
			        plan_prices.valid_to, plan_prices.price_cents, plan_prices.value_cents,
			        plan_prices.value_account, plan_prices.contribution_account
			 FROM plan_prices JOIN plans ON plans.id = plan_prices.plan_id
			 WHERE plans.active = 1
			 ORDER BY plans.id, plan_prices.valid_from`
		),
		sql.select<{ code: string; default_class: string | null }>(
			'SELECT code, default_class FROM accounts'
		),
		sql.select<{ key: string; value: string }>(
			`SELECT key, value FROM settings
			 WHERE key IN ('organization_keywords', 'contribution_account', 'organization_account')`
		)
	]);
	const setting = new Map(settings.map((row) => [row.key, row.value]));
	return {
		planPrices: prices.map((row) => ({
			planId: row.plan_id,
			planName: row.name,
			shortName: row.short_name,
			kind: row.kind,
			validFrom: row.valid_from,
			validTo: row.valid_to,
			priceCents: row.price_cents,
			valueCents: row.value_cents,
			valueAccount: row.value_account,
			contributionAccount: row.contribution_account
		})),
		accountClasses: new Map(accounts.map((row) => [row.code, row.default_class])),
		contributionAccount: setting.get('contribution_account') ?? '420',
		organizationAccount: setting.get('organization_account') ?? '420.2',
		organizationKeywords: parseKeywords(setting.get('organization_keywords'))
	};
}

export async function loadDescriptionRoles(sql: Sql): Promise<[string, DescriptionRole][]> {
	const rows = await sql.select<{ description: string; role: DescriptionRole }>(
		'SELECT description, role FROM paypal_descriptions'
	);
	return rows.map((row) => [row.description, row.role]);
}
