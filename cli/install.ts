#!/usr/bin/env bun
import { bundledSkills, skillsHeld, skillsOff, skillsToLink } from "./skills.ts";
import {
  symlinkSync, mkdirSync, readdirSync, lstatSync, unlinkSync,
  existsSync, copyFileSync, readFileSync, appendFileSync, rmSync, writeFileSync, renameSync,
  statSync, cpSync, realpathSync, rmdirSync, readlinkSync,
} from "node:fs";
import { join, dirname, basename, resolve } from "node:path";
import { homedir, tmpdir } from "node:os";
import { ignoreKaizen, writePointer } from "./add-project.ts";
import { applyPreset, detectPreset, PRESETS, type PresetName } from "./settings.ts";
import { banner, c, nextSteps } from "./look.ts";

// The real path: process.cwd() is always physical, so a raw $HOME that crosses a
// symlink (/home -> var/home) would never compare equal to it, and the home
// directory would be offered set-up as if it were a project.
const home = (() => { try { return realpathSync(homedir()); } catch { return homedir(); } })();
const REPO_URL = "https://github.com/hfadhlullah/kaizen.git";
const args = new Set(Bun.argv.slice(2));
const upgrade = args.has("upgrade") || args.has("--upgrade");
const wantSettings = args.has("settings") || args.has("config");
const wantWeb = args.has("web");
const check = args.has("--check");
const uninstall = args.has("uninstall") || args.has("--uninstall");
const force = args.has("--force");
const verbose = args.has("--verbose");
const interactive = process.stdin.isTTY && !check && !upgrade && !args.has("--yes");

// Every top-level word kaizen dispatches on. Anything else used to fall through to the
// installer, so a typo or a command from a newer kaizen reinstalled instead of failing.
// cli/install-unknown.test.ts fails if a dispatched word is missing here.
const COMMANDS = ["automation", "help", "init", "backup", "brain", "browser", "card", "chat", "compare", "computer", "config", "docs", "done", "gather", "handoff",
  "icebox", "issue", "model", "preflight", "preview", "prune", "recall", "related", "remember", "report", "roadmap", "scrape", "search", "send", "settings", "setup", "sources",
  "state", "stats", "task", "uninstall", "upgrade", "version", "web", "worker", "worktree"];
const first = Bun.argv[2];
// What each command is for, one line each, under the heading the help prints. Every word in COMMANDS needs a line here
// (cli/install-unknown.test.ts checks), so a new command cannot ship without saying what it does.
const HELP: [string, [string, string][]][] = [
  ["Get started", [
    ["web", "open the board in your browser (plain `kaizen` does the same)"],
    ["init", "set up kaizen in this folder"],
    ["setup", "walk through your project, settings and the phone app"],
    ["settings", "view and change settings in the terminal"],
    ["config", "the same as settings"],
    ["upgrade", "update kaizen to the latest version"],
    ["version", "print the version"],
    ["backup", "encrypted backup of your brain, chats and runs"],
    ["uninstall", "remove kaizen from this machine"],
    ["help", "this list"],
  ]],
  ["Runs", [
    ["done", "finish a run"],
    ["state", "set a run's stage (agents use it)"],
    ["report", "tell the board what a run is doing (agents use it)"],
    ["worktree", "give a run its own branch and folder, and land it"],
    ["handoff", "pass a worktree run to a second agent"],
    ["worker", "split a run into workers (off by default)"],
    ["preflight", "check a run before you push or merge it"],
    ["model", "the model a stage should use"],
    ["stats", "time, fix rounds and tokens of a run"],
    ["roadmap", "list or step through a project too big for one run"],
    ["task", "read or update a board task (agents use it)"],
  ]],
  ["Notes and ideas", [
    ["icebox", "save an idea, link or request for later"],
    ["gather", "read your request sources into the icebox"],
    ["sources", "add or remove request sources"],
    ["docs", "write or check the project's notes"],
    ["recall", "lessons from other projects"],
    ["remember", "save a lesson for other projects"],
    ["brain", "your notes about your work, for any AI"],
    ["related", "earlier runs that changed these files"],
    ["card", "file new work from a run"],
    ["automation", "schedule unattended runs"],
  ]],
  ["Tools for you and your agents", [
    ["search", "search the web (needs your Firecrawl key)"],
    ["scrape", "read one web page as text"],
    ["preview", "show a page or screenshot in the board"],
    ["compare", "how far two screenshots, or two folders of them, differ"],
    ["send", "send files to your phone (--localsend or --whatsapp)"],
    ["computer", "read and click desktop apps (off by default)"],
    ["browser", "sign kaizen's browser in to social sites"],
    ["chat", "open the board's popup chat"],
    ["issue", "report a kaizen bug with this machine's details"],
    ["prune", "delete old runs and sessions"],
  ]],
];
const commandList = [
  "  kaizen: a staged workflow for AI agents",
  "  you ask, it plans, you approve, an agent builds, a second agent reviews",
  "",
  ...HELP.flatMap(([title, rows]) => [`  ${title}`, ...rows.map(([c, d]) => `    kaizen ${c.padEnd(11)} ${d}`), ""]),
  "  kaizen --yes installs kaizen into your agents without asking; kaizen <command> prints that command's own usage.",
  "  Slash commands for your agent: /kaizen-help",
  "",
].join("\n");
if (first && !first.startsWith("-") && !COMMANDS.includes(first)) {
  console.log(`\n  unknown command "${first}"\n\n${commandList}`);
  process.exit(1);
}
// `kaizen --help` is help, not an install: it used to fall through to the installer.
if (first === "help" || first === "--help" || first === "-h") { console.log(`\n${commandList}`); process.exit(0); }
// `kaizen init` (README) has always run the installer, which sets up the project folder;
// keep that, and set up this folder even when it is not a git root.
if (first === "init") args.add("--init-project");

function parsePresetArg(): PresetName | null {
  for (const a of Bun.argv.slice(2)) {
    if (a.startsWith("--preset=")) {
      const v = a.split("=")[1]?.toLowerCase();
      if (v === "low" || v === "medium" || v === "ultra") return v as PresetName;
    }
  }
  const idx = Bun.argv.indexOf("--preset");
  if (idx !== -1 && Bun.argv[idx + 1]) {
    const v = Bun.argv[idx + 1]?.toLowerCase();
    if (v === "low" || v === "medium" || v === "ultra") return v as PresetName;
  }
  return null;
}
const presetArg = parsePresetArg();

// Skill folders shipped in skills/ and linked into every agent, by their last
// path segment: media/kaizen-deck is linked as skills/kaizen-deck.
const SKILLS = bundledSkills(dirname(import.meta.dir)).map((s) => s.rel);
// What an install links and checks: a skill turned off in Settings stays off through upgrades.
// A skill that ships off by default (desktop control) stays unlinked until it is turned on.
const HELD = skillsHeld(dirname(import.meta.dir), homedir());
const ON_SKILLS = skillsToLink(SKILLS, skillsOff(homedir()), true, HELD);
// Skill names an older release linked; uninstall drops them and install
// clears them when they are still our links.
const RENAMED_SKILLS = ["story-deck", "story-video", "kaizen-motion"];

// Where each agent reads skills from. The skill folders follow the open Agent
// Skills standard, so every one of these can run the workflow; agents/ and
// commands/ are Claude Code's own formats and go nowhere else.
const AGENTS = [
  { name: "Claude Code", dir: ".claude", cmd: "claude", full: true,
    docs: "https://docs.claude.com/en/docs/claude-code",
    install: { posix: "curl -fsSL https://claude.ai/install.sh | bash", win32: "irm https://claude.ai/install.ps1 | iex" } },
  { name: "Codex", dir: ".codex", cmd: "codex", full: false,
    docs: "https://github.com/openai/codex",
    install: { posix: "npm install -g @openai/codex", win32: "npm install -g @openai/codex" } },
  { name: "Antigravity", dir: ".agents", cmd: "agy", full: false,
    docs: "https://antigravity.google" },
  { name: "OpenCode", dir: ".opencode", cmd: "opencode", full: false,
    docs: "https://opencode.ai",
    install: { posix: "curl -fsSL https://opencode.ai/install | bash", win32: "npm install -g opencode-ai" } },
  { name: "Cursor", dir: ".cursor", cmd: "cursor", full: false,
    docs: "https://cursor.com" },
  { name: "Gemini CLI", dir: ".gemini", cmd: "gemini", full: false,
    docs: "https://github.com/google-gemini/gemini-cli",
    install: { posix: "npm install -g @google/gemini-cli", win32: "npm install -g @google/gemini-cli" } },
] as { name: string; dir: string; cmd: string; full: boolean; docs: string; install?: { posix: string; win32: string } }[];

// An agent counts as present if it has a directory or a command. The directory
// alone misses someone who installed the agent and has not run it yet; the command
// alone misses one that is not on this shell's PATH.
// Recomputed after kaizen installs an agent, so the install carries on in the same run.
// PATH passed explicitly: Bun.which does not see later edits to process.env.PATH.
const detect = () => new Set(AGENTS.filter((a) => Bun.which(a.cmd, { PATH: process.env.PATH })).map((a) => a.dir));
let onPath = detect();
const found = (r: string) =>
  AGENTS.filter((a) => existsSync(join(r, a.dir)) || onPath.has(a.dir));

// Request sources. Dispatched on the first word alone and ahead of every flag
// check below, so a label or a link that happens to read `web` or `uninstall` is
// only ever a label.
// `kaizen browser login [platform]` signs kaizen's own browser profile in to the
// social platforms it reads sources from. Nothing else uses that profile.
if (Bun.argv[2] === "browser") {
  const { login, profileDir } = await import("./browser.ts");
  if (Bun.argv[3] !== "login") { console.log(`\n  kaizen browser login [x|threads|instagram|tiktok]\n  ${c.dim("signs kaizen's browser in, for gathering social sources")}\n`); process.exit(1); }
  console.log(`\n  ${c.dim("Sign in, then close the browser window. The sign-in stays in")} ${tilde(profileDir())}\n`);
  const why = await login(Bun.argv[4] ?? "");
  if (why) { console.log(`  ${why}\n`); process.exit(1); }
  console.log(`  ${c.green("done")}\n`);
  process.exit(0);
}

// `kaizen card add "<title>" [--parent <run id>] [--notes "<details>"]`: what a run
// files as new work, linked to the run it came from.
if (Bun.argv[2] === "card") {
  const { locate, label, addCard } = await import("./state.ts");
  const state = locate() ?? join(home, ".kaizen");
  const args = Bun.argv.slice(4), at = args.indexOf("--parent");
  const parent = at >= 0 ? args.splice(at, 2)[1] : undefined;
  const nt = args.indexOf("--notes");
  const details = nt >= 0 ? args.splice(nt, 2)[1] : undefined;
  if (Bun.argv[3] !== "add" || !args.length || (at >= 0 && !parent) || (nt >= 0 && !details)) { console.log(`\n  kaizen card add "<title>" [--parent <run id>] [--notes "<details>"]\n`); process.exit(1); }
  const r = addCard(state, args.join(" "), parent, details);
  if (typeof r === "string") { console.log(`\n  ${r}\n`); process.exit(1); }
  console.log(`\n  ${c.green("added")}  ${args.join(" ")}\n  ${c.dim(`parent ${r.parent}  ·  project ${label(state)}`)}\n`);
  process.exit(0);
}

// `kaizen roadmap [list] | next [name]`: read a project too big for one run. See cli/roadmap.ts.
if (Bun.argv[2] === "roadmap") {
  const { locate } = await import("./state.ts");
  const { roadmapCommand } = await import("./roadmap.ts");
  const r = roadmapCommand(locate() ?? join(home, ".kaizen"), Bun.argv[3] ?? "list", Bun.argv[4]);
  console.log(r.out);
  process.exit(r.code);
}

