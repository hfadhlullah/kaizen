import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { bundledSkills, repairSkill, setSkill, skillsOff, skillStatus, skillsToLink, SKILL_HOMES } from "./skills.ts";

let t: string, repo: string, home: string;
const skill = (rel: string, json?: object) => {
  mkdirSync(join(repo, "skills", rel), { recursive: true });
  writeFileSync(join(repo, "skills", rel, "SKILL.md"), `---\nname: x\ndescription: Does a thing. And more.\n---\n`);
  if (json) writeFileSync(join(repo, "skills", rel, "skill.json"), JSON.stringify(json));
};
beforeEach(() => {
  t = mkdtempSync(join(tmpdir(), "kz-skills-"));
  repo = join(t, "repo"); home = join(t, "home");
  mkdirSync(join(repo, "cli"), { recursive: true });
  writeFileSync(join(repo, "cli", "install.ts"), "");
  skill("kaizen", { group: "core" });
  skill("media/kaizen-deck", { title: "Create deck", needs: ["x"] });
  mkdirSync(join(home, ".claude", "skills"), { recursive: true });
  symlinkSync(join(repo, "skills/media/kaizen-deck"), join(home, ".claude/skills/kaizen-deck"), process.platform === "win32" ? "junction" : undefined);
  symlinkSync(join(repo, "skills/kaizen"), join(home, ".claude/skills/kaizen"), process.platform === "win32" ? "junction" : undefined);
});
afterEach(() => rmSync(t, { recursive: true, force: true }));
const link = () => join(home, ".claude/skills/kaizen-deck");

test("a new folder appears by itself, with its description; real skills all parse", () => {
  skill("media/new-one");
  const s = bundledSkills(repo).find((x) => x.id === "new-one")!;
  expect([s.group, s.description]).toEqual(["media", "Does a thing."]);
  const real = bundledSkills(join(import.meta.dir, ".."));
  expect(real.map((x) => x.id).sort()).toEqual(["disk-cleanup", "kaizen", "kaizen-book", "kaizen-brain", "kaizen-computer", "kaizen-concept", "kaizen-deck", "kaizen-explore", "kaizen-game", "kaizen-help", "kaizen-video", "lemo-opuscar"]);
  expect(real.filter((x) => x.group === "core").length).toBe(4);
  for (const x of real) expect(x.description.length).toBeGreaterThan(10);
});
test("off removes our link and remembers; on restores it", () => {
  expect(setSkill(repo, home, "kaizen-deck", false)).toBeNull();
  expect(existsSync(link())).toBe(false);
  expect(existsSync(join(repo, "skills/media/kaizen-deck/SKILL.md"))).toBe(true);
  expect(skillsOff(home)).toEqual(["kaizen-deck"]);
  expect(setSkill(repo, home, "kaizen-deck", true)).toBeNull();
  expect(lstatSync(link()).isSymbolicLink()).toBe(true);
  expect(skillsOff(home)).toEqual([]);
});
test("a real folder and a foreign link under the name stay", () => {
  rmSync(link());
  mkdirSync(link());
  writeFileSync(join(link(), "mine"), "x");
  setSkill(repo, home, "kaizen-deck", false);
  expect(readFileSync(join(link(), "mine"), "utf8")).toBe("x");
  expect(skillStatus(bundledSkills(repo)[1]!, home)[0]!.state).toBe("other");
  rmSync(link(), { recursive: true });
  mkdirSync(join(t, "skills/media/kaizen-deck"), { recursive: true }); // not a clone: no cli/install.ts
  symlinkSync(join(t, "skills/media/kaizen-deck"), link(), process.platform === "win32" ? "junction" : undefined);
  setSkill(repo, home, "kaizen-deck", false);
  expect(lstatSync(link()).isSymbolicLink()).toBe(true);
});
test("core and unknown names are refused", () => {
  expect(setSkill(repo, home, "kaizen", false)).toMatch(/Core/);
  expect(existsSync(join(home, ".claude/skills/kaizen"))).toBe(true);
  expect(setSkill(repo, home, "../../x", false)).toBe("unknown skill");
});
test("the agent list stays the installer's, and install filters the off-list", () => {
  const src = readFileSync(join(import.meta.dir, "install.ts"), "utf8");
  for (const h of SKILL_HOMES) expect(src).toContain(`dir: "${h.dir}"`);
  expect(dirname(link())).toContain(".claude");
});

test("install: off skills stay out globally, not in a project, and core always links", () => {
  const rels = ["kaizen", "media/kaizen-deck"], off = ["kaizen", "kaizen-deck"];
  expect(skillsToLink(rels, off, true)).toEqual(["kaizen"]);
  expect(skillsToLink(rels, off, false)).toEqual(rels);
});
test("core holds with no manifest; a whole description is read; a restore follows the installed clone", () => {
  rmSync(join(repo, "skills/kaizen/skill.json"));
  expect(setSkill(repo, home, "kaizen", false)).toMatch(/Core/);
  writeFileSync(join(repo, "skills/kaizen/SKILL.md"), "---\nname: x\ndescription: One line\n  goes on here. Next.\nother: y\n---\n");
  expect(bundledSkills(repo)[0]!.description).toBe("One line goes on here.");
  const other = join(t, "clone");
  mkdirSync(join(other, "cli"), { recursive: true });
  writeFileSync(join(other, "cli", "install.ts"), "");
  mkdirSync(join(other, "skills/media/kaizen-deck"), { recursive: true });
  mkdirSync(join(other, "skills/kaizen"), { recursive: true });
  rmSync(join(home, ".claude/skills/kaizen"));
  symlinkSync(join(other, "skills/kaizen"), join(home, ".claude/skills/kaizen"), process.platform === "win32" ? "junction" : undefined);
  rmSync(link());
  setSkill(repo, home, "kaizen-deck", true);
  expect(resolve(readlinkSync(link()))).toBe(join(other, "skills/media/kaizen-deck"));
});

