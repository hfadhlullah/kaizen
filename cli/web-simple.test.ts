import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The Simple view's own reads: one changed file of a run, and Claude Code open outside kaizen.
test.skipIf(process.platform === "win32")("board /run-diff and /claude-sessions answer this board's pages only", async () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "kz-smp-")));
  const proj = join(home, "proj"), st = join(proj, ".kaizen"), id = "2026-10-30-r", d = join(st, "runs", id);
  mkdirSync(d, { recursive: true });
  mkdirSync(join(home, ".kaizen"));
  mkdirSync(join(home, ".claude", "sessions"), { recursive: true });
  writeFileSync(join(home, ".kaizen", "projects"), proj + "\n");
  writeFileSync(join(proj, ".gitignore"), ".kaizen\n");
  writeFileSync(join(proj, "a.ts"), "one\n");
  writeFileSync(join(d, "state.json"), JSON.stringify({ id, stage: "review", awaiting: null }));
  writeFileSync(join(d, "03-impl.md"), "# Implementation\n\n- `a.ts`\n");
  for (const a of [["init", "-q", "-b", "main"], ["add", "."], ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "x"], ["remote", "add", "origin", join(home, "none.git")]])
    Bun.spawnSync(["git", "-C", proj, ...a]);
  writeFileSync(join(proj, "a.ts"), "two\n");
  // This test's own process stands in for a live session.
  writeFileSync(join(home, ".claude", "sessions", `${process.pid}.json`), JSON.stringify({ pid: process.pid, sessionId: "s1", cwd: proj, kind: "interactive", status: "idle", statusUpdatedAt: Date.now() }));
  const port = 20000 + Math.floor(Math.random() * 20000), base = `http://127.0.0.1:${port}`;
  const p = Bun.spawn([process.execPath, join(import.meta.dir, "install.ts"), "web", "--foreground", "--no-open", "--port", String(port)],
    { cwd: home, env: { ...process.env, HOME: home, USERPROFILE: home, KAIZEN_HOME: join(home, "kz") }, stdout: "ignore", stderr: "ignore" });
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + "/")).ok) break; } catch { /* not up yet */ } await Bun.sleep(100); }
    const diff = (o: object) => fetch(base + "/run-diff?" + new URLSearchParams({ dir: st, id, path: "a.ts", ...o }));
    const got: any = await (await diff({})).json();
    expect(got.lines).toContain("-one");
    expect(got.lines).toContain("+two");
    expect((await diff({ path: "../../etc/passwd" })).status).toBe(409);
    expect((await diff({ dir: join(home, ".kaizen") })).status).toBe(404);
    expect((await diff({ id: ".." })).status).toBe(404);
    const list: any = await (await fetch(base + "/claude-sessions")).json();
    expect(list.map((s: any) => [s.id, s.dir])).toEqual([["s1", proj]]);
    expect((await fetch(base + "/claude-sessions", { headers: { origin: "http://evil.test" } })).status).toBe(403);
  } finally {
    p.kill();
    await p.exited;
    rmSync(home, { recursive: true, force: true });
  }
}, 30_000);

