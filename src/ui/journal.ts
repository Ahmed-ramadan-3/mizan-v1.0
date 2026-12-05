import { type JournalEntry, bulkRemove, exportOperation, ledgerFor, postEntry, deleteDraft, reverseEntry, reconcile, totals, trialBalance, trialBalanceFull } from "../domain/index.js";
import type { Ctx } from "./ctx.js";
import { type Ch, bal, csvCell, dm, download, h, money, plain, today } from "./dom.js";

const accName = (c: Ctx, code: string): string => c.ws.accounts.find((a) => a.code === code)?.nameAr ?? code;

function acctSel(c: Ctx, value: string, onchange: (v: string) => void): HTMLSelectElement {
  const s = h("select", { "aria-label": "الحساب", onchange: () => onchange(s.value) }, ...c.ws.accounts.map((a) => h("option", { value: a.code }, `${a.code} — ${a.nameAr}${a.active ? "" : " (غير نشط)"}`)));
  s.value = value; return s;
}

function bulk(c: Ctx, ids: string[], what: string): void {
  const es = c.ws.entries.filter((e) => ids.includes(e.id));
  const drafts = es.filter((e) => e.status === "draft").length;
  const posted = es.filter((e) => e.status === "posted" && !e.reversedBy && !e.reversalOf).length;
  if (!es.length) { alert("لا توجد قيود محددة"); return; }
  if (!confirm(`${what}\n• مسودات ستُحذف نهائيًا: ${drafts}\n• قيود مرحّلة ستُعكس بقيود عكسية (لا تُمحى): ${posted}\n• لن تتأثر بقية العمليات.\nستُنزَّل نسخة احتياطية من هذه العملية أولًا ويمكنك «التراجع» بعدها. متابعة؟`)) return;
  download(`mizan-${c.op.title}-before-delete.json`, exportOperation(c.op), "application/json");
  const before = c.ws; let n = 0;
  const r = bulkRemove(before, ids, today(), () => `${c.uid()}-${n++}`);
  c.st.undo = before; c.st.undoMsg = `تم: حذف ${r.deleted} مسودة، وعكس ${r.reversed} قيدًا${r.skipped.length ? `، وتخطّي ${r.skipped.length}` : ""}.`;
  c.st.sel.clear(); c.commit(r.ws); c.render();
}

