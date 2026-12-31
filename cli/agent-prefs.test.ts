import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bypassForLaunch, agentEnabled, argsOf, commandOf, prefersBypass, publicPref, readPrefs, savePrefs, withEnv } from "./agent-prefs.ts";
import { awakeHolder, inhibitArgv, wantAwake } from "./keep-awake.ts";
import { agentChoices, detectDefaultAgent, launchPreview, launchRun, keepAwake, skillsReadDir, bypassAcceptedFile } from "./state.ts";

let dir: string, file: string;
const known = ["claude", "codex", "cursor"];
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "kz-prefs-"));
  file = join(dir, "agents.json");
  process.env.KAIZEN_AGENT_PREFS = file;
});
afterEach(() => {
  delete process.env.KAIZEN_AGENT_PREFS;
  rmSync(dir, { recursive: true, force: true });
});

test("no file: defaults, and launch parts stay as they were", () => {
  const p = readPrefs(file);
  expect(agentEnabled("claude", p)).toBe(true);
  expect(commandOf("claude", p)).toBe("claude");
  expect(argsOf("claude", p)).toEqual([]);
  expect(prefersBypass("claude", p)).toBe(false);
  expect(withEnv(["claude", "x"], "claude", p, false)).toEqual(["claude", "x"]);
  expect(launchPreview(dir, "claude", p)).toBe("claude");
});

test("the file is private, and env values never reach the page's view", () => {
  expect(savePrefs({ agent: "claude", envName: "TOKEN", envValue: "s3cret" }, known, file)).toEqual({ ok: true });
  if (process.platform !== "win32") expect(statSync(file).mode & 0o777).toBe(0o600); // no POSIX modes there
  expect(JSON.stringify(publicPref("claude", readPrefs(file)))).not.toContain("s3cret");
  expect(publicPref("claude", readPrefs(file)).env).toEqual(["TOKEN"]);
  expect(launchPreview(dir, "claude", readPrefs(file))).not.toContain("s3cret");
  expect(withEnv(["claude"], "claude", readPrefs(file), false)).toEqual(["env", "TOKEN=s3cret", "claude"]);
  expect(savePrefs({ agent: "claude", envRemove: "TOKEN" }, known, file)).toEqual({ ok: true });
  expect(publicPref("claude", readPrefs(file)).env).toEqual([]);
});

test("shell characters and dangerous names are refused, on save and on a hand-edited file", () => {
  for (const command of ["claude; rm -rf /", "$(x)", "a b", "`x`", "-x"]) expect("error" in savePrefs({ agent: "claude", command }, known, file)).toBe(true);
  for (const args of ["a;b", "$(x)", "'q'", "a|b"]) expect("error" in savePrefs({ agent: "claude", args }, known, file)).toBe(true);
  for (const n of ["PATH", "LD_PRELOAD", "DYLD_X", "a b", "1A", "NODE_OPTIONS"]) expect("error" in savePrefs({ agent: "claude", envName: n, envValue: "1" }, known, file)).toBe(true);
  expect("error" in savePrefs({ agent: "claude", envName: "A", envValue: "x\ny" }, known, file)).toBe(true);
  expect("error" in savePrefs({ agent: "nope", enabled: false }, known, file)).toBe(true);
  writeFileSync(file, JSON.stringify({ agents: { claude: { command: "x;y", args: ["$(z)", "--ok"], env: { PATH: "/x", OK: "1" } } } }));
  const p = readPrefs(file);
  expect(commandOf("claude", p)).toBe("claude");
  expect(argsOf("claude", p)).toEqual(["--ok"]);
  expect(Object.keys(p.agents.claude!.env!)).toEqual(["OK"]);
});

test("a metacharacter in an env value stays one argv entry", () => {
  savePrefs({ agent: "claude", envName: "A", envValue: "$(touch x); `y` 'z'" }, known, file);
  expect(withEnv(["claude"], "claude", readPrefs(file), false)[1]).toBe("A=$(touch x); `y` 'z'");
});

