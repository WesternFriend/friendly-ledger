import { describe, expect, it } from 'vitest';
import { parseAppearance, resolveTheme } from './appearance';

describe('parseAppearance', () => {
	it.each(['dark', 'light', 'system'] as const)('keeps the stored value %j', (value) => {
		expect(parseAppearance(value)).toBe(value);
	});

	it.each([null, undefined, '', 'Dark', 'sepia'])('falls back to dark for %j', (value) => {
		expect(parseAppearance(value)).toBe('dark');
	});
});

describe('resolveTheme', () => {
	it.each([
		['dark', true, 'dark'],
		['dark', false, 'dark'],
		['light', true, 'light'],
		['light', false, 'light'],
		['system', true, 'dark'],
		['system', false, 'light']
	] as const)('%j with system dark=%j shows %j', (appearance, systemPrefersDark, theme) => {
		expect(resolveTheme(appearance, systemPrefersDark)).toBe(theme);
	});
});
