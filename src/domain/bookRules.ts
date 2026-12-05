import { normalizeArabic } from "./parser/normalize.js";
import type { Account } from "./accounts.js";
import type { Result } from "./journal.js";

/** Exact filename of the course textbook — never renamed. Printed page == PDF page index (verified from page headers). */
export const BOOK_FILE = "1537091544.pdf";
export const BOOK_TITLE = "أساسيات المحاسبة المالية (2026) — د. شعبان يوسف مبارز، د. سوسن عبدالفتاح أبوالجود";

export interface Source { file: typeof BOOK_FILE; page: number; section: string }
export interface BookRule {
  id: string; title: string; kind: "textbook" | "app"; topic: string; description: string;
  debit: string; credit: string; condition: string; example: string;
  sources: Source[]; version: number;
  /** verified = read directly on the cited page; needs-review = seen at low resolution / wording unconfirmed. */
  confidence: "verified" | "needs-review";
  keywords: string[];
  /** id of the parser rule that implements it (absent = reference only, not automated). */
  engineId?: string;
}
const S = (page: number, section: string): Source => ({ file: BOOK_FILE, page, section });

export const BOOK_RULES: readonly BookRule[] = [
  { id: "journal-layout", kind: "textbook", topic: "دفتر اليومية", title: "شكل دفتر اليومية العامة", version: 1, confidence: "verified",
    description: "الأعمدة من اليمين لليسار: منه، له، البيان، التاريخ. يُكتب «من حـ/ ...» ثم «إلى حـ/ ...» ثم البيان بين قوسين. لا يوجد عمود لرقم القيد.",
    debit: "الطرف المدين يُكتب أولًا بكلمة «من»", credit: "الطرف الدائن يُكتب بعده بكلمة «إلى» مع إزاحة", condition: "كل قيد يومية",
    example: "من حـ/ الخزينة — إلى حـ/ المبيعات — (بيع بضاعة نقدًا)", sources: [S(66, "مثال 3 و4"), S(80, "دفتر يومية منشأة عبدالله")], keywords: ["يومية", "قيد", "منه", "له"] },
  { id: "compound-entry", kind: "textbook", topic: "القيد المركب", title: "من مذكورين / إلى مذكورين", version: 1, confidence: "verified",
    description: "إذا تعدد الطرف المدين يُكتب «من مذكورين :» ثم حـ/ كل حساب، وإذا تعدد الدائن يُكتب «إلى مذكورين :» ثم حـ/ كل حساب، وكل مبلغ في عموده.",
    debit: "مجموع المدين", credit: "مجموع الدائن", condition: "أكثر من حساب في أحد الطرفين",
    example: "شراء بضاعة 70000: منها 10000 خزينة و20000 بنك والباقي على الحساب", sources: [S(66, "مثال 3"), S(66, "مثال 4")], keywords: ["مذكورين", "مركب"] },
  { id: "debit-credit-rules", kind: "textbook", topic: "قواعد المدين والدائن", title: "قواعد المدين والدائن", version: 1, confidence: "needs-review",
    description: "زيادة الأصول والمصروفات تُسجَّل مدينة ونقصها دائنة؛ زيادة الخصوم وحقوق الملكية والإيرادات تُسجَّل دائنة ونقصها مدينة. (الصياغة الحرفية تحتاج مراجعة بشرية على الصفحة).",
    debit: "زيادة الأصول/المصروفات، نقص الخصوم/حقوق الملكية/الإيرادات", credit: "العكس", condition: "كل عملية",
    example: "رأس المال زاد → دائن", sources: [S(59, "قواعد المدين والدائن"), S(53, "تحليل العمليات بالجدول")], keywords: ["مدين", "دائن", "قاعدة"] },
  { id: "accounting-equation", kind: "textbook", topic: "معادلة الميزانية", title: "الأصول = الخصوم + حقوق الملكية", version: 1, confidence: "verified",
    description: "المعادلة المحاسبية الأساسية، ويتفرع منها الخصوم = الأصول − حقوق الملكية.",
    debit: "-", credit: "-", condition: "-", example: "-", sources: [S(58, "معادلة الميزانية")], keywords: ["معادلة", "أصول", "خصوم"] },
  { id: "cash-treasury", kind: "textbook", topic: "الخزينة", title: "النقدية تُسجَّل في حـ/ الخزينة", version: 1, confidence: "verified",
    description: "في أمثلة الكتاب تُسجَّل النقدية في حساب «الخزينة» (وليس الصندوق).", debit: "الخزينة عند الاستلام", credit: "الخزينة عند الدفع",
    condition: "عملية نقدية", example: "من حـ/ الخزينة — إلى حـ/ المبيعات", sources: [S(66, "مثال 3"), S(80, "دفتر اليومية")], keywords: ["نقد", "خزينة"], engineId: "cash" },
  { id: "cheque-issued-bank", kind: "textbook", topic: "الشيكات", title: "الشيك المسحوب على الشركة يُسجَّل في حـ/ البنك", version: 1, confidence: "verified",
    description: "عند الدفع بشيك يكون الطرف الدائن حـ/ البنك.", debit: "المشتريات أو المصروف", credit: "البنك", condition: "دفع بشيك",
    example: "شراء بضاعة منها 20000 بشيك → إلى حـ/ البنك", sources: [S(66, "مثال 3")], keywords: ["شيك", "بنك", "دفع"], engineId: "cheque_out" },
  { id: "cheque-deposited", kind: "textbook", topic: "الشيكات", title: "شيك مستلم وأُودع فورًا بالبنك", version: 1, confidence: "verified",
    description: "استلام شيك وإيداعه بالبنك: من حـ/ البنك.", debit: "البنك", credit: "المبيعات / العميل", condition: "شيك مستلم أُودع في نفس اليوم",
    example: "من حـ/ البنك إلى حـ/ المبيعات (بيع بضاعة بشيك)", sources: [S(107, "العمليات النقدية"), S(108, "تحصيل الشيك")], keywords: ["شيك", "بنك", "إيداع"], engineId: "cheque_in" },
  { id: "cheque-treasury", kind: "textbook", topic: "الشيكات", title: "الاحتفاظ بالشيك بالخزينة", version: 1, confidence: "verified",
    description: "إذا احتُفظ بالشيك في الخزينة يُسجَّل في حـ/ الخزينة.", debit: "الخزينة", credit: "المبيعات / العميل", condition: "شيك مستلم ومحتفظ به",
    example: "من حـ/ الخزينة إلى حـ/ المبيعات (بيع بضاعة بشيك والاحتفاظ به بالخزينة)", sources: [S(109, "3/1/5 الاحتفاظ بالشيك بالخزينة")], keywords: ["شيك", "خزينة", "احتفاظ"], engineId: "cheque_in" },
  { id: "cheque-collection", kind: "textbook", topic: "الشيكات", title: "شيك مرسل للبنك للتحصيل", version: 1, confidence: "verified",
    description: "عند إرسال الشيك للتحصيل: من حـ/ شيكات برسم التحصيل. وعند إشعار البنك بالتحصيل: من حـ/ البنك إلى حـ/ شيكات برسم التحصيل.",
    debit: "شيكات برسم التحصيل ثم البنك", credit: "المبيعات ثم شيكات برسم التحصيل", condition: "شيك أُرسل للتحصيل",
    example: "1/1 من حـ/ شيكات برسم التحصيل إلى حـ/ المبيعات؛ 1/3 من حـ/ البنك إلى حـ/ شيكات برسم التحصيل", sources: [S(108, "أولًا: التحصيل"), S(109, "الشيك برسم التحصيل")], keywords: ["شيك", "تحصيل", "برسم"], engineId: "cheque_in" },
  { id: "cheque-dishonor", kind: "textbook", topic: "الشيكات", title: "رفض الشيك وتظهيره", version: 1, confidence: "needs-review",
    description: "تناول الكتاب رفض الشيك (إعادة الدين على العميل) وتظهيره لطرف ثالث. الصياغة والقيود تحتاج مراجعة قبل الاعتماد؛ غير مؤتمتة في المحلل.",
    debit: "العميل", credit: "شيكات برسم التحصيل / البنك", condition: "رفض/تظهير", example: "راجع ص109-110", sources: [S(109, "ثانيًا: رفض الشيك"), S(110, "تظهير الشيك")], keywords: ["رفض", "تظهير", "شيك"] },
  { id: "named-party-accounts", kind: "textbook", topic: "الأطراف", title: "حسابات الأطراف بأسمائهم", version: 1, confidence: "verified",
    description: "في أمثلة الكتاب يُفتح حساب باسم كل عميل أو دائن (مثل حـ/ محلات النجاح)، وفي التطبيق تُوصف الجهة في بيان القيد دون وحدة موردين.",
    debit: "العميل عند البيع الآجل", credit: "الدائن عند الشراء الآجل", condition: "عملية على الحساب",
    example: "شراء 20000 على الحساب → إلى حـ/ النجاح", sources: [S(66, "مثال 3")], keywords: ["عميل", "دائن", "حساب"], engineId: "credit" },
  { id: "ledger-t", kind: "textbook", topic: "دفتر الأستاذ", title: "شكل حساب T في دفتر الأستاذ", version: 1, confidence: "verified",
    description: "عنوان الحساب «حـ/ ...» في المنتصف أعلى الحساب، «منه» (المدين) على اليمين و«له» (الدائن) على اليسار. كل جانب يحمل مبلغًا وبيانًا بلا عمود تاريخ في الشكل المختصر. بيان الجانب المدين «إلى حـ/ ...» وبيان الجانب الدائن «من حـ/ ...» (أو «مذكورين»).",
    debit: "الجانب الأيمن", credit: "الجانب الأيسر", condition: "الترحيل من اليومية",
    example: "حـ/ البنك: إلى حـ/ رأس المال 700000", sources: [S(70, "الشكل المختصر (T)"), S(74, "حسابات البنك ورأس المال"), S(82, "2/3 دفتر الأستاذ")], keywords: ["أستاذ", "ترحيل", "T"] },
  { id: "balance-carry", kind: "textbook", topic: "دفتر الأستاذ", title: "رصيد مرحل / رصيد منقول", version: 1, confidence: "verified",
    description: "يُوضع الفرق (الرصيد) على الجانب الأقل باسم «رصيد مرحل» ليتساوى الجانبان، ثم يُكتب أسفل الإجمالي على الجانب المقابل باسم «رصيد منقول».",
    debit: "-", credit: "-", condition: "ترصيد الحساب", example: "البنك: إجمالي 1195000، رصيد مرحل 555000 دائن، رصيد منقول 555000 مدين", sources: [S(74, "ترصيد الحسابات"), S(82, "الأستاذ"), S(83, "الأستاذ")], keywords: ["رصيد", "مرحل", "منقول"] },
  { id: "tb-balances", kind: "textbook", topic: "ميزان المراجعة", title: "ميزان المراجعة بالأرصدة فقط", version: 1, confidence: "verified",
    description: "أعمدة: منه، له، بيان؛ كل حساب في جانب واحد، ومجموع المدين = مجموع الدائن.", debit: "الأرصدة المدينة", credit: "الأرصدة الدائنة", condition: "نهاية الفترة",
    example: "إجمالي 3805000 للجانبين", sources: [S(86, "ميزان المراجعة بالأرصدة فقط")], keywords: ["ميزان", "أرصدة"] },
  { id: "tb-totals", kind: "textbook", topic: "ميزان المراجعة", title: "ميزان المراجعة بالمجاميع والأرصدة", version: 1, confidence: "verified",
    description: "يعرض مجاميع الحركة المدينة والدائنة وأرصدة كل حساب؛ مجموع المدين = مجموع الدائن في المجاميع وفي الأرصدة.", debit: "-", credit: "-", condition: "نهاية الفترة",
    example: "إجمالي المجاميع 4497000 للجانبين", sources: [S(85, "3/3 ميزان المراجعة")], keywords: ["ميزان", "مجاميع"] },
  { id: "commercial-papers", kind: "textbook", topic: "الأوراق التجارية", title: "الأوراق التجارية (أوراق قبض/دفع)", version: 1, confidence: "needs-review",
    description: "الفصل الخامس يتناول الأوراق التجارية. لم تُؤتمت في المحلل، ويحتاج قيدها مراجعة بشرية على ص111-114.", debit: "-", credit: "-", condition: "-", example: "-",
    sources: [S(111, "الأوراق التجارية"), S(113, "دفتر اليومية")], keywords: ["أوراق", "كمبيالة"] },
  { id: "financial-statements", kind: "textbook", topic: "القوائم المالية", title: "إعداد القوائم المالية", version: 1, confidence: "needs-review",
    description: "الفصل السادس (من ص133). قوائم التطبيق الحالية تعليمية عامة ولم تُطابَق بنص الكتاب بعد.", debit: "-", credit: "-", condition: "-", example: "-", sources: [S(133, "الفصل السادس")], keywords: ["قوائم", "ميزانية", "دخل"] },
  { id: "app-ambiguity", kind: "app", topic: "المحلل", title: "عدم التخمين عند الغموض", version: 1, confidence: "verified",
    description: "قاعدة تطبيق (ليست من الكتاب): أي معلومة ناقصة أو غامضة تُطلب من المستخدم ولا يُرحَّل شيء قبل الاعتماد.", debit: "-", credit: "-", condition: "-", example: "-", sources: [], keywords: ["غموض", "اعتماد"] },
  { id: "app-reversal", kind: "app", topic: "التصحيح", title: "العكس بدل الحذف للقيد المرحّل", version: 1, confidence: "verified",
    description: "قاعدة تطبيق (ليست من الكتاب): القيد المرحّل لا يُحذف بل يُنشأ قيد عكسي مرتبط به.", debit: "-", credit: "-", condition: "-", example: "-", sources: [], keywords: ["عكس", "حذف"] },
];

