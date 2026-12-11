<script lang="ts">
	import { onMount, tick } from 'svelte';
	import {
		deleteBatch,
		listBatches,
		loadBatch,
		loadCheckChoices,
		loadSavedChecks,
		saveBatch,
		type BatchSummary,
		type CheckChoices,
		type DonorOption
	} from '#lib/db/checks.ts';
	import { appSql } from '#lib/db/sql.ts';
	import {
		balanceLabel,
		batchBalance,
		donorKey,
		opensAsOther,
		parseCheckAmount,
		readCheckRow,
		repeatLine,
		repeatNotes,
		rowIdentity,
		saveBlocker,
		SPLIT,
		whoQuestion,
		type CheckDraft,
		type CheckEntry,
		type SavedCheck
	} from '#lib/domain/checks.ts';
	import { formatDate } from '#lib/domain/import-plan.ts';
	import { formatCents } from '#lib/domain/money.ts';

	interface Row extends CheckDraft {
		key: number;
		/** True while "Other account…" is chosen: the row then shows every income account. */
		other: boolean;
	}

	const OTHER = 'other';

	interface Draft {
		id: number | null;
		depositDate: string;
		expected: string;
		rows: Row[];
	}

	let batches = $state.raw<BatchSummary[]>([]);
	let choices = $state.raw<CheckChoices | null>(null);
	/** The saved checks with a number, for the note about a check entered twice. */
	let savedChecks = $state.raw<SavedCheck[]>([]);
	let draft = $state<Draft | null>(null);
	let loaded = $state(false);
	let busy = $state(false);
	let error = $state('');
	let saved = $state('');
	let deleteDialog = $state<HTMLDialogElement>();
	let nextKey = 0;
	/** Escape hides the tip of the "?" until the pointer or the focus comes back. */
	let tipHidden = $state(false);

	// Escape hides the tip of the "?", wherever the focus is (WCAG 1.4.13).
	function hideTipOnEscape(event: KeyboardEvent) {
		if (event.key === 'Escape') tipHidden = true;
	}

	const EXPECTED_HELP =
		'Type the deposit total from the bank statement, if you have it. The app adds up the checks you enter and compares the two, so a missing check or a typing mistake shows before you save. Without it, the deposit is saved but not compared.';
	/** Date fields left half typed (the value stays empty until the date is whole). */
	let halfTyped = $state<Record<string, boolean>>({});

	/** True for a date field with nothing typed: it then hides the gray date WebKit draws. */
	function looksEmpty(field: string, value: string): boolean {
		return value === '' && halfTyped[field] !== true;
	}

	function noteHalfTyped(field: string, input: HTMLInputElement) {
		halfTyped[field] = input.validity.badInput;
	}

	function describe(problem: unknown): string {
		return problem instanceof Error ? problem.message : 'Close the app and open it again.';
	}

	async function refresh() {
		[batches, choices, savedChecks] = await Promise.all([
			listBatches(appSql),
			loadCheckChoices(appSql),
			loadSavedChecks(appSql)
		]);
	}

	onMount(async () => {
		try {
			await refresh();
		} catch (problem) {
			error = `The checks could not be read. ${describe(problem)}`;
		} finally {
			loaded = true;
		}
	});

	// The choice starts empty: the editor makes it for every check (decision D44).
	function blankRow(): Row {
		nextKey += 1;
		return {
			key: nextKey,
			id: null,
			date: '',
			donor: '',
			donorChoice: '',
			number: '',
			amount: '',
			accountCode: '',
			other: false
		};
	}

	function toRow(entry: CheckEntry): Row {
		nextKey += 1;
		return {
			key: nextKey,
			id: entry.id,
			donorChoice: entry.donorChoice === null ? '' : String(entry.donorChoice),
			date: entry.dateLocal,
			donor: entry.donorName,
			number: entry.checkNumber ?? '',
			amount: formatCents(entry.amountCents).replace('$', ''),
			accountCode: entry.accountCode,
			// An account with no plain-word choice opens as "Other account…".
			other: opensAsOther(entry.accountCode, choices?.uses ?? [])
		};
	}

	/** What the menu "What it was for" shows for a row. */
	function useOf(row: Row): string {
		return row.other ? OTHER : row.accountCode;
	}

	function pickUse(row: Row, value: string) {
		row.other = value === OTHER;
		row.accountCode = value === OTHER ? '' : value;
	}

	/** The account under the choice: "420 · Contributions- Individuals". */
	function accountLine(row: Row): string {
		if (row.accountCode === SPLIT) return 'Saved as "Needs your decision".';
		const use = (choices?.uses ?? []).find((entry) => entry.code === row.accountCode);
		return use && !row.other ? `${use.code} · ${use.name}` : '';
	}

	async function focusRow(key: number) {
		await tick();
		document.getElementById(`check-date-${key}`)?.focus();
	}

	function startBatch() {
		error = '';
		saved = '';
		halfTyped = {};
		draft = { id: null, depositDate: '', expected: '', rows: [blankRow()] };
		void tick().then(() => document.getElementById('deposit-date')?.focus());
	}

	async function openBatch(id: number) {
		halfTyped = {};
		error = '';
		saved = '';
		try {
			const batch = await loadBatch(appSql, id);
			if (!batch) return;
			draft = {
				id,
				depositDate: batch.depositDate,
				expected:
					batch.expectedCents === null ? '' : formatCents(batch.expectedCents).replace('$', ''),
				rows: batch.entries.map((entry) => toRow(entry))
			};
		} catch (problem) {
			error = `The deposit could not be opened. ${describe(problem)}`;
		}
	}

	function addRow() {
		if (!draft) return;
		const row = blankRow();
		draft.rows.push(row);
		void focusRow(row.key);
	}

	function removeRow(key: number) {
		if (!draft) return;
		draft.rows = draft.rows.filter((row) => row.key !== key);
	}

	// Enter moves to the next row, and adds one after the last row.
	function onRowKey(event: KeyboardEvent, index: number) {
		if (event.key !== 'Enter' || !draft) return;
		if (event.target instanceof HTMLButtonElement) return;
		event.preventDefault();
		const next = draft.rows[index + 1];
		if (next) void focusRow(next.key);
		else addRow();
	}

	// The donors with the name typed on a row. Two or more: the editor chooses (examples D5).
	function sameName(name: string): DonorOption[] {
		const key = donorKey(name);
		return key === ''
			? []
			: (choices?.donors ?? []).filter((donor) => donorKey(donor.name) === key);
	}

	const donorNames = $derived([
		...new Map((choices?.donors ?? []).map((donor) => [donorKey(donor.name), donor.name])).values()
	]);

	/** "Existing donor", "Organization" or "New donor". Empty while she still has to choose. */
	function donorTag(row: Row): string {
		const matches = sameName(row.donor);
		if (row.donor.trim() === '' || (matches.length > 1 && row.donorChoice === '')) return '';
		if (row.donorChoice === 'new') return 'New donor';
		const donor = matches.find((entry) => String(entry.id) === row.donorChoice) ?? matches[0];
		if (!donor) return 'New donor';
		return donor.organization ? 'Organization' : 'Existing donor';
	}

	const read = $derived(
		draft ? draft.rows.map((row) => readCheckRow(row, sameName(row.donor).length)) : []
	);
	/** The note under each row about a check that may be entered twice (examples D7). */
	const repeats = $derived(
		draft
			? repeatNotes(
					draft.rows.map((row) => rowIdentity(row, sameName(row.donor))),
					savedChecks,
					draft.id
				)
			: []
	);
	/** The line beside Save while a check may be entered twice. */
	const repeatWarning = $derived(
		repeatLine(repeats.flatMap((note, index) => (note === null ? [] : [index + 1])))
	);
	const entries = $derived(read.flatMap((row) => (row.kind === 'ok' ? [row.entry] : [])));
	const expectedCents = $derived(draft ? parseCheckAmount(draft.expected) : null);
	/** True while "Deposit on bank statement" holds text that is not an amount. */
	const expectedInvalid = $derived(
		draft !== null && draft.expected.trim() !== '' && expectedCents === null
	);
	const balance = $derived(
		batchBalance(
			expectedCents,
			entries.map((entry) => entry.amountCents)
		)
	);
	/** Why Save is disabled, or null when the deposit can be saved. */
	const blocker = $derived(
		draft
			? saveBlocker({ depositDate: draft.depositDate, expected: draft.expected, rows: read })
			: null
	);
	const canSave = $derived(!busy && draft !== null && blocker === null);

	async function save() {
		if (!draft || !canSave) return;
		busy = true;
		error = '';
		try {
			await saveBatch(appSql, {
				id: draft.id,
				depositDate: draft.depositDate,
				expectedCents,
				entries
			});
			const count = entries.length === 1 ? '1 check' : `${entries.length} checks`;
			saved = `Saved the deposit of ${formatDate(draft.depositDate)}: ${count}, ${formatCents(balance.totalCents)}.`;
			draft = null;
			await refresh();
		} catch (problem) {
			error = `The deposit was not saved. ${describe(problem)}`;
		} finally {
			busy = false;
		}
	}

	async function remove() {
		const id = draft?.id ?? null;
		if (!draft || id === null) return;
		busy = true;
		error = '';
		try {
			await deleteBatch(appSql, id);
			saved = `Deleted the deposit of ${formatDate(draft.depositDate)}.`;
			draft = null;
			await refresh();
		} catch (problem) {
			error = `The deposit was not deleted. ${describe(problem)}`;
		} finally {
			busy = false;
			deleteDialog?.close();
		}
	}
