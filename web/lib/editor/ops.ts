// The Editor's project tools as the page asks the board for them: search, replace-all and the file operations. Pure shapes
// and words here; the requests themselves are plain fetches (the routes are POST + JSON and take the board's own Origin).
import type { EdWs, Root } from "./editor-rules.ts";

export type SearchMatch = { line: number; col: number; text: string };
export type FoundFile = { path: string; hash: string; matches: SearchMatch[]; hits: number };
export type SearchHits = { files: FoundFile[]; total: number; truncated: boolean };
export type SearchOpts = { q: string; regex: boolean; matchCase: boolean };
export type ReplaceResult = { path: string; status: "replaced" | "changed" | "unchanged" | "failed"; count: number };

const post = async (route: string, w: EdWs, root: Root, body: object) => {
  const r = await fetch(route, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ dir: w.dir, root, ws: w.ws, ...body }),
  }).catch(() => null);
  if (!r) return { ok: false as const, why: "The board did not answer." };
  const j: any = await r.json().catch(() => null);
  return r.ok
    ? { ok: true as const, json: j }
    : { ok: false as const, why: String(j?.error ?? j?.message ?? `Failed (${r.status}).`) };
};
/** Runs the install command kaizen knows for a language server (the page names only its id). */
export const installLspServer = async (
  w: EdWs,
  root: Root,
  server: string,
): Promise<{ ok: true } | { ok: false; why: string; output?: string }> => {
  const r = await post("/lsp/install", w, root, { server });
  if (!r.ok) return r;
  const j = r.json as { ok: boolean; why?: string; output?: string };
  return j.ok ? { ok: true } : { ok: false, why: j.why ?? "The install failed.", output: j.output };
};
export const searchProject = async (w: EdWs, root: Root, o: SearchOpts) => {
  const r = await post("/project-search", w, root, o);
  return r.ok ? { ok: true as const, hits: r.json as SearchHits } : r;
};
export const replaceProject = async (
  w: EdWs,
  root: Root,
  o: SearchOpts & { replace: string; files: { path: string; hash: string }[] },
) => {
  const r = await post("/project-replace", w, root, o);
  return r.ok ? { ok: true as const, results: (r.json?.results ?? []) as ReplaceResult[] } : r;
};
export type FileOp = { op: "create" | "mkdir" | "delete"; path: string } | { op: "rename"; path: string; to: string };
export const fileOp = async (w: EdWs, root: Root, o: FileOp) => post("/project-op", w, root, o);

/** The files a Replace all would touch and how many matches: files open with unsaved edits are left out and named. */
export function replacePlan(hits: SearchHits, dirty: string[]) {
  const skipped = hits.files.filter((f) => dirty.includes(f.path)).map((f) => f.path),
    files = hits.files.filter((f) => !dirty.includes(f.path));
  return { files, skipped, matches: files.reduce((n, f) => n + f.hits, 0) };
}
/** What to tell the person after Replace all. */
export function replaceSummary(results: ReplaceResult[], skippedUnsaved: string[]) {
  const done = results.filter((r) => r.status === "replaced"),
    changed = results.filter((r) => r.status === "changed").length,
    failed = results.filter((r) => r.status === "failed").length,
    n = done.reduce((s, r) => s + r.count, 0),
    parts = [`Replaced ${n} in ${done.length} file${done.length === 1 ? "" : "s"}`];
  if (skippedUnsaved.length) parts.push(`${skippedUnsaved.length} skipped (unsaved in the editor)`);
  if (changed) parts.push(`${changed} skipped (changed on disk since the search)`);
  if (failed) parts.push(`${failed} could not be changed`);
  return parts.join("; ") + ".";
}
/** A path after renaming `from` to `to`: the path itself, or a file inside the renamed folder; else unchanged. */
export const movedPath = (path: string, from: string, to: string) =>
  path === from ? to : path.startsWith(from + "/") ? to + path.slice(from.length) : path;
export const isUnder = (path: string, folder: string) => path === folder || path.startsWith(folder + "/");
