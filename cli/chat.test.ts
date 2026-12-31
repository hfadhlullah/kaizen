// Home's chat: a fake `codex` on PATH stands in for the agent, prints the JSONL that
// `codex exec --json` prints, and records the argv, working folder and stdin it was given.
import { test, expect, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync, rmSync } from "node:fs";
import { join, delimiter } from "node:path";
import { tmpdir } from "node:os";
import { hostname, platform } from "node:os";
import { sendChat, runChat, chatModels, setChatModel, queueChat, dropQueued, sendQueued, readChat, listChats, deleteChat, stopChat, parseLine, parseClaudeLine, undoReply, chatAgent, scopeRule, takeMoves, type Event, type Board, type ChatAgent, type Upload } from "./chat.ts";

let root = "", base = "", bin = "", projA = "", projD = "", board: Board, created: string[] = [], runs: string[][] = [];
const PATH = process.env.PATH;
const posix = process.platform !== "win32";

function fake(body: string) {
  writeFileSync(join(bin, "codex"), `#!/bin/sh\nprintf '%s\\n' "$@" > "${bin}/argv"\npwd > "${bin}/cwd"\ncat > "${bin}/stdin"\n${body}\n`);
  chmodSync(join(bin, "codex"), 0o755);
}
const say = (text: string) => `cat <<'J'
{"type":"thread.started","thread_id":"T1"}
{"type":"turn.started"}
{"type":"item.started","item":{"id":"i0","type":"command_execution","command":"/usr/bin/zsh -lc ls"}}
{"type":"item.completed","item":{"id":"i0","type":"command_execution","command":"/usr/bin/zsh -lc ls","exit_code":0,"status":"completed"}}
{"type":"item.started","item":{"id":"i1","type":"agent_message"}}
{"type":"item.completed","item":{"id":"i1","type":"agent_message","text":${JSON.stringify(text)}}}
{"type":"turn.completed"}
J`;
const argv = () => readFileSync(join(bin, "argv"), "utf8").trim().split("\n");

function turn(id: string | null, text: string, project: string | null = null, uploads: Upload[] = [], initialModel?: { agent: ChatAgent; model: string }) {
  const events: Event[] = [];
  return new Promise<{ events: Event[]; why: string | null; id: string }>((res) => {
    const why = sendChat(base, id, text, project, board, (e) => {
      events.push(e);
      if (e.t === "done") res({ events, why: null, id: (events[0] as any).id });
    }, false, uploads, false, [], initialModel);
    if (why) res({ events, why, id: "" });
  });
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "kaizen-chat-"));
  base = join(root, "home", ".kaizen");
  projA = join(root, "A", ".kaizen");
  projD = join(root, "D", ".kaizen");
  for (const d of [base, projA, projD]) mkdirSync(d, { recursive: true });
  bin = join(root, "bin");
  mkdirSync(bin);
  process.env.PATH = bin + delimiter + PATH;
  created = [];
  runs = [];
  board = {
    agents: ["claude", "codex"],
    task: () => ({ ok: true }),
    taskAdd: () => ({ ok: true }),
    run: async (dir, runner, agent, text) => { runs.push([dir, runner, agent, text]); return { agent }; },
    projects: [{ dir: projA, label: "A" }, { dir: projD, label: "D" }],
    create: async (name) => {
      if (name.includes("/")) return { error: "bad name" };
      const d = join(root, name, ".kaizen");
      mkdirSync(d, { recursive: true });
      created.push(d);
      return { dir: d };
    },
  };
});
afterEach(() => { process.env.PATH = PATH; });

test.if(posix)("a message streams the reply, saves both sides, runs in the chat's project, and resumes its thread", async () => {
  fake(say("Hi."));
  const { events, why, id } = await turn(null, "say hi", projA);
  expect(why).toBeNull();
  expect(events.map((e) => e.t)).toEqual(["chat", "status", "status", "step", "status", "text", "done"]);
  expect((events[2] as any).text).toBe("Running ls");
  expect((events[3] as any).step).toEqual({ kind: "cmd", text: "ls", ok: true });
  const c = readChat(base, id)!;
  expect(c).toMatchObject({ thread: "T1", project: projA });
  expect(c.messages.map((m) => [m.role, m.text])).toEqual([["user", "say hi"], ["agent", "Hi."]]);
  expect(c.messages[1].activity).toBeUndefined();
  expect(readFileSync(join(bin, "cwd"), "utf8").trim()).toBe(join(root, "A"));
  const stdin = readFileSync(join(bin, "stdin"), "utf8");
  expect(stdin).toContain(`Project of this chat: A (${join(root, "A")})`);
  expect(stdin).toContain(`- D — ${join(root, "D")}`);
  expect(stdin.endsWith("say hi")).toBe(true);
  expect(argv()).toContain("workspace-write");
  expect(argv()).toContain('web_search="live"');
  expect(argv()).toContain("sandbox_workspace_write.network_access=true");
  expect(argv().slice(argv().indexOf("-m"), argv().indexOf("-m") + 4)).toEqual(["-m", "gpt-6-luna", "-c", "model_reasoning_effort=medium"]);
  expect(argv()).not.toContain("resume");
  expect(listChats(base).map((x) => [x.id, x.project])).toEqual([[id, projA]]);

  fake(say("Again."));
  await turn(id, "again");
  expect(argv().slice(argv().indexOf("-m"), argv().indexOf("-m") + 4)).toEqual(["-m", "gpt-6-luna", "-c", "model_reasoning_effort=medium"]);
  expect(argv().slice(-3)).toEqual(["resume", "T1", "-"]);
  expect(readChat(base, id)!.messages).toHaveLength(4);
});

