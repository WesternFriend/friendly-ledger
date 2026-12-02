// The appearance setting and how it maps to the theme that is shown.

export const APPEARANCES = ['dark', 'light', 'system'] as const;

/** The user's choice. `system` means "Match macOS". */
export type Appearance = (typeof APPEARANCES)[number];

/** The theme that is actually applied to the page. */
export type Theme = 'dark' | 'light';

export const DEFAULT_APPEARANCE: Appearance = 'dark';

/** Reads a stored setting value. Missing or unknown values fall back to the default (dark). */
export function parseAppearance(value: string | null | undefined): Appearance {
	return APPEARANCES.find((appearance) => appearance === value) ?? DEFAULT_APPEARANCE;
}

export function resolveTheme(appearance: Appearance, systemPrefersDark: boolean): Theme {
	if (appearance === 'system') return systemPrefersDark ? 'dark' : 'light';
	return appearance;
}
