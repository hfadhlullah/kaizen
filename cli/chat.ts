// Home's chat: conversations with kaizen's main agent, kept under ~/.kaizen/chats/<id>.json.
// A chat may be in a project (its .kaizen dir) or in none; the agent can move it to another
// project or make a new one. The agent is Codex (`codex exec --json`) or Claude Code (`claude -p
// --output-format stream-json`), run headless per message; a follow-up continues the chat's own thread
// or session, and a chat never changes agent.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { hostname, platform, release, arch } from "node:os";
import { agentConfig, agentFlags, CHILD_ENV, plainModel, readRuns, readText } from "./state.ts";
import { listTasks } from "./tasks.ts";
import { isBegin, type Begin } from "./task-path.ts";
import { OFFER } from "./add-project.ts";

// `task`: the task this step made or wrote to, so the Simple view can show its live card in the chat.
export type Step = { kind: "cmd" | "edit" | "tool" | "project"; text: string; ok?: boolean; task?: { id: string; dir: string } };
export type Attachment = { name: string; path: string; image: boolean };
export type Upload = { name: string; bytes: Uint8Array };
export type Msg = { role: "user" | "agent"; text: string; files?: Attachment[]; steps?: Step[]; error?: string; activity?: string; at: string; undo?: Undo; cuts?: number[]; about?: string };
// `cuts`: where in the text a new part begins that was written after the agent did something, so what it said on the way can be
// told from its answer. `about`: the task its question is about.
// The files this reply changed that can be put back: the id of the saved copy, their names, and whether it was used.
export type Undo = { id: string; files: string[]; done?: boolean };
export type ChatAgent = "codex" | "claude";
export type Chat = { id: string; title: string; project?: string; agent?: ChatAgent; model?: string; thread?: string; created: string; updated: string; messages: Msg[]; queue?: Queued[] };
// A message written while the chat still answered: it goes with the others when that turn ends. `held`: that turn was stopped or
// failed (or the board closed), so it waits for the person to send or remove it.
export type Queued = { id: string; text: string; files?: Attachment[]; at: string; simple?: boolean; held?: boolean };
// What the page is streamed while a turn runs, one JSON object per line.
export type Event =
  | { t: "chat"; id: string }
  | { t: "text"; text: string; cut?: boolean; about?: string }
  | { t: "status"; text: string }
  | { t: "step"; step: Step }
  | { t: "project"; dir: string | null }
  | { t: "run"; dir: string }
  | { t: "error"; error: string }
  // The waiting messages became a turn of their own: what was said, and what still waits.
  | { t: "next"; said: Msg[]; queue: Queued[] }
  | { t: "done"; failed?: boolean };
// What the board knows, handed in by the server: its projects (state dirs), how it makes one,
// the agents installed, and how it starts a kaizen run in a project.
export type Board = {
  projects: { dir: string; label: string }[];
  create: (name: string) => Promise<{ dir: string } | { error: string }>;
  agents: string[];
  // The user's default agent (its command), when it is one Chat can run.
  defaultAgent?: string;
  // Saves a goal as a task in the project's Tasks list, without starting an agent.
  task: (dir: string, goal: string, suggest?: Begin) => { error: string } | { ok: true; id?: string };
  // Sends a message to an existing task, as the task page's box does (an agent may pick it up).
  taskAdd: (dir: string, id: string, text: string) => { error: string } | { ok: true };
  run: (dir: string, runner: "lite" | "full", agent: string, text: string) => Promise<{ agent: string } | { error: string }>;
};
// The project folders the agent may write in: every listed one, capped like the brief's list.
const roots = (board: Board) => board.projects.slice(0, 80).map((p) => dirname(p.dir));

export const okId = (id: unknown): id is string => typeof id === "string" && /^[\w-]{1,80}$/.test(id);
const file = (base: string, id: string) => join(base, "chats", `${id}.json`);
const uploadDir = (base: string, id: string) => join(base, "chats", id, "attachments");
const imageFile = (b: Uint8Array) =>
  (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) ||
  (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) ||
  (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) ||
  (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && String.fromCharCode(...b.slice(8, 12)) === "WEBP");

function saveUploads(base: string, id: string, uploads: Upload[]): Attachment[] {
  const dir = uploadDir(base, id);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const paths: string[] = [];
  try {
    return uploads.map((u) => {
      const name = u.name.replace(/[^\w.-]+/g, "_").replace(/^\.+/, "").slice(0, 100) || "file";
      const path = join(dir, `${randomUUID()}-${name}`);
      paths.push(path);
      writeFileSync(path, u.bytes, { mode: 0o600 });
      return { name, path, image: imageFile(u.bytes) };
    });
  } catch (err) {
    for (const path of paths) rmSync(path, { force: true });
    throw err;
  }
}

