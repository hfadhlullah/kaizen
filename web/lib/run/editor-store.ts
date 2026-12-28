// The Editor panes as React state (Zustand): per pane its open files, which one shows, the root (the project or the
// workspace's worktree), and the Tell-agent batch; per workspace the Files list in the run panel. A pane is keyed by its
// workspace and item (`wsk|id`), so it survives tab switches and a split like the other panes. What is saved with the
// layout (kz-runtabs) is only the paths, the shown file and the root; text comes back from disk when the pane shows.
import { create } from "zustand";
import { toast } from "@lib/core";
import { guestOf, patchGuest } from "@lib/tabs";
import { patch as patchLayout, layoutOf } from "./layout-store.ts";
import {
  afterSave,
  closeFile,
  infoUrl,
  EMPTY_PANE,
  fileUrl,
  fromSaved,
  onDiskAgain,
  openFile,
  patchFile,
  saveBody,
  switchRoot,
  toSaved,
  fileLeaf,
  fileOp,
  installLspServer,
  treeUrl,
  isUnder,
  movedPath,
  type EdFile,
  type FileOp,
  type EdPane,
  type EdWs,
  type LspInfo,
  type LspState,
  type Root,
} from "@lib/editor";

// A file's language server: what the board said about it (found or not) and what its connection is doing.
export type LspFile = { info: LspInfo | null; rootPath: string; state: LspState | null };
export type TellState = { saved: string[]; asked: boolean; typedAt: number };
export type Entry = { name: string; dir: boolean };
export type FilesList = {
  root: Root;
  hidden: boolean;
  open: string[];
  dirs: Record<string, Entry[] | "loading" | "failed">;
};
export const EMPTY_LIST: FilesList = { root: "project", hidden: false, open: [], dirs: {} };
type Ed = {
  panes: Record<string, EdPane>;
  tell: Record<string, TellState>;
  last: Record<string, string>; // workspace key -> the Editor item last used there (where the Files list opens a file)
  lists: Record<string, FilesList>; // workspace key -> its Files list
  lsp: Record<string, LspFile>; // `wsk|id|root|path` -> its language server
  gotoReq: Record<string, { path: string; line: number; col: number }>; // pane key -> a file to put the cursor in once its view is up
  installing: Record<string, true>; // `wsk|id|root|server` while its Install button's command runs
  restarts: Record<string, number>; // `wsk|id|root|server` -> how often the person asked for it to start again
};
export const useEditor = create<Ed>()(() => ({
  panes: {},
  tell: {},
  last: {},
  lists: {},
  lsp: {},
  restarts: {},
  installing: {},
  gotoReq: {},
}));
const set = useEditor.setState;
const get = useEditor.getState;
export const paneKey = (wsk: string, id: string) => wsk + "|" + id;

// A pane's state: made from what the tab saved the first time it is asked for.
export function paneOf(wsk: string, id: string): EdPane {
  const k = paneKey(wsk, id),
    have = get().panes[k];
  if (have) return have;
  const tab = layoutOf(wsk).tabs.find((t) => t.id === id) ?? guestOf(wsk, id),
    p = fromSaved(tab);
  set((s) => ({ panes: { ...s.panes, [k]: p } }));
  return p;
}
function update(wsk: string, id: string, fn: (p: EdPane) => EdPane) {
  const k = paneKey(wsk, id),
    cur = paneOf(wsk, id),
    next = fn(cur);
  if (next === cur) return;
  set((s) => ({ panes: { ...s.panes, [k]: next } }));
  // The tab keeps the paths, the shown file and the root, so a reload opens the same files again.
  const was = JSON.stringify([toSaved(cur), cur.active]),
    now = JSON.stringify([toSaved(next), next.active]);
  if (was === now) return;
  // The pane may stand in the Home window (guests.ts), whose list keeps the same.
  if (guestOf(wsk, id)) patchGuest(wsk, id, { ...toSaved(next), active: next.active ?? undefined });
  else
    patchLayout(wsk, (s) => ({
      ...s,
      tabs: s.tabs.map((t) => (t.id === id ? { ...t, ...toSaved(next), active: next.active ?? undefined } : t)),
    }));
}
export const lspKey = (wsk: string, id: string, root: Root, path: string) => paneKey(wsk, id) + "|" + root + "|" + path;
/** The chip's Install button: runs the command, then starts the server like a Restart does. Says what went wrong when it did. */
export async function installLsp(wsk: string, id: string, w: EdWs, root: Root, server: string) {
  const k = paneKey(wsk, id) + "|" + root + "|" + server;
  if (get().installing[k]) return;
  set((s) => ({ installing: { ...s.installing, [k]: true } }));
  const r = await installLspServer(w, root, server);
  set((s) => {
    const { [k]: _i, ...installing } = s.installing;
    return { installing };
  });
  if (r.ok) {
    toast("Language server installed");
    restartLsp(wsk, id, root, server);
  } else toast(r.output ? `${r.why}. ${r.output.split("\n").slice(-3).join(" ")}`.slice(0, 400) : r.why);
}
export const restartLsp = (wsk: string, id: string, root: Root, server: string) =>
  set((s) => {
    const k = paneKey(wsk, id) + "|" + root + "|" + server;
    return { restarts: { ...s.restarts, [k]: (s.restarts[k] ?? 0) + 1 } };
  });
