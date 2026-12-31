// The in-card agent (agent.launch: card): the setting, and the real board running a
// fake agent in a pseudo-terminal, reached only from its own origin.
import { test, expect } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, realpathSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeSessions, readSessions, sweepSessions } from "./state.ts";
import { resizePty, usePty, leavePty, clickEnv, loginEnv, startPty, writePty, submitPty, attachPty, withoutQueries, replayOf, killPty, ptyState, exitPty, lastLine, workSign, frames, trustKey, yesOf, asking as asks } from "./pty.ts";
import { conptyHost, innerCommand, resizeSeq } from "./conpty.ts";

const root = realpathSync(mkdtempSync(join(tmpdir(), "kaizen-pty-")));

test.skipIf(process.platform === "win32")("the board runs the agent in the card: output, input, origin check, and closing", async () => {
  const homeDir = join(root, "home"), proj = join(homeDir, "a"), st = join(proj, ".kaizen"), bin = join(root, "bin");
  for (const d of [st, join(homeDir, ".kaizen"), join(homeDir, ".claude"), bin]) mkdirSync(d, { recursive: true });
  writeFileSync(join(homeDir, ".kaizen", "projects"), proj + "\n");
  writeFileSync(join(st, "config.yml"), "agent:\n  default: claude\n  launch: card\n");
  writeFileSync(join(st, "inbox.md"), "# Inbox\n\n- open: say hello\n");
  // A stand-in for Claude Code: says how it was called, then echoes each line it is sent.
  writeFileSync(join(bin, "claude"), '#!/bin/sh\necho "args:$*"; echo "⏺ reply ready"\nwhile read x; do echo "got:$x"; done\n', { mode: 0o755 });
  // Started as a launcher starts it: a bare PATH, the agent reachable only through
  // the PATH the user's login shell builds.
  const sh = join(root, "loginsh");
  writeFileSync(sh, `#!/bin/sh\nPATH=${bin}:$PATH exec /bin/sh -c "$4"\n`, { mode: 0o755 });
  const port = 20000 + Math.floor(Math.random() * 20000);
  const repo = join(import.meta.dir, "..");
  const proc = Bun.spawn([process.execPath, join(repo, "cli", "install.ts"), "web", "--port", String(port), "--no-open", "--foreground"], {
    cwd: proj, stdout: "ignore", stderr: "ignore",
    env: { ...process.env, HOME: homeDir, USERPROFILE: homeDir, KAIZEN_HOME: repo, CLAUDE_CONFIG_DIR: join(homeDir, ".claude"),
      PATH: "/usr/bin:/bin", KAIZEN_WEB_HOSTS: "remote.ts.net", SHELL: sh, DISPLAY: "", WAYLAND_DISPLAY: "", TERMINAL: "", TMUX: "" },
  });
  try {
    const at = `http://127.0.0.1:${port}`;
    for (let i = 0; ; i++) { try { await fetch(at + "/state"); break; } catch { if (i > 100) throw new Error("board did not start"); await Bun.sleep(50); } }

    // G-02: no terminal window anywhere (none could be found), yet the launch worked.
    const r = await (await fetch(at + "/run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dir: st, text: "say hello" }) })).json() as any;
    expect(r.ok).toBe(true);
    expect(r.pty).toMatch(/^[\w-]+$/);
    const card = ((await (await fetch(at + "/state")).json()) as any).cards.find((c: any) => c.text === "say hello");
    expect(card.pty).toMatchObject({ key: r.pty, alive: true, asking: false, all: [r.pty] });

    // The agent's output line goes to a viewer on this machine only, never a tailnet host; nothing typed is in it.
    const agentsOf = async (h?: string) => ((await (await fetch(at + "/state", { headers: h ? { host: h, "tailscale-user-login": "me@example.com" } : {} })).json()) as any).agents;
    // The stand-in prints it a moment after the launch: a slow runner (macOS CI) can ask first, so wait for it (up to 5 s).
    for (let i = 0; i < 100 && (await agentsOf())[0]?.last !== "reply ready"; i++) await Bun.sleep(50);
    expect((await agentsOf())[0].last).toBe("reply ready");
    const far = (await agentsOf("remote.ts.net"))[0];
    expect(far.key).toBe(r.pty);
    expect(far.last).toBeUndefined();
    // Host 127.0.0.1 behind a proxy (tailscale serve adds these headers) gets no line either.
    for (const h of ["x-forwarded-for", "tailscale-user-login"]) {
      const via = ((await (await fetch(at + "/state", { headers: { [h]: "100.64.0.9" } })).json()) as any).agents[0];
      expect(via.last).toBeUndefined();
    }

    // G-01: no Origin, a foreign one, and another local port are all refused.
    const url = `${at}/pty?key=${r.pty}`, up = { upgrade: "websocket", connection: "Upgrade", "sec-websocket-version": "13", "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==" };
    expect((await fetch(url, { headers: up })).status).toBe(403);
    expect((await fetch(url, { headers: { ...up, origin: "https://evil.example" } })).status).toBe(403);
    expect((await fetch(url, { headers: { ...up, origin: `http://127.0.0.1:${port + 1}` } })).status).toBe(403);
    expect((await fetch(`${at}/pty?key=nope`, { headers: { ...up, origin: at } })).status).toBe(404);

    // The board's own origin: the screen so far, then typing goes through.
    let seen = "";
    const ws = new WebSocket(url.replace("http", "ws"), { headers: { origin: at } } as any);
    const closed = new Promise((ok) => { ws.onclose = ok; });
    ws.onmessage = (e) => { seen += String(e.data); };
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
    const until = async (re: RegExp) => { for (let i = 0; i < 100 && !re.test(seen); i++) await Bun.sleep(30); expect(seen).toMatch(re); };
    await until(/args:.*--session-id [\w-]+ .*\/kaizen say hello/);
    ws.send(JSON.stringify({ t: "r", c: 100, r: 30 }));
    ws.send(JSON.stringify({ t: "i", d: "ping\r" }));
    await until(/got:ping/);

    // G-03: the session record is the usual one, its PID file the agent's own, so a
    // run that owns it closes it like a terminal launch.
    const [s] = readSessions(st);
    expect(s!.cmd).toBe("claude");
    const pid = Number(readFileSync(join(st, "sessions", s!.key + ".pid"), "utf8"));
    expect(process.kill(pid, 0)).toBe(true);
    mkdirSync(join(st, "runs", "r1"), { recursive: true });
    writeFileSync(join(st, "runs", "r1", "00-request.md"), "say hello\n");
    expect(closeSessions(st, "r1")).toBe(1);
    // The page tells an agent that ended from a board that went away by this reason.
    expect(((await closed) as CloseEvent).reason).toBe("ended");
    expect(existsSync(join(st, "sessions", s!.key + ".pid"))).toBe(false);
    let gone = false;
    for (let i = 0; i < 50 && !gone; i++) { try { process.kill(pid, 0); await Bun.sleep(30); } catch { gone = true; } }
    expect(gone).toBe(true);

    // Resume: refused while the run waits on a decision, then the run's own conversation
    // continues in a new in-card session, and a second press is refused while it lives.
    const resume = async () => { const x = await fetch(at + "/resume", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dir: st, id: "r1" }) }); return { status: x.status, ...(await x.json() as any) }; };
    writeFileSync(join(st, "runs", "r1", "state.json"), JSON.stringify({ id: "r1", stage: "plan", awaiting: "approvals.plan" }));
    expect((await resume()).status).toBe(409);
    writeFileSync(join(st, "runs", "r1", "state.json"), JSON.stringify({ id: "r1", stage: "build", awaiting: null }));
    // Claude resumes by id only when the conversation's transcript is on disk.
    const tr = join(homeDir, ".claude", "projects", proj.replace(/[^A-Za-z0-9]/g, "-"));
    mkdirSync(tr, { recursive: true });
    writeFileSync(join(tr, s!.sessionId + ".jsonl"), "{}\n");
    const again = await resume();
    expect(again).toMatchObject({ status: 200, ok: true });
    seen = "";
    const ws2 = new WebSocket(`${at}/pty?key=${again.pty}`.replace("http", "ws"), { headers: { origin: at } } as any);
    ws2.onmessage = (e) => { seen += String(e.data); };
    await new Promise((ok, no) => { ws2.onopen = ok; ws2.onerror = no; });
    await until(new RegExp(`args:.*--resume ${s!.sessionId} .*/kaizen run r1: continue`));
    expect((await resume()).status).toBe(409);

    // Its agent ended while the run waits on a decision: the conversation reopens with
    // nothing sent to it. With no conversation on disk, a done run is refused, never a blank session.
    const ended2 = new Promise((ok) => { ws2.onclose = ok; });
    expect(closeSessions(st, "r1")).toBe(1);
    await ended2;
    writeFileSync(join(st, "runs", "r1", "state.json"), JSON.stringify({ id: "r1", stage: "plan", awaiting: "approvals.plan" }));
    const quiet = await resume();
    expect(quiet).toMatchObject({ status: 200, ok: true });
    seen = "";
    const ws3 = new WebSocket(`${at}/pty?key=${quiet.pty}`.replace("http", "ws"), { headers: { origin: at } } as any);
    ws3.onmessage = (e) => { seen += String(e.data); };
    await new Promise((ok, no) => { ws3.onopen = ok; ws3.onerror = no; });
    await until(new RegExp(`args:.*--resume ${s!.sessionId}`));
    expect(seen).not.toMatch(/\/kaizen\s/);   // no opening prompt (the settings path may hold "kaizen")
    const ended3 = new Promise((ok) => { ws3.onclose = ok; });
    expect(closeSessions(st, "r1")).toBe(1);
    await ended3;
    rmSync(join(tr, s!.sessionId + ".jsonl"));
    writeFileSync(join(st, "runs", "r1", "state.json"), JSON.stringify({ id: "r1", stage: "done", awaiting: null }));
    expect(await resume()).toMatchObject({ status: 409, error: "no conversation of this run to resume" });
  } finally { proc.kill(); await proc.exited; }
}, 30_000);

