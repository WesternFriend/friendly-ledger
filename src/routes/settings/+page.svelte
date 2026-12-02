<script lang="ts">
	import { openUrl } from '@tauri-apps/plugin-opener';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { appearance, saveAppearance } from '#lib/appearance.svelte.ts';
	import { loadSettingsView, type SettingsView } from '#lib/db/reference.ts';
	import { appSql } from '#lib/db/sql.ts';
	import type { Appearance } from '#lib/domain/appearance.ts';
	import { formatCents } from '#lib/domain/money.ts';

	let view = $state.raw<SettingsView | null>(null);
	let failed = $state(false);
	let appearanceError = $state('');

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

	function accountLabel(code: string | undefined): string {
		const account = view?.accounts.find((entry) => entry.code === code);
		return account ? `${account.code} · ${account.name}` : (code ?? 'Not set');
	}

	function className(code: string | null): string {
		return view?.classes.find((entry) => entry.code === code)?.name ?? 'None';
	}

	function plural(count: number, one: string, many: string): string {
		return `${count} ${count === 1 ? one : many}`;
	}

	const minimum = $derived.by(() => {
		const cents = Number(view?.values.letter_min_contribution_cents ?? '0');
		return Number.isSafeInteger(cents) ? formatCents(cents) : 'Not set';
	});
</script>

<h1>Settings</h1>
<p class="muted intro">
	These values were set up for Western Friend. You can read them here. Changing them in the app
	comes later.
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
			<dt>Legal name</dt>
			<dd>{view.values.org_legal_name ?? 'Not set'}</dd>
			<dt>Publication name</dt>
			<dd>{view.values.org_publication_name ?? 'Not set'}</dd>
			<dt>EIN</dt>
			<dd>{view.values.org_ein ?? 'Not set'}</dd>
			<dt>Time zone for payment dates</dt>
			<dd>
				{view.values.time_zone ?? 'Not set'}
				<span class="muted help">
					PayPal reports Pacific time. A payment at 11 pm on December 31 counts in that year.
				</span>
			</dd>
		</dl>
	</section>

	<section class="card" aria-labelledby="letters-heading">
		<h2 id="letters-heading">Letters</h2>
		<dl>
			<dt>Signer</dt>
			<dd>{view.values.letter_signer_name ?? 'Not set'}</dd>
			<dt>Signer title</dt>
			<dd>{view.values.letter_signer_title ?? 'Not set'}</dd>
			<dt>Who gets a letter</dt>
			<dd>
				Donors whose payments include a contribution during the year.
				<span class="muted help">
					A subscription with no contribution part gets no letter. A monthly donor gets one letter
					with the total.
				</span>
			</dd>
			<dt>Minimum yearly contribution for a letter</dt>
			<dd>{minimum}</dd>
			<dt>List each payment under the total</dt>
			<dd>{view.values.letter_list_payments === 'true' ? 'Yes' : 'No'}</dd>
		</dl>
	</section>

	<section class="card" aria-labelledby="accounts-heading">
		<h2 id="accounts-heading">Chart of accounts</h2>
		<p class="muted">
			The letter role decides how an account appears on letters. The class is the second label on
			each split line.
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
				{#each view.accounts.filter((account) => account.kind === 'income') as account (account.code)}
					<tr>
						<td>{account.code}</td>
						<td>{account.name}</td>
						<td>{letterRoles[account.letterRole] ?? account.letterRole}</td>
						<td>{className(account.defaultClass)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
		<dl class="after-table">
			<dt>PayPal fees go to</dt>
			<dd>{accountLabel(view.values.paypal_fee_account)}</dd>
			<dt>A contribution from a person goes to</dt>
			<dd>{accountLabel(view.values.contribution_account)}</dd>
			<dt>A contribution from an organization goes to</dt>
			<dd>{accountLabel(view.values.organization_account)}</dd>
			<dt>Classes</dt>
			<dd>{view.classes.map((entry) => entry.name).join(', ')}</dd>
		</dl>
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

	<section class="card" aria-labelledby="subscriptions-heading">
		<h2 id="subscriptions-heading">PayPal subscriptions</h2>
		<p class="muted">
			The PayPal file shows each subscriber's ID, not the plan. A subscription ID is linked when you
			confirm one of its payments with a plan. Renewals then match automatically.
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
		<h2 id="types-heading">PayPal types</h2>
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

	<section class="card" aria-labelledby="keywords-heading">
		<h2 id="keywords-heading">Organization keywords</h2>
		<p class="muted">
			A payer whose name holds one of these words gets the question "Is this an organization?"
		</p>
		<p>{view.organizationKeywords.join(', ')}</p>
	</section>
{:else}
	<p class="muted">Loading…</p>
{/if}

<style>
	.intro {
		margin: 0 0 20px;
	}

	.card {
		max-width: 860px;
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

	dt {
		color: var(--text-muted);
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

	input[type='radio'] {
		accent-color: var(--accent);
	}

	.status-error {
		margin: 0;
		color: var(--error-text);
	}
</style>
