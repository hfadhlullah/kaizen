// A task's story as steps on one line: what you asked, the plan, the build, the review, the end. Which step it stands at, and
// which step each message belongs to. `Trail` in components/simple/run.tsx draws it.
import { conversationItems, visibleMessages, type TaskMessage, type TaskView } from "@lib/task";
import type { Item } from "./model.ts";

export type StepId = "request" | "explore" | "plan" | "build" | "review" | "done";
export type StepState = "done" | "now" | "wait" | "bad" | "todo";
const ORDER: StepId[] = ["request", "explore", "plan", "build", "review", "done"];

/** How each step stands. `ask` is what the task waits for (askOf), `stage` where its run is; `has` tells which files it left. */
export function stepStates(
  i: Pick<Item, "state">,
  ask: string | null,
  stage: string | undefined,
  has: { plan: boolean; impl: boolean; fixing?: boolean },
): Record<StepId, StepState> {
  const guess: StepId = has.impl ? "review" : has.plan ? "build" : "plan",
    at: StepId =
      ask === "plan" || ask === "explore"
        ? ask
        : ask === "concept" // it stands before the plan: choosing() moves the state onto it
          ? "plan"
          : ask === "result"
            ? "done"
            : has.fixing && stage === "build" // a fix round builds again, for what the review found
              ? "review"
              : ORDER.includes(stage as StepId) && stage !== "done"
                ? (stage as StepId)
                : guess,
    here: StepState = i.state === "failed" ? "bad" : i.state === "working" ? "now" : "wait",
    n = ORDER.indexOf(at);
  return Object.fromEntries(
    ORDER.map((id, k) => [
      id,
      i.state === "done" || k === 0 ? "done" : i.state === "todo" ? "todo" : k < n ? "done" : k === n ? here : "todo",
    ]),
  ) as Record<StepId, StepState>;
}

/** While you still choose a concept, that is where the task stands: the step it comes before has not begun, and one it came
 *  after is behind you. Gives the concept's own state too. */
export function choosing(
  states: Record<StepId, StepState>,
  before: StepId | null,
): { states: Record<StepId, StepState>; concept: StepState } {
  const cur = ORDER.find((id) => states[id] !== "done" && states[id] !== "todo");
  if (!cur) return { states, concept: "done" };
  const begun = before !== null && ORDER.indexOf(cur) >= ORDER.indexOf(before);
  return { states: { ...states, [cur]: begun ? "todo" : "done" }, concept: states[cur] };
}

export type Said = { m: TaskMessage; user: boolean };
/** The messages by the step they were said in. The first one is the request; the result and your yes to it show as
 *  such. */
export function saidIn(t?: Pick<TaskView, "messages" | "decision" | "pendingDecision">): Record<StepId, Said[]> {
  const out: Record<StepId, Said[]> = { request: [], explore: [], plan: [], build: [], review: [], done: [] };
  if (!t) return out;
  const step = new Map<string, StepId>();
  let at: StepId = "plan";
  for (const m of visibleMessages(t.messages)) {
    // Work goes on after a result when something was still asked for.
    if (m.type === "work" || (at === "done" && m.role === "user" && m.type !== "accept")) at = "build";
    if (m.type === "accept") at = "done";
    step.set(m.id, at);
    if (m.type === "confirm") at = "build";
    if (m.type === "result") at = "done";
  }
  conversationItems(t)
    .filter((x) => x.kind === "message")
    .slice(1)
    .forEach((x) => {
      if (x.m.type !== "result" && x.m.type !== "accept")
        out[step.get(x.m.id) ?? "build"].push({ m: x.m, user: x.user });
    });
  return out;
}
