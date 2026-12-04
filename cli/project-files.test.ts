import { test, expect } from "bun:test";
import { chmodSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { listDir, listFiles, rankFiles, readText, resolveIn, rootOf, saveText, sha } from "./project-files.ts";

const tmp = () => realpathSync(mkdtempSync(join(tmpdir(), "kaizen-pf-")));
const ok = <T extends { ok: boolean }>(r: T) => (expect(r.ok).toBe(true), r as Extract<T, { ok: true }>);

test("a path cannot leave the root (G-01)", () => {
  const home = tmp(), root = join(home, "project"), outside = join(home, "outside");
  mkdirSync(join(root, "src"), { recursive: true });
  mkdirSync(outside);
  writeFileSync(join(outside, "secret.txt"), "no");
  writeFileSync(join(root, "src", "a.ts"), "a");
  writeFileSync(join(root, ".env"), "K=1");
  symlinkSync(outside, join(root, "out-dir"), process.platform === "win32" ? "junction" : undefined);
  symlinkSync(join(outside, "secret.txt"), join(root, "out-file"));
  try {
    for (const bad of ["../outside/secret.txt", "src/../../outside/secret.txt", "/etc/passwd", "C:/Windows/win.ini", "src\\a.ts", "src//a.ts", "./src/a.ts", "a\0b"]) {
      const r = resolveIn(root, bad, true);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.status).toBeGreaterThanOrEqual(400);
    }
    for (const link of ["out-dir", "out-dir/secret.txt", "out-file"]) {
      const r = resolveIn(root, link, true);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.status).toBe(403);
    }
    expect(ok(resolveIn(root, "src/a.ts", true)).file).toBe(join(root, "src", "a.ts"));
    // The Editor may open a dotfile; the old text preview may not.
    expect(ok(resolveIn(root, ".env", true)).file).toBe(join(root, ".env"));
    expect(resolveIn(root, ".env", false).ok).toBe(false);
    expect(resolveIn(root, "missing.txt", true)).toMatchObject({ ok: false, status: 404 });
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("the tree hides dot and build folders unless asked, and never lists links", () => {
  const root = tmp();
  mkdirSync(join(root, "src"));
  mkdirSync(join(root, "node_modules"));
  writeFileSync(join(root, "b.txt"), "");
  writeFileSync(join(root, ".env"), "");
  symlinkSync(join(root, "b.txt"), join(root, "link"));
  try {
    const plain = listDir(root, false) as { name: string; dir: boolean }[];
    expect(plain.map((e) => e.name)).toEqual(["src", "b.txt"]);
    const all = listDir(root, true) as { name: string; dir: boolean }[];
    expect(all.map((e) => e.name)).toEqual(["node_modules", "src", ".env", "b.txt"]);
    expect(listDir(join(root, "b.txt"), false)).toMatchObject({ ok: false, status: 400 });
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("binary, non-UTF-8 and large files are not opened (G-08)", () => {
  const root = tmp();
  writeFileSync(join(root, "bin.dat"), Buffer.from([0, 1, 2]));
  writeFileSync(join(root, "latin.txt"), Buffer.from([0x63, 0x61, 0x66, 0xe9]));
  writeFileSync(join(root, "big.txt"), "x".repeat(2 * 1024 * 1024 + 1));
  writeFileSync(join(root, "ok.txt"), "héllo\n");
  try {
    for (const f of ["bin.dat", "latin.txt", "big.txt"]) expect(readText(join(root, f))).toMatchObject({ ok: false, status: 415 });
    const good = ok(readText(join(root, "ok.txt")));
    expect(good.content).toBe("héllo\n");
    expect(good.hash).toBe(sha(readFileSync(join(root, "ok.txt"))));
    expect(readText(root)).toMatchObject({ ok: false, status: 415 });
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("a save over a file that changed on disk writes nothing (G-02)", () => {
  const root = tmp(), file = join(root, "a.txt");
  writeFileSync(file, "one\n");
  try {
    const opened = ok(readText(file));
    writeFileSync(file, "agent edit\n"); // an agent saves between the read and the save
    const r = saveText(file, "my edit\n", opened.hash);
    expect(r.ok).toBe(false);
    expect(r).toMatchObject({ conflict: true, content: "agent edit\n", hash: sha(Buffer.from("agent edit\n")) });
    expect(readFileSync(file, "utf8")).toBe("agent edit\n");
    expect(readdirSync(root)).toEqual(["a.txt"]); // no temporary file left behind
    // Keep mine: the same save with the disk's hash goes through.
    const again = ok(saveText(file, "my edit\n", (r as { hash: string }).hash));
    expect(readFileSync(file, "utf8")).toBe("my edit\n");
    expect(again.hash).toBe(sha(Buffer.from("my edit\n")));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("a save keeps CRLF and the permission bits (G-05)", () => {
  const root = tmp(), file = join(root, "run.sh");
  writeFileSync(file, "a\r\nb\r\n");
  chmodSync(file, 0o755);
  try {
    const opened = ok(readText(file));
    expect(opened.crlf).toBe(true);
    ok(saveText(file, "a\r\nb\r\nc\r\n", opened.hash));
    expect(readFileSync(file, "utf8")).toBe("a\r\nb\r\nc\r\n");
    if (process.platform !== "win32") expect(statSync(file).mode & 0o777).toBe(0o755);
    writeFileSync(join(root, "mixed.txt"), "a\r\nb\n");
    expect(ok(readText(join(root, "mixed.txt"))).crlf).toBe(true); // the first break decides
    writeFileSync(join(root, "mixed2.txt"), "a\nb\r\n");
    expect(ok(readText(join(root, "mixed2.txt"))).crlf).toBe(false);
    expect(saveText(file, "x\0y", sha(readFileSync(file)))).toMatchObject({ ok: false, status: 415 });
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("a worktree folder is used only when git lists it for the project (G-04)", () => {
  const home = tmp(), project = join(home, "project"), wt = join(project, ".kaizen", "wt", "r1"), other = join(home, "other");
  mkdirSync(wt, { recursive: true });
  mkdirSync(other);
  const asked: boolean[] = [];
  const deps = (listed: string[]) => ({ listed: (_p: string, fresh: boolean) => (asked.push(fresh), listed) });
  try {
    expect(ok(rootOf(project, "project", "", deps([]))).root).toBe(realpathSync(project));
    expect(ok(rootOf(project, "worktree", wt, deps([project, wt]))).root).toBe(realpathSync(wt));
    // a folder git does not list (even a real one), a missing folder, no folder at all
    for (const ws of [other, join(home, "gone"), "", ".", "project"]) expect(rootOf(project, "worktree", ws, deps([project, wt]))).toMatchObject({ ok: false, status: 404 });
    // a miss asks git again once, as /shell does, before refusing
    asked.length = 0;
    rootOf(project, "worktree", other, deps([project]));
    expect(asked).toEqual([false, true]);
    expect(rootOf(join(home, "nope"), "project", "", deps([]))).toMatchObject({ ok: false, status: 404 });
  } finally { rmSync(home, { recursive: true, force: true }); }
});

// The routes, on a real board: the Origin check, a conflict, a dotfile, a folder git does not list, Tell agent with no agent.
test("finding files by name: ranking, git's list (ignored files left out), and the walk without git (Search)", async () => {
  const root = tmp();
  mkdirSync(join(root, "src", "deep"), { recursive: true }); mkdirSync(join(root, "node_modules", "x"), { recursive: true });
  for (const f of ["src/agent.ts", "src/deep/agent-helper.ts", "src/other.ts", "README.md", "node_modules/x/agent.ts", ".hidden"]) writeFileSync(join(root, f), "x");
  // no git: the walk skips dot entries and node_modules
  const walked = await listFiles(root);
  expect(walked.sort()).toEqual(["README.md", "src/agent.ts", "src/deep/agent-helper.ts", "src/other.ts"]);
  expect(rankFiles(walked, "agent.ts")).toEqual(["src/agent.ts"]);
  expect(rankFiles(walked, "agent")).toEqual(["src/agent.ts", "src/deep/agent-helper.ts"]); // name starts with it, shorter path first
  expect(rankFiles(walked, "SRC OTHER")).toEqual(["src/other.ts"]);
  expect(rankFiles(walked, "  ")).toEqual([]);
  expect(rankFiles(walked, "zzz")).toEqual([]);
  // git: untracked files count, ignored ones do not
  Bun.spawnSync(["git", "init", "-q"], { cwd: root });
  writeFileSync(join(root, ".gitignore"), "src/other.ts\n");
  expect((await listFiles(root)).sort()).toEqual([".gitignore", ".hidden", "README.md", "node_modules/x/agent.ts", "src/agent.ts", "src/deep/agent-helper.ts"]);
  rmSync(root, { recursive: true, force: true });
});

test("the Editor's routes (G-01, G-02, G-03, G-04, G-11)", async () => {
  const home = tmp(), project = join(home, "project");
  mkdirSync(join(home, ".kaizen"));
  mkdirSync(join(project, ".kaizen", "runs", "r1"), { recursive: true });
  mkdirSync(join(project, "src"));
  writeFileSync(join(home, ".kaizen", "projects"), project + "\n");
  writeFileSync(join(project, "src", "a.ts"), "let a = 1;\n");
  writeFileSync(join(project, ".env"), "K=1\n");
  const port = 20000 + Math.floor(Math.random() * 20000);
  const repo = join(import.meta.dir, "..");
  mkdirSync(join(home, ".claude"), { recursive: true });
  const proc = Bun.spawn([process.execPath, join(repo, "cli", "install.ts"), "web", "--port", String(port), "--no-open", "--foreground"], {
    cwd: project, env: { ...process.env, HOME: home, USERPROFILE: home, KAIZEN_HOME: repo }, stdout: "ignore", stderr: "ignore",
  });
  try {
    const base = `http://127.0.0.1:${port}`;
    for (let i = 0; ; i++) { try { await fetch(base + "/state"); break; } catch { if (i > 100) throw new Error("board did not start"); await Bun.sleep(50); } }
    const dir = join(project, ".kaizen");
    const q = (route: string, extra: Record<string, string>) => fetch(base + route + "?" + new URLSearchParams({ dir, ...extra }));
    const post = (route: string, body: object, headers: Record<string, string> = {}) =>
      fetch(base + route, { method: "POST", headers: { "content-type": "application/json", origin: base, ...headers }, body: JSON.stringify({ dir, ...body }) });

    expect(((await (await q("/project-find", { q: "a.ts" })).json()) as any).files).toEqual(["src/a.ts"]);
    expect(((await (await q("/project-find", { q: "nothing-like-this" })).json()) as any).files).toEqual([]);
    expect((await q("/project-find", { q: "a", root: "worktree" })).status).toBe(404); // a worktree root needs a known workspace, as everywhere

    const read = await (await q("/project-file", { path: "src/a.ts" })).json() as any;
    expect(read.content).toBe("let a = 1;\n");
    expect((await (await q("/project-file", { path: ".env" })).json() as any).content).toBe("K=1\n");
    const tree = await (await q("/project-tree", { path: "", hidden: "1" })).json() as any;
    expect(tree.entries.map((e: any) => e.name)).toContain(".env");
    expect((await q("/project-file", { path: "../x" })).status).toBe(400);

    // G-03: a foreign Origin or a form body is refused and the file stays as it was.
    const body = { path: "src/a.ts", content: "let a = 2;\n", base: read.hash };
    expect((await post("/project-file", body, { origin: "http://evil.example" })).status).toBe(403);
    expect((await fetch(base + "/project-file", { method: "POST", headers: { "content-type": "text/plain", origin: base }, body: JSON.stringify({ dir, ...body }) })).status).toBe(415);
    expect(readFileSync(join(project, "src", "a.ts"), "utf8")).toBe("let a = 1;\n");

    // G-02: the file changes under the editor.
    writeFileSync(join(project, "src", "a.ts"), "let a = 'agent';\n");
    const clash = await post("/project-file", body);
    expect(clash.status).toBe(409);
    expect((await clash.json() as any).content).toBe("let a = 'agent';\n");
    expect(readFileSync(join(project, "src", "a.ts"), "utf8")).toBe("let a = 'agent';\n");
    const fresh = await (await q("/project-file", { path: "src/a.ts" })).json() as any;
    expect((await post("/project-file", { ...body, base: fresh.hash })).status).toBe(200);
    expect(readFileSync(join(project, "src", "a.ts"), "utf8")).toBe("let a = 2;\n");

    // G-04: a folder git does not list as a workspace of this project is refused, a real one included.
    expect((await q("/project-tree", { path: "", root: "worktree", ws: home })).status).toBe(404);
    expect((await q("/project-file", { path: "src/a.ts", root: "worktree", ws: home })).status).toBe(404);
    expect((await q("/project-tree", { path: "", root: "worktree" })).status).toBe(404);
    // G-11: a key that is no live agent gets nothing typed; a foreign Origin is refused first.
    expect((await post("/editor/tell", { key: "no-such-agent", files: ["src/a.ts"] })).status).toBe(409);
    expect((await post("/editor/tell", { key: "no-such-agent", files: ["src/a.ts"] }, { origin: "http://evil.example" })).status).toBe(403);
    expect((await post("/editor/tell", { key: "no-such-agent", files: [] })).status).toBe(400);
  } finally { proc.kill(); await proc.exited; rmSync(home, { recursive: true, force: true }); }
});
