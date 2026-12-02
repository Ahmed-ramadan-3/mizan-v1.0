# Supported rules (rule-based interpretation — not AI, not advice)

Journal convention: Dr = منه (مدين), Cr = له (دائن). Money in integer piastres; rounding = half-up, only in `applyRate`.

| Rule | Debit | Credit |
|---|---|---|
| Capital (cash / bank) | Cash 1101 / Bank 1102 | Capital 3101 |
| Cash deposited to bank | Bank 1102 | Cash 1101 |
| Cash withdrawn from bank | Cash 1101 | Bank 1102 |
| Purchase (periodic) | Purchases 5101 | Cash / Bank / Suppliers 2101 |
| Purchase (perpetual) | Inventory 1301 | same |
| Sale (periodic) | Cash / Bank / Customers 1201 | Sales 4101 |
| Sale (perpetual) | needs cost of goods sold → asks user | |
| Customer collection | Cash / Bank | Customers 1201 |
| Supplier payment | Suppliers 2101 | Cash / Bank |
| Rent 5201, salaries 5202, utilities 5203 | expense | Cash / Bank / Accrued 2103 |

**Cheques are never treated as cash.** Receipt: user must choose Bank (deposited) or Cheques under collection 1103.
Payment: Bank (drawn on company account) or Notes payable 2102 (post-dated).

Ambiguity policy: missing date/amount/method, more than one number, >2 decimals, invalid date, multiple matching
rules, unknown year → clarification or candidate list; never a silent guess. Unsupported (discount, returns, tax,
loans, depreciation) → explanation + manual entry.

Invariants enforced and tested: ≥2 lines; positive integer amounts; active existing accounts; valid date;
Dr = Cr; no double posting; reversal traceable; drafts inert; posted entries not editable/deletable;
journal ⇔ ledger ⇔ trial balance reconcile.
Not yet covered: policy-driven cash-discount treatment, tax, loans, depreciation, closing entries.
