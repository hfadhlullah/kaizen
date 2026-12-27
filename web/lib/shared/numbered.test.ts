import { expect, test } from "bun:test";
import { numbered } from "./numbered.ts";

test("tabs that share a name are numbered from the second on", () => {
  expect(numbered(["shell", "Claude Code", "shell", "shell"])).toEqual(["shell", "Claude Code", "shell 2", "shell 3"]);
});