export function journalView(c: Ctx): HTMLElement {
  const { st, ws } = c;
  const q = h("input", { value: st.jf.q, "aria-label": "بحث", placeholder: "بحث بالبيان أو الرقم", onchange: () => { st.jf.q = q.value; c.render(); } });
  const f = h("input", { type: "date", value: st.jf.from, "aria-label": "من تاريخ", onchange: () => { st.jf.from = f.value; c.render(); } });
  const t = h("input", { type: "date", value: st.jf.to, "aria-label": "إلى تاريخ", onchange: () => { st.jf.to = t.value; c.render(); } });
  const list = [...ws.entries].filter((e) => (!st.jf.q || e.narration.includes(st.jf.q) || String(e.number) === st.jf.q || (e.originalText ?? "").includes(st.jf.q))
    && (!st.jf.from || e.date >= st.jf.from) && (!st.jf.to || e.date <= st.jf.to))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.number ?? 1e9) - (b.number ?? 1e9));
  const count = h("span", { id: "selcount", class: "mu" }, `المحدد: ${st.sel.size}`);
  const all = h("input", { type: "checkbox", "aria-label": "تحديد الكل", onchange: () => { list.forEach((e) => (all.checked ? st.sel.add(e.id) : st.sel.delete(e.id))); c.render(); } });
  all.checked = list.length > 0 && list.every((e) => st.sel.has(e.id));

  const u = (s: string) => h("u", {}, s);
  const bodies = list.map((e) => entryBody(c, e, u));
  const tools = h("div", { class: "row noprint" }, q, h("label", {}, "من", f), h("label", {}, "إلى", t), h("label", {}, all, "تحديد الكل"), count,
    h("button", { class: "dng", onclick: () => bulk(c, [...st.sel], "حذف/عكس القيود المحددة") }, "حذف / عكس المحدد"),
    h("button", { class: "dng", onclick: () => bulk(c, ws.entries.map((e) => e.id), "مسح كل قيود هذه العملية") }, "مسح كل القيود"),
    h("button", { onclick: () => window.print() }, "طباعة / PDF"),
    h("button", { onclick: () => download("journal.csv", "\uFEFF" + ["التاريخ,الرقم,البيان,الحساب,منه,له", ...list.filter((e) => e.status === "posted").flatMap((e) =>
      e.lines.map((l) => [e.date, e.number ?? "", e.narration, accName(c, l.accountCode), l.side === "debit" ? plain(l.amount) : "", l.side === "credit" ? plain(l.amount) : ""].map(csvCell).join(",")))].join("\r\n"), "text/csv;charset=utf-8") }, "تصدير CSV"));
  return h("section", {}, h("h2", {}, "دفتر اليومية"),
    h("p", { class: "mu" }, "التنسيق حسب الكتاب (ص66، ص80): منه | له | البيان | التاريخ."),
    c.st.undo ? h("div", { class: "card ok" }, c.st.undoMsg, " ", h("button", { onclick: () => { if (c.st.undo) { c.commit(c.st.undo); c.st.undo = null; c.render(); } } }, "تراجع عن العملية")) : null,
    tools,
    list.length ? h("div", { class: "card tw" }, h("table", { class: "book" },
      h("thead", {}, h("tr", {}, h("th", {}, "منه"), h("th", {}, "له"), h("th", {}, "البيان"), h("th", {}, "التاريخ"))), ...bodies))
      : h("div", { class: "card mu" }, "لا توجد قيود مطابقة."));
}

function entryBody(c: Ctx, e: JournalEntry, u: (s: string) => HTMLElement): HTMLElement {
  const d = e.lines.filter((l) => l.side === "debit"), cr = e.lines.filter((l) => l.side === "credit");
  const rows: HTMLElement[] = [];
  const row = (a: Ch, b: Ch, desc: Ch, date: Ch, cls = ""): void => { rows.push(h("tr", cls ? { class: cls } : {}, h("td", { class: "n" }, a), h("td", { class: "n" }, b), h("td", {}, desc), h("td", {}, date))); };
  const sel = h("input", { type: "checkbox", "aria-label": "تحديد القيد", onchange: () => { sel.checked ? c.st.sel.add(e.id) : c.st.sel.delete(e.id); const x = document.getElementById("selcount"); if (x) x.textContent = `المحدد: ${c.st.sel.size}`; } });
  sel.checked = c.st.sel.has(e.id);
  const dateCell = h("div", {}, h("span", { title: e.date }, dm(e.date)), h("br", {}), sel);
  let first = true;
  const dc = (): Ch => { if (!first) return ""; first = false; return dateCell; };
  if (d.length === 1) row(money((d[0] as typeof d[0]).amount), "", `من حـ/ ${accName(c, (d[0] as typeof d[0]).accountCode)}`, dc());
  else { row("", "", u("من مذكورين :"), dc()); for (const l of d) row(money(l.amount), "", h("span", { class: "ind" }, `حـ/ ${accName(c, l.accountCode)}`), ""); }
  if (cr.length === 1) row("", money((cr[0] as typeof cr[0]).amount), h("span", { class: "ind" }, `إلى حـ/ ${accName(c, (cr[0] as typeof cr[0]).accountCode)}`), "");
  else { row("", "", h("span", { class: "ind" }, u("إلى مذكورين :")), ""); for (const l of cr) row("", money(l.amount), h("span", { class: "ind2" }, `حـ/ ${accName(c, l.accountCode)}`), ""); }
  const t = totals(e.lines);
  const badge = e.status === "draft" ? ["مسودة", "wa"] : e.reversedBy ? ["معكوس", "mu"] : e.reversalOf ? ["قيد عكسي", "mu"] : ["مرحّل", "ok"];
  row("", "", h("div", { class: "cen" }, `( ${e.narration} ) `, h("span", { class: `badge ${badge[1]}` }, badge[0] as string), t.debit !== t.credit ? h("b", { class: "er" }, " ⚠ غير متوازن — يحتاج مراجعة") : null), "");
  if (e.originalText) row("", "", h("span", { class: "mu" }, "النص الأصلي: " + e.originalText), "");
  const acts = h("div", { class: "row noprint" });
  if (e.status === "posted") acts.append(h("button", { onclick: () => { c.st.lf = { code: (e.lines[0] as typeof e.lines[0]).accountCode, from: "", to: "", entry: e.id }; c.go("ledger"); } }, "تحليل القيد في دفتر الأستاذ"));
  else acts.append(h("span", { class: "mu" }, "المسودة تظهر في الأستاذ بعد الترحيل"));
  if (e.status === "draft") {
    acts.append(h("button", { class: "pri", onclick: () => { const r = postEntry(c.ws, e.id); if (r.ok) c.commit(r.value); else alert(r.errors.join("، ")); c.render(); } }, "ترحيل"),
      h("button", { class: "dng", onclick: () => { if (confirm("حذف المسودة؟")) { const r = deleteDraft(c.ws, e.id); if (r.ok) c.commit(r.value); c.render(); } } }, "حذف"));
  } else if (!e.reversedBy && !e.reversalOf) {
    acts.append(h("button", { class: "dng", onclick: () => { if (!confirm("سيُنشأ قيد عكسي مرتبط بالأصل. متابعة؟")) return; const r = reverseEntry(c.ws, e.id, today(), c.uid()); if (r.ok) c.commit(r.value); else alert(r.errors.join("، ")); c.render(); } }, "عكس القيد"));
  }
  rows.push(h("tr", { class: "acts" }, h("td", { colspan: "4" }, acts)));
  return h("tbody", { class: "entry" }, ...rows);
}

