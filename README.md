# Mizan — الميزان (accounting engine core)

Deterministic, offline, rule-based Arabic accounting engine. No AI, no network, no backend.
**Status: domain core + tests only. The React UI is NOT built yet** (see Known limitations).

## Run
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

## Known limitations (not implemented)
React/Vite UI (all 12 sections), IndexedDB storage + migrations, JSON backup/import, PDF/CSV export,
calculator UI, Help Center, Playwright E2E, hierarchical chart UI, invoice forms (discounts/returns/tax
are domain functions only; the text parser reports them as unsupported), loans, depreciation,
period-end closing, financial statements, Arabic number words, journal "من مذكورين" rendering,
duplicate-entry action, CSP/Vercel config. See `VERIFICATION.md`.