// `kaizen computer <verb> ...`: desktop control through the accessibility tree, only while
// the kaizen-computer skill is on. One JSON line out. See cli/computer.ts.
// `kaizen automation list | add | run | pause | resume | rm | runs`: schedules that start a run in this
// project. Fires happen while a board runs; `run` starts one now, in a terminal, without the precheck.
if (Bun.argv[2] === "automation") {
  const A = await import("./automations.ts");
  const { locate } = await import("./state.ts");
  const state = locate() ?? join(home, ".kaizen");
  const [verb, ...rest] = Bun.argv.slice(3);
  const flag = (n: string) => { const i = rest.indexOf("--" + n); return i >= 0 ? rest.splice(i, 2)[1] : undefined; };
  const fail = (m: string): never => { console.log(`\n  ${m}\n`); process.exit(1); };
  const rules = () => { try { return A.readRules(state); } catch (e: any) { return fail(e.message); } };
  const find = (id?: string) => rules().find((r) => r.id === id) ?? fail("No such automation. See: kaizen automation list");
  if (verb === "add") {
    const input = { text: flag("text"), kind: flag("every"), time: flag("time"), day: flag("day"), cron: flag("cron"), precheck: flag("precheck"), grace_minutes: flag("grace"), agent: flag("agent"), name: rest.join(" ") };
    if (input.cron && !input.kind) input.kind = "cron";
    const r = A.addRule(state, input);
    if (typeof r === "string") fail(`${r}\n  kaizen automation add "<name>" --text "<request>" --every hourly|daily|weekdays|weekly [--time HH:MM] [--day mon] | --cron "<5 fields>" [--precheck "<cmd>"] [--grace N] [--agent <tool>]`);
    else console.log(`\n  ${c.green("added")}  ${r.name}  ${c.dim(`${r.id} · ${r.cron}`)}\n  ${c.dim("Runs unattended in auto mode: it changes code and spends tokens with nobody watching.")}\n${r.precheck ? `  ${c.dim("precheck, runs on this computer every time it fires:")} ${r.precheck}\n` : ""}`);
  } else if (verb === "list" || !verb) {
    for (const r of rules()) { const n = A.nextRun(r.cron, Date.now()); console.log(`  ${r.id}  ${r.enabled ? "on " : "off"}  ${r.cron.padEnd(14)} next ${n ? new Date(n).toLocaleString() : "never"}  ${r.name}`); }
  } else if (verb === "pause" || verb === "resume") {
    const r = A.setEnabled(state, find(rest[0]).id, verb === "resume"); if (typeof r === "string") fail(r); console.log(`\n  ${verb}d ${rest[0]}\n`);
  } else if (verb === "rm") {
    const r = A.removeRule(state, find(rest[0]).id); if (r) fail(r); console.log(`\n  removed ${rest[0]}\n`);
  } else if (verb === "run") {
    const h = await A.fire(state, find(rest[0]), "manual", Date.now());
    console.log(`\n  ${h?.status}${h?.reason ? `: ${h.reason}` : ""}\n`); process.exit(h?.status === "launched" ? 0 : 1);
  } else if (verb === "runs") {
    const id = find(rest[0]).id;
    for (const h of A.readHistory(state).filter((x) => x.rule === id).sort((a, b) => b.at - a.at)) { const v = A.shown(state, h); console.log(`  ${new Date(h.at).toLocaleString()}  ${h.kind.padEnd(9)} ${v.status}${v.run ? "  " + v.run : ""}${h.reason ? "  " + h.reason : ""}`); }
  } else fail("kaizen automation list | add | run <id> | pause <id> | resume <id> | rm <id> | runs <id>");
  process.exit(0);
}

if (Bun.argv[2] === "computer") {
  const { computer } = await import("./computer.ts");
  const { out, code } = await computer(Bun.argv.slice(3), { home: homedir() });
  console.log(JSON.stringify(out));
  process.exit(code);
}

// Validated structured task events are the portable handshake for every agent.
if (Bun.argv[2] === "task") {
  const { locate } = await import("./state.ts");
  const { stateOf } = await import("./report.ts");
  const { taskEvent, taskView } = await import("./task-service.ts");
  const { readTask } = await import("./tasks.ts");
  const a = Bun.argv.slice(3), flag = (n: string) => { const i = a.indexOf(n); return i < 0 ? undefined : a.splice(i, 2)[1]; };
  const id = flag("--task") ?? process.env.KAIZEN_TASK_ID, run = flag("--run") ?? process.env.KAIZEN_RUN_ID;
  const payload = flag("--json"), operationId = flag("--operation") ?? crypto.randomUUID();
  const state = stateOf(process.cwd(), locate());
  try {
    if (!state || !id) throw new Error("kaizen task show | event --task <uuid> --run <id> --operation <stable-id> --json '<event>'");
    if (a[0] === "show") { const t = readTask(state, id); if (!t) throw new Error("Unknown task"); console.log(JSON.stringify(taskView(state,t))); }
    else if (a[0] === "event" && payload && run) console.log(JSON.stringify(taskView(state,taskEvent(state,id,run,JSON.parse(payload),operationId))));
    else throw new Error("Use task show or task event with --json and --run");
  } catch (e) { console.error((e as Error).message); process.exit(1); }
  process.exit(0);
}

// `kaizen report`: how an agent tells the board about its run. See cli/report.ts.
if (Bun.argv[2] === "report") {
  const { locate } = await import("./state.ts");
  const r = await import("./report.ts");
  const a = Bun.argv.slice(3), flag = (n: string) => { const i = a.indexOf(n); return i < 0 ? undefined : a.splice(i, 2)[1]; };
  const usage = "kaizen report phase <text> | blocked <question> [--options a,b] | unblock | done --outcome succeeded|failed --summary <text> [--files a,b] [--stage s]  [--run id]";
  const id = flag("--run") ?? process.env.KAIZEN_RUN_ID, options = flag("--options"), outcome = flag("--outcome"), summary = flag("--summary"), files = flag("--files"), stage = flag("--stage") ?? process.env.KAIZEN_STAGE;
  const state = r.stateOf(process.cwd(), locate()) ?? join(home, ".kaizen");
  const [verb, ...rest] = a, text = rest.join(" ");
  if (!id) { console.log(`\n  ${usage}\n  no run: pass --run <id>\n`); process.exit(1); }
  const why = verb === "phase" && text ? r.reportPhase(state, id, text)
    : verb === "blocked" && text ? r.reportBlocked(state, id, text, options?.split(",") ?? [])
    : verb === "unblock" ? r.reportUnblock(state, id)
    : verb === "done" && outcome && summary && stage ? r.reportDone(state, id, stage, outcome, summary, files?.split(",") ?? [])
    : usage;
  if (why) { console.log(`\n  ${why}\n`); process.exit(1); }
  process.exit(0);
}

// `kaizen worker`: a run split into workers, off by default. See cli/workers.ts.
if (Bun.argv[2] === "worker") {
  const { locate } = await import("./state.ts");
  const { stateOf } = await import("./report.ts");
  const w = await import("./workers.ts");
  const a = Bun.argv.slice(3), flag = (n: string) => { const i = a.indexOf(n); return i < 0 ? undefined : a.splice(i, 2)[1]; };
  const usage = "kaizen worker init [run] | start <wid> | status | config | report phase <text> | blocked <q> [--options a,b] | unblock | done --outcome succeeded|failed --summary <text> [--files a,b] | merge | set <run> on|off|clear  [--run id] [--worker wid]";
  const state = stateOf(process.cwd(), locate()) ?? join(home, ".kaizen"), project = dirname(state);
  const runId = flag("--run"), worker = flag("--worker") ?? process.env.KAIZEN_WORKER, options = flag("--options"), outcome = flag("--outcome"), summary = flag("--summary"), files = flag("--files");
  const [verb, ...rest] = a;
  const id = (verb === "init" || verb === "set" ? rest[0] : undefined) ?? runId ?? process.env.KAIZEN_RUN_ID;
  const fail = (why: string) => { console.log(`\n  ${why}\n`); process.exit(1); };
  const say = (text: string) => { console.log(`\n  ${text.replace(/\n/g, "\n  ")}\n`); process.exit(0); };
  if (!verb) fail(usage);
  if (!id) fail(`${usage}\n  no run: pass --run <id>`);
  if (verb === "init") { const r = w.init(project, id!); r.ok ? say(`${r.n} workers planned. Next: kaizen worker start <wid>`) : fail(r.why); }
  else if (verb === "start") { const r = w.requestStart(project, id!, rest[0] ?? ""); r.ok ? say(r.why) : fail(r.why); }
  else if (verb === "status") say(w.statusText(project, id!));
  else if (verb === "config") { const r = w.resolve(project, id!); say(r.on ? `on · max ${r.max} · permissions ${r.permissions} · model ${r.model}` : `off · ${r.why}`); }
  else if (verb === "merge") { const r = w.merge(project, id!); r.ok ? say(`merged ${r.shas.length} workers into the run's branch. Next: the usual checks, then 03-impl.md${r.left.length ? `\nleft behind (remove by hand):\n${r.left.join("\n")}` : ""}`) : fail(r.why); }
  else if (verb === "set") { const why = w.setRun(project, id!, rest[1] ?? ""); why ? fail(why) : say(`${id}: orchestration ${rest[1]}`); }
  else if (verb === "report") {
    const [kind, ...t] = rest;
    if (!worker) fail("report: which worker? run it from the worker's terminal, or pass --worker <wid>");
    const why = w.report(project, id!, worker!, kind ?? "", { text: t.join(" "), options: options?.split(","), outcome, summary, files: files?.split(",") });
    why ? fail(why) : say("reported");
  } else fail(usage);
}

// `kaizen done <run id> [--user-approved]`: how an agent finishes a run. Refuses while
// the review gate waits on the user; --user-approved is for a clear yes in chat.
if (Bun.argv[2] === "done") {
  const { locate, finishRun } = await import("./state.ts");
  const id = Bun.argv[3], flag = Bun.argv[4];
  if (!id || (flag && flag !== "--user-approved")) { console.log(`\n  kaizen done <run id> [--user-approved]\n`); process.exit(1); }
  const state = locate() ?? join(home, ".kaizen");
  const why = finishRun(state, id, flag === "--user-approved");
  if (why) { console.log(`\n  ${why}\n`); process.exit(1); }
  console.log(`\n  ${c.green("done")}  ${id}\n`);
  process.exit(0);
}

// `kaizen state <run id> key=value ...`: set stage, awaiting, iteration (or any other key)
// in a run's state.json in one atomic write, refusing words no board understands.
if (Bun.argv[2] === "state") {
  const { locate, setRunState } = await import("./state.ts");
  const [id, ...pairs] = Bun.argv.slice(3);
  if (!id) { console.log(`\n  kaizen state <run id> key=value [key=value ...]\n`); process.exit(1); }
  const why = setRunState(locate() ?? join(home, ".kaizen"), id, pairs);
  if (why) { console.log(`\n  ${why}\n`); process.exit(1); }
  console.log(`\n  ${id}: ${pairs.join(" ")}\n`);
  process.exit(0);
}

// `kaizen stats [<run id>] [--json]` and `kaizen related <path...>`: read-only, cli/stats.ts.
if (Bun.argv[2] === "stats" || Bun.argv[2] === "related") {
  const { locate } = await import("./state.ts");
  const { statsText, related } = await import("./stats.ts");
  const state = locate() ?? join(home, ".kaizen");
  const rest = Bun.argv.slice(3), json = rest.includes("--json"), words = rest.filter((a) => a !== "--json");
  if (Bun.argv[2] === "stats") {
    const out = statsText(state, words[0], json);
    console.log(out);
    process.exit(out.startsWith("no run ") ? 1 : 0);
  }
  if (!words.length) { console.log(`\n  kaizen related <path> [<path> ...]\n`); process.exit(1); }
  const r = related(state, words);
  console.log(json ? JSON.stringify(r, null, 2) : r.length ? r.map((x) => `${x.id} — ${x.title}${x.open ? ` — ${x.open} open backlog` : ""}`).join("\n") : "Related: none");
  process.exit(0);
}

// `kaizen compare <a> <b>`: pixel difference of two PNGs or two folders of them, see cli/compare.ts.
if (Bun.argv[2] === "compare") {
  const { cli } = await import("./compare.ts");
  process.exit(cli(Bun.argv.slice(3)));
}