test.skipIf(process.platform === "win32")("a board started from a launcher takes the login shell's PATH and exports, not its own bare ones", () => {
  const bin = join(root, "shells");
  mkdirSync(bin, { recursive: true });
  // A profile that greets on stdout before the environment, as many do.
  writeFileSync(join(bin, "fakesh"), '#!/bin/sh\necho "welcome back"\n[ "$1 $2 $3" = "-l -i -c" ] || exit 9\nFROM_PROFILE=yes PATH=/opt/brew/bin:$PATH PWD=/elsewhere exec /bin/sh -c "$4"\n', { mode: 0o755 });
  writeFileSync(join(bin, "badsh"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  const e = loginEnv(join(bin, "fakesh"))!;
  expect(e.FROM_PROFILE).toBe("yes");
  expect(e.PATH.split(":")[0]).toBe("/opt/brew/bin");
  expect(loginEnv(join(bin, "badsh"))).toBeNull();
  expect(loginEnv(join(bin, "missing"))).toBeNull();
  // Into a process started with a launcher's bare PATH and its own setting: the
  // board's PATH first, the profile's added after it, the board's own variable not overridden,
  // the shell's PWD not taken.
  const pty = JSON.stringify(join(import.meta.dir, "pty.ts"));
  const out = Bun.spawnSync([process.execPath, "-e", `import { adoptLoginEnv } from ${pty}; adoptLoginEnv(); console.log(JSON.stringify([process.env.PATH, process.env.FROM_PROFILE, process.env.KEEP, process.env.PWD]))`], {
    env: { SHELL: join(bin, "fakesh"), PATH: "/usr/bin:/bin", KEEP: "mine", FROM_PROFILE: undefined as any, HOME: root },
  }).stdout.toString();
  const [path, from, keep, pwd] = JSON.parse(out);
  expect(path.split(":").slice(0, 3)).toEqual(["/usr/bin", "/bin", "/opt/brew/bin"]);
  expect([from, keep]).toEqual(["yes", "mine"]);
  expect(pwd).not.toBe("/elsewhere");
});

test.skipIf(process.platform === "win32")("the sweep leaves a done run's agent running", async () => {
  const st = join(root, "typed", ".kaizen"), ses = join(st, "sessions"), runDir = join(st, "runs", "r1");
  mkdirSync(ses, { recursive: true });
  mkdirSync(runDir, { recursive: true });
  writeFileSync(join(st, "config.yml"), "agent:\n  close: on\n");
  writeFileSync(join(runDir, "state.json"), JSON.stringify({ id: "r1", stage: "done", awaiting: null }));
  utimesSync(join(runDir, "state.json"), new Date(0), new Date(0));
  writeFileSync(join(ses, "idle.json"), JSON.stringify({ run: "r1", text: "x", cmd: "sh", sessionId: null, started: 0 }));
  const idle = startPty("idle", ["sh", "-c", "while read l; do echo got:$l; done"], root, join(ses, "idle.pid"));
  await Bun.sleep(200);
  sweepSessions(st);
  await Bun.sleep(200);
  expect(() => process.kill(idle, 0)).not.toThrow();
  process.kill(idle, "SIGTERM");
});

test.skipIf(process.platform === "win32")("exitPty types /exit, and ends an agent that ignores it", async () => {
  const wait = async (k: string) => { for (let i = 0; i < 100 && ptyState(k)!.alive; i++) await Bun.sleep(30); return ptyState(k)!.alive; };
  startPty("polite", ["sh", "-c", "while read l; do case $l in */exit*) exit 0;; esac; done"], root);
  expect(exitPty("polite", 60_000)).toBe(true);
  expect(await wait("polite")).toBe(false);
  startPty("stubborn", ["sh", "-c", "trap '' INT; while read l; do :; done"], root);
  await Bun.sleep(100);
  exitPty("stubborn", 300);
  expect(await wait("stubborn")).toBe(false);
  expect(exitPty("stubborn")).toBe(false);
});

test("asking: Claude Code and Codex prompts count as a question, ordinary output does not", async () => {
  const { asking } = await import("./pty.ts");
  expect(asking("\x1b[1mWould you like to run the following command?\x1b[0m")).toBe(true);
  expect(asking("What behavior do you want?\r\n\x1b[36m❯ 1. Retry with backoff\x1b[0m\r\n  2. Fail\r\n  4. Type something.")).toBe(true);
  // Claude Code's read-outside-the-folder prompt as the terminal sends it: colour codes between the arrow and "1." leave three spaces
  // once stripped, and none of the older phrases are in it (2026-11-16: the task page never showed Allow / Deny for it).
  const outside = "\x1b[1mRead outside the working directories\x1b[0m\r\nRead(/h/kaizen/skills/kaizen/spec.md)\r\nAllow this read outside the working directories?\r\n\x1b[38;2;177;185;249m❯ \x1b[39m\x1b[38;2;153;153;153m1. \x1b[39mYes, and keep allowing any reads outside the working directories\r\n  2. No, and block reads outside the working directories from now on\r\n  3. No, and ask again next time\r\n  4. Yes, but ask again next time\r\nEsc to cancel";
  expect(asking(outside)).toBe(true);
  expect(asking("\x1b[34m❯\x1b[39m\x1b[2m1.\x1b[22m Yes\r\n  2. No")).toBe(true);              // only the option list, no words
  expect(asking(outside + "\r\n\x1b[2K✻ Reading… (3s · ↓ 120 tokens)")).toBe(false);           // answered: the working line comes after
  expect(asking("Do you want to make this edit to cli/pty.ts?")).toBe(true);
  expect(asking("Reading cli/pty.ts\r\n\x1b[2K✻ Thinking… 1. step one done")).toBe(false);
  // Answered: the working line drawn after the question clears it.
  expect(asking("Do you want to make this edit?\r\n\x1b[2K✻ Contemplating… (1m 4s · ↓ 4.4k tokens)")).toBe(false);
  expect(asking("Would you like to run the following command?\r\n• Working (12s • esc to interrupt)")).toBe(false);
  expect(asking("Do you want to proceed?\r\n⠋ Reading files (esc to cancel, 4s)")).toBe(false);
  expect(asking("Do you want to proceed?\r\n  esc interrupt")).toBe(false);
  expect(asking("Do you want to proceed?\r\n❯ 1. Yes\r\n  2. No\r\n\r\nEsc to cancel · Tab to amend")).toBe(true);
  expect(asking("✻ Thinking… (3s · esc to interrupt)\r\nDo you want to proceed?\r\n❯ 1. Yes")).toBe(true);
});

// Recorded from Claude Code 2.1.358: no numbers, "No, exit" first.
const TRUST_NO = "\x1b[1mTrust this folder?\x1b[m\r\n\r\n \x1b[38;2;177;185;249m❯ \x1b[4GNo, exit\x1b[m\r\n   Yes, I trust this folder\r\n\r\n enter to confirm · \x1b[21Gesc to cancel";
const TRUST_YES = "\x1b[4A   No, exit\r\n \x1b[38;2;177;185;249m❯ \x1b[4GYes, I trust this folder\x1b[m";
test("trust screen: counts as a question, and the key for it is Down on No, Enter on Yes", async () => {
  const { asking } = await import("./pty.ts");
  expect(asking(TRUST_NO)).toBe(true);
  expect(trustKey(TRUST_NO)).toBe("\x1b[B");
  expect(trustKey(TRUST_NO + TRUST_YES)).toBe("\r");
  expect(trustKey("Do you want to proceed?\r\n❯ 1. Yes\r\n  2. No, exit")).toBe(null);
});

test.skipIf(process.platform === "win32")("startPty trust: answers the trust screen with yes, once, and only when asked to", async () => {
  const log = join(root, "trust.log"), script = join(root, "trust.ts");
  writeFileSync(script, `import { appendFileSync } from "node:fs";
process.stdin.setRawMode(true);
process.stdin.on("data", (d) => { const k = JSON.stringify(d.toString()); appendFileSync(process.argv[2], k + "\\n"); if (k.endsWith('[B"')) process.stdout.write(${JSON.stringify(TRUST_YES)}); });
process.stdout.write(${JSON.stringify(TRUST_NO)});`);
  startPty("trust-yes", [process.execPath, script, log], root, undefined, undefined, { trust: true });
  startPty("trust-ask", [process.execPath, script, log + "2"], root);
  await Bun.sleep(3000);
  expect(readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l))).toEqual(["\x1b[B", "\r"]);
  expect(ptyState("trust-yes")!.asking).toBe(false);
  expect(existsSync(log + "2")).toBe(false);
  expect(ptyState("trust-ask")!.asking).toBe(true);
  killPty("trust-yes"); killPty("trust-ask");
});

