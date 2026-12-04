// The Editor's file access: which folder a request may touch, which path inside it, reading a text file with a hash,
// and saving only when the file is still what the person opened. Pure functions over the file system; the routes in
// web.ts check the project and the Origin and call these. Writes never leave the root: no `..`, no absolute path, no
// symlink anywhere on the path, and the real path stays under the root.
import { createHash, randomBytes } from "node:crypto";
import { chmodSync, existsSync, lstatSync, readdirSync, readFileSync, realpathSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, sep } from "node:path";

export const MAX_FILE = 2 * 1024 * 1024;
export const MAX_ENTRIES = 200;
// Folders the tree leaves out unless "show hidden" is on (dot entries are hidden the same way).
export const SKIP = new Set(["node_modules", "dist", "build", "coverage", "target", "vendor", ".git", ".kaizen"]);
const RUN_ID = /^(?!\.+$)[\w.-]+$/;

export type Fail = { ok: false; status: number; why: string };
const fail = (status: number, why: string): Fail => ({ ok: false, status, why });
export const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

export type WorktreeDeps = {
  // The project's git workspaces (`git worktree list`); `fresh` asks git again, as /shell does when a folder is not listed yet.
  listed: (project: string, fresh: boolean) => string[];
};

/**
 * The folder to work in: the project, or, for `worktree`, the workspace folder `ws` when git lists it as a workspace of
 * this project. Anything else (a path git does not know, a missing folder) is refused, never read.
 */
export function rootOf(project: string, which: string, ws: string, deps: WorktreeDeps): { ok: true; root: string } | Fail {
  let root: string;
  try { root = realpathSync(project); } catch { return fail(404, "choose a project"); }
  if (which !== "worktree") return { ok: true, root };
  // An empty or relative path would resolve against the server's own folder: only an absolute workspace path counts.
  if (!ws || !isAbsolute(ws)) return fail(404, "not a workspace of this project");
  let real: string;
  try { real = realpathSync(ws); } catch { return fail(404, "not a workspace of this project"); }
  const known = (fresh: boolean) => deps.listed(project, fresh).some((p) => { try { return realpathSync(p) === real; } catch { return false; } });
  return known(false) || known(true) ? { ok: true, root: real } : fail(404, "not a workspace of this project");
}

/** A path inside `root`. `dots` lets a segment start with a dot (the Editor does; the old text preview does not). */
export function resolveIn(root: string, rel: string, dots: boolean): { ok: true; file: string } | Fail {
  if (rel.includes("\\") || rel.includes("\0") || rel.startsWith("/") || /^[A-Za-z]:/.test(rel)) return fail(400, "invalid path");
  const parts = rel ? rel.split("/") : [];
  if (parts.some((p) => !p || p === "." || p === ".." || (!dots && p.startsWith(".")))) return fail(400, "invalid path");
  let file = root;
  try {
    for (const p of parts) {
      file = join(file, p);
      if (lstatSync(file).isSymbolicLink()) return fail(403, "symlinks are unavailable");
    }
    const actual = realpathSync(file);
    if (actual !== root && !actual.startsWith(root + sep)) return fail(403, "outside project");
  } catch { return fail(404, "file not found"); }
  return { ok: true, file };
}

export type Entry = { name: string; dir: boolean };
/** One folder's entries: folders first, then names, at most MAX_ENTRIES. Links, sockets and the like never show. */
export function listDir(dir: string, hidden: boolean): Entry[] | Fail {
  try {
    if (!statSync(dir).isDirectory()) return fail(400, "not a folder");
    return readdirSync(dir, { withFileTypes: true })
      .filter((e) => (hidden || (!e.name.startsWith(".") && !SKIP.has(e.name))) && !e.isSymbolicLink() && (e.isDirectory() || e.isFile()))
      .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name))
      .slice(0, MAX_ENTRIES)
      .map((e) => ({ name: e.name, dir: e.isDirectory() }));
  } catch { return fail(404, "file not found"); }
}