test.if(posix)("chat models: override the first turn and a resume, then reset to the project default", async () => {
  fake(say("Hi."));
  writeFileSync(join(projA, "config.yml"), "agent:\n  model:\n    codex: project-default\n");
  expect(chatModels(base, null, projA, "codex")).toEqual({ agent: "codex", fallback: "project-default", model: "" });
  const rejected = await turn(null, "wrong agent", projA, [], { agent: "claude", model: "opus" });
  expect(rejected.why).toContain("agent or model changed");
  const { id } = await turn(null, "first", projA, [], { agent: "codex", model: "first-model" });
  expect(readChat(base, id)?.model).toBe("first-model");
  expect(argv()[argv().indexOf("-m") + 1]).toBe("first-model");
  expect(setChatModel(base, id, "--help")).toBe("invalid model");
  expect(setChatModel(base, id, "another-model")).toBeNull();
  expect(chatModels(base, id, null, "claude")).toEqual({ agent: "codex", fallback: "project-default", model: "another-model" });
  await turn(id, "follow-up");
  expect(argv().slice(-3)).toEqual(["resume", "T1", "-"]);
  expect(argv()[argv().indexOf("-m") + 1]).toBe("another-model");
  expect(setChatModel(base, id, "")).toBeNull();
  await turn(id, "default now");
  expect(argv()[argv().indexOf("-m") + 1]).toBe("project-default");
});

test.if(posix)("no project: scratch chat receives machine context and tools without a project switch", async () => {
  fake(say("Which project?"));
  const { id } = await turn(null, "hello");
  expect(readChat(base, id)!.project).toBeUndefined();
  expect(readFileSync(join(bin, "cwd"), "utf8").trim()).toBe(join(base, "chats", "scratch"));
  expect(argv()).toContain("workspace-write");
  expect(argv().join(" ")).toContain(`--add-dir ${join(root, "A")} --add-dir ${join(root, "D")}`);
  expect(readFileSync(join(bin, "stdin"), "utf8")).toContain("Project of this chat: none");
  const prompt = readFileSync(join(bin, "stdin"), "utf8");
  expect(prompt).toContain(`hostname ${hostname()}, OS ${platform()}`);
  expect(prompt).toContain("A scratch folder is only your working directory, not a separate machine");
  expect(prompt).toContain("Do not claim you cannot inspect the machine without trying");
  expect(argv()).toContain('web_search="live"');
  expect(argv()).toContain("sandbox_workspace_write.network_access=true");
  // A project the page names that the board does not list is not taken.
  const r = await turn(null, "hi", join(root, "elsewhere", ".kaizen"));
  expect(readChat(base, r.id)!.project).toBeUndefined();
});

test.if(posix)("uploaded images reach Codex and other files remain readable after reload", async () => {
  fake(say("I can see both files."));
  const image = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
  const { id } = await turn(null, "", projA, [
    { name: "../reference.png", bytes: image },
    { name: "brief.txt", bytes: new TextEncoder().encode("hello") },
  ]);
  const c = readChat(base, id)!;
  expect(c.title).toBe("../reference.png");
  expect(c.messages[0].files?.map((f) => [f.name, f.image])).toEqual([["_reference.png", true], ["brief.txt", false]]);
  for (const f of c.messages[0].files!) expect(existsSync(f.path)).toBe(true);
  expect(argv()).toContain("-i");
  expect(argv()[argv().indexOf("-i") + 1]).toBe(c.messages[0].files![0].path);
  expect(readFileSync(join(bin, "stdin"), "utf8")).toContain(c.messages[0].files![1].path);
  fake(say("Again."));
  await turn(id, "check this too", null, [{ name: "more.png", bytes: image }]);
  expect(argv().slice(-5)).toEqual(["resume", "T1", "-i", readChat(base, id)!.messages[2].files![0].path, "-"]);
  expect(deleteChat(base, id)).toBeNull();
  expect(existsSync(c.messages[0].files![0].path)).toBe(false);
});

test.if(posix)("the agent switches the chat to a listed project; the move line is not shown and the next turn runs there", async () => {
  fake(say(`Switching to D.\n[[kaizen:project ${join(root, "D")}]]`));
  const { events, id } = await turn(null, "let's work on D", projA);
  expect(events.filter((e) => e.t === "text")).toEqual([{ t: "text", text: "Switching to D." }]);
  expect(events.find((e) => e.t === "project")).toEqual({ t: "project", dir: projD });
  expect(readChat(base, id)!.project).toBe(projD);
  expect(readChat(base, id)!.messages[1].steps!.at(-1)).toEqual({ kind: "project", text: "Switched to D", ok: true });
  fake(say("Here."));
  await turn(id, "go on");
  expect(readFileSync(join(bin, "cwd"), "utf8").trim()).toBe(join(root, "D"));
});

