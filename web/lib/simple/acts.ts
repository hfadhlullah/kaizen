// Everything Simple can do to a task or a run: the same requests Full sends (POST /task, /decide, /fix, /accept, /resume,
// /commit, /pr, ...), each with that task's own id, folder and revision.
import { getTasks, post, taskRequest, toast, type TaskReply } from "@lib/core";
import { getServer, load, readShells, setTasks, type RailTask } from "@lib/server";
import { resumable } from "@lib/run";
import { dataUrls } from "@lib/shared";
import type { Begin, Next, TaskView } from "@lib/task";
import { askMark, itemKey, type Item, type RunCard } from "./model.ts";
import { setSimple } from "./store.ts";
import { withFiles } from "./files.ts";

const opId = () => crypto.randomUUID();
let reading = false,
  again = false;
export async function reloadTasks() {
  if (reading) return void (again = true);
  reading = true;
  do {
    again = false;
    try {
      setTasks((await getTasks()) as unknown as RailTask[]);
    } catch {
      /* offline: keep what shows */
    }
  } while (again);
  reading = false;
}
export const cardOf = (i: Pick<Item, "dir" | "run">): (RunCard & Record<string, any>) | undefined =>
  i.run ? getServer().every?.cards.find((c) => c.id === i.run && c.state === i.dir) : undefined;
// The task as it is now: a press uses the newest revision the page knows.
const fresh = (t: TaskView) =>
  ((getServer().tasks as unknown as TaskView[]) ?? []).find((x) => itemKey(x) === itemKey(t)) ?? t;

export async function act(t: TaskView, op: string, extra: Record<string, unknown> = {}): Promise<TaskReply> {
  let now = fresh(t);
  // A saved line from before Tasks becomes a task first; a run from before Tasks is acted on as a run (below).
  if (now.legacy) {
    const a = await taskRequest({ op: "adopt", dir: now.dir, legacy: now.legacy, operationId: opId() });
    if (!a.ok || !a.task) return a;
    now = a.task;
  }
  const r = await taskRequest({ op, id: now.id, dir: now.dir, revision: now.revision, operationId: opId(), ...extra });
  await reloadTasks();
  return r;
}
const isRun = (i: Item) => i.task?.legacy?.kind === "run";
const runPost = async (path: string, i: Item, extra: Record<string, unknown> = {}) => {
  const r = await post(path, { dir: i.dir, id: i.run, ...extra });
  await Promise.all([load(), reloadTasks(), readShells()]);
  return r.ok !== false && !r.error;
};
// What a task asks of the person now, or null when it asks nothing.
export type Ask = "plan" | "explore" | "concept" | "result" | "question" | "project" | "allow" | "retry" | "look";
export function askOf(i: Item): Ask | null {
  if (!i.task || !(i.state === "review" || i.state === "input" || i.state === "failed")) return null;
  if (i.state === "failed") return "retry";
  if (i.state === "review") return "result";
  const t = i.task,
    waits = cardOf(i)?.awaiting;
  if (t.decision?.kind === "proposal") return "plan";
  if (t.decision?.kind === "project") return "project";
  if (t.decision) return "question";
  if (waits === "approvals.plan") return "plan";
  if (waits === "explore" || waits === "concept") return waits;
  return t.agentAsking ? "allow" : "look"; // look: only its terminal can say what it waits for
}
// Which project a task without one belongs to.
export const place = (i: Item, dir: string) => act(i.task!, "project", { projectDir: dir });
// An answer the agent still has to read: shown as on its way until the task moves, or for two minutes when it never does.
const SENT_FOR = 120_000;
async function sending(i: Item, line: string, run: () => Promise<boolean>) {
  const mark = askMark(i.task!, cardOf(i)),
    ok = await run();
  if (!ok) return false;
  const mine = { mark, line };
  setSimple((s) => ({ sent: { ...s.sent, [i.key]: mine } }));
  setTimeout(() => {
    setSimple((s) => {
      if (s.sent[i.key] !== mine) return {};
      const { [i.key]: _, ...sent } = s.sent;
      return { sent };
    });
  }, SENT_FOR);
  return true;
}
// Approve what waits: a plan, or a result. `say` sends it back with words instead.
export const approve = (i: Item, answers?: string[]) =>
  sending(i, "Approved, the agent carries on", () => sendApproval(i, answers));
export const say = (i: Item, text: string, files: File[] = []) =>
  sending(i, "Sent to the agent", async () => {
    const all = await withFiles(text, files);
    return all !== null && sendWords(i, all);
  });
async function sendApproval(i: Item, answers?: string[]): Promise<boolean> {
  const t = i.task!;
  if (isRun(i)) {
    const c = cardOf(i);
    return c?.awaiting
      ? runPost("/decide", i, { awaiting: c.awaiting, ...(answers ? { answers } : {}) })
      : runPost("/accept", i);
  }
  if (t.decision) return (await act(t, "confirm", { decisionId: t.decision.id })).ok;
  return (await act(t, "accept", { resultId: t.currentResultId })).ok;
}
async function sendWords(i: Item, text: string): Promise<boolean> {
  const t = i.task!;
  if (isRun(i)) {
    const c = cardOf(i);
    if (c?.awaiting) return runPost("/decide", i, { awaiting: c.awaiting, why: text });
    toast("This run is finished. Ask for the change in the chat.");
    return false;
  }
  const now = fresh(t),
    r = await act(t, "message", {
      text,
      intent: "auto",
      baseResultId: now.currentResultId || null,
      decisionId: now.decision?.id,
    });
  return r.ok;
}
export const allow = (i: Item, yes: boolean) => act(i.task!, "prompt", { answer: yes ? "yes" : "no" });
export type Choice = { kind: "lite" | "full"; agent?: string; account?: string; yolo: boolean; explore?: boolean };
// Yolo off here is a choice for this task, so it is said outright: Full's start form sends `yolo: false` for "not picked".
const asking = (c: Choice) => ({ ...c, asks: !c.yolo });
/** Starts it at the step the person picked. */
export const start = (i: Item, begin: Begin, pick?: Choice) =>
  act(i.task!, "start", { begin, ...(pick ? { pick: asking(pick) } : {}) });
