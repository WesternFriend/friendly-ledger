import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
	categoryNamer,
	sheetData,
	sheetRows,
	sheetTitle,
	type SheetPayment
} from './coded-sheet.ts';
import { columnName, escapeXml, excelSerial, writeXlsx } from './xlsx.ts';

/** One cell as a spreadsheet program reads it: its stored value and its number format. */
interface ReadCell {
	value: string;
	/** "text" for a shared string, "number" otherwise. */
	type: 'text' | 'number';
	format: string;
}

function unescapeXml(text: string): string {
	return text
		.replaceAll('&lt;', '<')
		.replaceAll('&gt;', '>')
		.replaceAll('&quot;', '"')
		.replaceAll('&amp;', '&');
}

/** The number format of each cell style, by position in cellXfs. */
function styleFormats(styles: string): string[] {
	const formats = new Map(
		[...styles.matchAll(/<numFmt numFmtId="(\d+)" formatCode="([^"]*)"\/>/g)].map((match) => [
			match[1],
			unescapeXml(match[2] ?? '')
		])
	);
	const cellXfs = /<cellXfs[^>]*>(.*?)<\/cellXfs>/s.exec(styles)?.[1] ?? '';
	return [...cellXfs.matchAll(/<xf numFmtId="(\d+)"/g)].map((match) =>
		match[1] === '0' ? 'General' : (formats.get(match[1]) ?? `builtin ${match[1]}`)
	);
}

/** The cells of a sheet by reference ("A2"). */
function sheetCells(sheet: string, strings: string[], formats: string[]): Map<string, ReadCell> {
	const cells = new Map<string, ReadCell>();
	for (const match of sheet.matchAll(/<c r="([A-Z]+\d+)"([^>]*)><v>([^<]*)<\/v><\/c>/g)) {
		const [, ref = '', attributes = '', raw = ''] = match;
		const style = Number(/ s="(\d+)"/.exec(attributes)?.[1] ?? 0);
		const isText = attributes.includes('t="s"');
		cells.set(ref, {
			value: isText ? (strings[Number(raw)] ?? '') : raw,
			type: isText ? 'text' : 'number',
			format: formats[style] ?? 'General'
		});
	}
	return cells;
}

/**
 * Reads the file back the way Excel does: shared strings, the number format of each cell's
 * style, and the cells of the one sheet.
 */
function readXlsx(bytes: Uint8Array): { sheetName: string; cells: Map<string, ReadCell> } {
	const files = unzipSync(bytes);
	const part = (name: string): string => {
		const file = files[name];
		if (!file) throw new Error(`Missing part ${name}`);
		return strFromU8(file);
	};
	for (const name of ['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels'])
		part(name);
	const strings = [...part('xl/sharedStrings.xml').matchAll(/<si><t[^>]*>(.*?)<\/t><\/si>/gs)].map(
		(match) => unescapeXml(match[1] ?? '')
	);
	const formats = styleFormats(part('xl/styles.xml'));
	const cells = sheetCells(part('xl/worksheets/sheet1.xml'), strings, formats);
	const sheetName = /<sheet name="([^"]*)"/.exec(part('xl/workbook.xml'))?.[1] ?? '';
	return { sheetName: unescapeXml(sheetName), cells };
}

const categoryOf = categoryNamer(
	[
		{ category: '400 - subscription', accountCode: '400' },
		{ category: '420 - donation', accountCode: '420' },
		{ category: '465 - books, back list', accountCode: '465' }
	],
	[{ code: '420.31', name: 'Special Giving- Major Gifts' }]
);

