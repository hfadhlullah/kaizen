// An encrypted daily backup of what kaizen and the agents keep on this machine and nowhere else:
// ~/.kaizen (with the brain), Claude Code's chat history, every project's .kaizen, and projects no git
// remote holds. restic does the work; this file decides what goes in, when it runs and whether it can be trusted.
//
//   ~/.kaizen/backup.json          settings (enabled, time, repo, include)
//   ~/.kaizen/backup-status.json   what the last runs did, read by the board
//   ~/.config/kaizen-backup/password   0600; only ever handed to restic as a file name
//
// The schedule is the system's own (a systemd user timer), so it runs with kaizen closed.
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createHash, randomInt } from "node:crypto";
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path";
import { homedir, hostname, tmpdir } from "node:os";
import { EVERY, canSchedule, dropTimer, inside, installedAs, isEvery, often, pathWith, runner, startTimer, timerRuns, timerUnits, TIME, type Every } from "./timer.ts";
export { canSchedule, isEvery, runner, TIME, type Every };

export type Config = { enabled: boolean; every?: Every; time: string; repo: string; include: string[] };
// A process number is used again after a restart, so a mark also carries when its process started.
type Mark = { pid: number; since: string; start?: string };
export type Status = {
  running?: Mark | null;
  last?: { at: string; result: "ok" | "partial" | "failed"; note: string; files?: number; added?: number };
  lastSuccess?: string;
  failures?: number;   // scheduled ones in a row
  since?: string;      // when the schedule was turned on, for a backup that has never worked
  warned?: string;     // the day of the last "no good backup" notice
  test?: { at: string; ok: boolean; files: number; note: string };
  testOk?: string;
  sources?: string[];
  skipped?: string[];
};

const TAG = "kaizen", UNIT = "kaizen-backup";
const SAMPLE = 20, BIG = 1024 ** 3, SAMPLE_MAX = 20 * 1024 ** 2;
const KEEP = ["--keep-daily", "7", "--keep-weekly", "4", "--keep-monthly", "12"];
// Names that are always rebuilt. dist, build, vendor and target can be someone's own work, so they stay
// (a Cargo target marks itself with CACHEDIR.TAG, which --exclude-caches honours).
const REBUILT = ["node_modules", ".next", ".nuxt", ".turbo", ".venv", "__pycache__", ".gradle", ".cache"];

const stateDir = () => join(homedir(), ".kaizen");
const configFile = () => join(stateDir(), "backup.json");
const statusFile = () => join(stateDir(), "backup-status.json");
const lockFile = () => join(stateDir(), "backup.lock");
export const passwordFile = () => join(homedir(), ".config", "kaizen-backup", "password");

const json = (f: string) => { try { return JSON.parse(readFileSync(f, "utf8")); } catch { return null; } };
function put(f: string, text: string, mode = 0o600) {
  mkdirSync(dirname(f), { recursive: true, mode: 0o700 });
  const tmp = `${f}.${process.pid}.tmp`;
  writeFileSync(tmp, text, { mode });
  renameSync(tmp, f);
}
export function readConfig(): Config {
  const c = json(configFile()) ?? {};
  return { enabled: c.enabled === true, every: isEvery(c.every) ? c.every : "day", time: TIME.test(c.time) ? c.time : "12:30", repo: typeof c.repo === "string" ? c.repo : "", include: Array.isArray(c.include) ? c.include.filter((x: unknown) => typeof x === "string") : [] };
}
const writeConfig = (c: Config) => put(configFile(), JSON.stringify(c, null, 2) + "\n");
export const readStatus = (): Status => json(statusFile()) ?? {};
const patch = (p: Status) => put(statusFile(), JSON.stringify({ ...readStatus(), ...p }, null, 2) + "\n");
export const isSetUp = (c = readConfig()) => !!c.repo && existsSync(passwordFile());

// ---- what goes in

