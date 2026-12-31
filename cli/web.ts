// `kaizen web`: the board in a browser. A loopback HTTP server over state.ts and
// one HTML page; the page never sees the filesystem, only JSON.
import { ensureWhisper, findServer, MAX_AUDIO, MODELS, stopWhisper, transcribe, whisperStatus, readVoice, saveVoice } from "./whisper.ts";
import { bypassForLaunch, agentEnabled, argsOf, commandOf, prefersBypass, publicPref, readPrefs, savePrefs, withEnv } from "./agent-prefs.ts";
import { awakeHolder, wantAwake } from "./keep-awake.ts";
import { existsSync, readdirSync, readlinkSync, statSync, lstatSync, realpathSync, readFileSync, renameSync, watch, appendFileSync, mkdirSync, cpSync, rmSync, writeFileSync, type FSWatcher } from "node:fs";
import { join, dirname, resolve, sep, basename } from "node:path";
import { lookup as dnsLookup } from "node:dns/promises";
import {
  home, type Item, type Card, knownProjects, remember, reorderProjects, canonPath, locate, label, tilde, searchRoots, findProjects,
  readInbox, writeInbox, replaceTask, moveTask, abandonRun, runToTask, launchRun, parseItem, agentChoices, onPath, projectOf, KNOWN_AGENTS, plainModel, short, setArchived, writeNotes,
  appendNote, saveAttachment, pidOnPort, readText, cmdExe, sysExe, powershellExe, runGit, readCommit, commitPush, commitStaged, stageFiles, fileDiff, suggestMessage, notice, LOGO,
  reviewFindings, pickFindings, backlogItem, startedBacklog, closeBacklog, markBacklogDone, fixPrompt, approvalPrompt, canApproveAwaiting, gateOf, recordAcceptance, healRuns, finishRun, nativePath, closeSessions, sweepSessions, issueUrl,
  pruneRuns, pruneSessions, readSessions, ownerOf, runIndex, resumePrompt, runAgent, firstSession, webHosts,
} from "./state.ts";
import { ACCOUNT_EXTRA, ACCOUNT_VAR, accountDir, agyLogin, addAccount, loginStatus, readAccounts, renameAccount, removeAccount, resolveAccount, setDefaultAccount, type Login, type Tool } from "./accounts.ts";
import { readReport, signalOf } from "./report.ts";
import { MAX_FILE, MAX_IMAGE, saveFile, saveImage } from "./term-image.ts";
import { copyToHost, sshOf } from "./term-ssh.ts";
import { shellHistory } from "./term-history.ts";
import { desktopStatus, installable, requestInstall } from "./desktop-update.ts";
import { agentSetupNeeded, bundledSkills, repairSkill, setSkill, setupAgents, skillsHeld, skillsOff, skillStatus } from "./skills.ts";
import { claudeSkills, outsideSkills, removeOutside } from "./skills-outside.ts";
import * as store from "./skills-store.ts";
import * as plugins from "./plugin-store.ts";
import { gate } from "./store-gate.ts";
import * as rea from "./rea.ts";
import { accountEnv, accountForRun, agentUsable, CHILD_ENV, detectDefaultAgent, promptArgs, startArgs, resumeArgs, codexRequest, terminalSession, heartbeatMinutes, keepAwake, launchPreview, autoTrust, trustFolder, YOLO_FLAGS, bypassFlags } from "./state.ts";
import { agentLine, failStart, handoffModel, markRunning, readWorkers, requested, startWorker, sweep, workerStale } from "./workers.ts";
import { childDied, childQuiet, markWoken, move, requestOpen, readHandoff, refused, started, wakeAction, wakeLine, type Handoff } from "./handoff.ts";
import { processTable, storage, systemMemory, treeRss, type Root } from "./resources.ts";
import { answerPty, attachPty, frames, writePty, submitPty, resizePty, usePty, leavePty, exitPty, endingMs, killPty, panePid, ptyState, ptyKeys, adoptLoginEnv, startPty, ptySupported, detachPty, ptyTail, ptyTmux, tmuxAlive, cutOff, REOPENED, RESUMED } from "./pty.ts";
import { conflictPort, holders, inProjects, isAgentProcess, isKaizenProcess, listeners, stopPort } from "./ports.ts";
import { snapshot, snapWorker } from "./state-snap.ts";
import { claudeUsage, claudeUsageAt, codexUsage, codexUsageAt, kaizenBoards, phonePeers, type Computer, type Usage } from "./usage.ts";
import { readSources, addSource, removeSource, moveSource, setCategory, setWriteback, setPaused, readIcebox, applySort, setLinkMedia, redditPost, iceDir, promote, dismiss, restore, capture, editItem, setKind, setTags, setBoard, saveBoard, removeBoard, snooze, unsnooze, readBoards, kindOf, isSnoozed, markDone, markReplied, gatherSource, freshImages, gatherAll, gatherDirs, due, socialUrl, socialOf } from "./sources.ts";
import { projectLogo, LOGO_TYPES } from "./logo.ts";
import * as chatgpt from "./chatgpt.ts";
import { whatsNew, markSeen, upcoming } from "./whats-new.ts";
import { autoUpdateTick } from "./auto-update.ts";
import { readActivity } from "./activity.ts";
import { conceptShot, runConcepts } from "./concepts.ts";
import { shownBy } from "./preview.ts";
import type { Begin } from "./task-path.ts";
import * as google from "./google.ts";
import { writeBacks } from "./writeback.ts";
import { postLink, sendReply } from "./browser.ts";
import { openProxy, closeAllProxies, openToTailnet } from "./annotate-proxy.ts";
import { parseNotes, line as annLine, markdown as annMarkdown, saveCrops, LEVELS, type Level } from "./annotate.ts";
import { tailnetName } from "./setup.ts";
import { connectPhone, loginUrl, readPhone } from "./phone-setup.ts";
import { listNotes, saveNote, renameNote, deleteNote, boardIndex, linksTo } from "./notes.ts";
import * as video from "./video.ts";
import * as auto from "./automations.ts";
import * as localsend from "./localsend.ts";
import * as hermes from "./hermes.ts";
import { claudeSessions } from "./claude-sessions.ts";
import { chatModels, setChatModel, undoReply, listChats, readChat, runChat, queueChat, dropQueued, sendQueued, stopChat, deleteChat, okId as okChatId, busy as chatBusy, type Event as ChatEvent, type Upload as ChatUpload } from "./chat.ts";
import * as lsp from "./lsp.ts";
import * as ops from "./project-ops.ts";
import * as pf from "./project-files.ts";
import { workspaces, workspacesNow, forgetWorkspaces, workspacesAge, addWorktree, linkedWs, unlinkTerm, codeDir, runAsync, run, branchState, openPr, readyPr, mergePr, removeWorktree } from "./worktree.ts";
import * as tasks from "./tasks.ts";
import * as taskService from "./task-service.ts";
import { artifactResponse as taskArtifactResponse } from "./task-results.ts";
import { gitUrl, destDir, winBad, cloneInto, branchesOf, ignoreKaizen, writePointer } from "./add-project.ts";

const PAGE = join(dirname(import.meta.dir), "web", "html", "board.html");
// The board's script: web/pages/board/main.ts with web/lib and web/components, bundled into one file by `bun run build:web`.
const BOARD_JS = join(dirname(import.meta.dir), "web", "dist", "board.js");
const SOUNDS_DIR = join(dirname(import.meta.dir), "web", "sounds");
// The notebook: its page, and the CodeMirror bundle `bun run build:web` commits to web/dist.
const NOTES_PAGE = join(dirname(import.meta.dir), "web", "html", "notes.html");
const ICO = join(dirname(import.meta.dir), "assets", "kaizen.ico");
const UI_CSS = join(dirname(import.meta.dir), "web", "dist", "ui.css");
const NOTES_JS = join(dirname(import.meta.dir), "web", "dist", "notebook.js");
// The in-card terminal (agent.launch: card): xterm.js, bundled the same way.
const TERM_JS = join(dirname(import.meta.dir), "web", "dist", "term.js");
const EDITOR_JS = join(dirname(import.meta.dir), "web", "dist", "editor.js");
const ANNOTATE_JS = join(dirname(import.meta.dir), "web", "dist", "annotate.js");
const TERM_CSS = join(dirname(import.meta.dir), "web", "dist", "term.css");
// A project added from the board gets the kaizen note (what plain chat offers), as `kaizen init` writes it; a folder that cannot be written still adds.
const notePointer = (dir: string) => { try { writePointer(dir, KNOWN_AGENTS.filter((a) => agentUsable(a.cmd)).map((a) => a.cmd)); } catch { /* the project still works */ } };
// The Video page (kaizen-video's library, editor and renders) and its bundle.
const VIDEO_PAGE = join(dirname(import.meta.dir), "web", "html", "video.html");
const POPUP_PAGE = join(dirname(import.meta.dir), "web", "html", "popup.html");
// Each page's one stylesheet (the kit's Tailwind and the page's own styles) and the chat popup's script.
const dist = (f: string) => join(dirname(import.meta.dir), "web", "dist", f);
const STYLES: Record<string, string> = { "/board.css": dist("board.css"), "/notebook.css": dist("notebook.css"), "/popup.css": dist("popup.css") };
const POPUP_JS = dist("popup.js");
// The blocking head script of the board and the Notebook: the stored theme is on <html> before the first paint.
const BOOT_JS = dist("boot.js");
// The chat the popup was on when its Back button was pressed, until Home takes it.
let popupChat: string | null = null;
const VIDEO_JS = join(dirname(import.meta.dir), "web", "dist", "video.js");
const DEFAULT_PORT = 7420;
// Gathered posts a reply is going out to right now: one send per item at a time.
const replying = new Set<string>();
type PtySock = { key: string; detach: (() => void) | null; out?: ReturnType<typeof frames>; lsp?: { bin: string; args: string[]; cwd: string; tsserver: string | null; run?: lsp.Running } };
// Read once at start: a board keeps the code it started with, so this is what it
// runs, not what is installed now. `/` sends it; `current()` compares the two.
const installed = () => {
  try { return JSON.parse(readText(join(dirname(import.meta.dir), "package.json"))).version as string; }
  catch { return "unknown"; }
};
const VERSION = installed();
// A board that is a systemd service's own process (kaizen-web.service; the launcher execs bun). Its Update must not spawn the
// next board: that one is in the unit's cgroup, and systemd kills it when this one exits, which left the board down under
// Restart=on-failure. It exits non-zero instead, and the unit's Restart= starts the new version. Read at start: a board an
// Update spawned is reparented to systemd later, and must not count as the service.
export const serviceBoard = (platform: string, env: Record<string, string | undefined>, parentComm: () => string) => {
  if (platform !== "linux" || !env.INVOCATION_ID) return false;
  try { return parentComm().trim() === "systemd"; } catch { return false; }
};
const SERVICE = serviceBoard(process.platform, process.env, () => readText(`/proc/${process.ppid}/comm`));
// A route that throws answers its message as JSON, which the page's toast shows. Bun's default is an HTML
// page, which the page could only show as "That did not work" (issue #90: POST /upgrade). The log keeps the stack.
export const routeError = (e: Error) => {
  console.error(e);
  return Response.json({ error: e.message || String(e) }, { status: 500 });
};
// Set by the desktop app when this board is its own read-only copy, which updates
// with the app. Read once and removed, so terminals and agents this board starts
// (and any board started from them) do not inherit it. The app's KAIZEN_HOME (that
// copy's folder) is removed too, both again in web() after adoptLoginEnv, which would
// put them back: inherited, it sent `kaizen upgrade` in a board terminal at the
// read-only AppImage (EROFS).
const DESKTOP_BUNDLED = process.env.KAIZEN_DESKTOP_BUNDLED === "1";
// Where the installer puts kaizen for the agents: the user's own KAIZEN_HOME (web() drops the desktop app's), else ~/kaizen.
const kaizenDir = () => process.env.KAIZEN_HOME || join(home, "kaizen");
// The desktop app runs on its own bun, so a user can have none. Agents then lack the `kaizen` command (the launcher in
// ~/.local/bin runs `bun`), which kaizen runs call (`kaizen state`, `kaizen model`). The page says how to install bun,
// on the board's own system. Read per request from the board's PATH, which a reopened app takes from the login shell.
// The app's own bun does not count (on Windows the board puts its folder on PATH): it moves, and the user cannot run it.
const userBun = () => { const b = Bun.which("bun"); return !!b && resolve(b) !== resolve(process.execPath); };
const bunMissing = () =>
  DESKTOP_BUNDLED && !userBun()
    ? { command: process.platform === "win32" ? 'powershell -c "irm bun.sh/install.ps1 | iex"' : "curl -fsSL https://bun.sh/install | bash", version: VERSION }
    : null;
delete process.env.KAIZEN_DESKTOP_BUNDLED;
// An upgrade replaces the page files under a running board but not its code, and a
// page newer than its server sends ops the server does not know ("unknown op").
// So the pages are kept as they were at start, and read live (dev edits) only while
// the installed version is still the one this board runs.
const AT_START = new Map([PAGE, BOARD_JS, NOTES_PAGE, NOTES_JS, TERM_JS, TERM_CSS, EDITOR_JS, VIDEO_PAGE, VIDEO_JS, ANNOTATE_JS, UI_CSS, POPUP_PAGE, POPUP_JS, BOOT_JS, ...Object.values(STYLES)].map((f) => [f, existsSync(f) ? readText(f) : null]));
// `bun run dev` (cli/dev.ts) sets KAIZEN_DEV: every page file is read from disk on each request, and pages get a small
// script that reloads them when the dev script has rebuilt the bundles (GET /__dev/stream, POST /__dev/reload). The stream
// says which build is current, so a page whose connection had dropped reloads as soon as it is back.
let devBuild = `${Date.now()}`;
const DEV = process.env.KAIZEN_DEV === "1";
const DEV_TAG = `<script>{let n;new EventSource("/__dev/stream").onmessage=(e)=>{if(n!==undefined&&e.data!==n)location.reload();n=e.data}}</script>`;
const served = (f: string) => {
  const body = DEV ? (existsSync(f) ? readText(f) : null) : installed() === VERSION && existsSync(f) ? readText(f) : AT_START.get(f) ?? null;
  return DEV && body !== null && f.endsWith(".html") ? body.replace("</head>", DEV_TAG + "</head>") : body;
};

// A board answers at url and runs the installed version. A board from before the
// version header sends none, so it counts as stale too.
// Which terminal the board launched for which stage of a run (plan, impl, review): runs/<id>/terminals.json.
// What /file may serve: a file under a run's (or the state dir's) attachments/ folder, in a subfolder too (a run that
// keeps one increment's screenshots in attachments/inc1/), never a "." or ".." segment, so nothing outside it.
export const attachmentPath = (p: string) =>
  /^(runs\/[\w.-]+\/)?attachments(\/[\w.-]+)+$/.test(p) && !p.split("/").some((s) => /^\.+$/.test(s));
// Loopback hosts only; shared by /open-url and /frameable so the board is never a way to reach other sites.
const isLoopback = (u: URL) => ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
// /frameable also answers for public sites (a board opened over the tailnet frames them in a plain iframe, and most
// refuse): a host is public only when every address it resolves to is outside loopback, private, link-local,
// CGNAT/tailnet and unspecified ranges, so the board never probes this computer's LAN. Exported for the test.
export function privateIp(ip: string): boolean {
  const m = /^(?:::ffff:)?(\d+)\.(\d+)\.(\d+)\.(\d+)$/i.exec(ip);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || a >= 224;
  }
  const v = ip.toLowerCase().replace(/^\[|\]$/g, "");
  return v === "::" || v === "::1" || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith("::ffff:");
}
const publicHost = async (h: string) => {
  try {
    const all = await dnsLookup(h.replace(/^\[|\]$/g, ""), { all: true });
    return all.length > 0 && !all.some((a) => privateIp(a.address));
  } catch { return false; }
};

// The Preview button: the workspace's own `dev` (or `start`) script from package.json, run with
// the package manager its lockfile names. Never a command from the page or a run's text.
export function devCommand(dir: string): string[] | null {
  let scripts: Record<string, unknown> = {};
  try { scripts = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).scripts ?? {}; } catch { return null; }
  const name = ["dev", "start"].find((n) => typeof scripts[n] === "string");
  if (!name) return null;
  const pm = existsSync(join(dir, "bun.lock")) || existsSync(join(dir, "bun.lockb")) ? "bun"
    : existsSync(join(dir, "pnpm-lock.yaml")) ? "pnpm"
    : existsSync(join(dir, "yarn.lock")) ? "yarn" : "npm";
  return [pm, "run", name];
}