/** Which book rules justify each parser rule (for tutor citations). */
export const PARSER_RULE_SOURCES: Record<string, string[]> = {
  capital: ["debit-credit-rules", "cash-treasury"], deposit_to_bank: ["debit-credit-rules", "cash-treasury"], withdraw_from_bank: ["debit-credit-rules", "cash-treasury"],
  purchase: ["debit-credit-rules", "named-party-accounts"], sale: ["debit-credit-rules", "named-party-accounts"], customer_collection: ["debit-credit-rules"],
  supplier_payment: ["debit-credit-rules", "named-party-accounts"], expense: ["debit-credit-rules"],
};

export interface CustomRule {
  id: string; name: string; description: string; keywords: string[]; debitCode: string; creditCode: string;
  note: string; version: number; enabled: boolean; conflictChoice?: "custom" | "textbook"; createdAt: string; updatedAt: string;
}

export function validateCustomRule(r: Pick<CustomRule, "name" | "keywords" | "debitCode" | "creditCode">, accounts: readonly Account[]): string[] {
  const e: string[] = [];
  if (!r.name.trim() || r.name.length > 80) e.push("اسم القاعدة مطلوب (حتى 80 حرفًا)");
  if (r.keywords.filter((k) => k.trim()).length === 0) e.push("أضف كلمة مفتاحية واحدة على الأقل");
  if (!accounts.some((a) => a.code === r.debitCode)) e.push("حساب المدين غير موجود");
  if (!accounts.some((a) => a.code === r.creditCode)) e.push("حساب الدائن غير موجود");
  if (r.debitCode === r.creditCode) e.push("حسابا المدين والدائن يجب أن يختلفا");
  return e;
}

