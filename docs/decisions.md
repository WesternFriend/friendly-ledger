# Decisions

A short record of decisions and the reasons for them. Read this before proposing a change to any of these. If a decision changes, do not delete it: mark it **Replaced** and add a new entry that explains why.

Format: number, date, decision, why, status.

---

**D1. 2026-12-02. A desktop app with data only on the editor's computer.**
Why: the data includes donors' names, addresses and giving history. Keeping it off the internet removes the biggest risk (a breach of a hosted service) and avoids hosting costs for a small nonprofit. The editor is one person on one computer.
Trade-off: no access from other devices, and backups are essential (see D10).
Status: Active.

**D2. 2026-12-02. Tauri 2 + SvelteKit (static SPA) + SQLite.**
Why: Tauri apps are much smaller than Electron apps and use the system web view. SvelteKit is familiar to the developer. SQLite is a single file, easy to back up.
Consequence: SvelteKit runs with `ssr = false` and `adapter-static`. No server routes or form actions.
Status: Active.

**D3. 2026-12-02. No ORM at the start. `tauri-plugin-sql` with plain SQL migrations.**
Why: the SvelteKit Drizzle add-on assumes a Node server, which Tauri does not have. Plain SQL is the shortest path to a working prototype. All database access goes through `src/lib/db/`, so Drizzle (with its `sqlite-proxy` driver) can be added later without touching the UI.
Status: Active.

**D4. 2026-12-02. The app replaces the editor's manual coding of PayPal payments.**
Why: she already reads every PayPal payment, assigns account codes and splits Patron payments for the bookkeeper. Letters need exactly the same decisions. Doing it once, in the app, means one task instead of two and letters that always match the books. The editor agreed and is comfortable with a new app if it fits the task better than a spreadsheet.
Consequence: the app must export the coded sheet in her current format every month (v1).
Status: Active.

**D5. 2026-12-02. PayPal payments come only from the PayPal CSV. Checks come from the bank side.**
Why: the same PayPal money appears in the CSV, in her workbook, and as transfers to the bank. One owner per source prevents counting it twice.
Consequence: the app never imports PayPal lines or PayPal-to-bank transfers from the workbook.
Status: Active.

**D6. 2026-12-02. No PayPal API in v1.**
Why: no API key is available, and storing credentials adds risk. The CSV is enough.
Consequence: the CSV has subscription IDs (`I-...`), not plan IDs. The editor links each subscription ID to a plan once, using an "Open in PayPal" link to look it up. Splits are suggested from the price until then.
Status: Active.

**D7. 2026-12-02. Suggest, never decide silently.**
Why: a wrong automatic choice puts a wrong amount on a tax letter. Every suggestion shows its reason, and the editor confirms. Ambiguous cases (a one-time payment at a subscription price, a payment from a name that looks like an organization, before the editor has answered) go to "Needs your decision".
Status: Active.

**D8. 2026-12-02. Patron subscriptions are 50% subscription value and 50% contribution.**
Why: confirmed by the editor. A Patron price is double the Basic price of the same format, and the extra half is a donation. No physical items come with any subscription or donation.
Status: Active.

**D9. 2026-12-02. A donor gets a letter when their contribution total for the year is more than zero. Letters are annual and cumulative.**
Why: plain subscriptions are not contributions. Monthly donors should get one letter with their total. The editor's notes also mention "$45 or less": that is a setting (minimum yearly contribution), default $0 until confirmed.
Status: Active. The threshold is settled in D54: there is none.

**D10. 2026-12-02. Automatic backups, 3-2-1 rule.**
Why: with local-only data (D1), a lost or broken laptop would lose the year's records. Backups run before migrations, before imports, and after sessions, to an external drive and an iCloud Drive folder.
Status: Active.

**D11. 2026-12-02. v1 stops at PDF letters.**
Why: printing and mailing is the current process, and email adds sending, deliverability and privacy questions. Email is a stretch goal.
Status: Active.

**D12. 2026-12-02. Group subscription matching is shelved until next year.**
Why: group orders come by check, are few, and can include mixed formats or added contributions. Group rates are stored as reference data; the editor codes group orders by hand.
Status: Active. The group rates are no longer stored in the app (D72). They stay in `SPEC.md` 3.4 as text.

**D13. 2026-12-02. Two letter versions: contributions only, and includes a subscription.**
Why: IRS rules require a payment over $75 that includes a subscription to be described with its value. The current letter says "no goods or services" to everyone, which does not fit Patron subscribers. The accountant should review version 2.
Status: Active, pending accountant review.

