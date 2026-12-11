<!-- The mark of a checklist item: a shape and a word, so it never depends on color alone. -->
<script lang="ts">
	let { kind }: { kind: 'todo' | 'done' | 'check' | 'info' } = $props();

	const marks = {
		todo: ['✕', 'To do'],
		done: ['✓', 'Done'],
		check: ['?', 'Check'],
		info: ['i', 'Information']
	} as const;
</script>

<span class={['mark', kind]} aria-hidden="true">{marks[kind][0]}</span>
<span class="visually-hidden">{marks[kind][1]}:</span>

<style>
	.mark {
		flex: none;
		width: 1.5em;
		height: 1.5em;
		line-height: 1.5em;
		text-align: center;
		font-weight: 700;
		border-radius: 50%;
	}

	.todo {
		color: var(--error-text);
		background: var(--error-bg);
	}

	.done {
		color: var(--ok-text);
		background: var(--ok-bg);
	}

	.check {
		color: var(--warn-text);
		background: var(--warn-bg);
	}

	.info {
		color: var(--accent-text);
		background: var(--accent-soft);
		font-style: italic;
	}
</style>
