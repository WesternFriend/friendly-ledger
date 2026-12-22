<!-- Import addresses: match her spreadsheet to donors by subscriber number (docs/screens/address-import.md). -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { backUpNow } from '#lib/backups.ts';
	import { appSql } from '#lib/db/sql.ts';
	import { addressText, OPTIONAL_HEADINGS, REQUIRED_HEADINGS } from '#lib/domain/address-csv.ts';
	import { AddressesScreen } from '#lib/screens/addresses.svelte.ts';
	import { plural } from '#lib/screens/import.svelte.ts';

	const screen = new AddressesScreen(appSql);
	let fileInput = $state<HTMLInputElement>();

	const chooseLabel = $derived(
		{ choose: 'Choose address file', done: 'Import another file' }[screen.step.name as string] ??
			'Choose a different file'
	);
	/** The main button is another one: "Save addresses" or "Back to donors". */
	const secondary = $derived(
		screen.step.name === 'done' ||
			(screen.step.name === 'preview' && screen.step.plan.changes.length > 0)
	);

	async function chooseFile(event: Event & { currentTarget: HTMLInputElement }) {
		const file = event.currentTarget.files?.[0];
		// Clearing the field lets the same file be chosen again.
		event.currentTarget.value = '';
		if (file) await screen.chooseFile(file.name, () => file.text());
	}
</script>

<p class="crumb"><a href={resolve('/donors')}>Back to donors</a></p>
<h1>Import addresses</h1>
<p class="muted">Nothing is saved until you choose "Save addresses".</p>

<div role="alert">
	{#if screen.error}<p class="notice error">{screen.error}</p>{/if}
</div>

<input
	bind:this={fileInput}
	type="file"
	accept=".csv,text/csv"
	hidden
	onchange={chooseFile}
	aria-label="Address file"
/>

<section class="card" aria-label="Address file">
	{#if screen.step.name === 'choose'}
		<h2 id="choose-heading">Choose file</h2>
		<p>
			The app finds each donor by subscriber number. First type the number on the donor's page, for
			every donor who needs an address.
		</p>
		<p>
			Save your address spreadsheet as a CSV file. In Excel, choose "CSV UTF-8". The first row must
			have these headings, in any order: {REQUIRED_HEADINGS.join(', ')}.
		</p>
		<p>The app also uses these headings when they are there: {OPTIONAL_HEADINGS.join(', ')}.</p>
	{:else if screen.step.name === 'missing-columns'}
		<p class="notice error" role="alert">
			{screen.step.columns.length === 1
				? 'This file has no column named:'
				: 'This file has no columns named:'}
			{screen.step.columns.join(', ')}.
		</p>
		<p>
			Nothing was saved. Change the headings in the first row of your spreadsheet, save it as CSV
			again, and choose the new file.
		</p>
	{:else if screen.step.name === 'unreadable-letters'}
		<p class="notice error" role="alert">
			Some letters in this file cannot be read, such as é or ñ.
		</p>
		<p>Nothing was saved. In Excel, save the spreadsheet as "CSV UTF-8" and choose the new file.</p>
	{:else if screen.step.name === 'preview'}
		{@const plan = screen.step.plan}
		<h2 id="preview-heading">
			{plural(plan.changes.length, 'address', 'addresses')} to save from {screen.step.fileName}
		</h2>
		{#if plan.same > 0}
			<p>
				{plural(plan.same, 'donor already has', 'donors already have')} the address in the file.
			</p>
		{/if}
		{#if plan.notInApp > 0}
			<p>
				{plural(plan.notInApp, 'row has', 'rows have')} a number that no donor in the app has.
				{plan.notInApp === 1 ? 'It is' : 'They are'} left out.
			</p>
		{/if}
		{#if plan.noAddress.length > 0}
			<p>No street address in the file, so nothing changes for: {plan.noAddress.join(', ')}.</p>
		{/if}
		{#if plan.repeated.length > 0}
			<p class="notice warn">
				The subscriber number is on more than one row, so nothing changes for: {plan.repeated.join(
					', '
				)}. Keep one row in the spreadsheet, then choose the file again.
			</p>
		{/if}
		{#if plan.changes.length > 0}
			<p>Check that each name and address belong together.</p>
			<table class="list">
				<thead>
					<tr>
						<th scope="col">Donor</th>
						<th scope="col">Subscriber number</th>
						<th scope="col">Name in the file</th>
						<th scope="col">Address now</th>
						<th scope="col">Address in the file</th>
					</tr>
				</thead>
				<tbody>
					{#each plan.changes as change (change.donorId)}
						<tr>
							<td>{change.donorName}</td>
							<td>{change.subscriberNumber}</td>
							<td>{change.nameInFile}</td>
							<td>{addressText(change.before) || 'No address'}</td>
							<td>{addressText(change.after)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}
	{:else}
		<p class="notice ok" role="status">
			{plural(screen.step.count, 'address', 'addresses')} saved.
		</p>
	{/if}

	<div class="actions">
		{#if screen.step.name === 'preview' && screen.step.plan.changes.length > 0}
			<button
				type="button"
				class="button"
				disabled={screen.busy}
				onclick={() => screen.runImport(backUpNow)}
			>
				Save addresses
			</button>
		{:else if screen.step.name === 'done'}
			<a class="button" href={resolve('/donors')}>Back to donors</a>
		{/if}
		<button
			type="button"
			class={['button', secondary && 'secondary']}
			disabled={screen.busy}
			onclick={() => fileInput?.click()}
		>
			{chooseLabel}
		</button>
	</div>
</section>

<style>
	.crumb {
		margin: 0 0 6px;
		font-size: 13px;
	}

	.actions {
		margin-top: 16px;
	}
</style>
