export type AccountType = "asset" | "liability" | "equity" | "revenue" | "expense";
export type Side = "debit" | "credit";

export interface Account {
  code: string;
  nameAr: string;
  type: AccountType;
  normal: Side;
  active: boolean;
}

const a = (code: string, nameAr: string, type: AccountType, normal: Side): Account =>
  ({ code, nameAr, type, normal, active: true });

/** EDITABLE educational starter chart (Egyptian teaching context) — not a universal chart. */
export const STARTER_CHART: readonly Account[] = [
  a("1101", "الخزينة", "asset", "debit"),
  a("1102", "البنك", "asset", "debit"),
  a("1103", "شيكات برسم التحصيل", "asset", "debit"),
  a("1201", "العملاء", "asset", "debit"),
  a("1301", "المخزون", "asset", "debit"),
  a("1401", "المعدات", "asset", "debit"),
  a("1402", "مجمع إهلاك المعدات", "asset", "credit"),
  a("2101", "الدائنون", "liability", "credit"),
  a("2102", "أوراق الدفع", "liability", "credit"),
  a("2103", "مصروفات مستحقة", "liability", "credit"),
  a("2201", "القروض", "liability", "credit"),
  a("3101", "رأس المال", "equity", "credit"),
  a("3102", "المسحوبات الشخصية", "equity", "debit"),
  a("4101", "المبيعات", "revenue", "credit"),
  a("4102", "مردودات المبيعات", "revenue", "debit"),
  a("4103", "خصم مسموح به", "revenue", "debit"),
  a("5101", "المشتريات", "expense", "debit"),
  a("5102", "مردودات المشتريات", "expense", "credit"),
  a("5103", "خصم مكتسب", "expense", "credit"),
  a("5104", "تكلفة البضاعة المباعة", "expense", "debit"),
  a("5201", "مصروف الإيجار", "expense", "debit"),
  a("5202", "مصروف الرواتب", "expense", "debit"),
  a("5203", "مصروف المرافق", "expense", "debit"),
  a("5299", "مصروفات أخرى", "expense", "debit"),
];

/** Returns a list of problems (empty = valid). */
export function validateChart(chart: readonly Account[]): string[] {
  const errs: string[] = [];
  const seen = new Set<string>();
  for (const x of chart) {
    if (!/^\d{3,8}$/.test(x.code)) errs.push(`رمز الحساب غير صالح: ${x.code}`);
    if (seen.has(x.code)) errs.push(`رمز مكرر: ${x.code}`);
    seen.add(x.code);
    if (!x.nameAr.trim()) errs.push(`اسم الحساب فارغ: ${x.code}`);
  }
  return errs;
}

/** Account codes used in any posted line cannot be deleted — only deactivated. */
export function canDeleteAccount(code: string, usedCodes: ReadonlySet<string>): boolean {
  return !usedCodes.has(code);
}
