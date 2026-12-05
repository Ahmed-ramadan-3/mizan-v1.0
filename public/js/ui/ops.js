import { closeOperation, createOperation, deleteOperation, exportApp, exportOperation, importOperation, migrateToV2, postedEntries, reconcile, setActive, setStatus, sortOperations, validateOpInput } from "../domain/index.js";
import { download, h, money, tbl, today } from "./dom.js";
const STATUS = { open: "مفتوحة", closed: "مغلقة", archived: "مؤرشفة" };
export function dashView(c) {
    const posted = postedEntries(c.ws), r = reconcile(c.ws);
    const drafts = c.ws.entries.filter((e) => e.status === "draft").length;
    const stat = (t, v) => h("div", { class: "card stat" }, t, h("b", {}, v));
    const last = [...posted].sort((a, b) => (b.number ?? 0) - (a.number ?? 0)).slice(0, 5);
    return h("section", {}, h("h2", {}, `العملية الحالية: ${c.op.title}`), h("p", { class: "mu" }, `${STATUS[c.op.status]} — من ${c.op.startDate}${c.op.endDate ? " إلى " + c.op.endDate : ""}${c.op.description ? " — " + c.op.description : ""}`), h("div", { class: "row" }, h("button", { class: "pri", onclick: () => { c.st.newOp = true; c.go("ops"); } }, "＋ عملية جديدة"), h("button", { onclick: () => c.go("ops") }, "كل العمليات"), h("button", { onclick: () => c.go("analyze") }, "قيد جديد")), h("div", { class: "grid" }, stat("قيود مرحّلة", String(posted.length)), stat("مسودات", String(drafts)), stat("إجمالي منه", money(r.journalDebit)), stat("إجمالي له", money(r.journalCredit))), h("div", { class: "card" }, h("h2", {}, "آخر النشاط"), last.length ? tbl(["رقم", "التاريخ", "البيان"], last.map((e) => [String(e.number), e.date, e.narration])) : h("p", { class: "mu" }, "لا توجد قيود في هذه العملية بعد.")), h("p", { class: "mu" }, `سياسة المخزون: ${c.ws.policy.inventory === "periodic" ? "الجرد الدوري" : "الجرد المستمر"} — العملة: ${c.ws.currency}`));
}
export function opsView(c) {
    const { st } = c;
    const title = h("input", { placeholder: "اسم العملية (مثال: شركة النور)", "aria-label": "اسم العملية" });
    const desc = h("input", { placeholder: "وصف (اختياري)", "aria-label": "الوصف" });
    const start = h("input", { type: "date", value: today(), "aria-label": "تاريخ البداية" });
    const end = h("input", { type: "date", "aria-label": "تاريخ النهاية (اختياري)" });
    const form = st.newOp ? h("div", { class: "card" }, h("h2", {}, "عملية جديدة (مساحة منفصلة تمامًا)"), h("div", { class: "row" }, title, desc, h("label", {}, "البداية", start), h("label", {}, "النهاية", end), h("button", { class: "pri", onclick: () => {
            const input = { title: title.value, description: desc.value, startDate: start.value, ...(end.value ? { endDate: end.value } : {}) };
            const e = validateOpInput(input);
            if (e.length) {
                alert(e.join("\n"));
                return;
            }
            const r = createOperation(c.app, c.uid(), input, c.now());
            if (!r.ok) {
                alert(r.errors.join("\n"));
                return;
            }
            st.newOp = false;
            c.setApp(r.value);
            c.go("dash");
        } }, "إنشاء"), h("button", { onclick: () => { st.newOp = false; c.render(); } }, "إلغاء"))) : null;
    const order = h("select", { "aria-label": "الترتيب", onchange: () => { st.opOrder = order.value; c.render(); } }, h("option", { value: "newest" }, "الأحدث أولًا"), h("option", { value: "oldest" }, "الأقدم أولًا"));
    order.value = st.opOrder;
    const card = (o) => h("div", { class: "card" }, h("b", {}, o.title + (o.id === c.app.activeId ? "  ← الحالية" : "")), h("span", { class: "badge" }, STATUS[o.status]), h("p", { class: "mu" }, `${o.startDate}${o.endDate ? " → " + o.endDate : ""} — ${o.workspace.entries.length} قيد — ${o.description}`), h("div", { class: "row" }, h("button", { class: "pri", onclick: () => { const r = setActive(c.app, o.id); if (r.ok)
            c.setApp(r.value); c.go("dash"); } }, "فتح"), o.status === "open" ? h("button", { onclick: () => { const d = prompt("تاريخ إغلاق العملية (YYYY-MM-DD)", today()); if (!d)
            return; const r = closeOperation(c.app, o.id, d, c.now()); if (r.ok)
            c.setApp(r.value);
        else
            alert(r.errors.join("\n")); c.render(); } }, "إغلاق") : null, o.status === "closed" ? h("button", { onclick: () => { c.setApp(setStatus(c.app, o.id, "open", c.now())); c.render(); } }, "إعادة فتح") : null, o.status !== "archived" ? h("button", { onclick: () => { c.setApp(setStatus(c.app, o.id, "archived", c.now())); c.render(); } }, "أرشفة") : h("button", { onclick: () => { c.setApp(setStatus(c.app, o.id, "open", c.now())); c.render(); } }, "استعادة"), h("button", { onclick: () => download(`mizan-${o.title}.json`, exportOperation(o), "application/json") }, "تصدير"), h("button", { class: "dng", onclick: () => {
            if (!confirm(`حذف العملية «${o.title}» وكل بياناتها نهائيًا؟ ستُنزَّل نسخة احتياطية أولًا.`))
                return;
            download(`mizan-${o.title}-deleted.json`, exportOperation(o), "application/json");
            const r = deleteOperation(c.app, o.id);
            if (r.ok)
                c.setApp(r.value);
            else
                alert(r.errors.join("\n"));
            c.render();
        } }, "حذف")));
    return h("section", {}, h("h2", {}, "العمليات"), h("p", { class: "mu" }, "كل عملية لها يومية وأستاذ وميزان وقواعد وسجل حاسبة وملاحظات خاصة بها، ولا تتأثر بغيرها."), h("div", { class: "row" }, h("button", { class: "pri", onclick: () => { st.newOp = true; c.render(); } }, "＋ عملية جديدة"), h("label", {}, "الترتيب", order)), form, ...sortOperations(c.app.operations, st.opOrder).map(card));
}
export function backupView(c) {
    const fileOp = h("input", { type: "file", accept: "application/json,.json", "aria-label": "ملف عملية" });
    const fileApp = h("input", { type: "file", accept: "application/json,.json", "aria-label": "نسخة كاملة" });
    return h("section", {}, h("h2", {}, "النسخ الاحتياطي"), h("div", { class: "card" }, h("p", {}, "بياناتك محفوظة محليًا في هذا المتصفح فقط ولا تُرسل لأي خادم. مسح بيانات المتصفح قد يفقدها — صدّر نسخة بانتظام."), h("div", { class: "row" }, h("button", { class: "pri", onclick: () => download(`mizan-all-${today()}.json`, exportApp(c.app), "application/json") }, "تصدير نسخة كاملة (كل العمليات)"), h("button", { onclick: () => download(`mizan-${c.op.title}-${today()}.json`, exportOperation(c.op), "application/json") }, "تصدير العملية الحالية فقط"))), h("div", { class: "card" }, h("h2", {}, "استيراد عملية"), h("p", { class: "mu" }, "تُضاف كعملية جديدة ولا تستبدل شيئًا. تقبل ملف عملية أو نسخة الإصدار الأول."), fileOp, h("div", { class: "row" }, h("button", { onclick: async () => {
            const f = fileOp.files?.[0];
            if (!f) {
                alert("اختر ملفًا أولًا");
                return;
            }
            const r = importOperation(c.app, await f.text(), c.uid(), c.now());
            if (!r.ok) {
                alert("رفض الاستيراد: " + r.errors.join("، "));
                return;
            }
            c.setApp(r.value);
            c.go("ops");
        } }, "استيراد كعملية جديدة"))), h("div", { class: "card" }, h("h2", {}, "استعادة نسخة كاملة"), h("p", { class: "wa" }, "تستبدل كل العمليات الحالية. تُنزَّل نسخة من بياناتك الحالية أولًا."), fileApp, h("div", { class: "row" }, h("button", { class: "dng", onclick: async () => {
            const f = fileApp.files?.[0];
            if (!f) {
                alert("اختر ملفًا أولًا");
                return;
            }
            let raw;
            try {
                raw = JSON.parse(await f.text());
            }
            catch {
                alert("الملف ليس JSON صالحًا");
                return;
            }
            const m = migrateToV2(raw, c.uid(), c.now());
            if (!m.ok) {
                alert("رفض الاستعادة: " + m.errors.join("، "));
                return;
            }
            if (!confirm(`سيُستبدل كل شيء بـ ${m.value.operations.length} عملية من الملف. متابعة؟`))
                return;
            download("mizan-before-restore.json", exportApp(c.app), "application/json");
            c.setApp(m.value);
            c.go("dash");
        } }, "استعادة واستبدال"))));
}
