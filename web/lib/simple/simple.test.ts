import { expect, test } from "bun:test";
import type { TaskView } from "@lib/task";
import { byPlace, onScreen, whereOf, type Open } from "./data.ts";
import { HOME } from "./store.ts";
import { lead, leftLines, planSteps } from "./detail.ts";
import { chatOf, timeline } from "./talk.ts";
import {
  askMark,
  few,
  grouped,
  lineOf,
  isIn,
  needsYou,
  onItsWay,
  stateOf,
  toItem,
  toItems,
  toSessions,
} from "./model.ts";
import { picks, quick, readAnswer, reviewNote, inWords } from "./answer.ts";
import { choosing, saidIn, stepStates } from "./trail.ts";
import { fullHref, pickUi } from "./view.ts";

const task = (p: Partial<TaskView> = {}, category = "needs-you") =>
  ({
    id: "t1",
    dir: "/p/shop/.kaizen",
    title: "Export",
    goal: "Export",
    revision: 1,
    attention: { category, reason: "Reason", action: "" },
    ...p,
  }) as TaskView;

test("Full is the default; the choice is only ever the stored one, and a visit to Full leaves it", () => {
  expect(pickUi(null, "")).toBe("full");
  expect(pickUi("junk", "")).toBe("full");
  expect(pickUi("full", "?ui=simple")).toBe("full");
  expect(pickUi("simple", "?view=tasks")).toBe("simple");
  expect(pickUi("simple", "?view=settings&ui=full")).toBe("full");
  // A link into Full holds for that browser tab, so a reload there does not jump back to Simple.
  expect(pickUi("simple", "?view=tasks", true)).toBe("full");
  expect(fullHref({ view: "settings" })).toBe("/?view=settings&ui=full");
});

test("a project never opens another project's chat, even when that one was kept for it", () => {
  const chats = [
    { id: "r", project: "/p/rimba" },
    { id: "k2", project: "/p/kaizen" },
    { id: "k1", project: "/p/kaizen" },
    { id: "e", project: null },
  ];
  expect(chatOf(chats, "k1", "/p/kaizen")).toBe("k1");
  expect(chatOf(chats, "r", "/p/kaizen")).toBe("k2");
  expect(chatOf(chats, "r", "/p/shop")).toBeUndefined();
  expect(chatOf(chats, "new", "/p/rimba")).toBeUndefined();
  expect(chatOf(chats, undefined, "")).toBe("e");
});

test("a task's state is what it needs from the person", () => {
  expect(stateOf(task({}, "completed"))).toBe("done");
  expect(stateOf(task({}, "not-started"))).toBe("todo");
  expect(stateOf(task({}, "in-progress"))).toBe("working");
  // Its agent went quiet: it is not shown as running.
  const quiet = task({}, "in-progress");
  quiet.attention = { ...quiet.attention, reason: "Stopped while building" };
  expect(stateOf(quiet)).toBe("failed");
  const plan = task({ decision: { id: "d", kind: "proposal", text: "p" }, currentResultId: "r" });
  expect([stateOf(plan), lineOf(plan, "input")]).toEqual(["input", "Approve the plan"]);
  expect(stateOf(task({ status: "interrupted" }))).toBe("failed");
  expect(stateOf(task({ currentResultId: "r" }))).toBe("review");
  expect(stateOf(task(), { awaiting: "approvals.review" })).toBe("review");
  expect(stateOf(task(), { awaiting: "approvals.plan" })).toBe("input");
  expect(stateOf(task({ agentAsking: true }))).toBe("input");
});

test("a run's card is only used from the task's own project", () => {
  const cards = [
    { id: "r1", state: "/p/other/.kaizen", awaiting: "approvals.review" },
    { id: "r1", state: "/p/shop/.kaizen", awaiting: "approvals.plan" },
  ];
  const i = toItem(task({ activeRun: "r1" }), cards);
  expect([i.state, i.line, i.project, needsYou(i)]).toEqual(["input", "Approve the plan", "shop", true]);
});

