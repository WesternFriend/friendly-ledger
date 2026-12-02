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
		type MonthFacts,
		type MonthState,
		type StepKey
	} from '#lib/domain/home.ts';

	let home = $state.raw<HomeView | null>(null);
	let failed = $state(false);
	/** The month the editor chose in the row of months. null: the month she is working on. */
	let chosen = $state<number | null>(null);

	// Closing a month is not built yet, so that step has no link.
	const routes = {
		import: '/import',
		categorize: '/categorize',
		checks: '/checks',
		close: null
	} as const satisfies Record<StepKey, string | null>;

	// A shape for each state, so the state never depends on color alone.
	const marks: Record<MonthState, string> = {
		closed: '✓',
		in_progress: '◐',
		to_do: '●',
		not_started: '○'
	};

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

	const working = $derived(home ? currentMonth(home.months) : null);
	const current = $derived(home?.months.find((month) => month.month === chosen) ?? working);
	const next = $derived(current ? nextStep(current) : null);

	/** "October, to do, 12 to categorize": what a screen reader hears for a month. */
	function spoken(month: MonthFacts): string {
		const state = STATE_LABELS[monthState(month)].toLowerCase();
		return [nameOfMonth(month.month), state, monthLine(month)].filter(Boolean).join(', ');
	}

	// Exceptions only: what the steps of a month do not cover.
	const attention = $derived.by(() => {
		if (!home) return [];
		const { unlinkedSubscriptions, possibleMatches, batchesOff } = home.attention;
		const one = (count: number, single: string, many: string) =>
			`${count} ${count === 1 ? single : many}`;
		return [
			{
				count: possibleMatches,
				title: one(possibleMatches, 'possible duplicate donor', 'possible duplicate donors'),
				text: 'Check whether they are the same person.',
				route: routes.categorize,
				action: 'Open payments'
			},
			{
				count: unlinkedSubscriptions,
				title: one(
					unlinkedSubscriptions,
					'PayPal subscription is not linked to a plan',
					'PayPal subscriptions are not linked to a plan'
				),
				text: 'Its payment is confirmed, but two plans share the price. Choose the plan on the payment.',
				route: routes.categorize,
				action: 'Open payments'
			},
			{
				count: batchesOff,
				title: one(
					batchesOff,
					'deposit batch does not match the bank statement',
					'deposit batches do not match the bank statement'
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
				<li>
					<button
						type="button"
						class={['chip', state, { current: month === current }]}
						aria-pressed={month === current}
						aria-label={spoken(month)}
						title={spoken(month)}
						onclick={() => {
							chosen = month.month;
						}}
					>
						<span class="mark" aria-hidden="true">{marks[state]}</span>
						{nameOfMonth(month.month).slice(0, 3)}
					</button>
				</li>
			{/each}
		</ol>
	</section>

	{#if current}
		{@const state = monthState(current)}
		{@const line = monthLine(current)}
		<section class="card month" aria-labelledby="current-heading">
			<div class="month-head">
				<h2 id="current-heading">{nameOfMonth(current.month)}</h2>
				<span class={['state', state]}>
					<span aria-hidden="true">{marks[state]}</span>
					{STATE_LABELS[state]}
				</span>
			</div>
			{#if line}<p class="muted">{line}</p>{/if}
			<ol class="steps">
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
						{#if !route && !step.done}
							<span class="muted">· After the steps above</span>
						{/if}
					</li>
				{/each}
			</ol>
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
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin: 0 0 20px;
		padding: 0;
		list-style: none;
	}

	.chip {
		display: inline-flex;
		gap: 6px;
		align-items: center;
		padding: 6px 12px;
		font: inherit;
		font-size: 14px;
		color: var(--text-muted);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 999px;
		cursor: pointer;
	}

	.chip.closed,
	.chip.in_progress,
	.chip.to_do {
		color: var(--text);
	}

	.chip.current {
		font-weight: 600;
		color: var(--text);
		border-color: var(--accent);
		box-shadow: inset 0 0 0 1px var(--accent);
	}

	.closed .mark,
	.state.closed {
		color: var(--ok-text);
	}

	.in_progress .mark,
	.to_do .mark,
	.state.in_progress,
	.state.to_do {
		color: var(--warn-text);
	}

	.month {
		padding: 24px 28px;
	}

	.month-head {
		display: flex;
		gap: 12px;
		align-items: baseline;
	}

	.month h2 {
		margin: 0;
		font-size: 24px;
	}

	.state {
		font-size: 13px;
		font-weight: 600;
		color: var(--text-muted);
	}

	.month p {
		margin: 4px 0 0;
	}

	.steps,
	.rows {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.steps {
		margin-top: 16px;
		font-size: 16px;
	}

	.steps li {
		padding: 6px 0;
	}

	.steps .mark {
		display: inline-block;
		width: 1.4em;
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

	.attention h2 {
		font-size: 15px;
	}

	.attention > p {
		padding-top: 0;
	}

	.rows li {
		display: flex;
		align-items: center;
		gap: 16px;
		padding: 12px 20px;
		border-top: 1px solid var(--border);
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
