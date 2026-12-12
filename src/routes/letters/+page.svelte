<!-- Year-end letters: who gets a letter and the checklist before sending (docs/screens/letters.md). -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { listTaxYears, loadLetters, startYear, type LettersView } from '#lib/db/letters.ts';
	import ChecklistMark from '#lib/components/ChecklistMark.svelte';
	import { appSql } from '#lib/db/sql.ts';
	import { formatDate } from '#lib/domain/import-plan.ts';
	import { formatCents } from '#lib/domain/money.ts';
	import { writeXlsx } from '#lib/domain/xlsx.ts';
	import { yearSheetData, yearTitle } from '#lib/domain/year-export.ts';
	import { loadYearExport } from '#lib/db/year-export.ts';
	import { saveExport } from '#lib/save-export.ts';

	let view = $state.raw<LettersView | null>(null);
	let failed = $state(false);
	let exporting = $state(false);
	/** The message after the last export. */
	let message = $state<{ text: string; kind: 'ok' | 'warn' | 'error' } | null>(null);

	function today(): string {
		const now = new Date();
		const pad = (value: number) => String(value).padStart(2, '0');
		return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
	}

	async function load(year: number | null = view?.year ?? null) {
		failed = false;
		message = null;
		try {
			view = await loadLetters(appSql, year ?? startYear(await listTaxYears(appSql), today()));
		} catch {
			failed = true;
		}
	}

	onMount(() => {
		void load();
	});

	/** Saves every categorized payment of the year where the editor chooses (D79). */
	async function exportYear(year: number) {
		exporting = true;
		message = null;
		try {
			const rows = await loadYearExport(appSql, year);
			if (rows.length === 0) {
				message = {
					text: `No payments from ${year} are categorized yet. There is nothing to export.`,
					kind: 'warn'
				};
			} else {
				const saved = await saveExport(
					`${yearTitle(year)}.xlsx`,
					writeXlsx(yearSheetData(year, rows))
				);
				if (saved !== null) message = { text: `Saved ${saved}.`, kind: 'ok' };
			}
		} catch {
			message = {
				text: 'The file could not be saved. Choose another folder and try again.',
				kind: 'error'
			};
		}
		exporting = false;
	}

	function count(n: number, one: string, many: string): string {
		return `${n} ${n === 1 ? one : many}`;
	}

	const checklist = $derived(view?.checklist ?? null);
	const blocked = $derived(
		checklist !== null && (checklist.toCategorize > 0 || checklist.missingDescriptions.length > 0)
	);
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
						void load(Number(event.currentTarget.value));
					}}
				>
					{#each view.years as year (year)}
						<option value={year}>{year}</option>
					{/each}
				</select>
			</label>
		{/if}
		<button
			type="button"
			class="button secondary export"
			disabled={exporting}
			aria-describedby="export-help"
			onclick={() => view && exportYear(view.year)}
		>
			Export the year
		</button>
	</div>
	<p class="muted" id="export-help">
		"Export the year" saves every categorized payment of {view.year} as an Excel file (.xlsx). It has
		money in and money out, PayPal and checks, one row per split line.
	</p>
	<div role="status">
		{#if message}
			<p class={['notice', message.kind]}>{message.text}</p>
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
								<td>{letter.version === 2 ? 'Includes a subscription' : 'Contributions only'}</td>
								<td>{letter.hasAddress ? 'Yes' : 'None'}</td>
								<td>Draft</td>
							</tr>
						{/each}
					</tbody>
				</table>
				<p class="muted">Open a letter to read it as it will be printed.</p>
			{/if}
		</section>
	</div>
{/if}

<style>
	.title {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		align-items: baseline;
	}

	.export {
		margin-left: auto;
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

	.names {
		margin: 6px 0;
		padding-left: 18px;
	}
</style>
