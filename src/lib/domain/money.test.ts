import { describe, expect, it } from 'vitest';
import { decimalCents, formatCents, toCents } from './money';

describe('toCents', () => {
	it.each([
		['15', 1500],
		['15.00', 1500],
		['-0.80', -80],
		['12,345.67', 1234567],
		['14.20', 1420],
		['0', 0],
		['-0', 0],
		['0.5', 50],
		[' 90 ', 9000],
		['$1,250.00', 125000]
	])('parses %j as %i cents', (input, cents) => {
		expect(toCents(input)).toBe(cents);
	});

	it.each(['0.29', '0.57', '1.15', '19.99', '1136.40'])(
		'has no floating-point drift for %j',
		(input) => {
			expect(toCents(input)).toBe(Number(input.replace('.', '')));
		}
	);

	it.each(['', 'abc', '1.234', '1.2.3', '--1', '15 USD'])('rejects %j', (input) => {
		expect(() => toCents(input)).toThrow();
	});
});

describe('formatCents', () => {
	it.each([
		[125000, '$1,250.00'],
		[1500, '$15.00'],
		[-80, '-$0.80'],
		[1234567, '$12,345.67'],
		[0, '$0.00'],
		[5, '$0.05']
	])('formats %i cents as %j', (cents, text) => {
		expect(formatCents(cents)).toBe(text);
	});

	it('rejects fractional cents', () => {
		expect(() => formatCents(1.5)).toThrow();
	});
});

describe('decimalCents', () => {
	it.each([
		[4500, '45.00'],
		[-228, '-2.28'],
		[0, '0.00'],
		[-5, '-0.05'],
		[125000, '1250.00']
	])('writes %i cents as %j', (cents, text) => {
		expect(decimalCents(cents)).toBe(text);
	});

	it('refuses a fraction of a cent', () => {
		expect(() => decimalCents(1.5)).toThrow();
	});
});
