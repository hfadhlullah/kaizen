// Opening, showing and closing what the Terminal page holds: agents and terminals (the board's own sessions, so Full lists
// them too), and this device's browsers and editors.
import { create } from "zustand";
import { ask, isPhone, post, toast, toastAction } from "@lib/core";
import { dirtyPaths } from "@lib/editor";
import { preview } from "@lib/markdown";
import {
  askStopPort,
  devUrl,
  forgetPane,
  keepUrl,
  localPort,
  loopbackUrl,
  openIn,
  paneOf,
  patch as patchLayout,
  portConflict,
  requestBrowse,
  setRoot,
  stopServer,
  wsKey,
} from "@lib/run";
import { addShell, load, readShells, type Shell } from "@lib/server";
import { getView, inPlace, projectName, wskOf, type Open } from "./data.ts";
import { base, type Item } from "./model.ts";
import { getSimple, HOME, setSimple } from "./store.ts";

export type Place = { dir: string; ws: string }; // dir "" is Home
export const placeOf = (dir: string, ws?: string): Place => ({ dir, ws: ws || (dir ? base(dir) : "") });

// In a project, or in Home, the tabs and the Sessions list hold only what is in it; opening another one's goes there.
export const showOpen = (at: string) =>
  setSimple((s) => {
    const o = s.opens.find((x) => x.id === at) ?? getView().opens.find((x) => x.key === at),
      place = s.home ? HOME : s.project,
      stay = !o || inPlace(o, place),
      home = stay ? s.home : inPlace(o, HOME);
    return {
      at,
      turn: s.turn + 1,
      tab: "terminal",
      home,
      project: stay || home ? s.project : getView().projects.some((p) => p.dir === o.dir) ? o.dir : "",
      menu: false,
      to: null,
      // A phone's task page, and a page over it, cover the terminals: they go back, or what was asked for stays under them.
      ...(isPhone() && { open: null, look: null }),
      hidden: s.hidden.filter((x) => x !== at),
    };
  });
const local = (kind: "browser" | "editor", p: Place, title: string, item?: string) => {
  const id = `${kind[0]}-${crypto.randomUUID().slice(0, 8)}`;
  setSimple((s) => ({ opens: [...s.opens, { id, kind, title, dir: p.dir, ws: p.ws, item }] }));
  return id;
};
export function openBrowser(p: Place, url?: string, item?: Item): string {
  const had = item && getSimple().opens.find((o) => o.kind === "browser" && o.item === item.key),
    id =
      had?.id ?? local("browser", p, item?.title ?? (p.dir ? `Browser, ${projectName(p.dir)}` : "Browser"), item?.key);
  if (url) {
    keepUrl(wskOf(id), url);
    if (had) requestBrowse(wskOf(id), url);
  }
  showOpen(id);
  return id;
}
export const EDITOR = "editor"; // the one editor pane inside each of these workspaces
export function openEditor(p: Place, path?: string): string {
  const had = getSimple().opens.find((o) => o.kind === "editor" && o.dir === p.dir && o.ws === p.ws),
    id = had?.id ?? local("editor", p, `Editor, ${projectName(p.dir)}`),
    k = wskOf(id);
  if (!had) {
    // The layout store is what keeps an editor's open files between visits.
    patchLayout(k, (s) => ({ ...s, tabs: [{ id: EDITOR, kind: "editor", title: "Editor" }] }));
    if (p.ws !== base(p.dir)) setRoot(k, EDITOR, "worktree");
  }
  if (path) openIn(k, EDITOR, path);
  showOpen(id);
  return id;
}
async function shell(p: Place, extra: Record<string, unknown>): Promise<string | null> {
  const r = await post(
    "/shell",
    p.dir ? { dir: p.dir, ws: p.ws, run: wsKey(p.dir, p.ws), ...extra } : { home: true, ...extra },
  );
  if (!r.key) return null;
  // Its row is in the answer, so its tab shows at once; every project is read again behind it.
  addShell(r as Shell);
  void Promise.all([readShells(), load()]);
  return r.key as string;
}
/** An agent with no task, or a plain terminal (no `agent`). */
export async function openTerminal(p: Place, agent?: string, prompt?: string): Promise<string | null> {
  const key = await shell(p, agent ? { agent, ...(prompt && { prompt }) } : {});
  if (key) showOpen(key);
  return key;
}
/** The terminal a task's agent works in; false when it has none open. */
export const agentOpen = (opens: Open[], i: Item) =>
  opens.find((x) => x.kind === "agent" && (x.key === i.session || (x.item && x.item === i.key)));
