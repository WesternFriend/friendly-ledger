// Generates a fake PayPal statement CSV for manual testing (docs/SPEC.md section 4.1).
// Every value is invented: names come from Faker, emails use example.com, example.org or
// example.net, IDs start with FAKE or I-FAKESUB, and the bank is "Fake Community Bank".
// The output is for local use only and must never be committed (see the fake-data skill).

import { Faker, base, en, en_US } from '@faker-js/faker';
import { formatCents } from '#lib/domain/money.ts';

export type StatementForm = 'paypal' | 'excel';

export interface StatementOptions {
	/** Seed for the payer list. The same seed gives the same payers in every month. */
	seed: number;
	/** First month, as YYYY-MM. */
	month: string;
	/** How many months the file covers, starting at `month`. */
	months: number;
	/** How many people and organizations can pay. */
	payers: number;
	/** As downloaded from PayPal, or after Excel saved the file again. */
	form: StatementForm;
	/** Adds rows the main flow does not handle: other currency, unknown type, missing ID, dispute. */
	edgeCases: boolean;
}

export const DEFAULT_OPTIONS: StatementOptions = {
	seed: 1,
	month: '2026-11',
	months: 1,
	payers: 150,
	form: 'paypal',
	edgeCases: false
};

export const COLUMNS = [
	'Date',
	'Time',
	'Time Zone',
	'Description',
	'Currency',
	'Gross',
	'Fee',
	'Net',
	'Balance',
	'Transaction ID',
	'From Email Address',
	'Name',
	'Bank Name',
	'Bank Account',
	'Shipping and Handling Amount',
	'Sales Tax',
	'Invoice ID',
	'Reference Txn ID'
] as const;

/**
 * The Description values the generator writes. All but UNKNOWN_DESCRIPTION are in the seeded
 * paypal_descriptions list (src-tauri/migrations/0003_seed_western_friend.sql).
 */
export const DESCRIPTIONS = {
	subscription: 'Subscription Payment',
	donation: 'Donation Payment',
	website: 'Website Payment',
	mobile: 'Mobile Payment',
	expressCheckout: 'Express Checkout Payment',
	refund: 'Payment Refund',
	chargeback: 'Chargeback',
	withdrawal: 'General Withdrawal',
	userWithdrawal: 'User Initiated Withdrawal',
	conversion: 'General Currency Conversion',
	hold: 'Hold on Balance for Dispute Investigation',
	holdReversal: 'Reversal of General Account Hold'
} as const;

/** A value the app does not know, to test "PayPal type not recognized." */
export const UNKNOWN_DESCRIPTION = 'Mass Pay Payment';

const TIME_ZONE = 'America/Los_Angeles';
const FAKE_BANK_NAME = 'Fake Community Bank';
const FAKE_BANK_ACCOUNT = '0000';

/** Yearly subscription prices in cents, from docs/SPEC.md section 3.3 (2026), with how common each is. */
const SUBSCRIPTION_PRICES = [
	{ weight: 20, value: 4500 }, // Basic Print
	{ weight: 10, value: 3900 }, // Basic PDF, Patron-free PDF prices
	{ weight: 6, value: 5700 }, // Basic Both
	{ weight: 12, value: 9000 }, // Patron Print
	{ weight: 5, value: 7800 }, // Patron PDF
	{ weight: 4, value: 11_400 }, // Patron Both
	{ weight: 5, value: 2000 }, // Low-income Print or PDF
	{ weight: 2, value: 3000 }, // Low-income Both
	{ weight: 3, value: 6500 }, // International Print
	{ weight: 2, value: 8500 } // International Both
];

const MONTHLY_DONATIONS = [
	{ weight: 3, value: 1000 },
	{ weight: 5, value: 1500 },
	{ weight: 3, value: 2000 },
	{ weight: 4, value: 2500 },
	{ weight: 2, value: 5000 },
	{ weight: 1, value: 10_000 }
];

