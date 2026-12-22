<!-- Import contacts: add and update people from her spreadsheet (docs/screens/contact-import.md). -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { backUpNow } from '#lib/backups.ts';
	import { appSql } from '#lib/db/sql.ts';
	import { addressText, CONTACT_FIELDS, type Address } from '#lib/domain/contact-import.ts';
	import { ContactsScreen } from '#lib/screens/contacts.svelte.ts';
	import { plural } from '#lib/screens/import.svelte.ts';

	const screen = new ContactsScreen(appSql);
	let fileInput = $state<HTMLInputElement>();

	const chooseLabel = $derived(
		{ choose: 'Choose contact file', done: 'Import another file' }[screen.step.name as string] ??
			'Choose a different file'
	);
	/** How many people "Save contacts" would add or change now. */
	const saveCount = $derived(screen.result.added.length + screen.result.updates.length);
	/** The main button is another one, such as "Save contacts". */
	const secondary = $derived(
		screen.step.name === 'done' ||
			screen.step.name === 'columns' ||
			(screen.step.name === 'preview' && saveCount > 0)
	);

	/** What tells two people with the same name apart. */
	function details(person: { subscriberNumber: string; emails: string[]; address: Address }) {
		const parts = [person.subscriberNumber, ...person.emails, addressText(person.address)];
		return parts.filter(Boolean).join(' · ') || 'no number, email or address';
	}

	async function chooseFile(event: Event & { currentTarget: HTMLInputElement }) {
		const file = event.currentTarget.files?.[0];
		// Clearing the field lets the same file be chosen again.
		event.currentTarget.value = '';
		if (file)
			await screen.chooseFile(file.name, async () => new Uint8Array(await file.arrayBuffer()));
	}
</script>

<p class="crumb"><a href={resolve('/donors')}>Back to donors</a></p>
<h1>Import contacts</h1>
<p class="muted">Nothing is saved until you choose "Save contacts".</p>