test("Windows ConPTY host: resize travels in-band, the agent command survives quotes and newlines", () => {
  expect(resizeSeq(100, 40)).toBe("\x1b]kzr;100;40\x07");
  const line = innerCommand("C:\\ps.exe", ["claude", "it's\nhere"]);
  const enc = line.split(" ").pop()!;
  expect(line.startsWith('"C:\\ps.exe" -NoProfile -ExecutionPolicy Bypass -EncodedCommand ')).toBe(true);
  expect(Buffer.from(enc, "base64").toString("utf16le")).toBe("& 'claude' 'it''s\nhere'");
  const quoted = innerCommand("C:\\ps.exe", ["agy.exe", "-i", 'say "hi"']);
  expect(Buffer.from(quoted.split(" ").pop()!, "base64").toString("utf16le")).toBe('& \'agy.exe\' \'-i\' \'say \\"hi\\"\'');
  // The host script decodes to PowerShell carrying the C# whole.
  expect(Buffer.from(conptyHost(), "base64").toString("utf16le")).toContain("CreatePseudoConsole");
});

test.skipIf(process.platform !== "win32")("on Windows a card agent runs in a pseudo console and takes typed input", async () => {
  const key = `win-${Date.now()}`;
  const out: string[] = [];
  startPty(key, ["cmd.exe", "/q", "/k", "echo ready"], root);
  attachPty(key, (d) => { if (d) out.push(d); });
  const until = async (re: RegExp) => { for (let i = 0; i < 300 && !re.test(out.join("")); i++) await Bun.sleep(100); return out.join(""); };
  expect(await until(/ready/)).toContain("ready");
  writePty(key, "echo typed-%OS%\r");
  expect(await until(/typed-Windows_NT/)).toContain("typed-Windows_NT");
  writePty(key, "exit\r");
  for (let i = 0; i < 100 && ptyState(key)?.alive; i++) await Bun.sleep(100);
  expect(ptyState(key)?.alive).toBe(false);
}, 60_000);