test("bypass comes only from the setting; one agent can differ", () => {
  savePrefs({ permissions: "bypass" }, known, file);
  expect(prefersBypass("codex", readPrefs(file))).toBe(true);
  savePrefs({ agent: "codex", agentPermissions: "own" }, known, file);
  expect(prefersBypass("codex", readPrefs(file))).toBe(false);
  expect(launchPreview(dir, "claude", readPrefs(file))).toContain("--dangerously-skip-permissions");
});

test("a disabled agent is not offered, not picked, and refused when named", () => {
  for (const a of known) savePrefs({ agent: a, enabled: false }, known, file);
  const all = ["agy", "opencode", "gemini"];
  for (const a of all) savePrefs({ agent: a, enabled: false }, [...known, ...all], file);
  expect(agentChoices(dir).agents).toEqual([]);
  expect(detectDefaultAgent(dir, "claude").note ?? "").toMatch(/turned off/);
  const r = launchRun({ severity: null, where: null, text: "x", raw: "x" }, dir, undefined, { agent: "claude", cwd: dir });
  expect(r.ok).toBe(false);
  expect(r.why).toMatch(/turned off/);
});

test("keep awake: the holder follows the wanted state and stops", () => {
  let kills = 0, starts = 0;
  const h = awakeHolder(() => (starts++, { kill: () => kills++ }), ["x"]);
  h.sync(wantAwake("auto", true)); h.sync(true);
  expect([starts, h.held()]).toEqual([1, true]);
  h.sync(wantAwake("auto", false));
  expect([kills, h.held()]).toEqual([1, false]);
  h.sync(wantAwake("on", false)); h.stop();
  expect([kills, h.held()]).toEqual([2, false]);
  h.sync(wantAwake("off", true));
  expect(h.held()).toBe(false);
  expect(inhibitArgv("linux", 7)).toContain("--pid=7");
  expect(inhibitArgv("darwin", 7)).toEqual(["caffeinate", "-i", "-w", "7"]);
  expect(inhibitArgv("win32")).toBeNull();
  expect(keepAwake("agent:\n  keep_awake: auto\n")).toBe("auto");
  expect(keepAwake("")).toBe("off");
});

test("launch: nothing set keeps the line; bypass and overrides reach it and the session record", () => {
  // A child with a fake claude: a real terminal in this process breaks the suite's other tests.
  mkdirSync(join(dir, ".kaizen"));
  mkdirSync(join(dir, "bin"));
  writeFileSync(join(dir, "bin", "claude"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  if (process.platform === "win32") writeFileSync(join(dir, "bin", "claude.cmd"), "@exit /b 0\r\n");
  const script = `const { launchRun } = await import(${JSON.stringify(join(import.meta.dir, "state.ts"))});
    const run = process.env.T_RUN;
    const r = launchRun({ severity: null, where: null, text: "x", raw: "x" }, ${JSON.stringify(dir)}, run, { agent: "claude", yolo: false, cwd: ${JSON.stringify(dir)}, card: true });
    console.log(JSON.stringify(r)); process.exit(0);`;
  const sep = process.platform === "win32" ? ";" : ":";
  const go = (env = {}) => JSON.parse(Bun.spawnSync([process.execPath, "-e", script], { env: { ...process.env, ...env, PATH: `${join(dir, "bin")}${sep}${process.env.PATH}` }, windowsHide: true }).stdout.toString());
  const plain = go();
  if (!plain.ok) return; // no pseudo-terminal here
  expect(plain.cmd).not.toContain("--dangerously-skip-permissions");
  expect(plain.cmd[0]).toMatch(/claude(\.cmd|\.ps1|\.exe)?$/i);
  savePrefs({ permissions: "bypass" }, known, file);
  savePrefs({ agent: "claude", args: "--verbose", envName: "A", envValue: "secret" }, known, file);
  const r = go();
  expect(r.cmd).toContain("--dangerously-skip-permissions");
  expect(r.cmd).toContain("--verbose");
  expect(JSON.stringify(r)).not.toContain("secret");
  const recs = readdirSync(join(dir, ".kaizen", "sessions")).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(dir, ".kaizen", "sessions", f), "utf8")));
  expect(recs.filter((x) => x.yolo).length).toBe(1);
  // Yolo turned off for one task wins over the setting on every run of it; another task keeps the setting, also when the
  // start form says `yolo: false`, which there means "not picked".
  const off = "--dangerously-skip-permissions";
  const of = (task: string, run: string, asks?: boolean) => {
    mkdirSync(join(dir, ".kaizen", "tasks", task), { recursive: true });
    mkdirSync(join(dir, ".kaizen", "runs", run), { recursive: true });
    writeFileSync(join(dir, ".kaizen", "tasks", task, "task.json"), JSON.stringify({ id: task, asks }));
    writeFileSync(join(dir, ".kaizen", "runs", run, "state.json"), JSON.stringify({ id: run, stage: "plan", task_id: task }));
    return go({ T_RUN: run }).cmd;
  };
  expect(of("t1", "r1", true)).not.toContain(off);
  expect(of("t1", "r2", true)).not.toContain(off);
  expect(of("t2", "r3")).toContain(off);
}, 15000);

