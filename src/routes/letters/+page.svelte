<!-- Year-end letters: who gets a letter and the checklist before sending (docs/screens/letters.md). -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import {
		listTaxYears,
		lettersToPrint,
		loadLetters,
		loadRecipients,
		markLettersSent,
		printingBlocked,
		startYear,
		type LettersView
	} from '#lib/db/letters.ts';
	import ChecklistMark from '#lib/components/ChecklistMark.svelte';
	import { appSql } from '#lib/db/sql.ts';
	import { formatDate } from '#lib/domain/import-plan.ts';
	import { letterDate } from '#lib/domain/letter.ts';
	import { formatCents } from '#lib/domain/money.ts';
	import { recipientsCsv, versionName } from '#lib/domain/recipients.ts';
	import { saveExport } from '#lib/save-export.ts';
	import { saveLettersPdf, type SaveMessage } from '#lib/save-letters.ts';

	let view = $state.raw<LettersView | null>(null);
	let failed = $state(false);
	let busy = $state(false);
	/** The message after the last save or "Mark as sent". */
	let message = $state<SaveMessage | null>(null);
	let sendDialog = $state<HTMLDialogElement>();

	function today(): string {
		const now = new Date();
		const pad = (value: number) => String(value).padStart(2, '0');
		return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
	}

	async function load(year: number | null = view?.year ?? null) {
		failed = false;
		try {
			view = await loadLetters(appSql, year ?? startYear(await listTaxYears(appSql), today()));
		} catch {
			failed = true;
		}
	}

	onMount(() => {
		void load();
	});

	function count(n: number, one: string, many: string): string {
		return `${n} ${n === 1 ? one : many}`;
	}

	const checklist = $derived(view?.checklist ?? null);
	const blocked = $derived(checklist !== null && printingBlocked(checklist));
	const drafts = $derived(view?.letters.filter((letter) => letter.sentAt === null).length ?? 0);

	/** Runs one save or change, and shows its message. */
	async function act(work: () => Promise<SaveMessage | null>) {
		busy = true;
		message = null;
		message = await work();
		busy = false;
	}

	function savePdf(year: number) {
		return act(async () => {
			try {
				const letters = await lettersToPrint(appSql, year, today());
				return await saveLettersPdf(`Letters ${year}.pdf`, letters);
			} catch {
				return { kind: 'error', text: 'The PDF could not be saved. Nothing was changed.' };
			}
		});
	}

	function saveRecipients(year: number) {
		return act(async () => {
			try {
				const csv = recipientsCsv(await loadRecipients(appSql, year));
				const saved = await saveExport(
					`Letter recipients ${year}.csv`,
					new TextEncoder().encode(csv)
				);
				return saved === null ? null : { kind: 'ok', text: `Saved ${saved}.` };
			} catch {
				return {
					kind: 'error',
					text: 'The recipient list could not be saved. Nothing was changed.'
				};
			}
		});
	}

	function markSent(year: number) {
		sendDialog?.close();
		return act(async () => {
			try {
				const n = await markLettersSent(appSql, year, today());
				await load(year);
				return { kind: 'ok', text: `${count(n, 'letter is', 'letters are')} marked as sent.` };
			} catch {
				return {
					kind: 'error',
					text: 'The letters could not be marked as sent. Nothing was changed.'
				};
			}
		});
	}
</script>

