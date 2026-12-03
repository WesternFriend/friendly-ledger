<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import {
		loadPriceList,
		DESCRIPTION_NEEDED,
		Refused,
		SavedNotApplied,
		savePlanLetterDescription,
		savePlanPrice,
		savePlanShortName,
		type PriceList,
		type PriceRow
	} from '#lib/db/reference.ts';
	import { appSql } from '#lib/db/sql.ts';
	import { formatCents } from '#lib/domain/money.ts';
	import { letterBadge, statesValue, type PricePart } from '#lib/domain/prices.ts';

	let list = $state.raw<PriceList | null>(null);
	let failed = $state(false);
	/** What the last change did, shown under the row that was changed. */
	let saved = $state<{ planId: number; ok: boolean; text: string } | null>(null);

	/** The plan that was refused because the words for the letter are missing. */
	let asked = $state<number | null>(null);

	const groups = [
		{ kind: 'subscription', title: 'Subscriptions' },
		{ kind: 'recurring_donation', title: 'Monthly donations' },
		{ kind: 'one_time', title: 'One-time products' }
	];

	const parts: { part: PricePart; label: string }[] = [
		{ part: 'price', label: 'Price' },
		{ part: 'value', label: 'Value' },
		{ part: 'contribution', label: 'Contribution' }
	];

	onMount(async () => {
		try {
			list = await loadPriceList(appSql, new Date().getFullYear());
		} catch {
			failed = true;
		}
	});

	/** The amount a field shows. Empty for a plan with no price yet. */
	function shown(row: PriceRow, part: PricePart): string {
		if (row.priceCents === null) return '';
		const value = row.valueCents ?? 0;
		const cents = { price: row.priceCents, value, contribution: row.priceCents - value };
		return formatCents(cents[part]);
	}

	/**
	 * Runs one change of a row and says under that row what happened. A change that is refused
	 * puts the field back to what it was.
	 */
	async function change(
		row: PriceRow,
		field: HTMLInputElement,
		before: string,
		action: (input: string) => Promise<string>
	) {
		if (!list || field.value.trim() === before) return;
		const { planId } = row;
		try {
			const text = await action(field.value);
			list = await loadPriceList(appSql, list.year);
			saved = { planId, ok: true, text };
		} catch (error) {
			if (error instanceof SavedNotApplied) {
				list = await loadPriceList(appSql, list.year);
				saved = { planId, ok: false, text: error.message };
				return;
			}
			field.value = before;
			const why = error instanceof Refused ? error.message : 'The change could not be saved.';
			// Show the field for the letter, so she can fill it in and try again.
			if (why === DESCRIPTION_NEEDED) asked = planId;
			saved = { planId, ok: false, text: `${why} Nothing was changed.` };
		}
	}

	function savePart(row: PriceRow, part: PricePart, field: HTMLInputElement) {
		const year = list?.year ?? new Date().getFullYear();
		void change(row, field, shown(row, part), async (input) => {
			const text = await savePlanPrice(appSql, row.planId, year, { part, input });
			// The amounts are saved, so the row itself now says whether it needs the words.
			if (asked === row.planId) asked = null;
			return text;
		});
	}

	function saveShortName(row: PriceRow, field: HTMLInputElement) {
		void change(row, field, row.shortName, async (input) => {
			await savePlanShortName(appSql, row.planId, input);
			return `Saved. The plan is now shown as "${input.trim()}".`;
		});
	}

	function saveDescription(row: PriceRow, field: HTMLInputElement) {
		const year = list?.year ?? new Date().getFullYear();
		void change(row, field, row.letterDescription ?? '', async (input) => {
			await savePlanLetterDescription(appSql, row.planId, year, input);
			const words = input.trim();
			// The words are quoted, so she can check the sentence where she typed it.
			return words === '' ? 'Saved.' : `Saved. The letter will say: you received ${words}.`;
		});
	}

	/**
	 * Only a plan whose letter states a value needs the words: one with a value and a
	 * contribution. So does a plan that was just refused for them.
	 */
	function showsDescription(row: PriceRow): boolean {
		if (asked === row.planId) return true;
		return (
			row.priceCents !== null &&
			statesValue({ priceCents: row.priceCents, valueCents: row.valueCents ?? 0 })
		);
	}

	function badge(row: PriceRow): string {
		if (row.priceCents === null) return 'No price yet';
		return letterBadge({ priceCents: row.priceCents, valueCents: row.valueCents ?? 0 });
	}

	function money(cents: number | null): string {
		return cents === null ? 'No rate' : formatCents(cents);
	}

	function tier(min: number, max: number | null): string {
		return max === null ? `${min} or more subscribers` : `${min} to ${max} subscribers`;
	}
</script>

<p class="crumb"><a href={resolve('/settings')}>Settings</a> › Price list</p>

