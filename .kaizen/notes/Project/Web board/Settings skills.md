---
description: Settings → Skills, the Kaizen tab: bundled skills on and off, Repair, the off-by-default skills (Desktop control, film styles), the REA row, and the desktop app's own setup
tags: [project, web-board]
sources: [cli/skills.ts, cli/web-skills.test.ts, cli/rea.ts, cli/computer.ts, cli/computer-helper.py, cli/lemo-opuscar.test.ts, web/components/settings/skill-card.tsx, web/lib/settings/skill-icons.ts, web/lib/home/onboarding.ts]
updated: 2026-12-28
---
# Settings skills

Part of [[Web board]]. The page around these rows: [[Web board/Settings]]. The other two tabs of the Skills page: [[Web board/Skill store]].

## In plain words
The Skills page in Settings, first tab: the skills that come with kaizen. You turn one off, repair one whose link broke, and switch on the optional ones that ask first, such as letting an agent click in desktop apps or adding the reverse-engineering tool. In the desktop app, this is also where kaizen sets itself up for your agents.

## What it does
**Bundled skills.** `cli/skills.ts` (run `2026-10-31-settings-skills-page`) scans `skills/*`, `skills/media/*` and `skills/optional/*` for `SKILL.md`, with an optional `skill.json`. `GET`/`POST /skills` in `cli/web.ts`, POST under `strict()`. `setSkill` removes a global link only when it points into a kaizen clone's `skills/<rel>`; a real folder or foreign link stays. `~/.kaizen/skills-off.json` holds the off-list, which global installs honour through `skillsToLink` (project installs ignore it; core is always linked, by name). `/kaizen-*` command files for off skills are not removed, and project-level installs are untouched. Core titles are the skill names; every bundled skill has a drawn icon in `web/lib/settings/skill-icons.ts`.

**Repair.** A core row with an agent not `installed` shows Repair in place of *Always on*: `POST /skills {id, repair:true}` runs `repairSkill`, which relinks from the clone the core `kaizen` link points at (`installedClone`), refuses with a `kaizen upgrade` hint when that clone lacks the skill, and replaces a real folder only with `replace:true` plus the one-time `/skills` token (the page tries without it first and asks only when the server answers `replace required`; a `/skills` error carries a fresh token for that retry). Media and Optional rows with an agent `other` (a dead or foreign link) show Repair too, in place of Install.

**Off-by-default skills.** A skill whose `skill.json` has `"off_by_default": true` is linked nowhere until the user turns it on, by any install, global or project (`skillsHeld`, the `held` argument of `skillsToLink`). `~/.kaizen/skills-on.json` is the on-list; `setSkill(..., on, confirm)` refuses the on-switch without `confirm`, which the server honours only with the one-time token that each `GET /skills` mints and the page sends back (a curl call without it gets `confirm required`; it stops accidents, not a determined local process). `cli/web-skills.test.ts` checks that on a real board. The page asks first with the skill's own warning (`WARN` in `web/lib/settings/settings-actions.ts`).

