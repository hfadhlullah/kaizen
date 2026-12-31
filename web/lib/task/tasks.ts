// Task data shapes and the rules about them that have no screen: which tasks a filter shows, when Looks good
// is allowed, what a task's route and status line are. The pages and the tests share these.
import type { TaskResult } from "./task-results.ts";

export type TaskCategory = "needs-you" | "in-progress" | "not-started" | "completed";
export type TaskAttention = { category: TaskCategory; reason: string; action: string; abandoned?: boolean };
export type TaskDecision = {
  id: string;
  kind: "question" | "proposal" | "project" | string;
  text: string;
  summary?: string;
  details?: string;
  options?: string[];
};
export type TaskMessage = {
  id: string;
  role: string;
  text: string;
  type?: string;
  at?: number | string;
  agent?: string;
};
// One tool that worked on the task (the server reads it from the task's runs): working now, stopped, or finished.
export type TaskAgent = { agent: string; name: string; state: "working" | "stopped" | "done"; current: boolean };
export type Begin = "explore" | "concept" | "plan" | "build";
export type Next = Begin | "finish" | "continue";
export type TaskView = {
  id: string;
  dir: string;
  title: string;
  goal: string;
  revision: number;
  updatedAt?: number | string;
  status?: string;
  attention: TaskAttention;
  decision?: TaskDecision | null;
  pendingDecision?: unknown;
  messages?: TaskMessage[];
  inputs?: { id: string; text: string; state: string; at?: number | string }[];
  activeRun?: string | null;
  runs?: (string | { id: string })[];
  acceptedResultId?: string | null;
  currentResultId?: string | null;
  files?: { name: string; url?: string }[];
  legacy?: { kind: string; id?: string; text?: string; added?: number; n?: number };
  error?: string;
  projectName?: string;
  queuePaused?: boolean;
  agentAlive?: boolean;
  agentAsking?: boolean;
  runStage?: string;
  // The way it goes (cli/task-path.ts): where to begin is advised, what may follow now is the server's list.
  suggest?: Begin;
  path?: { step?: Begin; steps?: Begin[]; direct?: boolean; ended?: Begin; next: Next[] };
  agents?: TaskAgent[];
  // What the server allows now; the page draws this list and decides nothing itself.
  actions?: {
    accept: boolean;
    acceptWhy?: string;
    stop: boolean;
    resume: boolean;
    abandon: boolean;
    archive: boolean;
    delete: boolean;
    start: boolean;
    done?: boolean;
    reopen?: boolean;
  };
};
export type TaskPageData = {
  task: TaskView;
  results?: TaskResult[];
  projects?: { dir: string; name?: string; label?: string }[];
  defaults?: { agent?: string; workflow?: string; permissions?: string };
};

// The first is where the page starts: hundreds of finished tasks would bury the few still open.
export const TASK_FILTERS = [
  ["open", "Open"],
  ["needs-you", "Needs you"],
  ["in-progress", "In progress"],
  ["not-started", "Not started"],
  ["completed", "Completed"],
  ["all", "All"],
] as const;
export const inFilter = (t: TaskView, filter: string) =>
  filter === "all" || (filter === "open" ? t.attention.category !== "completed" : t.attention.category === filter);
export const categoryName = (c: TaskCategory) => TASK_FILTERS.find(([id]) => id === c)?.[1] ?? "";
export function filteredTasks(tasks: TaskView[], filter = "all", query = "", dir = "") {
  const q = query.trim().toLocaleLowerCase();
  const rank = { "needs-you": 0, "in-progress": 1, "not-started": 2, completed: 3 };
  // Words typed under Open look through finished tasks too, listed after the open ones.
  if (q && filter === "open") filter = "all";
  return tasks
    .filter(
      (t) =>
        (!dir || t.dir === dir) &&
        inFilter(t, filter) &&
        (!q ||
          [t.title, t.goal, t.projectName, t.attention.reason, t.attention.action, ...runIdsOf(t)]
            .filter(Boolean)
            .join(" ")
            .toLocaleLowerCase()
            .includes(q)),
    )
    .sort(
      (a, b) =>
        rank[a.attention.category] - rank[b.attention.category] ||
        Number(new Date(b.updatedAt ?? 0)) - Number(new Date(a.updatedAt ?? 0)) ||
        a.id.localeCompare(b.id),
    );
}
// With one project picked the list shows only its tasks, while the side menu's Tasks badge counts every project's: this is
// how many of that badge's tasks (needs you, the same rule as needYouCount) the list is not showing. 0 with all projects.
export const elsewhereNeedYou = (tasks: TaskView[], scope: string) =>
  scope ? tasks.filter((t) => t.attention.category === "needs-you" && t.dir !== scope).length : 0;
