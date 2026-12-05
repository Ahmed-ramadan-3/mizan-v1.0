import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STARTER_CHART, newWorkspace, saveDraft, postEntry, trialBalance, trialBalanceFull, ledgerFor, reconcile, bulkRemove,
  initialState, createOperation, updateOperation, closeOperation, deleteOperation, sortOperations, setStatus, migrateToV2, validateAppState,
  exportOperation, importOperation, exportApp, getActive, removeByIds, renameDefaults, evalExpr, vatTool, discountTool, markupMarginTool,
  priceFromCostTool, simpleInterestTool, compoundInterestTool, percentChangeTool, ratioTool, differenceTool, BOOK_RULES, BOOK_FILE,
  validateCustomRule, detectConflicts, searchRules, importCustomRules, exportCustomRules, explainEntry, parseTransaction, proposalToDraft,
  type Workspace, type JournalLine, type AppState, type CustomRule,
} from "../src/domain/index.js";

const L = (accountCode: string, side: "debit" | "credit", amount: number): JournalLine => ({ accountCode, side, amount });
const NOW = "2026-12-04T10:00:00.000Z";
function post(ws: Workspace, id: string, date: string, lines: JournalLine[]): Workspace {
  const d = saveDraft(ws, { id, date, narration: id, lines }); assert.ok(d.ok);
  const p = postEntry(d.value, id); assert.ok(p.ok); return p.value;
}

test("migration: v1 data lands in ONE operation, nothing lost, input untouched, defaults renamed to book terms", () => {
  let ws = newWorkspace(STARTER_CHART.map((a) => (a.code === "1101" ? { ...a, nameAr: "الصندوق" } : a.code === "5201" ? { ...a, nameAr: "إيجار المحل" } : a)));
  ws = post(ws, "e1", "2026-01-05", [L("1101", "debit", 500), L("3101", "credit", 500)]);
  const raw = JSON.parse(JSON.stringify({ schema: 1, ws }));
  const before = JSON.stringify(raw);
  const m = migrateToV2(raw, "op1", NOW); assert.ok(m.ok);
  assert.equal(JSON.stringify(raw), before); // original object not mutated (rollback-safe)
  const op = m.value.operations[0]!;
  assert.equal(m.value.operations.length, 1);
  assert.equal(op.workspace.entries.length, 1);
  assert.equal(op.startDate, "2026-01-05");
  assert.equal(op.workspace.accounts.find((a) => a.code === "1101")!.nameAr, "الخزينة");
  assert.equal(op.workspace.accounts.find((a) => a.code === "5201")!.nameAr, "إيجار المحل"); // user rename kept
  assert.deepEqual(validateAppState(m.value), []);
  assert.deepEqual(trialBalance(op.workspace).rows.map((r) => r.debit || r.credit), [500, 500]);
  assert.equal(renameDefaults(ws).accounts.find((a) => a.code === "1101")!.nameAr, "الخزينة");
  assert.ok(!migrateToV2({ schema: 9 }, "x", NOW).ok);
  assert.ok(!migrateToV2({ schema: 1, ws: { accounts: [] } }, "x", NOW).ok);
});

function twoOps(): AppState {
  const s0 = initialState("a", NOW);
  const r = createOperation(s0, "b", { title: "شركة النور", description: "د", startDate: "2026-02-01" }, NOW); assert.ok(r.ok);
  return r.value;
}

test("operations: creating a new one never touches existing; updates are isolated by identity", () => {
  let s = twoOps();
  const A = s.operations[0]!;
  s = updateOperation(s, "a", (o) => ({ ...o, workspace: post(o.workspace, "e1", "2026-01-01", [L("1102", "debit", 100), L("3101", "credit", 100)]) }), NOW);
  assert.equal(s.operations[1]!.workspace.entries.length, 0);               // B untouched
  assert.equal(trialBalance(s.operations[1]!.workspace).rows.length, 0);
  assert.equal(s.operations[0]!.workspace.entries.length, 1);
  assert.notEqual(s.operations[0], A);
  const before = s.operations[0];
  s = updateOperation(s, "b", (o) => ({ ...o, workspace: post(o.workspace, "e1", "2026-02-01", [L("1101", "debit", 9), L("3101", "credit", 9)]) }), NOW);
  assert.equal(s.operations[0], before);                                    // A keeps identity after B changed
  assert.equal(trialBalance(s.operations[0]!.workspace).totalDebit, 100);   // same entry id "e1" in both ops, no leakage
  assert.equal(trialBalance(s.operations[1]!.workspace).totalDebit, 9);
});

