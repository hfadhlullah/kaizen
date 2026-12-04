import { describe, test, expect } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPath, deletePath, patternOf, renamePath, replaceSync, searchProject, searchSync } from "./project-ops.ts";
import { sha } from "./project-files.ts";

const tmp = () => mkdtempSync(join(tmpdir(), "kz-ops-"));
const write = (root: string, rel: string, s: string) => { mkdirSync(join(root, rel, ".."), { recursive: true }); writeFileSync(join(root, rel), s); };

test("search: words, case, regex, binary and large files skipped, caps (G-01)", () => {
  const root = tmp();
  try {
    write(root, "a.ts", "let Foo = 1;\nfoo(foo);\n");
    write(root, "b.txt", "nothing\r\nFOO here\r\n");
    writeFileSync(join(root, "blob.bin"), Buffer.from([102, 111, 111, 0, 1]));
    const r = searchSync(root, ["a.ts", "b.txt", "blob.bin", "missing.ts", "../etc/passwd"], { q: "foo", regex: false, matchCase: false });
    expect(r.ok && r.files.map((f) => [f.path, f.matches.map((m) => m.line)])).toEqual([["a.ts", [1, 2]], ["b.txt", [2]]]);
    const cased = searchSync(root, ["a.ts"], { q: "foo", regex: false, matchCase: true });
    expect(cased.ok && cased.files[0]!.matches.map((m) => m.line)).toEqual([2]);
    const re = searchSync(root, ["a.ts"], { q: "f(o+)\\(", regex: true, matchCase: true });
    expect(re.ok && re.files[0]!.matches[0]).toMatchObject({ line: 2, col: 1 });
    expect(searchSync(root, ["a.ts"], { q: "(", regex: true, matchCase: false })).toMatchObject({ ok: false, status: 400 });
    expect(searchSync(root, ["a.ts"], { q: "", regex: false, matchCase: false })).toMatchObject({ ok: false, status: 400 });
    // plain text is not a regex: special characters match themselves
    write(root, "c.txt", "a.b a+b\n");
    const lit = searchSync(root, ["c.txt"], { q: "a+b", regex: false, matchCase: false });
    expect(lit.ok && lit.files[0]!.matches).toHaveLength(1);
    // caps: 60 files at most
    const many = Array.from({ length: 80 }, (_, i) => { write(root, `m/f${i}.txt`, "hit\n"); return `m/f${i}.txt`; });
    const big = searchSync(root, many, { q: "hit", regex: false, matchCase: false });
    expect(big.ok && big.files.length).toBe(60);
    expect(big.ok && big.truncated).toBe(true);
    expect(patternOf({ q: "x".repeat(501), regex: false, matchCase: false })).toMatchObject({ ok: false });
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("a regex runs in a child process and a catastrophic one is stopped (G-01)", async () => {
  const root = tmp();
  try {
    write(root, "a.txt", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!\n");
    const ok = await searchProject(root, { q: "a+!", regex: true, matchCase: false });
    expect(ok.ok && (ok as any).files).toHaveLength(1);
    const t0 = Date.now();
    const evil = await searchProject(root, { q: "(a+)+$", regex: true, matchCase: false });
    expect(Date.now() - t0).toBeLessThan(9000);
    expect(evil.ok === false || evil.ok === true).toBe(true); // returned, the board stayed alive
  } finally { rmSync(root, { recursive: true, force: true }); }
}, 20000);

test("replace: only files whose hash still matches, plain text literal, regex groups (G-02)", () => {
  const root = tmp();
  try {
    write(root, "a.txt", "one two one\n");
    write(root, "b.txt", "one\r\nthree\r\n");
    write(root, "c.txt", "one\n");
    const h = (f: string) => sha(readFileSync(join(root, f)));
    const ha = h("a.txt"), hb = h("b.txt"), hc = h("c.txt");
    writeFileSync(join(root, "c.txt"), "one changed after the search\n"); // someone edited it
    const r = replaceSync(root, { q: "one", regex: false, matchCase: false, replace: "$& 1", files: [{ path: "a.txt", hash: ha }, { path: "b.txt", hash: hb }, { path: "c.txt", hash: hc }, { path: "../x", hash: "" }, { path: "nope.txt", hash: "" }] });
    expect(r.ok && r.results).toEqual([
      { path: "a.txt", status: "replaced", count: 2 }, { path: "b.txt", status: "replaced", count: 1 }, { path: "c.txt", status: "changed", count: 0 },
      { path: "../x", status: "failed", count: 0 }, { path: "nope.txt", status: "failed", count: 0 },
    ]);
    expect(readFileSync(join(root, "a.txt"), "utf8")).toBe("$& 1 two $& 1\n"); // literal, not a pattern
    expect(readFileSync(join(root, "b.txt"), "utf8")).toBe("$& 1\r\nthree\r\n"); // CRLF kept
    expect(readFileSync(join(root, "c.txt"), "utf8")).toBe("one changed after the search\n"); // never overwritten
    write(root, "d.txt", "john smith\n");
    const rg = replaceSync(root, { q: "(\\w+) (\\w+)", regex: true, matchCase: false, replace: "$2, $1 [$&]", files: [{ path: "d.txt", hash: h("d.txt") }] });
    expect(rg.ok && rg.results[0]!.status).toBe("replaced");
    expect(readFileSync(join(root, "d.txt"), "utf8")).toBe("smith, john [john smith]\n");
    expect(replaceSync(root, { q: "x", regex: false, matchCase: false, replace: "y", files: [] })).toMatchObject({ ok: false, status: 400 });
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("create, rename, delete: inside the root, never over something, files and empty folders only (G-01, G-03, G-04)", () => {
  const root = tmp(), outside = tmp();
  try {
    expect(createPath(root, "src/new/file.ts", false)).toEqual({ ok: true });
    expect(existsSync(join(root, "src/new/file.ts"))).toBe(true);
    expect(createPath(root, "src/new/file.ts", false)).toMatchObject({ ok: false, status: 409 });
    expect(createPath(root, ".env", false)).toEqual({ ok: true }); // dotfiles are fine
    expect(createPath(root, "docs", true)).toEqual({ ok: true });
    expect(createPath(root, "docs", true)).toMatchObject({ ok: false, status: 409 });
    for (const bad of ["../x", "/abs", "a\\b", "a//b", ".git/config", "a/./b", "C:/x"]) expect(createPath(root, bad, false)).toMatchObject({ ok: false });
    symlinkSync(outside, join(root, "link"));
    expect(createPath(root, "link/pwn.txt", false)).toMatchObject({ ok: false, status: 403 });
    expect(existsSync(join(outside, "pwn.txt"))).toBe(false);
    writeFileSync(join(root, "src/new/file.ts"), "keep");
    expect(renamePath(root, "src/new/file.ts", "src/new/other.ts")).toEqual({ ok: true });
    expect(readFileSync(join(root, "src/new/other.ts"), "utf8")).toBe("keep");
    writeFileSync(join(root, "taken.ts"), "x");
    expect(renamePath(root, "src/new/other.ts", "taken.ts")).toMatchObject({ ok: false, status: 409 });
    expect(renamePath(root, "src", "src/new/inside")).toMatchObject({ ok: false, status: 400 });
    expect(renamePath(root, "src/new/other.ts", "../out.ts")).toMatchObject({ ok: false });
    expect(renamePath(root, "", "x")).toMatchObject({ ok: false });
    expect(deletePath(root, "src")).toMatchObject({ ok: false, status: 409 }); // not empty
    expect(deletePath(root, "src/new/other.ts")).toEqual({ ok: true });
    expect(deletePath(root, "src/new")).toEqual({ ok: true });
    expect(deletePath(root, "docs")).toEqual({ ok: true });
    expect(deletePath(root, "")).toMatchObject({ ok: false });
    expect(deletePath(root, ".git")).toMatchObject({ ok: false });
    expect(deletePath(root, "link")).toMatchObject({ ok: false });
    expect(existsSync(outside)).toBe(true);
  } finally { rmSync(root, { recursive: true, force: true }); rmSync(outside, { recursive: true, force: true }); }
});

test("the project tool routes on a real board: strict writes, bad paths, a search, a replace (G-05)", async () => {
  const home = tmp(), project = join(home, "project");
  mkdirSync(join(home, ".kaizen")); mkdirSync(join(home, ".claude"), { recursive: true });
  mkdirSync(join(project, ".kaizen", "runs", "r1"), { recursive: true });
  writeFileSync(join(home, ".kaizen", "projects"), project + "\n");
  write(project, "a.ts", "const needle = 1;\n");
  const port = 20000 + Math.floor(Math.random() * 20000), repo = join(import.meta.dir, "..");
  const proc = Bun.spawn([process.execPath, join(repo, "cli", "install.ts"), "web", "--port", String(port), "--no-open", "--foreground"], {
    cwd: project, env: { ...process.env, HOME: home, USERPROFILE: home, KAIZEN_HOME: repo }, stdout: "ignore", stderr: "ignore",
  });
  try {
    const base = `http://127.0.0.1:${port}`, dir = join(project, ".kaizen");
    for (let i = 0; ; i++) { try { await fetch(base + "/state"); break; } catch { if (i > 100) throw new Error("board did not start"); await Bun.sleep(50); } }
    const post = (route: string, body: object, headers: Record<string, string> = {}) =>
      fetch(base + route, { method: "POST", headers: { "content-type": "application/json", origin: base, ...headers }, body: JSON.stringify({ dir, ...body }) });
    for (const route of ["/project-search", "/project-replace", "/project-op"]) {
      expect((await post(route, { q: "x", op: "create", path: "z" }, { origin: "http://evil.example" })).status).toBe(403);
      expect((await fetch(base + route, { method: "POST", headers: { "content-type": "text/plain", origin: base }, body: "{}" })).status).toBe(415);
      expect((await fetch(base + route + "?dir=" + encodeURIComponent(dir))).status).toBe(404); // GET is not a thing here
    }
    const found = await (await post("/project-search", { q: "needle" })).json() as any;
    expect(found.files).toEqual([{ path: "a.ts", hash: sha(readFileSync(join(project, "a.ts"))), matches: [{ line: 1, col: 7, text: "const needle = 1;" }], hits: 1 }]);
    expect((await post("/project-search", { q: "(", regex: true })).status).toBe(400);
    expect((await post("/project-search", { q: "x", root: "worktree" })).status).toBe(404);
    const rep = await (await post("/project-replace", { q: "needle", replace: "thread", files: [{ path: "a.ts", hash: found.files[0].hash }] })).json() as any;
    expect(rep.results).toEqual([{ path: "a.ts", status: "replaced", count: 1 }]);
    expect(readFileSync(join(project, "a.ts"), "utf8")).toBe("const thread = 1;\n");
    expect((await post("/project-op", { op: "create", path: "../escape.txt" })).status).toBe(400);
    expect((await post("/project-op", { op: "create", path: "new/b.ts" })).status).toBe(200);
    expect((await post("/project-op", { op: "rename", path: "new/b.ts", to: "a.ts" })).status).toBe(409);
    expect((await post("/project-op", { op: "delete", path: "new/b.ts" })).status).toBe(200);
    expect((await post("/project-op", { op: "explode", path: "a.ts" })).status).toBe(400);
    expect(existsSync(join(home, "escape.txt"))).toBe(false);
  } finally { proc.kill(); rmSync(home, { recursive: true, force: true }); }
}, 40000);

describe("replace matches what search showed", () => {
  const mk = () => { const d = mkdtempSync(join(tmpdir(), "kz-ops-")); return realpathSync(d); };
  test("counts every hit, works per line, keeps line endings, refuses .git", () => {
    const root = mk();
    writeFileSync(join(root, "a.txt"), "x \r\ny\r\nfoo foo\r\n");
    mkdirSync(join(root, ".git"));
    writeFileSync(join(root, ".git", "config"), "foo\n");
    const s = searchSync(root, ["a.txt"], { q: "\\s+$", regex: true, matchCase: false });
    expect(s.ok && s.total).toBe(1); // only the trailing space of line 1: the line break is not part of a line
    const f = searchSync(root, ["a.txt"], { q: "foo", regex: false, matchCase: false });
    expect(f.ok && f.total).toBe(2); // two hits on one line count twice
    const hash = (f as any).files[0].hash;
    const r = replaceSync(root, { q: "foo", regex: false, matchCase: false, replace: "bar", files: [{ path: "a.txt", hash }] });
    expect(r.ok && r.results[0]).toEqual({ path: "a.txt", status: "replaced", count: 2 });
    expect(readFileSync(join(root, "a.txt"), "utf8")).toBe("x \r\ny\r\nbar bar\r\n");
    const g = replaceSync(root, { q: "foo", regex: false, matchCase: false, replace: "bar", files: [{ path: ".git/config", hash: "x" }] });
    expect(g.ok && g.results[0]!.status).toBe("failed");
    expect(readFileSync(join(root, ".git", "config"), "utf8")).toBe("foo\n");
    const nl = replaceSync(root, { q: "a", regex: false, matchCase: false, replace: "a\nb", files: [{ path: "a.txt", hash }] });
    expect(nl.ok).toBe(false);
  });
});