// `kaizen preview <url|image>`: shows what an agent changed in the board's Browser tab, see cli/preview.ts.
if (Bun.argv[2] === "preview") {
  const { locate } = await import("./state.ts");
  const { setPreview } = await import("./preview.ts");
  const state = locate();
  const arg = Bun.argv[3] ?? "";
  const why = !arg ? "kaizen preview <localhost url | screenshot.png>" : !state ? "no kaizen project here: the board shows previews of kaizen projects only (`kaizen init` sets one up), so open the page yourself" : setPreview(state, arg, process.cwd(), process.env.KAIZEN_RUN_ID);
  console.log(why ? `\n  ${why}\n` : `\n  ${c.green("ok")}  the open kaizen board shows it: a page in Browser, a screenshot in Preview\n`);
  process.exit(why ? 1 : 0);
}

// `kaizen search …` / `kaizen scrape …`: web research through Firecrawl, see cli/research.ts.
if (Bun.argv[2] === "search" || Bun.argv[2] === "scrape") {
  const { cli } = await import("./research.ts");
  process.exit(await cli(Bun.argv.slice(2)));
}

// `kaizen send <file>…`: files to the person's phone, see cli/localsend.ts and cli/whatsapp.ts.
// The route is named, never guessed: --localsend or --whatsapp. Without one, a terminal asks,
// and an agent (no terminal) gets the question back to put to the person.
if (Bun.argv[2] === "send") {
  const args = Bun.argv.slice(3);
  const has = (...f: string[]) => f.some((x) => args.includes(x));
  let via = has("--whatsapp") ? "whatsapp" : has("--localsend", "--default", "--devices", "-h", "--help") || !args.length ? "localsend" : "";
  if (!via) {
    if (process.stdin.isTTY && process.stdout.isTTY) {
      const rl = (await import("node:readline/promises")).createInterface({ input: process.stdin, output: process.stdout });
      const a = (await rl.question("\n  Send with (1) LocalSend or (2) WhatsApp? ")).trim().toLowerCase();
      rl.close();
      via = a === "1" || a.startsWith("l") ? "localsend" : a === "2" || a.startsWith("w") ? "whatsapp" : "";
    }
    if (!via) {
      console.log("\n  Where should it go? Ask the person, then run again with one of:\n    --localsend   to a phone or computer running LocalSend\n    --whatsapp    to a WhatsApp chat (yourself when --to is left out)\n");
      process.exit(1);
    }
  }
  const { cli } = await import(via === "whatsapp" ? "./whatsapp.ts" : "./localsend.ts");
  process.exit(await cli(args));
}

// `kaizen remember …` / `kaizen recall …`: global knowledge, see cli/knowledge.ts.
if (Bun.argv[2] === "remember" || Bun.argv[2] === "recall") {
  const { cli } = await import("./knowledge.ts");
  process.exit(cli(Bun.argv.slice(2)));
}

// `kaizen brain …`: the user's own notes, see cli/brain.ts.
if (Bun.argv[2] === "brain") {
  const { cli } = await import("./brain.ts");
  process.exit(await cli(Bun.argv.slice(3)));
}

// `kaizen backup …`: see cli/backup.ts.
if (Bun.argv[2] === "backup") {
  const { cli } = await import("./backup.ts");
  process.exit(await cli(Bun.argv.slice(3)));
}

// `kaizen model <stage>`: the model to pass on the Agent call for that stage's subagent,
// resolved from subagents.<stage> then subagents.model. `inherit`: pass none.
if (Bun.argv[2] === "model") {
  const { SUBAGENT_STAGES: STAGES, subagentModel } = await import("./state.ts");
  const { projectFromWorktree } = await import("./worktree.ts");
  const stage = Bun.argv[3] as (typeof STAGES)[number] | undefined;
  if (stage && !STAGES.includes(stage)) { console.log(`\n  usage: kaizen model [${STAGES.join(" | ")}]\n`); process.exit(1); }
  console.log(subagentModel(projectFromWorktree(process.cwd()), stage) ?? "inherit");
  process.exit(0);
}

// `kaizen preflight <run-id>`: the look at the repo before a push or merge (cli/preflight.ts).
// Exit 0 clean, 2 stopped: an agent then asks the user before landing.
if (Bun.argv[2] === "preflight") {
  const id = Bun.argv[3] ?? "";
  const { locate } = await import("./state.ts");
  const state = locate();
  if (!state || !id) { console.log("\n  usage: kaizen preflight <run-id>, in a project with .kaizen\n"); process.exit(1); }
  const { preflight, report, writePreflight } = await import("./preflight.ts");
  const p = await preflight(dirname(state), id);
  writePreflight(dirname(state), id, p, p.clean ? "clean" : "stopped");
  console.log(`\n${report(p)}\n${p.clean ? "" : "\n  Stopped: ask the user what to do (rebase first, wait for CI, land the other one first, go ahead anyway).\n  Only after go ahead: kaizen worktree land " + id + " --checked\n"}`);
  process.exit(p.clean ? 0 : 2);
}

if (Bun.argv[2] === "docs") {
  if (Bun.argv.length !== 4 || Bun.argv[3] !== "lint") { console.log("\n  kaizen docs lint\n"); process.exit(1); }
  const { locate } = await import("./state.ts");
  const { lintDocs, docsCost } = await import("./docs.ts");
  const state = locate();
  const gitRoot = Bun.which("git") ? Bun.spawnSync(["git", "rev-parse", "--show-toplevel"], { cwd: process.cwd(), windowsHide: true }) : null;
  const repo = gitRoot?.exitCode === 0 ? gitRoot.stdout.toString().trim() : "";
  const root = repo && existsSync(join(repo, ".kaizen")) ? repo : state ? dirname(state) : null;
  const problems = root ? lintDocs(root) : ["no kaizen project found"];
  console.log(problems.length ? `\n${problems.map((p) => `  ${p}`).join("\n")}\n\n  ${problems.length} docs lint finding(s)\n` : "\n  docs lint: clean\n");
  const cost = root && existsSync(join(root, ".kaizen", "notes", "Project", "Index.md")) ? docsCost(root) : null;
  if (cost) console.log(`  cost: Index ~${cost.index} tokens every session${cost.largest.name ? `; largest note ${cost.largest.name} ~${cost.largest.tokens} tokens` : ""}\n`);
  process.exit(problems.length ? 1 : 0);
}

if (Bun.argv[2] === "sources" || Bun.argv[2] === "gather" || Bun.argv[2] === "icebox") {
  const { locate, label } = await import("./state.ts");
  const src = await import("./sources.ts");
  const state = locate() ?? join(home, ".kaizen");
  // A source belongs to the project the command is run in; every answer names it.
  const where = c.dim(`project  ${label(state)}`);
  // An icebox "collection" was first called a board: both words work, and `board` is what is stored.
  if (Bun.argv[2] === "icebox" && (Bun.argv[3] === "collection" || Bun.argv[3] === "collections")) Bun.argv[3] = Bun.argv[3].replace("collection", "board");
  for (let i = 4; Bun.argv[2] === "icebox" && i < Bun.argv.length; i++) if (Bun.argv[i] === "--collection") Bun.argv[i] = "--board";
  const [, , cmd, op, url = "", ...rest] = Bun.argv;
  const line = (r: { url: string; ok: boolean; note: string }) => `  ${r.ok ? c.green("ok  ") : "fail"}  ${r.url}  ${c.dim(r.note)}`;
  const waiting = c.dim("  new requests wait in the icebox — kaizen icebox");
  try {
    if (cmd === "icebox" && (op === "promote" || op === "dismiss")) {
      // Ids only on the command line. The task's text, which an agent may have written
      // from outside text, comes from a file and never through a shell.
      const ids = url.split(",").map((i) => i.trim()).filter(Boolean);
      const at = rest.indexOf("--text-file");
      if (at >= 0 && !rest[at + 1]) { console.log("\n  --text-file needs a path\n"); process.exit(1); }
      const text = at >= 0 ? readFileSync(rest[at + 1]!, "utf8") : undefined;
      const why = op === "promote" ? src.promote(state, ids, text) : src.dismiss(state, ids);
      if (why) { console.log(`\n  ${why}\n`); process.exit(1); }
      console.log(`\n  ${op === "promote" ? "promoted to Tasks" : "dismissed"}: ${ids.join(", ")}\n  ${where}\n`);
    } else if (cmd === "icebox" && (op === "add" || op === "edit")) {
      // The text arrives from a file or stdin, never as a shell word an agent built from
      // what it read. The first line is the item, the rest its notes.
      const a = Bun.argv.slice(4), flags = new Map<string, string[]>(), words: string[] = [];
      for (let i = 0; i < a.length; i++) {
        const f = /^--(file|kind|board|client|tag)$/.exec(a[i]!)?.[1];
        if (!f) { words.push(a[i]!); continue; }
        if (a[i + 1] === undefined) { console.log(`\n  --${f} needs a value\n`); process.exit(1); }
        flags.set(f, [...(flags.get(f) ?? []), a[++i]!]);
      }
      const one = (f: string) => flags.get(f)?.at(-1);
      const id = op === "edit" ? words.shift() : undefined;
      if (op === "edit" && (!id || words.length)) { console.log("\n  kaizen icebox edit <id> --file <path>   (or the new text on stdin)\n"); process.exit(1); }
      if (one("board") && one("client")) { console.log("\n  --collection or --client, not both\n"); process.exit(1); }
      const raw = words.length ? words.join(" ") : one("file") ? readFileSync(one("file")!, "utf8") : process.stdin.isTTY ? "" : await Bun.stdin.text();
      const [first = "", ...more] = raw.replace(/\r\n/g, "\n").trim().split("\n");
      if (!first.trim()) { console.log("\n  kaizen icebox add [text] [--file <path>] [--kind client|finding|people] [--collection <name> | --client <name>] [--tag <tag>]...\n  the text as words, from --file, or on stdin\n"); process.exit(1); }
      if (op === "edit") {
        const why = src.editItem(state, id!, first, more.join("\n"));
        if (why) { console.log(`\n  ${why}\n`); process.exit(1); }
        console.log(`\n  edited: ${id}\n  ${where}\n`);
      } else {
        // A kind given from an agent's shell (Claude Code sets CLAUDECODE, a kaizen run KAIZEN_RUN_ID)
        // is the agent's call, not yours. Other agents' kinds read as yours.
        const agent = !!(process.env.CLAUDECODE || process.env.KAIZEN_RUN_ID);
        const r = await src.capture(state, { text: first, notes: more.join("\n"), kind: one("kind"), board: one("client") ?? one("board"), client: !!one("client"), tags: flags.get("tag") ?? [], by: agent ? "agent" : "me" });
        if ("why" in r) { console.log(`\n  ${r.why}\n`); process.exit(1); }
        const it = src.readIcebox(state).find((s) => s.id === r.id)!;
        console.log(`\n  added to the icebox: ${it.id}  [${src.KINDS[src.kindOf(it, src.readBoards(state))]}${it.board ? ` · ${it.board}` : ""}]  ${it.text}${it.link?.title ? `\n  ${c.dim(it.link.title)}` : ""}\n  ${where}\n`);
      }
    } else if (cmd === "icebox" && ["kind", "tag", "board", "snooze", "unsnooze"].includes(op ?? "")) {
      const ids = url.split(",").map((i) => i.trim()).filter(Boolean);
      const val = rest.join(" ");
      const why = op === "kind" ? src.setKind(state, ids, val.trim().toLowerCase())
        : op === "tag" ? src.setTags(state, ids, rest)
        : op === "board" ? src.setBoard(state, ids, val.trim() === "-" ? "" : val)
        : op === "snooze" ? src.snooze(state, ids, val)
        : src.unsnooze(state, ids);
      if (why) { console.log(`\n  ${why}\n  kaizen icebox kind <ids> client|finding|people · tag <ids> <tags> · collection <ids> <name | -> · snooze <ids> <1d|1w|1m|YYYY-MM-DD> · unsnooze <ids>\n`); process.exit(1); }
      console.log(`\n  ${op === "board" ? "collection" : op}: ${ids.join(", ")}\n  ${where}\n`);
    } else if (cmd === "icebox" && op === "boards") {
      // kaizen icebox collections [add <name> [--client] | rm <name>]  (also: boards)
      const [verb, ...nm] = Bun.argv.slice(4);
      if (verb === "add" || verb === "rm") {
        const client = nm.includes("--client"), name = nm.filter((w) => w !== "--client").join(" ");
        const why = verb === "add" ? src.saveBoard(state, name, client) : src.removeBoard(state, name);
        if (why) { console.log(`\n  ${why}\n`); process.exit(1); }
      } else if (verb) { console.log("\n  kaizen icebox collections [add <name> [--client] | rm <name>]\n"); process.exit(1); }
      const all = src.readIcebox(state), boards = src.readBoards(state);
      console.log(`\n  ${where}`);
      console.log(boards.length
        ? "\n" + boards.map((b) => `  ${b.name}${b.client ? c.dim("  client") : ""}  ${c.dim(`${all.filter((s) => s.status === "new" && s.board === b.name).length} waiting`)}`).join("\n") + "\n"
        : `\n  no collections yet ${c.dim("— kaizen icebox collections add <name> [--client]")}\n`);
    } else if (cmd === "icebox") {
      const all = src.readIcebox(state), boards = src.readBoards(state), now = Date.now();
      const fresh = all.filter((s) => s.status === "new" && !src.isSnoozed(s, now));
      const asleep = all.filter((s) => src.isSnoozed(s, now));
      const names = new Map(src.readSources(state).map((s) => [s.url, s.label || s.url]));
      // The id, then [Kind · board · #tags], then the source's category, the text and where it came from.
      const row = (s: (typeof all)[number]) => `  ${s.id}  [${[src.KINDS[src.kindOf(s, boards)] + (s.sorted && s.sorted !== "rules" ? "" : "?"), s.board, ...(s.tags ?? []).map((t) => "#" + t)].filter(Boolean).join(" · ")}]  [${s.category || "Uncategorised"}]  ${s.text}  ${c.dim(`(${names.get(s.source) ?? s.source})`)}${s.link?.title || s.link?.summary ? "\n            " + c.dim([s.link.title, s.link.summary && (s.link.summary.length > 160 ? s.link.summary.slice(0, 160) + "…" : s.link.summary)].filter(Boolean).join(" — ")) : ""}${s.notes ? "\n            " + c.dim(s.notes.replace(/\n/g, " · ")) : ""}`;
      console.log(`\n  ${where}  ${c.dim(`${fresh.length} waiting, ${asleep.length} snoozed, ${all.length - fresh.length - asleep.length} promoted or dismissed`)}`);
      console.log(fresh.length
        ? "\n" + fresh.map(row).join("\n") + "\n"
        : `\n  the icebox is empty ${c.dim("— kaizen icebox add, or kaizen gather")}\n`);
      if (asleep.length) console.log(c.dim("  snoozed:\n") + asleep.map((s) => c.dim(`  ${s.id}  until ${s.snoozed}  ${s.text}`)).join("\n") + "\n");
    } else if (cmd === "gather" && op === "--stdin") {
      // What an agent read from a link kaizen could not: one request per line, an
      // optional tab, then notes. Only for a link already listed.
      if (!src.readSources(state).some((s) => s.url === url)) { console.log(`
  not a listed source: ${url || "(no link given)"}
`); process.exit(1); }
      const items = (await Bun.stdin.text()).split("\n").filter((l) => l.trim()).map((l) => {
        const [text = "", ...notes] = l.split("\t");
        return { text, notes: notes.join(" ") };
      });
      console.log(line(src.record(state, url, src.ingest(state, url, items))) + "\n" + waiting);
    } else if (cmd === "gather" && op === "--posts") {
      // The posts of a social source, read through kaizen's browser, one per line with
      // a tab and its notes: what the agent picks from in /kaizen gather.
      if (!src.readSources(state).some((s) => s.url === url)) { console.log(`
  not a listed source: ${url || "(no link given)"}
`); process.exit(1); }
      const { readPosts, noteOf } = await import("./browser.ts");
      const r = await readPosts(url);
      if (!r.ok) { console.log(`\n  ${r.note}\n`); process.exit(1); }
      console.log(r.posts.map((p) => `${p.text.replace(/\s+/g, " ")}\t${noteOf(p)}`).join("\n"));
    } else if (cmd === "gather") {
      const results = await src.gatherAll(state);
      console.log(results.length ? results.map(line).join("\n") + "\n" + waiting : `\n  no sources yet ${c.dim("— kaizen sources add <link>")}\n`);
      if (results.some((r) => !r.ok)) process.exit(1);
    } else if (op === "add" || op === "rm") {
      const at = rest.indexOf("--category");
      const category = at >= 0 ? rest.splice(at, 2)[1] : undefined;
      const why = op === "add" ? src.addSource(state, url, rest.join(" "), category) : src.removeSource(state, url);
      if (why) { console.log(`\n  ${why}\n`); process.exit(1); }
      console.log(`\n  ${op === "add" ? "added" : "removed"} ${url}\n  ${where}\n`);
    } else {
      const list = src.readSources(state);
      console.log(`\n  ${where}`);
      console.log(list.length
        ? "\n" + list.map((s) => `  ${s.url}${s.label ? `  ${s.label}` : ""}${s.category ? c.dim(`  [${s.category}]`) : ""}\n    ${c.dim(s.last ? `${s.last.at.slice(0, 16).replace("T", " ")}  ${s.last.note}` : "not gathered yet")}`).join("\n") + "\n"
        : `\n  no sources yet ${c.dim("— kaizen sources add <link>")}\n`);
    }
  } catch (e) { console.log(`\n  ${(e as Error).message}\n`); process.exit(1); }
  process.exit(0);
}

