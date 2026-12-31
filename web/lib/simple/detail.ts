// One task in full: what was said in it, its results and the run behind it. Read when a card or a task opens, and again when
// the task moves. Kept per task, so a card and the task's own page share one read.
import { useEffect } from "react";
import { create } from "zustand";
import { getTask } from "@lib/core";
import type { BranchDoc, GitDoc } from "@lib/git";
import type { TaskPageData } from "@lib/task";
import type { Item } from "./model.ts";

export type Finding = { n: number; text: string; done?: boolean; severity?: string };
export type Left = { n: number; text: string; done?: boolean };
/** A design chosen for the run; `before` is the step it came before (cli/concepts.ts), null when it came after the end. */
export type Concept = {
  title: string;
  name?: string;
  choosing?: boolean;
  earlier?: boolean;
  before: "plan" | "build" | "review" | "done" | null;
  at?: number;
  text?: string;
  shots: string[];
};
export type RunDetail = {
  id: string;
  request: string | null;
  explore: string | null;
  plan: string | null;
  impl: string | null;
  review: string | null;
  backlog: string | null;
  notes: string | null;
  progress: string | null;
  shown?: { url?: string; image?: string; at: number } | null; // what its agent last put forward to look at
  concepts?: Concept[]; // none from a board that is older than this page
  findings: Finding[];
  activity?: { t: number; text: string }[]; // what its agent did, from its own hooks, newest last; Claude only
  git?: GitDoc | null;
  branch?: BranchDoc | null;
};
export type Detail = {
  sessionRequest?: string;
  data?: TaskPageData;
  run?: RunDetail;
  loaded: boolean;
  failed?: boolean;
};
const EMPTY: Detail = { loaded: false };
const useDetails = create<Record<string, Detail>>()(() => ({}));
const asked = new Map<string, number>();

export async function readDetail(i: Item, retry = true): Promise<void> {
  if (!i.task) {
    if (i.agent !== "codex" || !i.session || useDetails.getState()[i.key]?.sessionRequest) return;
    const request = await fetch(`/shell/request?key=${encodeURIComponent(i.session)}`)
      .then(async (r) => (r.ok ? (await r.json()).request : ""))
      .catch(() => "");
    if (request) useDetails.setState({ [i.key]: { loaded: true, sessionRequest: request } });
    return;
  }
  const n = (asked.get(i.key) ?? 0) + 1;
  asked.set(i.key, n);
  const [task, run] = await Promise.all([
    // A run from before tasks has no task of its own until something is done with it.
    i.task.legacy ? null : getTask(i.id, i.dir).catch(() => null),
    i.run
      ? fetch(`/run/${encodeURIComponent(i.run)}?dir=${encodeURIComponent(i.dir)}`)
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
      : null,
  ]);
  // Only the newest read counts; a read that failed keeps what was there.
  if (asked.get(i.key) !== n) return;
  // A task still in the inbox has neither to read: that is no failure.
  const failed = !task && !run && (!i.task.legacy || !!i.run);
  // A busy board can miss one read: ask once more before saying so.
  if (failed && retry) {
    await new Promise((r) => setTimeout(r, 1500));
    return asked.get(i.key) === n ? readDetail(i, false) : undefined;
  }
  useDetails.setState((s) => ({
    [i.key]: {
      loaded: true,
      failed,
      data: task?.ok ? task.body : s[i.key]?.data,
      run: run?.id ? run : s[i.key]?.run,
    },
  }));
}
/** The details of a task while it is on screen; `null` reads nothing. */
export function useDetail(i: Item | null | undefined): Detail {
  const key = i ? [i.key, i.run, i.state, i.at, i.task?.revision, i.line].join("|") : "",
    working = i?.state === "working";
  useEffect(() => {
    if (!i?.task && !(i?.session && i.agent === "codex")) return;
    void readDetail(i);
    if (!working && i.task) return;
    const t = setInterval(() => document.visibilityState === "visible" && void readDetail(i), 4000);
    return () => clearInterval(t);
  }, [key]);
  return useDetails((s) => (i && s[i.key]) || EMPTY);
}
export const detailNow = (key: string) => useDetails.getState()[key] ?? EMPTY;

// ---- what the page shows from it, without the page
// The plan as its steps: the Work list's bullets, in the plan's own words. None when the plan has no such list.
export function planSteps(plan: string | null | undefined): string[] {
  const m = /^##+\s*(?:Work list|Daftar kerja)[^\n]*\n([\s\S]*?)(?=^##\s|(?![\s\S]))/im.exec(plan ?? "");
  return (m?.[1] ?? "").split("\n").flatMap((l) => {
    const x = /^(?:[-*]|\d+[.)])\s+(?:\[[ xX~]\]\s+)?(.+)$/.exec(l);
    return x ? [plain(x[1]!)] : [];
  });
}
// What a report says first, under its title: the result in a sentence or two. Empty when it starts with a list or a heading.
export const lead = (impl: string | null | undefined): string => {
  const p = (impl ?? "")
    .replace(/^\s*(?:#\s[^\n]*\n+)?/, "")
    .split(/\n\s*\n/)[0]!
    .trim();
  return /^(?:[#>|`!-]|\*\s|\d+[.)]\s|https?:)/.test(p) ? "" : plain(p.replace(/\s+/g, " "));
};
export const plain = (md: string) =>
  md
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|__|`/g, "")
    .trim();
// The lines a run left for later (its backlog file): the open ones, numbered as the file has them.
export const leftLines = (md: string | null | undefined): Left[] => {
  let n = 0;
  return (md ?? "").split("\n").flatMap((l) => {
    const x = /^\s*-\s*(open|done|rejected):\s*(.+)$/.exec(l);
    return x ? [{ n: ++n, text: plain(x[2]!), done: x[1] !== "open" }] : [];
  });
};
