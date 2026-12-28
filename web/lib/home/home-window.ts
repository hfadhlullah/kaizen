// The floating Home window: agents and shells in kaizen's own folder (~/.kaizen/home), so you can talk to an agent
// before choosing a project. A panel over every view of the board; minimized, it waits as a "Home" row at the top of the
// Projects list, its terminals still running. Ctrl+Alt+A or the button at the bottom right toggles it. The server places
// these terminals itself (POST /shell with home: true); the page never names a folder. components/home/home-window.tsx
// draws it; board/home-ws.ts wires the events only the old code can see. The rules here have no DOM (home-window.test.ts).
import { create } from "zustand";
import { ask, isPhone, toast } from "@lib/core";
import { openTerm } from "@lib/rail/rail-actions.ts";
import { getServer, onServer, readShells, setShells } from "@lib/server";
import { dirtyPaths } from "@lib/editor";
import { forgetPane, paneOf } from "@lib/run/editor-store.ts";
import { addGuest, dropGuest, guests, HOME_WSK, useGuests, type Guest } from "@lib/tabs/guests.ts";
import {
  boxesOf,
  leaves,
  moveItem,
  nearestPane,
  reconcile,
  rects,
  resize,
  type Dir,
  type Screen,
} from "@lib/run/layout.ts";

export type HomeWsState = "open" | "min" | "closed";
export type HomeShell = { key: string; run?: string; title: string; agent?: string; dir?: string; guest?: Guest };
export type Place = { x: number; y: number };
export const STATE_KEY = "kz-home-ws";
export const WINDOW_AT = "kz-home-ws-at";
export const BUTTON_AT = "kz-home-ws-btn";
const TABS_KEY = "kz-home-tabs"; // the tabs and their splits
const TAB_KEY = "kz-home-tab"; // the one shown
const DOCK_KEY = "kz-home-dock"; // "1": placed on the right of the page
const DOCK_W = "kz-home-dock-w";
// Only these agents have a mark of their own in the sprite.
export const AGENT_MARKS = ["claude", "codex", "gemini"];
export const markOf = (cmd?: string) => (cmd && AGENT_MARKS.includes(cmd) ? cmd : "ai");

// The Home window's terminals, in the server's order, less those asked to exit (the server lists them for up to 5 s more:
// an agent gets its /exit first). Never tabs again.
export const homeTabs = (shells: HomeShell[], ending: string[]) =>
  shells.filter((s) => s.run === "home" && !ending.includes(s.key));
// What the window holds: its terminals, then the workspace tabs that stand here (lib/run/guests.ts).
export const homeItems = (shells: HomeShell[], ending: string[], hosted: Guest[]): HomeShell[] => [
  ...homeTabs(shells, ending),
  ...hosted.map((guest) => ({ key: guest.key, title: guest.title, guest })),
];
// A tab holds one terminal, or several split side by side (the run workspace's layout rules, lib/run/layout.ts). The tabs for
// the terminals that are open: ended ones leave theirs, a new one gets a tab of its own named after it. The tab shown stays,
// else the last.
export function homeScreens(screens: Screen[], on: string, keys: string[]): { screens: Screen[]; on: string } {
  let next = screens;
  for (const k of keys)
    next = reconcile(next, on, [...next.flatMap((s) => leaves(s.tree)), k], null, () => idFor(next, k)).screens;
  next = reconcile(next, on, keys, null, () => "").screens;
  return { screens: next, on: next.some((s) => s.id === on) ? on : (next[next.length - 1]?.id ?? "") };
}
// A split terminal's old tab may still be open under its name, so a taken name gets a number.
const idFor = (screens: Screen[], key: string) => {
  let id = key;
  for (let n = 2; screens.some((s) => s.id === id); n++) id = key + "." + n;
  return id;
};
// Saved tabs, or none when the text is not a list of them.
export const readScreens = (raw: string | null): Screen[] => {
  try {
    const l = JSON.parse(raw ?? "[]");
    return Array.isArray(l) &&
      l.every((s) => typeof s?.id === "string" && s.tree && leaves(s.tree).every((k) => typeof k === "string"))
      ? l
      : [];
  } catch {
    return [];
  }
};
// The docked window's width: what was dragged, but the page keeps room beside it whatever the window's size.
export const dockCss = (w: number) => `max(360px, min(${Math.round(w)}px, 65vw))`;
// A spot kept inside the window: `w` wide, never lost off the right, or more than 40 px up from the bottom.
export const clampPlace = (p: Place, w: number, vw: number, vh: number): Place => ({
  x: Math.max(0, Math.min(vw - w, p.x)),
  y: Math.max(0, Math.min(vh - 40, p.y)),
});
export const readPlace = (raw: string | null): Place | null => {
  try {
    const at = JSON.parse(raw ?? "null");
    return Number.isFinite(at?.x) && Number.isFinite(at?.y) ? { x: at.x, y: at.y } : null;
  } catch {
    return null;
  }
};
// Dragged to the right edge: the pointer is on it, or a good part of the window (its right side at `right`) is past it.
export const atRightEdge = (x: number, right: number, vw: number) => x >= vw - 12 || right > vw + 60;
// A press that moved 4 px or more is a drag, so the button's click is skipped.
export const isDrag = (dx: number, dy: number) => Math.hypot(dx, dy) >= 4;
// A saved state that brings the window back on a page load: a computer only, and only open or minimized.
export const restoredState = (raw: string | null, phone: boolean): HomeWsState | null =>
  !phone && (raw === "open" || raw === "min") ? raw : null;

