// Backup, against real local restic repositories where restic is installed, and a stub that fails where the point is
// how a failure is told. Every run has a scratch HOME; no test touches the real timer (a stub systemctl is first on PATH).
import { test, expect, afterAll } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { excludes, health, hideLogin, late, newPassword, runner, sources, units, TIME } from "./backup.ts";

const script = join(dirname(import.meta.path), "install.ts");
const real = Bun.which("restic") && process.platform !== "win32";
const roots: string[] = [];
afterAll(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));
const PW = "test-pass-phrase-zz9";

const scratch = (stub = "") => {
  const root = mkdtempSync(join(tmpdir(), "kz-backup-"));
  roots.push(root);
  const home = join(root, "home"), bin = join(root, "bin"), repo = join(root, "repo");
  const put = (p: string, t: string) => { mkdirSync(dirname(join(home, p)), { recursive: true }); writeFileSync(join(home, p), t); };
  mkdirSync(home); mkdirSync(bin);
  const exe = (n: string, t: string) => { writeFileSync(join(bin, n), `#!/bin/sh\n${t}\n`); chmodSync(join(bin, n), 0o755); };
  exe("systemctl", `echo "$@" >> ${root}/systemctl.log`);
  for (const n of ["notify-send", "osascript"]) exe(n, `echo "$@" >> ${root}/notify.log`);
  if (stub) exe("restic", stub);
  put(".config/kaizen-backup/password", PW + "\n");
  put(".kaizen/backup.json", JSON.stringify({ enabled: true, time: "12:30", repo }));
  put(".config/systemd/user/kaizen-backup.timer", "[Timer]\n");
  put(".kaizen/brain/notes/a.md", "a fact");
  put(".claude/projects/p/chat.jsonl", '{"hello":1}\n');
  const env = { PATH: `${bin}${delimiter}${process.env.PATH}`, HOME: home, USERPROFILE: home, TMPDIR: root, RESTIC_CACHE_DIR: join(root, "cache") };
  const run = (cmd: string[], cwd = root) => { const p = Bun.spawnSync(cmd, { cwd, env }); return { code: p.exitCode, out: p.stdout.toString() + p.stderr.toString() }; };
  const kz = (...a: string[]) => run([process.execPath, script, "backup", ...a]);
  const restic = (...a: string[]) => run(["restic", "-r", repo, "-p", join(home, ".config/kaizen-backup/password"), ...a]);
  const later = (...a: string[]) => Bun.spawn(["restic", "-r", repo, "-p", join(home, ".config/kaizen-backup/password"), ...a], { cwd: root, env, stdout: "ignore", stderr: "ignore" }).exited;
  const status = () => JSON.parse(readFileSync(join(home, ".kaizen/backup-status.json"), "utf8"));
  return { root, home, repo, put, kz, restic, later, status, run };
};

test.skipIf(!real)("a backup restores to identical files, and what is rebuilt or private to a login stays out", () => {
  const s = scratch();
  s.restic("init");
  s.put(".kaizen/whatsapp/auth/creds.json", "login");
  const proj = join(s.home, "work", "app");
  s.put("work/app/.kaizen/runs/r1/01-plan.md", "the plan");
  s.put("work/app/.kaizen/wt/r1/big.txt", "worktree");
  s.put("work/app/node_modules/x/i.js", "dep");
  s.put("work/app/src.txt", "only here");
  s.put(".kaizen/projects", proj + "\n");
  const r = s.kz("now", "--scheduled");
  expect(r.out).toContain("Backed up:");
  expect(r.out).toContain("Restore test passed");
  expect(s.status().last.result).toBe("ok");
  const all = s.restic("ls", "latest").out;
  for (const p of ["brain/notes/a.md", "p/chat.jsonl", "01-plan.md", "app/src.txt"]) expect(all).toContain(p);
  for (const p of ["creds.json", "big.txt", "i.js"]) expect(all).not.toContain(p);
  const to = join(s.root, "back");
  expect(s.kz("restore", join(proj, "src.txt"), "--to", to).code).toBe(0);
  expect(readFileSync(join(to, proj, "src.txt"), "utf8")).toBe("only here");
  expect(s.kz("restore", join(proj, "src.txt"), "--to", to).out).toContain("not empty");
  expect(s.kz("restore", join(proj, "never.txt"), "--to", join(s.root, "back2")).code).toBe(1);
  // The sample folder is gone, and the password is nowhere but its own file.
  expect(readdirSync(s.root).filter((f) => f.startsWith("kaizen-restore-"))).toEqual([]);
  for (const f of ["backup.json", "backup-status.json"]) expect(readFileSync(join(s.home, ".kaizen", f), "utf8")).not.toContain(PW);
  expect(r.out).not.toContain(PW);
}, 60_000);

