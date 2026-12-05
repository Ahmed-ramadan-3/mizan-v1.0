import { BOOK_FILE, BOOK_RULES, BOOK_TITLE, RULES, PARSER_RULE_SOURCES, detectConflicts, differenceTool, discountTool, evalExpr, exportCustomRules, importCustomRules, explainEntry, markupMarginTool, percentChangeTool, priceFromCostTool, ratioTool, searchRules, simpleInterestTool, compoundInterestTool, validateCustomRule, vatTool, removeByIds, } from "../domain/index.js";
import { dm, download, h } from "./dom.js";
const TOOLS = [
    { id: "vatx", label: "ضريبة على مبلغ بدون ضريبة", fields: [["a", "المبلغ بدون ضريبة"], ["r", "نسبة الضريبة %"]], run: (f) => vatTool("exclusive", f.a ?? "", f.r ?? "") },
    { id: "vati", label: "استخراج الضريبة من إجمالي شامل", fields: [["a", "الإجمالي شامل الضريبة"], ["r", "نسبة الضريبة %"]], run: (f) => vatTool("inclusive", f.a ?? "", f.r ?? "") },
    { id: "disc", label: "خصم تجاري", fields: [["a", "السعر"], ["r", "نسبة الخصم %"]], run: (f) => discountTool(f.a ?? "", f.r ?? "") },
    { id: "mm", label: "Markup و Margin من التكلفة والسعر", fields: [["a", "التكلفة"], ["b", "سعر البيع"]], run: (f) => markupMarginTool(f.a ?? "", f.b ?? "") },
    { id: "pmk", label: "سعر البيع من التكلفة + Markup", fields: [["a", "التكلفة"], ["r", "Markup %"]], run: (f) => priceFromCostTool(f.a ?? "", f.r ?? "", "markup") },
    { id: "pmg", label: "سعر البيع من التكلفة + Margin", fields: [["a", "التكلفة"], ["r", "Margin %"]], run: (f) => priceFromCostTool(f.a ?? "", f.r ?? "", "margin") },
    { id: "si", label: "فائدة بسيطة", fields: [["a", "الأصل"], ["r", "المعدل السنوي %"], ["n", "المدة بالأشهر"]], run: (f) => simpleInterestTool(f.a ?? "", f.r ?? "", f.n ?? "") },
    { id: "ci", label: "فائدة مركبة", fields: [["a", "الأصل"], ["r", "معدل الفترة %"], ["n", "عدد الفترات"]], run: (f) => compoundInterestTool(f.a ?? "", f.r ?? "", f.n ?? "") },
    { id: "pc", label: "نسبة التغير", fields: [["a", "القيمة القديمة"], ["b", "القيمة الجديدة"]], run: (f) => percentChangeTool(f.a ?? "", f.b ?? "") },
    { id: "ra", label: "نسبة (أول ÷ ثاني)", fields: [["a", "الأول"], ["b", "الثاني"], ["d", "خانات العرض (0-4)"]], run: (f) => ratioTool(f.a ?? "", f.b ?? "", Number(f.d || "2")) },
    { id: "df", label: "فرق بين رصيدين (مطابقة)", fields: [["a", "الرصيد الأول"], ["b", "الرصيد الثاني"]], run: (f) => differenceTool(f.a ?? "", f.b ?? "") },
];
export function calcView(c) {
    const k = c.st.calc;
    const tabs = h("div", { class: "row" }, ...[["calc", "الحاسبة"], ["tools", "أدوات المحاسب"], ["history", `السجل (${c.op.calcHistory.length})`]].map(([id, t]) => h("button", { class: k.tab === id ? "on" : "", onclick: () => { k.tab = id; c.render(); } }, t)));
    return h("section", {}, h("h2", {}, "الآلة الحاسبة"), h("p", { class: "mu" }, `سجل هذه الحاسبة خاص بعملية «${c.op.title}» ولا يؤثر على القيود.`), tabs, k.tab === "calc" ? basic(c) : k.tab === "tools" ? tools(c) : history(c));
}
function basic(c) {
    const k = c.st.calc;
    const disp = h("input", { class: "disp", value: k.expr, "aria-label": "العملية", inputmode: "decimal", oninput: () => { k.expr = disp.value; } });
    const msg = h("p", { role: "status", class: "mu" }, k.shown);
    const set = (v) => { k.expr = v; disp.value = v; };
    const equals = () => {
        const r = evalExpr(k.expr);
        if (!r.ok) {
            k.shown = r.error;
            msg.textContent = r.error;
            msg.className = "er";
            return;
        }
        k.shown = `${k.expr} = ${r.text}`;
        msg.textContent = k.shown;
        msg.className = "ok";
        if (k.save)
            c.updateOp((o) => ({ ...o, calcHistory: [...o.calcHistory, { id: c.uid(), expr: k.expr, result: r.text, at: c.now() }] }));
        set(r.text);
    };
    const memVal = () => { const r = evalExpr(k.expr); return r.ok ? r.value : null; };
    const press = (t) => {
        if (t === "C") {
            set("");
            k.shown = "";
            msg.textContent = "";
        }
        else if (t === "⌫")
            set(k.expr.slice(0, -1));
        else if (t === "=")
            equals();
        else if (t === "±")
            set(k.expr ? `-(${k.expr})` : "");
        else if (t === "x²")
            set(k.expr ? `(${k.expr})^2` : "");
        else if (t === "1/x")
            set(k.expr ? `1/(${k.expr})` : "");
        else if (t === "√")
            set(k.expr + "√(");
        else if (t === "MC") {
            k.mem = 0;
            msg.textContent = "الذاكرة صُفِّرت";
        }
        else if (t === "MR")
            set(k.expr + String(k.mem));
        else if (t === "M+" || t === "M-") {
            const v = memVal();
            if (v === null) {
                msg.textContent = "أكمل العملية أولًا";
                return;
            }
            k.mem += t === "M+" ? v : -v;
            msg.textContent = `الذاكرة: ${k.mem}`;
        }
        else
            set(k.expr + t);
    };
    disp.addEventListener("keydown", (e) => { if (e.key === "Enter") {
        e.preventDefault();
        equals();
    } });
    const rows = [["MC", "MR", "M+", "M-", "⌫"], ["√", "x²", "1/x", "(", ")"], ["7", "8", "9", "÷", "C"], ["4", "5", "6", "×", "%"], ["1", "2", "3", "−", "±"], ["0", ".", "^", "+", "="]];
    const save = h("input", { type: "checkbox", onchange: () => { k.save = save.checked; } });
    save.checked = k.save;
    return h("div", { class: "card" }, disp, msg, h("div", { class: "keys" }, ...rows.flat().map((t) => h("button", { class: t === "=" ? "pri" : "", onclick: () => press(t) }, t))), h("label", {}, save, "حفظ النتائج في سجل العملية"));
}
function tools(c) {
    const k = c.st.calc;
    const tool = TOOLS.find((t) => t.id === k.tool) ?? TOOLS[0];
    const sel = h("select", { "aria-label": "الأداة", onchange: () => { k.tool = sel.value; k.f = {}; k.out = null; c.render(); } }, ...TOOLS.map((t) => h("option", { value: t.id }, t.label)));
    sel.value = tool.id;
    const inputs = tool.fields.map(([key, label]) => { const i = h("input", { value: k.f[key] ?? "", inputmode: "decimal", "aria-label": label, onchange: () => { k.f[key] = i.value; } }); return h("label", {}, label, i); });
    const out = k.out;
    const card = typeof out === "string" ? h("p", { class: "er", role: "alert" }, out) : out ? resultCard(c, out, tool.label) : null;
    return h("div", { class: "card" }, h("div", { class: "row" }, sel), h("div", { class: "row" }, ...inputs), h("button", { class: "pri", onclick: () => { const r = tool.run(k.f); k.out = r.ok ? r.r : r.error; c.render(); } }, "احسب"), card);
}
function resultCard(c, r, label) {
    return h("div", { class: "card" }, h("b", {}, "النتيجة: " + r.result), h("p", {}, h("b", {}, "المعادلة: "), r.formula), h("p", {}, h("b", {}, "المدخلات: "), r.inputs.join(" | ")), h("ul", { class: "mu" }, ...r.assumptions.map((a) => h("li", {}, a))), h("button", { onclick: () => { c.updateOp((o) => ({ ...o, calcHistory: [...o.calcHistory, { id: c.uid(), expr: label + " — " + r.inputs.join("، "), result: r.result, at: c.now() }] })); c.st.calc.out = null; c.render(); } }, "حفظ في سجل العملية"));
}
function history(c) {
    const h0 = c.op.calcHistory, sel = c.st.histSel;
    const all = h("input", { type: "checkbox", onchange: () => { h0.forEach((x) => (all.checked ? sel.add(x.id) : sel.delete(x.id))); c.render(); } });
    all.checked = h0.length > 0 && h0.every((x) => sel.has(x.id));
    const rows = h0.map((x) => {
        const cb = h("input", { type: "checkbox", "aria-label": "تحديد", onchange: () => { cb.checked ? sel.add(x.id) : sel.delete(x.id); } });
        cb.checked = sel.has(x.id);
        return h("tr", {}, h("td", {}, cb), h("td", {}, x.expr), h("td", {}, x.result), h("td", {}, h("div", { class: "row" }, h("button", { onclick: () => { c.st.calc.expr = x.expr; c.st.calc.tab = "calc"; c.render(); } }, "استخدام"), h("button", { onclick: () => { void navigator.clipboard?.writeText(x.result); } }, "نسخ"))));
    });
    return h("div", { class: "card" }, h("div", { class: "row" }, h("label", {}, all, "تحديد الكل"), h("button", { class: "dng", onclick: () => { if (!sel.size) {
            alert("لم تحدد شيئًا");
            return;
        } if (confirm(`حذف ${sel.size} عملية حسابية من سجل هذه العملية؟`)) {
            const ids = new Set(sel);
            c.updateOp((o) => ({ ...o, calcHistory: removeByIds(o.calcHistory, ids) }));
            sel.clear();
            c.render();
        } } }, "حذف المحدد"), h("button", { class: "dng", onclick: () => { if (h0.length && confirm("مسح كل سجل الحاسبة لهذه العملية؟")) {
            c.updateOp((o) => ({ ...o, calcHistory: [] }));
            sel.clear();
            c.render();
        } } }, "مسح الكل")), h0.length ? h("div", { class: "tw" }, h("table", {}, h("thead", {}, h("tr", {}, ...["", "العملية", "النتيجة", ""].map((x) => h("th", {}, x)))), h("tbody", {}, ...rows))) : h("p", { class: "mu" }, "السجل فارغ."));
}
// ---------- rules ----------
const srcLine = (s) => h("li", {}, h("a", { href: `${BOOK_FILE}#page=${s.page}`, target: "_blank", rel: "noopener" }, `${BOOK_FILE} — ص${s.page}`), ` — ${s.section}`);
export function rulesView(c) {
    const { st, op } = c;
    const q = h("input", { value: st.ruleQ, placeholder: "بحث: كلمة أو موضوع أو رقم صفحة", "aria-label": "بحث في القواعد", onchange: () => { st.ruleQ = q.value; c.render(); } });
    const kind = h("select", { "aria-label": "النوع", onchange: () => { st.ruleKind = kind.value; c.render(); } }, h("option", { value: "all" }, "الكل"), h("option", { value: "textbook" }, "من الكتاب"), h("option", { value: "app" }, "قواعد التطبيق"), h("option", { value: "custom" }, "مخصصة"));
    kind.value = st.ruleKind;
    const found = searchRules(st.ruleQ, BOOK_RULES, op.customRules);
    const book = found.book.filter((r) => st.ruleKind === "all" || r.kind === st.ruleKind);
    const cards = book.map((r) => h("div", { class: "card" }, h("b", {}, r.title), h("span", { class: "badge" }, r.kind === "textbook" ? "من الكتاب" : "قاعدة تطبيق"), h("span", { class: `badge ${r.confidence === "verified" ? "ok" : "wa"}` }, r.confidence === "verified" ? "مُتحقَّق منها" : "تحتاج مراجعة بشرية"), h("span", { class: "badge mu" }, `v${r.version}`), h("p", {}, r.description), r.debit !== "-" ? h("p", { class: "mu" }, `منه: ${r.debit} | له: ${r.credit} | الشرط: ${r.condition} | مثال: ${r.example}`) : null, r.sources.length ? h("ul", {}, ...r.sources.map(srcLine)) : h("p", { class: "mu" }, "ليست من الكتاب — قاعدة تشغيل في التطبيق.")));
    const parser = h("div", { class: "card" }, h("h2", {}, "قواعد المحلل الآلي (تفعيل/تعطيل لهذه العملية)"), ...RULES.map((r) => {
        const cb = h("input", { type: "checkbox", onchange: () => { const d = new Set(op.disabledRules); cb.checked ? d.delete(r.id) : d.add(r.id); c.updateOp((o) => ({ ...o, disabledRules: [...d] })); c.render(); } });
        cb.checked = !op.disabledRules.includes(r.id);
        const pages = [...new Set((PARSER_RULE_SOURCES[r.id] ?? []).flatMap((id) => BOOK_RULES.find((b) => b.id === id)?.sources.map((s) => `ص${s.page}`) ?? []))].join("، ");
        return h("div", { class: "row" }, h("label", {}, cb, r.label), h("span", { class: "mu" }, pages ? `المرجع: ${pages}` : ""));
    }), h("button", { onclick: () => { c.updateOp((o) => ({ ...o, disabledRules: [] })); c.render(); } }, "استعادة الافتراضي"));
    return h("section", {}, h("h2", {}, "قواعد المحاسبة"), h("p", { class: "mu" }, `المرجع: ${BOOK_TITLE}`), h("div", { class: "row" }, q, h("label", {}, "النوع", kind)), parser, ...(st.ruleKind === "custom" ? [] : cards), st.ruleKind === "textbook" || st.ruleKind === "app" ? null : customBlock(c, found.custom));
}
function customBlock(c, list) {
    const { op, st } = c;
    const editing = op.customRules.find((r) => r.id === st.editRule);
    const name = h("input", { value: editing?.name ?? "", placeholder: "اسم القاعدة", "aria-label": "اسم القاعدة" });
    const kw = h("input", { value: editing?.keywords.join("، ") ?? "", placeholder: "كلمات مفتاحية مفصولة بفاصلة", "aria-label": "الكلمات المفتاحية" });
    const note = h("input", { value: editing?.note ?? "", placeholder: "ملاحظة", "aria-label": "ملاحظة" });
    const opts = (v) => { const s = h("select", {}, ...c.ws.accounts.filter((a) => a.active).map((a) => h("option", { value: a.code }, `${a.code} — ${a.nameAr}`))); s.value = v; return s; };
    const dsel = opts(editing?.debitCode ?? "5299"), csel = opts(editing?.creditCode ?? "1101");
    const save = h("button", { class: "pri", onclick: () => {
            const keywords = kw.value.split(/[,،]/).map((x) => x.trim()).filter(Boolean);
            const draft = { name: name.value, keywords, debitCode: dsel.value, creditCode: csel.value };
            const errs = validateCustomRule(draft, c.ws.accounts);
            if (errs.length) {
                alert(errs.join("\n"));
                return;
            }
            const conf = detectConflicts({ keywords });
            let choice;
            if (conf.length) {
                choice = confirm(`تعارض مع قواعد الكتاب: ${conf.map((x) => x.title).join("، ")}.\nموافق = تُفضَّل قاعدتك المخصصة عند التطابق، إلغاء = تُفضَّل قاعدة الكتاب.`) ? "custom" : "textbook";
            }
            const now = c.now();
            const rule = { id: editing?.id ?? c.uid(), ...draft, description: "", note: note.value, version: (editing?.version ?? 0) + 1, enabled: editing?.enabled ?? true, ...(choice ? { conflictChoice: choice } : {}), createdAt: editing?.createdAt ?? now, updatedAt: now };
            c.updateOp((o) => ({ ...o, customRules: editing ? o.customRules.map((r) => (r.id === rule.id ? rule : r)) : [...o.customRules, rule] }));
            st.editRule = "";
            c.render();
        } }, editing ? "حفظ التعديل (إصدار جديد)" : "إضافة قاعدة");
    const file = h("input", { type: "file", accept: "application/json,.json", "aria-label": "استيراد قواعد" });
    return h("div", { class: "card" }, h("h2", {}, "قواعدي المخصصة"), h("p", { class: "mu" }, "قواعد وضعتَها بنفسك وليست من الكتاب؛ تُستخدم في المحلل بعد مراجعتك."), h("div", { class: "row" }, name, kw, h("label", {}, "منه", dsel), h("label", {}, "له", csel), note, save, editing ? h("button", { onclick: () => { st.editRule = ""; c.render(); } }, "إلغاء") : null), ...list.map((r) => h("div", { class: "row" }, h("b", {}, `${r.name} v${r.version}`), h("span", { class: "mu" }, `${r.keywords.join("، ")} → منه ${r.debitCode} / له ${r.creditCode}${r.conflictChoice ? ` (عند التعارض: ${r.conflictChoice === "custom" ? "المخصصة" : "الكتاب"})` : ""}`), h("button", { onclick: () => { c.updateOp((o) => ({ ...o, customRules: o.customRules.map((x) => (x.id === r.id ? { ...x, enabled: !x.enabled } : x)) })); c.render(); } }, r.enabled ? "تعطيل" : "تفعيل"), h("button", { onclick: () => { st.editRule = r.id; c.render(); } }, "تعديل"), h("button", { class: "dng", onclick: () => { if (confirm("حذف القاعدة؟")) {
            c.updateOp((o) => ({ ...o, customRules: o.customRules.filter((x) => x.id !== r.id) }));
            c.render();
        } } }, "حذف"))), h("div", { class: "row" }, h("button", { onclick: () => download("mizan-custom-rules.json", exportCustomRules(op.customRules), "application/json") }, "تصدير القواعد"), file, h("button", { onclick: async () => {
            const f = file.files?.[0];
            if (!f) {
                alert("اختر ملفًا");
                return;
            }
            const r = importCustomRules(await f.text(), c.ws.accounts);
            if (!r.ok) {
                alert("رفض الاستيراد: " + r.errors[0]);
                return;
            }
            const ids = new Set(op.customRules.map((x) => x.id));
            c.updateOp((o) => ({ ...o, customRules: [...o.customRules, ...r.value.filter((x) => !ids.has(x.id))] }));
            c.render();
        } }, "استيراد")));
}
// ---------- tutor + notes ----------
export function tutorView(c) {
    const { st, op, ws } = c;
    const q = h("input", { value: st.tutorQ, placeholder: "اسأل بكلمة: شيك، رصيد مرحل، ميزان، ص66…", "aria-label": "سؤال", onchange: () => { st.tutorQ = q.value; c.render(); } });
    const found = st.tutorQ ? searchRules(st.tutorQ, BOOK_RULES, op.customRules) : null;
    const es = h("select", { "aria-label": "اختر قيدًا", onchange: () => { st.tutorEntry = es.value; c.render(); } }, h("option", { value: "" }, "— اختر قيدًا من هذه العملية —"), ...ws.entries.map((e) => h("option", { value: e.id }, `${dm(e.date)} — ${e.narration}${e.status === "draft" ? " (مسودة)" : ""}`)));
    es.value = st.tutorEntry;
    const e = ws.entries.find((x) => x.id === st.tutorEntry);
    const ex = e ? explainEntry(ws.accounts, e) : null;
    const note = h("textarea", { rows: "2", "aria-label": "ملاحظة جديدة", placeholder: "ملاحظة خاصة بهذه العملية" });
    const nsel = st.noteSel;
    return h("section", {}, h("h2", {}, "المساعد المحاسبي"), h("p", { class: "mu" }, "شرح يعتمد على نفس قواعد المحرك وعلى صفحات الكتاب المذكورة — لا يخترع قواعد. ما لا يستطيع شرحه يقوله صراحة."), h("div", { class: "card" }, h("h2", {}, "ابحث في القواعد"), q, found ? h("div", {}, ...found.book.map((r) => h("div", {}, h("b", {}, r.title), h("p", {}, r.description), h("ul", {}, ...r.sources.map(srcLine)))), !found.book.length && !found.custom.length ? h("p", { class: "mu" }, "لم أجد قاعدة مطابقة في الكتاب أو قواعدك. جرّب كلمة أخرى أو رقم صفحة.") : null) : null), h("div", { class: "card" }, h("h2", {}, "اشرح لي هذا القيد"), es, ex ? h("div", {}, ...ex.lines.map((l) => h("p", {}, l.text)), ...ex.checks.map((x) => h("p", { class: "ok" }, x)), h("p", { class: "mu" }, "المراجع: "), h("ul", {}, ...ex.sources.map(srcLine)), ...ex.unresolved.map((x) => h("p", { class: "wa" }, "ملاحظة: " + x))) : null), h("div", { class: "card" }, h("h2", {}, "ملاحظاتي (لهذه العملية)"), note, h("div", { class: "row" }, h("button", { onclick: () => { if (!note.value.trim())
            return; c.updateOp((o) => ({ ...o, notes: [...o.notes, { id: c.uid(), text: note.value.trim(), at: c.now() }] })); c.render(); } }, "إضافة ملاحظة"), h("button", { class: "dng", onclick: () => { if (!nsel.size) {
            alert("لم تحدد شيئًا");
            return;
        } if (confirm(`حذف ${nsel.size} ملاحظة؟`)) {
            const ids = new Set(nsel);
            c.updateOp((o) => ({ ...o, notes: removeByIds(o.notes, ids) }));
            nsel.clear();
            c.render();
        } } }, "حذف المحدد")), ...op.notes.map((n) => { const cb = h("input", { type: "checkbox", "aria-label": "تحديد ملاحظة", onchange: () => { cb.checked ? nsel.add(n.id) : nsel.delete(n.id); } }); cb.checked = nsel.has(n.id); return h("div", { class: "row" }, cb, h("span", {}, n.text), h("span", { class: "mu" }, n.at.slice(0, 10))); })));
}
export function helpView() {
    const items = [
        ["منه / له", "«منه» = الطرف المدين و«له» = الطرف الدائن. في دفتر اليومية تظهر الأعمدة من اليمين: منه، له، البيان، التاريخ (ص66)."],
        ["القيد المركب", "عند تعدد الأطراف يُكتب «من مذكورين» أو «إلى مذكورين» (ص66)."],
        ["الخزينة والبنك", "النقدية تُسجَّل في «الخزينة». الشيك المسحوب على الشركة يُسجَّل في «البنك». الشيك المستلم: أُودع بالبنك، أو محتفظ به بالخزينة، أو أُرسل للتحصيل فيُسجَّل «شيكات برسم التحصيل» (ص107-110)."],
        ["حساب T", "المدين على اليمين بعبارة «إلى حـ/ ...» والدائن على اليسار بعبارة «من حـ/ ...». الرصيد يُوضع على الجانب الأقل «رصيد مرحل» ثم يُكتب «رصيد منقول» تحت الإجمالي (ص70، ص74)."],
        ["ميزان المراجعة", "شكلان: بالأرصدة فقط (ص86) وبالمجاميع والأرصدة (ص85). توازنه لا يثبت خلو القيود من الأخطاء."],
        ["العمليات", "كل عملية مساحة مستقلة (يومية وأستاذ وميزان وقواعد وحاسبة وملاحظات). القيد المرحّل لا يُحذف بل يُعكس."],
        ["الحاسبة", "تقبل الأرقام العربية والعمليات + − × ÷ ^ % √ والأقواس. أدوات المحاسب تعرض المعادلة والافتراضات ولا تكتب في اليومية."],
    ];
    return h("section", {}, h("h2", {}, "المساعدة"), ...items.map(([t, b]) => h("div", { class: "card" }, h("b", {}, t), h("p", {}, b))));
}
