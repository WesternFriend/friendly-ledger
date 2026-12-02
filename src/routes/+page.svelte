<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { loadHome, type HomeView } from '#lib/db/home.ts';
	import { appSql } from '#lib/db/sql.ts';
	import {
		checklist,
		currentMonth,
		monthLine,
		monthState,
		nameOfMonth,
		nextStep,
		STATE_LABELS,
		type MonthState,
		type StepKey
	} from '#lib/domain/home.ts';

	let home = $state.raw<HomeView | null>(null);
	let failed = $state(false);

	// Closing a month is not built yet, so that step has no link.
	const routes = {
		import: '/import',
		checks: '/checks',
		categorize: '/categorize',
		close: null
	} as const satisfies Record<StepKey, string | null>;

	// A shape beside each state, so the state never depends on color alone.
	const marks: Record<MonthState, string> = { closed: '✓', in_progress: '●', not_started: '○' };

	function today(): string {
		const now = new Date();
		const pad = (value: number) => String(value).padStart(2, '0');
		return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
	}

	onMount(async () => {
		try {
			home = await loadHome(appSql, today());
		} catch {
			failed = true;
		}
	});

	const current = $derived(home ? currentMonth(home.months) : null);
	const next = $derived(current ? nextStep(current) : null);

	const attention = $derived.by(() => {
		if (!home) return [];
		const { toCategorize, unlinkedSubscriptions, possibleMatches, batchesOff } = home.attention;
		const one = (count: number, single: string, many: string) => (count === 1 ? single : many);
		return [
			{
				count: toCategorize,
				title: one(toCategorize, 'Payment to categorize', 'Payments to categorize'),
				text: 'Give each one an account. Most have a suggestion already.',
				route: routes.categorize,
				action: 'Categorize'
			},
			{
				count: unlinkedSubscriptions,
				title: one(
					unlinkedSubscriptions,
					'PayPal subscription is not linked to a plan',
					'PayPal subscriptions are not linked to a plan'
				),
				text: 'Confirm one payment of each with its plan. Renewals then match automatically.',
				route: routes.categorize,
				action: 'Open payments'
			},
			{
				count: possibleMatches,
				title: one(
					possibleMatches,
					'New donor may be the same person as another donor',
					'New donors may be the same people as other donors'
				),
				text: 'Answer "Same person" or "New donor" on the payment. One donor gets one letter.',
				route: routes.categorize,
				action: 'Open payments'
			},
			{
				count: batchesOff,
				title: one(
					batchesOff,
					'Deposit batch does not match the bank statement',
					'Deposit batches do not match the bank statement'
				),
				text: 'A missing check or a typing mistake is the usual cause.',
				route: routes.checks,
				action: 'Open checks'
			}
		].filter((row) => row.count > 0);
	});
</script>

{#if failed}
	<h1>Home</h1>
	<p class="notice error" role="alert">
		The database could not be read. Close the app and open it again.
	</p>
{:else if home}
	<header class="top">
		<div>
			<h1>Tax year {home.year}</h1>
			<p class="muted">Work through one month at a time. Letters go out in January.</p>
		</div>
		{#if next}
			<a class="button next" href={resolve(routes[next.key])}>{next.label}</a>
		{:else if !current}
			<a class="button next" href={resolve('/import')}>Next step: import a PayPal file</a>
		{/if}
	</header>

	<section aria-labelledby="months-heading">
		<h2 id="months-heading" class="visually-hidden">Months</h2>
		<ol class="months">
			{#each home.months as month (month.month)}
				{@const state = monthState(month)}
				<li class={['month', state, { current: month === current }]}>
					<span class="state">
						<span aria-hidden="true">{marks[state]}</span>
						{STATE_LABELS[state]}
					</span>
					<span class="name">{nameOfMonth(month.month)}</span>
					<span class="line muted">{monthLine(month)}</span>
				</li>
			{/each}
		</ol>
	</section>

	<div class="columns">
		{#if current}
			<section class="card" aria-labelledby="current-heading">
				<h2 id="current-heading">{nameOfMonth(current.month)}: what is left</h2>
				<ul class="steps">
					{#each checklist(current) as step (step.key)}
						{@const route = routes[step.key]}
						<li>
							<span class="mark" aria-hidden="true">{step.done ? '✓' : '○'}</span>
							<span class="visually-hidden">{step.done ? 'Done:' : 'To do:'}</span>
							{#if route && !step.done}
								<a href={resolve(route)}>{step.label}</a>
							{:else}
								{step.label}
							{/if}
							{#if !route}
								<span class="muted">· Not available yet</span>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		<section class="card attention" aria-labelledby="attention-heading">
			<h2 id="attention-heading">Needs your attention</h2>
			{#if attention.length === 0}
				<p class="muted">Nothing needs your attention.</p>
			{:else}
				<ul class="rows">
					{#each attention as row (row.title)}
						<li>
							<span class="count">{row.count}</span>
							<span class="what">
								<strong>{row.title}</strong>
								<span class="muted">{row.text}</span>
							</span>
							<a class="button secondary" href={resolve(row.route)}>{row.action}</a>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	</div>
{:else}
	<h1>Home</h1>
	<p class="muted">Loading…</p>
{/if}

<style>
	.top {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 24px;
		margin-bottom: 20px;
	}

	.top p {
		margin: 4px 0 0;
	}

	.next {
		flex: none;
		padding: 12px 18px;
		font-weight: 600;
	}

	.months {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
		gap: 10px;
		margin: 0 0 20px;
		padding: 0;
		list-style: none;
	}

	.month {
		display: grid;
		gap: 2px;
		min-height: 86px;
		align-content: start;
		padding: 12px 14px;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-card);
	}

	.month.current {
		border-color: var(--accent);
		box-shadow: inset 0 0 0 1px var(--accent);
	}

	.state {
		font-size: 13px;
		font-weight: 600;
		color: var(--text-muted);
	}

	.closed .state {
		color: var(--ok-text);
	}

	.in_progress .state {
		color: var(--warn-text);
	}

	.name {
		font-size: 16px;
		font-weight: 600;
	}

	.line {
		font-size: 13px;
	}

	.columns {
		display: grid;
		grid-template-columns: minmax(260px, 1fr) minmax(0, 2fr);
		gap: 20px;
		align-items: start;
	}

	.steps,
	.rows {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.steps li {
		padding: 4px 0;
	}

	.mark {
		display: inline-block;
		width: 1.2em;
		font-weight: 700;
	}

	.attention {
		padding: 0;
	}

	.attention h2,
	.attention > p {
		margin: 0;
		padding: 14px 20px;
	}

	.rows li {
		display: flex;
		align-items: center;
		gap: 16px;
		padding: 12px 20px;
		border-top: 1px solid var(--border);
	}

	.count {
		width: 44px;
		font-size: 22px;
		font-weight: 700;
		text-align: right;
		color: var(--warn-text);
	}

	.what {
		flex: 1;
		display: grid;
		gap: 2px;
	}

	.what .muted {
		font-size: 13px;
	}
</style>
