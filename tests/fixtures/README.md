# fixtures

Fake data only. This repository is public: never put a real PayPal export, bank sheet, donor list or letter here. Use made-up names, `example.com` emails and made-up IDs.

- `paypal-current.csv`: the editor's current report format (`docs/SPEC.md` section 4.1). 40 rows, then 46 rows of only commas, as in the real file.
- `paypal-with-status.csv`: the same rows with the optional Status, Note and Item Title columns, plus one Pending and one Denied row.

The Description values other than "Subscription Payment" are PayPal's usual ones. They are assumed until the editor confirms the values in her own report.

What the rows cover:

| Rows                             | Case                                                                                                          |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| 1, 2, 7 to 9, 12, 22, 23, 25, 26 | Subscription payments at 2026 prices, not linked yet (Patron, Basic, Low-income, International)               |
| 3, 14, 34                        | One $15 monthly plan, three payments with the same subscription ID. Row 3 has a gross with no decimals (`15`) |
| 24                               | A second $15 monthly plan, another payer                                                                      |
| 21                               | A subscription payment of $50.00, which matches no price                                                      |
| 4, 11, 28                        | One-time payments from people                                                                                 |
| 5, 27                            | One-time payments at a subscription price ($90.00, $45.00)                                                    |
| 6, 36                            | Payers whose names look like organizations                                                                    |
| 13, 38                           | Other income types (Website Payment, Mobile Payment)                                                          |
| 15, 32                           | A refund of row 4, and a chargeback of row 7                                                                  |
| 16, 17                           | A payment in EUR and its currency conversion                                                                  |
| 18, 19                           | Description values the app does not know, one positive and one negative                                       |
| 20                               | A row with no Transaction ID                                                                                  |
| 29                               | An amount with a thousands separator (`"1,250.00"`)                                                           |
| 30, 31                           | A known payer with a second email, and an email with different capitals                                       |
| 10, 33, 35, 37                   | Rows that are not money in: withdrawals, a hold and its reversal                                              |
| 39, 40                           | December 31 at 23:30 (tax year 2026) and January 1 at 0:15 (tax year 2027)                                    |
