// The Settings and Price list queries against the seeded database (docs/SPEC.md section 10).

import { beforeEach, describe, expect, it } from 'vitest';
import { loadRules } from './rules.ts';
import {
	loadPriceList,
	loadSettingsView,
	Refused,
	saveAccount,
	saveAccountSetting,
	saveLetterListPayments,
	saveLetterMinimum,
	saveOrganizationKeywords,
	savePlanPrice,
	savePlanShortName,
	saveTextSetting
} from './reference.ts';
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
		expect(patron?.shortName).toBe('Patron print subscription');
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

describe('the organization and the letters', () => {
	it('saves a line of text without the spaces around it', async () => {
		await saveTextSetting(sql, 'letter_signer_name', '  Robin Example ');
		expect((await loadSettingsView(sql)).values.letter_signer_name).toBe('Robin Example');
	});

	it('refuses an empty text and an EIN in another shape', async () => {
		await expect(saveTextSetting(sql, 'org_legal_name', ' ')).rejects.toThrow(
			'The legal name cannot be empty.'
		);
		await expect(saveTextSetting(sql, 'org_ein', '123456789')).rejects.toBeInstanceOf(Refused);
		await saveTextSetting(sql, 'org_ein', '12-3456789');
		expect((await loadSettingsView(sql)).values.org_ein).toBe('12-3456789');
	});

	it('saves the minimum as cents', async () => {
		await saveLetterMinimum(sql, '$250');
		expect((await loadSettingsView(sql)).values.letter_min_contribution_cents).toBe('25000');
		await expect(saveLetterMinimum(sql, 'ten')).rejects.toThrow('must be an amount');
		await expect(saveLetterMinimum(sql, '-5')).rejects.toThrow('cannot be below zero');
	});

	it('saves whether each payment is listed', async () => {
		await saveLetterListPayments(sql, true);
		expect((await loadSettingsView(sql)).values.letter_list_payments).toBe('true');
	});
});

describe('saveOrganizationKeywords', () => {
	it('drops spaces, empty words and repeats, and the rules use the new list', async () => {
		await saveOrganizationKeywords(sql, [' Meeting', 'meeting', '', 'Committee']);
		expect((await loadSettingsView(sql)).organizationKeywords).toEqual(['Meeting', 'Committee']);
		expect((await loadRules(sql)).organizationKeywords).toEqual(['Meeting', 'Committee']);
	});
});

describe('savePlanPrice', () => {
	const patron = async () =>
		(await loadPriceList(sql, 2026)).prices.find(
			(row) => row.planName === 'Patron Subscription - Print'
		);

	it('changes the price and the value, and the rules use them', async () => {
		const plan = await patron();
		await savePlanPrice(sql, plan?.planId ?? 0, 2026, '$96.00', '48');
		expect(await patron()).toMatchObject({ priceCents: 9600, valueCents: 4800 });
		const rules = await loadRules(sql);
		expect(rules.planPrices.find((price) => price.planId === plan?.planId)).toMatchObject({
			priceCents: 9600,
			valueCents: 4800,
			validFrom: '2026-01-01'
		});
	});

	it('gives a plan with a new contribution the account for contributions', async () => {
		const list = await loadPriceList(sql, 2026);
		const basic = list.prices.find((row) => row.planName === 'Basic Subscription - Print');
		await savePlanPrice(sql, basic?.planId ?? 0, 2026, '50', '45');
		const after = (await loadPriceList(sql, 2026)).prices.find(
			(row) => row.planId === basic?.planId
		);
		expect(after).toMatchObject({ priceCents: 5000, valueCents: 4500, contributionAccount: '420' });
	});

	it('moves the value with the price for a plan with no contribution', async () => {
		const list = await loadPriceList(sql, 2026);
		const basic = list.prices.find((row) => row.planName === 'Basic Subscription - Print');
		expect(await savePlanPrice(sql, basic?.planId ?? 0, 2026, '50', null)).toBe(true);
		const after = (await loadPriceList(sql, 2026)).prices.find(
			(row) => row.planId === basic?.planId
		);
		expect(after).toMatchObject({ priceCents: 5000, valueCents: 5000 });
	});

	it('keeps the value of a plan with a contribution when only its price changes', async () => {
		const plan = await patron();
		expect(await savePlanPrice(sql, plan?.planId ?? 0, 2026, '96', null)).toBe(false);
		expect(await patron()).toMatchObject({ priceCents: 9600, valueCents: 4500 });
	});

	it('refuses a value above the price, a price of zero and text', async () => {
		const id = (await patron())?.planId ?? 0;
		await expect(savePlanPrice(sql, id, 2026, '90', '91')).rejects.toThrow(
			'The value cannot be more than the price. Lower the value first.'
		);
		await expect(savePlanPrice(sql, id, 2026, '0', '0')).rejects.toThrow('cannot be zero');
		await expect(savePlanPrice(sql, id, 2026, 'abc', '45')).rejects.toBeInstanceOf(Refused);
		expect(await patron()).toMatchObject({ priceCents: 9000, valueCents: 4500 });
	});

	it('refuses a value for a plan that is all contribution, and a plan with no price', async () => {
		const list = await loadPriceList(sql, 2026);
		const monthly = list.prices.find((row) => row.kind === 'recurring_donation');
		const magazine = list.prices.find((row) => row.planName === 'One year of magazine');
		await expect(savePlanPrice(sql, monthly?.planId ?? 0, 2026, '15', '5')).rejects.toThrow(
			'its value stays at zero'
		);
		await expect(savePlanPrice(sql, magazine?.planId ?? 0, 2026, '45', '45')).rejects.toThrow(
			'no price for 2026'
		);
	});
});

describe('the chart of accounts', () => {
	it('changes the name and the class of an account, and never its letter role', async () => {
		await saveAccount(sql, '410', { name: ' Advertising ', defaultClass: 'web' });
		const view = await loadSettingsView(sql);
		expect(view.accounts.find((account) => account.code === '410')).toMatchObject({
			name: 'Advertising',
			letterRole: 'none',
			defaultClass: 'web'
		});
	});

	it('refuses an empty name and an unknown class', async () => {
		const change = { name: 'Ad Revenue', defaultClass: null };
		await expect(saveAccount(sql, '410', { ...change, name: '' })).rejects.toBeInstanceOf(Refused);
		await expect(
			saveAccount(sql, '410', { ...change, defaultClass: 'radio' })
		).rejects.toBeInstanceOf(Refused);
	});

	it('saves where contributions go, and the rules use it', async () => {
		await saveAccountSetting(sql, 'contribution_account', '420.31');
		expect((await loadRules(sql)).contributionAccount).toBe('420.31');
	});

	it('refuses an unknown account, and an income account for the fees', async () => {
		await expect(saveAccountSetting(sql, 'organization_account', '999')).rejects.toBeInstanceOf(
			Refused
		);
		await expect(saveAccountSetting(sql, 'paypal_fee_account', '420')).rejects.toBeInstanceOf(
			Refused
		);
	});

	it('refuses an account that is not on letters as a contribution', async () => {
		// 410 Ad Revenue has the letter role "none", and 400 Subscriptions has "value".
		for (const code of ['410', '400']) {
			await expect(saveAccountSetting(sql, 'contribution_account', code)).rejects.toThrow(
				'Choose an account from the list.'
			);
		}
		await saveAccountSetting(sql, 'organization_account', '420.33');
		expect((await loadRules(sql)).organizationAccount).toBe('420.33');
	});
});