const ONE_TIME_DONATIONS = [
	{ weight: 6, value: 2000 },
	{ weight: 10, value: 2500 },
	{ weight: 4, value: 3500 },
	{ weight: 8, value: 5000 },
	{ weight: 3, value: 7500 },
	{ weight: 8, value: 10_000 },
	{ weight: 2, value: 15_000 },
	{ weight: 3, value: 25_000 },
	{ weight: 1, value: 50_000 },
	{ weight: 1, value: 125_000 }
];

const ORGANIZATION_DONATIONS = [
	{ weight: 3, value: 10_000 },
	{ weight: 3, value: 25_000 },
	{ weight: 2, value: 50_000 },
	{ weight: 1, value: 100_000 }
];

const ONE_TIME_DESCRIPTIONS = [
	{ weight: 16, value: DESCRIPTIONS.donation },
	{ weight: 2, value: DESCRIPTIONS.website },
	{ weight: 1, value: DESCRIPTIONS.mobile },
	{ weight: 1, value: DESCRIPTIONS.expressCheckout }
];

const PLACE_WORDS = ['Creek', 'Meadow', 'Ridge', 'Valley', 'Grove', 'Harbor', 'Hill', 'Spring'];
const EMAIL_DOMAINS = ['example.com', 'example.org', 'example.net'];

type PayerKind = 'subscriber' | 'monthly' | 'oneTime' | 'organization';

interface Payer {
	kind: PayerKind;
	name: string;
	email: string;
	/** Subscribers and monthly donors only. */
	subscriptionId: string | null;
	/** Cents. Subscribers and monthly donors pay this each time. */
	amount: number;
	/** 1 to 12: the month a yearly subscription renews. */
	renewalMonth: number;
	/** Day of the month the subscription or monthly donation is charged. */
	day: number;
}

/** One row before Transaction IDs and the Balance are filled in. */
interface Draft {
	/** Sort key: YYYY-MM-DD HH:MM:SS. */
	when: string;
	description: string;
	currency: string;
	gross: number;
	fee: number;
	email: string;
	name: string;
	bank: boolean;
	invoice: boolean;
	subscriptionId: string | null;
	/** The row this one refers to, such as the payment a refund takes back. */
	parent: Draft | null;
	/** Left empty on purpose (edge case). */
	noTransactionId?: boolean;
	/** A currency conversion row: it changes the balance in its own currency only. */
	changesUsdBalance?: boolean;
	/** Filled in after sorting. */
	transactionId?: string;
}

/** What every step of one month needs. */
interface MonthContext {
	faker: Faker;
	payers: Payer[];
	year: number;
	month: number;
	lastDay: number;
}

function makeFaker(seed: number): Faker {
	const faker = new Faker({ locale: [en_US, en, base] });
	faker.seed(seed);
	return faker;
}

function pad(value: number, length: number): string {
	return String(value).padStart(length, '0');
}

/** "Naomi Ernser-Hayes" becomes "naomi.ernser.hayes". */
function slug(text: string): string {
	return text
		.normalize('NFKD')
		.toLowerCase()
		.split(/[^a-z]+/)
		.filter(Boolean)
		.join('.');
}

function capitalize(word: string): string {
	return word.charAt(0).toUpperCase() + word.slice(1);
}

/** Two payers with the same name would share an email: add a number to the second. */
function uniqueEmail(email: string, used: Set<string>): string {
	const [local, domain] = email.split('@');
	let candidate = email;
	let suffix = 1;
	while (used.has(candidate)) {
		suffix += 1;
		candidate = `${local}${suffix}@${domain}`;
	}
	used.add(candidate);
	return candidate;
}

