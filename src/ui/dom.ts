import { type Balance, type Side, formatMoney } from "../domain/index.js";

export type Ch = Node | string | null | false | undefined;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string | ((e: Event) => void)> = {}, ...kids: Ch[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) typeof v === "function" ? el.addEventListener(k.slice(2), v) : el.setAttribute(k, v);
  for (const c of kids) if (c) el.append(c); // strings become text nodes → untrusted text can never become markup
  return el;
}
export const money = (m: number): string => formatMoney(m);
export const plain = (m: number): string => formatMoney(m).replace(/,/g, "");
export const sideAr = (s: Side): string => (s === "debit" ? "مدين" : "دائن");
export const bal = (b: Balance): string => `${money(b.amount)} ${b.amount ? sideAr(b.side) : ""}`;
export const tbl = (head: Ch[], rows: Ch[][], cls = ""): HTMLElement =>
  h("div", { class: "tw" }, h("table", cls ? { class: cls } : {}, h("thead", {}, h("tr", {}, ...head.map((x) => h("th", {}, x)))),
    h("tbody", {}, ...rows.map((r) => h("tr", {}, ...r.map((c) => h("td", {}, c)))))));
export function download(name: string, text: string, mime: string): void {
  const a = h("a", { href: URL.createObjectURL(new Blob([text], { type: mime })), download: name });
  document.body.append(a); a.click(); a.remove();
}
export const csvCell = (v: string | number): string => {
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // spreadsheet formula-injection guard
  return `"${s.replace(/"/g, '""')}"`;
};
/** Book date style: day/month (e.g. 1/1). */
export const dm = (iso: string): string => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`;
export const today = (): string => new Date().toISOString().slice(0, 10);