<div role="alert">
	{#if screen.error}<p class="notice error">{screen.error}</p>{/if}
</div>

<input
	bind:this={fileInput}
	type="file"
	accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
	hidden
	onchange={chooseFile}
	aria-label="Contact file"
/>

<section class="card" aria-label="Contact file">
	{#if screen.step.name === 'choose'}
		<h2 id="choose-heading">Choose file</h2>
		<p>
			The app adds everyone in your spreadsheet. It finds the people it already knows by subscriber
			number or email, and gives them the number, the email and the address in the file.
		</p>
		<p>
			Choose your contact spreadsheet, an Excel (.xlsx) or CSV file. The app reads the first sheet.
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
			{#each CONTACT_FIELDS as field (field.key)}
				<label for="column-{field.key}">{field.label}</label>
				<div>
					<select
						id="column-{field.key}"
						bind:value={screen.match[field.key]}
						disabled={screen.busy}
						aria-describedby={field.key === 'email' ? 'email-hint' : undefined}
					>
						<option value={null}>{field.required ? 'Choose a column' : 'Not in my file'}</option>
						{#each screen.step.table.columns as column (column.index)}
							<option value={column.index}>{column.label}</option>
						{/each}
					</select>
					{#if field.key === 'email'}
						<p id="email-hint" class="muted">
							PayPal payments are matched to people by email. A cell can hold more than one.
						</p>
					{/if}
				</div>
			{/each}
		</div>
		{#if !screen.matched}
			<p>Choose the columns for the subscriber number and the name to continue.</p>
		{/if}
	{:else if screen.step.name === 'preview'}
		{@const plan = screen.step.plan}
		<h2 id="preview-heading">
			{plural(saveCount, 'contact', 'contacts')} to save from {screen.step.fileName}
		</h2>
		{#if plan.same > 0}
			<p>
				{plural(plan.same, 'person already has', 'people already have')} everything in the file.
			</p>
		{/if}
		{#if plan.noName > 0}
			<p>
				{plural(plan.noName, 'row has', 'rows have')} no name.
				{plan.noName === 1 ? 'It is' : 'They are'} left out.
			</p>
		{/if}
		{#if plan.repeated.length > 0}
			<p class="notice warn">
				More than one row is for the same person, so nothing is saved for: {plan.repeated.join(
					', '
				)}. Keep one row in the spreadsheet, then choose the file again.
			</p>
		{/if}
		{#if plan.emailsLeftOut.length > 0}
			<p class="notice warn">
				These emails are on more than one row, or another person in the app has them:
				{plan.emailsLeftOut.join(', ')}. The people are saved without them. You can add an email on
				the donor's page.
			</p>
		{/if}

		{#if plan.questions.length > 0}
			<h3>Is this the same person?</h3>
			<p>
				These rows have the same name or the same email as someone in the app, but not both. An
				email stays with the person who has it. A row you do not decide is left out. You can import
				the file again later.
			</p>
			<table class="list questions">
				<thead>
					<tr>
						<th scope="col">In the file</th>
						<th scope="col">Your answer</th>
					</tr>
				</thead>
				<tbody>
					{#each plan.questions as question, index (index)}
						<tr>
							<td>
								{question.row.name}
								<div class="muted small">{details(question.row)}</div>
								<div class="small">
									{question.foundBy === 'email' ? 'Same email, different name' : 'Same name'}
								</div>
							</td>
							<td>
								<select
									aria-label="Answer for {question.row.name}, {details(question.row)}"
									bind:value={screen.answers[index]}
									disabled={screen.busy}
								>
									<option value={null}>Decide later</option>
									{#each question.donors as donor (donor.id)}
										<option value={donor.id} disabled={screen.isTaken(donor.id, index)}>
											Same person as {donor.name}, {details(donor)}
										</option>
									{/each}
									<option value="new">A new contact</option>
								</select>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}

		{#if plan.updates.length > 0}
			<h3>{plural(plan.updates.length, 'person', 'people')} in the app with new details</h3>
			<p>Check that both names are the same person. The name in the app does not change.</p>
			<table class="list">
				<thead>
					<tr>
						<th scope="col">In the app</th>
						<th scope="col">Name in the file</th>
						<th scope="col">Found by</th>
						<th scope="col">New details</th>
					</tr>
				</thead>
				<tbody>
					{#each plan.updates as update (update.donor.id)}
						<tr>
							<td>{update.donor.name}</td>
							<td>{update.nameInFile}</td>
							<td>{update.foundBy === 'number' ? 'Subscriber number' : 'Email'}</td>
							<td>
								{#if update.subscriberNumber}
									<div>Subscriber number: {update.subscriberNumber}</div>
								{/if}
								{#if update.emails.length > 0}<div>Email: {update.emails.join(', ')}</div>{/if}
								{#if update.address}
									<div>Address: {addressText(update.address)}</div>
									{#if addressText(update.donor.address)}
										<div class="muted small">
											Replaces: {addressText(update.donor.address)}
										</div>
									{/if}
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}

		{#if plan.added.length > 0}
			<h3>{plural(plan.added.length, 'new contact', 'new contacts')}</h3>
			<details>
				<summary>Show the new contacts</summary>
				<table class="list">
					<thead>
						<tr>
							<th scope="col">Name</th>
							<th scope="col">Subscriber number</th>
							<th scope="col">Email</th>
							<th scope="col">Address</th>
						</tr>
					</thead>
					<tbody>
						{#each plan.added as row, index (index)}
							<tr>
								<td>{row.name}</td>
								<td>{row.subscriberNumber}</td>
								<td>{row.emails.join(', ')}</td>
								<td>{addressText(row.address)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</details>
		{/if}
	{:else}
		<p class="notice ok" role="status">
			{plural(screen.step.added, 'contact', 'contacts')} added.
			{plural(screen.step.updated, 'person', 'people')} updated.
		</p>
	{/if}

	<div class="actions">
		{#if screen.step.name === 'preview' && saveCount > 0}
			<button
				type="button"
				class="button"
				disabled={screen.busy}
				onclick={() => screen.runImport(backUpNow)}
			>
				Save contacts
			</button>
		{:else if screen.step.name === 'columns'}
			<button
				type="button"
				class="button"
				disabled={screen.busy || !screen.matched}
				onclick={() => screen.preview()}
			>
				Show the contacts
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

	h3 {
		margin: 20px 0 6px;
	}

	summary {
		cursor: pointer;
	}

	/* A long answer must not make the table wider than the card. */
	.questions {
		table-layout: fixed;
	}

	.questions select {
		width: 100%;
	}

	.small {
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
