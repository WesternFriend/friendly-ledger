<script lang="ts">
	import { openUrl } from '@tauri-apps/plugin-opener';
	import { onMount, tick } from 'svelte';
	import { resolve } from '$app/paths';
	import { appearance, saveAppearance } from '#lib/appearance.svelte.ts';
	import {
		loadSettingsView,
		Refused,
		SavedNotApplied,
		saveAccount,
		saveAccountSetting,
		saveTextSetting,
		type AccountRow,
		type AccountSetting,
		type SettingsView,
		type TextSetting
	} from '#lib/db/reference.ts';
	import SaveResult from '#lib/components/SaveResult.svelte';
	import { appSql } from '#lib/db/sql.ts';
	import { getVersion } from '@tauri-apps/api/app';
	import { checkForUpdate, update } from '#lib/updates.svelte.ts';
	import { checkFailedLine, newestLine } from '#lib/domain/updates.ts';
	import type { Appearance } from '#lib/domain/appearance.ts';
	import {
		backupStatus,
		chooseBackup,
		chooseBackupFolder,
		removeBackupFolder,
		restoreBackup
	} from '#lib/backups.ts';
	import {
		folderLine,
		formatStamp,
		restoreMessage,
		type FolderStatus
	} from '#lib/domain/backups.ts';

	let view = $state.raw<SettingsView | null>(null);
	let failed = $state(false);
	let appearanceError = $state('');
	/** What the last change did, shown in the section it belongs to. */
	let status = $state<{ section: Section; ok: boolean; text: string } | null>(null);

	type Section = 'organization' | 'letters' | 'accounts';
	type Field = HTMLInputElement | HTMLSelectElement;

	const appearanceOptions: { value: Appearance; label: string }[] = [
		{ value: 'dark', label: 'Dark' },
		{ value: 'light', label: 'Light' },
		{ value: 'system', label: 'Match macOS' }
	];

	const letterRoles: Record<string, string> = {
		contribution: 'Contribution',
		contribution_org: 'Contribution from an organization',
		value: 'Value, stated on the letter',
		none: 'Not on letters'
	};

	const typeRoles: Record<string, string> = {
		income: 'Income',
		refund: 'Refund',
		not_money_in: 'Not money in'
	};

	/** The backup folders (D74). null until read. */
	let backups = $state.raw<FolderStatus[] | null>(null);
	let backupError = $state('');
	/** The time the backup picked for a restore was saved, while she confirms. */
	let restoreFrom = $state<string | null>(null);
	let restoring = $state(false);

	async function refreshBackups() {
		try {
			backups = await backupStatus();
		} catch {
			backupError = 'The backup folders could not be read.';
		}
	}

	async function chooseFolder(slot: number) {
		backupError = '';
		try {
			if (await chooseBackupFolder(slot)) await refreshBackups();
		} catch {
			backupError = 'The folder could not be saved. Nothing was changed.';
		}
	}

	async function removeFolder(slot: number) {
		backupError = '';
		try {
			await removeBackupFolder(slot);
			await refreshBackups();
		} catch {
			backupError = 'The folder could not be removed. Nothing was changed.';
		}
	}

	async function pickBackup() {
		backupError = '';
		try {
			restoreFrom = await chooseBackup();
		} catch {
			backupError = 'The backup could not be opened. Nothing was changed.';
		}
	}

	async function restore() {
		restoring = true;
		backupError = '';
		try {
			await restoreBackup();
			// A full load, so the database is opened again, on Home.
			location.replace(resolve('/'));
		} catch (error) {
			backupError = restoreMessage(error);
			restoreFrom = null;
		} finally {
			restoring = false;
		}
	}

	/** The version she has, and what the last "Check for updates" found (D77). */
	let version = $state('');
	let checking = $state(false);
	let updateResult = $state<{ ok: boolean; text: string } | null>(null);

	async function checkUpdates() {
		checking = true;
		updateResult = null;
		try {
			updateResult = (await checkForUpdate())
				? { ok: true, text: `Version ${update.found?.version ?? ''} is ready.` }
				: { ok: true, text: newestLine };
		} catch {
			updateResult = { ok: false, text: checkFailedLine };
		}
		checking = false;
	}

	// Kept out of the markup: the prose check reads addresses there as text for the editor.
	const SUBSCRIPTION_URL = 'https://www.paypal.com/billing/subscriptions/';

	onMount(async () => {
		try {
			view = await loadSettingsView(appSql);
		} catch {
			failed = true;
		}
		// "Open Settings" on Home's backup notice links to #backups. The section only exists once
		// the settings are loaded, after the browser's own jump to the anchor, so scroll here.
		// Before the backup status is read, so a slow read never moves her after she scrolled.
		if (location.hash === '#backups') {
			await tick();
			document.getElementById('backups')?.scrollIntoView();
		}
		await refreshBackups();
		version = await getVersion();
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

	interface AccountChoice {
		key: AccountSetting;
		label: string;
		accounts: AccountRow[];
		help?: string;
	}

	const accountChoices = $derived<AccountChoice[]>([
		{
			key: 'contribution_account',
			label: 'A contribution from a person goes to',
			accounts: contributionAccounts
		},
		{
			key: 'organization_account',
			label: 'A contribution from an organization goes to',
			accounts: contributionAccounts,
			help: 'These menus only offer accounts that count as contributions on letters.'
		},
		{ key: 'paypal_fee_account', label: 'PayPal fees go to', accounts: expenseAccounts }
	]);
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
		</dl>
		<SaveResult result={status?.section === 'letters' ? status : null} />
	</section>

	<section class="card" aria-labelledby="plans-heading">
		<h2 id="plans-heading">Plans and prices</h2>
		<p>
			{plural(view.planCounts.subscription, 'subscription plan', 'subscription plans')} and
			{plural(
				view.planCounts.recurringDonation,
				'monthly donation plan',
				'monthly donation plans'
			)}.
		</p>
		<a class="button secondary" href={resolve('/settings/prices')}>Open price list</a>
	</section>

	<section class="card" id="backups" aria-labelledby="backups-heading">
		<h2 id="backups-heading">Backups</h2>
		<p class="muted">
			A copy of your records is made before each import and when you close the app. Choose an
			external drive and a folder in iCloud Drive, so your records survive a lost or broken laptop.
		</p>
		<dl>
			{#each [1, 2] as slot (slot)}
				{@const folder = backups?.find((folder) => folder.slot === slot)}
				<dt>Backup folder {slot}</dt>
				<dd class="folder">
					<span>
						{folder ? folder.path : 'Not chosen'}
						{#if folder}
							<span class="help muted">{folderLine(folder)}</span>
						{/if}
					</span>
					<span class="actions">
						<button type="button" class="button secondary" onclick={() => chooseFolder(slot)}>
							Choose folder…
						</button>
						{#if folder}
							<button type="button" class="button secondary" onclick={() => removeFolder(slot)}>
								Remove
							</button>
						{/if}
					</span>
				</dd>
			{/each}
		</dl>
		{#if restoreFrom}
			<div class="notice">
				<p>
					Backup from {formatStamp(restoreFrom)} (the time the file was saved). Restoring replaces all
					your records with the ones in this backup. Your records as they are now are kept as a backup
					first.
				</p>
				<span class="actions">
					<button type="button" class="button" disabled={restoring} onclick={restore}>
						Restore and reopen
					</button>
					<button
						type="button"
						class="button secondary"
						disabled={restoring}
						onclick={() => (restoreFrom = null)}
					>
						Cancel
					</button>
				</span>
			</div>
		{:else}
			<button type="button" class="button secondary" onclick={pickBackup}>
				Restore from a backup…
			</button>
		{/if}
		<SaveResult result={backupError ? { ok: false, text: backupError } : null} />
	</section>

	<section class="card" aria-labelledby="updates-heading">
		<h2 id="updates-heading">Updates</h2>
		{#if version}
			<p>You have version {version}.</p>
		{/if}
		<button type="button" class="button secondary" disabled={checking} onclick={checkUpdates}>
			{checking ? 'Checking…' : 'Check for updates'}
		</button>
		<SaveResult result={updateResult} />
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
						{#if choice.help}
							<span class="muted help">{choice.help}</span>
						{/if}
					</dd>
				{/each}
				<dt>Classes</dt>
				<dd>{view.classes.map((entry) => entry.name).join(', ')}</dd>
			</dl>
			<SaveResult result={status?.section === 'accounts' ? status : null} />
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
				What each value of the Description column means. "Not yet (a guess)" marks a value that has
				not been seen in a real PayPal file.
			</p>
			<table class="list">
				<thead>
					<tr>
						<th scope="col">Description in the PayPal file</th>
						<th scope="col">Meaning</th>
						<th scope="col">Seen in a real file</th>
					</tr>
				</thead>
				<tbody>
					{#each view.paypalTypes as type (type.description)}
						<tr>
							<td>{type.description}</td>
							<td>{typeRoles[type.role] ?? type.role}</td>
							<td>{type.confirmed ? 'Yes' : 'Not yet (a guess)'}</td>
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

	.wide {
		width: 100%;
		min-width: 240px;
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

	.folder {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 16px;
		justify-content: space-between;
		align-items: center;
		overflow-wrap: anywhere;
	}

	.actions {
		display: flex;
		gap: 8px;
	}

	.status-error {
		margin: 0;
		color: var(--error-text);
	}
</style>
