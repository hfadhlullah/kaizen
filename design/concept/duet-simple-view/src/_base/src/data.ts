// Sample tasks and one chat, with the clockwork that moves them: a decision waits 5 seconds (Undo) before it counts,
// work goes step by step, a finished plan or result comes back to the chat. `?still=1` stops the clocks for pictures.
import type { Screen } from "@lib/run/layout.ts";
import { create } from "zustand";

export type State = "review" | "input" | "working" | "todo" | "next" | "scheduled" | "done" | "failed";
export type Task = {
  id: string; title: string; project: string; agent: "claude" | "codex"; state: State; when: string; line: string;
  ask?: "plan" | "question" | "result" | "explore";
  exploring?: boolean; brief?: [string, string][]; // an idea looked into before any plan, and what came out of it
  plan?: string[]; step?: number; sum?: string; question?: string; options?: string[];
  files?: [string, number, number][]; tests?: number; note?: string;
  pending?: { label: string; left: number; to: Partial<Task>; say: string };
  ship?: "no" | "going" | "done"; off?: boolean;
  found?: { text: string; size: string; fixed?: boolean }[]; // what the review wants fixed
  left?: string[]; notes?: string[]; tree?: string; pr?: "draft" | "open" | "merged"; commit?: string; opts?: Opts; // not done, notes, own worktree's branch, pull request, commit message, how it runs
  review?: string[]; // what the independent review checked and found
  thread?: { from: "you" | "kaizen"; text: string }[];
  direct?: "kaizen" | "outside"; // given straight to Claude or Codex, not to kaizen: in one of its terminals, or anywhere else on this computer
};
/** How a task runs. The defaults are in `prefs`; one task can differ. */
export type Opts = { agent: "claude" | "codex"; account: string; run: "lite" | "full"; explore: boolean; yolo: boolean };
export type Msg = { id: string; from: "you" | "kaizen"; at: string; text?: string; task?: string; project?: string; choose?: string; edit?: { file: string; files: [string, number, number][]; title: string; url: string; state: "working" | "new" | "going" | "pushed" | "undone" } };

const q = new URLSearchParams(location.search);
/** The view you left kaizen in, Simple or Full. Each device has its own; the desktop and phone pictures count as two. */
export const VIEW = `duet-view-${innerWidth <= 640 ? "phone" : "desktop"}`;
export const still = q.has("still"), scene = q.get("s") ?? "";
/** Where a scenario starts: its page and the task open beside it. */
const AT: Record<string, [string?, string?]> = { task: [, "search"], result: [, "invoice"], preview: ["terminal", "invoice"], point: ["terminal", "invoice"], done: [, "invoice"], stop: [, "search"], schedule: [, "report"], agent: ["terminal"], shell: ["terminal"], browser: ["terminal"], askterm: ["terminal"], direct: ["tasks"], run: ["terminal", "invoice"], explore: ["chat"], editor: ["terminal"], icebox: ["icebox"], older: ["older"], settings: ["settings"], newtask: ["chat"], findings: [, "invoice"], changes: [, "invoice"], pr: [, "invoice"], backlog: [, "login"], runnotes: [, "invoice"], taskmenu: [, "search"], options: [, "deps"], board: ["board"], split: ["terminal"], nohome: ["terminal"], find: ["terminal"], tree: ["terminal"], notes: ["notes"],  askq: ["chat"], small: ["chat"], opened: ["chat"], daily: ["chat"], unsure: ["chat"], voice: ["chat"], changed: ["chat"] };
export const task0 = AT[scene]?.[1] ?? null, tab0 = (home: string) => AT[scene]?.[0] ?? (["tasks", "search", "terminal", "chat"].includes(scene) ? scene : home), menu0 = innerWidth <= 640 && ["menu", "new", "project", "computers", "clone", "worktree", "sessions", "many"].includes(scene);
export type Open = { id: string; kind: "claude" | "codex" | "shell" | "browser" | "editor"; file?: string; title: string; project: string; task?: string; state: "working" | "idle" | "stopped" | "input"; lines: string[]; ask?: string[]; url?: string; msg?: string; hidden?: boolean; tree?: string }; // `project` is "" for one that belongs to no project; `tree`: the worktree it works in
export const siteOf = (t: { id?: string; project: string }) => (t.id === "dark" ? "localhost:5173/menu" : t.project === "orders-api" ? "localhost:4000/orders" : "localhost:5173/invoices/1042");
const OPENS: Open[] = [
  { id: "o1", kind: "claude", title: "Phone layout for receipts", project: "kedai-web", task: "receipt", state: "working", lines: ["> Receipts are hard to read on a phone", "", "Reading src/receipt.tsx", "Reading src/receipt.css", "Writing the plan"] },
  { id: "o2", kind: "codex", title: "Fix slow search on orders", project: "orders-api", task: "search", state: "working", lines: ["> Search feels slow on the orders page", "", "4.1 s for one search, it reads all 12,480 orders", "CREATE INDEX orders_search"] },
  scene === "askterm" ? { id: "o3", kind: "claude", title: "Menu photos", project: "kedai-web", state: "input", lines: ["> Make the menu photos smaller", "", "38 photos are over 2 MB.", "Run: bun run shrink-photos", "Allow this command?"], ask: ["Yes", "No"] } : { id: "o3", kind: "claude", title: "Menu photos", project: "kedai-web", state: "stopped", lines: ["> Make the menu photos smaller", "", "38 photos resized.", "Stopped 1 hour ago"] },
];
export const PROJECTS = ["kedai-web", "orders-api", "kaizen", ...(scene === "many" ? ["blog", "bakery-site", "booking-app", "cashier", "delivery-map", "gym-tracker", "loyalty-cards", "menu-printer", "newsletter", "school-forms", "stock-count"] : [])];
if (scene === "editor" || scene === "find") OPENS.unshift({ id: "o9", kind: "editor", title: "Editor, kedai-web", project: "kedai-web", state: "idle", lines: [], file: "src/invoice/page.tsx" });
if (scene === "tree" || scene === "worktree") OPENS.unshift({ id: "o9", kind: "claude", title: "Export invoices as PDF", project: "kedai-web", task: "invoice", tree: "invoice-pdf", state: "idle", lines: ["> Let shops download an invoice as a PDF", "", "Working in the worktree invoice-pdf", "3 files changed, 41 tests pass"] });
if (scene === "nohome") OPENS.unshift({ id: "o9", kind: "claude", title: "Claude, no project", project: "", state: "idle", lines: ["Claude in ~", "What do you want to do?"] });
if (scene === "run") OPENS.unshift({ id: "o9", kind: "claude", title: "Export invoices as PDF", project: "kedai-web", task: "invoice", state: "idle", lines: ["> Let shops download an invoice as a PDF", "", "3 files changed, 41 tests pass", "Built and reviewed. Waiting for your approval."] });
if (scene === "many") ["Fix the opening hours,bakery-site,working", "Shorter checkout form,cashier,input", "Map loads twice,delivery-map,working", "Write the July newsletter,newsletter,stopped", "Print two menus on a page,menu-printer,stopped", "Count stock by shelf,stock-count,working", "Reminder the day before,booking-app,stopped", "Sort posts by date,blog,stopped", "Weekly streak,gym-tracker,stopped", "Stamp card colours,loyalty-cards,stopped", "Parent sign up form,school-forms,stopped"].forEach((x, i) => { const [title, project, state] = x.split(",") as [string, string, Open["state"]]; OPENS.push({ id: "m" + i, kind: i % 3 ? "claude" : "codex", title, project, state, lines: ["> " + title], ...(state === "input" && { ask: ["Yes", "No"], lines: ["> " + title, "", "Remove the second address field?"] }) }); });