function payerIdentity(faker: Faker, kind: PayerKind): { name: string; email: string } {
	if (kind === 'organization') {
		const adjective = capitalize(faker.word.adjective());
		const place = faker.helpers.arrayElement(PLACE_WORDS);
		const host = slug(`${adjective} ${place}`).replaceAll('.', '');
		return { name: `${adjective} ${place} Friends Meeting`, email: `clerk@${host}.example.org` };
	}
	const name = `${faker.person.firstName()} ${faker.person.lastName()}`;
	const domain = faker.helpers.arrayElement(EMAIL_DOMAINS);
	return { name, email: `${slug(name)}@${domain}` };
}

function recurringAmount(faker: Faker, kind: PayerKind): number {
	if (kind === 'subscriber') return faker.helpers.weightedArrayElement(SUBSCRIPTION_PRICES);
	if (kind === 'monthly') return faker.helpers.weightedArrayElement(MONTHLY_DONATIONS);
	return 0;
}

/** The payer list depends only on the seed, so every month of the same seed shares it. */
export function makePayers(seed: number, count: number): Payer[] {
	const faker = makeFaker(seed);
	const payers: Payer[] = [];
	const usedEmails = new Set<string>();
	let nextSubscription = 1;

	for (let index = 0; index < count; index += 1) {
		const kind = faker.helpers.weightedArrayElement<PayerKind>([
			{ weight: 45, value: 'subscriber' },
			{ weight: 15, value: 'monthly' },
			{ weight: 34, value: 'oneTime' },
			{ weight: 6, value: 'organization' }
		]);
		const { name, email } = payerIdentity(faker, kind);
		const recurring = kind === 'subscriber' || kind === 'monthly';
		payers.push({
			kind,
			name,
			email: uniqueEmail(email, usedEmails),
			subscriptionId: recurring ? `I-FAKESUB${pad(nextSubscription++, 5)}` : null,
			amount: recurringAmount(faker, kind),
			renewalMonth: faker.number.int({ min: 1, max: 12 }),
			day: faker.number.int({ min: 1, max: 28 })
		});
	}
	return payers;
}

/** The percentage part of PayPal's fee for charities, invented for testing: 1.99%, rounded. */
function percentageFee(gross: number): number {
	return Math.floor((gross * 199 + 5000) / 10_000);
}

/** The whole fee as negative cents: 1.99% plus $0.49. */
function paypalFee(gross: number): number {
	return -(percentageFee(gross) + 49);
}

function daysInMonth(year: number, month: number): number {
	return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function parseMonth(month: string): { year: number; month: number } {
	const match = /^(\d{4})-(\d{2})$/.exec(month);
	const value = match ? Number(match[2]) : 0;
	if (!match || value < 1 || value > 12) {
		throw new Error(`Month must look like 2026-11, not "${month}".`);
	}
	return { year: Number(match[1]), month: value };
}

function addMonths(start: { year: number; month: number }, offset: number) {
	const total = start.year * 12 + (start.month - 1) + offset;
	return { year: Math.floor(total / 12), month: (total % 12) + 1 };
}

/** YYYY-MM-DD HH:MM:SS for a day of the context's month and a number of seconds after midnight. */
function stamp(context: MonthContext, day: number, seconds: number): string {
	const date = `${context.year}-${pad(context.month, 2)}-${pad(day, 2)}`;
	const time = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60]
		.map((part) => pad(part, 2))
		.join(':');
	return `${date} ${time}`;
}

function dayOf(draft: Draft): number {
	return Number(draft.when.slice(8, 10));
}

function randomStamp(context: MonthContext, day?: number): string {
	const { faker } = context;
	const chosenDay = day ?? faker.number.int({ min: 1, max: context.lastDay });
	return stamp(context, chosenDay, faker.number.int({ min: 0, max: 86_399 }));
}

interface PaymentInput {
	when: string;
	description: string;
	gross: number;
	payer: { name: string; email: string };
	subscriptionId?: string | null;
}

