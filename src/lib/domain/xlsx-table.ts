// Reads the first sheet of an .xlsx file as rows of text (D85). Made for the editor's own
// spreadsheets: a file saved by Excel or Google Sheets, not only one this app wrote. Styles,
// formulas and other sheets are left out. Nothing here uses the network.

import { strFromU8, unzipSync } from 'fflate';

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };

function unescapeXml(text: string): string {
	return text
		.replaceAll(/&(?:#x([\da-f]+)|#(\d+)|(lt|gt|quot|apos|amp));/gi, (...match) => {
			const [, hex, decimal, name] = match as (string | undefined)[];
			if (hex !== undefined) return String.fromCodePoint(Number.parseInt(hex, 16));
			if (decimal !== undefined) return String.fromCodePoint(Number(decimal));
			return ENTITIES[name?.toLowerCase() ?? ''] ?? '';
		})
		.replaceAll(/_x([\da-f]{4})_/gi, (_, hex: string) =>
			String.fromCharCode(Number.parseInt(hex, 16))
		);
}

/** The value of an attribute, or undefined. `name` may leave out the namespace: "id" for "r:id". */
function attribute(tag: string, name: string): string | undefined {
	for (const [, key = '', value = ''] of tag.matchAll(/\s([\w:]+)="([^"]*)"/g)) {
		if (key === name) return unescapeXml(value);
	}
	return undefined;
}

/** The text of a cell or shared string. It can be in pieces, one for each font in the cell. */
function richText(xml: string): string {
	// "rPh" is a reading aid for Japanese text, not part of the value.
	const own = xml.replaceAll(/<rPh\b.*?<\/rPh>/gs, '');
	const pieces = own.matchAll(/<t(?:\s[^>]*[^>/])?>(.*?)<\/t>/gs);
	return [...pieces].map(([, text = '']) => unescapeXml(text)).join('');
}

/**
 * A number as text. A format of zeros, such as 00000 or 00000-0000 for a ZIP code, gives back
 * the zeros at the start: Excel stores 00001 as the number 1.
 */