test("sessions: an agent's row wins over its shell row, and a worktree is named", () => {
  const list = toSessions(
    [
      {
        key: "a",
        dir: "/p/shop/.kaizen",
        ws: "/p/shop/.kaizen/wt/pdf",
        agent: "codex",
        name: "PDF",
        asking: false,
        busy: true,
      },
    ],
    [
      { key: "a", dir: "/p/shop/.kaizen", title: "codex", agent: "codex" },
      { key: "s", dir: "/home/me/.kaizen", title: "bash", agent: "shell" },
    ],
    "/home/me/.kaizen",
  );
  expect(list.map((s) => [s.key, s.kind, s.state, s.tree, s.project])).toEqual([
    ["a", "agent", "working", "pdf", "shop"],
    ["s", "shell", "idle", undefined, ""],
  ]);
});

test("work given straight to an agent is listed, a task's own agent is not listed twice", () => {
  const row = { dir: "/p/shop/.kaizen", agent: "claude", asking: false, busy: true };
  const sessions = toSessions(
    [
      { ...row, key: "a", name: "Task agent", run: "r1" },
      { ...row, key: "b", name: "Direct work" },
      { ...row, key: "c", name: "Idle", busy: false },
    ],
    [],
  );
  const items = toItems([task({ activeRun: "r1" }, "in-progress")], [], sessions, [
    { id: "o", dir: "/p/site", title: "Outside", state: "working", at: 5 },
    { id: "q", dir: "/p/site", title: "Quiet", state: "idle", at: 5 },
  ]);
  expect(items.map((i) => i.title)).toEqual(["Export", "Direct work", "Outside"]);
  expect(items[2]).toMatchObject({ project: "site", outside: true });
  expect(grouped(items).map((g) => [g.state, g.list.length])).toEqual([["working", 3]]);
});

test("a shortened list keeps the open one", () => {
  const l = [1, 2, 3, 4, 5, 6, 7, 8];
  expect(few(l, 5, false, (x) => x === 8)).toEqual([1, 2, 3, 4, 5, 8]);
  expect(few(l.slice(0, 6), 5, false, () => false)).toHaveLength(6);
});

test("an answer that is on its way does not ask again, until the task asks something else", () => {
  const t = task({ activeRun: "r1" }),
    card = { id: "r1", state: t.dir, awaiting: "approvals.plan" },
    sent = { mark: askMark(t, card), line: "Approved, the agent carries on" };
  expect(onItsWay(toItem(t, [card]), sent, card)).toMatchObject({ state: "working", line: sent.line });
  const next = { ...card, awaiting: "approvals.review" };
  expect(onItsWay(toItem(t, [next]), sent, next).state).toBe("review");
  expect(onItsWay(toItem(task({ activeRun: "r1" }, "completed"), [card]), sent, card).state).toBe("done");
});

test("a plan's steps, a report's first words and what was left are read from the run's own files", () => {
  expect(planSteps("# P\n\n## Work list\n- [ ] Add **a** switch\n1. See [it](x)\n\n## Risks\n- none")).toEqual([
    "Add a switch",
    "See it",
  ]);
  expect(planSteps("# P\n- not a step")).toEqual([]);
  expect(lead("# Implementation\n\nIt opens in\n**0.8 s**.\n\nMore")).toBe("It opens in 0.8 s.");
  expect(lead("# Implementation\n\n## Changes\n- a")).toBe("");
  expect(leftLines("- open: One\n- done: Two\ntext\n- open: Three").map((l) => [l.n, l.text, l.done])).toEqual([
    [1, "One", false],
    [2, "Two", true],
    [3, "Three", false],
  ]);
});

test("the chat shows a task once, where it began, and what waits in its place in time", () => {
  const at = (id: string, updatedAt: string, category = "needs-you") =>
      toItem(task({ id, updatedAt, currentResultId: "r" } as Partial<TaskView>, category)),
    said = at("said", "2026-01-01T00:00:00Z"),
    loose = at("loose", "2026-01-01T10:30:00Z"),
    done = at("done", "2026-01-01T10:40:00Z", "completed"),
    step = [{ task: { id: "said", dir: said.dir } }],
    msgs = [
      { role: "agent", text: "a", at: "2026-01-01T10:00:00Z", steps: step },
      { role: "agent", text: "b", at: "2026-01-01T11:00:00Z", steps: step },
    ] as unknown as Parameters<typeof timeline>[0];
  expect(timeline(msgs, [said, loose, done], "").map((e) => e.item?.id ?? e.m!.text)).toEqual([
    "a",
    "said",
    "loose",
    "b",
  ]);
  expect(timeline(msgs, [loose], "/p/other/.kaizen").some((e) => e.item)).toBe(false);
});
test("a project counts only its own tasks, in its worktrees' folder form too, and no project counts all", () => {
  const a = { dir: "/p/shop" },
    b = { dir: "/p/orders/.kaizen" };
  expect([a, b].filter((i) => isIn(i, "/p/shop/.kaizen"))).toEqual([a]);
  expect([a, b].filter((i) => isIn(i, "/p/loyalty/.kaizen"))).toEqual([]);
  expect([a, b].filter((i) => isIn(i, ""))).toHaveLength(2);
});