test.skipIf(!real)("old copies expire even after the list of folders changed", async () => {
  const s = scratch();
  s.restic("init");
  const day = (n: number) => new Date(Date.now() - n * 86400_000).toISOString().slice(0, 19).replace("T", " ");
  // Forty days, each with a different path, as a growing project list makes.
  const days = Array.from({ length: 40 }, (_, i) => i + 1);
  for (const i of days) s.put(`d/${i}/f`, String(i));
  while (days.length) await Promise.all(days.splice(0, 8).map((i) => s.later("backup", "--tag", "kaizen", "--time", day(i), join(s.home, "d", String(i)))));
  expect(JSON.parse(s.restic("snapshots", "--json").out).length).toBe(40);
  expect(s.kz("now").code).toBe(0);
  const left = JSON.parse(s.restic("snapshots", "--json").out).length;
  expect(left).toBeLessThanOrEqual(7 + 4 + 12);
  expect(left).toBeGreaterThanOrEqual(8);
}, 90_000);

test.skipIf(!real)("a damaged repository fails the restore test and is never shown as fine", () => {
  const s = scratch();
  s.restic("init");
  expect(s.kz("now").code).toBe(0);
  const data = join(s.repo, "data");
  for (const d of readdirSync(data)) for (const f of readdirSync(join(data, d))) { const p = join(data, d, f); chmodSync(p, 0o600); writeFileSync(p, Buffer.alloc(statSync(p).size, 1)); }
  rmSync(join(s.root, "cache"), { recursive: true, force: true });
  const t = s.kz("test");
  expect(t.code).toBe(1);
  expect(s.status().test.ok).toBe(false);
  expect(s.kz().out).toContain("restore test failed");
}, 60_000);

test.skipIf(process.platform === "win32")("a failed run says why, keeps the last good date, and tells the user on the third", () => {
  const yesterday = new Date(Date.now() - 86400_000).toISOString();
  const s = scratch('echo "Fatal: unable to open config file: token expired" >&2; exit 1');
  s.put(".kaizen/backup-status.json", JSON.stringify({ lastSuccess: yesterday }));
  for (let i = 1; i <= 4; i++) {
    const r = s.kz("now", "--scheduled");
    expect(r.code).toBe(1);
    expect(existsSync(join(s.root, "notify.log"))).toBe(i >= 3);
  }
  expect(readFileSync(join(s.root, "notify.log"), "utf8").trim().split("\n").length).toBe(1);
  expect(s.status().lastSuccess).toBe(yesterday);
  expect(s.kz().out).toContain("The last backup failed: Fatal: unable to open config file: token expired");
});

test.skipIf(process.platform === "win32")("a run that could not read every file is partial, not a success", () => {
  const s = scratch(`case "$*" in *" backup "*) echo '{"message_type":"summary","snapshot_id":"abc","total_files_processed":3,"data_added":10}'; echo "error: open x: permission denied" >&2; exit 3;; esac`);
  const r = s.kz("now");
  expect(r.out).toContain("not everything");
  expect(s.status().last.result).toBe("partial");
  expect(s.status().lastSuccess).toBeUndefined();
  expect(s.kz().out).toContain("missed something");
});

test.skipIf(process.platform === "win32")("the password is never an argument to restic", () => {
  const s = scratch('echo "$@" >> "$HOME/args.log"; env >> "$HOME/args.log"; exit 1');
  s.kz("now");
  const seen = readFileSync(join(s.home, "args.log"), "utf8");
  expect(seen).toContain("RESTIC_PASSWORD_FILE=");
  expect(seen).not.toContain(PW);
});

test("setup refuses to run without a terminal, so an agent never sees the password", () => {
  const s = scratch();
  const r = s.kz("setup");
  expect(r.code).toBe(1);
  expect(r.out).toContain("Run this yourself in a terminal");
});

