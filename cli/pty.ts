// Agents the web board runs itself, each in a pseudo-terminal the board owns, so a
// card can show the agent's screen and pass it the user's typing (agent.launch: card).
// They live in this process: the board stopping ends them, as closing a terminal
// window ends the agent in it. Bun has no pseudo-terminal on Windows; there the
// agent runs under a ConPTY host (conpty.ts) spoken to over pipes.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { conptyHost, innerCommand, resizeSeq } from "./conpty.ts";

const WIN = process.platform === "win32";
// Windows PowerShell, which every Windows has, both hosts the console and runs the agent in it.
const winPs = () => join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
export const killWinTree = (pid: number) => {
  try { Bun.spawnSync([join(process.env.SystemRoot ?? "C:\\Windows", "System32", "taskkill.exe"), "/T", "/F", "/PID", String(pid)], { stdin: "ignore", stdout: "ignore", stderr: "ignore", timeout: 3000, windowsHide: true }); } catch { /* already gone */ }
};

type Pty = { opened?: boolean; // a page has shown it
  lastOut?: number; proc: Bun.Subprocess; out: string[]; size: number; listeners: Set<(d: string | null) => void>; exit: number | null; asking: boolean; busy: boolean; quiet?: Timer; resting?: Timer; total: number; since: number; askedSince: number; askedAt: number; askCheck: number; onChange?: () => void; tmux?: string; last: string; lastAt: number; typedAt: number; born: number; draft?: boolean;
  endedAt?: number; modes: Map<string, string>; cut: string; pages: Map<object, [number, number]>; closed?: boolean }; // closed: kaizen ended it, at someone's ask or because the board stops

// What a page attaching late gets replayed. A full-screen tool redraws often, so the
// tail of its output is enough to rebuild the screen.
const CAP = 512 * 1024;
// An ended agent's last screen stays readable this long, then the session is dropped.
const KEEP_MS = 10 * 60_000;

const ptys = new Map<string, Pty>();

// A board started from a colourless place (an agent's shell, CI) carries NO_COLOR; its terminals show colour anyway.
export const colorEnv = (env: Record<string, string | undefined> = process.env) => { const { NO_COLOR: _, ...rest } = env; return rest; };

// On Windows, background update checks spawned by CLI agents (like agy's background updater or Claude's)
// are console executables; if detached or spawned without CREATE_NO_WINDOW by the agent runtime, Windows 11
// delegates them to Windows Terminal, which briefly flashes an unwanted terminal window.
// Claude Code takes clicks only in its full-screen mode, which it can switch off by itself for good (see endGroup). The variable turns it
// on whatever that switch says; a person who chose a mode with /tui, or set the variable, keeps theirs.
export const clickEnv = (env: Record<string, string | undefined> = process.env): Record<string, string> => {
  if (env.CLAUDE_CODE_NO_FLICKER !== undefined) return {};
  try { if (JSON.parse(readFileSync(join(env.CLAUDE_CONFIG_DIR || join(env.HOME || homedir(), ".claude"), "settings.json"), "utf8")).tui) return {}; } catch { /* no settings yet */ }
  return { CLAUDE_CODE_NO_FLICKER: "1" };
};
export const defaultChildEnv = (env: Record<string, string | undefined> = process.env) => ({
  ...colorEnv(env),
  ...(WIN ? {
    AGY_CLI_DISABLE_AUTO_UPDATE: "1",
    CLAUDE_CODE_DISABLE_AUTO_UPDATER: "1",
    DISABLE_AUTO_UPDATER: "1",
  } : {}),
});

// What the sidebar shows for an agent: the latest line the agent printed. Keystrokes are never kept,
// and nothing is read while a question is open or within ECHO_MS of a keystroke: a terminal echoes
// what is typed, so that line could be a password. Memory only.
const ECHO_MS = 1500;
const grab = (p: Pty, text: string, every: number) => {
  const now = Date.now();
  if (p.asking || now - p.typedAt < ECHO_MS || now - p.lastAt < every) return;
  const l = lastLine(text);
  if (l) { p.last = l; p.lastAt = now; }
};

