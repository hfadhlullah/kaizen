// A board that stops or dies with agents running in their cards: the next board starts
// them again (once, after a crash) with their last screen, ends what they left behind,
// and with agent.keep_alive: tmux attaches to the same agent instead.
import { test, expect } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startPty, exitPty, killPty, ptyState, tmuxOk, tmuxName, tmuxAlive, killTmux, detachPty, attachPty, panePid, scopeCmd, writePty, cutOff } from "./pty.ts";
import { keepAlive } from "./state.ts";
import { processTable, treeRss } from "./resources.ts";

// A port the system hands out and nothing holds now. A random one in 20000-40000 can be an outgoing connection's port.
function freePort(): number {
  const s = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response("") });
  const p = s.port as number;
  s.stop(true);
  return p;
}

const root = realpathSync(mkdtempSync(join(tmpdir(), "kaizen-restart-")));
const posix = process.platform !== "win32";
const gone = async (pid: number) => { for (let i = 0; i < 100; i++) { try { process.kill(pid, 0); await Bun.sleep(30); } catch { return true; } } return false; };

test("agent.keep_alive: off unless the config chain says tmux", () => {
  const p = join(root, "keep");
  mkdirSync(join(p, ".kaizen"), { recursive: true });
  writeFileSync(join(p, ".kaizen", "config.yml"), "agent:\n  launch: card\n  # kept\n  keep_alive: tmux\n");
  expect(keepAlive(p)).toBe("tmux");
  writeFileSync(join(p, ".kaizen", "config.yml"), "agent.keep_alive: off\n");
  expect(keepAlive(p)).toBe("off");
});

// G-04: what the agent started goes with it, whether it is ended or ends by itself.
test.skipIf(!posix)("an ended card agent takes the processes it started with it", async () => {
  for (const [key, how] of [["kids-ended", "ended"], ["kids-exit", "exit"]] as const) {
    const pidFile = join(root, `${key}.child`);
    // nohup: the pty's hangup alone would not end it, as with a dev server.
    startPty(key, ["sh", "-c", `nohup sleep 300 >/dev/null 2>&1 & echo $! > ${pidFile}; read l; read l`], root);
    for (let i = 0; i < 100 && !existsSync(pidFile); i++) await Bun.sleep(20);
    const child = Number(readFileSync(pidFile, "utf8"));
    if (how === "ended") exitPty(key, 200);
    else { const { writePty } = await import("./pty.ts"); writePty(key, "a\r"); writePty(key, "b\r"); }
    for (let i = 0; i < 100 && ptyState(key)!.alive; i++) await Bun.sleep(30);
    expect(await gone(child)).toBe(true);
  }
});

// G-06: a kept agent outlives its client, a new client sees it, closing ends it; the
// user's own tmux server is never asked anything.
test.skipIf(!posix || !tmuxOk())("tmux keep-alive: detach keeps the agent, attach shows it, exit ends it", async () => {
  const name = tmuxName(`t${Date.now()}`), mark = join(root, "tmux.count");
  const pidFile = join(root, "kept.pid"), argsOf = (pid: number) => Bun.spawnSync(["ps", "-o", "args=", "-p", String(pid)]).stdout.toString();
  // The board's PATH reaches the agent even though the tmux server may be older than it.
  process.env.PATH = `/kz-path-mark:${process.env.PATH}`;
  startPty("kept", ["sh", "-c", `echo $PATH > ${mark}.path; i=0; while true; do i=$((i+1)); echo $i > ${mark}; echo tick$i; sleep 0.1; done`], root, pidFile, undefined, { tmux: name });
  process.env.PATH = process.env.PATH.replace("/kz-path-mark:", "");
  try {
    for (let i = 0; i < 100 && !existsSync(mark); i++) await Bun.sleep(30);
    expect(readFileSync(`${mark}.path`, "utf8")).toContain("/kz-path-mark");
    // The pid file holds the agent in the pane, so closeSessions knows it (isSession reads its args).
    for (let i = 0; i < 50 && Number(readFileSync(pidFile, "utf8")) !== panePid(name); i++) await Bun.sleep(30);
    expect(Number(readFileSync(pidFile, "utf8"))).toBe(panePid(name)!);
    expect(argsOf(panePid(name)!)).toContain("tick$i");
    expect(detachPty("kept")).toBe(true);
    for (let i = 0; i < 100 && ptyState("kept")!.alive; i++) await Bun.sleep(30);
    expect(ptyState("kept")!.alive).toBe(false);
    expect(tmuxAlive(name)).toBe(true);
    const before = Number(readFileSync(mark, "utf8"));
    await Bun.sleep(400);
    expect(Number(readFileSync(mark, "utf8"))).toBeGreaterThan(before);   // kept working with no client
    startPty("kept2", [], root, pidFile, undefined, { tmux: name, attach: true });
    let seen = "";
    attachPty("kept2", (d) => { if (d) seen += d; });
    for (let i = 0; i < 100 && !/tick\d+/.test(seen); i++) await Bun.sleep(30);
    expect(seen).toMatch(/tick\d+/);
    // Reattached: still the agent's PID, never the new client's.
    for (let i = 0; i < 50 && !argsOf(Number(readFileSync(pidFile, "utf8"))).includes("tick$i"); i++) await Bun.sleep(30);
    expect(argsOf(Number(readFileSync(pidFile, "utf8")))).toContain("tick$i");
    exitPty("kept2", 200);
    for (let i = 0; i < 100 && tmuxAlive(name); i++) await Bun.sleep(30);
    expect(tmuxAlive(name)).toBe(false);
    // Only kaizen's own server: the default socket never got this session.
    expect(Bun.spawnSync(["tmux", "has-session", "-t", `=${name}`], { stderr: "ignore" }).exitCode).not.toBe(0);
  } finally { killTmux(name); }
});

