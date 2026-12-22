// The .xlsx reader, against a file written the way Excel and Google Sheets write one (D85).
import { describe, expect, it } from 'vitest';
import { writeXlsx } from './xlsx.ts';
import { readXlsxTable } from './xlsx-table.ts';
import { spreadsheetFile } from './xlsx-table.test-helper.ts';

describe('readXlsxTable', () => {
	it('H4: keeps each value in its column and the zeros of a ZIP code', () => {
		const [headings, alex, devon, pena, sons] = readXlsxTable(spreadsheetFile());
		expect(headings?.slice(0, 3)).toEqual(['Subscriber Number', 'Name ', 'Address Line 1']);
		expect(alex).toEqual([
			'1001',
			'Alex Sample',
			'1 Example Street',
			'',
			'Faketown',
			'CA',
			'90000'
		]);
		expect(devon?.slice(5)).toEqual(['OR', '00001', '', 'first row']);
		expect(pena?.slice(2)).toEqual(['3 Example Street\r\nUnit 4', '', '', '', '00012-3456']);
		expect(sons?.[1]).toBe('Fictional & Sons’');
	});

	it('reads a file whose tags have a namespace prefix', () => {
		const prefixed = spreadsheetFile((xml) => xml.replaceAll(/<(\/?)(\w)/g, '<$1x:$2'));
		expect(readXlsxTable(prefixed)).toEqual(readXlsxTable(spreadsheetFile()));
	});

	it('reads a file this app wrote', () => {
		const file = writeXlsx({
			name: 'Sheet',
			columns: ['Name', 'Amount'],
			rows: [
				[
					{ kind: 'text', text: 'Alex & "Sam" <Sample>' },
					{ kind: 'cents', cents: 4500 }
				]
			]
		});
		expect(readXlsxTable(file)).toEqual([
			['Name', 'Amount'],
			['Alex & "Sam" <Sample>', '45']
		]);
	});

	it('refuses a zip file that is not a spreadsheet', () => {
		expect(() => readXlsxTable(new Uint8Array([0x50, 0x4b, 3, 4]))).toThrow();
	});
});
