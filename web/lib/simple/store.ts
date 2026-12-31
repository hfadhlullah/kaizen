// What Simple's screen shows: the page, the project it is narrowed to, the open task, the menu. The data is the server
// store's (lib/server); this only holds where the person is and what they started and can still take back.
import { create } from "zustand";
import { toastUndo } from "@lib/core";
import type { Screen } from "@lib/run";
import type { Outside } from "./model.ts";

export type Tab = "chat" | "tasks" | "terminal" | "search" | "board" | "notes" | "icebox" | "older" | "settings";
// A browser or an editor this device has open: the server knows only terminals.
export type Local = {
  id: string;
  kind: "browser" | "editor";
  title: string;
  dir: string;
  ws: string;
  item?: string; // the task it was opened from
};
export type Pending = { label: string; left: number };
type Simple = {
  tab: Tab;
  project: string; // a project's .kaizen dir; "" is Everything
  home: boolean; // the Terminal page shows Home: the sessions with no project
  open: string | null; // the open task's key (model.ts itemKey)
  step: string | null; // the step the open task is asked to show, once
  panel: boolean; // the Tasks panel beside the page
  fold: boolean; // the side menu folded away
  menu: boolean; // the phone's menu
  to: string | null; // the open task the one message box writes to
  outside: Outside[];
  pending: Record<string, Pending>; // a decision that is sent when its seconds are over
  sent: Record<string, { mark: string; line: string }>; // answers the agent has not taken up yet (model.ts onItsWay)
  look: { url: string; item?: string; dir: string } | null; // the phone's page over a task or the chat
  opens: Local[];
  at: string; // the tab in use on the Terminal page
  turn: number; // counts the times a session was chosen: its terminal takes the cursor
  hidden: string[]; // agents that run on with their tab closed (by an older version: closing one ends it now)
  ended: string[]; // sessions closed here and on their way out: in no list any more
  shut: string[]; // projects whose sessions are folded in the menu
  screens: Screen[]; // its tabs and split panes (lib/run/layout.ts), a computer's only
};
const read = <T>(k: string, d: T): T => {
  try {
    return { ...d, ...JSON.parse(localStorage.getItem(k) || "{}") };
  } catch {
    return d;
  }
};
// What this device keeps between visits: the open tabs and how they are arranged, the menu and the Tasks panel.
const KEY = "kz-simple",
  kept = read<{
    opens: Local[];
    at: string;
    hidden: string[];
    shut: string[];
    screens: Screen[];
    fold: boolean;
    panel?: boolean;
  }>(KEY, {
    opens: [],
    hidden: [],
    shut: [],
    at: "",
    screens: [],
    fold: false,
  });
const wide = () => typeof matchMedia !== "undefined" && matchMedia("(min-width:1080px)").matches;
export const useSimple = create<Simple>()(() => ({
  tab: "chat",
  project: "",
  home: false,
  open: null,
  step: null,
  panel: kept.panel ?? wide(),
  fold: kept.fold,
  menu: false,
  to: null,
  outside: [],
  pending: {},
  sent: {},
  look: null,
  opens: kept.opens,
  at: kept.at,
  turn: 0,
  hidden: kept.hidden,
  ended: [],
  shut: kept.shut,
  screens: kept.screens,
}));
export const getSimple = useSimple.getState;
export const setSimple = useSimple.setState;
useSimple.subscribe((s, p) => {
  const { opens, at, hidden, shut, screens, fold, panel } = s,
    now = { opens, at, hidden, shut, screens, fold, panel };
  if (Object.entries(now).every(([k, v]) => p[k as keyof typeof now] === v)) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(now));
  } catch {}
});

/** The project the chat, the tabs and the Sessions list are narrowed to. The other pages (Tasks, Search, ...) show all. */
export const scopeOf = (s: { tab: Tab; project: string; home: boolean }) =>
  s.tab === "terminal" && s.home ? HOME : s.tab === "chat" || s.tab === "terminal" ? s.project : "";
/** Home, where a project's dir would stand. */
export const HOME = "home";
export const goTab = (tab: Tab) => setSimple({ tab, open: null, look: null, menu: false, to: null });
export const goHome = () => setSimple({ home: true, tab: "terminal", open: null, look: null, menu: false, to: null });
export const goProject = (project: string) =>
  setSimple({ project, home: false, tab: "chat", open: null, look: null, menu: false, to: null });
export const openItem = (open: string | null, step: string | null = null) =>
  setSimple((s) => ({ open, step, menu: false, to: null, panel: open ? true : s.panel }));

// ---- decisions: five seconds to take one back, then it is sent. Leaving the page sends it at once, so none is lost.
const SECONDS = 5;
const waiting = new Map<string, { timer: ReturnType<typeof setInterval>; run: () => void }>();
const drop = (key: string) => {
  const w = waiting.get(key);
  if (w) clearInterval(w.timer);
  waiting.delete(key);
  setSimple((s) => {
    const { [key]: _, ...pending } = s.pending;
    return { pending };
  });
  return w;
};
export function later(key: string, label: string, run: () => void) {
  if (waiting.has(key)) return;
  const send = () => drop(key)?.run();
  const timer = setInterval(() => {
    const p = getSimple().pending[key];
    if (!p || p.left <= 1) send();
    else setSimple((s) => ({ pending: { ...s.pending, [key]: { ...p, left: p.left - 1 } } }));
  }, 1000);
  waiting.set(key, { timer, run });
  setSimple((s) => ({ pending: { ...s.pending, [key]: { label, left: SECONDS } } }));
}
export const takeBack = (key: string) => void drop(key);
export const sendNow = () => [...waiting.keys()].forEach((k) => drop(k)?.run());
// The same for something that leaves the screen at once: the Undo is in the toast.
export function goneLater(key: string, label: string, run: () => void) {
  if (waiting.has(key)) return;
  const close = toastUndo(label, () => takeBack(key));
  later(key, label, () => (close(), run()));
}
