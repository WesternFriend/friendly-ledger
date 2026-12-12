// The letter PDF (docs/decisions/D76.md). The file is read back as text: every character is
// one byte, and the page contents are not compressed. All names are fake.

import { describe, expect, it } from 'vitest';
import type { LetterDocument } from './letter.ts';
import { lettersPdf, unprintable, UnprintableError } from './pdf.ts';

function letter(body: string[], name = 'Casey Sample'): LetterDocument {
	const text = (value: string) => [{ text: value, filled: false }];
	return {
		heading: 'Western Friend',
		date: text('January 12, 2027'),
		address: [text(name), text('12 Fake Street'), text('Faketown, CA 90000')],
		greeting: text(`Dear ${name},`),
		body: body.map((paragraph) => text(paragraph)),
		signOff: 'In gratitude,',
		signerName: 'Sam Signer',
		signerTitle: 'Editor',
		incomplete: false
	};
}

function read(bytes: Uint8Array): string {
	return String.fromCharCode(...bytes);
}

/** The text drawn on the pages, one entry per line, in order. */
function shown(file: string): string[] {
	return file
		.split('\n')
		.filter((line) => line.endsWith(') Tj ET'))
		.map((line) => line.slice(line.indexOf('(') + 1, -') Tj ET'.length));
}

describe('lettersPdf', () => {
	it('writes a PDF whose cross-reference table points at each object', () => {
		const file = read(lettersPdf([letter(['Thank you.'])]));
		expect(file.startsWith('%PDF-1.4\n')).toBe(true);
		expect(file.endsWith('%%EOF\n')).toBe(true);
		const xref = Number(/startxref\n(\d+)/.exec(file)?.[1]);
		expect(file.slice(xref, xref + 4)).toBe('xref');
		const offsets = [...file.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) =>
			Number(m[1])
		);
		for (const [index, offset] of offsets.entries()) {
			expect(file.slice(offset).startsWith(`${index + 1} 0 obj`)).toBe(true);
		}
		expect(file).toContain('/BaseFont /Times-Roman /Encoding /WinAnsiEncoding');
	});

	it('prints the letter in order, black on white, with no highlight', () => {
		const file = read(lettersPdf([letter(['Thank you (again).'])]));
		expect(shown(file)).toEqual([
			'Western Friend',
			'January 12, 2027',
			'Casey Sample',
			'12 Fake Street',
			'Faketown, CA 90000',
			'Dear Casey Sample,',
			String.raw`Thank you \(again\).`,
			'In gratitude,',
			'Sam Signer',
			'Editor'
		]);
		expect(file).not.toMatch(/\brg\b/);
	});

	it('breaks a long paragraph into lines that fit the page', () => {
		const long = Array.from({ length: 60 }, () => 'contribution').join(' ');
		const lines = shown(read(lettersPdf([letter([long])])));
		const words = lines.filter((line) => line.startsWith('contribution'));
		expect(words.length).toBeGreaterThan(5);
		expect(words.join(' ')).toBe(long);
		// 'contribution ' is 5.4 points at 11 points; 468 points fit about 8 of them.
		for (const line of words) expect(line.split(' ').length).toBeLessThanOrEqual(8);
	});

	it('goes on to a second page when the letter is long, and starts each letter on a new page', () => {
		const paragraphs = Array.from({ length: 20 }, () => 'A paragraph. '.repeat(30).trim());
		expect(read(lettersPdf([letter(paragraphs)]))).toMatch(/\/Count [2-9] /);
		expect(read(lettersPdf([letter(['One.']), letter(['Two.'], 'Robin Placeholder')]))).toContain(
			'/Count 2'
		);
	});

	it('prints curly quotes, dashes and accented letters in WinAnsi', () => {
		const file = read(lettersPdf([letter(['Zoë’s “gift” – thank you'])]));
		expect(shown(file)).toContain('Zoë\u0092s \u0093gift\u0094 \u0096 thank you');
	});

	it('refuses a letter with a character Times cannot print, and names it', () => {
		expect(() => lettersPdf([letter(['Thanks.'], 'Nguyễn Example')])).toThrow(UnprintableError);
		expect(unprintable('Nguyễn Example 中')).toEqual(['ễ', '中']);
		// "e" with a separate accent mark is the same letter as "é", so it prints.
		expect(unprintable('Renée')).toEqual([]);
	});
});