{#if failed}
	<h1>Year-end letters</h1>
	<p class="notice error" role="alert">The letters could not be loaded. Nothing was changed.</p>
	<button type="button" class="button secondary" onclick={() => load()}>Try again</button>
{:else if !view || !checklist}
	<h1>Year-end letters</h1>
	<p class="muted" role="status">Loading the letters…</p>
{:else}
	<div class="title">
		<h1>Year-end letters for {view.year}</h1>
		{#if view.years.length > 1}
			<label class="year">
				<span class="visually-hidden">Tax year</span>
				<select
					value={view.year}
					onchange={(event) => {
						message = null;
						void load(Number(event.currentTarget.value));
					}}
				>
					{#each view.years as year (year)}
						<option value={year}>{year}</option>
					{/each}
				</select>
			</label>
		{/if}
	</div>
	<p class="muted">
		One letter for each donor, with their contribution total for {view.year}. The letters are built
		from the payments you have categorized.
	</p>
	<p>
		Who gets a letter: every donor whose {view.year} contribution total is more than $0.00.
	</p>

	<div class="columns">
		<section class="card checklist" aria-labelledby="before-heading">
			<h2 id="before-heading">Before you send</h2>
			<ul>
				<li>
					{#if checklist.toCategorize > 0}
						<ChecklistMark kind="todo" />
						<div>
							<strong>{count(checklist.toCategorize, 'payment', 'payments')}</strong>
							from {view.year}
							{checklist.toCategorize === 1 ? 'is' : 'are'} not categorized yet. Their contributions are
							not in the totals below. Open Categorize payments, confirm or decide each one, then come
							back here.
							<a href={resolve('/categorize')}>Categorize payments</a>
						</div>
					{:else}
						<ChecklistMark kind="done" />
						<div>All {view.year} payments are categorized.</div>
					{/if}
				</li>

				{#if checklist.missingDescriptions.length > 0}
					{@const n = checklist.missingDescriptions.length}
					<li>
						<ChecklistMark kind="todo" />
						<div>
							<strong>{count(n, 'payment', 'payments')}</strong>
							{n === 1 ? 'includes' : 'include'} a subscription, but the app does not know what the donor
							received. {n === 1 ? 'Its letter' : 'Their letters'} cannot say it. Open the letter to see
							which payment it is.
							<ul class="names">
								{#each checklist.missingDescriptions as entry (entry.id)}
									<li>
										<a
											href={resolve('/letters/[year]/[donor]', {
												year: String(view.year),
												donor: String(entry.donorId)
											})}
										>
											{entry.name}
										</a>
										· {formatCents(entry.paidCents)} on {formatDate(entry.dateLocal)}
									</li>
								{/each}
							</ul>
						</div>
					</li>
				{/if}

				{#if checklist.possibleMatches.length > 0}
					{@const n = checklist.possibleMatches.length}
					<li>
						<ChecklistMark kind="check" />
						<div>
							<strong>{count(n, 'donor', 'donors')}</strong>
							may be the same person as another donor with the same name. One person with two donors gets
							two letters, each with part of the total. Open Categorize payments and answer "Same person"
							or "New donor" for each.
							<ul class="names">
								{#each checklist.possibleMatches as entry (entry.donorId)}
									<li>{entry.name}</li>
								{/each}
							</ul>
							<a href={resolve('/categorize')}>Categorize payments</a>
						</div>
					</li>
				{/if}

				{#if checklist.noAddress > 0}
					{@const n = checklist.noAddress}
					<li>
						<ChecklistMark kind="info" />
						<div>
							<strong>{count(n, 'donor', 'donors')}</strong>
							{n === 1 ? 'has' : 'have'} no address. {n === 1
								? 'Their letter leaves'
								: 'Their letters leave'}
							the address out.
						</div>
					</li>
				{/if}
			</ul>
			<p class={['notice', !blocked && 'ok']}>
				{blocked
					? 'You can read every letter now. Printing waits until the items marked To do are done.'
					: 'The letters are ready.'}
			</p>
		</section>

		<section class="card letters" aria-labelledby="letters-heading">
			{#if view.letters.length === 0}
				<h2 id="letters-heading">No letters yet</h2>
				<p>
					No donor has a contribution in {view.year} yet. Letters appear here when payments are categorized
					as contributions.
				</p>
				<a href={resolve('/categorize')}>Categorize payments</a>
			{:else}
				<h2 id="letters-heading">{count(view.letters.length, 'letter', 'letters')}</h2>
				<p class="muted">Total of all letters: {formatCents(view.totalCents)}</p>
				{@const year = view.year}
				<div class="actions">
					<button
						type="button"
						class="button"
						disabled={busy || blocked || drafts === 0}
						onclick={() => savePdf(year)}
					>
						Save letters for printing (PDF)
					</button>
					<button
						type="button"
						class="button secondary"
						disabled={busy}
						onclick={() => saveRecipients(year)}
					>
						Save recipient list (CSV)
					</button>
					<button
						type="button"
						class="button secondary"
						disabled={busy || blocked || drafts === 0}
						onclick={() => sendDialog?.showModal()}
					>
						Mark as sent…
					</button>
				</div>
				{#if drafts === 0}
					<p class="muted">Every {year} letter is sent.</p>
				{/if}
				{#if message}
					<p class={['notice', message.kind]} role={message.kind === 'error' ? 'alert' : 'status'}>
						{message.text}
					</p>
				{/if}
				<table class="list">
					<thead>
						<tr>
							<th scope="col">Donor</th>
							<th scope="col" class="amount">Contribution total</th>
							<th scope="col">Version</th>
							<th scope="col">Address</th>
							<th scope="col">Status</th>
						</tr>
					</thead>
					<tbody>
						{#each view.letters as letter (letter.donorId)}
							<tr>
								<td>
									<a
										href={resolve('/letters/[year]/[donor]', {
											year: String(view.year),
											donor: String(letter.donorId)
										})}
									>
										{letter.name}
									</a>
								</td>
								<td class="amount">{formatCents(letter.totalCents)}</td>
								<td>{versionName(letter.version)}</td>
								<td>{letter.hasAddress ? 'Yes' : 'None'}</td>
								<td>{letter.sentAt === null ? 'Draft' : `Sent on ${formatDate(letter.sentAt)}`}</td>
							</tr>
						{/each}
					</tbody>
				</table>
				<p class="muted">Open a letter to read it as it will be printed.</p>
			{/if}
		</section>
	</div>

	<dialog bind:this={sendDialog} aria-labelledby="send-heading">
		<h2 id="send-heading">Mark {count(drafts, 'letter', 'letters')} as sent?</h2>
		<p>
			Each letter keeps the copy it has now, dated today, {letterDate(today())}. A sent letter never
			changes, and its payments can no longer be changed on Categorize payments. This cannot be
			undone.
		</p>
		<div class="actions">
			<button
				type="button"
				class="button"
				disabled={busy}
				onclick={() => markSent(view?.year ?? 0)}
			>
				Mark as sent
			</button>
			<button type="button" class="button secondary" onclick={() => sendDialog?.close()}>
				Cancel
			</button>
		</div>
	</dialog>
{/if}

<style>
	.title {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		align-items: baseline;
	}

	.columns {
		display: grid;
		grid-template-columns: minmax(260px, 1fr) 2fr;
		gap: 20px;
		align-items: start;
		margin-top: 16px;
	}

	/* A wide table scrolls inside its card, not the whole page. */
	.columns > * {
		min-width: 0;
	}

	.letters {
		overflow-x: auto;
	}

	@media (width < 900px) {
		.columns {
			grid-template-columns: 1fr;
		}
	}

	.checklist > ul {
		margin: 0 0 12px;
		padding: 0;
		list-style: none;
	}

	.checklist > ul > li {
		display: flex;
		gap: 10px;
		padding: 8px 0;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin: 12px 0;
	}

	.names {
		margin: 6px 0;
		padding-left: 18px;
	}
</style>