const TASKS: Task[] = [
  { id: "invoice", title: "Export invoices as PDF", project: "kedai-web", agent: "claude", state: "review", ask: "result", when: "7:48", line: "3 files changed, 41 tests pass", sum: "Every invoice has a Download button. The PDF has the shop's logo, the items and the tax.",
    files: [["src/invoice/pdf.ts", 128, 0], ["src/invoice/page.tsx", 34, 6], ["test/invoice.test.ts", 52, 0]], tests: 41, note: "The review found 3 things.", tree: "invoice-pdf", commit: "Export invoices as PDF", left: ["Send the invoice by email", "Let a shop change the PDF's colours"], notes: ["The tax number comes from the shop's profile."],
    found: [{ text: "Pressing Download twice saves two files", size: "Medium" }, { text: "Long shop names wrap to a second line", size: "Small" }, { text: "The PDF has no page numbers", size: "Small" }], plan: ["Draw the invoice as a PDF", "Add a Download button to every invoice", "Test long names and big orders"],
    review: ["Downloaded 3 invoices, every total matches the page", "41 tests pass"],
    thread: [{ from: "you", text: "Let shops download an invoice as a PDF" }, { from: "kaizen", text: "Built and reviewed. There is a Download button on every invoice." }] },
  { id: "postgres", title: "Move orders to Postgres", project: "orders-api", agent: "codex", state: "input", ask: "question", when: "8:20", line: "Keep the old SQLite file?",
    question: "The move is ready. Should I keep the old SQLite file?", options: ["Keep it 30 days", "Delete the old file"], plan: ["Create the Postgres tables", "Copy 12,480 orders", "Switch the API over", "Check the totals match"], step: 3,
    thread: [{ from: "you", text: "Move the orders to Postgres, and do not lose any" }, { from: "kaizen", text: "All 12,480 orders are copied and the totals match." }] },
  { id: "dark", title: "Dark mode for the menu page", project: "kedai-web", agent: "claude", state: "input", ask: "plan", when: "8:32", line: "Plan ready",
    plan: ["Add dark colours to the theme file", "Follow the phone's own setting", "Add a switch to the menu page", "Check every photo and price is readable"],
    thread: [{ from: "you", text: "Also add dark mode to the menu page" }] },
  { id: "search", title: "Fix slow search on orders", project: "orders-api", agent: "codex", state: "working", when: "8:16", line: "Adding an index",
    plan: ["Measure the slow query", "Add an index", "Load 50 orders at a time", "Measure again"], step: 1,
    thread: [{ from: "you", text: "Search feels slow on the orders page, can you fix it?" }, { from: "kaizen", text: "One query reads every order. An index should fix it." }] },
  { id: "receipt", title: "Phone layout for receipts", project: "kedai-web", agent: "claude", state: "working", when: "8:29", line: "Writing the plan", thread: [{ from: "you", text: "Receipts are hard to read on a phone" }] },
  { id: "rename", title: "Rename the product photos", project: "kedai-web", agent: "claude", state: "working", when: "8:40", line: "Renaming 214 photos", direct: "outside", thread: [{ from: "you", text: "Rename every product photo to the product's name" }, { from: "kaizen", text: "214 photos. I am renaming them and updating the links." }] },
  { id: "deps", title: "Update the test packages", project: "kaizen", agent: "codex", state: "todo", when: "Mon", line: "Not started" },
  { id: "logo", title: "Swap the old logo in emails", project: "kedai-web", agent: "claude", state: "todo", when: "Mon", line: "Not started" },
  { id: "totals", title: "Show daily totals on the dashboard", project: "orders-api", agent: "codex", state: "next", when: "", line: "Starts after the Postgres move" },
  { id: "report", title: "Weekly sales summary", project: "orders-api", agent: "claude", state: "scheduled", when: "Mon 7:00", line: "Every Monday, 7:00" },
  { id: "notes", title: "Write the release notes", project: "kaizen", agent: "claude", state: "done", when: "8:10", line: "Finished 20 minutes ago", direct: "outside", thread: [{ from: "you", text: "Write short release notes from the last commits" }, { from: "kaizen", text: "Done. They are in CHANGELOG.md, 6 lines." }] },
  { id: "login", title: "Stay signed in for 30 days", project: "kedai-web", agent: "claude", state: "done", when: "Tue", line: "Pushed to main", ship: "done", commit: "Stay signed in for 30 days", left: ["Sign out of every device at once", "Show where you are signed in"], thread: [{ from: "you", text: "People have to sign in every day, make it 30 days" }] },
  { id: "typo", title: "Fix the typo on checkout", project: "kedai-web", agent: "codex", state: "done", when: "Tue", line: "Pushed to main", ship: "done" },
];
const BRIEF: [string, string][] = [["For", "Regulars who come at least twice a month. That is 4 in 10 of your customers."], ["Best way", "A digital stamp card: the tenth coffee is free. No points, no app to install."], ["Risk", "One free coffee in ten costs about 4% of coffee sales."], ["Still open", "Do old customers start with a few stamps?"]];
if (scene === "explore") TASKS.unshift({ id: "loyal", title: "Loyalty card for regulars", project: "kedai-web", agent: "claude", state: "input", ask: "explore", when: "8:40", line: "Exploring", brief: BRIEF, thread: [{ from: "you", text: "Should we add a loyalty card?" }] });
const CHAT: Msg[] = [
  { id: "m1", from: "kaizen", at: "8:02", text: "Morning. The invoice export is finished and reviewed." },
  { id: "m2", from: "kaizen", at: "8:02", task: "invoice", project: "kedai-web" },
  { id: "m3", from: "you", at: "8:15", text: "Search feels slow on the orders page, can you fix it?", project: "orders-api" },
  { id: "m4", from: "kaizen", at: "8:16", text: "On it. One query reads every order.", project: "orders-api" },
  { id: "m5", from: "kaizen", at: "8:16", task: "search", project: "orders-api" },
  { id: "m6", from: "kaizen", at: "8:20", task: "postgres", project: "orders-api" },
  { id: "q1", from: "you", at: "8:24", text: "Which day sold the most last week?", project: "orders-api" },
  { id: "q2", from: "kaizen", at: "8:24", text: "Saturday, with 214 orders. Friday was second with 180.", project: "orders-api" },
  { id: "m7", from: "you", at: "8:31", text: "Also add dark mode to the menu page", project: "kedai-web" },
  { id: "m8", from: "kaizen", at: "8:32", text: "Here is the plan. Nothing changes until you approve it.", project: "kedai-web" },
  { id: "m9", from: "kaizen", at: "8:32", task: "dark", project: "kedai-web" },
];
if (scene === "explore") CHAT.push({ id: "x1", from: "you", at: "8:36", text: "Should we add a loyalty card?", project: "kedai-web" }, { id: "x2", from: "kaizen", at: "8:40", text: "I looked into it. Nothing is planned or built yet.", project: "kedai-web" }, { id: "x3", from: "kaizen", at: "8:40", task: "loyal", project: "kedai-web" });
type S = {
  toast: { text: string; back?: () => void } | null; screens: Screen[]; vault: Record<string, string>;
  prefs: Prefs; full: "" | "home" | "settings";
  look: Pick<Open, "id" | "project" | "task" | "msg" | "url"> | null;
  opens: Open[]; at: string; jump: number; asked: number; projects: string[]; ideas: string[]; gone: { made?: boolean; back: () => void } | null;
  tasks: Task[]; chat: Msg[]; typing: boolean; load: "ready" | "loading" | "error"; about: string | null; to: string | null; // `about`: change this task's plan or result; `to`: only talk about it
};
export type Prefs = Opts & { plan: "big" | "always" | "never"; push: boolean; theme: "system" | "light" | "dark"; notify: boolean; hey: boolean; update: boolean };
export const useKz = create<S>()(() => ({
  toast: null, screens: scene === "split" ? [{ id: "tab0", tree: { dir: "cols", kids: ["o1", "o2"], sizes: [1, 1] }, focus: "o1" }] : [],
  vault: { "How the shop works": "# How the shop works\n\nOrders come from the counter and from the phone.\nThe kitchen sees them at once.", "Invoices": "# Invoices\n\nThe tax is 11%.\nThe tax number comes from the shop's profile.", "Deploy": "# Deploy\n\nPush to main. The server updates itself in two minutes." },
  prefs: { agent: "claude", account: "Your login", run: "full", explore: false, yolo: false, plan: "big", push: false, theme: document.documentElement.dataset.theme === "light" ? "light" : "dark", notify: true, hey: true, update: false }, full: scene === "full" || (!scene && localStorage.getItem(VIEW) === "full") ? "home" : "",
  look: scene === "preview" && innerWidth <= 640 ? { id: "look", project: "kedai-web", task: "invoice", url: "localhost:5173/invoices/1042" } : null,
  opens: scene === "empty" ? [] : OPENS, at: ["run", "editor", "find", "tree", "worktree", "nohome"].includes(scene) ? "o9" : scene === "askterm" ? "o3" : "o1", jump: 0, asked: 0, projects: PROJECTS, ideas: ["Loyalty card for regulars", "Show the shop's opening hours", "Try the new card reader"], gone: null,
  tasks: scene === "done" || scene === "pr" ? TASKS.map((t) => (t.id === "invoice" ? { ...t, state: "done", ask: undefined, ship: "no", line: "Approved, not pushed yet" } : t)) : scene === "empty" ? [] : scene === "failed" ? TASKS.map((t) => (t.id === "search" ? { ...t, state: "failed", line: "Codex stopped: usage limit until 11:00" } : t)) : scene === "clear" ? TASKS.map((t) => (["review", "input"].includes(t.state) ? { ...t, state: "working", ask: undefined, line: "Building" } : t)) : TASKS,
  chat: scene === "empty" ? [] : CHAT, typing: false, to: null, load: scene === "loading" ? "loading" : scene === "error" ? "error" : "ready", about: null,
}));
const set = useKz.setState, get = useKz.getState;
let n = 0;
export function setPrefs(p: Partial<Prefs>) { set((s) => ({ prefs: { ...s.prefs, ...p } })); if (p.theme) document.documentElement.dataset.theme = p.theme === "system" ? (matchMedia("(prefers-color-scheme:light)").matches ? "light" : "dark") : p.theme; }
const now = () => new Date().toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit" });
export const patch = (id: string, p: Partial<Task>) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...p } : t)) }));
export const say = (m: Omit<Msg, "id" | "at">) => set((s) => ({ chat: [...s.chat, { ...m, id: "n" + ++n, at: now() }] }));
export const taskOf = (id: string) => get().tasks.find((t) => t.id === id);