</script>

<svelte:window onkeydown={hideTipOnEscape} />

{#if draft}
	<header class="top">
		<div>
			<h1>Record checks</h1>
			<h2>
				{draft.id === null || draft.depositDate === ''
					? 'New deposit'
					: `Deposit of ${formatDate(draft.depositDate)}`}
			</h2>
			<p class="muted">
				Enter each check from the stack. Tab moves to the next field. Enter adds a new row.
			</p>
		</div>
		<div class="deposit">
			<label>
				Deposit date
				<input
					id="deposit-date"
					type="date"
					class={{ empty: looksEmpty('deposit', draft.depositDate) }}
					onblur={(event) => {
						noteHalfTyped('deposit', event.currentTarget);
					}}
					bind:value={draft.depositDate}
				/>
			</label>
			<div class="field">
				<span class="field-label">
					<label for="deposit-expected">Deposit on bank statement (optional)</label>
					<span
						class={['help', { hidden: tipHidden }]}
						role="presentation"
						onpointerenter={() => (tipHidden = false)}
					>
						<button
							type="button"
							aria-label="About Deposit on bank statement"
							aria-describedby="expected-help"
							onfocus={() => (tipHidden = false)}
						>
							?
						</button>
						<span id="expected-help" role="tooltip">{EXPECTED_HELP}</span>
					</span>
				</span>
				<input
					id="deposit-expected"
					type="text"
					class="money"
					inputmode="decimal"
					placeholder="0.00"
					aria-describedby="expected-help"
					bind:value={draft.expected}
					aria-invalid={expectedInvalid}
				/>
			</div>
		</div>
	</header>

	<div
		class={['band', { ok: balance.matches === true, warn: balance.matches === false }]}
		role="status"
	>
		<div>
			<span class="label">Checks entered</span>
			<span class="figure">{formatCents(balance.totalCents)}</span>
		</div>
		<!-- Text that is not an amount: the line beside Save asks for one instead. -->
		{#if !expectedInvalid}
			<p>
				<strong>{balance.matches === true ? '✓' : ''} {balance.title}</strong>
				{balance.text}
			</p>
		{/if}
	</div>

	{#if error}
		<p class="notice error" role="alert">{error}</p>
	{/if}

	<section class="card checks" aria-label="Checks">
		<table class="list">
			<thead>
				<tr>
					<th scope="col">Date on the check</th>
					<th scope="col">Check no.</th>
					<th scope="col">Name on the check</th>
					<th scope="col" class="amount">Amount</th>
					<th scope="col">What it was for</th>
					<th scope="col"><span class="visually-hidden">Remove</span></th>
				</tr>
			</thead>
			<tbody>
				{#each draft.rows as row, index (row.key)}
					{@const state = read[index]}
					{@const position = index + 1}
					<tr
						onkeydown={(event) => {
							onRowKey(event, index);
						}}
					>
						<td>
							<input
								id={`check-date-${row.key}`}
								type="date"
								class={['date', { empty: looksEmpty(`row-${row.key}`, row.date) }]}
								onblur={(event) => {
									noteHalfTyped(`row-${row.key}`, event.currentTarget);
								}}
								aria-label={`Check ${position}: date on the check`}
								bind:value={row.date}
							/>
						</td>
						<td>
							<input
								type="text"
								class="number"
								aria-label={`Check ${position}: check number`}
								bind:value={row.number}
							/>
						</td>
						<td>
							<span class="donor">
								<input
									type="text"
									list="donor-names"
									placeholder="Start typing a name"
									aria-label={`Check ${position}: name on the check`}
									bind:value={row.donor}
									oninput={() => {
										// Another name is another donor: the earlier choice no longer holds.
										row.donorChoice = '';
									}}
								/>
								{#if donorTag(row) !== ''}
									<span class={['tag', { known: donorTag(row) !== 'New donor' }]}>
										{donorTag(row)}
									</span>
								{/if}
							</span>
						</td>
						<td class="amount">
							<input
								type="text"
								class="money"
								inputmode="decimal"
								placeholder="0.00"
								aria-label={`Check ${position}: amount`}
								bind:value={row.amount}
							/>
						</td>
						<td>
							<select
								aria-label={`Check ${position}: what it was for`}
								value={useOf(row)}
								onchange={(event) => {
									pickUse(row, event.currentTarget.value);
								}}
							>
								<option value="">Choose…</option>
								{#each choices?.uses ?? [] as use (use.code)}
									<option value={use.code}>{use.label}</option>
								{/each}
								<option value={OTHER}>Other account…</option>
								<option value={SPLIT}>Split… (decide in Categorize)</option>
							</select>
							{#if row.other}
								<select
									class="other"
									aria-label={`Check ${position}: account`}
									bind:value={row.accountCode}
								>
									<option value="">Choose an account</option>
									{#each choices?.accounts ?? [] as account (account.code)}
										<option value={account.code}>{account.code} · {account.name}</option>
									{/each}
								</select>
							{:else if accountLine(row) !== ''}
								<span class="muted account">{accountLine(row)}</span>
							{/if}
						</td>
						<td>
							<button
								type="button"
								class="button quiet"
								aria-label={`Remove check ${position}`}
								onclick={() => {
									removeRow(row.key);
								}}
							>
								Remove
							</button>
						</td>
					</tr>
					{#if sameName(row.donor).length > 1}
						{@const namesakes = sameName(row.donor)}
						<tr class={['who', { open: row.donorChoice === '' }]}>
							<td colspan="6">
								<fieldset>
									<legend>{whoQuestion(row.donor, namesakes.length)}</legend>
									{#each namesakes as donor (donor.id)}
										<label>
											<input
												type="radio"
												name={`who-${row.key}`}
												value={String(donor.id)}
												bind:group={row.donorChoice}
											/>
											{donor.name}
											<span class="muted">{donor.hint}</span>
										</label>
									{/each}
									<label>
										<input
											type="radio"
											name={`who-${row.key}`}
											value="new"
											bind:group={row.donorChoice}
										/>
										A new donor
									</label>
								</fieldset>
							</td>
						</tr>
					{/if}
					{#if repeats[index]}
						<tr class="row-note">
							<td colspan="6">⚠ Check {position}: {repeats[index]}</td>
						</tr>
					{/if}
					{#if state?.kind === 'error' && state.who === undefined}
						<tr class="row-error">
							<td colspan="6">⚠ Check {position}: {state.message}</td>
						</tr>
					{/if}
				{/each}
			</tbody>
		</table>
		<datalist id="donor-names">
			{#each donorNames as name (name)}
				<option value={name}></option>
			{/each}
		</datalist>
		<button type="button" class="button secondary add" onclick={addRow}>Add a check</button>
	</section>

	<div class="actions">
		<button
			type="button"
			class={['button', { secondary: balance.matches === false || repeatWarning !== null }]}
			disabled={!canSave}
			onclick={save}
		>
			{balance.matches === false || repeatWarning !== null ? 'Save anyway' : 'Save checks'}
		</button>
		<button type="button" class="button secondary" disabled={busy} onclick={() => (draft = null)}>
			Cancel
		</button>
		{#if draft.id !== null}
			<button
				type="button"
				class="button quiet"
				disabled={busy}
				onclick={() => deleteDialog?.showModal()}
			>
				Delete this deposit
			</button>
		{/if}
		<span class="muted">
			{#if blocker !== null}
				{blocker}
			{:else if repeatWarning !== null}
				{repeatWarning}
			{:else}
				Checks with one choice are confirmed when saved. "Split…" checks go to Categorize.
			{/if}
		</span>
	</div>

	<dialog bind:this={deleteDialog} aria-labelledby="delete-heading">
		<h2 id="delete-heading">Delete this deposit?</h2>
		<p>The deposit and its checks are removed. This cannot be undone.</p>
		<div class="actions">
			<button type="button" class="button" disabled={busy} onclick={remove}>Delete deposit</button>
			<button type="button" class="button secondary" onclick={() => deleteDialog?.close()}>
				Keep it
			</button>
		</div>
	</dialog>
{:else}
	<header class="top">
		<div>
			<h1>Record checks</h1>
			<p class="muted">
				Enter the checks of one bank deposit together. The app compares them with the deposit on the
				bank statement.
			</p>
		</div>
		<button
			type="button"
			class="button"
			disabled={!loaded || choices === null}
			onclick={startBatch}
		>
			New deposit
		</button>
	</header>

	{#if error}
		<p class="notice error" role="alert">{error}</p>
	{/if}
	{#if saved}
		<p class="notice ok" role="status">✓ {saved}</p>
	{/if}

	{#if !loaded}
		<p class="muted">Loading…</p>
	{:else if batches.length === 0}
		<p class="card">No deposits yet. Start one with New deposit.</p>
	{:else}
		<section class="card" aria-labelledby="batches-heading">
			<h2 id="batches-heading">Deposits</h2>
			<table class="list">
				<thead>
					<tr>
						<th scope="col">Deposit date</th>
						<th scope="col" class="amount">Checks</th>
						<th scope="col" class="amount">Checks entered</th>
						<th scope="col" class="amount">Bank statement</th>
						<th scope="col">Compared</th>
						<th scope="col"><span class="visually-hidden">Open</span></th>
					</tr>
				</thead>
				<tbody>
					{#each batches as batch (batch.id)}
						{@const compared = batch.expectedCents !== null}
						{@const matches = batch.totalCents === batch.expectedCents}
						<tr>
							<td>{formatDate(batch.depositDate)}</td>
							<td class="amount">{batch.checks}</td>
							<td class="amount">{formatCents(batch.totalCents)}</td>
							<td class="amount">
								{batch.expectedCents === null ? 'Not entered' : formatCents(batch.expectedCents)}
							</td>
							<td class={{ matches: compared && matches, off: compared && !matches }}>
								{#if compared}{matches ? '✓' : '⚠'}{/if}
								{balanceLabel(batch.expectedCents, batch.totalCents)}
							</td>
							<td>
								<button
									type="button"
									class="button quiet"
									aria-label={`Open the deposit of ${formatDate(batch.depositDate)}`}
									onclick={() => openBatch(batch.id)}
								>
									Open
								</button>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</section>
	{/if}
{/if}

<style>
	.top {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 24px;
		margin-bottom: 18px;
	}

	.top p {
		margin: 4px 0 0;
	}

	.deposit {
		display: flex;
		gap: 12px;
	}

	.deposit label,
	.deposit .field {
		display: grid;
		gap: 4px;
		font-size: 12px;
		font-weight: 600;
		color: var(--text-muted);
	}

	.deposit input {
		padding: 8px 10px;
		font: inherit;
		font-size: 15px;
		color: var(--text);
		background: var(--bg);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
	}

	.field-label {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.help {
		position: relative;
	}

	.help button {
		width: 18px;
		height: 18px;
		padding: 0;
		font: inherit;
		font-size: 11px;
		font-weight: 700;
		line-height: 1;
		color: var(--text-muted);
		background: transparent;
		border: 1px solid var(--border-strong);
		border-radius: 50%;
		cursor: help;
	}

	.help [role='tooltip'] {
		position: absolute;
		top: calc(100% + 6px);
		right: 0;
		z-index: 2;
		display: none;
		width: 280px;
		padding: 10px 12px;
		font-size: 13px;
		font-weight: 400;
		line-height: 1.4;
		color: var(--text);
		background: var(--surface);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
	}

	.help:not(.hidden):hover [role='tooltip'],
	.help:not(.hidden):focus-within [role='tooltip'] {
		display: block;
	}

	.deposit input.money {
		width: 140px;
	}

	input.money {
		text-align: right;
	}

	/* An empty date field in the app's WebKit shows today's date in gray, which reads as a
	   date already entered. Hide it until the field has focus, so an empty field looks empty. */
	input.empty:not(:focus),
	input.empty:not(:focus)::-webkit-datetime-edit,
	input.empty:not(:focus)::-webkit-datetime-edit-month-field,
	input.empty:not(:focus)::-webkit-datetime-edit-day-field,
	input.empty:not(:focus)::-webkit-datetime-edit-year-field,
	input.empty:not(:focus)::-webkit-datetime-edit-text {
		color: transparent;
		-webkit-text-fill-color: transparent;
	}

	input[aria-invalid='true'] {
		border-color: var(--error-text);
	}

	.band {
		display: flex;
		align-items: center;
		gap: 24px;
		margin-bottom: 18px;
		padding: 14px 18px;
		border-radius: var(--radius-card);
		background: var(--accent-soft);
	}

	.band.ok {
		background: var(--ok-bg);
		color: var(--ok-text);
	}

	.band.warn {
		background: var(--warn-bg);
		color: var(--warn-text);
	}

	.band div {
		display: grid;
	}

	.band .label {
		font-size: 12px;
		font-weight: 600;
	}

	.band .figure {
		font-size: 22px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}

	.band p {
		flex: 1;
		margin: 0;
		padding-left: 20px;
		border-left: 1px solid var(--border-strong);
	}

	.checks {
		padding: 0 0 14px;
		overflow: hidden;
	}

	.checks td {
		vertical-align: middle;
	}

	.checks input,
	.checks select {
		width: 100%;
		box-sizing: border-box;
	}

	.checks input.date {
		width: 150px;
	}

	.checks input.number {
		width: 90px;
	}

	.checks input.money {
		width: 120px;
	}

	.donor {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.top h2 {
		margin: 10px 0 0;
	}

	.account {
		display: block;
		margin-top: 3px;
		font-size: 12px;
	}

	.other {
		margin-top: 6px;
	}

	.who td {
		padding-top: 0;
	}

	.who fieldset {
		display: grid;
		gap: 8px;
		margin: 0;
		padding: 12px 14px;
		border: 1px solid var(--border);
		border-radius: var(--radius);
	}

	.who.open fieldset {
		background: var(--warn-bg);
		border-color: transparent;
	}

	.who legend {
		float: left;
		padding: 0;
		font-weight: 600;
	}

	.who.open legend {
		color: var(--warn-text);
	}

	.who label {
		display: flex;
		gap: 10px;
		align-items: center;
		clear: both;
	}

	.checks .who input {
		width: auto;
	}

	.tag {
		flex: none;
		padding: 1px 8px;
		border-radius: 999px;
		font-size: 12px;
		font-weight: 600;
		background: var(--accent-soft);
		color: var(--accent-text);
	}

	.tag.known {
		background: var(--ok-bg);
		color: var(--ok-text);
	}

	.row-error td {
		padding-top: 0;
		color: var(--warn-text);
		background: var(--warn-bg);
	}

	/* A note, not a block: no background, so it does not read like a row message to fix. */
	.row-note td {
		padding-top: 0;
		color: var(--warn-text);
	}

	.add {
		margin: 14px 0 0 16px;
	}

	.matches {
		color: var(--ok-text);
	}

	.off {
		color: var(--warn-text);
	}
</style>
