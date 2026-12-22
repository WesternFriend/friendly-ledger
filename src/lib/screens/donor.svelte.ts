// The Donor screen's state and actions (docs/screens/donor-detail.md, D83): one donor's name,
// greeting and address, and saving them. The page in src/routes/donors/[donor]/ shows this state.
import {
	addDonorEmail,
	loadDonor,
	removeDonorEmail,
	saveDonor,
	type DonorFields,
	type DonorView
} from '#lib/db/donors.ts';
import { listTaxYears, startYear } from '#lib/db/letters.ts';
import type { Sql } from '#lib/db/sql.ts';
import { NOT_SHOWN } from '#lib/screens/not-shown.ts';

export class DonorScreen {
	view = $state.raw<DonorView | null>(null);
	/** The form's fields. The inputs bind to them. */
	fields = $state<DonorFields | null>(null);
	missing = $state(false);
	failed = $state(false);
	saving = $state(false);
	nameMissing = $state(false);
	numberTaken = $state(false);
	result = $state<{ ok: boolean; text: string } | null>(null);
	newEmail = $state('');
	emailResult = $state<{ ok: boolean; text: string } | null>(null);

	hasSentLetter = $derived(this.view?.letters.some((letter) => letter.status === 'sent') ?? false);
	storedThisYear = $derived(
		this.view?.letters.some((letter) => letter.taxYear === this.view?.lettersYear) ?? false
	);

	constructor(
		private readonly sql: Sql,
		private readonly today: () => string
	) {}

	async load(donorId: number): Promise<void> {
		this.failed = false;
		this.missing = false;
		this.view = null;
		this.result = null;
		this.newEmail = '';
		this.emailResult = null;
		this.nameMissing = false;
		this.numberTaken = false;
		try {
			// The year Year-end letters starts on, for the "not sent yet" line.
			const lettersYear = startYear(await listTaxYears(this.sql), this.today());
			this.view = await loadDonor(this.sql, donorId, lettersYear);
			this.fields = this.view === null ? null : { ...this.view.fields };
			this.missing = this.view === null;
		} catch {
			this.failed = true;
		}
	}

	async save(): Promise<void> {
		if (this.view === null || this.fields === null) return;
		this.saving = true;
		this.result = null;
		let saved = false;
		try {
			const result = await saveDonor(this.sql, this.view.id, this.fields);
			this.nameMissing = !result.ok && result.reason === 'name_missing';
			this.numberTaken = !result.ok && result.reason === 'number_taken';
			if (!result.ok) {
				const text =
					result.reason === 'number_taken'
						? 'Another donor already has this subscriber number. Nothing was saved.'
						: 'Type a name. Nothing was saved.';
				this.result = { ok: false, text };
				return;
			}
			saved = true;
			this.view = await loadDonor(this.sql, this.view.id, this.view.lettersYear);
			this.fields = this.view === null ? null : { ...this.view.fields };
			this.result = { ok: true, text: 'Saved.' };
		} catch {
			this.result = saved
				? { ok: false, text: `Saved. ${NOT_SHOWN}` }
				: { ok: false, text: 'The changes could not be saved. Nothing was changed.' };
		} finally {
			this.saving = false;
		}
	}

	/** Adds the typed email. A refused one stays in the field. */
	addEmail(): Promise<void> {
		return this.changeEmails(async (donorId) => {
			const result = await addDonorEmail(this.sql, donorId, this.newEmail);
			if (result.ok) {
				this.newEmail = '';
				return null;
			}
			return result.reason === 'email_taken'
				? 'Another donor already has this email. Nothing was saved.'
				: 'Type an email, for example robin@example.com. Nothing was saved.';
		});
	}

	removeEmail(email: string): Promise<void> {
		return this.changeEmails(async (donorId) => {
			await removeDonorEmail(this.sql, donorId, email);
			return null;
		});
	}

	/** Runs a change and reads the emails again. The form keeps what she typed. */
	private async changeEmails(change: (donorId: number) => Promise<string | null>): Promise<void> {
		if (this.view === null) return;
		const { id, lettersYear } = this.view;
		this.saving = true;
		this.emailResult = null;
		let saved = false;
		try {
			const refusal = await change(id);
			if (refusal !== null) {
				this.emailResult = { ok: false, text: refusal };
				return;
			}
			saved = true;
			this.view = await loadDonor(this.sql, id, lettersYear);
			this.emailResult = { ok: true, text: 'Saved.' };
		} catch {
			this.emailResult = saved
				? { ok: false, text: `Saved. ${NOT_SHOWN}` }
				: { ok: false, text: 'The email could not be saved. Nothing was changed.' };
		} finally {
			this.saving = false;
		}
	}
}
