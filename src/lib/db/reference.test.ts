// The Settings and Price list queries against the seeded database (docs/SPEC.md section 10).

import { beforeEach, describe, expect, it } from 'vitest';
import { loadPriceList, loadSettingsView, savePlanShortName } from './reference.ts';
import { createTestSql, type TestSql } from './test-sql.ts';

let sql: TestSql;

beforeEach(() => {
	sql = createTestSql();
});

describe('loadSettingsView', () => {
	it('shows the seeded organization, accounts and PayPal types', async () => {
		const view = await loadSettingsView(sql);
		expect(view.values).toMatchObject({
			org_legal_name: 'Friends Bulletin Corporation',
			org_publication_name: 'Western Friend',
			org_ein: '93-1156843',
			time_zone: 'America/Los_Angeles',
			letter_signer_name: 'Caitlin Churchill'
		});
		expect(view.organizationKeywords).toContain('Meeting');
		expect(view.accounts.find((account) => account.code === '420.2')).toMatchObject({
			name: 'Contributions- Quaker Meetings',
			letterRole: 'contribution_org'
		});
		expect(view.classes.map((entry) => entry.code)).toEqual(['magazine', 'web', 'books']);
		expect(view.paypalTypes).toContainEqual({
			description: 'Subscription Payment',
			role: 'income',
			confirmed: true
		});
		expect(view.planCounts).toEqual({ subscription: 12, recurringDonation: 1, oneTime: 1 });
		expect(view.subscriptionLinks).toEqual([]);
	});

	it('lists a linked subscription with its plan', async () => {
		sql.run("INSERT INTO donors (id, display_name) VALUES (1, 'Pat Example')");
		sql.run(
			"INSERT INTO subscriptions (subscription_id, plan_id, donor_id) VALUES ('I-FAKESUB00001', 4, 1)"
		);
		expect((await loadSettingsView(sql)).subscriptionLinks).toEqual([
			{
				subscriptionId: 'I-FAKESUB00001',
				donorName: 'Pat Example',
				planName: 'Patron Subscription - Print'
			}
		]);
	});
});

describe('loadPriceList', () => {
	it('shows the 2026 prices of SPEC 3.3 and the group rates of 3.4', async () => {
		const list = await loadPriceList(sql, 2026);
		expect(list.prices).toHaveLength(14);
		expect(list.prices.find((row) => row.planName === 'Patron Subscription - Print')).toMatchObject(
			{
				planName: 'Patron Subscription - Print',
				kind: 'subscription',
				priceCents: 9000,
				valueCents: 4500,
				valueAccount: '400',
				contributionAccount: '420'
			}
		);
		expect(
			list.prices.find((row) => row.planName === 'One year of magazine')?.priceCents
		).toBeNull();
		expect(list.groupRates).toEqual([
			{ tierMin: 1, tierMax: 4, printCents: 4500, pdfCents: 3900, bothCents: 5700 },
			{ tierMin: 5, tierMax: 15, printCents: 3700, pdfCents: 3100, bothCents: 5200 },
			{ tierMin: 16, tierMax: null, printCents: 3200, pdfCents: 2600, bothCents: 4600 }
		]);
	});

	it('has no prices for a year before the list starts', async () => {
		const list = await loadPriceList(sql, 2025);
		expect(list.prices.every((row) => row.priceCents === null)).toBe(true);
		expect(list.groupRates).toEqual([]);
	});
});

describe('savePlanShortName', () => {
	it('seeds a short name for every plan, in plain words', async () => {
		const list = await loadPriceList(sql, 2026);
		const patron = list.prices.find((row) => row.planName === 'Patron Subscription - Print');
		expect(patron?.shortName).toBe('Patron subscription, print');
		expect(list.prices.every((row) => row.shortName.trim() !== '')).toBe(true);
	});

	it('changes the name on screen and keeps the PayPal name', async () => {
		const before = await loadPriceList(sql, 2026);
		const plan = before.prices.find((row) => row.planName === 'Patron Subscription - Print');
		await savePlanShortName(sql, plan?.planId ?? 0, '  Patron, print  ');
		const after = await loadPriceList(sql, 2026);
		expect(after.prices.find((row) => row.planId === plan?.planId)).toMatchObject({
			planName: 'Patron Subscription - Print',
			shortName: 'Patron, print'
		});
	});

	it('refuses an empty name', async () => {
		await expect(savePlanShortName(sql, 1, '  ')).rejects.toThrow('cannot be empty');
	});
});
