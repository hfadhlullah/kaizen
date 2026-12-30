import { expect, test } from "bun:test";
import type { TaskView } from "@lib/task";
import { onScreen, whereOf, type Open } from "./data.ts";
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

test("the chat shows a task once, where it was last spoken of, and what waits in its place in time", () => {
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
    "loose",
    "b",
    "said",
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

test("a session names its project where every project's are listed, and only there", () => {
  const o = { dir: "/p/shop/.kaizen", project: "shop", title: "Claude" };
  expect(whereOf(o, "")).toBe("shop");
  expect(whereOf(o, "/p/shop/.kaizen")).toBe("");
  expect(whereOf({ ...o, title: "Browser, shop" }, "")).toBe("");
  expect(whereOf({ dir: "", project: "", title: "Claude" }, "")).toBe("Home");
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