// Ahead of every message, so a switch or a new project is known on the next turn; the page never shows it.
// How a request for a change is taken. Full asks which way first. Simple (the board's other view) decides by size: it does a
// normal change, and turns big work into a task the person starts from its card, so nothing starts an agent by itself.
const WAYS = (board: Board) => `When the user asks you to develop, fix, change or enhance something (not a question, analysis or reading), first ask which way, as numbered options, and do nothing until they pick:
1. Start a kaizen run for it: lite (cheap, one session) or full (independent review), with which agent (installed: ${board.agents.join(", ") || "none"}), in which project.
2. Let you handle it here in the chat.
For 1, once they pick, write on a line of its own [[kaizen:run <project folder> | <lite or full> | <agent> | <the request, one line>]]; the board starts the run in that project and it shows there. Do not start it yourself with /kaizen. For 2, do the work directly.`;
const SIMPLE_WAYS = `How to take what the user says here:
- A question, an explanation or reading: answer it.
- A normal change (a fix, a small feature, text, styling), even if the user does not say how: do it now, directly in the project's files, then say in one or two plain sentences what changed. Do not ask which way, do not offer a kaizen run and do not make a plan.
- A new app, website or other product, a design or concepts for one, or "let us plan" something: this becomes a task, and the task does the planning, the designs and the building, each shown as a step on its card. Do none of that here, and do not run a kaizen skill (concept, explore, plan) here. Ask what you must know in one round of at most 4 questions; when a new project is needed, that is one of them. As soon as those are answered, write the task line, in the same message as the [[kaizen:new-project <name>]] line when the project is new (then use that name as its project folder). Put everything the user told you after the goal: [[kaizen:task <project folder> | <the goal in under 10 words> | start=<explore, concept, plan or build> || <their answers and wishes, one line>]]. What is still open, the task asks on its card.
- On that card the user picks where to start; start= is your advice, and its button is marked. explore: the idea itself is unsure. concept: they want to see designs, or it is a new product with a screen. plan: most other work. build: small and clear. Say your advice and its reason in half a sentence. They can also end the task after any step, so "only research" or "only designs" is a task too.
- Big, risky or hard to undo (many files, money, data, logins, deletion, a migration, a release), or the user says "plan first": do not touch the files. Write on a line of its own [[kaizen:task <project folder> | <the goal, one line> | start=plan]] and say in one sentence that it is ready; the user starts it from its card.
- The user says "just do it": do it directly, whatever its size, except deleting data or publishing, which you confirm first.
- "Should we", "which is better" or an unsure idea: look into it and answer with a recommendation. If it needs real research, write the task line above with start=explore.
- Unclear what or where: ask one short question. When the project is not clear, ask which project.
- Ask every question that has choices on a line of its own as [[kaizen:ask <question> | <choice> | <choice>]], 2 to 6 short choices, with "(recommended)" after the one you would take. The user gets them as buttons, so never write choices as a list of your own, do not repeat them and do not say how to reply. One line for each question. When it is about a task in the list, start with its id: [[kaizen:ask task <task id> | <question> | <choice> | <choice>]].
- Your last message is the answer: one to three plain sentences that stand on their own. A task shows its own progress on its card, so do not retell its steps, its plan or what you did on the way.
Never say that something was changed, tested or published unless you did it in this turn. If a command you need is refused, say so and what is left to do.
Write for someone who does not read code: plain words, no file lists unless asked.`;
export function brief(c: Chat, board: Board, simple = false) {
  const here = board.projects.find((p) => p.dir === c.project);
  const list = board.projects.slice(0, 80).map((p) => `- ${p.label} — ${dirname(p.dir)}`).join("\n");
  // So "what's waiting on me?" has an answer without a project.
  const waiting = board.projects.slice(0, 80).flatMap((p) => readRuns(p.dir)
    .filter((r) => r.awaiting && r.stage !== "done" && r.stage !== "abandoned")
    .map((r) => `- ${p.label}: ${r.id} (${r.stage}, waiting on ${r.awaiting})`)).join("\n");
  const tasksList = board.projects.slice(0, 80).flatMap((p) => { try { return listTasks(p.dir).filter((t) => !t.archived && t.status !== "accepted").slice(0, 30)
    .map((t) => `- ${p.label}: ${t.id} (${t.status}) ${short(t.title || t.goal, 80)}`); } catch { return []; } }).join("\n");
  return `[kaizen board context, not written by the user]
You are kaizen's main agent, talking with the user from the kaizen board's Home page.
Board server machine: hostname ${hostname()}, OS ${platform()} ${release()}, architecture ${arch()}. This is the machine hosting the board, not necessarily the user's phone or browser. A scratch folder is only your working directory, not a separate machine.
Use your available tools to investigate and finish the user's request: shell commands, file reads and edits, web search, and any configured MCP tools. Inspect the tools actually available in this session; do not assume every integration is connected. Use installed skills when relevant, reading their SKILL.md before following them.
For questions about this machine, run appropriate read-only checks (for example hostname and uname on Unix, or PowerShell equivalents on Windows). Do not claim you cannot inspect the machine without trying an appropriate available tool. If a check fails, report the actual limitation and what you could verify. Do not infer the hosting provider or physical host from a hostname alone.
Read-only investigation does not need a project selection or the development choice below. Use web search for current information and cite sources. Tool access does not authorize unrelated changes or sending messages to others.
Project of this chat: ${here ? `${here.label} (${dirname(here.dir)})` : "none — you are in a scratch folder"}.
Projects on the board:
${list || "(none)"}
Runs waiting on the user:
${waiting || "(none)"}
Open tasks (project: id (status) title):
${tasksList || "(none)"}
Each project's kaizen runs live in <project>/.kaizen/runs/<id>/ (state.json has stage and awaiting; 01-plan.md, 04-review.md, 06-backlog.md beside it); read them to answer questions about the board.
You can read, analyse and edit files in any project folder listed above directly by its path; you do not need to switch to it. Do not write outside those folders and your working folder.
Switching only changes this chat's home project (where you run and which project the board shows). On a line of its own write [[kaizen:project <folder>]] to switch to a listed project, or [[kaizen:new-project <name>]] to create one (a plain folder name). Switch only when the user asks; when what they want fits no listed project, ask whether to create a new one. After a successful move, the board starts one follow-up turn in the new project to finish the pending request; do not ask the user to repeat it.
When the user asks to add, create or save a task (or put something on the task list), write on a line of its own [[kaizen:task <project folder> | <the goal, one line>]]; the board saves it in that project's Tasks list without starting anything. For several tasks, write one such line for each. Do not ask the lite/full question for this, and do not edit files to fake a task. To add something to a task that already exists (a note, an extra requirement, a change), write [[kaizen:task-add <project folder> | <task id from the list> | <what to add, one line>]]; the board sends it to that task like the task page's message box.
${simple ? SIMPLE_WAYS : `${OFFER}\nFor a skill other than a run, once they say yes, read that skill's SKILL.md and follow it here in the chat.\n${WAYS(board)}`}
Keep replies short.
[end of context]

`;
}

export function readChat(base: string, id: string): Chat | null {
  if (!okId(id)) return null;
  try { return JSON.parse(readText(file(base, id))); } catch { return null; }
}

function save(base: string, c: Chat) {
  mkdirSync(join(base, "chats"), { recursive: true });
  writeFileSync(file(base, c.id), JSON.stringify(c, null, 2));
}

// Newest first, without the messages.
export function listChats(base: string) {
  const d = join(base, "chats");
  if (!existsSync(d)) return [];
  return readdirSync(d).filter((f) => f.endsWith(".json"))
    .map((f) => readChat(base, f.slice(0, -5)))
    .filter((c): c is Chat => !!c)
    .map(({ id, title, project, updated }) => ({ id, title, project: project ?? null, updated, busy: live.has(base + "|" + id) }))
    .sort((a, b) => b.updated.localeCompare(a.updated));
}

export function deleteChat(base: string, id: string) {
  if (!okId(id)) return "bad chat id";
  if (live.has(base + "|" + id)) return "this chat is still working";
  rmSync(file(base, id), { force: true });
  rmSync(join(base, "chats", id), { recursive: true, force: true });
  return null;
}

// One turn at a time per chat; the page can leave and the turn still finishes and saves.
const live = new Map<string, { kill: () => void; chat: Chat }>();
export const busy = (base: string, id: string) => live.has(base + "|" + id);

export function stopChat(base: string, id: string) {
  const p = live.get(base + "|" + id);
  p?.kill();
  return !!p;
}

const uploadsBad = (uploads: Upload[]) =>
  uploads.length > 20 || uploads.some((u) => !u.name || u.bytes.length > 100 * 1024 * 1024) || uploads.reduce((n, u) => n + u.bytes.length, 0) > 300 * 1024 * 1024
    ? "up to 20 files, 100 MB each and 300 MB total" : null;
// The running turn saves its own copy of the chat again and again, so while one runs that copy is the one to change.
const current = (base: string, id: string) => live.get(base + "|" + id)?.chat ?? readChat(base, id);

/** Keeps a message for when the running turn ends. Only while one runs: without one it is simply sent. */
export function queueChat(base: string, id: string, text: string, uploads: Upload[] = [], simple = false): { queue: Queued[] } | { error: string } {
  const chat = live.get(base + "|" + id)?.chat;
  if (!chat) return { error: "this chat is not working" };
  if ((chat.queue?.length ?? 0) >= 20) return { error: "20 messages are waiting already" };
  const bad = uploadsBad(uploads);
  if (bad) return { error: bad };
  let files: Attachment[] = [];
  try { if (uploads.length) files = saveUploads(base, id, uploads); }
  catch (err: any) { return { error: `Could not save attachment: ${err?.message ?? err}` }; }
  (chat.queue ??= []).push({ id: randomUUID(), text, ...(files.length ? { files } : {}), at: new Date().toISOString(), ...(simple ? { simple } : {}) });
  save(base, chat);
  return { queue: chat.queue };
}
/** Takes a waiting message back, with its files; null when it is not waiting (any more). */
export function dropQueued(base: string, id: string, qid: string): { queue: Queued[] } | null {
  const chat = current(base, id), q = chat?.queue?.find((x) => x.id === qid);
  if (!chat || !q) return null;
  chat.queue = chat.queue!.filter((x) => x !== q);
  for (const f of q.files ?? []) rmSync(f.path, { force: true });
  save(base, chat);
  return { queue: chat.queue };
}
function holdQueue(base: string, id: string, held: boolean) {
  const chat = current(base, id);
  if (!chat?.queue?.length) return [];
  for (const q of chat.queue) q.held = held || undefined;
  save(base, chat);
  return chat.queue;
}

const short = (s: string, n = 120) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const command = (s: unknown) => short(String(s ?? "").replace(/^\S*\/(?:ba|z)?sh -lc (?:(['"])([\s\S]*)\1|([\s\S]*))$/, "$2$3"));

// One `codex exec --json` line as what the page shows; null for what it does not.
export function parseLine(line: string): Event | { t: "thread"; id: string } | null {
  let e: any;
  try { e = JSON.parse(line); } catch { return null; }
  if (e?.type === "thread.started" && typeof e.thread_id === "string") return { t: "thread", id: e.thread_id };
  if (e?.type === "turn.failed") return { t: "error", error: String(e.error?.message ?? "the agent failed") };
  if (e?.type === "turn.started") return { t: "status", text: "Thinking…" };
  if (e?.type === "item.started" && e.item) {
    const it = e.item;
    if (it.type === "command_execution") return { t: "status", text: `Running ${command(it.command) || "a command"}` };
    if (it.type === "mcp_tool_call") return { t: "status", text: `Using ${short(`${it.server ?? ""} ${it.tool ?? ""}`.trim()) || "a tool"}` };
    if (it.type === "web_search") return { t: "status", text: "Searching the web…" };
    if (it.type === "file_change") return { t: "status", text: "Editing files…" };
    if (it.type === "reasoning") return { t: "status", text: "Thinking…" };
    if (it.type === "agent_message") return { t: "status", text: "Writing reply…" };
    return null;
  }
  if (e?.type !== "item.completed" || !e.item) return null;
  const it = e.item;
  if (it.type === "agent_message" && it.text) return { t: "text", text: String(it.text) };
  if (it.type === "command_execution")
    return { t: "step", step: { kind: "cmd", text: command(it.command), ok: it.exit_code === 0 } };
  if (it.type === "file_change" && Array.isArray(it.changes))
    return { t: "step", step: { kind: "edit", text: short(it.changes.map((c: any) => c.path).join(", ")), ok: it.status !== "failed" } };
  if (it.type === "mcp_tool_call") return { t: "step", step: { kind: "tool", text: short(`${it.server ?? ""} ${it.tool ?? ""}`.trim()), ok: it.status !== "failed" } };
  if (it.type === "web_search") return { t: "step", step: { kind: "tool", text: "Web search", ok: it.status !== "failed" } };
  return null;
}

// The agent's lines to the board: taken out of what the user reads. The last move and the last run count; every task line does.
const MOVE = /^[ \t]*\[\[kaizen:(project|new-project|run|task-add|task|ask)[ \t]+([^\]\n]+?)\]\][ \t]*$/gm;
export type TaskAddAsk = { project: string; id: string; text: string };
export type TaskAsk = { project: string; goal: string; suggest?: Begin };
export type RunAsk = { project: string; runner: string; agent: string; text: string };
export function takeMoves(text: string) {
  let move: { op: "project" | "new-project"; arg: string } | null = null;
  let run: RunAsk | null = null;
  const tasks: TaskAsk[] = [], taskAdds: TaskAddAsk[] = [];
  let about: string | undefined;
  const rest = text.replace(MOVE, (_, op, arg) => {
    if (op === "ask") {
      // Stays in the text as a question over numbered choices, which every page can read and Simple draws as buttons.
      const parts = arg.split("|").map((x: string) => x.trim()).filter(Boolean), task = /^task\s+([\w:.-]+)$/i.exec(parts[0] ?? "");
      if (task) { about = task[1]; parts.shift(); }
      const [q = "", ...choices] = parts;
      return q && `\n${q.replace(/[?:.]*$/, "")}?\n${choices.map((c: string, i: number) => `${i + 1}. ${c.replace(/\?+$/, "")}`).join("\n")}\n`;
    }
    if (op === "task-add") {
      const [project = "", id = "", ...t] = arg.split("|").map((x: string) => x.trim());
      taskAdds.push({ project, id, text: t.join(" | ").trim() });
    } else if (op === "task") {
      const [project = "", ...g] = arg.split("|").map((x: string) => x.trim());
      // Where to start it, when the agent has advice: its card marks that button.
      const at = g.findIndex((x: string) => /^start=\w+$/i.test(x)), start = at < 0 ? "" : g.splice(at, 1)[0]!.slice(6).toLowerCase();
      // What follows "||" are the details, under the goal as a task's notes are.
      tasks.push({ project, ...(isBegin(start) ? { suggest: start } : {}), goal: g.join(" | ").replace(/\s*\|\s*\|\s*/, "\n").trim() });
    } else if (op !== "run") move = { op, arg: arg.trim() };
    else {
      const [project = "", runner = "", agent = "", ...t] = arg.split("|").map((x: string) => x.trim());
      run = { project, runner, agent, text: t.join(" | ").trim() };
    }
    return "";
  }).replace(/\n{3,}/g, "\n\n").trim();
  return { text: rest, move: move as { op: "project" | "new-project"; arg: string } | null, run: run as RunAsk | null, tasks, taskAdds, ...(about ? { about } : {}) };
}

// Not winShim: the message goes in on stdin, so the .cmd shim's newline limit never applies.
const binOf = (a: ChatAgent) => Bun.which(a, { PATH: process.env.PATH });
// The agent a new chat runs on: the user's default when Chat can run it, else Codex, else Claude Code.
export function chatAgent(board: Pick<Board, "defaultAgent">): ChatAgent | null {
  const have = (["codex", "claude"] as const).filter((a) => binOf(a));
  const want = board.defaultAgent as ChatAgent | undefined;
  return (want && have.includes(want) ? want : have[0]) ?? null;
}
export function chatModels(base: string, id: string | null, project: string | null, defaultAgent: string) {
  const chat = id ? readChat(base, id) : null;
  if (id && !chat) return null;
  const agent = chat ? chat.agent ?? "codex" : chatAgent({ defaultAgent });
  const cwd = dirname((chat ? chat.project : project) || base);
  const fallback = agent ? agentConfig(cwd, agent).model ?? (agent === "codex" ? "gpt-6-luna" : "") : "";
  return { agent, fallback, model: chat?.model ?? "" };
}

export function setChatModel(base: string, id: string, model: string): string | null {
  const chat = readChat(base, id);
  if (!chat) return "no such chat";
  if (model && !plainModel(model)) return "invalid model";
  if (busy(base, id)) return "this chat is still working";
  if (model) chat.model = model;
  else delete chat.model;
  save(base, chat);
  return null;
}

export const NO_AGENT = "Chat needs Codex or Claude Code: install one (npm i -g @openai/codex, or curl -fsSL https://claude.ai/install.sh | bash) and sign in.";

// What Claude Code may do here. It runs headless, so it cannot ask: read and search, the web, read-only commands plus a few
// kaizen ones, and edits only inside the folders it is given (a bare Edit or Write rule allows every path, checked 2026-11-16,
// so each is scoped: `//` is an absolute path). Anything else is refused, never prompted.
const CLAUDE_ALLOW = ["Read", "Glob", "Grep", "WebSearch", "WebFetch",
  ...["ls", "cat", "head", "tail", "pwd", "hostname", "uname", "which", "whoami", "date", "uptime", "df", "free", "wc", "grep", "rg", "ps", "id", "stat", "du", "tree",
    "git status", "git log", "git diff", "git show", "git branch", "kaizen task", "kaizen icebox", "kaizen status", "kaizen recall", "kaizen related", "kaizen roadmap", "kaizen search", "kaizen scrape", "kaizen send", "kaizen version"].map((c) => `Bash(${c}:*)`)];
// `//` is an absolute path in a rule; on Windows Claude Code matches `C:\Users\a` as `/c/Users/a` (its permissions docs).
export const scopeRule = (tool: "Edit" | "Write", dir: string, win = process.platform === "win32") =>
  `${tool}(/${win ? dir.replace(/^([A-Za-z]):/, (_, l) => "/" + l.toLowerCase()).replace(/\\/g, "/") : dir}/**)`;
// The chat's project instructions, which Claude would load itself if it ran there (it runs in the scratch folder).
const projectRules = (project: string | undefined) => {
  for (const f of project ? ["CLAUDE.md", "AGENTS.md"] : []) {
    try { const t = readText(join(dirname(project!), f)).trim(); if (t) return `Instructions of the chat's project (${join(dirname(project!), f)}), follow them when you work in it:\n\n${t.slice(0, 16000)}`; } catch { /* none */ }
  }
  return "";
};
const CLAUDE_DENY = ["Bash(kaizen uninstall:*)", "Bash(kaizen upgrade:*)", "Bash(kaizen prune:*)"];

// One `claude -p --output-format stream-json` line as page events. `tools` remembers each tool call until its result arrives.
// What a Claude edit replaced: its result carries the whole file as it was (null for a file it made).
export function editOf(line: string): { path: string; before: string | null } | null {
  if (!line.includes('"originalFile"')) return null;
  let e: any;
  try { e = JSON.parse(line); } catch { return null; }
  const r = e?.type === "user" ? e.tool_use_result : null;
  if (!r || typeof r.filePath !== "string" || !(r.originalFile === null || typeof r.originalFile === "string")) return null;
  // null is a new file only when the tool says it made one; any other null is content it did not send.
  if (r.originalFile === null && r.type !== "create") return null;
  return { path: r.filePath, before: r.originalFile };
}
type Kept = { path: string; before: string | null; after: string }; // after: hash of what the reply left there
const hashOf = (path: string) => { try { return createHash("sha256").update(readFileSync(path)).digest("hex"); } catch { return ""; } };
const undoFile = (base: string, chat: string, id: string) => join(base, "chats", chat, "undo", `${id}.json`);
function keepUndo(base: string, chat: string, reply: Msg, kept: Map<string, Kept>) {
  if (!kept.size) return;
  const id = reply.undo?.id ?? randomUUID(), f = undoFile(base, chat, id);
  try {
    // A reply that went on after a project switch adds to what it had: the oldest "before" of a file stays.
    const old: Kept[] = reply.undo && existsSync(f) ? JSON.parse(readText(f)) : [];
    const all = new Map(old.map((k) => [k.path, k]));
    for (const k of kept.values()) all.set(k.path, { ...k, before: all.has(k.path) ? all.get(k.path)!.before : k.before });
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, JSON.stringify([...all.values()]), { mode: 0o600 });
    reply.undo = { id, files: [...all.keys()].map((x) => basename(x)) };
  } catch { /* no copy, no Undo: the change itself stands */ }
}
/** Puts back every file a reply changed, all or none: a file changed since then stops it. */
export function undoReply(base: string, chatId: string, undoId: string, allowed: string[]): string | null {
  if (busy(base, chatId)) return "This chat is still working";
  const c = readChat(base, chatId), m = c?.messages.find((x) => x.undo?.id === undoId);
  if (!c || !m) return "Nothing to undo";
  if (m.undo!.done) return "Already undone";
  let kept: Kept[];
  try { kept = JSON.parse(readText(undoFile(base, chatId, undoId))); } catch { return "The saved copy is gone"; }
  if (kept.some((k) => !allowed.some((d) => isInside(d, k.path)))) return "A file is outside your projects";
  const moved = kept.filter((k) => hashOf(k.path) !== k.after);
  if (moved.length) return `${moved.map((k) => basename(k.path)).join(", ")} changed since then, so nothing was undone`;
  for (const k of kept) k.before === null ? rmSync(k.path, { force: true }) : writeFileSync(k.path, k.before);
  m.undo!.done = true;
  save(base, c);
  return null;
}
const isInside = (dir: string, path: string) => { const r = relative(resolve(dir), resolve(path)); return !!r && !r.startsWith("..") && !isAbsolute(r); };

