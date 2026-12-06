import {
  initialState, getActive, updateOperation, migrateToV2, validateAppState, validateChart, validateEntry, canDeleteAccount, totals, postedEntries, saveDraft, postEntry,
  parseTransaction, parseCustomRule, normalizeArabic, findWords, ledgerFor, parseMoney,
  type AppState, type Workspace, type JournalLine, type ParseResult, type Proposal, type AccountType, type Side,
} from "../domain/index.js";
import type { Ctx, Nav } from "./ctx.js";
import { type Ch, h, money, plain, sideAr, tbl } from "./dom.js";
const accName = (code: string): string => ws.accounts.find((a) => a.code === code)?.nameAr ?? code;
import { journalView, ledgerView, trialView } from "./journal.js";
import { backupView, dashView, opsView } from "./ops.js";
import { calcView, helpView, rulesView, tutorView } from "./tools.js";
import { CREATOR } from "./brand.js";
import { startSplash } from "./splash.js";

type Sec = "dash" | "ops" | "analyze" | "journal" | "ledger" | "trial" | "chart" | "reports" | "rules" | "tutor" | "calc" | "backup" | "help";
const NAV: [Sec, string][] = [["dash", "نظرة عامة"], ["ops", "العمليات"], ["analyze", "محلل العمليات"], ["journal", "دفتر اليومية"], ["ledger", "دفتر الأستاذ"],
  ["trial", "ميزان المراجعة"], ["chart", "دليل الحسابات"], ["reports", "القوائم المالية"], ["rules", "قواعد المحاسبة"], ["tutor", "المساعد المحاسبي"],
  ["calc", "الآلة الحاسبة"], ["backup", "النسخ الاحتياطي"], ["help", "المساعدة"]];

const uid = (): string => crypto.randomUUID();
const nowIso = (): string => new Date().toISOString();
let app: AppState = initialState(uid(), nowIso());
let ws: Workspace = getActive(app).workspace;
let sec: Sec = "dash";
let year = new Date().getFullYear();
let lastText = "";
let parsed: ParseResult | null = null;
interface Pending { id: string; text: string; date: string; narration: string; lines: JournalLine[]; info?: Proposal }
let pending: Pending | null = null;
let notice = "";
let busy = false;
const st: Nav = {
  jf: { q: "", from: "", to: "" }, lf: { code: "1101", from: "", to: "", entry: "" }, tf: { to: "", zero: false, mode: "bal" },
  sel: new Set(), histSel: new Set(), noteSel: new Set(), opOrder: "newest", newOp: false, undo: null, undoMsg: "", msg: "",
  calc: { expr: "", mem: 0, tab: "calc", tool: "vatx", f: {}, out: null, save: true, shown: "" }, ruleQ: "", ruleKind: "all", editRule: "", tutorQ: "", tutorEntry: "",
};

const say = (t: string): void => { const e = document.getElementById("st"); if (e) e.textContent = t; };
function resetNav(): void { pending = null; parsed = null; st.sel.clear(); st.histSel.clear(); st.noteSel.clear(); st.undo = null; st.lf = { code: "1101", from: "", to: "", entry: "" }; st.tutorEntry = ""; st.editRule = ""; }
function setApp(a: AppState): void {
  const switched = a.activeId !== app.activeId;
  app = a; ws = getActive(a).workspace; if (switched) resetNav(); void persist();
}
function updateOp(fn: (o: import("../domain/index.js").Operation) => import("../domain/index.js").Operation): void { setApp(updateOperation(app, app.activeId, fn, nowIso())); }
const commit = (w: Workspace): void => updateOp((o) => ({ ...o, workspace: w }));
const go = (s: string): void => { sec = s as Sec; notice = ""; render(); };

