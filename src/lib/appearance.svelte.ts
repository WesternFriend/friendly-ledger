import { getCurrentWindow } from '@tauri-apps/api/window';
import { getSetting, setSetting } from './db/settings';
import {
	DEFAULT_APPEARANCE,
	parseAppearance,
	resolveTheme,
	type Appearance
} from './domain/appearance';

const SETTING_KEY = 'appearance';

const current = $state({ appearance: DEFAULT_APPEARANCE });
let systemDark: MediaQueryList | undefined;

/** The user's appearance choice. Read-only: change it with `saveAppearance`. */
export const appearance = {
	get value(): Appearance {
		return current.appearance;
	}
};

function applyToPage() {
	document.documentElement.dataset.theme = resolveTheme(
		current.appearance,
		systemDark?.matches ?? true
	);
}

// The window is created with a fixed dark theme (tauri.conf.json), which also pins the
// webview's `prefers-color-scheme`. Passing null lets the window follow macOS again.
async function applyToWindow() {
	try {
		await getCurrentWindow().setTheme(current.appearance === 'system' ? null : current.appearance);
	} catch {
		// Not running inside Tauri (for example `npm run dev` in a browser). The page theme still applies.
	}
}

/** Loads the saved choice and applies it. Call once when the app starts. */
export async function loadAppearance(): Promise<void> {
	if (!systemDark) {
		systemDark = window.matchMedia('(prefers-color-scheme: dark)');
		systemDark.addEventListener('change', applyToPage);
	}
	try {
		current.appearance = parseAppearance(await getSetting(SETTING_KEY));
	} catch {
		// The database is not available. Keep the default.
	}
	await applyToWindow();
	applyToPage();
}

/** Applies a new choice right away and saves it. Rejects if it could not be saved. */
export async function saveAppearance(value: Appearance): Promise<void> {
	current.appearance = value;
	await applyToWindow();
	applyToPage();
	await setSetting(SETTING_KEY, value);
}
