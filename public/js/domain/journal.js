import { sum } from "./money.js";
import { isValidIsoDate } from "./dates.js";
const fail = (...errors) => ({ ok: false, errors });
export function newWorkspace(accounts, policy = { inventory: "periodic" }, currency = "EGP") {
    return { currency, policy, accounts: accounts.map((x) => ({ ...x })), entries: [], nextNumber: 1 };
}
export function totals(lines) {
    return {
        debit: sum(lines.filter((l) => l.side === "debit").map((l) => l.amount)),
        credit: sum(lines.filter((l) => l.side === "credit").map((l) => l.amount)),
    };
}
/** Invariants 1–5: ≥2 lines, positive integer amounts, active existing accounts, valid date, balanced. */
export function validateEntry(e, accounts) {
    const errs = [];
    if (!isValidIsoDate(e.date))
        errs.push("تاريخ القيد غير صالح");
    if (e.lines.length < 2)
        errs.push("يجب أن يحتوي القيد على سطرين على الأقل");
    for (const [i, l] of e.lines.entries()) {
        const acc = accounts.find((x) => x.code === l.accountCode);
        if (!acc)
            errs.push(`السطر ${i + 1}: الحساب ${l.accountCode} غير موجود`);
        else if (!acc.active)
            errs.push(`السطر ${i + 1}: الحساب ${acc.nameAr} غير نشط`);
        if (!Number.isSafeInteger(l.amount) || l.amount <= 0)
            errs.push(`السطر ${i + 1}: المبلغ يجب أن يكون موجبًا`);
        if (l.side !== "debit" && l.side !== "credit")
            errs.push(`السطر ${i + 1}: الجانب غير صالح`);
    }
    if (errs.length === 0) {
        const t = totals(e.lines);
        if (t.debit === 0 || t.credit === 0)
            errs.push("يجب وجود طرف مدين وطرف دائن");
        if (t.debit !== t.credit)
            errs.push("القيد غير متوازن: مجموع المدين لا يساوي مجموع الدائن");
    }
    return errs;
}
/** Drafts never affect ledger/reports (invariant 10). Re-saving a draft replaces it; posted entries are protected. */
export function saveDraft(ws, input) {
    if (!input.id)
        return fail("معرّف القيد مطلوب");
    const existing = ws.entries.find((e) => e.id === input.id);
    if (existing?.status === "posted")
        return fail("لا يمكن تعديل قيد مرحّل؛ استخدم العكس وإعادة الترحيل");
    const draft = { ...input, lines: input.lines.map((l) => ({ ...l })), number: null, status: "draft" };
    const entries = existing ? ws.entries.map((e) => (e.id === input.id ? draft : e)) : [...ws.entries, draft];
    return { ok: true, value: { ...ws, entries } };
}
/** Explicit approval step. Idempotent: posting an already-posted entry changes nothing (invariant 8). */
export function postEntry(ws, id) {
    const e = ws.entries.find((x) => x.id === id);
    if (!e)
        return fail("القيد غير موجود");
    if (e.status === "posted")
        return { ok: true, value: ws };
    const errs = validateEntry(e, ws.accounts);
    if (errs.length)
        return { ok: false, errors: errs };
    const posted = { ...e, status: "posted", number: ws.nextNumber };
    return { ok: true, value: { ...ws, nextNumber: ws.nextNumber + 1, entries: ws.entries.map((x) => (x.id === id ? posted : x)) } };
}
export function deleteDraft(ws, id) {
    const e = ws.entries.find((x) => x.id === id);
    if (!e)
        return fail("القيد غير موجود");
    if (e.status === "posted")
        return fail("لا يمكن حذف قيد مرحّل؛ استخدم قيد العكس");
    return { ok: true, value: { ...ws, entries: ws.entries.filter((x) => x.id !== id) } };
}
/** Controlled correction path: a new posted entry with sides swapped, traceable to the original (invariant 9). */
export function reverseEntry(ws, id, date, newId) {
    const orig = ws.entries.find((x) => x.id === id);
    if (!orig || orig.status !== "posted")
        return fail("يمكن عكس القيود المرحّلة فقط");
    if (orig.reversedBy)
        return fail("القيد معكوس بالفعل");
    if (orig.reversalOf)
        return fail("لا يمكن عكس قيد عكسي");
    if (ws.entries.some((x) => x.id === newId))
        return fail("معرّف القيد العكسي مستخدم");
    if (!isValidIsoDate(date))
        return fail("تاريخ غير صالح");
    const rev = {
        id: newId, number: ws.nextNumber, date, status: "posted", reversalOf: id,
        narration: `عكس القيد رقم ${orig.number}: ${orig.narration}`,
        lines: orig.lines.map((l) => ({ ...l, side: l.side === "debit" ? "credit" : "debit" })),
    };
    return {
        ok: true,
        value: {
            ...ws, nextNumber: ws.nextNumber + 1,
            entries: [...ws.entries.map((x) => (x.id === id ? { ...x, reversedBy: newId } : x)), rev],
        },
    };
}
export const postedEntries = (ws) => ws.entries.filter((e) => e.status === "posted");
/** Bulk removal: drafts are deleted; posted entries are REVERSED (history is never destroyed). */
export function bulkRemove(ws, ids, date, newId) {
    let cur = ws, deleted = 0, reversed = 0;
    const skipped = [];
    for (const id of ids) {
        const e = cur.entries.find((x) => x.id === id);
        if (!e) {
            skipped.push(id);
            continue;
        }
        const r = e.status === "draft" ? deleteDraft(cur, id) : reverseEntry(cur, id, date, newId());
        if (r.ok) {
            cur = r.value;
            e.status === "draft" ? deleted++ : reversed++;
        }
        else
            skipped.push(id);
    }
    return { ws: cur, deleted, reversed, skipped };
}
