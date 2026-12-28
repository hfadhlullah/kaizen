import { afterAll, beforeAll, expect, test } from "bun:test";
import { buildRows } from "./search-rows.ts";
import { scopeOptions, shownRows } from "./search.ts";
import type { Item } from "./search-match.ts";

const it = (group: string, title: string, more: Partial<Item> = {}): Item => ({
  group,
  title,
  hay: "",
  ico: "ws",
  act: () => {},
  ...more,
});
const none = () => {};

test("nothing typed shows no results: the palette offers its lists, with how many are in each", () => {
  const all = [
    it("Tasks", "waits", { dot: "wait" }),
    it("Tasks", "done", { dot: "done" }),
    it("Workspaces", "main"),
    it("Go to", "Settings"),
  ];
  expect(shownRows(all, "", none)).toEqual([]);
  expect(scopeOptions(all).map((s) => [s.id, s.n])).toEqual([
    ["need", 1],
    ["ws", 1],
    ["task", 2],
  ]);
  expect(scopeOptions([it("Workspaces", "main")]).map((s) => s.id)).toEqual(["ws"]); // an empty list is not offered
});

test("a list chosen shows that list alone, latest first, narrowed by what is typed", () => {
  const all = [it("Tasks", "old", { at: 1 }), it("Tasks", "new", { at: 9, dot: "wait" }), it("Workspaces", "main")];
  expect(shownRows(all, "", none, "task").map((r) => r.title)).toEqual(["new", "old"]);
  expect(shownRows(all, "", none, "need").map((r) => r.title)).toEqual(["new"]);
  expect(shownRows(all, "old", none, "task").map((r) => r.title)).toEqual(["old", 'New task "old"']);
});

test("typed: workspaces and tasks, the best group first, a few of each with a way to the rest, New task last", () => {
  const all = [
    ...Array.from({ length: 8 }, (_, i) => it("Tasks", "Fix board " + i)),
    it("Workspaces", "board-split", { name: "kaizen" }),
  ];
  const rows = shownRows(all, "board", none);
  expect(rows.map((r) => r.group)).toEqual(["Workspaces", ...Array(6).fill("Tasks"), "Create"]);
  expect(rows[6]).toMatchObject({ title: "Show all 8", scope: "task" });
});

test("a page or action shows only when its own name or keyword is being typed", () => {
  const all = [it("Go to", "Settings", { hay: "preferences config" }), it("Tasks", "Settings page")];
  expect(shownRows(all, "sett", none).map((r) => r.group)).toContain("Go to");
  expect(shownRows(all, "conf", none).map((r) => r.title)).toEqual(["Settings", 'New task "conf"']);
  expect(shownRows(all, "se", none).map((r) => r.group)).not.toContain("Go to");
});

test("the New task row hands over what was typed", () => {
  let got = "";
  const rows = shownRows([], "  fix it ", (t) => (got = t));
  expect(rows).toHaveLength(1);
  rows[0]!.act();
  expect(got).toBe("fix it");
});

// buildRows on the side menu's data.
const had = "location" in globalThis;
beforeAll(() => void (had || ((globalThis as any).location = { search: "", href: "", pathname: "/" })));
afterAll(() => void (had || delete (globalThis as any).location));
const data = () =>
  ({
    dir: "/p/kaizen/.kaizen",
    all: true,
    cards: [],
    agents: [],
    projects: [
      {
        dir: "/p/kaizen/.kaizen",
        name: "kaizen",
        workspaces: [
          { path: "/p/kaizen", branch: "main", main: true },
          { path: "/p/wt/popup", branch: "feat/popup", main: false },
        ],
      },
      { dir: "/p/tracka/.kaizen", name: "tracka", workspaces: [{ path: "/p/tracka", branch: "main", main: true }] },
    ],
    tasks: [
      {
        id: "t1",
        dir: "/p/tracka/.kaizen",
        title: "Metronome",
        status: "ready",
        attention: { category: "ready" },
        created: "2026-12-01T00:00:00Z",
      },
    ],
  }) as any;

test("typing a project's name finds its workspaces, as the side menu names them, and no other project's", () => {
  const rows = shownRows(buildRows(data(), Date.parse("2026-12-28")), "kaizen", none).filter(
    (r) => r.group === "Workspaces",
  );
  expect(rows.map((r) => r.sub)).toEqual(["kaizen", "kaizen"]);
  expect(rows[0]!.title).toBe("main");
});

test("only workspaces, tasks and the pages are listed", () => {
  expect(new Set(buildRows(data()).map((r) => r.group))).toEqual(new Set(["Workspaces", "Tasks", "Go to"]));
});
