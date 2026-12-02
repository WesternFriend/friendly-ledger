<script lang="ts">
	import { untrack } from 'svelte';
	import { openUrl } from '@tauri-apps/plugin-opener';
	import type { Choices, PaymentLine, PaymentView } from '#lib/db/categorize.ts';
	import { formatAmount, formatDate } from '#lib/domain/import-plan.ts';
	import { letterEffect, subscriptionSentence } from '#lib/domain/letter.ts';
	import { formatCents, toCents } from '#lib/domain/money.ts';
	import {
		checkSplit,
		looksLikeOrganization,
		sourceLabel as sourceText,
		splitChoices,
		OTHER_CURRENCY_REASON,
		splitTotalCents
	} from '#lib/domain/suggestions.ts';

	// One payment of the Categorize screen: details, donor, split lines and actions
	// (docs/screens/categorize.md). The page does the saving; this component only edits.
	interface Props {
		payment: PaymentView;
		choices: Choices;
		/** Why the payment cannot be changed, or null when it can. */
		readOnly: string | null;
		busy: boolean;
		hasPrevious: boolean;
		onconfirm: (lines: PaymentLine[], linkPlanId: number | null) => void;
		onskip: () => void;
		onprevious: () => void;
		onnotright: () => void;
		onnotincome: () => void;
		onrestore: () => void;
		ondonortype: (type: 'person' | 'organization') => void;
		onmatch: (samePerson: boolean) => void;
		onchangedonor: () => void;
	}

	let {
		payment,
		choices,
		readOnly,
		busy,
		hasPrevious,
		onconfirm,
		onskip,
		onprevious,
		onnotright,
		onnotincome,
		onrestore,
		ondonortype,
		onmatch,
		onchangedonor
	}: Props = $props();

	interface DraftLine {
		key: number;
		accountCode: string;
		classCode: string;
		amount: string;
		source: PaymentLine['source'];
	}

	/** "$1,250.00" as the text of an amount field: "1250.00". */
	function amountText(cents: number): string {
		return formatCents(cents).replace('$', '').replaceAll(',', '');
	}

	let nextKey = 0;
	function draft(line: Omit<PaymentLine, 'source'>, source: PaymentLine['source']): DraftLine {
		nextKey += 1;
		return {
			key: nextKey,
			accountCode: line.accountCode,
			classCode: line.classCode ?? '',
			amount: amountText(line.amountCents),
			source
		};
	}

	// The page shows a new editor for each payment, so the first values are all that is needed.
	let lines = $state<DraftLine[]>(
		untrack(() => payment.lines.map((line) => draft(line, line.source)))
	);
	let edited = $state(false);
	let planChoice = $state(untrack(() => String(payment.suggestedPlanId ?? '')));

	function parse(amount: string): number | null {
		try {
			return toCents(amount);
		} catch {
			return null;
		}
	}

	// null: a payment in another currency, which cannot be confirmed.
	const total = $derived(splitTotalCents(payment));
	const isOrganization = $derived(
		payment.donor?.typeConfirmed === true && payment.donor.type === 'organization'
	);

	const looksLikeOrg = $derived(
		payment.donor !== null &&
			!payment.donor.typeConfirmed &&
			looksLikeOrganization(payment.payerName, choices.organizationKeywords)
	);
	/** True when the choices should offer the organization account for the contribution part. */
	const organizationChoices = $derived(isOrganization || looksLikeOrg);

	const parsed = $derived(lines.map((line) => parse(line.amount)));
	const amountsOk = $derived(parsed.every((cents) => cents !== null));
	const check = $derived(
		checkSplit(
			total ?? 0,
			parsed.map((cents) => ({ amountCents: cents ?? 0 }))
		)
	);
	const canLink = $derived(payment.subscriptionId !== null && payment.linkedPlanId === null);
	const linkPlanId = $derived(canLink && planChoice !== '' ? Number(planChoice) : null);
	const canConfirm = $derived(
		readOnly === null && !busy && total !== null && amountsOk && check.canConfirm
	);
	const isTodo = $derived(payment.status === 'suggested' || payment.status === 'needs_decision');

	const sourceLabel = $derived(
		lines.length > 0 && edited ? 'You decided' : sourceText(lines.map((line) => line.source))
	);

	const LETTER_ROLES: Record<string, string> = {
		contribution: 'Contribution',
		value: 'Subscription value',
		none: 'Not on the letter',
		contribution_org: 'Contribution from an organization',
		contribution_matching_org: 'Contribution from a matching organization'
	};

	function account(code: string) {
		return choices.accounts.find((entry) => entry.code === code);
	}

	function letterRole(code: string): string {
		return LETTER_ROLES[account(code)?.letterRole ?? 'none'] ?? 'Not on the letter';
	}

	const effect = $derived(
		letterEffect(
			lines.map((line, index) => ({
				letterRole: account(line.accountCode)?.letterRole ?? 'none',
				amountCents: parsed[index] ?? 0
			})),
			payment.otherContributionCents
		)
	);
	/** What the donor received, from the linked plan, else the plan chosen in the menu. */
	const letterDescription = $derived.by(() => {
		const planId = payment.linkedPlanId ?? (planChoice === '' ? null : Number(planChoice));
		return choices.plans.find((plan) => plan.id === planId)?.letterDescription ?? null;
	});
	const letterSentence = $derived(
		effect.needsSubscriptionSentence &&
			letterDescription !== null &&
			total !== null &&
			choices.subscriptionSentence !== ''
			? subscriptionSentence(choices.subscriptionSentence, {
					dateLocal: payment.dateLocal,
					paidCents: total,
					valueCents: effect.valueCents,
					contributionCents: effect.contributionCents,
					description: letterDescription
				})
			: null
	);

	interface QuickChoice {
		label: string;
		lines: { accountCode: string; amountCents: number }[];
	}

	function single(label: string, accountCode: string): QuickChoice[] {
		return account(accountCode)
			? [{ label, lines: [{ accountCode, amountCents: total ?? 0 }] }]
			: [];
	}

	const quickChoices = $derived.by(() => {
		const list: QuickChoice[] = [];
		const { contributionAccount, organizationAccount } = choices;
		if (payment.suggestionCode === 'organization' || organizationChoices) {
			list.push(...single(`Meeting contribution (${organizationAccount})`, organizationAccount));
		}
		if (payment.suggestionCode === 'recurring_no_price_match') {
			list.push(...single(`Recurring contribution (${contributionAccount})`, contributionAccount));
		}
		// One button per different split among the plans that cost this amount on this date.
		for (const split of splitChoices(choices.planPrices, payment.dateLocal, total ?? 0)) {
			// An organization, or a payer that looks like one, gets 420.2 for the contribution part.
			const swap = organizationChoices && split.contributionAccount === contributionAccount;
			const contributionCode = swap ? organizationAccount : split.contributionAccount;
			list.push({
				label: `${split.planName}: ${split.valueAccount} ${formatCents(split.valueCents)} + ${contributionCode} ${formatCents(split.contributionCents)}`,
				lines: [
					{ accountCode: split.valueAccount, amountCents: split.valueCents },
					{ accountCode: contributionCode, amountCents: split.contributionCents }
				]
			});
		}
		list.push(
			...single(`Contribution (${contributionAccount})`, contributionAccount),
			...single('Subscription (400)', '400'),
			...single('Books (465)', '465')
		);
		return list;
	});

	function useChoice(choice: QuickChoice) {
		lines = choice.lines.map((line) =>
			draft({ ...line, classCode: account(line.accountCode)?.defaultClass ?? null }, 'user')
		);
		edited = true;
	}

	function addLine() {
		const code = organizationChoices ? choices.organizationAccount : choices.contributionAccount;
		lines.push(
			draft(
				{
					accountCode: code,
					classCode: account(code)?.defaultClass ?? null,
					amountCents: amountsOk ? check.remainingCents : 0
				},
				'user'
			)
		);
		edited = true;
	}

	function removeLine(key: number) {
		lines = lines.filter((line) => line.key !== key);
		edited = true;
	}

	function changeAccount(line: DraftLine) {
		line.classCode = account(line.accountCode)?.defaultClass ?? '';
		edited = true;
	}

	function confirm() {
		if (!canConfirm) return;
		onconfirm(
			lines.map((line, index) => ({
				accountCode: line.accountCode,
				classCode: line.classCode === '' ? null : line.classCode,
				amountCents: parsed[index] ?? 0,
				source: edited ? 'user' : line.source
			})),
			linkPlanId
		);
	}

	// Cmd+Enter confirms from anywhere. Plain Enter confirms only when the focus is not in a
	// field, a menu or on a button, so typing an amount never confirms by accident.
	function onkeydown(event: KeyboardEvent) {
		if (event.key !== 'Enter' || event.defaultPrevented) return;
		if (document.querySelector('dialog[open]')) return;
		const target = event.target instanceof HTMLElement ? event.target : null;
		const inControl = target?.closest('input, select, textarea, button, a') !== null;
		if (event.metaKey || !inControl) {
			event.preventDefault();
			confirm();
		}
	}

	function open(url: string) {
		// Opens in the editor's normal browser, where she is signed in to PayPal.
		void openUrl(url);
	}

	const when = $derived.by(() => {
		const [hours = '', minutes = ''] = (payment.timeLocal ?? '').split(':');
		const zone = payment.timeZone === 'America/Los_Angeles' ? 'Pacific' : payment.timeZone;
		const time = payment.timeLocal ? `, ${Number(hours)}:${minutes} ${zone}` : '';
		return `${formatDate(payment.dateLocal)}${time}`;
	});

	// Only US dollar amounts get a dollar sign.
	const grossLabel = $derived(
		payment.currency === 'USD'
			? formatCents(payment.grossCents)
			: `${amountText(payment.grossCents)} ${payment.currency}`
	);

	// Kept out of the markup: the prose check reads handlers there as text for the editor.
	const PAYPAL = 'https://www.paypal.com';
	const paymentUrl = $derived(
		`${PAYPAL}/activity/payment/${encodeURIComponent(payment.transactionId ?? '')}`
	);
	const subscriptionUrl = $derived(
		`${PAYPAL}/billing/subscriptions/${encodeURIComponent(payment.subscriptionId ?? '')}`
	);
	const firstName = $derived((payment.donor?.displayName ?? '').split(' ')[0] ?? '');
	const donorName = $derived(firstName === '' ? 'the donor' : firstName);