export interface Conflict { ruleId: string; title: string; words: string[] }
/** A custom rule conflicts with a textbook rule when they share trigger words. */
export function detectConflicts(r: Pick<CustomRule, "keywords">, book: readonly BookRule[] = BOOK_RULES): Conflict[] {
  const mine = r.keywords.map((k) => normalizeArabic(k)).filter(Boolean);
  const out: Conflict[] = [];
  for (const b of book.filter((x) => x.kind === "textbook" && x.debit !== "-")) {
    const theirs = b.keywords.map((k) => normalizeArabic(k));
    const words = mine.filter((m) => theirs.some((t) => t === m));
    if (words.length) out.push({ ruleId: b.id, title: b.title, words });
  }
  return out;
}

export function searchRules(q: string, book: readonly BookRule[], custom: readonly CustomRule[] = []): { book: BookRule[]; custom: CustomRule[] } {
  const n = normalizeArabic(q);
  if (!n) return { book: [...book], custom: [...custom] };
  const page = /\d+/.exec(n)?.[0];
  const hit = (...s: string[]) => s.some((x) => normalizeArabic(x).includes(n));
  return {
    book: book.filter((b) => hit(b.title, b.topic, b.description, ...b.keywords) || (page !== undefined && b.sources.some((s) => String(s.page) === page))),
    custom: custom.filter((c) => hit(c.name, c.description, ...c.keywords)),
  };
}