**D14. 2026-12-02. Open source, on the Western Friend GitHub. No personal data in the repository.**
The repository moves to the Western Friend GitHub organization before the first release. The EIN and the editor's name and title are public information and may stay in the docs and seed data.
Why: transparency for the community, and other small organizations may use it. All organization-specific details live in configuration and seed data.
Status: Active. The reason "other small organizations may use it" is replaced by D70: the app is for Western Friend only. License to be confirmed by Western Friend (Apache-2.0 suggested).

**D15. 2026-12-02. macOS first, signed and notarized.**
Why: the editor uses a Mac. Signing with an Apple Developer ID lets her install updates without security warnings. The developer holds the Apple Developer ID and signs and notarizes each release. D57 and D58 say which account signs and how.
Status: Active.

**D16. 2026-12-02. Tax year in the payment's own time zone.**
Why: PayPal reports Pacific time. A December 31 evening payment must count in that year, even though it is already January in UTC or in Finland, where the developer works.
Status: Active.

**D17. 2026-12-02. No address import in v1. Addresses are optional.**
Why: addresses live in a separate database, and matching it to donors is the most complex part of letters. It is not needed to prove the app. Letters print an address only if one was typed in; a recipient list export lets the editor address envelopes from her own database.
Status: Active. Revisit if the editor uses window envelopes.

**D18. 2026-12-02. Dark mode by default, with Light and Match macOS as options.**
Why: both the editor and the developer prefer dark mode. Letters and PDFs stay light in every theme, because they are printed. All colors come from theme tokens, so both themes stay maintained.
Status: Active.

**D19. 2026-12-02. Migrations become frozen at the first release tag.**
Why: the app records a checksum of every migration it has applied, so an edited migration stops the app from starting on an existing database. Before the editor has installed a build, no real database exists, and editing migrations keeps the history short and clean. After the first release tag, every change is a new migration file. D56 says which tags are release tags.
Status: Active.

**D20. 2026-12-02. Debug builds use their own database file, `friendly-ledger-dev.db`.**
Why: the developer resets the database often (`npm run db:reset`). A separate file name means a reset can never touch a real database, even on a Mac that also has the released app. The name is decided in one place, in Rust, and the web side asks for it.
Status: Active.

**D21. 2026-12-02. The version 2 letter sentence names no plan. The plan's letter description supplies the wording.**
Why: all organization-specific details live in configuration and seed data (D14). "Patron" is Western Friend's word, so it belongs in the plan's `letter_description` ("a one-year Patron print subscription to Western Friend"), not in the locked sentence.
Consequence: the locked sentence changed from "your Patron subscription payment" to "your subscription payment". The accountant review of version 2 (D13) should use the new wording.
Status: Active.

**D22. 2026-12-02. The meaning of each PayPal Description value is data, not code.**
Why: only "Subscription Payment" has been seen in the editor's report, and PayPal says report columns and values can change. A table gives each value a role (income, refund, not money in). Rows that are not money in are counted but not stored, because they are not payments. An unknown value is never imported as income without a decision.
Status: Active. The seeded values are unconfirmed.

**D23. 2026-12-02. Donors are created at import and matched by email. A name match is only a suggestion.**
Why: the Categorize screen needs the donor. An email is a safe key; two people can share a name. An organization is suggested by whole-word keywords and confirmed once by the editor.
Status: Active. The organization part is replaced by D72: there are no keywords.

**D24. 2026-12-02. Version 2 of the letter is used for any payment with both a value part and a contribution part, whatever the amount.**
Why: the disclosure is required above $75 and harmless below it. One rule is simpler and stays correct if prices change (Patron PDF is $78).
Status: Active, pending accountant review (D13).

**D25. 2026-12-02. A recurring payment that matches no plan price goes to "Needs your decision".**
Why: a subscriber still paying an old price would otherwise be suggested as a contribution, which puts a wrong amount on a letter (D7). It happens once per subscriber, because confirming links the subscription. A linked subscription whose amount differs from the price on the payment date also goes to "Needs your decision".
Status: Active.

**D26. 2026-12-02. No stored rules in v1. "Apply to similar" is a bulk confirm.**
Why: a stored rule decides silently later (D7). Similar payments share a month and a suggestion reason, never only a payer, and the editor sees the list before confirming.
Status: Active.

