<!-- Letter preview: one donor's letter as it will be printed (docs/screens/letter-preview.md). -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { loadLetter, type LetterView } from '#lib/db/letters.ts';
	import LetterText from '#lib/components/LetterText.svelte';
	import { appSql } from '#lib/db/sql.ts';
	import { formatDate } from '#lib/domain/import-plan.ts';
	import { formatCents } from '#lib/domain/money.ts';
	import { saveLettersPdf, type SaveMessage } from '#lib/save-letters.ts';

	let view = $state.raw<LetterView | null>(null);
	let missing = $state(false);
	let failed = $state(false);
	let highlight = $state(true);
	let busy = $state(false);
	let message = $state<SaveMessage | null>(null);

	const year = $derived(Number(page.params.year));
	const donorId = $derived(Number(page.params.donor));

	function today(): string {
		const now = new Date();
		const pad = (value: number) => String(value).padStart(2, '0');
		return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
	}

	async function load(forYear: number, forDonor: number) {
		failed = false;
		missing = false;
		view = null;
		message = null;
		try {
			view = await loadLetter(appSql, forYear, forDonor, today());
			missing = view === null;
		} catch {
			failed = true;
		}
	}

	async function savePdf(shown: LetterView) {
		if (!shown.letter) return;
		busy = true;
		message = null;
		message = await saveLettersPdf(`${shown.name} ${shown.year} letter.pdf`, [
			{ name: shown.name, letter: shown.letter }
		]);
		busy = false;
	}

	// Loads again when "Previous letter" or "Next letter" changes the address.
	$effect(() => {
		void load(year, donorId);
	});
</script>

<p class="crumb"><a href={resolve('/letters')}>Back to letters</a></p>