export const setLsp = (key: string, patch: Partial<LspFile>) =>
  set((s) => ({ lsp: { ...s.lsp, [key]: { info: null, rootPath: "", state: null, ...s.lsp[key], ...patch } } }));
/** Asks the board which language server fits a file and whether it is installed. null: none for this kind of file. */
export async function fetchLsp(w: EdWs, root: Root, path: string): Promise<{ info: LspInfo | null; rootPath: string }> {
  try {
    const r = await fetch(infoUrl({ dir: w.dir, root, ws: w.ws }, path));
    if (!r.ok) return { info: null, rootPath: "" };
    const j = (await r.json()) as { server: LspInfo | null; rootPath: string };
    return { info: j.server, rootPath: j.rootPath };
  } catch {
    return { info: null, rootPath: "" };
  }
}
// What each open file's view does on Save (the pane's Save button asks it; Ctrl+S inside the view calls it directly).
export const savers = new Map<string, () => void>();
// The person's choices for every editor: vim keys and the minimap, both off until asked for, kept in this browser.
export type Prefs = { vim: boolean; minimap: boolean };
const PREFS = "kz-editor";
const readPrefs = (): Prefs => {
  try {
    return { vim: false, minimap: false, ...JSON.parse(localStorage.getItem(PREFS) || "{}") };
  } catch {
    return { vim: false, minimap: false };
  }
};
export const usePrefs = create<Prefs>()(readPrefs);
export const setPref = (k: keyof Prefs, v: boolean) => {
  usePrefs.setState({ [k]: v });
  try {
    localStorage.setItem(PREFS, JSON.stringify(usePrefs.getState()));
  } catch {
    /* private mode */
  }
};

// Open a file and put the cursor on a line (a search result, Go to line): the view takes the request when it is up.
export const gotoAt = (wsk: string, id: string, path: string, line: number, col = 1) => {
  openIn(wsk, id, path);
  set((s) => ({ gotoReq: { ...s.gotoReq, [paneKey(wsk, id)]: { path, line, col } } }));
};
export const takeGoto = (k: string, path: string) => {
  const r = get().gotoReq[k];
  if (!r || r.path !== path) return null;
  set((s) => {
    const { [k]: _g, ...gotoReq } = s.gotoReq;
    return { gotoReq };
  });
  return r;
};

// After the files changed on disk by the Files list or the palette: the tabs follow (a closed file's tab goes, a renamed one moves).
const editorsOf = (wsk: string, root: Root) =>
  Object.entries(get().panes)
    .filter(([k, p]) => k.startsWith(wsk + "|") && p.root === root)
    .map(([k, p]) => ({ id: k.slice(wsk.length + 1), p }));
export function followFileOp(wsk: string, root: Root, from: string, to: string | null) {
  for (const { id, p } of editorsOf(wsk, root))
    for (const f of p.files.filter((x) => isUnder(x.path, from))) {
      closeIn(wsk, id, f.path);
      if (to !== null) openIn(wsk, id, movedPath(f.path, from, to));
    }
}
/** Files at or under `path` that have unsaved edits in any Editor pane of this workspace and folder. */
export const dirtyUnder = (wsk: string, root: Root, path: string) =>
  editorsOf(wsk, root).flatMap(({ p }) => p.files.filter((f) => f.dirty && isUnder(f.path, path)).map((f) => f.path));