**D27. 2026-12-02. Undo means two things: edit until the month is closed, and an "Undo" message for the last action.**
Why: a full undo history is costly and not needed by one user. Import undo also removes the donors and subscription links the import created.
Status: Active.

**D28. 2026-12-02. A refund is its own payment in its own month and reduces the original payment's contribution.**
Why: the books must show the refund when it happened, and the letter must show what the donor really gave. A closed month is never changed by a later refund. A refund of an earlier year's payment, after that letter was sent, needs a decision from the editor.
Status: Active, earlier-year case open.

**D29. 2026-12-02. A check's tax year comes from the date on the check, with an override.**
Why: a contribution by check generally counts when it is mailed, so a check dated December 30 and deposited January 4 usually belongs to the earlier year. This is general information, not tax advice.
Status: Default until confirmed with the editor and the accountant. The override is dropped by D70.

**D30. 2026-12-02. The monthly export writes real date cells, shown as m/d/yyyy.**
Why: the editor's workbook stores real Excel dates.
Status: Active.

**D31. 2026-12-02. The design canvas is a guide. The spec and the glossary win.**
Why: the canvas was drawn before several decisions and uses some older words. The Import and Categorize screens are written out in `docs/screens/`.
Status: Active.

**D32. 2026-12-02. The PayPal file is a monthly or custom statement, and the importer supports only that format.**
Why: the editor's 18 columns match PayPal's statement exactly. A statement holds only transactions that change the balance, so pending and denied payments are not in it and no Status column is needed. Its columns are fixed, so Note and Item Title are not available; "Open in PayPal" shows a payer's note. The importer accepts the file as downloaded and as saved again by Excel, and stops a row whose ID Excel turned into a number.
Status: Active. The statement's Description values are not documented by PayPal, so the seeded list stays unconfirmed.

**D33. 2026-12-02. Changes that touch several rows are saved through one `run_transaction` command.**
Why: the SQL plugin sends each statement to a pool of connections, so a BEGIN and a COMMIT sent separately can land on different connections. An import or a confirmation must be saved whole or not at all. The command (in `src-tauri/src/lib.rs`) runs a list of statements in one transaction with the same sqlx the plugin uses.
Status: Active. Reads still go through the plugin.