/** A decision: shown at once, counted after 5 seconds unless undone. */
export function decide(id: string, label: string) {
  const t = taskOf(id);
  if (!t || t.pending) return;
  const to: Partial<Task> = t.ask === "result" ? { state: "done", ask: undefined, ship: "no", line: "Approved, not pushed yet" }
    : t.ask === "explore" ? { state: "working", ask: undefined, line: "Writing the plan" } : t.exploring ? { state: "working", ask: undefined, question: undefined, line: "Exploring" }
    : t.ask === "plan" ? { state: "working", ask: undefined, step: 0, line: t.plan![0] }
    : { state: "working", ask: undefined, line: t.plan?.[t.step ?? 0] ?? "Building", question: undefined };
  const words = t.ask === "result" ? `${t.title} is done.` : t.ask === "plan" ? `Started: ${t.title}.` : t.ask === "explore" ? "Writing the plan from this." : t.exploring ? `${label}. Looking into it.` : `${label}. Carrying on with the move.`;
  set({ about: null }); // an approval closes an open change request, and the other way round
  patch(id, { pending: { label: t.ask === "question" || t.ask === "explore" ? label : "Approved", left: 5, to, say: words } });
}
export const undo = (id: string) => patch(id, { pending: undefined });
/** Asks for changes: the words go to that task and its plan or result comes back. */
export function revise(id: string, text: string) {
  const t = taskOf(id)!;
  patch(id, { pending: undefined, state: "working", ask: undefined, line: t.ask === "result" ? "Changing the result" : t.ask === "explore" ? "Exploring more" : "Changing the plan", thread: [...(t.thread ?? []), { from: "you", text }] });
  say({ from: "you", text, project: t.project });
  set({ about: null });
  setTimeout(() => {
    patch(id, { state: t.ask === "result" ? "review" : "input", ask: t.ask, brief: t.ask === "explore" ? [...t.brief!, ["You also asked", text]] : t.brief, line: t.ask === "result" ? "Changed, ready again" : "New plan ready", plan: t.ask === "plan" ? [...t.plan!, text] : t.plan });
    say({ from: "kaizen", text: "Changed. Have another look.", project: t.project });
    say({ from: "kaizen", task: id, project: t.project });
  }, 4000);
}
export function retry(id: string) { const t = taskOf(id)!; patch(id, { state: "working", off: false, line: t.plan?.[t.step ?? 0] ?? "Writing the plan" }); }
export function stop(id: string) { patch(id, { state: "failed", off: true, line: "You stopped it" }); }
export function ship(id: string) { patch(id, { ship: "going" }); setTimeout(() => patch(id, { ship: "done", line: `Pushed to ${taskOf(id)?.tree ?? "main"}` }), 1400); }
let gone = 0;
/** One line at the bottom of the screen, with a way back. */
export function toast(text: string, back?: () => void) { clearTimeout(gone); set({ toast: { text, back: back && (() => { back(); set({ toast: null }); }) } }); if (!still) gone = window.setTimeout(() => set({ toast: null }), 6000); }
/** Fixes the findings you ticked, then the result comes back with them closed. */
export function fix(id: string, picks: string[]) {
  const t = taskOf(id)!, n = `${picks.length} ${picks.length > 1 ? "findings" : "finding"}`;
  patch(id, { state: "working", ask: undefined, line: `Fixing ${n}`, pending: undefined });
  setTimeout(() => {
    const found = t.found!.map((f) => (picks.includes(f.text) ? { ...f, fixed: true } : f)), open = found.filter((f) => !f.fixed).length;
    patch(id, { state: "review", ask: "result", found, line: "Fixed, ready again", note: open ? `${open} ${open > 1 ? "findings" : "finding"} left open.` : "Every finding is fixed." });
    say({ from: "kaizen", text: `Fixed ${n} and checked again.`, project: t.project }); say({ from: "kaizen", task: id, project: t.project });
  }, 3500);
}
export function discard(id: string, file: string) { const was = taskOf(id)!.files!; patch(id, { files: was.filter((f) => f[0] !== file) }); toast("Change discarded", () => patch(id, { files: was })); }
export function laterTask(id: string, text: string) { const t = taskOf(id)!, { tasks } = get(); set({ tasks: [...tasks.map((x) => (x.id === id ? { ...x, left: x.left!.filter((l) => l !== text) } : x)), { id: "t" + ++n, title: text, project: t.project, agent: get().prefs.agent, state: "todo" as const, when: "", line: "Not started" }] }); toast("Added to To do", () => set({ tasks })); }
export function dropTask(id: string, word: string) { const { tasks } = get(); set({ tasks: tasks.filter((t) => t.id !== id) }); toast(word, () => set({ tasks })); }
export function killOpen(id: string) { set((s) => ({ opens: s.opens.filter((o) => o.id !== id) })); }
export function start(id: string) { patch(id, { agent: (taskOf(id)!.opts ?? taskOf(id)!).agent, state: "working", line: "Writing the plan" }); }
/** A question about one task stays in that task's own conversation. */
export function askTask(id: string, text: string) {
  const add = (from: "you" | "kaizen", t: string) => patch(id, { thread: [...(taskOf(id)!.thread ?? []), { from, text: t }] });
  add("you", text);
  setTimeout(() => { const t = taskOf(id)!; add("kaizen", t.state === "working" ? `Noted. Now on: ${t.line.toLowerCase()}.` : "Noted. Nothing starts until you say so."); }, 1200);
}
/** What a message needs. A question is answered. Anything else is simply done. Only work that is big, risky or hard to undo
 *  gets a plan first; when it is not clear what is wanted kaizen asks once. "Plan first" or "just do it" always wins. */
