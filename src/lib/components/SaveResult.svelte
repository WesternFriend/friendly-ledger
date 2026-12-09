<script lang="ts">
	// What the last change in a section did: "Saved." or why it was refused.
	let { result }: { result: { ok: boolean; text: string } | null } = $props();
</script>

<div role="status">
	{#if result}
		<p class={['notice', result.ok ? 'ok' : 'error']}>{result.text}</p>
	{/if}
</div>

<style>
	.notice {
		margin: 16px 0 0;
	}
</style>