export function exportCustomRules(rules: readonly CustomRule[]): string {
  return JSON.stringify({ kind: "mizan-custom-rules", schema: 1, rules });
}

export function importCustomRules(text: string, accounts: readonly Account[]): Result<CustomRule[]> {
  if (text.length > 1_000_000) return { ok: false, errors: ["الملف كبير جدًا"] };
  let o: { kind?: string; schema?: number; rules?: unknown };
  try { o = JSON.parse(text); } catch { return { ok: false, errors: ["الملف ليس JSON صالحًا"] }; }
  if (o?.kind !== "mizan-custom-rules" || o.schema !== 1 || !Array.isArray(o.rules)) return { ok: false, errors: ["ليس ملف قواعد مخصصة من الميزان"] };
  const out: CustomRule[] = [];
  for (const raw of o.rules as Partial<CustomRule>[]) {
    const r: CustomRule = { id: String(raw.id ?? ""), name: String(raw.name ?? ""), description: String(raw.description ?? ""),
      keywords: Array.isArray(raw.keywords) ? raw.keywords.map(String) : [], debitCode: String(raw.debitCode ?? ""), creditCode: String(raw.creditCode ?? ""),
      note: String(raw.note ?? ""), version: Number.isInteger(raw.version) ? (raw.version as number) : 1, enabled: raw.enabled !== false,
      createdAt: String(raw.createdAt ?? ""), updatedAt: String(raw.updatedAt ?? "") };
    if (!r.id) return { ok: false, errors: ["قاعدة بدون معرّف"] };
    const errs = validateCustomRule(r, accounts);
    if (errs.length) return { ok: false, errors: [`${r.name || r.id}: ${errs[0]}`] };
    out.push(r);
  }
  return { ok: true, value: out };
}
