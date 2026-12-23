// Two computers, each a scratch HOME, and one bare repository between them.
import { test, expect, afterAll } from "bun:test";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { visibility } from "./brain-sync.ts";

const script = join(dirname(import.meta.path), "install.ts");
const roots: string[] = [];
afterAll(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));
const world = () => {
  const root = mkdtempSync(join(process.env.KZ_SYNC_DIR || tmpdir(), "kz-sync-"));
  roots.push(root);
  const remote = join(root, "remote.git");
  Bun.spawnSync(["git", "init", "-q", "--bare", "-b", "main", remote]);
  const pc = (name: string) => {
    const home = join(root, name), notes = join(home, ".kaizen", "brain", "notes");
    mkdirSync(home);
    const kz = (...a: string[]) => { const p = Bun.spawnSync([process.execPath, script, "brain", ...a], { cwd: home, env: { PATH: process.env.PATH ?? "", HOME: home, USERPROFILE: home, TMPDIR: root } }); return { code: p.exitCode, out: p.stdout.toString() + p.stderr.toString() }; };
    // Straight to the file, as Notes and Obsidian do, so no background sync races the test's own.
    const write = (n: string, t: string) => { mkdirSync(notes, { recursive: true }); writeFileSync(join(notes, n + ".md"), t); };
    const read = (n: string) => { try { return readFileSync(join(notes, n + ".md"), "utf8"); } catch { return ""; } };
    return { home, kz, write, read, notes, rm: (n: string) => rmSync(join(notes, n + ".md")) };
  };
  return { remote, a: pc("a"), b: pc("b"), log: () => Bun.spawnSync(["git", "-C", remote, "log", "-p", "main"]).stdout.toString() };
};
// A git that does something first when it is called with a given word: an edit in the middle of a sync, or a kill.
const during = (x: { home: string }, word: string, sh: string) => {
  const bin = join(x.home, "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "git"), `#!/bin/sh\ncase " $* " in *" ${word} "*) if [ ! -e "${bin}/done" ]; then touch "${bin}/done"; ${sh}\nfi;; esac\nexec ${Bun.which("git")} "$@"\n`, { mode: 0o755 });
  const p = Bun.spawnSync([process.execPath, script, "brain", "sync"], { cwd: x.home, env: { PATH: `${bin}:${process.env.PATH}`, HOME: x.home, TMPDIR: x.home } });
  const hit = existsSync(join(bin, "done"));
  rmSync(bin, { recursive: true });
  rmSync(join(x.home, ".kaizen", "brain", ".sync-lock"), { recursive: true, force: true });
  return { hit, out: p.stdout.toString() + p.stderr.toString() };
};
const note = (name: string, body: string) => `---\nname: ${name}\ndescription: About ${name}\ntype: server\nupdated: 2026-12-01\nsource: user\n---\n\n${body}\n`;

test("a second computer gets the brain, and changes and removals travel both ways", () => {
  const { remote, a, b } = world();
  a.write("host", note("host", "Small box.")); a.write("now", "Stopped at A.\n");
  expect(a.kz("sync").out).toContain("only on this computer");
  expect(a.kz("sync", remote).code).toBe(0);
  expect(b.kz("sync", remote).code).toBe(0);
  expect(b.read("host")).toContain("Small box.");
  expect(b.read("now")).toContain("Stopped at A.");
  b.write("host", note("host", "Big box.")); b.write("extra", note("extra", "From B."));
  b.kz("sync"); a.kz("sync");
  expect(a.read("host")).toContain("Big box.");
  a.rm("extra"); a.kz("sync"); b.kz("sync");
  expect(b.read("extra")).toBe("");
}, 60_000);

test("two computers that both had notes keep them all", () => {
  const { remote, a, b } = world();
  a.write("one", note("one", "A.")); b.write("two", note("two", "B."));
  a.kz("sync", remote); b.kz("sync", remote); a.kz("sync");
  for (const x of [a, b]) { expect(x.read("one")).toContain("A."); expect(x.read("two")).toContain("B."); }
}, 60_000);

test("a note changed on both keeps both versions, whole, and says so", () => {
  const { remote, a, b } = world();
  a.write("host", note("host", "Start.")); a.write("now", "Start.\n");
  a.kz("sync", remote); b.kz("sync", remote);
  a.write("host", note("host", "A says one.")); a.write("now", "Now A.\n");
  b.write("host", note("host", "B says two.")); b.write("now", "Now B.\n");
  a.kz("sync");
  expect(b.kz("sync").out).toContain("both versions kept");
  expect(b.read("host")).toContain("B says two.");
  expect(b.read("host-conflict")).toContain("A says one.");
  expect(b.read("host-conflict")).toContain("name: host-conflict");
  expect(b.read("now")).toBe("Now B.\n");
  expect(b.read("now-conflict")).toBe("Now A.\n");
  for (const n of ["host", "host-conflict", "now", "now-conflict"]) expect(b.read(n)).not.toContain("<<<<");
  a.kz("sync");
  expect(a.read("host-conflict")).toContain("A says one.");
  expect(a.kz().out).toContain("Ask the user which is right");
}, 60_000);

test("a note removed on one computer and changed on the other is kept", () => {
  const { remote, a, b } = world();
  a.write("host", note("host", "Start.")); a.kz("sync", remote); b.kz("sync", remote);
  a.rm("host"); b.write("host", note("host", "Changed."));
  a.kz("sync"); expect(b.kz("sync").code).toBe(0); a.kz("sync");
  expect(a.read("host")).toContain("Changed.");
  expect(b.read("host")).toContain("Changed.");
}, 60_000);

test("a credential typed into a note never leaves the computer", () => {
  const { remote, a, log } = world();
  a.write("ok", note("ok", "Fine.")); a.kz("sync", remote);
  a.write("bad", note("bad", "password: hunter2222"));
  const r = a.kz("sync");
  expect(r.code).toBe(1);
  expect(r.out).toContain("bad.md");
  expect(r.out + log()).not.toContain("hunter2222");
  expect(a.kz().out).toContain("Tell the user: notes/bad.md");
}, 60_000);

test("with the remote gone, the brain still loads and says it is not in sync", () => {
  const { remote, a } = world();
  a.write("host", note("host", "Here.")); a.kz("sync", remote);
  rmSync(remote, { recursive: true });
  writeFileSync(join(a.home, ".kaizen", "brain", ".sync.json"), "{}");
  const out = a.kz().out;
  expect(out).toContain("host (server");
  expect(out).toContain("Not synced with the other computers");
  expect(existsSync(join(a.home, ".kaizen", "brain", ".sync-lock"))).toBe(false);
}, 60_000);

test("an address that does not answer is not kept", () => {
  const { remote, a } = world();
  a.write("ok", "x");
  expect(a.kz("sync", join(a.home, "nowhere.git")).code).toBe(1);
  expect(a.kz("sync").out).toContain("only on this computer");
  expect(a.kz("sync", remote).code).toBe(0);
  expect(a.kz("sync", join(a.home, "nowhere.git")).code).toBe(1);
  expect(a.kz("sync").out).toContain("The brain is in sync.");
}, 60_000);

test("an address with a password in it is refused", () => {
  const { a } = world();
  const r = a.kz("sync", "https://me:tok3nvalue@github.com/x/y.git");
  expect(r.code).toBe(1);
  expect(r.out).not.toContain("tok3nvalue");
});


test("a picture changed on both computers keeps both, byte for byte", () => {
  const { remote, a, b } = world();
  const png = (n: number) => Buffer.from([0x89, 0x50, 0xff, 0xfe, 0x00, n]);
  const put = (x: typeof a, n: number) => { mkdirSync(join(x.notes, "attachments"), { recursive: true }); writeFileSync(join(x.notes, "attachments", "p.png"), png(n)); };
  put(a, 1); a.kz("sync", remote); b.kz("sync", remote);
  put(a, 2); put(b, 3); a.kz("sync"); expect(b.kz("sync").out).toContain("p-conflict");
  expect(readFileSync(join(b.notes, "attachments", "p.png")).equals(png(3))).toBe(true);
  expect(readFileSync(join(b.notes, "attachments", "p-conflict.png")).equals(png(2))).toBe(true);
}, 60_000);

test.skipIf(process.platform === "win32")("without gh, only a repository a stranger cannot see counts as private", async () => {
  const { a } = world(), was = process.env.PATH;
  writeFileSync(join(a.home, "gh"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  process.env.PATH = `${a.home}:${was}`;
  try {
    const u = "git@github.com:me/x.git";
    expect(await visibility(u, async () => 200)).toBe("public");
    expect(await visibility(u, async () => 404)).toBe("private");
    expect(await visibility(u, async () => 403)).toBe("unknown");
    expect(await visibility(u, async () => { throw new Error("offline"); })).toBe("unknown");
    expect(await visibility("ssh://git@box/brain.git", async () => 200)).toBe("other");
  } finally { process.env.PATH = was; }
});

test("a token alone in an address is refused and not repeated", () => {
  const r = world().a.kz("sync", "https://tok3nvalue@github.com/x/y.git");
  expect(r.code).toBe(1);
  expect(r.out).not.toContain("tok3nvalue");
});

test("a held note stays here, the rest syncs, and another computer's change to it is kept", () => {
  const { remote, a, b, log } = world();
  a.write("host", note("host", "Start.")); a.write("gone", note("gone", "Start.")); a.kz("sync", remote); b.kz("sync", remote);
  a.write("host", note("host", "password: hunter2222")); a.write("fresh", note("fresh", "password: hunter2222")); a.write("ok", note("ok", "Fine."));
  b.write("host", note("host", "B says two.")); b.write("fresh", note("fresh", "B's own.")); b.kz("sync");
  expect(a.kz("sync").out).toContain("The rest is in sync");
  expect(a.read("host")).toContain("hunter2222");
  expect(a.read("fresh")).toContain("hunter2222");
  expect(a.read("host-conflict")).toContain("B says two.");
  expect(a.read("fresh-conflict")).toContain("B's own.");
  b.kz("sync");
  expect(b.read("ok")).toContain("Fine.");
  expect(b.read("host")).toContain("B says two.");
  a.write("host", note("host", "Taken out.")); a.write("fresh", note("fresh", "Taken out."));
  expect(a.kz("sync").code).toBe(0); b.kz("sync");
  expect(b.read("host")).toContain("Taken out.");
  expect(b.read("host-conflict")).toContain("B says two.");
  expect(log()).not.toContain("hunter2222");
}, 60_000);

test("a first sync where every note is held sends none of them", () => {
  const { remote, a, log } = world();
  a.write("bad", note("bad", "password: hunter2222"));
  a.kz("sync", remote);
  expect(a.read("bad")).toContain("hunter2222");
  expect(log()).not.toContain("hunter2222");
}, 60_000);


test.skipIf(process.platform === "win32")("an ssh name that leads to GitHub is checked like GitHub", async () => {
  const { a } = world(), was = process.env.PATH;
  writeFileSync(join(a.home, "gh"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  process.env.PATH = `${a.home}:${was}`;
  try {
  const to = (h: string) => (h === "github.com-work" || h === "gh" ? "github.com" : h);
  const u = "definitely-not-a-user-zz9/x";
  expect(await visibility(`git@github.com-work:${u}.git`, async () => 404, to)).toBe("private");
  expect(await visibility(`gh:${u}`, async () => 200, to)).toBe("public");
  expect(await visibility(`ssh://git@ssh.github.com:443/${u}.git`, async () => 200, to)).toBe("public");
  expect(await visibility(`https://github.com/${u}`, async () => 200, to)).toBe("public");
  for (const l of ["/srv/brain.git", "file:///srv/brain.git", "me@box:brain.git"]) expect(await visibility(l, async () => 200, to)).toBe("other");
  } finally { process.env.PATH = was; }
});

const posix = process.platform !== "win32";
test.skipIf(!posix)("a credential typed while a sync runs, conflict or not, never leaves the computer", () => {
  for (const word of ["fetch", "hash-object", "merge-base", "commit-tree", "push", "update-ref"]) {
    const { remote, a, b, log } = world();
    a.write("host", note("host", "Start.")); a.write("held", note("held", "Start.")); a.kz("sync", remote); b.kz("sync", remote);
    b.write("host", note("host", "B.")); b.kz("sync");
    a.write("host", note("host", "A.")); a.write("held", note("held", "password: hunter2222"));
    const r = during(a, word, `echo "password: hunter3333" > "${a.notes}/late.md"; echo "token: hunter4444" >> "${a.notes}/held.md"`);
    expect([word, r.hit]).toEqual([word, true]);
    a.kz("sync"); b.kz("sync");
    expect(log()).not.toMatch(/hunter[234]{4}/);
    expect(a.read("late")).toContain("hunter3333");
    expect(a.read("held")).toContain("hunter4444");
    expect(b.read("host-conflict") + b.read("host")).toContain("A.");
  }
}, 120_000);

test.skipIf(!posix)("a sync killed at any step loses nothing and undoes nobody's work", () => {
  for (const word of ["fetch", "hash-object", "write-tree", "merge-base", "push", "cat-file", "update-ref", "read-tree"]) {
    const { remote, a, b } = world();
    for (const n of ["host", "held", "theirs", "gone"]) a.write(n, note(n, "Start."));
    a.kz("sync", remote); b.kz("sync", remote);
    b.write("host", note("host", "B says two.")); b.write("held", note("held", "B's edit.")); b.write("theirs", note("theirs", "B only.")); b.write("new", note("new", "B new.")); b.rm("gone"); b.kz("sync");
    a.write("host", note("host", "A says one.")); a.write("held", note("held", "password: hunter2222"));
    const r = during(a, word, "kill -9 $PPID; exit 1");
    expect([word, r.hit]).toEqual([word, true]);
    a.kz("sync"); b.kz("sync"); a.kz("sync");
    expect([word, a.read("host").includes("A says one."), a.read("host-conflict").includes("B says two.")]).toEqual([word, true, true]);
    expect(a.read("held")).toContain("hunter2222");
    expect(a.read("held-conflict")).toContain("B's edit.");
    for (const x of [a, b]) { expect(x.read("theirs")).toContain("B only."); expect(x.read("new")).toContain("B new."); expect(x.read("gone")).toBe(""); }
    expect(b.read("held")).toContain("B's edit.");
  }
}, 120_000);

test.skipIf(!posix)("a note edited or removed here while another's change arrives keeps both", () => {
  const { remote, a, b } = world();
  a.write("one", note("one", "Start.")); a.write("two", note("two", "Start.")); a.kz("sync", remote); b.kz("sync", remote);
  b.write("one", note("one", "B.")); b.write("two", note("two", "B.")); b.kz("sync");
  during(a, "merge-base", `echo mine > "${a.notes}/one.md"; rm "${a.notes}/two.md"`);
  expect(a.read("one")).toBe("mine\n");
  expect(a.read("one-conflict")).toContain("B.");
  expect(a.read("two")).toContain("B.");
}, 60_000);

test("different lines changed in one note are both kept, with no copy", () => {
  const { remote, a, b } = world(), t = (x: string, y: string) => note("host", `${x}\n\n1\n2\n3\n4\n\n${y}`);
  a.write("host", t("top", "end")); a.kz("sync", remote); b.kz("sync", remote);
  a.write("host", t("top A", "end")); b.write("host", t("top", "end B")); a.kz("sync"); b.kz("sync"); a.kz("sync");
  for (const x of [a, b]) { expect(x.read("host")).toContain("top A"); expect(x.read("host")).toContain("end B"); expect(x.read("host-conflict")).toBe(""); }
}, 60_000);

test("a line flagged here but written elsewhere is taken as it is, and undoes nothing there", () => {
  const { remote, a, b } = world();
  a.write("host", note("host", "Start.")); a.kz("sync", remote);
  const g = (...x: string[]) => Bun.spawnSync(["git", "-C", b.home, "-c", "user.name=t", "-c", "user.email=t@t", ...x]);
  g("clone", "-q", remote, "c"); writeFileSync(join(b.home, "c", "notes", "host.md"), note("host", "password: from-elsewhere1"));
  g("-C", "c", "commit", "-qam", "x"); g("-C", "c", "push", "-q");
  a.kz("sync"); a.write("ok", note("ok", "Fine.")); a.kz("sync"); b.kz("sync", remote);
  expect(b.read("host")).toContain("from-elsewhere1");
  expect(b.read("ok")).toContain("Fine.");
}, 60_000);

test.skipIf(!posix)("a linked note syncs its text and stays a link; nothing is written through a linked folder", () => {
  const { remote, a, b } = world(), out = join(a.home, "elsewhere");
  mkdirSync(out); mkdirSync(a.notes, { recursive: true });
  writeFileSync(join(out, "f.md"), note("linked", "From afar.")); symlinkSync(join(out, "f.md"), join(a.notes, "linked.md")); symlinkSync(out, join(a.notes, "box"));
  a.kz("sync", remote); b.kz("sync", remote);
  expect(b.read("linked")).toContain("From afar.");
  b.write("linked", note("linked", "B's text.")); b.kz("sync"); a.kz("sync");
  expect(readFileSync(join(out, "f.md"), "utf8")).toContain("B's text.");
  writeFileSync(join(out, "f.md"), note("linked", "password: hunter2222")); a.kz("sync");
  expect(lstatSync(join(a.notes, "linked.md")).isSymbolicLink()).toBe(true);
  mkdirSync(join(b.notes, "box")); writeFileSync(join(b.notes, "box", "x.md"), "in"); b.kz("sync");
  expect(a.kz("sync").out).toContain("linked folder");
  expect(existsSync(join(out, "x.md"))).toBe(false);
}, 60_000);

test("odd file names travel, a flagged one ending in .was too", () => {
  const { remote, a, b } = world();
  a.write("ok", "x"); a.kz("sync", remote);
  for (const n of ["Two words", "-dash", "ümlaut", "a[1]"]) a.write(n, `text of ${n}`);
  writeFileSync(join(a.notes, "x.was"), "password: hunter2222");
  a.kz("sync"); b.kz("sync", remote);
  for (const n of ["Two words", "-dash", "ümlaut", "a[1]"]) expect(b.read(n)).toBe(`text of ${n}`);
  expect(readFileSync(join(a.notes, "x.was"), "utf8")).toContain("hunter2222");
}, 60_000);

// On macOS and Windows these run on a disk where capitals do not count; KZ_SYNC_DIR points them at one on Linux.
test("a note or folder renamed by capitals alone is renamed everywhere, not removed", () => {
  const { remote, a, b } = world();
  a.write("Server", "box one"); a.write("keep", "x"); mkdirSync(join(a.notes, "Work")); writeFileSync(join(a.notes, "Work", "a.md"), "in work");
  a.kz("sync", remote); b.kz("sync", remote);
  // In two steps: on some disks a rename to the same name but for capitals does nothing.
  for (const [from, to] of [["Server.md", "server.md"], ["Work", "work"]]) { renameSync(join(b.notes, from), join(b.notes, "tmp")); renameSync(join(b.notes, "tmp"), join(b.notes, to)); }
  expect(readdirSync(b.notes).sort()).toEqual(["keep.md", "server.md", "work"]);
  for (const x of [b, a, b, a]) x.kz("sync");
  for (const x of [a, b]) {
    expect(readdirSync(x.notes).sort()).toEqual(["keep.md", "server.md", "work"]);
    expect(x.read("server")).toBe("box one");
    expect(readFileSync(join(x.notes, "work", "a.md"), "utf8")).toBe("in work");
  }
}, 60_000);

test("two notes that differ only in capitals both stay in the repository", () => {
  const { remote, a, b } = world();
  a.write("ok", "x"); a.kz("sync", remote);
  const c = join(b.home, "c"), g = (input: string | undefined, ...x: string[]) => Bun.spawnSync(["git", "-C", c, "-c", "user.name=t", "-c", "user.email=t@t", ...x], { stdin: input === undefined ? "ignore" : Buffer.from(input) }).stdout.toString().trim();
  Bun.spawnSync(["git", "clone", "-q", remote, c]);
  g(["Two", "two"].map((n) => `100644 ${g(n, "hash-object", "-w", "--stdin")}\tnotes/${n}.md\n`).join(""), "update-index", "--index-info");
  g(undefined, "commit", "-qm", "x"); g(undefined, "push", "-q");
  a.kz("sync"); a.write("ok", "y"); a.kz("sync"); a.kz("sync");
  const names = Bun.spawnSync(["git", "-C", remote, "ls-tree", "-r", "--name-only", "main"]).stdout.toString();
  expect(names).toContain("notes/Two.md"); expect(names).toContain("notes/two.md");
}, 60_000);

test("a note that cannot be read here is not removed elsewhere, and an emptied folder is filled again", () => {
  const { remote, a, b } = world();
  for (const n of ["one", "two"]) a.write(n, n);
  a.kz("sync", remote); b.kz("sync", remote);
  if (posix) {
    a.rm("one"); symlinkSync(join(a.home, "not-mounted", "one.md"), join(a.notes, "one.md"));
    expect(a.kz("sync").out).toContain("cannot be read here"); b.kz("sync");
    expect(b.read("one")).toBe("one");
    b.write("one", "newer"); b.kz("sync"); a.kz("sync"); a.kz("sync"); b.kz("sync");
    expect(b.read("one")).toBe("newer");
    expect(lstatSync(join(a.notes, "one.md")).isSymbolicLink()).toBe(true);
  }
  rmSync(a.notes, { recursive: true });
  expect(a.kz("sync").out).toContain("were brought back"); b.kz("sync");
  expect(a.read("two")).toBe("two"); expect(b.read("two")).toBe("two");
}, 60_000);

test("run from another repository's hook, it still uses only its own", () => {
  const { remote, a } = world(), other = join(a.home, "other");
  a.write("ok", "mine"); a.kz("sync", remote); a.write("ok", "mine two");
  Bun.spawnSync(["git", "init", "-q", other]);
  const p = Bun.spawnSync([process.execPath, script, "brain", "sync"], { cwd: other, env: { PATH: process.env.PATH ?? "", HOME: a.home, USERPROFILE: a.home, GIT_DIR: join(other, ".git"), GIT_WORK_TREE: other, GIT_INDEX_FILE: join(other, ".git", "index") } });
  expect(p.exitCode).toBe(0);
  expect(Bun.spawnSync(["git", "-C", other, "count-objects"]).stdout.toString()).toStartWith("0 objects");
  expect(Bun.spawnSync(["git", "-C", remote, "show", "main:notes/ok.md"]).stdout.toString()).toBe("mine two");
}, 60_000);

test("a file and a folder of one name both survive and the sync goes on", () => {
  const { remote, a, b } = world();
  a.write("ok", "x"); a.kz("sync", remote); b.kz("sync", remote);
  writeFileSync(join(a.notes, "box"), "a file"); a.kz("sync");
  mkdirSync(join(b.notes, "box")); writeFileSync(join(b.notes, "box", "in.md"), "in a folder");
  for (const x of [b, a, b, a]) expect(x.kz("sync").out).not.toContain("Not synced");
  for (const x of [a, b]) { expect(readFileSync(join(x.notes, "box", "in.md"), "utf8")).toBe("in a folder"); expect(readFileSync(join(x.notes, "box-conflict"), "utf8")).toBe("a file"); }
}, 60_000);

test("a repository made with its own .gitignore brings no conflict", () => {
  const { remote, a, b } = world(), c = join(b.home, "c"), g = (...x: string[]) => Bun.spawnSync(["git", "-C", c, "-c", "user.name=t", "-c", "user.email=t@t", ...x]);
  Bun.spawnSync(["git", "clone", "-q", remote, c]);
  writeFileSync(join(c, ".gitignore"), "node_modules\n"); g("checkout", "-qb", "main"); g("add", "-A"); g("commit", "-qm", "x"); g("push", "-q", "origin", "main");
  a.write("ok", "x");
  expect(a.kz("sync", remote).out).not.toContain("conflict");
  expect(Bun.spawnSync(["git", "-C", remote, "show", "main:notes/ok.md"]).stdout.toString()).toBe("x");
}, 60_000);

// A folder nothing can be written in. Root ignores the permission, so there these do not run.
const lock = (dir: string, on: boolean) => { if (posix) chmodSync(dir, on ? 0o500 : 0o700); else Bun.spawnSync(on ? ["icacls", dir, "/deny", "*S-1-1-0:(WD,AD)"] : ["icacls", dir, "/remove:d", "*S-1-1-0"]); };
const boxed = (x: { notes: string }, n = "in") => { const f = join(x.notes, "box", n + ".md"); return { put: (t: string) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, t); }, get: () => { try { return readFileSync(f, "utf8"); } catch { return ""; } }, rm: () => rmSync(f) }; };
const root = process.getuid?.() === 0;

test.skipIf(root)("a note that cannot be written here never sends its old text back", () => {
  const { remote, a, b } = world(), t = (x: string, y: string) => `${x}\n\n1\n2\n3\n4\n\n${y}\n`;
  a.write("ok", "x"); for (const n of ["in", "edited", "clash"]) boxed(a, n).put(t("top", "end"));
  a.kz("sync", remote); b.kz("sync", remote);
  for (const n of ["in", "edited", "clash"]) boxed(b, n).put(t("top", "end B"));
  b.kz("sync");
  lock(join(a.notes, "box"), true);
  try {
    expect(a.kz("sync").out).toContain("cannot be written here");
    expect(boxed(a).get()).toBe(t("top", "end"));
    for (const x of [a, b, a]) x.kz("sync");
    for (const n of ["in", "edited", "clash"]) expect(boxed(b, n).get()).toBe(t("top", "end B"));
    // Edits made here on the old text are joined with what never arrived.
    boxed(a, "edited").put(t("top A", "end")); boxed(a, "clash").put(t("top", "end A"));
    for (const x of [a, b, a]) x.kz("sync");
    expect(boxed(b, "edited").get()).toBe(t("top A", "end B"));
    expect(boxed(b, "clash").get()).toBe(t("top", "end A")); expect(boxed(b, "clash-conflict").get()).toBe(t("top", "end B"));
  } finally { lock(join(a.notes, "box"), false); }
  a.kz("sync"); b.kz("sync");
  for (const x of [a, b]) {
    expect(boxed(x).get()).toBe(t("top", "end B")); expect(boxed(x, "edited").get()).toBe(t("top A", "end B"));
    expect(boxed(x, "clash").get()).toBe(t("top", "end A")); expect(boxed(x, "clash-conflict").get()).toBe(t("top", "end B"));
    expect(readdirSync(join(x.notes, "box")).length).toBe(4);
  }
  expect(a.kz("sync").out).toContain("The brain is in sync.");
}, 120_000);

test.skipIf(!posix)("a sync stopped half way through writing keeps another computer's next change", () => {
  const { remote, a, b } = world(), names = ["n1", "n2", "n3", "n4"];
  for (const n of names) a.write(n, "old\n");
  a.kz("sync", remote); b.kz("sync", remote);
  for (const n of names) b.write(n, "new\n");
  b.kz("sync");
  // Each note is read from git just before it is written: the third read is the kill, so some are written, some not.
  const bin = join(a.home, "bin"); mkdirSync(bin);
  writeFileSync(join(bin, "git"), `#!/bin/sh\ncase " $* " in *" cat-file blob "*) echo x >> "${bin}/n"; [ $(wc -l < "${bin}/n") -ge 3 ] && kill -9 $PPID && exit 1;; esac\nexec ${Bun.which("git")} "$@"\n`, { mode: 0o755 });
  Bun.spawnSync([process.execPath, script, "brain", "sync"], { cwd: a.home, env: { PATH: `${bin}:${process.env.PATH}`, HOME: a.home, TMPDIR: a.home } });
  rmSync(join(a.home, ".kaizen", "brain", ".sync-lock"), { recursive: true, force: true });
  expect(names.map((n) => a.read(n)).sort()).toEqual(["new\n", "new\n", "old\n", "old\n"]);
  // B takes its change back in two, and changes the others again.
  for (const [i, n] of names.entries()) b.write(n, i % 2 ? "old\n" : "newer\n");
  b.kz("sync"); a.kz("sync"); b.kz("sync");
  for (const x of [a, b]) { expect(names.map((n) => x.read(n))).toEqual(["newer\n", "old\n", "newer\n", "old\n"]); expect(readdirSync(x.notes).length).toBe(4); }
}, 60_000);

test.skipIf(root || !posix)("a note removed elsewhere that cannot be removed here does not come back", () => {
  const { remote, a, b } = world();
  a.write("ok", "x"); boxed(a).put("old"); boxed(a, "two").put("two"); a.kz("sync", remote); b.kz("sync", remote);
  boxed(b).rm(); b.write("ok", "y"); b.kz("sync");
  lock(join(a.notes, "box"), true);
  try {
    expect(a.kz("sync").out).toContain("cannot be removed here");
    expect(a.read("ok")).toBe("y");
    a.kz("sync"); b.kz("sync"); expect(boxed(b).get()).toBe("");
  } finally { lock(join(a.notes, "box"), false); }
  a.kz("sync"); b.kz("sync");
  for (const x of [a, b]) { expect(boxed(x).get()).toBe(""); expect(boxed(x, "two").get()).toBe("two"); }
}, 60_000);

test.skipIf(!posix)("a linked note or folder that was away takes what changed elsewhere when it is back", () => {
  const { remote, a, b } = world(), out = join(a.home, "drive"), off = join(a.home, "off");
  a.write("ok", "x"); mkdirSync(out);
  for (const n of ["d", "gone"]) { writeFileSync(join(out, n + ".md"), "old"); symlinkSync(join(out, n + ".md"), join(a.notes, n + ".md")); }
  boxed(a).put("old"); a.kz("sync", remote); b.kz("sync", remote);
  b.write("d", "new"); b.rm("gone"); boxed(b).put("new"); b.kz("sync");
  renameSync(out, off); renameSync(join(a.notes, "box"), join(a.home, "box")); symlinkSync(join(a.home, "box"), join(a.notes, "box"));
  for (const x of [a, a, b]) x.kz("sync");
  expect(b.read("d")).toBe("new"); expect(boxed(b).get()).toBe("new");
  renameSync(off, out); rmSync(join(a.notes, "box")); renameSync(join(a.home, "box"), join(a.notes, "box"));
  for (const x of [a, b, a]) x.kz("sync");
  for (const x of [a, b]) { expect(x.read("d")).toBe("new"); expect(x.read("d-conflict")).toBe(""); expect(x.read("gone")).toBe(""); expect(boxed(x).get()).toBe("new"); }
  expect(lstatSync(join(a.notes, "d.md")).isSymbolicLink()).toBe(true);
}, 60_000);