const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const keep = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* the state lasts this page only */
  }
};

type Ws = {
  st: HomeWsState;
  max: boolean;
  dock: boolean; // on the right of the page, which makes room for it
  dockW: number;
  screens: Screen[];
  on: string; // the tab shown, by its screen's id
  menu: boolean; // the + menu, opened from the keyboard
  cursor: number; // counts the asks to put the cursor in the pane in focus
  ending: string[];
  agents: { cmd: string; name: string; yolo?: boolean; bypassDefault?: boolean }[];
  dflt: string;
  agentsRead: boolean;
};
export const useHomeWs = create<Ws>()(() => ({
  st: "closed",
  max: false,
  dock: read(DOCK_KEY) === "1",
  dockW: Number(read(DOCK_W)) || 640,
  screens: readScreens(read(TABS_KEY)),
  on: read(TAB_KEY) ?? "",
  menu: false,
  cursor: 0,
  ending: [],
  agents: [],
  dflt: "",
  agentsRead: false,
}));
const set = useHomeWs.setState;
const get = useHomeWs.getState;
// The live shells are the server store's slice (the footer and the Terminal page read it too).
const tabsNow = () => homeItems(getServer().shells, get().ending, guests());
const saveTabs = () => {
  keep(TABS_KEY, JSON.stringify(get().screens));
  keep(TAB_KEY, get().on);
};
function sync() {
  const s = get(),
    next = homeScreens(
      s.screens,
      s.on,
      tabsNow().map((t) => t.key),
    );
  if (next.screens === s.screens && next.on === s.on) return;
  set(next);
  saveTabs();
}
onServer((s) => s.shells, sync);
useGuests.subscribe(sync);
// Shows a terminal: its tab, with it as the pane in focus.
function showKey(key: string) {
  set((s) => {
    const sc = s.screens.find((x) => leaves(x.tree).includes(key));
    return sc
      ? { on: sc.id, screens: s.screens.map((x) => (x === sc && x.focus !== key ? { ...x, focus: key } : x)) }
      : s;
  });
}

// `keepIt` is false where a phone opens Home only when asked and never on the next page load.
export function showHomeWs(st: HomeWsState, keepIt = true) {
  set({ st });
  if (keepIt) keep(STATE_KEY, st);
}
export function startHomeWs(search: string) {
  const q = new URLSearchParams(search);
  // Sent here by wsHref() for a Home terminal (Search on the notebook or video page).
  if (q.has("homews")) {
    q.delete("homews");
    history.replaceState(history.state, "", "/?" + q);
    set({ st: "open" });
    if (!isPhone()) keep(STATE_KEY, "open");
    return true;
  }
  const st = restoredState(read(STATE_KEY), isPhone());
  if (st) set({ st });
  return st === "open";
}
export const selectHomeTab = (on: string) => {
  set({ on });
  saveTabs();
};
export const toggleMax = () => set((s) => ({ max: !s.max }));
export function setDock(dock: boolean) {
  set({ dock, max: false });
  keep(DOCK_KEY, dock ? "1" : "");
}
export const setDockW = (dockW: number) => set({ dockW });
export const saveDockW = () => keep(DOCK_W, String(get().dockW));
// The pane last clicked or typed in is the one a split divides.
export const focusHomePane = (key: string) => {
  const s = get(),
    sc = s.screens.find((x) => x.id === s.on);
  if (sc && sc.focus !== key && leaves(sc.tree).includes(key)) (showKey(key), saveTabs());
};
export const sizeHomePanes = (id: string, path: number[], i: number, f: number) =>
  set((s) => ({ screens: s.screens.map((x) => (x.id === id ? { ...x, tree: resize(x.tree, path, i, f) } : x)) }));
