// The Editor's plain rules: which language a file name means, how a pane's files change when one opens or closes, what
// "saved", "dirty" and "changed on disk" mean for a file, and when the Tell-agent popup may show. No DOM, no store, no
// fetch: tested alone (editor-rules.test.ts). The pane (components/panes/editor-pane.tsx) and the store (editor-store.ts)
// call these.

export type Lang = "js" | "jsx" | "ts" | "tsx" | "json" | "css" | "html" | "md" | "py" | "yaml";
const EXT: Record<string, Lang> = {
  js: "js",
  mjs: "js",
  cjs: "js",
  jsx: "jsx",
  ts: "ts",
  mts: "ts",
  cts: "ts",
  tsx: "tsx",
  json: "json",
  jsonc: "json",
  css: "css",
  html: "html",
  htm: "html",
  svelte: "html",
  vue: "html",
  md: "md",
  markdown: "md",
  py: "py",
  yml: "yaml",
  yaml: "yaml",
};
export const langOf = (name: string): Lang | null => EXT[name.slice(name.lastIndexOf(".") + 1).toLowerCase()] ?? null;

/** The first line break of the text is CRLF; a mixed file keeps that style (the other breaks stay inside their lines, bytes unchanged). */
export const isCrlf = (text: string) => /^[^\n]*\r\n/.test(text);
export const fileLeaf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
export const joinPath = (folder: string, name: string) => (folder ? folder + "/" + name : name);

export type Root = "project" | "worktree";
export type Conflict = { theirs: string | null; hash: string };
// One open file. `hash` is the disk version the person opened (what a save is checked against); `draft` is unsaved text
// kept when the editor view goes away (the pane unmounting), so it comes back as typed.
export type EdFile = {
  path: string;
  status: "loading" | "ready" | "error";
  error?: string;
  hash: string | null;
  text: string; // the text last read from or written to disk
  crlf: boolean;
  dirty: boolean;
  draft?: string;
  conflict?: Conflict;
  changed?: boolean; // dirty, and the disk moved on: offer Compare
};
export type EdPane = { files: EdFile[]; active: string | null; root: Root };
export const EMPTY_PANE: EdPane = { files: [], active: null, root: "project" };

const blank = (path: string): EdFile => ({ path, status: "loading", hash: null, text: "", crlf: false, dirty: false });

/** Opening a file: a new tab at the end, or the tab it already has, and either way it becomes the shown one. */
export function openFile(p: EdPane, path: string): EdPane {
  return { ...p, files: p.files.some((f) => f.path === path) ? p.files : [...p.files, blank(path)], active: path };
}
/** Closing a file's tab: the neighbour on its left (else right) becomes the shown one. */
export function closeFile(p: EdPane, path: string): EdPane {
  const at = p.files.findIndex((f) => f.path === path);
  if (at < 0) return p;
  const files = p.files.filter((f) => f.path !== path);
  return { ...p, files, active: p.active !== path ? p.active : ((files[at - 1] ?? files[at])?.path ?? null) };
}
export const patchFile = (p: EdPane, path: string, patch: Partial<EdFile>): EdPane => ({
  ...p,
  files: p.files.map((f) => (f.path === path ? { ...f, ...patch } : f)),
});
/** A different root shows a different folder's files: nothing of the old list carries over. */
export const switchRoot = (p: EdPane, root: Root): EdPane => (p.root === root ? p : { files: [], active: null, root });
export const dirtyPaths = (p: EdPane) => p.files.filter((f) => f.dirty).map((f) => f.path);

/** What a pane saves in its tab, and what it opens again from: the paths and the root, never the text. */
export const toSaved = (p: EdPane): { files: string[]; root: Root } => ({
  files: p.files.map((f) => f.path),
  root: p.root,
});
export function fromSaved(s: { files?: unknown; root?: unknown; active?: unknown } | undefined): EdPane {
  const files = Array.isArray(s?.files)
    ? [...new Set((s!.files as unknown[]).filter((x): x is string => typeof x === "string" && !!x))]
    : [];
  const active = typeof s?.active === "string" && files.includes(s.active) ? s.active : (files[0] ?? null);
  return { files: files.map(blank), active, root: s?.root === "worktree" ? "worktree" : "project" };
}

/**
 * The disk version of an open file was read again (the pane came into view, the window got focus). A clean file just
 * takes it; a dirty one keeps the person's text and shows the "Changed on disk" bar; an unchanged hash is nothing.
 */
export function onDiskAgain(f: EdFile, disk: { hash: string; content: string; crlf: boolean }): Partial<EdFile> | null {
  if (disk.hash === f.hash) return f.changed ? { changed: false } : null;
  return f.dirty ? { changed: true } : { hash: disk.hash, text: disk.content, crlf: disk.crlf, changed: false };
}

// The Tell-agent popup: after a save, once typing has stopped for TELL_IDLE_MS, if the run has a live agent, and only once
// per batch of saves (`asked` is set by Tell and by Dismiss, and cleared by the next save).
export const TELL_IDLE_MS = 4000;
export type TellIn = { saved: string[]; typedAt: number; now: number; agent: boolean; asked: boolean; dirty: boolean };
export const shouldAskTell = (i: TellIn) =>
  i.saved.length > 0 && !i.asked && i.agent && !i.dirty && i.now - i.typedAt >= TELL_IDLE_MS;
/** A save adds its file to the batch (once) and re-arms the popup. */
export const afterSave = (saved: string[], path: string) => (saved.includes(path) ? saved : [...saved, path]);

/** A new Editor pane's tab id: editor, editor:2, editor:3 … the first free one. */
export function nextEditorId(ids: string[]): string {
  if (!ids.includes("editor")) return "editor";
  let n = 2;
  while (ids.includes("editor:" + n)) n++;
  return "editor:" + n;
}

// Where the files come from: a workspace is a project folder, or one of its git worktrees (`ws`, an absolute path).
export type EdWs = { dir: string; ws: string };
const q = (w: EdWs, root: Root, extra: Record<string, string>) =>
  new URLSearchParams({ dir: w.dir, root, ...(root === "worktree" ? { ws: w.ws } : {}), ...extra }).toString();
export const fileUrl = (w: EdWs, root: Root, path: string) => "/project-file?" + q(w, root, { path });
export const treeUrl = (w: EdWs, root: Root, path: string, hidden: boolean) =>
  "/project-tree?" + q(w, root, { path, ...(hidden ? { hidden: "1" } : {}) });
export const saveBody = (w: EdWs, root: Root, path: string, content: string, base: string) =>
  JSON.stringify({ dir: w.dir, root, ...(root === "worktree" ? { ws: w.ws } : {}), path, content, base });