const git = (dir: string, ...a: string[]) => {
  try { const p = Bun.spawnSync(["git", "-C", dir, ...a], { stdout: "pipe", stderr: "ignore" }); return p.exitCode === 0 ? p.stdout.toString().trim() : null; } catch { return null; }
};
// Stops counting at `cap`: the question is only whether the folder is big.
function sizeOver(dir: string, cap: number): boolean {
  let n = 0;
  const walk = (d: string): boolean => {
    let es: import("node:fs").Dirent[];
    try { es = readdirSync(d, { withFileTypes: true }); } catch { return false; }
    for (const e of es) {
      if (REBUILT.includes(e.name)) continue;
      const p = join(d, e.name);
      if (e.isDirectory()) { if (walk(p)) return true; }
      else if (e.isFile()) { try { n += lstatSync(p).size; } catch { /* gone */ } if (n > cap) return true; }
    }
    return false;
  };
  return walk(dir);
}
function repos(root: string, depth = 4): string[] {
  if (!root || depth < 0 || !existsSync(root)) return [];
  if (existsSync(join(root, ".git"))) return [root];
  try {
    return readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith(".") && !REBUILT.includes(e.name)).flatMap((e) => repos(join(root, e.name), depth - 1));
  } catch { return []; }
}
// A project is backed up whole when no remote holds it: a repository with no remote, or a folder not in git.
// One over 1 GB is named and left out until the user adds it, so a folder of video never fills their storage unasked.
export function sources(o: { home: string; known: string[]; projectsDir: string; include: string[] }): { paths: string[]; skipped: string[] } {
  const paths = new Set<string>(), skipped: string[] = [];
  for (const p of [join(o.home, ".kaizen"), join(o.home, ".claude", "projects")]) if (existsSync(p)) paths.add(p);
  for (const p of o.include) if (existsSync(p)) paths.add(p);
  const holds = (d: string) => inside(o.home, d) || (!!o.projectsDir && inside(o.projectsDir, d));
  const all = [...new Set([...o.known, ...repos(o.projectsDir)])].filter((d) => existsSync(d) && !holds(d));
  for (const d of all) {
    const st = join(d, ".kaizen");
    // `git remote` answers for a worktree too; null means not a repository.
    if (!git(d, "remote")) {
      if ([...paths].some((p) => inside(d, p))) continue;
      if (!sizeOver(d, BIG)) { paths.add(d); continue; }
      skipped.push(d);
    }
    if (existsSync(st)) paths.add(st);
  }
  const list = [...paths].sort();
  return { paths: list.filter((p) => !list.some((q) => q !== p && inside(p, q))), skipped };
}
async function mySources(c: Config) {
  const { knownProjects } = await import("./state.ts");
  const { listSettings } = await import("./settings.ts");
  let dir = "";
  try { dir = String(listSettings(dirname(import.meta.dir)).rows.find((r: any) => r.key === "board.projects_dir")?.value ?? ""); } catch { /* defaults unreadable: known projects only */ }
  return sources({ home: homedir(), known: knownProjects(), projectsDir: dir.replace(/^~(?=$|\/)/, homedir()), include: c.include });
}
export const excludes = (home: string) => [
  ...REBUILT, "**/.kaizen/wt",
  // The WhatsApp login is made again by linking; terminal captures are large and temporary.
  ...["whatsapp", "term-files", "term-images", "pty", "backup.lock"].map((n) => join(home, ".kaizen", n)),
];

// ---- restic

type Out = { code: number; out: string; err: string };
// The password reaches restic as a file name in the environment, never as an argument.
export async function restic(repo: string, args: string[], o: { password?: string; json?: boolean } = {}): Promise<Out> {
  try {
    const p = Bun.spawn(["restic", "-r", repo, ...(o.json ? ["--json"] : []), ...args], {
      stdin: "ignore", stdout: "pipe", stderr: "pipe",
      env: { ...process.env, RESTIC_PASSWORD: undefined, RESTIC_PASSWORD_COMMAND: undefined, RESTIC_REPOSITORY: undefined, RESTIC_PASSWORD_FILE: o.password ?? passwordFile() } as any,
    });
    const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
    return { code, out, err };
  } catch { return { code: 127, out: "", err: "restic is not installed" }; }
}
// Is there a backup, and does the password open it? restic before 0.17 answers every failure with 1, so its words count too.
type There = "opens" | "none" | "locked" | "unreachable";
const lookedAt = (r: Out): There => !r.code ? "opens" : r.code === 12 || /wrong password or no key found/i.test(r.err) ? "locked"
  : r.code === 10 || (r.code === 1 && /repository does not exist|is there a repository at/i.test(r.err)) ? "none" : "unreachable";
// The one line worth keeping of restic's error output.
function reason(r: Out): string {
  const lines = r.err.split("\n").map((l) => {
    try { const j = JSON.parse(l); return String(j.message ?? j.error?.message ?? ""); } catch { return l; }
  }).map((l) => l.trim()).filter(Boolean);
  return (lines.find((l) => /^Fatal|wrong password|not installed|no space|quota|token|denied/i.test(l)) ?? lines.at(-1) ?? `restic stopped with code ${r.code}`).slice(0, 300).replace(/.*/s, hideLogin);
}
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e: any) { return e?.code === "EPERM"; } };

function startOf(pid: number): string {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    return `${readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim()}:${stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19]}`;
  } catch { return ""; }
}
export const mark = (): Mark => ({ pid: process.pid, since: new Date().toISOString(), start: startOf(process.pid) });
const DAY = 86400_000;
export const stillRuns = (m: Mark | null | undefined): boolean =>
  !!m && Number.isInteger(m.pid) && alive(m.pid) && startOf(m.pid) === (m.start ?? "") && Date.now() - Date.parse(m.since) < DAY;

// One backup at a time. A lock whose process is gone, or is another program by now, never blocks the next run.
function lock(): boolean {
  mkdirSync(stateDir(), { recursive: true });
  for (let i = 0; i < 2; i++) {
    try { writeFileSync(lockFile(), JSON.stringify(mark()), { flag: "wx" }); return true; } catch { /* held */ }
    if (stillRuns(json(lockFile()))) return false;
    rmSync(lockFile(), { force: true });
  }
  return false;
}
const unlock = () => rmSync(lockFile(), { force: true });