export function showAgent(i: Item): boolean {
  const o = agentOpen(getView().opens, i);
  if (o) showOpen(o.key);
  return !!o;
}
// Closing a tab ends what is in it, as in Full: an agent in the middle of its work asks first. It leaves every list at once, since
// a shell or an agent takes some seconds to end; one that could not be ended comes back.
export async function closeOpen(o: Open) {
  if (o.kind === "agent" || o.kind === "shell") {
    const now = getView().opens.find((x) => x.key === o.key);
    if (
      now?.state === "working" &&
      !(await ask({ title: "This agent is still working. End it?", confirmLabel: "End", danger: true }))
    )
      return;
    setSimple((s) => ({ ended: [...s.ended, o.key] }));
    const r = await post(o.kind === "shell" ? "/pty/kill" : "/pty/exit", { key: o.key });
    if (!r.ok) setSimple((s) => ({ ended: s.ended.filter((x) => x !== o.key) }));
    return void (await Promise.all([readShells(), load()]));
  }
  if (o.kind === "editor") {
    const dirty = dirtyPaths(paneOf(o.wsk, EDITOR));
    if (
      dirty.length &&
      !(await ask({
        title: `Close without saving ${dirty.length === 1 ? dirty[0] : `${dirty.length} files`}?`,
        confirmLabel: "Close",
        danger: true,
      }))
    )
      return;
    forgetPane(o.wsk, EDITOR);
  }
  setSimple((s) => ({ opens: s.opens.filter((x) => x.id !== o.key) }));
}

// ---- Run app: the folder's own dev server, then its page. One already running opens at once.
const ports = async (ws: string): Promise<number[]> =>
  fetch("/devports?ws=" + encodeURIComponent(ws))
    .then((r) => r.json())
    .catch(() => []);
let starting = false;
export async function runApp(
  p: Place,
  impl?: string | null,
  item?: Item,
  after?: (id: string) => void, // what opened, to put it in place
): Promise<void> {
  if (starting) return void toast("The app is starting");
  const pv = preview(impl) ?? "",
    open = (u: string) => {
      const id = openBrowser(p, u, item);
      after?.(id);
      const at = localPort(u);
      if (at) toastAction(`Opened localhost:${at}`, "Stop server", () => void stopServer(at));
    };
  const now = await ports(p.ws);
  if (now.length) return open(devUrl(pv, now)!);
  const key = await shell(p, { dev: true });
  if (!key) return; // post() said why
  starting = true;
  toast("Starting the app");
  let retry = false;
  try {
    for (let i = 0; i < 40; i++) {
      await new Promise((ok) => setTimeout(ok, 1500));
      const up = await ports(p.ws);
      if (up.length) return open(devUrl(pv, up)!);
      const cf = await portConflict(key);
      if (cf) {
        retry = await askStopPort(cf);
        if (!retry) return;
        break;
      }
      // Only Linux can say which port a server took; elsewhere the run's own address, after a pause.
      const u = devUrl(pv, []);
      if (i === 5 && u && !navigator.platform.startsWith("Linux")) return open(u);
    }
  } finally {
    starting = false;
  }
  if (retry) return runApp(p, impl, item, after);
  showOpen(key);
  toast("The app did not open a port. Its terminal shows why.");
}
/** The page a result names, to open it: the address in the run's Preview. */
export const pageOf = (impl?: string | null) => loopbackUrl(preview(impl) ?? "");

// ---- the agents that can be started in a project, and how it runs work unless told otherwise
export type AgentInfo = {
  cmd: string;
  name: string;
  yolo?: boolean;
  bypassDefault?: boolean;
  accounts?: { id: string; name?: string; label?: string }[];
  defaultAccount?: string;
};
export type Agents = { default?: string; explore?: boolean; agents: AgentInfo[]; error?: string };
export const useAgents = create<Record<string, Agents>>()(() => ({}));
export async function readAgents(dir: string) {
  const r = await fetch("/agents" + (dir ? "?dir=" + encodeURIComponent(dir) : "?home=1"))
    .then((x) => x.json())
    .catch(() => null);
  if (r?.agents) useAgents.setState({ [dir]: r });
}