test.if(posix)("a switched chat can continue the pending request in the same reply", async () => {
  fake(say("Switching.\n[[kaizen:project D]]"));
  const { id } = await turn(null, "check the latest build in D", projA);
  fake(say("The latest build changed the shop."));
  await new Promise<void>((res) => sendChat(base, id, "Continue the pending request.", null, board, (e) => {
    if (e.t === "done") res();
  }, true));
  const c = readChat(base, id)!;
  expect(c.messages).toHaveLength(2);
  expect(c.messages[1].text).toBe("Switching.\n\nThe latest build changed the shop.");
  expect(c.messages[1].activity).toBeUndefined();
  expect(readFileSync(join(bin, "cwd"), "utf8").trim()).toBe(join(root, "D"));
});

test.if(posix)("a switch to a path the board does not list is refused and the chat stays", async () => {
  fake(say("[[kaizen:project /etc]]"));
  const { events, id } = await turn(null, "go to etc", projA);
  expect(events.some((e) => e.t === "project")).toBe(false);
  expect(readChat(base, id)!.project).toBe(projA);
  expect(readChat(base, id)!.messages[1].steps!.at(-1)).toMatchObject({ kind: "project", ok: false });
});

test.if(posix)("the agent creates a new project through the board's rules and moves there", async () => {
  fake(say("Creating it.\n[[kaizen:new-project Shop]]"));
  const { events, id } = await turn(null, "start a shop app");
  const d = join(root, "Shop", ".kaizen");
  expect(created).toEqual([d]);
  expect(events.find((e) => e.t === "project")).toEqual({ t: "project", dir: d });
  expect(readChat(base, id)!.project).toBe(d);
  fake(say("[[kaizen:new-project ../x]]"));
  const r = await turn(null, "bad");
  expect(readChat(base, r.id)!.messages[1].steps!.at(-1)).toMatchObject({ kind: "project", ok: false });
});

test("chat ids that could leave chats/ are refused before any disk access", () => {
  for (const bad of ["../x", "a/b", "..", "", "x".repeat(81)]) {
    expect(readChat(base, bad)).toBeNull();
    expect(deleteChat(base, bad)).toBe("bad chat id");
  }
  expect(existsSync(join(base, "chats"))).toBe(false);
});

test.if(posix)("too many attachments are refused before a chat is created", async () => {
  fake(say("should not run"));
  const { why } = await turn(null, "files", projA, Array.from({ length: 21 }, (_, i) => ({ name: `${i}.txt`, bytes: new Uint8Array([i]) })));
  expect(why).toMatch(/up to 20 files/);
  expect(listChats(base)).toEqual([]);
});

test.if(posix)("stop kills the agent and keeps what was said so far", async () => {
  fake(`echo '{"type":"thread.started","thread_id":"T2"}'\necho '{"type":"item.started","item":{"type":"command_execution","command":"/bin/sh -lc ls"}}'\necho '{"type":"item.completed","item":{"type":"agent_message","text":"Working"}}'\nsleep 30`);
  const events: Event[] = [];
  await new Promise<void>((res) => sendChat(base, null, "long job", projA, board, (e) => {
    events.push(e);
    if (e.t === "status") expect(readChat(base, (events[0] as any).id)!.messages[1].activity).toBe("Running ls");
    if (e.t === "text") stopChat(base, (events[0] as any).id);
    if (e.t === "done") res();
  }));
  const c = readChat(base, (events[0] as any).id)!;
  expect(c.messages[1]).toMatchObject({ role: "agent", text: "Working", error: "Stopped." });
  expect(c.messages[1].activity).toBeUndefined();
  expect(listChats(base)[0].busy).toBe(false);
});

test.if(posix)("a turn persists activity and finishes independently of the page", async () => {
  fake(`echo '{"type":"item.started","item":{"type":"command_execution","command":"/bin/sh -lc build"}}'\nsleep 0.05\necho '{"type":"item.completed","item":{"type":"agent_message","text":"Built."}}'`);
  let id = "";
  await new Promise<void>((res) => sendChat(base, null, "build", projA, board, (e) => {
    if (e.t === "chat") id = e.id;
    if (e.t === "status") expect(readChat(base, id)!.messages.at(-1)?.activity).toBe("Running build");
    if (e.t === "done") res();
  }));
  expect(readChat(base, id)!.messages.at(-1)).toMatchObject({ text: "Built." });
  expect(readChat(base, id)!.messages.at(-1)?.activity).toBeUndefined();
  expect(listChats(base)[0].busy).toBe(false);
});

test.if(posix)("a failed turn reports the agent's error", async () => {
  fake(`echo '{"type":"turn.failed","error":{"message":"model not supported"}}'; exit 1`);
  const { events } = await turn(null, "x");
  expect(events.find((e) => e.t === "error")).toEqual({ t: "error", error: "model not supported" });
});