export async function backup(o: { scheduled?: boolean } = {}): Promise<{ code: number; text: string }> {
  const c = readConfig();
  if (!isSetUp(c)) return { code: 1, text: "Backup is not set up. In a terminal, run: kaizen backup setup" };
  // The timer tries again in ten minutes, so a day is not missed because a restore test held the lock.
  if (!lock()) { if (o.scheduled) warnIfLate(); return { code: o.scheduled ? 1 : 0, text: "A backup is already running." }; }
  const at = new Date().toISOString();
  patch({ running: mark() });
  const fail = async (note: string) => {
    const failures = (readStatus().failures ?? 0) + (o.scheduled ? 1 : 0);
    patch({ running: null, failures, last: { at, result: "failed", note } });
    // The network is often not up when a missed run catches up; the timer retries, so the third failure is the news.
    if (o.scheduled && failures === 3) notify(`Backup failed: ${note}`);
    else if (o.scheduled) warnIfLate();
    return { code: 1, text: `Backup failed: ${note}` };
  };
  try {
    const { paths, skipped } = await mySources(c);
    patch({ sources: paths, skipped });
    // Removes only locks whose process is gone.
    await restic(c.repo, ["unlock"]);
    const r = await restic(c.repo, ["backup", "--tag", TAG, "--group-by", "host", "--exclude-caches", ...excludes(homedir()).flatMap((e) => ["--exclude", e]), "--", ...paths], { json: true });
    // 3: a snapshot was made, but some files could not be read.
    if (r.code !== 0 && r.code !== 3) return await fail(reason(r));
    const sum = r.out.split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }).find((j) => j?.message_type === "summary");
    if (!sum?.snapshot_id) return await fail("restic reported no snapshot");
    // By host only: the list of paths changes, and restic would keep each old list's snapshots forever.
    const f = await restic(c.repo, ["forget", "--tag", TAG, "--group-by", "host", ...KEEP, "--prune"]);
    const notes = [r.code === 3 ? `some files could not be read (${reason(r)})` : "", f.code ? `old copies were not cleaned up (${reason(f)})` : ""].filter(Boolean);
    const partial = r.code === 3;
    patch({ failures: 0, last: { at, result: partial ? "partial" : "ok", note: notes.join("; "), files: sum.total_files_processed, added: sum.data_added_packed ?? sum.data_added }, ...(partial ? {} : { lastSuccess: at }) });
    let text = `${partial ? "Backed up, but not everything" : "Backed up"}: ${sum.total_files_processed} files, ${size(sum.data_added_packed ?? sum.data_added ?? 0)} new.${notes.length ? ` ${notes.join("; ")}` : ""}`;
    if (o.scheduled && (readStatus().testOk ?? "").slice(0, 7) !== at.slice(0, 7)) {
      const t = await restoreTest(c);
      text += `\n${t.text}`;
      if (t.code) notify("The backup's restore test failed. Open Settings → Backup.");
    }
    patch({ running: null });
    if (o.scheduled) warnIfLate();   // a run that is partial every day is not a good backup either
    return { code: 0, text };
  } catch (e: any) {
    return await fail(String(e?.message ?? e).slice(0, 300));
  } finally { unlock(); }
}

const sha = (f: string) => createHash("sha256").update(readFileSync(f)).digest("hex");