export function parseClaudeLine(line: string, tools: Map<string, Step>): (Event | { t: "thread"; id: string })[] {
  let e: any;
  try { e = JSON.parse(line); } catch { return []; }
  if (e?.type === "system" && e.subtype === "init" && typeof e.session_id === "string") return [{ t: "thread", id: e.session_id }, { t: "status", text: "Thinking…" }];
  if (e?.type === "result") return e.is_error ? [{ t: "error", error: String(e.result || "the agent failed") }] : [];
  const blocks = e?.type === "assistant" || e?.type === "user" ? e.message?.content : null;
  if (!Array.isArray(blocks)) return [];
  const out: (Event | { t: "thread"; id: string })[] = [];
  for (const b of blocks) {
    if (e.type === "assistant" && b?.type === "text" && b.text) out.push({ t: "text", text: String(b.text) });
    else if (e.type === "assistant" && b?.type === "tool_use") {
      const i = b.input ?? {}, name = String(b.name ?? "");
      const step: Step = name === "Bash" ? { kind: "cmd", text: command(i.command) }
        : /^(Edit|Write|MultiEdit|NotebookEdit)$/.test(name) ? { kind: "edit", text: short(String(i.file_path ?? i.notebook_path ?? "")) }
        : /^Web(Search|Fetch)$/.test(name) ? { kind: "tool", text: "Web search" }
        : { kind: "tool", text: short(`${name} ${i.file_path ?? i.pattern ?? ""}`.trim()) };
      tools.set(String(b.id), step);
      out.push({ t: "status", text: step.kind === "cmd" ? `Running ${step.text || "a command"}` : step.kind === "edit" ? "Editing files…" : step.text === "Web search" ? "Searching the web…" : `Using ${step.text}` });
    } else if (e.type === "user" && b?.type === "tool_result") {
      const step = tools.get(String(b.tool_use_id));
      if (step) { tools.delete(String(b.tool_use_id)); out.push({ t: "step", step: { ...step, ok: !b.is_error } }); }
    }
  }
  return out;
}

