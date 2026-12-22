<!-- Donor: emails, name, greeting, address, all payments and the letters (docs/screens/donor-detail.md). -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import SaveResult from '#lib/components/SaveResult.svelte';
	import type { DonorFields } from '#lib/db/donors.ts';
	import { appSql } from '#lib/db/sql.ts';
	import { formatDate } from '#lib/domain/import-plan.ts';
	import { formatCents } from '#lib/domain/money.ts';
	import { statusLabel } from '#lib/domain/suggestions.ts';
	import { DonorScreen } from '#lib/screens/donor.svelte.ts';

	function today(): string {
		const now = new Date();
		const pad = (value: number) => String(value).padStart(2, '0');
		return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
	}

	const screen = new DonorScreen(appSql, today);
	const donorId = $derived(Number(page.params.donor));

	// Loads again when a link to the other donor of a possible match changes the address.
	$effect(() => {
		void screen.load(donorId);
	});

	function save(event: SubmitEvent) {
		event.preventDefault();
		void screen.save();
	}

	function addEmail(event: SubmitEvent) {
		event.preventDefault();
		void screen.addEmail();
	}

	const addressFields: { key: keyof DonorFields; label: string }[] = [
		{ key: 'addressLine1', label: 'Address line 1' },
		{ key: 'addressLine2', label: 'Address line 2' },
		{ key: 'city', label: 'City' },
		{ key: 'state', label: 'State' },
		{ key: 'postalCode', label: 'ZIP code' },
		{ key: 'country', label: 'Country' }
	];
</script>

<p class="crumb"><a href={resolve('/donors')}>Back to donors</a></p>