// A fake month: a Patron split (G1), a book sale, a refund (G5), and a payer whose name has
// characters XML must escape.
const NOVEMBER: SheetPayment[] = [
	{
		id: 1,
		dateLocal: '2026-11-14',
		timeLocal: '10:00:00',
		name: 'Margaret Example',
		feeCents: -228,
		lines: [
			{ accountCode: '400', class: 'magazine', amountCents: 4500 },
			{ accountCode: '420', class: 'magazine', amountCents: 4500 }
		]
	},
	{
		id: 2,
		dateLocal: '2026-11-02',
		timeLocal: '08:00:00',
		name: 'Ash & Rowan <Example>',
		feeCents: -91,
		lines: [{ accountCode: '465', class: 'books', amountCents: 2100 }]
	},
	{
		id: 3,
		dateLocal: '2026-11-25',
		timeLocal: '12:00:00',
		name: 'Casey Example',
		feeCents: 0,
		lines: [{ accountCode: '420', class: 'web', amountCents: -1500 }]
	}
];

describe('writeXlsx', () => {
	const bytes = writeXlsx(sheetData(sheetTitle('November', 2026), sheetRows(NOVEMBER, categoryOf)));
	const { sheetName, cells } = readXlsx(bytes);

	/** The row as [value, type, format] for each of the six columns. */
	function row(number: number): [string, string, string][] {
		return [0, 1, 2, 3, 4, 5].map((index) => {
			const cell = cells.get(`${columnName(index)}${number}`);
			return [cell?.value ?? '', cell?.type ?? '', cell?.format ?? ''];
		});
	}

	it('names the sheet after the month', () => {
		expect(sheetName).toBe('PayPal November 2026');
	});

	it('writes the header row as plain text cells with the column names of the editor sheet', () => {
		expect(row(1).every(([, type, format]) => type === 'text' && format === 'General')).toBe(true);
		expect(row(1).map(([value]) => value)).toEqual([
			'date',
			'from / (TO)',
			'category',
			'class',
			'amount',
			'PayPal fee'
		]);
	});

	it('writes every cell, with date cells, split lines and fees, read back cell by cell', () => {
		const date = (serial: number): [string, string, string] => [
			String(serial),
			'number',
			'm/d/yyyy'
		];
		const text = (value: string): [string, string, string] => [value, 'text', 'General'];
		const money = (value: string): [string, string, string] => [value, 'number', '0.00'];
		expect(row(2)).toEqual([
			date(46_328),
			text('Ash & Rowan <Example>'),
			text('465 - books, back list'),
			text('books'),
			money('21.00'),
			money('-0.91')
		]);
		expect(row(3)).toEqual([
			date(46_340),
			text('Margaret Example'),
			text('400 - subscription'),
			text('magazine'),
			money('45.00'),
			money('-2.28')
		]);
		expect(row(4)).toEqual([
			date(46_340),
			text(':: split :: Margaret Example'),
			text('420 - donation'),
			text('magazine'),
			money('45.00'),
			money('0.00')
		]);
		expect(row(5)).toEqual([
			date(46_351),
			text('Casey Example'),
			text('420 - donation'),
			text('web'),
			money('-15.00'),
			money('0.00')
		]);
		expect(cells.has('A6')).toBe(false);
	});
});

describe('excelSerial', () => {
	it.each([
		['1900-03-01', 61],
		['2024-12-24', 45_650],
		['2026-11-14', 46_340],
		['2026-12-31', 46_387],
		['2027-01-01', 46_388]
	])('gives %s the serial %i', (date, serial) => {
		expect(excelSerial(date)).toBe(serial);
	});

	it('refuses a date that is not YYYY-MM-DD', () => {
		expect(() => excelSerial('11/14/2026')).toThrow();
	});
});

describe('escapeXml', () => {
	it('escapes the characters XML reserves and drops control characters', () => {
		expect(escapeXml('A & B <c> "d"\u0007')).toBe('A &amp; B &lt;c&gt; &quot;d&quot;');
	});
});

describe('columnName', () => {
	it.each([
		[0, 'A'],
		[5, 'F'],
		[25, 'Z'],
		[26, 'AA'],
		[27, 'AB']
	])('names column %i %s', (index, name) => {
		expect(columnName(index)).toBe(name);
	});
});