// G-01, G-02, G-09: the real board, stopped and killed, with a fake agent in a card.
test.skipIf(!posix)("a stopped or crashed board resumes its card agents, once after a crash, showing the last screen", async () => {
  const homeDir = join(root, "home"), proj = join(homeDir, "a"), st = join(proj, ".kaizen"), bin = join(root, "bin");
  for (const d of [st, join(homeDir, ".kaizen"), join(homeDir, ".claude"), bin]) mkdirSync(d, { recursive: true });
  writeFileSync(join(homeDir, ".kaizen", "projects"), proj + "\n");
  writeFileSync(join(st, "config.yml"), "agent:\n  default: claude\n  launch: card\n");
  writeFileSync(join(bin, "claude"), '#!/bin/sh\necho "args:$*"\nwhile read x; do echo "got:$x"; done\n', { mode: 0o755 });
  const repo = join(import.meta.dir, "..");
  const port = freePort(), at = `http://127.0.0.1:${port}`;
  let out = "";
  const board = () => {
    const p = Bun.spawn([process.execPath, join(repo, "cli", "install.ts"), "web", "--port", String(port), "--no-open", "--foreground"], {
      cwd: proj, stdout: "pipe", stderr: "ignore",
      env: { ...process.env, HOME: homeDir, USERPROFILE: homeDir, KAIZEN_HOME: repo, CLAUDE_CONFIG_DIR: join(homeDir, ".claude"),
        PATH: `${bin}:/usr/bin:/bin`, SHELL: "/bin/false", DISPLAY: "", WAYLAND_DISPLAY: "", TERMINAL: "", TMUX: "" },
    });
    (async () => { for await (const c of p.stdout) out += new TextDecoder().decode(c); })();
    return p;
  };
  const up = async () => { for (let i = 0; ; i++) { try { await fetch(at + "/state"); return; } catch { if (i > 150) throw new Error("board did not start"); await Bun.sleep(50); } } };
  const screen = async (key: string, re: RegExp) => {
    let seen = "";
    const ws = new WebSocket(`${at}/pty?key=${key}`.replace("http", "ws"), { headers: { origin: at } } as any);
    ws.onmessage = (e) => { seen += String(e.data); };
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
    for (let i = 0; i < 100 && !re.test(seen); i++) await Bun.sleep(30);
    ws.close();
    return seen;
  };
  const liveKey = async () => ((await (await fetch(at + "/state")).json()) as any).cards.find((c: any) => c.id === "r1")?.pty?.key as string | undefined;

  let b = board();
  try {
    await up();
    const r = await (await fetch(at + "/run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dir: st, text: "say hello" }) })).json() as any;
    expect(r.ok).toBe(true);
    // The run that launch became, in its build stage, with its conversation on disk.
    mkdirSync(join(st, "runs", "r1"), { recursive: true });
    writeFileSync(join(st, "runs", "r1", "00-request.md"), "say hello\n");
    writeFileSync(join(st, "runs", "r1", "state.json"), JSON.stringify({ id: "r1", stage: "build", awaiting: null }));
    const sid = JSON.parse(readFileSync(join(st, "sessions", r.pty + ".json"), "utf8")).sessionId;
    const tr = join(homeDir, ".claude", "projects", proj.replace(/[^A-Za-z0-9]/g, "-"));
    mkdirSync(tr, { recursive: true });
    writeFileSync(join(tr, sid + ".jsonl"), "{}\n");
    const ws = new WebSocket(`${at}/pty?key=${r.pty}`.replace("http", "ws"), { headers: { origin: at } } as any);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
    ws.send(JSON.stringify({ t: "i", d: "first-screen\r" }));
    await screen(r.pty, /got:first-screen/);
    const agent = Number(readFileSync(join(st, "sessions", r.pty + ".pid"), "utf8"));

    // An orderly stop (systemd, Ctrl-C): the agent is ended, the list and screen kept.
    b.kill("SIGTERM");
    await b.exited;
    expect(await gone(agent)).toBe(true);
    const list = JSON.parse(readFileSync(join(homeDir, ".kaizen", "resume-after-upgrade.json"), "utf8"));
    expect(list).toMatchObject({ crash: false, list: [{ key: r.pty, run: "r1" }] });

    b = board();
    await up();
    const k2 = await liveKey();
    expect(k2).toBeTruthy();
    const seen = await screen(k2!, new RegExp(`--resume ${sid}`));
    expect(seen).toMatch(/got:first-screen[\s\S]*board restarted · agent resumed[\s\S]*--resume/);
    expect(out).toMatch(/resumed r1/);

    // A crash: no stop runs, yet the list kept current while it ran resumes it once.
    await Bun.sleep(3500);
    b.kill("SIGKILL");
    await b.exited;
    expect(JSON.parse(readFileSync(join(homeDir, ".kaizen", "resume-after-upgrade.json"), "utf8")).crash).toBe(true);
    out = "";
    b = board();
    await up();
    expect(await liveKey()).toBeTruthy();
    expect(out).toMatch(/resumed r1/);
    // Dying again right after that resume: the next board leaves it on its Resume button.
    await Bun.sleep(3500);
    expect(JSON.parse(readFileSync(join(homeDir, ".kaizen", "resume-after-upgrade.json"), "utf8")).list[0].resumed).toBeGreaterThan(0);
    b.kill("SIGKILL");
    await b.exited;
    out = "";
    b = board();
    await up();
    await Bun.sleep(300);
    expect(out).toMatch(/not resuming r1/);
    expect(await liveKey()).toBeFalsy();
  } finally {
    b.kill("SIGKILL");
    // The fake agents of the killed boards: ended so nothing outlives the test.
    Bun.spawnSync(["pkill", "-f", `${bin}/claude`]);
  }
}, 40_000);

// Closing kaizen is not closing what was open in it: the + menu's shells and agents come back under the same keys (the
// pages' saved tabs name them by those), however long it was closed.
test.skipIf(process.platform !== "linux")("terminals and agents of the + menu come back after kaizen was closed for days", async () => {
  const homeDir = join(root, "home-tabs"), proj = join(homeDir, "a"), st = join(proj, ".kaizen"), sub = join(proj, "sub"), bin = join(root, "bin-tabs");
  for (const d of [st, sub, join(homeDir, ".kaizen"), join(homeDir, ".claude"), bin]) mkdirSync(d, { recursive: true });
  writeFileSync(join(homeDir, ".kaizen", "projects"), proj + "\n");
  for (const a of ["claude", "codex"]) writeFileSync(join(bin, a), '#!/bin/sh\necho "args:$*."\nwhile read x; do echo "got:$x"; done\n', { mode: 0o755 });
  // Not a login shell: this computer's own profile may print, or read what is typed, for seconds.
  writeFileSync(join(bin, "quiet-sh"), "#!/bin/sh\nexec /bin/sh\n", { mode: 0o755 });
  const repo = join(import.meta.dir, ".."), port = freePort(), at = `http://127.0.0.1:${port}`, file = join(homeDir, ".kaizen", "resume-after-upgrade.json");
  const board = async () => {
    const p = Bun.spawn([process.execPath, join(repo, "cli", "install.ts"), "web", "--port", String(port), "--no-open", "--foreground"], {
      cwd: proj, stdout: "ignore", stderr: "ignore",
      env: { ...process.env, HOME: homeDir, USERPROFILE: homeDir, KAIZEN_HOME: repo, CLAUDE_CONFIG_DIR: join(homeDir, ".claude"), CODEX_HOME: join(homeDir, ".codex"),
        PATH: `${bin}:/usr/bin:/bin`, SHELL: join(bin, "quiet-sh"), DISPLAY: "", WAYLAND_DISPLAY: "", TERMINAL: "", TMUX: "" },
    });
    for (let i = 0; ; i++) { try { await fetch(at + "/state"); return p; } catch { if (i > 150) throw new Error("board did not start"); await Bun.sleep(50); } }
  };
  const post = async (body: object) => (await fetch(at + "/shell", { method: "POST", headers: { "content-type": "application/json", origin: at }, body: JSON.stringify({ dir: st, ...body }) })).json() as any;
  // Types a line when given one, and reads the screen until it shows `re`.
  const screen = async (key: string, re: RegExp, type = "") => {
    let seen = "";
    const ws = new WebSocket(`${at}/pty?key=${key}`.replace("http", "ws"), { headers: { origin: at } } as any);
    ws.onmessage = (e) => { seen += String(e.data); };
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
    if (type) ws.send(JSON.stringify({ t: "i", d: type + "\r" }));
    for (let i = 0; i < 200 && !re.test(seen); i++) await Bun.sleep(30);
    ws.close();
    return seen;
  };
  let b = await board();
  try {
    const shell = await post({}), talked = await post({ agent: "claude", prompt: "first words" }), idle = await post({ agent: "claude" }), codex = await post({ agent: "codex" }), shut = await post({});
    await screen(shell.key, /in-\/.*\/sub/, `cd ${sub}; echo in-$PWD`);
    const sid = /--session-id ([\w-]+) .*first words/.exec(await screen(talked.key, /first words/))![1]!;
    const tr = join(homeDir, ".claude", "projects", proj.replace(/[^A-Za-z0-9]/g, "-"));
    mkdirSync(tr, { recursive: true });
    writeFileSync(join(tr, sid + ".jsonl"), "{}\n");
    const cid = crypto.randomUUID(), now = new Date(), day = join(homeDir, ".codex", "sessions", String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0"));
    mkdirSync(day, { recursive: true });
    writeFileSync(join(day, `rollout-x-${cid}.jsonl`), JSON.stringify({ timestamp: now.toISOString(), payload: { cwd: proj } }) + "\n" +
      JSON.stringify({ type: "event_msg", payload: { type: "user_message", message: "first question" } }) + "\n");
    const requestUrl = at + "/shell/request?key=" + codex.key;
    expect(await (await fetch(requestUrl)).json()).toEqual({ request: "first question" });
    expect((await fetch(requestUrl, { headers: { origin: "https://evil.example" } })).status).toBe(403);
    // Closed by the person: that one stays closed.
    await fetch(at + "/pty/exit", { method: "POST", headers: { "content-type": "application/json", origin: at }, body: JSON.stringify({ key: shut.key }) });
    for (let i = 0; i < 100 && ((await (await fetch(at + "/shells?dir=" + encodeURIComponent(st))).json()) as any[]).some((x) => x.key === shut.key); i++) await Bun.sleep(100);

    // Dragged into the Home window: listed there from now on, still the same running program.
    const move = (body: object, origin = at) => fetch(at + "/shell/move", { method: "POST", headers: { "content-type": "application/json", origin }, body: JSON.stringify(body) });
    const listed = async (q: string) => ((await (await fetch(at + "/shells?" + q)).json()) as any[]).map((x) => x.key);
    const here = "dir=" + encodeURIComponent(st), homeWs = join(homeDir, ".kaizen", "home");
    expect((await move({ key: talked.key, home: true }, "https://evil.example")).status).toBe(403);
    expect((await move({ key: "nope", home: true })).status).toBe(404);
    expect((await move({ key: talked.key, dir: "/elsewhere/.kaizen", ws: proj })).status).toBe(404);
    expect((await move({ key: talked.key, dir: st, ws: "/elsewhere" })).status).toBe(400);
    expect(await (await move({ key: talked.key, home: true })).json()).toMatchObject({ key: talked.key, dir: homeWs, run: "home" });
    expect(await listed(here)).not.toContain(talked.key);
    // There and back: a workspace takes it as one of its own.
    expect((await move({ key: idle.key, home: true })).status).toBe(200);
    expect(await (await move({ key: idle.key, dir: st, ws: proj })).json()).toMatchObject({ dir: st, ws: proj, run: `ws:${st}:${proj}` });
    expect(await listed(here)).toContain(idle.key);

    b.kill("SIGTERM");
    await b.exited;
    const saved = JSON.parse(readFileSync(file, "utf8"));
    expect(saved.crash).toBe(false);
    writeFileSync(file, JSON.stringify({ ...saved, at: Date.now() - 5 * 86_400_000 }));

    b = await board();
    const back = (await (await fetch(at + "/shells?dir=" + encodeURIComponent(st))).json()) as any[];
    expect(back.map((x) => x.key).sort()).toEqual([shell.key, idle.key, codex.key].sort());
    // The shell: its last screen, then a new prompt in the folder it was in.
    expect(await screen(shell.key, /now-\/.*\/sub/, "echo now-$PWD")).toMatch(/in-\/.*\/sub[\s\S]*opened again[\s\S]*now-\/.*\/sub/);
    // The agents: their own conversations (the one moved to Home too, found by the folder it began in), the first message not sent twice; one never talked to starts afresh.
    const claude = await screen(talked.key, /args:.*\./);
    expect(claude).toContain(`--resume ${sid}.`);
    expect(claude).not.toContain("first words");
    expect(await screen(codex.key, /args:.*\./)).toContain(`resume ${cid}.`);
    expect(await screen(idle.key, /opened again[\s\S]*args:.*\./)).not.toContain("--resume");
  } finally {
    b.kill("SIGKILL");
    Bun.spawnSync(["pkill", "-f", `${bin}/`]);
  }
}, 60_000);

// A dev board next to the app, on the same home folder: what the app has open is not left over from a crash.
test.skipIf(process.platform !== "linux")("a second board starts nothing while the board whose agents are listed still runs", async () => {
  const homeDir = join(root, "home-beside"), proj = join(homeDir, "a"), st = join(proj, ".kaizen"), bin = join(root, "bin-beside"), starts = join(homeDir, "starts");
  for (const d of [st, join(homeDir, ".kaizen"), join(homeDir, ".claude"), bin]) mkdirSync(d, { recursive: true });
  writeFileSync(join(homeDir, ".kaizen", "projects"), proj + "\n");
  writeFileSync(join(bin, "claude"), `#!/bin/sh\necho x >> "${starts}"\nwhile read x; do :; done\n`, { mode: 0o755 });
  const repo = join(import.meta.dir, ".."), file = join(homeDir, ".kaizen", "resume-after-upgrade.json"), count = () => { try { return readFileSync(starts, "utf8").split("x").length - 1; } catch { return 0; } };
  const board = async (port: number) => {
    const p = Bun.spawn([process.execPath, join(repo, "cli", "install.ts"), "web", "--port", String(port), "--no-open", "--foreground"], {
      cwd: proj, stdout: "ignore", stderr: "ignore",
      env: { ...process.env, HOME: homeDir, USERPROFILE: homeDir, KAIZEN_HOME: repo, CLAUDE_CONFIG_DIR: join(homeDir, ".claude"),
        PATH: `${bin}:/usr/bin:/bin`, SHELL: "/bin/false", DISPLAY: "", WAYLAND_DISPLAY: "", TERMINAL: "", TMUX: "" },
    });
    for (let i = 0; ; i++) { try { await fetch(`http://127.0.0.1:${port}/state`); return p; } catch { if (i > 150) throw new Error("board did not start"); await Bun.sleep(50); } }
  };
  const port = freePort(), at = `http://127.0.0.1:${port}`, all: Bun.Subprocess[] = [];
  try {
    const first = await board(port); all.push(first);
    await fetch(at + "/shell", { method: "POST", headers: { "content-type": "application/json", origin: at }, body: JSON.stringify({ dir: st, agent: "claude" }) });
    for (let i = 0; i < 120 && !existsSync(file); i++) await Bun.sleep(50);
    expect(JSON.parse(readFileSync(file, "utf8"))).toMatchObject({ crash: true, board: { pid: first.pid } });
    const second = await board(freePort()); all.push(second);
    await Bun.sleep(500);
    expect(count()).toBe(1);
    second.kill("SIGTERM"); await second.exited;
    // The first board's list is as it was; once that board died, the next one does bring its agent back.
    expect(JSON.parse(readFileSync(file, "utf8")).board.pid).toBe(first.pid);
    first.kill("SIGKILL"); await first.exited;
    all.push(await board(freePort()));
    for (let i = 0; i < 60 && count() < 2; i++) await Bun.sleep(50);
    expect(count()).toBe(2);
  } finally {
    for (const p of all) p.kill("SIGKILL");
    Bun.spawnSync(["pkill", "-f", `${bin}/`]);
  }
}, 60_000);

// A computer shutting down ends terminals and board together.
test.skipIf(!posix)("a terminal ended from outside a moment ago still counts as open; one kaizen closed, or that ended by itself, does not", async () => {
  for (const [k, cmd] of [["cut-term", "sleep 60"], ["cut-shut", "sleep 60"], ["cut-done", "exit 0"]] as const) startPty(k, ["sh", "-c", cmd], root);
  expect(cutOff("cut-term")).toBe(false);
  process.kill(ptyState("cut-term")!.pid, "SIGTERM");
  killPty("cut-shut");
  for (let i = 0; i < 100 && ["cut-term", "cut-shut", "cut-done"].some((k) => ptyState(k)!.alive); i++) await Bun.sleep(20);
  expect(["cut-term", "cut-shut", "cut-done"].map(cutOff)).toEqual([true, false, false]);
});

// A phone reaches the board through a proxy pinned to its port, so the board an update
// starts has to outwait the old one instead of walking to the next port.
test.skipIf(!posix || !Bun.which("lsof"))("a new board takes over the port of a board slow to stop", async () => {
  const port = freePort();
  const home = join(root, "takeover");
  mkdirSync(home, { recursive: true });
  const script = join(home, "old.ts");
  writeFileSync(script, `Bun.serve({ hostname: "127.0.0.1", port: ${port}, fetch: () => new Response("old", { headers: { "x-kaizen-version": "0.0.0" } }) });
process.on("SIGTERM", () => setTimeout(() => process.exit(0), 1500));
console.log("up");`);
  const old = Bun.spawn([process.execPath, script], { stdout: "pipe" });
  await new Response(old.stdout).body!.getReader().read();
  mkdirSync(join(home, ".claude"), { recursive: true }); // an agent, or `kaizen web` stops at its no-agent notice
  const fresh = Bun.spawn([process.execPath, join(import.meta.dir, "install.ts"), "web", "--port", String(port), "--no-open", "--foreground"], {
    cwd: home, env: { ...process.env, HOME: home, USERPROFILE: home }, stdin: "ignore", stdout: "ignore", stderr: "ignore",
  });
  try {
    let version: string | null = null;
    for (let i = 0; i < 60 && (!version || version === "0.0.0"); i++) {
      await Bun.sleep(200);
      version = await fetch(`http://127.0.0.1:${port}/`).then((r) => r.headers.get("x-kaizen-version"), () => null);
    }
    expect(version).toBe(JSON.parse(readFileSync(join(import.meta.dir, "..", "package.json"), "utf8")).version);
  } finally { fresh.kill("SIGKILL"); old.kill("SIGKILL"); }
}, 20000);

test.skipIf(!posix)("a session just started is asked to end before it is killed, and one that will not go is killed", async () => {
  const mark = join(root, "asked"), up = (n: string) => join(root, n + ".up");
  startPty("polite", ["bash", "-c", `trap 'echo yes > ${mark}; exit 0' TERM; touch ${up("polite")}; while :; do sleep 0.05; done`], root);
  startPty("deaf", ["bash", "-c", `trap '' TERM HUP; touch ${up("deaf")}; while :; do sleep 0.05; done`], root);
  for (let i = 0; i < 100 && !(existsSync(up("polite")) && existsSync(up("deaf"))); i++) await Bun.sleep(20);
  killPty("polite"); killPty("deaf");
  for (let i = 0; i < 150 && (ptyState("polite")?.alive || ptyState("deaf")?.alive); i++) await Bun.sleep(20);
  expect(readFileSync(mark, "utf8").trim()).toBe("yes");
  expect([ptyState("polite")?.alive, ptyState("deaf")?.alive]).toEqual([false, false]);
});

test("killPty ends the terminal's whole group at once, and only that terminal", async () => {
  if (!posix) return;
  const file = (n: string) => join(root, n + ".pid");
  for (const k of ["kill-a", "kill-b"]) startPty(k, ["sh", "-c", `sleep 300 & echo $! > ${file(k)}; wait`], root);
  for (let i = 0; i < 100 && !(existsSync(file("kill-a")) && existsSync(file("kill-b"))); i++) await Bun.sleep(20);
  const a = Number(readFileSync(file("kill-a"), "utf8")), b = Number(readFileSync(file("kill-b"), "utf8"));
  expect(killPty("kill-a")).toBe(true);
  expect(await gone(a)).toBe(true);
  expect(() => process.kill(b, 0)).not.toThrow();
  expect(killPty("no-such")).toBe(false);
  killPty("kill-b");
  expect(await gone(b)).toBe(true);
});

test.skipIf(!posix || !tmuxOk())("a tmux-kept terminal is measured from its pane and killed with its session", async () => {
  const name = tmuxName("res-" + process.pid);
  startPty("res-tmux", ["sleep", "60"], root, undefined, undefined, { tmux: name });
  let pane: number | null = null;
  for (let i = 0; i < 100 && !(pane = panePid(name)); i++) await Bun.sleep(30);
  expect(pane).toBeGreaterThan(0);
  expect(treeRss((await processTable())!, [pane!])).toBeGreaterThan(0);
  expect(killPty("res-tmux")).toBe(true);
  for (let i = 0; i < 100 && tmuxAlive(name); i++) await Bun.sleep(30);
  expect(tmuxAlive(name)).toBe(false);
});

// Under a systemd unit the board's cgroup is the unit's, and stopping the unit killed the
// tmux server it had started. The client starts in a scope of its own, so a server it
// starts lands there too, outside the board's unit.
test.skipIf(!posix || !tmuxOk() || !scopeCmd().length)("a tmux-kept agent starts outside the board's cgroup", async () => {
  const name = tmuxName("scope-" + process.pid);
  const pid = startPty("scope-tmux", ["sleep", "60"], root, undefined, undefined, { tmux: name });
  const cg = (p: number | string) => readFileSync(`/proc/${p}/cgroup`, "utf8").trim();
  try {
    for (let i = 0; i < 100 && !panePid(name); i++) await Bun.sleep(30);
    expect(cg(pid)).not.toBe(cg("self"));
    expect(cg(pid)).toMatch(/run-[^/]*\.scope$/);
  } finally { killPty("scope-tmux"); }
});

// The alternate screen tmux draws on has no scrollback: the wheel (or a phone swipe, sent
// as one) has to scroll tmux's own history, which keeps a burst of output whole.
test.skipIf(!posix || !tmuxOk())("a wheel in a tmux-kept card scrolls tmux's history", async () => {
  const name = tmuxName("wheel-" + process.pid);
  const show = (f: string) => Bun.spawnSync(["tmux", "-L", "kaizen", "-f", "/dev/null", "display-message", "-p", "-t", `=${name}:`, f]).stdout.toString().trim();
  startPty("wheel-tmux", ["sh", "-c", "seq 1 3000; sleep 60"], root, undefined, undefined, { tmux: name });
  try {
    for (let i = 0; i < 100 && Number(show("#{history_size}")) < 2900; i++) await Bun.sleep(30);
    expect(Number(show("#{history_size}"))).toBeGreaterThan(2900);   // above tmux's default 2000
    expect(show("#{mouse}")).toBe("1");
    writePty("wheel-tmux", "\x1b[<64;10;10M");                       // SGR wheel up
    for (let i = 0; i < 100 && show("#{pane_in_mode}") !== "1"; i++) await Bun.sleep(30);
    expect(show("#{pane_in_mode}")).toBe("1");
  } finally { killPty("wheel-tmux"); }
});