// `kaizen issue [what happened]` opens kaizen's GitHub bug form with this machine's
// details filled in; `--env` only prints them.
if (Bun.argv[2] === "issue") {
  const { issueUrl, systemInfo } = await import("./state.ts");
  if (args.has("--env")) { console.log(systemInfo()); process.exit(0); }
  const what = Bun.argv.slice(3).join(" ");
  const url = issueUrl({ title: what.split("\n")[0], what });
  console.log(`\n  ${c.accent(url)}\n`);
  console.log(await openUrl(url)
    ? `  ${c.dim("Opened in your browser. Check it, then submit it on GitHub.")}\n`
    : `  ${c.dim("Open that link to file the issue.")}\n`);
  process.exit(0);
}

if (args.has("--version") || args.has("-v") || args.has("version")) {
  console.log(versionOf(dirname(import.meta.dir)));
  process.exit(0);
}

if (uninstall) { await removeEverything(); process.exit(0); }

// Everything kaizen put on this machine, in one place, so uninstalling needs no
// clone to read: the links are known by name, the rest by path. State (~/.kaizen
// and any project's .kaizen) is left alone unless --purge says otherwise, because
// it holds runs and decisions this program did not write.
async function removeEverything() {
  let purge = args.has("--purge") || args.has("--all");
  // Deleting someone's runs is not a thing to do on a typo, so ask unless the
  // answer already arrived as a flag.
  if (interactive && !purge) {
    const choice = await select("Uninstall kaizen", [
      { label: "Keep my runs and settings", hint: "removes the app, keeps ~/.kaizen and each project's .kaizen/", value: "keep" },
      { label: "Remove everything", hint: "also deletes runs, backlog, memory, settings and your brain (~/.kaizen/brain)", value: "all" },
      { label: "Cancel", hint: "change nothing", value: "cancel" },
    ]);
    if (choice === "cancel") { console.log(`\n  ${c.dim("Nothing removed.")}\n`); return; }
    purge = choice === "all";
  }
  const gone: string[] = [];
  const stuck: string[] = [];
  const kept: string[] = [];
  const drop = (p: string) => {
    if (!existsSync(p) && !isLink(p)) return;
    // Windows refuses to delete a file another process holds open, and a silent
    // failure here would read as a clean uninstall that removed nothing.
    // A link goes as a link: a recursive delete aimed at a junction can walk into
    // the clone it points at.
    try { if (isLink(p)) removeLink(p); else rmSync(p, { recursive: true, force: true }); gone.push(tilde(p)); }
    catch { stuck.push(tilde(p)); }
  };

  // A --project install puts links in the project folder, and on Windows those
  // projects live on other drives entirely. Every project kaizen knows about is
  // checked, plus whatever a drive-wide scan turns up.
  const { knownProjects, searchRoots, findProjects } = await import("./state.ts");
  // Loaded now: the launcher runs this file from ~/kaizen, which is deleted below.
  const { removeSessionHook } = await import("./knowledge.ts");
  const { disconnect } = await import("./brain.ts");
  const { removeTimer } = await import("./backup.ts"), { removeUpdateTimer } = await import("./brain-update.ts");
  step("looking for project installs");
  const roots = [home, process.cwd(), ...knownProjects(),
    ...searchRoots([process.cwd()]).flatMap((r) => findProjects(r))]
    .filter((d, i, all) => all.indexOf(d) === i);

  for (const root of roots) {
    for (const a of AGENTS) {
      for (const n of SKILLS) drop(join(root, a.dir, "skills", basename(n)));
      // An old name is only ours while it is still a link; a real folder there is the user's.
      for (const n of RENAMED_SKILLS) if (isLink(join(root, a.dir, "skills", n))) drop(join(root, a.dir, "skills", n));
      for (const sub of ["agents", "commands"]) {
        const dir = join(root, a.dir, sub);
        try {
          for (const f of readdirSync(dir)) {
            if (f.startsWith("kaizen-") && f.endsWith(".md")) drop(join(dir, f));
          }
        } catch { /* no such directory */ }
      }
    }
  }

  // KAIZEN_HOME can point anywhere, a development checkout included, and deleting
  // that takes .git and every uncommitted edit with it. Only ~/kaizen is deleted,
  // and only as kaizen left it: its own clone with a clean tree, or the copy made
  // without git. Anything else is named and left for its owner. The path is compared
  // as written, so a KAIZEN_HOME that reaches ~/kaizen through a link is refused too.
  // A clone holds no ignored files unless someone used it (.kaizen/ is ignored), and
  // no commits that are not on a remote.
  const install = process.env.KAIZEN_HOME || join(home, "kaizen");
  const git = async (...a: string[]) => {
    try { return (await Bun.$`git -C ${install} ${a}`.quiet().text()).trim(); } catch { return null; }
  };
  const repo = (u: string | null) => u?.replace(/\/+$/, "").replace(/\.git$/, "");
  const why = !existsSync(install) ? ""
    : resolve(install) !== join(home, "kaizen") ? "KAIZEN_HOME is not ~/kaizen"
    : !existsSync(join(install, ".git")) ? (existsSync(join(install, "cli", "install.ts")) ? "" : "not a kaizen install")
    : repo(await git("remote", "get-url", "origin")) !== repo(REPO_URL) ? "a git checkout of another repository"
    : (await git("status", "--porcelain", "--ignored")) !== "" ? "a git checkout with local changes or ignored files"
    : (await git("rev-list", "--branches", "--not", "--remotes")) !== "" ? "a git checkout with commits not pushed" : "";
  if (why) kept.push(`${tilde(install)} ${c.dim(`(${why}; delete it yourself if it is only kaizen)`)}`);
  else drop(install);
  drop(join(process.env.BUN_INSTALL ?? join(home, ".bun"), "bin", "kaizen.cmd"));
  drop(join(home, ".local", "bin", "kaizen"));
  {
    if (removeSessionHook(join(home, ".claude", "settings.json"))) gone.push("the kaizen recall hook in ~/.claude/settings.json");
    for (const f of disconnect()) gone.push(`the brain pointer in ${tilde(f)}`);
    if (removeTimer()) gone.push("the backup timer (the backups themselves stay where they are)");
    if (removeUpdateTimer()) gone.push("the brain update timer");
  }
  await clearBunxCache();

  if (purge) {
    drop(join(home, ".kaizen"));
    drop(join(process.cwd(), ".kaizen"));
  }

  console.log(`\n  ${c.bold("Uninstalled")}`);
  for (const p of gone) console.log(`  ${c.dim("removed  " + p)}`);
  for (const p of kept) console.log(`  ${c.dim("kept     ")}${p}`);
  if (!gone.length && !stuck.length && !kept.length) console.log(`  ${c.dim("nothing left to remove")}`);
  if (stuck.length) {
    console.log(`\n  ${c.bold("could not remove")} ${c.dim("— close any dashboard or agent still using these, then run it again")}`);
    for (const p of stuck) console.log(`  ${c.dim(p)}`);
  }
  console.log(purge
    ? `\n  ${c.dim("Runs and settings deleted too.")}\n`
    : `\n  ${c.dim("Runs and settings kept in")} ${c.accent(tilde(join(home, ".kaizen")))}${c.dim(" — add --purge to delete them.")}\n`);
  console.log(`  ${c.dim("The CLAUDE.md / AGENTS.md line in each project is left for you to remove.")}\n`);
}