/** An idea to think about first: kaizen looks into it before there is a plan. */
export const toExplore = (x: string) => /\bexplore\b|\bshould (we|i)\b|worth it|before we build/i.test(x);
export const kindOf = (x: string) => /\bplan\b/i.test(x) ? "plan" : /just do it/i.test(x) ? "do" : /\b(pay|payments?|migrate|database|postgres|log ?in|passwords?|rebuild|redesign|rewrite|delete|remove all|whole|entire|every page|new (app|site|shop))\b/i.test(x) && !/^(what|which|why|how|when|where|who|is|are|does|do)\b/i.test(x) ? "plan" : /^(can|could|will|would) you\b/i.test(x) ? "do" : /\?\s*$|broken|^(what|which|why|how|when|where|who|is|are|does|do|explain|tell me|hi|hello|thanks)\b/i.test(x) ? "ask" : /nicer|better|improve|clean up/i.test(x) ? "unsure" : "do";
const setMsg = (id: string, p: Partial<Msg>) => set((s) => ({ chat: s.chat.map((m) => (m.id === id ? { ...m, ...p } : m)) }));
/** Comments made on the page: said in the chat and simply done. */
export function change(text: string, project: string, url: string) { say({ from: "you", text, project }); const id = doNow(project, undefined, text); setMsg(id, { edit: { ...get().chat.find((m) => m.id === id)!.edit!, url } }); return id; }
export function doNow(project: string, msg?: string, text = "") {
  if (msg) setMsg(msg, { choose: undefined });
  const small = /typo|spelling|wording|colou?r|rename/i.test(text), id = "e" + ++n;
  set((s) => ({ chat: [...s.chat, { id, from: "kaizen", at: now(), project, edit: { title: text.replace(/[.?!]+$/, "") || "The change", url: small ? "localhost:5173/checkout" : /receipt|total/i.test(text) ? "localhost:5173/receipts/1042" : "localhost:5173/checkout", file: small ? "1 file changed" : "3 files changed, 44 tests pass", files: small ? [["src/checkout.tsx", 1, 1]] : [["src/receipt.tsx", 21, 2], ["src/totals.ts", 34, 0], ["test/receipt.test.ts", 28, 0]], state: "working" } }] }));
  setTimeout(() => set((s) => ({ chat: s.chat.map((m) => (m.id === id ? { ...m, text: /^(\d\.|“|An area|\d+ parts)/.test(text) ? "Done. I changed what you pointed at." : small ? "Done. The button now says Checkout." : /receipt|total/i.test(text) ? "Done. Every receipt now shows the day's total at the bottom." : /^(\d\.|“|An area|\d+ parts)/.test(text) ? "Done. I changed what you pointed at." : "Done. The checkout page has the change.", edit: { ...m.edit!, state: "new" } } : m)) })), small ? 1500 : 3500);
  return id;
}
export function planIt(text: string, project: string, msg?: string) { if (msg) setMsg(msg, { choose: undefined }); set({ typing: true }); makeTask(text, project); }
export function editTo(m: Msg, state: "pushed" | "undone") { if (state === "undone") return setMsg(m.id, { edit: { ...m.edit!, state } }); setMsg(m.id, { edit: { ...m.edit!, state: "going" } }); setTimeout(() => setMsg(m.id, { edit: { ...m.edit!, state } }), 1400); }
/** `task`: it was added to the task list, so it is a task whatever it says. */
export function send(text: string, project = "kedai-web", task = false) {
  const about = get().about;
  if (!about) set((s) => ({ asked: s.asked + 1 }));
  if (!about && /every (day|morning|week|mon|tue|wed|thu|fri|sat|sun)/i.test(text)) {
    say({ from: "you", text, project }); set({ typing: true });
    return void setTimeout(() => { const id = "t" + ++n; set((s) => ({ typing: false, tasks: [...s.tasks, { id, title: text.replace(/[.?!]+$/, ""), project, agent: "claude", state: "scheduled", when: "", line: "Next: Monday, 7:00" }] })); say({ from: "kaizen", text: "Scheduled. Tell me here if the time should change.", project }); say({ from: "kaizen", task: id, project }); }, 900);
  }
  if (about) return revise(about, text);
  say({ from: "you", text, project });
  if (toExplore(text)) return explore(text, project);
  const plan = get().prefs.plan, own = kindOf(text), said = /\bplan\b|just do it/i.test(text); // what the message says wins over the setting
  const kind = said || own === "ask" ? own : plan === "always" ? "plan" : plan === "never" && own === "plan" ? "do" : own;
  if (task && kind !== "plan") return addTask(text, project);
  if (kind === "do") return void doNow(project, undefined, text);
  set({ typing: true });
  if (kind === "plan") return makeTask(text, project);
  setTimeout(() => {
    set({ typing: false });
    if (kind === "unsure") return say({ from: "kaizen", text: "I can try a cleaner layout now, or show you a plan first.", choose: text, project });
    say({ from: "kaizen", project, text: /broken/i.test(text) ? "What is broken, and where do you see it?" : /project/i.test(text) ? "Kedai Pagi is a shop site: a menu, a checkout and invoices. Which part do you want to know about?" : /safe/i.test(text) ? "Yes. Nothing is deleted until you say so." : "Kopi susu. It sold 96 times last week, more than any other item." });
  }, 1100);
}
/** From the task list: it is on the list and it is simply done, no plan. */
function addTask(text: string, project: string) {
  const id = "t" + ++n, title = text.replace(/[.?!]+$/, "").slice(0, 60);
  set((s) => ({ typing: false, tasks: [{ id, title: title[0]!.toUpperCase() + title.slice(1), project, agent: get().prefs.agent, state: "working", when: "now", line: "Working on it", thread: [{ from: "you", text }] }, ...s.tasks] }));
  say({ from: "kaizen", task: id, project });
  setTimeout(() => { patch(id, { state: "done", ship: "no", line: "Done, not pushed yet", sum: "It is on the page now.", files: [["src/page.tsx", 18, 4]], tests: 44 }); say({ from: "kaizen", task: id, project }); }, 5000);
}
function explore(text: string, project: string) {
  const id = "t" + ++n, title = text.replace(/^(should (we|i)|explore|is it worth it to)\s+/i, "").replace(/[.?!]+$/, "").slice(0, 60);
  set((s) => ({ typing: false, tasks: [{ id, title: title[0]!.toUpperCase() + title.slice(1), project, agent: get().prefs.agent, state: "working", when: "now", line: "Exploring", exploring: true, thread: [{ from: "you", text }] }, ...s.tasks] }));
  say({ from: "kaizen", text: "I will look into it first. Nothing gets planned or built until you say so.", project }); say({ from: "kaizen", task: id, project });
  setTimeout(() => patch(id, { state: "input", ask: "question", line: "Who is it for?", question: "Who is it for mostly?", options: ["Regulars", "New customers"] }), 2500);
}
/** What comes after an answer in Explore: the brief, and after the brief the plan. */
function onward(t: Task) {
  if (t.ask === "question" && t.exploring) setTimeout(() => { patch(t.id, { state: "input", ask: "explore", exploring: false, brief: BRIEF }); say({ from: "kaizen", text: "Here is what I found.", project: t.project }); say({ from: "kaizen", task: t.id, project: t.project }); }, 3500);
  if (t.ask === "explore") setTimeout(() => { patch(t.id, { state: "input", ask: "plan", line: "Plan ready", plan: ["Add a stamp card to each customer", "Give a stamp at checkout", "Make the tenth coffee free", "Test it with an old and a new customer"] }); say({ from: "kaizen", text: "The plan is ready.", project: t.project }); say({ from: "kaizen", task: t.id, project: t.project }); }, 3500);
}
function makeTask(text: string, project: string) {
  setTimeout(() => {
    const id = "t" + ++n, title = text.replace(/[.?!]+$/, "").slice(0, 60);
    set((s) => ({ typing: false, tasks: [{ id, title: title[0].toUpperCase() + title.slice(1), project, agent: get().prefs.agent, state: "working", when: "now", line: "Writing the plan", thread: [{ from: "you", text }] }, ...s.tasks] }));
    say({ from: "kaizen", task: id, project });
    setTimeout(() => {
      patch(id, { state: "input", ask: "plan", line: "Plan ready", plan: /pay/i.test(text) ? ["Connect the payment provider in test mode", "Add a Pay now button to checkout", "Mark an order as paid only when the provider confirms it", "Try a payment, a failure and a refund"] : ["Find where this happens now", "Make the change", "Test it on phone and desktop"] });
      say({ from: "kaizen", text: "The plan is ready.", project });
    }, 5000);
  }, 900);
}
if (!still) {
  setInterval(() => {
    for (const t of get().tasks) if (t.pending) {
      if (t.pending.left > 1) patch(t.id, { pending: { ...t.pending, left: t.pending.left - 1 } });
      else { const p = t.pending; patch(t.id, { ...p.to, pending: undefined }); onward(t); say({ from: "kaizen", text: p.say, project: t.project }); if (p.to.ship === "no" && get().prefs.push) ship(t.id); if (p.to.ship) say({ from: "kaizen", task: t.id, project: t.project }); }
    }
  }, 1000);
  setInterval(() => {
    for (const t of get().tasks) if (t.state === "working" && t.plan && t.step !== undefined) {
      if (t.step < t.plan.length - 1) patch(t.id, { step: t.step + 1, line: t.plan[t.step + 1] });
      else {
        patch(t.id, { state: "review", ask: "result", step: undefined, line: "2 files changed, 44 tests pass", files: [["src/" + t.id + ".ts", 46, 12], ["test/" + t.id + ".test.ts", 31, 0]], tests: 44, sum: t.id === "search" ? "Search on orders now takes 0.2 seconds. It took 4." : "All " + t.plan.length + " steps of the plan are done." });
        say({ from: "kaizen", text: "Finished and reviewed.", project: t.project });
        say({ from: "kaizen", task: t.id, project: t.project });
      }
    }
  }, 7000);
}
/** The one thing asked of you, in words. */
export const act = (t: Task) => (t.ask === "plan" ? "Approve the plan" : t.ask === "explore" ? "Read what I found" : t.ask === "question" ? "Answer: " + t.line.toLowerCase().replace("sqlite", "SQLite") : t.ask === "result" ? "Check the result" : t.state === "failed" ? t.line : "");
export const danger = (o: string) => o.startsWith("Delete");
export const needs = (t: Task) => t.state === "review" || t.state === "input" || (t.state === "failed" && !t.off);

