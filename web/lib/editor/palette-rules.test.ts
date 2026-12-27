import { test, expect } from "bun:test";
import { filterCommands, lineOf, parseQuery, recentPaths, type Cmd } from "./palette-rules.ts";
import { isUnder, movedPath, replacePlan, replaceSummary } from "./ops.ts";

test("the box reads its first character", () => {
  expect(parseQuery("agent")).toEqual({ kind: "files", text: "agent" });
  expect(parseQuery("> save ")).toEqual({ kind: "commands", text: "save" });
  expect(parseQuery(":42")).toEqual({ kind: "line", text: "42" });
  expect(parseQuery("")).toEqual({ kind: "files", text: "" });
  expect(parseQuery("+src/a.ts")).toEqual({ kind: "newfile", text: "src/a.ts" });
  expect(parseQuery("++src/lib")).toEqual({ kind: "newfolder", text: "src/lib" });
  expect(parseQuery("=src/b.ts")).toEqual({ kind: "rename", text: "src/b.ts" });
});
test("commands: every word, hidden when they cannot run", () => {
  const c = (title: string, when?: boolean): Cmd => ({ id: title, title, when, run: () => {} });
  const all = [c("Save"), c("Format file", false), c("Go to line"), c("Turn vim keys on")];
  expect(filterCommands(all, "").map((x) => x.title)).toEqual(["Save", "Go to line", "Turn vim keys on"]);
  expect(filterCommands(all, "VIM on").map((x) => x.title)).toEqual(["Turn vim keys on"]);
  expect(filterCommands(all, "format")).toEqual([]);
});
test("go to line clamps and rejects words", () => {
  expect(lineOf("42", 100)).toBe(42);
  expect(lineOf("500", 100)).toBe(100);
  expect(lineOf("0", 100)).toBe(1);
  expect(lineOf("x", 100)).toBeNull();
  expect(lineOf("", 100)).toBeNull();
});
test("recent files: the shown one last", () => {
  expect(recentPaths(["a", "b", "c"], "b")).toEqual(["c", "a", "b"]);
  expect(recentPaths([], null)).toEqual([]);
});
test("replace plan skips unsaved files and says what it did", () => {
  const hits = {
    total: 3,
    truncated: false,
    files: [
      {
        path: "a",
        hash: "1",
        matches: [
          { line: 1, col: 1, text: "" },
          { line: 2, col: 1, text: "" },
        ],
        hits: 2,
      },
      { path: "b", hash: "2", matches: [{ line: 1, col: 1, text: "" }], hits: 1 },
    ],
  };
  const plan = replacePlan(hits, ["b"]);
  expect([plan.files.map((f) => f.path), plan.skipped, plan.matches]).toEqual([["a"], ["b"], 2]);
  expect(
    replaceSummary(
      [
        { path: "a", status: "replaced", count: 2 },
        { path: "c", status: "changed", count: 0 },
        { path: "d", status: "failed", count: 0 },
      ],
      ["b"],
    ),
  ).toBe(
    "Replaced 2 in 1 file; 1 skipped (unsaved in the editor); 1 skipped (changed on disk since the search); 1 could not be changed.",
  );
});
test("a rename moves the paths inside a folder too", () => {
  expect(movedPath("src/a.ts", "src/a.ts", "src/b.ts")).toBe("src/b.ts");
  expect(movedPath("src/x/a.ts", "src/x", "lib/y")).toBe("lib/y/a.ts");
  expect(movedPath("src/xx/a.ts", "src/x", "lib/y")).toBe("src/xx/a.ts");
  expect(isUnder("src/x/a.ts", "src/x")).toBe(true);
  expect(isUnder("src/xx", "src/x")).toBe(false);
});
