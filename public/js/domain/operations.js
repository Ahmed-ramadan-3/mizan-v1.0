import { STARTER_CHART, validateChart } from "./accounts.js";
import { isValidIsoDate } from "./dates.js";
import { newWorkspace, validateEntry } from "./journal.js";
const fail = (...errors) => ({ ok: false, errors });
export function validateOpInput(i) {
    const e = [];
    if (!i.title.trim())
        e.push("اسم العملية مطلوب");
    if (i.title.length > 100)
        e.push("اسم العملية طويل (أقصى 100 حرف)");
    if (!isValidIsoDate(i.startDate))
        e.push("تاريخ البداية غير صالح");
    if (i.endDate) {
        if (!isValidIsoDate(i.endDate))
            e.push("تاريخ النهاية غير صالح");
        else if (i.endDate < i.startDate)
            e.push("تاريخ النهاية قبل تاريخ البداية");
    }
    return e;
}
export function makeOperation(id, i, now, accounts = STARTER_CHART, policy) {
    return { id, title: i.title.trim(), description: i.description.trim(), startDate: i.startDate, ...(i.endDate ? { endDate: i.endDate } : {}),
        status: "open", createdAt: now, updatedAt: now, workspace: newWorkspace(accounts, policy), notes: [], calcHistory: [], disabledRules: [], customRules: [] };
}
export function initialState(id, now) {
    return { schema: 2, activeId: id, operations: [makeOperation(id, { title: "العملية الأولى", description: "", startDate: now.slice(0, 10) }, now)] };
}
/** A new operation is a fresh, separate workspace; existing operations are untouched. */
export function createOperation(s, id, i, now) {
    const e = validateOpInput(i);
    if (e.length)
        return { ok: false, errors: e };
    if (s.operations.some((o) => o.id === id))
        return fail("معرّف العملية مكرر");
    return { ok: true, value: { ...s, activeId: id, operations: [...s.operations, makeOperation(id, i, now)] } };
}
export const getActive = (s) => s.operations.find((o) => o.id === s.activeId) ?? s.operations[0];
export function setActive(s, id) {
    return s.operations.some((o) => o.id === id) ? { ok: true, value: { ...s, activeId: id } } : fail("العملية غير موجودة");
}
/** Isolation primitive: only the operation with `id` can change; every other object keeps its identity. */
export function updateOperation(s, id, fn, now) {
    return { ...s, operations: s.operations.map((o) => (o.id === id ? { ...fn(o), id: o.id, updatedAt: now } : o)) };
}
export function closeOperation(s, id, endDate, now) {
    const o = s.operations.find((x) => x.id === id);
    if (!o)
        return fail("العملية غير موجودة");
    if (!isValidIsoDate(endDate) || endDate < o.startDate)
        return fail("تاريخ النهاية غير صالح أو قبل البداية");
    return { ok: true, value: updateOperation(s, id, (x) => ({ ...x, endDate, status: "closed" }), now) };
}
export function setStatus(s, id, status, now) {
    return updateOperation(s, id, (x) => ({ ...x, status }), now);
}
export function deleteOperation(s, id) {
    if (s.operations.length <= 1)
        return fail("لا يمكن حذف العملية الوحيدة");
    const rest = s.operations.filter((o) => o.id !== id);
    if (rest.length === s.operations.length)
        return fail("العملية غير موجودة");
    return { ok: true, value: { ...s, operations: rest, activeId: s.activeId === id ? rest[0].id : s.activeId } };
}
export function sortOperations(ops, order) {
    const k = (o) => o.startDate + o.createdAt;
    return [...ops].sort((a, b) => (order === "newest" ? k(b).localeCompare(k(a)) : k(a).localeCompare(k(b))));
}
/** Generic id-based removal used by notes and calculator history (bulk delete). */
export const removeByIds = (list, ids) => list.filter((x) => !ids.has(x.id));
// ---------- migration / validation ----------
const RENAMES = {
    "1101": ["الصندوق", "الخزينة"], "1103": ["شيكات تحت التحصيل", "شيكات برسم التحصيل"], "2101": ["الموردين", "الدائنون"],
};
/** Renames ONLY accounts still carrying the old default name (user-customised names are never touched). */
export function renameDefaults(ws) {
    return { ...ws, accounts: ws.accounts.map((a) => (RENAMES[a.code]?.[0] === a.nameAr ? { ...a, nameAr: RENAMES[a.code][1] } : a)) };
}
export function validateWorkspace(w) {
    if (!w || !Array.isArray(w.accounts) || !Array.isArray(w.entries) || typeof w.nextNumber !== "number" || !w.policy)
        return ["بنية مساحة العمل غير صالحة"];
    const ce = validateChart(w.accounts);
    if (ce.length)
        return ce;
    for (const e of w.entries)
        if (e.status === "posted" && validateEntry(e, w.accounts).length)
            return [`قيد مرحّل غير صالح: ${e.id}`];
    return [];
}
export function validateAppState(s) {
    if (s?.schema !== 2 || !Array.isArray(s.operations) || s.operations.length === 0)
        return ["بنية التطبيق غير صالحة"];
    const ids = new Set();
    for (const o of s.operations) {
        if (!o?.id || ids.has(o.id))
            return ["معرّف عملية مفقود أو مكرر"];
        ids.add(o.id);
        const e = validateWorkspace(o.workspace);
        if (e.length)
            return [`${o.title}: ${e[0]}`];
        for (const k of ["notes", "calcHistory", "disabledRules", "customRules"])
            if (!Array.isArray(o[k]))
                return [`${o.title}: حقل ${k} مفقود`];
    }
    return ids.has(s.activeId) ? [] : ["العملية النشطة غير موجودة"];
}
/** v1 `{schema:1, ws}` → v2 with ONE operation holding all old data. Input is never mutated (rollback-safe). */
export function migrateToV2(raw, newId, now) {
    const o = raw;
    if (o?.schema === 2) {
        const e = validateAppState(o);
        return e.length ? { ok: false, errors: e } : { ok: true, value: o };
    }
    if (o?.schema === 1 && o.ws) {
        const e = validateWorkspace(o.ws);
        if (e.length)
            return { ok: false, errors: e };
        const ws = renameDefaults(JSON.parse(JSON.stringify(o.ws)));
        const first = ws.entries.map((x) => x.date).sort()[0] ?? now.slice(0, 10);
        const op = { id: newId, title: "العملية 1 (بيانات الإصدار السابق)", description: "نُقلت تلقائيًا بدون فقد بيانات", startDate: first,
            status: "open", createdAt: now, updatedAt: now, workspace: ws, notes: [], calcHistory: [], disabledRules: [], customRules: [] };
        return { ok: true, value: { schema: 2, activeId: newId, operations: [op] } };
    }
    return fail("إصدار الملف أو بنيته غير مدعومة");
}
export const exportOperation = (op) => JSON.stringify({ schema: 2, kind: "operation", operation: op });
export const exportApp = (s) => JSON.stringify({ ...s, kind: "app" });
/** Imports a single-operation file (or a v1 file) as a NEW operation with a new id. Never overwrites. */
export function importOperation(s, text, newId, now) {
    if (text.length > 20_000_000)
        return fail("الملف كبير جدًا");
    let raw;
    try {
        raw = JSON.parse(text);
    }
    catch {
        return fail("الملف ليس JSON صالحًا");
    }
    let op;
    if (raw?.schema === 2 && raw.kind === "operation" && raw.operation) {
        const e = validateAppState({ schema: 2, activeId: raw.operation.id, operations: [raw.operation] });
        if (e.length)
            return { ok: false, errors: e };
        op = { ...raw.operation, id: newId, updatedAt: now };
    }
    else if (raw?.schema === 1) {
        const m = migrateToV2(raw, newId, now);
        if (!m.ok)
            return m;
        op = m.value.operations[0];
    }
    else
        return fail("ليس ملف عملية من الميزان");
    return { ok: true, value: { ...s, activeId: newId, operations: [...s.operations, op] } };
}
