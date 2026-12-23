// The same brain on every computer: ~/.kaizen/brain/notes is kept the same as one private git repository.
// Git never works inside the live folder. A sync reads the notes once, checks those bytes and commits exactly those,
// merges in git's own store, pushes, and only then writes what came from elsewhere into the folder. LIVE is the commit
// the folder is brought to; what it has not taken yet is listed as behind, so a sync killed anywhere is simply done again.
// A conflict is never left as markers in a note: this computer's text stays, the other is kept as <name>-conflict.
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, rmdirSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename, dirname, extname, join } from "node:path";
import { hostname } from "node:os";
import { brainDir, noteFiles, secrets } from "./brain.ts";

const BRANCH = "main", LIVE = "refs/kaizen/live", THEIRS = "refs/remotes/origin/main", NET_MS = 20_000, LOAD_MS = 8000, FRESH_MS = 60_000, LOCK_MS = 120_000;
const IGNORE = ".trash/\n.connected\n.disconnected\n.sync*\n*.tmp\n";
const stateFile = () => join(brainDir(), ".sync.json"), wantFile = () => join(brainDir(), ".sync-want"), lockDir = () => join(brainDir(), ".sync-lock");
// `held`: notes that seem to hold a credential. They stay on this computer; the rest syncs. `apart`: what this computer cannot hold or read.
export type SyncState = { at?: string; ok?: boolean; note?: string; held?: string[]; apart?: string[] };
export const syncState = (): SyncState => { try { return JSON.parse(readFileSync(stateFile(), "utf8")); } catch { return {}; } };

// Never asks: a password or host-key question in a background sync would hang it. Hooks and signing are off.
// The repository is named outright and git's own variables are dropped: run from a git hook, GIT_DIR would point the sync
// at that project and push the notes to its remote.
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k) || /^GIT_(SSH|SSH_COMMAND|SSH_VARIANT|SSL_\w+|PROXY_\w+|CONFIG_GLOBAL|CONFIG_SYSTEM|CONFIG_NOSYSTEM|EXEC_PATH)$/i.test(k)));
function git(args: string[], o: { ms?: number; input?: string | Buffer; env?: Record<string, string> } = {}) {
  const p = Bun.spawnSync(["git", "-C", brainDir(), `--git-dir=${join(brainDir(), ".git")}`, `--work-tree=${brainDir()}`, "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false", "-c", "core.quotePath=false", ...args], {
    stdin: o.input === undefined ? "ignore" : Buffer.from(o.input as any), stdout: "pipe", stderr: "pipe", timeout: o.ms ?? 10_000, windowsHide: true,
    env: { ...cleanEnv(), GIT_TERMINAL_PROMPT: "0", GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND ?? "ssh -o BatchMode=yes -o ConnectTimeout=5", ...o.env } as any,
  });
  const err = p.stderr.toString().trim().split("\n");
  return { ok: p.exitCode === 0, code: p.exitCode, bytes: Buffer.from(p.stdout), out: p.stdout.toString(), why: (err.find((l) => /fatal|error|denied|rejected/i.test(l)) ?? (p.exitCode === null ? "timed out" : err[0]) ?? "").slice(0, 200) };
}
// For a step whose failure must stop the sync: nothing has been written to the notes by then.
function must(args: string[], o: Parameters<typeof git>[1] = {}) {
  const r = git(args, o);
  if (!r.ok) throw new Error(r.why || `git ${args[0]} failed`);
  return r;
}
const isRepo = () => existsSync(join(brainDir(), ".git"));
export const remoteUrl = () => (isRepo() ? git(["remote", "get-url", "origin"]).out.trim() : "");
const who = () => (git(["config", "user.email"]).ok ? [] : ["-c", "user.name=kaizen", "-c", "user.email=kaizen@localhost"]);

