import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STARTER_CHART, normalizeArabic, parseTransaction, proposalToDraft, newWorkspace, saveDraft, postEntry,
  trialBalance, toWesternDigits, validateEntry, type ParseResult, type Proposal,
} from "../src/domain/index.js";

const ctx = { accounts: STARTER_CHART, fiscalYear: 2026 };
const ok = (r: ParseResult): Proposal => { assert.equal(r.status, "ok", JSON.stringify(r)); return (r as { proposal: Proposal }).proposal; };
const dc = (p: Proposal) => p.lines.map((l) => `${l.side[0]}:${l.accountCode}`).join(",");

test("normalization: digits, tashkeel, alef/yaa/taa", () => {
  assert.equal(toWesternDigits("١٢٣٫٥ ۴۵"), "123٫5 45");
  assert.equal(normalizeArabic("أودَعَ ١٬٠٠٠٫٥٠ على"), "اودع 1,000.50 علي");
  assert.equal(normalizeArabic("  نقدًا   "), "نقدا");
});

test("the brief's own example → Dr Bank / Cr Capital, 1,000,000", () => {
  const p = ok(parseTransaction("في 1/1 بدأت الشركة نشاطها وأودع المالك رأس مال قدره 1,000,000 جنيه في البنك.", ctx));
  assert.equal(p.ruleId, "capital");
  assert.equal(dc(p), "d:1102,c:3101");
  assert.equal(p.amount, 100000000);
  assert.equal(p.date, "2026-01-01");
  assert.equal(p.interpretation, "rule-based");
  assert.equal(p.warnings.length, 0);
  assert.equal(p.explanations.length, 2);
  assert.ok(p.matchedPhrases.length >= 1);
});

test("Arabic-Indic digits and capital in cash", () => {
  const p = ok(parseTransaction("في ٥/٢ أودع المالك رأس مال ٥٠٬٠٠٠ جنيه نقدًا", ctx));
  assert.equal(dc(p), "d:1101,c:3101");
  assert.equal(p.date, "2026-02-05");
  assert.equal(p.amount, 5000000);
});

test("cash deposited into bank / withdrawn from bank", () => {
  assert.equal(dc(ok(parseTransaction("في 3/1 أودعت الشركة نقدية 10,000 جنيه بالبنك", ctx))), "d:1102,c:1101");
  assert.equal(dc(ok(parseTransaction("في 4/1 سحبت الشركة من البنك 2,000 جنيه", ctx))), "d:1101,c:1102");
});

test("purchase: cash, bank, credit (periodic) + party", () => {
  assert.equal(dc(ok(parseTransaction("في 3/1 اشترت الشركة بضاعة بمبلغ 20,000 جنيه نقدًا", ctx))), "d:5101,c:1101");
  assert.equal(dc(ok(parseTransaction("في 3/1 اشترت الشركة بضاعة 20,000 جنيه بتحويل بنكي", ctx))), "d:5101,c:1102");
  const p = ok(parseTransaction("في 3/1 اشترت الشركة بضاعة بمبلغ 20,000 جنيه على الحساب من شركة النور", ctx));
  assert.equal(dc(p), "d:5101,c:2101");
  assert.equal(p.party, "شركة النور");
});

test("purchase under perpetual policy debits Inventory; sale needs cost → clarification", () => {
  const per = { ...ctx, inventory: "perpetual" as const };
  assert.equal(dc(ok(parseTransaction("في 3/1 اشترت الشركة بضاعة 1,000 جنيه نقدًا", per))), "d:1301,c:1101");
  const s = parseTransaction("في 4/1 باعت الشركة بضاعة 2,000 جنيه نقدًا", per);
  assert.equal(s.status, "needs_clarification");
  assert.equal(dc(ok(parseTransaction("في 4/1 باعت الشركة بضاعة 2,000 جنيه نقدًا", ctx))), "d:1101,c:4101"); // periodic
});

test("sales, collection, supplier payment, expense", () => {
  assert.equal(dc(ok(parseTransaction("في 5/1 باعت الشركة بضاعة 9,000 جنيه على الحساب", ctx))), "d:1201,c:4101");
  assert.equal(dc(ok(parseTransaction("في 6/1 حصلت الشركة من العميل 3,000 جنيه نقدًا", ctx))), "d:1101,c:1201");
  assert.equal(dc(ok(parseTransaction("في 7/1 سددت الشركة للمورد 4,000 جنيه من البنك", ctx))), "d:2101,c:1102");
  assert.equal(dc(ok(parseTransaction("في 8/1 دفعت الشركة إيجار المحل 5,000 جنيه نقدًا", ctx))), "d:5201,c:1101");
  assert.equal(dc(ok(parseTransaction("في 8/1 دفعت الشركة مرتبات الموظفين 7,000 جنيه بالبنك", ctx))), "d:5202,c:1102");
});