// From `ss -ltnpH`: the ports listened on by a process whose working folder is inside ws. A process
// named in `skip` (the agents: Claude Code listens on a local port of its own) is never the app.
export function devPorts(ss: string, cwdOf: (pid: string) => string, ws: string, skip: string[] = []): number[] {
  const ports = new Set<number>();
  for (const line of ss.split("\n")) {
    if (skip.includes(/users:\(\("([^"]+)"/.exec(line)?.[1] ?? "")) continue;
    const port = /:(\d+)\s+\S+:\*/.exec(line)?.[1];
    for (const [, pid] of line.matchAll(/pid=(\d+)/g)) {
      const cwd = cwdOf(pid);
      if (port && cwd && (cwd === ws || cwd.startsWith(ws + "/"))) ports.add(Number(port));
    }
  }
  return [...ports].sort((a, b) => a - b);
}

// A run whose launched terminal is still alive (automations treat it as open).
const runLive = (dir: string, id: string) => Object.values(stagesOf(dir, id)).some((k) => !!ptyState(k)?.alive);
export const stagesOf = (dir: string, id: string): Record<string, string> => { try { return JSON.parse(readText(join(dir, "runs", id, "terminals.json"))) ?? {}; } catch { return {}; } };
export const markStage = (dir: string, id: string, stage: string, key?: string) => {
  if (!stage || !key || !id || /^\.+$/.test(id)) return;
  try { if (!statSync(join(dir, "runs", id)).isDirectory()) return; } catch { return; }   // only an existing runs/<id>
  try { writeFileSync(join(dir, "runs", id, "terminals.json"), JSON.stringify({ ...stagesOf(dir, id), [stage]: key })); } catch { /* the run dir is gone */ }
};

export async function current(url: string) {
  const r = await fetch(url, { signal: AbortSignal.timeout(1500) }).catch(() => null);
  return !!r?.ok && r.headers.get("x-kaizen-version") === VERSION;
}

// The newest kaizen on npm, asked at most every six hours; a failed ask is retried
// on the next one; fresh (Settings' Check for updates) skips the cache. Same registry
// call as npmLatest() in install.ts, which exports nothing.
let latest: { v: string | null; at: number } = { v: null, at: 0 };
async function npmLatest(fresh = false) {
  if (!fresh && latest.v && Date.now() - latest.at < 6 * 3600_000) return latest.v;
  try {
    const r = await fetch("https://registry.npmjs.org/kaizen-agent/latest", { signal: AbortSignal.timeout(10000) });
    const v = ((await r.json()) as { version?: string }).version ?? null;
    if (v) latest = { v, at: Date.now() };
    return v;
  } catch { return null; }
}
// a is a later release than b: dotted numbers compared in order, so 1.30.0 > 1.4.0.
// A dev checkout ahead of npm is not offered an "update" back down.
export function newer(a: string, b: string) {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d > 0;
  }
  return false;
}

// What each newer release brings, for the update bar's What's new: the GitHub release
// titles ("v1.35.0: project logos, ...") above `from`, newest first. Cached like
// npmLatest; GitHub unreachable gives none and the bar shows no What's new.
let rel: { list: { v: string; text: string }[]; at: number } = { list: [], at: 0 };
async function releaseNotes(from: string, fresh = false) {
  if (fresh || !rel.list.length || Date.now() - rel.at > 6 * 3600_000) {
    try {
      const r = await fetch("https://api.github.com/repos/hfadhlullah/kaizen/releases?per_page=30", { signal: AbortSignal.timeout(10000) });
      const list = ((await r.json()) as { tag_name: string; name?: string }[])
        .map((x) => ({ v: x.tag_name.replace(/^v/, ""), text: (x.name || "").replace(/^v?[\d.]+:\s*/, "") }))
        .filter((x) => x.text);
      rel = { list, at: Date.now() };
    } catch {}
  }
  return rel.list.filter((x) => newer(x.v, from));
}

type Opts = { port?: number; open?: boolean };

export async function web(repoDir: string, opts: Opts = {}) {
  // A board started from the shortcut has no terminal to show a crash in, so any
  // crash is written where it can be read afterwards.
  const log = join(home, ".kaizen", "web.log");
  for (const ev of ["uncaughtException", "unhandledRejection"] as const) {
    process.on(ev, (err: unknown) => {
      const line = `${new Date().toISOString()} ${ev}: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`;
      try { appendFileSync(log, line); } catch { /* nowhere to write */ }
      console.error(line);
      if (ev === "uncaughtException") process.exit(1);
    });
  }
  // Before anything looks for an agent on PATH: the board starts agents itself, and
  // from a launcher it would otherwise have none of the user's shell setup.
  adoptLoginEnv();
  // After the login shell's variables: Bun runs that probe with the board's original
  // environment, so it hands back what was removed at load and adoptLoginEnv put it back.
  // The desktop app's flag never leaves this board, and nor does its KAIZEN_HOME (the
  // bundled copy's folder, which the board has as repoDir and reads no more): its
  // terminals and agents get the user's own install. A KAIZEN_HOME the user set is kept.
  delete process.env.KAIZEN_DESKTOP_BUNDLED;
  if (DESKTOP_BUNDLED && process.env.KAIZEN_HOME && resolve(process.env.KAIZEN_HOME) === resolve(repoDir)) delete process.env.KAIZEN_HOME;
  // Where the board started. Each page picks its own project and names it in the
  // x-kz-dir header, so a phone choosing another project never moves this tab.
  const boardState = locate();
  if (boardState && dirname(boardState) !== home) remember(dirname(boardState));
  // The "Projects folder" setting, resolved; empty when unset.
  const projectsRoot = async () => {
    const { listSettings } = await import("./settings.ts");
    let root = listSettings(repoDir).rows.find((r) => r.key === "board.projects_dir")?.value ?? "";
    if (root.startsWith("~")) root = home + root.slice(1);
    // Typed on Windows as d:\work, D:/work or Git Bash /d/work: one spelling, the one
    // remember() and the known-project check use, or /d/work reads as C:\d\work.
    return root ? resolve(nativePath(root)) : "";
  };
  // .kaizen is not a sign of one: a group folder that was chosen once has it, and
  // must keep showing what is inside.
  const isProject = (d: string) => [".git", "package.json"].some((m) => existsSync(join(d, m)));
  // A group holds projects: no project marker of its own, and folders inside. An empty
  // folder is a project not started yet (New project… makes one), never a group.
  const isGroup = (d: string) => {
    if (isProject(d)) return false;
    try { return readdirSync(d, { withFileTypes: true }).some((e) => e.isDirectory() && !e.name.startsWith(".") && e.name !== "node_modules"); }
    catch { return false; }
  };
  // Folders under the "Projects folder" setting that have no .kaizen yet, offered in
  // the project list so one can be chosen without a terminal. A folder that does not
  // look like a project itself (no .git, no package.json) is taken for a group of
  // them, and its own folders are offered instead: ~/Projects/<client>/<project>.
  const fresh = async () => {
    const root = await projectsRoot();
    if (!root) return [];
    const dirs = (d: string) => {
      try {
        return readdirSync(d).filter((n) => !n.startsWith(".") && n !== "node_modules")
          .map((n) => join(d, n)).filter((p) => { try { return statSync(p).isDirectory(); } catch { return false; } });
      } catch { return []; }
    };
    // One already set up but never opened joins the known projects instead.
    return dirs(root).flatMap((d) => isGroup(d) ? dirs(d) : [d])
      .filter((d) => existsSync(join(d, ".kaizen")) ? (remember(d), false) : true).sort();
  };

  // New project…: a folder in the Projects folder setting (else ~/Projects) or at `to`,
  // empty or new, with .kaizen (and a git repository when asked), registered.
  // check: only say where it would go.
  async function makeProject(name: string, t = "", check = false, git = false): Promise<{ dir: string; git?: boolean } | { to: string } | { error: string; status?: number }> {
    const dflt = join((await projectsRoot()) || join(home, "Projects"), name);
    // The page asks while the name is typed: "con" on the way to "config" is no error yet.
    if (check) return { to: t ? resolve(home, nativePath(t.startsWith("~") ? home + t.slice(1) : t)) : dflt };
    if (winBad(name)) return { error: "name the project: a folder name, without / \\ : * ? \" < > |, not ending in a dot or space, and not CON, NUL, COM1 or the like" };
    const d = destDir(t || dflt, home, knownProjects(), await projectsRoot());
    if ("error" in d) return { error: d.error };
    const to = d.dir;
    let used = false;
    try { used = readdirSync(to).length > 0; } catch (e) { used = existsSync(to); }
    if (used) return { error: `${to} already exists and is not empty`, status: 409 };
    // A drive that is not there, a read-only folder, a path too long: said in a toast, not a crash.
    try { mkdirSync(join(to, ".kaizen"), { recursive: true }); }
    catch (e) { return { error: `could not create ${to}: ${(e as Error).message}` }; }
    // A failed git init leaves a project without a repository: said, not rolled back.
    const inited = git ? run(["git", "init", "-q", "--", to], to).ok : undefined;
    if (inited) try { ignoreKaizen(to); } catch { /* the project still works */ }
    notePointer(to);
    remember(to);
    changed();
    return { dir: join(to, ".kaizen"), ...(git ? { git: inited } : {}) };
  }

  // Settings' scope, named by a project's state dir or "all": the project folder, null
  // for All projects (~/.kaizen/config.yml), false for a folder the board does not know.
  // No scope at all keeps the old resolution from the board's cwd, for older callers.
  const settingsScope = (s: string | null) =>
    !s ? undefined : s === "all" ? null : s !== join(home, ".kaizen") && states(true).includes(canonState(s)) ? dirname(canonState(s)) : false as const;

  // An incoming state dir in the registry's spelling (symlinks resolved), so a symlinked project still matches.
  const canonState = (d: string) => { const c = join(canonPath(dirname(d)), basename(d)); return c !== d && states(true).includes(c) ? c : d; };
  const states = (all: boolean, cur = boardState) => (all || !cur
    ? [...knownProjects().map((d) => join(d, ".kaizen")), join(home, ".kaizen")]
    : [cur]
  ).filter((d, i, arr) => arr.indexOf(d) === i && existsSync(d));

  // The brain is a folder of notes and nothing else: the Notes page may open it, no other route takes it as a project.
  const BRAIN = join(home, ".kaizen", "brain");
  let brainAsked = 0;
  // A backup that stopped cannot say so itself: the board looks too (at most one notice a day, whoever sees it first).
  const lateCheck = () => void import("./backup.ts").then((m) => m.warnIfLate()).catch(() => {});
  setTimeout(lateCheck, 60_000).unref?.();
  setInterval(lateCheck, 3600_000).unref?.();
  const vaultDirs = () => (existsSync(BRAIN) ? [...states(true), BRAIN] : states(true));

  // A run's decision sent to its agent: the agent already open in this run's card takes it
  // there, as it takes a fix: no second tab of the same conversation. With none, the run's
  // conversation continues in one new window, and then the idle one ends. A failed launch
  // leaves it open, since the decision went nowhere.
  const sendDecision = (dir: string, id: string, awaiting: string, why?: string, answers?: string[]) => {
    const text = approvalPrompt(id, awaiting, why, answers);
    const live = liveAgent(dir, id);
    const before = Date.now();
    const r = live ? { ok: true as const, pty: live.key, agent: live.cmd, reused: true } : launchRun({ severity: null, where: null, text, raw: text }, dir, id, inCard);
    if (live) submitPty(live.key, text);
    else if (r.ok) closeSessions(dir, id, { before });
    // The plan's approval starts the build; fixing open findings is the review stage again.
    if (r.ok) markStage(dir, id, awaiting === "approvals.plan" ? "impl" : awaiting === "findings" ? "review" : "", r.pty);
    // Approving the review as-is is the user's acceptance, on record before the
    // agent marks the run done; a revise is not.
    if (r.ok && why === undefined && (awaiting === "approvals.review" || awaiting === "findings")) recordAcceptance(dir, id, "board");
    return { r, live };
  };
  // A task whose run was just approved picks the approval up as its Looks good.
  const syncTask = (dir: string, taskId: string) => {
    try { const found = tasks.resolveTask(dir, taskId); if (found) taskService.reconcile(found.state, found.task, taskHooks); } catch { /* the next read reconciles */ }
  };
  const taskHooks = {
    approve: (dir: string, id: string, awaiting: string) => { const { r } = sendDecision(dir, id, awaiting); return r.ok ? null : (r.why || "The run's agent could not be reached"); },
    launch: (dir: string, id: string, text: string, task: tasks.Task, pick?: any) => {
      const live = liveAgent(dir, id);
      if (live) { submitPty(live.key, text); return { ok: true, pty: live.key }; }
      return launchRun({ severity: null, where: null, text, raw: text }, dir, id, { ...inCard, ...(pick ? { agent: KNOWN_AGENTS.some((a) => a.cmd === pick.agent) ? pick.agent : undefined, account: typeof pick.account === "string" ? pick.account : undefined, explore: typeof pick.explore === "boolean" ? pick.explore : undefined, yolo: pick.yolo === true } : {}), task: { id: task.id, requirePlanConfirmation: !task.initialConfirmed } });
    },
    alive: (key: string) => ptyState(key)?.alive === true,
    idle: (key: string) => { const s = ptyState(key); return s ? Date.now() - (s.lastOut ?? s.born) : 0; },
    asking: (key: string) => ptyState(key)?.asking === true,
    // Claude Code and Codex menus take a digit, a "No, exit" menu the arrow; Esc backs out. ponytail: a prompt worded otherwise still needs the terminal.
    answer: (key: string, yes: boolean) => answerPty(key, yes),
    stop: (key: string) => killPty(key),
    find: (dir: string, run: string) => liveAgent(dir, run)?.key,
  };
  const taskPump = setInterval(() => {
    for (const dir of states(true)) for (const task of tasks.listTasks(dir)) {
      // A stopping task is asked to stop again until its terminal is gone, not only when someone opens it.
      // A ready task also picks up its run's acceptance given in the agent terminal (kaizen done --user-approved).
      if ((task.status === "stopping" || task.status === "ready") && !task.archived) { try { if (taskService.reconcile(dir, task, taskHooks).revision !== task.revision) changed(); } catch { /* next pass */ } if (task.status === "stopping") continue; }
      // A working task whose agent died is noticed and started again here, not only when someone opens it.
      if (["working", "interrupted", "failed"].includes(task.status) && !task.archived) { try { const r = taskService.autoRecover(dir, taskService.reconcile(dir, task, taskHooks), taskHooks); if (r.revision !== task.revision) changed(); } catch { /* next pass */ } continue; }
      if (task.pendingDecision || !task.inputs.some(i => i.state === "queued")) continue;
      // Sends what waits. What nothing can send any more becomes "Needs you" in reconcile.
      try { const t = taskService.reconcile(dir, task, taskHooks); if (taskService.dispatchReady(dir, t.id, taskHooks).revision !== task.revision) changed(); } catch { /* CAS conflict: next pass reads the new state */ }
    }
  }, 1000);
  taskPump.unref();
  const taskProjects = () => states(true).filter(d => d !== join(home, ".kaizen")).map(dir => ({ dir, name: label(dir) }));
  // Hostnames the user opted into (KAIZEN_WEB_HOSTS or ~/.kaizen/web-hosts, e.g. a
  // `tailscale serve` name): matched exactly, empty when neither is set.
  const extraHosts = { has: (h: string) => webHosts().has(h) };

  // Any tab on this machine can reach loopback. GET only reads the user's own
  // files, but a page on the wider web must not. For reads only: a write takes strict(),
  // since a page on another local port passes this and a text/plain POST needs no preflight.
  const local = (req: Request) => {
    const origin = req.headers.get("origin");
    if (!origin) return true;                      // curl, same-origin fetch on old browsers
    try {
      const h = new URL(origin).hostname;
      return h === "127.0.0.1" || h === "localhost" || h === "[::1]" || h === "::1" || extraHosts.has(h);
    } catch { return false; }
  };
  // The viewer sits at this machine: not a tailnet host, a phone, or anything that came through a proxy.
  const onThisComputer = (req: Request, srv: { requestIP(r: Request): { address: string } | null }) => {
    const host = (() => { try { return new URL(req.url).hostname; } catch { return ""; } })();
    return (host === "127.0.0.1" || host === "localhost") && /^(127\.|::1$|::ffff:127\.)/.test(srv.requestIP(req)?.address ?? "")
      && !["x-forwarded-for", "x-forwarded-host", "forwarded", "tailscale-user-login", "tailscale-user-name"].some((h) => req.headers.has(h));
  };
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const bad = (why: string, status = 400) => json({ error: why }, status);
  // Stricter than local(), for routes that start a process: another local server's page
  // (the dev server a localhost tab frames) shares the hostname, so the port must match
  // too, and a JSON content type forces a preflight that a foreign page cannot pass.
  const sameOrigin = (req: Request) => {
    const origin = req.headers.get("origin");
    let same = !origin;
    try { if (origin) { const o = new URL(origin); same = o.host === req.headers.get("host"); } } catch { /* bad origin */ }
    return same;
  };
  // One-time token for turning an off-by-default skill on; each GET /skills mints a new one. It stops
  // an agent switching itself on by accident, not a local process that reads the board's own page.
  let skillToken = "";
  // What POST /skills/inspect looked at, by its one-time token: an install must name the same thing (cli/store-gate.ts).
  const inspected = gate();
  // A preflight that stopped a land: its one-time go-ahead, per run and step, and what it found.
  const preflights = new Map<string, { token: string; p: import("./preflight.ts").Preflight }>();
  // Runs the preflight before a push or merge. null: go on. Otherwise the 409 to send back.
  const gatePreflight = async (dir: string, id: string, op: string, override: unknown, extraFiles: string[] = []) => {
    const { preflight, writePreflight } = await import("./preflight.ts");
    const project = dirname(dir), k = `${dir}\0${id}\0${op}`, held = preflights.get(k);
    if (held && typeof override === "string" && override === held.token) {
      preflights.delete(k);
      writePreflight(project, id, held.p, "go ahead (user)");
      return null;
    }
    preflights.delete(k);
    const p = await preflight(project, id, { extraFiles });
    writePreflight(project, id, p, p.clean ? "clean" : "stopped");
    if (p.clean) return null;
    const token = crypto.randomUUID();
    preflights.set(k, { token, p });
    return json({ ok: false, why: "Stopped before landing: other work needs a look first.", preflight: { issues: p.issues, notes: p.notes, base: p.base, branch: p.branch }, token }, 409);
  };
  // REA: a plan the page showed, bound to its one-time token. Only that plan is ever applied.
  let reaPending: { token: string; version: string; clients: string[] } | null = null;
  const dictationSetting = async (k: "model" | "language" | "words") => {
    const { listSettings } = await import("./settings.ts");
    return String(listSettings(repoDir, null).rows.find((r: any) => r.key === `dictation.${k}`)?.value ?? "");
  };
  const strict = (req: Request) => {
    if (!sameOrigin(req)) return bad("cross-origin request refused", 403);
    if (!/^application\/json\b/i.test(req.headers.get("content-type") ?? "")) return bad("json body expected", 415);
    return null;
  };

  // What the Editor's routes need to accept a worktree folder: git's own list of the project's workspaces.
  const edDeps: pf.WorktreeDeps = { listed: (project, fresh) => { if (fresh && workspacesAge(project) > 1000) forgetWorkspaces(project); return workspaces(project).map((w) => w.path); } };
  // A terminal the Editor may type into: a live agent, the board's own agent shell or one of this project's run sessions.
  const agentPty = (dir: string, key: string) => {
    if (!ptyState(key)?.alive) return false;
    const sh = shells.get(key);
    if (sh) return sh.dir === dir && !!(sh.agent || (sh.pid && shellAgent(sh.pid, KNOWN_AGENTS.map((k) => k.cmd))));
    return readSessions(dir).some((x) => x.key === key);
  };

  // Change notification: one SSE stream per open board, fed by fs.watch where it
  // works and a slow poll where it does not.
  const clients = new Set<ReadableStreamDefaultController>();
  const devClients = new Set<ReadableStreamDefaultController>();
  // Shells the board started (POST /shell), by /pty key; dead ones drop on the next /shells.
  const shells = new Map<string, { key: string; dir: string; title: string; agent: string; run: string; ws?: string; pid?: number }>();
  const SHELL_CAP = 8;
  // The floating Home workspace's folder: kaizen's own, never a project, so agents start before one is chosen.
  const HOME_WS = join(home, ".kaizen", "home");
  // How to start each of those again, kept off the page's copy: saveLive writes it for the next board. cmd has no first
  // message and no conversation in it; cwd is where the shell last was; a sign-in has no conversation to look for.
  type Again = { cmd: string[]; at: number; cwd: string; sid?: string; account?: string; signIn?: boolean; base?: string };
  const again = new Map<string, Again>();
  // A terminal shows where its live run builds, not where it launched: tabs follow `run`, the rail `ws`.
  const shown = <S extends { key: string; dir: string; run: string; ws?: string }>(x: S): S => {
    const w = linkedWs(x.dir, x.key), project = projectOf(x.dir);
    // A worktree the run just made: refresh the list now, or the rail has no row to put it under.
    if (w && !workspaces(project).some((p) => p.path === w) && workspacesAge(project) > 1000) { forgetWorkspaces(project); workspaces(project); }
    return w ? { ...x, ws: w, run: `ws:${x.dir}:${w}` } : x;
  };
  let usageCache: Usage[] = [];
  let usageAt = 0;
  let boardsFound: Promise<Computer[]> = Promise.resolve([]);
  let boardsAt = 0;
  // Async: a hung tailscale must not stall every terminal socket on this event loop. Null when it is not installed.
  const tailnetStatus = async () => {
    try {
      const p = Bun.spawn(["tailscale", "status", "--json"], { stdout: "pipe", stderr: "ignore", timeout: 5000, windowsHide: true });
      const out = await new Response(p.stdout).text();
      await p.exited;
      return out;
    } catch { return null; }
  };
  const acctUsage = new Map<string, { at: number; usage: Usage | null }>();
  const acctLogin = new Map<string, { at: number; login: Login }>();
  let pending: ReturnType<typeof setTimeout> | null = null;
  const prBusy = new Set<string>();
  // /state costs ~250 ms of this one thread on a big board (git status per project), and
  // every open tab asks at once on each change, stalling terminal output for all of them.
  // A reply is shared until something changes; a git mark for a few seconds, since
  // nothing watches the working trees anyway. Any write request drops both.
  let stateGen = 0;
  const stateCache = new Map<string, { gen: string; at: number; body: string }>();
  const buildSnap = snapWorker();
  let gitGen = 0;
  const STATE_MS = 1000;
  const changed = () => {
    stateGen++;
    if (pending) return;
    pending = setTimeout(() => {
      pending = null;
      for (const c of clients) { try { c.enqueue("data: changed\n\n"); } catch { clients.delete(c); } }
    }, 200);
  };
  // What this board launches runs inside the board, shown on the card.
  const inCard = { card: true, onChange: changed };

  // The agent open in a run's card, the newest when there are several: what the user sees
  // working. Everything sent to a run goes here before any new agent is started.
  const liveAgent = (dir: string, id: string) => {
    const idx = runIndex(dir);
    const own = readSessions(dir).filter((s) => ptyState(s.key)?.alive && ownerOf(dir, s, idx) === id).sort((a, b) => a.started - b.started).pop();
    if (own) return own;
    // A run started by typing /kaizen in a plain tab has no record, only its Claude session.
    let run: any;
    try { run = JSON.parse(readText(join(dir, "runs", id, "state.json"))); } catch { return undefined; }
    const key = run.agent && run.agent !== "claude" ? null : sessionPty(String(run.session ?? ""));
    return key ? { key, cmd: "claude" } : undefined;
  };

  // Start a run's agent again after it ended mid-stage (crashed, closed, a stalled run, or
  // the board restarting for an upgrade), in the conversation it had where the tool can
  // resume one. A run waiting for a decision, or done, gets its conversation back with
  // nothing sent to it -- the user talks to it -- and only when that conversation exists.
  // Never beside a live in-card agent, never on an abandoned run.
  const resumeRun = (dir: string, id: string) => {
    let run: any;
    try { run = JSON.parse(readText(join(dir, "runs", id, "state.json"))); } catch { return { error: "no such run", status: 404 }; }
    if (run.stage === "abandoned") return { error: "this run was abandoned", status: 409 };
    if (liveAgent(dir, id)) return { error: "its agent is still running in its workspace", status: 409 };
    const quiet = run.stage === "done" || !!run.awaiting;
    const own = quiet ? runAgent(dir, id) : null;
    if (quiet && !(own && firstSession(dir, id, own.cmd, projectOf(dir)))) return { error: "no conversation of this run to resume", status: 409 };
    const text = quiet ? "" : resumePrompt(id);
    const before = Date.now();
    // What the card showed before the board went away (saveLive), then a line saying so.
    const idx = runIndex(dir);
    const prev = readSessions(dir).filter((s) => ownerOf(dir, s, idx) === id && existsSync(tailOf(s.key))).pop();
    let seed: string | undefined;
    try { if (prev) seed = readText(tailOf(prev.key)) + RESUMED; } catch { /* shown without it */ }
    const r = launchRun({ severity: null, where: null, text, raw: text }, dir, id, { ...inCard, seed });
    if (r.ok) closeSessions(dir, id, { before });
    if (r.ok && prev) rmSync(tailOf(prev.key), { force: true });
    changed();
    return r;
  };

  // Runs whose in-card agent was live when the board stopped (Settings' Update, Ctrl-C,
  // systemd) or died: the agents end with the old board, so the new one starts them
  // again (resumeRun). Each entry keeps its session key, so a task whose run had not
  // written state.json yet is matched to its run by the new board, once that run exists.
  // On a stop the agents are ended here, not left to the board's exit, so none outlives
  // it beside its resumed self; a tmux-kept one is only detached and is attached again.
  // While the board runs the list is kept current (crash: true), so a board that died
  // without stopping leaves it too. Each card's last screen goes beside it (tailOf).
  const RESUME_LIST = join(home, ".kaizen", "resume-after-upgrade.json");
  // Opened beside a board that still runs (a dev board next to the app): the list, and the agents on it, are that one's.
  // A list written at a stop is meant for the next board, even while the old one is still closing.
  const beside = (() => { try { const s = JSON.parse(readText(RESUME_LIST)); return !!s.crash && !!s.board && s.board.pid !== process.pid && tasks.boardRuns(s.board); } catch { return false; } })();
  const TAILS = join(home, ".kaizen", "pty");
  const tailOf = (key: string) => join(TAILS, `${key}.log`);
  type Live = { dir: string; key: string; run: string | null; tmux?: string; resumed?: number };
  // Sessions this board started again after a crash, and when: written into the list so
  // a board that dies again within CRASH_AGAIN_MS does not start them a third time.
  const autoResumed = new Map<string, number>();
  const CRASH_AGAIN_MS = 120_000;
  const written = new Map<string, number>();
  const owners = new Map<string, { dir: string; run: string | null }>(), unrecorded = new Set<string>();
  let stopping = false, lastList = "";
  type SavedShell = { dir: string; title: string; agent: string; run: string; ws: string; key: string } & Again;
  // Written beside and moved into place: a computer that loses power mid-write keeps the list before it.
  const writeList = (body: object) => { writeFileSync(RESUME_LIST + ".tmp", JSON.stringify(body), { mode: 0o600 }); renameSync(RESUME_LIST + ".tmp", RESUME_LIST); };
  const saveLive = (crash = false) => {
    if (stopping) return;
    const live = new Set(ptyKeys().filter((k) => ptyState(k)?.alive || cutOff(k)));
    for (const k of again.keys()) if (!live.has(k)) again.delete(k);
    if (!live.size) {
      if (lastList && !beside) { rmSync(RESUME_LIST, { force: true }); lastList = ""; }
      return;
    }
    // Which project and run each session belongs to, found once: a run owns its session
    // for good, so only new sessions and tasks' ones send the walk through every project.
    // A key no project records (a Terminal page shell) is looked for once.
    for (const m of [owners, written, autoResumed]) for (const k of m.keys()) if (!live.has(k)) m.delete(k);
    for (const k of unrecorded) if (!live.has(k)) unrecorded.delete(k);
    if ([...live].some((k) => !unrecorded.has(k) && !owners.get(k)?.run)) {
      for (const d of states(true)) {
        const idx = runIndex(d);
        for (const s of readSessions(d)) if (live.has(s.key) && !owners.get(s.key)?.run) owners.set(s.key, { dir: d, run: ownerOf(d, s, idx) });
      }
      for (const k of live) if (!owners.has(k)) unrecorded.add(k);
    }
    const list: Live[] = [...live].flatMap((key) => {
      const o = owners.get(key);
      return o ? [{ dir: o.dir, key, run: o.run, ...(ptyTmux(key) ? { tmux: ptyTmux(key)! } : {}), ...(autoResumed.has(key) ? { resumed: autoResumed.get(key) } : {}) }] : [];
    });
    // Terminals and agents the board's own + menu started (no run owns them): started again by their argv, an agent
    // with its conversation. Claude's is read as it runs, since /clear begins another; the other tools' at the start.
    const shellList: SavedShell[] = [...shells.values()].flatMap((x) => {
      const a = again.get(x.key), st = ptyState(x.key);
      if (!a || !live.has(x.key) || !x.ws) return [];
      if (st?.alive && st.pid) {
        if (x.agent === "claude") a.sid = claudeSid(st.pid) ?? a.sid;
        else if (!x.agent) try { a.cwd = readlinkSync(`/proc/${st.pid}/cwd`); } catch { /* Linux only: elsewhere the folder it began in */ }
      }
      return [{ dir: x.dir, title: x.title, agent: x.agent, run: x.run, ws: x.ws, key: x.key, ...a }];
    });
    try {
      mkdirSync(TAILS, { recursive: true, mode: 0o700 });
      for (const { key } of [...list, ...shellList]) {
        const total = ptyState(key)!.total, t = written.get(key) === total ? null : ptyTail(key);
        if (t) { writeFileSync(tailOf(key), t, { mode: 0o600 }); written.set(key, total); }
      }
      const body = JSON.stringify([list, shellList]);
      if (!beside && (!crash || body !== lastList)) writeList({ at: Date.now(), crash, board: tasks.boardMark(), list, shells: shellList });
      lastList = body;
    } catch { /* nothing resumes; the card offers Resume */ }
    if (crash) return;
    stopping = true;
    for (const k of live) if (!detachPty(k)) exitPty(k, 200);
  };
  // ponytail: a 3s tick, so a crash loses up to 3s of screen; hook push() if that matters.
  const keepList = setInterval(() => saveLive(true), 3000);
  // A task's session, until its run exists and owns it (ownerOf).
  const taskPty = new Map<string, string>();
  // Backlog items this board launched whose run has not written its state.json yet:
  // shown as starting, like a started task. Forgotten on restart; the card then offers Run again.
  const backlogLaunched = new Set<string>();
  // The card's newest in-card session, live or recently ended. Sessions are only read
  // while this board has any, so /state costs nothing more for terminal launches.
  // Owners are worked out once per /state: per card it re-read every session and every
  // run's state.json, about a second on a board of 400 runs.
  const ptyOf = (cards: Card[]) => {
    const live = new Set(ptyKeys());
    if (!live.size) return Object.assign(() => undefined, { cmd: (_k: string) => undefined as string | undefined });
    // Which agent each live terminal runs, from the session records: a run being born has no tag for it yet.
    const cmdOf = new Map<string, string>();
    for (const d of new Set(cards.map((c) => c.state))) for (const s of readSessions(d)) if (live.has(s.key) && s.cmd) cmdOf.set(s.key, s.cmd);
    const runs = new Map<string, string[]>();
    const planKeys = new Set(taskPty.values());
    for (const d of new Set(cards.filter((c) => c.kind === "run").map((c) => c.state))) {
      const ids = runIndex(d);
      for (const s of readSessions(d))
        if (live.has(s.key)) {
          const owner = ownerOf(d, s, ids);
          const k = `${d}\0${owner}`;
          // The task's agent that began this run is its plan terminal: recorded once the run exists.
          if (owner && planKeys.has(s.key) && !stagesOf(d, owner).plan) markStage(d, owner, "plan", s.key);
          runs.set(k, [...(runs.get(k) ?? []), s.key]); // oldest first: the newest is the card's
        }
    }
    return Object.assign((c: Card) => {
      const keys = c.kind === "run" ? runs.get(`${c.state}\0${c.id}`) ?? [] : [taskPty.get(`${c.state}\0${c.text}`)].filter((k): k is string => !!k && live.has(k));
      const key = keys.at(-1);
      if (!key) return undefined;
      const st = ptyState(key)!;
      // A finished run's agent that has ended has nothing left to show or resume.
      if (!st.alive && (c.status === "done" || c.status === "abandoned")) return undefined;
      // Every agent session the run has had on this board, for the workspace's Agent tabs.
      const all = keys.filter((k) => ptyState(k)?.alive || k === key);
      return { key, alive: st.alive, asking: st.asking, busy: st.busy, lastOut: st.lastOut, all, agent: cmdOf.get(key), stages: c.kind === "run" ? stagesOf(c.state, c.id!) : undefined };
    }, { cmd: (k: string) => cmdOf.get(k) });
  };
  // A worktree run's second agent: opened on request, watched, and its end told to the first.
  const tendHandoff = (dir: string, project: string, id: string) => {
    const h = readHandoff(dir, id);
    if (!h) return;
    // Its own catch: a fault here must read as a fault, not as "no board".
    try { tendOne(dir, project, id, h); } catch (err: any) {
      console.error(`handoff ${id}: ${err?.stack ?? err}`);
      if (h.status === "requested") refused(dir, id, `the board failed: ${err?.message ?? err}`);
    }
  };
  const tendOne = (dir: string, project: string, id: string, h: Handoff) => {
    if (requestOpen(h, Date.now())) {
      const cwd = codeDir(project, id), key = "sh-" + crypto.randomUUID().slice(0, 8);
      const prompt = `/kaizen run ${id}. You are the worktree agent of this run: the project is ${project}, its run files are in ${join(dir, "runs", id)}, and you work in ${cwd}. ` +
        `Build, review and run the fix loop as the spec says. Do not run kaizen done or land. When finished run: kaizen handoff done. If you cannot go on run: kaizen handoff blocked "<reason>".`;
      const l = cwd === project ? "the run has no worktree" : agentLine(project, id, prompt, "own", undefined, handoffModel(project, id));
      if (typeof l === "string") { refused(dir, id, l); changed(); return; }
      if (!started(dir, id, key)) return; // declined meanwhile: the first agent is building
      for (const k of Object.keys(process.env)) if (CHILD_ENV.test(k)) delete process.env[k];
      if (l.agent === "claude") trustFolder(cwd, l.trust);
      try {
        const pid = startPty(key, l.argv, cwd, undefined, changed, { trust: !!l.agent && autoTrust(cwd), env: { KAIZEN_RUN_ID: id, KAIZEN_TERM: key } });
        shells.set(key, { key, dir, title: `Build ${id}`, agent: l.agent, run: `run:${dir}:${id}`, ws: cwd, pid });
        unlinkTerm(dir, h.parent_terminal);
      } catch (err: any) { move(dir, id, ["running"], { status: "failed", reason: err?.message ?? String(err) }); }
      changed();
      return;
    }
    const child = ptyState(h.child_terminal ?? "");
    if (childDied(h, !!child?.alive)) { move(dir, id, ["running", "quiet"], { status: "failed", reason: child ? "the worktree agent's terminal ended without a report" : "the board restarted and the worktree agent stopped; run kaizen handoff start again to continue" }); changed(); return; }
    if (childQuiet(h, child, Date.now())) { move(dir, id, ["running"], { status: "quiet", reason: "the worktree agent has gone quiet without a report" }); changed(); return; }
    const now = readHandoff(dir, id), parent = ptyState(h.parent_terminal);
    if (wakeAction(now, parent ? { ...parent, typedAt: parent.typedAt ?? 0 } : null, Date.now()) === "send") { markWoken(dir, id); submitPty(h.parent_terminal, wakeLine(id, now!)); changed(); }
  };
  // Orchestration: the only place a worker's terminal starts. A worker asks for it in workers.json
  // (`kaizen worker start`); with the mode off no such file exists, so this finds nothing.
  // startWorker re-checks the stage, the frozen settings, the count and the plan before anything runs.
  let workersAt = 0;
  const spawnWorkers = () => {
    if (process.platform === "win32" || !ptySupported || Date.now() - workersAt < 300) return;
    workersAt = Date.now();
    for (const dir of states(true)) {
      if (dir === join(home, ".kaizen")) continue;
      const project = projectOf(dir);
      for (const { id, wid } of requested(project)) {
        const r = startWorker(project, id, wid);
        if (!r.ok) { failStart(project, id, wid, r.why); continue; }
        const l = r.launch, key = "sh-" + crypto.randomUUID().slice(0, 8);
        for (const k of Object.keys(process.env)) if (CHILD_ENV.test(k)) delete process.env[k];
        if (l.agent === "claude") trustFolder(l.cwd, l.trust);
        try {
          const pid = startPty(key, l.argv, l.cwd, undefined, changed, { trust: !!l.agent && autoTrust(l.cwd), env: { ...l.env, KAIZEN_TERM: key } });
          shells.set(key, { key, dir, title: l.title, agent: l.agent, run: `run:${dir}:${id}`, ws: l.cwd, pid });
          markRunning(project, id, wid, key, l);
        } catch (err: any) { failStart(project, id, wid, err?.message ?? String(err)); }
        changed();
      }
      try {
        const runs = join(dir, "runs");
        for (const id of existsSync(runs) ? readdirSync(runs) : []) {
          if (sweep(project, id, (k) => !!ptyState(k)?.alive)) changed();
          tendHandoff(dir, project, id);
        }
      } catch { /* the next tick tries again */ }
    }
  };
  const watchers: FSWatcher[] = [];
  const watchAll = () => {
    for (const w of watchers) { try { w.close(); } catch { /* gone */ } }
    watchers.length = 0;
    for (const dir of states(true)) {
      // An unhandled 'error' on a watcher (Windows: a watched dir renamed, EPERM on
      // a locked file) would end the process; the poll covers what the watch misses.
      try { watchers.push(watch(dir, { recursive: true }, () => { changed(); spawnWorkers(); }).on("error", () => {})); } catch { /* poll covers it */ }
    }
  };
  watchAll();
  // The poll only speaks when something moved: a board reloading every two
  // seconds for nothing is worse than no fallback at all.
  const fingerprint = () => {
    let sum = 0;
    for (const dir of states(true)) {
      for (const f of ["inbox.md", "backlog.md", "archive.md", "sources.json", "icebox.json", "boards.json"]) { try { sum += statSync(join(f.endsWith(".json") ? iceDir(dir) : dir, f)).mtimeMs; } catch { /* absent */ } }
      const runs = join(dir, "runs");
      if (!existsSync(runs)) continue;
      for (const id of readdirSync(runs)) { try { sum += statSync(join(runs, id, "state.json")).mtimeMs; } catch { /* absent */ } }
    }
    return sum;
  };
  let last = fingerprint();
  let seen = states(true).join("\n");
  let ticks = 0;
  const awake = awakeHolder();
  const poll = setInterval(() => {
    awake.sync(wantAwake(keepAwake(), ptyKeys().some((k) => ptyState(k)?.alive && !(shells.has(k) && !shells.get(k)!.agent))));
    // Once a minute: windows of runs finished or abandoned past the grace are closed.
    if (++ticks % 30 === 0) for (const dir of states(true)) sweepSessions(dir);
    // A project registered since start (a run launched into a fresh dir) gets a watcher too.
    const now = states(true).join("\n"); if (now !== seen) { seen = now; watchAll(); }
    const fp = fingerprint(); if (fp !== last) { last = fp; changed(); }
    spawnWorkers();
  }, 2000);

  // The schedule: once a minute, gather every request source that is due. It writes
  // icebox.json and sources.json only, never a state.json, and starts nothing. All of
  // it sits in a try: an uncaught error here would end the board.
  // Board captures sorted by ChatGPT, one at a time per project, after the capture has answered.
  // A failure leaves the item sorted by the rules ("unsorted"), for /kaizen discover.
  const sorting = new Map<string, Promise<void>>();
  const sortLater = (dir: string, id: string) => {
    const run = async () => {
      const it = readIcebox(dir).find((x) => x.id === id);
      if (!it || (it.sorted ?? "rules") !== "rules") return;
      const r = await chatgpt.sortItem(dir, it, await setting("sources.model"), (await setting("sources.effort")) || "low");
      if (r.ok && applySort(dir, id, r.kind, r.tags)) changed();
      else if (!r.ok) console.error(`[icebox] sort ${id}: ${r.note}`);
    };
    const next = (sorting.get(dir) ?? Promise.resolve()).then(run, run).catch((e) => console.error("[icebox] sort", e));
    sorting.set(dir, next);
  };
  // A Reddit link's own pictures, read by the kaizen browser after the capture is saved (it takes seconds and may
  // be busy gathering). One browser at a time; a failure leaves the card on Reddit's preview picture.
  let reading: Promise<unknown> = Promise.resolve();
  const mediaLater = (dir: string, id: string) => {
    const run = async () => {
      const it = readIcebox(dir).find((x) => x.id === id);
      if (!it?.link || !redditPost(it.link.url)) return;
      const r = await (await import("./browser.ts")).redditMedia(it.link.url);
      if (r.ok && setLinkMedia(dir, id, r)) changed();
      else if (!r.ok) console.error(`[icebox] pictures ${id}: ${r.note}`);
    };
    reading = reading.then(run, run).catch((e) => console.error("[icebox] pictures", e));
  };
  const setting = async (key: string) => {
    const { listSettings } = await import("./settings.ts");
    return listSettings(repoDir).rows.find((r) => r.key === key)?.value ?? "";
  };
  const every = async () => (await setting("sources.every")) || "off";
  // Where videos live: the library folder (board.video_dir, default ~/.kaizen), then
  // every known project with a videos/ folder. The page names one by its index.
  const videoPlaces = async () => {
    let d = await setting("board.video_dir");
    if (d.startsWith("~")) d = home + d.slice(1);
    return video.places(d ? resolve(nativePath(d)) : join(home, ".kaizen"), knownProjects());
  };
  video.onJobChange(() => changed());
  // Send targets as last listed: a send may only go to a device the last search found
  // or a chat Hermes listed, never to an address the page makes up.
  let devices: { at: number; list: localsend.Device[]; note: string | null } = { at: 0, list: [], note: null };
  let chats: hermes.Chat[] = [];
  let busy = false;
  const gather = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const ms = (parseInt(await every()) || 0) * 3600_000;   // "off" parses to nothing
      if (ms) for (const dir of states(true)) {
        let list;
        try { list = readSources(dir); } catch { continue; }   // unreadable: left as it is
        // Social sources need a reader that picks posts: only ChatGPT can do that unattended.
        const gpt = await setting("sources.agent") === "chatgpt" && chatgpt.status().connected;
        for (const s of list) {
          if (s.paused || !due(s, ms, Date.now())) continue;
          if (!socialOf(s.url)) { if ((await gatherSource(dir, s.url)).added) changed(); }
          else if (gpt) { await chatgpt.gatherSource(dir, s.url, await setting("sources.model"), (await setting("sources.effort")) || "low"); changed(); }
        }
      }
    } catch { /* the next tick tries again */ }
    busy = false;
  }, 60_000);

  // Automations: a due rule starts a run in its own project. Own busy flag; a fire may wait on a precheck.
  let autoBusy = false;
  // `kaizen upgrade`, then a new board on this port. The Update button and the automatic update (below) both run it.
  const runUpgrade = async (): Promise<{ ok: true; version?: string } | { error: string; status: number }> => {
    if (upgrading) return { error: "an upgrade is already running", status: 409 };
    if (DESKTOP_BUNDLED) return { error: "this board is the desktop app's copy; the app updates itself", status: 409 };
    // The automatic update at start can come while this board still waits for its port (a stale board holding it).
    if (!server) return { error: "the board is still starting; try again in a moment", status: 409 };
    // Windows will not rename ~/kaizen while this board holds files in it, so the
    // upgrade waits in its own process for this one to exit, then starts the board
    // again; ~/.kaizen/upgrade.log keeps what it said. It runs from a copy of cli/,
    // so nothing runs out of ~/kaizen while it is renamed.
    if (process.platform === "win32") {
      const helper = join(home, ".kaizen", "upgrader");
      rmSync(helper, { recursive: true, force: true });
      cpSync(join(repoDir, "cli"), join(helper, "cli"), { recursive: true });
      const log = Bun.file(UPGRADE_LOG);
      Bun.spawn([process.execPath, join(helper, "cli", "install.ts"), "upgrade", "--wait", String(process.pid), "--restart", String(server!.port)], {
        cwd: home, detached: true, stdio: ["ignore", log, log], windowsHide: true,
      }).unref();
      saveLive();
      setTimeout(() => process.exit(0), 300);
      return { ok: true as const };
    }
    upgrading = true;
    try {
      const p = Bun.spawn([process.execPath, join(repoDir, "cli", "install.ts"), "upgrade"], { stdin: "ignore", stdout: "pipe", stderr: "pipe", windowsHide: true });
      const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
      const why = (out + err).replace(/\x1b\[[0-9;]*m/g, "").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("+")).slice(-2).join(" — ");
      if (code !== 0) return { error: why || `kaizen upgrade exited ${code}`, status: 500 };
      // Same version on disk as running: npm had nothing newer, or the upgrade went to ~/kaizen while this board runs
      // from another folder (a git checkout), which it left as it was. Its output said "Upgraded" then.
      if (installed() === VERSION) {
        if (/Up to date/.test(why)) return { error: why, status: 400 };
        return { error: `${why ? why + " — " : ""}this board runs from ${repoDir}, which kaizen upgrade does not change; update that folder and restart the board`, status: 409 };
      }
      // `server`, not the request's `srv`: this runs outside a request too (the automatic update), where `srv` threw
      // a ReferenceError after the install, so the board never restarted (issue #90).
      const port = server!.port;
      saveLive();
      if (SERVICE) { setTimeout(() => process.exit(75), 300 + endingMs()); return { ok: true as const, version: installed() }; }
      setTimeout(() => {
        Bun.spawn([process.execPath, join(repoDir, "cli", "install.ts"), "web", "--port", String(port), "--no-open", "--foreground"], {
          detached: true, stdio: ["ignore", "ignore", "ignore"], windowsHide: true,
        }).unref();
      }, 300);
      return { ok: true as const, version: installed() };
    } finally { upgrading = false; }

  };
  // Update automatically (Settings → General → Updates): when the board starts, and then every 30 minutes, when the switch is on and
  // npm has a newer version. An update restarts the board, so a later check waits while a terminal is alive or a board page is open.
  // At start nothing can be lost yet (no terminal has opened, and a page that has just loaded is reloaded by the restart), so that
  // check asks npm fresh and does not wait for pages. `runUpgrade` refuses to restart when npm's copy installs no newer version, so a
  // start never loops.
  const autoUpd = (starting = false) => autoUpdateTick({
    on: async () => (await setting("board.auto_update")) === "true",
    latest: () => npmLatest(starting),
    newer: (v) => newer(v, VERSION),
    desktop: DESKTOP_BUNDLED,
    upgrading: () => upgrading,
    terminalsAlive: () => ptyKeys().some((k) => ptyState(k)?.alive),
    pagesOpen: () => !starting && clients.size > 0,
    upgrade: runUpgrade,
  }).catch(() => "off" as const);   // the next tick tries again
  const autoUpdate = setInterval(autoUpd, 30 * 60_000);
  // The desktop app: kaizen for the agents in ~/kaizen (setupAgents), set up by itself in the background at start, no
  // question asked. One at a time: the Set up card, Repair and Install share the same run. A failure leaves the Set up
  // card on Settings → Skills to try again, and the reason in the log.
  let agentSetupRun: ReturnType<typeof setupAgents> | null = null;
  const setupOnce = () => (agentSetupRun ??= setupAgents(repoDir, kaizenDir(), home, process.execPath, process.env).finally(() => (agentSetupRun = null)));
  const agentSetupFirst = setTimeout(() => {
    if (!agentSetupNeeded(DESKTOP_BUNDLED, kaizenDir())) return;
    void setupOnce().then((r) => { if ("error" in r) console.error(`  agent setup: ${r.error}`); changed(); });
  }, 1_000);
  // Waits for the bind: a stale board can hold the port for up to 8 s, and runUpgrade refuses until this one listens.
  let autoFirst: ReturnType<typeof setTimeout>;
  // At most 15 s: a board that never binds (another one already answers there) must not keep retrying.
  let waits = 0;
  const first = () => { if (server) autoUpd(true); else if (waits++ < 15) autoFirst = setTimeout(first, 1_000); };
  autoFirst = setTimeout(first, 2_000);

  const automate = setInterval(async () => {
    if (autoBusy) return;
    autoBusy = true;
    try { if (await auto.tickAutomations(states(true).filter((d) => d !== join(home, ".kaizen")), { pick: () => inCard, live: runLive })) changed(); } catch { /* the next tick tries again */ }
    autoBusy = false;
  }, 60_000);

  // Done requests are reported back to their sources here, on the board's own clock: a
  // page load only reads, so opening the Icebox never closes an issue.
  const loop = setInterval(async () => {
    for (const dir of states(true)) { try { markDone(dir); markBacklogDone(dir); await writeBacks(dir); } catch { /* the next tick tries again */ } }
  }, 60_000);

  const BOOT = Date.now().toString(36);
  const ping = setInterval(() => { for (const c of clients) { try { c.enqueue(": ping\n\n"); } catch { clients.delete(c); } } }, 8000);
  // A launcher clicked while a board is already up should show that board, not die.
  // A bind can fail because a board is already there, or because the OS will not
  // hand out the port at all (Windows reserves whole ranges for Hyper-V and WSL,
  // and reports either as "in use"). Only a board that answers is "already
  // running"; otherwise walk up to the next port that binds.
  let port = opts.port ?? DEFAULT_PORT;
  let server: ReturnType<typeof serve> | null = null;
  for (let tries = 0; tries < 10 && !server; tries++, port++) {
    try { server = serve(port); } catch (e) {
      if (!["EADDRINUSE", "EACCES"].includes((e as { code?: string }).code ?? "")) throw e;
      const url = `http://127.0.0.1:${port}/`;
      const up = await fetch(url, { signal: AbortSignal.timeout(1500) }).then((r) => r.ok, () => false);
      if (up && await current(url)) { console.log(`\n  kaizen web already at ${url}\n`); if (opts.open !== false) await openApp(url); return; }
      // A listener that does not answer is a board that hung, and one running an
      // older kaizen serves 404 for whatever came since; both are ours to stop.
      const pid = await pidOnPort(port);
      if (pid && pid !== process.pid) {
        // This shell is a tab of that board: stopping it would end the shell running this.
        if (process.env.KAIZEN_BOARD_PID === String(pid)) { console.log(`\n  the board on ${port} hosts this terminal; restart it from a terminal outside the board\n`); process.exit(1); }
        try { process.kill(pid, "SIGTERM"); console.log(`  stopped a ${up ? "stale" : "hung"} board on ${port} (pid ${pid})`); } catch { /* not ours to kill */ }
        // A stopping board saves its agents first and can hold the port for seconds. Walking
        // up now would strand this one on a port the phone's tailscale serve does not proxy.
        for (let waited = 0; waited < 8000 && !server; waited += 200) {
          await Bun.sleep(200);
          if (waited === 5000) try { process.kill(pid, "SIGKILL"); } catch { /* already gone */ }
          try { server = serve(port); } catch { /* still held */ }
        }
        if (server) continue;
      }
      console.log(`  port ${port} refused by the OS and nothing answers there; trying ${port + 1}`);
    }
  }
  if (!server) { console.log(`\n  kaizen web could not bind any port from ${opts.port ?? DEFAULT_PORT}\n`); return; }

  function serve(port: number) { return Bun.serve({
    hostname: "127.0.0.1",
    port,
    // Local only, so attachments may be large: Bun's 128 MB default would cut them.
    maxRequestBodySize: 512 * 1024 * 1024,
    // Bun drops a request after 10s idle by default. A slow /state (git status in a
    // big repo, on Windows) then comes back as nothing, and the page shows an empty
    // board. Loopback only, so nothing waits on us but our own page.
    idleTimeout: 0,
    error: routeError,
    // The in-card terminal: output out as text frames, the page's keys and size in as
    // {t:"i",d} and {t:"r",c,r}. A null from the session means the agent ended.
    websocket: {
      open(ws: Bun.ServerWebSocket<PtySock>) {
        if (ws.data.lsp) { // a language server for the Editor: its messages out as text frames, the page's in
          const l = ws.data.lsp;
          const run = lsp.startServer(l.bin, l.args, l.cwd, (m) => { try { ws.send(m); } catch { /* closed */ } }, () => { try { ws.close(1000, "ended"); } catch { /* closed */ } });
          if (!run) { ws.close(1013, "no server could start"); return; }
          l.run = run;
          return;
        }
        const out = (ws.data.out = frames((d) => ws.send(d)));
        ws.data.detach = attachPty(ws.data.key, (d) => { if (d === null) { out.flush(); ws.close(1000, "ended"); } else out.push(d); });
      },
      message(ws: Bun.ServerWebSocket<PtySock>, raw) {
        if (ws.data.lsp) { if (typeof raw === "string" && raw.length < 8_000_000) ws.data.lsp.run?.send(lsp.withTsserver(raw, ws.data.lsp.tsserver)); return; }
        let m: any;
        try { m = JSON.parse(String(raw)); } catch { return; }
        if (m?.t === "i" && typeof m.d === "string") { usePty(ws.data.key, ws.data, m.d); writePty(ws.data.key, m.d); }
        else if (m?.t === "r") resizePty(ws.data.key, Number(m.c), Number(m.r), ws.data);
      },
      close(ws: Bun.ServerWebSocket<PtySock>) { ws.data.lsp?.run?.stop(); leavePty(ws.data.key, ws.data); ws.data.detach?.(); ws.data.out?.stop(); },
    },
    async fetch(req, srv) {
      // Host first: a hostname rebound to 127.0.0.1 by an attacker's DNS still
      // arrives with that hostname in Host, and gets nothing.
      const hostname = (req.headers.get("host") ?? "").toLowerCase().replace(/:\d+$/, "");
      if (hostname !== "127.0.0.1" && hostname !== "localhost" && !extraHosts.has(hostname)) return new Response("forbidden", { status: 403 });
      // `tailscale serve` stamps every tailnet request with the caller's login; `tailscale funnel` (the
      // public internet) does not. A tailnet name reached without it is not a tailnet peer.
      if (hostname.endsWith(".ts.net") && !req.headers.get("tailscale-user-login")) return new Response("forbidden", { status: 403 });
      if (req.method !== "GET") { stateGen++; gitGen++; }
      const url = new URL(req.url);
      const path = url.pathname;
      const qdir = () => { const v = url.searchParams.get("dir"); return v == null ? v : canonState(v); };
      const asked0 = req.headers.get("x-kz-dir");
      const asked = asked0 && canonState(asked0);
      const state = asked && states(true).includes(asked) ? asked : boardState;
      const project = state ? label(state) : null;

      if (req.method === "GET" && path === "/") {
        const page = served(PAGE);
        if (page === null) return new Response("web/html/board.html missing", { status: 500 });
        return new Response(page, {
          headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-kaizen-version": VERSION },
        });
      }

      if (req.method === "GET" && path === "/board.js") {
        const body = served(BOARD_JS);
        if (body === null) return new Response(`${path} missing; run bun run build:web`, { status: 500 });
        return new Response(body, { headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "no-store" } });
      }

      // The React pages' Tailwind (web/ui/theme.css compiled by bun run build:web).
      if (req.method === "GET" && path === "/ui.css") {
        const body = served(UI_CSS);
        if (body === null) return new Response(`${path} missing; run bun run build:web`, { status: 500 });
        return new Response(body, { headers: { "content-type": "text/css; charset=utf-8", "cache-control": "no-store" } });
      }

      if (req.method === "GET" && STYLES[path]) {
        const body = served(STYLES[path]);
        if (body === null) return new Response(`${path} missing; run bun run build:web`, { status: 500 });
        return new Response(body, { headers: { "content-type": "text/css; charset=utf-8", "cache-control": "no-store" } });
      }

      if (req.method === "GET" && path.startsWith("/sounds/")) {
        const name = /^\/sounds\/([A-Za-z]+)\.mp3$/.exec(path)?.[1];
        const file = name && join(SOUNDS_DIR, `${name}.mp3`);
        if (!file || !existsSync(file)) return new Response("not found", { status: 404 });
        return new Response(Bun.file(file), { headers: { "content-type": "audio/mpeg", "cache-control": "public, max-age=86400" } });
      }

      if (req.method === "GET" && (path === "/notebook" || path === "/notebook.js")) {
        const [f, type] = path === "/notebook" ? [NOTES_PAGE, "text/html; charset=utf-8"] : [NOTES_JS, "application/javascript; charset=utf-8"];
        const body = served(f);
        if (body === null) return new Response(`${path} missing; run bun run build:web`, { status: 500 });
        return new Response(body, { headers: { "content-type": type, "cache-control": "no-store" } });
      }

      if (req.method === "GET" && path === "/boot.js") {
        const body = served(BOOT_JS);
        if (body === null) return new Response(`${path} missing; run bun run build:web`, { status: 500 });
        return new Response(body, { headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "no-store" } });
      }

      // `kaizen chat`: the small chat window over the desktop.
      if (req.method === "GET" && (path === "/popup" || path === "/popup.js")) {
        const body = served(path === "/popup" ? POPUP_PAGE : POPUP_JS);
        if (body === null) return new Response(`${path} missing; run bun run build:web`, { status: 500 });
        return new Response(body, { headers: { "content-type": path === "/popup" ? "text/html; charset=utf-8" : "application/javascript; charset=utf-8", "cache-control": "no-store" } });
      }

      // Handing the chat between Home and the popup (`kaizen chat`). /popup/open:
      // open the popup on Home's chat and hide the board's browser window in a
      // special workspace. /popup/board: bring that window back, focus it (open the
      // board when no window shows it) and close the popup. Hyprland moves windows;
      // elsewhere only the popup opens and closes.
      if (req.method === "POST" && (path === "/popup/open" || path === "/popup/board")) {
        const refused = strict(req);
        if (refused) return refused;
        const body = await req.json().catch(() => ({}));
        if (body?.id != null && !/^(?!\.+$)[\w.-]+$/.test(String(body.id))) return bad("bad id");
        const chat = (...a: string[]) => Bun.spawn([process.execPath, join(import.meta.dir, "install.ts"), "chat", "--port", String(new URL(req.url).port || DEFAULT_PORT), ...a], { stdout: "ignore", stderr: "ignore", windowsHide: true }).exited;
        const hypr = !!process.env.HYPRLAND_INSTANCE_SIGNATURE && !!Bun.which("hyprctl");
        const json = async (cmd: string) => await Bun.$`hyprctl ${cmd} -j`.quiet().nothrow().json().catch(() => null);
        // Several windows can show a board: Pop out takes the one clicked in (the active
        // one), Back the one Pop out hid.
        const isBoard = (c: any) => c && /(^|\) )kaizen( [—-] |$)/.test(String(c.title));
        const all: any[] = hypr ? (await json("clients")) || [] : [];
        const active = hypr ? await json("activewindow") : null;
        const board = path === "/popup/open" ? (isBoard(active) ? active : all.find(isBoard))
          : all.find((c) => isBoard(c) && c.workspace?.name === "special:kaizen") ?? all.find(isBoard);
        const w = board && `address:${board.address}`;
        // Lua grammar first (Hyprland 0.55+ with a Lua config), the classic words after.
        const dispatch = async (lua: string, legacy: string[]) => {
          if ((await Bun.$`hyprctl dispatch ${lua}`.quiet().nothrow().text()).trim() !== "ok") await Bun.$`hyprctl dispatch ${legacy}`.quiet().nothrow();
        };
        if (path === "/popup/open") {
          const id = typeof body.id === "string" && /^(?!\.+$)[\w.-]+$/.test(body.id) ? body.id : "";
          await chat("--show", ...(id ? ["--chat", id] : []));
          if (w) await dispatch(`hl.dsp.window.move({ workspace = "special:kaizen", follow = false, window = "${w}" })`, ["movetoworkspacesilent", `special:kaizen,${w}`]);
          // Typing goes to the popup, not to whatever was under the hidden board.
          const pop = hypr && ((await json("clients")) || []).find((c: any) => c.class === "kaizen-chat" || String(c.class).startsWith("chrome-127.0.0.1__popup"));
          if (pop) await dispatch(`hl.dsp.focus({ window = "address:${pop.address}" })`, ["focuswindow", `address:${pop.address}`]);
          return Response.json({ ok: true, hidden: !!w });
        }
        if (!w) Bun.spawn([process.platform === "darwin" ? "open" : "xdg-open", new URL("/", req.url).href], { stdout: "ignore", stderr: "ignore" });
        else {
          if (String(board.workspace?.name).startsWith("special:")) {
            const ws = (await json("activeworkspace"))?.id ?? 1;
            await dispatch(`hl.dsp.window.move({ workspace = "${ws}", window = "${w}" })`, ["movetoworkspace", `${ws},${w}`]);
          }
          await dispatch(`hl.dsp.focus({ window = "${w}" })`, ["focuswindow", w]);
        }
        if (typeof body.id === "string") popupChat = body.id;
        await chat("--close");
        return Response.json({ ok: true });
      }
      // Home, refocused after Back, takes the popup's chat once.
      if (req.method === "GET" && path === "/popup/handoff") {
        const id = popupChat;
        popupChat = null;
        return Response.json({ id });
      }

      if (req.method === "GET" && (path === "/video" || path === "/video.js")) {
        const [f, type] = path === "/video" ? [VIDEO_PAGE, "text/html; charset=utf-8"] : [VIDEO_JS, "application/javascript; charset=utf-8"];
        const body = served(f);
        if (body === null) return new Response(`${path} missing; run bun run build:web`, { status: 500 });
        return new Response(body, { headers: { "content-type": type, "cache-control": "no-store" } });
      }

      if (req.method === "GET" && path.startsWith("/video/")) {
        const all = await videoPlaces();
        const at = (v: { place: string }) => all.findIndex((p) => p.dir === v.place);
        if (path === "/video/presets") {
          const place = all[Number(url.searchParams.get("p") ?? 0)] ?? all[0]!;
          return json({ presets: video.presets(place.dir), limits: video.LIMITS });
        }
        // Agents the page started, while the board still holds their terminal.
        const agents = video.agentsOf().flatMap((a) => {
          const s = ptyState(a.key), p = at(a);
          return s && p >= 0 ? [{ place: p, name: a.name, pty: a.key, alive: s.alive, asking: !!s.asking, at: a.at }] : [];
        });
        if (path === "/video/list")
          return json({ places: all.map((p, i) => ({ i, label: p.label, dir: tilde(p.dir) })), agents, jobs: video.jobList().map((j) => ({ ...j, place: at(j) })),
            videos: video.listVideos(all).map((v) => ({ ...v, place: at(v), job: v.job && { ...v.job, place: at(v) },
              send: video.sendOf(v.place, v.name), sends: video.sendLog(v.place, v.name).slice(-5).reverse() })) });
        if (path === "/video/film") {
          const place = all[Number(url.searchParams.get("p"))], name = url.searchParams.get("name");
          if (!place || !video.okName(name)) return bad("unknown video", 404);
          const film = video.readFilm(place.dir, name);
          if (!film) return bad("not a film", 404);
          return json({ ...film, stills: video.stills(place.dir, name), job: video.jobOf(place.dir, name), log: video.logOf(place.dir, name) });
        }
        if (path.startsWith("/video/f/")) return video.serveFile(all, path.slice("/video/f/".length).split("/"), req);
        // LocalSend devices, searched again on ?fresh=1 or after two minutes.
        if (path === "/video/devices") {
          if (url.searchParams.get("fresh") === "1" || Date.now() - devices.at > 120_000) {
            const r = await localsend.discover();
            devices = { at: Date.now(), list: r.devices, note: r.note };
          }
          return json({ devices: devices.list.map(({ fingerprint, alias, deviceModel, deviceType }) => ({ id: fingerprint, alias, deviceModel, deviceType })), note: devices.note });
        }
        if (path === "/video/chats") {
          const r = await hermes.targets();
          if ("error" in r) return json({ chats: [], error: r.error });
          chats = r.chats;
          return json({ chats });
        }
        return bad("not found", 404);
      }

      // The annotator, for the desktop app to run inside a public site's page (the proxy serves its own copy).
      if (req.method === "GET" && path === "/annotate.js") {
        const body = served(ANNOTATE_JS);
        if (body === null) return new Response(`${path} missing`, { status: 500 });
        return new Response(body, { headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "no-store" } });
      }

      // The code editor (CodeMirror), loaded the first time an Editor pane shows.
      if (req.method === "GET" && path === "/editor.js") {
        const body = served(EDITOR_JS);
        if (body === null) return new Response(`${path} missing; run bun run build:web`, { status: 500 });
        return new Response(body, { headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "no-store" } });
      }

      if (req.method === "GET" && (path === "/term.js" || path === "/term.css")) {
        const [f, type] = path === "/term.js" ? [TERM_JS, "application/javascript; charset=utf-8"] : [TERM_CSS, "text/css; charset=utf-8"];
        const body = served(f);
        if (body === null) return new Response(`${path} missing; run bun run build:web`, { status: 500 });
        return new Response(body, { headers: { "content-type": type, "cache-control": "no-store" } });
      }

      // An in-card agent's terminal. Whoever connects here types into an agent that
      // can run anything, and a page on the wider web may open a WebSocket to
      // loopback freely, so the Origin is required and must be this board's.
      if (req.method === "GET" && path === "/pty") {
        // Same origin exactly, port included: another local server's page is not the board.
        let same = false;
        try { same = new URL(req.headers.get("origin") ?? "").host === req.headers.get("host"); } catch { /* no origin */ }
        if (!same) return bad("cross-origin terminal refused", 403);
        const key = url.searchParams.get("key") ?? "";
        if (!/^[\w-]+$/.test(key) || !ptyState(key)) return bad("no such terminal", 404);
        if (srv.upgrade(req, { data: { key, detach: null } })) return undefined as unknown as Response;
        return bad("websocket expected", 426);
      }

      if (req.method === "POST" && path === "/pty/history") {
        const refused = strict(req);
        if (refused) return refused;
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        const key = String(body.key ?? "");
        if (!/^[\w-]+$/.test(key) || !ptyState(key)) return bad("no such terminal", 404);
        return new Response(JSON.stringify({ history: await shellHistory() }), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
      }

      // The Terminal page's ×: the agent is asked to /exit, and ended if it will not.
      if (req.method === "POST" && path === "/pty/exit") {
        { const refused = strict(req); if (refused) return refused; }
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        const key = String(body.key ?? "");
        if (!/^[\w-]+$/.test(key) || !ptyState(key)) return bad("no such terminal", 404);
        return json({ ok: exitPty(key) });
      }
      // The resource monitor's Kill: ends the process at once, so /shell's guards, and only
      // a live terminal this board holds. A pid never comes from the page.
      if (req.method === "POST" && path === "/pty/kill") {
        const refused = strict(req);
        if (refused) return refused;
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        const key = String(body.key ?? "");
        if (!/^[\w-]+$/.test(key) || !ptyState(key)?.alive) return bad("no such terminal", 404);
        const ok = killPty(key);
        changed();
        return json({ ok });
      }

      // A plain shell, or a bare Claude/Codex session, in a project folder: the run
      // workspace's + menu. Code execution, so local() as for every write, a registered
      // project, and an agent only from KNOWN_AGENTS: no argv ever comes from the page.
      // Its keys (sh-…) are /pty keys, so /pty's exact-origin check covers the socket.
      // The saved file's path as the terminal's program reads it: ?key= names the terminal, and one
      // that is inside `ssh host` gets the file copied there and that host's path.
      const termHost = async () => {
        const key = url.searchParams.get("key") ?? "";
        const st = /^[\w-]+$/.test(key) ? ptyState(key) : null;
        const tm = st?.alive ? ptyTmux(key) : null;
        return st?.alive ? sshOf(tm ? panePid(tm) : st.pid) : null;
      };
      // Asked by Ctrl+V: is this terminal inside ssh, where the program cannot read this computer's clipboard?
      if (req.method === "GET" && path === "/term-host") return json({ host: (await termHost())?.host ?? null });
      const pasted = async (file: string) => {
        const host = await termHost();
        if (!host) return json({ path: file });
        const r = await copyToHost(file, host);
        return "path" in r ? json(r) : bad(r.error, 502);
      };
      // An image pasted into a terminal: saved here so its path can be typed into the agent.
      // Raw bytes, so not strict()'s JSON, but an image content type still forces a preflight.
      if (req.method === "POST" && path === "/term-image") {
        if (!sameOrigin(req)) return bad("cross-origin request refused", 403);
        if (!/^image\//i.test(req.headers.get("content-type") ?? "")) return bad("image body expected", 415);
        if (Number(req.headers.get("content-length") ?? 0) > MAX_IMAGE) return bad("image too large", 413);
        const bytes = new Uint8Array(await req.arrayBuffer());
        if (bytes.length > MAX_IMAGE) return bad("image too large", 413);   // a chunked body has no content-length
        const saved = saveImage(bytes);
        return saved ? pasted(saved) : bad("not an image", 415);
      }
      // Dictation on this computer (cli/whisper.ts): is it there and how far is it, start it, and one piece of speech to text.
      if (req.method === "GET" && path === "/dictation") return json(whisperStatus());
      if (req.method === "POST" && path === "/dictation/start") {
        const refused = strict(req);
        if (refused) return refused;
        if (!findServer()) return json(whisperStatus());
        const want = await dictationSetting("model");
        ensureWhisper(MODELS[want] ? want : "small");
        return json(whisperStatus());
      }
      // "Hey Kaizen" in the person's own voice: read by the page that listens, written by the one that teaches.
      if (req.method === "GET" && path === "/dictation/voice") return sameOrigin(req) ? json(readVoice()) : bad("cross-origin request refused", 403);
      if (req.method === "POST" && path === "/dictation/voice") {
        const refused = strict(req);
        if (refused) return refused;
        return saveVoice(await req.json().catch(() => null)) ? json({ ok: true }) : bad("not a voice");
      }
      if (req.method === "POST" && path === "/dictation") {
        if (!sameOrigin(req)) return bad("cross-origin request refused", 403);
        if (!/^audio\/wav/i.test(req.headers.get("content-type") ?? "")) return bad("audio/wav body expected", 415);
        if (Number(req.headers.get("content-length") ?? 0) > MAX_AUDIO) return bad("recording too long", 413);
        const bytes = new Uint8Array(await req.arrayBuffer());
        if (bytes.length > MAX_AUDIO) return bad("recording too long", 413);
        // "Hey Kaizen" is too short to guess a language from, and My words shown to Whisper would make it hear them in noise.
        const wake = url.searchParams.get("wake") === "1", said = (await dictationSetting("language")) || "auto";
        try { return json({ text: await transcribe(bytes, wake && said === "auto" ? "english" : said, wake ? "" : await dictationSetting("words")) }); } catch (e) { return bad(String((e as Error).message ?? e), 503); }
      }
      // The phone's Attach key: any file, saved on this computer under its own name, and its path typed into the terminal.
      if (req.method === "POST" && path === "/term-file") {
        if (!sameOrigin(req)) return bad("cross-origin request refused", 403);
        if (Number(req.headers.get("content-length") ?? 0) > MAX_FILE) return bad("file too large (25 MB at most)", 413);
        let name = "file";
        try { name = decodeURIComponent(req.headers.get("x-file-name") ?? "file"); } catch {}
        const bytes = new Uint8Array(await req.arrayBuffer());
        const saved = saveFile(bytes, name);
        return saved ? pasted(saved) : bad(bytes.length ? "file too large (25 MB at most)" : "empty file", bytes.length ? 413 : 400);
      }
      if (req.method === "POST" && path === "/shell") {
        const refused = strict(req);
        if (refused) return refused;
        if (!ptySupported) return bad("terminals need a newer Bun", 501);
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        // Home: kaizen's own folder, the one place outside a project. No worktree, dev server or run to resume there.
        // The side menu's Home row is the global queue (~/.kaizen) as a workspace: a shell from it is a Home shell.
        if (body.home !== true && typeof body.dir === "string" && canonState(body.dir) === join(home, ".kaizen") && body.dev !== true && body.resume !== true) { body.home = true; delete body.ws; }
        const homeWs = body.home === true;
        if (homeWs && (body.ws != null || body.dev === true || body.resume === true)) return bad("not in the Home workspace", 400);
        const dir = homeWs ? HOME_WS : canonState(String(body.dir ?? ""));
        if (!homeWs && (!states(true).includes(dir) || dir === join(home, ".kaizen"))) return bad("choose a project", 404);
        if (homeWs) mkdirSync(HOME_WS, { recursive: true });
        let cmd: string[] | undefined;
        let agent = "";
        let bypass = false;
        let kept: Partial<Again> = {};
        // The run's own agent session, resumed here ("run:<dir>:<id>" names the run; the session
        // id is read from that run's state.json, never taken from the page). Claude only: it is
        // the agent whose session id runs record. Refused while that session is still running
        // elsewhere, since two copies of one conversation overwrite each other's history.
        const runKey = homeWs ? "home" : typeof body.run === "string" && body.run.length <= 2000 && body.run !== "home" ? body.run : "";
        if (body.resume === true) {
          const id = runKey.startsWith("run:" + dir + ":") ? runKey.slice(dir.length + 5) : "";
          let st: any = {};
          try { if (/^[\w-][\w.-]*$/.test(id) && !id.includes("..")) st = JSON.parse(readFileSync(join(dir, "runs", id, "state.json"), "utf8")); } catch {}
          const sid = typeof st.session === "string" && /^[\w-]{8,80}$/.test(st.session) ? st.session : "";
          if (!sid || (st.agent && st.agent !== "claude")) return bad("this run has no Claude session to resume", 404);
          if (!onPath("claude")) return bad("claude is not installed", 400);
          if ([...shells.values()].some((x) => x.run === runKey && x.agent === "claude" && ptyState(x.key)?.alive)) return bad("already open", 409);
          // Live on this board already (an agent pty the run owns, idle or not): sessionLive's
          // transcript-age check alone would miss it where there is no /proc.
          const idx = runIndex(dir);
          if (readSessions(dir).some((x) => ptyState(x.key)?.alive && ownerOf(dir, x, idx) === id)) return json({ live: true }, 409);
          // Running in a board terminal (the Terminal page's shell, opened by another run or
          // none): that terminal becomes this run's, so the run view shows it.
          const host = [...shells.values()].find((x) => x.dir === dir && x.pid && ptyState(x.key)?.alive && shellHosts(x.pid, sid));
          if (host) {
            host.run = runKey;
            changed();
            return json(host);
          }
          if (sessionLive(sid)) return json({ live: true }, 409);
          agent = "claude";
          const acct = accountForRun(projectOf(dir), id, "claude");
          if (acct.error) return bad(acct.error, 400);
          const line = acct.dir ? ["env", ...accountEnv(acct), "claude"] : ["claude"];
          cmd = [...line, "--resume", sid];
          kept = { cmd: line, sid, account: acct.account?.id };
        } else if (body.agent != null) {
          const a = KNOWN_AGENTS.find((k) => k.cmd === body.agent);
          if (!a || !agentUsable(a.cmd)) return bad("unknown agent", 400);
          agent = a.cmd;
          // A sign-in names its account and runs plain: no bypass, no arguments. `account: ""`
          // with `login: true` signs in the normal login (~/.claude, ~/.codex), never a default account.
          const signIn = typeof body.account === "string" && (body.account !== "" || body.login === true);
          const acct = resolveAccount(a.cmd, signIn ? body.account : undefined);
          if (acct.error) return bad(acct.error, 400);
          bypass = !signIn && bypassForLaunch(a.cmd, body.yolo, !!YOLO_FLAGS[a.cmd]);
          // A first message for the agent (the Storage panel's Cleanup: "/disk-cleanup"), passed as its
          // argument the way a run's prompt is (promptArgs), never through a shell.
          const first = !signIn && typeof body.prompt === "string" && body.prompt.trim() && body.prompt.length <= 2000 ? body.prompt.trim() : "";
          const env = acct.dir ? ["env", ...accountEnv(acct)] : [], own = argsOf(a.cmd);
          const line = [commandOf(a.cmd), ...(bypass ? bypassFlags(a.cmd) : []), ...own];
          // The conversation gets its id here where the tool takes one, so it is known after a restart. Not when the
          // person's own arguments already say which conversation.
          const sid = crypto.randomUUID(), begin = signIn || own.some((x) => /^(-c|-r|--continue|--resume|--session-id)(=|$)/.test(x)) ? null : startArgs(a.cmd, sid);
          cmd = signIn ? [...env, commandOf(a.cmd), ...(a.cmd === "codex" ? ["login"] : [])] : [...env, ...withEnv([...line, ...(begin ?? []), ...promptArgs(a.cmd, first)], a.cmd)];
          kept = { cmd: signIn ? cmd : [...env, ...withEnv(line, a.cmd)], account: acct.account?.id, ...(begin ? { sid } : {}), ...(signIn ? { signIn } : {}) };
        }
        // A workspace folder: only an exact path from this project's own `git worktree list`.
        let cwd = homeWs ? HOME_WS : projectOf(dir);
        if (body.ws != null) {
          // A miss rechecks past a cache older than 1 s: a worktree made since is real, and a
          // burst of bad paths runs git at most once a second.
          const known = () => workspaces(cwd).some((w) => w.path === body.ws);
          if (typeof body.ws !== "string" || !(known() || (workspacesAge(cwd) > 1000 && (forgetWorkspaces(cwd), known())))) return bad("not a workspace of this project", 400);
          cwd = body.ws;
        }
        let dev = false;
        if (body.dev === true) {
          const d = devCommand(cwd);
          if (!d) return bad("no dev or start script in this folder's package.json", 404);
          // Already running from this board in this folder: that terminal, not a second server.
          const up = [...shells.values()].find((x) => x.ws === cwd && x.title === "dev server" && ptyState(x.key)?.alive);
          if (up) return json(up);
          // Through a login shell, so nvm/asdf/bun on the user's PATH resolve as in their terminal.
          // Every word comes from the fixed lists in devCommand(), never from the request.
          cmd = process.platform === "win32" ? ["cmd.exe", "/c", ...d] : [process.env.SHELL || "sh", "-lc", d.join(" ")];
          dev = true;
        }
        const targetDir = homeWs ? home : cwd;
        if (!cmd) {
          cmd = process.platform === "win32"
            ? [powershellExe(), "-NoExit", "-Command", `Set-Location -LiteralPath '${targetDir.replace(/'/g, "''")}'`]
            : [process.env.SHELL || "sh", "-l"];
        }
        for (const k of shells.keys()) if (!ptyState(k)?.alive) shells.delete(k);
        if ([...shells.values()].filter((x) => x.dir === dir).length >= SHELL_CAP) return bad(`at most ${SHELL_CAP} terminals per ${homeWs ? "workspace" : "project"}: close one first`, 429);
        const key = "sh-" + crypto.randomUUID().slice(0, 8);
        const title = dev ? "dev server" : agent ? KNOWN_AGENTS.find((k) => k.cmd === agent)!.name + (bypass ? " · bypass" : "") : "shell";
        // A dev server it starts lets a phone in: Vite refuses a host it does not know (the tailnet name).
        // Home terminals run in the user's home folder (~); HOME_WS stays their record (dir and ws), which the
        // Home window, restart resume and the phone match on.
        const launched = Date.now();
        const pid = startPty(key, cmd, targetDir, undefined, changed, {
          trust: !!agent && autoTrust(targetDir),
          env: {
            KAIZEN_TERM: key,
            ...(process.platform === "win32" ? { AGY_CLI_DISABLE_AUTO_UPDATE: "1", CLAUDE_CODE_DISABLE_AUTO_UPDATER: "1", DISABLE_AUTO_UPDATER: "1" } : {}),
            ...(dev ? { __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS: ".ts.net" } : {}),
          },
        });
        // The run workspace that opened it (its card key), so each run keeps its own centre.
        shells.set(key, { key, dir, title, agent, run: runKey, ws: cwd, pid });
        again.set(key, { cmd, at: launched, cwd: targetDir, ...kept });
        changed();
        return json(shells.get(key));
      }
      // A tab dragged between a workspace and the Home window: the terminal keeps running where it was started, only the place
      // that lists it changes. {key, home: true}, or {key, dir, ws} for a workspace of a known project.
      if (req.method === "POST" && path === "/shell/move") {
        const refused = strict(req);
        if (refused) return refused;
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        const x = shells.get(String(body.key ?? ""));
        if (!x || !ptyState(x.key)?.alive) return bad("this terminal belongs to a run, or it has ended", 404);
        // A run finds its agent by its folder: moved away, its card would lose it.
        if (x.run.startsWith("run:") || linkedWs(x.dir, x.key)) return bad("this agent works on a run, so it stays in its workspace", 409);
        const toHome = body.home === true, dir = toHome ? HOME_WS : canonState(String(body.dir ?? ""));
        if (!toHome && (!states(true).includes(dir) || dir === join(home, ".kaizen"))) return bad("choose a project", 404);
        if (!toHome && !workspaces(projectOf(dir)).some((w) => w.path === body.ws)) return bad("not a workspace of this project", 400);
        if ([...shells.values()].filter((s) => s.dir === dir && s.key !== x.key && ptyState(s.key)?.alive).length >= SHELL_CAP) return bad(`at most ${SHELL_CAP} terminals there: close one first`, 429);
        // The folder it was started in: an agent's conversation is kept under it, so a restart looks there, not in the new place.
        const a = again.get(x.key);
        if (a) a.base ??= x.dir === HOME_WS ? home : x.ws;
        if (toHome) mkdirSync(HOME_WS, { recursive: true });
        Object.assign(x, toHome ? { dir, ws: HOME_WS, run: "home" } : { dir, ws: body.ws, run: `ws:${dir}:${body.ws}` });
        changed();
        return json(x);
      }
      // The rail's + on a project: a new worktree and branch under <project>/.kaizen/wt/.
      // Runs git, so /shell's guards; the branch name is checked by git check-ref-format
      // and every call is an argv array.
      // The sidebar's drag-and-drop rank: {dirs: state dirs, top first}. Only projects the board
      // already knows move (the registry is never added to here); same guards as /worktree.
      if (req.method === "POST" && path === "/projects/order") {
        const refused = strict(req);
        if (refused) return refused;
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        if (!Array.isArray(body.dirs) || body.dirs.length > 500) return bad("dirs: a list of projects expected");
        const known = states(true);
        const dirs = body.dirs.map((d: unknown) => canonState(String(d))).filter((d: string) => known.includes(d) && d !== join(home, ".kaizen"));
        reorderProjects(dirs.map((d: string) => dirname(d)));
        changed();
        return json({ ok: true });
      }
      if (req.method === "POST" && path === "/worktree") {
        const refused = strict(req);
        if (refused) return refused;
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        const dir = canonState(String(body.dir ?? ""));
        if (!states(true).includes(dir) || dir === join(home, ".kaizen")) return bad("choose a project", 404);
        const r = addWorktree(projectOf(dir), String(body.branch ?? "").trim(), undefined, typeof body.base === "string" && body.base.trim() ? body.base.trim() : undefined);
        if (!r.ok) return bad(r.why);
        changed();
        return json(r);
      }
      // The rail's right-click menu on a worktree: update (fast-forward pull) or delete it.
      // Only an exact non-main path from this project's own worktree list; argv arrays.
      if (req.method === "POST" && path === "/workspace") {
        const refused = strict(req);
        if (refused) return refused;
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        const dir = canonState(String(body.dir ?? ""));
        if (!states(true).includes(dir) || dir === join(home, ".kaizen")) return bad("choose a project", 404);
        const project = projectOf(dir);
        forgetWorkspaces(project);
        const w = workspaces(project).find((x) => x.path === body.ws);
        if (!w || w.main) return bad("not a worktree of this project", 400);
        const r = body.op === "update" ? await runAsync(["git", "pull", "--ff-only"], w.path)
          : body.op === "delete" ? await runAsync(["git", "worktree", "remove", "--", w.path], project)
          : null;
        if (!r) return bad("unknown op", 400);
        forgetWorkspaces(project);
        changed();
        return r.ok ? json({ ok: true, out: r.out }) : bad(r.why, 409);
      }
      // The rail's + sheet. Each of these starts git, makes a folder or registers one, so
      // they take /worktree's guards and read their paths from the raw body (the generic
      // POST block below would normalise a `..` away before destDir sees it).
      if (req.method === "POST" && (path === "/new-project" || path === "/clone" || path === "/add-project")) {
        const refused = strict(req);
        if (refused) return refused;
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        if (!body || typeof body !== "object") return bad("json body expected");
        const text = (k: string) => typeof body[k] === "string" ? body[k].trim() : "";
        if (path === "/new-project") {
          const r = await makeProject(text("name"), text("to"), !!body.check, body.git !== false);
          return "error" in r ? bad(r.error, r.status) : json({ ok: true, ...r });
        }
        if (path === "/add-project") {
          const d = destDir(text("path"), home, knownProjects(), await projectsRoot());
          if ("error" in d) return bad(d.error);
          let isDir = false;
          try { isDir = statSync(d.dir).isDirectory(); } catch { /* absent */ }
          if (!isDir) return bad(`${d.dir} is not a folder`);
          const already = knownProjects().includes(d.dir);
          try { mkdirSync(join(d.dir, ".kaizen"), { recursive: true }); }
          catch (e) { return bad(`could not set up ${d.dir}: ${(e as Error).message}`); }
          notePointer(d.dir);
          remember(d.dir);
          changed();
          return json({ ok: true, dir: join(d.dir, ".kaizen"), already });
        }
        // /clone: any https or ssh git URL, into a folder that is new or empty.
        const g = gitUrl(body.url);
        if ("error" in g) return bad(g.error);
        const root = (await projectsRoot()) || join(home, "Projects");
        const d = destDir(text("to") || join(root, g.name), home, knownProjects(), root);
        if ("error" in d) return bad(d.error);
        const to = d.dir;
        if (body.check) return json({ ok: true, to, name: g.name });
        let used = false;
        try { used = readdirSync(to).length > 0; } catch (e) { used = existsSync(to); }
        if (used) return bad(`${to} already exists and is not empty`, 409);
        const c = await cloneInto(g.url, to);
        if (!c.ok) return bad(c.why, 500);
        mkdirSync(join(to, ".kaizen"), { recursive: true });
        notePointer(to);
        remember(to);
        changed();
        return json({ ok: true, dir: join(to, ".kaizen") });
      }
      // The branches a new workspace can start from, for a project the board knows.
      if (req.method === "GET" && path === "/branches") {
        const dir = canonState(url.searchParams.get("dir") ?? "");
        if (!states(true).includes(dir) || dir === join(home, ".kaizen")) return bad("choose a project", 404);
        return json(branchesOf(projectOf(dir)));
      }
      if (req.method === "GET" && path === "/shells") {
        const dir = qdir();
        for (const k of shells.keys()) if (!ptyState(k)?.alive) shells.delete(k);
        return json([...shells.values()].filter((s) => !dir || s.dir === dir).map(shown));
      }
      if (req.method === "GET" && path === "/shell/request") {
        if (!sameOrigin(req)) return bad("cross-origin request refused", 403);
        const key = url.searchParams.get("key") ?? "";
        const x = again.get(key);
        if (!x || x.signIn || shells.get(key)?.agent !== "codex" || !ptyState(key)?.alive) return bad("no Codex terminal", 404);
        const base = x.base ?? x.cwd;
        const peers = [...again].filter(([k, o]) => shells.get(k)?.agent === "codex" && (o.base ?? o.cwd) === base);
        const next = Math.min(...peers.flatMap(([, o]) => o.at > x.at ? [o.at] : []));
        const taken = new Set(peers.flatMap(([, o]) => o.sid ? [o.sid] : []));
        const id = x.sid ?? terminalSession("codex", base, { since: x.at, exactStart: true, next, taken, account: x.account });
        return json({ request: id ? codexRequest(id, x.account) : "" });
      }
      // Claude Code open outside kaizen, for the Simple view (claude-sessions.ts). Titles and folders of the person's own work:
      // only this board's pages may read them.
      if (req.method === "GET" && path === "/claude-sessions") {
        if (!sameOrigin(req)) return bad("cross-origin request refused", 403);
        const table = await processTable(), up = new Map((table ?? []).map((p) => [p.pid, p.ppid]));
        const mine = new Set<number>([process.pid]);
        for (const k of ptyKeys()) { const st = ptyState(k), tmux = st?.alive ? ptyTmux(k) : null; if (st?.alive) mine.add((tmux ? panePid(tmux) : null) ?? st.pid); }
        const own = (pid: number) => { for (let at: number | undefined = pid, n = 0; at && at > 1 && n < 40; at = up.get(at), n++) if (mine.has(at)) return true; return false; };
        return json(claudeSessions(own));
      }
      // The footer's resource monitor. Storage answers at once from the last scan; see storage().
      if (req.method === "GET" && path === "/resources") {
        const table = await processTable(), sessions = states(true).flatMap((st) => readSessions(st).map((s) => ({ ...s, st })));
        const roots: number[] = [process.pid];
        const terminals = ptyKeys().filter((k) => ptyState(k)?.alive).map((key) => {
          const sh = shells.get(key), s = sessions.find((x) => x.key === key);
          const cmd = sh?.agent || s?.cmd || "", st = sh?.dir ?? s?.st ?? "";
          const t = shown({ key, dir: st, run: sh?.run ?? "", ws: sh?.ws ?? (st ? projectOf(st) : undefined) });
          // A tmux-kept agent lives under kaizen's tmux server, not under the board.
          const tmux = ptyTmux(key), pid = (tmux ? panePid(tmux) : null) ?? ptyState(key)!.pid;
          roots.push(pid);
          return { key, title: sh?.title ?? (KNOWN_AGENTS.find((a) => a.cmd === cmd)?.name ?? (cmd || "terminal")), agent: cmd, dir: st, ws: t.ws ?? "", project: st ? basename(projectOf(st)) : "", rss: table ? treeRss(table, [pid]) : null };
        });
        return json({ system: systemMemory(), kaizen: table ? treeRss(table, roots) : process.memoryUsage().rss, terminals });
      }
      if (req.method === "GET" && path === "/resources/storage") {
        const data = join(home, ".kaizen");
        const roots = (): Root[] => [
          { name: "Kaizen data", dir: "", path: data, kind: "home" },
          { name: "Kaizen install", dir: "", path: resolve(import.meta.dir, ".."), kind: "install" },
          ...knownProjects().map((d) => ({ name: basename(d), dir: join(d, ".kaizen"), path: join(d, ".kaizen"), kind: "project" as const })),
        ];
        return json(storage(roots, url.searchParams.has("refresh")));
      }
      // The localhost tab's "Open in browser": a Chromium app window on this computer, for
      // localhost pages that refuse to be framed. Launches a process, so /shell's guards, and only a
      // loopback http(s) address, passed as one --app= argument, never a shell string.
      if (req.method === "POST" && path === "/open-url") {
        const refused = strict(req);
        if (refused) return refused;
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        let u: URL;
        try { u = new URL(String(body.url ?? "")); } catch { return bad("not a url"); }
        if (!/^https?:$/.test(u.protocol)) return bad("only an http(s) address", 400);
        // Loopback only: the board must not be a way to open arbitrary sites on this computer.
        if (!isLoopback(u)) return bad("only a localhost address", 400);
        return json({ ok: await openApp(u.href, join(home, ".kaizen", "app-window")) });
      }
      // A project's folder in the file manager. A window opens on this computer, so only for someone who sits at it.
      if (req.method === "POST" && path === "/open-folder") {
        const refused = strict(req);
        if (refused) return refused;
        if (!onThisComputer(req, srv)) return bad("the folder is on the computer kaizen runs on", 403);
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        const dir = canonState(String(body.dir ?? ""));
        if (!states(true).includes(dir)) return bad("unknown state dir", 404);
        if (process.platform === "linux" && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) return bad("this computer has no desktop to open a folder on", 409);
        const opener = process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer" : "xdg-open";
        if (!Bun.which(opener)) return bad(`${opener} is not installed`, 409);
        const p = Bun.spawn([opener, projectOf(dir)], { stdin: "ignore", stdout: "ignore", stderr: "ignore", detached: true });
        p.unref();
        // It hands the folder over and ends; a file manager it became itself runs on. Explorer ends with 1 even when it worked.
        const code = await Promise.race([p.exited, Bun.sleep(1500).then(() => 0)]);
        return code && process.platform !== "win32" ? bad("No file manager opened the folder.", 502) : json({ ok: true });
      }
      // What `kaizen preview` last wrote for this state dir (cli/preview.ts); the board's Browser tab polls it.
      if (req.method === "GET" && path === "/preview") {
        if (!local(req)) return bad("cross-origin request refused", 403);
        const dir = qdir() ?? state;
        if (!dir || !states(true).includes(dir)) return bad("unknown state dir", 404);
        try { return json(JSON.parse(readFileSync(join(dir, "preview.json"), "utf8"))); } catch { return json({}); }
      }
      // The loopback ports this workspace's own processes listen on (its dev server), so the
      // Browser opens the run's app and not another project's on the Preview's port. Linux only
      // (ss + /proc); elsewhere the answer is empty and the Preview's address is used.
      if (req.method === "GET" && path === "/devports") {
        if (!local(req)) return bad("cross-origin request refused", 403);
        const ws = resolve(url.searchParams.get("ws") ?? "");
        if (process.platform !== "linux" || !ws || ws === "/") return json([]);
        let out = "";
        try {
          const p = Bun.spawn(["ss", "-ltnpH"], { stdout: "pipe", stderr: "ignore", timeout: 3000 });
          out = await new Response(p.stdout).text();
        } catch { return json([]); }
        // Never the board itself: `kaizen web` started inside the workspace listens there too.
        return json(devPorts(out, (pid) => { try { return readlinkSync(`/proc/${pid}/cwd`); } catch { return ""; } }, ws, [...KNOWN_AGENTS.map((a) => a.cmd), "cursor-agent"]).filter((p) => p !== port));
      }
      // A dev server (POST /shell with dev) whose terminal says its port is taken: that port and who holds it, for the Run app
      // button's "Stop it and run the app" question. Read from the terminal's own output, so nothing is guessed.
      if (req.method === "GET" && path === "/shell/conflict") {
        if (!local(req)) return bad("cross-origin request refused", 403);
        const key = url.searchParams.get("key") ?? "";
        // The shell may already have left /shells (dead ones drop there); its output is kept a little longer.
        const p = /^sh-[\w-]+$/.test(key) ? conflictPort(ptyTail(key) ?? "") : null;
        return json(p ? { port: p, holders: await holders(p), board: p === port } : { port: null });
      }
      // The ports this user's processes listen on, inside the board's projects (the Resources popup's Ports). Not the board's own,
      // not the agents (Claude Code listens on a local port of its own). Linux only; elsewhere the list is empty.
      if (req.method === "GET" && path === "/ports") {
        if (!local(req)) return bad("cross-origin request refused", 403);
        const dirs = states(true).filter((d) => d !== join(home, ".kaizen")).map((d) => dirname(d));
        const agents = [...KNOWN_AGENTS.map((a) => a.cmd), "cursor-agent"];
        const list = inProjects(await listeners(), dirs).filter((l) => l.pid !== process.pid && l.port !== port && !isAgentProcess(l.name, l.cmd, agents) && !isKaizenProcess(l.cmd));
        return json(list.map((l) => ({ port: l.port, pid: l.pid, name: l.name, cmd: l.cmd, cwd: l.cwd, project: label(join(l.project, ".kaizen")) })));
      }
      // Stops what listens on a port (the question above, answered yes): a process of this user, never the board itself.
      if (req.method === "POST" && path === "/port/stop") {
        const refused = strict(req);
        if (refused) return refused;
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        const n = Number(body?.port);
        if (n === port) return bad("that is the board itself");
        const r = await stopPort(n, [process.pid]);
        return r.ok ? json(r) : bad(r.error ?? "could not stop it");
      }
      // A phone on the tailnet cannot reach this computer's localhost. Serves that loopback port
      // to the tailnet (`tailscale serve --https=<port>`, never funnel) and answers the address
      // the phone opens instead. Loopback http only, one argv, never a shell string.
      if (req.method === "POST" && path === "/expose") {
        const refused = strict(req);
        if (refused) return refused;
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        let u: URL;
        try { u = new URL(String(body.url ?? "")); } catch { return bad("not a url"); }
        if (!/^https?:$/.test(u.protocol) || !isLoopback(u)) return bad("only a localhost address", 400);
        const port = Number(u.port || (u.protocol === "https:" ? 443 : 80));
        if (port === 443 || port < 1 || port > 65535) return bad("that port is the board's own", 400);
        const run = async (argv: string[]) => {
          try {
            const p = Bun.spawn(argv, { stdout: "pipe", stderr: "pipe", timeout: 10_000, windowsHide: true });
            const [out, err] = [await new Response(p.stdout).text(), await new Response(p.stderr).text()];
            return { ok: (await p.exited) === 0, out, err };
          } catch { return { ok: false, out: "", err: "tailscale is not installed" }; }
        };
        const name = tailnetName((await run(["tailscale", "status", "--json"])).out);
        if (!name) return json({ ok: false, error: "Tailscale is not running on this computer" });
        // Vite and others listen on [::1] only: serve the loopback address that answers.
        const answers = async (h: string) => { try { await fetch(`${u.protocol}//${h}:${port}/`, { redirect: "manual", signal: AbortSignal.timeout(1500) }); return true; } catch { return false; } };
        const target = (await answers("127.0.0.1")) ? "127.0.0.1" : (await answers("[::1]")) ? "[::1]" : "127.0.0.1";
        const s = await run(["tailscale", "serve", "--bg", `--https=${port}`, `${u.protocol}//${target}:${port}`]);
        if (!s.ok) return json({ ok: false, error: /operator|root/i.test(s.err + s.out) ? "Tailscale needs permission once: run  sudo tailscale set --operator=$USER  on the computer running kaizen" : (s.err || s.out).trim().split("\n")[0] });
        // A dev server the agent started itself may still refuse the tailnet name: say how to allow it.
        let hint = "";
        try {
          const r = await fetch(`${u.protocol}//${target}:${port}/`, { headers: { host: `${name}:${port}` }, redirect: "manual", signal: AbortSignal.timeout(3000) });
          if (r.status === 403 && /allowedHosts|not allowed/i.test(await r.text())) hint = "The dev server refuses this address. Add  allowedHosts: [\".ts.net\"]  under server in vite.config, or stop it and tap Preview: kaizen starts it allowed.";
        } catch {}
        // The annotator's own port, opened for a phone: its proxy takes that name too, and the mapping goes when it closes.
        openToTailnet(port, `${name}:${port}`, () => void run(["tailscale", "serve", `--https=${port}`, "off"]));
        return json({ ok: true, url: `https://${name}:${port}${u.pathname}${u.search}${u.hash}`, hint });
      }
      // Whether a page may be framed: X-Frame-Options or a CSP frame-ancestors that is not
      // "*" says no. The browser hides that behind its own error page, so the localhost tab
      // asks here first. Board pages only (it fetches on the user's behalf); the answer is
      // one boolean, never the page; unknown (unreachable, timeout) counts as frameable.
      if (req.method === "GET" && path === "/frameable") {
        if (!local(req)) return bad("cross-origin request refused", 403);
        let u: URL;
        try { u = new URL(url.searchParams.get("url") ?? ""); } catch { return bad("not a url"); }
        if (!/^https?:$/.test(u.protocol)) return bad("only an http(s) address", 400);
        const loop = isLoopback(u);
        if (!loop && !(await publicHost(u.hostname))) return bad("only a localhost or public address", 400);
        try {
          // Loopback: never follow (a redirect could lead off localhost). Public: follow by hand, each hop public too
          // (google.com answers with a redirect to www.google.com).
          let r = await fetch(u.href, { redirect: "manual", signal: AbortSignal.timeout(4000) });
          for (let hop = 0; r.status >= 300 && r.status < 400; hop++) {
            r.body?.cancel().catch(() => {});
            if (loop || hop >= 5) return json({ frameable: null });
            let next: URL;
            try { next = new URL(r.headers.get("location") ?? "", u); } catch { return json({ frameable: null }); }
            if (!/^https?:$/.test(next.protocol) || isLoopback(next) || !(await publicHost(next.hostname))) return json({ frameable: null });
            u = next;
            r = await fetch(u.href, { redirect: "manual", signal: AbortSignal.timeout(4000) });
          }
          r.body?.cancel().catch(() => {});
          const xfo = (r.headers.get("x-frame-options") ?? "").trim();
          const fa = /frame-ancestors([^;]*)/i.exec(r.headers.get("content-security-policy") ?? "")?.[1].trim() ?? "";
          return json({ frameable: !xfo && (!fa || fa.split(/\s+/).includes("*")) });
        } catch { return json({ frameable: null }); }
      }

      // The annotator (cli/annotate.ts, cli/annotate-proxy.ts): open a loopback page through the proxy that adds
      // the annotator script, turn notes into text for Copy, or type them into the run's agent.
      if (req.method === "POST" && path === "/annotate/open") {
        const refused = strict(req);
        if (refused) return refused;
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        let u: URL;
        try { u = new URL(String(body.url ?? "")); } catch { return bad("not a url"); }
        if (!/^https?:$/.test(u.protocol) || !isLoopback(u)) return bad("only a localhost address", 400);
        // Not the board itself: a proxy to it would forward /pty with an Origin rewritten to the board's own.
        if (u.port === (new URL(req.url).port || "80")) return bad("that is the board's own port", 400);
        try {
          const px = openProxy(u, () => served(ANNOTATE_JS));
          return json({ ok: true, origin: px.origin, token: px.token, url: px.origin + u.pathname + u.search + u.hash });
        } catch (e) { return bad((e as Error).message, 500); }
      }
      if (req.method === "POST" && (path === "/annotate/format" || path === "/annotate/send")) {
        const refused = strict(req);
        if (refused) return refused;
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        const level = (LEVELS as readonly string[]).includes(body.level) ? (body.level as Level) : "standard";
        const comps = body.components !== false;
        const notes = parseNotes(body.notes);
        if (!notes.length) return bad("no notes to use", 400);
        if (path === "/annotate/format") return json({ ok: true, text: annMarkdown(notes, level, comps) });
        const dir = canonState(String(body.dir ?? ""));
        const id = String(body.id ?? "");
        if (!states(true).includes(dir) || dir === join(home, ".kaizen") || !/^(?!\.+$)[\w.-]+$/.test(id)) return bad("choose a run", 404);
        const live = liveAgent(dir, id);
        if (!live) return bad("this run has no agent open to send to", 409);
        const crops = saveCrops(dir, id, notes);
        submitPty(live.key, annLine(notes, level, comps, crops));
        return json({ ok: true, sent: notes.length, crops: crops.filter(Boolean).length });
      }

      // The footer: each installed agent's plan usage (cached a minute, ?refresh=1 asks
      // again) and whether a phone is on the tailnet.
      if (req.method === "GET" && path === "/usage") {
        // A forced refresh only from the board's own pages, and not more than every 5 s: each one is a call with the user's token.
        const force = url.searchParams.has("refresh") && local(req) && Date.now() - usageAt > 5_000;
        if (force || Date.now() - usageAt > 60_000) {
          const out: Usage[] = [];
          if (onPath("claude")) { const u = await claudeUsage(home); if (u) out.push(u); }
          if (onPath("codex")) { const u = codexUsage(home); if (u) out.push(u); }
          // A rate-limit or network error keeps the last good reading instead of blanking the chip.
          usageCache = out.map((u) => (u.error ? usageCache.find((o) => o.agent === u.agent && !o.error) ?? u : u));
          usageAt = Date.now();
        }
        return json(usageCache);
      }
      // Settings → Phone and the onboarding phone step: where Tailscale stands, connect, log in.
      if (path === "/phone/setup") {
        if (!local(req)) return bad("cross-origin request refused", 403);
        if (req.method === "GET") return json(await readPhone());
        if (req.method !== "POST") return bad("method not allowed", 405);
        const refused = strict(req);
        if (refused) return refused;
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        if (body?.do === "connect") return json(await connectPhone(port));
        if (body?.do === "login") return json(await loginUrl());
        return bad("do: connect or login");
      }
      // Settings → Phone: WhatsApp bridge status and connect/disconnect.
      if (path === "/whatsapp") {
        if (!local(req)) return bad("cross-origin request refused", 403);
        const wa = await import("./whatsapp.ts");
        if (req.method === "GET") return json(await wa.whatsappStatus());
        if (req.method !== "POST") return bad("method not allowed", 405);
        const refused = strict(req);
        if (refused) return refused;
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        if (body?.op === "connect") return json(await wa.whatsappConnect());
        if (body?.op === "disconnect") return json(await wa.whatsappDisconnect());
        return bad("op: connect or disconnect");
      }
      if (req.method === "GET" && path === "/phone") {
        const out = await tailnetStatus();
        if (out === null) return json({ tailscale: false });
        const r = phonePeers(out);
        return json({ tailscale: r.running, phones: r.phones.length, online: r.phones.some((x) => x.online), devices: r.phones.filter((x) => x.online), self: r.self, computers: r.computers });
      }

      // The other computers on the tailnet that serve a kaizen board: the footer's switch and a phone's Home. Asked at most
      // once a minute, and once for everyone asking at the same time.
      if (req.method === "GET" && path === "/boards") {
        if (Date.now() - boardsAt > 60_000) {
          boardsAt = Date.now();
          boardsFound = tailnetStatus().then((out) => kaizenBoards(phonePeers(out ?? "").computers));
        }
        return json(await boardsFound);
      }

      // Every note of one project, text included: search, tags and backlinks are the page's.
      if (req.method === "GET" && path === "/vault") {
        const dir = qdir() ?? state ?? join(home, ".kaizen");
        if (!vaultDirs().includes(dir)) return bad("unknown state dir", 404);
        // At most once a minute: a sync writes in this folder, and the page asks again on every change there.
        if (dir === BRAIN && Date.now() - brainAsked > 60_000) { brainAsked = Date.now(); (await import("./brain-sync.ts")).syncSoon(); }
        return json({ dir, notes: listNotes(dir) });
      }

      if (req.method === "GET" && path === "/project-text") {
        const treeState = qdir() ?? state;
        if (!treeState || !states(true).includes(treeState) || treeState === join(home, ".kaizen")) return bad("choose a project", 404);
        const root = pf.rootOf(projectOf(treeState), "project", "", edDeps);
        if (!root.ok) return bad(root.why, root.status);
        const at = pf.resolveIn(root.root, url.searchParams.get("path") ?? "", false);
        if (!at.ok) return bad(at.why, at.status);
        const info = (() => { try { return statSync(at.file); } catch { return null; } })();
        if (!info) return bad("file not found", 404);
        if (!info.isFile() || info.size > 65536) return bad("file is unavailable or too large", 415);
        const got = pf.readText(at.file);
        if (!got.ok) return bad(got.why, got.status);
        if (url.searchParams.has("download")) return new Response(got.content, { headers: { "content-type": "text/plain; charset=utf-8", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(basename(at.file))}`, "x-content-type-options": "nosniff" } });
        return json({ path: url.searchParams.get("path") ?? "", content: got.content });
      }

      // Install button of the Editor's language server chip: runs the one command from the table in cli/lsp.ts for a known
      // server id (the request names only the id), after the same project and root checks as the other Editor routes.
      if (req.method === "POST" && path === "/lsp/install") {
        const refused = strict(req);
        if (refused) return refused;
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        const iState = canonState(String(body.dir ?? ""));
        if (!iState || !states(true).includes(iState) || iState === join(home, ".kaizen")) return bad("choose a project", 404);
        const iRoot = pf.rootOf(projectOf(iState), String(body.root ?? ""), String(body.ws ?? ""), edDeps);
        if (!iRoot.ok) return bad(iRoot.why, iRoot.status);
        const s = lsp.serverById(String(body.server ?? ""));
        if (!s) return bad("unknown language server", 404);
        const done = await lsp.installServer(s);
        return json(done);
      }

      // Language servers for the Editor. `/lsp/servers` says which server fits a file and whether it is installed; `/lsp`
      // upgrades to a WebSocket that relays LSP to one server process, which dies with the socket. The command comes only
      // from the fixed table in cli/lsp.ts, started in a root the board already allows, and the Origin must be this board's.
      if (req.method === "GET" && (path === "/lsp/servers" || path === "/lsp")) {
        if (path === "/lsp") {
          let same = false;
          try { same = new URL(req.headers.get("origin") ?? "").host === req.headers.get("host"); } catch { /* no origin */ }
          if (!same) return bad("cross-origin language server refused", 403);
        }
        const lState = qdir() ?? state;
        if (!lState || !states(true).includes(lState) || lState === join(home, ".kaizen")) return bad("choose a project", 404);
        const lRoot = pf.rootOf(projectOf(lState), url.searchParams.get("root") ?? "", url.searchParams.get("ws") ?? "", edDeps);
        if (!lRoot.ok) return bad(lRoot.why, lRoot.status);
        if (path === "/lsp/servers") {
          const s = lsp.serverFor(url.searchParams.get("path") ?? "");
          if (!s) return json({ server: null, rootPath: lRoot.root });
          const file = url.searchParams.get("path") ?? "";
          return json({ server: { id: s.id, name: s.name, found: !!lsp.binOf(s), install: s.install, languageId: lsp.languageOf(s, file) }, rootPath: lRoot.root });
        }
        const s = lsp.serverById(url.searchParams.get("server") ?? "");
        if (!s) return bad("unknown language server", 404);
        const bin = lsp.binOf(s);
        if (!bin) return bad(`${s.name} language server is not installed`, 404);
        if (lsp.serversRunning() >= lsp.MAX_SERVERS) return bad("too many language servers running", 503);
        if (srv.upgrade(req, { data: { key: "", detach: null, lsp: { bin, args: s.args, cwd: lRoot.root, tsserver: s.id === "ts" ? lsp.tsserverBeside(bin) : null } } })) return undefined as unknown as Response;
        return bad("websocket expected", 426);
      }

      // The Editor's files. Every route names a known project (`dir`) and a root: the project folder, or the workspace folder
      // `ws` when `root=worktree` (a git worktree of the project). Reads are open to the board's pages like /project-text; writes are strict().
      if (["/project-tree", "/project-file", "/project-find", "/editor/tell", "/project-search", "/project-replace", "/project-op"].includes(path)) {
        const post = req.method === "POST";
        const GETS = ["/project-tree", "/project-file", "/project-find"], POSTS = ["/project-file", "/editor/tell", "/project-search", "/project-replace", "/project-op"];
        if (!(req.method === "GET" && GETS.includes(path)) && !(post && POSTS.includes(path))) return bad("not found", 404);
        let body: any = {};
        if (post) {
          const refused = strict(req);
          if (refused) return refused;
          try { body = await req.json(); } catch { return bad("json body expected"); }
        }
        const q = (k: string) => String(post ? (body[k] ?? "") : (url.searchParams.get(k) ?? ""));
        const edState = post ? canonState(q("dir")) : (qdir() ?? state);
        if (!edState || !states(true).includes(edState) || edState === join(home, ".kaizen")) return bad("choose a project", 404);
        if (path === "/editor/tell") {
          const key = q("key"), files = Array.isArray(body.files) ? body.files.filter((f: unknown) => typeof f === "string" && f && f.length < 300).slice(0, 12).map((f: string) => f.replace(/[\x00-\x1f\x7f`]/g, " ")) : [];
          if (!key || !files.length) return bad("name an agent and the files", 400);
          if (!agentPty(edState, key)) return bad("that agent is not open", 409);
          submitPty(key, `I edited these files in the kaizen editor: ${files.join(", ")}. Re-read them before you change them.`);
          return json({ ok: true, sent: files.length });
        }
        const root = pf.rootOf(projectOf(edState), q("root"), q("ws"), edDeps);
        if (!root.ok) return bad(root.why, root.status);
        if (path === "/project-search" || path === "/project-replace") {
          const opts = { q: String(body.q ?? ""), regex: body.regex === true, matchCase: body.matchCase === true };
          const done = path === "/project-search"
            ? await ops.searchProject(root.root, opts)
            : await (body.regex === true
              ? ops.runOps({ kind: "replace", root: root.root, opts: { ...opts, replace: String(body.replace ?? ""), files: Array.isArray(body.files) ? body.files.map((f: any) => ({ path: String(f?.path ?? ""), hash: String(f?.hash ?? "") })) : [] } })
              : ops.replaceSync(root.root, { ...opts, replace: String(body.replace ?? ""), files: Array.isArray(body.files) ? body.files.map((f: any) => ({ path: String(f?.path ?? ""), hash: String(f?.hash ?? "") })) : [] }));
          return done.ok ? json(done) : bad(done.why, done.status);
        }
        if (path === "/project-op") {
          const op = String(body.op ?? ""), rel = String(body.path ?? "");
          const done = op === "create" || op === "mkdir" ? ops.createPath(root.root, rel, op === "mkdir")
            : op === "rename" ? ops.renamePath(root.root, rel, String(body.to ?? ""))
            : op === "delete" ? ops.deletePath(root.root, rel)
            : null;
          if (!done) return bad("unknown operation", 400);
          return done.ok ? json({ ok: true }) : bad(done.why, done.status);
        }
        if (path === "/project-find") return json({ files: pf.rankFiles(await pf.listFiles(root.root), q("q")) });
        const hidden = path === "/project-tree" && q("hidden") === "1";
        const at = pf.resolveIn(root.root, q("path"), path === "/project-file" || hidden);
        if (!at.ok) return bad(at.why, at.status);
        if (path === "/project-tree") {
          const entries = pf.listDir(at.file, hidden);
          return Array.isArray(entries) ? json({ path: q("path"), entries, worktree: q("root") === "worktree" }) : bad(entries.why, entries.status);
        }
        if (!post) {
          const got = pf.readText(at.file);
          return got.ok ? json({ path: q("path"), content: got.content, hash: got.hash, crlf: got.crlf }) : bad(got.why, got.status);
        }
        if (typeof body.content !== "string" || typeof body.base !== "string") return bad("content and base expected", 400);
        const saved = pf.saveText(at.file, body.content, body.base);
        if (saved.ok) return json({ ok: true, hash: saved.hash });
        return "conflict" in saved ? json({ conflict: true, content: saved.content, hash: saved.hash }, 409) : bad(saved.why, saved.status);
      }

      // What a note can link to on this project's board: runs, findings, backlog, tasks.
      if (req.method === "GET" && path === "/links") {
        const dir = qdir() ?? state ?? join(home, ".kaizen");
        if (!vaultDirs().includes(dir)) return bad("unknown state dir", 404);
        return json(boardIndex(dir));
      }

      // The tab's icon: small sizes from the .ico, the logo for anything bigger.
      if (req.method === "GET" && path === "/favicon.ico") {
        if (!existsSync(ICO)) return bad("no icon", 404);
        return new Response(Bun.file(ICO), { headers: { "content-type": "image/x-icon", "cache-control": "max-age=86400" } });
      }

      // The icon on a web notification and the large app icon.
      if (req.method === "GET" && path === "/logo.png") {
        if (!existsSync(LOGO)) return bad("no logo", 404);
        return new Response(Bun.file(LOGO), { headers: { "content-type": "image/png", "cache-control": "max-age=86400" } });
      }

      // A project's own logo, for the project pickers: only a known project, only the fixed
      // names in LOGOS, sandboxed so an SVG opened directly runs nothing on this origin.
      if (req.method === "GET" && path === "/project-logo") {
        const dir = qdir() ?? "";
        const f = states(true).includes(dir) ? projectLogo(dir) : null;
        if (!f) return bad("no logo", 404);
        const ext = f.slice(f.lastIndexOf(".") + 1).toLowerCase();
        return new Response(Bun.file(f), { headers: { "content-type": LOGO_TYPES[ext], "content-security-policy": "sandbox", "x-content-type-options": "nosniff", "cache-control": "max-age=300" } });
      }

      // Lets a phone add the board to its home screen as a standalone app.
      if (req.method === "GET" && path === "/manifest.webmanifest") {
        return new Response(JSON.stringify({
          name: "kaizen", short_name: "kaizen", start_url: "/", scope: "/", display: "standalone",
          background_color: "#121212", theme_color: "#121212",
          icons: [{ src: "/logo.png", sizes: "1024x1024", type: "image/png", purpose: "any" }],
        }), { headers: { "content-type": "application/manifest+json" } });
      }

      if (req.method === "GET" && ["/tasks", "/task", "/task-artifact"].includes(path)) {
        const dir = qdir() ?? state ?? join(home, ".kaizen");
        if (!states(true).includes(dir)) return bad("unknown state dir", 404);
        try {
          if (path === "/tasks") return json({ tasks: taskService.taskList(url.searchParams.get("all") === "1" ? states(true) : [dir], taskHooks), projects: taskProjects(), defaults: taskService.taskDefaults(dir) });
          const found = tasks.resolveTask(dir, url.searchParams.get("id") ?? url.searchParams.get("task") ?? "");
          if (!found || !states(true).includes(found.state)) return bad("unknown task", 404);
          if (path === "/task-artifact") return taskArtifactResponse(found.state, found.task.id, url.searchParams.get("result") ?? "", url.searchParams.get("artifact") ?? "", req, url.searchParams.get("download") === "1");
          let task = taskService.reconcile(found.state, found.task, taskHooks);
          if (task.safe && !task.queuePaused && !task.pendingDecision && task.inputs.some(i => i.state === "queued")) task = taskService.dispatchReady(found.state, task.id, taskHooks);
          return json({ task: taskService.taskView(found.state, task, taskHooks), results: taskService.resultViews(found.state, task.id), projects: taskProjects(), defaults: taskService.taskDefaults(found.state) });
        } catch (e) { return bad((e as Error).message, e instanceof tasks.TaskError ? e.status : 400); }
      }

      if (req.method === "GET" && path === "/state") {
        const all = url.searchParams.get("all") === "1";
        // Before the project list: it registers folders that turn out to be set up.
        const unset = await fresh();
        const dirs = states(all, state);
        // With a projects folder set, the picker offers only real projects inside it,
        // and always the one open now so it never hides where the board is.
        const root = await projectsRoot();
        // Windows paths compare without case: c:\users\me\projects holds C:\Users\me\Projects\app.
        // A group folder is what fresh() takes for one, a folder right inside the projects
        // folder with no .git or package.json and folders inside; with an empty .kaizen it was chosen once and
        // is hidden. Anything else is a project, a writing one included, even before its
        // first run. A drive or filesystem root already ends in a separator.
        const fold = (p: string) => process.platform === "win32" ? p.toLowerCase() : p;
        const filled = (d: string) => { try { return readdirSync(d).length > 0; } catch { return false; } };
        const inside = fold(root.endsWith(sep) ? root : root + sep);
        const picker = states(true).filter((d) => {
          const p = dirname(d);
          // Home (the global queue) is always listed: it is your own icebox and tasks, in no project.
          return !root || d === state || d === join(home, ".kaizen") || (fold(p).startsWith(inside)
            && (!isGroup(p) || filled(d) || fold(dirname(p)) !== fold(root)));
        });
        // What an agent printed goes only to a viewer on this machine, not to a tailnet host or a phone.
        const loopback = onThisComputer(req, srv);
        // Agents' status and last line change without an event, so they are part of what a reply is valid for.
        const gen = `${stateGen} ${ptyKeys().map((k) => { const s = ptyState(k)!; return `${k}:${s.alive}:${s.asking}:${s.busy}:${s.at}`; }).join()}`;
        const cacheKey = `${all}\0${state}\0${loopback}`, hit = stateCache.get(cacheKey);
        if (hit?.gen === gen && Date.now() - hit.at < STATE_MS) return new Response(hit.body, { headers: { "content-type": "application/json" } });
        // Off this thread: it also relays every terminal, and a rebuild here froze their typing.
        const { cards, extra, backlog } = await buildSnap(dirs, gitGen).catch(() => snapshot(dirs, gitGen));
        const pty = ptyOf(cards), beat = heartbeatMinutes();
        // A task's decisions shown on its run too: the open question, and Looks good when it may be given.
        const taskByRun = new Map<string, { id: string; dir: string; revision: number; result: string | null; question?: { id: string; text: string; options: string[] }; accept: boolean }>();
        for (const d of new Set(cards.filter((c) => c.kind === "run").map((c) => c.state))) {
          try {
            for (const t of tasks.listTasks(d)) {
              if (t.archived || !t.activeRun) continue;
              const q = t.pendingDecision?.kind === "question" && t.pendingDecision.run === t.activeRun ? t.pendingDecision : null;
              taskByRun.set(d + "\0" + t.activeRun, { id: t.id, dir: d, revision: t.revision, result: t.currentResult, ...(q ? { question: { id: q.id, text: q.text, options: q.options ?? [] } } : {}), accept: t.status !== "accepted" && taskService.allowedActions(d, t, taskHooks).accept });
            }
          } catch { /* a task file mid-write: the next refresh has it */ }
        }
        // The agents open now, for the sidebar cards: one list per tick, from the cards' sessions and the board's agent
        // shells. ws is as the card or shell has it; the page resolves it to a listed workspace. Ended agents are left out.
        const agents: any[] = [], seenKey = new Set<string>(), ptys = cards.map(pty);
        const addAgent = (key: string, dir: string, ws: string | undefined, cmd: string | undefined, run?: string) => {
          const st = seenKey.has(key) ? null : ptyState(key);
          if (!st?.alive) return;
          seenKey.add(key);
          const name = KNOWN_AGENTS.find((k) => k.cmd === cmd)?.name.split(" ")[0] ?? "Agent";
          agents.push({ key, dir, ws, agent: cmd, name, run, asking: st.asking, busy: st.busy, born: st.born, ...(loopback ? { last: st.last || undefined, at: st.at || undefined } : {}) });
        };
        // A plain shell counts too while an agent typed into it runs there.
        for (const raw of shells.values()) { const x = shown(raw), cmd = x.agent || (x.pid ? shellAgent(x.pid, KNOWN_AGENTS.map((k) => k.cmd)) : undefined); if (cmd) addAgent(x.key, x.dir, x.ws, cmd, x.run); }
        cards.forEach((c, i) => { for (const k of ptys[i]?.all ?? []) addAgent(k, c.state, c.ws, pty.cmd(k) ?? KNOWN_AGENTS.find((a) => c.tags?.includes(a.cmd))?.cmd, c.kind === "run" ? c.id : undefined); });
        // A failed land marks the run's agents, and the terminal that ran it (often the first agent, in another workspace).
        for (const c of cards) if (c.land) for (const a of agents) if ((a.dir === c.state && a.run === c.id) || a.key === c.land.term) a.land = c.land.kind;
        const entry = (d: string) => ({ dir: d, label: label(d), logo: !!projectLogo(d), ...(d === join(home, ".kaizen") ? { home: true } : {}),
          workspaces: d === join(home, ".kaizen") ? [{ path: d, branch: "", main: true }] : workspacesNow(projectOf(d)) });
        const body = JSON.stringify({
          project, all, dir: state,
          // Each project's workspaces (git worktrees, or the one folder); the global queue is its own one.
          // Home first: every picker on the page lists it above the projects.
          projects: picker.map(entry).sort((a, b) => +!!b.home - +!!a.home),
          // Dirs with a card the picker leaves out (the global queue, a project outside the
          // Projects folder): the rail still needs their workspaces so a waiting run shows.
          rail: [...new Set(cards.map((c) => c.state))].filter((d) => !picker.includes(d)).map(entry),
          // Every known project, the Projects folder ignored: the Notes tab lists these (#86).
          known: states(true).map((d) => ({ dir: d, label: label(d) })),
          fresh: unset.map((d) => ({ dir: join(d, ".kaizen"), label: tilde(d) })),
          agents,
          cards: cards.map((c, i) => {
            const task = c.kind === "run" && c.id ? taskByRun.get(c.state + "\0" + c.id) : undefined;
            const rep = c.kind === "run" && c.id && c.status !== "done" && c.status !== "abandoned" ? readReport(c.state, c.id) : null;
            const signal = signalOf(c, rep, ptys[i] as any, Date.now(), beat);
            // Only a run that has workers.json carries `workers`: any other card is as it was.
            const ws = c.kind === "run" && c.id ? readWorkers(projectOf(c.state), c.id) : null;
            // No terminal left to wake: the card says so, and approval works here as for any run.
            const hand = c.kind === "run" && c.id ? readHandoff(c.state, c.id) : null, parentPty = hand ? ptyState(hand.parent_terminal) : null;
            const unwoken = wakeAction(hand, parentPty ? { ...parentPty, typedAt: parentPty.typedAt ?? 0 } : null, Date.now()), orphan = unwoken === "gone" || unwoken === "held";
            return { ...c, notice: notice(orphan ? { ...c, handoff: hand!.status } : c), ...extra[i], pty: ptys[i], signal, ...(ws ? { workers: ws.workers.map((x) => ({ id: x.id, title: x.title, status: workerStale(x, x.key ? ptyState(x.key) : null, Date.now(), beat) ? "stale" : x.status, bypass: x.bypass })), ...(ws.merge && ws.merge.status !== "merged" ? { workersMerge: ws.merge.status } : {}) } : {}), ...(rep?.phase ? { phase: rep.phase } : {}), ...(signal === "blocked" ? { blocked: rep!.blocked } : {}), ...(task ? { task } : {}) };
          }),
          backlog: backlog.map((b) => ({ ...b, starting: backlogLaunched.has(`${b.state}\0${b.source}#${b.n}`) || undefined })),
          now: Date.now(),
        });
        stateCache.set(cacheKey, { gen, at: Date.now(), body });
        return new Response(body, { headers: { "content-type": "application/json" } });
      }

      if (req.method === "GET" && path.startsWith("/run/")) {
        const id = decodeURIComponent(path.slice(5));
        const dir = qdir() ?? state;
        if (!dir || !states(true).includes(dir) || !/^(?!\.+$)[\w.-]+$/.test(id)) return bad("no such run", 404);
        const base = join(dir, "runs", id);
        if (!existsSync(base)) return bad("no such run", 404);
        const read = (f: string) => existsSync(join(base, f)) ? readText(join(base, f)) : null;
        return json({
          id, short: short(id), state: read("state.json"),
          request: read("00-request.md"), explore: read("00-explore.md"), plan: read("01-plan.md"), approval: read("02-approval.md"),
          impl: read("03-impl.md"), review: read("04-review.md"), backlog: read("06-backlog.md"),
          notes: read("notes.md"), progress: read("progress.md"),
          // The designs chosen for it, each with the step it came before.
          concepts: dir === join(home, ".kaizen") ? [] : runConcepts(dir, id),
          // The page or picture its agent last put forward with `kaizen preview`.
          shown: shownBy(dir, id),
          // What the agent is doing right now, from its own hooks (cli/activity.ts); empty for any other agent.
          activity: readActivity(dir, (() => { try { return JSON.parse(readText(join(base, "state.json"))).session; } catch { return null; } })()),
          // Notebook notes whose [[run:…]] links name this run.
          linkedFrom: linksTo(dir, id),
          // Nothing to pick in the global state dir: /fix refuses it.
          findings: dir === join(home, ".kaizen") ? [] : reviewFindings(dir, id),
          // The global state dir sits in $HOME, which is not a project to commit.
          commit: readCommit(dir, id), git: dir === join(home, ".kaizen") ? { repo: false } : runGit(dir, id),
          // The run's own branch and pull request, for the Git tab; null when it has no worktree.
          branch: dir === join(home, ".kaizen") ? null : branchState(dirname(dir), id, changed),
        });
      }

      // One changed file of a run, line by line (the Simple view's Changes).
      if (req.method === "GET" && path === "/run-diff") {
        const dir = qdir() ?? state, id = url.searchParams.get("id") ?? "";
        if (!dir || !states(true).includes(dir) || dir === join(home, ".kaizen") || !/^(?!\.+$)[\w.-]+$/.test(id)) return bad("no such run", 404);
        const r = fileDiff(dir, id, url.searchParams.get("path") ?? "");
        return typeof r === "string" ? bad(r, 409) : json(r);
      }

      if (req.method === "GET" && path === "/sources") {
        // One project's sources, or with no dir every known project's: each entry
        // says which project it belongs to. Nothing is assumed from where the board started.
        const dir = qdir();
        if (dir && !states(true).includes(dir)) return bad("unknown state dir", 404);
        const sources = [], icebox = [], dismissed = [], failed = [], boards = [], now = Date.now();
        for (const d of dir ? [dir] : states(true)) {
          // The seen list is bookkeeping, not something the page shows.
          try { sources.push(...readSources(d).map(({ seen, ...s }) => ({ ...s, social: socialOf(s.url), dir: d, project: label(d) }))); }
          catch { failed.push(label(d)); }
          // Waiting and promoted items stay in the list; dismissed and done ones come apart,
          // for their own categories.
          try {
            markDone(d);
            // Every item says its kind (a rule's when nobody sorted it) and whether it is snoozed today.
            const bs = readBoards(d);
            boards.push(...bs.map((b) => ({ ...b, dir: d, project: label(d) })));
            const all = readIcebox(d).map((s) => ({ ...s, kind: kindOf(s, bs), sorted: s.sorted ?? "rules", asleep: isSnoozed(s, now), post: postLink(s.notes), dir: d, project: label(d) }));
            icebox.push(...all.filter((s) => s.status === "new" || s.status === "promoted"));
            dismissed.push(...all.filter((s) => s.status === "dismissed" || s.status === "done"));
          }
          catch { failed.push(label(d) + " (icebox)"); }
        }
        return json({ sources, icebox, dismissed, failed, boards, every: await every(), gatherer: { use: await setting("sources.agent"), ...chatgpt.status() }, google: google.status() });
      }

      // The Run form's choices for one project: installed tools and their models.
      // A prefilled GitHub bug form. A redirect, so a plain link opens it with no script
      // and no popup blocker in the way.
      if (req.method === "GET" && path === "/issue") {
        return Response.redirect(issueUrl({ title: url.searchParams.get("title") ?? "", what: url.searchParams.get("what") ?? "" }), 302);
      }

      // First-run onboarding: where this machine's user got to, and what the page offers to pick from.
      // Only the board's own file is written; the choices themselves go through /settings.
      if (path === "/onboarding" && (req.method === "GET" || req.method === "POST")) {
        const { onboardingView, writeOnboarding, installHelp } = await import("./onboarding.ts");
        if (req.method === "POST") {
          { const refused = strict(req); if (refused) return refused; }
          let body: any;
          try { body = await req.json(); } catch { return bad("json body expected"); }
          const r = writeOnboarding(home, body);
          return "error" in r ? bad(r.error) : json(r);
        }
        const projects = states(true).filter((d) => d !== join(home, ".kaizen")).length;
        const ch = agentChoices(repoDir);
        return json({ ...onboardingView(home, projects), preset: (await setting("preset")) || "medium", default: ch.default, installed: ch.agents.map((a) => a.cmd), agents: KNOWN_AGENTS.map((a) => ({ cmd: a.cmd, name: a.name })), install: installHelp(process.platform === "win32"), bun: bunMissing() });
      }

      // Names, folders' sign-in lines and usage only: tokens stay in the tools' own files.
      if (path === "/accounts" && (req.method === "GET" || req.method === "POST")) {
        let added: string | undefined;
        if (req.method === "POST") {
          const refused = strict(req);
          if (refused) return refused;
          let body: any;
          try { body = await req.json(); } catch { return bad("json body expected"); }
          const r: any = body?.op === "add" ? addAccount(body.tool, body.name)
            : body?.op === "rename" ? renameAccount(String(body.id ?? ""), body.name)
            : body?.op === "remove" ? removeAccount(String(body.id ?? ""), body.deleteFolder === true)
            : body?.op === "default" ? setDefaultAccount(body.tool, String(body.id ?? ""))
            : "unknown op";
          const why = typeof r === "string" ? r : r?.error;
          if (why) return bad(why);
          added = r?.id;
          acctUsage.clear();
          acctLogin.clear();
          changed();
        }
        const a = readAccounts();
        // Who is signed in, asked of the tool itself (cli/accounts.ts loginStatus), a minute at a time.
        const who = async (key: string, tool: Tool, dir?: string): Promise<Login> => {
          const hit = acctLogin.get(key);
          if (hit && Date.now() - hit.at < 60_000) return hit.login;
          const login = await loginStatus(tool, dir);
          acctLogin.set(key, { at: Date.now(), login });
          return login;
        };
        // A rate limit or network error keeps the last good reading, as the footer does; an expired login shows at once.
        const keepGood = (u: Usage | null, prev?: Usage | null) => (u && "error" in u && !u.expired && prev && !("error" in prev) ? prev : u);
        const rows = await Promise.all(a.accounts.map(async (x) => {
          const dir = accountDir(x.id);
          let hit = acctUsage.get(x.id);
          if (!hit || Date.now() - hit.at > 60_000) {
            // Gemini CLI keeps no plan usage kaizen can read: none shown.
            const u = x.tool === "claude" ? await claudeUsageAt(dir) : x.tool === "codex" ? codexUsageAt(dir) : null;
            hit = { at: Date.now(), usage: keepGood(u, hit?.usage) };
            acctUsage.set(x.id, hit);
          }
          const l = await who(x.id, x.tool, dir);
          return { ...x, isDefault: a.default[x.tool] === x.id, signedIn: l.signedIn, who: l.who, plan: l.plan, via: l.via, usage: hit.usage, signIn: `${[...(ACCOUNT_EXTRA[x.tool] ?? []), `${ACCOUNT_VAR[x.tool]}=${dir}`].join(" ")} ${x.tool}${x.tool === "codex" ? " login" : ""}`, usageKnown: x.tool !== "gemini" };
        }));
        // The normal login of each installed tool (~/.claude, ~/.codex): the one runs use unless an
        // account above is the default.
        const normal = await Promise.all((["claude", "codex", "gemini"] as const).filter((t) => onPath(t)).map(async (t) => {
          const key = "normal:" + t;
          let hit = acctUsage.get(key);
          if (!hit || Date.now() - hit.at > 60_000) {
            const u = t === "claude" ? await claudeUsage(home) : t === "codex" ? codexUsage(home) : null;
            hit = { at: Date.now(), usage: keepGood(u, hit?.usage) };
            acctUsage.set(key, hit);
          }
          const l = await who(key, t);
          return { tool: t, isDefault: !a.default[t], signedIn: l.signedIn, who: l.who, plan: l.plan, via: l.via, usage: hit.usage, signIn: t === "claude" ? "claude auth login" : t === "codex" ? "codex login" : "gemini", usageKnown: t !== "gemini" };
        }));
        // Antigravity: no accounts, only whether its own login is saved (keychain, existence only).
        if (onPath("agy")) {
          const hit = acctLogin.get("normal:agy");
          const l = hit && Date.now() - hit.at < 60_000 ? hit.login : await agyLogin();
          acctLogin.set("normal:agy", { at: Date.now(), login: l });
          normal.push({ tool: "agy", isDefault: true, signedIn: l.signedIn, usage: null, signIn: "agy", usageKnown: false, noAccounts: true } as any);
        }
        return json({ accounts: rows, normal, windows: process.platform === "win32", ...(added ? { added } : {}) });
      }

      // Settings → General → Storage: what `kaizen prune` would remove from this page's project,
      // one kind at a time. Deletion is decided here, on the current files, not on the page's counts.
      if (path === "/cleanup" && (req.method === "GET" || req.method === "POST")) {
        if (!state) return bad("no project", 404);
        const { listSettings } = await import("./settings.ts");
        const keep = Number(listSettings(repoDir, dirname(state)).rows.find((r) => r.key === "state.keep_runs")?.value) || 20;
        if (req.method === "POST") {
          { const refused = strict(req); if (refused) return refused; }
          let body: any;
          try { body = await req.json(); } catch { return bad("json body expected"); }
          if (body.what === "records") return json({ removed: pruneSessions(state, true).length });
          if (body.what === "runs") return json({ removed: pruneRuns(state, keep, true).length });
          return bad("unknown cleanup");
        }
        const records = { abandoned: 0, unowned: 0, gone: 0 };
        for (const r of pruneSessions(state)) records[r.reason]++;
        const runs = pruneRuns(state, keep);
        return json({ project, keep, records, runs: runs.length, rescued: runs.reduce((n, r) => n + r.rescued, 0) });
      }

      // Settings → Brain: where it is, for the Open button, and whether there is anything in it.
      // Settings → Brain. A sync waits for the network, so it runs in its own process and the board goes on.
      if (path === "/brain" && (req.method === "GET" || req.method === "POST")) {
        const brain = await import("./brain.ts"), brainSync = await import("./brain-sync.ts");
        if (req.method === "POST") {
          const refused = strict(req);
          if (refused) return refused;
          let body: any;
          try { body = await req.json(); } catch { return bad("json body expected"); }
          const to = String(body.to ?? "").trim();
          if (body.op === "connect" || body.op === "disconnect") {
            mkdirSync(BRAIN, { recursive: true, mode: 0o700 });
            brain[body.op as "connect" | "disconnect"](home);
          } else if (body.op === "sync") {
            // From a page only a network address: a path or another git transport is for the user's own terminal.
            if (to && !/^((https:\/\/|ssh:\/\/(\w[\w.-]*@)?)\w[\w.-]*(:\d+)?\/|\w[\w.-]*@\w[\w.-]*:)[\w./~-]+$/.test(to)) return bad("Give the address of a private git repository, like git@github.com:you/brain.git");
            if (!to && !brainSync.remoteUrl()) return bad("Give the address of a private git repository first.");
            const p = Bun.spawn([process.execPath, "run", join(import.meta.dir, "install.ts"), "brain", "sync", ...(to ? [to] : [])], { stdin: "ignore", stdout: "pipe", stderr: "ignore", windowsHide: true });
            const [out, code] = await Promise.all([new Response(p.stdout).text(), p.exited]);
            // A held note also ends in 1, but the rest is in sync: the page shows that from the state.
            if (code && (to ? !brainSync.syncState().ok : !brainSync.syncState().at)) return bad(out.trim().slice(0, 300) || "The sync did not finish.");
          } else if (body.op === "auto") {
            const why = (await import("./brain-update.ts")).setUpdate({ enabled: body.enabled, every: body.every, time: body.time });
            if (why) return bad(why);
          } else return bad("unknown op");
        }
        const url = brainSync.remoteUrl().replace(/\/\/[^/@]*@/, "//");
        return json({
          dir: existsSync(BRAIN) ? BRAIN : "", notes: brain.readNotes().notes.length, claude: agentUsable("claude") && !!onPath("claude"),
          sync: url ? brainSync.syncState() : null, url, auto: (await import("./brain-update.ts")).updateView(), connected: brain.connected(),
          agents: KNOWN_AGENTS.filter((a) => agentUsable(a.cmd)).map((a) => ({ cmd: a.cmd, name: a.name, meets: brain.meets(a, home) })),
        });
      }

      // Settings → Backup. The password leaves this route in two answers only, "begin" and "recovery", and only to a page
      // on this computer.
      if (path === "/backup" && (req.method === "GET" || req.method === "POST")) {
        const bk = await import("./backup.ts");
        if (req.method === "POST") {
          const refused = strict(req);
          if (refused) return refused;
          let body: any;
          try { body = await req.json(); } catch { return bad("json body expected"); }
          if (["begin", "finish", "recovery"].includes(body.op)) {
            if (!onThisComputer(req, srv)) return bad("This works only on the computer that is backed up.", 403);
            const secret = (v: unknown) => new Response(JSON.stringify(v), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
            if (body.op === "recovery") { const f = bk.savedRecovery(); return f ? secret(f) : bad("Backup is not set up."); }
            if (body.op === "begin") { const b = await bk.beginSetup(String(body.to ?? "")); return "error" in b ? bad(b.error) : secret(b); }
            const no = await bk.finishSetup({ to: String(body.to ?? ""), password: String(body.password ?? ""), last5: String(body.last5 ?? "") });
            return no ? bad(no) : json({ ...bk.view(), here: true });
          }
          if (body.op === "look") { const at = await bk.lookAt(String(body.to ?? "")); return "error" in at ? bad(at.error) : json(at); }
          const why = body.op === "to" ? await bk.moveTo(String(body.to ?? ""))
            : body.op === "on" || body.op === "off" ? bk.schedule(body.op === "on")
            : body.op === "time" ? bk.setTime(String(body.time ?? ""))
            : body.op === "every" ? bk.setEvery(body.every)
            : body.op === "now" || body.op === "test" ? bk.startInBackground(body.op)
            : "unknown op";
          if (why) return bad(why);
        }
        return json({ ...bk.view(), here: onThisComputer(req, srv) });
      }

      if (path === "/automations" && (req.method === "GET" || req.method === "POST")) {
        if (!state || state === join(home, ".kaizen")) return json({ error: "Open a project first." }, 404);
        let rules: auto.Rule[];
        try { rules = auto.readRules(state); } catch (e: any) { return bad(e.message, 500); }
        if (req.method === "POST") {
          const refused = strict(req);
          if (refused) return refused;
          let body: any;
          try { body = await req.json(); } catch { return bad("json body expected"); }
          const id = String(body.id ?? "");
          let r: unknown = null;
          if (body.op === "create") r = auto.addRule(state, body);
          else if (body.op === "update") r = auto.updateRule(state, id, body);
          else if (body.op === "pause" || body.op === "resume") r = auto.setEnabled(state, id, body.op === "resume");
          else if (body.op === "delete") r = auto.removeRule(state, id);
          else if (body.op === "run") {
            const rule = rules.find((x) => x.id === id);
            if (!rule) return bad("No such automation.", 404);
            const h = await auto.fire(state, rule, "manual", Date.now(), { pick: () => inCard, live: runLive });
            changed();
            return json({ ok: h?.status === "launched", status: h?.status, why: h?.reason }, 200);
          } else return bad("unknown op");
          if (typeof r === "string") return bad(r);
          changed();
          rules = auto.readRules(state);
        }
        const hist = auto.readHistory(state);
        const now = Date.now();
        return json({
          zone: Intl.DateTimeFormat().resolvedOptions().timeZone, cap: auto.DAILY_CAP, project: label(state),
          agents: KNOWN_AGENTS.filter((a) => agentEnabled(a.cmd)).map((a) => ({ cmd: a.cmd, name: a.name })),
          rules: rules.map((r) => ({ ...r, next: auto.nextRun(r.cron, now), history: hist.filter((h) => h.rule === r.id).sort((a, b) => b.at - a.at).slice(0, 20).map((h) => ({ ...h, ...auto.shown(state, h, now) })) })),
        });
      }

      if (path === "/skills" && (req.method === "GET" || req.method === "POST")) {
        if (req.method === "POST") {
          const refused = strict(req);
          if (refused) return refused;
          let body: any;
          try { body = await req.json(); } catch { return bad("json body expected"); }
          // Turning an off-by-default skill on needs the one-time token the page got with its last
          // GET: the warning is a step a person takes, not a flag a caller can send.
          const tokenOk = !!skillToken && body?.token === skillToken;
          skillToken = "";
          // The desktop app's one-time setup: kaizen in ~/kaizen for the agents (see setupAgents).
          if (body?.setup === true) {
            if (!DESKTOP_BUNDLED) return bad("only the desktop app's board sets up kaizen this way; run bunx kaizen-agent@latest", 409);
            if (!agentSetupNeeded(DESKTOP_BUNDLED, kaizenDir()) && !agentSetupRun) return json({ ok: true });
            const r = await setupOnce();
            if ("error" in r) return bad(r.error, 500);
            changed();
            return json({ ok: true, note: r.note });
          }
          // Repair, Install or a switch turned on in the desktop app before its setup: set up first, so the links go to
          // ~/kaizen and not into the app's own copy, which moves (the AppImage's /tmp folder changes every version).
          if ((body?.repair === true || body?.on === true) && agentSetupNeeded(DESKTOP_BUNDLED, kaizenDir())) {
            const r = await setupOnce();
            if ("error" in r) return bad(r.error, 500);
          }
          const why = body?.repair === true
            ? repairSkill(repoDir, home, String(body?.id ?? ""), body?.replace === true && tokenOk)
            : setSkill(repoDir, home, String(body?.id ?? ""), body?.on === true, body?.confirm === true && tokenOk);
          // A fresh token with the error: "replace required" is answered by a confirmed retry.
          if (why) { skillToken = crypto.randomUUID(); return json({ error: why, token: skillToken }, 400); }
        }
        const off = [...skillsOff(home), ...skillsHeld(repoDir, home)];
        skillToken = crypto.randomUUID();
        // The desktop-control skill shows what this machine lacks, from the helper's own check.
        const check = bundledSkills(repoDir).some((s) => s.id === "kaizen-computer") ? (await import("./computer.ts")).computerCheck() : null;
        const shipped = bundledSkills(repoDir).map((s) => s.id);
        return json({ token: skillToken, setup: agentSetupNeeded(DESKTOP_BUNDLED, kaizenDir()), bun: bunMissing(), outside: outsideSkills(home, shipped), plugins: claudeSkills(home), skills: [...bundledSkills(repoDir).map((s) => ({ ...s, off: off.includes(s.id), agents: skillStatus(s, home), needs: [...s.needs.map((n) => ({ name: n, found: !!onPath(n) })), ...(s.id === "kaizen-computer" && check ? check.needs : [])], ...(s.id === "kaizen-computer" && check ? { note: check.note } : {}) })), rea.reaRow(home)] });
      }

      // The skill store. Search: skills.sh (with each result's audits) or Anthropic's official plugin marketplace.
      // Install is two steps: POST /skills/inspect looks first (the audits; a temp copy scanned by Cisco's skill-scanner;
      // for a plugin, what it brings) and hands back a one-time token bound to that kind, source and name, plus whether it
      // is "careful"; the install routes take only that token, and `risky: true` when it was careful, which the page
      // sends only after its second, ticked confirm. Remove takes the page's one-time token and only touches what kaizen
      // recorded installing.
      if (path === "/skills/search" && req.method === "GET") {
        const q = url.searchParams.get("q") ?? "";
        return json(url.searchParams.get("source") === "plugins" ? await plugins.searchPlugins(q, home) : await store.search(q, home));
      }
      if (path === "/skills/inspect" && req.method === "POST") {
        const refused = strict(req);
        if (refused) return refused;
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        const kind = body?.kind === "plugin" ? "plugin" : "skill", name = String(body?.name ?? ""), source = String(body?.source ?? "");
        let out: any;
        if (kind === "plugin") {
          if (!Bun.which("claude")) return bad("Claude Code is not installed on this computer");
          const r = await plugins.inspectPlugin(name);
          if ("error" in r) return bad(r.error);
          out = { ...r, careful: true }; // a plugin always asks twice: no audit, and hooks or MCP servers run code
        } else {
          if (!store.SOURCE.test(source) || !store.NAME.test(name)) return bad("not a skills.sh skill name");
          const node = rea.nodeState();
          if (node?.state === "missing") return json({ ok: false, error: "Node.js is needed to install skills", node }, 400);
          const audit = (await store.audits(source, [name]))[name]!;
          const scan = await store.inspectSkill(source, name);
          out = { audit, clean: store.isClean(audit), scan, careful: !store.isClean(audit) || scan.careful };
        }
        const token = inspected.issue({ kind, source, name, careful: out.careful });
        return json({ ...out, kind, name, source, token });
      }
      if ((path === "/skills/install" || path === "/skills/plugin-install") && req.method === "POST") {
        const refused = strict(req);
        if (refused) return refused;
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        const kind = path === "/skills/install" ? "skill" : "plugin", name = String(body?.name ?? ""), source = String(body?.source ?? "");
        const why = inspected.take(body?.token, { kind, source, name, risky: body?.risky === true });
        if (why) return bad(why);
        const r = kind === "skill" ? await store.install(home, source, name) : await plugins.installPlugin(home, name, await plugins.market());
        return r.ok ? json(r) : bad(r.why);
      }
      if ((path === "/skills/remove" || path === "/skills/plugin-remove") && req.method === "POST") {
        const refused = strict(req);
        if (refused) return refused;
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        const tokenOk = !!skillToken && body?.token === skillToken;
        skillToken = "";
        if (!tokenOk) return bad("confirm required");
        const name = String(body?.name ?? "");
        let r: { ok: boolean; why?: string };
        try {
          r = path === "/skills/plugin-remove"
            ? await plugins.uninstallPlugin(home, name, String(body?.marketplace ?? ""))
            : store.recorded(store.storeRecord(home), name) ? await store.remove(home, name) : removeOutside(home, name, bundledSkills(repoDir).map((s) => s.id));
        } catch (e: any) { r = { ok: false, why: String(e?.message ?? e).slice(0, 300) }; }
        return r.ok ? json(r) : bad(r.why!);
      }

      // REA's switch. `plan` runs REA's dry run and hands back a token; `apply` sets up exactly
      // that plan and only with that token; `off` runs REA's uninstall. Kaizen writes no agent config.
      if (path === "/rea" && req.method === "POST") {
        const refused = strict(req);
        if (refused) return refused;
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        if (body?.step === "plan") {
          reaPending = null;
          const version = await rea.reaLatest();
          if (!version) return bad("can't reach npm to find REA's version");
          const want = body?.update === true ? rea.reaSaved(home)?.clients ?? rea.reaRegistered(home).map((r) => r.client) : rea.reaClients(home).map((c) => c.client);
          const p = await rea.reaPlan(home, version, want);
          if (!p.ok) return bad(p.why);
          reaPending = { token: crypto.randomUUID(), version: p.version, clients: p.clients };
          return json({ token: reaPending.token, version: p.version, clients: p.clients, files: p.files });
        }
        if (body?.step === "apply") {
          const plan = reaPending;
          reaPending = null;
          if (!plan || body?.confirm !== true || body?.token !== plan.token) return bad("confirm required");
          const r = await rea.reaApply(home, plan.version, plan.clients);
          rea.forgetDoctor(); rea.forgetLatest();
          return r.ok ? json({ ok: true, version: r.version }) : bad(r.why);
        }
        if (body?.step === "off") {
          reaPending = null;
          const r = await rea.reaRemove(home);
          rea.forgetDoctor(); rea.forgetLatest();
          return r.ok ? json(r) : bad(r.why);
        }
        // Node.js for REA: runs only the command nodeFix builds here, after the page's confirm
        // and with the one-time token the Skills page got; never a command from the request.
        if (body?.step === "node") {
          const tokenOk = !!skillToken && body?.token === skillToken;
          skillToken = "";
          if (body?.confirm !== true || !tokenOk) return bad("confirm required");
          const r = await rea.installNode();
          return r.ok ? json({ ok: true }) : bad(r.why);
        }
        return bad("step: plan, apply, off or node");
      }

      // Per user, so no scope. A saved environment value is never in either answer.
      if (path === "/agent-prefs" && (req.method === "GET" || req.method === "POST")) {
        if (req.method === "POST") {
          const refused = strict(req);
          if (refused) return refused;
          let body: any;
          try { body = await req.json(); } catch { return bad("json body expected"); }
          const r = savePrefs(body ?? {}, KNOWN_AGENTS.map((a) => a.cmd));
          if ("error" in r) return bad(r.error);
          // The default may not name an agent turned off; the global one moves to Auto.
          if (body.enabled === false) {
            const { listSettings, setSetting } = await import("./settings.ts");
            if (listSettings(repoDir, null).rows.find((x) => x.key === "agent.default")?.value === String(body.agent)) setSetting(repoDir, "agent.default", "auto", null);
          }
          changed();
        }
        const prefs = readPrefs();
        return json({
          permissions: prefs.permissions, envWorks: process.platform !== "win32",
          agents: KNOWN_AGENTS.map((a) => ({ cmd: a.cmd, name: a.name, installed: !!onPath(commandOf(a.cmd, prefs)), bypass: !!YOLO_FLAGS[a.cmd], ...publicPref(a.cmd, prefs), preview: launchPreview(repoDir, a.cmd, prefs) })),
        });
      }

      // The models one agent tool offers, read from the tool itself (cli/models.ts). Only a KNOWN_AGENTS command is taken.
      if (req.method === "GET" && path === "/models") {
        const cmd = url.searchParams.get("agent") ?? "";
        if (!KNOWN_AGENTS.some((a) => a.cmd === cmd)) return bad("unknown agent", 404);
        return json({ models: await (await import("./models.ts")).modelsOf(cmd) });
      }

      if (req.method === "GET" && path === "/agents") {
        if (url.searchParams.get("home") === "1") return json(agentChoices(HOME_WS));
        const dir = qdir();
        if (!dir || !states(true).includes(dir)) return bad("unknown state dir", 404);
        return json(agentChoices(projectOf(dir)));
      }

      if (req.method === "GET" && path === "/settings") {
        const { listSettings } = await import("./settings.ts");
        const scope = settingsScope(url.searchParams.get("scope"));
        if (scope === false) return bad("unknown project", 404);
        const cfg = listSettings(repoDir, scope);
        Object.assign(cfg, {
          scope: scope ? join(scope, ".kaizen") : "all",
          projects: states(true).filter((d) => d !== join(home, ".kaizen")).map((d) => ({ dir: d, label: label(d) })),
        });
        Object.assign(cfg, { windows: process.platform === "win32" });
        // A worker model row per installed tool that takes a model flag; the others have nothing to set.
        const prefs = readPrefs();
        cfg.rows = cfg.rows.filter((r) => { const t = /^orchestration\.worker_model\.(\w+)$/.exec(r.key)?.[1]; return !t || !!onPath(commandOf(t, prefs)); });
        Object.assign(cfg, { phoneUrls: [...webHosts()].filter((h) => /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.ts\.net$/.test(h)).map((h) => `https://${h}`) });
        // Connected, the model is chosen from what the plan offers rather than typed.
        const m = cfg.rows.find((r) => r.key === "sources.model");
        if (m && chatgpt.status().connected) {
          try {
            const slugs = (await chatgpt.models()).map((x) => x.slug);
            Object.assign(m, { text: false, values: ["", ...slugs, ...(m.value && !slugs.includes(m.value) ? [m.value] : [])] });
          } catch { /* stays a text field */ }
        }
        return json(cfg);
      }

      // Sign in with ChatGPT comes back here, in the browser tab the Icebox opened.
      if (req.method === "GET" && path === "/callback") {
        const why = await chatgpt.callback(url.searchParams);
        if (!why) {
          const { setSetting } = await import("./settings.ts");
          setSetting(repoDir, "sources.agent", "chatgpt");
          changed();
        }
        const msg = why ? `Could not connect ChatGPT: ${why}` : `ChatGPT connected${chatgpt.status().email ? ` as ${chatgpt.status().email}` : ""}. Gather now reads social sources with your plan. You can close this tab.`;
        return new Response(`<!doctype html><meta charset="utf-8"><title>kaizen</title><body style="font:15px system-ui;padding:40px;max-width:560px;margin:auto">${msg.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)}</body>`, { headers: { "content-type": "text/html; charset=utf-8" } });
      }

      // Sign in with Google comes back here, for writing a done request into its sheet.
      if (req.method === "GET" && path === "/google-callback") {
        const why = await google.callback(url.searchParams);
        if (!why) changed();
        const msg = why ? `Could not connect Google: ${why}` : "Google connected. Done requests are written back to sheets that have Write back on. You can close this tab.";
        return new Response(`<!doctype html><meta charset="utf-8"><title>kaizen</title><body style="font:15px system-ui;padding:40px;max-width:560px;margin:auto">${msg.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)}</body>`, { headers: { "content-type": "text/html; charset=utf-8" } });
      }

      // What this board runs and what npm has: the page shows an Update button on a newer one.
      // What's New under Settings → General → About: the installed version's highlights and fixes, and whether this machine has seen them
      // (cli/whats-new.ts). A brand-new install (no project yet) gets none: it has the welcome. POST records it as seen.
      if (path === "/whats-new" && (req.method === "GET" || req.method === "POST")) {
        const fresh = states(true).filter((d) => d !== join(home, ".kaizen")).length === 0;
        if (req.method === "POST") {
          const refused = strict(req);
          if (refused) return refused;
          const w = whatsNew(home, VERSION, fresh);
          if (w.entry) markSeen(home, w.entry.version);
        }
        // An update waiting: the newest release's own notes too, so the card can show what installing it brings.
        const v = await npmLatest(false).catch(() => null);
        const next = v && newer(v, VERSION) ? await upcoming(v) : null;
        return json({ ...whatsNew(home, VERSION, fresh), next });
      }

      if (req.method === "GET" && path === "/version") {
        const v = await npmLatest(url.searchParams.has("fresh"));
        // The desktop app's own copy is read-only and updates with the app, so no
        // Update button there (DESKTOP_BUNDLED, above).
        const update = !!v && newer(v, VERSION) && !DESKTOP_BUNDLED;
        // The desktop app's board, seen from another computer: the app has downloaded an update it can install by
        // itself (cli/desktop-update.ts), so the page offers Update, which asks the app over POST /desktop-update.
        const ds = DESKTOP_BUNDLED ? desktopStatus(home) : null;
        const remote = installable(ds);
        const notes = update || remote ? await releaseNotes(VERSION, url.searchParams.has("fresh")) : [];
        // behind: npm has a newer one but this board cannot update itself (the desktop app's copy), so a phone or browser can say so instead of "up to date".
        return json({
          version: VERSION, latest: remote ? ds.downloaded : v, update: update || remote, ...(remote ? { desktop: true } : {}),
          behind: !remote && DESKTOP_BUNDLED && !!v && newer(v, VERSION), notes, failed: upgradeFailed ?? ds?.error ?? null,
        });
      }

      // `kaizen upgrade`, run here with no window, then a new board on this port: it
      // finds this one serving the old version and stops it (the stale-board path in
      // web()), and open pages reload on its new boot id. A failed upgrade leaves
      // this board running and says why.
      // Update the desktop app this board runs in, from a page on any computer (a Steam Deck's app from a Mac over
      // Tailscale): the app installs the update it downloaded and restarts on the same port (desktop/src/remote-update.ts).
      if (req.method === "POST" && path === "/desktop-update") {
        { const refused = strict(req); if (refused) return refused; }
        if (!DESKTOP_BUNDLED) return bad("this board is not the desktop app's; use Update kaizen", 409);
        const r = requestInstall(home);
        return "error" in r ? bad(r.error, r.status) : json(r);
      }

      if (req.method === "POST" && path === "/upgrade") {
        { const refused = strict(req); if (refused) return refused; }
        const r = await runUpgrade();
        return "error" in r ? bad(r.error, r.status) : json(r);
      }

      // The user's Firecrawl key for `kaizen search` / `kaizen scrape` (cli/research.ts).
      // Per user, so no scope; the key goes in and never comes back out, only its last four.
      if (path === "/research-key" && (req.method === "GET" || req.method === "POST")) {
        const research = await import("./research.ts");
        if (req.method === "POST") {
          const refused = strict(req);
          if (refused) return refused;
          let body: any;
          try { body = await req.json(); } catch { return bad("json body expected"); }
          if (body?.op === "save") {
            const r = research.setKey(typeof body.key === "string" ? body.key : "");
            if ("error" in r) return bad(r.error);
          } else if (body?.op === "remove") research.removeKey();
          else if (body?.op === "test") {
            const r = await research.testKey(typeof body.key === "string" ? body.key.trim() : undefined);
            if ("error" in r) return json({ ...research.keyStatus(), error: r.error });
            return json({ ...research.keyStatus(), tested: true });
          } else return bad("unknown op");
        }
        return json(research.keyStatus());
      }

      if (req.method === "GET" && path === "/google") return json(google.status());

      // The Google client the user created, and connecting or disconnecting Google.
      if (req.method === "POST" && path === "/google") {
        { const refused = strict(req); if (refused) return refused; }
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        if (body.op === "client") {
          if (typeof body.id !== "string" || typeof body.secret !== "string" || !body.id.trim() || !body.secret.trim()) return bad("client id and secret expected");
          google.setClient(body.id, body.secret); changed(); return json({ ok: true });
        }
        if (body.op === "connect") { try { return json({ ok: true, url: await google.authorizeUrl(Number(url.port)) }); } catch (e) { return bad((e as Error).message); } }
        if (body.op === "disconnect") { google.signOut(); changed(); return json({ ok: true }); }
        return bad("unknown op");
      }

      // Connect or disconnect the ChatGPT plan. The page opens the URL it is handed.
      if (req.method === "POST" && path === "/chatgpt") {
        { const refused = strict(req); if (refused) return refused; }
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        const { setSetting } = await import("./settings.ts");
        if (body.op === "connect") return json({ ok: true, url: await chatgpt.authorizeUrl(Number(url.port)) });
        if (body.op === "disconnect") { chatgpt.signOut(); setSetting(repoDir, "sources.agent", "agent"); changed(); return json({ ok: true }); }
        if (body.op === "skip") { setSetting(repoDir, "sources.agent", "agent"); changed(); return json({ ok: true }); }
        return bad("unknown op");
      }

      if (req.method === "POST" && path === "/settings") {
        { const refused = strict(req); if (refused) return refused; }
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        const { setSetting, resetSetting } = await import("./settings.ts");
        if (body.key === "agent.default" && body.value !== "auto" && !agentEnabled(String(body.value))) return bad("That agent is turned off");
        const scope = settingsScope(body.scope == null ? null : String(body.scope));
        if (body.reset && typeof scope !== "string") return bad("only a project's own value can be reset");
        if (scope === false) return bad("unknown project", 404);
        const r = body.reset
          ? resetSetting(repoDir, String(body.key ?? ""), scope as string)
          : setSetting(repoDir, String(body.key ?? ""), String(body.value ?? ""), scope);
        return "error" in r ? bad(r.error) : json(r);
      }

      // A page cannot learn a real path from a file input, so the board, which runs
      // on the user's machine, opens the system's own folder dialog and answers it.
      if (req.method === "POST" && path === "/pick-folder") {
        { const refused = strict(req); if (refused) return refused; }
        if (picking) return bad("a folder dialog is already open", 409);
        const cmd = folderDialog();
        if (!cmd) return bad("No folder dialog found: install zenity or kdialog, or type the path");
        picking = true;
        try {
          const p = Bun.spawn(cmd, { stdin: "ignore", stdout: "pipe", stderr: "pipe", windowsHide: true });
          const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
          // osascript ends a folder with "/"; a bare root (/, C:\) keeps its own.
          const picked = /^([A-Za-z]:)?[\\/]$/.test(out.trim()) ? out.trim() : out.trim().replace(/[\\/]+$/, "");
          if (code === 0 && picked) return json({ path: picked });
          // Cancel: exit 1 with nothing said (zenity, kdialog), -128 (osascript), or exit 0 with no path (PowerShell).
          if (code === 0 || !err.trim() || err.includes("-128")) return json({ cancelled: true });
          return bad(err.trim().split("\n")[0]);
        } catch (e) {
          return bad(e instanceof Error ? e.message : String(e));
        } finally { picking = false; }
      }

      // Attachments only, never a run's own files: the path must sit under an
      // attachments/ directory of a known state dir, with no way back up.
      if (req.method === "GET" && path === "/file") {
        const dir = qdir() ?? state;
        const p = url.searchParams.get("p") ?? "";
        if (!dir || !states(true).includes(dir)) return bad("unknown state dir", 404);
        if (!attachmentPath(p)) return bad("bad path");
        const f = join(dir, p);
        if (!existsSync(f)) return bad("no such file", 404);
        // no-cache: a revise retakes a screenshot under the same name, and the browser must ask again.
        // sandbox + nosniff: an attached .html/.svg opened directly must run nothing on the board origin.
        return new Response(Bun.file(f), { headers: { "cache-control": "private, no-cache", "content-security-policy": "sandbox", "x-content-type-options": "nosniff" } });
      }

      // A picture of an approved concept (design/concept/<name>/screens), and nothing else of that folder.
      if (req.method === "GET" && path === "/concept-shot") {
        const dir = qdir() ?? state;
        if (!dir || !states(true).includes(dir) || dir === join(home, ".kaizen")) return bad("unknown state dir", 404);
        const f = conceptShot(dir, url.searchParams.get("name") ?? "", url.searchParams.get("p") ?? "");
        return f ? new Response(Bun.file(f), { headers: { "cache-control": "private, no-cache", "content-security-policy": "sandbox", "x-content-type-options": "nosniff" } }) : bad("no such picture", 404);
      }

      // An icebox image, sent on to a link read fresh from its source: the one kept
      // since the gather may have expired. Only an https link the item holds is followed.
      if (req.method === "GET" && path === "/ice-image") {
        const dir = qdir() ?? "";
        if (!states(true).includes(dir)) return bad("unknown state dir", 404);
        const u = (await freshImages(dir, url.searchParams.get("id") ?? ""))[Number(url.searchParams.get("i"))];
        if (!u || !/^https:\/\//.test(u)) return bad("no such image", 404);
        return new Response(null, { status: 302, headers: { location: u, "cache-control": "no-store", "referrer-policy": "no-referrer" } });
      }

      if (DEV && path === "/__dev/stream" && req.method === "GET") {
        let c: ReadableStreamDefaultController;
        return new Response(new ReadableStream({ start(x) { c = x; devClients.add(x); x.enqueue(`data: ${devBuild}\n\n`); }, cancel() { devClients.delete(c); } }),
          { headers: { "content-type": "text/event-stream", "cache-control": "no-store", "connection": "keep-alive" } });
      }
      if (DEV && path === "/__dev/reload" && req.method === "POST" && local(req)) {
        devBuild = `${Date.now()}`;
        for (const c of devClients) { try { c.enqueue(`data: ${devBuild}\n\n`); } catch { devClients.delete(c); } }
        return json({ ok: true, clients: devClients.size });
      }

      if (req.method === "GET" && path === "/events") {
        let ctrl: ReadableStreamDefaultController;
        const stream = new ReadableStream({
          // The boot id lets the page tell a server restart from a dropped
          // connection; only the former means new code. The ping keeps Bun's
          // idle timeout from closing the stream every ten seconds.
          start(c) { ctrl = c; clients.add(c); c.enqueue(`data: hello ${BOOT}\n\n`); },
          cancel() { clients.delete(ctrl); },
        });
        return new Response(stream, {
          headers: { "content-type": "text/event-stream", "cache-control": "no-store", "connection": "keep-alive" },
        });
      }

      if (path === "/chat/model") {
        const base = join(home, ".kaizen");
        if (!sameOrigin(req)) return bad("cross-origin request refused", 403);
        if (req.method === "GET") {
          const dir = qdir();
          const model = chatModels(base, url.searchParams.get("id"), dir && states(true).includes(dir) ? dir : null, detectDefaultAgent(repoDir).cmd);
          return model ? json(model) : bad("no such chat", 404);
        }
        if (req.method !== "POST") return bad("method not allowed", 405);
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        if (!okChatId(body?.id) || typeof body.model !== "string") return bad("chat and model expected");
        const why = setChatModel(base, body.id, body.model);
        return why ? bad(why, why === "no such chat" ? 404 : 409) : json({ model: body.model });
      }

      // Home's chat: chats live in ~/.kaizen/chats, each in a project of the board or in none.
      // A send answers with the turn as NDJSON.
      if (path === "/chats" || path === "/chat" || path === "/chat/stop" || path === "/chat/delete" || path === "/chat/undo" || path === "/chat/queue") {
        const base = join(home, ".kaizen");
        if (req.method === "GET" && path === "/chats") return json({ chats: listChats(base) });
        if (req.method === "GET" && path === "/chat") {
          const c = readChat(base, url.searchParams.get("id") ?? "");
          return c ? json({ ...c, busy: chatBusy(base, c.id) }) : bad("no such chat", 404);
        }
        if (req.method !== "POST") return bad("method not allowed", 405);
        // sameOrigin, not local(): a multipart form is a simple request any page can send, and a chat starts an agent.
        if (!sameOrigin(req)) return bad("cross-origin write refused", 403);
        let body: any;
        let uploads: ChatUpload[] = [];
        if (path === "/chat" && req.headers.get("content-type")?.startsWith("multipart/form-data")) {
          if (Number(req.headers.get("content-length")) > 320 * 1024 * 1024) return bad("attachments too large", 413);
          let form: FormData;
          try { form = await req.formData(); } catch { return bad("form data expected"); }   // the per-file and total caps below also cover a chunked body
          const files = form.getAll("files");
          if (files.length > 20 || files.some((f) => !(f instanceof File) || f.size > 100 * 1024 * 1024) || files.reduce((n, f) => n + (f instanceof File ? f.size : 0), 0) > 300 * 1024 * 1024) return bad("up to 20 files, 100 MB each and 300 MB total", 413);
          body = { id: form.get("id"), text: form.get("text") ?? "", project: form.get("project"), simple: form.get("simple") === "1", queue: form.get("queue") === "1", model: form.get("model"), modelAgent: form.get("modelAgent") };
          uploads = await Promise.all(files.map(async (f) => ({ name: (f as File).name, bytes: new Uint8Array(await (f as File).arrayBuffer()) })));
        } else try { body = await req.json(); } catch { return bad("json body expected"); }
        const id = body.id == null || body.id === "" ? null : body.id;
        if (id !== null && !okChatId(id)) return bad("bad chat id");
        if (path === "/chat/stop") return stopChat(base, id ?? "") ? json({ ok: true }) : bad("not working", 409);
        if (path === "/chat/delete") { const why = deleteChat(base, id ?? ""); return why ? bad(why, 409) : json({ ok: true }); }
        if (path === "/chat/undo") {
          const why = undoReply(base, id ?? "", String(body.undo ?? ""), [...states(true).filter((d) => d !== base).map((d) => dirname(d)), join(base, "chats", "scratch")]);
          changed();
          return why ? bad(why, 409) : json({ ok: true });
        }
        // A waiting message taken back, or the held ones sent after all.
        const queued = path === "/chat/queue";
        if (queued && id === null) return bad("no such chat", 404);
        if (queued && body.op === "remove") { const q = dropQueued(base, id!, String(body.item ?? "")); return q ? json(q) : bad("That message was already sent", 409); }
        if (queued && body.op !== "send") return bad("unknown op");
        const text = String(body.text ?? "").trim(), simple = body.simple === true;
        if (!queued && !text && !uploads.length) return bad("empty message");
        if (text.length > 20000) return bad("message too long");
        // Only for a page that says it can show a waiting message; any other gets "still working", as before.
        if (!queued && body.queue === true && id !== null && chatBusy(base, id)) { const q = queueChat(base, id, text, uploads, simple); return "error" in q ? bad(q.error, 409) : json(q); }
        const board = {
          projects: states(true).filter((d) => d !== base).map((d) => ({ dir: d, label: basename(dirname(d)) })),
          create: async (name: string) => {
            const r = await makeProject(name);
            return "error" in r ? { error: r.error } : { dir: (r as { dir: string }).dir };
          },
          agents: KNOWN_AGENTS.filter((a) => agentUsable(a.cmd)).map((a) => a.cmd),
          defaultAgent: detectDefaultAgent(repoDir).cmd,
          // A draft task: saved on the Tasks list, no agent started (the task page starts it).
          task: (d: string, goal: string, suggest?: Begin) => {
            try { const t = tasks.createTask(d, { goal, project: dirname(d), suggest }, `chat:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`); changed(); return { ok: true as const, id: t.id }; }
            catch (e) { return { error: (e as Error).message }; }
          },
          taskAdd: (d: string, taskId: string, text: string) => {
            try {
              const found = tasks.resolveTask(d, taskId);
              if (!found || !states(true).includes(found.state)) return { error: "unknown task" };
              taskService.taskAction(found.state, { op: "message", id: found.task.id, text, revision: found.task.revision, operationId: `chat:${Date.now()}:${Math.random().toString(36).slice(2, 8)}` }, taskHooks);
              changed(); return { ok: true as const };
            } catch (e) { return { error: (e as Error).message }; }
          },
          // As POST /run starts a task, without one on the inbox.
          run: async (d: string, runner: "lite" | "full", agent: string, text: string) => {
            const r = launchRun(parseItem(`${runner} ${text}`), d, undefined, { agent, ...inCard });
            changed();
            return r.ok ? { agent: r.agent.cmd } : { error: r.why };
          },
        };
        let ctl!: ReadableStreamDefaultController;
        const stream = new ReadableStream({ start: (c) => { ctl = c; } });
        const enc = new TextEncoder();
        const emitChat = (e: ChatEvent) => {
          try { ctl.enqueue(enc.encode(JSON.stringify(e) + "\n")); if (e.t === "done") ctl.close(); } catch {}
          // A turn often starts a run or edits the board's files.
          if (e.t === "done" || e.t === "next") changed();
        };
        if (queued) {
          const q = sendQueued(base, id!, board, emitChat);
          if (q) return "error" in q ? bad(q.error, 409) : json(q);
          return new Response(stream, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" } });
        }
        const initialModel = !id && typeof body.model === "string" && body.model
          ? { agent: String(body.modelAgent ?? ""), model: body.model }
          : undefined;
        const why = runChat(base, id, text, typeof body.project === "string" ? body.project : null, board, emitChat, uploads, simple, [], initialModel);
        if (why) return bad(why, why === "no such chat" ? 404 : 409);
        return new Response(stream, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" } });
      }

      if (req.method === "POST") {
        // strict, not local(): this block starts agents (/run yolo, /fix, /shell-like ops), so a
        // page on another local port or a text/plain no-cors POST must not reach it.
        const refused = strict(req);
        if (refused) return refused;
        let body: any;
        try { body = await req.json(); } catch { return bad("json body expected"); }
        for (const k of ["dir", "to"]) if (typeof body?.[k] === "string" && body[k]) body[k] = canonState(body[k]);

        // The Video page: a place by index, a video folder by name, both checked in video.ts.
        if (path.startsWith("/video/")) {
          const all = await videoPlaces();
          if (path === "/video/cancel") return video.cancelJob(Number(body.id)) ? json({ ok: true }) : bad("no such job", 404);
          // New video and Ask Claude: kaizen-video in a board terminal, in the place's folder.
          if (path === "/video/new" || path === "/video/ask") {
            const place = all[Number(body.p)];
            if (!place || !Number.isInteger(Number(body.p))) return bad("unknown place", 404);
            if (path === "/video/ask" && !video.okName(body.name)) return bad("unknown video", 404);
            const r = path === "/video/new" ? video.requestFor(place.dir, body) : video.askFor(place.dir, body.name, body.text);
            if ("error" in r) return bad(r.error);
            const name = "name" in r ? r.name : body.name as string;
            const launched = launchRun({ severity: null, where: null, text: r.text, raw: r.text }, place.dir, undefined,
              { skill: "kaizen-video", cwd: place.dir, card: true, onChange: changed });
            if (!launched.ok) return json({ ok: false, why: launched.why, manual: launched.manual }, 500);
            if (launched.pty) video.noteAgent(launched.pty, place.dir, name);
            changed();
            return json({ ok: true, name, pty: launched.pty ?? null, agent: launched.agent.name });
          }
          const place = all[Number(body.p)];
          if (!place || !Number.isInteger(Number(body.p)) || !video.okName(body.name)) return bad("unknown video", 404);
          if (path === "/video/save") {
            const err = video.saveFilm(place.dir, body.name, body.edits ?? [], body.platforms);
            if (err) return bad(err);
            const job = body.build === false ? null : video.startJob(place.dir, body.name, "build");
            changed();
            return json({ ok: true, job: typeof job === "string" ? null : { ...job, place: Number(body.p) }, note: typeof job === "string" ? job : null });
          }
          // Versions: revise, keep, revert, restore, delete (a version or one history revision), new.
          if (path === "/video/version") {
            const r = video.versionAction(place.dir, body.name, body);
            if ("error" in r) return bad(r.error);
            changed();
            const job = r.job;
            return json({ ok: true, job: job && typeof job !== "string" ? { ...job, place: Number(body.p) } : null, note: typeof job === "string" ? job : null });
          }
          // Delete a rendered version (deleteOutput checks it is one of this video's finished files).
          if (path === "/video/delete") {
            const err = video.deleteOutput(place.dir, body.name, body.file);
            if (err) return bad(err);
            changed();
            return json({ ok: true });
          }
          // A finished file to a device the last search found, or a chat Hermes listed.
          if (path === "/video/send") {
            const file = video.outputFile(place.dir, body.name, body.file);
            if (!file) return bad("not one of this video's finished files", 404);
            let err: string | null;
            if (body.via === "localsend") {
              const dev = devices.list.find((d) => d.fingerprint === body.to);
              if (!dev) return bad("that device is not in the last search; search again", 404);
              err = video.startSend(place.dir, body.name, { via: "localsend", to: dev.alias, file: body.file }, (step) => localsend.sendFile(dev, file, step));
            } else if (body.via === "whatsapp") {
              const chat = chats.find((c) => c.id === body.to);
              if (!chat) return bad("that chat is not in Hermes' list", 404);
              const text = typeof body.text === "string" ? body.text : "";
              const m = hermes.message(text, file);
              if (typeof m !== "string") return bad(m.error);
              err = video.startSend(place.dir, body.name, { via: "whatsapp", to: chat.name, file: body.file }, () => hermes.sendMedia(chat.id, text, file));
            } else return bad("send by localsend or whatsapp");
            if (err) return bad(err, 409);
            changed();
            return json({ ok: true });
          }
          if (path === "/video/job") {
            if (!["build", "preview", "render"].includes(body.kind)) return bad("unknown job");
            const formats = Array.isArray(body.formats) ? body.formats : video.formatsFor(Array.isArray(body.platforms) ? body.platforms : []);
            const job = video.startJob(place.dir, body.name, body.kind, formats);
            if (typeof job === "string") return bad(job, 409);
            changed();
            return json({ ok: true, job: { ...job, place: Number(body.p) } });
          }
          return bad("not found", 404);
        }

        // The same search as the TUI's "find more": every .kaizen under $HOME, the
        // drives, and where the board was started, added to the registry.
        // ponytail: synchronous walk, the board stalls for its length; move to a worker if a big disk makes that seconds.
        if (path === "/find") {
          const before = knownProjects().length;
          const roots = searchRoots([dirname(state ?? process.cwd()), process.cwd()]);
          for (const d of new Set(roots.flatMap((r) => findProjects(r)))) remember(d);
          changed();
          return json({ ok: true, added: knownProjects().length - before });
        }

        // No project here means the global inbox, which is where the TUI puts tasks too.
        let dir: string = path === "/task" && body.op === "create" && body.dir === null ? join(home, ".kaizen") : body.dir ?? state ?? join(home, ".kaizen");
        // Choosing a folder from the projects folder is what sets it up: an empty
        // .kaizen, which the first run fills in. Only folders the board offered.
        if (path === "/cd" && dir === join(dirname(dir), ".kaizen") && (await fresh()).includes(dirname(dir))) {
          mkdirSync(dir, { recursive: true });
          remember(dirname(dir));
          dir = canonState(dir);
        }
        if (!dir || !(path === "/vault" ? vaultDirs() : states(true)).includes(dir)) return bad("unknown state dir", 404);

        if (path === "/task") {
          try {
            if (body.op === "project") {
              const found = tasks.resolveTask(dir, String(body.id ?? ""));
              if (!found || !states(true).includes(found.state)) return bad("unknown task", 404);
              if (found.task.revision !== Number(body.revision)) return bad("This task changed. Refresh before choosing a project.", 409);
              let destination = typeof body.projectDir === "string" ? canonState(body.projectDir) : "";
              if (body.name) { const made = await makeProject(String(body.name)); if ("error" in made) return bad(made.error, made.status ?? 400); if (!("dir" in made)) return bad("project not created"); destination = join(made.dir, ".kaizen"); }
              if (!destination || !states(true).includes(destination) || destination === join(home, ".kaizen")) return bad("Choose a named project", 400);
              const task = tasks.transferDraft(found.state, found.task.id, destination, dirname(destination));
              const result = taskService.taskAction(destination, { op: "start", id: task.id, revision: task.revision, operationId: String(body.operationId) + ":start" }, taskHooks);
              changed(); return json({ ok: true, task: taskService.taskView(result.state, result.task, taskHooks) });
            }
            // Another project for a task nobody started: its line in the inbox goes along, and nothing starts.
            if (body.op === "move") {
              const found = tasks.resolveTask(dir, String(body.id ?? ""));
              if (!found || !states(true).includes(found.state)) return bad("unknown task", 404);
              if (found.task.revision !== Number(body.revision)) return bad("This task changed. Refresh and try again.", 409);
              const to = typeof body.projectDir === "string" ? canonState(body.projectDir) : "";
              if (!to || !states(true).includes(to) || to === join(home, ".kaizen")) return bad("Choose a named project", 400);
              if (to === found.state) return bad("It is already in that project.", 409);
              const task = taskService.moveDraft(found.state, found.task, to);
              changed(); return json({ ok: true, task: taskService.taskView(to, task, taskHooks) });
            }
            if (!["create", "adopt"].includes(body.op)) {
              const found = tasks.resolveTask(dir, String(body.id ?? ""));
              if (!found || !states(true).includes(found.state)) return bad("unknown task", 404);
            }
            const result = taskService.taskAction(dir, body, taskHooks);
            changed(); return json({ ok: true, task: taskService.taskView(result.state, result.task, taskHooks) });
          } catch (e) { return bad((e as Error).message, e instanceof tasks.TaskError ? e.status : 400); }
        }

        // Only checks the project: the page that picked it sends it back in x-kz-dir.
        if (path === "/cd") {
          changed();
          return json({ ok: true, project: label(dir) });
        }

        // "Not doing this" on a backlog card: the line is closed in place with the reason,
        // never removed, so a notebook link to it keeps its number.
        if (path === "/backlog") {
          if (body.op !== "reject") return bad("unknown op");
          const why = String(body.reason ?? "").trim();
          if (!why) return bad("a rejection needs a reason");
          const err = closeBacklog(dir, String(body.source ?? ""), Number(body.n), "rejected", why);
          if (err) return bad(err, err === "that item is already closed" ? 409 : 404);
          changed();
          return json({ ok: true });
        }

        if (path === "/inbox") {
          const text = String(body.text ?? "").trim();
          // Absent means untouched; an empty string clears. replaceTask keeps the
          // old notes for any op that does not send them.
          const notes = typeof body.notes === "string" ? body.notes.trim() : undefined;
          if (body.op === "add") {
            if (!text) return bad("empty task");
            writeInbox(dir, [...readInbox(dir), { status: "open", text, notes }]);
          } else if (body.op === "edit") {
            const next = String(body.next ?? "").trim();
            if (!text || !next) return bad("empty task");
            replaceTask(dir, text, notes === undefined ? { status: "open", text: next } : { status: "open", text: next, notes });
          } else if (body.op === "reject") {
            const why = String(body.reason ?? "").trim();
            if (!why) return bad("a rejection needs a reason");
            replaceTask(dir, text, { status: "rejected", text: `${text} | ${why}` });
          } else if (body.op === "delete") {
            replaceTask(dir, text, null);
          } else if (body.op === "move") {
            if (typeof body.to !== "string" || !states(true).includes(body.to)) return bad("unknown state dir", 404);
            const why = moveTask(dir, body.to, text);
            if (why) return bad(why, why === "no such task" ? 404 : 409);
          } else return bad("unknown op");
          changed();
          return json({ ok: true });
        }

        // Request sources. Gathering fills the icebox and nothing else: no task is
        // made and no run starts here.
        if (path === "/sources") {
          // A social source arrives as a platform and what to follow; the link is built here.
          const link = body.op === "add" && typeof body.platform === "string" ? socialUrl(body.platform, String(body.query ?? "")) ?? "" : String(body.url ?? "").trim();
          if (body.op === "add" && typeof body.platform === "string" && !link) return bad("type a keyword, #hashtag or @account to follow");
          // A source belongs to the project the request names. The fallback above
          // (where the board started, or the global dir) is a guess, and a guess
          // here puts someone's requests in the wrong project.
          const named = typeof body.dir === "string" && body.dir !== "";
          try {
            let results;
            if (body.op === "gather" && !named && !link) {
              results = await gatherDirs(states(true));
              changed();
              return json({ ok: true, results });
            }
            if (!named) return bad(body.op === "add" ? "choose the project this source belongs to" : "say which project's source this is");
            if (body.op === "add") {
              const why = addSource(dir, link, typeof body.label === "string" ? body.label : undefined, typeof body.category === "string" ? body.category : undefined);
              if (why) return bad(why);
            } else if (body.op === "category") {
              const why = setCategory(dir, link, String(body.category ?? ""));
              if (why) return bad(why, 404);
            } else if (body.op === "writeback") {
              const why = setWriteback(dir, link, body.on === true);
              if (why) return bad(why, 404);
            } else if (body.op === "paused") {
              const why = setPaused(dir, link, body.on === true);
              if (why) return bad(why, 404);
            } else if (body.op === "remove") {
              const why = removeSource(dir, link);
              if (why) return bad(why, 404);
            } else if (body.op === "move") {
              if (typeof body.to !== "string" || !states(true).includes(body.to)) return bad("unknown state dir", 404);
              const why = moveSource(dir, body.to, link);
              if (why) return bad(why, why === "no such source" ? 404 : 409);
            } else if (body.op === "agent") {
              // Kaizen's browser reads a social source's posts; the ChatGPT plan picks the
              // ones that fit when connected and chosen. Otherwise the agent opens on
              // /kaizen gather, in a terminal, since there is no card to run it in.
              if (await setting("sources.agent") === "chatgpt" && chatgpt.status().connected) {
                if (!readSources(dir).some((s) => s.url === link)) return bad("no such source", 404);
                results = [await chatgpt.gatherSource(dir, link, await setting("sources.model"), (await setting("sources.effort")) || "low")];
                changed();
                return json({ ok: true, via: "chatgpt", results });
              }
              if (dir === join(home, ".kaizen")) return bad("no project to gather in", 409);
              const r = launchRun({ severity: null, where: null, text: "gather", raw: "gather" }, dir);
              return json(r.ok ? { ok: true, agent: r.agent } : { ok: false, why: r.why, manual: r.manual, agent: r.agent }, r.ok ? 200 : 500);
            } else if (body.op === "gather") {
              if (link && !readSources(dir).some((s) => s.url === link)) return bad("no such source", 404);
              results = link ? [await gatherSource(dir, link)] : await gatherAll(dir);
            } else return bad("unknown op");
            changed();
            return json({ ok: true, sources: readSources(dir).map(({ seen, ...s }) => s), results });
          } catch (e) { return bad((e as Error).message, 500); }
        }

        // Files added with a hand-written icebox item: saved beside the state, linked in its notes.
        const iceFiles = (state: string, files: unknown) => {
          const fs: { name: string; data: string }[] = Array.isArray(files) ? files : [];
          if (fs.reduce((t, f) => t + (f.data?.length ?? 0), 0) > 400_000_000) throw new Error("attachments over 300MB");
          return fs.map((f) => {
            const rel = saveAttachment(state, null, String(f.name ?? "file"), Buffer.from(String(f.data).replace(/^data:[^,]*,/, ""), "base64"));
            return (/\.(png|jpe?g|gif|webp|svg)$/i.test(rel) ? "!" : "") + `[${String(f.name ?? "file")}](${rel})`;
          });
        };
        // The icebox: the only way gathered text becomes a task, one explicit click
        // (or agent call) at a time. A task is made; no run starts.
        if (path === "/icebox") {
          if (typeof body.dir !== "string" || !states(true).includes(body.dir)) return bad("say which project's icebox this is");
          const ids = Array.isArray(body.ids) ? body.ids.filter((i: unknown) => typeof i === "string") : [];
          const str = (v: unknown) => typeof v === "string" ? v : "";
          const tags = Array.isArray(body.tags) ? body.tags.filter((t: unknown) => typeof t === "string") : str(body.tags) ? [body.tags] : [];
          // A drafted task for the promote form: ChatGPT's words for the person to edit, nothing written.
          if (body.op === "task-draft") {
            if (!chatgpt.status().connected) return bad("Connect ChatGPT to draft tasks", 409);
            const ice = readIcebox(body.dir), its = ids.map((id: string) => ice.find((x) => x.id === id));
            if (!its.length || its.some((x) => !x)) return bad("no such item", 404);
            const d = await chatgpt.draftTask(body.dir, its as any[], await setting("sources.model"), (await setting("sources.effort")) || "low");
            return d.ok ? json(d) : bad(d.note, 409);
          }
          let addedId = "";
          try {
            // add reads a link in the text before it writes (Firecrawl or the page title); a failed read still adds.
            const added = body.op === "add" ? await capture(body.dir, { text: str(body.text), notes: [str(body.details), ...iceFiles(body.dir, body.files)].filter(Boolean).join("\n"), kind: str(body.kind) || undefined, board: str(body.board) || undefined, client: body.client === true, tags }) : null;
            const why = body.op === "promote" ? promote(body.dir, ids, typeof body.text === "string" ? body.text : undefined, typeof body.details === "string" ? body.details : undefined)
              : added ? ("why" in added ? added.why : null)
              : body.op === "edit" ? editItem(body.dir, str(body.id), str(body.text), str(body.details))
              : body.op === "kind" ? setKind(body.dir, ids, str(body.kind))
              : body.op === "tag" ? setTags(body.dir, ids, tags)
              : body.op === "board" ? setBoard(body.dir, ids, str(body.board))
              : body.op === "snooze" ? snooze(body.dir, ids, str(body.until))
              : body.op === "unsnooze" ? unsnooze(body.dir, ids)
              // A board on its own, for the page's "+ Board": make it (a client's or not), mark it a client's, or remove it (its items go to the Inbox).
              : body.op === "boards" ? (body.act === "add" ? saveBoard(body.dir, str(body.name), body.client === true) : body.act === "client" ? saveBoard(body.dir, str(body.name), true) : body.act === "remove" ? removeBoard(body.dir, str(body.name)) : "act is one of: add, client, remove")
              : body.op === "dismiss" ? dismiss(body.dir, ids) : body.op === "restore" ? restore(body.dir, ids) : "unknown op";
            if (why) return bad(why, why === "no such item" ? 404 : why === "unknown op" ? 400 : 409);
            // A capture with no kind of its own is sorted by ChatGPT after this answer, never before it.
            if (added && "id" in added) addedId = added.id;
            if (addedId && !str(body.kind) && chatgpt.status().connected) sortLater(body.dir, addedId);
            if (addedId) mediaLater(body.dir, addedId);
          } catch (e) { return bad((e as Error).message, 500); }
          changed();
          return json({ ok: true, ...(addedId ? { id: addedId } : {}) });
        }

        // A reply to a gathered post. `draft` only writes text for the user to read; only
        // `send`, carrying the text they approved, posts anything, once per item.
        if (path === "/reply") {
          if (typeof body.dir !== "string" || !states(true).includes(body.dir)) return bad("say which project's icebox this is");
          const it = readIcebox(body.dir).find((s) => s.id === body.id);
          if (!it) return bad("no such item", 404);
          const link = postLink(it.notes);
          if (!link) return bad("this item is not a social post");
          if (body.op === "draft") {
            if (!chatgpt.status().connected) return json({ ok: true, text: "", note: "Connect ChatGPT to get a draft, or write the reply yourself." });
            const style = typeof body.style === "string" && Object.hasOwn(chatgpt.REPLY_STYLES, body.style) ? body.style : "casual";
            const avoid = typeof body.avoid === "string" ? body.avoid.slice(0, 600) : "";
            const d = await chatgpt.draftReply(body.dir, it.text, await setting("sources.model"), (await setting("sources.effort")) || "low", style, avoid);
            return json(d.ok ? d : { ok: true, text: "", note: d.note });
          }
          if (body.op !== "send") return bad("unknown op");
          const text = typeof body.text === "string" ? body.text.trim() : "";
          if (!text) return bad("write the reply first");
          if (text.length > 2000) return bad("the reply is too long");
          if (it.replied) return bad("already replied", 409);
          const key = body.dir + " " + it.id;
          if (replying.has(key)) return bad("already sending", 409);
          replying.add(key);
          try {
            const r = await sendReply(link, text);
            // Pressed send counts as sent, confirmed or not: a second press could post twice.
            if (r.ok || r.sent) { markReplied(body.dir, it.id); changed(); }
            return json(r.ok ? { ok: true } : { ok: false, why: r.note, sent: !!r.sent }, r.ok ? 200 : 502);
          } finally { replying.delete(key); }
        }

        if (path === "/run") {
          const text = String(body.text ?? "").trim();
          const kind = body.kind === "full" || body.kind === "lite" ? body.kind : "";
          if (!text && !body.backlog) return bad("empty task");
          const agent = typeof body.agent === "string" && body.agent ? body.agent : undefined;
          if (agent && !KNOWN_AGENTS.some((a) => a.cmd === agent)) return bad("unknown agent");
          const model = typeof body.model === "string" ? body.model.trim() : "";
          if (model && !plainModel(model)) return bad("A model name is letters, digits and . : / @ _ - only");
          // A backlog item runs as a task would, its text read here from the file, never
          // from the page. The request names its source, which is how the board finds the
          // line again: to hide the card while the run lives, and to close it when done.
          if (body.backlog) {
            const source = String(body.backlog.source ?? ""), n = Number(body.backlog.n);
            const line = backlogItem(dir, source, n);
            if (!line) return bad("no such backlog item", 404);
            if (line.status !== "open") return bad("that item is already closed", 409);
            if ((startedBacklog(dir).get(`${source}#${n}`) ?? []).some((c) => c.stage !== "abandoned")) return bad("a run was already started from that item", 409);
            const p = parseItem(line.text);
            const it: Item = { ...p, text: kind ? `${kind} ${p.text}` : p.text };
            it.notes = [source !== "orphan" ? `Parent: ${source}` : "", `Backlog: ${source}#${n}`, p.text !== line.text ? `Backlog item: ${line.text}` : ""].filter(Boolean).join("\n");
            const r = launchRun(it, dir, undefined, { agent, account: typeof body.account === "string" ? body.account : undefined, model: model || undefined, explore: typeof body.explore === "boolean" ? body.explore : undefined, yolo: body.yolo === true, ...inCard });
            if (r.ok) backlogLaunched.add(`${dir}\0${source}#${n}`);
            changed();
            return json(r.ok
              ? { ok: true, agent: r.agent, project: tilde(r.projectDir), pty: r.pty }
              : { ok: false, why: r.why, manual: r.manual, agent: r.agent }, r.ok ? 200 : 500);
          }
          const it: Item = parseItem(`${kind} ${text}`.trim());
          // A `started` task may be run again: the terminal the first launch opened
          // can come up empty, and nothing else tells the board a run never began.
          it.notes = readInbox(dir).find((l) => (l.status === "open" || l.status === "started") && l.text === text)?.notes;
          const r = launchRun(it, dir, undefined, { agent, account: typeof body.account === "string" ? body.account : undefined, model: model || undefined, explore: typeof body.explore === "boolean" ? body.explore : undefined, yolo: body.yolo === true, ...inCard });
          if (r.ok) replaceTask(dir, text, { status: "started", text });
          if (r.ok && r.pty) {
            for (const [k, v] of taskPty) if (!ptyState(v)) taskPty.delete(k);   // sessions already dropped
            taskPty.set(`${dir}\0${text}`, r.pty);
          }
          changed();
          return json(r.ok
            ? { ok: true, agent: r.agent, project: tilde(r.projectDir), pty: r.pty }
            : { ok: false, why: r.why, manual: r.manual, agent: r.agent }, r.ok ? 200 : 500);
        }

        // Archive is a list beside the runs, never a move: a run keeps its directory
        // and its state, and the board simply stops showing it.
        if (path === "/archive") {
          const archived = body.archived !== false;
          if (typeof body.id === "string") {
            if (!/^(?!\.+$)[\w.-]+$/.test(body.id)) return bad("bad run id");
            setArchived(dir, body.id, archived);
          } else if (typeof body.text === "string") {
            const text = body.text.trim();
            const lines = readInbox(dir);
            const at = lines.findIndex((l) => l.text === text && (archived ? l.status === "open" : l.status === "archived"));
            if (at < 0) return bad("no such task", 404);
            lines[at] = { ...lines[at]!, status: archived ? "archived" : "open" };
            writeInbox(dir, lines);
          } else return bad("id or text required");
          changed();
          return json({ ok: true });
        }

        // One chat message: text plus files (base64), each file saved and linked
        // from the message so the note carries its own attachments.
        if (path === "/note") {
          const id = typeof body.id === "string" ? body.id : null;
          if (id !== null && !/^(?!\.+$)[\w.-]+$/.test(id)) return bad("bad run id");
          if (id !== null && !existsSync(join(dir, "runs", id, "state.json"))) return bad("no such run", 404);   // no attachments folder for a run that is not there
          const text = typeof body.text === "string" ? body.text.trim() : "";
          const files: { name: string; data: string }[] = Array.isArray(body.files) ? body.files : [];
          let total = 0;
          for (const f of files) total += (f.data?.length ?? 0);
          if (total > 400_000_000) return bad("attachments over 300MB");
          const links = files.map((f) => {
            const bytes = Buffer.from(String(f.data).replace(/^data:[^,]*,/, ""), "base64");
            const rel = saveAttachment(dir, id, String(f.name ?? "file"), bytes).replace(/\\/g, "/");
            return (/\.(png|jpe?g|gif|webp|svg)$/i.test(rel) ? "!" : "") + `[${String(f.name ?? "file")}](${rel.replace(/^runs\/[^/]+\//, "")})`;
          });
          const note = [text, ...links].filter(Boolean).join("\n");
          const failed = appendNote(dir, id !== null ? { id } : { text: String(body.for ?? "").trim() }, note);
          changed();
          return failed ? bad(failed, 404) : json({ ok: true });
        }

        if (path === "/notes") {
          const id = String(body.id ?? "");
          if (!/^(?!\.+$)[\w.-]+$/.test(id)) return bad("bad run id");
          const failed = writeNotes(dir, id, String(body.text ?? ""));
          changed();
          return failed ? bad(failed, 404) : json({ ok: true });
        }

        // A save names the mtime it loaded; a different one on disk is a 409 carrying
        // what is there, so the page can keep the typed text and let the user choose.
        if (path === "/vault") {
          if (dir === BRAIN) (await import("./brain-sync.ts")).syncSoon();
          if (body.op === "save") {
            if (typeof body.text !== "string") return bad("text required");
            const r = saveNote(dir, body.name, body.text, Number(body.base) || 0);
            changed();
            return r.ok ? json(r) : r.why === "conflict" ? json(r, 409) : bad(r.why);
          }
          const why = body.op === "rename" ? renameNote(dir, body.name, body.to)
            : body.op === "delete" ? deleteNote(dir, body.name) : "unknown op";
          changed();
          return why ? bad(why, why === "no such note" ? 404 : why === "a note with that name exists" ? 409 : 400) : json({ ok: true });
        }

        // Only a finished run, or one waiting at the final approval, and never the
        // global state dir: $HOME may be a repository, and it is not the run's project.
        if (path === "/commit") {
          const id = String(body.id ?? "");
          if (!/^(?!\.+$)[\w.-]+$/.test(id)) return bad("bad run id");
          if (dir === join(home, ".kaizen")) return bad("no project to commit", 409);
          let run: any;
          try { run = JSON.parse(readText(join(dir, "runs", id, "state.json"))); } catch { return bad("no such run", 404); }
          if (run.stage !== "done" && run.awaiting !== "approvals.review") return bad("this run is not finished", 409);
          const files = Array.isArray(body.files) ? body.files.map(String) : [];
          // A run with no worktree pushes the project's own branch, the base itself: that push is a land.
          if (body.push !== false && codeDir(dirname(dir), id) === dirname(dir)) {
            const stop = await gatePreflight(dir, id, "push", body.override, files);
            if (stop) return stop;
          }
          // `push: false` is the tab's plain Commit: what is staged, nothing pushed.
          const r = body.push === false ? commitStaged(dir, id, String(body.message ?? ""), files) : await commitPush(dir, id, String(body.message ?? ""), files);
          changed();
          return json(r, r.ok ? 200 : 409);
        }

        // The Source control tab's stage, unstage and discard, on the same runs /commit
        // takes and only on the run's own files (stageFiles refuses any other path).
        if (path === "/stage") {
          const id = String(body.id ?? "");
          if (!/^(?!\.+$)[\w.-]+$/.test(id)) return bad("bad run id");
          if (dir === join(home, ".kaizen")) return bad("no project", 409);
          let run: any;
          try { run = JSON.parse(readText(join(dir, "runs", id, "state.json"))); } catch { return bad("no such run", 404); }
          if (run.stage !== "done" && run.awaiting !== "approvals.review") return bad("this run is not finished", 409);
          const op = body.op;
          if (op !== "stage" && op !== "unstage" && op !== "discard") return bad("unknown op");
          const why = stageFiles(dir, id, op, Array.isArray(body.paths) ? body.paths.map(String) : []);
          changed();
          return why ? bad(why, 409) : json({ ok: true });
        }

        // The sparkle button: a commit message for the run's files, written from their diff.
        if (path === "/commit-message") {
          const id = String(body.id ?? "");
          if (!/^(?!\.+$)[\w.-]+$/.test(id)) return bad("bad run id");
          if (dir === join(home, ".kaizen")) return bad("no project", 409);
          const r = await suggestMessage(dir, id);
          return r.ok ? json(r) : bad(r.why, 409);
        }

        // The Git tab's later steps, on the same runs /commit takes: open the branch's pull
        // request, merge it, then remove the worktree once its work is on the base.
        if (path === "/pr") {
          const id = String(body.id ?? "");
          if (!/^(?!\.+$)[\w.-]+$/.test(id)) return bad("bad run id");
          // One step per run at a time: a second tab's Merge or Remove waits its turn.
          const lock = `${dir}\0${id}`;
          if (prBusy.has(lock)) return bad("Another git step is running on this run. Try again when it finishes.", 409);
          if (dir === join(home, ".kaizen")) return bad("no project", 409);
          let run: any;
          try { run = JSON.parse(readText(join(dir, "runs", id, "state.json"))); } catch { return bad("no such run", 404); }
          if (run.stage !== "done" && run.awaiting !== "approvals.review") return bad("this run is not finished", 409);
          const project = dirname(dir);
          if (body.op !== "remove" && gateOf(dir, id) === "needs") return bad("This run is not approved yet. Approve it first.", 409);
          if (body.op === "create" || body.op === "merge") {
            prBusy.add(lock);
            let stop: Response | null;
            try { stop = await gatePreflight(dir, id, body.op, body.override); } finally { prBusy.delete(lock); }
            if (stop) return stop;
          }
          prBusy.add(lock);
          let r: { ok: boolean };
          try {
            r = body.op === "create" ? await openPr(project, id, String(body.title ?? ""), String(body.body ?? ""), body.draft === true)
            : body.op === "merge" ? await mergePr(project, id)
            : body.op === "ready" ? await readyPr(project, id)
            : body.op === "remove" ? await removeWorktree(project, id)
            : { ok: false as const, why: "unknown op" };
          } finally { prBusy.delete(lock); }
          changed();
          return json(r, r.ok ? 200 : 409);
        }

        // Fix picked findings, on the same runs /commit takes and for the same reason
        // never in the global state dir: the agent starts in a project, and the run is
        // not there. Only numbers the review itself holds reach the prompt.
        if (path === "/fix") {
          const id = String(body.id ?? "");
          if (!/^(?!\.+$)[\w.-]+$/.test(id)) return bad("bad run id");
          if (dir === join(home, ".kaizen")) return bad("no project to fix in", 409);
          let run: any;
          try { run = JSON.parse(readText(join(dir, "runs", id, "state.json"))); } catch { return bad("no such run", 404); }
          if (run.stage !== "done" && run.awaiting !== "approvals.review" && run.awaiting !== "findings") return bad("this run is still being worked on", 409);
          const nums = pickFindings(dir, id, body.nums);
          if (!nums) return bad("pick open findings of this review");
          const text = fixPrompt(id, nums);
          // An agent already open in this run's card takes the fix there, busy or not:
          // the text queues in it, and no second agent opens beside it.
          const live = liveAgent(dir, id);
          if (live) {
            submitPty(live.key, text);
            markStage(dir, id, "review", live.key);
            changed();
            return json({ ok: true, pty: live.key, reused: true });
          }
          // The run's conversation picks the fix up, and once that window is open the
          // waiting one ends. A failed launch leaves it: the decision has nowhere else.
          const before = Date.now();
          const r = launchRun({ severity: null, where: null, text, raw: text }, dir, id, inCard);
          if (r.ok) (closeSessions(dir, id, { before }), markStage(dir, id, "review", r.pty));
          changed();
          return json(r.ok
            ? { ok: true, agent: r.agent, pty: r.pty }
            : { ok: false, why: r.why, manual: r.manual, agent: r.agent }, r.ok ? 200 : 500);
        }

        // Skipping changes only this run. The agent records the partial brief and
        // transition, so an in-flight research write cannot race a server-side edit.
        if (path === "/explore/skip") {
          const id = String(body.id ?? "");
          if (!/^(?!\.+$)[\w.-]+$/.test(id)) return bad("bad run id");
          if (dir === join(home, ".kaizen")) return bad("no project to run in", 409);
          let run: any;
          try { run = JSON.parse(readText(join(dir, "runs", id, "state.json"))); } catch { return bad("no such run", 404); }
          if (run.stage !== "explore") return bad("this run is not exploring", 409);
          const text = `run ${id}: the user chose Skip Explore for this run only. Stop exploration, preserve partial findings and unanswered questions in 00-explore.md, record that the user skipped it, run kaizen report unblock --run ${id}, set explore_status=skipped stage=plan awaiting=null with kaizen state, and prepare the plan. Do not change explore.enabled or skip the plan approval.`;
          const live = liveAgent(dir, id), before = Date.now();
          const r = live ? { ok: true as const, agent: live.agent, pty: live.key }
            : launchRun({ severity: null, where: null, text, raw: text }, dir, id, inCard);
          if (live) submitPty(live.key, text);
          else if (r.ok) closeSessions(dir, id, { before });
          changed();
          return json(r.ok ? { ok: true, agent: r.agent, pty: r.pty }
            : { ok: false, why: r.why, manual: r.manual }, r.ok ? 200 : 500);
        }

        // Approve or send back what a run is waiting on, from its panel. The page names
        // the approval it saw: one already answered elsewhere is not answered twice.
        if (path === "/decide") {
          const id = String(body.id ?? "");
          if (!/^(?!\.+$)[\w.-]+$/.test(id)) return bad("bad run id");
          if (dir === join(home, ".kaizen")) return bad("no project to run in", 409);
          let run: any;
          try { run = JSON.parse(readText(join(dir, "runs", id, "state.json"))); } catch { return bad("no such run", 404); }
          // A healed run (done by its agent, never approved) has no agent to continue: approving
          // it is /accept's record + finish, for any caller; a revise has nothing to send back to.
          if (run.healed === true && body.awaiting === "approvals.review") {
            if (body.why !== undefined) return bad("this run is already finished: approve or archive it", 409);
            const why = recordAcceptance(dir, id, "board");
            if (why) return bad(why, 409);
            finishRun(dir, id);
            if (run.task_id) syncTask(dir, String(run.task_id));
            changed();
            return json({ ok: true });
          }
          // A task's plan approval is the task's proposal confirmation: route it through the
          // task so the same version check and receipts apply. A revise is a change message.
          if (run.task_id && run.awaiting === "approvals.plan" && body.awaiting === "approvals.plan") {
            const found = tasks.resolveTask(dir, String(run.task_id));
            const d = found?.task.pendingDecision;
            if (!found || !d || d.kind !== "proposal" || d.run !== id) return bad("This task has no plan waiting. Refresh and try again.", 409);
            const why = body.why === undefined ? "" : String(body.why).trim();
            if (body.why !== undefined && !why) return bad("a revise needs a comment");
            const answers = Array.isArray(body.answers) ? body.answers.filter((a: unknown) => typeof a === "string" && a.trim()).slice(0, 20) : [];
            try {
              const op = why ? { op: "message", text: why } : { op: "confirm", decisionId: d.id };
              const done = taskService.taskAction(found.state, { ...op, id: found.task.id, revision: found.task.revision, operationId: `decide:${id}:${d.id}:${why ? "revise" : "confirm"}` }, taskHooks);
              // The plan's questions answered with the approval reach the agent as one message.
              if (!why && answers.length) taskService.taskAction(found.state, { op: "message", text: "Answers to the plan's questions:\n" + answers.join("\n"), id: found.task.id, revision: done.task.revision, operationId: `decide:${id}:${d.id}:answers` }, taskHooks);
            } catch (e) { return bad((e as Error).message, e instanceof tasks.TaskError ? e.status : 400); }
            changed();
            return json({ ok: true, task: true });
          }
          // After Explore or a concept a task goes on through the task too: a yes is the plan, words go to the same step.
          if (run.task_id && (run.awaiting === "explore" || run.awaiting === "concept") && body.awaiting === run.awaiting) {
            const found = tasks.resolveTask(dir, String(run.task_id)), why = body.why === undefined ? "" : String(body.why).trim();
            if (!found || found.task.activeRun !== id) return bad("This task moved on. Refresh and try again.", 409);
            if (body.why !== undefined && !why) return bad("a revise needs a comment");
            try { taskService.taskAction(found.state, { ...(why ? { op: "message", text: why, baseResultId: found.task.currentResult } : { op: "next", step: "plan" }), id: found.task.id, revision: found.task.revision, operationId: `decide:${id}:${found.task.revision}` }, taskHooks); }
            catch (e) { return bad((e as Error).message, e instanceof tasks.TaskError ? e.status : 400); }
            changed();
            return json({ ok: true, task: true });
          }
          if (!canApproveAwaiting(run.awaiting) || run.awaiting !== body.awaiting) return bad("this run is not waiting on that approval", 409);
          if (run.awaiting === "findings" && body.why !== undefined) return bad("open findings can only be approved as-is or fixed individually", 409);
          if (body.why !== undefined && !String(body.why).trim()) return bad("a revise needs a comment");
          const answers = body.answers;
          if (answers !== undefined && (run.awaiting !== "approvals.plan" || body.why !== undefined || !Array.isArray(answers)
            || !answers.length || answers.length > 20 || answers.some((a: unknown) => typeof a !== "string" || !a.trim()))) return bad("bad answers");
          const { r, live } = sendDecision(dir, id, run.awaiting, body.why === undefined ? undefined : String(body.why), answers);
          // A task's run approved here is the task's Looks good too.
          if (r.ok && run.task_id) syncTask(dir, String(run.task_id));
          changed();
          return json(r.ok
            ? { ok: true, agent: r.agent, pty: r.pty, ...(live ? { reused: true } : {}) }
            : { ok: false, why: r.why, manual: r.manual, agent: r.agent }, r.ok ? 200 : 500);
        }

        // Approve a run an agent marked done without the user's acceptance (healed): the line
        // only, no agent is started.
        if (path === "/accept") {
          const id = String(body.id ?? "");
          if (!/^(?!\.+$)[\w.-]+$/.test(id)) return bad("bad run id");
          if (gateOf(dir, id) !== "needs") return bad("this run is not waiting on your approval", 409);
          // Only a finished-but-unapproved run: a genuine review goes through /decide.
          let st: any = {};
          try { st = JSON.parse(readText(join(dir, "runs", id, "state.json"))); } catch {}
          if (st.stage !== "done" && st.healed !== true) return bad("this run is in review: approve it with the review's Approve", 409);
          const why = recordAcceptance(dir, id, "board");
          if (why) return bad(why, 409);
          finishRun(dir, id);
          if (st.task_id) syncTask(dir, String(st.task_id));
          changed();
          return json({ ok: true });
        }

        // Start a run's agent again after it ended mid-stage (resumeRun).
        if (path === "/resume") {
          const id = String(body.id ?? "");
          if (!/^(?!\.+$)[\w.-]+$/.test(id)) return bad("bad run id");
          if (dir === join(home, ".kaizen")) return bad("no project to run in", 409);
          const r = resumeRun(dir, id);
          if ("error" in r) return bad(r.error, r.status);
          return json(r.ok
            ? { ok: true, agent: r.agent, pty: r.pty }
            : { ok: false, why: r.why, manual: r.manual, agent: r.agent }, r.ok ? 200 : 500);
        }

        if (path === "/to-task" || path === "/to-idea") { // /to-idea: the old name, kept for open tabs
          const id = String(body.id ?? "");
          if (!/^(?!\.+$)[\w.-]+$/.test(id)) return bad("bad run id");
          const failed = runToTask(dir, id);
          changed();
          return failed ? bad(failed, 409) : json({ ok: true });
        }

        if (path === "/abort") {
          const id = String(body.id ?? "");
          const why = String(body.why ?? "").trim() || "abandoned from the web";
          if (!/^(?!\.+$)[\w.-]+$/.test(id)) return bad("bad run id");
          const failed = abandonRun(dir, id, why);
          changed();
          return failed ? bad(failed, 409) : json({ ok: true });
        }
      }

      return new Response("not found", { status: 404 });
    },
  }); }

  // Read once and removed first, so a board that fails to start one does not retry it
  // forever. However old: closing kaizen for the night, or turning the computer off, is
  // not closing what was open in it.
  // Every agent starts again in its card, never in a window: a board set to open
  // terminals leaves those runs on their Resume button.
  if (!beside && existsSync(RESUME_LIST)) {
    let saved: { at?: number; crash?: boolean; list?: Live[]; shells?: SavedShell[] } = {};
    try { saved = JSON.parse(readText(RESUME_LIST)); } catch { /* unreadable: nothing to resume */ }
    rmSync(RESUME_LIST, { force: true });
    const done = new Set<string>(), viaRun = new Set<string>();
    for (const { dir, key, run, tmux, resumed } of saved.list ?? []) {
      // Kept in tmux and still there: the same agent, mid-step, shown in its card again.
      if (tmux && tmuxAlive(tmux)) {
        try {
          startPty(key, [], projectOf(dir), join(dir, "sessions", `${key}.pid`), changed, { tmux, attach: true });
          console.log(`  reattached ${run ?? key}`);
          continue;
        } catch { /* started again below */ }
      }
      const s = run ? null : readSessions(dir).find((x) => x.key === key);
      const id = run ?? (s ? ownerOf(dir, s) : null);
      if (!id || done.has(`${dir}\0${id}`)) continue;
      done.add(`${dir}\0${id}`);
      viaRun.add(key);
      if (saved.crash && resumed && Date.now() - resumed < CRASH_AGAIN_MS) { console.log(`  not resuming ${id}: the board died again right after resuming it`); continue; }
      const r = resumeRun(dir, id);
      if (saved.crash && "pty" in r && r.pty) autoResumed.set(r.pty, Date.now());
      console.log(`  ${"error" in r || !r.ok ? "could not resume" : "resumed"} ${id}${"error" in r ? ` (${r.error})` : !r.ok ? ` (${r.why})` : ""}`);
    }
    // The + menu's terminals and agents, unless a run's own resume above already brought that agent back.
    const open = saved.shells ?? [], taken = new Set(open.flatMap((x) => (x.sid ? [x.sid] : [])));
    for (const x of open) {
      try {
        if (viaRun.has(x.key) || !(states(true).includes(x.dir) || x.dir === HOME_WS) || !existsSync(x.ws) || !Array.isArray(x.cmd) || !x.cmd.every((a) => typeof a === "string")) continue;
        // The same key, which is what the pages' saved tabs and splits name it by.
        const key = /^sh-[\da-f]{8}$/.test(x.key) && !ptyState(x.key) ? x.key : "sh-" + crypto.randomUUID().slice(0, 8);
        // A Home terminal ran in ~ (its record says ~/.kaizen/home): resume there, where Claude keeps that conversation.
        // One moved to another place since resumes in the folder it began in, for the same reason.
        const base = x.base && existsSync(x.base) ? x.base : x.dir === HOME_WS ? home : x.ws;
        const known = x.sid && /^[\w-]{8,80}$/.test(x.sid) ? x.sid : undefined;
        const next = Math.min(...[...open, ...(x.dir === HOME_WS ? [] : readSessions(x.dir).map((s) => ({ agent: s.cmd, at: s.started, ws: x.ws })))].filter((o) => o.agent === x.agent && o.ws === x.ws && o.at > x.at).map((o) => o.at));
        const sid = x.agent && !x.signIn && !x.cmd.includes("--resume") ? terminalSession(x.agent, base, { known, since: x.at, next, account: x.account, taken }) : null;
        if (sid) taken.add(sid);
        // An agent that has its conversation back draws it itself; anything else shows its last screen.
        let seed: string | undefined;
        try { if (!sid) seed = readText(tailOf(x.key)) + REOPENED; } catch { /* shown without it */ }
        const cwd = !x.agent && x.cwd && existsSync(x.cwd) ? x.cwd : base;
        // A new id for the conversation of an agent nobody had talked to yet, as at its first start.
        const begin = crypto.randomUUID(), fresh = !sid && known && !x.cmd.includes("--resume") ? startArgs(x.agent, begin) ?? [] : [];
        const pid = startPty(key, [...x.cmd, ...(sid ? resumeArgs(x.agent, sid) : fresh)], cwd, undefined, changed, { trust: !!x.agent && autoTrust(cwd), env: { KAIZEN_TERM: key }, seed });
        shells.set(key, { key, dir: x.dir, title: x.title, agent: x.agent, run: x.run, ws: x.ws, pid });
        again.set(key, { cmd: x.cmd, at: Date.now(), cwd, sid: sid ?? (fresh.length ? begin : known), account: x.account, signIn: x.signIn, ...(x.base ? { base: x.base } : {}) });
        console.log(`  resumed ${x.title}${sid ? " (conversation)" : ""}`);
      } catch (err: any) { console.log(`  could not resume ${x.title}: ${err?.message ?? err}`); }
    }
  }
  // Last screens nothing picked up: a run left on its Resume button keeps its own a day.
  try { for (const f of readdirSync(TAILS)) if (Date.now() - statSync(join(TAILS, f)).mtimeMs > 86_400_000) rmSync(join(TAILS, f), { force: true }); } catch { /* no folder yet */ }

  const url = `http://127.0.0.1:${server.port}/`;
  console.log(`\n  kaizen web  ${url}`);
  console.log(`  ${boardState ? `project  ${label(boardState)}` : "no .kaizen here; showing every known project"}`);
  console.log(`  ctrl-c to stop\n`);
  if (opts.open !== false) await openApp(url);

  await new Promise<void>((resolve) => {
    // The card agents are listed for the next board and ended (saveLive); the short wait
    // lets each take its /exit, or be ended with what it started, before this process goes.
    let stopping = false;
    const stop = () => {
      // A second ctrl-c, or a shutdown that hangs, still ends the process.
      if (stopping) process.exit(0);
      stopping = true;
      setTimeout(() => process.exit(0), 3000).unref();
      const live = ptyKeys().some((k) => ptyState(k)?.alive);
      saveLive();
      awake.stop();
      stopWhisper();
      closeAllProxies();
      clearInterval(autoUpdate); clearTimeout(autoFirst); clearTimeout(agentSetupFirst); clearInterval(poll); clearInterval(ping); clearInterval(gather); clearInterval(automate); clearInterval(loop); clearInterval(keepList);
      for (const w of watchers) { try { w.close(); } catch { /* gone */ } }
      setTimeout(() => { server.stop(true); resolve(); }, live ? 400 + endingMs() : 0);
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
  });
}