// ---------- storage: key "app" (schema 2). The old v1 key "ws" is NEVER deleted → rollback-safe migration ----------
const idb = (): Promise<IDBDatabase> => new Promise((res, rej) => {
  const r = indexedDB.open("mizan", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("kv");
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const kvGet = (db: IDBDatabase, k: string): Promise<unknown> => new Promise((res, rej) => { const q = db.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
const kvPut = (db: IDBDatabase, k: string, v: unknown): Promise<void> => new Promise((res, rej) => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
async function persist(): Promise<void> {
  try { await kvPut(await idb(), "app", app); say("✔ تم الحفظ تلقائيًا في هذا المتصفح"); }
  catch { say("⚠ تعذّر الحفظ (قد تكون المساحة ممتلئة) — صدّر نسخة احتياطية الآن"); }
}
async function restore(): Promise<void> {
  try {
    const db = await idb();
    const v2 = await kvGet(db, "app");
    if (v2) {
      const m = migrateToV2(v2, uid(), nowIso());
      if (m.ok) { app = m.value; ws = getActive(app).workspace; return; }
      await kvPut(db, `app_corrupt_${Date.now()}`, v2); // keep the unreadable data instead of overwriting it
      notice = "بيانات محفوظة غير صالحة؛ حُفظت نسخة منها وبدأت مساحة جديدة. استورد نسخة احتياطية إن وجدت.";
      return;
    }
    const v1 = await kvGet(db, "ws");
    if (v1) {
      const m = migrateToV2({ schema: 1, ws: v1 && typeof v1 === "object" && "ws" in (v1 as object) ? (v1 as { ws: unknown }).ws : v1 }, uid(), nowIso());
      if (m.ok) { app = m.value; ws = getActive(app).workspace; await persist(); notice = "تم نقل بياناتك السابقة تلقائيًا إلى «العملية 1» بدون فقد."; }
      else notice = "تعذّر ترحيل البيانات القديمة: " + m.errors[0];
    }
  } catch { notice = "تعذّر فتح التخزين المحلي؛ ستعمل الجلسة بدون حفظ."; }
}

function analyzeText(text: string): ParseResult {
  const op = getActive(app);
  const base = { accounts: ws.accounts, fiscalYear: year, currency: ws.currency, inventory: ws.policy.inventory, disabledRules: op.disabledRules };
  const built = parseTransaction(text, base);
  const hits = op.customRules.filter((r) => r.enabled && findWords(normalizeArabic(text), r.keywords).length > 0);
  if (!hits.length) return built;
  const customs = hits.map((r) => parseCustomRule(text, r, base));
  const okC = customs.flatMap((r) => (r.status === "ok" ? [r.proposal] : []));
  const builtC = built.status === "ok" ? [built.proposal] : built.status === "ambiguous" ? built.candidates : [];
  let cands = [...builtC, ...okC];
  if (hits.some((r) => r.conflictChoice === "custom") && okC.length) cands = okC;
  else if (hits.some((r) => r.conflictChoice === "textbook") && builtC.length) cands = builtC;
  if (cands.length === 1) return { status: "ok", proposal: cands[0] as Proposal };
  if (cands.length > 1) return { status: "ambiguous", reason: "ينطبق أكثر من تفسير (قاعدة الكتاب و/أو قاعدة مخصصة)؛ اختر الصحيح.", candidates: cands };
  return built.status !== "unsupported" ? built : (customs.find((r) => r.status === "needs_clarification") ?? built);
}

function acctSelect(value: string, onchange: (v: string) => void): HTMLSelectElement {
  const s = h("select", { "aria-label": "الحساب", onchange: () => onchange(s.value) },
    ...ws.accounts.filter((a) => a.active).map((a) => h("option", { value: a.code }, `${a.code} — ${a.nameAr}`)));
  s.value = value; return s;
}

function analyze(): HTMLElement {
  const ta = h("textarea", { rows: "3", "aria-label": "وصف العملية", placeholder: "مثال: في 1/1 أودع المالك رأس مال قدره 1,000,000 جنيه في البنك" });
  ta.value = lastText;
  const yr = h("input", { type: "number", min: "1900", max: "2200", value: String(year), "aria-label": "السنة المالية" });
  const inv = h("select", { "aria-label": "سياسة المخزون", onchange: () => commit({ ...ws, policy: { inventory: inv.value as "periodic" | "perpetual" } }) },
    h("option", { value: "periodic" }, "الجرد الدوري"), h("option", { value: "perpetual" }, "الجرد المستمر"));
  inv.value = ws.policy.inventory;
  const run = h("button", { class: "pri", onclick: () => {
    lastText = ta.value; year = Number(yr.value) || year; pending = null;
    parsed = analyzeText(lastText);
    if (parsed.status === "ok") choose(parsed.proposal);
    render();
  } }, "تحليل");
  const out: Ch[] = [];
  if (pending) out.push(review(pending));
  else if (parsed) {
    const p = parsed;
    if (p.status === "unsupported") out.push(h("div", { class: "card wa" }, p.reason, h("div", { class: "row" }, h("button", { onclick: manual }, "إنشاء قيد يدويًا"))));
    if (p.status === "needs_clarification") out.push(h("div", { class: "card wa" }, h("b", {}, "أحتاج توضيحًا:"), h("ul", {}, ...p.questions.map((q) => h("li", {}, q)))));
    if (p.status === "ambiguous") out.push(h("div", { class: "card" }, h("b", {}, p.reason),
      ...p.candidates.map((c) => h("div", { class: "row" }, h("button", { onclick: () => { choose(c); render(); } },
        `${c.ruleLabel}${c.settlementLabel ? " — " + c.settlementLabel : ""}`),
        h("span", { class: "mu" }, c.lines.map((l) => `${l.side === "debit" ? "من" : "إلى"} ${accName(l.accountCode)}`).join(" / "))))));
  }
  return h("section", {}, h("h2", {}, "محلل العمليات"),
    h("p", { class: "mu" }, "تفسير قائم على قواعد صريحة وقابلة للفحص. لن يُرحَّل شيء قبل مراجعتك واعتمادك."),
    h("div", { class: "card" }, ta, h("div", { class: "row" }, h("label", {}, "السنة المالية", yr), h("label", {}, "المخزون", inv), run)), ...out);
}
function choose(p: Proposal): void {
  pending = { id: crypto.randomUUID(), text: lastText, date: p.date, narration: p.ruleLabel, lines: p.lines.map((l) => ({ ...l })), info: p };
}
function manual(): void {
  const a = ws.accounts.find((x) => x.active)?.code ?? "";
  pending = { id: crypto.randomUUID(), text: lastText, date: `${year}-01-01`, narration: "قيد يدوي", lines: [
    { accountCode: a, side: "debit", amount: 0 }, { accountCode: a, side: "credit", amount: 0 }] };
  render();
}

function review(p: Pending): HTMLElement {
  const t = totals(p.lines), errs = validateEntry(p, ws.accounts);
  const date = h("input", { type: "date", value: p.date, "aria-label": "التاريخ", onchange: () => { p.date = date.value; render(); } });
  const nar = h("input", { value: p.narration, "aria-label": "البيان", onchange: () => { p.narration = nar.value; } });
  const rows = p.lines.map((l, i) => {
    const amt = h("input", { value: plain(l.amount), inputmode: "decimal", "aria-label": "المبلغ", onchange: () => { l.amount = parseMoney(amt.value) ?? 0; render(); } });
    const side = h("select", { "aria-label": "الجانب", onchange: () => { l.side = side.value as Side; render(); } },
      h("option", { value: "debit" }, "منه (مدين)"), h("option", { value: "credit" }, "له (دائن)"));
    side.value = l.side;
    return [side, acctSelect(l.accountCode, (v) => { l.accountCode = v; render(); }), amt,
      p.info?.explanations[i] ?? "", h("button", { class: "dng", onclick: () => { p.lines.splice(i, 1); render(); } }, "حذف السطر")];
  });
  const guard = (fn: () => void) => () => { if (busy) return; busy = true; try { fn(); } finally { busy = false; } };
  const draft = (): boolean => { const r = saveDraft(ws, { id: p.id, date: p.date, narration: p.narration, lines: p.lines, originalText: p.text, ...(p.info ? { ruleId: p.info.ruleId } : {}) }); if (!r.ok) { notice = r.errors.join("، "); render(); return false; } ws = r.value; return true; };
  return h("div", { class: "card" }, h("h2", {}, "مراجعة القيد"),
    h("p", {}, h("b", {}, "النص الأصلي: "), p.text),
    p.info && h("p", { class: "mu" }, `القاعدة: ${p.info.ruleLabel} | الكلمات المطابقة: ${p.info.matchedPhrases.join("، ")} | ${p.info.policyNote}${p.info.party ? " | الطرف: " + p.info.party : ""}`),
    ...(p.info?.warnings ?? []).map((w) => h("p", { class: "wa" }, "⚠ " + w)),
    h("div", { class: "row" }, h("label", {}, "التاريخ", date), h("label", {}, "البيان", nar)),
    tbl(["الجانب", "الحساب", "المبلغ", "لماذا؟", ""], rows),
    h("div", { class: "row" }, h("button", { onclick: () => { p.lines.push({ accountCode: ws.accounts.find((a) => a.active)?.code ?? "", side: "debit", amount: 0 }); render(); } }, "إضافة سطر"),
      h("span", {}, `مدين ${money(t.debit)} | دائن ${money(t.credit)}`),
      h("b", { class: errs.length ? "er" : "ok" }, errs.length ? "غير جاهز للترحيل" : "متوازن ✔")),
    errs.length ? h("ul", { class: "er" }, ...errs.map((e) => h("li", {}, e))) : null,
    notice && h("p", { class: "er" }, notice),
    h("div", { class: "row" },
      h("button", { onclick: guard(() => { if (draft()) { pending = parsed = null; notice = ""; void persist(); go("journal"); } }) }, "حفظ كمسودة"),
      h("button", { class: "pri", onclick: guard(() => {
        if (errs.length || !draft()) return;
        const r = postEntry(ws, p.id); if (!r.ok) { notice = r.errors.join("، "); render(); return; }
        commit(r.value); pending = parsed = null; lastText = ""; go("journal");
      }) }, "اعتماد وترحيل"),
      h("button", { onclick: () => { pending = parsed = null; render(); } }, "إلغاء")));
}

function chart(): HTMLElement {
  const used = new Set(postedEntries(ws).flatMap((e) => e.lines.map((l) => l.accountCode)));
  const code = h("input", { placeholder: "الرمز", "aria-label": "رمز الحساب" }), name = h("input", { placeholder: "اسم الحساب", "aria-label": "اسم الحساب" });
  const type = h("select", { "aria-label": "النوع" }, ...(["asset", "liability", "equity", "revenue", "expense"] as AccountType[]).map((x) => h("option", { value: x }, ({ asset: "أصول", liability: "خصوم", equity: "حقوق ملكية", revenue: "إيرادات", expense: "مصروفات" })[x])));
  const normal = h("select", { "aria-label": "الطبيعة" }, h("option", { value: "debit" }, "مدين"), h("option", { value: "credit" }, "دائن"));
  const rows = ws.accounts.map((a) => [a.code, a.nameAr, a.type, sideAr(a.normal), a.active ? "نشط" : "غير نشط", h("div", { class: "row" },
    h("button", { onclick: () => { commit({ ...ws, accounts: ws.accounts.map((x) => x.code === a.code ? { ...x, active: !x.active } : x) }); render(); } }, a.active ? "تعطيل" : "تفعيل"),
    canDeleteAccount(a.code, used) ? h("button", { class: "dng", onclick: () => { if (confirm("حذف الحساب؟")) { commit({ ...ws, accounts: ws.accounts.filter((x) => x.code !== a.code) }); render(); } } }, "حذف") : h("span", { class: "mu" }, "مستخدم — تعطيل فقط"))]);
  return h("section", {}, h("h2", {}, "دليل الحسابات"), h("p", { class: "mu" }, "دليل تعليمي قابل للتعديل وليس دليلًا عالميًا."),
    h("div", { class: "card" }, h("div", { class: "row" }, code, name, type, normal, h("button", { class: "pri", onclick: () => {
      const next = [...ws.accounts, { code: code.value.trim(), nameAr: name.value.trim(), type: type.value as AccountType, normal: normal.value as Side, active: true }];
      const e = validateChart(next); if (e.length) { alert(e[0]); return; } commit({ ...ws, accounts: next }); render();
    } }, "إضافة حساب"))), h("div", { class: "card" }, tbl(["الرمز", "الاسم", "النوع", "الطبيعة", "الحالة", ""], rows)));
}

function reports(): HTMLElement {
  const nat = (code: string): number => { const l = ledgerFor(ws, code)!; return l.closing.side === l.account.normal ? l.closing.amount : -l.closing.amount; };
  const grp = (t: AccountType) => ws.accounts.filter((a) => a.type === t).map((a) => ({ a, v: nat(a.code) })).filter((x) => x.v !== 0);
  const sum = (g: { v: number }[]) => g.reduce((s, x) => s + x.v, 0);
  const rev = grp("revenue"), exp = grp("expense"), ast = grp("asset"), lia = grp("liability"), eq = grp("equity");
  const ni = sum(rev) - sum(exp);
  const part = (title: string, g: { a: { nameAr: string }; v: number }[]): Ch[][] => [[h("b", {}, title), ""], ...g.map((x) => [x.a.nameAr, money(x.v)])];
  const meta = h("p", { class: "mu" }, `العملة: ${ws.currency} | تاريخ الإنشاء: ${new Date().toLocaleString("ar-EG")} | المخزون: ${ws.policy.inventory === "periodic" ? "جرد دوري" : "جرد مستمر"} | حتى آخر قيد مرحّل`);
  const empty = postedEntries(ws).length === 0;
  const okBs = sum(ast) === sum(lia) + sum(eq) + ni;
  return h("section", {}, h("h2", {}, "القوائم المالية"), meta, h("button", { class: "noprint", onclick: () => window.print() }, "طباعة / PDF"),
    empty ? h("div", { class: "card mu" }, "لا قيود مرحّلة بعد.") : h("div", {},
      h("div", { class: "card" }, h("h2", {}, "قائمة الدخل"), tbl(["البند", "المبلغ"], [...part("الإيرادات", rev), ...part("المصروفات", exp), [h("b", {}, ni >= 0 ? "صافي الربح" : "صافي الخسارة"), h("b", {}, money(ni))]]),
        h("p", { class: "mu" }, "الإيرادات والمصروفات تُصنَّف حسب نوع الحساب في الدليل؛ لا يوجد قيد إقفال آلي. مردودات المبيعات والخصومات تُحتسب كحسابات عكسية بحسب طبيعتها.")),
      h("div", { class: "card" }, h("h2", {}, "قائمة المركز المالي"), tbl(["البند", "المبلغ"], [...part("الأصول", ast), [h("b", {}, "إجمالي الأصول"), h("b", {}, money(sum(ast)))],
        ...part("الخصوم", lia), ...part("حقوق الملكية", eq), ["صافي ربح/خسارة الفترة", money(ni)], [h("b", {}, "إجمالي الخصوم وحقوق الملكية"), h("b", {}, money(sum(lia) + sum(eq) + ni))]]),
        h("p", { class: okBs ? "ok" : "er" }, okBs ? "✔ الأصول = الخصوم + حقوق الملكية" : "✖ المعادلة المحاسبية غير متوازنة — راجع تصنيف الحسابات"))));
}


// ---------- shell ----------
const ctx: Ctx = {
  get app() { return app; }, get op() { return getActive(app); }, get ws() { return ws; }, st, commit, updateOp, setApp, go, render: () => render(), say, uid, now: nowIso,
};

function render(): void {
  const root = document.getElementById("root") as HTMLElement;
  const prevStatus = document.getElementById("st")?.textContent ?? "";
  const views: Record<Sec, () => HTMLElement> = { dash: () => dashView(ctx), ops: () => opsView(ctx), analyze, journal: () => journalView(ctx), ledger: () => ledgerView(ctx), trial: () => trialView(ctx),
    chart, reports, rules: () => rulesView(ctx), tutor: () => tutorView(ctx), calc: () => calcView(ctx), backup: () => backupView(ctx), help: helpView };
  const view = views[sec]();
  const light = document.documentElement.dataset.theme === "light";
  const sw = h("select", { "aria-label": "العملية الحالية", onchange: () => { setApp({ ...app, activeId: sw.value }); render(); } }, ...app.operations.map((o) => h("option", { value: o.id }, o.title)));
  sw.value = app.activeId;
  root.replaceChildren(h("div", { class: "app" },
    h("nav", { "aria-label": "التنقل الرئيسي" }, h("button", { class: "brand", title: "عرض شاشة الترحيب", "aria-label": "الميزان — عرض شاشة الترحيب", onclick: () => startSplash(true) }, h("img", { src: "logo.svg", alt: "", width: "36", height: "36" }), "الميزان"),
      ...NAV.map(([k, t]) => h("button", { class: k === sec ? "on" : "", "aria-current": k === sec ? "page" : "false", onclick: () => go(k) }, t)),
      h("div", { class: "credit by", title: `${CREATOR.nameAr} — ${CREATOR.nameEn}` }, h("span", { class: "rmark", "aria-hidden": "true" }, CREATOR.initial), h("span", { class: "by-txt" }, h("span", { class: "handle" }, CREATOR.handle), h("small", {}, CREATOR.nameAr)))),
    h("main", {}, h("header", { class: "top" }, h("span", { id: "st", role: "status", class: "mu" }, prevStatus), h("label", {}, "العملية", sw),
      getActive(app).status !== "open" ? h("span", { class: "badge wa" }, getActive(app).status === "closed" ? "عملية مغلقة" : "عملية مؤرشفة") : null,
      h("button", { onclick: () => { const d = document.documentElement; d.dataset.theme = light ? "dark" : "light"; try { localStorage.setItem("mizan-theme", d.dataset.theme); } catch { /* ignore */ } render(); } }, light ? "الوضع الداكن" : "الوضع الفاتح")),
      notice && sec !== "analyze" ? h("p", { class: "wa" }, notice) : null, view, h("p", { class: "print-credit" }, `الميزان — ${CREATOR.handle} (${CREATOR.nameAr})`))));
}

try { const t = localStorage.getItem("mizan-theme"); if (t === "light" || t === "dark") document.documentElement.dataset.theme = t; } catch { /* ignore */ }
startSplash();
void restore().then(() => { render(); say(validateAppState(app).length ? "⚠ تحقق من البيانات" : ""); });
