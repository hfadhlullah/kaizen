---
description: Settings → Skills, the My Skills and Find skills tabs: skills and Claude plugins found on this computer, and installing one from skills.sh or Anthropic's marketplace after a look and a scan
tags: [project, web-board]
sources: [cli/skills-outside.ts, cli/skills-outside.test.ts, cli/skills-store.ts, cli/skills-store.test.ts, cli/plugin-store.ts, cli/plugin-store.test.ts, cli/skill-scan.ts, cli/skill-scan.test.ts, cli/store-gate.ts, cli/store-gate.test.ts, web/components/settings/skill-store.tsx, web/components/shared/confirm-dialog.tsx]
updated: 2026-12-28
---
# Skill store

Part of [[Web board]]. The first tab of the same page: [[Web board/Settings skills]].

## In plain words
The Skills page in Settings has two more tabs. My Skills lists every skill and Claude plugin already on this computer that kaizen did not ship, with a Remove button. Find skills searches a public skill catalogue and Anthropic's official plugins; before anything is installed, kaizen downloads a copy, scans it, and asks, twice when something looks risky.

## What it does
Settings → Skills has three tabs (`skillTab` in the settings store: `kaizen` | `mine` | `store`; runs `2026-11-20-skills-scan-store`, `2026-11-20-skills-store-plugins`).

**My Skills.** One list titled *On this computer* with Re-check: outside skills and plugins together, sorted by name, the first `MINE_SHOWN` (5) then Show all (`pageSections` in `web/lib/settings/settings.ts`). A search box (`MySkillsSearch`, into `skillQ`) narrows it with `filterSections`. `outsideSkills(home, shipped)` in `cli/skills-outside.ts` reads each `SKILL_HOMES` folder's `skills/*` with a `SKILL.md`, skips names kaizen ships, merges one name into one row with every agent that has it, and marks its origin `store`, `link` or `folder`. `claudeSkills(home)` reads `~/.claude/plugins/installed_plugins.json` and each plugin's `installPath/skills/*` only, never caches or marketplaces. Agent icons leave out agents `/agent-prefs` reports not installed, even when their folder exists (`AgentMarks` in `web/components/settings/skill-card.tsx`).

**Find skills** (`web/components/settings/skill-store.tsx`) has a source switch, skills or plugins. `GET /skills/search?q=[&source=plugins]` answers from `search` in `cli/skills-store.ts` (skills.sh, joined with each result's `audits`; `isClean` means all three audits are `safe` or `low`) or `searchPlugins` in `cli/plugin-store.ts` (Anthropic's public `marketplace.json` through `market()`; the source is never sent to the page).

**Install is two steps** for both kinds, all under `strict()` in `cli/web.ts`:
1. `POST /skills/inspect {kind, source?, name}` looks first. A skill: its audit, then `inspectSkill` (a copy in an empty temp folder, scanned). A plugin: `inspectPlugin` (a shallow fetch into a temp folder; `brings()` reads what it carries: plugin.json, hooks, MCP servers, commands, agents, skills; its skills are scanned). The answer carries `careful` (a skill: not clean or a scan finding; a plugin: always) and a one-time token from `cli/store-gate.ts`, bound to that kind, source and name.
2. `POST /skills/install` or `/skills/plugin-install` takes only that token, plus `risky: true` when it was careful, which the page sends only after its second, ticked confirm (`ask({ack})`, a tick box in `ConfirmDialog`, `web/components/shared/confirm-dialog.tsx`).

**Remove.** `POST /skills/remove {name, token}` and `/skills/plugin-remove {name, marketplace, token}` spend the Skills page's one-time token (see [[Web board/Settings skills]]). A store-recorded name goes to the store's `remove`, anything else to `removeOutside` (which refuses kaizen's own names and moves folders to `~/.kaizen/removed-skills/`); a plugin goes to `uninstallPlugin`.

## Where it lives
- `cli/skills-outside.ts` — skills and Claude plugins on this computer that kaizen did not ship, and removing one; `cli/skills-outside.test.ts` checks one row per name with every agent that has it.
- `cli/skills-store.ts` — skills.sh search, audits, `inspectSkill`, `install`, `remove`, the record `~/.kaizen/skills-store.json`; `cli/skills-store.test.ts` runs it against a stand-in for skills.sh.
- `cli/plugin-store.ts` — the marketplace, `readSource`, `inspectPlugin`, `installPlugin`, `uninstallPlugin`, the record `~/.kaizen/plugins-store.json`; `cli/plugin-store.test.ts` uses marketplace entries recorded on 2026-11-20.
- `cli/skill-scan.ts` — running the scanner on a folder; `cli/skill-scan.test.ts` uses output shapes recorded from `cisco-ai-skill-scanner` 2.3.2.
- `cli/store-gate.ts` — the inspect token; `cli/store-gate.test.ts`: an install needs the inspect's token, for the same thing, once, in time, and `risky` when careful.
- `web/components/settings/skill-store.tsx` — the Find skills tab; the requests are `searchSkills`, `installStoreSkill`, `installStorePlugin`, `removeMySkill`, `removePlugin` in `web/lib/settings/settings-actions.ts`.

## Details
- Skill install spawns `npx -y skills@1.9.0 add <source> --skill <name> …` with argv only and `DISABLE_TELEMETRY`; the `SOURCE` and `NAME` patterns are checked before anything runs, and `-a` names only agents whose folder exists (`cliAgents`). A missing Node.js answers `node`, and the page points at the REA row's Node.js install.
- The audit endpoint is the one the official skills CLI uses and is undocumented; `KAIZEN_SKILLS_SH` points search and audit at a test stand-in, `KAIZEN_PLUGINS_MARKET` does the same for the marketplace.
- Plugins: `readSource` keeps only `./` folders of the marketplace's own repository and `url`/`git-subdir` sources on github.com with safe paths. `installPlugin` runs `claude plugin install <name>@claude-plugins-official --scope user`, never with a flag that accepts commands unasked; inspect refuses when Claude Code is not installed.
- The scanner is `skill-scanner`, or `uvx --from cisco-ai-skill-scanner==2.3.2 skill-scanner`; a finding at MEDIUM or above, or a failed scan, makes the install careful. With no scanner the scan did not run and the audits decide.
- While the Settings search has words, the Kaizen and My Skills lists both show whatever tab is open, and the Find skills section is titled so the page still counts as a match.

## How it connects
- [[Web board/Settings skills]] — the Kaizen tab, the one-time `/skills` token, and Node.js for `npx`.
- [[Web board/Settings]] — the page and its search.
- [[Web board/Server guards and hosts]] — `strict()`, which every route here uses for its POST.

## Watch out
- Temp folders of an inspect are removed in `finally`; a skill is inspected with `HOME` set to the temp folder, so nothing lands in the user's own agent folders before the install (`inspectSkill` in `cli/skills-store.ts`).
- Naming no agent, the skills CLI also linked folders it had created itself (`~/.config/devin`, `~/.config/goose`), and `'*'` made about 60 folders; that is why `-a` is always given (run `2026-11-20-skills-scan-store`).
- A plugin is always careful: it has no audit, and its hooks or MCP servers run code (comment in `cli/web.ts` at `/skills/inspect`).

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
