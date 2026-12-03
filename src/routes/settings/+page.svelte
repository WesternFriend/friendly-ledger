<script lang="ts">
	import { openUrl } from '@tauri-apps/plugin-opener';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { appearance, saveAppearance } from '#lib/appearance.svelte.ts';
	import {
		loadSettingsView,
		Refused,
		SavedNotApplied,
		saveAccount,
		saveAccountSetting,
		saveLetterListPayments,
		saveLetterMinimum,
		saveOrganizationKeywords,
		saveTextSetting,
		type AccountRow,
		type AccountSetting,
		type SettingsView,
		type TextSetting
	} from '#lib/db/reference.ts';
	import SaveResult from '#lib/components/SaveResult.svelte';
	import { appSql } from '#lib/db/sql.ts';
	import type { Appearance } from '#lib/domain/appearance.ts';
	import { formatCents } from '#lib/domain/money.ts';

	let view = $state.raw<SettingsView | null>(null);
	let failed = $state(false);
	let appearanceError = $state('');
	/** What the last change did, shown in the section it belongs to. */
	let status = $state<{ section: Section; ok: boolean; text: string } | null>(null);
	let newKeyword = $state('');

	type Section = 'organization' | 'letters' | 'accounts' | 'keywords';
	type Field = HTMLInputElement | HTMLSelectElement;

	const appearanceOptions: { value: Appearance; label: string }[] = [
		{ value: 'dark', label: 'Dark' },
		{ value: 'light', label: 'Light' },
		{ value: 'system', label: 'Match macOS' }
	];

	const letterRoles: Record<string, string> = {
		contribution: 'Contribution',
		contribution_org: 'Contribution from an organization',
		contribution_matching_org: 'Contribution from a matching organization',
		value: 'Value, stated on the letter',
		none: 'Not on letters'
	};

	const typeRoles: Record<string, string> = {
		income: 'Income',
		refund: 'Refund',
		not_money_in: 'Not money in'
	};

	// Kept out of the markup: the prose check reads addresses there as text for the editor.
	const SUBSCRIPTION_URL = 'https://www.paypal.com/billing/subscriptions/';

	onMount(async () => {
		try {
			view = await loadSettingsView(appSql);
		} catch {
			failed = true;
		}
	});

	async function chooseAppearance(value: Appearance) {
		appearanceError = '';
		try {
			await saveAppearance(value);
		} catch {
			appearanceError = 'Your choice could not be saved, so it will not be kept after a restart.';
		}
	}

	/** Runs one change and says in its section what happened. */
	async function save(section: Section, action: () => Promise<void>): Promise<boolean> {
		try {
			await action();
			view = await loadSettingsView(appSql);
			status = { section, ok: true, text: 'Saved.' };
			return true;
		} catch (error) {
			if (error instanceof SavedNotApplied) {
				view = await loadSettingsView(appSql);
				status = { section, ok: false, text: error.message };
				return true;
			}
			const why = error instanceof Refused ? error.message : 'The change could not be saved.';
			status = { section, ok: false, text: `${why} Nothing was changed.` };
			return false;
		}
	}

	/** Saves the value of a field. A value that is refused goes back to what it was. */
	async function saveField(
		section: Section,
		field: Field,
		before: string,
		action: (value: string) => Promise<void>
	) {
		if (field.value.trim() === before) return;
		const saved = await save(section, () => action(field.value));
		if (!saved) field.value = before;
	}

	function saveText(section: Section, key: TextSetting, field: Field) {
		void saveField(section, field, view?.values[key] ?? '', (value) =>
			saveTextSetting(appSql, key, value)
		);
	}

	function saveAccountChoice(key: AccountSetting, field: Field) {
		void saveField('accounts', field, view?.values[key] ?? '', (value) =>
			saveAccountSetting(appSql, key, value)
		);
	}

	/** Saves one account with the value of the field that changed. */
	function saveAccountField(account: AccountRow, field: Field, part: 'name' | 'defaultClass') {
		const change = { name: account.name, defaultClass: account.defaultClass };
		void saveField('accounts', field, account[part] ?? '', (value) =>
			saveAccount(appSql, account.code, {
				...change,
				[part]: part === 'defaultClass' && value === '' ? null : value
			})
		);
	}

	async function addKeyword() {
		const word = newKeyword.trim();
		if (word === '' || !view) return;
		const saved = await save('keywords', () =>
			saveOrganizationKeywords(appSql, [...(view?.organizationKeywords ?? []), word])
		);
		if (saved) newKeyword = '';
	}

	function removeKeyword(word: string) {
		const rest = (view?.organizationKeywords ?? []).filter((entry) => entry !== word);
		void save('keywords', () => saveOrganizationKeywords(appSql, rest));
	}

	const incomeAccounts = $derived(view?.accounts.filter((entry) => entry.kind === 'income') ?? []);
	const organizationFields: { key: TextSetting; label: string }[] = [
		{ key: 'org_legal_name', label: 'Legal name' },
		{ key: 'org_publication_name', label: 'Publication name' },
		{ key: 'org_ein', label: 'EIN' }
	];

	const letterFields: { key: TextSetting; label: string }[] = [
		{ key: 'letter_signer_name', label: 'Signer' },
		{ key: 'letter_signer_title', label: 'Signer title' }
	];

	// A suggested contribution goes to an account that is on letters as a contribution.
	const contributionAccounts = $derived(
		incomeAccounts.filter((entry) => entry.letterRole.startsWith('contribution'))
	);
	const expenseAccounts = $derived(
		view?.accounts.filter((entry) => entry.kind === 'expense') ?? []
	);

	function plural(count: number, one: string, many: string): string {
		return `${count} ${count === 1 ? one : many}`;
	}

	const accountChoices = $derived<{ key: AccountSetting; label: string; accounts: AccountRow[] }[]>(
		[
			{ key: 'paypal_fee_account', label: 'PayPal fees go to', accounts: expenseAccounts },
			{
				key: 'contribution_account',
				label: 'A contribution from a person goes to',
				accounts: contributionAccounts
			},
			{
				key: 'organization_account',
				label: 'A contribution from an organization goes to',
				accounts: contributionAccounts
			}
		]
	);

	const minimum = $derived.by(() => {
		const cents = Number(view?.values.letter_min_contribution_cents ?? '0');
		return Number.isSafeInteger(cents) ? formatCents(cents) : '';
	});