function payment({ when, description, gross, payer, subscriptionId = null }: PaymentInput): Draft {
	return {
		when,
		description,
		currency: 'USD',
		gross,
		fee: paypalFee(gross),
		email: payer.email,
		name: payer.name,
		bank: false,
		invoice: subscriptionId !== null,
		subscriptionId,
		parent: null
	};
}

/** A row with no payer and no fee: transfers, conversions and holds. */
function blankRow(when: string, description: string, gross: number, parent: Draft | null): Draft {
	return {
		when,
		description,
		currency: 'USD',
		gross,
		fee: 0,
		email: '',
		name: '',
		bank: false,
		invoice: false,
		subscriptionId: null,
		parent
	};
}

/** The payer's row this month, if they pay this month. */
function payerRow(context: MonthContext, payer: Payer): Draft | null {
	const { faker } = context;
	switch (payer.kind) {
		case 'subscriber':
		case 'monthly': {
			if (payer.kind === 'subscriber' && payer.renewalMonth !== context.month) return null;
			return payment({
				when: randomStamp(context, payer.day),
				description: DESCRIPTIONS.subscription,
				gross: payer.amount,
				payer,
				subscriptionId: payer.subscriptionId
			});
		}
		case 'oneTime': {
			if (!faker.datatype.boolean({ probability: 0.25 })) return null;
			return payment({
				when: randomStamp(context),
				description: faker.helpers.weightedArrayElement(ONE_TIME_DESCRIPTIONS),
				gross: faker.helpers.weightedArrayElement(ONE_TIME_DONATIONS),
				payer
			});
		}
		case 'organization': {
			if (!faker.datatype.boolean({ probability: 0.2 })) return null;
			return payment({
				when: randomStamp(context),
				description: DESCRIPTIONS.donation,
				gross: faker.helpers.weightedArrayElement(ORGANIZATION_DONATIONS),
				payer
			});
		}
	}
}

/** Now and then a one-time payment is refunded a few days later in the same month. */
function refundRow(context: MonthContext, rows: Draft[]): Draft | null {
	const { faker } = context;
	const refundable = rows.filter(
		(row) => row.subscriptionId === null && row.email && dayOf(row) < context.lastDay
	);
	if (refundable.length === 0 || !faker.datatype.boolean({ probability: 0.4 })) return null;
	const original = faker.helpers.arrayElement(refundable);
	const day = faker.number.int({ min: dayOf(original) + 1, max: context.lastDay });
	return {
		...blankRow(randomStamp(context, day), DESCRIPTIONS.refund, -original.gross, original),
		// PayPal gives back the percentage part of the fee, not the fixed part.
		fee: percentageFee(original.gross),
		email: original.email,
		name: original.name
	};
}

/** Transfers to the bank: mid-month and at the end. Their amounts are set from the balance later. */
function withdrawalRows(context: MonthContext): Draft[] {
	return [15, context.lastDay].map((day) => ({
		...blankRow(
			stamp(context, day, 6 * 3600),
			context.faker.helpers.arrayElement([DESCRIPTIONS.withdrawal, DESCRIPTIONS.userWithdrawal]),
			0,
			null
		),
		bank: true
	}));
}

/** A payment in euros and its two conversion rows, one second apart. */
function euroRows(context: MonthContext, payer: Payer): Draft[] {
	const seconds = context.faker.number.int({ min: 8 * 3600, max: 20 * 3600 });
	// The conversion rows keep a reference to this object, so it gets its Transaction ID.
	const euro: Draft = {
		...payment({
			when: stamp(context, 4, seconds),
			description: DESCRIPTIONS.donation,
			gross: 5000,
			payer
		}),
		currency: 'EUR',
		changesUsdBalance: false
	};
	const net = euro.gross + euro.fee;
	const fromEuros = blankRow(stamp(context, 4, seconds + 1), DESCRIPTIONS.conversion, -net, euro);
	const toDollars = blankRow(
		stamp(context, 4, seconds + 2),
		DESCRIPTIONS.conversion,
		Math.floor((net * 108) / 100),
		euro
	);
	return [euro, { ...fromEuros, currency: 'EUR', changesUsdBalance: false }, toDollars];
}

