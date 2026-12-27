import { test, expect } from "bun:test";
import {
  isCrlf,
  afterSave,
  closeFile,
  dirtyPaths,
  EMPTY_PANE,
  fromSaved,
  langOf,
  nextEditorId,
  onDiskAgain,
  openFile,
  patchFile,
  shouldAskTell,
  switchRoot,
  toSaved,
  type EdFile,
  TELL_IDLE_MS,
} from "./editor-rules.ts";

test("a file name picks its language", () => {
  expect(
    ["a.ts", "a.tsx", "a.mjs", "a.JSON", "a.yml", "a.vue", "x/y.py", "README.md", "Makefile", ".env", "a.rs"].map(
      langOf,
    ),
  ).toEqual(["ts", "tsx", "js", "json", "yaml", "html", "py", "md", null, null, null]);
});

test("opening, closing and switching files in one pane", () => {
  let p = openFile(EMPTY_PANE, "a.ts");
  p = openFile(openFile(p, "b.ts"), "c.ts");
  expect(p.files.map((f) => f.path)).toEqual(["a.ts", "b.ts", "c.ts"]);
  expect(p.active).toBe("c.ts");
  // the same file again is not a second tab, it is brought forward
  expect(openFile(p, "a.ts").files).toHaveLength(3);
  expect(openFile(p, "a.ts").active).toBe("a.ts");
  // closing the shown file shows its left neighbour, closing another keeps the shown one
  expect(closeFile(p, "c.ts").active).toBe("b.ts");
  expect(closeFile(p, "a.ts").active).toBe("c.ts");
  expect(closeFile(closeFile(closeFile(p, "a.ts"), "b.ts"), "c.ts")).toMatchObject({ files: [], active: null });
  // the first file closing falls to the right
  expect(closeFile(openFile(openFile(EMPTY_PANE, "a"), "b"), "b").active).toBe("a");
  expect(closeFile({ ...p, active: "a.ts" }, "a.ts").active).toBe("b.ts");
});

test("a different root starts from no files", () => {
  const p = openFile(EMPTY_PANE, "a.ts");
  expect(switchRoot(p, "project")).toBe(p);
  expect(switchRoot(p, "worktree")).toEqual({ files: [], active: null, root: "worktree" });
});

test("only paths and the root are saved with the tab, and they come back as loading files", () => {
  const p = patchFile(openFile(openFile(EMPTY_PANE, "a.ts"), "b.ts"), "a.ts", { dirty: true, text: "x", hash: "h" });
  expect(toSaved({ ...p, root: "worktree" })).toEqual({ files: ["a.ts", "b.ts"], root: "worktree" });
  const back = fromSaved({ files: ["a.ts", "b.ts", "a.ts", 3, ""], root: "worktree", active: "b.ts" });
  expect(back.files.map((f) => [f.path, f.status, f.dirty])).toEqual([
    ["a.ts", "loading", false],
    ["b.ts", "loading", false],
  ]);
  expect(back).toMatchObject({ active: "b.ts", root: "worktree" });
  expect(fromSaved(undefined)).toEqual({ files: [], active: null, root: "project" });
  expect(fromSaved({ files: ["a"], root: "elsewhere", active: "zzz" })).toMatchObject({ active: "a", root: "project" });
  expect(dirtyPaths(p)).toEqual(["a.ts"]);
});

test("a re-read of the disk: clean files follow it, dirty files keep the person's text and say so", () => {
  const f = (x: Partial<EdFile>): EdFile => ({
    path: "a",
    status: "ready",
    hash: "h1",
    text: "one",
    crlf: false,
    dirty: false,
    ...x,
  });
  const disk = { hash: "h2", content: "two", crlf: true };
  expect(onDiskAgain(f({}), { ...disk, hash: "h1" })).toBeNull();
  expect(onDiskAgain(f({ changed: true }), { ...disk, hash: "h1" })).toEqual({ changed: false });
  expect(onDiskAgain(f({}), disk)).toEqual({ hash: "h2", text: "two", crlf: true, changed: false });
  expect(onDiskAgain(f({ dirty: true }), disk)).toEqual({ changed: true });
});

test("the Tell-agent popup waits for a save, a live agent and four quiet seconds, once per batch", () => {
  const base = { saved: ["a.ts"], typedAt: 1000, now: 1000 + TELL_IDLE_MS, agent: true, asked: false, dirty: false };
  expect(shouldAskTell(base)).toBe(true);
  expect(shouldAskTell({ ...base, now: base.now - 1 })).toBe(false); // still typing
  expect(shouldAskTell({ ...base, saved: [] })).toBe(false); // nothing saved
  expect(shouldAskTell({ ...base, agent: false })).toBe(false); // nobody to tell
  expect(shouldAskTell({ ...base, asked: true })).toBe(false); // answered already
  expect(shouldAskTell({ ...base, dirty: true })).toBe(false); // unsaved edits: not yet
  expect(afterSave(["a.ts"], "a.ts")).toEqual(["a.ts"]);
  expect(afterSave(["a.ts"], "b.ts")).toEqual(["a.ts", "b.ts"]);
});

test("a second Editor pane gets the first free id", () => {
  expect(nextEditorId(["shell:1"])).toBe("editor");
  expect(nextEditorId(["editor"])).toBe("editor:2");
  expect(nextEditorId(["editor", "editor:3"])).toBe("editor:2");
  expect(nextEditorId(["editor", "editor:2", "editor:3"])).toBe("editor:4");
});

test("isCrlf follows the first line break", () => {
  expect(isCrlf("a\r\nb\n")).toBe(true);
  expect(isCrlf("a\nb\r\n")).toBe(false);
  expect(isCrlf("one line")).toBe(false);
});
