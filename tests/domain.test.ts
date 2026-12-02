import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STARTER_CHART, applyRate, formatMoney, isValidIsoDate, ledgerFor, makeIsoDate, newWorkspace,
  parseMoney, parseRateBp, postEntry, reconcile, reverseEntry, saveDraft, deleteDraft, tradeDiscount,
  cashDiscount, trialBalance, validateChart, validateEntry, canDeleteAccount, type Workspace, type JournalLine,
} from "../src/domain/index.js";

const L = (accountCode: string, side: "debit" | "credit", amount: number): JournalLine => ({ accountCode, side, amount });

function post(ws: Workspace, id: string, date: string, lines: JournalLine[]): Workspace {
  const d = saveDraft(ws, { id, date, narration: id, lines });
  assert.ok(d.ok);
  const p = postEntry(d.value, id);
  assert.ok(p.ok, p.ok ? "" : p.errors.join(","));
  return p.value;
}

test("money: exact parsing, formatting, no silent rounding", () => {
  assert.equal(parseMoney("1,000,000"), 100000000);
  assert.equal(parseMoney("0.10"), 10);
  assert.equal(parseMoney("19.9"), 1990);
  assert.equal(parseMoney("1.005"), null);
  assert.equal(parseMoney("abc"), null);
  assert.equal(formatMoney(100000050), "1,000,000.50");
  assert.equal(formatMoney(-5), "-0.05");
  assert.equal(0.1 + 0.2 !== 0.3, true); // sanity: why floats are avoided
  assert.equal(parseMoney("0.10")! + parseMoney("0.20")!, 30);
});

test("money: rate rounding is explicit half-up", () => {
  assert.equal(parseRateBp("2.5"), 250);
  assert.equal(parseRateBp("101"), null);
  assert.equal(applyRate(1005, 1000), 101); // 10.05 × 10% = 1.005 → 1.01 (half up)
  assert.equal(applyRate(1004, 1000), 100);
});

test("dates: validity incl. leap years", () => {
  assert.equal(makeIsoDate(2024, 2, 29), "2024-02-29");
  assert.equal(makeIsoDate(2026, 2, 29), null);
  assert.equal(makeIsoDate(2026, 13, 1), null);
  assert.ok(isValidIsoDate("2026-01-01"));
  assert.ok(!isValidIsoDate("2026-1-1"));
});

test("chart: validation, delete protection", () => {
  assert.deepEqual(validateChart(STARTER_CHART), []);
  assert.ok(validateChart([...STARTER_CHART, STARTER_CHART[0]!]).length > 0);
  assert.equal(canDeleteAccount("1101", new Set(["1101"])), false);
  assert.equal(canDeleteAccount("1101", new Set()), true);
});

test("journal: unbalanced / invalid entries cannot be posted", () => {
  const ws = newWorkspace(STARTER_CHART);
  const bad = saveDraft(ws, { id: "a", date: "2026-01-01", narration: "x", lines: [L("1101", "debit", 100), L("3101", "credit", 90)] });
  assert.ok(bad.ok);
  const r = postEntry(bad.value, "a");
  assert.ok(!r.ok);
  assert.ok(validateEntry({ date: "2026-02-30", lines: [] }, ws.accounts).length >= 2);
  assert.ok(validateEntry({ date: "2026-01-01", lines: [L("9999", "debit", 1), L("1101", "credit", 1)] }, ws.accounts).length > 0);
  assert.ok(validateEntry({ date: "2026-01-01", lines: [L("1101", "debit", 0), L("3101", "credit", 0)] }, ws.accounts).length > 0);
  assert.ok(validateEntry({ date: "2026-01-01", lines: [L("1101", "debit", 5), L("3101", "debit", 5)] }, ws.accounts).length > 0);
});

test("journal: inactive account rejected", () => {
  const chart = STARTER_CHART.map((a) => (a.code === "1101" ? { ...a, active: false } : a));
  const ws = newWorkspace(chart);
  assert.ok(validateEntry({ date: "2026-01-01", lines: [L("1101", "debit", 1), L("3101", "credit", 1)] }, ws.accounts).length > 0);
});

test("journal: posting is idempotent, numbers sequential, drafts inert", () => {
  let ws = newWorkspace(STARTER_CHART);
  const d = saveDraft(ws, { id: "e1", date: "2026-01-01", narration: "n", lines: [L("1102", "debit", 500), L("3101", "credit", 500)] });
  assert.ok(d.ok); ws = d.value;
  assert.equal(trialBalance(ws).rows.length, 0); // draft does not affect reports
  const p1 = postEntry(ws, "e1"); assert.ok(p1.ok);
  const p2 = postEntry(p1.value, "e1"); assert.ok(p2.ok); // repeated click
  assert.equal(p2.value.entries.length, 1);
  assert.equal(p2.value.entries[0]!.number, 1);
  assert.equal(p2.value.nextNumber, 2);
  ws = post(p2.value, "e2", "2026-01-02", [L("1101", "debit", 1), L("1102", "credit", 1)]);
  assert.equal(ws.entries[1]!.number, 2);
});

