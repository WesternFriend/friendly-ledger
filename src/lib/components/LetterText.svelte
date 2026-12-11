<!-- One paragraph of a letter. With highlight on, what the app filled in has a light background. -->
<script lang="ts">
	import type { Paragraph } from '#lib/domain/letter.ts';

	let { paragraph, highlight }: { paragraph: Paragraph; highlight: boolean } = $props();
</script>

{#each paragraph as segment, index (index)}{#if segment.filled}<span
			class={['filled', highlight && 'on']}
		>
			{segment.text}
		</span>{:else}{segment.text}{/if}{/each}

<style>
	.on {
		background: var(--paper-highlight);
		box-shadow: 0 0 0 2px var(--paper-highlight);
	}

	@media print {
		.on {
			background: none;
			box-shadow: none;
		}
	}
</style>