test("projects no remote holds go in whole; the rest only their .kaizen; a huge one is named", () => {
  const root = mkdtempSync(join(tmpdir(), "kz-src-"));
  roots.push(root);
  const home = join(root, "home"), projects = join(home, "Projects");
  const mk = (n: string, remote: boolean | null) => {
    const d = join(projects, n);
    mkdirSync(join(d, ".kaizen"), { recursive: true });
    if (remote !== null) Bun.spawnSync(["git", "init", "-q", d]);
    if (remote) Bun.spawnSync(["git", "-C", d, "remote", "add", "origin", "https://example.com/x.git"]);
    return d;
  };
  mkdirSync(join(home, ".kaizen"), { recursive: true });
  const pushed = mk("pushed", true), local = mk("local", false), plain = mk("plain", null), huge = mk("huge", null);
  const f = Bun.file(join(huge, "v.bin")).writer(); f.end();
  require("node:fs").truncateSync(join(huge, "v.bin"), 1024 ** 3 + 1);
  const got = sources({ home, known: [pushed, plain, huge, projects, home], projectsDir: projects, include: [] });
  expect(got.paths).toEqual([join(home, ".kaizen"), join(huge, ".kaizen"), local, plain, join(pushed, ".kaizen")].sort());
  expect(got.skipped).toEqual([huge]);
  expect(sources({ home, known: [huge], projectsDir: "", include: [huge] })).toEqual({ paths: [join(home, ".kaizen"), huge].sort(), skipped: [] });
  expect(excludes(home)).toContain("**/.kaizen/wt");
});

test.skipIf(process.platform === "win32")("the timer catches up, retries, and never points at a temporary copy", () => {
  const u = units(["/home/a b/bin/kaizen"], "07:05", "/usr/bin");
  expect(u.timer).toContain("OnCalendar=*-*-* 07:05:00");
  expect(u.timer).toContain("Persistent=true");
  expect(u.service).toContain('ExecStart="/home/a b/bin/kaizen" "backup" "now" "--scheduled"');
  expect(u.service).toContain("Restart=on-failure");
  expect(runner({ launcher: "/none", installed: "/none", self: "/tmp/app/cli/install.ts", bun: "/usr/bin/bun" })).toBeNull();
  expect(runner({ launcher: "/none", installed: "/none", self: "/home/x/kaizen/cli/install.ts", bun: "/usr/bin/bun" })).toEqual(["/usr/bin/bun", "run", "/home/x/kaizen/cli/install.ts"]);
  for (const t of ["24:00", "9:00", "12:60", "12:30\nExecStart=x"]) expect(TIME.test(t)).toBe(false);
});

test("health: only a recent, complete, tested backup is called fine", () => {
  const c = { enabled: true, time: "12:30", repo: "r", include: [] }, now = Date.parse("2026-12-10T12:00:00Z");
  const ok = { last: { at: "2026-12-10T05:30:00Z", result: "ok" as const, note: "" }, lastSuccess: "2026-12-10T05:30:00Z" };
  const level = (s: any, cfg: any = c, setUp = true) => health(cfg, s, now, setUp).level;
  expect(level(ok)).toBe("ok");
  expect(level({ ...ok, lastSuccess: "2026-12-07T05:30:00Z" })).toBe("warn");
  expect(level({ ...ok, last: { ...ok.last, result: "failed", note: "x" } })).toBe("bad");
  expect(level({ ...ok, test: { ok: false, note: "x" } })).toBe("bad");
  expect(level(ok, { ...c, enabled: false })).toBe("warn");
  expect(level({})).toBe("warn");
  expect(level({}, c, false)).toBe("off");
});

const ago = (days: number) => new Date(Date.now() - days * 86400_000).toISOString();
const notices = (s: { root: string }) => { try { return readFileSync(join(s.root, "notify.log"), "utf8").trim().split("\n"); } catch { return []; } };

test.skipIf(process.platform === "win32")("no good backup for days is told once a day, however many manual runs failed before", () => {
  const s = scratch("echo 'Fatal: no' >&2; exit 1");
  s.put(".kaizen/backup-status.json", JSON.stringify({ lastSuccess: ago(4), failures: 9 }));
  s.kz("now"); s.kz("now");
  expect(notices(s)).toEqual([]);
  s.kz("now", "--scheduled"); s.kz("now", "--scheduled");
  expect(notices(s).length).toBe(1);
  expect(notices(s)[0]).toContain("No good backup for 4 days");
  s.put(".kaizen/backup-status.json", JSON.stringify({ ...s.status(), warned: "2026-01-01" }));
  s.kz("now", "--scheduled");
  expect(notices(s).length).toBe(2);
});