// ---- what is where: path -> blob id
type Tree = Map<string, string>;
const commitOf = (ref: string) => git(["rev-parse", "-q", "--verify", `${ref}^{commit}`]).out.trim();
function treeOf(commit: string): Tree {
  const t: Tree = new Map();
  if (commit) for (const l of must(["ls-tree", "-r", "-z", commit]).out.split("\0")) { const m = /^\d+ blob ([0-9a-f]+)\t([\s\S]+)$/.exec(l); if (m) t.set(m[2], m[1]); }
  return t;
}
const blob = (id: string) => must(["cat-file", "blob", id]).bytes;
const store = (b: Buffer) => must(["hash-object", "-w", "--stdin"], { input: b }).out.trim();
const idOf = (b: Buffer) => createHash("sha1").update(`blob ${b.length}\0`).update(b).digest("hex");
// Only plain files under notes/ are ever written here, whatever the other side holds.
const hidden = (path: string) => path.split("/").some((p) => !p || p.startsWith(".")) || path.endsWith(".tmp");
const ours = (path: string) => path.startsWith("notes/") && !hidden(path) && !/[\\:\0]/.test(path);
const at = (path: string) => join(brainDir(), ...path.split("/"));
const bytesAt = (path: string): Buffer | null => { try { return readFileSync(at(path)); } catch { return null; } };
const parents = (path: string) => { const p = path.split("/"); return p.slice(1, -1).map((_, i) => p.slice(0, i + 2).join("/")); };
// macOS and Windows take Server.md and server.md, or two spellings of an accent, for one file.
const fold = (path: string) => path.normalize("NFC").toLowerCase();

// Every file in notes/, read once. A linked file counts by its text; a linked folder is not followed. `unread`: there,
// but not readable now (a drive that is not mounted), which is not the same as removed.
type Seen = { files: Map<string, Buffer>; unread: Map<string, string>; odd: string[] };
const AWAY = "cannot be read here, so it was left as it is";
function snapshot(dir = "notes", s: Seen = { files: new Map(), unread: new Map(), odd: [] }): Seen {
  let list;
  try { list = readdirSync(at(dir), { withFileTypes: true }); } catch (e: any) { if (e.code === "ENOENT") return s; if (dir === "notes") throw e; s.unread.set(dir, AWAY); return s; }
  for (const e of list) {
    const path = `${dir}/${e.name}`;
    if (hidden(path)) continue;
    if (!ours(path)) { s.odd.push(`${path} (its name cannot be used on every computer)`); continue; }
    if (e.isDirectory()) { snapshot(path, s); continue; }
    try {
      const is = statSync(at(path));
      if (is.isFile()) s.files.set(path, readFileSync(at(path))); else s.unread.set(path, is.isDirectory() ? "a linked folder here, which is not followed" : AWAY);
    } catch (x: any) { if (x.code !== "ENOENT" || e.isSymbolicLink()) s.unread.set(path, AWAY); }
  }
  return s;
}

// Where the folder is behind LIVE, since a change could not be written, read or removed here: path -> the version the
// folder still has ("" for none). That text is old, not an edit made here, and a note that is not there was not removed.
type Behind = Map<string, string>;
const behindFile = () => join(brainDir(), ".git", "kaizen-behind.json");
const writeBehind = (b: Behind) => { writeFileSync(behindFile() + ".tmp", JSON.stringify([...b])); renameSync(behindFile() + ".tmp", behindFile()); };
const readBehind = (): Behind => { try { return new Map(JSON.parse(readFileSync(behindFile(), "utf8"))); } catch { return new Map(); } };

function commit(tree: Tree, from: string[]): string {
  const env = { GIT_INDEX_FILE: join(brainDir(), ".git", `kaizen-index-${process.pid}`) };
  try {
    must(["read-tree", "--empty"], { env });
    must(["update-index", "-z", "--index-info"], { env, input: [...tree].map(([p, id]) => `100644 ${id}\t${p}\0`).join("") });
    const id = must(["write-tree"], { env }).out.trim();
    return must([...who(), "commit-tree", id, ...from.flatMap((p) => ["-p", p]), "-m", `brain: ${hostname()}`]).out.trim();
  } finally { rmSync(env.GIT_INDEX_FILE, { force: true }); }
}