// Restores a sample to a temporary folder and compares it with the files on disk, then lets restic re-read part of
// the stored data. A file changed since the snapshot proves nothing, so only untouched ones are picked.
async function restoreTest(c: Config): Promise<{ code: number; text: string }> {
  const at = new Date().toISOString();
  const done = (ok: boolean, files: number, note: string) => {
    patch({ test: { at, ok, files, note }, ...(ok ? { testOk: at } : {}) });
    return { code: ok ? 0 : 1, text: ok ? `Restore test passed: ${files} files restored and identical.` : `Restore test failed: ${note}` };
  };
  const ls = await restic(c.repo, ["ls", "--tag", TAG, "--host", hostname(), "latest"], { json: true });
  if (ls.code) return done(false, 0, reason(ls));
  let snap = "";
  const usable: string[] = [];
  for (const l of ls.out.split("\n")) {
    let j: any; try { j = JSON.parse(l); } catch { continue; }
    if (j.struct_type === "snapshot" || j.message_type === "snapshot") { snap = j.id; continue; }
    // restic reads --include as a pattern, so a name with pattern characters is not sampled.
    if (j.type !== "file" || !j.size || j.size > SAMPLE_MAX || /[*?[\]\\\n]/.test(j.path)) continue;
    try { const s = statSync(j.path); if (s.size === j.size && Math.abs(s.mtimeMs - Date.parse(j.mtime)) < 1) usable.push(j.path); } catch { /* deleted since */ }
  }
  if (!snap || !usable.length) return done(false, 0, "no unchanged file to compare");
  // One from each source first, so chats, runs and projects are all tried; then at random.
  const pick = new Set<string>();
  const any = (l: string[]) => l[randomInt(l.length)];
  for (const s of readStatus().sources ?? []) { const l = usable.filter((p) => inside(p, s)); if (l.length && pick.size < SAMPLE) pick.add(any(l)); }
  for (let i = 0; i < SAMPLE * 5 && pick.size < Math.min(SAMPLE, usable.length); i++) pick.add(any(usable));
  const before = new Map([...pick].map((p) => [p, sha(p)]));
  const to = mkdtempSync(join(tmpdir(), "kaizen-restore-"));
  try {
    const r = await restic(c.repo, ["restore", snap, "--target", to, ...[...pick].flatMap((p) => ["--include", p])]);
    if (r.code) return done(false, 0, reason(r));
    let same = 0;
    for (const [p, h] of before) {
      const back = join(to, process.platform === "win32" ? p.replace(/^([A-Za-z]):/, "$1") : p);
      if (!existsSync(back)) return done(false, same, `${p} did not come back`);
      if (sha(back) === h) same++;
      else if (sha(p) === h) return done(false, same, `${p} came back different`);
    }
    if (!same) return done(false, 0, "every sampled file changed during the test");
    const k = await restic(c.repo, ["check", "--read-data-subset=2%"]);
    return k.code ? done(false, same, reason(k)) : done(true, same, "");
  } finally { rmSync(to, { recursive: true, force: true }); }
}
export async function test(): Promise<{ code: number; text: string }> {
  const c = readConfig();
  if (!isSetUp(c)) return { code: 1, text: "Backup is not set up. In a terminal, run: kaizen backup setup" };
  if (!lock()) return { code: 1, text: "A backup is running. Try again when it is done." };
  try { return await restoreTest(c); } finally { unlock(); }
}

function notify(body: string) {
  const cmd = process.platform === "darwin" ? ["osascript", "-e", `display notification ${JSON.stringify(body)} with title "kaizen"`] : ["notify-send", "-a", "kaizen", "-u", "critical", "kaizen", body];
  try { Bun.spawnSync(cmd, { stdout: "ignore", stderr: "ignore" }); } catch { /* the board still shows it */ }
}

// No good backup for days, whatever the reason: a timer that is gone, a lock, a file that can never be read. Asked by
// each scheduled run and by the board, so it does not depend on a run failing. One notice a day.
export function late(c: Config, s: Status, now = Date.now()): number {
  const from = s.lastSuccess ?? s.since;
  const days = c.enabled && from ? Math.floor((now - Date.parse(from)) / DAY) : 0;
  return days >= often(c).late ? days : 0;
}
export function warnIfLate(now = Date.now()): boolean {
  const s = readStatus(), days = late(readConfig(), s, now), today = new Date(now).toISOString().slice(0, 10);
  if (!days || s.warned === today) return false;
  patch({ warned: today });
  notify(`No good backup for ${days} days. Open Settings → Backup.`);
  return true;
}

// A login inside an address (rest:https://user:password@host) is not for the page or a message.
export const hideLogin = (t: string) => t.replace(/(:\/\/[^/@\s:]*):[^@\s/]*@/g, "$1:…@");
const size = (n: number) => n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 ** 2 ? `${Math.round(n / 1024 ** 2)} MB` : `${Math.ceil(n / 1024)} KB`;

// What the page says in one line. `warn` and `bad` are the ones a person must act on.
export function health(c: Config, s: Status, now = Date.now(), setUp = isSetUp(c), timer = true): { level: "off" | "ok" | "warn" | "bad"; text: string } {
  if (!setUp) return { level: "off", text: "Not set up yet." };
  const days = s.lastSuccess ? Math.floor((now - Date.parse(s.lastSuccess)) / 86400_000) : null;
  if (s.last?.result === "failed") return { level: "bad", text: `The last backup failed: ${s.last.note}` };
  if (s.test && !s.test.ok) return { level: "bad", text: `The last restore test failed: ${s.test.note}` };
  if (c.enabled && !timer) return { level: "warn", text: "The backup timer is not running. Turn the schedule off and on again." };
  if (days === null && !s.last) return c.enabled ? { level: "warn", text: "No backup has been made yet." } : { level: "off", text: "Off. No backup has been made yet." };
  if (s.last?.result === "partial") return { level: "warn", text: `The last backup missed something: ${s.last.note}` };
  if (days !== null && days >= often(c).late) return { level: "warn", text: `The last good backup is ${days} days old.` };
  if (!c.enabled) return { level: "warn", text: "The scheduled backup is off." };
  return s.last?.note ? { level: "warn", text: `Backed up, but ${s.last.note}` } : { level: "ok", text: "Backed up." };
}

// ---- the timer (Linux)

