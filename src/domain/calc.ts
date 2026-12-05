import { type Money, applyRate, formatMoney, parseMoney, parseRateBp } from "./money.js";
import { toWesternDigits } from "./parser/normalize.js";

// ---------- safe expression evaluator (no eval / Function) ----------
export type EvalResult = { ok: true; value: number; text: string } | { ok: false; error: string };
type Node = { v: number; pct: boolean };

export function evalExpr(input: string): EvalResult {
  const src = toWesternDigits(input).replace(/×/g, "*").replace(/÷/g, "/").replace(/[−–]/g, "-").replace(/٫/g, ".").replace(/√/g, "sqrt").replace(/\s+/g, "");
  if (!src) return { ok: false, error: "اكتب عملية حسابية" };
  if (src.length > 200) return { ok: false, error: "العملية طويلة جدًا" };
  let i = 0, depth = 0;
  const err = (m: string): never => { throw new Error(m); };
  const peek = (): string => src[i] ?? "";
  function expr(): Node {
    let l = term();
    while (peek() === "+" || peek() === "-") {
      const op = src[i++] as string; const r = term();
      const rv = r.pct ? l.v * r.v : r.v; // "200+10%" → 200 + 10% of 200
      l = { v: op === "+" ? l.v + rv : l.v - rv, pct: false };
    }
    return l;
  }
  function term(): Node {
    let l = unary();
    while (peek() === "*" || peek() === "/") {
      const op = src[i++] as string; const r = unary();
      if (op === "/" && r.v === 0) err("القسمة على صفر غير ممكنة");
      l = { v: op === "*" ? l.v * r.v : l.v / r.v, pct: false };
    }
    return l;
  }
  function unary(): Node {
    if (peek() === "-") { i++; const n = unary(); return { v: -n.v, pct: false }; }
    if (peek() === "+") { i++; return unary(); }
    return power();
  }
  function power(): Node {
    const b = postfix();
    if (peek() === "^") { i++; const e = unary(); return { v: Math.pow(b.v, e.v), pct: false }; }
    return b;
  }
  function postfix(): Node {
    let n = primary();
    while (peek() === "%") { i++; n = { v: n.v / 100, pct: true }; }
    return n;
  }
  function primary(): Node {
    if (++depth > 40) err("أقواس متداخلة أكثر من اللازم");
    let n: Node;
    if (peek() === "(") { i++; n = expr(); if (peek() !== ")") err("قوس غير مغلق"); i++; n = { v: n.v, pct: false }; }
    else if (src.startsWith("sqrt", i)) {
      i += 4; if (peek() !== "(") err("استخدم √(عدد)");
      i++; const x = expr(); if (peek() !== ")") err("قوس غير مغلق"); i++;
      if (x.v < 0) err("الجذر التربيعي لعدد سالب غير ممكن");
      n = { v: Math.sqrt(x.v), pct: false };
    } else {
      const m = /^\d+(?:\.\d+)?|^\.\d+/.exec(src.slice(i));
      if (!m) return err("عملية غير صالحة");
      i += m[0].length; n = { v: Number(m[0]), pct: false };
    }
    depth--; return n;
  }
  try {
    const r = expr();
    if (i < src.length) err("عملية غير صالحة");
    if (!Number.isFinite(r.v)) err("النتيجة خارج الحدود");
    const text = String(Number(r.v.toPrecision(12)));
    return { ok: true, value: r.v, text };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ---------- accountant tools (integer piastres; every result shows formula + assumptions) ----------
export interface ToolResult { formula: string; inputs: string[]; result: string; assumptions: string[] }
export type ToolOut = { ok: true; r: ToolResult } | { ok: false; error: string };
const bad = (error: string): { ok: false; error: string } => ({ ok: false, error });
const pctText = (bp: number): string => `${bp < 0 ? "-" : ""}${Math.trunc(Math.abs(bp) / 100)}.${String(Math.abs(bp) % 100).padStart(2, "0")}%`;
/** round-half-up integer division for non-negative values */
const divR = (n: number, d: number): number => Math.floor((n * 2 + d) / (2 * d));
const ASSUME_ROUND = "التقريب لأقرب قرش (نصف لأعلى)، والحساب بالقروش كأعداد صحيحة بلا كسور عائمة. بدون تحويل عملات.";

function m(s: string): Money | null { return parseMoney(toWesternDigits(s)); }
function r(s: string): number | null { return parseRateBp(toWesternDigits(s)); }

export function vatTool(mode: "exclusive" | "inclusive", amount: string, rate: string): ToolOut {
  const a = m(amount), bp = r(rate);
  if (a === null || bp === null) return bad("المبلغ أو النسبة غير صالحة");
  if (mode === "exclusive") { const v = applyRate(a, bp); return { ok: true, r: { formula: "الضريبة = المبلغ بدون ضريبة × النسبة؛ الإجمالي = المبلغ + الضريبة",
    inputs: [`المبلغ بدون ضريبة ${formatMoney(a)}`, `النسبة ${pctText(bp)}`], result: `الضريبة ${formatMoney(v)} — الإجمالي ${formatMoney(a + v)}`,
    assumptions: ["النسبة أدخلها المستخدم (لا افتراض لنسبة قانونية).", ASSUME_ROUND] } }; }
  const net = divR(a * 10000, 10000 + bp);
  return { ok: true, r: { formula: "المبلغ بدون ضريبة = الإجمالي ÷ (1 + النسبة)؛ الضريبة = الإجمالي − المبلغ بدون ضريبة",
    inputs: [`الإجمالي شامل الضريبة ${formatMoney(a)}`, `النسبة ${pctText(bp)}`], result: `بدون ضريبة ${formatMoney(net)} — الضريبة ${formatMoney(a - net)}`,
    assumptions: ["النسبة أدخلها المستخدم (لا افتراض لنسبة قانونية).", ASSUME_ROUND] } };
}

export function discountTool(price: string, rate: string): ToolOut {
  const a = m(price), bp = r(rate);
  if (a === null || bp === null) return bad("السعر أو النسبة غير صالحة");
  const d = applyRate(a, bp);
  return { ok: true, r: { formula: "الخصم = السعر × نسبة الخصم؛ الصافي = السعر − الخصم", inputs: [`السعر ${formatMoney(a)}`, `النسبة ${pctText(bp)}`],
    result: `الخصم ${formatMoney(d)} — الصافي ${formatMoney(a - d)}`, assumptions: ["خصم على السعر مباشرة (يُسجَّل الصافي في الخصم التجاري).", ASSUME_ROUND] } };
}

/** Markup is on COST; margin is on SELLING PRICE — they are different numbers. */
export function markupMarginTool(cost: string, price: string): ToolOut {
  const c = m(cost), p = m(price);
  if (c === null || p === null || c === 0 || p === 0) return bad("التكلفة وسعر البيع يجب أن يكونا أرقامًا موجبة");
  const gp = p - c, sgn = gp < 0 ? -1 : 1;
  const mk = sgn * divR(Math.abs(gp) * 10000, c), mg = sgn * divR(Math.abs(gp) * 10000, p);
  return { ok: true, r: { formula: "مجمل الربح = سعر البيع − التكلفة؛ نسبة الإضافة (Markup) = مجمل الربح ÷ التكلفة؛ هامش الربح (Margin) = مجمل الربح ÷ سعر البيع",
    inputs: [`التكلفة ${formatMoney(c)}`, `سعر البيع ${formatMoney(p)}`], result: `مجمل الربح ${formatMoney(gp)} — Markup ${pctText(mk)} — Margin ${pctText(mg)}`,
    assumptions: ["Markup على التكلفة وMargin على سعر البيع — ليسا نفس النسبة.", ASSUME_ROUND] } };
}

export function priceFromCostTool(cost: string, pct: string, basis: "markup" | "margin"): ToolOut {
  const c = m(cost), bp = r(pct);
  if (c === null || bp === null) return bad("التكلفة أو النسبة غير صالحة");
  if (basis === "margin" && bp >= 10000) return bad("هامش الربح يجب أن يكون أقل من 100%");
  const price = basis === "markup" ? c + applyRate(c, bp) : divR(c * 10000, 10000 - bp);
  return { ok: true, r: { formula: basis === "markup" ? "السعر = التكلفة × (1 + Markup)" : "السعر = التكلفة ÷ (1 − Margin)", inputs: [`التكلفة ${formatMoney(c)}`, `${basis === "markup" ? "Markup" : "Margin"} ${pctText(bp)}`],
    result: `سعر البيع ${formatMoney(price)} — مجمل الربح ${formatMoney(price - c)}`, assumptions: [ASSUME_ROUND] } };
}

export function simpleInterestTool(principal: string, rate: string, months: string): ToolOut {
  const p = m(principal), bp = r(rate), n = Number(toWesternDigits(months));
  if (p === null || bp === null || !Number.isInteger(n) || n <= 0) return bad("المدخلات غير صالحة (المدة بالأشهر عدد صحيح موجب)");
  const i = divR(p * bp * n, 10000 * 12);
  return { ok: true, r: { formula: "الفائدة = الأصل × المعدل السنوي × (عدد الأشهر ÷ 12)", inputs: [`الأصل ${formatMoney(p)}`, `المعدل السنوي ${pctText(bp)}`, `المدة ${n} شهر`],
    result: `الفائدة ${formatMoney(i)} — الإجمالي ${formatMoney(p + i)}`, assumptions: ["معدل سنوي ثابت، السنة 12 شهرًا.", ASSUME_ROUND] } };
}

export function compoundInterestTool(principal: string, ratePerPeriod: string, periods: string): ToolOut {
  const p = m(principal), bp = r(ratePerPeriod), n = Number(toWesternDigits(periods));
  if (p === null || bp === null || !Number.isInteger(n) || n <= 0 || n > 600) return bad("المدخلات غير صالحة (عدد الفترات من 1 إلى 600)");
  let a = p;
  for (let k = 0; k < n; k++) a += applyRate(a, bp);
  return { ok: true, r: { formula: "الرصيد بعد كل فترة = الرصيد السابق + (الرصيد السابق × معدل الفترة)", inputs: [`الأصل ${formatMoney(p)}`, `معدل الفترة ${pctText(bp)}`, `عدد الفترات ${n}`],
    result: `الرصيد النهائي ${formatMoney(a)} — الفوائد ${formatMoney(a - p)}`, assumptions: ["المعدل لكل فترة (وليس سنويًا ما لم تكن الفترة سنة)، التقريب في نهاية كل فترة.", ASSUME_ROUND] } };
}

export function percentChangeTool(oldV: string, newV: string): ToolOut {
  const o = m(oldV), n = m(newV);
  if (o === null || n === null || o === 0) return bad("القيمة القديمة يجب أن تكون رقمًا موجبًا غير صفر");
  const d = n - o, bp = (d < 0 ? -1 : 1) * divR(Math.abs(d) * 10000, o);
  return { ok: true, r: { formula: "نسبة التغير = (الجديد − القديم) ÷ القديم", inputs: [`القديم ${formatMoney(o)}`, `الجديد ${formatMoney(n)}`], result: `${formatMoney(d)} → ${pctText(bp)}`, assumptions: [ASSUME_ROUND] } };
}

export function ratioTool(a: string, b: string, dp: number): ToolOut {
  const x = m(a), y = m(b);
  if (x === null || y === null || y === 0) return bad("القسمة على صفر أو مدخلات غير صالحة");
  if (!Number.isInteger(dp) || dp < 0 || dp > 4) return bad("خانات العرض من 0 إلى 4");
  const f = 10 ** dp, v = divR(x * f, y) / f;
  return { ok: true, r: { formula: "النسبة = الأول ÷ الثاني", inputs: [`الأول ${formatMoney(x)}`, `الثاني ${formatMoney(y)}`], result: v.toFixed(dp),
    assumptions: [`العرض بـ ${dp} خانات عشرية فقط؛ الحساب الداخلي دقيق.`] } };
}

export function differenceTool(a: string, b: string): ToolOut {
  const x = m(a), y = m(b);
  if (x === null || y === null) return bad("مدخلات غير صالحة");
  const d = x - y;
  return { ok: true, r: { formula: "الفرق = الرصيد الأول − الرصيد الثاني", inputs: [`الأول ${formatMoney(x)}`, `الثاني ${formatMoney(y)}`],
    result: d === 0 ? "الرصيدان متطابقان" : `الفرق ${formatMoney(d)} (${d > 0 ? "الأول أكبر" : "الثاني أكبر"})`, assumptions: ["المقارنة للأرصدة كما أُدخلت بنفس العملة."] } };
}