</script>

<h1>Settings</h1>
<p class="muted intro">
	Changes save automatically. They apply to new imports and to payments you haven't confirmed yet.
</p>

<section class="card" aria-labelledby="appearance-heading">
	<h2 id="appearance-heading">Appearance</h2>
	<fieldset>
		<legend>Choose how the app looks. Letters are always printed dark on white.</legend>
		{#each appearanceOptions as option (option.value)}
			<label>
				<input
					type="radio"
					name="appearance"
					value={option.value}
					checked={appearance.value === option.value}
					onchange={() => chooseAppearance(option.value)}
				/>
				{option.label}
			</label>
		{/each}
	</fieldset>
	<p role="status" class="status-error">{appearanceError}</p>
</section>

{#if failed}
	<p class="notice error" role="alert">
		The database could not be read. Close the app and open it again.
	</p>
{:else if view}
	<section class="card" aria-labelledby="organization-heading">
		<h2 id="organization-heading">Organization</h2>
		<dl>
			{#each organizationFields as field (field.key)}
				<dt><label for={field.key}>{field.label}</label></dt>
				<dd>
					<input
						id={field.key}
						type="text"
						value={view.values[field.key] ?? ''}
						onchange={(event) => {
							saveText('organization', field.key, event.currentTarget);
						}}
					/>
				</dd>
			{/each}
			<dt>Time zone for payment dates</dt>
			<dd>
				{view.values.time_zone ?? 'Not set'}
				<span class="muted help">
					PayPal reports Pacific time. A payment at 11 pm on December 31 counts in that year.
				</span>
			</dd>
		</dl>
		<SaveResult result={status?.section === 'organization' ? status : null} />
	</section>

	<section class="card" aria-labelledby="letters-heading">
		<h2 id="letters-heading">Letters</h2>
		<p class="muted">
			A letter uses these values until it is marked as sent. A sent letter does not change.
		</p>
		<dl>
			{#each letterFields as field (field.key)}
				<dt><label for={field.key}>{field.label}</label></dt>
				<dd>
					<input
						id={field.key}
						type="text"
						value={view.values[field.key] ?? ''}
						onchange={(event) => {
							saveText('letters', field.key, event.currentTarget);
						}}
					/>
				</dd>
			{/each}
			<dt>Who gets a letter</dt>
			<dd>
				Donors whose payments include a contribution during the year.
				<span class="muted help">
					A subscription with no contribution part gets no letter. A monthly donor gets one letter
					with the total.
				</span>
			</dd>
			<dt>
				<label for="letter-minimum">
					Letters go to donors whose yearly contribution total is more than
				</label>
			</dt>
			<dd>
				<input
					id="letter-minimum"
					type="text"
					inputmode="decimal"
					class="money"
					value={minimum}
					onchange={(event) => {
						void saveField('letters', event.currentTarget, minimum, (value) =>
							saveLetterMinimum(appSql, value)
						);
					}}
				/>
				<span class="muted help">$0.00 means every donor with a contribution gets a letter.</span>
			</dd>
			<dt><label for="letter-list">List each payment under the total</label></dt>
			<dd>
				<input
					id="letter-list"
					type="checkbox"
					checked={view.values.letter_list_payments === 'true'}
					onchange={(event) => {
						const listed = event.currentTarget.checked;
						void save('letters', () => saveLetterListPayments(appSql, listed));
					}}
				/>
			</dd>
		</dl>
		<SaveResult result={status?.section === 'letters' ? status : null} />
	</section>

	<section class="card" aria-labelledby="plans-heading">
		<h2 id="plans-heading">Plans and prices</h2>
		<p>
			{plural(view.planCounts.subscription, 'subscription plan', 'subscription plans')},
			{plural(view.planCounts.recurringDonation, 'monthly donation plan', 'monthly donation plans')} and
			{plural(view.planCounts.oneTime, 'one-time product', 'one-time products')}.
		</p>
		<a class="button secondary" href={resolve('/settings/prices')}>Open price list</a>
	</section>

	<details class="advanced">
		<summary><h2>Advanced</h2></summary>
		<p class="muted">Set up once for Western Friend. You will rarely need to change these.</p>
		<section class="card" aria-labelledby="accounts-heading">
			<h3 id="accounts-heading">Chart of accounts</h3>
			<p class="muted">
				The letter role decides how an account appears on letters. The class is the second label on
				each split line. The code and the letter role of an account cannot be changed here.
			</p>
			<table class="list">
				<thead>
					<tr>
						<th scope="col">Code</th>
						<th scope="col">Name</th>
						<th scope="col">Letter role</th>
						<th scope="col">Default class</th>
					</tr>
				</thead>
				<tbody>
					{#each incomeAccounts as account (account.code)}
						<tr>
							<td>{account.code}</td>
							<td>
								<input
									type="text"
									class="wide"
									aria-label="Name of account {account.code}"
									value={account.name}
									onchange={(event) => {
										saveAccountField(account, event.currentTarget, 'name');
									}}
								/>
							</td>
							<td>
								{letterRoles[account.letterRole] ?? account.letterRole}
							</td>
							<td>
								<select
									aria-label="Default class of account {account.code}"
									value={account.defaultClass ?? ''}
									onchange={(event) => {
										saveAccountField(account, event.currentTarget, 'defaultClass');
									}}
								>
									<option value="">None</option>
									{#each view.classes as entry (entry.code)}
										<option value={entry.code}>{entry.name}</option>
									{/each}
								</select>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
			<dl class="after-table">
				{#each accountChoices as choice (choice.key)}
					<dt><label for={choice.key}>{choice.label}</label></dt>
					<dd>
						<select
							id={choice.key}
							value={view.values[choice.key] ?? ''}
							onchange={(event) => {
								saveAccountChoice(choice.key, event.currentTarget);
							}}
						>
							{#each choice.accounts as account (account.code)}
								<option value={account.code}>{account.code} · {account.name}</option>
							{/each}
						</select>
					</dd>
				{/each}
				<dt>Classes</dt>
				<dd>{view.classes.map((entry) => entry.name).join(', ')}</dd>
			</dl>
			<SaveResult result={status?.section === 'accounts' ? status : null} />
		</section>

		<section class="card" aria-labelledby="keywords-heading">
			<h3 id="keywords-heading">Organization keywords</h3>
			<p class="muted">
				A payer whose name holds one of these words gets the question "Is this an organization?"
			</p>
			{#if view.organizationKeywords.length === 0}
				<p>No words yet. The app will not ask whether a payer is an organization.</p>
			{:else}
				<ul class="words">
					{#each view.organizationKeywords as word (word)}
						<li>
							{word}
							<button
								type="button"
								class="button quiet"
								aria-label="Remove {word}"
								onclick={() => {
									removeKeyword(word);
								}}
							>
								Remove
							</button>
						</li>
					{/each}
				</ul>
			{/if}
			<form
				class="add"
				onsubmit={(event) => {
					event.preventDefault();
					void addKeyword();
				}}
			>
				<label for="new-keyword">New word</label>
				<input id="new-keyword" type="text" bind:value={newKeyword} />
				<button type="submit" class="button secondary" disabled={newKeyword.trim() === ''}>
					Add word
				</button>
			</form>
			<SaveResult result={status?.section === 'keywords' ? status : null} />
		</section>

		<section class="card" aria-labelledby="subscriptions-heading">
			<h3 id="subscriptions-heading">PayPal subscriptions</h3>
			<p class="muted">
				The PayPal file shows each subscriber's ID, not the plan. A subscription ID is linked when
				you confirm one of its payments with a plan. Renewals then match automatically.
			</p>
			{#if view.subscriptionLinks.length === 0}
				<p>No subscription is linked to a plan yet.</p>
			{:else}
				<table class="list">
					<thead>
						<tr>
							<th scope="col">Subscription ID</th>
							<th scope="col">Donor</th>
							<th scope="col">Plan</th>
							<th scope="col"><span class="visually-hidden">PayPal</span></th>
						</tr>
					</thead>
					<tbody>
						{#each view.subscriptionLinks as link (link.subscriptionId)}
							<tr>
								<td>{link.subscriptionId}</td>
								<td>{link.donorName ?? 'No donor'}</td>
								<td>{link.planName}</td>
								<td>
									<button
										type="button"
										class="button quiet"
										onclick={() => {
											void openUrl(`${SUBSCRIPTION_URL}${encodeURIComponent(link.subscriptionId)}`);
										}}
									>
										Open in PayPal ↗
									</button>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}
		</section>

		<section class="card" aria-labelledby="types-heading">
			<h3 id="types-heading">PayPal types</h3>
			<p class="muted">
				What each value of the Description column means. "Not seen yet" marks a value that has not
				been checked against a real PayPal file.
			</p>
			<table class="list">
				<thead>
					<tr>
						<th scope="col">Description in the PayPal file</th>
						<th scope="col">Meaning</th>
						<th scope="col">Checked</th>
					</tr>
				</thead>
				<tbody>
					{#each view.paypalTypes as type (type.description)}
						<tr>
							<td>{type.description}</td>
							<td>{typeRoles[type.role] ?? type.role}</td>
							<td>{type.confirmed ? 'Yes' : 'Not seen yet'}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</section>
	</details>
{:else}
	<p class="muted">Loading…</p>
{/if}

<style>
	.intro {
		margin: 0 0 20px;
	}

	.card,
	.advanced {
		max-width: 860px;
	}

	.advanced {
		margin-top: 24px;
	}

	.advanced summary {
		padding: 8px 0;
		cursor: pointer;
	}

	.advanced summary h2 {
		display: inline;
		margin: 0;
	}

	.advanced h3 {
		margin: 0 0 8px;
		font-size: 17px;
	}

	dl {
		display: grid;
		grid-template-columns: minmax(180px, 280px) minmax(0, 1fr);
		gap: 8px 20px;
		margin: 0;
	}

	dl.after-table {
		margin-top: 16px;
	}

	dl {
		align-items: baseline;
	}

	dt {
		color: var(--text-muted);
	}

	dd input[type='text'] {
		width: 100%;
		max-width: 420px;
	}

	dd input.money {
		max-width: 140px;
	}

	.wide {
		width: 100%;
		min-width: 240px;
	}

	.words {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin: 0 0 16px;
		padding: 0;
		list-style: none;
	}

	.words li {
		display: inline-flex;
		gap: 4px;
		align-items: center;
		padding: 2px 4px 2px 12px;
		border: 1px solid var(--border);
		border-radius: 999px;
	}

	.add {
		display: flex;
		gap: 8px;
		align-items: center;
	}

	dd {
		margin: 0;
	}

	.help {
		display: block;
		font-size: 13px;
	}

	fieldset {
		margin: 0;
		padding: 0;
		border: 0;
		display: grid;
		gap: 6px;
	}

	legend {
		padding: 0;
		margin-bottom: 8px;
		color: var(--text-muted);
	}

	input[type='radio'],
	input[type='checkbox'] {
		accent-color: var(--accent);
	}

	.status-error {
		margin: 0;
		color: var(--error-text);
	}
</style>
