import { expect, test } from "bun:test";
import {
  atRightEdge,
  clampPlace,
  homeItems,
  homeKey,
  homeScreens,
  homeTabs,
  isDrag,
  markOf,
  readPlace,
  readScreens,
  restoredState,
  type HomeShell,
} from "./home-window.ts";

const sh = (key: string, run = "home"): HomeShell => ({ key, run, title: key });

test("the tabs are the Home terminals the server lists, less those asked to exit", () => {
  const list = [sh("a"), sh("b", "other"), sh("c"), sh("d")];
  expect(homeTabs(list, []).map((t) => t.key)).toEqual(["a", "c", "d"]);
  expect(homeTabs(list, ["c"]).map((t) => t.key)).toEqual(["a", "d"]);
});

test("a workspace tab that stands in Home comes after its terminals, under its own key", () => {
  const g = { key: "g:1", id: "editor", kind: "editor", title: "Editor", wsk: "k", dir: "d", ws: "w" };
  expect(homeItems([sh("a"), sh("b")], ["b"], [g]).map((t) => t.key)).toEqual(["a", "g:1"]);
});

test("each terminal has a tab, a split keeps its panes, an ended one leaves, and the tab shown falls back to the last", () => {
  const one = homeScreens([], "", ["a", "b"]);
  expect(one).toEqual({
    screens: [
      { id: "a", tree: "a", focus: "a" },
      { id: "b", tree: "b", focus: "b" },
    ],
    on: "b",
  });
  expect(homeScreens(one.screens, "a", ["a", "b"])).toEqual({ screens: one.screens, on: "a" });
  expect(homeScreens(one.screens, "a", ["a", "b"]).screens).toBe(one.screens); // nothing changed: the same list
  const split = [{ id: "a", tree: { dir: "cols" as const, kids: ["a", "b"], sizes: [1, 1] }, focus: "a" }];
  expect(homeScreens(split, "a", ["a", "b"]).screens).toBe(split);
  expect(homeScreens(split, "a", ["b"])).toEqual({ screens: [{ id: "a", tree: "b", focus: "b" }], on: "a" });
  // A tab named after a terminal that left it: the next one of that name gets another id.
  expect(homeScreens([{ id: "a", tree: "b", focus: "b" }], "a", ["b", "a"]).screens.map((x) => x.id)).toEqual([
    "a",
    "a.2",
  ]);
  expect(homeScreens(one.screens, "b", [])).toEqual({ screens: [], on: "" });
});

test("saved tabs that cannot be read are dropped", () => {
  const ok = [{ id: "a", tree: "a", focus: "a" }];
  expect(readScreens(JSON.stringify(ok))).toEqual(ok);
  for (const raw of [null, "", "{", "{}", '[{"id":1}]', '[{"id":"a"}]', '[{"id":"a","tree":{}}]'])
    expect(readScreens(raw)).toEqual([]);
});

test("a drag docks with the pointer on the right edge or the window well past it, not when it only touches", () => {
  expect(atRightEdge(990, 1100, 1000)).toBe(true);
  expect(atRightEdge(600, 1080, 1000)).toBe(true);
  expect(atRightEdge(600, 1000, 1000)).toBe(false);
  expect(atRightEdge(600, 1040, 1000)).toBe(false);
});

test("a dragged spot stays inside the window", () => {
  expect(clampPlace({ x: -20, y: -5 }, 300, 1000, 800)).toEqual({ x: 0, y: 0 });
  expect(clampPlace({ x: 900, y: 790 }, 300, 1000, 800)).toEqual({ x: 700, y: 760 });
  expect(clampPlace({ x: 120, y: 80 }, 300, 1000, 800)).toEqual({ x: 120, y: 80 });
});

test("a saved spot is read only when it is two numbers", () => {
  expect(readPlace('{"x":10,"y":20}')).toEqual({ x: 10, y: 20 });
  expect(readPlace('{"x":"10","y":20}')).toBeNull();
  expect(readPlace("nope")).toBeNull();
  expect(readPlace(null)).toBeNull();
});

test("a press that moved 4 px is a drag, a finger's wobble is a tap", () => {
  expect(isDrag(1, 2)).toBe(false);
  expect(isDrag(3, 3)).toBe(true);
  expect(isDrag(0, 4)).toBe(true);
});

test("the window comes back on a page load only on a computer, only open or minimized", () => {
  expect(restoredState("open", false)).toBe("open");
  expect(restoredState("min", false)).toBe("min");
  expect(restoredState("closed", false)).toBeNull();
  expect(restoredState("open", true)).toBeNull();
  expect(restoredState(null, false)).toBeNull();
});

test("an agent shows its own mark when the sprite has one", () => {
  expect(markOf("claude")).toBe("claude");
  expect(markOf("aider")).toBe("ai");
  expect(markOf(undefined)).toBe("ai");
});

test("the pane keys move between panes and tabs, and left from the first pane goes to the page", () => {
  const l = [
    { id: "a", tree: { dir: "cols" as const, kids: ["a", "b"], sizes: [1, 1] }, focus: "a" },
    { id: "c", tree: "c", focus: "c" },
  ];
  expect(homeKey("ArrowRight", l, "a")).toEqual({ pane: "b" });
  expect(homeKey("h", l, "a")).toBe("page");
  expect(homeKey("j", l, "a")).toBeNull();
  expect([homeKey("n", l, "c"), homeKey("p", l, "a"), homeKey("2", l, "a"), homeKey("3", l, "a")]).toEqual([
    { tab: "a" },
    { tab: "c" },
    { tab: "c" },
    null,
  ]);
  expect([homeKey("r", l, "a"), homeKey("d", l, "a"), homeKey("x", l, "a")]).toEqual([
    { split: "cols" },
    { split: "rows" },
    "close",
  ]);
  expect([homeKey("c", [], ""), homeKey("?", [], ""), homeKey("x", [], "")]).toEqual(["menu", "help", null]);
});