// The other version of a file, under a name nothing else has.
function beside(path: string, other: Buffer, taken: (p: string) => string | undefined): { path: string; bytes: Buffer } {
  const ext = extname(path), base = basename(path, ext), dir = dirname(path);
  for (let i = 1; ; i++) {
    const name = `${base}-conflict${i > 1 ? `-${i}` : ""}`, to = `${dir}/${name}${ext}`;
    const bytes = ext === ".md" ? Buffer.from(other.toString().replace(/^(\uFEFF?\s*---\r?\n(?:.*\r?\n)*?name:[ \t]*).*$/m, `$1${name}`)) : other;
    const there = taken(to);
    if (!there || there === idOf(bytes)) return { path: to, bytes };
  }
}
// A file and a folder cannot share a name, in git or on a disk: the file moves beside the folder.
function untangle(t: Tree, kept: string[]): Tree {
  for (const p of [...t.keys()]) for (const d of parents(p)) {
    const id = t.get(d);
    if (!id) continue;
    t.delete(d);
    const c = beside(d, blob(id), (x) => t.get(x));
    t.set(c.path, store(c.bytes));
    kept.push(short(c.path));
  }
  return t;
}
const short = (path: string) => path.replace(/^notes\//, "").replace(/\.md$/, "");

function mergeText(mine: Buffer, base: Buffer, other: Buffer): Buffer | null {
  const dir = mkdtempSync(join(brainDir(), ".git", "kaizen-merge-"));
  try {
    const [a, b, c] = [mine, base, other].map((x, i) => { const f = join(dir, String(i)); writeFileSync(f, x); return f; });
    const r = git(["merge-file", "-p", a, b, c]);
    return r.ok ? r.bytes : null;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// File by file: changed on one side, that side; on both, line by line for a note, else both are kept. A note removed on
// one side and changed on the other stays.
function merge(base: Tree, mine: Tree, other: Tree, live: Map<string, Buffer>, kept: string[]): Tree {
  const out: Tree = new Map(), clash: [string, string][] = [];
  for (const p of new Set([...mine.keys(), ...other.keys()])) {
    const b = base.get(p), m = mine.get(p), o = other.get(p);
    if (!ours(p)) { const id = o ?? m; if (id) out.set(p, id); continue; }   // a .gitignore, not a note
    let id = m === o || o === b ? m : m === b ? o : m ?? o;
    if (m && o && m !== o && m !== b && o !== b) {
      const text = b && p.endsWith(".md") ? mergeText(blob(m), blob(b), blob(o)) : null;
      if (text) id = store(text); else clash.push([p, o]);
    }
    if (id) out.set(p, id);
  }
  for (const [p, o] of clash) {
    const c = beside(p, blob(o), (x) => out.get(x) ?? (live.has(x) ? idOf(live.get(x)!) : undefined));
    out.set(c.path, store(c.bytes));
    kept.push(short(c.path));
  }
  return untangle(out, kept);
}

function write(path: string, bytes: Buffer) {
  // A folder that is a link could lead out of the brain.
  for (const d of parents(path)) { let link = false; try { link = lstatSync(at(d)).isSymbolicLink(); } catch { /* not there yet */ } if (link) throw new Error(`${d} is a linked folder here`); }
  mkdirSync(dirname(at(path)), { recursive: true, mode: 0o700 });
  const to = (() => { try { return realpathSync(at(path)); } catch { return at(path); } })(), tmp = `${to}.${process.pid}.tmp`;
  try { writeFileSync(tmp, bytes, { mode: 0o600 }); renameSync(tmp, to); } catch (e) { rmSync(tmp, { force: true }); throw e; }
}

// Brings the folder from what was read (`seen`) to the merged tree. A file that is held, or was edited since it was
// read, is left alone, and what came in for it is kept beside it. `has`: the version each note here comes from.
// `todo`: written even if the sync changed nothing in it. Returns where this computer stays behind.
function apply(merged: Tree, mine: Tree, seen: Map<string, Buffer>, held: Set<string>, away: (p: string) => boolean, has: Behind, todo: Set<string>, kept: string[]) {
  const behind: Behind = new Map(), apart: string[] = [];
  const skip = (p: string, why = "") => { behind.set(p, has.get(p) ?? ""); if (why) apart.push(`${p} (${why})`); };
  const full = (e: any) => ["ENOSPC", "EDQUOT", "EROFS"].includes(e.code);   // nothing fits now: try the whole sync again later
  // Removals first: where capitals do not count, the new name of a renamed note is still the old file until it is gone.
  for (const p of new Set([...mine.keys(), ...todo])) {
    if (!ours(p) || merged.has(p) || held.has(p)) continue;
    if (away(p)) { skip(p); continue; }
    const now = bytesAt(p), was = seen.get(p);
    if (!now || !was || !now.equals(was)) continue;
    try { rmSync(at(p)); } catch (e: any) { if (full(e)) throw e; skip(p, `cannot be removed here: ${e.code}`); continue; }
    for (const d of parents(p).reverse()) try { rmdirSync(at(d)); } catch { break; }   // only an empty folder goes
  }
  const twins = new Map<string, number>();
  for (const p of merged.keys()) twins.set(fold(p), (twins.get(fold(p)) ?? 0) + 1);
  for (const [p, id] of merged) {
    if (!ours(p) || (id === mine.get(p) && !todo.has(p))) continue;
    if (away(p)) { skip(p); continue; }
    const now = bytesAt(p), was = seen.get(p);
    try {
      if (now && !was && twins.get(fold(p))! > 1 && !readdirSync(dirname(at(p))).includes(basename(p))) { skip(p, "another note here has this name but for capitals or accents"); continue; }
      if (now && idOf(now) === id) continue;
      if (!held.has(p) && (!now || (was && now.equals(was)))) { write(p, blob(id)); continue; }
      const c = beside(p, blob(id), (x) => { const b = bytesAt(x); return b ? idOf(b) : merged.get(x); });
      write(c.path, c.bytes);
      kept.push(short(c.path));
    } catch (e: any) {
      if (full(e)) throw e;
      skip(p, e.code ? `cannot be written here: ${e.code}` : String(e.message));
    }
  }
  return { behind, apart };
}

function lock(): boolean {
  try { mkdirSync(lockDir()); return true; } catch { /* held */ }
  try { if (Date.now() - statSync(lockDir()).mtimeMs < LOCK_MS) return false; rmSync(lockDir(), { recursive: true, force: true }); mkdirSync(lockDir()); return true; } catch { return false; }
}

export function sync(ms = NET_MS): { ok: boolean; text: string; held?: string[]; busy?: boolean } {
  if (!remoteUrl()) return { ok: false, text: "The brain is only on this computer. Share it with: kaizen brain sync <address of a private git repository>" };
  if (!lock()) return { ok: true, busy: true, text: "A sync is already running." };
  let held: string[] = [], kept: string[] = [], apart: string[] = [], refilled = false;
  const end = (ok: boolean, why = "") => {
    const note = why || [held.length ? `Kept on this computer only, since it seems to hold a credential: ${held.join("; ")}. The rest is in sync.` : "",
      refilled ? "The notes folder was empty, so its notes were brought back. To remove them all for good, leave one until the next sync." : "",
      kept.length ? `Changed on two computers, both versions kept: ${kept.join(", ")}.` : "",
      apart.length ? `Not the same on every computer: ${apart.join("; ")}.` : ""].filter(Boolean).join(" ");
    const s: SyncState = { at: ok ? new Date().toISOString() : syncState().at, ok, note, held, apart };
    writeFileSync(stateFile() + ".tmp", JSON.stringify(s)); renameSync(stateFile() + ".tmp", stateFile());
    return { ok, held, text: ok ? note || "The brain is in sync." : `Not synced: ${note}` };
  };
  try {
    if (!existsSync(join(brainDir(), ".gitignore"))) writeFileSync(join(brainDir(), ".gitignore"), IGNORE);
    let live = commitOf(LIVE) || commitOf(`refs/heads/${BRANCH}`), before = treeOf(live), was = readBehind();
    // Twice: another computer may push between this fetch and this push. Nothing here has changed by then.
    for (let i = 0; ; i++) {
      const f = git(["fetch", "-q", "--prune", "origin"], { ms });
      if (!f.ok) return end(false, f.why);
      held = []; kept = [];
      const { files: seen, unread, odd } = snapshot(), holding = new Set<string>();
      // The whole folder gone is an accident, not a wish to empty every computer: it is filled again.
      if (!seen.size && !unread.size && [...before.keys()].filter(ours).length > 1) { live = ""; before = new Map(); was = new Map(); refilled = true; }
      const away = (p: string) => unread.has(p) || parents(p).some((d) => unread.has(d));
      const theirs = commitOf(THEIRS), other = treeOf(theirs);
      const mine: Tree = new Map([...before].filter(([p]) => !ours(p))), has: Behind = new Map(), todo = new Set(was.keys()), clash: [string, string][] = [];
      if (!mine.has(".gitignore")) mine.set(".gitignore", store(Buffer.from(IGNORE)));
      for (const [p, bytes] of seen) {
        const id = idOf(bytes), old = before.get(p), from = was.get(p);
        has.set(p, id);
        if (id === old) { mine.set(p, id); continue; }
        if (id === from) { if (old) mine.set(p, old); continue; }   // still the old text: apply() tries again
        // A note edited in Notes or Obsidian never went through `brain save`, so the credential check runs here, on the
        // very bytes that are stored.
        const why = secrets(bytes.toString());
        if (!why) {
          mine.set(p, store(bytes));
          // An edit made on the old text: joined with the version that never got here, or that one would be undone.
          if (from !== undefined && old && id !== other.get(p)) {
            const text = from && p.endsWith(".md") ? mergeText(bytes, blob(from), blob(old)) : null;
            if (text) mine.set(p, store(text)); else clash.push([p, old]);
          }
          continue;
        }
        has.set(p, from ?? old ?? "");
        held.push(`${p} (${why})`); holding.add(p);
        if (old) mine.set(p, old);
        // Held under a name that differs only in capitals: the clean version is not removed for it.
        else for (const [q, was] of before) if (fold(q) === fold(p) && !seen.has(q)) mine.set(q, was);
      }
      for (const [p, old] of before) {
        if (!ours(p) || seen.has(p) || mine.has(p)) continue;
        if (was.has(p) || away(p)) mine.set(p, old);
      }
      for (const p of new Set([...before.keys(), ...was.keys()])) if (!has.has(p)) has.set(p, was.get(p) ?? before.get(p)!);
      for (const [p, old] of clash) {
        const c = beside(p, blob(old), (x) => mine.get(x) ?? before.get(x) ?? other.get(x) ?? (seen.has(x) ? idOf(seen.get(x)!) : undefined));
        mine.set(c.path, store(c.bytes)); todo.add(c.path); kept.push(short(c.path));
      }
      untangle(mine, []);
      const same = (a: Tree, b: Tree) => a.size === b.size && [...a].every(([p, id]) => b.get(p) === id);
      const local = live && same(mine, before) ? live : commit(mine, live ? [live] : []);
      const base = theirs ? git(["merge-base", local, theirs]).out.trim() : "";
      const merged = !theirs || base === theirs ? mine : merge(treeOf(base), mine, other, seen, kept);
      const next = !theirs || base === theirs ? local : same(merged, other) ? theirs : commit(merged, [local, theirs]);
      if (next !== theirs) {
        const p = git(["push", "-q", "origin", `${next}:refs/heads/${BRANCH}`], { ms });
        if (!p.ok) { if (i) return end(false, p.why); continue; }
      }
      // LIVE moves first, with every note this folder still has to take listed as behind: killed half way, what was
      // written counts as taken and the rest as old text.
      const due: Behind = new Map();
      for (const p of new Set([...merged.keys(), ...mine.keys(), ...todo])) if (ours(p) && (merged.get(p) !== mine.get(p) || todo.has(p))) due.set(p, has.get(p) ?? "");
      writeBehind(due);
      must(["update-ref", LIVE, next]);
      const left = apply(merged, mine, seen, holding, away, has, todo, kept);
      apart = [...odd, ...[...unread].map(([u, why]) => `${u} (${why})`), ...left.apart];
      writeBehind(left.behind);
      // Only so that git, run by hand in this folder, shows a sensible state.
      git(["update-ref", `refs/heads/${BRANCH}`, next]); git(["read-tree", next]);
      kept = [...new Set(kept)];
      return end(true);
    }
  } catch (e: any) {
    return end(false, String(e?.message ?? e).slice(0, 200));
  } finally { rmSync(lockDir(), { recursive: true, force: true }); }
}

// What GitHub says of its own repositories: through gh when it is signed in, else as a stranger, who sees only public
// ones. "unknown" is not "private". Another host is the user's own word ("other").
// An ssh address may use a name from ~/.ssh/config (github.com-work), so ssh is asked where it leads.
const leadsTo = (host: string) => { try { return /^hostname (.+)$/m.exec(Bun.spawnSync(["ssh", "-G", host], { stdin: "ignore", stdout: "pipe", stderr: "ignore", timeout: 5000 }).stdout.toString())?.[1] ?? host; } catch { return host; } };
export async function visibility(url: string, ask: (u: string) => Promise<number> = async (u) => (await fetch(u, { headers: { "user-agent": "kaizen" }, signal: AbortSignal.timeout(10_000) })).status, real = leadsTo): Promise<"public" | "private" | "unknown" | "other"> {
  const at = /^(?:([a-z+]+):\/\/)?(?:[^@/\s]+@)?([\w.-]+)(?::\d+(?=\/))?[:/]+(.+)$/i.exec(url);
  if (!at || /^file$/i.test(at[1] ?? "") || /^[./~]/.test(url)) return "other";
  const host = /^(https?|git)$/i.test(at[1] ?? "") ? at[2] : real(at[2]);
  if (!/(^|\.)github\.com$/i.test(host)) return "other";
  const m = /^\/?([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(at[3]);
  if (!m) return "unknown";
  try {
    const v = Bun.spawnSync(["gh", "repo", "view", m[1], "--json", "visibility", "-q", ".visibility"], { stdout: "pipe", stderr: "ignore", timeout: 10_000 }).stdout.toString().trim();
    if (v) return v === "PRIVATE" ? "private" : "public";   // INTERNAL is open to a whole company
  } catch { /* no gh */ }
  try { const s = await ask(`https://api.github.com/repos/${m[1]}`); return s === 200 ? "public" : s === 404 ? "private" : "unknown"; } catch { return "unknown"; }
}
export async function share(url: string): Promise<{ ok: boolean; text: string }> {
  // On http(s) anything before the @ is a login; over ssh a bare user name is how it is written.
  if (/^-|\s/.test(url) || /^https?:\/\/[^/]*@/i.test(url) || /:\/\/[^/@\s]*:[^@\s]*@/.test(url)) return { ok: false, text: "Give a plain git address, with no password or token in it." };
  const v = await visibility(url);
  if (v === "public") return { ok: false, text: "That repository is not private. Your brain needs a private one." };
  if (v === "unknown") return { ok: false, text: "Could not check that this repository is private, so nothing was sent. Sign in with `gh auth login`, or try again when online." };
  mkdirSync(join(brainDir(), "notes"), { recursive: true, mode: 0o700 });
  if (!isRepo()) { const i = git(["init", "-q", "-b", BRANCH]); if (!i.ok) return { ok: false, text: i.why }; }
  const had = remoteUrl();
  git(had ? ["remote", "set-url", "origin", url] : ["remote", "add", "origin", url]);
  const r = sync();
  // A mistyped address must not stay behind as the one to sync with.
  if (!r.ok) git(had ? ["remote", "set-url", "origin", had] : ["remote", "remove", "origin"]);
  return r.ok ? { ok: true, text: `This brain now syncs with ${url}.${r.text === "The brain is in sync." ? "" : " " + r.text}` } : r;
}

// Before a load: what another computer saved, unless it was just asked. Offline, the local copy is shown.
export function syncForLoad() {
  if (!remoteUrl()) return;
  const s = syncState();
  if (s.ok && s.at && Date.now() - Date.parse(s.at) < FRESH_MS) return;
  sync(LOAD_MS);
}
// After a change: one sync a few seconds after the last of a burst, in its own process.
export function syncSoon() {
  if (!remoteUrl()) return;
  const want = `${Date.now()}-${process.pid}`;
  try {
    writeFileSync(wantFile(), want);
    Bun.spawn([process.execPath, "run", join(import.meta.dir, "install.ts"), "brain", "sync", "--after", want], { stdin: "ignore", stdout: "ignore", stderr: "ignore", detached: true, windowsHide: true } as any).unref();
  } catch { /* the next load syncs */ }
}
export async function syncAfter(want: string) {
  await Bun.sleep(4000);
  const now = (() => { try { return readFileSync(wantFile(), "utf8"); } catch { return ""; } })();
  // An edit made while another sync was running is not in that one.
  for (let i = 0; now === want && i < 10 && sync().busy; i++) await Bun.sleep(3000);
}
export const conflicts = () => noteFiles().filter((n) => /-conflict(-\d+)?$/.test(n));