test.skipIf(process.platform !== "win32")("on Windows an interactive shell starts in its cwd even if profile navigates home", async () => {
  const { powershellExe } = await import("./state.ts");
  const key = `win-cwd-${Date.now()}`;
  const out: string[] = [];
  const testDir = join(root, "test-proj");
  mkdirSync(testDir, { recursive: true });
  startPty(key, [powershellExe()], testDir);
  attachPty(key, (d) => { if (d) out.push(d); });
  const until = async (re: RegExp) => { for (let i = 0; i < 300 && !re.test(out.join("")); i++) await Bun.sleep(100); return out.join(""); };
  expect(await until(new RegExp(testDir.replace(/[\\/]/g, "[\\\\/]"), "i"))).toContain("test-proj");
  writePty(key, "exit\r");
  for (let i = 0; i < 100 && ptyState(key)?.alive; i++) await Bun.sleep(100);
  expect(ptyState(key)?.alive).toBe(false);
}, 60_000);

test.skipIf(process.platform === "win32")("submit: Enter reaches the agent on its own, not in the text's burst", async () => {
  const key = "submit-" + Date.now(), log = join(root, "chunks-" + key), script = join(root, "chunks.js");
  writeFileSync(script, `process.stdin.setRawMode(true); process.stdin.on("data", (d) => require("fs").appendFileSync(${JSON.stringify(log)}, JSON.stringify(d.toString()) + "\\n")); console.log("ready");`);
  const out: string[] = [];
  startPty(key, [process.execPath, script], root);
  attachPty(key, (d) => { if (d) out.push(d); });
  for (let i = 0; i < 100 && !out.join("").includes("ready"); i++) await Bun.sleep(50);
  submitPty(key, "hello", 100);
  let chunks = "";
  for (let i = 0; i < 40 && !chunks.includes("\\r"); i++) { await Bun.sleep(50); try { chunks = readFileSync(log, "utf8"); } catch { /* not yet */ } }
  expect(chunks.trim().split("\n").map((l) => JSON.parse(l))).toEqual(["hello", "\r"]);
  exitPty(key, 100);
});