test("ambiguity: cheque requires the user to choose (never assumed cash)", () => {
  const r = parseTransaction("في 9/1 حصلت الشركة من العميل شيك بمبلغ 6,000 جنيه", ctx);
  assert.equal(r.status, "ambiguous");
  assert.equal(r.status === "ambiguous" && r.candidates.length, 3);
  const codes = r.status === "ambiguous" ? r.candidates.map(dc) : [];
  // textbook pp.107-110: deposited in bank / kept in treasury / sent for collection
  assert.deepEqual(codes, ["d:1102,c:1201", "d:1101,c:1201", "d:1103,c:1201"]);
  // textbook p.66: a cheque ISSUED by the firm is credited to the bank — no ambiguity
  assert.equal(dc(ok(parseTransaction("في 9/1 دفعت الشركة إيجار 1,000 جنيه بشيك", ctx))), "d:5201,c:1102");
});

test("ambiguity: two rules match → candidates, user chooses", () => {
  const r = parseTransaction("في 9/1 اشترت الشركة بضاعة ودفعت إيجار 1,000 جنيه نقدًا", ctx);
  assert.equal(r.status, "ambiguous");
  assert.equal(r.status === "ambiguous" && r.candidates.length, 2);
});

test("clarification: missing method, date, amount, extra numbers, bad date, decimals", () => {
  const q = (t: string) => { const r = parseTransaction(t, ctx); assert.equal(r.status, "needs_clarification", t); return r.status === "needs_clarification" ? r.questions : []; };
  assert.ok(q("في 5/1 دفعت الشركة إيجار 5,000 جنيه")[0]!.includes("أسلوب"));
  assert.ok(q("دفعت الشركة إيجار 5,000 جنيه نقدًا")[0]!.includes("تاريخ"));
  assert.ok(q("في 5/1 دفعت الشركة إيجار نقدًا")[0]!.includes("مبلغ"));
  assert.ok(q("في 5/1 دفعت الشركة إيجار 5,000 جنيه عن 3 شهور نقدًا")[0]!.includes("أكثر من رقم"));
  assert.ok(q("في 30/2 دفعت الشركة إيجار 5,000 جنيه نقدًا")[0]!.includes("غير صالح"));
  assert.ok(q("في 5/1 دفعت الشركة إيجار 5,000.555 جنيه نقدًا")[0]!.includes("غير صالح"));
  assert.ok(q("في 5/1 دفعت الشركة إيجار 5,000 جنيه نقدًا وبالبنك")[0]!.includes("أكثر من طريقة"));
});

test("year missing and no fiscal year → asks; explicit year works", () => {
  const noYear = parseTransaction("في 5/1 دفعت الشركة إيجار 5,000 جنيه نقدًا", { accounts: STARTER_CHART });
  assert.equal(noYear.status, "needs_clarification");
  assert.equal(ok(parseTransaction("في 5/1/2025 دفعت الشركة إيجار 5,000 جنيه نقدًا", { accounts: STARTER_CHART })).date, "2025-01-05");
});

test("unsupported inputs are explained, not guessed", () => {
  for (const t of ["في 5/1 باعت الشركة بضاعة 1,000 جنيه بخصم تجاري", "في 5/1 مردودات مبيعات 100 جنيه", "في 5/1 اقترضت قرض 100,000 جنيه"]) {
    const r = parseTransaction(t, ctx);
    assert.equal(r.status, "unsupported", t);
  }
  assert.equal(parseTransaction("مرحبا كيف حالك 5/1 100", ctx).status, "unsupported");
});

test("end-to-end: parse → draft → explicit post → trial balance", () => {
  const text = "في 1/1 بدأت الشركة نشاطها وأودع المالك رأس مال قدره 1,000,000 جنيه في البنك.";
  const p = ok(parseTransaction(text, ctx));
  let ws = newWorkspace(STARTER_CHART);
  const d = saveDraft(ws, proposalToDraft(p, "t1", text)); assert.ok(d.ok); ws = d.value;
  assert.equal(trialBalance(ws).rows.length, 0); // not posted yet
  const r = postEntry(ws, "t1"); assert.ok(r.ok); ws = r.value;
  assert.equal(ws.entries[0]!.originalText, text); // original text preserved
  assert.deepEqual(validateEntry(ws.entries[0]!, ws.accounts), []);
  const tb = trialBalance(ws);
  assert.equal(tb.totalDebit, 100000000);
  assert.ok(tb.balanced);
});
