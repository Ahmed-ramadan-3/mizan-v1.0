# Mizan — الميزان (accounting engine core)

Deterministic, offline, rule-based Arabic accounting engine. No AI, no network, no backend.
Domain core (27 tests) + a dependency-free static web UI (TypeScript → plain JS, RTL Arabic). The UI was type-checked but could NOT be run in a browser in the build sandbox — see VERIFICATION.md.

## Run
```bash
npm install && npm run build:web   # compiles the UI into public/ (already compiled in this zip)
cd public && python3 -m http.server 8080   # then open http://localhost:8080
```
Deploy: any static host; Vercel uses vercel.json (output dir `public`).

Core checks:
```bash
npm install        # typescript + @types/node
npm run typecheck  # strict TypeScript
npm test           # compiles, then runs node:test (27 tests)
```

## Layout
- `src/domain/money.ts` integer piastres, explicit half-up rounding
- `src/domain/dates.ts` ISO date validation
- `src/domain/accounts.ts` editable starter chart (educational, Egyptian context)
- `src/domain/journal.ts` validation, drafts, idempotent posting, reversal
- `src/domain/ledger.ts` ledger, T-account balancing, trial balance, reconciliation
- `src/domain/discounts.ts` trade vs cash discount
- `src/domain/parser/` Arabic normalization, dictionaries/rules (`rules.ts`), parser (`parse.ts`)
- `mizan.config.ts` product name in one place

## UI sections
Overview, Transaction analyzer (review → edit → draft/post), Journal (search, filter, reverse, CSV, print),
Ledger (T-account, running balance), Trial balance, Chart of accounts, Financial statements, Calculator,
Backup/Import (validated, auto-downloads current data first), Help. Data: IndexedDB, local only.

## Known limitations (not implemented)
React/Vite (replaced by plain TS), true PDF files (print → "Save as PDF" instead), invoice forms for
sales/purchases with discounts/returns/tax in the analyzer (calculator + domain functions only),
loans, depreciation, period-end closing entries, Arabic number words, Playwright E2E, Vercel deploy,
hierarchical chart tree, a full memory/arithmetic calculator, accessibility audit, real-browser testing.
