import type { Account, Side } from "./accounts.js";
import { type Money, add } from "./money.js";
import { type Workspace, postedEntries } from "./journal.js";

export interface Balance { amount: Money; side: Side }

export interface LedgerLine {
  date: string; entryId: string; entryNumber: number; narration: string;
  debit: Money; credit: Money; balance: Balance;
  /** Book convention (p.74): debit side reads «إلى حـ/ X», credit side «من حـ/ Y»; several accounts → «مذكورين». */
  counterpart: string;
}

export interface LedgerAccount {
  account: Account;
  opening: Balance;
  lines: LedgerLine[];
  periodDebit: Money;
  periodCredit: Money;
  closing: Balance;
  /** T-account balancing: both sides total the same; the carried-down figure sits on the lighter side. */
  tAccount: { debitTotal: Money; creditTotal: Money; carriedDown: Balance };
}

function counterpartLabel(ws: Workspace, lines: readonly { accountCode: string; side: Side }[], side: Side): string {
  const names = [...new Set(lines.filter((x) => x.side !== side).map((x) => ws.accounts.find((a) => a.code === x.accountCode)?.nameAr ?? x.accountCode))];
  const prefix = side === "debit" ? "إلى" : "من";
  return names.length === 1 ? `${prefix} حـ/ ${names[0]}` : `${prefix} مذكورين`;
}

function toBalance(net: Money, normal: Side): Balance {
  if (net > 0) return { amount: net, side: "debit" };
  if (net < 0) return { amount: -net, side: "credit" };
  return { amount: 0, side: normal };
}

/** Ledger for one account, derived ONLY from posted entries. `from`/`to` are inclusive ISO dates. */
export function ledgerFor(ws: Workspace, code: string, from?: string, to?: string): LedgerAccount | null {
  const account = ws.accounts.find((x) => x.code === code);
  if (!account) return null;
  let openingNet = 0;
  const raw: Omit<LedgerLine, "balance">[] = [];
  const sorted = [...postedEntries(ws)].sort((x, y) => x.date.localeCompare(y.date) || (x.number ?? 0) - (y.number ?? 0));
  for (const e of sorted) {
    for (const l of e.lines.filter((l) => l.accountCode === code)) {
      const signed = l.side === "debit" ? l.amount : -l.amount;
      if (from && e.date < from) openingNet = add(openingNet, signed);
      else if (!to || e.date <= to)
        raw.push({ date: e.date, entryId: e.id, entryNumber: e.number ?? 0, narration: e.narration, counterpart: counterpartLabel(ws, e.lines, l.side),
          debit: l.side === "debit" ? l.amount : 0, credit: l.side === "credit" ? l.amount : 0 });
    }
  }
  let run = openingNet, pd = 0, pc = 0;
  const lines: LedgerLine[] = raw.map((r) => {
    run = add(run, r.debit - r.credit); pd = add(pd, r.debit); pc = add(pc, r.credit);
    return { ...r, balance: toBalance(run, account.normal) };
  });
  const opening = toBalance(openingNet, account.normal);
  const closing = toBalance(run, account.normal);
  const d = (opening.side === "debit" ? opening.amount : 0) + pd;
  const c = (opening.side === "credit" ? opening.amount : 0) + pc;
  const diff = d - c;
  const carriedDown: Balance = diff > 0 ? { amount: diff, side: "credit" } : { amount: -diff, side: "debit" };
  return { account, opening, lines, periodDebit: pd, periodCredit: pc, closing,
    tAccount: { debitTotal: Math.max(d, c), creditTotal: Math.max(d, c), carriedDown } };
}

export interface TrialRow { code: string; nameAr: string; debit: Money; credit: Money }
export interface TrialBalance {
  rows: TrialRow[]; totalDebit: Money; totalCredit: Money; difference: Money; balanced: boolean;
}

/** Trial balance as of `to` (inclusive). Each balance appears on exactly one side. */
export function trialBalance(ws: Workspace, to?: string, includeZero = false): TrialBalance {
  const rows: TrialRow[] = [];
  for (const acc of ws.accounts) {
    const led = ledgerFor(ws, acc.code, undefined, to);
    if (!led) continue;
    const { closing } = led;
    if (closing.amount === 0 && !includeZero) continue;
    rows.push({ code: acc.code, nameAr: acc.nameAr,
      debit: closing.side === "debit" ? closing.amount : 0,
      credit: closing.side === "credit" ? closing.amount : 0 });
  }
  const totalDebit = rows.reduce((s, r) => add(s, r.debit), 0);
  const totalCredit = rows.reduce((s, r) => add(s, r.credit), 0);
  return { rows, totalDebit, totalCredit, difference: totalDebit - totalCredit, balanced: totalDebit === totalCredit };
}

/** Invariants 6–7: journal gross totals == sum of ledger gross totals, and the trial balance is balanced. */
export function reconcile(ws: Workspace, to?: string): { journalDebit: Money; journalCredit: Money; ledgerDebit: Money; ledgerCredit: Money; ok: boolean } {
  let jd = 0, jc = 0, ld = 0, lc = 0;
  for (const e of postedEntries(ws).filter((e) => !to || e.date <= to))
    for (const l of e.lines) l.side === "debit" ? (jd = add(jd, l.amount)) : (jc = add(jc, l.amount));
  for (const acc of ws.accounts) {
    const led = ledgerFor(ws, acc.code, undefined, to);
    if (led) { ld = add(ld, led.periodDebit); lc = add(lc, led.periodCredit); }
  }
  return { journalDebit: jd, journalCredit: jc, ledgerDebit: ld, ledgerCredit: lc,
    ok: jd === jc && ld === jd && lc === jc && trialBalance(ws, to, true).balanced };
}

export interface FullTrialRow { code: string; nameAr: string; totalDebit: Money; totalCredit: Money; balDebit: Money; balCredit: Money }
export interface FullTrialBalance {
  rows: FullTrialRow[]; sumTotalDebit: Money; sumTotalCredit: Money; sumBalDebit: Money; sumBalCredit: Money; balanced: boolean;
}

/** Textbook p.85 «ميزان المراجعة بالمجاميع والأرصدة»: movement totals AND balances, both derived from the ledger. */
export function trialBalanceFull(ws: Workspace, to?: string, includeZero = false): FullTrialBalance {
  const rows: FullTrialRow[] = [];
  for (const acc of ws.accounts) {
    const led = ledgerFor(ws, acc.code, undefined, to);
    if (!led || (led.periodDebit === 0 && led.periodCredit === 0 && !includeZero)) continue;
    rows.push({ code: acc.code, nameAr: acc.nameAr, totalDebit: led.periodDebit, totalCredit: led.periodCredit,
      balDebit: led.closing.side === "debit" ? led.closing.amount : 0, balCredit: led.closing.side === "credit" ? led.closing.amount : 0 });
  }
  const t = (f: (r: FullTrialRow) => Money): Money => rows.reduce((x, r) => add(x, f(r)), 0);
  const a = t((r) => r.totalDebit), b = t((r) => r.totalCredit), c = t((r) => r.balDebit), d = t((r) => r.balCredit);
  return { rows, sumTotalDebit: a, sumTotalCredit: b, sumBalDebit: c, sumBalCredit: d, balanced: a === b && c === d };
}