test("busy: on while the agent draws its working line, off once it goes quiet; other output is not work", async () => {
  const key = "busy-" + Date.now();
  startPty(key, ["sh", "-c", "for i in 1 2 3 4 5 6; do echo 'Thinking (3s · esc to interrupt)'; sleep 0.1; done; read l"], root);
  // ConPTY delivers the first line later than a Unix pty.
  for (let i = 0; i < 30 && !ptyState(key)!.busy; i++) await Bun.sleep(50);
  expect(ptyState(key)!.busy).toBe(true);
  await Bun.sleep(2600);
  expect(ptyState(key)).toMatchObject({ alive: true, busy: false });
  exitPty(key);
  const idle = "idle-" + Date.now();
  startPty(idle, ["sh", "-c", "for i in 1 2 3 4 5 6; do echo statusline; sleep 0.1; done; read l"], root);
  await Bun.sleep(250);
  expect(ptyState(idle)!.busy).toBe(false);
  exitPty(idle);
});

// Recorded from Claude Code 2: the whole line comes twice in a turn, single cells and the title in between.
test("busy: Claude Code thinking is work through its title and its spinner's cell, and stops with the title", async () => {
  expect(workSign("\x1b]0;◐ Primes\x07")).toBe(true);
  expect(workSign("\x1b]0;⠂ Primes\x07")).toBe(true);
  expect(workSign("\x1b[27H\x1b[38;2;215;119;87m✶\x1b[26G\x1b[38;2;168;168;168m70\x1b[m\x1b[30;3H\x1b[?25h")).toBe(true);
  expect(workSign("✻ Thinking… (12s · ↓ 1.2k tokens)\x1b]0;✳ Primes\x07")).toBe(false);
  expect(workSign("\x1b[27H\x1b[38;2;168;168;168m✻ \x1b[3GCrunched for 17s · \x1b[22Gdone 9:42 AM\x1b[m")).toBe(null);
  expect(workSign("\x1b]0;Claude Code\x07")).toBe(null);
  if (process.platform === "win32") return; // ConPTY rewrites titles its own way
  const key = "title-" + Date.now();
  startPty(key, ["sh", "-c", "for i in 1 2 3; do printf '\\033]0;◐ x\\007'; sleep 0.9; done; printf '\\033]0;✳ x\\007'; read l"], root);
  await Bun.sleep(400);
  for (let i = 0; i < 4; i++) { expect(ptyState(key)!.busy).toBe(true); await Bun.sleep(500); }
  await Bun.sleep(700);
  expect(ptyState(key)).toMatchObject({ alive: true, busy: false });
  exitPty(key);
});