export function ledgerView(c: Ctx): HTMLElement {
  const { st } = c, lf = st.lf;
  const sel = acctSel(c, lf.code, (v) => { lf.code = v; c.render(); });
  const f = h("input", { type: "date", value: lf.from, "aria-label": "من", onchange: () => { lf.from = f.value; c.render(); } });
  const t = h("input", { type: "date", value: lf.to, "aria-label": "إلى", onchange: () => { lf.to = t.value; c.render(); } });
  const L = ledgerFor(c.ws, lf.code, lf.from || undefined, lf.to || undefined);
  const out: Ch[] = [];
  const ent = c.ws.entries.find((e) => e.id === lf.entry);
  if (ent) out.push(h("div", { class: "card" }, h("b", {}, `تحليل القيد: ${ent.narration} (${dm(ent.date)})`),
    h("div", { class: "row" }, ...ent.lines.map((l) => h("button", { class: l.accountCode === lf.code ? "on" : "", onclick: () => { lf.code = l.accountCode; c.render(); } },
      `${l.side === "debit" ? "منه" : "له"}: حـ/ ${accName(c, l.accountCode)} ${money(l.amount)}`))),
    h("div", { class: "row" }, h("button", { onclick: () => c.go("journal") }, "← الرجوع لدفتر اليومية"), h("button", { onclick: () => { lf.entry = ""; c.render(); } }, "إخفاء التحليل"))));
  if (L) {
    type It = { desc: string; amt: number; entry?: string };
    const D: It[] = [], C: It[] = [];
    if (L.opening.amount) (L.opening.side === "debit" ? D : C).push({ desc: "رصيد منقول", amt: L.opening.amount });
    for (const l of L.lines) (l.debit ? D : C).push({ desc: l.counterpart, amt: l.debit || l.credit, entry: l.entryId });
    const cd = L.tAccount.carriedDown;
    if (cd.amount) (cd.side === "debit" ? D : C).push({ desc: "رصيد مرحل", amt: cd.amount });
    const n = Math.max(D.length, C.length);
    const rows: HTMLElement[] = [];
    for (let i = 0; i < n; i++) {
      const a = D[i], b = C[i];
      rows.push(h("tr", { class: (a?.entry === lf.entry && lf.entry) || (b?.entry === lf.entry && lf.entry) ? "hl" : "" },
        h("td", { class: "n" }, a ? money(a.amt) : ""), h("td", {}, a?.desc ?? ""), h("td", { class: "n" }, b ? money(b.amt) : ""), h("td", {}, b?.desc ?? "")));
    }
    const tot = L.tAccount.debitTotal;
    if (n) rows.push(h("tr", { class: "tot" }, h("td", { class: "n" }, money(tot)), h("td", {}, ""), h("td", { class: "n" }, money(tot)), h("td", {}, "")));
    if (L.closing.amount) rows.push(h("tr", {}, h("td", { class: "n" }, L.closing.side === "debit" ? money(L.closing.amount) : ""), h("td", {}, L.closing.side === "debit" ? "رصيد منقول" : ""),
      h("td", { class: "n" }, L.closing.side === "credit" ? money(L.closing.amount) : ""), h("td", {}, L.closing.side === "credit" ? "رصيد منقول" : "")));
    out.push(h("div", { class: "card tw" }, h("table", { class: "book t" },
      h("thead", {}, h("tr", {}, h("th", { colspan: "4", class: "cen" }, `حـ/ ${L.account.nameAr}`)), h("tr", {}, h("th", { colspan: "2", class: "cen" }, "منه"), h("th", { colspan: "2", class: "cen" }, "له"))),
      h("tbody", {}, ...rows)),
      !n ? h("p", { class: "mu" }, "لا حركة على هذا الحساب في الفترة.") : null,
      h("p", {}, `الرصيد: ${bal(L.closing)} — طبيعة الحساب ${L.account.normal === "debit" ? "مدين" : "دائن"}`),
      h("p", { class: "mu" }, "الشكل المختصر (T) حسب الكتاب ص70 وص74: المدين على اليمين بعبارة «إلى حـ/»، والدائن على اليسار بعبارة «من حـ/»."),
      h("h2", {}, "الشكل التفصيلي (بالرصيد الجاري)"),
      L.lines.length ? h("div", { class: "tw" }, h("table", {}, h("thead", {}, h("tr", {}, ...["منه", "له", "البيان", "التاريخ", "الرصيد"].map((x) => h("th", {}, x)))),
        h("tbody", {}, ...L.lines.map((l) => h("tr", { class: l.entryId === lf.entry && lf.entry ? "hl" : "" },
          h("td", { class: "n" }, l.debit ? money(l.debit) : ""), h("td", { class: "n" }, l.credit ? money(l.credit) : ""), h("td", {}, `${l.counterpart} — ${l.narration}`), h("td", {}, dm(l.date)), h("td", { class: "n" }, bal(l.balance))))))) : null));
  }
  return h("section", {}, h("h2", {}, "دفتر الأستاذ"),
    h("div", { class: "row noprint" }, h("label", {}, "الحساب", sel), h("label", {}, "من", f), h("label", {}, "إلى", t), h("button", { onclick: () => window.print() }, "طباعة / PDF")), ...out);
}