test("operations: validation, close/reopen, delete safety, sorting, status", () => {
  const s0 = initialState("a", NOW);
  assert.ok(!createOperation(s0, "x", { title: " ", description: "", startDate: "2026-01-01" }, NOW).ok);
  assert.ok(!createOperation(s0, "x", { title: "t", description: "", startDate: "2026-01-01", endDate: "2025-01-01" }, NOW).ok);
  assert.ok(!createOperation(s0, "a", { title: "t", description: "", startDate: "2026-01-01" }, NOW).ok);
  let s = twoOps();
  assert.ok(!closeOperation(s, "b", "2026-01-01", NOW).ok);
  const c = closeOperation(s, "b", "2026-03-01", NOW); assert.ok(c.ok);
  assert.equal(c.value.operations[1]!.status, "closed");
  // a starts 2026-12-04, b starts 2026-02-01
  assert.deepEqual(sortOperations(s.operations, "newest").map((o) => o.id), ["a", "b"]);
  assert.deepEqual(sortOperations(s.operations, "oldest").map((o) => o.id), ["b", "a"]);
  s = setStatus(s, "a", "archived", NOW); assert.equal(s.operations[0]!.status, "archived");
  assert.ok(!deleteOperation(s0, "a").ok);                                   // cannot delete the only one
  const d = deleteOperation(s, "b"); assert.ok(d.ok); assert.equal(d.value.operations.length, 1);
  assert.ok(!deleteOperation(s, "zzz").ok);
});

test("backup: per-operation export imports as NEW isolated operation; app export validates", () => {
  let s = twoOps();
  s = updateOperation(s, "b", (o) => ({ ...o, workspace: post(o.workspace, "e1", "2026-02-02", [L("1102", "debit", 70), L("3101", "credit", 70)]) }), NOW);
  const json = exportOperation(s.operations[1]!);
  const imp = importOperation(s, json, "c", NOW); assert.ok(imp.ok);
  assert.equal(imp.value.operations.length, 3);
  assert.equal(imp.value.operations[2]!.id, "c");
  assert.equal(imp.value.operations[1]!.id, "b");                            // never overwrote
  assert.equal(trialBalance(imp.value.operations[2]!.workspace).totalDebit, 70);
  assert.ok(!importOperation(s, "{bad", "d", NOW).ok);
  assert.ok(!importOperation(s, JSON.stringify({ schema: 2, kind: "operation", operation: { ...s.operations[1], workspace: { accounts: [] } } }), "d", NOW).ok);
  const v1 = importOperation(s, JSON.stringify({ schema: 1, ws: s.operations[1]!.workspace }), "e", NOW); assert.ok(v1.ok);
  const back = migrateToV2(JSON.parse(exportApp(s)), "zz", NOW); assert.ok(back.ok);
  assert.equal(back.value.operations.length, 2);
  assert.equal(getActive(s).id, "b");
});

test("bulk removal: drafts deleted, posted reversed (never destroyed), totals still reconcile", () => {
  let ws = post(newWorkspace(STARTER_CHART), "p1", "2026-01-01", [L("1101", "debit", 100), L("3101", "credit", 100)]);
  const d = saveDraft(ws, { id: "d1", date: "2026-01-02", narration: "d", lines: [] }); assert.ok(d.ok); ws = d.value;
  let n = 0;
  const r = bulkRemove(ws, ["p1", "d1", "nope"], "2026-01-09", () => `rev${++n}`);
  assert.equal(r.deleted, 1); assert.equal(r.reversed, 1); assert.deepEqual(r.skipped, ["nope"]);
  assert.equal(r.ws.entries.length, 2);                                       // original (reversed) + reversal kept
  assert.equal(trialBalance(r.ws).rows.length, 0);
  assert.ok(reconcile(r.ws).ok);
  const again = bulkRemove(r.ws, ["p1"], "2026-01-10", () => "rev9");        // already reversed → skipped
  assert.deepEqual(again.skipped, ["p1"]);
  assert.deepEqual(removeByIds([{ id: "a" }, { id: "b" }], new Set(["a"])), [{ id: "b" }]);
});

test("ledger (book p.74): counterpart wording and carried-down / brought-down", () => {
  let ws = newWorkspace(STARTER_CHART);
  ws = post(ws, "e1", "2026-01-01", [L("1102", "debit", 700000), L("3101", "credit", 700000)]);
  ws = post(ws, "e2", "2026-01-02", [L("1101", "debit", 40000), L("1201", "debit", 600000), L("1102", "credit", 640000)]);
  const bank = ledgerFor(ws, "1102")!;
  assert.equal(bank.lines[0]!.counterpart, "إلى حـ/ رأس المال");
  assert.equal(bank.lines[1]!.counterpart, "من مذكورين");
  assert.deepEqual(bank.tAccount.carriedDown, { amount: 60000, side: "credit" });
  assert.equal(bank.tAccount.debitTotal, 700000);
  assert.deepEqual(bank.closing, { amount: 60000, side: "debit" });
});

