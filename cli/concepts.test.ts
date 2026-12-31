import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { conceptShot, runConcepts } from "./concepts.ts";

const root = mkdtempSync(join(tmpdir(), "kz-concepts-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const LOG = ["2026-12-17T08:00:00.000Z explore -", "2026-12-17T09:00:00.000Z plan -", "2026-12-17T10:00:00.000Z plan approvals.plan", "2026-12-17T11:00:00.000Z build -", "2026-12-17T12:00:00.000Z review -", "2026-12-17T13:00:00.000Z done -"];
let n = 0;
function project(o: { at?: string; run?: boolean; plan?: string; cards?: boolean; log?: string[]; state?: object }) {
  const p = join(root, "p" + ++n), state = join(p, ".kaizen"), run = join(state, "runs", "r1"), c = join(p, "design", "concept", "room");
  mkdirSync(run, { recursive: true });
  writeFileSync(join(run, "stages.log"), (o.log ?? LOG).join("\n") + "\n- 2026-12-17 a note somebody wrote\n");
  writeFileSync(join(run, "state.json"), JSON.stringify(o.state ?? { stage: "done", awaiting: null }));
  if (o.plan) writeFileSync(join(run, "01-plan.md"), o.plan);
  if (o.cards) writeFileSync(join(run, "concept-cards.md"), "1. The room");
  if (o.at) {
    mkdirSync(join(c, "screens"), { recursive: true });
    writeFileSync(join(c, "screens", "home.png"), "x");
    writeFileSync(join(c, "concept.json"), JSON.stringify({ title: "The room", status: "approved", approved_at: o.at, ...(o.run === false ? {} : { run: "r1" }), screens: [{ shots: ["screens/home.png", "screens/home-390.png"] }, { shots: ["../../../secret.png"] }] }));
  }
  return { p, state, c };
}

test("a concept stands where it was approved", () => {
  const where = (at: string) => runConcepts(project({ at }).state, "r1")[0]!.before;
  expect(where("2026-12-17T08:30:00.000Z")).toBe("plan");
  expect(where("2026-12-17T10:01:00.000Z")).toBe("plan"); // put to the user together with the plan
  expect(where("2026-12-17T10:30:00.000Z")).toBe("build");
  expect(where("2026-12-17T11:30:00.000Z")).toBe("review");
  expect(where("2026-12-17T12:30:00.000Z")).toBe("done");
  expect(where("2026-12-19T09:00:00.000Z")).toBe(null);
});

test("a bare date is made exact by the file's own time, only when that is the same day", () => {
  const { state, c } = project({ at: "2026-12-17" }), f = join(c, "concept.json"), noon = new Date("2026-12-17T11:30:00.000Z");
  utimesSync(f, noon, noon);
  expect(runConcepts(state, "r1")[0]).toMatchObject({ before: "review", title: "The room", shots: ["screens/home.png"] });
  // Touched again after the review, but the plan written before the build names it.
  const p2 = project({ at: "2026-12-17", plan: "## Concept\n`design/concept/room/`\n" }), late = new Date("2026-12-17T12:30:00.000Z"), early = new Date("2026-12-17T09:30:00.000Z");
  utimesSync(join(p2.c, "concept.json"), late, late);
  utimesSync(join(p2.state, "runs", "r1", "01-plan.md"), early, early);
  expect(runConcepts(p2.state, "r1")[0]!.before).toBe("plan");
  const later = new Date("2027-03-01T00:00:00.000Z"); // cloned since
  utimesSync(f, later, later);
  expect(runConcepts(state, "r1")[0]!.before).toBe("plan");
});

test("one the plan builds on was chosen earlier; one nobody names is not this run's", () => {
  const plan = "# Plan\n\n## Concept\n\n- Chosen: The room (`design/concept/room/concept.json`)\n\n## Work list\n";
  expect(runConcepts(project({ at: "2026-12-10", run: false, plan }).state, "r1")[0]).toMatchObject({ before: "plan", earlier: true });
  expect(runConcepts(project({ at: "2026-12-10", run: false }).state, "r1")).toEqual([]);
  expect(runConcepts(project({ plan: "## Concept\n- **Approved:** Canopy (2026-11-24), see there.\n" }).state, "r1")[0]).toMatchObject({ title: "Canopy", before: "plan" });
});

test("still choosing: only while the run waits for it", () => {
  const log = LOG.slice(0, 2), at = (stage: string, awaiting: string | null, l = log) => runConcepts(project({ cards: true, log: l, state: { stage, awaiting } }).state, "r1");
  expect(at("plan", null)[0]).toMatchObject({ choosing: true, before: "plan", text: "1. The room" });
  expect(at("plan", "approvals.plan")).toEqual([]);
  expect(at("done", null, LOG)).toEqual([]);
});

test("a picture is served only from the concept's own folder", () => {
  const { p, state, c } = project({ at: "2026-12-17" });
  writeFileSync(join(p, "secret.png"), "s");
  symlinkSync(join(p, "secret.png"), join(c, "screens", "link.png"));
  expect(conceptShot(state, "room", "screens/home.png")).toEndWith("home.png");
  for (const [name, f] of [["room", "screens/link.png"], ["room", "screens/../concept.json"], ["room", "concept.json"], ["..", "screens/home.png"], ["room", "screens/none.png"]]) expect(conceptShot(state, name!, f!)).toBeNull();
});