// project: where a new chat starts (a state dir the board knows), ignored for an existing chat.
export function sendChat(base: string, id: string | null, text: string, project: string | null, board: Board, emit: (e: Event) => void, reuseReply = false, uploads: Upload[] = [], simple = false, queued: Queued[] = [], initialModel?: { agent: string; model: string }): string | null {
  if (queued.length) text = queued.map((q) => q.text).filter(Boolean).join("\n\n");
  const now = new Date().toISOString();
  let c = id ? readChat(base, id) : null;
  if (id && !c) return "no such chat";
  // A chat keeps the agent it began on (its thread or session would not resume on the other); a chat from before had Codex.
  const agent = c ? c.agent ?? "codex" : chatAgent(board);
  if (!agent) return NO_AGENT;
  const bin = binOf(agent);
  if (!bin) return agent === "codex" ? "This chat runs on Codex, which is no longer installed: npm i -g @openai/codex, or start a new chat." : "This chat runs on Claude Code, which is no longer installed: curl -fsSL https://claude.ai/install.sh | bash, or start a new chat.";
  if (!c && initialModel && (initialModel.agent !== agent || !plainModel(initialModel.model)))
    return "The chat agent or model changed. Refresh the model picker and try again.";
  if (!c) c = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, title: short(text.split("\n")[0] || uploads[0]?.name || "Chat", 60),
    project: board.projects.some((p) => p.dir === project) ? project! : undefined, agent, ...(initialModel ? { model: initialModel.model } : {}), created: now, updated: now, messages: [],
  };
  const key = base + "|" + c.id;
  if (live.has(key)) return "this chat is still working";
  const chat = c;
  if (reuseReply && chat.messages.at(-1)?.role !== "agent") return "no reply to continue";
  const bad = uploadsBad(uploads);
  if (bad) return bad;
  // A project that left the board since: the chat goes on without one.
  if (chat.project && !board.projects.some((p) => p.dir === chat.project)) chat.project = undefined;
  let files: Attachment[] = queued.flatMap((q) => q.files ?? []);
  try { if (uploads.length) files = saveUploads(base, chat.id, uploads); }
  catch (err: any) { return `Could not save attachment: ${err?.message ?? err}`; }
  // A run starts only after the agent offered the lite/full choice in an earlier reply and the user
  // answered it: a directive written in the same turn that read a file or issue cannot start one alone.
  const before = reuseReply ? chat.messages.slice(0, -1) : chat.messages;
  const offer = [...before].reverse().find((m) => m.role === "agent");
  // A message that waited was written before that reply was finished, so it answers no offer.
  const offered = !queued.length && !!offer && /\blite\b/i.test(offer.text) && /\bfull\b/i.test(offer.text);
  const said: Msg[] = queued.length ? queued.map((q) => ({ role: "user", text: q.text, ...(q.files?.length ? { files: q.files } : {}), at: q.at }))
    : [{ role: "user", text, ...(files.length ? { files } : {}), at: now }];
  if (!reuseReply) {
    chat.messages.push(...said);
    // What else waits was left by a turn that did not end well: it stays until the person says so.
    if (chat.queue) chat.queue = chat.queue.filter((q) => !queued.some((x) => x.id === q.id)).map((q) => ({ ...q, held: true }));
  }
  const reply: Msg = reuseReply ? chat.messages.at(-1)! : { role: "agent", text: "", steps: [], at: now };
  if (!reuseReply) chat.messages.push(reply);
  reply.activity = "Thinking…";
  chat.updated = now;
  save(base, chat);

  // No project: a scratch folder outside every project.
  const scratch = join(base, "chats", "scratch");
  if (!chat.project) mkdirSync(scratch, { recursive: true });
  // Claude Code's sessions belong to the folder they began in, so its chats always run in the scratch folder (the projects
  // come in through --add-dir) and a switch of project never loses the thread. Codex resumes from anywhere.
  if (agent === "claude") mkdirSync(scratch, { recursive: true });
  const cwd = chat.project && agent === "codex" ? dirname(chat.project) : scratch;
  // Same scrub as launchRun: a board started inside an agent session must not hand that identity on.
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !CHILD_ENV.test(k)) env[k] = v;
  const images = files.filter((f) => f.image).flatMap((f) => ["-i", f.path]);
  // Every listed project is writable, so the agent works on any of them without a switch.
  const dirs = roots(board).filter((d) => d !== cwd).flatMap((d) => ["--add-dir", d]);
  const modelDir = dirname(chat.project ?? base);
  const claudeArgv = [bin, "-p", "--output-format", "stream-json", "--verbose", "--permission-mode", "default",
    "--allowedTools", ...CLAUDE_ALLOW, ...[...roots(board), scratch].flatMap((d) => [scopeRule("Edit", d), scopeRule("Write", d)]), "--disallowedTools", ...CLAUDE_DENY, ...roots(board).flatMap((d) => ["--add-dir", d]),
    // The model and effort of Settings → Models → Claude Code (Claude's own default when none).
    ...agentFlags(modelDir, "claude", undefined, chat.model),
    ...(projectRules(chat.project) ? ["--append-system-prompt", projectRules(chat.project)] : []),
    ...(chat.thread ? ["--resume", chat.thread] : [])];
  const argv = agent === "claude" ? claudeArgv : [bin, "exec", "--json", "--skip-git-repo-check", "-s", "workspace-write", ...dirs,
    "-m", chat.model ?? agentConfig(modelDir, "codex").model ?? "gpt-6-luna", "-c", "model_reasoning_effort=medium",
    "-c", 'web_search="live"', "-c", "sandbox_workspace_write.network_access=true",
    ...(chat.thread ? ["resume", chat.thread] : []), ...images, "-"];
  const tools = new Map<string, Step>();
  let p;
  try { p = Bun.spawn(argv, { cwd, env, stdin: "pipe", stdout: "pipe", stderr: "pipe", windowsHide: true }); }
  catch (err: any) {
    reply.error = `Could not start ${agent === "claude" ? "claude" : "codex"}: ${err?.message ?? err}`;
    delete reply.activity;
    save(base, chat);
    return reply.error;
  }
  p.stdin.write(brief(chat, board, simple) + text + (files.length ? `\n\nAttached files (read these paths as needed):\n${files.map((f) => `- ${f.name}: ${f.path}`).join("\n")}` : ""));
  p.stdin.end();
  // Read alongside stdout: an undrained stderr pipe fills and stalls the agent.
  const errText = new Response(p.stderr).text();
  let stopped = false;
  // Stop also lets go of stdout: a grandchild the agent started can hold the pipe open after it dies.
  const reader = (p.stdout as ReadableStream<Uint8Array>).getReader();
  live.set(key, { chat, kill: () => { stopped = true; p.kill(); reader.cancel().catch(() => {}); } });
  if (queued.length) emit({ t: "next", said, queue: chat.queue ?? [] });
  emit({ t: "chat", id: chat.id });

  (async () => {
    const dec = new TextDecoder();
    let buf = "";
    let move: ReturnType<typeof takeMoves>["move"] = null;
    let run: RunAsk | null = null, seen = reply.steps?.length ?? 0;
    // By their content: an agent that says the same line twice in a turn means one task.
    const asked = new Map<string, TaskAsk>(), added = new Map<string, TaskAddAsk>();
    const kept = new Map<string, Kept>();
    const take = (line: string) => {
      if (agent === "claude") {
        const e = editOf(line);
        if (e) kept.set(e.path, { path: e.path, before: kept.has(e.path) ? kept.get(e.path)!.before : e.before, after: hashOf(e.path) });
        return void parseClaudeLine(line, tools).forEach(handle);
      }
      const e = parseLine(line);
      if (e) handle(e);
    };
    const handle = (e: Event | { t: "thread"; id: string }) => {
      if (e.t === "thread") { chat.thread = e.id; save(base, chat); return; }
      if (e.t === "text") {
        const m = takeMoves(e.text);
        if (m.move) move = m.move;
        if (m.run) run = m.run;
        for (const t of m.tasks) asked.set(JSON.stringify(t), t);
        for (const t of m.taskAdds) added.set(JSON.stringify(t), t);
        if (!m.text) return;
        e.text = m.text;
        if (reply.text && reply.steps!.length > seen) { (reply.cuts ??= []).push(reply.text.length + 2); e.cut = true; }
        seen = reply.steps!.length;
        if (m.about) reply.about = e.about = m.about;
        reply.text += (reply.text ? "\n\n" : "") + e.text;
      }
      if (e.t === "step") reply.steps!.push(e.step);
      if (e.t === "status") reply.activity = e.text;
      if (e.t === "step") reply.activity = "Thinking…";
      if (e.t === "error") reply.error = e.error;
      save(base, chat);
      emit(e);
    };
    try {
      for (let r; !(r = await reader.read()).done;) {
        buf += dec.decode(r.value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) { take(buf.slice(0, i)); buf = buf.slice(i + 1); }
      }
      if (buf.trim()) take(buf);
      const code = await p.exited;
      if (stopped) { reply.error = "Stopped."; emit({ t: "error", error: reply.error }); }
      else if (code !== 0 && !reply.error && !reply.text) {
        const err = (await errText).trim().split("\n").filter((l) => !/^\S+Z\s+(WARN|ERROR) /.test(l)).slice(-3).join("\n");
        reply.error = err || `${agent === "claude" ? "claude" : "codex"} exited with code ${code}`;
        emit({ t: "error", error: reply.error });
      }
      if (run && !stopped) {
        if (offered) await startRun(reply, run, board, emit);
        else { const s: Step = { kind: "project", text: "Not started: ask me to pick lite or full first", ok: false }; reply.steps!.push(s); emit({ t: "step", step: s }); }
      }
      // A task for the project this reply makes needs that project first.
      if (move?.op === "new-project" && asked.size) { await moveChat(chat, reply, move, board, emit); move = null; }
      // Also when it was stopped: the reply already says they are saved, and a saved task starts nothing.
      for (const t of asked.values()) addTask(reply, t, board, emit);
      if (!stopped) for (const t of added.values()) addToTask(reply, t, board, emit);
      if (move && !stopped) await moveChat(chat, reply, move, board, emit);
    } finally {
      delete reply.activity;
      keepUndo(base, chat.id, reply, kept);
      chat.updated = new Date().toISOString();
      const failed = stopped || !!reply.error;
      if (failed) for (const q of chat.queue ?? []) q.held = true;
      save(base, chat);
      live.delete(key);
      emit({ t: "done", ...(failed ? { failed } : {}) });
    }
  })();
  return null;
}