// A dangling symlink fails existsSync, and a stale link is exactly what wants
// removing here.
function isLink(p: string) {
  try { return lstatSync(p).isSymbolicLink(); } catch { return false; }
}

// Removes the link itself, never what it points at. A Windows junction is a
// directory to unlink(), so rmdir() is the fallback; neither one recurses.
function removeLink(p: string) {
  try { unlinkSync(p); } catch { rmdirSync(p); }
}

// Setup only wires the board to the phone; it installs nothing, so no agent is needed.
if (args.has("setup")) {
  await runSetup();
  process.exit(0);
}

// Returns true once an agent is installed and found, so the kaizen install goes on.
async function noAgent(): Promise<boolean> {
  console.log(`  ${c.bold("No AI coding agent found on this machine.")}\n`);
  console.log(`  ${c.dim("kaizen is a workflow that an agent runs — it plans, you approve, it builds,")}`);
  console.log(`  ${c.dim("and a second agent reviews. So an agent has to be installed first.")}\n`);

  const list = () => {
    for (const a of AGENTS) console.log(`    ${a.name.padEnd(14)} ${a.docs}`);
    console.log(`\n  ${c.dim("Install one, then run this again.")}`);
  };
  if (!interactive) { list(); return false; }

  const pick = await select("Which one would you like to install?", [
    ...AGENTS.map((a) => ({ label: a.name, hint: a.docs, value: a as (typeof AGENTS)[number] | null })),
    { label: "None of these — just show me the list", hint: "", value: null },
  ]);
  if (!pick) { list(); return false; }

  const docs = async (why = "") => {
    if (why) console.log(`  ${why}`);
    console.log(`  ${c.bold(pick.name)}`);
    console.log(`  ${c.accent(pick.docs)}\n`);
    const opened = await openUrl(pick.docs);
    console.log(opened
      ? `  ${c.dim("Opened in your browser. Install it, then run")} ${c.accent("kaizen")} ${c.dim("again.")}`
      : `  ${c.dim("Open that page to install it, then run")} ${c.accent("kaizen")} ${c.dim("again.")}`);
    return false;
  };

  const win = process.platform === "win32";
  const cmd = pick.install?.[win ? "win32" : "posix"];
  if (!cmd) return docs();
  if (cmd.startsWith("npm ") && !Bun.which("npm")) return docs(c.dim(`${pick.name} installs with npm, which needs Node.js: https://nodejs.org`));

  console.log(`\n  ${c.dim("Official installer:")} ${c.accent(cmd)}`);
  if (!(await select(`Install ${pick.name} now?`, [
    { label: "Yes", hint: "run the command above", value: true },
    { label: "No", hint: "open the docs page instead", value: false },
  ]))) return docs();

  // ponytail: sh/powershell straight from the vendor's one-liner; no sudo, a failure falls back to the docs.
  const code = Bun.spawnSync(win ? ["powershell", "-NoProfile", "-Command", cmd] : ["sh", "-c", cmd],
    { stdio: ["inherit", "inherit", "inherit"] }).exitCode;
  addInstallerBins();
  onPath = detect();
  const bin = Bun.which(pick.cmd, { PATH: process.env.PATH });
  if (code !== 0 || !bin) {
    return docs(code !== 0
      ? `${c.bold("The install did not finish")} ${c.dim(`(exit ${code}).`)}`
      : `${c.bold(`${pick.name} installed, but`)} ${c.accent(pick.cmd)} ${c.bold("is not on PATH yet.")} ${c.dim("Open a new terminal and run kaizen again.")}`);
  }
  step(`installed ${pick.name}`);

  if (await select(`Start ${pick.name} now to sign in?`, [
    { label: "Yes", hint: "exit the agent once you are signed in, and kaizen carries on", value: true },
    { label: "Later", hint: `run ${pick.cmd} yourself before your first run`, value: false },
  ])) Bun.spawnSync([bin], { stdio: ["inherit", "inherit", "inherit"] });
  console.log();
  return true;
}

// The vendors' installers drop the binary in a folder the running shell may not have
// on PATH yet; add the usual ones so Bun.which sees the new agent.
function addInstallerBins() {
  const dirs = [join(home, ".local", "bin"), join(home, ".opencode", "bin")];
  if (Bun.which("npm")) {
    try {
      const prefix = Bun.spawnSync(["npm", "prefix", "-g"]).stdout.toString().trim();
      if (prefix) dirs.push(process.platform === "win32" ? prefix : join(prefix, "bin"));
    } catch {}
  }
  const sep = process.platform === "win32" ? ";" : ":";
  const have = (process.env.PATH ?? "").split(sep);
  process.env.PATH = [...dirs.filter((d) => existsSync(d) && !have.includes(d)), ...have].join(sep);
}

// Best effort: a headless box or a locked-down desktop has no opener, and the URL
// is printed either way.
async function openUrl(url: string) {
  // `start` is a cmd builtin, not a program, so it has to go through cmd.
  if (process.platform === "win32") {
    try { const { cmdExe } = await import("./state.ts"); await Bun.$`${cmdExe()} /c start "" ${url}`.quiet(); return true; } catch { return false; }
  }
  const opener = process.platform === "darwin" ? "open" : "xdg-open";
  if (!Bun.which(opener)) return false;
  try { await Bun.$`${opener} ${url}`.quiet(); return true; } catch { return false; }
}

async function runSetup() {
  const s = await import("./setup.ts");
  if (!process.stdin.isTTY) { console.log(s.manual()); return; }
  await s.setup({ select, c, ask: (q) => prompt(q) });
}

if (wantSettings) {
  const { settings, setSetting } = await import("./settings.ts");
  // `kaizen settings preset <name>` applies the whole bundle, for agents; no screen.
  const [, sub, value] = Bun.argv.slice(2).filter((a) => !a.startsWith("-"));
  if (sub === "preset") {
    const r = setSetting(await resolveRepoQuietly(), "preset", value ?? "");
    if ("error" in r) { console.error(r.error); process.exit(1); }
    console.log(`preset: ${value}`);
    process.exit(0);
  }
  await settings(await resolveRepoQuietly());
  process.exit(0);
}

// A run's own branch and worktree: `start` makes them before the build, `land` pushes
// and merges them at the final approval. Run from the project folder.
if (args.has("worktree")) {
  const [, verb = "", id = ""] = Bun.argv.slice(2).filter((a) => !a.startsWith("-"));
  const { locate } = await import("./state.ts");
  const { startWorktree, landRun, adoptWorkspace, linkTerm } = await import("./worktree.ts");
  const state = locate();
  if (!state || (verb !== "start" && verb !== "land")) { console.log("\n  usage: kaizen worktree start [--default] | land [--checked] <run-id>, in a project with .kaizen\n"); process.exit(1); }
  const project = dirname(state);
  // Started inside another workspace of the project (a board worktree): the run is placed there.
  // --default is a side run: its own worktree off the default branch, never another run's folder.
  const side = args.has("--default");
  // Landing looks at the rest of the repo first; --checked is the user's go-ahead after a stop.
  if (verb === "land") {
    const { preflight, report, writePreflight } = await import("./preflight.ts");
    const p = await preflight(project, id);
    writePreflight(project, id, p, p.clean ? "clean" : args.has("--checked") ? "go ahead (user)" : "stopped");
    if (!p.clean && !args.has("--checked")) {
      console.log(`\n${report(p)}\n\n  Stopped before landing; nothing was pushed or merged. Ask the user, then after a go-ahead: kaizen worktree land ${id} --checked\n`);
      process.exit(2);
    }
  }
  const r = verb === "start" ? (side ? null : adoptWorkspace(project, id, process.cwd())) ?? startWorktree(project, id, side) : landRun(project, id, process.env.KAIZEN_TERM);
  // A side run never relinks the asking terminal: it stays with the run it was on.
  if (r.ok && verb === "start" && !side) linkTerm(state, process.env.KAIZEN_TERM, id);
  if ("warn" in r && r.warn) console.log(`\n  warning: ${r.warn}`);
  console.log(r.ok ? `\n  ${verb === "start" ? `worktree ready: ${(r as { path: string }).path}` : `landed by ${(r as { how: string }).how}`}\n` : `\n  ${r.why}\n`);
  process.exit(r.ok ? 0 : 1);
}

// A worktree run's second agent. `start` exits 3 for "build here": no board, or none answered.
if (args.has("handoff")) {
  const [, verb = "", first = ""] = Bun.argv.slice(2).filter((a) => !a.startsWith("-"));
  const { projectFromWorktree } = await import("./worktree.ts");
  const h = await import("./handoff.ts");
  // A worktree holds committed .kaizen spec copies, never the run: always the project's own.
  const state = join(projectFromWorktree(process.cwd()), ".kaizen");
  const usage = () => { console.log('\n  usage: kaizen handoff start <run-id> | done | blocked "<reason>"\n'); process.exit(1); };
  if (verb === "start") {
    if (!first) usage();
    const asked = h.request(state, first, process.env.KAIZEN_TERM);
    if (!asked || !(await h.awaitBoard(state, first))) { console.log("\n  no board terminal to hand to: build here, in the worktree\n"); process.exit(3); }
    console.log("\n  handed off: end your turn, the board wakes you when it ends\n");
    process.exit(0);
  }
  const id = process.env.KAIZEN_RUN_ID;
  if ((verb !== "done" && verb !== "blocked") || !id) usage();
  const why = h.finish(state, id!, verb as "done" | "blocked", verb === "blocked" ? first : undefined);
  console.log(why ? `\n  ${why}\n` : `\n  handoff ${verb}\n`);
  process.exit(why ? 1 : 0);
}

// Deleting runs is a job for code with a test, not for an agent with `rm`. Lists by
// default; --yes is what deletes.
if (args.has("prune")) {
  const { locate, pruneRuns, pruneSessions } = await import("./state.ts");
  const { listSettings } = await import("./settings.ts");
  const state = locate();
  if (!state) { console.log("\n  no .kaizen here\n"); process.exit(1); }
  const keep = Number(listSettings(await resolveRepoQuietly()).rows.find((r) => r.key === "state.keep_runs")?.value) || 20;
  const apply = args.has("--yes");
  // Records first: run deletion would orphan more of them, and the listing must match what --yes deletes.
  const records = pruneSessions(state, apply).length;
  const gone = pruneRuns(state, keep, apply);
  console.log(gone.length
    ? `\n  ${apply ? "pruned" : "would prune"} ${gone.length} finished run(s), keeping the newest ${keep}:\n${gone.map((g) => `    ${g.id}${g.rescued ? c.dim(`  ${g.rescued} open item(s) ${apply ? "moved" : "to move"} to backlog.md`) : ""}`).join("\n")}\n${apply ? "" : `\n  ${c.dim("nothing deleted — run:")} ${c.accent("kaizen prune --yes")}\n`}`
    : `\n  nothing to prune ${c.dim(`(${keep} finished runs are kept)`)}\n`);
  if (records) console.log(`  ${apply ? "pruned" : "would prune"} ${records} dead launch record(s) older than a week${apply ? "" : ` ${c.dim("— run:")} ${c.accent("kaizen prune --yes")}`}\n`);
  process.exit(0);
}

