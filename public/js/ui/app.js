import { STARTER_CHART, newWorkspace, parseTransaction, saveDraft, postEntry, deleteDraft, reverseEntry, ledgerFor, trialBalance, reconcile, formatMoney, parseMoney, parseRateBp, applyRate, tradeDiscount, cashDiscount, validateChart, validateEntry, canDeleteAccount, totals, postedEntries, } from "../domain/index.js";
const NAV = [["dash", "نظرة عامة"], ["analyze", "محلل العمليات"], ["journal", "دفتر اليومية"],
    ["ledger", "دفتر الأستاذ"], ["trial", "ميزان المراجعة"], ["chart", "دليل الحسابات"], ["reports", "القوائم المالية"],
    ["calc", "الآلة الحاسبة"], ["backup", "النسخ الاحتياطي والإعدادات"], ["help", "المساعدة"]];
let ws = newWorkspace(STARTER_CHART);
let sec = "dash";
let year = new Date().getFullYear();
let lastText = "";
let parsed = null;
let pending = null;
let jf = { q: "", from: "", to: "" };
let lf = { code: "1101", from: "", to: "" };
let tf = { to: "", zero: false };
let calc = { amount: "", rate: "", mode: "trade", eligible: false, out: "" };
let notice = "";
let busy = false;
function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props))
        typeof v === "function" ? el.addEventListener(k.slice(2), v) : el.setAttribute(k, v);
    for (const c of kids)
        if (c)
            el.append(c); // strings become text nodes → safe rendering of untrusted text
    return el;
}
const money = (m) => formatMoney(m);
const plain = (m) => formatMoney(m).replace(/,/g, "");
const sideAr = (s) => (s === "debit" ? "مدين" : "دائن");
const bal = (b) => `${money(b.amount)} ${b.amount ? sideAr(b.side) : ""}`;
const accName = (code) => ws.accounts.find((a) => a.code === code)?.nameAr ?? code;
const tbl = (head, rows, cls = "") => h("div", { class: "tw" }, h("table", cls ? { class: cls } : {}, h("thead", {}, h("tr", {}, ...head.map((x) => h("th", {}, x)))), h("tbody", {}, ...rows.map((r) => h("tr", {}, ...r.map((c) => h("td", {}, c)))))));
const go = (s) => { sec = s; notice = ""; render(); };
const say = (t) => { const e = document.getElementById("st"); if (e)
    e.textContent = t; };