const GO_ON = "Continue the user's pending request now that this chat is in the new project. Use the conversation context; finish the task without asking the user to repeat it. If they only asked to switch projects, stop after acknowledging the switch.";
/** A message and all that follows from it: the rest of the request after a move to another project, then what was written
 *  meanwhile, together as one turn. `done` comes once, at the very end. */
export function runChat(base: string, id: string | null, text: string, project: string | null, board: Board, emit: (e: Event) => void, uploads: Upload[] = [], simple = false, queued: Queued[] = [], initialModel?: { agent: string; model: string }): string | null {
  let chatId = id, moved = false, continued = false, saved = false;
  const on = (e: Event) => {
    if (e.t === "chat") chatId = e.id;
    if (e.t === "project") moved = true;
    if (e.t === "step" && e.step.task && e.step.ok) saved = true; // the request went on as a task: nothing is left to finish here
    if (e.t === "done" && !e.failed && chatId) {
      let why: string | null = null;
      if (moved && !continued && !saved) {
        continued = true;
        why = sendChat(base, chatId, GO_ON, null, board, on, true, [], simple);
        if (!why) return;
      } else {
        const next = (readChat(base, chatId)?.queue ?? []).filter((q) => !q.held);
        if (next.length) {
          moved = continued = saved = false;
          simple = next.some((q) => q.simple);
          why = sendChat(base, chatId, "", null, board, on, false, [], simple, next);
          if (!why) return;
        }
      }
      if (why) { holdQueue(base, chatId, true); emit({ t: "error", error: why }); }
    }
    emit(e);
  };
  return sendChat(base, id, text, project, board, on, false, uploads, simple, queued, initialModel);
}
/** Sends what was held: at once, or after the turn that runs now (then `queue` is what waits). */
export function sendQueued(base: string, id: string, board: Board, emit: (e: Event) => void): { queue: Queued[] } | { error: string } | null {
  const queue = holdQueue(base, id, false);
  if (!queue.length) return { error: "nothing is waiting" };
  if (busy(base, id)) return { queue };
  const why = runChat(base, id, "", null, board, emit, [], queue.some((q) => q.simple), queue);
  if (why) { holdQueue(base, id, true); return { error: why }; }
  return null;
}

