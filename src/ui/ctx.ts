import type { AppState, Operation, Workspace, ToolResult } from "../domain/index.js";

export interface Nav {
  jf: { q: string; from: string; to: string };
  lf: { code: string; from: string; to: string; entry: string };
  tf: { to: string; zero: boolean; mode: "bal" | "full" };
  sel: Set<string>;
  histSel: Set<string>;
  noteSel: Set<string>;
  opOrder: "newest" | "oldest";
  newOp: boolean;
  undo: Workspace | null;
  undoMsg: string;
  msg: string;
  calc: { expr: string; mem: number; tab: "calc" | "tools" | "history"; tool: string; f: Record<string, string>; out: ToolResult | string | null; save: boolean; shown: string };
  ruleQ: string; ruleKind: string; editRule: string; tutorQ: string; tutorEntry: string;
}
export interface Ctx {
  readonly app: AppState; readonly op: Operation; readonly ws: Workspace; readonly st: Nav;
  commit(w: Workspace): void;
  updateOp(fn: (o: Operation) => Operation): void;
  setApp(a: AppState): void;
  go(s: string): void;
  render(): void;
  say(t: string): void;
  uid(): string;
  now(): string;
}