{#if failed}
	<h1>Price list</h1>
	<p class="notice error" role="alert">
		The database could not be read. Close the app and open it again.
	</p>
{:else if list}
	<h1>{list.year} price list</h1>
	<p class="notice">
		<strong>Why two numbers?</strong> The price is what the subscriber pays. The value is what the subscription
		is worth. When someone pays more than the value, the rest is a contribution they can deduct. A Patron
		subscription works this way: it is a Basic subscription plus a contribution.
	</p>
	<p class="muted">
		Changes save automatically. They apply to new imports and to payments you haven't confirmed yet.
	</p>

	<section class="card" aria-labelledby="prices-heading">
		<h2 id="prices-heading">Plans</h2>
		<p class="muted">
			The price is always the value plus the contribution. Name: write it so it fits in a sentence,
			for example: the ___ price.
		</p>
		<table class="list plans">
			<thead>
				<tr>
					<th scope="col">Plan</th>
					{#each parts as column (column.part)}
						<th scope="col" class="amount">{column.label}</th>
					{/each}
					<th scope="col">On the letter</th>
				</tr>
			</thead>
			{#each groups as group (group.kind)}
				{@const rows = list.prices.filter((row) => row.kind === group.kind)}
				{#if rows.length > 0}
					<tbody>
						<tr class="group">
							<th scope="colgroup" colspan="5">{group.title}</th>
						</tr>
						{#each rows as row (row.planId)}
							<tr>
								<td>
									<input
										type="text"
										class="short"
										aria-label="Name of {row.planName}"
										value={row.shortName}
										onchange={(event) => {
											saveShortName(row, event.currentTarget);
										}}
									/>
									<span class="muted paypal">PayPal: {row.planName}</span>
									{#if showsDescription(row)}
										<label class="received">
											<span>On the letter: you received</span>
											<input
												type="text"
												placeholder="a one-year … subscription to Western Friend"
												value={row.letterDescription ?? ''}
												onchange={(event) => {
													saveDescription(row, event.currentTarget);
												}}
											/>
										</label>
									{/if}
								</td>
								{#each parts as column (column.part)}
									<td class="amount">
										<input
											type="text"
											inputmode="decimal"
											class="money"
											aria-label="{column.label} of {row.shortName}"
											value={shown(row, column.part)}
											disabled={row.priceCents === null && column.part !== 'price'}
											onchange={(event) => {
												savePart(row, column.part, event.currentTarget);
											}}
										/>
									</td>
								{/each}
								<td><span class="badge">{badge(row)}</span></td>
							</tr>
							{#if saved?.planId === row.planId}
								<tr class="result">
									<td colspan="5">
										<p class={['notice', saved.ok ? 'ok' : 'error']}>{saved.text}</p>
									</td>
								</tr>
							{/if}
						{/each}
					</tbody>
				{/if}
			{/each}
		</table>
		<!-- The message under the row, repeated here for a screen reader. -->
		<div role="status" class="visually-hidden">{saved?.text ?? ''}</div>
	</section>

	<section class="card" aria-labelledby="group-heading">
		<h2 id="group-heading">Group rates, for each subscriber</h2>
		<p class="muted">
			Paid by check. All of it goes to 400 · Subscriptions, and there is no letter. The app does not
			suggest group orders: choose the account by hand.
		</p>
		{#if list.groupRates.length === 0}
			<p>No group rates for {list.year} yet.</p>
		{:else}
			<table class="list">
				<thead>
					<tr>
						<th scope="col">Group size</th>
						<th scope="col" class="amount">Print</th>
						<th scope="col" class="amount">PDF</th>
						<th scope="col" class="amount">Both</th>
					</tr>
				</thead>
				<tbody>
					{#each list.groupRates as rate (rate.tierMin)}
						<tr>
							<td>{tier(rate.tierMin, rate.tierMax)}</td>
							<td class="amount">{money(rate.printCents)}</td>
							<td class="amount">{money(rate.pdfCents)}</td>
							<td class="amount">{money(rate.bothCents)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}
	</section>
{:else}
	<h1>Price list</h1>
	<p class="muted">Loading…</p>
{/if}

<style>
	.short {
		width: 100%;
		min-width: 340px;
	}

	.paypal {
		display: block;
		margin-top: 2px;
		font-size: 12px;
	}

	.received {
		display: grid;
		gap: 2px;
		margin-top: 8px;
		font-size: 12px;
		color: var(--text-muted);
	}

	.received input {
		width: 100%;
		font-size: 14px;
	}

	.money {
		width: 96px;
		text-align: right;
	}

	.money:disabled {
		background: var(--surface-2);
		border-color: var(--border);
	}

	.plans td {
		vertical-align: top;
	}

	.plans .group th {
		padding-top: 16px;
		color: var(--text);
		background: transparent;
	}

	.badge {
		display: inline-block;
		padding: 4px 10px;
		font-size: 13px;
		white-space: nowrap;
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: 999px;
	}

	.result td {
		padding-top: 0;
	}

	.result .notice {
		margin: 0;
	}

	.crumb {
		margin: 0 0 6px;
		font-size: 13px;
	}

	.card,
	.notice {
		max-width: 980px;
	}

	h1 + .notice {
		margin-top: 12px;
	}
</style>