{#if screen.failed}
	<h1>Donor</h1>
	<p class="notice error" role="alert">The donor could not be loaded. Nothing was changed.</p>
	<button type="button" class="button secondary" onclick={() => screen.load(donorId)}>
		Try again
	</button>
{:else if screen.missing}
	<h1>Donor</h1>
	<p class="notice">This donor is not in the app any more.</p>
{:else if !screen.view || !screen.fields}
	<h1>Donor</h1>
	<p class="muted" role="status">Loading the donor…</p>
{:else}
	<h1>{screen.view.fields.name}</h1>
	{#if screen.view.fields.addressLine1 === ''}
		<p class="notice">No address. The letter starts with the date and the greeting.</p>
	{/if}
	{#if screen.view.possibleMatch}
		<p class="notice warn">
			Possible match:
			<a href={resolve('/donors/[donor]', { donor: String(screen.view.possibleMatch.id) })}>
				{screen.view.possibleMatch.name}
			</a>
			has the same name and another email. Answer it on
			<a href={resolve('/categorize')}>Categorize payments</a>.
		</p>
	{/if}

	<section class="card" aria-labelledby="emails-heading">
		<h2 id="emails-heading">Emails</h2>
		{#if screen.view.emails.length === 0}
			<p>No email</p>
		{:else}
			<ul class="plain">
				{#each screen.view.emails as email (email)}
					<li>
						{email}
						<button
							type="button"
							class="link"
							disabled={screen.saving}
							aria-label="Remove {email}"
							onclick={() => screen.removeEmail(email)}
						>
							Remove
						</button>
					</li>
				{/each}
			</ul>
		{/if}
		<form class="new-email" onsubmit={addEmail}>
			<label>
				New email
				<input type="text" bind:value={screen.newEmail} aria-describedby="email-help" />
				<span id="email-help" class="muted small">
					PayPal payments from this email will go to this donor.
				</span>
			</label>
			<div>
				<button type="submit" class="button secondary" disabled={screen.saving}>Add email</button>
			</div>
		</form>
		<SaveResult result={screen.emailResult} />
	</section>

	<section class="card" aria-labelledby="details-heading">
		<h2 id="details-heading">Name, subscriber number, greeting and address</h2>
		<form onsubmit={save}>
			<label>
				Name
				<input type="text" bind:value={screen.fields.name} aria-invalid={screen.nameMissing} />
			</label>
			<label>
				Subscriber number
				<input
					type="text"
					bind:value={screen.fields.subscriberNumber}
					aria-invalid={screen.numberTaken}
					aria-describedby="number-help"
				/>
				<span id="number-help" class="muted small">
					The number in your contact spreadsheet. "Import contacts" uses it to find this donor.
				</span>
			</label>
			<label>
				Greeting
				<input type="text" bind:value={screen.fields.greeting} aria-describedby="greeting-help" />
				<span id="greeting-help" class="muted small">
					The letter says "Dear …,". Leave it empty to use the name.
				</span>
			</label>
			{#each addressFields as field (field.key)}
				<label>
					{field.label}
					<input type="text" bind:value={screen.fields[field.key]} />
				</label>
			{/each}
			{#if screen.hasSentLetter}
				<p class="muted">
					A sent letter keeps the copy it was sent with. Changes here only change letters that are
					not sent yet.
				</p>
			{/if}
			<div>
				<button type="submit" class="button" disabled={screen.saving}>Save changes</button>
			</div>
		</form>
		<SaveResult result={screen.result} />
	</section>

	<section class="card" aria-labelledby="payments-heading">
		<h2 id="payments-heading">Payments</h2>
		{#if screen.view.years.length === 0}
			<p>No payments yet.</p>
		{/if}
		{#each screen.view.years as group (group.year)}
			<h3>{group.year}</h3>
			<table class="list">
				<thead>
					<tr>
						<th scope="col">Date</th>
						<th scope="col" class="amount">Amount</th>
						<th scope="col">Status</th>
						<th scope="col">Split lines</th>
					</tr>
				</thead>
				<tbody>
					{#each group.payments as payment (payment.id)}
						<tr>
							<td>
								{formatDate(payment.dateLocal)}
								{#if payment.isRefund}<span class="muted small">Refund</span>{/if}
							</td>
							<td class="amount">{formatCents(payment.grossCents)}</td>
							<td>{statusLabel(payment.status)}</td>
							<td>
								{#if payment.lines.length === 0}
									<span class="muted">No split lines yet.</span>
								{:else}
									<ul class="plain">
										{#each payment.lines as line, index (index)}
											<li>
												{line.accountCode} · {line.accountName}{line.className
													? `, ${line.className}`
													: ''}: {formatCents(line.amountCents)}
											</li>
										{/each}
									</ul>
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
			<p>
				Contribution total for {group.year}: <strong>{formatCents(group.totalCents)}</strong>. Only
				confirmed payments count.
			</p>
		{/each}
	</section>

	<section class="card" aria-labelledby="letters-heading">
		<h2 id="letters-heading">Letters</h2>
		{#if screen.view.letters.length === 0 && !screen.view.getsLetter}
			<p>No letters yet.</p>
		{:else}
			<ul class="plain">
				{#if screen.view.getsLetter && !screen.storedThisYear}
					<li>
						{screen.view.lettersYear}: not sent yet.
						<a
							href={resolve('/letters/[year]/[donor]', {
								year: String(screen.view.lettersYear),
								donor: String(screen.view.id)
							})}
						>
							Open letter
						</a>
					</li>
				{/if}
				{#each screen.view.letters as letter, index (index)}
					<li>
						{letter.taxYear}: {letter.version === 2
							? 'Includes a subscription'
							: 'Contributions only'}.
						{#if letter.status === 'sent'}
							Sent{letter.sentAt ? ` on ${formatDate(letter.sentAt.slice(0, 10))}` : ''}.
							<a
								href={resolve('/letters/[year]/[donor]', {
									year: String(letter.taxYear),
									donor: String(screen.view.id)
								})}
							>
								Open letter
							</a>
							<div class="muted">
								This letter keeps the copy it was sent with. Changes to the donor or to Settings do
								not change it.
							</div>
						{:else}
							{letter.status === 'ready' ? 'Ready' : 'Draft'}.
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</section>
{/if}

<style>
	.crumb {
		margin: 0 0 6px;
		font-size: 13px;
	}
	.new-email {
		margin-top: 16px;
	}
	.small {
		font-size: 13px;
	}
	input[aria-invalid='true'] {
		border-color: var(--error-text);
	}
	.card {
		margin-top: 16px;
	}
	form {
		display: grid;
		gap: 10px;
		max-width: 420px;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.plain {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.plain > li + li {
		margin-top: 6px;
	}
</style>