// `kaizen chat`: Home's chat in a small window over the desktop, like Hermes's HUD.
// Bind it to a hotkey: run again while the window is open and it closes.
if (Bun.argv[2] === "chat") {
  const at = Bun.argv.indexOf("--port");
  const port = at !== -1 ? Number(Bun.argv[at + 1]) || 7420 : 7420;
  const url = `http://127.0.0.1:${port}/`;
  const { current } = await import("./web.ts");
  if (!(await current(url))) await Bun.spawn([process.execPath, Bun.main, "web", "--daemon", "--no-open", "--port", String(port)], { stdout: "ignore", stderr: "inherit" }).exited;
  // Chromium on Wayland ignores --class: the app window's class comes from the URL.
  const isChat = (c: any) => c.class === "kaizen-chat" || String(c.class).startsWith("chrome-127.0.0.1__popup");
  const hypr = !!process.env.HYPRLAND_INSTANCE_SIGNATURE && !!Bun.which("hyprctl");
  const clients = async (): Promise<any[]> => hypr ? await Bun.$`hyprctl clients -j`.quiet().nothrow().json().catch(() => []) : [];
  if (hypr) {
    const { listSettings, bindChatHotkey } = await import("./settings.ts");
    const keys = listSettings(dirname(import.meta.dir)).rows.find((r) => r.key === "board.chat_hotkey")?.value;
    if (keys) bindChatHotkey(String(keys), undefined, true);
  }
  const open = (await clients()).find(isChat);
  // Where the window was left, so the next one opens there.
  const spot = join(home, ".kaizen", "chat-window.json");
  // --show only opens (the board's Pop out), --close only closes (the popup's Back);
  // plain `kaizen chat` toggles, for a hotkey.
  if (open && Bun.argv.includes("--show")) {
    await Bun.$`hyprctl dispatch ${`hl.dsp.focus({ window = "address:${open.address}" })`}`.quiet().nothrow();
    process.exit(0);
  }
  if (!open && Bun.argv.includes("--close")) process.exit(0);
  if (open) {
    try { writeFileSync(spot, JSON.stringify({ x: open.at[0], y: open.at[1] })); } catch {}
    try { process.kill(open.pid, "SIGTERM"); } catch {}
    process.exit(0);
  }
  // A see-through WebKitGTK window when python3 has it; Chromium paints a background.
  const ci = Bun.argv.indexOf("--chat"), chatId = ci !== -1 ? Bun.argv[ci + 1] ?? "" : "";
  const page = `${url}popup${/^[\w.-]+$/.test(chatId) ? `?chat=${chatId}` : ""}`;
  const shell = join(import.meta.dir, "chat-window.py");
  const py = Bun.which("python3");
  const bin = ["chromium", "chromium-browser", "google-chrome", "google-chrome-stable", "microsoft-edge", "brave", "brave-browser"].map((b) => Bun.which(b)).find(Boolean);
  const cmd = py && Bun.spawnSync([py, shell, "--check"], { stdout: "ignore", stderr: "ignore" }).exitCode === 0 ? [py, shell, page]
    // Its own profile, so it is its own process: closing it never takes the browser along.
    : bin ? [bin, `--app=${page}`, `--user-data-dir=${join(home, ".kaizen", "chat-window")}`, "--window-size=420,600"] : null;
  if (!cmd) { console.log(`  no Chromium-based browser found; open ${url}popup instead`); process.exit(1); }
  Bun.spawn(cmd, { stdin: "ignore", stdout: "ignore", stderr: "ignore", detached: true }).unref();
  if (hypr) {
    let win: any;
    for (let i = 0; i < 50 && !(win = (await clients()).find(isChat)); i++) await Bun.sleep(100);
    if (win) {
      // Hyprland 0.55+ on a Lua config reads dispatch as Lua; older ones want the classic words.
      const w = `address:${win.address}`;
      const mon = (await Bun.$`hyprctl monitors -j`.quiet().nothrow().json().catch(() => [])).find((m: any) => m.id === win.monitor);
      let x = mon ? mon.x + Math.round(mon.width / mon.scale) - 440 : 100, y = mon ? mon.y + Math.round(mon.height / mon.scale) - 640 : 100;
      // The saved spot, while it is still on a connected monitor.
      const was = (() => { try { return JSON.parse(readFileSync(spot, "utf8")); } catch { return null; } })();
      const mons: any[] = await Bun.$`hyprctl monitors -j`.quiet().nothrow().json().catch(() => []);
      if (Number.isFinite(was?.x) && Number.isFinite(was?.y) && mons.some((m) => was.x >= m.x && was.y >= m.y && was.x < m.x + m.width / m.scale && was.y < m.y + m.height / m.scale)) ({ x, y } = was);
      const steps = [
        [`hl.dsp.window.float({ action = "enable", window = "${w}" })`, `setfloating ${w}`],
        [`hl.dsp.window.pin({ action = "enable", window = "${w}" })`, `pin ${w}`],
        // No border, rounding or shadow: only the bubbles show.
        [`hl.dsp.window.set_prop({ prop = "no_shadow", value = "1", window = "${w}" })`, `setprop ${w} no_shadow 1`],
        [`hl.dsp.window.set_prop({ prop = "border_size", value = "0", window = "${w}" })`, `setprop ${w} border_size 0`],
        [`hl.dsp.window.resize({ x = 420, y = 600, window = "${w}" })`, `resizewindowpixel exact 420 600,${w}`],
        [`hl.dsp.window.move({ x = ${x}, y = ${y}, window = "${w}" })`, `movewindowpixel exact ${x} ${y},${w}`],
      ];
      for (const [lua, legacy] of steps)
        if ((await Bun.$`hyprctl dispatch ${lua}`.quiet().nothrow().text()).trim() !== "ok") await Bun.$`hyprctl dispatch ${legacy.split(" ")}`.quiet().nothrow();
    }
  }
  process.exit(0);
}

if (wantWeb) {
  if (args.has("--shortcut")) { const { shortcut } = await import("./web.ts"); console.log(`\n  kaizen web shortcut  ${await shortcut()}\n`); process.exit(0); }
  const at = Bun.argv.indexOf("--port");
  const port = at !== -1 ? Number(Bun.argv[at + 1]) || undefined : undefined;
  const url = `http://127.0.0.1:${port ?? 7420}/`;
  const pidFile = join(home, ".kaizen", "web.pid");

  if (args.has("--stop")) {
    // The pid file only knows a --daemon; a board started from the shortcut or a
    // terminal has none, so also ask the OS what listens on the port.
    const recorded = existsSync(pidFile) ? Number(readFileSync(pidFile, "utf8")) : NaN;
    const { pidOnPort } = await import("./state.ts");
    const listening = await pidOnPort(port ?? 7420);
    const pids = [...new Set([recorded, listening].filter((p): p is number => Number.isFinite(p) && p > 0))];
    if (!pids.length) { console.log("  nothing running on the kaizen web port"); process.exit(0); }
    for (const pid of pids) {
      try { process.kill(pid, "SIGTERM"); console.log(`  stopped kaizen web (pid ${pid})`); }
      catch { console.log(`  pid ${pid} already gone`); }
    }
    rmSync(pidFile, { force: true });
    process.exit(0);
  }

  // On Windows a board in the foreground shares its console with every child it
  // starts and Ctrl+C on kaizen.cmd asks "Terminate batch job (Y/N)?", so there a
  // bare `kaizen web` detaches like the shortcut; --foreground keeps it here.
  if (args.has("--daemon") || (process.platform === "win32" && !args.has("--foreground"))) {
    // The daemon is this same command, detached, with the browser left to us:
    // ignored stdio is what lets it outlive the terminal.
    // A board running an older kaizen is not "already running": the child finds
    // it on the port and replaces it (web() in web.ts).
    const { current } = await import("./web.ts");
    if (await current(url)) {
      console.log(`  kaizen web already running at ${url}`);
    } else {
      const argv = Bun.argv.slice(2).filter((a) => a !== "--daemon" && a !== "--no-open");
      const child = Bun.spawn([process.execPath, Bun.main, ...argv, "--no-open", "--foreground"], {
        detached: true, stdio: ["ignore", "ignore", "ignore"], windowsHide: true,
      });
      child.unref();
      mkdirSync(dirname(pidFile), { recursive: true });
      writeFileSync(pidFile, String(child.pid));
      for (let i = 0; i < 30 && !(await current(url)); i++) await Bun.sleep(100);
      if (!(await current(url))) { console.log(`  kaizen web did not come up on ${url}`); process.exit(1); }
      console.log(`\n  kaizen web  ${url}  (pid ${child.pid}, detached)`);
      console.log(`  kaizen web --stop to stop it\n`);
    }
    if (!args.has("--no-open")) await (await import("./web.ts")).openApp(url);
    process.exit(0);
  }

  const { web } = await import("./web.ts");
  await web(await resolveRepoQuietly(), { port, open: !args.has("--no-open") });
  process.exit(0);
}

// Nothing to install into. kaizen is a workflow an agent runs; on its own it does
// nothing, so send them to the agent first rather than laying out files no reader
// will ever load. Only the install and the bare dashboard below are guarded: every
// subcommand above (worktree, handoff, prune, chat…) runs without an agent, since an agent
// script must never get this and exit 0 having done nothing (CI has none). The board is
// exempt too: it starts with no agent and its own setup helps pick one (the desktop app
// on a fresh machine runs exactly this).
if (!found(home).length && !args.has("--force") && !wantSettings && !wantWeb) {
  if (!(await noAgent())) process.exit(0);
}

// Bare `kaizen` on a machine where it is already installed is not an install --
// show what the project is doing instead, and offer the things you would have
// opened a terminal for.
if (interactive && !upgrade && Bun.argv.length === 2) {
  const repoDir = await resolveRepoQuietly();
  // `bunx kaizen-agent@1.4.0` on a machine that already has an older copy is a
  // request to install that version, not to open the dashboard the old one links
  // to -- opening it would hand the upgrade back to the very installer being
  // replaced. Only skip to the dashboard when the two are the same version.
  const running = dirname(import.meta.dir);
  const stale = running !== repoDir && versionOf(running) !== versionOf(repoDir);
  if (!stale) {
    const here = found(home);
    const linked = here.length > 0 && here.every((a) =>
      ON_SKILLS.every((n) => existsSync(join(home, a.dir, "skills", basename(n)))));
    if (linked) {
      const { dashboard } = await import("./dashboard.ts");
      await dashboard(repoDir, here.map((a) => a.name), async (action) => {
        if (action === "settings") {
          const { settings } = await import("./settings.ts");
          await settings(repoDir, false);
        } else if (action === "upgrade") {
          return await runUpgrade(repoDir);
        } else if (action === "init") {
          const out = await Bun.$`bun run ${join(repoDir, "cli/install.ts")} --yes`.text();
          return clean(out);
        }
      });
      process.exit(0);
    }
  }
}

// A board on Windows hands its Update here and exits: Windows will not rename
// ~/kaizen while that board holds files in it. Wait for it to go, and bring a board
// back on its port however the upgrade ends (finish()).
const argAt = (flag: string) => { const i = Bun.argv.indexOf(flag); return i === -1 ? NaN : Number(Bun.argv[i + 1]); };
if (upgrade && argAt("--wait") > 0) {
  for (let i = 0; i < 100; i++) {
    try { process.kill(argAt("--wait"), 0); await Bun.sleep(200); } catch { break; }
  }
}
if (upgrade) await clearBunxCache();

// Upgrade means the newest release on npm, whatever the install on disk is: a clone
// with local edits used to fail its pull and still report "Up to date". The npm
// package's own installer replaces the install (see resolveRepo), so hand it over.
if (upgrade) {
  const dest = installDir();
  const now = versionOf(dest);
  const why = await devCheckout(dest);
  if (why) {
    console.log(`\n  ${c.bold("Not upgraded")}  ${c.dim(`${tilde(dest)} is ${why}; update it with git`)}\n`);
    finish(1);
  }
  const latest = await npmLatest();
  if (!latest) {
    console.log(`\n  ${c.bold("Not upgraded")}  ${c.dim(`could not reach npm (kaizen ${now})`)}\n`);
    finish(1);
  }
  if (latest === now) {
    console.log(`\n  ${c.bold("Up to date")}${c.dim(`  —  kaizen ${now}`)}\n`);
    finish(0);
  }
  step(`fetching kaizen ${latest} from npm`);
  // --force so a stale package manifest cannot resolve the version away, and the
  // failure is printed rather than swallowed.
  const r = await Bun.$`${process.execPath} x --force kaizen-agent@${latest} --yes`.quiet().nothrow();
  const out = clean(r.stdout.toString() + r.stderr.toString()).filter((l) => l.trim());
  const after = versionOf(dest);
  // The new installer's banner and first-install "Next" steps are noise here: show
  // its step lines, or everything when it failed so the error is not hidden.
  const shown = after === latest ? out.filter((l) => /^\s*(\+|skip)\s/.test(l)) : out;
  for (const l of shown) console.log(l.startsWith("  ") ? l : `  ${l}`);
  // The installer exits 1 when it skipped a link (an agent file the user owns), which
  // is not a failed upgrade: the version on disk is what decides.
  if (after !== latest) {
    console.log(`\n  ${c.bold(`could not install kaizen ${latest}`)}`);
    // npm names a new version before it serves it (its review takes minutes).
    console.log(`  ${c.dim("npm may still be publishing it: try again in a few minutes, or run")} ${c.accent(`bunx kaizen-agent@${latest}`)}\n`);
    finish(1);
  }
  console.log(`\n  ${c.bold("Upgraded")}  ${c.dim(now)} → ${c.green(after)}\n  ${c.dim("Restart Claude Code to pick up any new slash commands.")}\n`);
  finish(0);
}
if (!check && !upgrade) await welcome();