const RETRY = {
  day: { every: "10min", times: 6, within: "2h" },
  // A missed week or month is long, so those try again every hour for two days.
  week: { every: "1h", times: 48, within: "3d" }, month: { every: "1h", times: 48, within: "3d" },
};
export const units = (cmd: string[], time: string, path: string, every: Every = "day") =>
  timerUnits({ about: "encrypted backup of the brain, chats and runs", cmd: [...cmd, "backup", "now", "--scheduled"], time, path, every, retry: RETRY[every] });
const NO_TIMER = "The backup timer works on Linux with systemd only. Elsewhere, schedule `kaizen backup now` yourself.";

export function schedule(on: boolean, time = readConfig().time, every: Every = readConfig().every ?? "day"): string {
  const c = readConfig();
  if (!TIME.test(time)) return "Pick a time as HH:MM.";
  if (!on) { removeTimer(); writeConfig({ ...c, enabled: false, every, time }); return ""; }
  if (!isSetUp(c)) return "Set it up first. In a terminal, run: kaizen backup setup";
  if (!canSchedule()) return NO_TIMER;
  const cmd = runner(installedAs("backup.ts"));
  if (!cmd) return "Update kaizen first (kaizen upgrade): the installed one cannot run a backup yet.";
  const why = startTimer(UNIT, units(cmd, time, pathWith("restic", "rclone", "git", "bun", "notify-send"), every));
  if (why) return why;
  writeConfig({ ...c, enabled: true, every, time });
  if (!c.enabled || !readStatus().since) patch({ since: new Date().toISOString() });
  return "";
}
// A new time while the schedule is off is kept for when it is turned on.
export function setTime(time: string): string {
  if (!TIME.test(time)) return "Pick a time as HH:MM.";
  const c = readConfig();
  if (c.enabled) return schedule(true, time);
  writeConfig({ ...c, time });
  return "";
}
export function setEvery(every: unknown): string {
  if (!isEvery(every)) return "Pick day, week or month.";
  const c = readConfig();
  if (c.enabled) return schedule(true, c.time, every);
  writeConfig({ ...c, every });
  return "";
}
export function removeTimer(): boolean {
  const c = readConfig();
  // The page must not say "on" with no timer behind it.
  if (c.enabled) writeConfig({ ...c, enabled: false });
  return dropTimer(UNIT);
}

// From the board: outside its process group, so closing the board does not stop a backup half way.
export function startInBackground(what: "now" | "test"): string {
  if (!isSetUp()) return "Set it up first. In a terminal, run: kaizen backup setup";
  const cmd = [process.execPath, "run", join(import.meta.dir, "install.ts"), "backup", what];
  const own = canSchedule() && Bun.which("systemd-run", { PATH: process.env.PATH }) ? ["systemd-run", "--user", "--quiet", "--collect", `--setenv=PATH=${process.env.PATH}`, `--setenv=HOME=${homedir()}`, ...cmd] : null;
  try {
    if (own && Bun.spawnSync(own, { stdout: "ignore", stderr: "ignore" }).exitCode === 0) return "";
    Bun.spawn(cmd, { stdin: "ignore", stdout: "ignore", stderr: "ignore", detached: true } as any).unref();
    return "";
  } catch (e: any) { return String(e?.message ?? e); }
}

// For the board. No password, and not whether one exists beyond "set up".
export function view() {
  const c = readConfig(), s = readStatus();
  if (!stillRuns(s.running)) s.running = null;
  const timer = !canSchedule() || timerRuns(UNIT);
  return { setUp: isSetUp(c), enabled: c.enabled, every: c.every, time: c.time, repo: hideLogin(c.repo), remotes: remotes(), canSchedule: canSchedule(), restic: !!Bun.which("restic", { PATH: process.env.PATH }), health: health(c, s, Date.now(), isSetUp(c), timer), ...s };
}

// ---- another destination, with the password there already is, so this needs no terminal

