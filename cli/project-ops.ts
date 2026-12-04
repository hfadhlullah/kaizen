// The Editor's project tools on the server: search and replace across the folder, and creating, renaming and deleting
// files. Everything stays inside the root `rootOf` gave and goes through `resolveIn`; replace writes only through
// `saveText` with the hash the file had when it was searched, so a file that changed since is skipped, never overwritten.
// A regex from the page can be catastrophic, so `runOps` (used for regex only) runs the work in a child process with a
// deadline instead of on the board's own thread.
import { existsSync, lstatSync, mkdirSync, openSync, closeSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, statSync, unlinkSync } from "node:fs";
import { join, sep } from "node:path";
import { MAX_FILE, listFiles, resolveIn, saveText, sha, type Fail } from "./project-files.ts";

const fail = (status: number, why: string): Fail => ({ ok: false, status, why });
const MAX_MATCHES = 200, MAX_FILES = 60, PER_FILE = 20, DEADLINE_MS = 3000;

export type SearchOpts = { q: string; regex: boolean; matchCase: boolean };
export type Match = { line: number; col: number; text: string };
export type Found = { path: string; hash: string; matches: Match[]; hits: number }; // matches: the first hit of each line, 20 lines at most; hits: every hit in the file
export type SearchResult = { ok: true; files: Found[]; total: number; truncated: boolean } | Fail;

