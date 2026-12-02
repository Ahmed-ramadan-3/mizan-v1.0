/** Money is an integer count of minor units (piastres). No floating point is ever used for totals. */
export type Money = number;

/** Parses "1,000.50" → 100050. Returns null for invalid input or >2 decimals (never rounds silently). */
export function parseMoney(raw: string): Money | null {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(raw.replace(/,/g, "").trim());
  if (!m) return null;
  const v = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(v) ? v : null;
}

export function formatMoney(m: Money): string {
  const abs = Math.abs(m);
  const whole = Math.trunc(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${m < 0 ? "-" : ""}${whole}.${String(abs % 100).padStart(2, "0")}`;
}

export function add(a: Money, b: Money): Money {
  const r = a + b;
  if (!Number.isSafeInteger(r)) throw new RangeError("Money overflow");
  return r;
}

export function sum(list: readonly Money[]): Money {
  return list.reduce(add, 0);
}

/** "2.5" → 250 (hundredths of a percent). Max 2 decimals, 0–100%. */
export function parseRateBp(raw: string): number | null {
  const m = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(raw.trim());
  if (!m) return null;
  const bp = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return bp <= 10000 ? bp : null;
}

/** amount × rate, rounded HALF UP to the nearest piastre (the one explicit rounding rule). */
export function applyRate(amount: Money, bp: number): Money {
  if (amount < 0 || bp < 0) throw new RangeError("applyRate expects non-negative inputs");
  const r = Math.floor((amount * bp + 5000) / 10000);
  if (!Number.isSafeInteger(amount * bp)) throw new RangeError("Money overflow");
  return r;
}