test("lastLine: only the agent's own marked reply lines, never input", () => {
  expect(lastLine("\x1b[2K\x1b[1;32m⏺ Done: fixed the bug\x1b[0m\r\n╭────╮\r\n│ ✻ │\r\n⠋ \r\n? for shortcuts\r\n✻ Thinking… (12s · esc to interrupt)")).toBe("Done: fixed the bug");
  expect(lastLine("• Ran the tests, 12 pass")).toBe("Ran the tests, 12 pass");
  expect(lastLine("✦ Updated the parser")).toBe("Updated the parser");
  // Unmarked output (a plain shell, an unknown agent) gives nothing: the card shows status only.
  expect(lastLine("Build passed\r\n12 pass 0 fail")).toBe("");
  // Typed or pasted text is never shown, whatever the prompt looks like.
  const leaks = [
    "│ > hey there │",
    "⏺ Done: fixed it\r\n╭──────╮\r\n│ > pasted-token-9 │\r\n│ ⏺ fake-token-9 │\r\n╰──────╯",
    "❯ pasted-token-9",
    "rzr@host:~$ export KEY=sk-secret-9",
    "user@host ~/a b/c (main) $ export KEY=sk-secret-9",
    "user@host ~/proj> sk-secret-9",
    "PS C:\\Users\\me> sk-secret-9",
    ">>> sk-secret-9",
    "▌ sk-secret-9",
    "  ~/proj  main  sk-secret-9",
    "sk-secret-9 continued in a later chunk",
  ];
  leaks.push("──────\r\n❯ please fix\r\n  • sk-secret-9 token\r\n⏺ token-9 pasted\r\n──────\r\n");
  for (const t of leaks) expect(lastLine(t)).not.toContain("secret-9"), expect(lastLine(t)).not.toContain("token-9");
  // The newest marked line wins over older ones; a marked line with an unmarked line below it still counts.
  expect(lastLine("⏺ Fixed issue # 42 in parser\r\nrzr@host:~$ sk-secret-9")).toBe("Fixed issue # 42 in parser");
  // Output above the input rules is still read; a tool call shows its name, not its arguments.
  expect(lastLine("⏺ Fixed the parser\r\n──────\r\n❯ next\r\n──────")).toBe("Fixed the parser");
  expect(lastLine("⏺ Bash(curl -H 'Authorization: Bearer sk-secret-9')")).toBe("Bash");
  expect(lastLine("╰───╯ ⠙ ✻")).toBe("");
  expect(lastLine("⏺ " + "x".repeat(200)).length).toBe(80);
});

test("last: only the agent's output, never what was typed or echoed right after a keystroke", async () => {
  const key = "last-" + Date.now();
  startPty(key, ["sh", "-c", "echo '⏺ agent-said-this'; stty echo; read a; sleep 2; echo '⏺ later-agent-line'; sleep 5"], root);
  await Bun.sleep(1000);
  expect(ptyState(key)!.last).toBe("agent-said-this");
  writePty(key, "hunter2-secret\r"); // the tty echoes it back at once
  await Bun.sleep(1200);
  expect(JSON.stringify(ptyState(key))).not.toContain("hunter2");
  expect(ptyState(key)!.last).toBe("agent-said-this");
  await Bun.sleep(2200);
  expect(ptyState(key)!.last).toBe("later-agent-line");
  expect(JSON.stringify(ptyState(key))).not.toContain("hunter2");
  exitPty(key, 100);
});

test("last: a pasted token in the input box is never the last line, redraw or quiet read", async () => {
  const key = "box-" + Date.now();
  startPty(key, ["sh", "-c", "echo '⏺ agent-said-this'; sleep 2; printf '╭────╮\\n│ > pasted-token-9 │\\n╰────╯\\n'; sleep 3; printf '\\r│ > pasted-token-9 │\\n'; sleep 5"], root);
  await Bun.sleep(2600);
  expect(ptyState(key)!.last).toBe("agent-said-this");
  await Bun.sleep(2400);
  expect(JSON.stringify(ptyState(key))).not.toContain("pasted-token");
  exitPty(key, 100);
}, 15000);

