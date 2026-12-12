// Test helper: reads an .xlsx file back the way a spreadsheet program does, so a test can
// check each cell's value and number format. Not used by the app.

import { strFromU8, unzipSync } from 'fflate';

/** One cell as a spreadsheet program reads it: its stored value and its number format. */
export interface ReadCell {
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
export function readXlsx(bytes: Uint8Array): { sheetName: string; cells: Map<string, ReadCell> } {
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
