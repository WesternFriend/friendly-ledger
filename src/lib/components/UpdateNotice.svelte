<script lang="ts">
	// The message "A new version is ready" (docs/screens/update.md, decision D77).
	import { installAndRestart, notNow, update } from '#lib/updates.svelte.ts';
</script>

{#if update.found}
	<section
		class="notice update"
		class:error={update.phase === 'failed'}
		aria-labelledby="update-line"
	>
		<p id="update-line" role={update.phase === 'failed' ? 'alert' : 'status'}>{update.line}</p>
		{#if update.phase === 'ready' && update.found.body?.trim()}
			<p class="label">What's new:</p>
			<p class="notes">{update.found.body.trim()}</p>
		{/if}
		{#if update.phase !== 'downloading'}
			<div class="actions">
				{#if update.phase === 'ready'}
					<button class="button" type="button" onclick={() => void installAndRestart()}>
						Install and restart
					</button>
				{/if}
				<button class="button secondary" type="button" onclick={notNow}>Not now</button>
			</div>
		{/if}
	</section>
{/if}

<style>
	.update {
		max-width: 720px;
		margin-bottom: 24px;
	}

	.update p {
		margin: 0 0 10px;
	}

	.label {
		font-weight: 600;
	}

	.notes {
		white-space: pre-wrap;
	}
</style>