export const dirtyFiles = (wsk: string, root: Root) => [
  ...new Set(editorsOf(wsk, root).flatMap(({ p }) => p.files.filter((f) => f.dirty).map((f) => f.path))),
];
/** The Files list reads its open folders again, quietly (no "Loading…" flash). */
export function refreshList(wsk: string, w: EdWs) {
  const l = listOf(wsk);
  for (const folder of ["", ...l.open]) void loadDir(wsk, w, folder, true);
}

export const useLast = (wsk: string) => useEditor((s) => s.last[wsk]);
export const noteUsed = (wsk: string, id: string) =>
  get().last[wsk] !== id && set((s) => ({ last: { ...s.last, [wsk]: id } }));

export const openIn = (wsk: string, id: string, path: string) => update(wsk, id, (p) => openFile(p, path));
export const showFile = (wsk: string, id: string, path: string) =>
  update(wsk, id, (p) => (p.active === path ? p : { ...p, active: path }));
export const closeIn = (wsk: string, id: string, path: string) => update(wsk, id, (p) => closeFile(p, path));
export const setRoot = (wsk: string, id: string, root: Root) => update(wsk, id, (p) => switchRoot(p, root));
export const patchIn = (wsk: string, id: string, path: string, f: Partial<EdFile>) =>
  update(wsk, id, (p) => patchFile(p, path, f));
// Takes a tab's state away with it (the pane's × or its tab's ×).
export const forgetPane = (wsk: string, id: string) =>
  set((s) => {
    const k = paneKey(wsk, id),
      { [k]: _p, ...panes } = s.panes,
      { [k]: _t, ...tell } = s.tell,
      lsp = Object.fromEntries(Object.entries(s.lsp).filter(([x]) => !x.startsWith(k + "|")));
    return { panes, tell, lsp };
  });

const ok = (r: Response | null) => !!r && r.ok;
const fail = async (r: Response | null, plain: string) => {
  const j: any = r ? await r.json().catch(() => ({})) : {};
  return String(j.error || plain);
};
const readDisk = (w: EdWs, root: Root, path: string) => fetch(fileUrl(w, root, path)).catch(() => null);

// Reads a file for its tab. A file that cannot be edited (binary, too large, not text) shows the server's reason.
export async function loadFile(wsk: string, id: string, w: EdWs, path: string) {
  const root = paneOf(wsk, id).root,
    r = await readDisk(w, root, path);
  if (!ok(r)) return patchIn(wsk, id, path, { status: "error", error: await fail(r, "The file could not be read.") });
  const j: any = await r!.json();
  patchIn(wsk, id, path, { status: "ready", hash: j.hash, text: j.content, crlf: !!j.crlf, error: undefined });
}
// The pane came into view or the window got focus: a clean file follows the disk, a dirty one offers Compare.
export async function recheck(wsk: string, id: string, w: EdWs) {
  const p = paneOf(wsk, id);
  await Promise.all(
    p.files
      .filter((f) => f.status === "ready" && !f.conflict)
      .map(async (f) => {
        const r = await readDisk(w, p.root, f.path);
        if (!ok(r)) return;
        const j: any = await r!.json(),
          now = paneOf(wsk, id).files.find((x) => x.path === f.path);
        if (!now || now.dirty !== f.dirty) return; // the person typed or saved meanwhile: the next check decides
        const patch = onDiskAgain(now, { hash: j.hash, content: j.content, crlf: !!j.crlf });
        if (patch) patchIn(wsk, id, f.path, { ...patch, ...(patch.text !== undefined ? { draft: undefined } : {}) });
      }),
  );
}

// Writes `text` over the file as it was opened. The server refuses when the disk moved on (409): the pane then shows both
// versions. `base` is the disk hash the write is checked against (the pane passes the disk's own for Keep mine).
export async function saveFile(
  wsk: string,
  id: string,
  w: EdWs,
  path: string,
  text: string,
  base?: string,
): Promise<"saved" | "conflict" | "failed"> {
  const p = paneOf(wsk, id),
    f = p.files.find((x) => x.path === path);
  if (!f || f.hash == null) return "failed";
  const r = await fetch("/project-file", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: saveBody(w, p.root, path, text, base ?? f.hash),
  }).catch(() => null);
  if (r?.status === 409) {
    const j: any = await r.json().catch(() => ({}));
    patchIn(wsk, id, path, {
      conflict: { theirs: typeof j.content === "string" ? j.content : null, hash: String(j.hash ?? "") },
    });
    return "conflict";
  }
  if (!ok(r)) {
    toast(await fail(r, "The file could not be saved."));
    return "failed";
  }
  const j: any = await r!.json();
  patchIn(wsk, id, path, { hash: j.hash, text, dirty: false, draft: undefined, conflict: undefined, changed: false });
  const k = paneKey(wsk, id);
  set((s) => {
    const t = s.tell[k] ?? { saved: [], asked: false, typedAt: 0 };
    return { tell: { ...s.tell, [k]: { ...t, saved: afterSave(t.saved, path), asked: false } } };
  });
  return "saved";
}