test("late counts from the last good backup, or from when the schedule was turned on", () => {
  const c = { enabled: true, time: "12:30", repo: "r", include: [] };
  expect(late(c, { lastSuccess: ago(1) })).toBe(0);
  expect(late(c, { lastSuccess: ago(5) })).toBe(5);
  expect(late(c, { since: ago(4) })).toBe(4);
  expect(late({ ...c, enabled: false }, { lastSuccess: ago(5) })).toBe(0);
});

test.skipIf(process.platform !== "linux")("a lock whose number now belongs to another program does not block a backup", () => {
  const s = scratch("echo 'Fatal: reached restic' >&2; exit 1");
  const lock = readFileSync(join(dirname(import.meta.path), "backup.ts"), "utf8").match(/lockFile = \(\) => join\(stateDir\(\), "([^"]+)"/)![1];
  s.put(`.kaizen/${lock}`, JSON.stringify({ pid: process.pid, since: new Date().toISOString(), start: "another-boot:1" }));
  expect(s.kz("now", "--scheduled").out).toContain("reached restic");
});

test("a missing timer is a warning, but never hides a failure", () => {
  const c = { enabled: true, time: "12:30", repo: "r", include: [] }, good = { last: { at: ago(0), result: "ok" as const, note: "" }, lastSuccess: ago(0) };
  expect(health(c, good, Date.now(), true, false)).toMatchObject({ level: "warn", text: expect.stringContaining("timer is not running") });
  expect(health(c, { ...good, last: { ...good.last, result: "failed", note: "x" } }, Date.now(), true, false).level).toBe("bad");
});

test("a login inside a destination is not shown", () => {
  expect(hideLogin("rest:https://me:hunter2222@host/r")).toBe("rest:https://me:…@host/r");
  expect(hideLogin("rclone:drive:folder")).toBe("rclone:drive:folder");
});

test("a new password is long, random and easy to copy by hand", () => {
  const a = newPassword();
  expect(a).toMatch(/^([a-hjkmnp-z2-9]{5}-){5}[a-hjkmnp-z2-9]{5}$/);
  expect(newPassword()).not.toBe(a);
});

test.skipIf(!real)("another place is taken with the same password; a bad one changes nothing", () => {
  const s = scratch(), disk = join(s.root, "disk"), config = () => JSON.parse(readFileSync(join(s.home, ".kaizen/backup.json"), "utf8"));
  s.restic("init"); expect(s.kz("now").code).toBe(0);
  mkdirSync(disk); symlinkSync(join(s.home, ".kaizen"), join(s.root, "link"));
  for (const bad of [join(s.root, "link"), join(s.root, "none"), join(s.home, ".kaizen", "brain"), "rclone::sftp,ssh=touch x:y", "sftp:me@box:/x", "disk"]) {
    expect([bad, s.kz("to", bad).code]).toEqual([bad, 1]);
    expect(config().repo).toBe(s.repo);
  }
  const r = s.kz("to", disk);
  expect(r.out).toContain(join(disk, "kaizen-backup")); expect(r.out).not.toContain(PW);
  expect(config()).toMatchObject({ repo: join(disk, "kaizen-backup"), enabled: true, time: "12:30" });
  expect(s.status().lastSuccess).toBeUndefined();
  expect(s.kz("now").code).toBe(0); expect(s.kz("test").code).toBe(0);
  // Back again: the old copies are still there.
  expect(s.kz("to", s.repo).code).toBe(0);
  expect(s.kz("list").out).toContain("1 snapshots");
  // Someone else's backup is not touched.
  const other = join(s.root, "other"); mkdirSync(other);
  writeFileSync(join(s.root, "pw2"), "different-one\n");
  s.run(["restic", "-r", join(other, "kaizen-backup"), "-p", join(s.root, "pw2"), "init"]);
  expect(s.kz("to", other).out).toContain("another password");
  expect(config().repo).toBe(s.repo);
}, 120_000);