function numberText(raw: string, format: string): string {
	// Google Sheets stores 1001 as "1001.0".
	const text = String(Number(raw));
	const pattern = format.replaceAll(/["\\]/g, '');
	if (!/^0[0-]*$/.test(pattern) || !/^\d+$/.test(text)) return text;
	const zeros = pattern.replaceAll('-', '').length;
	if (text.length > zeros) return text;
	const digits = text.padStart(zeros, '0');
	let used = 0;
	return pattern.replaceAll('0', () => {
		used += 1;
		return digits.charAt(used - 1);
	});
}

/** Excel's own formats with a day and a year, which a file names by number only. */
const DATE_FORMAT_IDS = new Set(['14', '15', '22', '30']);

/**
 * True for a format that shows a day and a year. A date shown without its year has a year Excel
 * made up when it was typed, so it does not count (D90). Only the first section counts: the
 * others are for negative numbers and text. Quoted text, [colors], escaped letters and spacing
 * such as "_d" are left out.
 */
function isDateFormat(format: string): boolean {
	const unquoted = format.split('"').filter((_, index) => index % 2 === 0);
	const [shown = ''] = unquoted
		.join('')
		.replaceAll(/\[[^[\]]*\]|[_*][^[]|\\./g, '')
		.split(';');
	return /d/i.test(shown) && /y/i.test(shown);
}

/**
 * A date cell as YYYY-MM-DD. Excel stores a date as the number of days since the end of 1899,
 * or since 1904 in a file from an older Excel for Mac.
 */
function dateText(raw: string, is1904: boolean): string {
	const days = Math.floor(Number(raw)) + (is1904 ? 1462 : 0);
	const date = new Date(Date.UTC(1899, 11, 30 + days));
	return Number.isNaN(date.getTime()) ? raw : date.toISOString().slice(0, 10);
}

function numericText(raw: string, format: string, is1904: boolean): string {
	return isDateFormat(format) ? dateText(raw, is1904) : numberText(raw, format);
}

/** The number format of each cell style, by position in cellXfs. */
function styleFormats(styles: string): string[] {
	const formats = new Map(
		[...styles.matchAll(/<numFmt\s[^>]*>/g)].map(([tag]) => [
			attribute(tag, 'numFmtId'),
			attribute(tag, 'formatCode') ?? ''
		])
	);
	const cellXfs = /<cellXfs\b[^>]*>(.*?)<\/cellXfs>/s.exec(styles)?.[1] ?? '';
	return [...cellXfs.matchAll(/<xf\s[^>]*>/g)].map(([tag]) => {
		const id = attribute(tag, 'numFmtId') ?? '';
		return formats.get(id) ?? (DATE_FORMAT_IDS.has(id) ? 'm/d/yyyy' : '');
	});
}

/** 0 for "A2", 26 for "AA2". */
function columnIndex(ref: string): number {
	let index = 0;
	for (const letter of ref.replaceAll(/\d/g, '')) {
		index = index * 26 + (letter.codePointAt(0) ?? 0) - 64;
	}
	return index - 1;
}

/** What the cells of a sheet point at. */
interface Book {
	strings: string[];
	formats: string[];
	is1904: boolean;
}

function cellText(tag: string, content: string, { strings, formats, is1904 }: Book): string {
	const type = attribute(tag, 't') ?? 'n';
	if (type === 'inlineStr') return richText(content);
	// An error, such as #N/A, is not a value.
	if (type === 'e') return '';
	const raw = unescapeXml(/<v(?:\s[^>]*)?>(.*?)<\/v>/s.exec(content)?.[1] ?? '');
	if (type === 's') return strings[Number(raw)] ?? '';
	if (type !== 'n' || raw === '') return raw;
	const format = formats[Number(attribute(tag, 's') ?? 0)] ?? '';
	return numericText(raw, format, is1904);
}

function sheetRows(sheet: string, book: Book): string[][] {
	return [...sheet.matchAll(/<row\b[^>]*[^>/]>(.*?)<\/row>|<row>(.*?)<\/row>/gs)].map(
		([, content, plain]) => {
			const row: string[] = [];
			const cells = (content ?? plain ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>(.*?)<\/c>)/gs);
			for (const [, tag = '', inner = ''] of cells) {
				// Empty cells are left out of the file, so the reference says which column this is.
				const ref = attribute(tag, 'r');
				const index = ref === undefined ? row.length : columnIndex(ref);
				while (row.length < index) row.push('');
				row[index] = cellText(tag, inner, book);
			}
			return row;
		}
	);
}

/** The rows of the first sheet. Throws when the file is not an .xlsx file. */
export function readXlsxTable(bytes: Uint8Array): string[][] {
	const files = unzipSync(bytes, { filter: ({ name }) => /\.(?:xml|rels)$/.test(name) });
	/** A part without namespace prefixes: some programs write <x:row> for <row>. */
	const part = (name: string): string => {
		const file = files[name];
		if (!file) throw new Error('Not an .xlsx file');
		return strFromU8(file).replaceAll(/<(\/?)\w+:/g, '<$1');
	};
	const links = [...part('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\s[^>]*>/g)].map(
		([tag]) => {
			const target = attribute(tag, 'Target') ?? '';
			return {
				id: attribute(tag, 'Id'),
				type: attribute(tag, 'Type') ?? '',
				path: target.startsWith('/') ? target.slice(1) : `xl/${target}`
			};
		}
	);
	const optional = (type: string): string => {
		const link = links.find((item) => item.type.endsWith(`/${type}`));
		return link ? part(link.path) : '';
	};
	const workbook = part('xl/workbook.xml');
	const firstSheet = /<sheet\s[^>]*>/.exec(workbook)?.[0] ?? '';
	const sheetId = /\s\w+:id="([^"]*)"/.exec(firstSheet)?.[1];
	const sheet = links.find((link) => link.id === sheetId);
	if (!sheet) throw new Error('No sheet in the file');

	const items = optional('sharedStrings').matchAll(/<si\s*\/>|<si>(.*?)<\/si>/gs);
	const strings = [...items].map(([, xml = '']) => richText(xml));
	return sheetRows(part(sheet.path), {
		strings,
		formats: styleFormats(optional('styles')),
		is1904: /<workbookPr\s[^>]*date1904="(?:1|true)"/.test(workbook)
	});
}
