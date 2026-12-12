// The recipient list CSV (docs/screens/letters.md, "Recipient list"). All names are fake.

import { describe, expect, it } from 'vitest';
import { csvField, recipientsCsv } from './recipients.ts';

describe('recipientsCsv', () => {
	it('has the columns name, email, contribution total and letter version', () => {
		expect(
			recipientsCsv([
				{
					name: 'Casey Sample',
					emails: ['casey@example.com', 'casey.s@example.org'],
					totalCents: 125_000,
					version: 2
				},
				{ name: 'Sample, Robin', emails: [], totalCents: 4505, version: 1 }
			])
		).toBe(
			'\uFEFFName,Email,Contribution total,Letter version\r\n' +
				'Casey Sample,casey@example.com; casey.s@example.org,1250.00,Includes a subscription\r\n' +
				'"Sample, Robin",,45.05,Contributions only\r\n'
		);
	});

	it('puts a value with a quote or a line break in quotes', () => {
		expect(csvField('The "Fake" Meeting')).toBe('"The ""Fake"" Meeting"');
		expect(csvField('Line one\nLine two')).toBe('"Line one\nLine two"');
		expect(csvField('Plain')).toBe('Plain');
	});
});