export const saveHomePanes = saveTabs;

export async function readHomeAgents() {
  if (get().agentsRead) return;
  try {
    const r = await (await fetch("/agents?home=1")).json();
    set({ agents: r.agents ?? [], dflt: r.default ?? "", agentsRead: true });
  } catch {
    /* the menu offers Shell alone */
  }
}
export async function refreshHomeWs() {
  await readShells(); // the poller's read: offline, the list stays as it was
}
/** A tab from the workspace beside it (lib/run/tab-move.ts put it on the list): shown, first in the row when the right side was
 * opened for it, so Home's own tabs come after. */
export function showMoved(key: string, first: boolean) {
  sync();
  showKey(key);
  if (first)
    set((s) => {
      const sc = s.screens.find((x) => x.id === s.on);
      return sc ? { screens: [sc, ...s.screens.filter((x) => x !== sc)] } : s;
    });
  saveTabs();
}
// Browser and Editor from the +. The Browser is Home's own (one: it is one address). An Editor needs a project's files, so it is
// the open workspace's.
export function addHomeBrowser() {
  const had = guests().find((g) => g.kind === "local" && g.wsk === HOME_WSK);
  const g = had ?? addGuest({ id: "local", kind: "local", title: "Browser", wsk: HOME_WSK, dir: "", ws: "" });
  showMoved(g.key, false);
}
export function addHomeEditor(w: { k: string; dir: string; ws: string }, id: string) {
  showMoved(addGuest({ id, kind: "editor", title: "Editor", wsk: w.k, dir: w.dir, ws: w.ws }).key, false);
}
// No `yolo`: the server applies that agent's saved bypass setting, as a run workspace's + does by default.
// `split`: beside or below the pane in focus, not in a tab of its own.
export async function startHomeShell(agent?: string, yolo?: boolean, prompt?: string, split?: Dir) {
  const at = get().screens.find((x) => x.id === get().on);
  const r = await fetch("/shell", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      home: true,
      ...(agent ? { agent, ...(yolo === undefined ? {} : { yolo }), ...(prompt ? { prompt } : {}) } : {}),
    }),
  }).catch(() => null);
  if (!r?.ok) {
    let why = "";
    try {
      why = (await r!.json()).error;
    } catch {
      /* no reason given */
    }
    return toast(why ? "No new terminal: " + why : "No new terminal" + (r ? ` (${r.status})` : ""));
  }
  const sh = await r.json();
  setShells([...getServer().shells.filter((x) => x.key !== sh.key), sh]);
  // It has a tab of its own by now; a split moves it. The pane it splits may have closed while it started: then it stays there.
  const here = split && at && get().screens.find((x) => x.id === at.id && leaves(x.tree).includes(at.focus));
  if (here) {
    const next = moveItem(get().screens, sh.key, here.id, { pane: at.focus, dir: split, before: false }, () => sh.key);
    if (next) set(next);
  }
  showKey(sh.key);
  saveTabs();
}
// An empty workspace that opens starts the default agent, as an empty run workspace does.
async function startDefault() {
  await readHomeAgents();
  const { agents, dflt } = get();
  await startHomeShell((agents.find((x) => x.cmd === dflt) ?? agents[0])?.cmd);
}
// The list may not be read yet (just after a page load): ask before starting a second agent.
export const startIfEmpty = () => refreshHomeWs().then(() => !tabsNow().length && startDefault());
const exit = async (key: string) => {
  const g = guests().find((x) => x.key === key);
  if (g) return closeGuest(g);
  set((s) => ({ ending: [...s.ending, key] }));
  sync();
  return fetch("/pty/exit", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ key }),
  }).catch(() => null);
};
export const closeHomePane = (key: string) => exit(key);
// A tab's × ends every terminal split in it.
export async function closeHomeTab(id: string) {
  const sc = get().screens.find((x) => x.id === id);
  if (sc) await Promise.all(leaves(sc.tree).map(exit));
}
// An Editor with unsaved files asks first, as its tab does in a workspace.
async function closeGuest(g: Guest) {
  const dirty = g.kind === "editor" ? dirtyPaths(paneOf(g.wsk, g.id)) : [];
  if (
    dirty.length &&
    !(await ask({
      title: `Close the editor and lose changes to ${dirty.length === 1 ? dirty[0] : dirty.length + " files"}?`,
      confirmLabel: "Close and discard",
      danger: true,
    }))
  )
    return false;
  dropGuest(g.key);
  if (g.kind === "editor") forgetPane(g.wsk, g.id);
}
// × ends the workspace: its terminals are asked to exit, after a yes when some are running. An Editor whose unsaved files the
// person kept leaves the window open.
export async function closeAllHome() {
  for (const g of guests()) if ((await closeGuest(g)) === false) return;
  const ts = tabsNow();
  if (
    ts.length &&
    !(await ask({
      title: `End ${ts.length} Home terminal${ts.length === 1 ? "" : "s"}?`,
      confirmLabel: "End",
      danger: true,
    }))
  )
    return;
  await Promise.all(ts.map((t) => exit(t.key)));
  showHomeWs("closed", !isPhone());
}
export function toggleHome() {
  if (get().st === "open") return showHomeWs("min");
  showHomeWs("open");
  if (!tabsNow().length) void startIfEmpty();
}
// A Home terminal asked for by key (Search, the resource monitor, the phone's Agents list).
export function openHomeTerm(key: string) {
  set({ st: "open" });
  showKey(key);
  if (!isPhone()) keep(STATE_KEY, "open"); // a phone opens Home only when asked, never on the next page load
  void refreshHomeWs().then(() => showKey(key));
}
// A line of the side menu's Home list. A tab that came from a workspace has another folder of its own, so Home's is named: it
// opens in the Home window here, and from another page (the Notebook) on the board.
const HOME_DIR = "/.kaizen/home";
export const openHomeItem = (x: HomeShell) => openTerm(x.guest ? HOME_DIR : (x.dir ?? HOME_DIR), "", x.key);
// The phone's New sheet and the Storage panel's Cleanup start a terminal here (detail.prompt).
export function startHomeFrom(d: { agent?: string; yolo?: boolean; prompt?: unknown } | undefined) {
  set({ st: "open" });
  if (!isPhone()) keep(STATE_KEY, "open");
  void startHomeShell(
    d?.agent || undefined,
    d?.yolo || undefined,
    typeof d?.prompt === "string" ? d.prompt : undefined,
  );
}

