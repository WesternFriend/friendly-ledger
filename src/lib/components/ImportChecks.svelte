<script lang="ts">
	// "Import checks" on a deposit of Record checks (docs/screens/checks.md, "Import checks").
	import { CHECK_FIELDS } from '#lib/domain/check-import.ts';
	import { CheckFile } from '#lib/screens/check-file.svelte.ts';
	import type { ChecksScreen } from '#lib/screens/checks.svelte.ts';

	interface Props {
		screen: ChecksScreen;
	}

	let { screen }: Props = $props();

	const file = new CheckFile((checks) => {
		screen.addImported(checks);
	});
	let fileInput = $state<HTMLInputElement>();
	let dialog = $state<HTMLDialogElement>();

	async function chooseFile(event: Event & { currentTarget: HTMLInputElement }) {
		const chosen = event.currentTarget.files?.[0];
		// Clearing the field lets the same file be chosen again.
		event.currentTarget.value = '';
		if (!chosen) return;
		const read = async () => new Uint8Array(await chosen.arrayBuffer());
		if (await file.choose(chosen.name, read)) dialog?.showModal();
	}

	function add() {
		file.add();
		dialog?.close();
	}
</script>

<div class="import">
	<input
		bind:this={fileInput}
		type="file"
		accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
		hidden
		onchange={chooseFile}
		aria-label="Check file"
	/>
	<button
		type="button"
		class="button secondary"
		disabled={screen.busy}
		onclick={() => fileInput?.click()}
	>
		Import checks
	</button>
	<span class="muted">
		Adds the checks of this deposit from an Excel (.xlsx) or CSV file. The first row must have the
		headings.
	</span>
</div>

<div role="alert">
	{#if file.error}<p class="notice error">{file.error}</p>{/if}
</div>
<div role="status">
	{#if file.added}<p class="notice ok">{file.added}</p>{/if}
</div>

<dialog
	bind:this={dialog}
	aria-labelledby="check-columns-heading"
	onclose={() => {
		file.open = null;
	}}
>
	{#if file.open}
		<h2 id="check-columns-heading">Match the columns in {file.open.name}</h2>
		<p>For each field in the app, choose the column in your file.</p>
		<div class="columns">
			{#each CHECK_FIELDS as field (field.key)}
				<label for="check-column-{field.key}">{field.label}</label>
				<select id="check-column-{field.key}" bind:value={file.match[field.key]}>
					<option value={null}>{field.required ? 'Choose a column' : 'Not in my file'}</option>
					{#each file.open.table.columns as column (column.index)}
						<option value={column.index}>{column.label}</option>
					{/each}
				</select>
			{/each}
		</div>
		<p class="muted">
			{file.matched
				? 'Nothing is saved until you save the deposit.'
				: 'Choose the columns for the date, the name and the amount to continue.'}
		</p>
		<div class="actions">
			<button
				type="button"
				class="button"
				disabled={!file.matched || file.checks.length === 0}
				onclick={add}
			>
				Add {file.checks.length === 1 ? '1 check' : `${file.checks.length} checks`}
			</button>
			<button type="button" class="button secondary" onclick={() => dialog?.close()}>
				Cancel
			</button>
		</div>
	{/if}
</dialog>

<style>
	.import {
		display: flex;
		align-items: center;
		gap: 12px;
		margin-bottom: 14px;
	}

	.columns {
		display: grid;
		grid-template-columns: max-content minmax(0, 320px);
		gap: 10px 16px;
		align-items: baseline;
	}
</style>