export const queuedInputs = (t: TaskView) =>
  (t.inputs ?? []).filter((i) => ["received", "queued", "dispatched"].includes(i.state));
export function canAcceptTask(t: TaskView, result?: TaskResult) {
  return (
    !!result &&
    t.actions?.accept !== false &&
    !t.queuePaused &&
    result.id === t.currentResultId &&
    !t.decision &&
    !t.activeRun &&
    !queuedInputs(t).length &&
    t.attention.category !== "completed"
  );
}
export const taskHref = (t: Pick<TaskView, "id" | "dir">) =>
  `?view=task&task=${encodeURIComponent(t.id)}&dir=${encodeURIComponent(t.dir || "")}`;
export const taskStatus = (t: TaskView) => t.attention?.reason || t.status || "Saved";
// The last path part of a project dir, without its .kaizen folder.
export const dirName = (dir: string) =>
  dir
    .replace(/[\\/]\.kaizen$/, "")
    .split(/[\\/]/)
    .pop() || "";
export const projectLabel = (t: TaskView, projects: TaskPageData["projects"] = []) =>
  t.projectName ||
  projects.find((p) => p.dir === t.dir)?.name ||
  projects.find((p) => p.dir === t.dir)?.label ||
  (t.dir ? dirName(t.dir) : "Choose a project");
// What the conversation shows: no boundary markers, no internal continuation prompt, only the newest result message.
export function visibleMessages(messages: TaskView["messages"] = []) {
  if (!messages?.length) return [];
  const clean = messages.filter((m) => {
    if (m.type === "boundary") return false;
    if (m.role === "user" && m.text.includes("Continue production under the frozen task policy")) return false;
    return true;
  });
  const last = clean.reduce((at, m, i) => (m.type === "result" ? i : at), -1);
  return clean.filter((m, i) => !(m.type === "result" && i !== last));
}
// Newest-created last; the page opens on the current result unless someone picked another.
export const sortedResults = (results: TaskResult[] = []) =>
  [...results].sort((a, b) => Number(new Date(a.createdAt ?? 0)) - Number(new Date(b.createdAt ?? 0)));
// Archive is always offered; Abandon only for a live run; Delete only before any run exists.
export const closeActions = (t: TaskView) =>
  t.actions ?? { abandon: !!t.activeRun, delete: !t.activeRun && !(t.runs ?? []).length };
export const runIdsOf = (t: TaskView) => [
  ...new Set([...(t.runs ?? []).map((r) => (typeof r === "string" ? r : r.id)), ...(t.activeRun ? [t.activeRun] : [])]),
];

// The words a person gave, without the board's own scaffolding: `#` marks, HTML comments, and a bare Request or Inbox heading.
// A request as the board stored it, without the scaffolding the inbox added around the person's words.
export function cleanRequest(raw = "") {
  return raw
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/^\s*#+\s*Request\s*$/gim, "")
    .replace(/^\s*#+\s*Inbox\b[\s\S]*$/im, "")
    .trim();
}
export function cleanTitle(raw = "") {
  const line = raw
    .replace(/<!--[\s\S]*?-->/g, "")
    .split("\n")
    .map((l) => l.replace(/^\s*#+\s*/, "").trim())
    .find((l) => l && !/^(request|inbox)$/i.test(l));
  return line ? line[0].toUpperCase() + line.slice(1, 160) : "";
}
export const taskTitle = (t: { title: string; goal?: string }) => cleanTitle(t.title) || cleanTitle(t.goal) || t.title;
// A roadmap's own bookkeeping at the end of a title, "(roadmap #4 · after #1)", apart from the words: the row shows it in grey.
export function splitTitle(title: string): { title: string; note: string } {
  const m = /^(.+?)\s*\(((?:roadmap #|after |blocked)[^()]*)\)?$/i.exec(title);
  return m ? { title: m[1], note: m[2][0].toUpperCase() + m[2].slice(1) } : { title, note: "" };
}
const sameName = (t: TaskView) => t.dir + "\0" + taskTitle(t).toLowerCase();
// Several runs of one project can start from the same words: those rows name their run, so they can be told apart.
export function repeatedTitles(tasks: TaskView[]): (t: TaskView) => string {
  const n = new Map<string, number>();
  for (const t of tasks) n.set(sameName(t), (n.get(sameName(t)) ?? 0) + 1);
  return (t) => ((n.get(sameName(t)) ?? 0) > 1 ? (runIdsOf(t).at(-1) ?? "") : "");
}
// How a tool is named on screen: its own name, else the word the run recorded.
export const AGENT_NAMES: Record<string, string> = {
  claude: "Claude",
  codex: "Codex",
  gemini: "Gemini",
  agy: "Antigravity",
  opencode: "OpenCode",
  cursor: "Cursor",
};
export const agentName = (agent: string) => AGENT_NAMES[agent] ?? agent;