export type Read = { ok: true; content: string; hash: string; crlf: boolean } | Fail;
/** A text file: UTF-8, no NUL byte, at most MAX_FILE. `crlf` says its first line break is CRLF. */
export function readText(file: string): Read {
  try {
    const info = statSync(file);
    if (!info.isFile()) return fail(415, "not a file");
    if (info.size > MAX_FILE) return fail(415, "file is too large to edit");
    const bytes = readFileSync(file);
    if (bytes.includes(0)) return fail(415, "binary file is unavailable");
    const content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const crlf = /^[^\n]*\r\n/.test(content); // the first line break decides, as in the editor
    return { ok: true, content, hash: sha(bytes), crlf };
  } catch (e) { return e instanceof TypeError ? fail(415, "file is not UTF-8 text") : fail(404, "file not found"); }
}

export type Saved = { ok: true; hash: string } | { ok: false; conflict: true; content: string | null; hash: string } | Fail;
/**
 * Writes `content` over `file` only while the file still has the hash `base` the person opened. Otherwise nothing is
 * written and the disk's version comes back, so the board can show both. The write goes to a temporary file in the
 * same folder and is renamed over the original, with the original's permission bits, so a reader never sees half a file.
 */
export function saveText(file: string, content: string, base: string): Saved {
  const bytes = Buffer.from(content, "utf8");
  if (bytes.length > MAX_FILE) return fail(413, "file is too large to edit");
  if (bytes.includes(0)) return fail(415, "binary content is refused");
  let now: Buffer, mode: number;
  try {
    if (!statSync(file).isFile()) return fail(415, "not a file");
    now = readFileSync(file);
    mode = statSync(file).mode & 0o7777;
  } catch { return fail(404, "file not found"); }
  const had = sha(now);
  if (had !== base) {
    let text: string | null = null;
    if (now.length <= MAX_FILE && !now.includes(0)) { try { text = new TextDecoder("utf-8", { fatal: true }).decode(now); } catch { /* shown as unavailable */ } }
    return { ok: false, conflict: true, content: text, hash: had };
  }
  const tmp = join(dirname(file), `.kz-save-${randomBytes(6).toString("hex")}`);
  try {
    writeFileSync(tmp, bytes, { mode });
    chmodSync(tmp, mode); // the umask may have trimmed it
    renameSync(tmp, file);
  } catch {
    try { unlinkSync(tmp); } catch { /* nothing left to remove */ }
    return fail(500, "could not write the file");
  }
  return { ok: true, hash: sha(bytes) };
}

// ---- finding files by name ---------------------------------------------------------------------------------------------
const WALK_CAP = 20_000;
/** Every file under `root` as relative paths: what git knows (tracked and untracked, minus ignored) in a repository, else a walk. */
export async function listFiles(root: string): Promise<string[]> {
  if (existsSync(join(root, ".git"))) {
    try {
      const p = Bun.spawn(["git", "-C", root, "ls-files", "-co", "--exclude-standard", "-z"], { stdout: "pipe", stderr: "ignore", timeout: 4000, windowsHide: true });
      const out = await new Response(p.stdout).text();
      if ((await p.exited) === 0) return out.split("\0").filter(Boolean);
    } catch { /* git missing: walk */ }
  }
  const files: string[] = [], todo: string[] = [""];
  while (todo.length && files.length < WALK_CAP) {
    const rel = todo.pop()!;
    let list: import("node:fs").Dirent[];
    try { list = readdirSync(join(root, rel), { withFileTypes: true }); } catch { continue; }
    for (const e of list) {
      if (e.isSymbolicLink() || e.name.startsWith(".") || SKIP.has(e.name)) continue;
      const r = rel ? rel + "/" + e.name : e.name;
      if (e.isDirectory()) todo.push(r);
      else if (e.isFile()) files.push(r);
    }
  }
  return files;
}
/** Paths that hold every word of `q` (case blind), best first: the name starts with it, the name has it, then shorter paths. */
export function rankFiles(files: string[], q: string, limit = 40): string[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const whole = words.join(" "), scored: [number, string][] = [];
  for (const f of files) {
    const low = f.toLowerCase();
    if (!words.every((w) => low.includes(w))) continue;
    const name = low.slice(low.lastIndexOf("/") + 1);
    const score = (name === whole ? 0 : name.startsWith(words[0]!) ? 1 : words.every((w) => name.includes(w)) ? 2 : 3) * 1000 + f.length;
    scored.push([score, f]);
  }
  return scored.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1])).slice(0, limit).map((x) => x[1]);
}