/**
 * A chargeback of a subscription payment, the hold PayPal puts on it, and the hold's release.
 * When the month has no subscription payment early enough, one is added for the dispute.
 */
function disputeRows(context: MonthContext, rows: Draft[], payer: Payer): Draft[] {
	// Early in the month, so the release a week later is still in the same month.
	const found = rows.find((row) => row.subscriptionId !== null && dayOf(row) < 20);
	const parent =
		found ??
		payment({
			when: stamp(context, 2, 45_000),
			description: DESCRIPTIONS.subscription,
			gross: 4500,
			payer,
			subscriptionId: payer.subscriptionId ?? 'I-FAKESUB99999'
		});
	const day = dayOf(parent) + 1;
	return [
		...(found ? [] : [parent]),
		{
			...blankRow(stamp(context, day, 37_800), DESCRIPTIONS.chargeback, -parent.gross, parent),
			email: parent.email,
			name: parent.name
		},
		blankRow(stamp(context, day, 37_801), DESCRIPTIONS.hold, -parent.gross, parent),
		blankRow(stamp(context, day + 7, 43_932), DESCRIPTIONS.holdReversal, parent.gross, parent)
	];
}

/** Rows the main flow does not handle. They go to "Needs your decision" or are not imported. */
function edgeRows(context: MonthContext, rows: Draft[]): Draft[] {
	const people = context.payers.filter((payer) => payer.kind !== 'organization');
	// With only organizations in the list, any payer will do.
	const someone = () =>
		context.faker.helpers.arrayElement(people.length > 0 ? people : context.payers);
	return [
		...euroRows(context, someone()),
		payment({
			when: stamp(context, 6, 30_000),
			description: UNKNOWN_DESCRIPTION,
			gross: 3000,
			payer: someone()
		}),
		{
			...payment({
				when: stamp(context, 9, 50_000),
				description: DESCRIPTIONS.donation,
				gross: 4000,
				payer: someone()
			}),
			noTransactionId: true
		},
		...disputeRows(context, rows, someone())
	];
}

/** Every row of one month, sorted by date and time. */
function draftMonth(context: MonthContext, edgeCases: boolean): Draft[] {
	const rows = context.payers
		.map((payer) => payerRow(context, payer))
		.filter((row): row is Draft => row !== null);
	const refund = refundRow(context, rows);
	if (refund) rows.push(refund);
	rows.push(...withdrawalRows(context));
	if (edgeCases) rows.push(...edgeRows(context, rows));
	return rows.toSorted((a, b) => a.when.localeCompare(b.when));
}

/** Transaction IDs encode the month, so files for different months never share one. */
function assignTransactionIds(drafts: Draft[], year: number, month: number): void {
	const prefix = `FAKE${String(year).slice(2)}${pad(month, 2)}`;
	for (const [index, draft] of drafts.entries()) {
		draft.transactionId = draft.noTransactionId ? '' : prefix + pad(index + 1, 9);
	}
}

/** Amount as PayPal writes it: two decimals, thousands separator. "1,250.00", "-0.80". */
function paypalAmount(cents: number): string {
	return formatCents(cents).replace('$', '');
}

/** Amount after Excel saved the file: no separator, no trailing zeros. "1250", "54.1". */
function excelAmount(cents: number): string {
	const sign = cents < 0 ? '-' : '';
	const abs = Math.abs(cents);
	const dollars = sign + String(Math.floor(abs / 100));
	const fraction = abs % 100;
	if (fraction === 0) return dollars;
	if (fraction % 10 === 0) return `${dollars}.${fraction / 10}`;
	return `${dollars}.${pad(fraction, 2)}`;
}

