// The concepts of a run, for its task's page: which design was chosen for it, and when, so the page can show it where it happened.
// An approved one is design/concept/<name>/concept.json (skills/kaizen-concept, step 10); while the user still chooses, the run has
// only its cards (concept-cards.md). Read only, and everything found is treated as data: a project can come from anywhere.
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, join, sep } from "node:path";

export type ConceptStep = "plan" | "build" | "review" | "done";
export type Concept = {
  title: string;
  name?: string;
  choosing?: boolean;
  earlier?: boolean; // chosen before this run began
  before: ConceptStep | null; // the step it came before; null: after the end
  at?: number;
  text?: string;
  shots: string[]; // paths under the concept's folder, one per screen
};
const SLUG = /^(?!\.+$)[\w.-]+$/,
  SHOT = /^screens\/(?!\.)[\w .-]+\.(?:png|jpe?g|webp)$/i,
  DAY = /^\d{4}-\d{2}-\d{2}$/;
const text = (f: string) => { try { return readFileSync(f, "utf8"); } catch { return ""; } };
const doc = (f: string): any => { try { const v = JSON.parse(text(f)); return v && typeof v === "object" ? v : null; } catch { return null; } };
const mtime = (f: string) => { try { return statSync(f).mtimeMs; } catch { return 0; } };
const day = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const str = (v: unknown, n = 300) => (typeof v === "string" ? v.trim().slice(0, n) : "");

type Mark = { t: number; stage: string; awaiting: string };
const marks = (log: string): Mark[] => log.split("\n").flatMap((l) => {
  const m = /^(\d{4}-\S+Z) (\w+) (\S+)$/.exec(l.trim()), t = m ? Date.parse(m[1]!) : NaN;
  return m && !Number.isNaN(t) ? [{ t, stage: m[2]!, awaiting: m[3]! }] : [];
});
// A plan put to the user in the same minute as the concept was made with it, not before it.
const SAME = 120_000;
export function placeOf(t: number | null, log: Mark[]): ConceptStep | null {
  if (t === null) return "plan";
  const first = (f: (m: Mark) => boolean) => log.find(f)?.t ?? Infinity;
  if (t >= first((m) => m.stage === "done")) return null;
  if (t >= first((m) => m.stage === "review")) return "done";
  if (t >= first((m) => m.stage === "build")) return "review";
  return t > first((m) => m.stage === "plan" && m.awaiting === "approvals.plan") + SAME ? "build" : "plan";
}
// When it was approved. A bare date is made exact by the files written that day; a clone's file times say nothing, so they count
// only when they fall on that day.
function approvedAt(approved: string, files: string[], log: Mark[]): number | null {
  if (!DAY.test(approved)) { const t = Date.parse(approved); return Number.isNaN(t) ? null : t; }
  const exact = files.map(mtime).find((t) => t && day(t) === approved);
  if (exact) return exact;
  const build = log.find((m) => m.stage === "build")?.t;
  return build && approved > day(build) ? Date.parse(approved + "T23:59:59") : null;
}

export function runConcepts(state: string, id: string): Concept[] {
  const run = join(state, "runs", id), root = join(dirname(state), "design", "concept"),
    log = marks(text(join(run, "stages.log"))),
    cards = join(run, "concept-cards.md"),
    part = /^## (?:Concept|Konsep)[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(text(join(run, "01-plan.md")))?.[1]?.trim() ?? "",
    named = new Set([...part.matchAll(/design\/concept\/([\w.-]+)/g)].map((m) => m[1]!));
  let names: string[] = [];
  try { names = readdirSync(root); } catch { /* no concepts in this project */ }
  const out: Concept[] = names.filter((n) => SLUG.test(n)).flatMap((name): Concept[] => {
    const f = join(root, name, "concept.json"), j = doc(f);
    if (!j || !(j.run === id || named.has(name)) || (j.status !== "approved" && j.status !== "superseded")) return [];
    // A concept the plan names was there when the plan was last written, however late its own file was touched again.
    const approved = str(j.approved_at, 40), told = approvedAt(approved, [f, cards], log),
      at = told !== null && named.has(name) && DAY.test(approved) ? Math.min(told, mtime(join(run, "01-plan.md"))) : told,
      began = log[0]?.t, earlier = j.run !== id && !!began && (at !== null ? at < began : DAY.test(approved) && approved < day(began));
    return [{
      name, title: str(j.title, 120) || name, before: placeOf(at, log), text: str(j.feature) || undefined,
      ...(at !== null ? { at } : {}), ...(earlier ? { earlier } : {}),
      shots: (Array.isArray(j.screens) ? j.screens : []).map((s: any) => (Array.isArray(s?.shots) ? s.shots[0] : null))
        .filter((s: unknown): s is string => typeof s === "string" && SHOT.test(s)).slice(0, 10),
    }];
  });
  // A concept from before concept.json is only told in the plan.
  if (!out.length && part) {
    const title = /\*\*(?:Approved|Chosen)[^*]*\*\*:?\s*\**([^*(,.\n]{2,80})/i.exec(part)?.[1] ?? /(?:Approved|Chosen):\s*\**([^*(,.\n]{2,80})/i.exec(part)?.[1];
    return title ? [{ title: title.trim(), before: placeOf(mtime(cards) || mtime(join(run, "votes.json")) || null, log), text: part.slice(0, 4000), shots: [] }] : [];
  }
  if (out.some((c) => !c.earlier)) return out.sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
  // Still choosing: its cards are there and nothing was decided. Cards left behind by a run that went on without one say nothing.
  const s = doc(join(run, "state.json")), stage = str(s?.stage, 20), last = log.at(-1)?.t ?? 0;
  // The user asked for designs and none is chosen yet: it is the step at work, with or without cards.
  if (s?.step === "concept" && stage === "plan") out.push({ title: "", choosing: true, before: "plan", text: text(cards).slice(0, 8000) || undefined, shots: [] });
  else if (existsSync(cards) && s?.awaiting !== "approvals.plan" && (stage === "plan" || stage === "explore" || (["build", "review"].includes(stage) && mtime(cards) >= last)))
    out.push({ title: "", choosing: true, before: stage === "build" ? "review" : stage === "review" ? "done" : "plan", text: text(cards).slice(0, 8000), shots: [] });
  return out;
}

/** The file of one of a concept's pictures, or null. It must really lie in that concept's folder, links followed. */
export function conceptShot(state: string, name: string, p: string): string | null {
  if (!SLUG.test(name) || !SHOT.test(p)) return null;
  try {
    const root = realpathSync(join(dirname(state), "design", "concept", name)), base = realpathSync(dirname(state)), f = realpathSync(join(root, p));
    return root.startsWith(base + sep) && f.startsWith(root + sep) && statSync(f).isFile() ? f : null;
  } catch { return null; }
}
