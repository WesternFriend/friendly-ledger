// Expected values come from docs/examples.md section H. All names and addresses are fake.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readTableFile } from './table-file.ts';

const text = readFileSync(
	path.resolve(import.meta.dirname, '../../../tests/fixtures/contacts.csv'),
	'utf8'
);
const csv = (content: string) => new TextEncoder().encode(content);

function table(bytes: Uint8Array) {
	const file = readTableFile(bytes);
	if (!file.ok) throw new Error('The file could not be read.');
	return file.table;
}

describe('readTableFile', () => {
	it('reads the rows and columns that hold anything', () => {
		const read = table(csv(`,\n${text}`));
		expect(read.rows).toHaveLength(6);
		expect(read.columns.map((column) => column.label)).toEqual([
			'Subscriber Number',
			'Name',
			'Address Line 1',
			'Address Line 2',
			'City',
			'State',
			'Zip Code',
			'Country',
			'Notes'
		]);
	});

	it('names a column without a heading by its letter, and leaves out an empty one', () => {
		expect(table(csv('ID,,\n1,,Faketown\n')).columns).toEqual([
			{ index: 0, label: 'ID' },
			{ index: 2, label: 'Column C' }
		]);
	});

	it('puts a cell with line breaks on one line', () => {
		expect(table(csv('Street\n" 1 Example  Street\r\n Unit 2\n"\n')).rows).toEqual([
			['1 Example Street, Unit 2']
		]);
	});

	it('H5: refuses a file whose accented letters are lost', () => {
		const latin1 = new Uint8Array(Buffer.from(text, 'latin1'));
		expect(readTableFile(latin1)).toEqual({ ok: false, reason: 'unreadable_letters' });
	});

	it('H5: cannot read an empty file or an older .xls file', () => {
		expect(() => readTableFile(csv(''))).toThrow();
		expect(() => readTableFile(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).toThrow();
	});
});