test("trial balance: both textbook forms derive from the ledger and reconcile", () => {
  let ws = newWorkspace(STARTER_CHART);
  ws = post(ws, "e1", "2026-01-01", [L("1102", "debit", 1000), L("3101", "credit", 1000)]);
  ws = post(ws, "e2", "2026-01-02", [L("5201", "debit", 300), L("1102", "credit", 300)]);
  const full = trialBalanceFull(ws), bal = trialBalance(ws);
  assert.ok(full.balanced); assert.equal(full.sumTotalDebit, 1300); assert.equal(full.sumBalDebit, 1000);
  assert.equal(full.sumBalDebit, bal.totalDebit); assert.equal(full.sumBalCredit, bal.totalCredit);
  const bank = full.rows.find((r) => r.code === "1102")!;
  assert.deepEqual([bank.totalDebit, bank.totalCredit, bank.balDebit, bank.balCredit], [1000, 300, 700, 0]);
  assert.ok(trialBalanceFull(ws, "2026-01-01").sumTotalDebit === 1000);
});

test("calculator: safe evaluator", () => {
  const v = (s: string) => { const r = evalExpr(s); assert.ok(r.ok, s); return r.text; };
  assert.equal(v("1+2*3"), "7"); assert.equal(v("(1+2)*3"), "9"); assert.equal(v("0.1+0.2"), "0.3");
  assert.equal(v("2^3^2"), "512"); assert.equal(v("-3+5"), "2"); assert.equal(v("√(16)"), "4");
  assert.equal(v("200+10%"), "220"); assert.equal(v("50%"), "0.5"); assert.equal(v("٣×٤"), "12"); assert.equal(v("10÷4"), "2.5");
  for (const bad of ["1/0", "√(-4)", "(1+2", "1+", "abc", "", "1++", "alert(1)", "2**3", "1e5", "process.exit()"]) assert.ok(!evalExpr(bad).ok, bad);
  assert.ok(!evalExpr("1".repeat(300)).ok);
  assert.ok(!evalExpr("(".repeat(60) + "1" + ")".repeat(60)).ok);
});

test("accountant tools: exact results, formula + assumptions shown, invalid input handled", () => {
  const t = <T extends { ok: boolean }>(o: T) => { assert.ok(o.ok); return o as T & { ok: true; r: { result: string; formula: string; assumptions: string[]; inputs: string[] } }; };
  assert.equal(t(vatTool("exclusive", "1000", "14")).r.result, "الضريبة 140.00 — الإجمالي 1,140.00");
  assert.equal(t(vatTool("inclusive", "1140", "14")).r.result, "بدون ضريبة 1,000.00 — الضريبة 140.00");
  assert.equal(t(discountTool("2000", "2.5")).r.result, "الخصم 50.00 — الصافي 1,950.00");
  const mm = t(markupMarginTool("80", "100")).r.result; assert.ok(mm.includes("Markup 25.00%") && mm.includes("Margin 20.00%"));
  assert.ok(t(priceFromCostTool("80", "25", "markup")).r.result.startsWith("سعر البيع 100.00"));
  assert.ok(t(priceFromCostTool("80", "20", "margin")).r.result.startsWith("سعر البيع 100.00"));
  assert.ok(!priceFromCostTool("80", "100", "margin").ok);
  assert.equal(t(simpleInterestTool("10000", "12", "6")).r.result, "الفائدة 600.00 — الإجمالي 10,600.00");
  assert.equal(t(compoundInterestTool("1000", "10", "2")).r.result, "الرصيد النهائي 1,210.00 — الفوائد 210.00");
  assert.ok(t(percentChangeTool("200", "250")).r.result.endsWith("25.00%"));
  assert.ok(t(percentChangeTool("200", "150")).r.result.endsWith("-25.00%"));
  assert.equal(t(ratioTool("1", "3", 3)).r.result, "0.333");
  assert.equal(t(differenceTool("100", "100")).r.result, "الرصيدان متطابقان");
  assert.ok(t(vatTool("exclusive", "1", "14")).r.assumptions.length >= 1 && t(vatTool("exclusive", "1", "14")).r.formula.length > 5);
  for (const bad of [vatTool("exclusive", "x", "14"), percentChangeTool("0", "5"), ratioTool("1", "0", 2), ratioTool("1", "2", 9), simpleInterestTool("1", "1", "0"), compoundInterestTool("1", "1", "1000"), markupMarginTool("0", "5")]) assert.ok(!bad.ok);
});

