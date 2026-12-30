// What Simple shows, worked out from the board's own reads: every task as one of a few states by what it needs from the
// person, and every open agent or terminal as one session. No request and no DOM here.
import { dirName, runIdsOf, taskTitle, type TaskView } from "@lib/task";

export type State = "review" | "input" | "failed" | "working" | "todo" | "done";
export type Item = {
  key: string; // dir + id: ids are only unique inside a project
  id: string;
  dir: string;
  title: string;
  project: string;
  agent: string;
  state: State;
  line: string; // what is happening, or what it waits for
  at: number;
  run?: string;
  task?: TaskView; // absent for work given straight to an agent
  session?: string; // that agent's terminal
  outside?: boolean; // Claude started outside kaizen: it can be seen, not opened
};
export const WORD: Record<State, string> = {
  review: "Ready for review",
  input: "Needs input",
  failed: "Stopped",
  working: "Working",
  todo: "To do",
  done: "Resolved",
};
export const ACTIVE: State[] = ["review", "input", "failed", "working", "todo"];
/** Whether a task belongs to the place on screen; no place is every project. */
export const isIn = (i: { dir: string }, place: string) => !place || i.dir === place || i.dir === base(place);
export const needsYou = (i: Item) => i.state === "review" || i.state === "input" || i.state === "failed";
const time = (v: unknown) => (typeof v === "number" ? v : Date.parse(String(v ?? "")) || 0);

// A run's card, for what the task itself does not say (what a run from before Tasks waits on).
export type RunCard = { id?: string; state?: string; awaiting?: string | null; status?: string; agent?: string };
export function stateOf(t: TaskView, card?: RunCard): State {
  const c = t.attention.category;
  if (c === "completed") return "done";
  if (c === "not-started") return "todo";
  // The board lists a run whose agent went quiet as in progress; it says so in its reason (cli/task-service.ts).
  if (c === "in-progress") return /^Stopped while /.test(t.attention.reason) ? "failed" : "working";
  // A question or a plan comes before a result that also exists: it is what stops the work.
  if (t.decision) return "input";
  if (["failed", "interrupted"].includes(t.status ?? "")) return "failed";
  if (card?.awaiting === "approvals.review" || card?.awaiting === "findings") return "review";
  if (card?.awaiting) return "input";
  if (t.agentAsking) return "input";
  return t.currentResultId ? "review" : "input";
}
export function lineOf(t: TaskView, state: State, card?: RunCard): string {
  if (state === "review") return "Check the result";
  if (state === "input") {
    if (t.decision?.kind === "proposal" || card?.awaiting === "approvals.plan") return "Approve the plan";
    if (t.decision?.kind === "project") return "Choose a project";
    if (t.decision?.kind === "question") return "Answer: " + (t.decision.summary || t.decision.text);
    if (t.agentAsking) return "Allow what the agent asks";
  }
  if (state === "working" && /^Your goal is saved/.test(t.attention.reason)) return "Starting";
  return t.attention.reason || WORD[state];
}
/** What a task waits on, as one word: it changes once the agent has taken an answer. */
export const askMark = (t: TaskView, card?: RunCard) =>
  [card?.awaiting, t.decision?.id, t.currentResultId].map((x) => x ?? "").join("|");
/** An answer that is on its way: the task shows as moving until the agent has taken it, never as asking again. */
export function onItsWay(i: Item, sent?: { mark: string; line: string }, card?: RunCard): Item {
  if (!sent || !i.task || !(i.state === "review" || i.state === "input") || askMark(i.task, card) !== sent.mark)
    return i;
  return { ...i, state: "working", line: sent.line };
}
const agentOf = (t: TaskView, card?: RunCard) =>
  t.agents?.find((a) => a.current)?.agent ?? t.agents?.at(-1)?.agent ?? card?.agent ?? "";
export const itemKey = (t: { dir: string; id: string }) => t.dir + "\n" + t.id;
export function toItem(t: TaskView, cards: RunCard[] = []): Item {
  const run = t.activeRun ?? runIdsOf(t).at(-1) ?? (t.legacy?.kind === "run" ? t.legacy.id : undefined),
    card = run ? cards.find((c) => c.id === run && c.state === t.dir) : undefined,
    state = stateOf(t, card);
  return {
    key: itemKey(t),
    id: t.id,
    dir: t.dir,
    title: taskTitle(t),
    project: t.projectName || dirName(t.dir),
    agent: agentOf(t, card),
    state,
    line: lineOf(t, state, card),
    at: time(t.updatedAt),
    run,
    task: t,
  };
}