test("a session names its project, unless its title does", () => {
  const o = { dir: "/p/shop/.kaizen", project: "shop", title: "Claude" };
  expect(whereOf(o)).toBe("shop");
  expect(whereOf({ ...o, title: "Browser, shop" })).toBe("");
  expect(whereOf({ dir: "", project: "", title: "Claude" })).toBe("Home");
});

test("the task beside the terminals is one of the place on screen, never another project's", () => {
  const o = (key: string, dir: string) => ({ key, dir, item: "task-" + key }) as Open,
    all = [o("a", "/p/shop/.kaizen"), o("b", "/p/orders/.kaizen"), o("c", "/p/orders/.kaizen")],
    tabs = [
      { id: "1", tree: "a", focus: "a" },
      { id: "2", tree: "c", focus: "c" },
      { id: "3", tree: "b", focus: "b" },
    ];
  expect(onScreen(all, "/p/loyalty/.kaizen", "a", tabs)).toBeUndefined();
  expect(onScreen(all, HOME, "a", tabs)).toBeUndefined();
  expect(onScreen(all, "/p/orders/.kaizen", "a", tabs)?.key).toBe("c");
  expect(onScreen(all, "/p/orders/.kaizen", "b", tabs)?.key).toBe("b");
  expect(onScreen(all, "/p/orders/.kaizen", "a", [])?.key).toBe("b");
});

test("the menu puts a project's sessions together, where its first one was", () => {
  const o = (key: string, dir: string) => ({ key, dir, project: dir.split("/")[2] ?? "", title: key }) as Open;
  const g = byPlace([o("a", "/p/shop/.kaizen"), o("b", "/p/blog/.kaizen"), o("c", "/p/shop/.kaizen"), o("d", "")]);
  expect(g.map((x) => [x.name, x.list.map((y) => y.key).join("")])).toEqual([
    ["shop", "ac"],
    ["blog", "b"],
    ["Home", "d"],
  ]);
});

test("a task's steps: where it stands, and which step each message was said in", () => {
  const has = { plan: true, impl: true };
  expect(stepStates({ state: "working" }, null, "build", has)).toMatchObject({
    plan: "done",
    build: "now",
    review: "todo",
  });
  expect(stepStates({ state: "input" }, "plan", "plan", has)).toMatchObject({
    request: "done",
    plan: "wait",
    build: "todo",
  });
  expect(stepStates({ state: "review" }, "result", undefined, has)).toMatchObject({ review: "done", done: "wait" });
  expect(stepStates({ state: "failed" }, "retry", undefined, { plan: true, impl: false }).build).toBe("bad");
  expect(new Set(Object.values(stepStates({ state: "done" }, null, undefined, has)))).toEqual(new Set(["done"]));
  const m = (id: string, role: string, type: string, text = id) => ({ id, role, type, text }),
    said = saidIn({
      messages: [
        m("goal", "user", "goal"),
        m("early", "user", "message"),
        m("plan", "assistant", "proposal"),
        m("yes", "user", "confirm"),
        m("w1", "assistant", "work"),
        m("r1", "assistant", "result"),
        m("more", "user", "message"),
        m("w2", "assistant", "work"),
        m("r2", "assistant", "result"),
        m("ok", "user", "accept"),
        m("thanks", "assistant", "reply"),
      ],
    });
  expect(said.plan.map((x) => x.m.id)).toEqual(["early"]);
  expect(said.build.map((x) => x.m.id)).toEqual(["w1", "more", "w2"]);
  expect(said.done.map((x) => x.m.id)).toEqual(["thanks"]);
});

test("while a concept is being chosen, the task stands at the concept", () => {
  const at = (stage: string) => stepStates({ state: "input" }, "question", stage, { plan: false, impl: false });
  expect(choosing(at("plan"), "plan")).toMatchObject({ concept: "wait", states: { request: "done", plan: "todo" } });
  expect(choosing(at("build"), "review")).toMatchObject({ concept: "wait", states: { build: "done", review: "todo" } });
});