test("only unproven skills carry a status label", () => {
  const real = bundledSkills(join(import.meta.dir, ".."));
  const status = Object.fromEntries(real.map((s) => [s.id, s.status]));
  expect(status).toEqual({ kaizen: "stable", "kaizen-explore": "stable", "kaizen-concept": "stable", "kaizen-help": "stable", "kaizen-book": "stable", "kaizen-brain": "stable", "kaizen-deck": "stable", "kaizen-game": "beta", "kaizen-video": "stable", "kaizen-computer": "experimental", "lemo-opuscar": "beta", "disk-cleanup": "beta" });
});
test("repair relinks a missing core skill, asks before a real folder, and says when the clone is too old", () => {
  skill("kaizen-help", { group: "core" });
  const help = join(home, ".claude/skills/kaizen-help");
  expect(repairSkill(repo, home, "kaizen-help")).toBeNull();
  expect(resolve(readlinkSync(help))).toBe(join(repo, "skills/kaizen-help"));
  rmSync(help);
  mkdirSync(help);
  writeFileSync(join(help, "SKILL.md"), "mine");
  expect(repairSkill(repo, home, "kaizen-help")).toBe("replace required");
  expect(readFileSync(join(help, "SKILL.md"), "utf8")).toBe("mine");
  expect(repairSkill(repo, home, "kaizen-help", true)).toBeNull();
  expect(lstatSync(help).isSymbolicLink()).toBe(true);
  expect(skillStatus(bundledSkills(repo).find((s) => s.id === "kaizen-help")!, home)[0]!.state).toBe("installed");
  // The board's copy has a skill the installed clone (the core link's target) lacks.
  const old = join(t, "old");
  mkdirSync(join(old, "cli"), { recursive: true });
  writeFileSync(join(old, "cli", "install.ts"), "");
  mkdirSync(join(old, "skills", "kaizen"), { recursive: true });
  rmSync(join(home, ".claude/skills/kaizen"));
  symlinkSync(join(old, "skills/kaizen"), join(home, ".claude/skills/kaizen"), process.platform === "win32" ? "junction" : undefined);
  skill("kaizen-concept", { group: "core" });
  expect(repairSkill(repo, home, "kaizen-concept")).toMatch(/kaizen upgrade/);
  expect(existsSync(join(home, ".claude/skills/kaizen-concept"))).toBe(false);
});

// The desktop app's board on a Steam Deck: its skills were linked into the AppImage's /tmp folder, gone after an update.
// Setting up copies the app's kaizen to ~/kaizen (never a clone) and runs its installer, which replaces the dead links.
test("setupAgents copies the bundle to ~/kaizen, links every skill that is on there, and replaces dead links", async () => {
  const { cpSync } = await import("node:fs");
  const { setupAgents, agentSetupNeeded } = await import("./skills.ts");
  const root = dirname(import.meta.dir), home = join(t, "home"), bundle = join(t, "bundle");
  for (const d of ["cli", "skills", "agents", "commands", "assets", "web", "package.json"]) cpSync(join(root, d), join(bundle, d), { recursive: true, filter: (s) => !s.includes("node_modules") });
  mkdirSync(join(home, ".claude", "skills"), { recursive: true });
  symlinkSync(join(t, "gone", "skills", "media", "kaizen-video"), join(home, ".claude", "skills", "kaizen-video"));
  const dest = join(home, "kaizen");
  expect(agentSetupNeeded(true, dest)).toBe(true);
  expect(agentSetupNeeded(false, dest)).toBe(false);
  const env = { ...process.env, HOME: home, USERPROFILE: home, KAIZEN_DESKTOP_BUNDLED: "1", KAIZEN_HOME: bundle };
  expect(await setupAgents(bundle, dest, home, process.execPath, env)).toMatchObject({ ok: true });
  expect(existsSync(join(dest, ".git"))).toBe(false);
  expect(agentSetupNeeded(true, dest)).toBe(false);
  const video = bundledSkills(dest).find((s) => s.id === "kaizen-video")!;
  expect(skillStatus(video, home).find((a) => a.agent === "Claude Code")!.state).toBe("installed");
  expect(resolve(readlinkSync(join(home, ".claude", "skills", "kaizen"))).startsWith(dest)).toBe(true);
  expect(await setupAgents(bundle, dest, home, process.execPath, env)).toMatchObject({ error: expect.stringContaining("already set up") });
}, 60_000);