export type Session = {
  key: string;
  kind: "agent" | "shell";
  agent: string;
  title: string;
  dir: string;
  ws: string; // the folder it works in
  project: string;
  state: "input" | "working" | "idle" | "stopped";
  run?: string;
  tree?: string; // the worktree it works in
};
type AgentRow = {
  key: string;
  dir: string;
  ws?: string;
  agent?: string;
  name: string;
  run?: string;
  asking: boolean;
  busy: boolean;
};
export const last = (p: string) =>
  p
    .replace(/[\\/]+$/, "")
    .split(/[\\/]/)
    .pop() ?? "";
export const base = (dir: string) => dir.replace(/[\\/]\.kaizen$/, "");
export function toSessions(
  agents: AgentRow[],
  shells: { key: string; dir: string; ws?: string; title: string; agent: string }[],
  homeDir = "",
): Session[] {
  const name = (dir: string) => (homeDir && dir === homeDir ? "" : dirName(dir)),
    out = new Map<string, Session>();
  for (const s of shells)
    out.set(s.key, {
      key: s.key,
      kind: s.agent && s.agent !== "shell" ? "agent" : "shell",
      agent: s.agent,
      title: s.title,
      dir: s.dir,
      ws: s.ws || base(s.dir),
      project: name(s.dir),
      state: "idle",
      tree: s.ws && s.dir !== homeDir && s.ws !== base(s.dir) ? last(s.ws) : undefined,
    });
  // An agent's own row knows what it is doing, so it wins over its shell row.
  for (const a of agents)
    out.set(a.key, {
      key: a.key,
      kind: "agent",
      agent: a.agent ?? "claude",
      title: a.name,
      dir: a.dir,
      ws: a.ws || base(a.dir),
      project: name(a.dir),
      state: a.asking ? "input" : a.busy ? "working" : "idle",
      run: a.run,
      tree: a.ws && a.dir !== homeDir && a.ws !== base(a.dir) ? last(a.ws) : undefined,
    });
  return [...out.values()];
}
// Claude working outside kaizen, as its own session files tell it (GET /claude-sessions).
export type Outside = { id: string; dir: string; title: string; state: "working" | "input" | "idle"; at: number };

// Every task, and every agent that was given work directly: a task's own agent is not listed twice.
export function toItems(tasks: TaskView[], cards: RunCard[], sessions: Session[], outside: Outside[] = []): Item[] {
  const at = new Map(cards.map((c) => [c.state + "\n" + c.id, c])), // hundreds of finished runs: looked up, not searched
    items = tasks.map((t) => {
      const ids = [t.activeRun, ...runIdsOf(t), t.legacy?.kind === "run" ? t.legacy.id : ""];
      return toItem(
        t,
        ids.flatMap((id) => (id && at.get(t.dir + "\n" + id)) || []),
      );
    }),
    runs = new Set(items.flatMap((i) => (i.run ? [i.dir + "\n" + i.run] : [])));
  for (const s of sessions)
    if (
      s.kind === "agent" &&
      !(s.run && runs.has(s.dir + "\n" + s.run)) &&
      (s.state === "working" || s.state === "input")
    )
      items.push({
        key: "session\n" + s.key,
        id: s.key,
        dir: s.dir,
        title: s.title,
        project: s.project,
        agent: s.agent,
        state: s.state,
        line: s.state === "input" ? "Waiting for your answer" : "Working",
        at: 0,
        session: s.key,
      });
  for (const o of outside)
    if (o.state !== "idle")
      items.push({
        key: "outside\n" + o.id,
        id: o.id,
        dir: o.dir,
        title: o.title,
        project: last(o.dir),
        agent: "claude",
        state: o.state,
        line: o.state === "input" ? "Waiting for your answer" : "Working",
        at: o.at,
        outside: true,
      });
  return items;
}
export const grouped = (items: Item[], states: State[] = ACTIVE) =>
  states
    .map((state) => ({ state, list: items.filter((i) => i.state === state).sort((a, b) => b.at - a.at) }))
    .filter((g) => g.list.length);
// The first few of a long list, and always the one that is open.
export const few = <T>(list: T[], max: number, all: boolean, on: (x: T) => boolean) =>
  all || list.length <= max + 1 ? list : list.filter((x, i) => i < max || on(x));