test("what was said on the way stands apart from the answer", () => {
  const parts = [
      "I'll save your answers first.",
      "It must run from the Rimba folder.",
      "The task is **building now**.",
    ],
    text = parts.join("\n\n"),
    cuts = [parts[0]!.length + 2, parts[0]!.length + parts[1]!.length + 4];
  expect(readAnswer(text, cuts)).toMatchObject({ notes: parts.slice(0, 2), text: parts[2], long: false });
  expect(readAnswer(text).text).toBe(text); // from before the parts were kept
  // An answer given before one more thing was done is still the answer.
  const real = "Here is why.\n\n- One\n- Two";
  expect(readAnswer(real + "\n\nDone.", [real.length + 2])).toMatchObject({ notes: [], text: real + "\n\nDone." });
});
test("a long answer keeps its last question in sight", () => {
  const long = "Word ".repeat(150).trim();
  expect(readAnswer(long + "\n\nShall I do it?")).toMatchObject({ long: true, text: long, tail: "Shall I do it?" });
  expect(readAnswer(long)).toMatchObject({ long: true, tail: "" });
});
test("a question over numbered choices becomes buttons, anything less sure stays text", () => {
  const one = readAnswer(
    "I need one thing.\n\n**Which project is it for?**\n\n1. Rimba (recommended)\n2. Tracka\n\nReply with 1 or 2.",
  );
  expect(one.text).toBe("I need one thing.");
  expect(one.questions[0]).toMatchObject({
    q: "Which project is it for?",
    options: [
      { label: "Rimba", rec: true },
      { label: "Tracka", rec: false },
    ],
  });
  expect(quick(one.questions)).toBe(true);
  const dots = readAnswer("Where should it run?\n- Tablet (recommended)\n- Phone\n\nHow old?\n- 3 to 5\n- 5 to 8");
  expect(dots.questions.map((q) => q.options.length)).toEqual([2, 2]);
  expect(readAnswer("How old?\n- 3 to 5 (recommended)\n- 5 to 8\n\nHow old are they, and is it free?")).toMatchObject({
    text: "How old are they, and is it free?",
    questions: [{ q: "How old?" }],
  });
  const two = readAnswer("How should it look?\n1. One row: calmer\n2. Two rows\n\nUpload a branch?\n1. Yes\n2. Ask me");
  expect(two.questions.map((q) => q.q)).toEqual(["How should it look?", "Upload a branch?"]);
  expect(quick(two.questions)).toBe(false);
  for (const text of [
    "Do this next:\n\n1. Open the app\n2. Press Start", // steps
    "The plan asks:\n\n1. **Favorites:** one row, or two rows?\n2. **Testing:** upload a branch?", // a list of questions
    "Does it work now?\n\n1. Run this:\n   ```\n   just dev\n   ```\n2. Open it", // steps under a question
    "What changed?\n\n- The logo\n- The menu", // bullets, and nothing recommended
    "Which one?\n\n1. Only this",
    "Which one?\n\n1. A\n2. B\n\nThe first one is quicker, since it is there already.", // the list is not the end
  ])
    expect(readAnswer(text)).toMatchObject({ questions: [], text });
});
test("picked answers are told from your own words", () => {
  expect(picks('Which animal? — "Cat"\nWhat matters? — "Speed", "Looks"; keep it calm')).toEqual([
    { q: "Which animal?", a: "Cat" },
    { q: "What matters?", a: "Speed, Looks. keep it calm" },
  ]);
  expect(picks('Which animal? — "Cat"\nand make it blue')).toBeNull();
  expect(picks("yes")).toBeNull();
});
test("what the review came to", () => {
  const f = [{ done: true }, { done: false }];
  expect(["working", "review", "done"].map((s) => reviewNote(f, s))).toEqual([
    "2 found, fixing",
    "1 still open",
    "1 to fix",
  ]);
  expect(reviewNote([{ done: true }], "review")).toBe("1 found, 1 fixed");
  expect(reviewNote([], "review")).toBe("Nothing to fix");
  expect(inWords("web/src/App.tsx:69: high: the `mic` stays on")).toBe("the mic stays on");
  // A fix round builds again, but what it does is the review's.
  expect(stepStates({ state: "working" }, null, "build", { plan: true, impl: true, fixing: true })).toMatchObject({
    build: "done",
    review: "now",
  });
});