// A Chromium-family browser in --app mode is a window with no tabs or address bar,
// which is as close to a desktop app as a web page gets. Anything else gets a tab.
// A profile folder gives the window a browser instance of its own (Kaizen Bot's app);
// on macOS that takes -n, as `open` otherwise hands the args to a running browser.
// The live pty running a Claude Code session: Claude keeps ~/.claude/sessions/<pid>.json
// (an internal file, so anything unexpected just means no match), and the pid or one of
// its parents is the pty's. procStart tells a reused pid from the session's. Linux only.
export function sessionPty(id: string): string | null {
  if (!/^[\w-]{8,80}$/.test(id)) return null;
  const root = join(home, ".claude", "sessions");
  const started = (pid: number) => readFileSync(`/proc/${pid}/stat`, "utf8").replace(/^.*\) /s, "").split(" ")[19];
  try {
    for (const f of readdirSync(root)) {
      if (!/^\d+\.json$/.test(f)) continue;
      try {
        const rec = JSON.parse(readFileSync(join(root, f), "utf8"));
        if (rec.sessionId !== id) continue;
        let pid = Number(rec.pid);
        if (rec.procStart && String(rec.procStart) !== started(pid)) continue;
        for (let i = 0; i < 32 && pid > 1; i++) {
          const key = ptyKeys().find((k) => ptyState(k)?.alive && ptyState(k)?.pid === pid);
          if (key) return key;
          pid = Number(/^PPid:\s*(\d+)/m.exec(readFileSync(`/proc/${pid}/status`, "utf8"))?.[1]);
        }
      } catch { /* gone or unreadable */ }
    }
  } catch { /* no such folder, or no /proc */ }
  return null;
}