// "Compare" on the Changed-on-disk bar: the disk's version is read now and shown beside the person's text (`draft`).
export async function compareFile(wsk: string, id: string, w: EdWs, path: string, draft: string) {
  patchIn(wsk, id, path, { draft });
  const r = await readDisk(w, paneOf(wsk, id).root, path);
  if (!ok(r)) return void toast(await fail(r, "The file on disk could not be read."));
  const j: any = await r!.json();
  patchIn(wsk, id, path, { conflict: { theirs: j.content, hash: j.hash } });
}

export const typed = (wsk: string, id: string) => {
  const k = paneKey(wsk, id);
  set((s) => ({ tell: { ...s.tell, [k]: { ...(s.tell[k] ?? { saved: [], asked: false }), typedAt: Date.now() } } }));
};
export const tellDone = (wsk: string, id: string) => {
  const k = paneKey(wsk, id);
  set((s) => ({ tell: { ...s.tell, [k]: { saved: [], asked: true, typedAt: s.tell[k]?.typedAt ?? 0 } } }));
};
// Types "I edited …" into the agent terminal `key` of this workspace (after the person clicked Tell agent).
export async function tellAgent(dir: string, key: string, files: string[]) {
  const r = await fetch("/editor/tell", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ dir, key, files }),
  }).catch(() => null);
  if (!ok(r)) toast(await fail(r, "The agent could not be told."));
  return ok(r);
}

// The Files list in the run panel: one folder fetched at a time, folders open in place.
export const listOf = (wsk: string): FilesList => get().lists[wsk] ?? EMPTY_LIST;
const editList = (wsk: string, fn: (l: FilesList) => FilesList) =>
  set((s) => ({ lists: { ...s.lists, [wsk]: fn(s.lists[wsk] ?? EMPTY_LIST) } }));
export async function loadDir(wsk: string, w: EdWs, folder: string, quiet = false) {
  const l = listOf(wsk);
  if (!quiet) editList(wsk, (c) => ({ ...c, dirs: { ...c.dirs, [folder]: "loading" } }));
  const r = await fetch(treeUrl(w, l.root, folder, l.hidden)).catch(() => null),
    j: any = ok(r) ? await r!.json().catch(() => null) : null;
  editList(wsk, (c) =>
    c.root !== l.root || c.hidden !== l.hidden
      ? c
      : { ...c, dirs: { ...c.dirs, [folder]: Array.isArray(j?.entries) ? j.entries : "failed" } },
  );
}
export function toggleDir(wsk: string, w: EdWs, folder: string) {
  const l = listOf(wsk),
    open = l.open.includes(folder);
  editList(wsk, (c) => ({ ...c, open: open ? c.open.filter((x) => x !== folder) : [...c.open, folder] }));
  if (!open && !Array.isArray(l.dirs[folder])) void loadDir(wsk, w, folder);
}
// A different root or the hidden toggle starts the list over.
export function setListMode(wsk: string, w: EdWs, mode: Partial<Pick<FilesList, "root" | "hidden">>) {
  editList(wsk, (c) => ({ ...c, ...mode, open: [], dirs: {} }));
  void loadDir(wsk, w, "");
}

/** Create, rename or delete in the folder, then bring the tabs and the Files list along. false when it did not happen (the reason was shown). */
export async function doFileOp(wsk: string, w: EdWs, root: Root, o: FileOp): Promise<boolean> {
  if (o.op === "rename" || o.op === "delete") {
    const dirty = dirtyUnder(wsk, root, o.path);
    if (dirty.length)
      return (
        toast(`Save or close ${dirty.length === 1 ? fileLeaf(dirty[0]!) : "the files with unsaved changes"} first.`),
        false
      );
  }
  const r = await fileOp(w, root, o);
  if (!r.ok) return (toast(r.why), false);
  if (o.op === "rename") followFileOp(wsk, root, o.path, o.to);
  else if (o.op === "delete") followFileOp(wsk, root, o.path, null);
  refreshList(wsk, w);
  return true;
}
