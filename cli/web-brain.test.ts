import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Reads and writes have their own checks in web.ts, so both are tried; no other route takes the brain as a project.
test.skipIf(process.platform === "win32")("Notes can list, save, rename and delete in the brain, and nothing else may use it", async () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "kz-wbrain-"))), brain = join(home, ".kaizen", "brain"), notes = join(brain, "notes");
  mkdirSync(notes, { recursive: true });
  mkdirSync(join(home, ".claude")); mkdirSync(join(home, ".codex")); mkdirSync(join(home, "bin"));
  for (const n of ["claude", "codex"]) writeFileSync(join(home, "bin", n), "#!/bin/sh\n", { mode: 0o755 });
  writeFileSync(join(notes, "now.md"), "Old.");
  const port = 20000 + Math.floor(Math.random() * 20000), base = `http://127.0.0.1:${port}`;
  const p = Bun.spawn([process.execPath, join(import.meta.dir, "install.ts"), "web", "--foreground", "--no-open", "--port", String(port)],
    { cwd: home, env: { ...process.env, PATH: `${join(home, "bin")}:${process.env.PATH}`, HOME: home, USERPROFILE: home, KAIZEN_HOME: join(home, "kz") }, stdout: "ignore", stderr: "ignore" });
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + "/")).ok) break; } catch { /* not up yet */ } await Bun.sleep(100); }
    const post = (path: string, body: object) => fetch(base + path, { method: "POST", headers: { origin: base, "content-type": "application/json" }, body: JSON.stringify({ dir: brain, ...body }) });
    const list: any = await (await fetch(`${base}/vault?dir=${encodeURIComponent(brain)}`)).json();
    expect(JSON.stringify(list.notes)).toContain("now");
    expect((await post("/vault", { op: "save", name: "wifi", text: "Upstairs." })).status).toBe(200);
    expect(readFileSync(join(notes, "wifi.md"), "utf8")).toContain("Upstairs.");
    expect((await post("/vault", { op: "rename", name: "wifi", to: "wifi2" })).status).toBe(200);
    expect((await post("/vault", { op: "delete", name: "wifi2" })).status).toBe(200);
    expect(existsSync(join(notes, "wifi2.md"))).toBe(false);
    // Settings → Brain: which agents start with it, the switch, and only a network address for the sync.
    const page = async () => (await (await fetch(base + "/brain")).json()) as any, state = async (cmd: string) => (await page()).agents.find((a: any) => a.cmd === cmd)?.meets;
    expect(await state("codex")).toBe("no");
    expect((await post("/brain", { op: "connect" })).status).toBe(200);
    expect(await state("codex")).toBe("starts"); expect(await state("claude")).toBe("no");
    expect(readFileSync(join(home, ".codex", "AGENTS.md"), "utf8")).toContain("kaizen brain");
    writeFileSync(join(home, ".claude", "settings.json"), '{"hooks":"kaizen recall --session"}');
    expect(await state("claude")).toBe("update");
    mkdirSync(join(home, "kz", "cli"), { recursive: true }); writeFileSync(join(home, "kz", "cli", "brain.ts"), "");
    expect(await state("claude")).toBe("starts");
    await post("/brain", { op: "disconnect" });
    expect(await state("codex")).toBe("no");
    for (const to of ["", "/srv/brain.git", "file:///srv/x", "ext::sh -c touch% x", "--upload-pack=x", "git@-oProxyCommand=x:y", "git@-x:y", "git@host/path"]) expect([to, (await post("/brain", { op: "sync", to })).status]).toEqual([to, 400]);
    expect((await fetch(base + "/brain", { method: "POST", headers: { origin: "https://evil.example", "content-type": "application/json" }, body: '{"op":"connect"}' })).ok).toBe(false);
    expect((await page()).url).toBe("");
    // The backup password: only to a page on this computer, never to one that came through a proxy, and not in the view.
    mkdirSync(join(home, ".config", "kaizen-backup"), { recursive: true }); writeFileSync(join(home, ".config", "kaizen-backup", "password"), "sesame-zz9\n");
    writeFileSync(join(home, ".kaizen", "backup.json"), JSON.stringify({ repo: "/somewhere/kaizen-backup" }));
    const ask = (h: Record<string, string>, op = "recovery") => fetch(base + "/backup", { method: "POST", headers: { origin: base, "content-type": "application/json", ...h }, body: JSON.stringify({ op }) });
    const mine = await ask({});
    expect(mine.headers.get("cache-control")).toBe("no-store"); expect(await mine.text()).toContain("sesame-zz9");
    for (const h of [{ "x-forwarded-for": "100.64.0.9" }, { "tailscale-user-login": "me" }, { origin: "https://evil.example" }] as Record<string, string>[]) for (const op of ["recovery", "begin", "finish"]) {
      const r = await ask(h, op); expect([op, r.status]).toEqual([op, 403]); expect(await r.text()).not.toContain("sesame");
    }
    const seen = await (await fetch(base + "/backup")).text(); expect(seen).not.toContain("sesame"); expect(JSON.parse(seen).here).toBe(true);
    expect((await post("/cd", {})).status).toBe(404);
    expect((await fetch(`${base}/preview?dir=${encodeURIComponent(brain)}`)).status).toBe(404);
  } finally { p.kill(); await p.exited; rmSync(home, { recursive: true, force: true }); }
}, 30_000);
