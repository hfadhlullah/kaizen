// Full-screen settings browser for .kaizen/config.yml.
// Arrow keys move and change; every change is written straight to the file.
import { lineOf, read } from "./config-values.ts";
export { read } from "./config-values.ts";
import { existsSync, writeFileSync, copyFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { homedir } from "node:os";
import { readText, KNOWN_AGENTS, MODEL_FLAGS } from "./state.ts";
import { status as chatgptStatus } from "./chatgpt.ts";

// `text` is a value typed rather than chosen: a path. It has no values to cycle.
// `when`: the row only has an effect while that other key holds that value; both
// settings screens dim it otherwise, and it stays editable (`/kaizen full` overrides
// the runner for one run, so a subagent model still matters under `runner: lite`).
// labels: what an option is called on screen; the value stored in config.yml is the key (see PLAIN below).
type Setting = { key: string; label: string; group: string; values: string[]; help: string; text?: boolean; folder?: boolean; when?: [string, string]; labels?: Record<string, string> };

export type PresetName = "low" | "medium" | "ultra";

export const PRESETS: Record<PresetName, {
  label: string;
  hint: string;
  settings: Record<string, string>;
}> = {
  low: {
    label: "Low",
    hint: "you approve every step — one session, cheapest, you approve the plan and the result",
    settings: {
      mode: "approve",
      runner: "lite",
      "build.executor": "inline",
      "review.executor": "inline",
      "approvals.plan": "true",
      "approvals.review": "true",
      "approvals.each_file": "false",
      "auto_fix.enabled": "false",
      "auto_fix.min_severity": "high",
      "auto_fix.max_iterations": "1",
      "git.auto_commit": "false",
      "git.worktree_per_run": "false",
    },
  },
  medium: {
    label: "Medium",
    hint: "balanced (recommended) — separate agents, you approve the plan, problems found are fixed for you",
    settings: {
      mode: "approve",
      runner: "full",
      "build.executor": "subagent",
      "approvals.plan": "true",
      "approvals.review": "false",
      "approvals.each_file": "false",
      "auto_fix.enabled": "true",
      "auto_fix.min_severity": "low",
      "auto_fix.max_iterations": "2",
      "git.auto_commit": "false",
      "git.worktree_per_run": "ask",
    },
  },
  ultra: {
    label: "Ultra",
    hint: "hands-off — runs by itself, fixes problems itself (up to 4 rounds) and saves the work in git",
    settings: {
      mode: "auto",
      runner: "full",
      "build.executor": "subagent",
      "approvals.plan": "false",
      "approvals.review": "false",
      "approvals.each_file": "false",
      "auto_fix.enabled": "true",
      "auto_fix.min_severity": "low",
      "auto_fix.max_iterations": "4",
      "git.auto_commit": "true",
      "git.worktree_per_run": "true",
    },
  },
};

// `fallbacks`: where a key the text does not set comes from, first match wins.
export function detectPreset(text: string, ...fallbacks: (string | undefined)[]): PresetName | "custom" {
  for (const name of ["low", "medium", "ultra"] as const) {
    const p = PRESETS[name];
    let match = true;
    for (const [k, expected] of Object.entries(p.settings)) {
      let actual = read(text, k);
      for (const f of fallbacks) if (actual === null && f) actual = read(f, k);
      if (actual !== expected) {
        match = false;
        break;
      }
    }
    if (match) return name;
  }
  return "custom";
}

export function applyPreset(text: string, preset: PresetName, defaults: string): string {
  let updated = text;
  const p = PRESETS[preset];
  for (const [k, v] of Object.entries(p.settings)) {
    updated = write(updated, k, v, defaults);
  }
  updated = write(updated, "preset", preset, defaults);
  return updated;
}

const SETTINGS: Setting[] = [
  { key: "preset", label: "Preset", group: "Preset", values: ["low", "medium", "ultra", "custom"], help: "" },
  { key: "mode", label: "Run mode", group: "Approvals", values: ["approve", "auto", "plan-only", "review-only"], help: "" },
  { key: "approvals.plan", label: "Approve the plan first", group: "Approvals", values: ["true", "false"], help: "", when: ["mode", "approve"] },
  { key: "approvals.review", label: "Approve after review", group: "Approvals", values: ["true", "false"], help: "In auto mode too: a run that changed files waits for your approval unless auto_accept is on" },
  { key: "auto_accept", label: "Auto runs skip final approval", group: "Approvals", values: ["false", "true"], help: "true: an auto run that changed files finishes without waiting, marked auto-accepted", when: ["mode", "auto"] },
  { key: "approvals.each_file", label: "Confirm every file edit", group: "Approvals", values: ["true", "false"], help: "", when: ["mode", "approve"] },
  { key: "explore.enabled", label: "Explore before planning", group: "Agents", values: ["false", "true"], help: "Question the idea and research uncertainties before Plan. Clear fixes skip it; each run can skip Explore." },
  { key: "runner", label: "Agents per run", group: "Agents", values: ["full", "lite"], help: "full: a separate agent for each stage (plan, build, review). lite: one session does every stage, cheaper" },
  { key: "build.executor", label: "Who builds", group: "Agents", values: ["subagent", "inline", "ask"], help: "subagent: its own agent · inline: this session · ask: pick at plan approval", when: ["runner", "full"] },
  { key: "review.executor", label: "Reviewer", group: "Agents", values: ["inline", "subagent", "ask"], help: "subagent: its own cold agent · inline: this session · ask: pick before review", when: ["runner", "lite"] },
  { key: "agent.default", label: "Default agent", group: "Agents", values: ["auto", "claude", "codex", "agy", "opencode", "gemini"], help: "" },
  { key: "agent.keep_alive", label: "Keep agents through a kaizen restart", group: "Agents", values: ["off", "tmux"], help: "tmux: Linux and macOS with tmux installed. The wheel scrolls tmux history; Shift+drag copies" },
  { key: "agent.keep_awake", label: "Keep computer awake", group: "Board", values: ["off", "auto", "on"], help: "auto: while kaizen runs agents · on: while kaizen is open. Linux and macOS" },
  { key: "agent.heartbeat_minutes", label: "Agent heartbeat", group: "Board", values: ["2", "5", "10", "30"], help: "Minutes. A card says stale after two quiet intervals" },
  { key: "subagents.model", label: "Stage model", group: "Agents", values: ["inherit", "opus", "sonnet", "haiku"], help: "The model for Claude Code's stage subagents: planner, builder, reviewer", when: ["runner", "full"] },
  { key: "subagents.effort", label: "Stage effort", group: "Agents", values: ["inherit", "low", "medium", "high"], help: "Planner, builder, reviewer", when: ["runner", "full"] },
  { key: "subagents.planner", label: "Planner model", group: "Agents", values: ["default", "opus", "sonnet", "haiku"], help: "default: the model above", when: ["runner", "full"] },
  { key: "subagents.builder", label: "Builder model", group: "Agents", values: ["default", "opus", "sonnet", "haiku"], help: "Also runs the fix rounds. default: the model above", when: ["runner", "full"] },
  { key: "subagents.reviewer", label: "Reviewer model", group: "Agents", values: ["default", "opus", "sonnet", "haiku"], help: "Also runs the rechecks. default: the model above", when: ["runner", "full"] },
  { key: "auto_fix.enabled", label: "Fix findings automatically", group: "Auto-fix", values: ["true", "false"], help: "" },
  { key: "auto_fix.min_severity", label: "Lowest severity to fix", group: "Auto-fix", values: ["critical", "high", "medium", "low"], help: "", when: ["auto_fix.enabled", "true"] },
  { key: "auto_fix.max_iterations", label: "Max fix rounds", group: "Auto-fix", values: ["1", "2", "3", "4", "5"], help: "", when: ["auto_fix.enabled", "true"] },
  { key: "auto_guard.max_files", label: "Hold an auto run above this many files", group: "Auto-fix", values: ["10", "25", "50", "0"], help: "An auto run that changes more files waits for your approval. 0: never hold" },
  { key: "auto_guard.stop_on", label: "Hold an auto run on a finding of", group: "Auto-fix", values: ["critical", "high", "medium", "low", "off"], help: "This severity or higher, still open after the fix rounds, makes an auto run wait for your approval. off: never hold" },
  { key: "git.auto_commit", label: "Commit when done", group: "Git", values: ["false", "true"], help: "Never pushes" },
  { key: "git.worktree_per_run", label: "Own branch and folder per run", group: "Git", values: ["ask", "true", "false"], help: "true: each run works in its own branch and folder. false: in the project folder. ask: choose each time" },
  { key: "git.generated", label: "Generated files", group: "Git", values: [], text: true, help: "Files a build writes, as path patterns separated by spaces. If landing a run conflicts on one, the base branch's version wins. Empty: none" },
  { key: "git.rebuild_on_land", label: "Regenerate after a conflict", group: "Git", values: [], text: true, help: "A command that rebuilds the generated files once a conflict is settled. Empty: none" },
  { key: "git.land_check", label: "Check before landing", group: "Git", values: [], text: true, help: "Runs before a run lands, when the rebase pulled in new commits. auto: your package.json test script · off · or any command" },
  { key: "orchestration.enabled", label: "Build with workers", group: "Orchestration", values: ["false", "true"], help: "Off by default. A plan may split into workers, each in its own terminal and folder. Linux and macOS only" },
  { key: "orchestration.max_workers", label: "Max workers per run", group: "Orchestration", values: ["1", "2", "3", "4", "5", "6"], help: "Total per run", when: ["orchestration.enabled", "true"] },
  { key: "orchestration.permissions", label: "Worker permissions", group: "Orchestration", values: ["own", "bypass"], help: "own: each agent's own prompts. Bypass skips every prompt in every worker", when: ["orchestration.enabled", "true"] },
  // One per tool that takes a model flag; a run freezes its own agent's. Empty: the run's own model.
  ...KNOWN_AGENTS.filter((a) => MODEL_FLAGS[a.cmd]).map((a): Setting => ({ key: `agent.model.${a.cmd}`, label: `Model: ${a.name}`, group: "Agents", values: [], text: true, help: a.cmd === "claude" ? "The session kaizen launches, and every stage agent left on Same as main. Empty: its own default" : "The tool's own model name, for every stage: it runs them in one session. Empty: its own default" })),
  ...KNOWN_AGENTS.filter((a) => MODEL_FLAGS[a.cmd]).map((a): Setting => ({ key: `agent.handoff_model.${a.cmd}`, label: `Handoff model: ${a.name}`, group: "Agents", values: [], text: true, help: "The second agent a worktree run hands off to. Empty: the run's own model" })),
  ...KNOWN_AGENTS.filter((a) => MODEL_FLAGS[a.cmd]).map((a): Setting => ({ key: `orchestration.worker_model.${a.cmd}`, label: `Worker model: ${a.name}`, group: "Orchestration", values: [], text: true, help: "The tool's own model name. Empty: the run's own model", when: ["orchestration.enabled", "true"] })),
  { key: "review.write_memory", label: "Remember lessons", group: "Project", values: ["true", "false"], help: "" },
  { key: "review.memory_max_lines", label: "Memory size cap", group: "Project", values: ["50", "100", "200", "400"], help: "" },
  { key: "state.keep_runs", label: "Runs to keep", group: "Project", values: ["5", "10", "20", "50"], help: "" },
  { key: "dictation.model", label: "Dictation model", group: "Board", values: ["tiny", "base", "small", "large-v3-turbo"], help: "" },
  { key: "dictation.language", label: "Dictation language", group: "Board", values: ["auto", "english", "indonesian", "malay", "javanese", "sundanese", "arabic", "chinese", "dutch", "french", "german", "hindi", "italian", "japanese", "korean", "portuguese", "russian", "spanish", "thai", "turkish", "vietnamese"], help: "auto guesses it again for every sentence. Pick yours when it guesses wrong; it is faster too" },
  { key: "dictation.words", label: "My words", group: "Board", values: [], text: true, help: "Names and terms dictation gets wrong, separated by commas: dev VM, Kubernetes. Needs whisper.cpp on this computer" },
  { key: "sources.every", label: "Gather requests", group: "Board", values: ["off", "1h", "6h", "24h"], help: "" },
  { key: "sources.agent", label: "Who picks social posts", group: "Board", values: ["ask", "chatgpt", "agent"], help: "X, TikTok, Instagram, Threads" },
  { key: "sources.model", label: "ChatGPT model for the icebox", group: "Board", values: [], text: true, help: "Gathering social posts, sorting captures, drafting tasks. Empty: plan default" },
  { key: "sources.effort", label: "ChatGPT effort for the icebox", group: "Board", values: ["low", "medium", "high"], help: "Gathering, sorting and task drafts" },
  { key: "board.auto_update", label: "Update automatically", group: "Board", values: ["false", "true"], help: "When kaizen starts and a newer version is out, it updates itself first. While it runs, it updates when no terminal is running and no board page is open. Off by default." },
  { key: "board.projects_dir", label: "Projects folder", group: "Board", values: [], text: true, folder: true, help: "Empty: known projects only" },
  { key: "board.video_dir", label: "Video library folder", group: "Board", values: [], text: true, folder: true, help: "Empty: ~/.kaizen" },
  { key: "board.chat_hotkey", label: "Popup chat hotkey", group: "Board", values: [], text: true, help: "Hyprland, e.g. SUPER + ALT + SPACE. Empty: none" },
];

// Plain option names and hints, applied to the rows above: they change what is shown, never what config.yml holds, which every
// older install, the skills and the terminal screen read. A hint names the option as the screen shows it, not the stored word.
const cap = (vs: string[]) => Object.fromEntries(vs.map((v) => [v, v[0]!.toUpperCase() + v.slice(1)]));
const SAME_MAIN = { inherit: "Same as main" }, SAME_ABOVE = { default: "Same as above" }, MODELS = cap(["opus", "sonnet", "haiku"]);
const PLAIN: Record<string, { labels?: Record<string, string>; help?: string }> = {
  preset: { help: "Low: you approve every step, one session, cheapest. Medium: separate agents, you approve the plan. Ultra: runs by itself and saves the work in git. Custom: you changed a setting." },
  mode: { labels: { approve: "Ask me", auto: "Automatic", "plan-only": "Plan only", "review-only": "Review only" }, help: "Ask me: it stops where you approve. Automatic: runs start to finish. Plan only: writes the plan and stops. Review only: checks work that already exists." },
  "approvals.review": { help: "Also for automatic runs: a run that changed files waits for your approval, unless \"Auto runs skip final approval\" is on" },
  auto_accept: { help: "On: an automatic run that changed files finishes without waiting for your approval, and is marked auto-accepted" },
  runner: { labels: { full: "Separate agents", lite: "One session" }, help: "Separate agents: a different agent plans, builds and reviews, so the reviewer starts fresh. One session: the same session does every stage, cheaper." },
  "build.executor": { labels: { subagent: "Own agent", inline: "This session", ask: "Ask me" }, help: "The code is written by its own agent, by this session, or you choose when you approve the plan." },
  "review.executor": { labels: { inline: "This session", subagent: "Fresh agent", ask: "Ask me" }, help: "Who checks the work when everything runs in one session: this session, a fresh agent that did not see the work, or you choose before the review." },
  "git.worktree_per_run": { labels: { ask: "Ask me", true: "Yes", false: "No" }, help: "Yes: each run works in its own branch and folder. No: in the project folder. Ask me: choose each time." },
  "subagents.model": { labels: { ...SAME_MAIN, ...MODELS }, help: "The model for Claude Code's stage agents: planner, builder, reviewer" },
  "subagents.effort": { labels: { ...SAME_MAIN, ...cap(["low", "medium", "high"]) } },
  "subagents.planner": { labels: { ...SAME_ABOVE, ...MODELS }, help: "Same as above uses the Stage model" },
  "subagents.builder": { labels: { ...SAME_ABOVE, ...MODELS }, help: "Also runs the fix rounds. Same as above uses the Stage model" },
  "subagents.reviewer": { labels: { ...SAME_ABOVE, ...MODELS }, help: "Also runs the rechecks. Same as above uses the Stage model" },
  "auto_fix.min_severity": { labels: cap(["critical", "high", "medium", "low"]) },
  "auto_guard.stop_on": { labels: cap(["critical", "high", "medium", "low", "off"]) },
  "orchestration.permissions": { labels: { own: "Normal prompts", bypass: "Skip all prompts" }, help: "Normal prompts: each agent asks as it usually does. Skip all prompts: no worker ever asks, so be sure." },
  "agent.keep_awake": { labels: cap(["off", "auto", "on"]), help: "Auto: while kaizen runs agents. On: while kaizen is open. Linux and macOS" },
  "sources.every": { labels: { off: "Off", "1h": "1h", "6h": "6h", "24h": "24h" } },
  "sources.effort": { labels: cap(["low", "medium", "high"]) },
};
for (const s of SETTINGS) Object.assign(s, PLAIN[s.key] ?? {});
// An option as the screen shows it.
export const optionLabel = (s: Pick<Setting, "labels">, v: string) => s.labels?.[v] ?? v;

// The same rows and the same write the TUI uses, for `kaizen web`'s settings panel:
// one place decides what a setting is called, what it may be, and how it is saved.
// `project`: undefined resolves from the cwd as the TUI does; null is All projects
// (~/.kaizen/config.yml); a folder is that project's own .kaizen/config.yml, read over
// the global file. Board rows are global in every scope.
export function listSettings(repoRoot: string, project?: string | null) {
  const file = scopeFile(project);
  const defaults = readText(join(repoRoot, "skills/kaizen/config.default.yml"));
  const load = (f: string) => existsSync(f) ? readText(f) : "";
  const text = load(file), board = load(globalFile());
  const scoped = typeof project === "string";
  const base = scoped ? board : "";
  const preset = detectPreset(text, base, defaults);
  const rows = SETTINGS.map((s) => {
    const value = s.key === "preset" ? preset : (read(s.group === "Board" ? board : text, s.key) ?? (s.group === "Board" ? null : read(base, s.key)) ?? read(defaults, s.key)) ?? s.values[0] ?? "";
    const local = s.group !== "Board" && s.key !== "preset";
    return {
      ...s, value,
      ...(scoped && local && read(text, s.key) !== null ? { own: true } : {}),
    };
  });
  const valueOf = (k: string) => rows.find((r) => r.key === k)?.value ?? null;
  const gpt = /^sources\.(model|effort)$/;
  return { file: tilde(file), rows: rows.map((r) => ({ ...r, idle: idle(r, valueOf) || (gpt.test(r.key) && !chatgptStatus().connected ? "No effect until ChatGPT is connected in the Icebox" : "") })) };
}

// Why a row has no effect right now, or "" while it has one: its `when` is not met.
function idle(s: Setting, valueOf: (key: string) => string | null) {
  if (!s.when || valueOf(s.when[0]) === s.when[1]) return "";
  const w = SETTINGS.find((x) => x.key === s.when![0])!;
  return `No effect unless ${w.label} is ${s.when[1] === "true" ? "on" : optionLabel(w, s.when[1])}`;
}

export function setSetting(repoRoot: string, key: string, value: string, project?: string | null) {
  const s = SETTINGS.find((x) => x.key === key);
  if (!s || !(s.text || s.values.includes(value))) return { error: "unknown setting or value" };
  const file = fileFor(s, project);
  const defaultsPath = join(repoRoot, "skills/kaizen/config.default.yml");
  // A project's own file starts empty: a copy of the defaults would pin every key in
  // it, and later global changes would stop reaching that project.
  const sparse = typeof project === "string" && file !== globalFile();
  if (!existsSync(file)) { mkdirSync(dirname(file), { recursive: true }); sparse ? writeFileSync(file, "") : copyFileSync(defaultsPath, file); }
  const defaults = readText(defaultsPath);
  const text = readText(file);
  let updated: string;
  if (key === "preset") {
    if (value === "custom") return { error: "custom is what any other change makes" };
    updated = applyPreset(text, value as PresetName, defaults);
  } else {
    updated = write(text, key, value, defaults);
    // A project that never chose a preset does not get one written for it.
    if (!sparse || read(updated, "preset") !== null) {
      const g = existsSync(globalFile()) ? readText(globalFile()) : "";
      updated = write(updated, "preset", detectPreset(updated, sparse ? g : "", defaults), defaults);
    }
    if (read(updated, key) !== value) return { error: `${key} did not save; edit ${tilde(file)} by hand` };
  }
  if (key === "board.chat_hotkey" && !HOTKEY.test(value)) return { error: "keys are words joined by +, e.g. SUPER + ALT + SPACE" };
  writeFileSync(file, updated);
  if (key === "board.chat_hotkey") bindChatHotkey(value);
  return { ok: true };
}

// Takes a key out of a project's own config, so the global value applies again. The
// comment lines right above it go too, but only those the defaults carry for this key
// (what insert() wrote with it): a section comment of the user's own stays.
export function resetSetting(repoRoot: string, key: string, project: string) {
  const s = SETTINGS.find((x) => x.key === key);
  if (!s || s.group === "Board") return { error: "unknown setting or a board setting" };
  const file = scopeFile(project);
  if (!existsSync(file)) return { ok: true };
  const { lines, index } = lineOf(readText(file), key);
  if (index < 0) return { ok: true };
  const defaults = readText(join(repoRoot, "skills/kaizen/config.default.yml")).split("\n");
  const { index: at } = lineOf(defaults.join("\n"), key);
  const own = new Set<string>();
  for (let i = at - 1; at >= 0 && i >= 0 && /^\s*#/.test(defaults[i]!); i--) own.add(defaults[i]!.trim());
  let from = index;
  while (from > 0 && /^\s*#/.test(lines[from - 1]!) && own.has(lines[from - 1]!.trim())) from--;
  lines.splice(from, index - from + 1);
  writeFileSync(file, lines.join("\n"));
  return { ok: true };
}

const c = {
  dim: (s: string) => `\x1b[2m${s}\x1b[0m`,
  bold: (s: string) => `\x1b[1m${s}\x1b[0m`,
  cyan: (s: string) => `\x1b[36m${s}\x1b[0m`,
  green: (s: string) => `\x1b[32m${s}\x1b[0m`,
  inv: (s: string) => `\x1b[7m${s}\x1b[0m`,
};

// Registered once at module scope, not per call: opening settings, going back and
// opening it again would otherwise stack a listener each time, and Node starts
// printing warnings into the alternate screen at eleven.
let mouseArmed = false;
process.on("exit", () => { if (mouseArmed) process.stdout.write("\x1b[?1006l\x1b[?1000l"); });

export async function settings(repoRoot: string, standalone = true) {
  const file = locate();
  if (!existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true });
    copyFileSync(join(repoRoot, "skills/kaizen/config.default.yml"), file);
  }

  const { stdin, stdout } = process;
  if (!stdin.isTTY) { console.log(`Settings live in ${file}`); return; }

  const defaults = readText(join(repoRoot, "skills/kaizen/config.default.yml"));
  let active = 0, saved = "";
  // `/` filters the rows by name, help, key, group or option; moving only visits matches.
  let query = "", typing = false;
  const shown = () => SETTINGS.flatMap((s, i) =>
    `${s.label} ${s.help} ${s.key} ${s.group} ${s.values.join(" ")}`.toLowerCase().includes(query.toLowerCase()) ? [i] : []);
  const move = (step: number) => {
    const list = shown();
    if (!list.length) return;
    const at = list.indexOf(active);
    active = at < 0 ? list[0]! : list[(at + step + list.length) % list.length]!;
  };
  // Screen line -> setting index, rebuilt on every draw; the mouse clicks by line.
  let rowAt: number[] = [];
  const draw = () => {
    const text = readText(file);
    const currentPreset = detectPreset(text, defaults);
    // Booleans as a checkbox, numeric scales as a level bar; the file still holds the words.
    const show = (s: Setting, v: string) => {
      if (s.values.length === 2 && s.values.includes("true")) return v === "true" ? "[✓] on" : "[ ] off";
      if (s.values.every((x) => /^\d+$/.test(x))) {
        const at = s.values.indexOf(v);
        return at < 0 ? v : "▮".repeat(at + 1) + "▯".repeat(s.values.length - at - 1) + " " + v;
      }
      return optionLabel(s, v);
    };
    const valueOf = (k: string) => {
      const d = SETTINGS.find((x) => x.key === k)!;
      return read(fileFor(d) === file ? text : readText(fileFor(d)), k) || read(defaults, k);
    };
    const rows = SETTINGS.map((s) => ({
      s,
      idle: idle(s, valueOf),
      // The preset as a game's quick preset: arrows either side, the tier lit after it. No colour codes: the selected row wraps this in inverse, which a reset would end.
      value: s.key === "preset"
        ? `◁ ${currentPreset.padEnd(6)} ▷ ${(["low", "medium", "ultra"] as const).map((p) => p === currentPreset ? "━" : "─").join("")}`
        : show(s, read(fileFor(s) === file ? text : readText(fileFor(s)), s.key) ?? c.dim("(default)")),
    }));
    const width = Math.max(...SETTINGS.map((s) => s.label.length)) + 4;

    stdout.write("\x1b[H\x1b[2J");           // home, clear
    // On the title line, so the screen-line -> row map below is unchanged.
    const search = typing || query ? `   / ${query}${typing ? "▏" : ""}` : "";
    stdout.write(`\n  ${c.bold("kaizen settings")}   ${c.dim(tilde(file))}${c.cyan(search)}\n`);
    rowAt = [];
    let line = 2, group = "";
    const list = shown();
    for (const [i, { s, value, idle: off }] of rows.entries()) {
      if (!list.includes(i)) continue;
      if (s.group !== group) {
        group = s.group;
        stdout.write(`\n  ${c.dim(group.toUpperCase())}\n`);
        line += 2;
      }
      const on = i === active;
      const name = s.label.padEnd(width);
      stdout.write(on
        ? `  ${c.cyan("›")} ${c.bold(name)}${c.inv(` ${value} `)}\n`
        : `    ${c.dim(name)}${off ? c.dim(value) : value}\n`);
      rowAt[line++] = i;
    }
    const cur = SETTINGS[active]!;
    if (!list.length) stdout.write(`\n  ${c.dim(`no setting matches "${query}"`)}\n\n`);
    else {
      stdout.write(`\n  ${c.dim(cur.key)}  ${c.dim("options:")} ${cur.values.map((v) => v || '""').join(c.dim(" / "))}\n`);
      stdout.write(`  ${[cur.help, rows[active]!.idle].filter(Boolean).join(" · ")}\n`);
    }
    stdout.write(`\n  ${c.dim(typing
      ? "type to filter · enter or ↑↓ keep it · esc clear"
      : `↑↓ pick a setting · ←→ or enter to change it (saved instantly) · / search · esc ${query ? "clear search" : "back"}`)}   ${saved}\n`);
  };

  stdout.write("\x1b[?1049h\x1b[?25l");      // alternate screen, hide cursor
  const mouse = /^\s*ui:\s*\n(?:\s*#.*\n)*\s*mouse:\s*(\S+)/m.exec(readText(file));
  const mouseOn = mouse?.[1] === "true";
  if (mouseOn) { stdout.write("\x1b[?1000h\x1b[?1006h"); mouseArmed = true; }
  stdin.setRawMode(true);
  stdin.resume();
  draw();

  function cycle(step: number) {
    if (!shown().includes(active)) return;
    const s = SETTINGS[active]!;
    const wasMouse = s.key === "ui.mouse";
    const f = fileFor(s);
    if (s.text) { saved = c.dim(`type ${s.key} in the board's settings, or in ${tilde(f)}`); return; }
    if (!existsSync(f)) { mkdirSync(dirname(f), { recursive: true }); copyFileSync(join(repoRoot, "skills/kaizen/config.default.yml"), f); }
    const text = readText(f);
    if (s.key === "preset") {
      const current = detectPreset(text, defaults);
      const presets: PresetName[] = ["low", "medium", "ultra"];
      const at = presets.indexOf(current as PresetName);
      const next = presets[((at < 0 ? 0 : at) + step + presets.length) % presets.length]!;
      const updated = applyPreset(text, next, defaults);
      writeFileSync(f, updated);
      saved = c.green(`applied preset: ${next}`);
    } else {
      const now = read(text, s.key) ?? s.values[0]!;
      const at = s.values.indexOf(now);
      const next = s.values[((at < 0 ? 0 : at) + step + s.values.length) % s.values.length]!;
      let updated = write(text, s.key, next, defaults);
      const detected = detectPreset(updated, defaults);
      updated = write(updated, "preset", detected, defaults);
      writeFileSync(f, updated);
      // Only claim a save that happened. Reporting one that did not is worse
      // than failing loudly: the setting reads back unchanged and nobody knows why.
      saved = read(updated, s.key) === next
        ? c.green(`saved ${s.key} = ${next || '""'} (preset: ${detected})`)
        : `\x1b[33mcould not write ${s.key}\x1b[0m`;
      // Applied here rather than at the next launch: a toggle that needs a restart
      // reads as a toggle that does not work.
      if (wasMouse) {
        if (next === "true" && !mouseArmed) { stdout.write("\x1b[?1000h\x1b[?1006h"); mouseArmed = true; }
        if (next === "false" && mouseArmed) { stdout.write("\x1b[?1006l\x1b[?1000l"); mouseArmed = false; }
      }
    }
  }

  await new Promise<void>((resolve) => {
    const onData = (chunk: Buffer) => {
      const keys = chunk.toString();
      for (let i = 0; i < keys.length; i++) {
        const rest = keys.slice(i);
        const m = /^\x1b\[<(\d+);(\d+);(\d+)([Mm])/.exec(rest);
        if (m) {
          i += m[0].length - 1;
          const button = +m[1]!, y = +m[3]!, press = m[4] === "M";
          if (button === 64) move(-1);
          else if (button === 65) move(1);
          else if (press && button === 0) {
            const row = rowAt[y - 1];
            if (row === undefined) continue;
            // Click to select; click the selected row to cycle it, which is what
            // the right arrow already does.
            if (row === active) { cycle(1); continue; }
            active = row;
          } else continue;
          draw();
          continue;
        }
        // While searching, keys type into the query: esc drops it, enter or an
        // arrow keeps it and goes back to picking.
        if (typing) {
          if (rest === "\x1b") { query = ""; typing = false; }
          else if (rest.startsWith("\r")) typing = false;
          else if (rest.startsWith("\x1b[A") || rest.startsWith("\x1b[B")) { typing = false; move(rest[2] === "A" ? -1 : 1); i += 2; }
          else if (rest.startsWith("\x1b[")) { i += 2; continue; }
          else if (rest.startsWith("\x7f") || rest.startsWith("\b")) query = query.slice(0, -1);
          else if (rest.startsWith("\x03")) { stdin.off("data", onData); return resolve(); }
          else if (rest[0]! >= " ") query += rest[0];
          else continue;
          if (!shown().includes(active)) move(0);
          draw();
          continue;
        }
        if (rest.startsWith("/")) { query = ""; typing = true; draw(); continue; }
        if (rest === "\x1b" && query) { query = ""; draw(); continue; }
        // esc, q, backspace, and left-at-the-edge all mean "back to where I came
        // from" -- the settings screen is always something you opened from
        // somewhere else.
        if (rest.startsWith("\x03") || rest.startsWith("q") || rest === "\x1b"
            || rest.startsWith("\x7f") || rest.startsWith("\b")) {
          stdin.off("data", onData); return resolve();
        }
        if (rest.startsWith("\x1b[A")) { move(-1); i += 2; }
        else if (rest.startsWith("\x1b[B")) { move(1); i += 2; }
        else if (rest.startsWith("\x1b[C") || rest.startsWith("\x1b[D") || rest.startsWith("\r")) {
          cycle(rest.startsWith("\x1b[D") ? -1 : 1);
          if (!rest.startsWith("\r")) i += 2;
        } else if (rest.startsWith("k")) move(-1);
        else if (rest.startsWith("j")) move(1);
        else continue;
        draw();
      }
    };
    stdin.on("data", onData);
  });

  stdin.setRawMode(false);
  stdin.pause();
  if (mouseArmed) { stdout.write("\x1b[?1006l\x1b[?1000l"); mouseArmed = false; }
  stdout.write("\x1b[?25h\x1b[?1049l");      // restore cursor and screen
  // Returning to the dashboard means returning to its alternate screen, where a
  // line printed here would never be seen.
  if (standalone) console.log(`  ${c.green("+")} settings saved to ${tilde(file)}\n`);
}

// The nearest .kaizen/config.yml wins, exactly as the workflow resolves it. A
// project that has not written one of its own is edited globally, so one setting
// changed in ~/.kaizen/config.yml reaches every project.
function locate() {
  const h = homedir();
  for (let dir = process.cwd(); dir !== h; ) {
    const conf = join(dir, ".kaizen", "config.yml");
    if (existsSync(conf)) return conf;
    if (existsSync(join(dir, ".git"))) break;
    const up = dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return globalFile();
}

function globalFile() {
  return join(homedir(), ".kaizen", "config.yml");
}

// Board settings describe this machine's board (its projects folder, dictation,
// how often it gathers), not a project. They always live in the global config:
// a project's own config.yml, often committed to its repo, would otherwise hide
// them the moment the board moves into that project.
function fileFor(s: Setting, project?: string | null) {
  return s.group === "Board" ? globalFile() : scopeFile(project);
}

function scopeFile(project?: string | null) {
  return project === undefined ? locate() : project === null ? globalFile() : join(project, ".kaizen", "config.yml");
}

function write(text: string, key: string, value: string, defaults: string) {
  const name = key.split(".").pop()!;
  const shown = value === "" ? '""' : value;
  const { lines, index, indent } = lineOf(text, key);

  if (index >= 0) {
    lines[index] = `${" ".repeat(indent)}${name}: ${shown}`;
    return lines.join("\n");
  }

  // A config written before this key existed does not have a line to change. Take
  // the key from the defaults, comment and all, rather than silently doing nothing
  // and reporting a save: an older config is the normal case for anyone who has had
  // kaizen installed for a while.
  return insert(text, key, shown, defaults);
}

function insert(text: string, key: string, shown: string, defaults: string) {
  const parts = key.split(".");
  const name = parts[parts.length - 1]!;
  const indent = (parts.length - 1) * 2;
  const src = defaults.split("\n");
  const { index: at } = lineOf(defaults, key);

  // The comment block above the key in the defaults explains it; carry it across.
  const block: string[] = [];
  if (at >= 0) {
    let i = at - 1;
    while (i >= 0 && /^\s*#/.test(src[i]!)) { block.unshift(src[i]!); i--; }
  }
  block.push(`${" ".repeat(indent)}${name}: ${shown}`);

  const lines = text.split("\n");
  if (parts.length === 1) {
    while (lines.length && !lines[lines.length - 1]!.trim()) lines.pop();
    return [...lines, "", ...block, ""].join("\n");
  }

  // Nested: put it under the deepest parent that is there, writing the missing ones too.
  let k = parts.length - 1;
  while (k > 0 && lineOf(text, parts.slice(0, k).join(".")).index < 0) k--;
  const add = [...parts.slice(k, -1).map((p, i) => `${" ".repeat((k + i) * 2)}${p}:`), ...block];
  if (k === 0) {
    while (lines.length && !lines[lines.length - 1]!.trim()) lines.pop();
    return [...lines, "", ...add, ""].join("\n");
  }
  let end = lineOf(text, parts.slice(0, k).join(".")).index + 1;
  while (end < lines.length && (/^\s+\S/.test(lines[end]!) || !lines[end]!.trim())) end++;
  lines.splice(end, 0, ...add);
  return lines.join("\n");
}

function tilde(p: string) {
  const h = homedir();
  return p.startsWith(h) ? "~" + p.slice(h.length) : p;
}

// `board.chat_hotkey`: the key that toggles `kaizen chat`, written into the Hyprland
// config as a marked block, unbinding whatever held the key first. Hyprland reloads
// the file by itself. Elsewhere there is nowhere to bind it; returns where it went.
const HOTKEY = /^$|^[A-Za-z0-9_]+( *\+ *[A-Za-z0-9_]+)*$/;
const BEGIN = "kaizen chat hotkey (written by kaizen; change it in kaizen settings)", END = "end kaizen chat hotkey";
// `missingOnly`: leave a block already there alone (`kaizen chat` applying the default).
export function bindChatHotkey(keys: string, dir = join(homedir(), ".config", "hypr"), missingOnly = false) {
  if (!HOTKEY.test(keys)) return null;
  const lua = join(dir, "bindings.lua"), conf = join(dir, "hyprland.conf");
  const file = existsSync(lua) ? lua : existsSync(conf) ? conf : null;
  if (!file || (missingOnly && readText(file).includes(BEGIN))) return null;
  const k = keys.split("+").map((x) => x.trim().toUpperCase());
  const cmd = Bun.which("kaizen") ?? "kaizen";
  const c = file === lua ? "--" : "#";
  const body = !keys ? "" : file === lua
    ? `pcall(hl.unbind, "${k.join(" + ")}")\no.bind("${k.join(" + ")}", "kaizen chat", "${cmd} chat")`
    : `unbind = ${k.slice(0, -1).join(" ")}, ${k.at(-1)}\nbind = ${k.slice(0, -1).join(" ")}, ${k.at(-1)}, exec, ${cmd} chat`;
  const text = readText(file).replace(new RegExp(`\\n?${c} ${BEGIN.replace(/[()]/g, "\\$&")}[\\s\\S]*?${c} ${END}\\n?`), "\n");
  writeFileSync(file, text.replace(/\n*$/, "\n") + (body ? `\n${c} ${BEGIN}\n${body}\n${c} ${END}\n` : ""));
  return file;
}