test("no codex and no claude on PATH: a message says how to get either", async () => {
  process.env.PATH = bin;
  const { why } = await turn(null, "hi");
  expect(why).toMatch(/needs Codex or Claude Code/);
});

test("parseLine and takeMoves", () => {
  expect(parseLine("not json")).toBeNull();
  expect(parseLine(`{"type":"turn.started"}`)).toEqual({ t: "status", text: "Thinking…" });
  expect(parseLine(`{"type":"item.started","item":{"type":"mcp_tool_call","server":"docs","tool":"search"}}`))
    .toEqual({ t: "status", text: "Using docs search" });
  expect(parseLine(`{"type":"item.started","item":{"type":"web_search"}}`))
    .toEqual({ t: "status", text: "Searching the web…" });
  expect(parseLine(`{"type":"item.completed","item":{"type":"web_search","status":"completed"}}`))
    .toEqual({ t: "step", step: { kind: "tool", text: "Web search", ok: true } });
  expect(parseLine(`{"type":"item.completed","item":{"type":"error","message":"metadata"}}`)).toBeNull();
  expect(parseLine(JSON.stringify({ type: "item.completed", item: { type: "command_execution", command: `/bin/bash -lc "cat a.md"`, exit_code: 1 } })))
    .toEqual({ t: "step", step: { kind: "cmd", text: "cat a.md", ok: false } });
  expect(parseLine(`{"type":"item.completed","item":{"type":"file_change","changes":[{"path":"a.ts"}],"status":"completed"}}`))
    .toEqual({ t: "step", step: { kind: "edit", text: "a.ts", ok: true } });
  expect(takeMoves("ok\n\n[[kaizen:project A]]\n")).toEqual({ text: "ok", move: { op: "project", arg: "A" }, run: null, tasks: [], taskAdds: [] });
  expect(takeMoves("ok\n[[kaizen:task BeWise | Phase 5: Bank Jago first | hold the rest]]").tasks).toEqual([{ project: "BeWise", goal: "Phase 5: Bank Jago first | hold the rest" }]);
  expect(takeMoves("[[kaizen:task-add BeWise | abc | also hold BNI]]").taskAdds).toEqual([{ project: "BeWise", id: "abc", text: "also hold BNI" }]);
  expect(takeMoves("[[kaizen:task doodle | Build a drawing app || for kids, tablet first]]").tasks).toEqual([{ project: "doodle", goal: "Build a drawing app\nfor kids, tablet first" }]);
  expect(takeMoves("[[kaizen:task doodle | Build it | start=concept || for kids]]").tasks).toEqual([{ project: "doodle", suggest: "concept", goal: "Build it\nfor kids" }]);
  // A question stays in the text, over numbered choices; one about a task names it.
  expect(takeMoves("One thing.\n[[kaizen:ask Which project | Rimba (recommended) | Tracka]]")).toMatchObject({ text: "One thing.\n\nWhich project?\n1. Rimba (recommended)\n2. Tracka" });
  expect(takeMoves("[[kaizen:ask task ab-1 | One row or two? | One | Two]]")).toMatchObject({ about: "ab-1", text: "One row or two?\n1. One\n2. Two" });
  // Only a line of its own counts: a move quoted inside a sentence is text.
  expect(takeMoves("write `[[kaizen:project A]]` to move").move).toBeNull();
});

test.if(posix)("every listed project is writable without a switch; the chat's own folder is not repeated", async () => {
  fake(say("Read D."));
  await turn(null, "what is in D", projA);
  expect(argv().filter((a, i) => argv()[i - 1] === "--add-dir")).toEqual([join(root, "D")]);
  const stdin = readFileSync(join(bin, "stdin"), "utf8");
  expect(stdin).toContain("you do not need to switch");
  expect(stdin).toContain("installed: claude, codex");
});

test.if(posix)("a run line starts a kaizen run in the named project; the chat stays where it is", async () => {
  // The run starts only after the agent offered the choice and the user answered it.
  fake(say("Which way? 1. a kaizen run, lite or full, with claude or codex. 2. here in the chat."));
  const first = await turn(null, "add a dark mode to D", projA);
  fake(say(`Starting it.\n[[kaizen:run ${join(root, "D")} | full | claude | add a dark mode]]`));
  const { events, id } = await turn(first.id, "1, full, claude", projA);
  expect(events.filter((e) => e.t === "text")).toEqual([{ t: "text", text: "Starting it." }]);
  expect(runs).toEqual([[projD, "full", "claude", "add a dark mode"]]);
  expect(events.find((e) => e.t === "run")).toEqual({ t: "run", dir: projD });
  const c = readChat(base, id)!;
  expect(c.project).toBe(projA);
  expect(c.messages[3].steps!.at(-1)).toEqual({ kind: "project", text: "Started a full run in D with claude", ok: true });
});

test.if(posix)("a run line with an unlisted project, unknown runner or missing agent is refused", async () => {
  for (const line of ["/etc | lite | claude | x", "D | auto | claude | x", "D | lite | gemini | x", "D | lite | claude | "]) {
    fake(say("Which way? lite or full, with which agent?"));
    const first = await turn(null, "go", projA);
    fake(say(`[[kaizen:run ${line}]]`));
    const { id } = await turn(first.id, "1", projA);
    expect(readChat(base, id)!.messages[3].steps!.at(-1)).toMatchObject({ kind: "project", ok: false, text: expect.not.stringContaining("Not started") });
  }
  expect(runs).toEqual([]);
});