const findProject = (board: Board, arg: string) => {
  const a = arg.replace(/[\\/]+$/, "");
  return board.projects.find((x) => x.dir === a || dirname(x.dir) === a || x.dir === join(a, ".kaizen"))
    ?? board.projects.find((x) => x.label === a || basename(dirname(x.dir)) === a);
};

// Start the run the user picked: only in a listed project, with an installed agent.
async function startRun(reply: Msg, ask: RunAsk, board: Board, emit: (e: Event) => void) {
  const step = (text: string, ok: boolean) => { const s: Step = { kind: "project", text, ok }; reply.steps!.push(s); emit({ t: "step", step: s }); };
  const p = findProject(board, ask.project);
  if (!p) return step(`No project ${ask.project} on the board`, false);
  if (ask.runner !== "lite" && ask.runner !== "full") return step(`Unknown runner ${ask.runner}`, false);
  if (!board.agents.includes(ask.agent)) return step(`Agent ${ask.agent} is not installed`, false);
  if (!ask.text) return step("No request for the run", false);
  const r = await board.run(p.dir, ask.runner, ask.agent, ask.text);
  if ("error" in r) return step(`Could not start the run: ${r.error}`, false);
  step(`Started a ${ask.runner} run in ${p.label} with ${r.agent}`, true);
  emit({ t: "run", dir: p.dir });
}