test("textbook rules: provenance is complete; book file name is exact; custom rules validated, conflicts flagged, search works", () => {
  assert.equal(BOOK_FILE, "1537091544.pdf");
  for (const r of BOOK_RULES.filter((x) => x.kind === "textbook")) {
    assert.ok(r.sources.length > 0, r.id);
    for (const s of r.sources) { assert.equal(s.file, "1537091544.pdf"); assert.ok(s.page >= 1 && s.page <= 277); assert.ok(s.section.length > 0); }
  }
  assert.ok(BOOK_RULES.filter((x) => x.kind === "app").every((r) => r.sources.length === 0)); // never falsely attributed to the book
  assert.equal(new Set(BOOK_RULES.map((r) => r.id)).size, BOOK_RULES.length);
  const good = { name: "قاعدة", keywords: ["صيانة"], debitCode: "5299", creditCode: "1101" };
  assert.deepEqual(validateCustomRule(good, STARTER_CHART), []);
  assert.ok(validateCustomRule({ ...good, creditCode: "5299" }, STARTER_CHART).length > 0);
  assert.ok(validateCustomRule({ ...good, keywords: [" "] }, STARTER_CHART).length > 0);
  assert.ok(validateCustomRule({ ...good, debitCode: "0000" }, STARTER_CHART).length > 0);
  assert.equal(detectConflicts({ keywords: ["صيانة"] }).length, 0);
  assert.ok(detectConflicts({ keywords: ["شيك"] }).length >= 3);
  assert.ok(searchRules("ص66", BOOK_RULES).book.some((r) => r.id === "compound-entry"));
  assert.ok(searchRules("شيك", BOOK_RULES).book.length >= 4);
  assert.ok(searchRules("ميزان", BOOK_RULES).book.some((r) => r.id === "tb-totals"));
  const cr: CustomRule = { id: "c1", ...good, description: "", note: "", version: 1, enabled: true, createdAt: NOW, updatedAt: NOW };
  const rt = importCustomRules(exportCustomRules([cr]), STARTER_CHART); assert.ok(rt.ok); assert.equal(rt.value[0]!.id, "c1");
  assert.ok(!importCustomRules("{", STARTER_CHART).ok);
  assert.ok(!importCustomRules(JSON.stringify({ kind: "x" }), STARTER_CHART).ok);
  assert.ok(!importCustomRules(exportCustomRules([{ ...cr, debitCode: "9999" }]), STARTER_CHART).ok);
});

test("tutor: explanation derives from the same engine and cites real pages; disabled rule is skipped by parser", () => {
  const ctx = { accounts: STARTER_CHART, fiscalYear: 2026 };
  const text = "في 1/1 أودع المالك رأس مال 1,000,000 جنيه في البنك";
  const r = parseTransaction(text, ctx); assert.equal(r.status, "ok");
  if (r.status !== "ok") return;
  const d = proposalToDraft(r.proposal, "t1", text);
  assert.equal(d.ruleId, "capital");
  let ws = newWorkspace(STARTER_CHART); const s = saveDraft(ws, d); assert.ok(s.ok); ws = s.value;
  const ex = explainEntry(ws.accounts, ws.entries[0]!);
  assert.equal(ex.lines.length, 2);
  assert.ok(ex.lines[0]!.text.includes("البنك") && ex.lines[0]!.text.includes("مدينًا"));
  assert.ok(ex.lines[1]!.text.includes("رأس المال") && ex.lines[1]!.text.includes("دائنًا"));
  assert.ok(ex.sources.some((x) => x.page === 59) && ex.sources.every((x) => x.file === "1537091544.pdf"));
  assert.ok(ex.checks[0]!.includes("متوازن"));
  assert.equal(parseTransaction(text, { ...ctx, disabledRules: ["capital"] }).status, "unsupported");
});

test("custom rule: parsed with same date/amount safety and flagged as user-defined", async () => {
  const { parseCustomRule } = await import("../src/domain/index.js");
  const rule: CustomRule = { id: "c1", name: "صيانة", description: "", keywords: ["صيانة"], debitCode: "5299", creditCode: "1101", note: "", version: 2, enabled: true, createdAt: NOW, updatedAt: NOW };
  const ctx = { accounts: STARTER_CHART, fiscalYear: 2026 };
  const r = parseCustomRule("في 3/2 دفع صيانة 750 جنيه", rule, ctx);
  assert.equal(r.status, "ok");
  if (r.status === "ok") { assert.equal(r.proposal.lines[0]!.accountCode, "5299"); assert.equal(r.proposal.amount, 75000); assert.ok(r.proposal.warnings[0]!.includes("ليست من الكتاب")); assert.equal(r.proposal.ruleId, "custom:c1"); }
  assert.equal(parseCustomRule("صيانة 750", rule, ctx).status, "needs_clarification");
  assert.equal(parseCustomRule("في 3/2 صيانة 750 و 20", rule, ctx).status, "needs_clarification");
  assert.equal(parseCustomRule("في 3/2 صيانة 750", { ...rule, debitCode: "9999" }, ctx).status, "needs_clarification");
});