test.skipIf(process.platform !== "linux")("every day, week or month: the timer and the warning follow", () => {
  const s = scratch("exit 0"), timer = () => readFileSync(join(s.home, ".config/systemd/user/kaizen-backup.timer"), "utf8");
  for (const [every, on] of [["week", "Mon *-*-* 06:30:00"], ["month", "*-*-01 06:30:00"], ["day", "*-*-* 06:30:00"]]) {
    const r = s.kz("on", every!, "06:30");
    expect([every, r.code, r.out]).toEqual([every, 0, expect.any(String)]);
    expect(timer()).toContain(`OnCalendar=${on}\n`);
  }
  s.kz("on", "week"); s.kz("on", "07:00");
  expect(timer()).toContain("Mon *-*-* 07:00:00");
  expect(s.kz("on", "year").code).toBe(1);
  const c = { enabled: true, time: "12:30", repo: "r", include: [] };
  expect(late({ ...c, every: "week" }, { lastSuccess: ago(8) })).toBe(0); expect(late({ ...c, every: "week" }, { lastSuccess: ago(9) })).toBe(9);
  expect(late({ ...c, every: "month" }, { lastSuccess: ago(32) })).toBe(0); expect(late({ ...c, every: "month" }, { lastSuccess: ago(34) })).toBe(34);
});

test.skipIf(process.platform === "win32")("a restic from before exit codes 10 and 12 still finds an empty place and a foreign one", () => {
  const s = scratch(`case "$*" in *cat*) case "$2" in */locked/*) echo "Fatal: wrong password or no key found" >&2; exit 1;; */far/*) echo "Fatal: dial tcp: timeout" >&2; exit 1;; *) echo "Fatal: repository does not exist: unable to open config file" >&2; exit 1;; esac;; esac; exit 0`);
  for (const n of ["empty", "locked", "far"]) mkdirSync(join(s.root, n));
  expect(s.kz("to", join(s.root, "locked")).out).toContain("another password");
  expect(s.kz("to", join(s.root, "far")).out).toContain("Could not reach it");
  expect(s.kz("to", join(s.root, "empty")).code).toBe(0);
});

test.skipIf(!real)("setup from the page: a password proven saved, a recovery file that opens the backup, and one that is there already", () => {
  const s = scratch(), config = join(s.home, ".kaizen/backup.json"), pw = join(s.home, ".config/kaizen-backup/password"), disk = join(s.root, "disk");
  const fresh = () => { rmSync(config, { force: true }); rmSync(pw, { force: true }); };
  fresh(); mkdirSync(disk);
  mkdirSync(dirname(pw), { recursive: true }); writeFileSync(pw, "opens-an-older-one\n");
  const js = (code: string) => { const r = s.run([process.execPath, "-e", `const b = await import(${JSON.stringify(join(dirname(import.meta.path), "backup.ts"))}); ${code}`]); return JSON.parse(r.out.trim().split("\n").at(-1)!); };
  const one = js(`const a = await b.beginSetup(${JSON.stringify(disk)}); const early = b.isSetUp(); const wrong = await b.finishSetup({ last5: "zzzzz" }); const still = b.isSetUp(); const done = await b.finishSetup({ last5: a.password.slice(-5).toUpperCase() }); console.log(JSON.stringify({ a, early, wrong, still, done, again: await b.beginSetup(${JSON.stringify(disk)}), file: b.savedRecovery(), view: b.view() }))`);
  expect(one).toMatchObject({ early: false, still: false, done: "", again: { error: expect.any(String) } });
  expect(one.wrong).toContain("does not match");
  expect(one.file).toMatchObject({ password: one.a.password, repository: join(disk, "kaizen-backup") });
  expect(JSON.stringify(one.view)).not.toContain(one.a.password);
  expect(statSync(pw).mode & 0o777).toBe(0o600);
  // Nothing left over, and a password that was there before is kept aside.
  const beside = readdirSync(dirname(pw)).sort(); expect(beside.length).toBe(2); expect(beside[1]).toStartWith("password.old-");
  expect(readFileSync(join(dirname(pw), beside[1]!), "utf8")).toBe("opens-an-older-one\n");
  // The file alone opens it.
  writeFileSync(join(s.root, "from-file"), one.file.password + "\n");
  expect(s.run(["restic", "-r", one.file.repository, "-p", join(s.root, "from-file"), "snapshots"]).code).toBe(0);
  // A new computer: the backup is there, its password is asked.
  fresh();
  const two = js(`const to = ${JSON.stringify(disk)}; const a = await b.beginSetup(to); const wrong = await b.finishSetup({ to, password: "nope" }); const still = b.isSetUp(); console.log(JSON.stringify({ a, wrong, still, done: await b.finishSetup({ to, password: ${JSON.stringify(one.a.password)} }), set: b.isSetUp() }))`);
  expect(two).toMatchObject({ a: { exists: true }, wrong: "That password does not open it.", still: false, done: "", set: true });
  expect(two.a.password).toBeUndefined();
}, 60_000);