/** The pattern to look for: the words as typed, or a regex (`g`, `m`, and `i` unless match case). */
export function patternOf(o: SearchOpts): RegExp | Fail {
  if (!o.q) return fail(400, "type something to search for");
  if (o.q.length > 500) return fail(400, "that search is too long");
  try { return new RegExp(o.regex ? o.q : o.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gm" + (o.matchCase ? "" : "i")); } catch { return fail(400, "that is not a valid regular expression"); }
}
/** A text file's content when it is UTF-8, no NUL, and small enough; else null (binary files are not searched). */
const textOf = (abs: string): { content: string; hash: string } | null => {
  try {
    const info = lstatSync(abs);
    if (!info.isFile() || info.size > MAX_FILE) return null;
    const bytes = readFileSync(abs);
    if (bytes.includes(0)) return null;
    return { content: new TextDecoder("utf-8", { fatal: true }).decode(bytes), hash: sha(bytes) };
  } catch { return null; }
};

export function searchSync(root: string, files: string[], o: SearchOpts): SearchResult {
  const re = patternOf(o);
  if (!(re instanceof RegExp)) return re;
  const out: Found[] = [], t0 = Date.now();
  let total = 0, truncated = false;
  for (const rel of files) {
    if (total >= MAX_MATCHES || out.length >= MAX_FILES || Date.now() - t0 > DEADLINE_MS) { truncated = true; break; }
    const at = resolveIn(root, rel, true);
    if (!at.ok) continue;
    const f = textOf(at.file);
    if (!f) continue;
    const matches: Match[] = [];
    let hits = 0;
    const lines = f.content.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!.replace(/\r$/, "");
      const all = [...line.matchAll(re)]; // the same unit Replace all works on: one line at a time
      hits += all.length;
      const m = all[0];
      if (m && matches.length < PER_FILE) matches.push({ line: i + 1, col: m.index! + 1, text: line.length > 200 ? line.slice(Math.max(0, m.index! - 60), m.index! + 140) : line });
    }
    if (hits) { out.push({ path: rel, hash: f.hash, matches, hits }); total += hits; }
  }
  return { ok: true, files: out, total, truncated };
}

export type ReplaceOpts = SearchOpts & { replace: string; files: { path: string; hash: string }[] };
export type Replaced = { path: string; status: "replaced" | "changed" | "unchanged" | "failed"; count: number };
export function replaceSync(root: string, o: ReplaceOpts): { ok: true; results: Replaced[] } | Fail {
  const re = patternOf(o);
  if (!(re instanceof RegExp)) return re;
  if (o.replace.length > 5000) return fail(400, "that replacement is too long");
  if (/[\r\n]/.test(o.replace)) return fail(400, "the replacement must be one line"); // search works a line at a time, so a replace must not change the lines
  if (!o.files.length || o.files.length > 200) return fail(400, "name the files to change");
  const results: Replaced[] = [];
  for (const { path, hash } of o.files) {
    const at = bad(path) ? null : resolveIn(root, path, true);
    if (!at || !at.ok) { results.push({ path, status: "failed", count: 0 }); continue; }
    const f = textOf(at.file);
    if (!f) { results.push({ path, status: "failed", count: 0 }); continue; }
    if (f.hash !== hash) { results.push({ path, status: "changed", count: 0 }); continue; } // changed since it was searched
    let count = 0;
    const one = (line: string) => line.replace(re, (...m) => {
      count++;
      if (!o.regex) return o.replace;
      // regex: $1, $& and friends, as in a normal replace
      const end = m.findIndex((x, i) => i > 0 && typeof x === "number"), // the offset follows the groups
        groups = m.slice(1, end < 0 ? undefined : end) as (string | undefined)[];
      return o.replace.replace(/\$(\$|&|\d{1,2})/g, (_, k: string) => (k === "$" ? "$" : k === "&" ? m[0] : (groups[Number(k) - 1] ?? "")));
    });
    // one line at a time, each keeping its own line ending, exactly as the search counted them
    const next = f.content.split("\n").map((l) => (l.endsWith("\r") ? one(l.slice(0, -1)) + "\r" : one(l))).join("\n");
    if (!count || next === f.content) { results.push({ path, status: "unchanged", count: 0 }); continue; }
    const saved = saveText(at.file, next, f.hash);
    results.push({ path, status: saved.ok ? "replaced" : "changed", count: saved.ok ? count : 0 });
  }
  return { ok: true, results };
}

/** Search (or replace) with a regex in a child process that is killed at the deadline. Plain text never needs it. */
export async function runOps(job: { kind: "search"; root: string; opts: SearchOpts } | { kind: "replace"; root: string; opts: ReplaceOpts }): Promise<SearchResult | { ok: true; results: Replaced[] } | Fail> {
  const p = Bun.spawn([process.execPath, join(import.meta.dir, "project-ops-run.ts")], { stdin: "pipe", stdout: "pipe", stderr: "ignore", timeout: 6000, windowsHide: true });
  p.stdin.write(JSON.stringify(job)); p.stdin.end();
  const text = await new Response(p.stdout).text();
  await p.exited;
  try { return JSON.parse(text); } catch { return fail(408, job.kind === "replace" ? "that took too long; some files may have been changed, so search again" : "that search took too long"); }
}
export const searchProject = async (root: string, o: SearchOpts) =>
  o.regex ? runOps({ kind: "search", root, opts: o }) : searchSync(root, await listFiles(root), o);

// ---- creating, renaming, deleting --------------------------------------------------------------------------------------
export type Op = { ok: true } | Fail;
const bad = (rel: string) => rel.split("/").some((p) => p === ".git");
/** Makes the folders on the way to `rel`'s parent, one at a time, never through a link and never out of the root. */
function ensureParent(root: string, rel: string): { ok: true; file: string } | Fail {
  if (rel.includes("\\") || rel.includes("\0") || rel.startsWith("/") || /^[A-Za-z]:/.test(rel)) return fail(400, "invalid path");
  const parts = rel.split("/");
  if (parts.some((p) => !p || p === "." || p === "..") || bad(rel)) return fail(400, "invalid path");
  let at = root;
  for (const p of parts.slice(0, -1)) {
    at = join(at, p);
    try {
      if (existsSync(at)) {
        if (lstatSync(at).isSymbolicLink()) return fail(403, "symlinks are unavailable");
        if (!statSync(at).isDirectory()) return fail(409, `${p} is a file`);
      } else mkdirSync(at);
    } catch { return fail(500, "could not make the folder"); }
  }
  const dir = realpathSync(at);
  if (dir !== root && !dir.startsWith(root + sep)) return fail(403, "outside project");
  return { ok: true, file: join(at, parts[parts.length - 1]!) };
}
const exists = (p: string) => { try { lstatSync(p); return true; } catch { return false; } };

export function createPath(root: string, rel: string, folder: boolean): Op {
  const at = ensureParent(root, rel);
  if (!at.ok) return at;
  if (exists(at.file)) return fail(409, "that name is already taken");
  try {
    if (folder) mkdirSync(at.file);
    else closeSync(openSync(at.file, "wx", 0o644));
  } catch { return fail(500, "could not create it"); }
  return { ok: true };
}
export function renamePath(root: string, from: string, to: string): Op {
  if (!from || bad(from)) return fail(400, "invalid path");
  const src = resolveIn(root, from, true);
  if (!src.ok) return src;
  const dst = ensureParent(root, to);
  if (!dst.ok) return dst;
  if (exists(dst.file)) return fail(409, "that name is already taken");
  if (statSync(src.file).isDirectory() && (dst.file + sep).startsWith(src.file + sep)) return fail(400, "a folder cannot move into itself");
  try { renameSync(src.file, dst.file); } catch { return fail(500, "could not rename it"); }
  return { ok: true };
}
/** A file or an empty folder. Never the root, never `.git`, never a folder with anything in it. */
export function deletePath(root: string, rel: string): Op {
  if (!rel || bad(rel)) return fail(400, "invalid path");
  const at = resolveIn(root, rel, true);
  if (!at.ok) return at;
  try {
    if (statSync(at.file).isDirectory()) {
      if (readdirSync(at.file).length) return fail(409, "this folder is not empty; delete what is in it first");
      rmdirSync(at.file);
    } else unlinkSync(at.file);
  } catch { return fail(500, "could not delete it"); }
  return { ok: true };
}
