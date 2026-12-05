import { makeIsoDate } from "../dates.js";
import { parseMoney } from "../money.js";
import { explainLine } from "../explain.js";
import { findWords, normalizeArabic } from "./normalize.js";
import { METHOD_WORDS, RULES, UNSUPPORTED_WORDS, settlementOptions } from "./rules.js";
const DATE_RE = /(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?/;
const AMOUNT_RE = /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g;
const PARTY_RE = /(?<![\u0621-\u064A])(?:شركة|شركه|السيد|الأستاذ|الاستاذ|مؤسسة|مؤسسه)\s+[\u0621-\u064A]+/;
function explain(acc, side) { return explainLine(acc, side).text; }
export function parseTransaction(text, ctx) {
    const norm = normalizeArabic(text);
    if (!norm)
        return { status: "needs_clarification", questions: ["اكتب وصف العملية أولًا."] };
    for (const [w, why] of Object.entries(UNSUPPORTED_WORDS))
        if (norm.includes(normalizeArabic(w)))
            return { status: "unsupported", reason: `${why}. يمكنك إنشاء القيد يدويًا.` };
    const questions = [];
    // date
    let date = null;
    const dm = DATE_RE.exec(norm);
    let rest = norm;
    if (dm) {
        rest = norm.replace(dm[0], " ");
        const year = dm[3] ? Number(dm[3]) : ctx.fiscalYear;
        if (year === undefined)
            questions.push("التاريخ بدون سنة: حدّد السنة (أو السنة المالية).");
        else {
            date = makeIsoDate(year, Number(dm[2]), Number(dm[1]));
            if (!date)
                questions.push(`التاريخ ${dm[0]} غير صالح (يوم/شهر).`);
        }
    }
    else
        questions.push("لم أجد تاريخًا بصيغة يوم/شهر (مثل 1/1). حدّد تاريخ العملية.");
    // amount — never guess between several numbers, never round silently
    let amount = null;
    const nums = rest.match(AMOUNT_RE) ?? [];
    if (nums.length === 0)
        questions.push("لم أجد مبلغًا في النص.");
    else if (nums.length > 1)
        questions.push(`وُجد أكثر من رقم (${nums.join("، ")}). اكتب مبلغ العملية الإجمالي فقط.`);
    else {
        amount = parseMoney(nums[0]);
        if (amount === null || amount === 0)
            questions.push("المبلغ غير صالح (أكثر من خانتين عشريتين أو صفر).");
    }
    // rules
    const matched = RULES.filter((r) => !(ctx.disabledRules ?? []).includes(r.id)).filter((r) => r.all.every((g) => findWords(norm, g).length > 0) && !(r.not && findWords(norm, r.not).length > 0));
    if (matched.length === 0)
        return { status: "unsupported", reason: "لا توجد قاعدة مطابقة لهذا الوصف. يمكنك إنشاء القيد يدويًا." };
    if (questions.length || date === null || amount === null)
        return { status: "needs_clarification", questions };
    const methods = Object.keys(METHOD_WORDS).filter((m) => findWords(norm, METHOD_WORDS[m]).length > 0);
    const party = PARTY_RE.exec(text.replace(/[\u064B-\u065F\u0640]/g, ""))?.[0];
    const perpetual = ctx.inventory === "perpetual";
    const candidates = [];
    const asks = [];
    for (const rule of matched) {
        const built = buildRule(rule, { norm, date, amount, methods, perpetual, party, ctx });
        if ("ask" in built)
            asks.push(`${rule.label}: ${built.ask}`);
        else
            candidates.push(...built.proposals);
    }
    if (candidates.length === 0)
        return { status: "needs_clarification", questions: asks };
    if (candidates.length === 1 && matched.length === 1)
        return { status: "ok", proposal: candidates[0] };
    return {
        status: "ambiguous",
        reason: matched.length > 1 ? "ينطبق على الوصف أكثر من قاعدة؛ اختر التفسير الصحيح."
            : "الحالة المحاسبية تتوقف على معلومة غير مذكورة (حالة الشيك)؛ اختر التفسير الصحيح.",
        candidates,
    };
}
function buildRule(rule, b) {
    const acc = (code) => {
        const x = b.ctx.accounts.find((a) => a.code === code && a.active);
        if (!x)
            throw new Error(`Chart is missing active account ${code}`);
        return x;
    };
    const make = (debit, credit, label, method) => {
        const lines = [
            { accountCode: debit, side: "debit", amount: b.amount },
            { accountCode: credit, side: "credit", amount: b.amount },
        ];
        const warnings = [];
        if (!/جنيه|ج\.م|egp/i.test(b.norm))
            warnings.push("لم تُذكر العملة؛ افتُرضت عملة مساحة العمل.");
        return {
            interpretation: "rule-based", ruleId: rule.id, ruleLabel: rule.label,
            date: b.date, amount: b.amount, currency: b.ctx.currency ?? "EGP", method,
            ...(b.party ? { party: b.party } : {}), ...(label ? { settlementLabel: label } : {}),
            lines, explanations: [explain(acc(debit), "debit"), explain(acc(credit), "credit")],
            matchedPhrases: rule.all.flatMap((g) => findWords(b.norm, g)),
            warnings,
            policyNote: `سياسة المخزون: ${b.perpetual ? "الجرد المستمر" : "الجرد الدوري"}`,
        };
    };
    if (rule.flow === "fixed" && rule.fixed)
        return { proposals: [make(rule.fixed.debit, rule.fixed.credit, undefined, null)] };
    const main = rule.main?.({ perpetual: b.perpetual, norm: b.norm });
    if (!main || main.ask !== undefined)
        return { ask: main?.ask ?? "قاعدة غير مكتملة" };
    const s = settlementOptions(rule.flow, b.methods, rule.creditCode);
    if ("ask" in s)
        return { ask: s.ask };
    const method = b.methods[0];
    return {
        proposals: s.opts.map((o) => rule.flow === "in"
            ? make(o.code, main.code, o.label, method)
            : make(main.code, o.code, o.label, method)),
    };
}
/** Converts an approved proposal into a draft (posting is a separate, explicit step). */
export function proposalToDraft(p, id, originalText) {
    return { id, date: p.date, narration: p.ruleLabel, lines: p.lines, originalText, ruleId: p.ruleId };
}
/**
 * User-defined rule (NOT from the textbook). Same date/amount safety as built-in rules; always flagged in warnings.
 * The lines are exactly the user's chosen accounts — nothing is inferred beyond keyword match.
 */
export function parseCustomRule(text, rule, ctx) {
    const norm = normalizeArabic(text);
    const questions = [];
    let date = null, rest = norm;
    const dm = DATE_RE.exec(norm);
    if (dm) {
        rest = norm.replace(dm[0], " ");
        const year = dm[3] ? Number(dm[3]) : ctx.fiscalYear;
        if (year === undefined)
            questions.push("التاريخ بدون سنة: حدّد السنة.");
        else {
            date = makeIsoDate(year, Number(dm[2]), Number(dm[1]));
            if (!date)
                questions.push(`التاريخ ${dm[0]} غير صالح.`);
        }
    }
    else
        questions.push("لم أجد تاريخًا بصيغة يوم/شهر.");
    const nums = rest.match(AMOUNT_RE) ?? [];
    let amount = null;
    if (nums.length !== 1)
        questions.push(nums.length ? `وُجد أكثر من رقم (${nums.join("، ")}).` : "لم أجد مبلغًا.");
    else {
        amount = parseMoney(nums[0]);
        if (!amount)
            questions.push("المبلغ غير صالح.");
    }
    if (questions.length || !date || !amount)
        return { status: "needs_clarification", questions };
    const find = (c) => ctx.accounts.find((a) => a.code === c && a.active);
    const d = find(rule.debitCode), c = find(rule.creditCode);
    if (!d || !c)
        return { status: "needs_clarification", questions: ["حساب في القاعدة المخصصة غير موجود أو غير نشط."] };
    return { status: "ok", proposal: { interpretation: "rule-based", ruleId: `custom:${rule.id}`, ruleLabel: `${rule.name} (قاعدة مخصصة v${rule.version})`, date, amount,
            currency: ctx.currency ?? "EGP", method: null,
            lines: [{ accountCode: d.code, side: "debit", amount }, { accountCode: c.code, side: "credit", amount }],
            explanations: [explainLine(d, "debit").text, explainLine(c, "credit").text], matchedPhrases: findWords(norm, rule.keywords),
            warnings: ["قاعدة وضعها المستخدم وليست من الكتاب — راجع الحسابات قبل الاعتماد."], policyNote: rule.note || "قاعدة مخصصة" } };
}
