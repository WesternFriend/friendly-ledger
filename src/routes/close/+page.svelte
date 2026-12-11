<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import {
		closeMonth,
		loadClose,
		MonthNotReady,
		reopenMonth,
		type CloseView
	} from '#lib/db/close.ts';
	import { loadHome } from '#lib/db/home.ts';
	import { appSql } from '#lib/db/sql.ts';
	import { notIncomeLine } from '#lib/domain/close-month.ts';
	import { previewRow, SHEET_COLUMNS, sheetData } from '#lib/domain/coded-sheet.ts';
	import { currentMonth, nameOfMonth } from '#lib/domain/home.ts';
	import { formatCents } from '#lib/domain/money.ts';
	import { writeXlsx } from '#lib/domain/xlsx.ts';
	import { saveExport } from '#lib/save-export.ts';
	import { refreshTodo } from '#lib/todo.svelte.ts';

	let view = $state.raw<CloseView | null>(null);
	let failed = $state(false);
	let busy = $state(false);
	/** The message after the last action. */
	let message = $state<{ text: string; kind: 'ok' | 'error' } | null>(null);

	function today(): string {
		const now = new Date();
		const pad = (value: number) => String(value).padStart(2, '0');
		return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
	}

	/** "2026-11" in the address, or the month Home is working on. */
	async function targetMonth(param: string | null): Promise<{ year: number; month: number }> {
		const match = /^(\d{4})-(\d{2})$/.exec(param ?? '');
		if (match) return { year: Number(match[1]), month: Number(match[2]) };
		const now = today();
		const home = await loadHome(appSql, now);
		const working = currentMonth(home.months);
		return working
			? { year: home.year, month: working.month }
			: { year: Number(now.slice(0, 4)), month: Number(now.slice(5, 7)) };
	}

	async function load(param: string | null): Promise<void> {
		try {
			const { year, month } = await targetMonth(param);
			view = await loadClose(appSql, year, month);
		} catch {
			failed = true;
		}
	}

	const monthParam = $derived(page.url.searchParams.get('month'));

	// Load again when the address names another month.
	$effect(() => {
		message = null;
		void load(monthParam);
	});

	const name = $derived(view ? nameOfMonth(view.month) : '');

	const line = $derived.by(() => {
		if (!view) return '';
		if (view.closed) {
			return 'This month is closed and sent to the bookkeeper. Reopen it to change a payment.';
		}
		if (view.toCategorize > 0) {
			return 'Categorize these payments first. Then you can export the sheet and close.';
		}
		if (view.reasons.length > 0) {
			return 'All payments are categorized. Fix the deposit below before closing the month.';
		}
		return 'All payments are categorized. Export the PayPal sheet, then close the month.';
	});

	/** Each reason with the screen that fixes it. The payments to do come first. */
	const reasons = $derived(
		(view?.reasons ?? []).map((text, index) =>
			index === 0 && (view?.toCategorize ?? 0) > 0
				? { text, href: resolve('/categorize'), link: 'Categorize payments' }
				: { text, href: resolve('/checks'), link: 'Open checks' }
		)
	);

	const canExport = $derived(view !== null && view.toCategorize === 0 && view.rows.length > 0);

	async function act(change: () => Promise<void>, done: string, failure: string): Promise<void> {
		if (!view) return;
		const { year, month } = view;
		busy = true;
		message = null;
		try {
			await change();
			message = { text: done, kind: 'ok' };
		} catch (problem) {
			if (!(problem instanceof MonthNotReady)) message = { text: failure, kind: 'error' };
		}
		view = await loadClose(appSql, year, month).catch(() => view);
		void refreshTodo();
		busy = false;
	}

	function close(): Promise<void> {
		if (!view) return Promise.resolve();
		const { year, month } = view;
		return act(
			() => closeMonth(appSql, year, month),
			`${name} is closed. Its payments are locked, so the letters and the export stay in step.`,
			'The month could not be closed. Nothing was changed.'
		);
	}

	function reopen(): Promise<void> {
		if (!view) return Promise.resolve();
		const { year, month } = view;
		return act(
			() => reopenMonth(appSql, year, month),
			`${name} is open again. Export the sheet again after you change a payment.`,
			'The month could not be reopened. Nothing was changed.'
		);
	}

	async function exportSheet(): Promise<void> {
		if (!view) return;
		busy = true;
		message = null;
		try {
			const bytes = writeXlsx(sheetData(view.title, view.rows));
			const saved = await saveExport(`${view.title}.xlsx`, bytes);
			if (saved !== null) message = { text: `Saved ${saved}.`, kind: 'ok' };
		} catch {
			message = {
				text: 'The file could not be saved. Choose another folder and try again.',
				kind: 'error'
			};
		}
		busy = false;
	}
</script>

