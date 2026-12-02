<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { resolve } from '$app/paths';
	import PaymentEditor from '#lib/components/PaymentEditor.svelte';
	import {
		answerDonorType,
		answerPossibleMatch,
		changeDonor,
		confirmPayments,
		listDonors,
		listMonths,
		listPayments,
		loadChoices,
		markNotIncome,
		markNotRight,
		restorePayment,
		undoConfirm,
		type Choices,
		type ConfirmUndo,
		type DonorChoice,
		type MonthSummary,
		type PaymentLine,
		type PaymentView
	} from '#lib/db/categorize.ts';
	import { appSql } from '#lib/db/sql.ts';
	import { refreshTodo } from '#lib/todo.svelte.ts';
	import { formatDate, monthName } from '#lib/domain/import-plan.ts';
	import { formatCents } from '#lib/domain/money.ts';
	import { formatAmount } from '#lib/domain/import-plan.ts';
	import { queueOrder, similarKey, sourceLabel, statusLabel } from '#lib/domain/suggestions.ts';

	// docs/screens/categorize.md: one payment at a time, and bulk confirm for similar payments.
	type Filter = 'todo' | 'needs_decision' | 'confirmed' | 'excluded' | 'all';

	const filters: { value: Filter; label: string }[] = [
		{ value: 'todo', label: 'To do' },
		{ value: 'needs_decision', label: 'Needs decision' },
		{ value: 'confirmed', label: 'Confirmed' },
		{ value: 'excluded', label: 'Not income' },
		{ value: 'all', label: 'All' }
	];

	let loaded = $state(false);
	let months = $state<MonthSummary[]>([]);
	let choices = $state<Choices | null>(null);
	let monthKey = $state('');
	let filter = $state<Filter>('todo');
	let view = $state<'one' | 'table'>('one');
	/** Payments ticked in the Table view. They always share one suggestion reason. */
	let ticked = $state<number[]>([]);
	let payments = $state<PaymentView[]>([]);
	let currentId = $state<number | null>(null);
	let busy = $state(false);
	let error = $state('');
	let saved = $state<{ text: string; undo: ConfirmUndo[] } | null>(null);
	let similar = $state<PaymentView[]>([]);
	let picked = $state<number[]>([]);
	let bulkDialog = $state<HTMLDialogElement>();
	let donorDialog = $state<HTMLDialogElement>();
	let donors = $state<DonorChoice[]>([]);
	/** A donor ID as text, or "new". */
	let donorPick = $state('');
	/** The payment the donor dialog is about. Not `current`, which can change. */
	let donorTarget = $state<PaymentView | null>(null);

	const key = (month: MonthSummary) => `${month.year}-${String(month.month).padStart(2, '0')}`;
	const month = $derived(months.find((entry) => key(entry) === monthKey) ?? null);
	const monthLabel = $derived(month ? `${monthName(monthKey)} ${month.year}` : '');

	function matches(payment: PaymentView, wanted: Filter): boolean {
		if (wanted === 'all') return true;
		if (wanted === 'todo')
			return payment.status === 'suggested' || payment.status === 'needs_decision';
		return payment.status === wanted;
	}

	const queue = $derived(queueOrder(payments.filter((payment) => matches(payment, filter))));
	const position = $derived(queue.findIndex((payment) => payment.id === currentId));
	const current = $derived(queue[position] ?? null);
	const readOnly = $derived(
		month?.closed
			? `${monthName(monthKey)} is closed. Reopen it from Home to change a payment.`
			: null
	);

	function plural(count: number, one: string, many: string): string {
		return count === 1 ? `1 ${one}` : `${count} ${many}`;
	}

	/** Loads the month again and stays at the same place in the queue. */
	async function reload(stayAt = Math.max(position, 0)) {
		months = await listMonths(appSql);
		const target = months.find((entry) => key(entry) === monthKey);
		payments = target ? await listPayments(appSql, target.year, target.month) : [];
		void refreshTodo();
		ticked = ticked.filter((id) =>
			payments.some((payment) => payment.id === id && payment.status === 'suggested')
		);
		const next = queueOrder(payments.filter((payment) => matches(payment, filter)));
		const keep = next.find((payment) => payment.id === currentId);
		currentId = (keep ?? next[Math.min(stayAt, next.length - 1)])?.id ?? null;
	}

	/** Runs one change, then shows the month as it is now. */
	async function run(change: () => Promise<void>, stayAt?: number) {
		busy = true;
		error = '';
		try {
			await change();
			await reload(stayAt);
		} catch (cause) {
			// Messages written for the editor (closed month, lines that do not add up) are shown.
			const reason =
				cause instanceof Error && cause.message.endsWith('.') ? ` ${cause.message}` : '';
			error = `This could not be saved. Nothing was changed.${reason}`;
		} finally {
			busy = false;
		}
		await tick();
		document.querySelector<HTMLElement>('#payment-heading, #table-heading')?.focus();
	}

	onMount(async () => {
		try {
			[months, choices] = await Promise.all([listMonths(appSql), loadChoices(appSql)]);
			// The earliest open month that has payments to do, or else the latest month.
			const first = months.find((entry) => !entry.closed && entry.todo > 0) ?? months.at(-1);
			monthKey = first ? key(first) : '';
			await reload(0);
		} catch {
			error = 'The payments could not be read.';
		} finally {
			loaded = true;
		}
	});

	const positionText = $derived.by(() => {
		if (view === 'table') return ` · ${plural(queue.length, 'payment', 'payments')}`;
		return position >= 0 ? ` · ${position + 1} of ${queue.length}` : '';
	});

	const tickedKey = $derived.by(() => {
		const first = payments.find((payment) => ticked.includes(payment.id));
		return first ? similarKey(first) : null;
	});

	/** Why a row of the table cannot be ticked, or null when it can. */
	function untickable(payment: PaymentView): string | null {
		if (readOnly !== null) return 'the month is closed';
		if (payment.status !== 'suggested') return 'only suggested payments can be confirmed together';
		if (tickedKey !== null && similarKey(payment) !== tickedKey)
			return 'it has another reason than the ticked payments';
		return null;
	}

	function openRow(payment: PaymentView) {
		currentId = payment.id;
		view = 'one';
		saved = null;
		similar = [];
	}

	function reviewTicked() {
		similar = payments.filter((payment) => ticked.includes(payment.id));
		openBulk();
	}

	async function changeView() {
		saved = null;
		similar = [];
		ticked = [];
		currentId = null;
		await run(() => Promise.resolve(), 0);
	}

	function move(step: number) {
		const next = queue[position + step];
		if (next) currentId = next.id;
		saved = null;
		similar = [];
	}

	function confirm(payment: PaymentView, lines: PaymentLine[], linkPlanId: number | null) {
		const wasSuggested = payment.status === 'suggested';
		const group = similarKey(payment);
		void run(async () => {
			const undo = await confirmPayments(appSql, [{ paymentId: payment.id, lines, linkPlanId }]);
			saved = { text: 'Saved.', undo };
			// Offered only for an unchanged suggestion: the others get their own suggested lines.
			const unchanged = wasSuggested && lines.every((line) => line.source !== 'user');
			similar = unchanged
				? payments.filter(
						(other) =>
							other.id !== payment.id && other.status === 'suggested' && similarKey(other) === group
					)
				: [];
		});
	}

	function undoSaved() {
		const undo = saved?.undo ?? [];
		void run(async () => {
			await undoConfirm(appSql, undo);
			saved = null;
			similar = [];
			currentId = undo[0]?.paymentId ?? currentId;
		});
	}

	function openBulk() {
		picked = similar.map((payment) => payment.id);
		bulkDialog?.showModal();
	}

	function confirmBulk() {
		const chosen = similar.filter((payment) => picked.includes(payment.id));
		bulkDialog?.close();
		void run(async () => {
			const undo = await confirmPayments(
				appSql,
				chosen.map((payment) => ({
					paymentId: payment.id,
					lines: payment.lines,
					linkPlanId: payment.suggestedPlanId
				}))
			);
			saved = { text: `${plural(undo.length, 'payment', 'payments')} confirmed.`, undo };
			similar = [];
			ticked = [];
		});
	}

	function change(action: (paymentId: number) => Promise<void>, paymentId: number) {
		saved = null;
		similar = [];
		void run(() => action(paymentId));
	}

	async function openDonor(payment: PaymentView) {
		// Busy while the donors load, so the queue cannot move to another payment meanwhile.
		busy = true;
		try {
			donors = await listDonors(appSql);
			donorTarget = payment;
			donorPick = String(payment.donor?.id ?? '');
			donorDialog?.showModal();
		} catch {
			error = 'The donors could not be read.';
		} finally {
			busy = false;
		}
	}

	function saveDonor(payment: PaymentView) {
		const target = donorPick === 'new' ? 'new' : Number(donorPick);
		donorDialog?.close();
		if (donorPick === String(payment.donor?.id ?? '')) return;
		change((id) => changeDonor(appSql, id, target), payment.id);
	}

	function splitText(payment: PaymentView): string {
		return payment.lines
			.map((line) => `${line.accountCode} ${formatCents(line.amountCents)}`)
			.join(' + ');
	}
