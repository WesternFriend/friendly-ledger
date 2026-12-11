<!-- Donors: every donor, with search, flags and the year's contribution total (docs/screens/donors.md). -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { loadDonorList, searchDonors, type DonorListRow } from '#lib/db/donors.ts';
	import { listTaxYears, startYear } from '#lib/db/letters.ts';
	import { appSql } from '#lib/db/sql.ts';
	import { formatCents } from '#lib/domain/money.ts';

	let donors = $state.raw<DonorListRow[] | null>(null);
	let years = $state.raw<number[]>([]);
	let year = $state(0);
	let search = $state('');
	let failed = $state(false);

	function today(): string {
		const now = new Date();
		const pad = (value: number) => String(value).padStart(2, '0');
		return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
	}

	async function load(forYear: number | null = null) {
		failed = false;
		try {
			years = await listTaxYears(appSql);
			year = forYear ?? startYear(years, today());
			donors = await loadDonorList(appSql, year);
		} catch {
			failed = true;
		}
	}

	onMount(() => {
		void load();
	});

	const shown = $derived(donors === null ? [] : searchDonors(donors, search));
</script>

{#if failed}
	<h1>Donors</h1>
	<p class="notice error" role="alert">The donors could not be loaded. Nothing was changed.</p>
	<button type="button" class="button secondary" onclick={() => load(year || null)}>
		Try again
	</button>
{:else if donors === null}
	<h1>Donors</h1>
	<p class="muted" role="status">Loading donors…</p>
{:else}
	<div class="title">
		<h1>Donors</h1>
		{#if years.length > 1}
			<label>
				<span class="visually-hidden">Tax year</span>
				<select
					value={year}
					onchange={(event) => {
						void load(Number(event.currentTarget.value));
					}}
				>
					{#each years as option (option)}
						<option value={option}>{option}</option>
					{/each}
				</select>
			</label>
		{/if}
	</div>

	{#if donors.length === 0}
		<p>No donors yet. Donors are added when you import a PayPal file or record checks.</p>
	{:else}
		<label class="search">
			Search by name or email
			<input type="text" bind:value={search} />
		</label>

		{#if shown.length === 0}
			<p role="status">No donor matches "{search.trim()}".</p>
		{:else}
			<table class="list">
				<thead>
					<tr>
						<th scope="col">Donor</th>
						<th scope="col">Notes</th>
						<th scope="col" class="amount">{year} contributions</th>
					</tr>
				</thead>
				<tbody>
					{#each shown as donor (donor.id)}
						<tr>
							<td>
								<a
									href={resolve('/donors/[year]/[donor]', {
										year: String(year),
										donor: String(donor.id)
									})}
								>
									{donor.name}
								</a>
								{#if donor.emails[0]}<div class="muted small">{donor.emails[0]}</div>{/if}
							</td>
							<td>
								{#if donor.noAddress}<div><span aria-hidden="true">i</span> No address</div>{/if}
								{#if donor.possibleMatch}<div>
										<span aria-hidden="true">?</span> Possible match
									</div>{/if}
							</td>
							<td class="amount">{formatCents(donor.totalCents)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}
	{/if}
{/if}

<style>
	.small {
		font-size: 13px;
	}
	.title {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		align-items: baseline;
	}
	.search {
		display: flex;
		flex-direction: column;
		gap: 4px;
		max-width: 360px;
		margin: 8px 0 16px;
	}
</style>