const FOLDER = "kaizen-backup";
const KINDS: Record<string, string> = { drive: "Google Drive", onedrive: "OneDrive", dropbox: "Dropbox", s3: "S3", b2: "Backblaze B2", sftp: "SFTP", webdav: "WebDAV", smb: "Network drive" };
let asked: { at: number; list: { repo: string; label: string }[] } | null = null;
// The cloud drives rclone knows, each with one folder for the backup. Asked at most once a minute: the page polls.
export function remotes(): { repo: string; label: string }[] {
  if (asked && Date.now() - asked.at < 60_000) return asked.list;
  let out = "";
  try { out = Bun.spawnSync(["rclone", "listremotes", "--long"], { stdin: "ignore", stdout: "pipe", stderr: "ignore", timeout: 5000 }).stdout.toString(); } catch { /* no rclone */ }
  const list = out.split("\n").flatMap((l) => { const m = /^([^:]+):\s*(\S*)/.exec(l); return m ? [{ repo: `rclone:${m[1]}:${FOLDER}`, label: `${KINDS[m[2]!] ?? m[2] ?? "rclone"} (${m[1]})` }] : []; });
  asked = { at: Date.now(), list };
  return list;
}
const localPath = (t: string) => resolve(t.replace(/^~(?=$|[\\/])/, homedir()));
const diskOf = (p: string) => {
  if (process.platform === "win32") return p.slice(0, 2).toLowerCase();
  try { return Bun.spawnSync(["df", "-P", p], { stdout: "pipe", stderr: "ignore" }).stdout.toString().split("\n")[1]?.split(/\s+/)[0] ?? ""; } catch { return ""; }
};
// Where a pick leads: one of the rclone remotes, or a folder. Nothing else is taken here, since an rclone or restic
// address can name a command to run; `kaizen backup setup` takes any address, from the user's own terminal.
export async function lookAt(to: string): Promise<{ error: string } | { repo: string; sameDisk: boolean }> {
  if (remotes().some((r) => r.repo === to)) return { repo: to, sameDisk: false };
  if (!isAbsolute(to.replace(/^~(?=$|[\\/])/, homedir()))) return { error: "Pick a connected cloud drive or the full path of a folder." };
  const dir = localPath(to);
  try { if (!statSync(dir).isDirectory()) return { error: `${dir} is not a folder.` }; } catch { return { error: `${dir} does not exist. If it is on another disk, connect it first.` }; }
  const isOne = basename(dir) === FOLDER || ["config", "keys", "data"].every((n) => existsSync(join(dir, n)));
  const repo = isOne ? dir : join(dir, FOLDER);
  const real = (p: string) => { try { return realpathSync(p); } catch { return p; } };
  const holder = (await mySources(readConfig())).paths.find((p) => inside(repo, p) || inside(real(dir), real(p)));
  if (holder) return { error: `${dir} is inside ${holder}, which is itself backed up. Pick a folder outside it.` };
  const disk = diskOf(dir);
  return { repo, sameDisk: !!disk && disk === diskOf(homedir()) };
}
// The copies at the old destination stay as they are. Returns why not, or "".
export async function moveTo(to: string): Promise<string> {
  const c = readConfig();
  if (!isSetUp(c)) return "Set it up first. In a terminal, run: kaizen backup setup";
  if (to === c.repo) return "";
  const at = await lookAt(to);
  if ("error" in at) return at.error;
  if (at.repo === c.repo) return "";
  if (!lock()) return "A backup is running. Try again when it is done.";
  try {
    const there = await restic(at.repo, ["cat", "config"]);
    const is = lookedAt(there);
    if (is === "locked") return "There is already a backup there with another password. To use it, run kaizen backup setup in a terminal.";
    if (is === "none") {
      const made = await restic(at.repo, ["init"]);
      if (made.code) return `Could not create the backup: ${reason(made)}`;
    } else if (is !== "opens") return `Could not reach it: ${reason(there)}`;
    // Another destination has none of this one's history.
    const { sources: what, skipped } = readStatus();
    put(statusFile(), JSON.stringify({ sources: what, skipped, since: new Date().toISOString() }, null, 2) + "\n");
    writeConfig({ ...readConfig(), repo: at.repo });
    return "";
  } finally { unlock(); }
}

// ---- what a person needs when this computer is gone

export function recovery(repo: string, password: string) {
  return {
    kaizen: "backup recovery file",
    warning: "Anyone with this file and access to the storage can read the backup. Keep it off this computer: a password manager or a USB stick.",
    repository: repo, password, computer: hostname(), saved: new Date().toISOString(),
    restore: [
      "Install restic (https://restic.net)" + (repo.startsWith("rclone:") ? ` and rclone, and connect the same storage in rclone under the name "${repo.split(":")[1]}" (rclone config).` : "."),
      `Run: restic -r ${JSON.stringify(repo)} restore latest --target ./restored`,
      "Type the password above when it asks.",
      `With kaizen: run kaizen backup setup, give ${repo} and this password, then kaizen backup restore <path> --to <empty folder>.`,
    ],
  };
}
export const savedRecovery = () => { const c = readConfig(); return isSetUp(c) ? recovery(c.repo, readFileSync(passwordFile(), "utf8").trim()) : null; };

// ---- first setup from the board, on this computer only (cli/web.ts checks that)

