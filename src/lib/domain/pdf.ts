// Letter PDFs, written by the app itself (docs/decisions/D76.md). US Letter, black on white,
// set in Times Roman: one of the fonts every PDF reader has, so no font file is embedded.
// All positions are whole points, so no number is ever rounded to text with decimals.

import { paragraphText, type LetterDocument, type Paragraph } from './letter.ts';

// Character widths of Times Roman in thousandths of the font size, for the bytes 32 to 255 of
// the WinAnsi encoding. From Adobe's Times-Roman AFM file: Copyright (c) 1985, 1987, 1989,
// 1990, 1993, 1997 Adobe Systems Incorporated. All Rights Reserved. Times is a trademark of
// Linotype-Hell AG and/or its subsidiaries. Adobe lets the AFM files be used, copied and
// distributed for any purpose, with this notice kept. 0 marks a byte with no character.
// prettier-ignore
const WIDTHS = [
	250, 333, 408, 500, 500, 833, 778, 180, 333, 333, 500, 564, 250, 333, 250, 278, 500, 500, 500,
	500, 500, 500, 500, 500, 500, 500, 278, 278, 564, 564, 564, 444, 921, 722, 667, 667, 722, 611,
	556, 722, 722, 333, 389, 722, 611, 889, 722, 722, 556, 722, 667, 556, 611, 722, 722, 944, 722,
	722, 611, 333, 278, 333, 469, 500, 333, 444, 500, 444, 500, 444, 333, 500, 500, 278, 278, 500,
	278, 778, 500, 500, 500, 500, 333, 389, 278, 500, 500, 722, 500, 500, 444, 480, 200, 480, 541,
	0, 500, 0, 333, 500, 444, 1000, 500, 500, 333, 1000, 556, 333, 889, 0, 611, 0, 0, 333, 333,
	444, 444, 350, 500, 1000, 333, 980, 389, 333, 722, 0, 444, 500, 250, 333, 500, 500, 500, 500,
	200, 500, 333, 760, 276, 500, 564, 333, 760, 333, 400, 564, 300, 300, 333, 500, 453, 250, 333,
	300, 310, 500, 750, 750, 750, 444, 722, 722, 722, 722, 722, 722, 889, 667, 611, 611, 611, 611,
	333, 333, 333, 333, 722, 722, 722, 722, 722, 722, 722, 564, 722, 722, 722, 722, 722, 722, 556,
	500, 444, 444, 444, 444, 444, 444, 667, 444, 444, 444, 444, 444, 278, 278, 278, 278, 500, 500,
	500, 500, 500, 500, 500, 564, 500, 500, 500, 500, 500, 500, 500, 500
];

/** The characters WinAnsi keeps at bytes 128 to 159: curly quotes, dashes, the euro sign. */
const SPECIAL = new Map<number, number>([
	[0x20_ac, 128],
	[0x20_1a, 130],
	[0x01_92, 131],
	[0x20_1e, 132],
	[0x20_26, 133],
	[0x20_20, 134],
	[0x20_21, 135],
	[0x02_c6, 136],
	[0x20_30, 137],
	[0x01_60, 138],
	[0x20_39, 139],
	[0x01_52, 140],
	[0x01_7d, 142],
	[0x20_18, 145],
	[0x20_19, 146],
	[0x20_1c, 147],
	[0x20_1d, 148],
	[0x20_22, 149],
	[0x20_13, 150],
	[0x20_14, 151],
	[0x02_dc, 152],
	[0x21_22, 153],
	[0x01_61, 154],
	[0x20_3a, 155],
	[0x01_53, 156],
	[0x01_7e, 158],
	[0x01_78, 159]
]);

/** The WinAnsi byte of a character, or null when Times in a PDF cannot print it. */
function byteOf(char: string): number | null {
	const code = char.codePointAt(0) ?? 0;
	if ((code >= 32 && code <= 126) || (code >= 160 && code <= 255)) return code;
	return SPECIAL.get(code) ?? null;
}

/** A letter holds a character the PDF cannot print. Nothing is left out on its own (D76). */
export class UnprintableError extends Error {
	readonly characters: string[];
	constructor(characters: string[]) {
		super(`The PDF cannot print: ${characters.join(' ')}`);
		this.characters = characters;
	}
}

/** The characters of a text that the PDF cannot print, each once. */
export function unprintable(text: string): string[] {
	const found = new Set<string>();
	for (const char of text.normalize('NFC')) if (byteOf(char) === null) found.add(char);
	return [...found];
}

/** The text as WinAnsi bytes, one character per byte. Assumes `unprintable` found nothing. */
function encode(text: string): string {
	let out = '';
	for (const char of text.normalize('NFC')) out += String.fromCodePoint(byteOf(char) ?? 63);
	return out;
}

