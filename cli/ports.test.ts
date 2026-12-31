import { expect, test } from "bun:test";
import { conflictPort, holdersFromSs, inProjects, isAgentProcess, isKaizenProcess, parseListeners } from "./ports.ts";

test("the port a dev server says is taken", () => {
  expect(conflictPort("error: Failed to start server. Is port 3000 in use?\nEADDRINUSE: address already in use 0.0.0.0:3000")).toBe(3000);
  expect(conflictPort("Error: listen EADDRINUSE: address already in use :::5173")).toBe(5173);
  expect(conflictPort("\x1b[31mPort 7431 is already in use\x1b[0m")).toBe(7431);
  expect(conflictPort("bind: address already in use 127.0.0.1:8080")).toBe(8080);
  expect(conflictPort('error: Failed to start server. Is port 8123 in use?\n syscall: "listen",\n code: "EADDRINUSE"')).toBe(8123);
  expect(conflictPort("ready in 300 ms on :3000")).toBeNull();
  expect(conflictPort("")).toBeNull();
});

test("who listens on a port, from ss", () => {
  const ss = 'LISTEN 0 512 127.0.0.1:7431 0.0.0.0:* users:(("bun",pid=4242,fd=8))\nLISTEN 0 4096 [::]:5173 [::]:* users:(("node",pid=77,fd=19))\n';
  expect(holdersFromSs(ss, 7431)).toEqual([{ pid: 4242, name: "bun" }]);
  expect(holdersFromSs(ss, 5173)).toEqual([{ pid: 77, name: "node" }]);
  expect(holdersFromSs(ss, 74)).toEqual([]);
});

test("a user's listeners, and the ones inside a project", () => {
  const ss = [
    'LISTEN 0 512 127.0.0.1:7431 0.0.0.0:* users:(("bun",pid=10,fd=8))',
    'LISTEN 0 4096 *:5173 *:* users:(("node",pid=20,fd=19))',
    'LISTEN 0 4096 [::]:5173 [::]:* users:(("node",pid=20,fd=20))',
    'LISTEN 0 128 0.0.0.0:22 0.0.0.0:* users:(("sshd",pid=1,fd=3))',
  ].join("\n");
  const info = (pid: number) => ({ 10: { cmd: "bun web", cwd: "/home/u/app", mine: true }, 20: { cmd: "node vite", cwd: "/home/u/app/web", mine: true }, 1: { cmd: "sshd", cwd: "/", mine: false } })[pid]!;
  const all = parseListeners(ss, info);
  expect(all.map((l) => [l.port, l.pid])).toEqual([[5173, 20], [7431, 10]]);
  expect(inProjects(all, ["/home/u/app", "/home/u/other"]).map((l) => [l.port, l.project])).toEqual([[5173, "/home/u/app"], [7431, "/home/u/app"]]);
  expect(inProjects(all, ["/home/u/zzz"])).toEqual([]);
});

test("kaizen's own processes are not listed as apps", () => {
  expect(isKaizenProcess("bun /home/u/kaizen/cli/install.ts web --port 7431 --no-open")).toBe(true);
  expect(isKaizenProcess("bun cli/dev.ts --port 7777")).toBe(true);
  expect(isKaizenProcess("bun test cli/backlog.test.ts")).toBe(true);
  expect(isKaizenProcess("node /home/u/app/node_modules/.bin/vite --port 5173")).toBe(false);
  expect(isKaizenProcess("bun run dev")).toBe(false);
});

test("an agent's own ports are not offered as dev servers", () => {
  const agents = ["claude", "codex"];
  expect(isAgentProcess("2.1.358", "/home/a/.local/share/claude/versions/2.1.358 --session-id 1", agents)).toBe(true);
  expect(isAgentProcess("2.1.358", "claude bg-spare --bg-spare /tmp/x.sock", agents)).toBe(true);
  expect(isAgentProcess("codex", "/usr/bin/codex", agents)).toBe(true);
  expect(isAgentProcess("node", "node /home/a/claude/versions/site/vite.js", agents)).toBe(false);
  expect(isAgentProcess("bun", "bun run dev", agents)).toBe(false);
});
