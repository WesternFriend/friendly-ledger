// A minimal .xlsx writer (decision D67): one sheet of text, date and money cells.
// The XML is written here so money goes from integer cents to the cell's text without a
// floating-point number, and dates are real date cells shown as m/d/yyyy (D30).
// fflate only packs the parts into the zip file. Nothing here uses the network.

import { strToU8, zipSync } from 'fflate';
import { decimalCents } from './money.ts';

export type Cell =
	| { kind: 'text'; text: string }
	/** YYYY-MM-DD. */
	| { kind: 'date'; date: string }
	/** Integer cents, shown with two decimals. */
	| { kind: 'cents'; cents: number };

export interface Column {
	header: string;
	/** In characters, as Excel counts them. */
	width: number;
}

export interface SheetData {
	/** At most 31 characters, without : \ / ? * [ or ]. */
	name: string;
	columns: readonly Column[];
	rows: readonly (readonly Cell[])[];
}

/** The number format of a date cell. Format 14 follows the Mac's region, so it is not used. */
export const DATE_FORMAT = 'm/d/yyyy';
export const MONEY_FORMAT = '0.00';

// Cell styles in styles.xml, by position in cellXfs.
const STYLE = { header: 1, date: 2, money: 3 } as const;

const EXCEL_EPOCH = Date.UTC(1899, 11, 30);
const DAY = 86_400_000;

/**
 * The Excel serial number of a date: days since December 30, 1899. "2026-11-14" is 46340.
 * Counted in UTC from the date's own text, so the computer's time zone never shifts it.
 */
export function excelSerial(isoDate: string): number {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
	if (!match) throw new Error(`Not a date: "${isoDate}"`);
	const [, year, month, day] = match.map(Number) as [number, number, number, number];
	return (Date.UTC(year, month - 1, day) - EXCEL_EPOCH) / DAY;
}

// Control characters other than tab, line feed and carriage return are not allowed in XML.
// eslint-disable-next-line no-control-regex -- removing them is the point
const NOT_XML = /[\u0000-\u0008\v\f\u000E-\u001F￾￿]/g;

export function escapeXml(text: string): string {
	return text
		.replaceAll(NOT_XML, '')
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');
}

/** "A" for 0, "Z" for 25, "AA" for 26. */
export function columnName(index: number): string {
	let name = '';
	for (let rest = index + 1; rest > 0; rest = Math.floor((rest - 1) / 26)) {
		name = String.fromCodePoint(65 + ((rest - 1) % 26)) + name;
	}
	return name;
}

/** A sheet name Excel accepts. */
function safeSheetName(name: string): string {
	return name.replaceAll(/[:\\/?*[\]]/g, ' ').slice(0, 31) || 'Sheet1';
}

class SharedStrings {
	readonly list: string[] = [];
	private readonly index = new Map<string, number>();

	add(text: string): number {
		const found = this.index.get(text);
		if (found !== undefined) return found;
		this.list.push(text);
		this.index.set(text, this.list.length - 1);
		return this.list.length - 1;
	}
}

function cellXml(cell: Cell, ref: string, strings: SharedStrings): string {
	switch (cell.kind) {
		case 'text': {
			return `<c r="${ref}" t="s"><v>${strings.add(cell.text)}</v></c>`;
		}
		case 'date': {
			return `<c r="${ref}" s="${STYLE.date}"><v>${excelSerial(cell.date)}</v></c>`;
		}
		case 'cents': {
			return `<c r="${ref}" s="${STYLE.money}"><v>${decimalCents(cell.cents)}</v></c>`;
		}
	}
}

function sheetXml(data: SheetData, strings: SharedStrings): string {
	const cols = data.columns
		.map(
			(column, index) =>
				`<col min="${index + 1}" max="${index + 1}" width="${column.width}" customWidth="1"/>`
		)
		.join('');
	const header = data.columns
		.map((column, index) => {
			const ref = `${columnName(index)}1`;
			return `<c r="${ref}" t="s" s="${STYLE.header}"><v>${strings.add(column.header)}</v></c>`;
		})
		.join('');
	const rows = data.rows
		.map((row, rowIndex) => {
			const number = rowIndex + 2;
			const cells = row.map((cell, index) =>
				cellXml(cell, `${columnName(index)}${number}`, strings)
			);
			return `<row r="${number}">${cells.join('')}</row>`;
		})
		.join('');
	return (
		'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
		'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
		'<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
		`<cols>${cols}</cols>` +
		`<sheetData><row r="1">${header}</row>${rows}</sheetData>` +
		'</worksheet>'
	);
}

function sharedStringsXml(strings: SharedStrings): string {
	const items = strings.list
		.map((text) => `<si><t xml:space="preserve">${escapeXml(text)}</t></si>`)
		.join('');
	return (
		'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
		`<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.list.length}" uniqueCount="${strings.list.length}">` +
		items +
		'</sst>'
	);
}

const STYLES_XML =
	'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
	'<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
	`<numFmts count="2"><numFmt numFmtId="164" formatCode="${DATE_FORMAT}"/><numFmt numFmtId="165" formatCode="${MONEY_FORMAT}"/></numFmts>` +
	'<fonts count="2"><font><sz val="12"/><name val="Calibri"/></font><font><b/><sz val="12"/><name val="Calibri"/></font></fonts>' +
	'<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
	'<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
	'<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
	'<cellXfs count="4">' +
	'<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
	'<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
	'<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
	'<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
	'</cellXfs>' +
	'<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
	'</styleSheet>';

const CONTENT_TYPES_XML =
	'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
	'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
	'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
	'<Default Extension="xml" ContentType="application/xml"/>' +
	'<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
	'<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
	'<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
	'<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' +
	'</Types>';

const ROOT_RELS_XML =
	'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
	'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
	'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
	'</Relationships>';

const WORKBOOK_RELS_XML =
	'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
	'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
	'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
	'<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
	'<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>' +
	'</Relationships>';

function workbookXml(name: string): string {
	return (
		'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
		'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
		`<sheets><sheet name="${escapeXml(safeSheetName(name))}" sheetId="1" r:id="rId1"/></sheets>` +
		'</workbook>'
	);
}

/** The bytes of an .xlsx file with one sheet: a header row, then the rows. */
export function writeXlsx(data: SheetData): Uint8Array {
	const strings = new SharedStrings();
	const sheet = sheetXml(data, strings);
	return zipSync({
		'[Content_Types].xml': strToU8(CONTENT_TYPES_XML),
		'_rels/.rels': strToU8(ROOT_RELS_XML),
		'xl/workbook.xml': strToU8(workbookXml(data.name)),
		'xl/_rels/workbook.xml.rels': strToU8(WORKBOOK_RELS_XML),
		'xl/styles.xml': strToU8(STYLES_XML),
		'xl/sharedStrings.xml': strToU8(sharedStringsXml(strings)),
		'xl/worksheets/sheet1.xml': strToU8(sheet)
	});
}
