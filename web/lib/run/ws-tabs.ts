// The workspace centre's logic without the DOM, so it is tested alone (ws-tabs.test.ts):
// which runs the panel's picker lists, which are History, how stage terminals are named, and
// how the old per-run tab layouts move to their workspace.
// A screen's layout is a tmux-style tree (lib/run/layout.ts, no DOM there); re-exported so the board code and its
// tests keep their imports.
import { gitDue } from "../rail/rules.ts";
import { loopbackUrl } from "./preview.ts";
export { loopbackUrl, previewIn, previewOpens } from "./preview.ts";
import { leaves, prune, wsKey, type Node } from "./layout.ts";
export { leaves, nearestPane, prune, wsKey, type Box, type Node } from "./layout.ts";

// A run that is over: abandoned, or done and neither waiting on an approval nor on its commit. It is History.
export const finished = (c) =>
  c.kind === "run" && (c.status === "abandoned" || (c.status === "done" && c.accept !== "needs" && !gitDue(c)));
const here = (c, dir: string, ws: string, wsOfCard) => c.state === dir && wsOfCard(c) === ws;
// The cards whose agent terminals get tabs in a workspace: runs not over, and tasks whose agent is open.
export const liveIn = (cards: any[], dir: string, ws: string, wsOfCard) =>
  cards.filter(
    (c) =>
      !c.archived && here(c, dir, ws, wsOfCard) && (c.kind === "idea" ? !!c.pty : c.kind === "run" && !finished(c)),
  );
// History: the workspace's finished runs, newest first.
export const historyOf = (cards: any[], dir: string, ws: string, wsOfCard) =>
  cards.filter((c) => finished(c) && here(c, dir, ws, wsOfCard)).sort((a, b) => (b.moved ?? 0) - (a.moved ?? 0));

type Saved = { tabs: any[]; hidden: string[]; screens: { id: string; tree: Node; focus: string }[]; on: string | null };
// Moves each card's old saved layout (keyed by the card) to its workspace's key. A key no
// card on the board owns is left as it is. Returns whether anything moved.
export function migrate(all: Record<string, Saved>, cards: any[], keyOf: (c) => string, wsOfCard): boolean {
  let moved = false;
  for (const c of cards) {
    const old = keyOf(c),
      from = all[old];
    if (!from) continue;
    const to = (all[wsKey(c.state, wsOfCard(c))] ||= { tabs: [], hidden: [], screens: [], on: null });
    const placed = new Set(to.screens.flatMap((s) => leaves(s.tree)));
    for (const t of from.tabs ?? []) if (!to.tabs.some((x) => x.id === t.id)) to.tabs.push(t);
    for (const h of from.hidden ?? []) if (!to.hidden.includes(h)) to.hidden.push(h);
    // An item sits in one screen only: a leaf the workspace already shows is dropped here.
    for (const s of from.screens ?? []) {
      const tree = s.tree && prune(s.tree, (id) => !placed.has(id));
      if (!tree) continue;
      leaves(tree).forEach((id) => placed.add(id));
      to.screens.push({ ...s, tree, focus: leaves(tree).includes(s.focus) ? s.focus : leaves(tree)[0] });
    }
    to.on ??= from.on;
    delete all[old];
    moved = true;
  }
  return moved;
}

// A run that waits on the user (an approval, a question, a done run to accept).
export const awaiting = (c) =>
  c.kind === "run" &&
  (c.status === "waiting" ||
    (c.status === "done" && c.accept === "needs") ||
    gitDue(c) ||
    !!(c.pty?.alive && c.pty.asking));
// The panel's picker: the workspace's runs not over (waiting on you first, then the newest), as the
// sidebar count shows them.
export const pickable = (cards: any[], dir: string, ws: string, wsOfCard) =>
  liveIn(cards, dir, ws, wsOfCard)
    .filter((c) => c.kind === "run")
    .sort((a, b) => +awaiting(b) - +awaiting(a) || (b.moved ?? 0) - (a.moved ?? 0));
// The run the panel shows: the one picked while it is still pickable or History, else the first
// waiting/newest, else none.
export const chosen = (live: any[], hist: any[], picked?: string | null, keyOf: (c) => string = (c) => c.id) =>
  [...live, ...hist].find((c) => keyOf(c) === picked) ?? live[0] ?? null;
// A run the picker lists that this visit has not seen yet: it was just created.
export const newRun = (live: any[], seen: Set<string>, keyOf: (c) => string = (c) => c.id) =>
  live.find((c) => !seen.has(keyOf(c)));