</script>

<svelte:window {onkeydown} />

<article class="card" aria-labelledby="payment-heading">
	<header>
		<div>
			<p class="muted">{when} · {payment.description ?? 'Payment'}</p>
			<h2 id="payment-heading" tabindex="-1">
				{payment.payerName ?? payment.payerEmail ?? 'No payer name'}
			</h2>
			{#if payment.payerEmail}<p class="muted">{payment.payerEmail}</p>{/if}
		</div>
		<div class="gross">
			<p class="amount-big">
				{grossLabel}
			</p>
			{#if payment.source === 'check'}
				<p class="muted">
					{payment.checkNumber ? `Check no. ${payment.checkNumber}` : 'No check number'}
				</p>
			{:else}
				<p class="muted">PayPal fee {formatCents(Math.abs(payment.feeCents))}</p>
			{/if}
		</div>
	</header>

	<dl class="facts">
		{#if payment.transactionId}
			<div>
				<dt>Transaction</dt>
				<dd>
					{payment.transactionId}
					<button
						type="button"
						class="button quiet"
						onclick={() => {
							open(paymentUrl);
						}}
					>
						Open in PayPal ↗
					</button>
				</dd>
			</div>
		{/if}
		{#if payment.subscriptionId}
			<div>
				<dt>Subscription</dt>
				<dd>
					{payment.subscriptionId} ·
					{payment.linkedPlanName
						? `Linked to ${payment.linkedPlanName}`
						: 'Not linked to a plan yet'}
					<button
						type="button"
						class="button quiet"
						onclick={() => {
							open(subscriptionUrl);
						}}
					>
						Open subscription ↗
					</button>
				</dd>
			</div>
		{/if}
		{#if payment.refundOf}
			<div>
				<dt>Refund</dt>
				<dd>
					Refund of the {formatAmount(payment.refundOf.grossCents, payment.refundOf.currency)} payment
					on {formatDate(payment.refundOf.dateLocal)}
				</dd>
			</div>
		{/if}
		<div>
			<dt>Donor</dt>
			<dd>
				{#if payment.donor === null}
					No donor: nobody is named for this payment.
				{:else if payment.donor.possibleMatch}
					Possible match: {payment.donor.possibleMatch.displayName}
					{payment.donor.possibleMatch.email ? `(${payment.donor.possibleMatch.email})` : ''}
					<button
						type="button"
						class="button quiet"
						disabled={busy}
						onclick={() => {
							onmatch(true);
						}}
					>
						Same person
					</button>
					<button
						type="button"
						class="button quiet"
						disabled={busy}
						onclick={() => {
							onmatch(false);
						}}
					>
						New donor
					</button>
				{:else}
					{payment.donor.isNew ? 'New donor' : 'Matched to existing donor'}
					{payment.donor.typeConfirmed && payment.donor.type === 'organization'
						? '· Organization'
						: ''}
					{#if payment.refundOf}
						<span class="muted">· A refund keeps the donor of the payment it takes back.</span>
					{:else}
						<button
							type="button"
							class="button quiet"
							disabled={busy || readOnly !== null}
							onclick={onchangedonor}
						>
							Change<span class="visually-hidden">&nbsp;the donor</span>
						</button>
					{/if}
				{/if}
				{#if looksLikeOrg}
					<span class="org">
						Looks like an organization
						<button
							type="button"
							class="button quiet"
							disabled={busy}
							onclick={() => {
								ondonortype('organization');
							}}
						>
							Yes, an organization
						</button>
						<button
							type="button"
							class="button quiet"
							disabled={busy}
							onclick={() => {
								ondonortype('person');
							}}
						>
							No, a person
						</button>
					</span>
				{/if}
			</dd>
		</div>
	</dl>

	{#if readOnly}
		<p class="notice">{readOnly}</p>
	{/if}

	<section aria-labelledby="accounts-heading">
		<div class="accounts-head">
			<h3 id="accounts-heading">
				Accounts for this {total === null ? grossLabel : formatCents(total)}
			</h3>
			{#if sourceLabel}<span class="badge">{sourceLabel}</span>{/if}
			<span class="badge status">
				{{
					needs_decision: 'Needs decision',
					suggested: 'Suggested',
					confirmed: 'Confirmed',
					excluded: 'Not income'
				}[payment.status]}
			</span>
		</div>
		{#if payment.suggestionReason && payment.status !== 'excluded'}
			<p class="reason">{payment.suggestionReason}</p>
		{/if}

		{#if total === null}
			<p class="notice warn">
				⚠ This payment cannot be confirmed. {OTHER_CURRENCY_REASON}
			</p>
		{/if}

		{#if readOnly === null && total !== null && payment.status !== 'excluded'}
			<div class="actions quick" role="group" aria-label="Quick choices">
				{#each quickChoices as choice (choice.label)}
					<button
						type="button"
						class="button secondary"
						onclick={() => {
							useChoice(choice);
						}}
					>
						{choice.label}
					</button>
				{/each}
			</div>
		{/if}

		{#if lines.length > 0}
			<table class="list lines">
				<thead>
					<tr>
						<th scope="col">Account</th>
						<th scope="col">Class</th>
						<th scope="col" class="amount">Amount</th>
						<th scope="col">On the letter</th>
						<th scope="col"><span class="visually-hidden">Remove</span></th>
					</tr>
				</thead>
				<tbody>
					{#each lines as line, index (line.key)}
						<tr>
							<td>
								<select
									aria-label="Account of line {index + 1}"
									bind:value={line.accountCode}
									disabled={readOnly !== null}
									onchange={() => {
										changeAccount(line);
									}}
								>
									{#each choices.accounts as entry (entry.code)}
										<option value={entry.code}>{entry.code} · {entry.name}</option>
									{/each}
								</select>
							</td>
							<td>
								<select
									aria-label="Class of line {index + 1}"
									bind:value={line.classCode}
									disabled={readOnly !== null}
									onchange={() => {
										edited = true;
									}}
								>
									<option value="">No class</option>
									{#each choices.classes as entry (entry.code)}
										<option value={entry.code}>{entry.name}</option>
									{/each}
								</select>
							</td>
							<td class="amount">
								<input
									type="text"
									inputmode="decimal"
									aria-label="Amount of line {index + 1}"
									aria-invalid={parsed[index] === null}
									bind:value={line.amount}
									disabled={readOnly !== null}
									oninput={() => {
										edited = true;
									}}
								/>
							</td>
							<td>{letterRole(line.accountCode)}</td>
							<td>
								{#if readOnly === null}
									<button
										type="button"
										class="button quiet"
										aria-label="Remove line {index + 1}"
										onclick={() => {
											removeLine(line.key);
										}}
									>
										Remove
									</button>
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{:else if payment.status !== 'excluded'}
			<p class="muted">No lines yet. Pick a choice above, or add a split line.</p>
		{/if}

		{#if readOnly === null && payment.status !== 'excluded'}
			<button type="button" class="button quiet" onclick={addLine}>+ Add a split line</button>
			<div role="status" class="remaining">
				{#if !amountsOk}
					<p class="notice error">
						⚠ An amount is not a number with at most two decimals, such as 45.00.
					</p>
				{:else if total !== null && lines.length > 0 && check.message}
					<p class="notice error">
						⚠ Remaining: {formatCents(check.remainingCents)}. {check.message}. Add a line for the
						rest, or pick another choice above.
					</p>
				{:else if total !== null && lines.length > 0}
					<p class="muted">Remaining: {formatCents(0)}</p>
				{/if}
			</div>
		{/if}

		{#if canLink && readOnly === null}
			<label class="plan">
				Plan for this subscription
				<select bind:value={planChoice}>
					<option value="">Not linked yet</option>
					{#each choices.plans as plan (plan.id)}
						<option value={String(plan.id)}>{plan.name}</option>
					{/each}
				</select>
			</label>
			{#if linkPlanId !== null}
				<p class="muted">
					Confirming also links this subscription to the plan, so renewals match automatically.
				</p>
			{/if}
		{/if}
	</section>

	{#if payment.status !== 'excluded' && lines.length > 0}
		<section class="letter" aria-labelledby="letter-heading">
			<h3 id="letter-heading">
				Effect on {donorName}'s {payment.taxYear} letter
			</h3>
			{#if payment.donor?.type === 'organization' || looksLikeOrg}
				<p>Letters for organizations are not decided yet.</p>
			{:else if effect.contributionCents === 0}
				<p>This payment is not on a letter.</p>
			{:else}
				<p>
					{effect.contributionCents > 0 ? 'Adds to' : 'Takes from'} the contribution total:
					<strong>{formatCents(Math.abs(effect.contributionCents))}</strong>
				</p>
				<p>
					{payment.taxYear} contribution total with this payment:
					<strong>{formatCents(effect.newTotalCents)}</strong>
				</p>
				{#if letterSentence !== null}
					<p class="muted">The letter will say:</p>
					<blockquote class="sentence">{letterSentence}</blockquote>
				{:else if effect.needsSubscriptionSentence}
					<p class="muted">
						This payment includes a subscription, so the letter names the subscription and its
						value.
						{#if canLink && readOnly === null}Choose a plan above to see the sentence.{/if}
					</p>
				{/if}
				<p class="muted">
					The full letter combines all of {donorName}'s {payment.taxYear} payments. Only confirmed payments
					are counted.
				</p>
			{/if}
		</section>
	{/if}

	<footer class="actions">
		{#if payment.status === 'excluded'}
			<button type="button" class="button" disabled={busy || readOnly !== null} onclick={onrestore}>
				Restore
			</button>
		{:else}
			<button type="button" class="button" disabled={!canConfirm} onclick={confirm}>
				{linkPlanId === null ? 'Confirm' : 'Confirm and link subscription'}
			</button>
		{/if}
		<button type="button" class="button secondary" disabled={busy} onclick={onskip}>
			{isTodo ? 'Skip for now' : 'Next'}
		</button>
		<button
			type="button"
			class="button secondary"
			disabled={busy || !hasPrevious}
			onclick={onprevious}
		>
			Previous
		</button>
		{#if readOnly === null && payment.status === 'suggested'}
			<button type="button" class="button quiet" disabled={busy} onclick={onnotright}>
				Not right
			</button>
		{/if}
		{#if readOnly === null && isTodo && payment.source !== 'check'}
			<button type="button" class="button quiet" disabled={busy} onclick={onnotincome}>
				Not income
			</button>
		{/if}
		<span class="muted hint">⌘↩ confirms · Tab moves between fields</span>
	</footer>
</article>

<style>
	header {
		display: flex;
		justify-content: space-between;
		gap: 24px;
	}

	header p {
		margin: 0;
	}

	h2 {
		margin: 2px 0;
		font-size: 20px;
	}

	.gross {
		text-align: right;
	}

	.amount-big {
		font-size: 30px;
		font-weight: 600;
	}

	.facts {
		display: grid;
		gap: 4px;
		margin: 16px 0;
	}

	.facts div {
		display: grid;
		grid-template-columns: 110px minmax(0, 1fr);
		gap: 12px;
		align-items: baseline;
	}

	dt {
		color: var(--text-muted);
	}

	dd {
		margin: 0;
	}

	.org {
		display: block;
	}

	h3 {
		margin: 0;
		font-size: 15px;
	}

	.accounts-head {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		align-items: center;
		margin-top: 8px;
	}

	.badge {
		padding: 2px 8px;
		font-size: 13px;
		font-weight: 500;
		color: var(--accent-text);
		background: var(--accent-soft);
		border-radius: 999px;
	}

	.badge.status {
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--border-strong);
	}

	.reason {
		margin: 8px 0 12px;
	}

	.quick {
		margin-bottom: 12px;
	}

	.lines input {
		width: 110px;
		text-align: right;
	}

	.lines input[aria-invalid='true'] {
		border-color: var(--error-text);
	}

	.lines select {
		max-width: 260px;
	}

	.remaining {
		margin-top: 8px;
	}

	.plan {
		display: grid;
		gap: 4px;
		max-width: 360px;
		margin-top: 12px;
		font-weight: 500;
	}

	.letter {
		margin-top: 16px;
		padding: 12px 14px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: var(--radius);
	}

	.sentence {
		margin: 0;
		padding-inline-start: 0.75rem;
		border-inline-start: 2px solid var(--border);
	}

	.letter p {
		margin: 4px 0 0;
	}

	footer {
		margin-top: 20px;
	}

	.hint {
		margin-left: auto;
	}

	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