/** Opens an agent, a terminal or a browser and goes to it. A task's page is reused when it is open already. */
export function openNew(kind: Open["kind"], project = "kedai-web", task?: string, from?: Msg, file?: string, tree?: string) {
  const had = kind === "editor" ? get().opens.find((o) => o.kind === "editor" && o.project === project) : from ? get().opens.find((o) => o.msg === from.id) : task && get().opens.find((o) => o.kind === kind && o.task === task);
  if (had) { if (file) set((s) => ({ opens: s.opens.map((o) => (o === had ? { ...o, file } : o)) })); return showOpen(had.id); }
  const id = "o" + (get().opens.length + 1) + "-" + ++n, at = project ? `~/Projects/${project}${tree ? `, worktree ${tree}` : ""}` : "~", where = project || "no project", t = task ? taskOf(task) : undefined;
  const lines = kind === "shell" ? [`${at} $`] : [`${kind === "claude" ? "Claude" : "Codex"} in ${at}`, "What do you want to do?"];
  set((s) => ({ opens: [...s.opens, { id, kind, project, task, file, tree, msg: from?.id, title: kind === "editor" ? `Editor, ${project}` : kind === "browser" ? (from?.edit?.title ?? t?.title ?? "Browser") : kind === "shell" ? `Terminal, ${where}` : `${kind === "claude" ? "Claude" : "Codex"}, ${where}`, state: "idle", lines, url: from?.edit?.url ?? (t && siteOf(t)) }] }));
  showOpen(id);
}
/** Work given straight to an agent in one of kaizen's terminals, listed beside the tasks while it works or waits. */
export const direct = (opens: Open[]): Task[] => opens.filter((o) => !o.task && (o.kind === "claude" || o.kind === "codex") && o.state !== "idle").map((o) => ({ id: o.id, title: o.title, project: o.project, agent: o.kind as Task["agent"], state: o.state === "input" ? "input" : o.state === "working" ? "working" : "done", when: "", line: o.state === "input" ? "Waiting for your answer" : o.state === "working" ? "Working" : "Stopped 1 hour ago", direct: "kaizen" }));
/** A conversation that ended somewhere else goes on in a kaizen terminal. */
export function continueHere(id: string) { const t = taskOf(id)!; openNew(t.agent, t.project); const at = get().at; set((s) => ({ tasks: s.tasks.filter((x) => x.id !== id), opens: s.opens.map((o) => (o.id === at ? { ...o, title: t.title, lines: [...(t.thread ?? []).map((m) => (m.from === "you" ? "> " : "") + m.text), "", "What next?"] } : o)) })); }
export const showOpen = (id: string) => set((s) => ({ at: id, jump: s.jump + 1, opens: s.opens.map((o) => (o.id === id ? { ...o, hidden: false } : o)) }));
export const showTaskAgent = (task: string) => { const o = get().opens.find((x) => x.task === task && (x.kind === "claude" || x.kind === "codex")), t = taskOf(task)!; o ? showOpen(o.id) : openNew(t.agent, t.project, task); };
/** An agent keeps running and stays in Sessions; a terminal or a browser ends. */
export const closeOpen = (id: string) => set((s) => ({ opens: s.opens.flatMap((o) => (o.id !== id ? [o] : o.kind === "claude" || o.kind === "codex" ? [{ ...o, hidden: true }] : [])) }));
const lines = (id: string, add: string[], p: Partial<Open> = {}) => set((s) => ({ opens: s.opens.map((o) => (o.id === id ? { ...o, ...p, lines: [...o.lines, ...add] } : o)) }));
export function typeIn(id: string, text: string) {
  const o = get().opens.find((x) => x.id === id)!;
  if (o.kind === "shell") return lines(id, [`$ ${text}`, text.includes("test") ? "41 pass, 0 fail" : "done"]);
  lines(id, ["", "> " + text], { state: "working" });
  setTimeout(() => lines(id, ["Done. Anything else?"], { state: "idle" }), 1800);
}
export function answerOpen(id: string, a: string) { lines(id, ["> " + a, a === "Yes" ? "38 photos resized." : "Not run. What should I do instead?"], { ask: undefined, state: "idle" }); }
export const addProject = (name: string) => set((s) => (s.projects.includes(name) ? s : { projects: [...s.projects, name] }));
export const keepIdea = (x: string) => set((s) => ({ ideas: [x, ...s.ideas.filter((i) => i !== x)], gone: null }));
export const dropIdea = (x: string) => { const was = get().ideas; set({ ideas: was.filter((i) => i !== x), gone: { back: () => set({ ideas: was, gone: null }) } }); };
export function promote(x: string) { const { ideas, tasks } = get(); set({ ideas: ideas.filter((i) => i !== x), tasks: [...tasks, { id: "t" + ++n, title: x, project: "kedai-web", agent: "claude", state: "todo", when: "", line: "Not started" }], gone: { made: true, back: () => set({ ideas, tasks, gone: null }) } }); }
if ((scene === "preview" && innerWidth > 640) || scene === "point") openNew("browser", "kedai-web", "invoice");
if (scene === "agent") openNew("codex", "orders-api");
if (scene === "shell") openNew("shell", "kedai-web");
if (scene === "browser") openNew("browser", "kedai-web");
if (scene === "askq") send("What is our best seller?");
if (scene === "small") send("Fix the typo on the checkout page");
if (scene === "daily") send("Show the daily total on every receipt");
if (scene === "unsure") send("Make the checkout page nicer");
if (scene === "newtask") send("Let customers pay online");
if (scene === "changed") revise("dark", "Keep the photos bright");
set({ jump: 0 });
if (scene === "opened") { send("Show the daily total on every receipt"); setTimeout(() => openNew("browser", "kedai-web", undefined, get().chat.at(-1)), 3700); }