test("a blank value keeps a saved one; bypass flags are refused as arguments", () => {
  savePrefs({ agent: "claude", envName: "A", envValue: "1" }, known, file);
  savePrefs({ agent: "claude", envName: "A", envValue: "" }, known, file);
  expect(readPrefs(file).agents.claude!.env).toEqual({ A: "1" });
  for (const args of ["--dangerously-skip-permissions", "--yolo", "-y", "--auto"]) expect("error" in savePrefs({ agent: "claude", args }, known, file)).toBe(true);
  writeFileSync(file, JSON.stringify({ agents: { claude: { args: ["--yolo", "--ok"] } } }));
  expect(argsOf("claude", readPrefs(file))).toEqual(["--ok"]);
});

test("per-launch bypass overrides saved defaults, and unsupported agents stay normal", () => {
  const own = { permissions: "own" as const, agents: {} };
  const bypass = { permissions: "bypass" as const, agents: {} };
  expect(bypassForLaunch("codex", true, true, own)).toBe(true);
  expect(bypassForLaunch("codex", false, true, bypass)).toBe(false);
  expect(bypassForLaunch("codex", undefined, true, bypass)).toBe(true);
  expect(bypassForLaunch("codex", "true", true, own)).toBe(false);
  expect(bypassForLaunch("cursor", true, false, bypass)).toBe(false);
  expect(own.permissions).toBe("own");
});

// Claude reads kaizen's skill files outside every project; the launch adds that folder so a run does not stop on a read prompt
// (2026-11-16-permission-prompt). `--` follows because --add-dir takes a list and would swallow the prompt.
test("skillsReadDir: the folder above the real path of the global kaizen skill, or null", () => {
  expect(skillsReadDir(join(dir, "nobody"))).toBeNull();
  const clone = join(dir, "clone", "skills");
  mkdirSync(join(clone, "kaizen"), { recursive: true });
  mkdirSync(join(dir, "home", ".claude", "skills"), { recursive: true });
  symlinkSync(join(clone, "kaizen"), join(dir, "home", ".claude", "skills", "kaizen"));
  expect(skillsReadDir(join(dir, "home"))).toBe(require("node:fs").realpathSync(clone));
});