// A question the agent stopped on: Claude Code's and Codex's approval and choice prompts.
// ponytail: screen-text heuristic, misses a prompt worded otherwise; read agent hooks if that bites.
// `[❯›>]\s*1\.`: a menu's first option, with any number of spaces where colour codes were (Claude Code draws "❯ \x1b[..m1. Yes"). "Allow this" is Claude's read-outside-the-folder question.
const ASK = /Trust this folder\?|Is this a directory you created|Would you like to|Do you want to|Allow this|[❯›>]\s*1\. |Type something|\(y\/n\)|\[y\/N\]|Press enter to/i;
// Escape sequences out; a cursor move becomes a space so words drawn apart stay apart.
// The agent's working line (Claude Code's "✻ Thinking… (12s · ↓ 1.2k tokens)", Codex's
// "Working (12s • esc to interrupt)", Gemini's "(esc to cancel, 12s)", opencode's "esc interrupt")
// drawn after the last question means the question was answered and it is working again: a
// redraw of the answered prompt or prompt-like words in its output would otherwise keep it "asking".
// Not a bare "Esc to cancel": Claude Code's own question footer says that.
const WORK = /\(\d+m? ?\d*s [·•]|esc to interrupt|\(esc to cancel, \d|esc interrupt/gi;
const WORKING = new RegExp(WORK.source, "i");
// Claude Code draws that whole line only now and then: in between it changes single cells, the spinner's one among them,
// and for minutes at a time while it thinks. Its terminal title says it all along: "◐ name" and "◑ name" in turn about once a
// second while it works (dots of braille in older versions), "✳ name" once it stops. tmux keeps titles to itself, so the
// spinner's cell drawn alone counts too.
const TITLE = /\x1b\][02];([^\x07\x1b]*)/g;
const SPIN_CELL = /\x1b\[[\d;]*H(?:\x1b\[[\d;]*m)*[✢✳✶✻✽·*]\x1b\[/;
export const workSign = (d: string): boolean | null => {
  const title = [...d.matchAll(TITLE)].at(-1)?.[1] ?? "";
  if (/^✳/.test(title)) return false;
  return /^[◐◓◑◒\u2801-\u28ff]/.test(title) || WORKING.test(d) || SPIN_CELL.test(d) ? true : null;
};
// How long after its last sign an agent still counts as working: longer than the title's own beat.
const WORK_MS = 1500;
const lastAt = (re: RegExp, t: string) => { let i = -1; for (const m of t.matchAll(re)) i = m.index!; return i; };
export const asking = (screen: string) => {
  const t = screen.replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[()][0-9A-Za-z]/g, " ");
  const q = lastAt(new RegExp(ASK.source, "gi"), t);
  return q >= 0 && q > lastAt(WORK, t);
};
// The same screen of the other agents: Codex ("› 1. Trust and continue"), and Gemini CLI, Antigravity and Cursor as their own wording has it.
// Enter only while the marked line itself says yes for this folder, never for its parent; Down while it says no; else null, and the agent asks.
const TRUST_Q = /\btrust\s+(?:this\s+(?:folder|project|workspace|directory)|the\s+(?:files|contents|authors)\b[^?]{0,80})\s*\?/i;
const TRUST_AT = /(?:[❯›▶]\s*(?:\d+\.\s*|\[\w\]\s*)?|●\s*\d+\.\s*)(Yes\b|Trust\s+(?!parent)|No\b|Don.t\s+trust|Quit)/gi;
const otherTrust = (t: string) => {
  const q = lastAt(new RegExp(TRUST_Q.source, "gi"), t);
  if (q < 0) return null;
  const on = [...t.slice(q).matchAll(TRUST_AT)].at(-1)?.[1];
  return on ? (/^(yes|trust)/i.test(on) ? "\r" : "\x1b[B") : null;
};
// Claude Code's "Trust this folder?" screen, which starts on "No, exit". The key that moves it towards yes: Down while the arrow is
// on No, Enter once it is on Yes, null when the screen is not that one. Read again after each key, so Enter never lands on No.
export const trustKey = (screen: string): "\x1b[B" | "\r" | null => {
  const t = screen.replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, " ");
  if (!/Trust this folder\?/i.test(t) || !/No, exit/.test(t)) return otherTrust(t);
  const on = [...t.matchAll(/[❯›]\s*(?:\d\.\s*)?(No, exit|Yes, I trust)/g)].at(-1)?.[1];
  return on ? (on === "No, exit" ? "\x1b[B" : "\r") : null;
};
// Yes on a menu without numbers that starts on "No, exit" (trust this folder, add this directory): the user's own answer from the page.
// Down, then Enter only once the arrow is seen on Yes.
export const yesOf = (screen: string): boolean | null => {
  const t = screen.replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, " ");
  const on = [...t.matchAll(/[❯›]\s*(No, exit|Yes, )/g)].at(-1)?.[1];
  return on ? on !== "No, exit" : null;
};
export function answerPty(key: string, yes: boolean) {
  const p = ptys.get(key), at = () => p ? yesOf(p.out.slice(-64).join("").slice(-8192)) : null;
  if (!p || !yes || at() === null) return writePty(key, yes ? "1" : "\x1b");
  if (at() === false) writePty(key, "\x1b[B");
  let n = 0;
  const t = setInterval(() => { if (at() === true) (clearInterval(t), writePty(key, "\r")); else if (++n > 20) clearInterval(t); }, 150);
  t.unref();
}
// How long after its start an agent may still show that screen, and the wait between two keys.
const TRUST_MS = 60_000, TRUST_KEY_MS = 500;
// How long output stays still before the screen is read for a question.
export const QUIET_MS = 700;
// How often the screen is read for a question while output keeps arriving.
export const ASK_EVERY = 400;
// The latest meaningful line of some terminal output, for the sidebar card: escape sequences, box
// drawing, spinners and the TUI's own footer lines out. "" when nothing readable is left.
// ponytail: screen-text heuristic over raw chunks; a TUI that repaints oddly shows an older line.
const CHROME = new RegExp(WORK.source + "|\\? for shortcuts|shift\\+tab|ctrl\\+[a-z]|\\besc to\\b|tokens\\)|bypass permissions", "i");
// Only the agent's own reply lines, never a guess about what is input: a line counts only when it
// starts with a reply marker the agent draws itself (Claude Code "⏺", Codex "•", Gemini "✦").
// Typed or pasted text never starts with one, so nothing typed can be shown; a plain shell or an
// unknown agent gives "" and its card shows status only. Lines inside an input box (╰ … ╭, read
// bottom-up) or between two horizontal rules are skipped as well; a tool call shows its name only.
// ponytail: the marker list is per agent; an agent that changes its marker shows status only.
const REPLY = /^[⏺•✦]\s+(.*)$/;
export const lastLine = (t: string) => {
  const s = t.replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[()][0-9A-Za-z]/g, " ");
  let box = false,
    rule = false;
  for (const line of s.split(/[\r\n]+/).reverse()) {
    const raw = line.replace(/[\x00-\x1f\x7f]/g, " ").trim();
    if (box) { if (raw.startsWith("╭")) box = false; continue; }
    if (raw.startsWith("╰") && !/[\p{L}\p{N}]/u.test(raw)) { box = true; continue; }
    // An input area drawn between two horizontal rules (newer Claude Code, no box): skip up to the rule above.
    if (/^─{3,}$/.test(raw.replace(/\s/g, ""))) { rule = !rule; continue; }
    if (rule) continue;
    const m = REPLY.exec(raw);
    if (!m) continue;
    // A tool call shows only its name: "Bash(curl … Bearer sk-…)" -> "Bash", never its arguments.
    const l = m[1].replace(/^([\w .-]{1,40})\(.*$/, "$1").replace(/[\u2500-\u259f\u2800-\u28ff✻✶✳✢✽✺●○◐◑◒◓⏺⎿⏵▪▫■□]/g, " ").replace(/\s+/g, " ").trim();
    if (/[\p{L}\p{N}].*[\p{L}\p{N}].*[\p{L}\p{N}]/u.test(l) && !CHROME.test(l)) return l.slice(0, 80);
  }
  return "";
};
// Bun gained pseudo-terminals in 1.3.5; an older one spawns without a tty, so it
// keeps opening terminal windows.
export const ptySupported = WIN || typeof (Bun as any).Terminal === "function";

// Starts cmd in a new pseudo-terminal under `key` and returns its PID. pidFile gets
// that PID, the agent's own, so closeSessions can end it like any launched session.
// onChange: called when the agent ends or starts or stops asking, so the board can redraw.
// seed: what the card showed before the board restarted, replayed ahead of the new output.
// trust: answer an agent's "Trust this folder?" with yes. Some folders cannot be trusted ahead of time (trustFolder): for the
// home folder Claude keeps the answer for one session only.
// tmux: run cmd inside a tmux session of that name on kaizen's own server (tmuxCmd), which
// outlives the board; null where tmux cannot be used, and the agent runs plainly.
export function startPty(key: string, cmd: string[], cwd: string, pidFile?: string, onChange?: () => void, opts: { seed?: string; tmux?: string; attach?: boolean; trust?: boolean; env?: Record<string, string> } = {}): number {
  const dec = new TextDecoder();
  const p: Pty = { proc: null as unknown as Bun.Subprocess, out: opts.seed ? [opts.seed] : [], size: opts.seed?.length ?? 0, listeners: new Set(), modes: new Map(), cut: "", pages: new Map(), exit: null, asking: false, busy: false, askedSince: -1, askedAt: 0, askCheck: 0, total: 0, since: 0, onChange, last: "", lastAt: 0, typedAt: 0, born: Date.now() };
  // attach: the session already runs (kept from a board before this one); only a client is started.
  const clicks = clickEnv({ ...process.env, ...opts.env });
  if (opts.tmux && tmuxOk()) cmd = opts.attach ? attachCmd(opts.tmux) : tmuxCmd(opts.tmux, cmd, clicks);
  const flag = (v: boolean) => { if (p.asking !== v) { p.asking = v; onChange?.(); } };
  // busy: a sign of work (workSign) in the last WORK_MS and no sign that it stopped since. Other output
  // (a status-line refresh, a repaint on resize or focus) is not work.
  const work = (v: boolean) => { if (p.busy !== v) { p.busy = v; onChange?.(); } };
  // The trust screen, read from this start's own output, never the seed. Over at the first key the user types or sign that the agent is past it.
  let trusting: Timer | undefined;
  const trustAsked = () => p.total ? trustKey(p.out.join("").slice(-Math.min(p.total, 16384))) : null;
  const trustDone = () => { clearInterval(trusting); trusting = undefined; };
  if (opts.trust) {
    let sent = 0;
    trusting = setInterval(() => {
      if (p.exit !== null || p.typedAt) return trustDone();
      if (Date.now() - p.born > TRUST_MS) { trustDone(); return check(); }
      const k = Date.now() - sent >= TRUST_KEY_MS ? trustAsked() : null;
      if (!k) return;
      sent = Date.now();
      send(p, k);
      if (k === "\r") { p.since = p.total; trustDone(); }
    }, 200);
    trusting.unref();
  }
  // Is the agent waiting on the user? Read the screen's tail for a question. A question stays open while its screen keeps repainting
  // under it (Claude Code's status line animates every ~600 ms, so output is never quiet) and nothing was typed: it ends when a key is
  // typed (writePty clears it), the agent works again (WORK, in push) or exits.
  const check = () => {
    const tail = p.out.slice(-64).join("").slice(-8192);
    grab(p, tail.slice(-4096), 0);
    // Only what came after the user's last keystroke: a question already answered may still be in the tail.
    const n = Math.min(8192, p.total - p.since);
    const q = p.exit === null && n > 0 && !(trusting && trustAsked()) && asking(tail.slice(-n));
    if (q && !p.asking) { p.askedSince = p.since; p.askedAt = Date.now(); }
    flag(q || (p.asking && p.exit === null && p.since === p.askedSince));
  };
  const push = (d: string) => {
    p.out.push(d);
    p.lastOut = Date.now();
    p.size += d.length;
    p.total += d.length;
    while (p.size > CAP && p.out.length > 1) { const gone = p.out.shift()!; p.size -= gone.length; keepModes(p, gone); }
    for (const f of p.listeners) f(d);
    const sign = workSign(d);
    if (sign !== null) {
      trustDone();
      clearTimeout(p.resting);
      work(sign && p.exit === null);
      if (sign) p.resting = setTimeout(() => work(false), WORK_MS);
    }
    if (WORKING.test(d)) {
      // A working line drawn well after the question was raised: the question was answered some other way.
      if (p.asking && Date.now() - p.askedAt > 400) flag(false);
    }
    grab(p, d, 1000);
    // Not only when output goes quiet: look every ASK_EVERY while it flows.
    const now = Date.now();
    if (now - p.askCheck >= ASK_EVERY) { p.askCheck = now; check(); }
    clearTimeout(p.quiet);
    p.quiet = setTimeout(check, QUIET_MS);
  };
  if (WIN) {
    const ps = winPs();
    let winCmd = cmd;
    if (winCmd.length === 1 && /^(powershell|pwsh)(\.exe)?$/i.test(winCmd[0].split(/[/\\]/).pop() ?? "")) {
      winCmd = [winCmd[0], "-NoExit", "-Command", `Set-Location -LiteralPath '${cwd.replace(/'/g, "''")}'`];
    }
    p.proc = Bun.spawn([ps, "-NoProfile", "-NonInteractive", "-EncodedCommand", conptyHost()], {
      cwd,
      env: { ...defaultChildEnv(), ...clicks, ...opts.env, KAIZEN_BOARD_PID: String(process.pid), KZ_PTY_CMD: innerCommand(ps, winCmd), KZ_PTY_CWD: cwd, KZ_PTY_COLS: "120", KZ_PTY_ROWS: "32" },
      stdin: "pipe", stdout: "pipe", stderr: "pipe", windowsHide: true,
    });
    const read = async (s: ReadableStream<Uint8Array>) => {
      const d = new TextDecoder();
      for await (const c of s) push(d.decode(c, { stream: true }));
    };
    read(p.proc.stdout as ReadableStream<Uint8Array>).catch(() => {});
    // The host's own failures (Add-Type, CreateProcess) land on the screen, not nowhere;
    // strip PowerShell's `#< CLIXML ... </Objs>` progress records when stderr is piped.
    (async (s: ReadableStream<Uint8Array>) => {
      const d = new TextDecoder();
      let xml = "";
      for await (const c of s) {
        const t = xml + d.decode(c, { stream: true });
        if (t.startsWith("#< CLIXML") || xml) {
          const end = t.lastIndexOf("</Objs>");
          if (end < 0) { xml = t; continue; }
          xml = "";
          const rest = t.slice(end + 7).replace(/^[\r\n]+/, "");
          if (rest) push(rest);
        } else push(t);
      }
    })(p.proc.stderr as ReadableStream<Uint8Array>).catch(() => {});
  } else p.proc = Bun.spawn(cmd, {
    cwd,
    env: { ...defaultChildEnv(), ...clicks, ...opts.env, TERM: "xterm-256color", COLORTERM: "truecolor", KAIZEN_BOARD_PID: String(process.pid) },
    terminal: { cols: 120, rows: 32, data: (_t, d) => push(dec.decode(d, { stream: true })) },
  });
  if (opts.tmux && tmuxOk()) p.tmux = opts.tmux;
  ptys.set(key, p);
  if (pidFile) writeFileSync(pidFile, String(p.proc.pid));
  // A tmux-kept agent's PID is the pane's, not the client's: the client is gone after a
  // board restart, and its arguments never name the agent, so closeSessions would not
  // know an attached client for the run's agent and could not end it.
  if (pidFile && p.tmux) {
    const name = p.tmux;
    (async () => {
      for (let i = 0; i < 40 && p.exit === null; i++) {
        const pane = panePid(name);
        if (pane) { try { writeFileSync(pidFile, String(pane)); } catch { /* record gone */ } return; }
        await Bun.sleep(50);
      }
    })();
  }
  p.proc.exited.then((code) => {
    p.exit = code;
    p.endedAt = Date.now();
    clearTimeout(p.quiet);
    clearTimeout(p.resting);
    p.asking = false;
    p.busy = false;
    for (const f of p.listeners) f(null);
    p.listeners.clear();
    try { p.proc.terminal?.close(); } catch { /* already closed */ }
    // What the agent started and left behind (a test run, a dev server) goes with it. The
    // pty made it a session and group leader, so its group id is its PID; a tmux client's
    // group holds only the client, never the tmux server the agent runs under.
    if (WIN) killWinTree(p.proc.pid);
    else { try { process.kill(-p.proc.pid, "SIGTERM"); } catch { /* group already empty */ } }
    // Dropped: pages showing it (the Terminal page) refresh, or its tile lingers until some other change.
    setTimeout(() => { if (ptys.get(key) === p) { ptys.delete(key); onChange?.(); } }, KEEP_MS).unref();
    onChange?.();
  });
  return p.proc.pid;
}

// Questions a program asks its terminal: where the cursor is, what it is, which modes and settings it has. A page that opens
// the session again would answer the ones in the replay a second time, and the shell shows those answers as typed text ("RR").
const QUERY = /\x1b\[(?:[>=]?0?c|\??[56]n|>0?q|\??\d+\$p)|\x1bP[$+]q[^\x1b]*\x1b\\/g;
export const withoutQueries = (s: string) => s.replace(QUERY, "");
// A program turns the full screen, the mouse and the like on once, at its start. When that part of the output is dropped (CAP), what
// it had on is kept, and sent ahead of the rest: without it a page opened later shows an agent that takes no clicks.
const MODE = /\x1b\[\?((?:1|7|25|100[02-7]|1015|1016|1049|2004|2031)(?:;\d+)*)([hl])/g;
function keepModes(p: Pty, gone: string) {
  const s = p.cut + gone;
  for (const m of s.matchAll(MODE)) for (const n of m[1].split(";")) { p.modes.delete(n); p.modes.set(n, `\x1b[?${n}${m[2]}`); }
  p.cut = /\x1b(?:\[(?:\?[\d;]*)?)?$/.exec(s)?.[0] ?? ""; // a code cut in two by the end of a chunk
}
// What a page opening the session is sent. The first one still answers a question that is the last thing printed: that program
// may be waiting for it (a login banner's `glow` waits seconds). Once anything was printed after it, it gave up or was answered.
export function replayOf(out: string, first: boolean) {
  const last = first ? [...out.matchAll(QUERY)].pop() : undefined;
  return withoutQueries(out) + (last && last.index + last[0].length === out.length ? last[0] : "");
}

// Replays what the session has printed so far, then streams; null means it ended.
// Returns the detach function, or null for an unknown session.
export function attachPty(key: string, fn: (d: string | null) => void): (() => void) | null {
  const p = ptys.get(key);
  if (!p) return null;
  if (p.out.length) fn([...p.modes.values()].join("") + replayOf(p.out.join(""), !p.opened));
  p.opened = true;
  if (p.exit !== null) { fn(null); return () => {}; }
  p.listeners.add(fn);
  return () => p.listeners.delete(fn);
}

// One message per `ms` for a socket, not one per pty chunk: a redrawing agent prints many
// small chunks a second, and each is a page wake-up. The first chunk after quiet goes out
// at once, so typing echo is not delayed; what follows within `ms` goes out together.
export function frames(send: (d: string) => void, ms = 16) {
  let buf = "", t: Timer | undefined;
  const end = () => {
    t = undefined;
    if (!buf) return;
    const d = buf;
    buf = "";
    send(d);
    t = setTimeout(end, ms);
  };
  return {
    push(d: string) { if (t) buf += d; else { send(d); t = setTimeout(end, ms); } },
    // Pending output now, in order, before the socket closes.
    flush() { clearTimeout(t); end(); clearTimeout(t); t = undefined; },
    stop() { clearTimeout(t); t = undefined; buf = ""; },
  };
}

// What the page's terminal sends by itself: focus in/out (Claude Code turns focus
// reporting on), mouse and wheel reports, and answers to the agent's queries (cursor,
// device, mode, colour, version). None of it is the user typing.
const REPORT = /\x1b\[[IO]|\x1b\[<[\d;]*[Mm]|\x1b\[\?[\d;]*(?:[cnu]|\$y)|\x1b\[>[\d;]*c|\x1b\[\d+;\d+R|\x1b\[\d*n|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1bP[^\x1b]*\x1b\\/g;

export function writePty(key: string, d: string) {
  const p = ptys.get(key);
  if (!p || p.exit !== null) return;
  if (d.replace(REPORT, "")) {
    p.since = p.total;
    p.typedAt = Date.now();
    // Text typed and not yet submitted. Keys and escape sequences leave no text; Enter, Esc and Ctrl-C end it.
    if (/[\r\n\x03]/.test(d) || d === "\x1b") p.draft = false;
    else if (!d.startsWith("\x1b") && /[^\x00-\x1f\x7f]/.test(d)) p.draft = true;
    if (p.asking) { p.asking = false; p.onChange?.(); }
  }
  send(p, d);
}

// Text and Enter sent as one burst read as a paste to Claude Code and other TUIs: the Enter
// lands in the input as a newline and nothing submits. Enter follows on its own, after the
// paste window has closed.
export function submitPty(key: string, text: string, gap = 300) {
  writePty(key, text);
  setTimeout(() => writePty(key, "\r"), gap);
}

const send = (p: Pty, d: string) => {
  if (!WIN) return p.proc.terminal?.write(d);
  try { (p.proc.stdin as Bun.FileSink).write(d); (p.proc.stdin as Bun.FileSink).flush(); } catch { /* host gone */ }
};

// The tile's ×: ask the agent to quit as the user would (/exit), then end it if it is
// still there after `grace`. Escape first clears whatever is half-typed at its prompt.
// Claude Code counts a hard kill in its first ten seconds as a crash of its full-screen mode, and after a few turns that mode, and
// with it every click, off for good. A young session is asked to end first (Claude goes in about 0.6 s) and only then killed.
const YOUNG_MS = 20_000, ASKED_MS = 1500;
const young = (p: Pty) => !WIN && p.exit === null && Date.now() - p.born < YOUNG_MS;
/** How long the sessions just told to end may still need, for a board that is closing. */
export const endingMs = () => [...ptys.values()].some(young) ? ASKED_MS + 100 : 0;
function endGroup(p: Pty) {
  if (WIN) { killWinTree(p.proc.pid); p.proc.kill(); return; }
  const kill = (sig: NodeJS.Signals) => { try { process.kill(-p.proc.pid, sig); } catch { p.proc.kill(sig); } };
  if (!young(p)) return kill("SIGKILL");
  kill("SIGTERM");
  setTimeout(() => { if (p.exit === null) kill("SIGKILL"); }, ASKED_MS);
}
export function exitPty(key: string, grace = 5000): boolean {
  const p = ptys.get(key);
  if (!p || p.exit !== null) return false;
  p.closed = true;
  send(p, "\x1b");
  setTimeout(() => send(p, "/exit\r"), 100);
  setTimeout(() => {
    if (p.exit === null) endGroup(p);
    if (p.tmux) killTmux(p.tmux);
  }, grace).unref();
  return true;
}

// The resource monitor's Kill, and a task's Stop: at once (a session just started: endGroup), with no /exit first, which a plain shell would only
// print an error for. The whole group goes (see the note above); a tmux agent with its session.
export function killPty(key: string): boolean {
  const p = ptys.get(key);
  if (!p || p.exit !== null) return false;
  p.closed = true;
  if (p.tmux) killTmux(p.tmux);
  endGroup(p);
  return true;
}

// The board stopping with a tmux-kept agent: only its client ends, the agent keeps running
// in kaizen's tmux server, and the next board attaches to it (attachCmd).
export function detachPty(key: string): boolean {
  const p = ptys.get(key);
  if (!p || p.exit !== null || !p.tmux) return false;
  p.proc.kill();
  return true;
}

// The last n characters the session printed, from a line start, for the next board to show.
export function ptyTail(key: string, n = 64 * 1024): string | null {
  const p = ptys.get(key);
  if (!p || !p.out.length) return null;
  const t = p.out.join("").slice(-n);
  return t.length < n ? t : t.slice(t.indexOf("\n") + 1);
}
export const ptyTmux = (key: string) => ptys.get(key)?.tmux ?? null;

// The line a resumed card shows below what the agent printed before the board restarted.
export const RESUMED = "\r\n\x1b[0m\x1b[2m— board restarted · agent resumed · the step it was on was cut off —\x1b[0m\r\n";

// The same for a terminal of the + menu that starts afresh. Full-screen, mouse and paste modes the old program left on are
// switched off first, or the new shell would start inside them.
export const REOPENED = "\x1b[?1049l\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?1006l\x1b[?2004l\x1b[?25h\r\n\x1b[0m\x1b[2m— kaizen was closed · this terminal was opened again —\x1b[0m\r\n";

// A computer that shuts down ends the terminals and the board together, and a terminal can go a moment before the board is
// told: ended by a hang-up, kill or terminate signal just now, and not by kaizen, it still counts as open.
const CUT_MS = 5000;
export const cutOff = (key: string) => {
  const p = ptys.get(key);
  return !!p && !p.closed && [129, 137, 143].includes(p.exit ?? 0) && Date.now() - (p.endedAt ?? 0) < CUT_MS;
};

// tmux keep-alive (agent.keep_alive: tmux). A server of kaizen's own (-L kaizen) with no
// user config (-f /dev/null), so the user's sessions and key bindings are never touched:
// no status bar, no prefix key, Escape passed at once. Not on Windows, which has no tmux.
const TMUX = ["-L", "kaizen", "-f", "/dev/null"];
const tmuxBin = () => (WIN ? null : Bun.which("tmux"));
export const tmuxOk = () => !!tmuxBin();
export const tmuxName = (key: string) => `kz-${key.replace(/[^\w-]/g, "_")}`;
// PATH from this board, not the tmux server's own: the server keeps the environment of
// whichever board started it.
// Its own systemd scope where there is a user manager: a board run as a unit (kaizen-web.service)
// shares that unit's cgroup, and stopping or restarting the unit killed the whole cgroup,
// tmux server included, so the agents kept for the next board went with it. Probed once;
// no systemd-run, or no user bus (a container, a bare SSH login), runs tmux as before.
// It does not outlive logout without lingering (`loginctl enable-linger`): the user
// manager and all its scopes stop then.
let scoped: string[] | undefined;
export const scopeCmd = () => {
  if (scoped) return scoped;
  const run = process.platform === "linux" ? Bun.which("systemd-run") : null;
  const cmd = run ? [run, "--user", "--scope", "--quiet", "--collect"] : [];
  try { scoped = run && Bun.spawnSync([...cmd, "true"], { stdin: "ignore", stdout: "ignore", stderr: "ignore", timeout: 3000, windowsHide: true }).exitCode === 0 ? cmd : []; } catch { scoped = []; }
  return scoped;
};
// tmux draws on the alternate screen, which has no scrollback, so the card could not scroll
// back and a wheel reached the agent as arrow keys. mouse on: the wheel scrolls tmux's own
// history (copy-mode) instead, and a plain drag selects into tmux's buffer, so copying to
// the clipboard takes Shift+drag. Without the alternate screen (smcup@) a burst of output
// is redrawn as one screen and the lines between were lost, so that was not used.
// history-limit before new-session: a pane takes the limit it was created with.
export const tmuxCmd = (name: string, cmd: string[], env: Record<string, string> = {}) => [...scopeCmd(), tmuxBin()!, ...TMUX, "start-server", ";", "set", "-g", "history-limit", "10000",
  ";", "new-session", "-A", "-s", name, "-x", "120", "-y", "32", "-e", `PATH=${process.env.PATH ?? ""}`, ...Object.entries(env).flatMap(([k, v]) => ["-e", `${k}=${v}`]), ...cmd,
  ";", "set", "-g", "status", "off", ";", "set", "-g", "prefix", "None", ";", "set", "-g", "escape-time", "0",
  ";", "set", "-g", "mouse", "on", ";", "unbind", "-n", "MouseDown3Pane", ";", "unbind", "-n", "M-MouseDown3Pane",
  ";", "set", "-as", "terminal-features", ",xterm-256color:RGB"];
export const attachCmd = (name: string) => [tmuxBin()!, ...TMUX, "attach-session", "-t", name];
const tmux = (...a: string[]) => {
  const bin = tmuxBin();
  try { return !!bin && Bun.spawnSync([bin, ...TMUX, ...a], { stdin: "ignore", stdout: "ignore", stderr: "ignore", timeout: 3000, windowsHide: true }).exitCode === 0; } catch { return false; }
};
export const tmuxAlive = (name: string) => tmux("has-session", "-t", `=${name}`);
export const panePid = (name: string): number | null => {
  const bin = tmuxBin();
  try { return bin ? Number(Bun.spawnSync([bin, ...TMUX, "display-message", "-p", "-t", `=${name}:`, "#{pane_pid}"], { stdin: "ignore", stderr: "ignore", timeout: 3000, windowsHide: true }).stdout.toString().trim()) || null : null; } catch { return null; }
};
export const killTmux = (name: string) => tmux("kill-session", "-t", `=${name}`);

// One program has one size, and the pages showing it differ (a phone and a PC). It has the size of the page used last: `pages` is in that
// order, the newest at the end. A page that closes gives it back to the one before it.
export function resizePty(key: string, cols: number, rows: number, page?: object) {
  const p = ptys.get(key);
  if (page && p) { p.pages.delete(page); p.pages.set(page, [cols, rows]); }
  const c = Math.max(10, Math.min(500, cols | 0)), r = Math.max(5, Math.min(300, rows | 0));
  if (p && p.exit === null) WIN ? send(p, resizeSeq(c, r)) : p.proc.terminal?.resize(c, r);
}

const lastPage = (p: Pty) => [...p.pages.keys()].at(-1);
// Someone types, clicks or comes back to this page. The answers a page's terminal sends by itself are not use: every open page sends them.
const USED = /\x1b\[(?:I|<\d+;\d+;\d+M)/;
export function usePty(key: string, page: object, d: string) {
  const p = ptys.get(key), size = p?.pages.get(page);
  if (p && size && lastPage(p) !== page && (USED.test(d) || d.replace(REPORT, ""))) resizePty(key, ...size, page);
}
export function leavePty(key: string, page: object) {
  const p = ptys.get(key);
  if (!p) return;
  const had = lastPage(p) === page;
  p.pages.delete(page);
  const next = lastPage(p);
  if (had && next) resizePty(key, ...p.pages.get(next)!, next);
}

export const ptyKeys = () => [...ptys.keys()];

export const ptyState = (key: string) => {
  const p = ptys.get(key);
  return p ? { pid: p.proc.pid, alive: p.exit === null, exit: p.exit, asking: p.asking, busy: p.busy, total: p.total, last: p.last, at: p.lastAt, born: p.born, lastOut: p.lastOut, typedAt: p.typedAt, draft: !!p.draft } : null;
};

// The environment the user's login shell builds: PATH and anything exported in their
// profile. A board started from a launcher (Spotlight, an app menu) gets the desktop's
// bare environment instead, and an agent it starts directly would not find claude,
// node or an API key a terminal window always had. Interactive too, since zsh and
// bash read .zshrc/.bashrc only then; whatever the profile prints before the marker
// is skipped. env is a program, so any shell (fish, nu) runs the same line. null when
// the shell fails or takes over 5 seconds: the board keeps its own environment.
export function loginEnv(shell = process.env.SHELL): Record<string, string> | null {
  if (!shell || process.platform === "win32") return null;
  const MARK = "__kaizen_env__";
  try {
    // detached: an interactive shell takes the terminal foreground and never hands it back, which left ctrl-c reaching nothing.
    const r = Bun.spawnSync([shell, "-l", "-i", "-c", `echo ${MARK}; env -0`], { stdin: "ignore", stderr: "ignore", timeout: 5000, killSignal: "SIGKILL", detached: true });
    const out = r.stdout.toString(), at = out.indexOf(MARK + "\n");
    if (r.exitCode !== 0 || at < 0) return null;
    const env: Record<string, string> = {};
    for (const kv of out.slice(at + MARK.length + 1).split("\0")) {
      const eq = kv.indexOf("=");
      if (eq > 0) env[kv.slice(0, eq)] = kv.slice(eq + 1);
    }
    return env.PATH ? env : null;
  } catch { return null; }
}

// Into this process: keys the board lacks are added, and the login shell's PATH
// entries are appended after the board's own. What the board was started with wins
// everywhere, so a variable or PATH set on the command line is never overridden.
// SIGKILL above: a shell stopped by job control ignores the timeout's SIGTERM.
const origWhich = Bun.which.bind(Bun);
export function adoptLoginEnv(env = loginEnv()) {
  if (WIN && !env) {
    const reg = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "reg.exe");
    const regPath = (key: string) => {
      try {
        const out = Bun.spawnSync([reg, "query", key, "/v", "Path"], { stdin: "ignore", stdout: "pipe", stderr: "ignore", timeout: 2000, windowsHide: true }).stdout.toString();
        const m = /^\s*Path\s+REG_(?:EXPAND_)?SZ\s+(.+)$/im.exec(out);
        return m ? m[1]!.trim().replace(/%([^%]+)%/g, (_, k) => process.env[k] ?? _) : "";
      } catch { return ""; }
    };
    const pf = process.env["ProgramFiles"] ?? "C:\\Program Files", pfx86 = process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)", h = homedir();
    const local = process.env.LOCALAPPDATA ?? join(h, "AppData", "Local"), roam = process.env.APPDATA ?? join(h, "AppData", "Roaming");
    const extra = [
      ...regPath("HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment").split(";"),
      ...regPath("HKCU\\Environment").split(";"),
      join(local, "agy", "bin"), join(h, ".local", "bin"), join(roam, "npm"),
      join(pf, "Git", "cmd"), join(pf, "Git", "bin"), join(pfx86, "Git", "cmd"), join(pfx86, "Git", "bin"),
      join(local, "Programs", "Git", "cmd"), join(local, "Programs", "MinGit", "cmd"),
    ].map((d) => d.trim()).filter((d) => d && existsSync(d));
    const cur = (process.env.PATH ?? process.env.Path ?? "").split(";").map((d) => d.trim()).filter(Boolean);
    const seen = new Set(cur.map((d) => d.toLowerCase()));
    for (const d of extra) if (!seen.has(d.toLowerCase())) { seen.add(d.toLowerCase()); cur.push(d); }
    process.env.PATH = process.env.Path = cur.join(";");
    Bun.which = ((bin: string, opts?: Parameters<typeof Bun.which>[1]) => origWhich(bin, { PATH: process.env.PATH ?? process.env.Path, ...opts })) as typeof Bun.which;
    return;
  }
  if (!env) return;
  // The shell's own bookkeeping describes that shell, not this process.
  for (const [k, v] of Object.entries(env)) if (process.env[k] === undefined && !["PWD", "OLDPWD", "SHLVL", "_"].includes(k)) process.env[k] = v;
  process.env.PATH = [...new Set([...(process.env.PATH ?? "").split(":"), ...env.PATH!.split(":")])].filter(Boolean).join(":");
}