// The terminal the board launched for each stage of a run: plan/impl/review sub-tab -> pty key.
// plan, impl and review are recorded when the board launches them (the task's agent once its run
// exists, /decide, /fix). A plan that was not recorded falls back to the session no stage claims,
// and only until a later stage has been launched.
export function stageKeys(c): Record<string, string> {
  if (c?.kind !== "run") return {};
  const all: string[] = c?.pty?.all ?? [],
    st = c?.pty?.stages ?? {},
    out: Record<string, string> = {};
  for (const s of ["explore", "impl", "review"]) if (st[s] && all.includes(st[s])) out[s] = st[s];
  if (st.plan && all.includes(st.plan)) out.plan = st.plan;
  // Fallback for a terminal the board did not record (a run it did not start): the lone unclaimed agent
  // is named by the run's current stage (column 1 plan, 2 build, 3 review); at any other point it stays plain.
  const first = all.find((k) => !Object.values(st).includes(k)),
    now = c.stage === "explore" ? "explore" : { 1: "plan", 2: "impl", 3: "review" }[c.column as number];
  if (first && now && !Object.keys(st).length) out[now] = first;
  return out;
}

// A run's terminals as centre tabs: those a stage claimed are named "Plan · Claude", "Build · Claude",
// "Review · Claude"; the rest keep the agent's name, numbered when there are several.
export function stageTabs(c, agent: string): { key: string; title: string }[] {
  const word = { explore: "Explore", plan: "Plan", impl: "Build", review: "Review" },
    all: string[] = c?.pty ? (c.pty.all ?? [c.pty.key]) : [],
    by = new Map(Object.entries(stageKeys(c)).map(([s, k]) => [k, word[s]])),
    free = all.filter((k) => !by.has(k)),
    now = c?.stage === "explore" ? "Explore" : word[{ 1: "plan", 2: "impl", 3: "review" }[c?.column as number] ?? ""],
    last = all.at(-1);
  // One terminal can carry several stages: the newest staged one is named for where the run is now.
  if (now && last && by.has(last)) by.set(last, now);
  return all.map((key) => ({
    key,
    title: by.has(key) ? `${by.get(key)} · ${agent}` : agent + (free.length > 1 ? " " + (free.indexOf(key) + 1) : ""),
  }));
}

// A run at review or done: its localhost Preview may open the Browser.
export const reviewing = (c) => c.kind === "run" && (c.column === 3 || c.status === "done");
// The address the Browser opens for a run: the Preview's first localhost address on a port the
// workspace's own processes listen on (`ports`, from /devports), else the first such port, else
// the Preview's first address. Another project on the Preview's port never wins.
// ponytail: with no Preview match the lowest port wins, which may be an asset server (Vite) over the app.
export function devUrl(pv: string | null | undefined, ports: number[]): string | undefined {
  const all = pv
    ? [...pv.matchAll(/https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?[^\s)`'"<>]*/g)].map((m) => m[0])
    : [];
  const portOf = (u: string) => Number(new URL(u).port || 80);
  return all.find((u) => ports.includes(portOf(u))) ?? (ports.length ? `http://localhost:${ports[0]}` : all[0]);
}
// Runs that moved into review or done since the last tick and have not opened the Browser yet (`seen`). `before` is the
// keys present and not yet reviewing on the last tick: a run must have been seen short of review to have moved there. A
// finished run that only shows up later (the board's card lists fill in over a few ticks) has not moved, and opened
// the Browser again and again as each old run arrived.
export const toOpen = (cards: any[], before: Set<string>, seen: string[], keyOf: (c) => string) =>
  cards.filter((c) => reviewing(c) && before.has(keyOf(c)) && !seen.includes(keyOf(c)));
// The `before` set for the next tick.
export const notYetReviewing = (cards: any[], keyOf: (c) => string) =>
  new Set(cards.filter((c) => !reviewing(c)).map(keyOf));

// The sidebar card's agents, the project drag's moveTo and gitDue moved to lib/rail (no DOM there); re-exported so the run view and its tests keep their imports.
export * from "@lib/rail/agents.ts";
export { moveTo, gitDue, dueWord } from "@lib/rail/rules.ts";
export { branchSlug } from "@lib/project/branch.ts";
// The port of a loopback address (localhost, 127.0.0.1, [::1]), or null for anything else.
export function localPort(u: string): number | null {
  try {
    const x = new URL(u);
    return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(x.hostname) && x.port ? Number(x.port) : null;
  } catch {
    return null;
  }
}
