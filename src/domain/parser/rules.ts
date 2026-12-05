import type { Money } from "../money.js";

export type Method = "cash" | "bank" | "credit" | "cheque";

/** Explicit, editable dictionaries (matched on normalized text; substring match). */
export const METHOD_WORDS: Record<Method, readonly string[]> = {
  cash: ["نقد", "كاش", "خزينه"],
  bank: ["بنك", "حواله", "تحويل", "مصرف"],
  credit: ["على الحساب", "اجل", "بالاجل", "آجل"],
  cheque: ["شيك"],
};

export const UNSUPPORTED_WORDS: Record<string, string> = {
  "خصم": "الخصم التجاري/النقدي يتطلب نموذج الفاتورة (غير مدعوم في المحلل النصي بعد)",
  "مردود": "المردودات تتطلب ربطًا بالعملية الأصلية (غير مدعومة في المحلل النصي بعد)",
  "ضريب": "الضريبة تتطلب إعداد النسبة وحساب الضريبة (غير مدعومة في المحلل النصي بعد)",
  "قرض": "القروض تتطلب فصل الأصل عن الفائدة (غير مدعومة في المحلل النصي بعد)",
  "اهلاك": "الإهلاك يتطلب سياسة وعمرًا إنتاجيًا (غير مدعوم في المحلل النصي بعد)",
};

export type Flow = "in" | "out" | "fixed";

export interface RuleDef {
  id: string;
  label: string;
  flow: Flow;
  /** Every group must contain ≥1 hit; `not` words veto the rule. */
  all: readonly (readonly string[])[];
  not?: readonly string[];
  /** Account that is the "other side" (credited for 'in', debited for 'out'); may depend on policy/text. */
  main?: (c: { perpetual: boolean; norm: string }) => { code: string; ask?: undefined } | { ask: string; code?: undefined };
  /** Account used when settlement is "on credit" (receivable/payable); absent ⇒ credit not allowed. */
  creditCode?: string;
  fixed?: { debit: string; credit: string };
}

const expenseCode = (norm: string): string => {
  if (/ايجار/.test(norm)) return "5201";
  if (/رواتب|مرتبات|اجور/.test(norm)) return "5202";
  if (/كهرباء|مياه|غاز|اتصالات/.test(norm)) return "5203";
  return "5299";
};

export const RULES: readonly RuleDef[] = [
  { id: "deposit_to_bank", label: "إيداع نقدية بالبنك", flow: "fixed",
    all: [["ايداع", "اودع"], ["نقد"], ["بنك"]], not: ["راس مال", "عميل"], fixed: { debit: "1102", credit: "1101" } },
  { id: "withdraw_from_bank", label: "سحب نقدية من البنك", flow: "fixed",
    all: [["سحب"], ["بنك"]], not: ["مسحوبات"], fixed: { debit: "1101", credit: "1102" } },
  { id: "capital", label: "رأس المال", flow: "in", all: [["راس مال"]], main: () => ({ code: "3101" }) },
  { id: "customer_collection", label: "تحصيل من عميل", flow: "in",
    all: [["حصل", "تحصيل", "استلم", "قبض"], ["عميل"]], main: () => ({ code: "1201" }) },
  { id: "supplier_payment", label: "سداد لمورد", flow: "out",
    all: [["سدد", "سداد", "دفع"], ["مورد"]], main: () => ({ code: "2101" }) },
  { id: "purchase", label: "شراء بضاعة", flow: "out",
    all: [["اشتر", "شراء"], ["بضاع", "مشتريات"]], creditCode: "2101",
    main: (c) => ({ code: c.perpetual ? "1301" : "5101" }) },
  { id: "sale", label: "بيع بضاعة", flow: "in", all: [["باع", "بيع", "مبيعات", "بعت"]], creditCode: "1201",
    main: (c) => c.perpetual
      ? { ask: "الجرد المستمر: أدخل تكلفة البضاعة المباعة لتسجيل قيد التكلفة (غير مذكورة في النص)" }
      : { code: "4101" } },
  { id: "expense", label: "مصروف", flow: "out",
    all: [["ايجار", "رواتب", "مرتبات", "اجور", "كهرباء", "مياه", "غاز", "اتصالات"]], creditCode: "2103",
    main: (c) => ({ code: expenseCode(c.norm) }) },
];

export interface Settle { code: string; label: string }

export function settlementOptions(flow: Flow, methods: readonly Method[], creditCode?: string): { opts: Settle[] } | { ask: string } {
  if (methods.length === 0) return { ask: "لم يتضح أسلوب السداد/التحصيل: نقدًا أم بنك أم شيك أم على الحساب؟" };
  if (methods.length > 1) return { ask: "ذُكرت أكثر من طريقة سداد/تحصيل؛ حدّد الطريقة المقصودة." };
  const m = methods[0] as Method;
  if (m === "cash") return { opts: [{ code: "1101", label: "نقدًا (الخزينة)" }] };
  if (m === "bank") return { opts: [{ code: "1102", label: "عن طريق البنك" }] };
  if (m === "credit")
    return creditCode ? { opts: [{ code: creditCode, label: "على الحساب" }] }
      : { ask: "هذه العملية لا تقبل التسوية على الحساب؛ حدّد النقدية أو البنك." };
  // Textbook (pp.107-110): a RECEIVED cheque is deposited in the bank, kept in the treasury, or sent for collection.
  // A cheque ISSUED by the firm is credited to the bank (p.66).
  return flow === "in"
    ? { opts: [{ code: "1102", label: "شيك أُودع فورًا بالبنك (ص107)" }, { code: "1101", label: "شيك محتفظ به بالخزينة (ص109)" }, { code: "1103", label: "شيك أُرسل للبنك للتحصيل — شيكات برسم التحصيل (ص108-109)" }] }
    : { opts: [{ code: "1102", label: "شيك مسحوب على حساب الشركة بالبنك (ص66)" }] };
}

export type { Money };