export function trialView(c: Ctx): HTMLElement {
  const { st } = c, tf = st.tf;
  const t = h("input", { type: "date", value: tf.to, "aria-label": "حتى تاريخ", onchange: () => { tf.to = t.value; c.render(); } });
  const z = h("input", { type: "checkbox", onchange: () => { tf.zero = z.checked; c.render(); } }); z.checked = tf.zero;
  const mode = h("select", { "aria-label": "شكل الميزان", onchange: () => { tf.mode = mode.value as "bal" | "full"; c.render(); } },
    h("option", { value: "bal" }, "بالأرصدة فقط (ص86)"), h("option", { value: "full" }, "بالمجاميع والأرصدة (ص85)"));
  mode.value = tf.mode;
  const rc = reconcile(c.ws, tf.to || undefined);
  const link = (code: string, name: string) => h("a", { href: "#", onclick: (e: Event) => { e.preventDefault(); st.lf = { code, from: "", to: "", entry: "" }; c.go("ledger"); } }, `حـ/ ${name}`);
  let table: HTMLElement, ok: boolean, diff = 0, csv = "";
  if (tf.mode === "bal") {
    const tb = trialBalance(c.ws, tf.to || undefined, tf.zero); ok = tb.balanced && rc.ok; diff = tb.difference;
    table = h("div", { class: "tw" }, h("table", { class: "book" }, h("thead", {}, h("tr", {}, h("th", {}, "منه"), h("th", {}, "له"), h("th", {}, "البيان"))),
      h("tbody", {}, ...tb.rows.map((r) => h("tr", {}, h("td", { class: "n" }, r.debit ? money(r.debit) : ""), h("td", { class: "n" }, r.credit ? money(r.credit) : ""), h("td", {}, link(r.code, r.nameAr)))),
        h("tr", { class: "tot" }, h("td", { class: "n" }, money(tb.totalDebit)), h("td", { class: "n" }, money(tb.totalCredit)), h("td", {}, "الإجمالي")))));
    csv = ["الرمز,الحساب,منه,له", ...tb.rows.map((r) => [r.code, r.nameAr, plain(r.debit), plain(r.credit)].map(csvCell).join(","))].join("\r\n");
    if (!tb.rows.length) table = h("p", { class: "mu" }, "لا أرصدة مرحّلة بعد.");
  } else {
    const tb = trialBalanceFull(c.ws, tf.to || undefined, tf.zero); ok = tb.balanced && rc.ok; diff = tb.sumTotalDebit - tb.sumTotalCredit;
    table = h("div", { class: "tw" }, h("table", { class: "book" },
      h("thead", {}, h("tr", {}, h("th", { colspan: "2", class: "cen" }, "بالمجاميع"), h("th", { colspan: "2", class: "cen" }, "بالأرصدة"), h("th", { rowspan: "2" }, "البيان")),
        h("tr", {}, ...["منه", "له", "منه", "له"].map((x) => h("th", {}, x)))),
      h("tbody", {}, ...tb.rows.map((r) => h("tr", {}, ...[r.totalDebit, r.totalCredit, r.balDebit, r.balCredit].map((v) => h("td", { class: "n" }, v ? money(v) : "")), h("td", {}, link(r.code, r.nameAr)))),
        h("tr", { class: "tot" }, ...[tb.sumTotalDebit, tb.sumTotalCredit, tb.sumBalDebit, tb.sumBalCredit].map((v) => h("td", { class: "n" }, money(v))), h("td", {}, "الإجمالي")))));
    csv = ["الرمز,الحساب,مجاميع منه,مجاميع له,أرصدة منه,أرصدة له", ...tb.rows.map((r) => [r.code, r.nameAr, plain(r.totalDebit), plain(r.totalCredit), plain(r.balDebit), plain(r.balCredit)].map(csvCell).join(","))].join("\r\n");
    if (!tb.rows.length) table = h("p", { class: "mu" }, "لا حركة مرحّلة بعد.");
  }
  return h("section", {}, h("h2", {}, "ميزان المراجعة"),
    h("div", { class: "row noprint" }, h("label", {}, "الشكل", mode), h("label", {}, "حتى تاريخ", t), h("label", {}, z, "إظهار الصفري"),
      h("button", { onclick: () => window.print() }, "طباعة / PDF"), h("button", { onclick: () => download("trial-balance.csv", "\uFEFF" + csv, "text/csv;charset=utf-8") }, "تصدير CSV")),
    h("div", { class: "card" }, table,
      h("p", { class: ok ? "ok" : "er" }, ok ? "✔ مجموع «منه» = مجموع «له» ومطابق لليومية والأستاذ" : `✖ فرق ${money(diff)} — راجع القيود غير المتوازنة في اليومية`),
      h("p", { class: "wa" }, "تنبيه: توازن الميزان لا يثبت صحة كل القيود (قد توجد أخطاء متكافئة أو حسابات خاطئة).")));
}