// The Claude session running under a pty (its pid, or a child of it): the reverse of sessionPty. Linux only.
export function claudeSid(ptyPid: number): string | null {
  const root = join(home, ".claude", "sessions");
  // The nearest to the pty: a Claude the agent itself started (claude -p) is further down.
  let best: string | null = null, depth = 32;
  try {
    for (const f of readdirSync(root)) {
      if (!/^\d+\.json$/.test(f)) continue;
      try {
        const rec = JSON.parse(readFileSync(join(root, f), "utf8"));
        if (typeof rec.sessionId !== "string" || !/^[\w-]{8,80}$/.test(rec.sessionId)) continue;
        let pid = Number(rec.pid);
        for (let i = 0; i < depth && pid > 1; i++) {
          if (pid === ptyPid) { best = rec.sessionId; depth = i; break; }
          pid = Number(/^PPid:\s*(\d+)/m.exec(readFileSync(`/proc/${pid}/status`, "utf8"))?.[1]);
        }
      } catch { /* gone or unreadable */ }
    }
  } catch { /* no such folder, or no /proc */ }
  return best;
}

// Whether a Claude Code session is running somewhere: a process whose command line names
// it (Linux /proc), or its transcript written in the last 90 s (every platform).
export function sessionLive(id: string): boolean {
  try {
    for (const pid of readdirSync("/proc")) {
      if (!/^\d+$/.test(pid)) continue;
      try { if (readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0").includes(id)) return true; } catch {}
    }
  } catch { /* no /proc */ }
  try {
    const root = join(home, ".claude", "projects");
    for (const d of readdirSync(root)) {
      const f = join(root, d, id + ".jsonl");
      if (existsSync(f) && Date.now() - statSync(f).mtimeMs < 90_000) return true;
    }
  } catch {}
  return false;
}

// The known agent running below a board shell, by walking its child processes. A wrapper script
// shows as `bash <path>/claude`, so the first two arguments are checked. Linux only; elsewhere undefined.
const procRead = (path: string) => readFileSync(path, "utf8");
export function shellAgent(root: number, known: string[], read: (path: string) => string = procRead): string | undefined {
  const todo = [root];
  for (let n = 0; todo.length && n < 200; n++) {
    const pid = todo.shift()!;
    try {
      if (pid !== root) {
        const argv = read(`/proc/${pid}/cmdline`).split("\0").slice(0, 2).map((a) => a.split("/").pop() ?? "");
        const hit = known.find((k) => argv.includes(k));
        if (hit) return hit;
      }
      todo.push(...read(`/proc/${pid}/task/${pid}/children`).split(" ").filter(Boolean).map(Number));
    } catch { /* it ended, or no /proc */ }
  }
  return undefined;
}

// Whether Claude Code session `id` runs as process `root` or under it: Claude Code records
// each running session as ~/.claude/sessions/<pid>.json; /proc gives the parent chain.
// Linux only; elsewhere false, and the run view says the session runs elsewhere.
export function shellHosts(root: number, id: string): boolean {
  try {
    for (const f of readdirSync(join(home, ".claude", "sessions"))) {
      if (!/^\d+\.json$/.test(f)) continue;
      let pid = Number(f.slice(0, -5));
      try { if (JSON.parse(readFileSync(join(home, ".claude", "sessions", f), "utf8")).sessionId !== id) continue; } catch { continue; }
      for (let i = 0; i < 20 && pid > 1; i++) {
        if (pid === root) return true;
        try { pid = Number(readFileSync(`/proc/${pid}/stat`, "utf8").replace(/^.*\) /, "").split(" ")[1]); } catch { break; }
      }
    }
  } catch { /* no sessions folder or no /proc */ }
  return false;
}

export async function openApp(url: string, profile?: string) {
  // Kaizen Bot's window (a profile) is an app window; the board opens in a browser tab.
  if (!profile) return openDefault(url);
  const args = [`--app=${url}`, ...(profile ? [`--user-data-dir=${profile}`] : [])];
  const chromes = process.platform === "darwin"
    ? ["Google Chrome", "Chromium", "Microsoft Edge", "Brave Browser"]
    : process.platform === "win32"
      ? ["chrome.exe", "msedge.exe", "chromium.exe", "brave.exe"]
      : ["chromium", "chromium-browser", "google-chrome", "google-chrome-stable", "microsoft-edge", "brave", "brave-browser"];
  try {
    if (process.platform === "darwin") {
      for (const app of chromes) {
        const r = await Bun.$`open ${profile ? "-na" : "-a"} ${app} --args ${args}`.quiet().nothrow();
        if (r.exitCode === 0) return true;
      }
    } else {
      for (const bin of chromes) {
        const found = Bun.which(bin) ?? (process.platform === "win32" ? winChrome(bin) : null);
        if (!found) continue;
        Bun.spawn([found, ...args], { stdin: "ignore", stdout: "ignore", stderr: "ignore", detached: true }).unref();
        return true;
      }
    }
  } catch { /* fall through to a plain tab */ }
  return openDefault(url);
}

async function openDefault(url: string) {
  // Not `cmd /c start`: cmd splits a URL at `&`, `|` or `^` and would run what follows.
  if (process.platform === "win32") {
    try { await Bun.spawn(["rundll32", "url.dll,FileProtocolHandler", url], { stdout: "ignore", stderr: "ignore", windowsHide: true }).exited; return true; } catch { return false; }
  }
  const opener = process.platform === "darwin" ? "open" : "xdg-open";
  if (!Bun.which(opener)) return false;
  try { await Bun.$`${opener} ${url}`.quiet(); return true; } catch { return false; }
}

// Windows keeps browsers out of PATH; the usual install roots are the next best guess.
// One dialog at a time: a second click while one is open would stack another.
let picking = false;
// One `kaizen upgrade` at a time, from any page.
let upgrading = false;
// What a Windows hand-off upgrade said (see POST /upgrade). Read once at start: no
// "Upgraded" or "Up to date" line means it failed, and its last lines say why.
const UPGRADE_LOG = join(home, ".kaizen", "upgrade.log");
const upgradeFailed = (() => {
  if (!existsSync(UPGRADE_LOG)) return null;
  const lines = readText(UPGRADE_LOG).replace(/\x1b\[[0-9;]*m/g, "").split("\n").map((l) => l.trim()).filter(Boolean);
  try { rmSync(UPGRADE_LOG, { force: true }); } catch { /* shown again next start */ }
  if (lines.some((l) => /^(Upgraded|Up to date)\b/.test(l))) return null;
  // "kept ~/kaizen (in use …)" is the reason when there is one; else the closing lines.
  const kept = lines.find((l) => /^\+?\s*kept\b/.test(l));
  return kept?.replace(/^\+\s*/, "") ?? (lines.filter((l) => !l.startsWith("+")).slice(-2).join(" — ") || "kaizen upgrade said nothing");
})();

// The system folder picker for this platform, printing the chosen path on stdout.
// macOS and Windows always have one; on Linux it is whichever desktop tool exists.
export function folderDialog(platform: string = process.platform): string[] | null {
  const prompt = "Choose your projects folder";
  // osascript is a background process: without `activate` its dialog can open behind
  // the browser. Plain `activate` targets osascript itself, so no Automation prompt.
  if (platform === "darwin") return ["osascript", "-e", "activate", "-e", `POSIX path of (choose folder with prompt "${prompt}")`];
  if (platform === "win32") {
    // An owner form kept on top, or the dialog opens behind the browser.
    const ps = `[Console]::OutputEncoding=[Text.Encoding]::UTF8;Add-Type -AssemblyName System.Windows.Forms;`
      + `$o=New-Object System.Windows.Forms.Form -Property @{TopMost=$true};$d=New-Object System.Windows.Forms.FolderBrowserDialog;`
      + `$d.Description='${prompt}';if($d.ShowDialog($o) -eq 'OK'){[Console]::Out.Write($d.SelectedPath)}`;
    return [powershellExe(), "-NoProfile", "-STA", "-Command", ps];
  }
  const zenity = Bun.which("zenity", { PATH: process.env.PATH });
  if (zenity) return [zenity, "--file-selection", "--directory", `--title=${prompt}`];
  const kdialog = Bun.which("kdialog", { PATH: process.env.PATH });
  return kdialog ? [kdialog, "--getexistingdirectory", home, "--title", prompt] : null;
}

function winChrome(exe: string) {
  const roots = [process.env["ProgramFiles"], process.env["ProgramFiles(x86)"], process.env["LOCALAPPDATA"]].filter(Boolean) as string[];
  const sub: Record<string, string> = {
    "chrome.exe": "Google\\Chrome\\Application\\chrome.exe",
    "msedge.exe": "Microsoft\\Edge\\Application\\msedge.exe",
    "chromium.exe": "Chromium\\Application\\chrome.exe",
    "brave.exe": "BraveSoftware\\Brave-Browser\\Application\\brave.exe",
  };
  for (const r of roots) { const p = join(r, sub[exe] ?? exe); if (existsSync(p)) return p; }
  return null;
}

// `kaizen web --shortcut`: a launcher the OS can find — Spotlight on macOS, the app
// menu / super-space on Linux, the Desktop on Windows. Each one runs `kaizen web` with
// the bun and script that ran this command, so it works for a git checkout and a
// bunx install alike.
export async function shortcut() {
  const bun = process.execPath;
  const script = Bun.argv[1]!;
  const icon = LOGO;
  const hasIcon = existsSync(icon);
  const { mkdirSync, writeFileSync, chmodSync } = await import("node:fs");

  if (process.platform === "darwin") {
    const app = join(home, "Applications", "Kaizen.app", "Contents");
    mkdirSync(join(app, "MacOS"), { recursive: true });
    writeFileSync(join(app, "MacOS", "kaizen"), `#!/bin/sh\nexec ${q(bun)} ${q(script)} web --daemon\n`);
    chmodSync(join(app, "MacOS", "kaizen"), 0o755);
    writeFileSync(join(app, "Info.plist"), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Kaizen</string>
  <key>CFBundleIdentifier</key><string>dev.kaizen.web</string>
  <key>CFBundleExecutable</key><string>kaizen</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>LSUIElement</key><true/>
</dict></plist>
`);
    return `${tilde(join(home, "Applications", "Kaizen.app"))} — Spotlight finds it once indexed`;
  }

  if (process.platform === "win32") {
    // bun.exe is a console program, so a .lnk aimed straight at it always opens a
    // console window. The shortcut therefore aims at wscript, whose Run with window
    // style 0 starts `kaizen web --daemon` with no window at all; the daemon outlives
    // that launcher and `kaizen web --stop` ends it. A crash has no console to land
    // in, so web() writes it to ~/.kaizen/web.log instead. A .lnk icon must be an .ico.
    // OneDrive moves the Desktop (C:\Users\x\OneDrive\Desktop), so ask Windows for it.
    const desk = (await Bun.$`${powershellExe()} -NoProfile -Command [Environment]::GetFolderPath('Desktop')`.quiet().nothrow().text()).trim();
    const lnk = join(desk || join(home, "Desktop"), "Kaizen.lnk");
    const ico = join(dirname(import.meta.dir), "assets", "kaizen.ico");
    const vbs = join(home, ".kaizen", "kaizen-web.vbs");
    mkdirSync(dirname(vbs), { recursive: true });
    const vq = (s: string) => `""${s}""`;                       // a quoted arg inside a VBScript string
    writeFileSync(vbs, `CreateObject("WScript.Shell").Run "${vq(bun)} ${vq(script)} web --daemon", 0, False\r\n`);
    const ps = `$s=(New-Object -ComObject WScript.Shell).CreateShortcut('${lnk}');$s.TargetPath='${sysExe("wscript.exe")}';$s.Arguments='"${vbs}"';$s.WorkingDirectory='${home}';${existsSync(ico) ? `$s.IconLocation='${ico}';` : ""}$s.Save()`;
    await Bun.$`${powershellExe()} -NoProfile -Command ${ps}`.quiet();
    return `${lnk} — double-click starts the board in the background and opens it; kaizen web --stop ends it`;
  }

  const dir = join(process.env["XDG_DATA_HOME"] ?? join(home, ".local", "share"), "applications");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "kaizen.desktop");
  writeFileSync(file, `[Desktop Entry]
Type=Application
Name=Kaizen
Comment=Kaizen board
Exec=${q(bun)} ${q(script)} web --daemon
${hasIcon ? `Icon=${icon}\n` : ""}Terminal=false
Categories=Development;
`);
  return tilde(file);
}

const q = (s: string) => (/[\s"']/.test(s) ? `"${s.replace(/"/g, '\\"')}"` : s);