function csvField(value: string): string {
	return /[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

function formatDate(when: string, form: StatementForm): string {
	const [year = '', month = '', day = ''] = when.slice(0, 10).split('-');
	if (form === 'paypal') return `${month}/${day}/${year}`;
	return `${Number(month)}/${Number(day)}/${year.slice(2)}`;
}

function formatTime(when: string, form: StatementForm): string {
	const time = when.slice(11);
	return form === 'excel' && time.startsWith('0') ? time.slice(1) : time;
}

function formatRow(draft: Draft, balance: number, invoiceId: string, form: StatementForm): string {
	const amount = form === 'paypal' ? paypalAmount : excelAmount;
	const fields = [
		formatDate(draft.when, form),
		formatTime(draft.when, form),
		TIME_ZONE,
		draft.description,
		draft.currency,
		amount(draft.gross),
		amount(draft.fee),
		amount(draft.gross + draft.fee),
		paypalAmount(balance),
		draft.transactionId ?? '',
		draft.email,
		draft.name,
		draft.bank ? FAKE_BANK_NAME : '',
		draft.bank ? FAKE_BANK_ACCOUNT : '',
		amount(0),
		amount(0),
		invoiceId,
		draft.subscriptionId ?? draft.parent?.transactionId ?? ''
	];
	return fields.map((field) => csvField(field)).join(',');
}

/** Moves most of the balance to the bank, keeping a few hundred dollars. */
function withdrawalAmount(faker: Faker, balance: number): number {
	const reserve = faker.number.int({ min: 200, max: 800 }) * 100;
	return -Math.max(0, Math.floor((balance - reserve) / 10_000) * 10_000);
}

/** Adds one month's rows to `lines` and gives back the balance at the end of the month. */
function writeMonth(
	context: MonthContext,
	settings: StatementOptions,
	startBalance: number,
	lines: string[]
): number {
	const { year, month } = context;
	const drafts = draftMonth(context, settings.edgeCases);
	assignTransactionIds(drafts, year, month);
	let balance = startBalance;
	for (const [index, draft] of drafts.entries()) {
		if (draft.bank) draft.gross = withdrawalAmount(context.faker, balance);
		if (draft.bank && draft.gross === 0) continue;
		if (draft.changesUsdBalance !== false) balance += draft.gross + draft.fee;
		const invoiceId = draft.invoice
			? pad(Number(String(year).slice(2) + pad(month, 2) + pad(index + 1, 5)), 32)
			: '';
		lines.push(formatRow(draft, balance, invoiceId, settings.form));
	}
	return balance;
}

function checkOptions(settings: StatementOptions): void {
	for (const name of ['months', 'payers'] as const) {
		if (!Number.isInteger(settings[name]) || settings[name] < 1) {
			throw new Error(`${capitalize(name)} must be a whole number of 1 or more.`);
		}
	}
}

/** Builds the whole statement as CSV text. The same options always give the same text. */
export function generateStatement(options: Partial<StatementOptions> = {}): string {
	const settings = { ...DEFAULT_OPTIONS, ...options };
	checkOptions(settings);
	const start = parseMonth(settings.month);
	const payers = makePayers(settings.seed, settings.payers);
	const lines: string[] = [COLUMNS.join(',')];

	// A separate Faker for the rows, so the payer list does not change when the months change.
	const faker = makeFaker(settings.seed * 1000 + start.year * 12 + start.month);
	let balance = faker.number.int({ min: 400_000, max: 1_500_000 });

	for (let offset = 0; offset < settings.months; offset += 1) {
		const { year, month } = addMonths(start, offset);
		const context = { faker, payers, year, month, lastDay: daysInMonth(year, month) };
		balance = writeMonth(context, settings, balance, lines);
	}

	if (settings.form === 'excel') {
		// Excel leaves rows of only commas at the end of the file.
		const empty = ','.repeat(COLUMNS.length - 1);
		for (let index = 0; index < 30; index += 1) lines.push(empty);
	}
	return `${lines.join('\n')}\n`;
}
