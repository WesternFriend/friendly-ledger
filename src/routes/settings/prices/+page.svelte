<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import {
		loadPriceList,
		Refused,
		SavedNotApplied,
		savePlanPrice,
		savePlanShortName,
		type PriceList,
		type PriceRow
	} from '#lib/db/reference.ts';
	import { appSql } from '#lib/db/sql.ts';
	import { formatCents } from '#lib/domain/money.ts';

	let list = $state.raw<PriceList | null>(null);
	let failed = $state(false);
	/** What the last change did, for the message under the tables. */
	let saved = $state<{ ok: boolean; text: string } | null>(null);

	async function saveShortName(row: PriceRow, field: HTMLInputElement) {
		const name = field.value.trim();
		if (name === row.shortName) return;
		try {
			await savePlanShortName(appSql, row.planId, name);
			list = await loadPriceList(appSql, list?.year ?? new Date().getFullYear());
			saved = { ok: true, text: `Saved. The plan is now shown as "${name}".` };
		} catch {
			field.value = row.shortName;
			saved = {
				ok: false,
				text: 'The short name could not be saved. It cannot be empty. Nothing was changed.'
			};
		}
	}

	/**
	 * Saves the price and the value of a plan together, from the two fields of its row. When the
	 * change is refused, both fields go back to what they were.
	 */
	async function savePrice(row: PriceRow, field: HTMLInputElement) {
		const cells = field.closest('tr')?.querySelectorAll<HTMLInputElement>('input.money');
		const [price, value] = cells ?? [];
		if (!list || !price || !value) return;
		const priceBefore = formatCents(row.priceCents ?? 0);
		const valueBefore = formatCents(row.valueCents ?? 0);
		if (price.value.trim() === priceBefore && value.value.trim() === valueBefore) return;
		// null: only the price was changed, so a plan with no contribution keeps none.
		const valueInput = value.value.trim() === valueBefore ? null : value.value;
		try {
			const follows = await savePlanPrice(appSql, row.planId, list.year, price.value, valueInput);
			list = await loadPriceList(appSql, list.year);
			saved = {
				ok: true,
				text: follows
					? 'Saved. The value changed with the price, because this plan has no contribution.'
					: 'Saved. Payments you have not confirmed yet now use this price.'
			};
		} catch (error) {
			if (error instanceof SavedNotApplied) {
				list = await loadPriceList(appSql, list.year);
				saved = { ok: false, text: error.message };
				return;
			}
			price.value = priceBefore;
			value.value = valueBefore;
			const why = error instanceof Refused ? error.message : 'The price could not be saved.';
			saved = { ok: false, text: `${why} Nothing was changed.` };
		}
	}

	const groups = [
		{ kind: 'subscription', title: 'Subscriptions' },
		{ kind: 'recurring_donation', title: 'Monthly donations' },
		{ kind: 'one_time', title: 'One-time products' }
	];

	onMount(async () => {
		try {
			list = await loadPriceList(appSql, new Date().getFullYear());
		} catch {
			failed = true;
		}
	});

	function money(cents: number | null): string {
		return cents === null ? 'No rate' : formatCents(cents);
	}

	function contribution(row: PriceRow): number {
		return (row.priceCents ?? 0) - (row.valueCents ?? 0);
	}

	function note(row: PriceRow): string {
		const part = contribution(row);
		if (part > 0 && (row.valueCents ?? 0) > 0) return 'The letter states the value.';
		return part > 0 ? 'All of it is a contribution.' : 'No contribution, so no letter.';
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
		You can change the short name, the price and the value of a plan. A change is saved when you
		leave the field. The contribution is the price minus the value. A new price applies to new
		imports and to payments you haven't confirmed yet. For a plan with no contribution, the value
		changes with the price.
	</p>

	<section class="card" aria-labelledby="prices-heading">
		<h2 id="prices-heading">Plans</h2>
		<p class="muted">Short name: write it so it fits in a sentence, for example: the ___ price.</p>
		{#each groups as group (group.kind)}
			{@const rows = list.prices.filter((row) => row.kind === group.kind)}
			{#if rows.length > 0}
				<table class="list">
					<caption>{group.title}</caption>
					<thead>
						<tr>
							<th scope="col">Plan, as PayPal names it</th>
							<th scope="col">Short name</th>
							<th scope="col" class="amount">Price</th>
							<th scope="col" class="amount">Value</th>
							<th scope="col" class="amount">Contribution</th>
							<th scope="col">Note</th>
						</tr>
					</thead>
					<tbody>
						{#each rows as row (row.planName)}
							<tr>
								<td>{row.planName}</td>
								<td>
									<input
										type="text"
										class="short"
										aria-label="Short name of {row.planName}"
										value={row.shortName}
										onchange={(event) => {
											void saveShortName(row, event.currentTarget);
										}}
									/>
								</td>
								{#if row.priceCents === null}
									<td colspan="4" class="muted">No price for {list.year} yet.</td>
								{:else}
									<td class="amount">
										<input
											type="text"
											inputmode="decimal"
											class="money"
											aria-label="Price of {row.shortName}"
											value={formatCents(row.priceCents)}
											onchange={(event) => {
												void savePrice(row, event.currentTarget);
											}}
										/>
									</td>
									<td class="amount">
										<input
											type="text"
											inputmode="decimal"
											class="money"
											aria-label="Value of {row.shortName}"
											value={formatCents(row.valueCents ?? 0)}
											onchange={(event) => {
												void savePrice(row, event.currentTarget);
											}}
										/>
									</td>
									<td class="amount">{formatCents(contribution(row))}</td>
									<td>{note(row)}</td>
								{/if}
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}
		{/each}
		<div role="status">
			{#if saved}<p class={['notice', saved.ok ? 'ok' : 'error']}>{saved.text}</p>{/if}
		</div>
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
		min-width: 220px;
	}

	.money {
		width: 96px;
		text-align: right;
	}

	.crumb {
		margin: 0 0 6px;
		font-size: 13px;
	}

	.card,
	.notice {
		max-width: 900px;
	}

	.notice {
		margin-top: 12px;
	}

	caption {
		padding: 12px 0 6px;
		font-weight: 600;
		text-align: left;
	}
</style>