// Save the goal the user asked for as a task: only in a listed project.
function addTask(reply: Msg, ask: TaskAsk, board: Board, emit: (e: Event) => void) {
  const p = findProject(board, ask.project);
  const step = (text: string, ok: boolean, id?: string) => { const s: Step = { kind: "project", text, ok, ...(id ? { task: { id, dir: p!.dir } } : {}) }; reply.steps!.push(s); emit({ t: "step", step: s }); };
  if (!p) return step(`No project ${ask.project} on the board`, false);
  if (!ask.goal) return step("No goal for the task", false);
  const r = board.task(p.dir, ask.goal, ask.suggest);
  if ("error" in r) return step(`Could not add the task: ${r.error}`, false);
  step(`Added a task in ${p.label}`, true, r.id);
  emit({ t: "run", dir: p.dir });
}

// Send text to a task the board lists, by id, in a listed project.
function addToTask(reply: Msg, ask: TaskAddAsk, board: Board, emit: (e: Event) => void) {
  const p = findProject(board, ask.project);
  const step = (text: string, ok: boolean, id?: string) => { const s: Step = { kind: "project", text, ok, ...(id ? { task: { id, dir: p!.dir } } : {}) }; reply.steps!.push(s); emit({ t: "step", step: s }); };
  if (!p) return step(`No project ${ask.project} on the board`, false);
  if (!ask.id || !ask.text) return step("Need a task id and the text to add", false);
  const r = board.taskAdd(p.dir, ask.id, ask.text);
  if ("error" in r) return step(`Could not add to the task: ${r.error}`, false);
  step(`Added to a task in ${p.label}`, true, ask.id);
  emit({ t: "run", dir: p.dir });
}

// Apply the agent's move: only to a project the board lists, or one the board's own rules create.
async function moveChat(chat: Chat, reply: Msg, move: { op: string; arg: string }, board: Board, emit: (e: Event) => void) {
  const step = (text: string, ok: boolean) => { const s: Step = { kind: "project", text, ok }; reply.steps!.push(s); emit({ t: "step", step: s }); };
  let dir: string | null = null;
  if (move.op === "project") {
    const p = findProject(board, move.arg);
    if (!p) return step(`No project ${move.arg} on the board`, false);
    dir = p.dir;
  } else {
    const r = await board.create(move.arg);
    if ("error" in r) return step(`Could not create ${move.arg}: ${r.error}`, false);
    dir = r.dir;
    board.projects.push({ dir, label: move.arg });
  }
  if (dir === chat.project) return;
  chat.project = dir;
  step(`${move.op === "new-project" ? "Created" : "Switched to"} ${board.projects.find((x) => x.dir === dir)?.label ?? move.arg}`, true);
  emit({ t: "project", dir });
}
