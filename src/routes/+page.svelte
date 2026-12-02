<script lang="ts">
	import { getVersion } from '@tauri-apps/api/app';
	import { appearance, saveAppearance } from '#lib/appearance.svelte.ts';
	import { getSetting, setSetting } from '#lib/db/settings.ts';
	import type { Appearance } from '#lib/domain/appearance.ts';

	// Temporary smoke test and theme switch for the scaffold. Remove both when Home is built;
	// the theme switch moves to Settings.
	const appearanceOptions: { value: Appearance; label: string }[] = [
		{ value: 'dark', label: 'Dark' },
		{ value: 'light', label: 'Light' },
		{ value: 'system', label: 'Match macOS' }
	];

	let result = $state('');
	let failed = $state(false);
	let busy = $state(false);
	let appearanceError = $state('');

	function describe(error: unknown): string {
		return error instanceof Error ? error.message : String(error);
	}

	async function writeTestSetting() {
		busy = true;
		failed = false;
		try {
			await setSetting('smoke_test', new Date().toISOString());
			const saved = await getSetting('smoke_test');
			result = `Saved and read back: ${saved ?? 'nothing'}`;
		} catch (error) {
			failed = true;
			result = `The test setting could not be saved. ${describe(error)}`;
		} finally {
			busy = false;
		}
	}

	async function chooseAppearance(value: Appearance) {
		appearanceError = '';
		try {
			await saveAppearance(value);
		} catch (error) {
			appearanceError = `Your choice could not be saved, so it will not be kept after a restart. ${describe(error)}`;
		}
	}
</script>

<h1>Home</h1>

<section class="card" aria-labelledby="smoke-heading">
	<h2 id="smoke-heading">Setup check</h2>
	<p>
		App version:
		{#await getVersion()}
			…
		{:then version}
			{version}
		{:catch}
			not available (open the desktop app to see it)
		{/await}
	</p>
	<p>
		{#await getSetting('smoke_test')}
			Test setting found at startup: …
		{:then saved}
			Test setting found at startup: {saved ?? 'none yet'}
		{:catch error}
			The database could not be read. {describe(error)}
		{/await}
	</p>
	<button type="button" onclick={writeTestSetting} disabled={busy}>Write test setting</button>
	<p role="status" class={{ error: failed }}>{result}</p>
</section>

<section class="card" aria-labelledby="appearance-heading">
	<h2 id="appearance-heading">Appearance</h2>
	<fieldset>
		<legend>Choose how the app looks. Letters are always printed dark on white.</legend>
		{#each appearanceOptions as option (option.value)}
			<label>
				<input
					type="radio"
					name="appearance"
					value={option.value}
					checked={appearance.value === option.value}
					onchange={() => chooseAppearance(option.value)}
				/>
				{option.label}
			</label>
		{/each}
	</fieldset>
	<p role="status" class="error">{appearanceError}</p>
</section>

<style>
	.card {
		max-width: 560px;
		margin-bottom: 20px;
		padding: 20px 24px;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-card);
	}

	h2 {
		margin: 0 0 8px;
		font-size: 17px;
	}

	button {
		padding: 8px 14px;
		font: inherit;
		font-weight: 500;
		color: var(--on-accent);
		background: var(--accent);
		border: 0;
		border-radius: var(--radius);
		cursor: pointer;
	}

	button:disabled {
		opacity: 0.6;
		cursor: default;
	}

	fieldset {
		margin: 0;
		padding: 0;
		border: 0;
		display: grid;
		gap: 6px;
	}

	legend {
		padding: 0;
		margin-bottom: 8px;
		color: var(--text-muted);
	}

	input[type='radio'] {
		accent-color: var(--accent);
	}

	.error {
		color: var(--error-text);
	}
</style>