test("last: nothing is read while the terminal is asking", async () => {
  const key = "ask-" + Date.now();
  startPty(key, ["sh", "-c", "echo 'Do you want to proceed? (y/n)'; read a; echo ok-done-now; read b; sleep 5"], root);
  for (let i = 0; i < 40 && !ptyState(key)!.asking; i++) await Bun.sleep(100);
  expect(ptyState(key)!.asking).toBe(true);
  writePty(key, "hunter2\r");
  await Bun.sleep(1200);
  expect(JSON.stringify(ptyState(key))).not.toContain("hunter2");
  exitPty(key, 100);
});

test("frames: first chunk at once, a burst in one message, order kept, flush and stop", async () => {
  const sent: string[] = [];
  const f = frames((d) => sent.push(d), 20);
  f.push("a");
  expect(sent).toEqual(["a"]); // typing echo is not delayed
  f.push("b"); f.push("c"); f.push("d");
  expect(sent).toEqual(["a"]);
  await Bun.sleep(30);
  expect(sent).toEqual(["a", "bcd"]); // the burst is one message
  await Bun.sleep(60); // quiet again: the next chunk is immediate
  f.push("e"); f.push("f");
  expect(sent).toEqual(["a", "bcd", "e"]);
  f.flush(); // before a close: pending output goes out first
  expect(sent).toEqual(["a", "bcd", "e", "f"]);
  f.push("g"); f.push("h");
  f.stop(); // socket gone: nothing is sent after
  await Bun.sleep(60);
  expect(sent.join("")).toBe("abcdefg"); // g went out at once; h was dropped
});

// Claude Code repaints its status line every ~600 ms under a question, so output is never quiet: the question must still be seen,
// stay seen while the repaints push it out of the tail, and end when a key is typed (2026-11-16-permission-prompt, case B).
test.skipIf(process.platform === "win32")("a question under a repainting status line is seen, stays open, and ends when a key is typed", async () => {
  const prompt = "Allow this read outside the working directories?\\n\\033[34m❯ \\033[39m\\033[2m1. \\033[22mYes, and keep allowing\\n  2. No\\n  3. No, and ask again next time\\n";
  // the question once, then a 48-byte repaint every 100 ms (about 30 KB in 6 s: far more than the window), until a line is read
  startPty("askrepaint", ["sh", "-c", `printf '${prompt}'; i=0; while [ $i -lt 600 ]; do printf 'Reading /etc/hostname ...................... .\\r'; i=$((i+1)); sleep 0.01; done; read l; echo got:$l`], root);
  const wait = async (f: () => boolean, ms = 4000) => { for (let i = 0; i < ms / 50 && !f(); i++) await Bun.sleep(50); return f(); };
  expect(await wait(() => ptyState("askrepaint")!.asking)).toBe(true);          // seen while the output never goes quiet
  const total = ptyState("askrepaint")!.total;
  await wait(() => ptyState("askrepaint")!.total > total + 20_000, 8000);        // the repaints bury the question
  expect(ptyState("askrepaint")!.asking).toBe(true);                             // and it stays open
  writePty("askrepaint", "1\r");
  expect(ptyState("askrepaint")!.asking).toBe(false);                            // a key ends it
  exitPty("askrepaint", 1000);
}, 20_000); // its own waits add up to 12 s, and on a busy computer the repaints alone take 5

test("a terminal's questions are left out of a second replay, its text and colours are not", () => {
  expect(withoutQueries("a\x1b[6n\x1b[c\x1b[>0c\x1b[?6n\x1b[5n\x1b[>0q\x1b[?2026$p\x1bP$qm\x1b\\b")).toBe("ab");
  const kept = "\x1b[31mred\x1b[0m\x1b[2 q\x1b[?2004h\x1b[6;1H\x1b[2K";
  expect(withoutQueries(kept)).toBe(kept);
});

test("a question is replayed only to the first page, and only while nothing was printed after it", () => {
  expect(replayOf("a\x1b[6nb\x1b[6n", true)).toBe("ab\x1b[6n");
  expect(replayOf("a\x1b[6nb\x1b[6n", false)).toBe("ab");
  expect(replayOf("banner\x1b[6n\x1b[6nshown late\r\n$ ", true)).toBe("bannershown late\r\n$ ");
});

test.skipIf(process.platform === "win32")("the first page to open a session gets its questions, a later one does not", async () => {
  startPty("q1", ["sh", "-c", "printf 'hi\\033[6n'; sleep 5"], process.cwd());
  await Bun.sleep(400);
  const seen: string[] = [];
  for (let i = 0; i < 2; i++) attachPty("q1", (d) => { if (d) seen[i] = d; })!();
  killPty("q1");
  expect(seen).toEqual(["hi\x1b[6n", "hi"]);
});

