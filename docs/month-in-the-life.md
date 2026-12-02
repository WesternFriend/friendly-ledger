# A month in the life

Status: draft. Written from the design meetings, for the editor to correct on December 11. Lines marked **(guess)** are not confirmed.

This page describes who uses Friendly Ledger and what a normal month looks like, today and with the app. It is background for anyone building or reviewing a screen.

## The people

**The editor.** The editor and executive director of Western Friend. She is the only user of the app. She is not an accountant. She categorizes the income, sends the monthly sheets to the bookkeeper, and signs the year-end letters. She uses a Mac. She works on this a few times a month, more in December and January, and should not have to remember details between sessions.

**The bookkeeper.** Receives the editor's monthly workbook and the coded PayPal sheet, and keeps the books. The bookkeeper does not use the app. The app's monthly export must look like the sheet the bookkeeper already gets.

**The accountant.** Reviews the wording of the year-end letters before first use. Does not use the app.

**Donors and subscribers.** Readers who pay by PayPal or by check. The readership skews older, and checks are slightly more common than PayPal payments. They receive one letter in January if they made a contribution.

## The month today

1. After the month ends, the editor downloads the month's PayPal statement as a CSV file. **(guess)** She opens it in Excel and saves it again.
2. She reads every payment and types it into the PayPal sheet of her workbook: date, payer, category, class, amount and fee. A Patron subscription becomes two lines, the second one starting with ":: split ::".
3. When the bank statement arrives, she enters the bank's debits and credits into another sheet of the same workbook, including each check deposit. Her bank cannot export a CSV file. **(guess)** She enters each check on its own row.
4. She sends the workbook to the bookkeeper. **(guess)** By email, once a month.
5. In January, she writes the year-end letters from these records and her address database, and mails them by January 31. **(guess)** She builds the list of donors and totals by hand.

What goes wrong today: to ask on Friday. **(guess)** Typing mistakes in dates and amounts (the sample sheet has a year of 1962), the same decision made twice (once for the books, once for the letters), and one letter text for everyone, although Patron subscribers received something in return.

## The month with the app

1. **Download** the month's PayPal statement and keep the file as downloaded, without saving it from Excel.
2. **Import** it. The app shows what is new, what was already imported, and what is not money in. Nothing is saved until she chooses "Import".
3. **Categorize payments.** Most have a suggestion with a reason. She confirms them, several at a time when they are alike, and decides the unclear ones. The first payment of each subscription is linked to its plan once.
4. **Record checks** when the bank statement arrives: one deposit batch per deposit, compared with the total on the statement.
5. **Close the month and export** the coded PayPal sheet, in the layout the bookkeeper knows. **(guess)** She pastes or attaches it to the workbook she sends.
6. **Home** shows the next step and whether the backup is up to date.

In January: the app lists who gets a letter and the totals, she checks the list, exports the letters as PDFs, prints and mails them, and marks them as sent.

## What the editor should never have to do

- Decide the same thing twice.
- Trust a number she cannot trace: every suggestion shows its reason, and every letter total comes from payments she confirmed.
- Worry that an import or a wrong click cannot be taken back.

## Questions for Friday

The full list is in `SPEC.md` section 11. The ones that change this page:

- How do 2026's checks get into the app before the January letters?
- Does she download a monthly or a custom statement, and does she open it in Excel first?
- Which Description values appear in a year of her statements?
- How does she send the sheets to the bookkeeper, and what does the bookkeeper do with them?
- What goes wrong today, in her own words?
- How does she address the envelopes?