/** What follows Explore, a concept or a plan: another step, or its end there (and Continue, to open it again). */
export const next = (i: Item, step: Next) =>
  step === "continue"
    ? act(i.task!, "next", { step }).then((r) => r.ok)
    : sending(i, step === "finish" ? "Finishing" : "Sent to the agent", () =>
        act(i.task!, "next", { step }).then((r) => r.ok),
      );
export const stop = (i: Item) => act(i.task!, "stop");
export const resume = (i: Item) => (isRun(i) ? runPost("/resume", i) : act(i.task!, "resume").then((r) => r.ok));
/** Whether the board may start this task's agent again: only when its last one is known to be gone, as in Full. A run that
 *  works in a terminal the board does not hold would get a second agent beside it. */
export const canResume = (i: Item) => {
  if (i.state === "failed") return true;
  const c = cardOf(i);
  return !!c && resumable(c as unknown as Parameters<typeof resumable>[0]);
};
/** The words under a task's title. */
export const notesOf = (i: Item) => (i.task?.goal ?? "").split("\n").slice(1).join("\n").trim();
/** Its words, and its project when another one is picked. It stays open: its key names its project. */
export async function edit(i: Item, title: string, notes: string, dir: string): Promise<boolean> {
  const follow = (t?: TaskView) => {
    if (t) setSimple((s) => (s.open === i.key ? { open: itemKey(t) } : {}));
  };
  const r = await act(i.task!, "edit", { goal: title, notes });
  if (!r.ok || !r.task || dir === i.dir) return (follow(r.task), r.ok);
  const m = await act(r.task, "move", { projectDir: dir });
  follow(m.ok ? m.task : r.task);
  return m.ok;
}
/** A finished run's own session again, with all it knows. Returns its terminal. */
export async function reopenSession(i: Item): Promise<string | null> {
  const r = await post("/resume", { dir: i.dir, id: i.run });
  await Promise.all([load(), readShells()]);
  if (r.ok === false && r.why) toast(String(r.why));
  return r.ok && typeof r.pty === "string" ? r.pty : null;
}
export const markDone = (i: Item) => act(i.task!, "done");
export const reopen = (i: Item) => act(i.task!, "reopen");
export const remove = (i: Item) => act(i.task!, "delete");
export const abandon = (i: Item) =>
  isRun(i)
    ? runPost("/abort", i, { why: "abandoned from the Simple view" })
    : act(i.task!, "abandon", { why: "abandoned from the Simple view" }).then((r) => r.ok);
/** Whether the board takes a fix now: its run is finished, or waits for a yes to its result. */
export const canFix = (i: Item) => {
  const c = cardOf(i);
  return !!c && (c.stage === "done" || c.awaiting === "approvals.review" || c.awaiting === "findings");
};
export const fix = (i: Item, nums: number[]) =>
  sending(i, nums.length === 1 ? "Fixing 1 finding" : `Fixing ${nums.length} findings`, () =>
    runPost("/fix", i, { nums }),
  );
// A new task. It starts at once, except where the person only wants it written down.
export async function addTask(
  dir: string,
  goal: string,
  run?: Choice,
  start = true,
  files: File[] = [],
): Promise<TaskView | undefined> {
  const r = await taskRequest({
    op: "create",
    dir: dir || null,
    goal,
    operationId: opId(),
    ...(start ? {} : { start: false }),
    ...(files.length ? { files: await dataUrls(files) } : {}),
    ...(run ? { pick: asking(run) } : {}),
  });
  await reloadTasks();
  return r.task;
}
export const saveNotes = (i: Item, text: string) => runPost("/notes", i, { text });

// ---- git of one run
export const suggestMessage = async (i: Item): Promise<string> =>
  String((await post("/commit-message", { dir: i.dir, id: i.run })).message ?? "");
export const discard = (i: Item, path: string) => runPost("/stage", i, { op: "discard", paths: [path] });
/** A commit that stays on this computer. The board commits what is staged, so `files`, the shown ones that are not yet, are staged first. */
export async function commitHere(i: Item, files: string[], message: string): Promise<boolean> {
  if (files.length && !(await runPost("/stage", i, { op: "stage", paths: files }))) return false;
  const now = await fetch(`/run/${encodeURIComponent(i.run!)}?dir=${encodeURIComponent(i.dir)}`)
    .then((r) => r.json())
    .catch(() => null);
  return runPost("/commit", i, { message, files: now?.git?.staged ?? files, push: false });
}
// A commit or a pull request the checks stopped comes back with what they found; a yes sends it again with its token.
export async function ship(
  i: Item,
  path: "/commit" | "/pr",
  body: Record<string, unknown>,
  sure: (found: unknown) => Promise<boolean>,
): Promise<boolean> {
  let r = await post(path, { dir: i.dir, id: i.run, ...body });
  if (r.preflight && (await sure(r.preflight)))
    r = await post(path, { dir: i.dir, id: i.run, ...body, override: r.token });
  await Promise.all([load(), reloadTasks()]);
  return !!r.ok;
}