{#if failed}
	<h1>Letter</h1>
	<p class="notice error" role="alert">The letter could not be loaded. Nothing was changed.</p>
	<button type="button" class="button secondary" onclick={() => load(year, donorId)}>
		Try again
	</button>
{:else if missing}
	<h1>Letter</h1>
	<p class="notice">This donor is not in the app any more.</p>
{:else if !view}
	<h1>Letter</h1>
	<p class="muted" role="status">Loading the letter…</p>
{:else if !view.letter}
	<h1>{view.name}</h1>
	<p>
		{view.name} gets no {view.year} letter. Their contribution total is
		{formatCents(view.summary.totalCents)}.
	</p>
{:else}
	{@const letter = view.letter}
	<div class="layout">
		<aside class="panel" aria-labelledby="donor-heading">
			<h1 id="donor-heading">{view.name}</h1>
			{#if view.sentAt}
				<p class="notice ok">
					Sent on {formatDate(view.sentAt)}. This letter keeps the copy it was sent with. Changes to
					the donor or to Settings do not change it.
				</p>
			{/if}
			{#if letter.incomplete}
				{@const missing = view.summary.missingDescriptions}
				<div class="notice error">
					<p>
						This letter is not complete. {missing.length === 1
							? 'A payment includes'
							: `${missing.length} payments include`} a subscription, but the app does not know what the
						donor received:
					</p>
					<ul>
						{#each missing as payment (payment.id)}
							<li>{formatCents(payment.paidCents)} on {formatDate(payment.dateLocal)}</li>
						{/each}
					</ul>
				</div>
			{:else if view.summary.version === 2}
				<p>
					Version 2: includes a subscription. The letter says what the donor received for each
					payment that includes one.
				</p>
			{:else}
				<p>Version 1: contributions only.</p>
			{/if}
			<p>
				Contribution total for {view.year}: <strong>{formatCents(view.summary.totalCents)}</strong>
			</p>

			<table class="list counted">
				<caption class="visually-hidden">Payments counted</caption>
				<thead>
					<tr>
						<th scope="col">Date</th>
						<th scope="col" class="amount">Paid</th>
						<th scope="col" class="amount">Contribution</th>
					</tr>
				</thead>
				<tbody>
					{#each view.summary.payments as payment (payment.id)}
						<tr>
							<td>
								{formatDate(payment.dateLocal)}
								{#if payment.isRefund}<span class="muted small">Refund</span>{/if}
								{#if payment.refunded}<span class="muted small">
										Refunded in part or in full
									</span>{/if}
							</td>
							<td class="amount">{formatCents(payment.paidCents)}</td>
							<td class="amount">{formatCents(payment.contributionCents)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
			<p class="muted">Only categorized payments are counted.</p>

			<label class="toggle">
				<input type="checkbox" bind:checked={highlight} />
				Highlight what the app fills in
			</label>

			<div class="sources">
				<h2>Where each part comes from</h2>
				<p>
					<strong>Donor:</strong> the name, the greeting, and the address when one was typed in.
				</p>
				<p>
					<strong>Categorized payments:</strong> the contribution total, and for version 2 each payment
					that includes a subscription.
				</p>
				<p>
					<strong>Settings:</strong> the heading, the organization's name and EIN, the closing paragraph
					and the signer.
				</p>
				<p><strong>Price list:</strong> what the donor received, for version 2.</p>
			</div>

			{#if view.summary.version === 2}
				<p class="notice warn">
					<strong>Check with the accountant:</strong> the wording for payments that include a subscription
					is new.
				</p>
			{/if}

			<div class="pdf">
				<button
					type="button"
					class="button"
					disabled={busy || view.blocked}
					onclick={() => view && savePdf(view)}
				>
					Save PDF
				</button>
				{#if view.blocked}
					<p class="muted">
						You can save the PDF when the items marked To do on Year-end letters are done.
					</p>
				{/if}
				{#if message}
					<p class={['notice', message.kind]} role={message.kind === 'error' ? 'alert' : 'status'}>
						{message.text}
					</p>
				{/if}
			</div>

			<nav class="actions" aria-label="Other letters">
				{#if view.previousDonorId === null}
					<button type="button" class="button secondary" disabled>Previous letter</button>
				{:else}
					<a
						class="button secondary"
						href={resolve('/letters/[year]/[donor]', {
							year: String(year),
							donor: String(view.previousDonorId)
						})}
					>
						Previous letter
					</a>
				{/if}
				{#if view.nextDonorId === null}
					<button type="button" class="button secondary" disabled>Next letter</button>
				{:else}
					<a
						class="button secondary"
						href={resolve('/letters/[year]/[donor]', {
							year: String(year),
							donor: String(view.nextDonorId)
						})}
					>
						Next letter
					</a>
				{/if}
			</nav>
		</aside>

		<article class="paper" aria-label="Letter to {view.name}">
			<header>
				<p class="heading">{letter.heading}</p>
			</header>
			<p><LetterText paragraph={letter.date} {highlight} /></p>
			{#if letter.address}
				<p class="address">
					{#each letter.address as line, index (index)}
						<LetterText paragraph={line} {highlight} /><br />
					{/each}
				</p>
			{/if}
			<p><LetterText paragraph={letter.greeting} {highlight} /></p>
			{#each letter.body as paragraph, index (index)}
				<p><LetterText {paragraph} {highlight} /></p>
			{/each}
			<p>{letter.signOff}</p>
			<div class="signature" aria-hidden="true"></div>
			<p class="signer">{letter.signerName}<br />{letter.signerTitle}</p>
		</article>
	</div>
{/if}

<style>
	.layout {
		display: grid;
		grid-template-columns: minmax(260px, 340px) 1fr;
		gap: 24px;
		align-items: start;
	}

	@media (width < 900px) {
		.layout {
			grid-template-columns: 1fr;
		}
	}

	.counted {
		margin-bottom: 4px;
		font-size: 14px;
	}

	.small {
		display: block;
		font-size: 13px;
	}

	.toggle {
		display: flex;
		gap: 8px;
		align-items: center;
		margin: 16px 0;
	}

	.sources {
		padding: 12px 14px;
		font-size: 14px;
		background: var(--surface-2);
		border-radius: var(--radius);
	}

	.sources h2 {
		font-size: 15px;
	}

	.sources p {
		margin: 0 0 6px;
	}

	.panel .notice.warn {
		margin-top: 16px;
	}

	.panel .actions,
	.pdf {
		margin-top: 16px;
	}

	/* The letter is always printed dark on white, in both themes. */
	.paper {
		max-width: 680px;
		padding: 56px 64px;
		font-family: var(--font-letter);
		font-size: 15px;
		line-height: 1.55;
		color: var(--paper-text);
		background: var(--paper-bg);
		border: 1px solid var(--paper-rule);
		border-radius: 4px;
	}

	.paper header {
		margin-bottom: 24px;
		padding-bottom: 12px;
		text-align: center;
		border-bottom: 1px solid var(--paper-rule);
	}

	.heading {
		margin: 0;
		font-size: 30px;
		font-weight: 700;
	}

	.signature {
		height: 48px;
	}
</style>