**D34. 2026-12-02. Database functions take a small `Sql` interface, and the decisions live in pure code.**
Why: the import plan, the suggestion rules and the queue order are pure functions in `src/lib/domain/`, tested against the examples. The functions in `src/lib/db/` only read what those need and write what they decide, and the tests run them against a real SQLite database (Node's built-in one) with the real migration files and the fake fixture.
Status: Active.

**D35. 2026-12-02. The editor's answer "a person" or "an organization" is kept on the donor, and the keywords are not asked again.**
Why: a person whose name holds a keyword ("Jo Church") would otherwise go to Needs your decision on every payment. `SPEC.md` 5.5 says the editor confirms once.
Status: **Replaced** by D72.

**D36. 2026-12-02. A payment in another currency is categorized in US dollars.**
Why: the books and the letters are in US dollars. The split lines added up to the gross amount in dollars, worked out from PayPal's conversion rows.
Status: **Replaced** by D40.

**D37. 2026-12-02. Organizations are decided per line, not per payment.**
Why: a meeting that pays a Patron subscription buys a subscription (400) and makes a contribution (420.2). Sending the whole payment to "Needs your decision" hid that. A donor marked as an organization gets 420.2 in place of 420 on every contribution line, and the reason says so. A name that only looks like an organization still waits for the editor's answer, once.
Status: **Replaced** by D72. The editor picks 420.2 with a quick choice.

**D38. 2026-12-02. "Change" on the donor line moves one payment, not the email.**
Why: the screen spec names the action but not what it does. Moving one payment is the smallest change that fixes a wrong match, and it can be changed back the same way. The payer's email stays with the donor it had, so later imports match as before. A refund of the payment moves with it, so the pair still adds up to nothing on one donor's letter. A refund imported later goes to the donor of the payment it takes back, whatever email it names. A payment that is not confirmed yet gets a new suggestion, because the donor decides where a contribution goes (D37).
Status: Active for the prototype. To confirm with the product owner: should "Change" also offer to move the email, and should a donor left with no payments be removed? Merging two donors belongs to the Donors screen.

**D40. 2026-12-02. Payments in other currencies are not supported.**
Why: the editor says everything is in US dollars, so conversion code would never run and would still have to be kept working. A payment in another currency goes to Needs your decision with the reason "Payments in other currencies are not supported yet." and cannot be confirmed, so a rare surprise cannot produce wrong numbers. Replaces D36.
Status: Active.

**D41. 2026-12-03. A check belongs to the month of its deposit, and to the tax year of the date written on it.**
Why: the editor works from the bank statement, so the month she closes holds the deposits of that statement. The tax year follows `SPEC.md` 5.3.
Status: Active for the prototype. To confirm with the editor and the accountant (open question 12).

**D42. 2026-12-03. A check date typed with no year takes the year of the deposit, or the year before when that date would be after the deposit.**
Why: typing "11/02" is faster than a full date, and a check cannot be deposited before it was written. "12/28" in a deposit of January 5, 2027 is therefore December 28, 2026. This sets the letter year, so the rule is tested.
Status: **Replaced** by D61.

**D43. 2026-12-03. A check gets one account on the Record checks screen and is confirmed when its batch is saved. The Categorize screen lists PayPal payments only.**
Why: the account starts empty and the editor chooses it on every row, so nothing is applied silently. The Categorize screen is built around PayPal details. Showing checks there needs design work that the prototype does not need.
Status: **Replaced** by D44.

**D44. 2026-12-03. A check with one account is confirmed when its batch is saved. A check marked "Split…" is saved as Needs your decision and gets its split lines on the Categorize screen, which lists checks too.**
Why: a Patron subscription paid by check needs 400 $45.00 and 420 $45.00, and checks are the larger group. With one account for the whole check, the letter would overstate the contribution. The split editor already exists on the Categorize screen, so the check is sent there. The account still starts empty on every row, so nothing is applied silently. Replaces D43.
Status: Active.

**D45. 2026-12-03. When the name on a check matches more than one donor, the editor chooses. The app never picks one.**
Why: a check has no email, so the name is all there is. Picking the older donor could put one person's check on another person's letter. The row shows each donor with a hint and offers "New donor" (example D5).
Status: Active.

**D46. 2026-12-03. A plan has a short name for the screen, beside PayPal's name.**
Why: PayPal's name ("Patron Subscription - Print") reads awkwardly in a heading or a sentence. The short name ("Patron print subscription") is seeded for each plan and the editor can change it on the Price list. It is a noun phrase with no comma, so it fits after "the": "the Patron print subscription price". Headings, answer cards, the "Plan" menu and the reasons use it, so the main screen has one name for a plan. Only "Details" shows PayPal's name, because that is what she matches against PayPal.
Status: Active.

**D47. 2026-12-03. The one-at-a-time Categorize view is a question with answers.**
Why: in the click-through the first layout was too dense, and the question was hard to find. Now a heading asks the question, radio cards give the answers in plain words with their effect on the letter, and the split editor appears only under "Something else…". Rarely used facts are under "Details". "Not right" is removed, because choosing another answer does the same. The letter sentence is left to the letter preview. The label on screen is "Needs your decision"; the code name stays `needs_decision`.
Status: Active.

**D48. 2026-12-03. A payment stores the code and the values of its suggestion, not the reason sentence.**
Why: with the sentence stored, every change of wording needed a new import, and a renamed plan left old sentences behind. Now the payment keeps the suggestion code and its values as JSON (plan IDs, amounts, dates), and one function builds the sentence when a screen shows it. A new wording or a new short name shows on every payment at once.
Status: Active.

**D49. 2026-12-03. A price is changed in place. There are no dated price rows in the app yet, and no "Copy to 2027".**
Why: the 2026 prices are fixed, and a price change in the middle of a year is rare. The Price list changes the row in use on December 31 of the year. The table can hold dated rows (`valid_from`, `valid_to`), so a price that changes on a date can be added later.
Known limit: after a price change, the app no longer knows the old price. A payment from before the change that is not confirmed yet goes to "Needs your decision". To build before the 2027 prices are entered.
Status: Replaced by D73.

**D50. 2026-12-03. After a change of a price, an account or a keyword in Settings, the app suggests again for every payment that is not confirmed.**
Why: without this, an open suggestion kept its old split and Categorize showed it under "Something else…", which was confusing. Now the open payments always match Settings. Confirmed payments, payments marked as not income, closed months and split lines the editor entered stay untouched. Refunds and checks are not suggested again. Every new suggestion still shows its reason and waits for her to confirm (D7).
Status: Active.

**D51. 2026-12-03. Letter roles are shown in Settings and cannot be changed there. The menus for the contribution accounts offer only accounts with a contribution role.**
Why: the letter role of an account is read when a letter is built. Changing the role of 420 would change every letter of the year in one click, confirmed payments included. In the same way, sending contributions to an account that is not on letters would take them off the letters with no warning. Letter roles are set up once, in the seed data.
Status: Active for v1.

**D52. 2026-12-03. One price rule for every plan: price = value + contribution. The kind of a plan only sorts the list.**
Why: in the click-through, a $15 monthly plan refused a value of $10, because the app treated a monthly donation as always all contribution. That was a hidden rule. Now price, value and contribution can all be changed on every plan, and the only limits are that no part is below zero or above the price. A new price keeps the share of each part (Patron stays half and half), and the message shows the result. A plan with no price can get one, starting with no contribution, so a letter never overstates a contribution by default. Examples: `examples.md` section I.
Status: Active.

**D53. 2026-12-03. A plan whose letter states a value needs the words "you received ..." for the letter. Without them, the change is refused.**
Why: since D52 any plan can have a value, and the letter of a plan with a value and a contribution says what the donor received. "Monthly donation ($15)" and "One year of magazine" have no such words, so a letter could end after "you received". A change that gives a plan both parts while the words are empty is refused: "Add what the subscriber receives, for the letter." The rule is visible where it applies.
Changed the same day, after the product owner saw the first version: the words are needed only where a letter uses them, that is, when the value and the contribution are both above $0.00 (today the three Patron plans). A plan with no contribution is on no letter, so it shows no field and needs no words. The first version showed the field on every plan with a value, which was 13 rows of clutter. Emptying the field while the plan states a value is refused: "The letter needs these words while the plan states a value." Example I7.
Status: Active.

**D54. 2026-12-03. Every donor with any contribution in the tax year gets one letter with the yearly total. There is no minimum.**
Why: the meeting notes say "donations of $45 or less do not receive letters". The product owner first read that as a possible minimum, then settled it: the line is about the $45 and $20 subscription payments, which have no contribution part and so get no letter. Low monthly donations still get a letter at year end. A single $25 donation gets a letter, and so do three $15 payments.
The setting "Letters go to donors whose yearly contribution total is more than" stays at $0.00, in case the organization ever wants a minimum. The comparison is strict ("more than"), so $0.00 means any contribution. Examples E6, E7, E7a and E12. To confirm with the editor on 11 December 2026: "Does every donor get a letter, even for a single $20 donation?"
Status: Active. The setting is removed by D72. The rule stays: a total of more than $0.00 gets a letter.

**D55. 2026-12-03. Record checks asks what a check was for in plain words. The screens say "deposit", never "batch".**
Why: the product owner compared the screen with the artboard. A menu of ten accounts by code makes her translate every check into bookkeeping. Now the menu offers "A contribution", "A contribution from a meeting or organization", "A subscription", "A book purchase", "Other account…" and "Split… (decide in Categorize)", and shows the account under the choice. "Other account…" opens every income account, so nothing becomes impossible to enter. The first two choices use the accounts chosen in Settings. The app still suggests nothing for a check (D44).
"Batch" is jargon, so the screens say "deposit": "New deposit", "Save checks", "1 deposit does not match the bank statement". The glossary keeps "deposit batch" for the docs and `checkBatch` for the code. Two donors with one name are asked about under the row, with nothing chosen at the start (D45). The words are the same as in Categorize: "A contribution from a meeting or organization". Examples D5 and D6.
Status: Active.

**D56. 2026-12-09. A release tag is "v" followed by a semantic version, such as `v1.0.0`. Only a tag without a pre-release part freezes migrations.**
Why: the release workflow, the tag rule on GitHub and the freeze in D19 need one pattern to match. Semantic versioning (semver.org) tells the editor and other organizations how big a change is. The tag must match `version` in `tauri.conf.json` and `src-tauri/Cargo.toml`, without the "v".
A tag with a pre-release part, such as `v0.1.0-rc.1`, is a test build. It goes through the same signed release, as a pre-release on GitHub, but it does not freeze migrations and the app never offers it as an update. So the release workflow can be tested before the first real release. The first tag of the form `vMAJOR.MINOR.PATCH` (no "-" part) freezes them: `git tag --list 'v*' | grep -E '^v[0-9]+[.][0-9]+[.][0-9]+$'` finds it.
Tags never use build metadata (a "+" part, such as `v1.0.0+build.1`). Such a tag is not a release tag, and the release workflow does not start on it.
A test build is a release build, so it uses the real database name, `friendly-ledger.db` (D20). Test builds go only on the developer's Mac, with fake data, never on the editor's. A migration can still change between two test builds, and the newer build then refuses the older database. So before opening a newer test build, quit the app and delete `friendly-ledger.db`, `friendly-ledger.db-wal` and `friendly-ledger.db-shm` in `~/Library/Application Support/org.westernfriend.friendlyledger/`. This applies only until the first release tag. After it, migrations never change.
Status: Active.

**D57. 2026-12-09. Releases are signed with the developer's personal Apple Developer account.**
Why: the developer already has a paid membership, and an organization account for Western Friend needs a D-U-N-S number and a longer approval. macOS shows the developer's name as the one who made the app, not "Western Friend". The app's identifier (`org.westernfriend.friendlyledger`) does not depend on the account, so the project can move to an organization account later by signing a new release with its certificate.
Status: Active.

**D58. 2026-12-09. The release workflow on GitHub signs and notarizes each release, after the developer approves the run.**
Why: a signed build from CI is made the same way every time, from a tagged commit that passed every check. The Developer ID certificate and the notarization key are kept as secrets of the `release` environment on GitHub, which only a run for a release tag (D56) can read, and only after the developer approves it. The developer still decides every release (D15), and a release is public only after the developer publishes the draft. This replaces signing by hand on the developer's Mac.
Status: Paused by D60 while GitHub's macOS runners are unreliable.

**D59. 2026-12-10. The app is built for Apple silicon only, and needs macOS 27 or later.**
Why: the editor's Mac runs macOS 27.0.1. macOS 26 was the last version for Intel Macs, so her Mac has Apple silicon. Building for one kind of Mac halves the download and the build time, and macOS 27 is the only version the app is tested on. This replaces the universal build (Apple silicon and Intel) planned until her Mac was known. If another organization needs an Intel Mac or an older macOS, widen the build then: add the target and test on that Mac first.
Status: Active.

**D60. 2026-12-10. For now, the developer builds, signs and notarizes releases on their own Mac.**
Why: on 10 December, GitHub's macOS runners could not be found for over 15 minutes, again and again, so the release workflow could not build the first test release. The editor needs a build to test. `scripts/release-local.sh` builds a pushed release tag in a clean worktree, runs every check, signs with the certificate in the developer's keychain, notarizes, checks the result, and uploads the `.dmg` and its SHA-256 checksum to a draft release. A local build has no build provenance from GitHub, so the checksum stands in for it. The developer runs the script; an agent never does, because it uses the certificate and the notarization key. The release workflow stays, but runs only when started by hand. This pauses D58. Go back to D58 when the macOS runners are reliable again: start the workflow by hand for a test tag, and if it works, let tags start it again.
Status: Active.

**D61. 2026-12-11. The date on a check is a full date with a year, entered in a date field with a calendar. The app does not work out the year.**
Why: at the check-in on 11 December the editor asked for a year on the check date and for a calendar. The date on the check sets the tax year (D41), so she should see the year she enters. The field is the same kind as "Deposit date". Replaces D42.
Status: Active.

**D62. 2026-12-11. The checks from January to November 2026 are typed into Record checks, one deposit at a time, with each deposit's real date. No importer and no new screen for now.**
Why: keep it simple until real use shows what more is needed. Record checks already takes a deposit of any date, so nothing new has to be built before the January letters. An importer would first need a fake-data sample of her bank workbook (open question 9). Typing months of checks makes double entry likely, so the screen points out a check with the same number and donor as one already saved (example D7). She starts the catch-up in the first real release (v1.0.0), not in a test build: until that release a later build can change a migration, and the database of a test build then has to be deleted (D56). This answers open question 11 with option (b). Look at it again after she has entered a few deposits by hand: if typing takes too long, the importer is the next step.
Status: Active.

**D63. 2026-12-11. "Deposit on bank statement" is optional. A deposit can be saved with no bank statement amount, and is then not compared.**
Why: at the check-in on 11 December the editor and the developer did not see that the field was required. For the January to November catch-up (D62) she often will not have the statement at hand. The deposit itself stays, because its date sets the month (D41). When she types the amount, the app compares it with the checks as before. A deposit with no amount is never counted as "does not match" on Home. This changes the answer to open question 21. Note: another branch (`claude/backup-before-migrations-9bb4a3`) also uses D61, so the numbers from D61 on may be renumbered when the branches are merged.
Status: Active.

**D68. 2026-12-11. On a letter, a refund counts in the tax year of the payment it takes back.**
Why: D28 says a refund reduces the original payment's contribution, and C4 sends a refund of a year whose letter was sent to "Needs your decision", so a refund in January of a December payment changes the December year's letter while it is not sent. The "effect on the letter" on the Categorize screen still counts a refund in its own year. The two differ only for such a January refund. A refund of a payment that has both a value and a contribution is taken off that payment before the version is chosen (E15). Example E13.
Status: Active.

**D69. 2026-12-11. Every donor with a contribution gets a letter.**
Organizations are included: Quaker meetings and matching organizations get a letter like anyone else. The app has no special handling for them. The editor decides whether to print or send each letter. Why: simplicity. Answers open question 5. Examples E16 and E17.
Status: Active. Since D72 there is no matching-organization role: 420.33 counts as an ordinary contribution.

**D71. 2026-12-11. No first-time setup import. The editor categorizes the earlier 2026 months in the app, one PayPal statement at a time.**
Why: her coded sheets are typed by hand and their shape varies, so an importer would have to guess at many layouts. The suggestions and "Apply to similar" make each month quick, and it keeps the app small. Look at it again only if the catch-up turns out too slow. Replaces the first-time setup import in `SPEC.md` 5.4 and build step 7. Closes issue #22 as not planned. (Other unmerged branches use D61 to D70, so this number may change at merge.)
Status: Active.

**D70. 2026-12-11. The app is for Western Friend only, and features nobody asked for are not built.**
The spec was checked against the 2 December and 11 December meetings. These were never asked for, so they are out of v1: correction letters for a letter already sent, a letter wording editor, a signature image, a list of payments under the letter total, a settings file export and import, a column mapping step on import, a tax-year override on checks, and group-rate matching. A file with a missing column is refused and the columns are named, as built.
Why: in the 2 December meeting the app was described as "purpose fit", for Western Friend, not general purpose. Open source is for transparency, not reuse. Each extra feature is code a small team must keep working (see the simplicity rule in `AGENTS.md`).
Status: Active.

**D64. 2026-12-11. The app applies the migrations itself, after copying the database to `backups/`.**
Why: D10 asks for a copy before every migration. `tauri-plugin-sql` 2.7 applies the migrations given to `add_migrations` inside its `load` command, the first `Database.load` from the web side (only databases listed under `preload` are migrated at plugin setup, and the app lists none). There is no step between opening the file and migrating it, so the copy could not be made in time. The plugin is no longer given the migrations. `Database.load` only opens the file, and the `migrate_database` command in `src-tauri/src/migrate.rs` then reads `_sqlx_migrations`. If a migration is pending and the database already has migrations applied, it copies the database to `backups/` next to the file, named with the local date and time and the old schema version (`friendly-ledger-2026-12-11-143005-schema-3.db`). Then it applies the migrations with the same sqlx migrator, so the table and the checksums of existing databases stay valid. If the copy fails, no migration runs, and the app shows a plain message in place of the screen (`docs/screens/database-problem.md`).
The copy uses SQLite's `VACUUM INTO`, not a file copy, because the database runs in WAL mode: recent changes may still be in the `-wal` file, and `VACUUM INTO` writes one consistent file that includes them. A new database is not copied, as it holds nothing yet. An earlier copy is never overwritten. When `backups/` already holds a copy at the same schema version, no new copy is made: a failing migration stays pending, and a copy on every start would fill the disk. Restore (#21) must revisit this rule, because a restored database could reach an old schema version again with newer records. The rest of D10 (folders chosen in Settings, copies on an external drive and in iCloud Drive, copies after imports, restore) is issue #21.
Status: Active.

**D65. 2026-12-11. The monthly PayPal sheet has one row per split line of each confirmed PayPal payment. An account with no category text gets its code and name.**
Why: this is the layout of the editor's own sheet (`SPEC.md` 4.2): the fee on the first line, ":: split ::" lines with fee 0, real date cells. The category text comes from the coded-sheet mapping, read from account to text. When two texts map to one account, the first in alphabetical order is used. Only four accounts have a text, so another account is written as "420.31 · Special Giving- Major Gifts", which the bookkeeper can read, and nothing is guessed. Payments marked as not income have no split lines and are left out, and the Close month screen says how many. A refund is written like a payment, with the donor's name and negative amounts. The rows are built in `src/lib/domain/coded-sheet.ts` from plain data, so the wider export in issue #15 can add rows of its own.
Status: Active. To confirm with the editor: how she writes refunds ("from / (TO)"), whether the bookkeeper needs payments marked as not income, and the text for accounts that have none.

**D66. 2026-12-11. A month cannot be closed while a payment is still to categorize.**
Why: issue #20 asks for this one rule, and the product owner chose to keep closing simple. The sheet is made of categorized payments, so a payment still to categorize would be missing from it. Deposits are not checked: Home shows a deposit that does not match the bank statement, and the editor fixes it before she closes. A month with no payments cannot be closed, because a closed month refuses imports.
Status: Active.

**D67. 2026-12-11. The app writes the .xlsx file's XML itself, packs it with fflate, and saves it through one Rust command that shows the save dialog.**
Why: spreadsheet libraries take money as JavaScript numbers, which means dividing cents by 100 and getting floating-point values. Writing the sheet's XML lets the app turn integer cents into the cell's text ("-2.28") with string steps, and write dates as real date cells with an explicit `m/d/yyyy` format (D30), not Excel's format 14, which follows the Mac's region. The file has one sheet, so the XML is short (`src/lib/domain/xlsx.ts`). fflate (MIT, no dependencies, one maintainer since 2020) only packs the parts into a zip file. It works offline and in the app window. The larger libraries were rejected: exceljs pulls in packages with known security problems, and SheetJS is no longer published to npm. The test unzips the file and reads it back cell by cell. Once, by hand, openpyxl read the same file with the right dates and formats.
Saving: the Rust command `save_export` shows the Mac's save dialog (`tauri-plugin-dialog`, used from Rust only) and writes the bytes where the editor chose. The web side never names a path and gets no file or dialog permission. The letters' PDFs can use the same command.
Status: Active.

**D72. 2026-12-11. Built features nobody asked for are removed.**
Removed: the organization keywords and the question "Is this an organization?", the donor type and the automatic switch to 420.2, the letter role for matching organizations, the letter threshold setting, the stored group rates, the "One year of magazine" plan, and the database columns no feature uses (`donors.letter_method`, `donors.type`, `donors.type_confirmed`, `payments.tax_year_overridden`, `letters.corrects_letter_id` and the `corrected` letter status). A contribution from a Quaker meeting is coded with the quick choice "A contribution from a meeting or organization" (420.2). 420.33 counts as a contribution like 420. A donor gets a letter when the yearly contribution total is more than $0.00, with no setting.
Why: none of these came from the editor (issue #36, D70). Each one is code to keep working, and the organization question sent payments to "Needs your decision" for a guess about the payer's name. The product owner decided each item on 11 December 2026.
Status: Active.

**D73. 2026-12-11. The price list keeps its history: a price change adds a dated row and never overwrites an older one.**
The Price list has one date field, "Changes start on", set to today. It may be in the past, because the editor changes the prices on the website first and enters them here later. The table shows each plan's price on that date and since when it applies. A change applies from that date until the plan's next change. The row in use ends the day before, and a new row starts on the date. When the date is the start of the row in use, that row is corrected in place: the editor may correct a price that payments already used, because her judgment decides. When the date is in the past, the message adds that confirmed payments keep their amounts, so she can check them in Categorize. Rows are never deleted. Suggestions use the row in use on the payment's date, as before.
Why: issue #34. The records go to an accountant and an auditor, so the price that applied to a past payment must be a stored fact. D49 changed "the row in use on December 31 of the year" in place. The seeded 2026 rows have no end date, so entering the 2027 price would have overwritten the 2026 price. Option 1 of the issue (dated rows) was chosen over a link or a copy of the price on each payment: confirmed payments already store their own split, and dated rows are the least code. D49's known limit is gone: a payment from before a change still finds the old price.
Not built, on the product owner's answers of 11 December 2026: accepting an older price for a PayPal renewal that is still billed at it (such a payment goes to "Needs your decision"), and showing the price that applied on Categorize. Also not built, as nothing asked for them: a list of a plan's older rows, and counting the confirmed payments a correction touches.
Status: Active.
