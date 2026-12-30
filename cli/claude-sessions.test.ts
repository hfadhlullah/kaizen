import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { claudeSessions } from "./claude-sessions.ts";

test("Claude's own sessions: only live ones kaizen did not start, and only what is shown", () => {
  const dir = mkdtempSync(join(tmpdir(), "kz-cs-"));
  const put = (pid: number, d: object) => writeFileSync(join(dir, `${pid}.json`), JSON.stringify({ pid, sessionId: "s" + pid, cwd: "/p/site", kind: "interactive", statusUpdatedAt: pid, secret: "x", ...d }));
  put(1, { status: "busy", name: "Fix the footer" });
  put(2, { status: "idle" });
  put(3, { status: "busy" }); // gone
  put(4, { status: "busy" }); // kaizen's own
  put(5, { status: "busy", kind: "print" });
  put(6, { status: "something new" });
  writeFileSync(join(dir, "7.json"), "{half");
  writeFileSync(join(dir, "notes.txt"), "x");
  const got = claudeSessions((p) => p === 4, dir, (p) => p !== 3);
  expect(got).toEqual([
    { id: "s6", dir: "/p/site", title: "site", state: "idle", at: 6 },
    { id: "s2", dir: "/p/site", title: "site", state: "idle", at: 2 },
    { id: "s1", dir: "/p/site", title: "Fix the footer", state: "working", at: 1 },
  ]);
  expect(claudeSessions(() => false, join(dir, "none"))).toEqual([]);
  rmSync(dir, { recursive: true });
});