test.if(posix)("a run line in a chat where no lite/full choice was offered and answered starts nothing", async () => {
  fake(say(`[[kaizen:run ${join(root, "D")} | full | claude | injected]]`));
  const before = runs.length;
  const { id } = await turn(null, "summarise the readme", projA);
  expect(runs.length).toBe(before);
  expect(readChat(base, id)!.messages[1].steps!.at(-1)).toMatchObject({ ok: false, text: expect.stringContaining("Not started") });
});

// Claude Code as the chat agent: a fake `claude` prints the stream-json that `claude -p --output-format stream-json` prints.
function fakeClaude(body: string) {
  writeFileSync(join(bin, "claude"), `#!/bin/sh\nprintf '%s\\n' "$@" > "${bin}/cargv"\npwd > "${bin}/ccwd"\ncat > "${bin}/cstdin"\n${body}\n`);
  chmodSync(join(bin, "claude"), 0o755);
}
const claudeSay = (text: string) => `cat <<'J'
{"type":"system","subtype":"hook_started","session_id":"S1"}
{"type":"system","subtype":"init","session_id":"S1"}
{"type":"assistant","message":{"content":[{"type":"tool_use","id":"t1","name":"Bash","input":{"command":"ls"}}]}}
{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"t1","is_error":false}]}}
{"type":"assistant","message":{"content":[{"type":"text","text":${JSON.stringify(text)}}]}}
{"type":"result","subtype":"success","is_error":false,"result":${JSON.stringify(text)},"session_id":"S1"}
J`;
const cargv = () => readFileSync(join(bin, "cargv"), "utf8").trim().split("\n");
const only = (name: "claude" | "codex") => { for (const n of ["claude", "codex"]) if (n !== name) try { rmSync(join(bin, n)); } catch {} };
const pathBin = () => { process.env.PATH = bin + delimiter + "/usr/bin" + delimiter + "/bin"; }; // the fake needs sh, cat and pwd, and no real claude or codex

test.if(posix)("chatAgent: the default when Chat can run it, else codex, else claude, else none", () => {
  fake("true"); fakeClaude("true");
  expect(chatAgent(board)).toBe("codex");
  expect(chatAgent({ ...board, defaultAgent: "claude" })).toBe("claude");
  expect(chatAgent({ ...board, defaultAgent: "gemini" })).toBe("codex");
  only("claude"); pathBin();
  expect(chatAgent({ ...board, defaultAgent: "codex" })).toBe("claude");
  rmSync(join(bin, "claude"));
  expect(chatAgent(board)).toBeNull();
});

