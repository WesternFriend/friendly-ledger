// Writes a fake PayPal statement CSV for manual testing of the import screen.
// Usage: npm run fake:paypal -- --month 2026-11 --months 3 --excel --edge-cases
// Run with --help for every option. Files go to fake-data/, which git ignores.

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { parseArgs } from 'node:util';
import { DEFAULT_OPTIONS, generateStatement } from './fake-paypal/generate.ts';

const HELP = `Writes a fake PayPal statement CSV. Every name, email and ID is invented.

Options:
  --month YYYY-MM   First month of the statement (default ${DEFAULT_OPTIONS.month})
  --months N        How many months the file covers (default ${DEFAULT_OPTIONS.months})
  --payers N        How many people and organizations can pay (default ${DEFAULT_OPTIONS.payers})
  --seed N          Same seed, same payers in every month (default ${DEFAULT_OPTIONS.seed})
  --excel           Write the file as Excel saves it again (M/D/YY, no trailing zeros)
  --edge-cases      Add an EUR payment, an unknown type, a row with no ID and a chargeback
  --out PATH        Where to write (default fake-data/paypal-<month>.csv)
  --stdout          Print the CSV instead of writing a file
  --help            Show this text
`;

function wholeNumber(name: string, value: string | undefined, fallback: number): number {
	if (value === undefined) return fallback;
	const number = Number(value);
	if (!Number.isInteger(number)) {
		process.stderr.write(`--${name} must be a whole number.\n`);
		process.exit(1);
	}
	return number;
}

const { values } = parseArgs({
	options: {
		month: { type: 'string' },
		months: { type: 'string' },
		payers: { type: 'string' },
		seed: { type: 'string' },
		excel: { type: 'boolean', default: false },
		'edge-cases': { type: 'boolean', default: false },
		out: { type: 'string' },
		stdout: { type: 'boolean', default: false },
		help: { type: 'boolean', default: false }
	}
});

if (values.help) {
	process.stdout.write(HELP);
	process.exit(0);
}

const month = values.month ?? DEFAULT_OPTIONS.month;
let csv: string;
try {
	csv = generateStatement({
		month,
		months: wholeNumber('months', values.months, DEFAULT_OPTIONS.months),
		payers: wholeNumber('payers', values.payers, DEFAULT_OPTIONS.payers),
		seed: wholeNumber('seed', values.seed, DEFAULT_OPTIONS.seed),
		form: values.excel ? 'excel' : 'paypal',
		edgeCases: values['edge-cases']
	});
} catch (error) {
	process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
	process.exit(1);
}

if (values.stdout) {
	// Piping into head closes the pipe early. That is fine, not an error.
	process.stdout.on('error', (error: NodeJS.ErrnoException) => {
		if (error.code !== 'EPIPE') throw error;
	});
	process.stdout.write(csv);
} else {
	const suffix = `${values.excel ? '-excel' : ''}${values['edge-cases'] ? '-edge' : ''}`;
	const out = values.out ?? path.join('fake-data', `paypal-${month}${suffix}.csv`);
	mkdirSync(path.dirname(out), { recursive: true });
	writeFileSync(out, csv);
	const rows = csv.split('\n').filter((line) => line && !/^,+$/.test(line)).length - 1;
	process.stdout.write(`Wrote ${rows} rows to ${out}\n`);
}