// ---- the keyboard: Ctrl+Space, then a key (use-home-keys.ts), as in a run workspace.
export const setHomeMenu = (menu: boolean) => set({ menu });
export const focusHome = () => set((s) => ({ cursor: s.cursor + 1 }));
// From the workspace, past its last pane on the right.
export const focusHomeDock = () => {
  const s = get();
  if (s.st !== "open" || !s.dock || s.max) return false;
  focusHome();
  return true;
};
// What a key asks for: a pane or a tab to go to, a split, a close, the + menu, the key list, or the page beside the window.
export type HomeKey = { pane: string } | { tab: string } | { split: Dir } | "close" | "menu" | "help" | "page" | null;
const ARROWS: Record<string, "l" | "r" | "u" | "d"> = {
  ArrowLeft: "l",
  h: "l",
  ArrowRight: "r",
  l: "r",
  ArrowUp: "u",
  k: "u",
  ArrowDown: "d",
  j: "d",
};
export function homeKey(k: string, screens: Screen[], on: string): HomeKey {
  if (k === "?") return "help";
  if (k === "c") return "menu";
  const at = screens.findIndex((s) => s.id === on),
    sc = screens[at];
  if (!sc) return null;
  if (k === "x") return "close";
  if (k === "r" || k === "d") return { split: k === "r" ? "cols" : "rows" };
  if (ARROWS[k]) {
    const pane = nearestPane(boxesOf(rects(sc.tree).panes), sc.focus, ARROWS[k]);
    return pane ? { pane } : ARROWS[k] === "l" ? "page" : null;
  }
  const n = screens.length,
    to = k === "n" ? (at + 1) % n : k === "p" ? (at - 1 + n) % n : /^[1-9]$/.test(k) ? +k - 1 : -1;
  return screens[to] ? { tab: screens[to].id } : null;
}