async function welcome() {
  console.log(banner());
  console.log(`  ${c.dim("A staged workflow for AI agents: plan, you approve, build, independent review.")}\n`);
  if (interactive) await anyKey();
}

// A pause before anything touches the filesystem, and the place to back out.
async function anyKey() {
  const { stdin, stdout } = process;
  stdout.write(`  ${c.dim("Press")} ${c.accent("Enter")} ${c.dim("to install, or")} ${c.accent("Ctrl-C")} ${c.dim("to leave")}`);
  stdin.setRawMode(true);
  stdin.resume();
  await new Promise<void>((resolve) => {
    const onData = (chunk: Buffer) => {
      if (chunk.toString().includes("\x03")) { stdout.write("\n\n  nothing installed\n"); process.exit(130); }
      stdin.off("data", onData);
      resolve();
    };
    stdin.on("data", onData);
  });
  stdin.setRawMode(false);
  stdin.pause();
  stdout.write("\r\x1b[2K");
}

const repo = await resolveRepo();
// Global unless asked otherwise; the project and the preset are `kaizen setup`'s questions.
const root = args.has("--project") ? process.cwd() : home;
// null means "leave the config alone": answering for the user would overwrite their preset.
const presetChoice: PresetName | null = presetArg;
const targets = found(root);

// ---------------------------------------------------------------- repo

// Settings only needs the clone's default config, not a pull.
async function resolveRepoQuietly() {
  const here = dirname(import.meta.dir);
  if (existsSync(join(here, ".git"))) return here;
  return process.env.KAIZEN_HOME || join(home, "kaizen");
}

async function resolveRepo() {
  const here = dirname(import.meta.dir);
  const dest = installDir();
  // Running from a checkout (development, or the launcher's old clone): link it as is.
  if (existsSync(join(here, ".git"))) return here;
  // Running from an npm package: that package is the version wanted, so it replaces
  // whatever ~/kaizen holds -- local edits included -- rather than a pull that any
  // edit makes fail. The previous install is kept as <dest>.old, one deep.
  if (here !== dest && existsSync(dest)) {
    const why = await devCheckout(dest);
    if (why) {
      step(`kept ${tilde(dest)} ${c.dim(`(${why}; not replaced)`)}`);
      return dest;
    }
    const fresh = `${dest}.new`, old = `${dest}.old`;
    rmSync(fresh, { recursive: true, force: true });
    cpSync(here, fresh, { recursive: true, dereference: true, filter: (src) => basename(src) !== "node_modules" });
    rmSync(old, { recursive: true, force: true });
    // Windows refuses to move a folder a running kaizen still holds open (kaizen
    // upgrade itself runs from it). Copy over it in place instead; files the new
    // version dropped stay behind, which is harmless.
    try { renameSync(dest, old); } catch {
      try {
        cpSync(fresh, dest, { recursive: true, force: true });
      } catch {
        rmSync(fresh, { recursive: true, force: true });
        step(`kept ${tilde(dest)} ${c.dim("(in use; close kaizen and any dashboard, then run bunx kaizen-agent@latest)")}`);
        return dest;
      }
      rmSync(fresh, { recursive: true, force: true });
      step(`updated ${tilde(dest)} in place to kaizen ${versionOf(dest)} ${c.dim("(folder in use, so not swapped)")}`);
      return dest;
    }
    renameSync(fresh, dest);
    step(`replaced ${tilde(dest)} with kaizen ${versionOf(dest)} ${c.dim(`(previous install kept in ${tilde(old)})`)}`);
    return dest;
  }
  if (here === dest) return dest;

  // The bunx download already holds everything a clone would, so copy it in place, git or not. A clone was the
  // repository's newest commit rather than the release asked for, and the desktop app never updates a git checkout,
  // so its agents' skills stayed behind the app. Upgrades come from `kaizen upgrade` (the npm package) instead.
  step(`copying into ${tilde(dest)}${existsSync(dest) ? c.dim(" (over the copy already there)") : ""}`);
  cpSync(here, dest, {
    recursive: true, dereference: true,
    filter: (src) => basename(src) !== "node_modules",
  });
  return dest;
}

// ---------------------------------------------------------------- linking

function dirEntries(sub: string) {
  return readdirSync(join(repo, sub))
    .filter((f) => f.startsWith("kaizen-") && f.endsWith(".md"))
    .map((f) => join(repo, sub, f));
}

const links = targets.flatMap((a) => [
  ...skillsToLink(SKILLS, skillsOff(homedir()), resolve(a.dir) === resolve(home, basename(a.dir)), HELD).map((n) => [join(repo, "skills", n), join(a.dir, "skills")] as const),
  ...(a.full ? [
    ...dirEntries("agents").map((f) => [f, join(a.dir, "agents")] as const),
    ...dirEntries("commands").map((f) => [f, join(a.dir, "commands")] as const),
  ] : []),
]);

const isWindows = process.platform === "win32";

// Windows only hands out file symlinks to an admin or a Developer Mode box, so
// there the link is a directory junction (allowed for everyone) or, for a plain
// file, a copy that is refreshed whenever the source moves ahead.
function makeLink(src: string, dest: string) {
  if (!isWindows) { symlinkSync(src, dest); return; }
  if (statSync(src).isDirectory()) { symlinkSync(src, dest, "junction"); return; }
  copyFileSync(src, dest);
}

function sameFile(a: string, b: string) {
  try { return readFileSync(a).equals(readFileSync(b)); } catch { return false; }
}

const sansEffort = (p: string) => { try { return readFileSync(p, "utf8").replace(/^effort:.*\r?\n/m, ""); } catch { return null; } };

function linkState(src: string, dest: string) {
  try {
    const st = lstatSync(dest);
    if (!st.isSymbolicLink()) {
      // A copied link on Windows is a real file; it is ours as long as it still
      // matches the source, and stale once the source changes.
      if (isWindows && st.isFile()) return sameFile(src, dest) ? "linked" : "stale";
      // An older workflow told the agent to write `effort:` into its agent file, which
      // turned the link into a copy. Still ours when that line is the only difference.
      const mine = st.isFile() ? sansEffort(src) : null;
      if (mine !== null && mine === sansEffort(dest)) return "stale";
      return "occupied";
    }
    // Compared by where they lead, not by spelling: a junction reads back with a
    // trailing \ or a \\?\ prefix, which made every upgrade relink every skill.
    try { return realpathSync(dest) === realpathSync(src) ? "linked" : "stale"; }
    catch { return "stale"; } // dangling: still a link to replace, not a free slot
  } catch {
    return "missing";
  }
}

let blocked = 0, wrote = 0, already = 0;
for (const [src, sub] of links) {
  const dir = join(root, sub);
  const dest = join(dir, basename(src));
  const state = linkState(src, dest);
  const name = `${sub}/${basename(src)}`;

  if (check) {
    if (state !== "linked") blocked++;
    console.log(`${state === "linked" ? "ok  " : "MISS"} ${name}${state === "linked" ? "" : ` (${state})`}`);
    continue;
  }
  if (state === "linked") { already++; if (verbose) console.log(c.dim(`  ok    ${name}`)); continue; }
  if (state === "occupied" && !force) {
    console.log(`  ${c.bold("skip")}  ${name} — real file present, use --force`);
    blocked++;
    continue;
  }
  mkdirSync(dir, { recursive: true });
  if (state === "occupied") rmSync(dest, { recursive: true, force: true });
  else if (state === "stale") removeLink(dest);
  makeLink(src, dest);
  wrote++;
  if (verbose) console.log(c.dim(`  link  ${name}`));
}
if (!check) {
  for (const a of targets) for (const n of RENAMED_SKILLS) {
    const p = join(root, a.dir, "skills", n);
    // Ours only: a dangling link to a folder of that same name, which kaizen has since renamed.
    if (isLink(p) && !existsSync(p) && basename(readlinkSync(p).replace(/[\\/]+$/, "")) === n) removeLink(p);
  }
}

// A project's spec copies are what a run there reads, and they are copied once.
function specDrift() {
  const dir = join(process.cwd(), ".kaizen");
  return readdirSync(join(repo, "skills/kaizen"))
    .filter((f) => f.startsWith("spec") && existsSync(join(dir, f)) && !sameFile(join(repo, "skills/kaizen", f), join(dir, f)));
}

if (check) {
  const drift = specDrift();
  for (const f of drift) console.log(`DRIFT .kaizen/${f} (behind the skill's copy)`);
  if (drift.length) { console.log(`\n${drift.length} spec file(s) behind — run: kaizen --yes`); if (!blocked) process.exit(1); }
  console.log(blocked ? `\n${blocked} link(s) missing — run: bunx kaizen-agent` : "\nall linked");
  process.exit(blocked ? 1 : 0);
}

const into = targets.map((a) => a.name).join(", ");
step(
  wrote && already ? `linked ${wrote} new, ${already} already in place — ${into}`
  : wrote ? `linked ${wrote} files into ${into}`
  : `already installed for ${into} ${c.dim("(nothing to change)")}`,
);

// Global knowledge reaches plain Claude Code sessions through a SessionStart hook
// that prints only the lessons matching the project's stack (cli/knowledge.ts).
if (!args.has("--project") && targets.some((a) => a.name === "Claude Code")) {
  const { addSessionHook } = await import("./knowledge.ts");
  const r = addSessionHook(join(home, ".claude", "settings.json"));
  if (r === "added") step(`added the kaizen recall session hook to ${tilde(join(home, ".claude", "settings.json"))}`);
  else if (r) step(c.dim(r));
}

// ---------------------------------------------------------------- repo setup

if (!args.has("--project")) installLauncher();

// bunx runs from a temp copy and leaves nothing behind, so there is no `kaizen` to
// type afterwards. A launcher pointed at the clone gives one, and keeps working
// after the clone updates.
function installLauncher() {
  const entry = join(repo, "cli/install.ts");
  // Windows cannot run a shell script and has no ~/.local/bin on PATH. Bun's own
  // bin directory is already there — bun put it there when it installed itself —
  // so a .cmd beside bun is the launcher that works without touching PATH.
  const win = process.platform === "win32";
  const binDir = win
    ? join(process.env.BUN_INSTALL ?? join(home, ".bun"), "bin")
    : join(home, ".local", "bin");
  const bin = join(binDir, win ? "kaizen.cmd" : "kaizen");
  // Windows calls bun by full path: cmd.exe on some machines cannot find bun on PATH
  // even when PowerShell can, and `kaizen` then fails with "'bun' is not recognized".
  // POSIX keeps `bun`, since version managers (mise, asdf) put bun under a versioned
  // path that an upgrade removes.
  const script = win
    ? `@echo off\r\nrem kaizen launcher -- installed by kaizen-agent\r\n"${process.execPath}" run "${entry}" %*\r\n`
    : `#!/bin/sh\n# kaizen launcher -- installed by kaizen-agent\nexec bun run ${entry} "$@"\n`;
  try {
    if (existsSync(bin) && readFileSync(bin, "utf8") === script) return;
    mkdirSync(binDir, { recursive: true });
    writeFileSync(bin, script, { mode: 0o755 });
    const onPath = (process.env.PATH ?? "").split(win ? ";" : ":")
      .some((p) => p.replace(/[\\/]+$/, "").toLowerCase() === binDir.replace(/[\\/]+$/, "").toLowerCase());
    step(onPath
      ? `${c.accent("kaizen upgrade")} is now on your PATH`
      : `wrote ${tilde(bin)} ${c.dim(`— add ${tilde(binDir)} to PATH to use it`)}`);
  } catch {
    /* a read-only home is not worth failing the install over */
  }
}

