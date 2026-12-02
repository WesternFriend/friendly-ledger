<script lang="ts">
	import { onMount, tick } from 'svelte';
	import {
		deleteBatch,
		listBatches,
		loadBatch,
		loadCheckChoices,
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
		parseCheckAmount,
		readCheckRow,
		SPLIT,
		type CheckDraft,
		type CheckEntry
	} from '#lib/domain/checks.ts';
	import { formatDate } from '#lib/domain/import-plan.ts';
	import { formatCents } from '#lib/domain/money.ts';

	interface Row extends CheckDraft {
		key: number;
	}

	interface Draft {
		id: number | null;
		depositDate: string;
		expected: string;
		rows: Row[];
	}

	let batches = $state.raw<BatchSummary[]>([]);
	let choices = $state.raw<CheckChoices | null>(null);
	let draft = $state<Draft | null>(null);
	let loaded = $state(false);
	let busy = $state(false);
	let error = $state('');
	let saved = $state('');
	let deleteDialog = $state<HTMLDialogElement>();
	let nextKey = 0;

	function describe(problem: unknown): string {
		return problem instanceof Error ? problem.message : 'Close the app and open it again.';
	}

	async function refresh() {
		[batches, choices] = await Promise.all([listBatches(appSql), loadCheckChoices(appSql)]);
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

	// The account starts empty: the editor chooses it for every check (decision D44).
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
			accountCode: ''
		};
	}

	function toRow(entry: CheckEntry): Row {
		const [, month = '', day = ''] = entry.dateLocal.split('-');
		nextKey += 1;
		return {
			key: nextKey,
			id: entry.id,
			donorChoice: entry.donorChoice === null ? '' : String(entry.donorChoice),
			// The full year is kept, so a date from the year before stays as it is.
			date: `${Number(month)}/${Number(day)}/${entry.dateLocal.slice(0, 4)}`,
			donor: entry.donorName,
			number: entry.checkNumber ?? '',
			amount: formatCents(entry.amountCents).replace('$', ''),
			accountCode: entry.accountCode
		};
	}

	async function focusRow(key: number) {
		await tick();
		document.getElementById(`check-date-${key}`)?.focus();
	}

	function startBatch() {
		error = '';
		saved = '';
		draft = { id: null, depositDate: '', expected: '', rows: [blankRow()] };
		void tick().then(() => document.getElementById('deposit-date')?.focus());
	}

	async function openBatch(id: number) {
		error = '';
		saved = '';
		try {
			const batch = await loadBatch(appSql, id);
			if (!batch) return;
			draft = {
				id,
				depositDate: batch.depositDate,
				expected: formatCents(batch.expectedCents).replace('$', ''),
				rows: batch.entries.map((entry) => toRow(entry))
			};
		} catch (problem) {
			error = `The deposit batch could not be opened. ${describe(problem)}`;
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

	function donorTag(row: Row): string {
		if (row.donorChoice === 'new') return 'New donor';
		return row.donorChoice !== '' || sameName(row.donor).length > 0 ? 'Matched' : 'New donor';
	}

	const read = $derived(
		draft
			? draft.rows.map((row) =>
					readCheckRow(row, draft?.depositDate ?? '', sameName(row.donor).length)
				)
			: []
	);
	const entries = $derived(read.flatMap((row) => (row.kind === 'ok' ? [row.entry] : [])));
	const expectedCents = $derived(draft ? parseCheckAmount(draft.expected) : null);
	const balance = $derived(
		batchBalance(
			expectedCents,
			entries.map((entry) => entry.amountCents)
		)
	);
	const hasError = $derived(read.some((row) => row.kind === 'error'));
	const canSave = $derived(
		!busy &&
			draft !== null &&
			draft.depositDate !== '' &&
			expectedCents !== null &&
			entries.length > 0 &&
			!hasError
	);

	async function save() {
		if (!draft || expectedCents === null || !canSave) return;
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
			saved = `Saved the deposit batch of ${formatDate(draft.depositDate)}: ${count}, ${formatCents(balance.totalCents)}.`;
			draft = null;
			await refresh();
		} catch (problem) {
			error = `The deposit batch was not saved. ${describe(problem)}`;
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
			saved = `Deleted the deposit batch of ${formatDate(draft.depositDate)}.`;
			draft = null;
			await refresh();
		} catch (problem) {
			error = `The deposit batch was not deleted. ${describe(problem)}`;
		} finally {
			busy = false;
			deleteDialog?.close();
		}
	}
</script>

{#if draft}
	<header class="top">
		<div>
			<h1>
				{draft.depositDate === ''
					? 'New deposit batch'
					: `Deposit batch: ${formatDate(draft.depositDate)}`}
			</h1>
			<p class="muted">
				Enter each check from the stack. Tab moves to the next field. Enter adds a new row.
			</p>
		</div>
		<div class="deposit">
			<label>
				Deposit date
				<input id="deposit-date" type="date" bind:value={draft.depositDate} />
			</label>
			<label>
				Deposit on bank statement
				<input
					type="text"
					class="money"
					inputmode="decimal"
					placeholder="0.00"
					bind:value={draft.expected}
					aria-invalid={draft.expected.trim() !== '' && expectedCents === null}
				/>
			</label>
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
		<div>
			<span class="label">Bank statement</span>
			<span class="figure">
				{expectedCents === null ? 'Not entered' : formatCents(expectedCents)}
			</span>
		</div>
		<p>
			<strong>{balance.matches === true ? '✓' : ''} {balance.title}</strong>
			{balance.text}
		</p>
	</div>

	{#if error}
		<p class="notice error" role="alert">{error}</p>
	{/if}

	<section class="card checks" aria-label="Checks">
		<table class="list">
			<thead>
				<tr>
					<th scope="col">Check date</th>
					<th scope="col">Name on the check</th>
					<th scope="col">Check no.</th>
					<th scope="col" class="amount">Amount</th>
					<th scope="col">Account</th>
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
								type="text"
								class="date"
								placeholder="mm/dd"
								aria-label={`Check ${position}: date on the check`}
								bind:value={row.date}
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
								{#if sameName(row.donor).length > 1}
									<select
										class="which"
										aria-label={`Check ${position}: which ${row.donor.trim()}`}
										bind:value={row.donorChoice}
									>
										<option value="">Choose which one</option>
										{#each sameName(row.donor) as donor (donor.id)}
											<option value={String(donor.id)}>{donor.name}: {donor.hint}</option>
										{/each}
										<option value="new">New donor</option>
									</select>
								{:else if row.donor.trim() !== ''}
									<span class={['tag', { known: donorTag(row) === 'Matched' }]}>
										{donorTag(row)}
									</span>
								{/if}
							</span>
						</td>
						<td>
							<input
								type="text"
								class="number"
								aria-label={`Check ${position}: check number`}
								bind:value={row.number}
							/>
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
							<select aria-label={`Check ${position}: account`} bind:value={row.accountCode}>
								<option value="">Choose an account</option>
								{#each choices?.accounts ?? [] as account (account.code)}
									<option value={account.code}>{account.code} · {account.name}</option>
								{/each}
								<option value={SPLIT}>Split…</option>
							</select>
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
					{#if state?.kind === 'error'}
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
			class={['button', { secondary: balance.matches !== true }]}
			disabled={!canSave}
			onclick={save}
		>
			{balance.matches === false ? 'Save anyway' : 'Save batch'}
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
				Delete this batch
			</button>
		{/if}
		<span class="muted">
			A check with one account counts as categorized when you save. Choose "Split…" for a check that
			is part subscription and part contribution: it then waits in Categorize payments.
		</span>
	</div>

	<dialog bind:this={deleteDialog} aria-labelledby="delete-heading">
		<h2 id="delete-heading">Delete this deposit batch?</h2>
		<p>The batch and its checks are removed. This cannot be undone.</p>
		<div class="actions">
			<button type="button" class="button" disabled={busy} onclick={remove}>Delete batch</button>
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
			New deposit batch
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
		<p class="card">No deposit batches yet. Start one when the bank statement arrives.</p>
	{:else}
		<section class="card" aria-labelledby="batches-heading">
			<h2 id="batches-heading">Deposit batches</h2>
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
						{@const matches = batch.totalCents === batch.expectedCents}
						<tr>
							<td>{formatDate(batch.depositDate)}</td>
							<td class="amount">{batch.checks}</td>
							<td class="amount">{formatCents(batch.totalCents)}</td>
							<td class="amount">{formatCents(batch.expectedCents)}</td>
							<td class={matches ? 'matches' : 'off'}>
								{matches ? '✓' : '⚠'}
								{balanceLabel(batch.expectedCents, batch.totalCents)}
							</td>
							<td>
								<button
									type="button"
									class="button quiet"
									aria-label={`Open the deposit batch of ${formatDate(batch.depositDate)}`}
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

	.deposit label {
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

	.deposit input.money {
		width: 140px;
	}

	input.money {
		text-align: right;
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
		width: 110px;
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

	.which {
		max-width: 260px;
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