test.if(posix)("with only claude installed a message gets a reply and steps, and the next one resumes the session", async () => {
  fakeClaude(claudeSay("Hi from Claude."));
  pathBin();
  const { events, why, id } = await turn(null, "say hi", projA);
  expect(why).toBeNull();
  expect(events.map((e) => e.t)).toEqual(["chat", "status", "status", "step", "text", "done"]);
  expect((events[2] as any).text).toBe("Running ls");
  expect((events[3] as any).step).toEqual({ kind: "cmd", text: "ls", ok: true });
  const c = readChat(base, id)!;
  expect(c.agent).toBe("claude"); expect(c.thread).toBe("S1");
  expect(c.messages[1].text).toBe("Hi from Claude.");
  const a = cargv();
  expect(a.slice(0, 5)).toEqual(["-p", "--output-format", "stream-json", "--verbose", "--permission-mode"]);
  expect(a).toContain("Bash(kaizen task:*)"); expect(a).toContain("Bash(kaizen uninstall:*)");
  expect(a.indexOf("--disallowedTools")).toBeGreaterThan(a.indexOf("--allowedTools"));
  expect(a).not.toContain("Bash"); expect(a).not.toContain("bypassPermissions"); expect(a).not.toContain("--resume");
  // edits are scoped to the project folders and the scratch folder: a bare Edit or Write would allow every path
  expect(a).not.toContain("Edit"); expect(a).not.toContain("Write");
  expect(a).toContain(`Write(/${join(root, "A")}/**)`); expect(a).toContain(`Edit(/${join(base, "chats", "scratch")}/**)`);
  expect(a.filter((x) => /^(Edit|Write)\(/.test(x)).every((x) => /^(Edit|Write)\(\/\//.test(x))).toBe(true);
  expect(a).toContain("--add-dir"); expect(a).toContain(join(root, "A")); // the project comes in as an added folder
  expect(readFileSync(join(bin, "cstdin"), "utf8")).toContain("say hi");
  expect(readFileSync(join(bin, "ccwd"), "utf8").trim()).toBe(join(base, "chats", "scratch")); // not the project, so a session survives a switch
  await turn(id, "and again");
  expect(cargv().slice(-2)).toEqual(["--resume", "S1"]);
});

test.if(posix)("Codex stays Codex when it is the default, and a chat never changes agent", async () => {
  fake(say("From Codex.")); fakeClaude(claudeSay("From Claude."));
  const a = await turn(null, "hi", projA);
  expect(readChat(base, a.id)!.agent).toBe("codex");
  expect(readFileSync(join(bin, "argv"), "utf8")).toContain("exec");
  // later the default becomes claude: the old chat goes on with codex, a new one starts on claude
  board.defaultAgent = "claude";
  await turn(a.id, "more");
  expect(readFileSync(join(bin, "argv"), "utf8")).toContain("resume");
  const b = await turn(null, "new");
  expect(readChat(base, b.id)!.agent).toBe("claude");
  // a chat from before had no agent: it was codex
  const old = readChat(base, a.id)!; delete old.agent; writeFileSync(join(base, "chats", a.id + ".json"), JSON.stringify(old));
  await turn(a.id, "again");
  expect(readFileSync(join(bin, "argv"), "utf8")).toContain("resume");
});

test.if(posix)("a chat whose agent was removed says so instead of switching", async () => {
  fake(say("x")); fakeClaude(claudeSay("y"));
  const a = await turn(null, "hi", projA);
  expect(readChat(base, a.id)!.agent).toBe("codex");
  only("claude"); pathBin();
  const r = await turn(a.id, "more");
  expect(r.why).toMatch(/runs on Codex, which is no longer installed/);
});

test.if(posix)("a task directive in a Claude reply is acted on like one from Codex", async () => {
  const tasks: string[] = [];
  board.task = (dir, goal) => { tasks.push(dir + "|" + goal); return { ok: true }; };
  fakeClaude(claudeSay(`Saved.\n[[kaizen:task ${projA} | Fix the footer]]`));
  pathBin();
  const { id } = await turn(null, "add a task", projA);
  expect(tasks).toEqual([projA + "|Fix the footer"]);
  expect(readChat(base, id)!.messages[1].text).toBe("Saved.");
});

test("parseClaudeLine: init, text, a failing tool, an error result; hook and unknown lines are ignored", () => {
  const tools = new Map();
  expect(parseClaudeLine("not json", tools)).toEqual([]);
  expect(parseClaudeLine(`{"type":"system","subtype":"hook_response","session_id":"S"}`, tools)).toEqual([]);
  expect(parseClaudeLine(`{"type":"system","subtype":"init","session_id":"S"}`, tools)).toEqual([{ t: "thread", id: "S" }, { t: "status", text: "Thinking…" }]);
  expect(parseClaudeLine(`{"type":"assistant","message":{"content":[{"type":"tool_use","id":"a","name":"Edit","input":{"file_path":"/p/x.ts"}},{"type":"text","text":"ok"}]}}`, tools))
    .toEqual([{ t: "status", text: "Editing files…" }, { t: "text", text: "ok" }]);
  expect(parseClaudeLine(`{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"a","is_error":true}]}}`, tools))
    .toEqual([{ t: "step", step: { kind: "edit", text: "/p/x.ts", ok: false } }]);
  expect(parseClaudeLine(`{"type":"assistant","message":{"content":[{"type":"tool_use","id":"w","name":"WebSearch","input":{}}]}}`, tools)).toEqual([{ t: "status", text: "Searching the web…" }]);
  expect(parseClaudeLine(`{"type":"result","is_error":true,"result":"Not logged in"}`, tools)).toEqual([{ t: "error", error: "Not logged in" }]);
  expect(parseClaudeLine(`{"type":"result","is_error":false,"result":"done"}`, tools)).toEqual([]);
});

test.if(posix)("a Claude chat carries its project's instructions and the model set in Settings", async () => {
  fakeClaude(claudeSay("ok")); pathBin();
  writeFileSync(join(root, "A", "CLAUDE.md"), "Always answer in haiku.");
  writeFileSync(join(projA, "config.yml"), "agent:\n  model:\n    claude: haiku\n");
  await turn(null, "hi", projA);
  let a = cargv();
  expect(a).toContain("--append-system-prompt");
  expect(readFileSync(join(bin, "cargv"), "utf8")).toContain("Always answer in haiku."); // the value spans lines in the record
  expect(a[a.indexOf("--model") + 1]).toBe("haiku");
  // no project: neither instructions nor a project's model
  await turn(null, "hi again");
  a = cargv();
  expect(a).not.toContain("--append-system-prompt");
});

test("scopeRule: an absolute path is // on Linux and macOS, //c/… for a Windows drive", () => {
  expect(scopeRule("Edit", "/home/a/p", false)).toBe("Edit(//home/a/p/**)");
  expect(scopeRule("Write", "C:\\Users\\a\\p", true)).toBe("Write(//c/Users/a/p/**)");
});

test.if(posix)("the brief carries the offer rule for every kaizen skill, and still asks lite or full before a run", async () => {
  fake(say("ok"));
  await turn(null, "hi", projA);
  const stdin = readFileSync(join(bin, "stdin"), "utf8");
  expect(stdin).toContain("offer it before doing anything");
  for (const skill of ["`kaizen`", "kaizen-explore", "kaizen-concept", "kaizen-video", "kaizen-deck", "kaizen-book", "kaizen-game", "icebox"]) expect(stdin).toContain(skill);
  expect(stdin).toContain("Start it only on a yes");
  expect(stdin).toContain("first ask which way, as numbered options");   // the run offer is unchanged
});

// One turn as the Simple view sends it.
const simpleTurn = (text: string, project: string) => new Promise<string>((res) => {
  let id = "";
  const why = sendChat(base, null, text, project, board, (e) => { if (e.t === "chat") id = e.id; if (e.t === "done") res(id); }, false, [], true);
  if (why) throw new Error(why);
});
test.if(posix)("every task line in a reply is saved, in order, each with its own line; a repeated one once", async () => {
  const tasks: string[] = [], adds: string[] = [];
  board.task = (dir, goal) => { tasks.push(goal); return goal === "Bad" ? { error: "disk full" } : { ok: true, id: "T-" + tasks.length }; };
  board.taskAdd = (_, id, text) => { adds.push(id + "|" + text); return { ok: true }; };
  fake(say(`Saved.\n[[kaizen:task A | Fix the footer]]\n[[kaizen:task D | Fix the footer]]\n[[kaizen:task A | Bad]]\n[[kaizen:task A | Fix the footer]]\n[[kaizen:task-add A | t1 | one]]\n[[kaizen:task-add A | t1 | two]]`));
  const { id } = await turn(null, "add these", projA);
  expect(tasks).toEqual(["Fix the footer", "Fix the footer", "Bad"]);
  expect(adds).toEqual(["t1|one", "t1|two"]);
  const steps = readChat(base, id)!.messages[1]!.steps!.filter((s) => s.kind === "project");
  expect(steps.map((s) => [s.text, s.ok])).toEqual([["Added a task in A", true], ["Added a task in D", true], ["Could not add the task: disk full", false], ["Added to a task in A", true], ["Added to a task in A", true]]);
});

test.if(posix)("a Simple chat gets its own rules and never the lite/full question; its task step carries the task", async () => {
  board.task = () => ({ ok: true, id: "T-9" });
  fakeClaude(claudeSay(`Saved it.\n[[kaizen:task ${join(root, "A")} | add a dark mode]]`)); only("claude"); pathBin();
  const id = await simpleTurn("add a dark mode", projA), told = readFileSync(join(bin, "cstdin"), "utf8");
  expect(told).toContain("How to take what the user says here");
  expect(told).not.toContain("first ask which way");
  expect(runs).toEqual([]);
  expect(readChat(base, id)!.messages[1]!.steps!.at(-1)!.task).toEqual({ id: "T-9", dir: projA });
});

test.if(posix)("a Claude reply's file changes can be undone once; a file changed since stops it, and nothing is half undone", async () => {
  const a = join(root, "A", "a.txt"), made = join(root, "A", "made.txt");
  const result = (path: string, original: string | null, type = "update") => JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "x" }] }, tool_use_result: { type, filePath: path, originalFile: original } });
  const go = async () => {
    writeFileSync(a, "one");
    rmSync(made, { force: true });
    // Two edits of one file: Undo goes back to before the first.
    fakeClaude(`printf two > "${a}"\ncat <<'J'\n${result(a, "one")}\nJ\nprintf three > "${a}"; printf hi > "${made}"\ncat <<'J'\n${result(a, "two")}\n${result(made, null, "create")}\nJ\n${claudeSay("Done.")}`);
    only("claude"); pathBin();
    const id = await simpleTurn("change it", projA);
    return { id, undo: readChat(base, id)!.messages[1]!.undo! };
  };
  let t = await go();
  expect(t.undo.files).toEqual(["a.txt", "made.txt"]);
  expect(undoReply(base, t.id, t.undo.id, [projD])).toContain("outside");
  expect(undoReply(base, t.id, t.undo.id, [join(root, "A")])).toBeNull();
  expect(readFileSync(a, "utf8")).toBe("one");
  expect(existsSync(made)).toBe(false);
  expect(undoReply(base, t.id, t.undo.id, [join(root, "A")])).toBe("Already undone");
  t = await go();
  writeFileSync(made, "mine now");
  expect(undoReply(base, t.id, t.undo.id, [join(root, "A")])).toContain("made.txt changed since");
  expect(readFileSync(a, "utf8")).toBe("three");
});

