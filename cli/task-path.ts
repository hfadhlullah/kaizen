// The way a task goes: the user picks the step it starts with (Explore, Concept, Plan, or straight to Build) and, after Explore,
// Concept or Plan, the one that follows, or ends it there. The run's state.json holds it: `step` is the one asked for now, `steps`
// all so far, `direct` a build without a plan to approve, `ended` the step it was ended after. Only the user's choice changes it.
export type Begin = "explore" | "concept" | "plan" | "build";
export type Next = Begin | "finish" | "continue";
export const BEGINS: Begin[] = ["explore", "concept", "plan", "build"];
export const isBegin = (x: unknown): x is Begin => BEGINS.includes(x as Begin);
/** Waits for the user to say what comes after it. */
export const choosesNext = (run: any) => run?.awaiting === "explore" || run?.awaiting === "concept";

/** What a run's state.json holds once `step` was picked. */
export function enter(run: any, step: Begin): any {
  const { ended: _, ...rest } = run ?? {}, direct = step === "build";
  return {
    ...rest, step, steps: [...new Set([...(Array.isArray(rest.steps) ? rest.steps : []), step])],
    stage: step === "explore" ? "explore" : "plan", awaiting: null, updated: new Date().toISOString(),
    explore_status: step === "explore" ? "active" : rest.stage === "explore" || rest.explore_status === "completed" ? "completed" : "skipped",
    // Picking Just build is the go-ahead a plan's approval would have given.
    ...(direct ? { direct: true, task_policy: { requirePlanConfirmation: false }, task_confirmed: { direction: "the user chose to build without a plan", at: Date.now() } } : {}),
  };
}
/** What may be picked now, in the order it is shown. */
export function nextOf(run: any): Next[] {
  if (!run) return [];
  if (run.stage === "done") return run.ended?.step ? ["continue"] : [];
  if (run.awaiting === "explore") return [...(run.steps?.includes("concept") ? [] : ["concept" as const]), "plan", "build", "finish"];
  if (run.awaiting === "concept") return ["plan", "build", "finish"];
  return run.awaiting === "approvals.plan" && !run.ended ? ["finish"] : [];
}
/** What a page needs of it. */
export const pathOf = (run: any) => {
  const next = nextOf(run);
  return run?.step || next.length ? { step: run.step as Begin | undefined, steps: (run.steps ?? []) as Begin[], direct: !!run.direct, ended: run.ended?.step as Begin | undefined, next } : undefined;
};
/** The choice in the user's words: it stands in the task's conversation. */
export const SAID: Record<Begin, string> = { explore: "Look into the idea first.", concept: "Show me designs.", plan: "Make a plan.", build: "Just build it, without a plan for me to approve." };

// `cmd` is this board's own kaizen: an older one installed beside it knows neither the word nor the place.
const END = (run: string, step: string, cmd: string) => `When it is ready, run \`${cmd} state ${run} awaiting=${step}\`, acknowledge what you were given, publish a boundary event and stop. The board then asks the user what comes next (${step === "explore" ? "designs, " : ""}a plan, a build, or to finish here), so do not ask that yourself, do not publish a question for it and do not go on by yourself. If the user says it in this terminal instead, record it with task event {"type":"next","step":"concept|plan|build|finish"} and follow it.`;
/** What the agent is told to do for the step the user picked; "" where the task's normal words are enough. */
export function stepText(run: any, id: string, cmd = "kaizen"): string {
  if (run?.step === "explore") return `The user chose Explore for this task: follow the kaizen-explore skill and save 00-explore.md, starting with two or three plain sentences that say what you found. Questions for the user go out as question events. Change no project files and write no plan. ${END(id, "explore", cmd)}`;
  if (run?.step === "concept") return `The user chose Concept for this task: follow the kaizen-concept skill, from 00-explore.md when it is there. It needs no plan and no plan approval: prototypes under .preview/ and the approved export under design/concept/ are its work, the real product is not. Publish every question as a question event. Before you ask for a choice, show the page with \`${cmd} preview <localhost url>\`; ask for the choice as a question event whose options are the designs' names. After it, export the chosen one with its concept.json ("run": "${id}"). ${END(id, "concept", cmd)}`;
  if (run?.direct && run.step === "build") return `The user chose to build without a plan to approve. That is the approval: do not publish a proposal and do not wait for one. Write 01-plan.md yourself, short (goal, ## Work list, how it is checked), following 00-explore.md and the approved concept when they are there, then run \`${cmd} state ${id} stage=build\` and build it. The review and the preview still happen as always, and you still ask, with a question event, before anything that deletes data, costs money, publishes or cannot be undone.`;
  return "";
}