function download(name, text, mime) {
    const a = h("a", { href: URL.createObjectURL(new Blob([text], { type: mime })), download: name });
    document.body.append(a);
    a.click();
    a.remove();
}
const csvCell = (v) => {
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s))
        s = "'" + s; // spreadsheet formula-injection guard
    return `"${s.replace(/"/g, '""')}"`;
};
// ---------- storage (IndexedDB, schema-versioned) ----------
const idb = () => new Promise((res, rej) => {
    const r = indexedDB.open("mizan", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
});
async function persist() {
    try {
        const db = await idb();
        await new Promise((res, rej) => {
            const t = db.transaction("kv", "readwrite");
            t.objectStore("kv").put({ schema: 1, ws }, "ws");
            t.oncomplete = () => res();
            t.onerror = () => rej(t.error);
        });
        say("✔ تم الحفظ تلقائيًا في هذا المتصفح");
    }
    catch {
        say("⚠ تعذّر الحفظ (قد تكون المساحة ممتلئة) — صدّر نسخة احتياطية الآن");
    }
}
async function restore() {
    try {
        const db = await idb();
        const v = await new Promise((res, rej) => { const q = db.transaction("kv").objectStore("kv").get("ws"); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
        if (v) {
            const w = checkBackup(JSON.stringify(v));
            if (typeof w !== "string")
                ws = w;
        }
    }
    catch {
        notice = "تعذّر فتح التخزين المحلي؛ ستعمل الجلسة بدون حفظ.";
    }
}
function checkBackup(text) {
    if (text.length > 5_000_000)
        return "الملف كبير جدًا (أكثر من 5 ميغابايت)";
    let o;
    try {
        o = JSON.parse(text);
    }
    catch {
        return "الملف ليس JSON صالحًا";
    }
    const w = o?.ws;
    if (o?.schema !== 1 || !w || !Array.isArray(w.accounts) || !Array.isArray(w.entries) || typeof w.nextNumber !== "number" || !w.policy)
        return "بنية الملف أو إصداره غير مدعوم";
    const ce = validateChart(w.accounts);
    if (ce.length)
        return ce[0];
    for (const e of w.entries)
        if (e.status === "posted" && validateEntry(e, w.accounts).length)
            return `قيد مرحّل غير صالح: ${e.id}`;
    return w;
}
const commit = (w) => { ws = w; void persist(); };
// ---------- sections ----------
function dash() {
    const posted = postedEntries(ws), r = reconcile(ws);
    const drafts = ws.entries.filter((e) => e.status === "draft").length;
    const stat = (t, v) => h("div", { class: "card stat" }, t, h("b", {}, v));
    const last = [...posted].sort((a, b) => (b.number ?? 0) - (a.number ?? 0)).slice(0, 5);
    return h("section", {}, h("h2", {}, "نظرة عامة"), h("div", { class: "grid" }, stat("قيود مرحّلة", String(posted.length)), stat("مسودات", String(drafts)), stat("إجمالي المدين", money(r.journalDebit)), stat("إجمالي الدائن", money(r.journalCredit))), h("div", { class: "card" }, h("h2", {}, "آخر النشاط"), last.length ? tbl(["رقم", "التاريخ", "البيان"], last.map((e) => [String(e.number), e.date, e.narration]))
        : h("p", { class: "mu" }, "لا توجد قيود بعد. ابدأ من «محلل العمليات» واكتب عملية بالعربية."), h("button", { class: "pri", onclick: () => go("analyze") }, "عملية جديدة")), h("p", { class: "mu" }, `سياسة المخزون: ${ws.policy.inventory === "periodic" ? "الجرد الدوري" : "الجرد المستمر"} — العملة: ${ws.currency}`));
}
function acctSelect(value, onchange) {
    const s = h("select", { "aria-label": "الحساب", onchange: () => onchange(s.value) }, ...ws.accounts.filter((a) => a.active).map((a) => h("option", { value: a.code }, `${a.code} — ${a.nameAr}`)));
    s.value = value;
    return s;
}
function analyze() {
    const ta = h("textarea", { rows: "3", "aria-label": "وصف العملية", placeholder: "مثال: في 1/1 أودع المالك رأس مال قدره 1,000,000 جنيه في البنك" });
    ta.value = lastText;
    const yr = h("input", { type: "number", min: "1900", max: "2200", value: String(year), "aria-label": "السنة المالية" });
    const inv = h("select", { "aria-label": "سياسة المخزون", onchange: () => commit({ ...ws, policy: { inventory: inv.value } }) }, h("option", { value: "periodic" }, "الجرد الدوري"), h("option", { value: "perpetual" }, "الجرد المستمر"));
    inv.value = ws.policy.inventory;
    const run = h("button", { class: "pri", onclick: () => {
            lastText = ta.value;
            year = Number(yr.value) || year;
            pending = null;
            parsed = parseTransaction(lastText, { accounts: ws.accounts, fiscalYear: year, currency: ws.currency, inventory: ws.policy.inventory });
            if (parsed.status === "ok")
                choose(parsed.proposal);
            render();
        } }, "تحليل");
    const out = [];
    if (pending)
        out.push(review(pending));
    else if (parsed) {
        const p = parsed;
        if (p.status === "unsupported")
            out.push(h("div", { class: "card wa" }, p.reason, h("div", { class: "row" }, h("button", { onclick: manual }, "إنشاء قيد يدويًا"))));
        if (p.status === "needs_clarification")
            out.push(h("div", { class: "card wa" }, h("b", {}, "أحتاج توضيحًا:"), h("ul", {}, ...p.questions.map((q) => h("li", {}, q)))));
        if (p.status === "ambiguous")
            out.push(h("div", { class: "card" }, h("b", {}, p.reason), ...p.candidates.map((c) => h("div", { class: "row" }, h("button", { onclick: () => { choose(c); render(); } }, `${c.ruleLabel}${c.settlementLabel ? " — " + c.settlementLabel : ""}`), h("span", { class: "mu" }, c.lines.map((l) => `${l.side === "debit" ? "من" : "إلى"} ${accName(l.accountCode)}`).join(" / "))))));
    }
    return h("section", {}, h("h2", {}, "محلل العمليات"), h("p", { class: "mu" }, "تفسير قائم على قواعد صريحة وقابلة للفحص (ليس ذكاءً اصطناعيًا). لن يُرحَّل شيء قبل مراجعتك واعتمادك."), h("div", { class: "card" }, ta, h("div", { class: "row" }, h("label", {}, "السنة المالية", yr), h("label", {}, "المخزون", inv), run)), ...out);
}
function choose(p) {
    pending = { id: crypto.randomUUID(), text: lastText, date: p.date, narration: p.ruleLabel, lines: p.lines.map((l) => ({ ...l })), info: p };
}
function manual() {
    const a = ws.accounts.find((x) => x.active)?.code ?? "";
    pending = { id: crypto.randomUUID(), text: lastText, date: `${year}-01-01`, narration: "قيد يدوي", lines: [
            { accountCode: a, side: "debit", amount: 0 }, { accountCode: a, side: "credit", amount: 0 }
        ] };
    render();
}
function review(p) {
    const t = totals(p.lines), errs = validateEntry(p, ws.accounts);
    const date = h("input", { type: "date", value: p.date, "aria-label": "التاريخ", onchange: () => { p.date = date.value; render(); } });
    const nar = h("input", { value: p.narration, "aria-label": "البيان", onchange: () => { p.narration = nar.value; } });
    const rows = p.lines.map((l, i) => {
        const amt = h("input", { value: plain(l.amount), inputmode: "decimal", "aria-label": "المبلغ", onchange: () => { l.amount = parseMoney(amt.value) ?? 0; render(); } });
        const side = h("select", { "aria-label": "الجانب", onchange: () => { l.side = side.value; render(); } }, h("option", { value: "debit" }, "منه (مدين)"), h("option", { value: "credit" }, "له (دائن)"));
        side.value = l.side;
        return [side, acctSelect(l.accountCode, (v) => { l.accountCode = v; render(); }), amt,
            p.info?.explanations[i] ?? "", h("button", { class: "dng", onclick: () => { p.lines.splice(i, 1); render(); } }, "حذف السطر")];
    });
    const guard = (fn) => () => { if (busy)
        return; busy = true; try {
        fn();
    }
    finally {
        busy = false;
    } };
    const draft = () => { const r = saveDraft(ws, { id: p.id, date: p.date, narration: p.narration, lines: p.lines, originalText: p.text }); if (!r.ok) {
        notice = r.errors.join("، ");
        render();
        return false;
    } ws = r.value; return true; };
    return h("div", { class: "card" }, h("h2", {}, "مراجعة القيد"), h("p", {}, h("b", {}, "النص الأصلي: "), p.text), p.info && h("p", { class: "mu" }, `القاعدة: ${p.info.ruleLabel} | الكلمات المطابقة: ${p.info.matchedPhrases.join("، ")} | ${p.info.policyNote}${p.info.party ? " | الطرف: " + p.info.party : ""}`), ...(p.info?.warnings ?? []).map((w) => h("p", { class: "wa" }, "⚠ " + w)), h("div", { class: "row" }, h("label", {}, "التاريخ", date), h("label", {}, "البيان", nar)), tbl(["الجانب", "الحساب", "المبلغ", "لماذا؟", ""], rows), h("div", { class: "row" }, h("button", { onclick: () => { p.lines.push({ accountCode: ws.accounts.find((a) => a.active)?.code ?? "", side: "debit", amount: 0 }); render(); } }, "إضافة سطر"), h("span", {}, `مدين ${money(t.debit)} | دائن ${money(t.credit)}`), h("b", { class: errs.length ? "er" : "ok" }, errs.length ? "غير جاهز للترحيل" : "متوازن ✔")), errs.length ? h("ul", { class: "er" }, ...errs.map((e) => h("li", {}, e))) : null, notice && h("p", { class: "er" }, notice), h("div", { class: "row" }, h("button", { onclick: guard(() => { if (draft()) {
            pending = parsed = null;
            notice = "";
            void persist();
            go("journal");
        } }) }, "حفظ كمسودة"), h("button", { class: "pri", onclick: guard(() => {
            if (errs.length || !draft())
                return;
            const r = postEntry(ws, p.id);
            if (!r.ok) {
                notice = r.errors.join("، ");
                render();
                return;
            }
            commit(r.value);
            pending = parsed = null;
            lastText = "";
            go("journal");
        }) }, "اعتماد وترحيل"), h("button", { onclick: () => { pending = parsed = null; render(); } }, "إلغاء")));
}
function journal() {
    const q = h("input", { value: jf.q, "aria-label": "بحث", placeholder: "بحث بالبيان أو الرقم", onchange: () => { jf.q = q.value; render(); } });
    const f = h("input", { type: "date", value: jf.from, "aria-label": "من تاريخ", onchange: () => { jf.from = f.value; render(); } });
    const t = h("input", { type: "date", value: jf.to, "aria-label": "إلى تاريخ", onchange: () => { jf.to = t.value; render(); } });
    const list = [...ws.entries].filter((e) => (!jf.q || e.narration.includes(jf.q) || String(e.number) === jf.q || (e.originalText ?? "").includes(jf.q))
        && (!jf.from || e.date >= jf.from) && (!jf.to || e.date <= jf.to))
        .sort((a, b) => a.date.localeCompare(b.date) || (a.number ?? 1e9) - (b.number ?? 1e9));
    const rows = [];
    for (const e of list) {
        const d = e.lines.filter((l) => l.side === "debit"), c = e.lines.filter((l) => l.side === "credit");
        const tag = e.status === "draft" ? " (مسودة)" : e.reversedBy ? " (معكوس)" : "";
        rows.push([e.date, h("b", {}, e.narration + tag), "", "", e.number ? String(e.number) : "—", actions(e.id, e.status, !!e.reversedBy || !!e.reversalOf)]);
        if (d.length > 1)
            rows.push(["", "من مذكورين", "", "", "", ""]);
        for (const l of d)
            rows.push(["", `من حـ/ ${accName(l.accountCode)}`, money(l.amount), "", "", ""]);
        if (c.length > 1)
            rows.push(["", "إلى مذكورين", "", "", "", ""]);
        for (const l of c)
            rows.push(["", `إلى حـ/ ${accName(l.accountCode)}`, "", money(l.amount), "", ""]);
        if (e.originalText)
            rows.push(["", h("span", { class: "mu" }, "النص الأصلي: " + e.originalText), "", "", "", ""]);
        const tt = totals(e.lines);
        if (tt.debit !== tt.credit)
            rows.push(["", h("b", { class: "er" }, "⚠ القيد غير متوازن"), "", "", "", ""]);
    }
    return h("section", {}, h("h2", {}, "دفتر اليومية"), h("div", { class: "row noprint" }, q, h("label", {}, "من", f), h("label", {}, "إلى", t), h("button", { onclick: () => window.print() }, "طباعة / PDF"), h("button", { onclick: () => download("journal.csv", "\uFEFF" + ["التاريخ,الرقم,البيان,الحساب,مدين,دائن", ...list.filter((e) => e.status === "posted").flatMap((e) => e.lines.map((l) => [e.date, e.number ?? "", e.narration, accName(l.accountCode), l.side === "debit" ? plain(l.amount) : "", l.side === "credit" ? plain(l.amount) : ""].map(csvCell).join(",")))].join("\r\n"), "text/csv;charset=utf-8") }, "تصدير CSV")), list.length ? h("div", { class: "card" }, tbl(["التاريخ", "البيان", "منه (مدين)", "له (دائن)", "رقم القيد", ""], rows.map((r) => r.map((x, i) => i === 2 || i === 3 ? h("span", { class: "n" }, x) : x))))
        : h("div", { class: "card mu" }, "لا توجد قيود مطابقة."));
}
function actions(id, status, locked) {
    const box = h("div", { class: "row noprint" });
    if (status === "draft") {
        box.append(h("button", { onclick: () => { const r = postEntry(ws, id); if (r.ok)
                commit(r.value);
            else
                notice = r.errors.join("، "); if (!r.ok)
                alert(notice); render(); } }, "ترحيل"), h("button", { class: "dng", onclick: () => { if (confirm("حذف المسودة؟")) {
                const r = deleteDraft(ws, id);
                if (r.ok)
                    commit(r.value);
                render();
            } } }, "حذف"));
    }
    else if (!locked) {
        box.append(h("button", { class: "dng", onclick: () => {
                if (!confirm("سيُنشأ قيد عكسي مرتبط بالأصل. متابعة؟"))
                    return;
                const r = reverseEntry(ws, id, new Date().toISOString().slice(0, 10), crypto.randomUUID());
                if (r.ok)
                    commit(r.value);
                else
                    alert(r.errors.join("، "));
                render();
            } }, "عكس القيد"));
    }
    return box;
}
function ledger() {
    const sel = acctSelect(lf.code, (v) => { lf.code = v; render(); });
    const f = h("input", { type: "date", value: lf.from, "aria-label": "من", onchange: () => { lf.from = f.value; render(); } });
    const t = h("input", { type: "date", value: lf.to, "aria-label": "إلى", onchange: () => { lf.to = t.value; render(); } });
    const L = ledgerFor(ws, lf.code, lf.from || undefined, lf.to || undefined);
    const body = [];
    if (L) {
        const link = (n, s) => h("a", { href: "#", onclick: (e) => { e.preventDefault(); jf = { q: String(n), from: "", to: "" }; go("journal"); } }, s);
        const D = [], C = [];
        if (L.opening.amount)
            (L.opening.side === "debit" ? D : C).push({ d: lf.from, desc: "رصيد منقول (افتتاحي)", amt: L.opening.amount });
        for (const l of L.lines)
            (l.debit ? D : C).push({ d: l.date, desc: link(l.entryNumber, `${l.narration} (قيد ${l.entryNumber})`), amt: l.debit || l.credit });
        if (L.tAccount.carriedDown.amount)
            (L.tAccount.carriedDown.side === "debit" ? D : C).push({ d: lf.to, desc: "رصيد مرحل", amt: L.tAccount.carriedDown.amount });
        const n = Math.max(D.length, C.length), cell = (x) => x ? [x.d, x.desc, h("span", { class: "n" }, money(x.amt))] : ["", "", ""];
        const rows = Array.from({ length: n }, (_, i) => [...cell(D[i]), ...cell(C[i])]);
        rows.push(["", h("b", {}, "الإجمالي"), h("b", {}, money(L.tAccount.debitTotal)), "", h("b", {}, "الإجمالي"), h("b", {}, money(L.tAccount.creditTotal))]);
        body.push(h("div", { class: "card" }, h("h2", { class: "tdir" }, `${L.account.nameAr}`), h("div", { class: "tdir" }, tbl(["التاريخ", "منه — البيان", "المبلغ", "التاريخ", "له — البيان", "المبلغ"], rows)), h("p", {}, `الرصيد الختامي: ${bal(L.closing)} — (طبيعة الحساب ${sideAr(L.account.normal)})`), L.closing.amount ? h("p", { class: "mu" }, `الرصيد المنقول للفترة التالية: ${money(L.closing.amount)} على جانب ${sideAr(L.closing.side)}.`) : null, h("h2", {}, "الرصيد الجاري"), L.lines.length ? tbl(["التاريخ", "البيان", "الرصيد"], L.lines.map((l) => [l.date, l.narration, bal(l.balance)])) : h("p", { class: "mu" }, "لا حركة في الفترة.")));
    }
    return h("section", {}, h("h2", {}, "دفتر الأستاذ"), h("div", { class: "row noprint" }, h("label", {}, "الحساب", sel), h("label", {}, "من", f), h("label", {}, "إلى", t), h("button", { onclick: () => window.print() }, "طباعة / PDF")), ...body);
}
function trial() {
    const t = h("input", { type: "date", value: tf.to, "aria-label": "حتى تاريخ", onchange: () => { tf.to = t.value; render(); } });
    const z = h("input", { type: "checkbox", onchange: () => { tf.zero = z.checked; render(); } });
    z.checked = tf.zero;
    const tb = trialBalance(ws, tf.to || undefined, tf.zero), rc = reconcile(ws, tf.to || undefined);
    const rows = tb.rows.map((r) => [r.code, h("a", { href: "#", onclick: (e) => { e.preventDefault(); lf.code = r.code; go("ledger"); } }, r.nameAr),
        r.debit ? money(r.debit) : "", r.credit ? money(r.credit) : ""]);
    rows.push(["", h("b", {}, "الإجمالي"), h("b", {}, money(tb.totalDebit)), h("b", {}, money(tb.totalCredit))]);
    return h("section", {}, h("h2", {}, "ميزان المراجعة"), h("div", { class: "row noprint" }, h("label", {}, "حتى تاريخ", t), h("label", {}, z, "إظهار الأرصدة الصفرية"), h("button", { onclick: () => window.print() }, "طباعة / PDF"), h("button", { onclick: () => download("trial-balance.csv", "\uFEFF" + ["الرمز,الحساب,مدين,دائن", ...tb.rows.map((r) => [r.code, r.nameAr, plain(r.debit), plain(r.credit)].map(csvCell).join(","))].join("\r\n"), "text/csv;charset=utf-8") }, "تصدير CSV")), h("div", { class: "card" }, tb.rows.length ? tbl(["الرمز", "الحساب", "مدين", "دائن"], rows) : h("p", { class: "mu" }, "لا أرصدة مرحّلة بعد."), h("p", { class: tb.balanced && rc.ok ? "ok" : "er" }, tb.balanced && rc.ok ? "✔ الميزان متوازن ومطابق لليومية والأستاذ" : `✖ فرق ${money(tb.difference)}`), h("p", { class: "wa" }, "تنبيه: توازن الميزان لا يثبت صحة كل القيود (قد توجد أخطاء متكافئة أو حسابات خاطئة).")));
}
function chart() {
    const used = new Set(postedEntries(ws).flatMap((e) => e.lines.map((l) => l.accountCode)));
    const code = h("input", { placeholder: "الرمز", "aria-label": "رمز الحساب" }), name = h("input", { placeholder: "اسم الحساب", "aria-label": "اسم الحساب" });
    const type = h("select", { "aria-label": "النوع" }, ...["asset", "liability", "equity", "revenue", "expense"].map((x) => h("option", { value: x }, ({ asset: "أصول", liability: "خصوم", equity: "حقوق ملكية", revenue: "إيرادات", expense: "مصروفات" })[x])));
    const normal = h("select", { "aria-label": "الطبيعة" }, h("option", { value: "debit" }, "مدين"), h("option", { value: "credit" }, "دائن"));
    const rows = ws.accounts.map((a) => [a.code, a.nameAr, a.type, sideAr(a.normal), a.active ? "نشط" : "غير نشط", h("div", { class: "row" }, h("button", { onclick: () => { commit({ ...ws, accounts: ws.accounts.map((x) => x.code === a.code ? { ...x, active: !x.active } : x) }); render(); } }, a.active ? "تعطيل" : "تفعيل"), canDeleteAccount(a.code, used) ? h("button", { class: "dng", onclick: () => { if (confirm("حذف الحساب؟")) {
                commit({ ...ws, accounts: ws.accounts.filter((x) => x.code !== a.code) });
                render();
            } } }, "حذف") : h("span", { class: "mu" }, "مستخدم — تعطيل فقط"))]);
    return h("section", {}, h("h2", {}, "دليل الحسابات"), h("p", { class: "mu" }, "دليل تعليمي قابل للتعديل وليس دليلًا عالميًا."), h("div", { class: "card" }, h("div", { class: "row" }, code, name, type, normal, h("button", { class: "pri", onclick: () => {
            const next = [...ws.accounts, { code: code.value.trim(), nameAr: name.value.trim(), type: type.value, normal: normal.value, active: true }];
            const e = validateChart(next);
            if (e.length) {
                alert(e[0]);
                return;
            }
            commit({ ...ws, accounts: next });
            render();
        } }, "إضافة حساب"))), h("div", { class: "card" }, tbl(["الرمز", "الاسم", "النوع", "الطبيعة", "الحالة", ""], rows)));
}
function reports() {
    const nat = (code) => { const l = ledgerFor(ws, code); return l.closing.side === l.account.normal ? l.closing.amount : -l.closing.amount; };
    const grp = (t) => ws.accounts.filter((a) => a.type === t).map((a) => ({ a, v: nat(a.code) })).filter((x) => x.v !== 0);
    const sum = (g) => g.reduce((s, x) => s + x.v, 0);
    const rev = grp("revenue"), exp = grp("expense"), ast = grp("asset"), lia = grp("liability"), eq = grp("equity");
    const ni = sum(rev) - sum(exp);
    const part = (title, g) => [[h("b", {}, title), ""], ...g.map((x) => [x.a.nameAr, money(x.v)])];
    const meta = h("p", { class: "mu" }, `العملة: ${ws.currency} | تاريخ الإنشاء: ${new Date().toLocaleString("ar-EG")} | المخزون: ${ws.policy.inventory === "periodic" ? "جرد دوري" : "جرد مستمر"} | حتى آخر قيد مرحّل`);
    const empty = postedEntries(ws).length === 0;
    const okBs = sum(ast) === sum(lia) + sum(eq) + ni;
    return h("section", {}, h("h2", {}, "القوائم المالية"), meta, h("button", { class: "noprint", onclick: () => window.print() }, "طباعة / PDF"), empty ? h("div", { class: "card mu" }, "لا قيود مرحّلة بعد.") : h("div", {}, h("div", { class: "card" }, h("h2", {}, "قائمة الدخل"), tbl(["البند", "المبلغ"], [...part("الإيرادات", rev), ...part("المصروفات", exp), [h("b", {}, ni >= 0 ? "صافي الربح" : "صافي الخسارة"), h("b", {}, money(ni))]]), h("p", { class: "mu" }, "الإيرادات والمصروفات تُصنَّف حسب نوع الحساب في الدليل؛ لا يوجد قيد إقفال آلي. مردودات المبيعات والخصومات تُحتسب كحسابات عكسية بحسب طبيعتها.")), h("div", { class: "card" }, h("h2", {}, "قائمة المركز المالي"), tbl(["البند", "المبلغ"], [...part("الأصول", ast), [h("b", {}, "إجمالي الأصول"), h("b", {}, money(sum(ast)))],
        ...part("الخصوم", lia), ...part("حقوق الملكية", eq), ["صافي ربح/خسارة الفترة", money(ni)], [h("b", {}, "إجمالي الخصوم وحقوق الملكية"), h("b", {}, money(sum(lia) + sum(eq) + ni))]]), h("p", { class: okBs ? "ok" : "er" }, okBs ? "✔ الأصول = الخصوم + حقوق الملكية" : "✖ المعادلة المحاسبية غير متوازنة — راجع تصنيف الحسابات"))));
}
function calculator() {
    const a = h("input", { value: calc.amount, inputmode: "decimal", "aria-label": "المبلغ", onchange: () => { calc.amount = a.value; } });
    const r = h("input", { value: calc.rate, inputmode: "decimal", "aria-label": "النسبة %", onchange: () => { calc.rate = r.value; } });
    const m = h("select", { "aria-label": "العملية", onchange: () => { calc.mode = m.value; render(); } }, ...[["trade", "خصم تجاري"], ["cash", "خصم نقدي"], ["tax", "ضريبة (بنسبة تُدخلها)"], ["pct", "نسبة مئوية من مبلغ"]].map(([v, t]) => h("option", { value: v }, t)));
    m.value = calc.mode;
    const e = h("input", { type: "checkbox", onchange: () => { calc.eligible = e.checked; } });
    e.checked = calc.eligible;
    return h("section", {}, h("h2", {}, "الآلة الحاسبة"), h("p", { class: "mu" }, "حساب دقيق بالقروش بدون تقريب مخفي (التقريب لأقرب قرش نصف-لأعلى عند الحاجة). بياناتك الحالية لا تتأثر."), h("div", { class: "card" }, h("div", { class: "row" }, h("label", {}, "المبلغ", a), h("label", {}, "النسبة %", r), h("label", {}, "العملية", m), calc.mode === "cash" && h("label", {}, e, "شروط الخصم النقدي متحققة فعلًا"), h("button", { class: "pri", onclick: () => {
            calc.amount = a.value;
            calc.rate = r.value;
            const amt = parseMoney(calc.amount), bp = parseRateBp(calc.rate);
            if (amt === null || bp === null) {
                calc.out = "مدخلات غير صالحة (رقم موجب بحد أقصى خانتين عشريتين، والنسبة 0–100).";
                render();
                return;
            }
            if (calc.mode === "trade") {
                const x = tradeDiscount(amt, bp);
                calc.out = `الإجمالي ${money(x.gross)} − الخصم ${money(x.discount)} = الصافي ${money(x.net)}`;
            }
            else if (calc.mode === "cash") {
                const x = cashDiscount(amt, bp, calc.eligible);
                calc.out = `${calc.eligible ? "" : "لم تتحقق الشروط → لا خصم. "}الصافي ${money(x.gross)} − الخصم ${money(x.discount)} = ${money(x.net)}`;
            }
            else if (calc.mode === "tax") {
                const tx = applyRate(amt, bp);
                calc.out = `المبلغ ${money(amt)} + الضريبة ${money(tx)} = ${money(amt + tx)} (أداة تعليمية وليست استشارة ضريبية)`;
            }
            else
                calc.out = `${calc.rate}% من ${money(amt)} = ${money(applyRate(amt, bp))}`;
            render();
        } }, "احسب")), calc.out && h("p", { role: "status" }, h("b", {}, calc.out))));
}
function backup() {
    const file = h("input", { type: "file", accept: "application/json,.json", "aria-label": "ملف النسخة الاحتياطية" });
    return h("section", {}, h("h2", {}, "النسخ الاحتياطي والإعدادات"), h("div", { class: "card" }, h("p", {}, "بياناتك محفوظة محليًا في هذا المتصفح فقط ولا تُرسل لأي خادم. مسح بيانات المتصفح أو تغيير الجهاز قد يفقدها — صدّر نسخة بانتظام."), h("div", { class: "row" }, h("button", { class: "pri", onclick: () => download(`mizan-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ schema: 1, ws }), "application/json") }, "تصدير نسخة JSON"))), h("div", { class: "card" }, h("h2", {}, "استيراد نسخة"), file, h("div", { class: "row" }, h("button", { onclick: async () => {
            const f = file.files?.[0];
            if (!f) {
                alert("اختر ملفًا أولًا");
                return;
            }
            const w = checkBackup(await f.text());
            if (typeof w === "string") {
                alert("رفض الاستيراد: " + w);
                return;
            }
            if (!confirm(`سيُستبدل كل بيانات المساحة الحالية (${w.entries.length} قيد في الملف). ستُنزَّل نسخة من بياناتك الحالية أولًا. متابعة؟`))
                return;
            download("mizan-before-import.json", JSON.stringify({ schema: 1, ws }), "application/json");
            commit(w);
            go("dash");
        } }, "استيراد واستبدال"))));
}
function help() {
    const items = [
        ["منه / له", "«منه» = الطرف المدين (يسار الحساب)، «له» = الطرف الدائن (يمين). كل قيد: مجموع المدين = مجموع الدائن."],
        ["قراءة القيد", "من حـ/ البنك — إلى حـ/ رأس المال: البنك زاد (مدين) ورأس المال زاد (دائن). عند تعدد الأطراف يُكتب «من مذكورين» أو «إلى مذكورين» وتُعرض التفاصيل تحته."],
        ["الترحيل لدفتر الأستاذ", "كل سطر في القيد المرحّل ينتقل لحسابه. المسودات لا تؤثر على الأستاذ ولا الميزان."],
        ["حساب T والرصيد", "الحسابات المدينة بطبيعتها (أصول، مصروفات) رصيدها العادي مدين؛ الدائنة (خصوم، حقوق ملكية، إيرادات) رصيدها دائن. يُوضع الرصيد المرحّل على الجانب الأقل ليتساوى الجانبان، ثم يُنقل كرصيد منقول للفترة التالية."],
        ["ميزان المراجعة", "يجمع أرصدة الحسابات: كل رصيد في جانب واحد. توازنه لا يثبت خلو القيود من الأخطاء."],
        ["الخصم التجاري والنقدي", "التجاري يُخصم من الفاتورة ويُسجَّل الصافي. النقدي مرتبط بشروط السداد ولا يُطبَّق إلا إذا تحققت فعلًا."],
        ["الجرد الدوري والمستمر", "الدوري: الشراء في حساب المشتريات. المستمر: الشراء في المخزون ويحتاج تكلفة المبيعات عند البيع. لا يُخلط بينهما."],
        ["لماذا أسأل عن توضيح؟", "عندما يتغير القيد بحسب معلومة غير مذكورة (مثل حالة الشيك: أُودع بالبنك أم تحت التحصيل؟) لا يخمّن البرنامج."],
    ];
    return h("section", {}, h("h2", {}, "المساعدة"), ...items.map(([t, b]) => h("div", { class: "card" }, h("b", {}, t), h("p", {}, b))));
}
// ---------- shell ----------
function render() {
    const root = document.getElementById("root");
    const prevStatus = document.getElementById("st")?.textContent ?? "";
    const view = { dash, analyze, journal, ledger, trial, chart, reports, calc: calculator, backup, help }[sec]();
    const theme = document.documentElement.dataset.theme === "light";
    root.replaceChildren(h("div", { class: "app" }, h("nav", { "aria-label": "التنقل الرئيسي" }, h("h1", {}, "الميزان — Mizan"), ...NAV.map(([k, t]) => h("button", { class: k === sec ? "on" : "", "aria-current": k === sec ? "page" : "false", onclick: () => go(k) }, t))), h("main", {}, h("header", { class: "top" }, h("span", { id: "st", role: "status", class: "mu" }, prevStatus), h("button", { onclick: () => { const d = document.documentElement; d.dataset.theme = theme ? "dark" : "light"; try {
            localStorage.setItem("mizan-theme", d.dataset.theme);
        }
        catch { /* ignore */ } render(); } }, theme ? "الوضع الداكن" : "الوضع الفاتح")), notice && sec !== "analyze" ? h("p", { class: "wa" }, notice) : null, view)));
}
try {
    const t = localStorage.getItem("mizan-theme");
    if (t === "light" || t === "dark")
        document.documentElement.dataset.theme = t;
}
catch { /* ignore */ }
void restore().then(() => { render(); say("✔ جاهز"); });