// A chat whose first turn runs until `go` exists; every later turn answers at once and keeps what it was told.
const slowFirst = () => fake(`n=$(ls "${bin}" | grep -c '^told')\ncp "${bin}/stdin" "${bin}/told$n"\nif [ "$n" = 0 ]; then while [ ! -e "${bin}/go" ]; do sleep 0.02; done; fi\n${say("Answer.")}`);
const told = (n: number) => readFileSync(join(bin, `told${n}`), "utf8").split("[end of context]").pop()!.trim();
const start = (events: Event[], id: string | null = null) => {
  let began!: (id: string) => void, ended!: () => void;
  const up = new Promise<string>((r) => (began = r)), end = new Promise<void>((r) => (ended = r));
  const why = runChat(base, id, "first", projA, board, (e) => { events.push(e); if (e.t === "chat") began(e.id); if (e.t === "done") ended(); });
  if (why) throw new Error(why);
  return { up, end };
};
test.if(posix)("messages written while it answers wait, then go together as one turn, in order and with their files", async () => {
  slowFirst();
  const events: Event[] = [], t = start(events), id = await t.up;
  expect(queueChat(base, id, "second")).toMatchObject({ queue: [{ text: "second" }] });
  queueChat(base, id, "third", [{ name: "a.txt", bytes: new TextEncoder().encode("hi") }]);
  const gone = queueChat(base, id, "not this"), q = "queue" in gone ? gone.queue : [];
  expect(dropQueued(base, id, q.at(-1)!.id)!.queue.map((x) => x.text)).toEqual(["second", "third"]);
  // On disk at once: a closed page or a locked phone loses nothing.
  expect(readChat(base, id)!.queue!.map((x) => x.text)).toEqual(["second", "third"]);
  writeFileSync(join(bin, "go"), "");
  await t.end;
  const c = readChat(base, id)!;
  expect(c.messages.map((m) => [m.role, m.text])).toEqual([["user", "first"], ["agent", "Answer."], ["user", "second"], ["user", "third"], ["agent", "Answer."]]);
  expect(c.queue).toEqual([]);
  expect(told(1)).toStartWith("second\n\nthird\n\nAttached files");
  expect(existsSync(join(bin, "told2"))).toBe(false);
  expect(events.filter((e) => e.t === "done")).toHaveLength(1);
  expect(events.filter((e) => e.t === "next")).toMatchObject([{ said: [{ text: "second" }, { text: "third" }], queue: [] }]);
  expect(queueChat(base, id, "late")).toEqual({ error: "this chat is not working" });
});
test.if(posix)("a stopped answer holds what waits; a new message leaves it held, and Send sends it", async () => {
  slowFirst();
  const t = start([]), id = await t.up;
  queueChat(base, id, "waiting");
  while (!existsSync(join(bin, "told0"))) await Bun.sleep(10);
  stopChat(base, id);
  await t.end;
  expect(readChat(base, id)!.queue).toMatchObject([{ text: "waiting", held: true }]);
  expect(existsSync(join(bin, "told1"))).toBe(false);
  await start([], id).end;
  expect(readChat(base, id)!.queue).toMatchObject([{ text: "waiting", held: true }]);
  await new Promise<void>((res) => { expect(sendQueued(base, id, board, (e) => e.t === "done" && res())).toBeNull(); });
  expect(told(2)).toBe("waiting");
  expect(readChat(base, id)!.queue).toEqual([]);
  expect(sendQueued(base, id, board, () => {})).toEqual({ error: "nothing is waiting" });
});
test.if(posix)("a waiting message is no answer to an offer that came after it: it starts no run", async () => {
  slowFirst();
  const t = start([]), id = await t.up;
  fake(say("lite or full?\n[[kaizen:run A | lite | codex | build it]]"));
  queueChat(base, id, "do it");
  writeFileSync(join(bin, "go"), "");
  await t.end;
  expect(runs).toEqual([]);
});

