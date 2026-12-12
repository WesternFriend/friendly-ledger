// Saves letters as one PDF where the editor chooses (docs/decisions/D76.md). Used by the
// Year-end letters screen (every letter not sent yet) and the Letter preview (one letter).

import type { LetterDocument } from './domain/letter.ts';
import { letterUnprintable, lettersPdf } from './domain/pdf.ts';
import { saveExport } from './save-export.ts';

export interface SaveMessage {
	text: string;
	kind: 'ok' | 'error';
}

/** The message to show, or null when the editor cancelled the save dialog. */
export async function saveLettersPdf(
	fileName: string,
	letters: readonly { name: string; letter: LetterDocument }[]
): Promise<SaveMessage | null> {
	for (const { name, letter } of letters) {
		const characters = letterUnprintable(letter);
		if (characters.length > 0) {
			return {
				kind: 'error',
				text: `The letter for ${name} has a character the PDF cannot print: "${characters.join('", "')}". Change it on the donor page, then try again.`
			};
		}
	}
	try {
		const saved = await saveExport(fileName, lettersPdf(letters.map(({ letter }) => letter)));
		return saved === null ? null : { kind: 'ok', text: `Saved ${saved}.` };
	} catch {
		return { kind: 'error', text: 'The PDF could not be saved. Nothing was changed.' };
	}
}