test("journal: posted entries cannot be edited or deleted; drafts can", () => {
  let ws = post(newWorkspace(STARTER_CHART), "e1", "2026-01-01", [L("1101", "debit", 5), L("3101", "credit", 5)]);
  assert.ok(!saveDraft(ws, { id: "e1", date: "2026-01-01", narration: "x", lines: [] }).ok);
  assert.ok(!deleteDraft(ws, "e1").ok);
  const d = saveDraft(ws, { id: "d1", date: "2026-01-01", narration: "x", lines: [] }); assert.ok(d.ok);
  const del = deleteDraft(d.value, "d1"); assert.ok(del.ok); ws = del.value;
  assert.equal(ws.entries.length, 1);
});

test("journal: reversal is traceable and nets to zero", () => {
  let ws = post(newWorkspace(STARTER_CHART), "e1", "2026-01-01", [L("1101", "debit", 700), L("3101", "credit", 700)]);
  const r = reverseEntry(ws, "e1", "2026-01-05", "r1"); assert.ok(r.ok); ws = r.value;
  assert.equal(ws.entries[0]!.reversedBy, "r1");
  assert.equal(ws.entries[1]!.reversalOf, "e1");
  assert.equal(trialBalance(ws).rows.length, 0);
  assert.ok(!reverseEntry(ws, "e1", "2026-01-06", "r2").ok); // already reversed
  assert.ok(!reverseEntry(ws, "r1", "2026-01-06", "r3").ok); // reversal of reversal
  assert.ok(reconcile(ws).ok);
});

test("ledger: running balance, credit-normal account, T-account totals reconcile", () => {
  let ws = newWorkspace(STARTER_CHART);
  ws = post(ws, "e1", "2026-01-01", [L("1102", "debit", 1000), L("3101", "credit", 1000)]);
  ws = post(ws, "e2", "2026-01-03", [L("5201", "debit", 300), L("1102", "credit", 300)]);
  const bank = ledgerFor(ws, "1102")!;
  assert.deepEqual(bank.closing, { amount: 700, side: "debit" });
  assert.equal(bank.lines[1]!.balance.amount, 700);
  assert.equal(bank.tAccount.debitTotal, 1000);
  assert.deepEqual(bank.tAccount.carriedDown, { amount: 700, side: "credit" }); // carried down on lighter side
  const cap = ledgerFor(ws, "3101")!;
  assert.deepEqual(cap.closing, { amount: 1000, side: "credit" });
  assert.equal(ledgerFor(ws, "nope"), null);
});

test("ledger: opening balance from earlier period; zero balance keeps normal side", () => {
  let ws = newWorkspace(STARTER_CHART);
  ws = post(ws, "e1", "2026-01-01", [L("1101", "debit", 400), L("3101", "credit", 400)]);
  ws = post(ws, "e2", "2026-02-01", [L("1101", "debit", 100), L("3101", "credit", 100)]);
  const feb = ledgerFor(ws, "1101", "2026-02-01", "2026-02-28")!;
  assert.deepEqual(feb.opening, { amount: 400, side: "debit" });
  assert.deepEqual(feb.closing, { amount: 500, side: "debit" });
  assert.equal(feb.lines.length, 1);
  assert.deepEqual(ledgerFor(ws, "4101")!.closing, { amount: 0, side: "credit" });
});

test("ledger: overdrawn debit-normal account shows balance on credit side", () => {
  const ws = post(newWorkspace(STARTER_CHART), "e1", "2026-01-01", [L("5201", "debit", 10), L("1101", "credit", 10)]);
  assert.deepEqual(ledgerFor(ws, "1101")!.closing, { amount: 10, side: "credit" });
});

test("trial balance: one side per account, totals reconcile with journal and ledger", () => {
  let ws = newWorkspace(STARTER_CHART);
  ws = post(ws, "e1", "2026-01-01", [L("1102", "debit", 1000), L("3101", "credit", 1000)]);
  ws = post(ws, "e2", "2026-01-02", [L("5101", "debit", 400), L("2101", "credit", 150), L("1101", "credit", 250)]); // compound
  const tb = trialBalance(ws);
  assert.ok(tb.balanced);
  assert.equal(tb.totalDebit, 1400);
  assert.ok(tb.rows.every((r) => r.debit === 0 || r.credit === 0));
  assert.equal(tb.rows.length, 5);
  assert.ok(trialBalance(ws, undefined, true).rows.length > 5);
  assert.ok(trialBalance(ws, "2026-01-01").totalDebit === 1000); // as-of date
  assert.ok(reconcile(ws).ok);
});

test("discounts: trade vs cash (cash only when eligible)", () => {
  assert.deepEqual(tradeDiscount(100000, 1000), { gross: 100000, discount: 10000, net: 90000 });
  assert.equal(cashDiscount(90000, 200, false).discount, 0);
  assert.deepEqual(cashDiscount(90000, 200, true), { gross: 90000, discount: 1800, net: 88200 });
});