{#if failed}
	<h1>Close month</h1>
	<p class="notice error" role="alert">
		The database could not be read. Close the app and open it again.
	</p>
{:else if !view}
	<h1>Close month</h1>
	<p class="muted">Loading…</p>
{:else if view.payments === 0}
	<a class="back" href={resolve('/')}>‹ Home</a>
	<h1>Close {view.label}</h1>
	<p class="muted">{view.label} has no payments yet.</p>
{:else}
	<header class="top">
		<div>
			<a class="back" href={resolve('/')}>‹ Home</a>
			<h1>Close {view.label}</h1>
			<p class="muted">{line}</p>
		</div>
		<div class="actions">
			<button
				type="button"
				class="button secondary"
				disabled={busy || !canExport}
				onclick={exportSheet}
			>
				Export .xlsx
			</button>
			{#if view.closed}
				<button type="button" class="button" disabled={busy} onclick={reopen}>
					Reopen {name}
				</button>
			{:else}
				<button
					type="button"
					class="button"
					disabled={busy || reasons.length > 0}
					aria-describedby={reasons.length > 0 ? 'close-reasons' : undefined}
					onclick={close}
				>
					Close {name}
				</button>
			{/if}
		</div>
	</header>

	<div role="status">
		{#if message}
			<p class={['notice', message.kind]}>{message.text}</p>
		{/if}
		{#if reasons.length > 0}
			<ul id="close-reasons" class="reasons">
				{#each reasons as reason (reason.text)}
					<li class="notice warn">
						<span><span aria-hidden="true">⚠</span> {reason.text}</span>
						<a href={reason.href}>{reason.link}</a>
					</li>
				{/each}
			</ul>
		{/if}
	</div>

	{#if !view.closed && view.deposits === 0}
		<p class="notice">
			No deposits are recorded for {name}. If checks came in, record them before closing.
			<a class="after-text" href={resolve('/checks')}>Record checks</a>
		</p>
	{/if}

	<div class="panels">
		<section class="card totals" aria-labelledby="totals-heading">
			<h2 id="totals-heading">{name} totals</h2>
			<dl>
				{#each view.totals.accounts as total (total.accountCode)}
					<div>
						<dt>{total.accountCode} · {view.accountNames[total.accountCode] ?? ''}</dt>
						<dd>{formatCents(total.cents)}</dd>
					</div>
				{/each}
				<div class="fees">
					<dt>PayPal fees</dt>
					<dd>{formatCents(view.totals.feeCents)}</dd>
				</div>
			</dl>
			<p class="muted small">
				PayPal payments only. Checks stay in the bank sheet of the workbook.
			</p>
		</section>

		<section class="card preview" aria-labelledby="preview-heading">
			<div class="preview-head">
				<h2 id="preview-heading">Export preview</h2>
				<span class="muted small">
					{view.rows.length}
					{view.rows.length === 1 ? 'row' : 'rows'}
				</span>
			</div>
			{#if view.toCategorize > 0}
				<p class="muted small">The preview shows only the payments categorized so far.</p>
			{/if}
			<div class="scroll">
				<table class="list">
					<thead>
						<tr>
							{#each SHEET_COLUMNS as column (column)}
								<th scope="col" class={{ number: column === 'amount' || column === 'PayPal fee' }}>
									{column}
								</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each view.rows as row, index (`${index}-${row.from}`)}
							{@const cells = previewRow(row)}
							<tr class={{ split: row.split }}>
								<td>{cells[0]}</td>
								<td>{cells[1]}</td>
								<td>{cells[2]}</td>
								<td>{cells[3]}</td>
								<td class="number">{cells[4]}</td>
								<td class="number">{cells[5]}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<p class="muted small">
				Split lines start with ":: split ::" and carry no fee, as in your current sheet.
			</p>
			{#if view.notIncome > 0}
				<p class="muted small">{notIncomeLine(view.notIncome)}</p>
			{/if}
		</section>
	</div>
{/if}

<style>
	.top {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 24px;
		margin-bottom: 16px;
	}

	.top p {
		margin: 4px 0 0;
	}

	.back {
		font-size: 13px;
		font-weight: 600;
		text-decoration: none;
	}

	.after-text {
		margin-left: 0.3em;
	}

	.reasons {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.reasons li {
		display: flex;
		justify-content: space-between;
		gap: 16px;
	}

	.panels {
		display: flex;
		gap: 20px;
		align-items: flex-start;
	}

	.totals {
		flex: none;
		width: 280px;
	}

	.totals dl {
		margin: 0;
	}

	.totals dl div {
		display: flex;
		justify-content: space-between;
		gap: 12px;
		padding: 5px 0;
	}

	.totals dt {
		color: var(--text-muted);
	}

	.totals dd {
		margin: 0;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}

	.totals .fees {
		margin-top: 4px;
		border-top: 1px solid var(--border);
	}

	.preview {
		flex: 1;
		min-width: 0;
	}

	.preview-head {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
	}

	.scroll {
		max-height: 60vh;
		overflow: auto;
	}

	/* Compact, so all six columns fit beside the totals in a window 1280 wide. */
	.scroll table {
		font-size: 13px;
	}

	.scroll :is(th, td) {
		padding: 6px 8px;
		white-space: nowrap;
	}

	/* The names and categories wrap; dates, classes and amounts stay on one line. */
	.scroll td:nth-child(2),
	.scroll td:nth-child(3) {
		white-space: normal;
	}

	.number {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}

	tr.split td {
		color: var(--text-muted);
		background: var(--surface-2);
	}

	.small {
		font-size: 13px;
	}
</style>
