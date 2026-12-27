import { test, expect } from "bun:test";
import { chmodSync, realpathSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { installServer, withTsserver, tsserverBeside, Unframer, frame, startServer, MAX_SERVERS, serversRunning, serverFor, serverById, binOf, languageOf, SERVERS } from "./lsp.ts";

const bytes = (s: string) => new TextEncoder().encode(s);

test("the table maps files to servers and languages (G-01)", () => {
  expect(serverFor("src/a.ts")?.id).toBe("ts");
  expect(serverFor("x/y.TSX")?.id).toBe("ts");
  expect(languageOf(serverFor("a.tsx")!, "a.tsx")).toBe("typescriptreact");
  expect(serverFor("main.rs")?.id).toBe("rust");
  expect(serverFor("README.md")).toBeNull();
  expect(serverById("ts")?.bins).toEqual(["typescript-language-server"]);
  expect(serverById("rm -rf")).toBeNull();
  // every command comes from the table: plain binary names, no paths or shell words
  for (const s of SERVERS) for (const b of s.bins) expect(b).toMatch(/^[a-z][a-z0-9-]*$/);
  expect(binOf(serverById("py")!, (b) => (b === "pylsp" ? "/usr/bin/pylsp" : null))).toBe("/usr/bin/pylsp");
  expect(binOf(serverById("py")!, () => null)).toBeNull();
});

test("frames survive any chunking, both directions, with multi-byte text (G-03)", () => {
  const msgs = ['{"a":1}', '{"t":"héllo wörld ✓"}', '{"big":"' + "x".repeat(5000) + '"}'];
  const wire = new Uint8Array(msgs.map((m) => frame(m)).reduce((n, f) => n + f.length, 0));
  let at = 0;
  for (const m of msgs) { const f = frame(m); wire.set(f, at); at += f.length; }
  for (const size of [1, 2, 3, 7, 64, wire.length]) {
    const un = new Unframer(), got: string[] = [];
    for (let i = 0; i < wire.length; i += size) got.push(...un.push(wire.subarray(i, i + size)));
    expect(got).toEqual(msgs);
  }
  // other headers are ignored, a header with no length is skipped, and the next message still comes
  const un = new Unframer();
  expect(un.push(bytes("Content-Type: x\r\n\r\n"))).toEqual([]);
  expect(un.push(bytes('Content-Type: x\r\nContent-Length: 2\r\n\r\n{}'))).toEqual(["{}"]);
});

// A fake `typescript-language-server` on PATH: it answers each request with its method name and records its pid.
test("the /lsp relay on a real board: Origin, unknown server, a round trip, and the process dies with the socket (G-01, G-02, G-04)", async () => {
  const home = mkdtempSync(join(tmpdir(), "kz-lsp-")), project = join(home, "project"), bin = join(home, "bin");
  mkdirSync(join(home, ".kaizen")); mkdirSync(join(home, ".claude"), { recursive: true });
  mkdirSync(join(project, ".kaizen", "runs", "r1"), { recursive: true }); mkdirSync(bin);
  writeFileSync(join(home, ".kaizen", "projects"), project + "\n");
  writeFileSync(join(project, "a.ts"), "let a = 1;\n");
  const pidFile = join(home, "pid"), cwdFile = join(home, "cwd");
  // As npm installs it: a program with a #! line, and on Windows a .cmd that starts it.
  const win = process.platform === "win32", fake = join(bin, win ? "server.mjs" : "typescript-language-server");
  if (win) writeFileSync(join(bin, "typescript-language-server.cmd"), `@"${process.execPath}" "%~dp0server.mjs" %*\r\n`);
  writeFileSync(fake, `#!${process.execPath}
import { writeFileSync } from "node:fs";
writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); writeFileSync(${JSON.stringify(cwdFile)}, process.cwd());
let buf = Buffer.alloc(0);
for await (const c of Bun.stdin.stream()) {
  buf = Buffer.concat([buf, c]);
  for (;;) {
    const e = buf.indexOf("\\r\\n\\r\\n"); if (e < 0) break;
    const n = Number(/content-length: (\\d+)/i.exec(buf.subarray(0, e).toString())[1]);
    if (buf.length < e + 4 + n) break;
    const m = JSON.parse(buf.subarray(e + 4, e + 4 + n).toString("utf8")); buf = buf.subarray(e + 4 + n);
    if (m.id != null) { const body = JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { echo: m.method } }); process.stdout.write("Content-Length: " + Buffer.byteLength(body) + "\\r\\n\\r\\n" + body); }
  }
}
`);
  chmodSync(fake, 0o755);
  const port = 20000 + Math.floor(Math.random() * 20000), repo = join(import.meta.dir, "..");
  // Windows names it "Path": one key, whatever its case, or the child may read the other.
  const env: Record<string, string | undefined> = { ...process.env, HOME: home, USERPROFILE: home, KAIZEN_HOME: repo };
  for (const k of Object.keys(env)) if (k.toUpperCase() === "PATH") delete env[k];
  env.PATH = bin + delimiter + process.env.PATH;
  const proc = Bun.spawn([process.execPath, join(repo, "cli", "install.ts"), "web", "--port", String(port), "--no-open", "--foreground"], {
    cwd: project, env, stdout: "ignore", stderr: "ignore",
  });
  try {
    const base = `http://127.0.0.1:${port}`, dir = join(project, ".kaizen");
    for (let i = 0; ; i++) { try { await fetch(base + "/state"); break; } catch { if (i > 100) throw new Error("board did not start"); await Bun.sleep(50); } }
    const qs = (extra: Record<string, string>) => new URLSearchParams({ dir, ...extra }).toString();

    const info = await (await fetch(`${base}/lsp/servers?${qs({ path: "a.ts" })}`)).json() as any;
    expect(info.server).toMatchObject({ id: "ts", found: true, languageId: "typescript" });
    expect((await (await fetch(`${base}/lsp/servers?${qs({ path: "README.md" })}`)).json() as any).server).toBeNull();
    expect((await (await fetch(`${base}/lsp/servers?${qs({ path: "a.rs" })}`)).json() as any).server?.id).toBe("rust");
    // a worktree root without a known workspace is refused, like the file routes
    expect((await fetch(`${base}/lsp/servers?${qs({ path: "a.ts", root: "worktree" })}`)).status).toBe(404);

    // refused: no Origin or a foreign one, an unknown or unsafe server id, a server that is not installed
    const ws = (extra: Record<string, string>, origin?: string) => new WebSocket(`ws://127.0.0.1:${port}/lsp?${qs(extra)}`, { headers: origin ? { origin } : {} } as any);
    const closes = (w: WebSocket) => new Promise<string>((res) => { w.onopen = () => res("open"); w.onerror = () => res("refused"); w.onclose = () => res("refused"); });
    expect(await closes(ws({ server: "ts" }))).toBe("refused");
    expect(await closes(ws({ server: "ts" }, "http://evil.example"))).toBe("refused");
    expect(await closes(ws({ server: "ts;rm -rf /" }, base))).toBe("refused");
    expect(await closes(ws({ server: "nope" }, base))).toBe("refused");
    expect(existsSync(pidFile)).toBe(false);

    // Install: foreign origin, wrong content type, an unknown id and a worktree without a workspace are all refused before anything runs
    const inst = (body: object, h: Record<string, string> = { origin: base }) => fetch(`${base}/lsp/install`, { method: "POST", headers: { "content-type": "application/json", ...h }, body: JSON.stringify({ ...JSON.parse(JSON.stringify(Object.fromEntries(new URLSearchParams(qs({}))))), ...body }) });
    expect((await inst({ server: "ts" }, { origin: "http://evil.example" })).status).toBe(403);
    expect((await fetch(`${base}/lsp/install`, { method: "POST", headers: { "content-type": "text/plain", origin: base }, body: "{}" })).status).toBe(415);
    expect((await inst({ server: "ts;rm -rf /" })).status).toBe(404);
    expect((await inst({ server: "ts", root: "worktree" })).status).toBe(404);

    // the real thing: one request in, the fake's answer out
    const w = ws({ server: "ts" }, base);
    const got = new Promise<any>((res) => { w.onmessage = (e) => res(JSON.parse(String(e.data))); });
    await new Promise((res) => (w.onopen = res as any));
    w.send(JSON.stringify({ jsonrpc: "2.0", id: 7, method: "initialize", params: {} }));
    expect(await got).toEqual({ jsonrpc: "2.0", id: 7, result: { echo: "initialize" } });
    const pid = Number(readFileSync(pidFile, "utf8"));
    expect(realpathSync(readFileSync(cwdFile, "utf8"))).toBe(realpathSync(project)); // started in the root
    const alive = (p: number) => { try { process.kill(p, 0); return true; } catch { return false; } };
    expect(alive(pid)).toBe(true);
    w.close();
    for (let i = 0; i < 60 && alive(pid); i++) await Bun.sleep(100);
    expect(alive(pid)).toBe(false);
  } finally { proc.kill(); rmSync(home, { recursive: true, force: true }); }
}, 30000);

test("no more than MAX_SERVERS run at once, and stop() ends them (G-04)", async () => {
  const run: NonNullable<ReturnType<typeof startServer>>[] = [];
  for (let i = 0; i < MAX_SERVERS; i++) { const r = startServer("sleep", ["30"], tmpdir(), () => {}, () => {}); expect(r).not.toBeNull(); run.push(r!); }
  expect(startServer("sleep", ["30"], tmpdir(), () => {}, () => {})).toBeNull();
  expect(serversRunning()).toBe(MAX_SERVERS);
  for (const r of run) r.stop();
  for (let i = 0; i < 60 && serversRunning() > 0; i++) await Bun.sleep(50);
  expect(serversRunning()).toBe(0);
  expect(startServer("definitely-not-a-program-xyz", [], tmpdir(), () => {}, () => {})).toBeNull();
});

test("the TypeScript server gets the tsserver that sits beside it, unless the page named one", () => {
  const init = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { rootUri: "file:///r" } });
  expect(JSON.parse(withTsserver(init, "/g/typescript/lib/tsserver.js")).params.initializationOptions.tsserver.path).toBe("/g/typescript/lib/tsserver.js");
  const own = JSON.stringify({ id: 1, method: "initialize", params: { initializationOptions: { tsserver: { path: "/mine" } } } });
  expect(JSON.parse(withTsserver(own, "/g/x")).params.initializationOptions.tsserver.path).toBe("/mine");
  const other = JSON.stringify({ id: 2, method: "textDocument/hover", params: { text: "initialize" } });
  expect(withTsserver(other, "/g/x")).toBe(other);
  expect(withTsserver(init, null)).toBe(init);
  expect(withTsserver("not json initialize", "/g/x")).toBe("not json initialize");
  const dir = mkdtempSync(join(tmpdir(), "kz-ts-"));
  try {
    mkdirSync(join(dir, "node_modules", "typescript", "lib"), { recursive: true }); mkdirSync(join(dir, "node_modules", ".bin"));
    writeFileSync(join(dir, "node_modules", "typescript", "lib", "tsserver.js"), "");
    writeFileSync(join(dir, "node_modules", ".bin", "tsls"), "");
    expect(tsserverBeside(join(dir, "node_modules", ".bin", "tsls"))).toBe(join(dir, "node_modules", "typescript", "lib", "tsserver.js"));
    expect(tsserverBeside(join(dir, "missing"))).toBeNull();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the Install button's command: only the table's, one at a time, honest about failure", async () => {
  const fake = (cmd: string[], bins: string[] = ["nothing-here"]) => ({ id: "fake", name: "Fake", exts: {}, bins, args: [], install: cmd.join(" "), cmd });
  const none = () => null, shOnly = (b: string) => (b === "sh" ? "/bin/sh" : null);
  const miss = await installServer(fake(["no-such-tool-xyz", "i"]), none);
  expect(miss.ok).toBe(false);
  expect(!miss.ok && miss.why).toContain("no-such-tool-xyz is not installed");
  const bad = await installServer(fake(["sh", "-c", "echo boom >&2; exit 3"]), shOnly);
  expect(!bad.ok && bad.why).toContain("exit 3");
  expect(bad.output).toContain("boom");
  const off = await installServer(fake(["sh", "-c", "exit 0"]), shOnly); // ran fine, program still not on PATH
  expect(!off.ok && off.why).toContain("not on the board's PATH");
  const good = await installServer(fake(["sh", "-c", "exit 0"], ["sh"]), shOnly);
  expect(good.ok).toBe(true);
  const slow = fake(["sh", "-c", "sleep 0.3"], ["sh"]);
  const [a, b] = [installServer(slow, shOnly), installServer(slow, shOnly)];
  expect(a).toBe(b); // a second click joins the first
  await a;
  for (const s of SERVERS) expect(s.cmd.length).toBeGreaterThan(1);
});
