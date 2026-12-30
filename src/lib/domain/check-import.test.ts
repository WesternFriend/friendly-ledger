// Expected values come from docs/examples.md D9. All names, numbers and amounts are fake.
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { hasCheckColumns, importedChecks, matchCheckColumns } from './check-import.ts';
import { readTableFile } from './table-file.ts';
import { writeXlsx } from './xlsx.ts';

function table(bytes: Uint8Array) {
	const file = readTableFile(bytes);
	if (!file.ok) throw new Error('The file could not be read.');
	return file.table;
}
const csv = (...lines: string[]) => table(new TextEncoder().encode(lines.join('\n')));

function checks(read: ReturnType<typeof table>) {
	return importedChecks(read, matchCheckColumns(read));
}

/** A file with one date cell, after `change` edits its parts. */
function dateCell(change: (xml: string) => string = (xml) => xml) {
	const file = writeXlsx({
		name: 'Checks',
		columns: ['Date', 'Name', 'Amount'],
		rows: [
			[
				{ kind: 'date', date: '2026-11-12' },
				{ kind: 'text', text: 'Pat Example' },
				{ kind: 'cents', cents: 7550 }
			]
		]
	});
	const parts = Object.entries(unzipSync(file));
	return table(
		zipSync(Object.fromEntries(parts.map(([name, xml]) => [name, strToU8(change(strFromU8(xml)))])))
	);
}

describe('importedChecks', () => {
	it('D9: fills the rows and leaves out one with nothing in the chosen columns', () => {
		const read = csv(
			'Date,Check number,Name,Amount,Memo',
			'11/12/2026,902,Pat Example,75,',
			'11/13/2026,,Sam Sample,"1,250.00",spring',
			'Nov 14,77,Robin Sample, $ 45.00 ,',
			',,,,total'
		);
		expect(checks(read)).toEqual([
			{ date: '2026-11-12', number: '902', donor: 'Pat Example', amount: '75.00' },
			{ date: '2026-11-13', number: '', donor: 'Sam Sample', amount: '1250.00' },
			{ date: '', number: '77', donor: 'Robin Sample', amount: '45.00' }
		]);
	});

	it.each([
		['11/12/2026', '2026-11-12'],
		['11/12/26', '2026-11-12'],
		['2026-11-12', '2026-11-12'],
		['13/2/2026', ''],
		['2/30/2026', ''],
		['46338', '']
	])('D9: reads the date %s as "%s"', (date, expected) => {
		expect(checks(csv('Date,Name,Amount', `${date},Pat Example,75`))[0]?.date).toBe(expected);
	});

	it('D9: reads a date cell of Excel', () => {
		const expected = [{ date: '2026-11-12', number: '', donor: 'Pat Example', amount: '75.50' }];
		expect(checks(dateCell())).toEqual(expected);
		// Excel's own format 14, which is not written out in the file.
		for (const id of ['14', '30']) {
			const own = dateCell((xml) => xml.replace('<xf numFmtId="164"', `<xf numFmtId="${id}"`));
			expect(checks(own)).toEqual(expected);
		}
		// An older Excel for Mac counts from 1904: the same day has a number 1462 lower.
		const mac = dateCell((xml) =>
			xml.replace('<sheets>', '<workbookPr date1904="1"/><sheets>').replace('46338', '44876')
		);
		expect(checks(mac)).toEqual(expected);
	});

	it.each([
		['d-mmm', ''],
		['m/d', ''],
		['mmm-yy', ''],
		['0_d_y', ''],
		['[&gt;=100]0;yyyy-mm-dd', ''],
		['[$-409]d-mmm-yyyy;@', '2026-11-12']
	])('D9: reads a date cell with the format %s as "%s"', (format, expected) => {
		const read = dateCell((xml) => xml.replace('formatCode="m/d/yyyy"', `formatCode="${format}"`));
		expect(checks(read)[0]?.date).toBe(expected);
	});

	it('keeps an amount it cannot read, so the row shows it', () => {
		const read = csv('Date,Name,Amount', '11/12/2026,Pat Example,(75.00)');
		expect(checks(read)[0]?.amount).toBe('(75.00)');
	});
});

describe('matchCheckColumns', () => {
	it('leaves a column to the editor when none or two fit', () => {
		const match = matchCheckColumns(
			csv('DATE,Date on the check,Check no.,Payer,Amount', '1,2,3,4,5')
		);
		expect(match).toEqual({ date: null, number: 2, donor: null, amount: 4 });
		expect(hasCheckColumns(match)).toBe(false);
		expect(hasCheckColumns({ ...match, date: 0, donor: 3, number: null })).toBe(true);
	});
});
