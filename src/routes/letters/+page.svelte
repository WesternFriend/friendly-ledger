<!-- Year-end letters: who gets a letter and the checklist before sending (docs/screens/letters.md). -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import {
		listTaxYears,
		loadLetters,
		markPricesChecked,
		startYear,
		type LettersView
	} from '#lib/db/letters.ts';
	import ChecklistMark from '#lib/components/ChecklistMark.svelte';
	import { appSql } from '#lib/db/sql.ts';
	import { formatDate } from '#lib/domain/import-plan.ts';
	import { formatCents } from '#lib/domain/money.ts';

	let view = $state.raw<LettersView | null>(null);
	let failed = $state(false);
	let checkFailed = $state(false);
	let checking = $state(false);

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

	async function pricesAreRight() {
		if (!view) return;
		checking = true;
		checkFailed = false;
		try {
			await markPricesChecked(appSql, view.year);
			view = await loadLetters(appSql, view.year);
		} catch {
			checkFailed = true;
		} finally {
			checking = false;
		}
	}

	/** A date stored by SQLite (UTC, "YYYY-MM-DD HH:MM:SS") as "Dec 11, 2026" on this computer. */
	function localDate(stored: string): string {
		const when = new Date(`${stored.replace(' ', 'T')}Z`);
		if (Number.isNaN(when.getTime())) return stored;
		const pad = (value: number) => String(value).padStart(2, '0');
		return formatDate(`${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}`);
	}

	function count(n: number, one: string, many: string): string {
		return `${n} ${n === 1 ? one : many}`;
	}

	const checklist = $derived(view?.checklist ?? null);
	const pricesOpen = $derived(
		checklist !== null && (checklist.pricesCheckedAt === null || checklist.pricesChangedAfterCheck)
	);
	const blocked = $derived(
		checklist !== null &&
			(checklist.toCategorize > 0 || checklist.missingDescriptions.length > 0 || pricesOpen)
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
	</div>
	<p class="muted">
		One letter for each donor, with their contribution total for {view.year}. The letters are built
		from the payments you have categorized.
	</p>
	<p>
		Who gets a letter: every donor whose {view.year} contribution total is more than
		{formatCents(view.minContributionCents)}.
		<a href={resolve('/settings')}>Change in Settings</a>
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
							not in the totals below.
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
							received. {n === 1 ? 'Its letter' : 'Their letters'} cannot say it.
							<ul class="names">
								{#each checklist.missingDescriptions as entry (`${entry.donorId}-${entry.dateLocal}-${entry.paidCents}`)}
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

				<li>
					{#if pricesOpen}
						<ChecklistMark kind="todo" />
						<div>
							{#if checklist.pricesCheckedAt !== null}
								The {view.year} price list changed after you checked it on
								{localDate(checklist.pricesCheckedAt)}. Check it again.
							{:else}
								Check the {view.year} price list. Letters state the value of each subscription.
							{/if}
							<div class="actions item-actions">
								<a href={resolve('/settings/prices')}>Open price list</a>
								<button
									type="button"
									class="button secondary"
									disabled={checking}
									onclick={pricesAreRight}
								>
									The {view.year} prices are right
								</button>
							</div>
							{#if checkFailed}
								<p class="notice error" role="alert">The check was not saved. Try again.</p>
							{/if}
						</div>
					{:else}
						<ChecklistMark kind="done" />
						<div>
							{view.year} price list checked on {localDate(checklist.pricesCheckedAt ?? '')}.
						</div>
					{/if}
				</li>

				{#if checklist.duplicateNames.length > 0}
					{@const n = checklist.duplicateNames.length}
					<li>
						<ChecklistMark kind="check" />
						<div>
							<strong>{count(n, 'name', 'names')}</strong>
							{n === 1 ? 'belongs' : 'belong'} to more than one donor. If they are one person, they get
							two letters, each with part of the total.
							<ul class="names">
								{#each checklist.duplicateNames as entry (entry.name)}
									<li>{entry.name} ({entry.donors} donors)</li>
								{/each}
							</ul>
							<span class="muted">Merging donors comes with the Donors screen.</span>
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

				{#if checklist.organizationsLeftOut.length > 0}
					{@const names = checklist.organizationsLeftOut}
					<li>
						<ChecklistMark kind="info" />
						<div>
							<strong>{count(names.length, 'organization', 'organizations')}</strong>
							{names.length === 1 ? 'has' : 'have'} contributions in {view.year}: {names.join(
								', '
							)}. Organizations get no letter for now.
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
									{#if letter.organization}
										<span class="muted small">Organization</span>
									{/if}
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

	.item-actions {
		margin-top: 8px;
	}

	.small {
		display: block;
		font-size: 13px;
	}
</style>