test.skipIf(process.platform === "win32")("a page opened late still gets what the program turned on at its start, and not what it turned off again", async () => {
  // More than is kept for a replay, so the start of the output is dropped.
  startPty("modes", ["bash", "-c", "printf '\\033[?1049h\\033[?1000;1006h\\033[?2004h'; for i in $(seq 70); do printf '%09000d\\r\\n' $i; done; printf '\\033[?2004l'; for i in $(seq 70); do printf '%09000d\\r\\n' $i; done; echo END; sleep 20"], process.cwd());
  let seen = "";
  for (let i = 0; i < 200 && !seen.includes("END"); i++) { await Bun.sleep(25); seen = ""; attachPty("modes", (d) => { if (d) seen += d; })!(); }
  killPty("modes");
  const on = (n: number) => seen.lastIndexOf(`\x1b[?${n}h`) > seen.lastIndexOf(`\x1b[?${n}l`);
  expect([1049, 1000, 1006, 2004].map(on)).toEqual([true, true, true, false]);
  expect(seen.indexOf("\x1b[?1000h")).toBeLessThan(100);
});

test("an agent starts with clicks on, unless the person chose a mode of their own", () => {
  const dir = mkdtempSync(join(tmpdir(), "kz-click-")), env = { CLAUDE_CONFIG_DIR: dir }, on = { CLAUDE_CODE_NO_FLICKER: "1" };
  expect(clickEnv(env)).toEqual(on);
  writeFileSync(join(dir, "settings.json"), '{"theme":"dark"}');
  expect(clickEnv(env)).toEqual(on);
  expect(clickEnv({ ...env, CLAUDE_CODE_NO_FLICKER: "0" })).toEqual({});
  writeFileSync(join(dir, "settings.json"), '{"tui":"default"}');
  expect(clickEnv(env)).toEqual({});
  rmSync(dir, { recursive: true, force: true });
});

test.skipIf(process.platform === "win32")("a terminal has the size of the page used last, and gets it back when another page closes", async () => {
  startPty("size", ["bash", "-c", "while :; do stty size; sleep 0.03; done"], process.cwd());
  let seen = "";
  attachPty("size", (d) => { if (d) seen += d; });
  const is = async (want: string) => { for (let i = 0; i < 100 && !seen.trimEnd().endsWith(want); i++) await Bun.sleep(20); expect(seen.trimEnd().split(/\s*\n/).at(-1)).toBe(want); };
  const pc = {}, phone = {};
  resizePty("size", 200, 50, pc); await is("50 200");
  resizePty("size", 40, 30, phone); await is("30 40");
  usePty("size", pc, "\x1b[5;1R"); await Bun.sleep(100); await is("30 40"); // the terminal's own answer is not use
  usePty("size", pc, "a"); await is("50 200");
  usePty("size", phone, "\x1b[<0;3;4M"); await is("30 40");
  leavePty("size", phone); await is("50 200");
  leavePty("size", pc); await Bun.sleep(80); await is("50 200");
  killPty("size");
});

test("trust screens of the other agents: Enter only on this folder's own yes", () => {
  // Codex 0.180 draws word by word, with cursor moves between them.
  const codex = "Folder\x1b[4;9Haccess\x1b[6;3HTrust\x1b[6;9Hthis\x1b[6;14Hfolder?\x1b[6;22HCodex can read, edit, and run files here.\x1b[9;1H\x1b[36m› 1. Trust and continue\x1b[m\x1b[10;3H2. Back to Agent Command Center";
  expect(trustKey(codex)).toBe("\r");
  const gemini = (n: number) => "Do you trust the files in this folder?\r\n" + ["Trust folder (shop)", "Trust parent folder (Projects)", "Don't trust"].map((l, i) => `${i === n ? "●" : " "} ${i + 1}. ${l}`).join("\r\n");
  expect([0, 1, 2].map((n) => trustKey(gemini(n)))).toEqual(["\r", null, "\x1b[B"]);
  expect(trustKey("● Do you trust this folder? Yes, I do trust it.")).toBe(null); // an agent's own words
  expect(trustKey("Do you want to proceed?\r\n› 1. Yes")).toBe(null);
});

test("Claude's question about an added folder counts as asking, is never answered by itself, and Allow moves to Yes first", () => {
  const q = "Adding a new directory: /x/skills\r\nThis session hasn't worked here before. Is this a directory you created or one you trust?\r\n\x1b[36m❯ No, exit\x1b[0m\r\n  Yes, add it\r\nenter to confirm";
  expect(asks(q)).toBe(true);
  expect(trustKey(q)).toBeNull();
  expect(yesOf(q)).toBe(false);
  expect(yesOf(q + "\r\n  No, exit\r\n❯ Yes, add it")).toBe(true);
  expect(yesOf("❯ 1. Yes\r\n  2. No")).toBeNull();
});