// A password that was made and shown, but not yet proven saved. Kept in memory: a page closed half way leaves nothing.
let made: { repo: string; password: string; at: number } | null = null;
const MADE_MS = 30 * 60_000;
async function tryPassword(repo: string, password: string, args = ["cat", "config"]): Promise<Out> {
  const f = `${passwordFile()}.${crypto.randomUUID()}.new`;   // its own file: two pages may ask at once
  put(f, password + "\n");
  try { return await restic(repo, args, { password: f }); } finally { rmSync(f, { force: true }); }
}
// A password file with no settings beside it may be all that opens an older backup.
function keepOld(next: string) {
  const old = (() => { try { return readFileSync(passwordFile(), "utf8").trim(); } catch { return ""; } })();
  if (old && old !== next.trim()) renameSync(passwordFile(), `${passwordFile()}.old-${new Date().toISOString().replace(/[:.]/g, "-")}`);
}
// The schedule may fail to start; the backup is set up all the same, and the page says that the schedule is off.
function keep(repo: string, password: string): string {
  keepOld(password);
  put(passwordFile(), password + "\n");
  rmSync(statusFile(), { force: true });
  writeConfig({ ...readConfig(), repo });
  if (canSchedule()) schedule(true);
  return "";
}
export async function beginSetup(to: string): Promise<{ error: string } | { repo: string; exists: true } | { repo: string; exists: false; password: string; file: ReturnType<typeof recovery> }> {
  if (isSetUp()) return { error: "Backup is already set up." };
  if (!Bun.which("restic", { PATH: process.env.PATH })) return { error: "restic is not installed. Install it with your package manager first." };
  const at = await lookAt(to);
  if ("error" in at) return at;
  const there = await tryPassword(at.repo, "x"), is = lookedAt(there);
  if (is === "locked") { made = null; return { repo: at.repo, exists: true }; }
  if (is !== "none") return { error: `Could not reach it: ${reason(there)}` };
  made = { repo: at.repo, password: newPassword(), at: Date.now() };
  return { repo: at.repo, exists: false, password: made.password, file: recovery(made.repo, made.password) };
}
// `last5`: from the copy they saved, for a new backup. `password`: for one that is there already.
export async function finishSetup(o: { to?: string; password?: string; last5?: string }): Promise<string> {
  if (isSetUp()) return "Backup is already set up.";
  if (o.password) {
    const at = await lookAt(o.to ?? "");
    if ("error" in at) return at.error;
    const r = await tryPassword(at.repo, o.password.trim());
    return r.code ? (lookedAt(r) === "locked" ? "That password does not open it." : `Could not open it: ${reason(r)}`) : keep(at.repo, o.password.trim());
  }
  if (!made || Date.now() - made.at > MADE_MS) { made = null; return "That took too long. Start again: you get a new password."; }
  if ((o.last5 ?? "").trim().toLowerCase() !== made.password.slice(-5)) return "That does not match the last 5 characters of the password.";
  const { repo, password } = made, r = await tryPassword(repo, password, ["init"]);
  if (r.code) return `Could not create the backup: ${reason(r)}`;
  made = null;
  return keep(repo, password);
}

// ---- setup, in the user's own terminal

