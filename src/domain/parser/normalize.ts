/** Arabic-Indic / Persian digits → Western digits. */
export function toWesternDigits(s: string): string {
  return s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
}

/** Deterministic normalization used for matching only (display uses the original text). */
export function normalizeArabic(s: string): string {
  return toWesternDigits(s)
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "") // tashkeel + tatweel
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/٬/g, ",")
    .replace(/٫/g, ".")
    .replace(/\s+/g, " ")
    .trim();
}

/** Returns the dictionary words (normalized) found in already-normalized text. */
export function findWords(norm: string, words: readonly string[]): string[] {
  return words.filter((w) => norm.includes(normalizeArabic(w)));
}
