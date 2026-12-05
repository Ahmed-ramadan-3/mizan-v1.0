import type { Account, AccountType, Side } from "./accounts.js";
import type { JournalEntry } from "./journal.js";
import { BOOK_RULES, PARSER_RULE_SOURCES, type Source } from "./bookRules.js";
import { sum } from "./money.js";

const TYPE_AR: Record<AccountType, string> = { asset: "أصل", liability: "خصم (التزام)", equity: "حقوق ملكية", revenue: "إيراد", expense: "مصروف" };
export interface LineExplanation { accountCode: string; accountName: string; side: Side; effect: "increase" | "decrease"; text: string; ruleId: string }

/** Single source of truth for "why debit / why credit" — used by the parser AND the tutor. */
export function explainLine(acc: Account, side: Side): LineExplanation {
  const inc = acc.normal === side;
  const sideAr = side === "debit" ? "مدينًا" : "دائنًا";
  const nat = acc.normal === "debit" ? "مدين" : "دائن";
  return { accountCode: acc.code, accountName: acc.nameAr, side, effect: inc ? "increase" : "decrease", ruleId: "debit-credit-rules",
    text: `${side === "debit" ? "من" : "إلى"} حـ/ ${acc.nameAr}: ${TYPE_AR[acc.type]} طبيعته ${nat}، ${inc ? "زاد" : "نقص"} فيُسجَّل ${sideAr}.` };
}

export interface EntryExplanation { lines: LineExplanation[]; checks: string[]; sources: Source[]; unresolved: string[] }
export function explainEntry(accounts: readonly Account[], e: JournalEntry): EntryExplanation {
  const lines: LineExplanation[] = [];
  const unresolved: string[] = [];
  for (const l of e.lines) {
    const acc = accounts.find((a) => a.code === l.accountCode);
    if (acc) lines.push(explainLine(acc, l.side)); else unresolved.push(`الحساب ${l.accountCode} غير موجود في الدليل`);
  }
  const d = sum(e.lines.filter((l) => l.side === "debit").map((l) => l.amount)), c = sum(e.lines.filter((l) => l.side === "credit").map((l) => l.amount));
  const checks = [d === c ? "مجموع «منه» = مجموع «له» → القيد متوازن." : "مجموع «منه» لا يساوي مجموع «له» → راجع القيد قبل الترحيل."];
  if (e.lines.filter((l) => l.side === "debit").length > 1) checks.push("الطرف المدين متعدد → يُكتب «من مذكورين» (ص66).");
  if (e.lines.filter((l) => l.side === "credit").length > 1) checks.push("الطرف الدائن متعدد → يُكتب «إلى مذكورين» (ص66).");
  const ids = new Set(["journal-layout", "debit-credit-rules", ...(e.ruleId ? PARSER_RULE_SOURCES[e.ruleId] ?? [] : [])]);
  const sources = BOOK_RULES.filter((r) => ids.has(r.id)).flatMap((r) => r.sources);
  if (!e.ruleId) unresolved.push("القيد لم يُنشأ من قاعدة آلية؛ الشرح مبني على قواعد المدين والدائن العامة فقط.");
  return { lines, checks, sources, unresolved };
}