const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const newPassword = () => Array.from({ length: 6 }, () => Array.from({ length: 5 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("")).join("-");

async function setup(): Promise<number> {
  // An agent's shell has no terminal, so the password cannot end up in a chat.
  if (!process.stdin.isTTY || !process.stdout.isTTY) { console.log("Run this yourself in a terminal: it shows a password that must not end up in a chat or a log."); return 1; }
  const askFor = (t: string) => (prompt(t) ?? "").trim();
  if (!Bun.which("restic")) { console.log("restic is not installed. Install it with your package manager, then run this again."); return 1; }
  const c = readConfig();
  if (isSetUp(c) && !/^y/i.test(askFor(`Already set up for ${c.repo}. Set it up again? [y/N]`))) return 0;
  let names: string[] = [];
  try { names = Bun.spawnSync(["rclone", "listremotes"], { stdout: "pipe", stderr: "ignore" }).stdout.toString().split("\n").filter(Boolean); } catch { /* no rclone: a path or another restic address */ }
  const suggest = c.repo || (names[0] ? `rclone:${names[0]}${FOLDER}` : "");
  console.log(`\nWhere should the backup go? A restic address: rclone:<remote>:<folder>, sftp:<user>@<host>:/<folder>, or a folder on another disk.${names.length ? `\nYour rclone remotes: ${names.join(" ")}` : ""}`);
  const typed = askFor(`Destination${suggest ? ` [${suggest}]` : ""}:`) || suggest;
  if (!typed) return 1;
  // A folder is kept as a full path: the daily run starts somewhere else.
  const repo = /^[a-z][a-z0-9]+:/i.test(typed) ? typed : localPath(typed);
  const tmp = `${passwordFile()}.new`;
  const drop = () => rmSync(tmp, { force: true });
  try {
    // With no password at all, "is there a repository" and "wrong password" are told apart by the exit code (10 = none).
    put(tmp, "x\n");
    console.log("Looking at the destination…");
    const there = await restic(repo, ["cat", "config"], { password: tmp });
    const is = lookedAt(there);
    if (is === "locked") {
      put(tmp, askFor("There is already a backup here. Its password:") + "\n");
      const ok = await restic(repo, ["cat", "config"], { password: tmp });
      if (ok.code) { console.log(`That did not open it: ${reason(ok)}`); return 1; }
    } else if (is === "none") {
      const pw = newPassword();
      put(tmp, pw + "\n");
      console.log(`
Your backup password:

    ${pw}

Save it now in a password manager or on paper, NOT only on this computer.
Without it nobody can open the backup: not you, not Google, not kaizen.

To restore on a new computer: install restic and rclone, connect the same storage
(or download the backup folder from its website), then run
    restic -r ${repo} restore latest --target ./restored
and type this password.
`);
      let right = false;
      for (let i = 0; i < 3 && !right; i++) right = askFor("Type the last 5 characters from the copy you saved:").toLowerCase() === pw.slice(-5);
      if (!right) { console.log("That does not match, so nothing was set up. Run it again when you have saved the password."); return 1; }
      const made = await restic(repo, ["init"], { password: tmp });
      if (made.code) { console.log(`Could not create the backup: ${reason(made)}`); return 1; }
    } else { console.log(`Could not reach the destination: ${reason(there)}`); return 1; }
    keepOld(readFileSync(tmp, "utf8"));
    renameSync(tmp, passwordFile());
    chmodSync(passwordFile(), 0o600);
  } finally { drop(); }
  // Another destination has none of this one's history.
  if (repo !== c.repo) rmSync(statusFile(), { force: true });
  writeConfig({ ...c, repo });
  console.log("\nSet up.");
  const why = schedule(true);
  console.log(why || `It runs ${often(readConfig()).says} at ${readConfig().time}, and catches up when this computer was off.`);
  console.log("Make the first backup now with: kaizen backup now");
  return 0;
}

const USAGE = `kaizen backup                      how the backup is doing
kaizen backup setup                choose where it goes and make its password (in your own terminal)
kaizen backup to <folder | rclone:<remote>:kaizen-backup>   another place, with the same password
kaizen backup now                  back up now
kaizen backup test                 restore a few files and compare them
kaizen backup on [day|week|month] [HH:MM] | off   the scheduled backup
kaizen backup list                 the copies there are
kaizen backup restore <path> --to <folder> [--from <copy>]   bring a file or folder back`;

export async function cli(argv: string[]): Promise<number> {
  const [op = "", ...rest] = argv;
  const say = (t: string, code = 0) => { console.log(t); return code; };
  const flag = (n: string) => { const i = rest.indexOf(n); return i >= 0 ? rest.splice(i, 2)[1] : undefined; };
  if (!op || op === "status") {
    const v = view();
    return say([v.health.text, v.repo && `Goes to ${v.repo}, ${v.enabled ? `${often(v).says} at ${v.time}` : "no schedule"}.`, v.running && "A backup is running.", v.lastSuccess && `Last good backup: ${new Date(v.lastSuccess).toLocaleString()}`, v.test && `Last restore test: ${v.test.ok ? "passed" : "failed"}, ${new Date(v.test.at).toLocaleString()}`,
      ...(v.skipped ?? []).map((p) => `Left out, over 1 GB: ${p} (kaizen backup include <folder>)`), !v.setUp && "Start with: kaizen backup setup"].filter(Boolean).join("\n"));
  }
  if (op === "setup") return setup();
  if (op === "to") {
    const why = rest[0] ? await moveTo(rest[0]) : USAGE;
    return say(why || `Backups now go to ${hideLogin(readConfig().repo)}. Make the first one with: kaizen backup now`, why ? 1 : 0);
  }
  if (op === "now") { const r = await backup({ scheduled: rest.includes("--scheduled") }); return say(r.text, r.code); }
  if (op === "test") { const r = await test(); return say(r.text, r.code); }
  if (op === "on" || op === "off") { const every = isEvery(rest[0]) ? rest.shift() as Every : undefined, why = schedule(op === "on", op === "on" ? rest[0] : undefined, op === "on" ? every : undefined); return say(why || (op === "on" ? `Backs up ${often(readConfig()).says} at ${readConfig().time}.` : "The scheduled backup is off."), why ? 1 : 0); }
  if (op === "include") {
    const p = resolve(rest[0] ?? "");
    if (!rest[0] || !existsSync(p)) return say("Name a folder that exists.", 1);
    const c = readConfig();
    writeConfig({ ...c, include: [...new Set([...c.include, p])] });
    return say(`Added to the backup: ${p}`);
  }
  if (op === "list" || op === "restore") {
    const c = readConfig();
    if (!isSetUp(c)) return say("Backup is not set up. In a terminal, run: kaizen backup setup", 1);
    if (op === "list") { const r = await restic(c.repo, ["snapshots", "--tag", TAG, "--compact"]); return say(r.code ? reason(r) : r.out.trimEnd(), r.code ? 1 : 0); }
    const to = flag("--to"), from = flag("--from") ?? "latest", what = rest[0];
    if (!what || !to) return say(USAGE, 1);
    // Never over the live files: the user compares, then copies.
    const target = resolve(to);
    if (existsSync(target) && readdirSync(target).length) return say(`${target} is not empty. Choose an empty folder.`, 1);
    const r = await restic(c.repo, ["restore", from, ...(from === "latest" ? ["--tag", TAG, "--host", hostname()] : []), "--target", target, "--include", resolve(what).replace(/[*?[\\]/g, "\\$&")]);
    if (r.code) return say(`Not restored: ${reason(r)}`, 1);
    return existsSync(join(target, resolve(what))) ? say(`Restored to ${join(target, resolve(what))}`) : say("That path is not in the backup.", 1);
  }
  return say(USAGE, op === "help" ? 0 : 1);
}