**REA** (run `2026-11-06-rea-skill-toggle`) is not a skill folder: `cli/rea.ts` builds one extra row that `GET /skills` appends (`reaRow`, id `rea`). `POST /rea` under `strict()`: `{step:"plan", update?}` runs REA's dry run at the newest version and returns a one-time token bound to that version and client list (`reaPending` in `cli/web.ts`); `{step:"apply", confirm:true, token}` applies exactly that plan; any apply attempt spends the plan. `{step:"off"}` runs REA's own uninstall, whoever set REA up. `{step:"node", confirm:true, token}` (the Skills page's one-time token) runs only the command `nodeFix` builds on the server. Kaizen writes no agent config. The page (`reaSwitch` in `web/lib/settings/settings-actions.ts`) shows the plan's files in a confirm dialog and an *Update to <v>* button when a newer version exists.

## Where it lives
- `cli/skills.ts` — the scan, `setSkill`, `repairSkill`, the off and on lists, `agentSetupNeeded`, `setupAgents`; tests in `cli/skills.test.ts`.
- `cli/web-skills.test.ts` — the board refuses to turn Desktop control on without the page's one-time token, and a token works once.
- `skills/optional/` — the optional skills: `kaizen-computer` (Desktop control) and `lemo-opuscar` (film styles), both off by default, and `disk-cleanup` (on by default, see [[Web board/Home workspace]]); each has `SKILL.md` and `skill.json`. The folder is a source of [[Workflow]], not of this note.
- `cli/computer.ts`, `cli/computer-helper.py` — the `kaizen computer` command and its AT-SPI helper.
- `cli/lemo-opuscar.test.ts` — the film-styles wrapper ships optional, off by default, with its licence and setup script.
- `cli/rea.ts` — the REA row, plan, apply, remove, and the Node.js check and fix.
- `web/components/settings/skill-card.tsx` — the rows and cards (`SkillCard`, `HowItWorks`, `AgentSetupCard`, `BunCard`, `PluginSkillCard`).
- `web/lib/home/onboarding.ts` — the Bun notice the board shows at start (`offerBun`).

## Details
- The Kaizen workflow row has a small "?" (`HowItWorks`) that opens the welcome's animated flow picture (`WorksFlow`) in a dialog, to look at again after setup.
- Desktop control (run `2026-10-31-computer-use`, `skills/optional/kaizen-computer/`): `kaizen computer apps|windows|state|click|set-value|type` (`cli/computer.ts`) refuses every verb while the skill is off (the helper reads the on-list itself too), passes argv to `cli/computer-helper.py` with no shell, prints one JSON line, and gives each error code a `recovery`. The helper is kaizen's own (AT-SPI through PyGObject): a node tree capped at 300 nodes, depth 8 and 200 characters of text (output over 200 KB is refused by `cli/computer.ts`); the app is matched against a password-manager blocklist by name only (a manager inside a browser is not caught; `SKILL.md` and the row say so) before any of its tree is read; a `password text` node reports no value and refuses `set-value` and `type`. Not included: screenshots, keyboard shortcuts, macOS, Windows, launching apps. `GET /skills` adds the helper's `check` result as the row's requirements (`computerCheck`). An app that does not expose a tree (some Electron apps) appears empty.
- Film styles (`skills/optional/lemo-opuscar/`): only the small wrapper ships (MIT licence included); on first use its `scripts/setup.sh` clones the style library into `~/lemo-opuscar`. `kaizen-video` hands named-art-style films to it when it is on.
- REA's row reads agent configs only (`reaRegistered`: a pinned `rea-agents@x.y.z`, else just the server key, in `~/.claude.json`, `~/.codex/config.toml`, `~/.gemini/settings.json`, …) plus `~/.kaizen/rea.json` (kaizen's switch); off and never set up, it runs nothing. On, it asks npm for the newest version and runs REA's `doctor` without awaiting them, so the first look says it is still checking. REA runs on the PC's own Node.js. An old or missing Node is reported in plain words (`oldNode`, `doctorMissing`, `nodeState`), and the row then draws Install/Update Node.js: `nodeFix` builds a `winget` install on Windows, `brew install node` on macOS, else a nodejs.org link, and `installNode` puts the Node.js folder first on this process's PATH (runs `2026-11-13-task-09f782c6-1`, `2026-11-13-rea-node-install`).
- Desktop app setup (2026-11-20): the desktop app's board runs from the app's own copy, which moves (on Linux the AppImage runs from a per-version `/tmp` folder), so skills linked into it went dead after an app update. `agentSetupNeeded` (`cli/skills.ts`: bundled and no `<KAIZEN_HOME or ~/kaizen>/cli/install.ts`): the board then runs the setup by itself 1 s after start (`setupOnce` in `web()`, one run shared with the routes; a failure is logged and leaves the card), and `GET /skills` sends `setup` so the page shows a Set up card above the tabs (`AgentSetupCard`) until it is done. `POST /skills {setup:true}` (409 on any board but the desktop app's) runs `setupAgents`: copies the bundle to `~/kaizen` (never a git clone), then runs its installer with the app's bun and without the app's variables; the installer replaces dead links (`linkState` in `cli/install.ts`). Repair, Install or a switch turned on before the setup runs the setup first, so no new link goes into the app's copy.
- No bun of the user's own (desktop app only; `bunMissing` in `cli/web.ts`, the app's own bun does not count): the agents' `kaizen` launcher cannot run, so `GET /onboarding` and `GET /skills` send `bun: {command, version}` with Bun's install command for the board's system. The board shows a toast that stays (`toastNotice`, id `kz-bun`; Copy command, and Dismiss hides it until the next app version via `localStorage` `kz-bun-later`) and a card above the Skills tabs (`BunCard`). Skills, subagents and commands are linked without it.

## How it connects
- [[Web board/Settings]] — the page, its tabs' store fields and how rows are drawn.
- [[Web board/Skill store]] — My Skills and Find skills, which share the one-time `/skills` token.
- [[Workflow]] — what the skills are and where the global links point.
- [[CLI/Install and upgrade]] — the installer that links skills and honours the off and on lists.

## Watch out
- The one-time token is spent by every `POST /skills`, `/skills/remove`, `/skills/plugin-remove` and `/rea {step:"node"}`, whether or not it matched; a new one comes with the next `GET /skills` or with a `/skills` error (`skillToken` in `cli/web.ts`).
- On Wayland the Desktop control row shows a note (no keyboard shortcuts or screenshots; `computerCheck` in `cli/computer.ts`). GTK4 apps name themselves from the program name (`python3` for a bare script); recorded with run `2026-10-31-computer-use`.

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
