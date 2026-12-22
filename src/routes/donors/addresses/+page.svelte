<!-- Import addresses: match her spreadsheet to donors by subscriber number (docs/screens/address-import.md). -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { backUpNow } from '#lib/backups.ts';
	import { appSql } from '#lib/db/sql.ts';
	import { ADDRESS_FIELDS, addressText } from '#lib/domain/address-import.ts';
	import { AddressesScreen } from '#lib/screens/addresses.svelte.ts';
	import { plural } from '#lib/screens/import.svelte.ts';

	const screen = new AddressesScreen(appSql);
	let fileInput = $state<HTMLInputElement>();

	const chooseLabel = $derived(
		{ choose: 'Choose address file', done: 'Import another file' }[screen.step.name as string] ??
			'Choose a different file'
	);
	/** The main button is another one, such as "Save addresses". */
	const secondary = $derived(
		screen.step.name === 'done' ||
			screen.step.name === 'columns' ||
			(screen.step.name === 'preview' && screen.step.plan.changes.length > 0)
	);

	async function chooseFile(event: Event & { currentTarget: HTMLInputElement }) {
		const file = event.currentTarget.files?.[0];
		// Clearing the field lets the same file be chosen again.
		event.currentTarget.value = '';
		if (file)
			await screen.chooseFile(file.name, async () => new Uint8Array(await file.arrayBuffer()));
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
	accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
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
			Choose your address spreadsheet, an Excel (.xlsx) or CSV file. The app reads the first sheet.
			The first row must have the headings.
		</p>
	{:else if screen.step.name === 'unreadable-letters'}
		<p class="notice error" role="alert">
			Some letters in this file cannot be read, such as é or ñ.
		</p>
		<p>Nothing was saved. Save the spreadsheet as an Excel (.xlsx) file and choose the new file.</p>
	{:else if screen.step.name === 'columns'}
		<h2 id="columns-heading">Match the columns in {screen.step.fileName}</h2>
		<p>
			For each field in the app, choose the column in your file. The app already chose the columns
			whose heading is the same.
		</p>
		<div class="columns">
			{#each ADDRESS_FIELDS as field (field.key)}
				<label for="column-{field.key}">{field.label}</label>
				<div>
					<select
						id="column-{field.key}"
						bind:value={screen.match[field.key]}
						disabled={screen.busy}
						aria-describedby={field.key === 'name' ? 'name-hint' : undefined}
					>
						<option value={null}>{field.required ? 'Choose a column' : 'Not in my file'}</option>
						{#each screen.step.table.columns as column (column.index)}
							<option value={column.index}>{column.label}</option>
						{/each}
					</select>
					{#if field.key === 'name'}
						<p id="name-hint" class="muted">
							Not saved. It helps you check that each address belongs to the right donor.
						</p>
					{/if}
				</div>
			{/each}
		</div>
		{#if !screen.matched}
			<p>Choose the columns for the subscriber number and address line 1 to continue.</p>
		{/if}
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
		{:else if screen.step.name === 'columns'}
			<button
				type="button"
				class="button"
				disabled={screen.busy || !screen.matched}
				onclick={() => screen.preview()}
			>
				Show the addresses
			</button>
		{:else if screen.step.name === 'done'}
			<a class="button" href={resolve('/donors')}>Back to donors</a>
		{/if}
		{#if screen.step.name === 'preview'}
			<button
				type="button"
				class="button secondary"
				disabled={screen.busy}
				onclick={() => {
					screen.changeColumns();
				}}
			>
				Change the columns
			</button>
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

	.columns {
		display: grid;
		grid-template-columns: max-content minmax(0, 320px);
		gap: 10px 16px;
		align-items: baseline;
	}

	.columns select {
		width: 100%;
	}

	.columns p {
		margin: 4px 0 0;
		font-size: 13px;
	}

	.actions {
		margin-top: 16px;
	}
</style>