const inProject = process.cwd() !== home;
const kaizenDir = join(process.cwd(), ".kaizen");
const globalKaizen = join(home, ".kaizen");
const globalConfig = join(globalKaizen, "config.yml");

// Always global: a project keeps no config of its own, so ~/.kaizen/config.yml is
// what every project follows.
{
  mkdirSync(globalKaizen, { recursive: true });
  const defPath = join(repo, "skills/kaizen/config.default.yml");
  const def = readFileSync(defPath, "utf8");
  const existing = existsSync(globalConfig) ? readFileSync(globalConfig, "utf8") : null;
  if (presetChoice) {
    writeFileSync(globalConfig, applyPreset(existing ?? def, presetChoice, def));
    step(`configured ${c.bold(presetChoice)} preset in ${tilde(globalConfig)}`);
  } else if (!existing) {
    writeFileSync(globalConfig, def);
    step(`wrote ${tilde(globalConfig)}`);
  } else {
    step(`kept your settings in ${tilde(globalConfig)} ${c.dim(`(${detectPreset(existing, def)})`)}`);
  }
}

// A .kaizen/ in a parent already owns this folder's state, and setting up a child
// would shadow it, hiding the parent's runs and leaving the child out of the root
// .gitignore. Deliberately not shared with cli/dashboard.ts locate(): that one
// resolves which state directory to read and so falls back to a global ~/.kaizen,
// while this one decides whether a folder is already owned and must stop *before*
// $HOME — a global ~/.kaizen would otherwise suppress the setup offer for every
// non-repo folder under the home directory. Do not re-sync the two walks.
function kaizenAbove() {
  let dir = process.cwd();
  for (;;) {
    if (dir === home) return false;
    if (existsSync(join(dir, ".kaizen"))) return true;
    if (existsSync(join(dir, ".git"))) return false;
    const up = dirname(dir);
    if (up === dir) return false;
    dir = up;
  }
}

if (inProject && !kaizenAbove()) {
  if (root === process.cwd() || args.has("--init-project")) initProject();
} else if (existsSync(kaizenDir)) {
  const drift = specDrift();
  for (const f of drift) copyFileSync(join(repo, "skills/kaizen", f), join(kaizenDir, f));
  step(`${basename(process.cwd())}/.kaizen already set up${drift.length ? ` — refreshed ${drift.join(", ")}` : ""}`);
  // A folder set up before gets the newer wording of its kaizen note; a note that was never there is not added.
  if (process.cwd() !== home) for (const line of writePointer(process.cwd(), [], false)) step(line);
}

function initProject() {
  mkdirSync(kaizenDir, { recursive: true });
  for (const f of readdirSync(join(repo, "skills/kaizen")).filter((f) => f.startsWith("spec"))) {
    copyFileSync(join(repo, "skills/kaizen", f), join(kaizenDir, f));
  }
  // No config.yml here on purpose: a project without one follows
  // ~/.kaizen/config.yml, so a setting changed once applies everywhere. Write one
  // only to make this project deliberately different.

  // Run state is local; the workflow itself is shared, so those files stay tracked,
  // and so does the docs vault /kaizen docs writes (notes/Project/), while the rest of
  // the notebook stays personal. install.test.ts checks these rules with git itself.
  // Nothing to ignore where there is no git, so a plain folder gets no .gitignore.
  let ignored = false;
  if (existsSync(join(process.cwd(), ".git"))) {
    ignored = ignoreKaizen(process.cwd());
  }
  step(ignored ? "wrote .kaizen/ and the gitignore entry" : "wrote .kaizen/");
  for (const line of writePointer(process.cwd(), AGENTS.filter((a) => Bun.which(a.cmd, { PATH: process.env.PATH })).map((a) => a.cmd))) step(line);
}

// ---------------------------------------------------------------- done

// Setup ends by printing the next steps itself.
if (interactive && !blocked && await select("Set up kaizen now? It takes about a minute.", [
  { label: "Yes", hint: "your project, how much kaizen asks you, the Kaizen App", value: true },
  { label: "Later", hint: "run kaizen setup any time", value: false },
])) await runSetup();
else console.log(nextSteps());
if (blocked) process.exit(1);

// ---------------------------------------------------------------- helpers

function finish(code: number): never {
  const port = argAt("--restart");
  if (port > 0) {
    Bun.spawn([process.execPath, join(installDir(), "cli", "install.ts"), "web", "--port", String(port), "--no-open", "--foreground"], {
      cwd: home, detached: true, stdio: ["ignore", "ignore", "ignore"], windowsHide: true,
    }).unref();
  }
  process.exit(code);
}

function step(msg: string) { console.log(`  ${c.green("+")} ${msg}`); }

// Runs the upgrade and reports what it actually did, version to version, so the
// dashboard can show a result rather than the user wondering whether it worked.
async function runUpgrade(repoDir: string) {
  const before = versionOf(repoDir);
  const out = await Bun.$`bun run ${join(repoDir, "cli/install.ts")} upgrade`.text().catch(() => "");
  const after = versionOf(repoDir);
  const latest = await npmLatest();

  const lines = [
    before === after
      ? `${c.bold("Already up to date")}  ${c.dim(after)}`
      : `${c.bold("Upgraded")}  ${c.dim(before)} → ${c.green(after)}`,
    "",
    // Only the step lines: the captured run's own heading and restart notice
    // repeat what this panel already says above them.
    ...clean(out)
      .filter((l) => l.trim().startsWith("+") || l.trim().startsWith("skip"))
      .map((l) => c.dim(l.trim())),
  ];
  if (latest && latest !== after) {
    lines.push("", c.dim(`npm publishes ${latest} — run: bunx kaizen-agent@${latest}`));
  }
  lines.push("", c.dim("Restart your agent to pick up new slash commands."));
  return lines;
}

function installDir() { return process.env.KAIZEN_HOME || join(home, "kaizen"); }

// A folder someone develops kaizen in must never be replaced by a release: a git
// checkout KAIZEN_HOME points at, or any checkout holding commits on no remote.
// ~/kaizen as the installer cloned it is fair game, edits and all (kept in .old).
async function devCheckout(dir: string) {
  if (!existsSync(join(dir, ".git"))) return "";
  if (resolve(dir) !== join(home, "kaizen")) return "a git checkout named by KAIZEN_HOME";
  try {
    const ahead = (await Bun.$`git -C ${dir} rev-list --branches --not --remotes`.quiet().text()).trim();
    return ahead ? "a git checkout with commits not pushed" : "";
  } catch { return ""; }
}

function versionOf(dir: string) {
  try { return JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).version as string; }
  catch { return "?"; }
}

async function npmLatest() {
  try {
    const r = await fetch("https://registry.npmjs.org/kaizen-agent/latest", {
      signal: AbortSignal.timeout(10000),
    });
    return ((await r.json()) as { version?: string }).version ?? null;
  } catch { return null; }        // offline is not an upgrade failure
}

// Captured output still carries its own colour codes, which stop any test on the
// text from matching and would nest inside this panel's own styling.
function clean(out: string) {
  return out.split("\n").map((l) => l.replace(/\x1b\[[0-9;]*m/g, "").replace(/\r$/, "").trimEnd());
}

// bunx keeps an extracted copy per package under the temp directory and reuses it
// without re-resolving, so an upgrade that only pulls the clone still leaves the
// next `bunx kaizen-agent` running whatever was cached the first time.
async function clearBunxCache() {
  const tmp = process.env.TMPDIR ?? tmpdir();
  let removed = 0;
  try {
    for (const name of readdirSync(tmp)) {
      if (/^bunx-.*kaizen-agent/.test(name)) {
        rmSync(join(tmp, name), { recursive: true, force: true });
        removed++;
      }
    }
  } catch { /* an unreadable temp directory is not worth failing an upgrade over */ }

  // bun caches the package manifest too, which is what answers "no version
  // matching 1.3.7 found (but package exists)" hours after it was published.
  // Only kaizen's own entries go: another package's cache is not ours to clear.
  // Where that cache lives depends on the platform and on how bun was installed,
  // so try the lot; a directory that is not there reads as an empty one.
  const caches = [
    process.env.BUN_INSTALL_CACHE_DIR,
    join(process.env.BUN_INSTALL ?? join(home, ".bun"), "install", "cache"),
    join(process.env.XDG_CACHE_HOME ?? join(home, ".cache"), "bun"),
    process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, "bun", "install", "cache") : null,
    // bun's own answer beats guessing: on Linux it is ~/.cache/.bun/install/cache.
    (await Bun.$`${process.execPath} pm cache`.quiet().nothrow().text()).trim() || null,
  ].filter((d): d is string => Boolean(d));
  for (const dir of new Set(caches)) {
    try {
      for (const name of readdirSync(dir)) {
        // The manifest is <hash>.npm, named by a hash, with the package name in its
        // header: a stale one answers "no version matching" for a fresh release.
        if (name.endsWith(".npm")) {
          let head = "";
          try { head = readFileSync(join(dir, name)).subarray(0, 1024).toString("latin1"); } catch {}
          if (!head.includes("kaizen-agent")) continue;
        } else if (!name.includes("kaizen-agent")) continue;
        rmSync(join(dir, name), { recursive: true, force: true });
        removed++;
      }
    } catch { /* no cache directory is the same as an empty one */ }
  }

  step(removed ? `cleared ${removed} cached ${removed === 1 ? "copy" : "copies"} of the installer` : "no installer cache to clear");
}
function tilde(p: string) { return p.startsWith(home) ? "~" + p.slice(home.length) : p; }

// Arrow-key picker. Raw mode delivers keys unbuffered; the alternative is a
// dependency for two options and forty lines of escape codes.
async function select<T>(question: string, options: { label: string; hint: string; value: T }[]) {
  const { stdin, stdout } = process;
  let active = 0;

  const draw = (first: boolean) => {
    if (!first) stdout.write(`\x1b[${options.length}A`);
    for (const [i, o] of options.entries()) {
      const on = i === active;
      // A wrapped row would break the redraw, which moves up one line per option.
      const room = Math.max(0, (stdout.columns || 80) - o.label.length - 9);
      const hint = o.hint.length > room ? `${o.hint.slice(0, Math.max(0, room - 1))}…` : o.hint;
      stdout.write(
        `\x1b[2K    ${on ? c.bold(">") : " "} ${on ? c.bold(o.label) : c.dim(o.label)}` +
          `  ${c.dim(hint)}\n`,
      );
    }
  };

  stdout.write(`\n  ${c.bold(question)}\n  ${c.dim("Up and down to move, Enter to choose")}\n`);
  stdout.write("\x1b[?25l");
  draw(true);
  stdin.setRawMode(true);
  stdin.resume();

  // Read via events rather than `for await`: breaking out of an async iterator
  // destroys stdin, and a second prompt would then have no stream to read.
  await new Promise<void>((resolve) => {
    const onData = (chunk: Buffer) => {
      // A chunk can hold more than one keypress -- an arrow and the enter behind
      // it arrive together when input is piped -- so walk it rather than
      // comparing the whole thing to one key.
      const keys = chunk.toString();
      for (let i = 0; i < keys.length; i++) {
        const rest = keys.slice(i);
        if (rest.startsWith("\x03")) { stdout.write("\x1b[?25h\ncancelled\n"); process.exit(130); }
        if (rest.startsWith("\r") || rest.startsWith("\n")) {
          stdin.off("data", onData);
          return resolve();
        }
        if (rest.startsWith("\x1b[A") || rest.startsWith("\x1b[B")) {
          active = rest[2] === "A"
            ? (active - 1 + options.length) % options.length
            : (active + 1) % options.length;
          i += 2;
        } else if (rest.startsWith("k")) active = (active - 1 + options.length) % options.length;
        else if (rest.startsWith("j")) active = (active + 1) % options.length;
        else continue;
        draw(false);
      }
    };
    stdin.on("data", onData);
  });

  stdin.setRawMode(false);
  stdin.pause();
  stdout.write("\x1b[?25h");
  return options[active]!.value;
}