</script>

<h1>Categorize payments</h1>

{#if !loaded}
	<p class="muted">Loading…</p>
{:else if months.length === 0}
	<div role="alert">
		{#if error}<p class="notice error">{error}</p>{/if}
	</div>
	<p>No payments yet. Import a PayPal file to start.</p>
	<a class="button" href={resolve('/import')}>Import</a>
{:else}
	<p class="muted">
		{monthLabel}{positionText}
	</p>

	<div class="actions bar">
		<label>
			Month
			<select bind:value={monthKey} onchange={changeView} disabled={busy}>
				{#each months as entry (key(entry))}
					<option value={key(entry)}>
						{monthName(key(entry))}
						{entry.year} · {entry.todo} to do{entry.closed ? ' · closed' : ''}
					</option>
				{/each}
			</select>
		</label>
		<label>
			View
			<select bind:value={view} disabled={busy}>
				<option value="one">One at a time</option>
				<option value="table">Table</option>
			</select>
		</label>
		<label>
			Show
			<select bind:value={filter} onchange={changeView} disabled={busy}>
				{#each filters as option (option.value)}
					<option value={option.value}>{option.label}</option>
				{/each}
			</select>
		</label>
	</div>

	<div role="alert">
		{#if error}<p class="notice error">{error}</p>{/if}
	</div>
	<div role="status">
		{#if saved}
			<p class="notice ok">
				{saved.text}
				<button type="button" class="button quiet" disabled={busy} onclick={undoSaved}>Undo</button>
			</p>
		{/if}
		{#if similar.length > 0}
			<p class="notice">
				{plural(similar.length, 'other similar payment', 'other similar payments')} this month can use
				the same split.
				<button type="button" class="button quiet" disabled={busy} onclick={openBulk}>
					Review the {similar.length}
				</button>
				<button
					type="button"
					class="button quiet"
					onclick={() => {
						similar = [];
					}}
				>
					Not now
				</button>
			</p>
		{/if}
	</div>

	{#if view === 'table' && queue.length > 0}
		<section class="card" aria-labelledby="table-heading">
			<h2 id="table-heading" tabindex="-1">{monthLabel}</h2>
			<p class="muted">
				Choose a payer to open the payment. Tick suggested payments that share a reason to confirm
				them together.
			</p>
			<table class="list">
				<thead>
					<tr>
						<th scope="col">Tick</th>
						<th scope="col">Date</th>
						<th scope="col">Payer</th>
						<th scope="col" class="amount">Amount</th>
						<th scope="col">Split</th>
						<th scope="col">Source</th>
						<th scope="col">Status</th>
					</tr>
				</thead>
				<tbody>
					{#each queue as payment (payment.id)}
						{@const blocked = untickable(payment)}
						{@const who = payment.payerName ?? payment.payerEmail ?? 'No name'}
						<tr>
							<td>
								<input
									type="checkbox"
									value={payment.id}
									bind:group={ticked}
									disabled={busy || blocked !== null}
									aria-label="Tick the payment from {who} on {formatDate(
										payment.dateLocal
									)}{blocked === null ? '' : `. Not available: ${blocked}`}"
								/>
							</td>
							<td>{formatDate(payment.dateLocal)}</td>
							<td>
								<button
									type="button"
									class="link"
									onclick={() => {
										openRow(payment);
									}}
								>
									{who}
								</button>
							</td>
							<td class="amount">{formatAmount(payment.grossCents, payment.currency)}</td>
							<td>{splitText(payment)}</td>
							<td>{sourceLabel(payment.lines.map((line) => line.source))}</td>
							<td>{statusLabel(payment.status)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
			<div class="actions">
				<button
					type="button"
					class="button"
					disabled={busy || ticked.length === 0}
					onclick={reviewTicked}
				>
					Review the {ticked.length} ticked
				</button>
			</div>
		</section>
	{:else if current && choices}
		{#key `${current.id}|${current.status}|${current.donor?.id ?? 0}|${current.suggestionCode ?? ''}`}
			<PaymentEditor
				payment={current}
				{choices}
				{readOnly}
				{busy}
				hasPrevious={position > 0}
				onconfirm={(lines: PaymentLine[], linkPlanId: number | null) => {
					confirm(current, lines, linkPlanId);
				}}
				onskip={() => {
					move(1);
				}}
				onprevious={() => {
					move(-1);
				}}
				onnotright={() => {
					change((id) => markNotRight(appSql, id), current.id);
				}}
				onnotincome={() => {
					change((id) => markNotIncome(appSql, id), current.id);
				}}
				onrestore={() => {
					change((id) => restorePayment(appSql, id), current.id);
				}}
				ondonortype={(type: 'person' | 'organization') => {
					change((id) => answerDonorType(appSql, id, type), current.donor?.id ?? 0);
				}}
				onmatch={(samePerson: boolean) => {
					change((id) => answerPossibleMatch(appSql, id, samePerson), current.donor?.id ?? 0);
				}}
				onchangedonor={() => {
					void openDonor(current);
				}}
			/>
		{/key}
	{:else if filter === 'todo' && month}
		<section class="card">
			<h2>
				All {month.total}
				{monthName(monthKey)} payments are categorized.
			</h2>
			<p class="muted">Choose another month above, or show "Confirmed" to change a payment.</p>
			<a class="button secondary" href={resolve('/')}>Home</a>
		</section>
	{:else}
		<p class="muted">No payments to show here.</p>
	{/if}
{/if}

<dialog bind:this={donorDialog} aria-labelledby="donor-heading">
	<h2 id="donor-heading">Change the donor</h2>
	{#if donorTarget}
		{@const target = donorTarget}
		<p>
			Payment of {formatAmount(target.grossCents, target.currency)} on {formatDate(
				target.dateLocal
			)} from
			{target.payerName ?? target.payerEmail ?? 'no name'}.
		</p>
		<label>
			Donor
			<select bind:value={donorPick}>
				{#each donors as donor (donor.id)}
					<option value={String(donor.id)}>
						{donor.displayName}{donor.email ? ` (${donor.email})` : ''}
					</option>
				{/each}
				<option value="new">
					A new donor named {target.payerName ?? target.payerEmail ?? 'No name'}
				</option>
			</select>
		</label>
		<p class="muted">
			Only this payment moves, with any refund of it. The payer's email stays with the donor it has
			now, so later payments from that email still go to that donor. If the payment is not confirmed
			yet, the app suggests its accounts again.
		</p>
		<div class="actions end">
			<button
				type="button"
				class="button secondary"
				onclick={() => {
					donorDialog?.close();
				}}
			>
				Cancel
			</button>
			<button
				type="button"
				class="button"
				disabled={donorPick === ''}
				onclick={() => {
					saveDonor(target);
				}}
			>
				Change donor
			</button>
		</div>
	{/if}
</dialog>

<dialog
	bind:this={bulkDialog}
	aria-labelledby="bulk-heading"
	onclose={() => {
		// In the Table view the list comes from the ticked rows, so nothing is left to offer.
		if (view === 'table') similar = [];
	}}
>
	<h2 id="bulk-heading">Confirm similar payments</h2>
	<p class="muted">Each payment gets the split shown. Untick any you want to look at one by one.</p>
	<table class="list">
		<thead>
			<tr>
				<th scope="col">Confirm</th>
				<th scope="col">Date</th>
				<th scope="col">Payer</th>
				<th scope="col" class="amount">Amount</th>
				<th scope="col">Split</th>
			</tr>
		</thead>
		<tbody>
			{#each similar as payment (payment.id)}
				<tr>
					<td>
						<input
							type="checkbox"
							value={payment.id}
							bind:group={picked}
							aria-label="Confirm the payment from {payment.payerName ?? 'no name'} on {formatDate(
								payment.dateLocal
							)}"
						/>
					</td>
					<td>{formatDate(payment.dateLocal)}</td>
					<td>{payment.payerName ?? payment.payerEmail ?? ''}</td>
					<td class="amount">{formatCents(payment.grossCents)}</td>
					<td>{splitText(payment)}</td>
				</tr>
			{/each}
		</tbody>
	</table>
	<div class="actions end">
		<button
			type="button"
			class="button secondary"
			onclick={() => {
				bulkDialog?.close();
			}}
		>
			Cancel
		</button>
		<button type="button" class="button" disabled={picked.length === 0} onclick={confirmBulk}>
			Confirm {plural(picked.length, 'payment', 'payments')}
		</button>
	</div>
</dialog>

<style>
	.bar {
		margin: 12px 0 16px;
	}

	label {
		display: flex;
		gap: 8px;
		align-items: center;
		font-weight: 500;
	}

	.notice .button {
		margin-left: 8px;
	}

	dialog {
		max-width: 760px;
	}

	.end {
		justify-content: flex-end;
		margin-top: 16px;
	}

	input[type='checkbox'] {
		accent-color: var(--accent);
	}
</style>