test.if(posix)("a reply keeps where a part began after the agent did something", async () => {
  fake(`cat <<'J'
{"type":"thread.started","thread_id":"T1"}
{"type":"item.completed","item":{"id":"m1","type":"agent_message","text":"Looking first."}}
{"type":"item.completed","item":{"id":"i0","type":"command_execution","command":"ls","exit_code":0,"status":"completed"}}
{"type":"item.completed","item":{"id":"m2","type":"agent_message","text":"It works."}}
{"type":"item.completed","item":{"id":"m3","type":"agent_message","text":"Nothing else."}}
J`);
  const { events: ev, id } = await turn(null, "check"), m = readChat(base, id)!.messages.at(-1)!;
  expect(m.cuts!.map((c) => m.text.slice(c))).toEqual(["It works.\n\nNothing else."]);
  expect(ev.filter((e) => e.t === "text").map((e: any) => !!e.cut)).toEqual([false, true, false]);
});

test.if(posix)("a new project and its task in one reply: the project first, and no second turn", async () => {
  const saved: string[][] = [];
  board.task = (dir, goal) => { saved.push([dir, goal]); return { ok: true, id: "t1" }; };
  fake(say("Ready to plan.\n[[kaizen:new-project Doodle]]\n[[kaizen:task Doodle | A drawing app || for kids]]"));
  const events: Event[] = [];
  await new Promise<void>((res) => { runChat(base, null, "plan an app", null, board, (e) => { events.push(e); if (e.t === "done") res(); }, [], true); });
  expect(saved).toEqual([[join(root, "Doodle", ".kaizen"), "A drawing app\nfor kids"]]);
  const c = readChat(base, (events[0] as any).id)!;
  expect(c.project).toBe(join(root, "Doodle", ".kaizen"));
  expect(events.filter((e) => e.t === "text")).toHaveLength(1);
  expect(c.messages.at(-1)!.steps!.find((s) => s.task)?.task).toEqual({ id: "t1", dir: join(root, "Doodle", ".kaizen") });
});