/** The width of encoded text in thousandths of a point at size 1. */
function width(encoded: string): number {
	let sum = 0;
	for (let index = 0; index < encoded.length; index++) {
		sum += WIDTHS[encoded.charCodeAt(index) - 32] ?? 0;
	}
	return sum;
}

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN = 72;
const TEXT_WIDTH = PAGE_WIDTH - 2 * MARGIN;
const SIZE = 11;
const LEADING = 15;
const HEADING_SIZE = 16;

interface Line {
	text: string;
	x: number;
	size: number;
}

/** Breaks encoded text into lines that fit the text width at the size. */
function wrap(encoded: string, size: number): string[] {
	const limit = TEXT_WIDTH * 1000;
	const lines: string[] = [];
	let line = '';
	for (const word of encoded.split(' ')) {
		const candidate = line === '' ? word : `${line} ${word}`;
		if (line !== '' && width(candidate) * size > limit) {
			lines.push(line);
			line = word;
		} else {
			line = candidate;
		}
	}
	lines.push(line);
	return lines;
}

/** A page: the lines and their positions from the top. */
type Page = { line: Line; y: number }[];

/** The pages of one letter. Each block is a paragraph or a gap. */
function layOut(letter: LetterDocument): Page[] {
	const pages: Page[] = [[]];
	let y = MARGIN;
	const put = (line: Line, leading = LEADING) => {
		if (y + leading > PAGE_HEIGHT - MARGIN) {
			pages.push([]);
			y = MARGIN;
		}
		y += leading;
		pages.at(-1)?.push({ line, y });
	};
	const gap = (points: number) => {
		y += points;
	};
	const paragraph = (text: string) => {
		for (const part of wrap(encode(text), SIZE)) put({ text: part, x: MARGIN, size: SIZE });
	};
	const text = (paragraphs: Paragraph[]) => paragraphs.map((p) => paragraphText(p));

	for (const part of wrap(encode(letter.heading), HEADING_SIZE)) {
		const x = MARGIN + Math.round((TEXT_WIDTH * 1000 - width(part) * HEADING_SIZE) / 2000);
		put({ text: part, x, size: HEADING_SIZE }, 20);
	}
	gap(LEADING * 2);
	paragraph(paragraphText(letter.date));
	if (letter.address) {
		gap(LEADING);
		for (const line of text(letter.address)) paragraph(line);
	}
	gap(LEADING);
	paragraph(paragraphText(letter.greeting));
	for (const body of text(letter.body)) {
		gap(8);
		paragraph(body);
	}
	gap(LEADING);
	paragraph(letter.signOff);
	gap(LEADING * 3);
	paragraph(letter.signerName);
	paragraph(letter.signerTitle);
	return pages;
}

/** A PDF string: backslash and parentheses escaped. */
function pdfString(encoded: string): string {
	const escaped = encoded.replaceAll(/[()\\]/g, (char) => '\\' + char);
	return `(${escaped})`;
}

function pageContent(page: Page): string {
	const parts = page.map(
		({ line, y }) =>
			`BT /F1 ${line.size} Tf ${line.x} ${PAGE_HEIGHT - y} Td ${pdfString(line.text)} Tj ET`
	);
	return `${parts.join('\n')}\n`;
}

/** Every character in the letter that the PDF cannot print. */
export function letterUnprintable(letter: LetterDocument): string[] {
	const all = [
		letter.heading,
		...[letter.date, letter.greeting, ...(letter.address ?? []), ...letter.body].map((p) =>
			paragraphText(p)
		),
		letter.signOff,
		letter.signerName,
		letter.signerTitle
	].join(' ');
	return unprintable(all);
}

/**
 * One PDF with the letters in order. Each letter starts on a new page. Throws
 * `UnprintableError` when a letter holds a character Times cannot print.
 */
export function lettersPdf(letters: readonly LetterDocument[]): Uint8Array {
	const pages: Page[] = [];
	for (const letter of letters) {
		const missing = letterUnprintable(letter);
		if (missing.length > 0) throw new UnprintableError(missing);
		pages.push(...layOut(letter));
	}
	// Objects: 1 catalog, 2 page list, 3 font, then a page and its content for each page.
	const kids = pages.map((_, index) => String(4 + index * 2) + ' 0 R').join(' ');
	const objects: string[] = [
		'<< /Type /Catalog /Pages 2 0 R >>',
		`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`,
		'<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>'
	];
	for (const [index, page] of pages.entries()) {
		const content = pageContent(page);
		objects.push(
			`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + index * 2} 0 R >>`,
			`<< /Length ${content.length} >>\nstream\n${content}endstream`
		);
	}
	// Every character is one byte, so a string's length is its length in bytes.
	let file = '%PDF-1.4\n';
	const offsets: number[] = [];
	for (const [index, object] of objects.entries()) {
		offsets.push(file.length);
		file += `${index + 1} 0 obj\n${object}\nendobj\n`;
	}
	const xref = file.length;
	file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
	for (const offset of offsets) file += `${String(offset).padStart(10, '0')} 00000 n \n`;
	file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
	return Uint8Array.from(file, (char) => char.charCodeAt(0));
}