test.skipIf(process.platform === "win32")("a task not started keeps its notes when reworded, and moves to another project without starting", async () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "kz-smv-"))), [a, b] = ["a", "b"].map((n) => join(home, n, ".kaizen"));
  for (const d of [join(home, ".kaizen"), a!, b!]) mkdirSync(d, { recursive: true });
  writeFileSync(join(home, ".kaizen", "projects"), `${join(home, "a")}\n${join(home, "b")}\n`);
  writeFileSync(join(a!, "inbox.md"), "- open: Fix the menu\n  slow on phones\n");
  const port = 20000 + Math.floor(Math.random() * 20000), base = `http://127.0.0.1:${port}`;
  const p = Bun.spawn([process.execPath, join(import.meta.dir, "install.ts"), "web", "--foreground", "--no-open", "--port", String(port)],
    { cwd: home, env: { ...process.env, HOME: home, USERPROFILE: home, KAIZEN_HOME: join(home, "kz") }, stdout: "ignore", stderr: "ignore" });
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + "/")).ok) break; } catch { /* not up yet */ } await Bun.sleep(100); }
    const list = async () => ((await (await fetch(base + "/tasks?all=1")).json()) as any).tasks.filter((t: any) => t.dir.startsWith(home)) as any[]; // the board also lists the folder it was started in
    const send = async (body: object) => {
      const r = await fetch(base + "/task", { method: "POST", headers: { "content-type": "application/json", origin: base }, body: JSON.stringify({ operationId: crypto.randomUUID(), ...body }) });
      return { status: r.status, ...((await r.json()) as any) };
    };
    const line = (await list()).find((t) => t.title === "Fix the menu");
    let t = (await send({ op: "adopt", dir: a, legacy: line.legacy })).task;
    t = (await send({ op: "edit", dir: a, id: t.id, revision: t.revision, goal: "Fix the big menu" })).task;
    expect(t.goal).toBe("Fix the big menu\n\nslow on phones");
    t = (await send({ op: "edit", dir: a, id: t.id, revision: t.revision, goal: "Fix the big menu", notes: "and on tablets" })).task;
    expect(t.goal).toBe("Fix the big menu\n\nand on tablets");
    expect((await send({ op: "move", dir: a, id: t.id, revision: t.revision, projectDir: join(home, "nowhere", ".kaizen") })).status).toBe(400);
    expect((await send({ op: "move", dir: a, id: t.id, revision: t.revision - 1, projectDir: b })).status).toBe(409);
    const moved = await send({ op: "move", dir: a, id: t.id, revision: t.revision, projectDir: b });
    expect([moved.status, moved.task.dir, moved.task.status, moved.task.goal]).toEqual([200, b, "draft", "Fix the big menu\n\nand on tablets"]);
    expect((await list()).map((x) => [x.dir, x.title, x.runIds.length])).toEqual([[b, "Fix the big menu", 0]]);
    // Still the same task, tied to its line, and it comes back whole.
    expect((await list()).map((x) => x.id)).toEqual([t.id]);
    const back = (await send({ op: "move", dir: b, id: t.id, revision: moved.task.revision, projectDir: a })).task;
    expect((await list()).map((x) => [x.dir, x.id, x.goal])).toEqual([[a, t.id, "Fix the big menu\n\nand on tablets"]]);
    const again = (await send({ op: "edit", dir: a, id: t.id, revision: back.revision, goal: "Fix it", notes: "" })).task;
    expect((await list()).map((x) => [x.id, x.goal])).toEqual([[t.id, "Fix it"]]);
    expect((await send({ op: "move", dir: a, id: t.id, revision: again.revision, projectDir: b })).task.dir).toBe(b);
    // One typed in Tasks has no line in the inbox.
    t = (await send({ op: "create", dir: a, goal: "New sign", start: false })).task;
    expect((await send({ op: "move", dir: a, id: t.id, revision: t.revision, projectDir: b })).task.dir).toBe(b);
    expect((await list()).map((x) => x.dir)).toEqual([b, b]);
    const typed = (await list()).find((x) => x.id === t.id);
    const home2 = (await send({ op: "move", dir: b, id: t.id, revision: typed.revision, projectDir: a })).task;
    expect((await list()).find((x) => x.id === t.id).dir).toBe(a);
    expect((await send({ op: "delete", dir: a, id: t.id, revision: home2.revision })).status).toBe(200);
    expect((await list()).map((x) => x.title)).toEqual(["Fix it"]);
    // Two lines with the same words: the one that was picked moves, with its files.
    mkdirSync(join(a!, "attachments"));
    writeFileSync(join(a!, "attachments", "s.png"), "png");
    writeFileSync(join(a!, "inbox.md"), "- open: Same <!-- added:1798000000001 -->\n  first\n- open: Same <!-- added:1798000000002 -->\n  see [s](attachments/s.png)\n");
    const two = (await list()).find((x) => x.legacy?.added === 1798000000002);
    const got = (await send({ op: "adopt", dir: a, legacy: two.legacy })).task;
    const there = (await send({ op: "move", dir: a, id: got.id, revision: got.revision, projectDir: b })).task;
    expect(there.goal).toBe(`Same\n\nsee [s](${join(b!, "attachments", "s.png")})`);
    expect((await list()).filter((x) => x.title === "Same").map((x) => [x.dir, x.goal.includes("first")]).sort()).toEqual([[a, true], [b, false]].sort());
    expect((await send({ op: "delete", dir: b, id: got.id, revision: there.revision })).status).toBe(200);
    expect((await list()).filter((x) => x.title === "Same").map((x) => x.dir)).toEqual([a]);
  } finally {
    p.kill();
    await p.exited;
    rmSync(home, { recursive: true, force: true });
  }
}, 30_000);
