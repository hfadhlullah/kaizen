---
description: The terminal settings browser and how config.yml keys are read
tags: [project, cli]
sources: [cli/config-values.ts, cli/settings.ts, cli/settings.test.ts, cli/state.ts]
updated: 2026-12-28
---
# Settings and config

Part of [[CLI]].

## In plain words
The settings screen in the terminal and the settings file behind it: how each choice is stored, read back, shown in plain words, and dimmed when it has no effect right now.

## What it does
`cli/settings.ts` holds the one list of settings (`SETTINGS`) that both the terminal screen (`kaizen settings` / `config`) and the board's Settings page draw from, the three presets, and the reader and writer over `config.yml`. Every setting and its default is in `skills/kaizen/config.default.yml`.

## Where it lives
- `cli/settings.ts` — `SETTINGS`: one row per key with its group (Preset, Approvals, Agents, Auto-fix, Git, Orchestration, Project, Board), allowed values and help. `listSettings(repoRoot, project)` resolves each row: `undefined` scope walks up from the cwd as the terminal screen does, `null` is All projects (`~/.kaizen/config.yml`), a folder is that project's `.kaizen/config.yml` read over the global file. Rows in the Board group are global in every scope.
- Presets `low`, `medium`, `ultra` (`PresetName`), plus `custom` shown when a setting was changed. Medium: separate agents, plan approval, auto-fix from `low` severity up, 2 rounds.
- Plain words: `PLAIN` gives a row `labels` (Ask me, Automatic, Separate agents, One session, Same as main, …) and plainer help. They change what is shown, never what `config.yml` holds; `optionLabel()` is the shown name.
- Rows added since November: `explore.enabled` (Agents, default false), `dictation.model`, `dictation.language` (`auto` or a named language) and `dictation.words` (*My words*, free text), `board.auto_update`, and `sources.model` / `sources.effort` for the icebox's ChatGPT. Removed: `agent.launch`, `board.open`, `ui.mouse`.
- `cli/config-values.ts` — `lineOf(text, key)` and `read(text, key)`: a dotted key is found by walking indentation two spaces per level, so the comment above every key survives a write. Shared by the scalar reads and the comment-preserving writer.
- `cli/settings.test.ts` — every row is a key in `config.default.yml`; every `when` names a row and one of its values; every plain label names a real value; no label, hint or option reads like the config file.

## How it connects
- [[Web board/Settings]] — the same rows drawn in the browser.
- [[Workflow]] — `skills/kaizen/config.default.yml`, and the keys only a prompt reads.

## Watch out
- Keys are read by indentation (`lineOf` in `cli/config-values.ts`): a new key must keep its exact nesting depth; comments at any indent are safe, a re-indented key silently reads as absent (`.kaizen/memory.md`).
- A row with `when: [key, value]` only has an effect while that other key holds that value; `listSettings()` returns the reason as `idle` ("No effect unless Agents per run is One session", naming the option as shown) and both settings screens dim the row but keep it editable. The two icebox ChatGPT rows are idle until ChatGPT is connected.
- `auto_accept` (top-level in `config.default.yml`, column 0 for `lineOf`) is not part of the presets, so it reads from the defaults (false).
- The terminal screen finds its file by walking up from the cwd to the nearest `.kaizen/config.yml`, stopping at a `.git` folder or the home folder, else the global file (`locate()` in `cli/settings.ts`); anything that creates a second `.kaizen/` below an existing one shadows the user's settings.
- `agent.*` keys are read through `configTexts()` in `cli/state.ts` (project then global, first file that sets the key wins). A new `agent.*` key that reads only one file brings back the bug where a silent project `config.yml` hides the global setting. Config regexes must also allow comment lines between `agent:` and the key: the shipped config has them. In tests `KAIZEN_USER_HOME` points the global file at an empty folder, so the person's own settings never reach them.
- Some config keys have no code reader because only a prompt reads them (`spec*.md`, `agents/*.md`, `SKILL.md`): before calling a key dead, grep the prompts too (2026-10-23-settings-cleanup).

## Persistent Tasks (2026-11-08)

Persistent Tasks inherits agent, account, model and tool permission defaults without rewriting config. Initial proposal confirmation is frozen per run and takes precedence over global auto/plan-approval settings. A configured unavailable task agent produces a saved recoverable error instead of silently selecting a different agent.

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
