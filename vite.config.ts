import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { devPort } from './scripts/dev-port.js';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			// Tauri serves static files and has no Node server. With SSR off, every route is
			// rendered in the webview; the fallback page lets Tauri load any route directly.
			adapter: adapter({ fallback: 'index.html' })
		})
	],
	// Settings Tauri recommends: keep Tauri's own messages visible and the dev port fixed.
	// Each checkout has its own port (scripts/dev-port.js), the one `npm run tauri dev` gives Tauri,
	// so worktrees can run side by side. With strictPort the app can never load another server.
	clearScreen: false,
	server: {
		port: devPort(import.meta.dirname),
		strictPort: true,
		watch: { ignored: ['**/src-tauri/**'] }
	},
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'unit',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}', 'scripts/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