test("a Claude launch with a prompt adds the skills folder and ends the flags; Codex and a promptless launch do not", () => {
  const clone = join(dir, "clone", "skills"), home = join(dir, "home");
  mkdirSync(join(clone, "kaizen"), { recursive: true });
  mkdirSync(join(home, ".claude", "skills"), { recursive: true });
  symlinkSync(join(clone, "kaizen"), join(home, ".claude", "skills", "kaizen"));
  mkdirSync(join(dir, ".kaizen")); mkdirSync(join(dir, "bin"));
  for (const c of ["claude", "codex"]) { writeFileSync(join(dir, "bin", c), "#!/bin/sh\nexit 0\n", { mode: 0o755 }); }
  if (process.platform === "win32") return;
  const script = `const { launchRun } = await import(${JSON.stringify(join(import.meta.dir, "state.ts"))});
    const one = (agent, text) => launchRun({ severity: null, where: null, text, raw: text }, ${JSON.stringify(dir)}, undefined, { agent, cwd: ${JSON.stringify(dir)}, card: true });
    const yolo = launchRun({ severity: null, where: null, text: "x", raw: "x" }, ${JSON.stringify(dir)}, undefined, { agent: "claude", yolo: true, cwd: ${JSON.stringify(dir)}, card: true });
    console.log(JSON.stringify({ yolo, claude: one("claude", "x"), codex: one("codex", "x"), bare: one("claude", "") })); process.exit(0);`;
  const out = JSON.parse(Bun.spawnSync([process.execPath, "-e", script], { env: { ...process.env, HOME: home, USERPROFILE: home, PATH: `${join(dir, "bin")}:${process.env.PATH}` } }).stdout.toString());
  if (!out.claude.ok) return; // no pseudo-terminal here
  const real = require("node:fs").realpathSync(clone);
  const c = out.claude.cmd as string[];
  expect(c.slice(-3, -1)).toEqual([`--add-dir=${real}`, "--"]);          // the prompt is the last word, after `--`
  expect(c.at(-1)).toContain("/kaizen");
  expect(c.filter((x) => x.startsWith("--add-dir"))).toEqual([`--add-dir=${real}`]); // only the skills folder, never the home folder
  expect((out.codex.cmd as string[]).some((x) => x.startsWith("--add-dir") || x === "--")).toBe(false);
  expect((out.yolo.cmd as string[]).some((x) => x.startsWith("--add-dir"))).toBe(false); // nothing asks in Yolo, and the folder itself would
  expect((out.bare.cmd as string[]).some((x) => x.startsWith("--add-dir"))).toBe(false);
});

// Yolo must bypass everything, including Claude Code's own first-run "Bypass Permissions mode" warning (No, exit is its default),
// which a board user would never see. The launch accepts it from kaizen's own settings file, not by editing the user's settings.
test("a Claude Yolo launch carries the bypass warning's acceptance; a normal one and Codex do not", () => {
  const home = join(dir, "home");
  mkdirSync(join(home, ".claude"), { recursive: true });
  writeFileSync(join(home, ".claude", "settings.json"), "{}\n");
  mkdirSync(join(dir, ".kaizen")); mkdirSync(join(dir, "bin"));
  for (const c of ["claude", "codex"]) writeFileSync(join(dir, "bin", c), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  if (process.platform === "win32") return;
  const script = `const { launchRun } = await import(${JSON.stringify(join(import.meta.dir, "state.ts"))});
    const one = (agent, yolo) => launchRun({ severity: null, where: null, text: "x", raw: "x" }, ${JSON.stringify(dir)}, undefined, { agent, cwd: ${JSON.stringify(dir)}, card: true, yolo });
    console.log(JSON.stringify({ y: one("claude", true), n: one("claude", false), cx: one("codex", true) })); process.exit(0);`;
  const out = JSON.parse(Bun.spawnSync([process.execPath, "-e", script], { env: { ...process.env, HOME: home, USERPROFILE: home, PATH: `${join(dir, "bin")}:${process.env.PATH}` } }).stdout.toString());
  if (!out.y.ok) return; // no pseudo-terminal here
  // A run launch passes one --settings: the live-activity hooks (cli/activity.ts), and for Yolo also the warning's acceptance.
  const file = join(home, ".kaizen", "claude-run-hooks-bypass.json"), y = out.y.cmd as string[];
  expect(y).toContain("--dangerously-skip-permissions");
  expect(y.filter((x) => x === "--settings").length).toBe(1);
  expect(y[y.indexOf("--settings") + 1]).toBe(file);
  expect(JSON.parse(readFileSync(file, "utf8")).skipDangerousModePermissionPrompt).toBe(true);
  expect(readFileSync(join(home, ".claude", "settings.json"), "utf8").trim()).toBe("{}");        // the user's own settings are untouched
  expect(y.at(-1)).toContain("/kaizen");                                                          // the prompt is still the last word
  const n = out.n.cmd as string[], nf = join(home, ".kaizen", "claude-run-hooks.json");
  expect(n[n.indexOf("--settings") + 1]).toBe(nf);                                                // a normal run: hooks, no acceptance
  expect(JSON.parse(readFileSync(nf, "utf8")).skipDangerousModePermissionPrompt).toBeUndefined();
  expect((out.cx.cmd as string[]).includes("--settings")).toBe(false);
  expect(bypassAcceptedFile(join(dir, "elsewhere"))).toBe(join(dir, "elsewhere", ".kaizen", "claude-bypass.json"));
});
