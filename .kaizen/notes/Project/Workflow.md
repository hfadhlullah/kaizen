---
description: What a kaizen run is, which files define it, and where its state lives
tags: [project, workflow]
sources: [cli/roadmap.ts, cli/task-path.ts, cli/workers.ts, skills/kaizen, skills/kaizen-help, skills/optional, agents, commands, docs/guide.md]
updated: 2026-12-31
---
# Workflow

## In plain words
The heart of kaizen: the steps an agent follows for any piece of work. It plans, waits for your approval, builds, has the work reviewed by a fresh agent, and fixes what the review found.

## What it does
The product itself: a staged workflow (plan, approval, build, independent review, bounded fix loop) that an agent follows from markdown instructions. Nothing here is code; the agent reads it and does the stages. How a run goes for a user is in `docs/guide.md` ("How a run goes"); the full behaviour is in `skills/kaizen/SKILL.md`. The guide also covers Video page sends: large MP4s go to WhatsApp as documents.

## Topics
- [[Workflow/Concept and media skills]] — kaizen-concept: kinds, the lock, references, the export to `design/concept/` and how later runs build on it; the bundled media skills
- [[Workflow/Explore]] — the optional Explore stage before Plan
- [[Workflow/Worktrees and landing]] — worktrees, handoff to a second agent, preflight, landing
- [[Workflow/Final approval and tasks]] — the final-approval gate and how task-linked runs end

## Where it lives
- Orchestration (optional, `skills/kaizen/spec-plan.md`, `spec-build.md`, `spec-review.md`, `spec-main.md`): a plan may carry a `## Workers` split approved with `workers: approved` in `02-approval.md`; the build agent coordinates, the review reads `workers.json`. Off by default and ignored in lite.
- `skills/kaizen/SKILL.md` — entry point: commands, modes, runner, state layout. Under `runner: lite`, `review.executor` (`inline` default, `subagent`, `ask`) decides whether the review still goes to a cold `kaizen-reviewer`; the `low` preset sets `inline`.
- Review findings at every severity enter the bounded fix loop by default, including short lite runs; the reviewer says `PASS` only with zero findings. The backlog records only what the user asked to backlog in their own words: open findings, unverified checks and out-of-scope tasks are offered by number at the approval and filed only when named, and in `auto` mode nothing is filed.
- `skills/kaizen/spec.md` + `spec-plan.md` / `spec-build.md` / `spec-review.md` / `spec-main.md` — the stage contracts; each reader takes core plus its own stage.
- `skills/kaizen/gather.md`, `discover.md`, `docs.md`, `status.md`, `settings.md`, `install.md` — one file per sub-command.
- `skills/kaizen/config.default.yml` — every setting and its default, each with a comment. Only keys something reads belong there; the review checks, track and backlog paths are fixed in the spec files, not settings. Board keys live here too (the `dictation` block: model, `language`, `words`).
- `skills/kaizen-help/SKILL.md` — the command card (`/kaizen-help`): the slash commands and the `kaizen` shell commands in tables, `kaizen brain` and `kaizen backup` among them.
- `skills/optional/` — bundled skills outside the workflow, grouped *optional* by `bundledSkills()` in `cli/skills.ts`, which reads each folder's `SKILL.md` and `skill.json` (`title`, `group`, `needs`, `off_by_default`, `status`): `disk-cleanup/` (audits disk use and deletes only what the user picks; `tui.py` is its shared box drawing), `kaizen-computer/` (desktop control through `kaizen computer`, Linux only, off by default) and `lemo-opuscar/` (film styles; off by default; `scripts/setup.sh` clones or updates the style library, which is not shipped; its own `LICENSE`). A skill that is off by default stays unlinked until the user turns it on in Settings → Skills.
- `skills/kaizen/adapters.md` — running it under Codex or Antigravity.
- `agents/kaizen-*.md` — the planner, builder and reviewer subagents.
- Stage subagent models (Claude Code): `subagents.<stage>` (`planner`, `builder`, `reviewer`; the builder also runs fix rounds, the reviewer rechecks), else `subagents.model`. The main agent reads it with `kaizen model <stage>` (`subagentModel` in `cli/state.ts`) and passes it on the Agent call. `launchRun` and `agentLine` (`cli/workers.ts`, so the handoff agent and workers too) add `subagentEnv`: `CLAUDE_CODE_SUBAGENT_MODEL` / `CLAUDE_CODE_SUBAGENT_EFFORT` from `subagents.model` / `.effort`, the defaults Claude Code falls back to when the call names no model. The handoff agent's own model is `agent.handoff_model.<run's tool>` (`handoffModel` in `cli/workers.ts`, passed by `tendOne` in `cli/web.ts` as `agentLine`'s pick), else the run's model.
- `commands/kaizen-*.md` — Claude Code slash commands, each a one-line hand-off to the skill.
- Roadmaps: a project too big for one run, of any kind, gets `.kaizen/roadmaps/<name>.md` (phases, status, decisions) on top of child cards. `cli/roadmap.ts` reads it; `skills/kaizen/roadmap.md` holds `/kaizen roadmap`, `next` and `run`. One run stays the default.
- `docs/guide.md` — the user guide: "How a run goes", "Commands", "The board", "Install", "Settings", "Under the hood", and since December "Your brain", "Backup" and the dictation paragraphs (a mic in every terminal and text field, whisper.cpp on the computer, the language and *My words* settings). `cli/worktree.ts` supplies the Source control tab's branch and pull request state ([[CLI]]).

## How it connects
- Global knowledge: the reviewer saves lessons that hold beyond the project with `kaizen remember` and lists them in `04-review.md` `## Remembered`, which the final report repeats, and only past a four-test gate in `spec-review.md` (reusable, high-signal, evidenced, new — recall before saving; zero is normal); the planner runs `kaizen recall` and ends its Framing with `Recalled:` (`spec-review.md`, `spec-plan.md`, `spec-main.md`). See [[CLI]].
- One run is the default; a roadmap is proposed only when dependencies, a later external decision or independent review make one run unsafe (`spec-plan.md`). The plan states why and the user may keep one run. Roadmap plans record Discovery, Foundation and ordered phases; only increment 1 is built by that run.
- A child card is filed as `kaizen card add "<short title>" --notes "<details>"`: the title stays a few words, the details land in the task's notes under `Parent:` (`addCard` in `cli/state.ts`).
- Any run whose request names an existing thing without its source (app, APK, binary, file format, device, protocol) offers REA once (`spec-plan.md`, *Offer REA*); when REA is not connected it offers to install it (`rea-agents doctor`, a `setup --dry-run` shown to the user, `setup --yes` only on approval, then a restart and resume), point to the board's Settings → Skills → *Reverse engineering (REA)* switch and give the command, or skip; the main thread asks discovery rounds and that question (`spec-main.md`, *Discovery rounds*).
- Runs are written to `.kaizen/runs/<id>/`; [[Web board]] and [[Terminal board]] read them through `cli/state.ts`.
- [[CLI]] installs these folders as links into `~/.claude/`.
- `/kaizen docs` writes this vault. During a run the builder updates the notes whose `sources` it changed, and the *Docs gate* in `spec-main.md` makes the main thread finish the job before the final report and before `stage: "done"`, in every runner and mode: fix-iteration changes, and changed files no note covers (added to a note's `sources`, or a new note). The gate runs `kaizen docs lint` after those updates; see [[CLI]].

## Watch out
- `/kaizen docs` (`skills/kaizen/docs.md`) writes notes for two readers: `## In plain words` on top for a person, exact sections below for an agent; 16 KB per note, an area too big becomes a hub with sub-notes (`Area/<Topic>.md`); optional `kind: reference` (every count names its command) and `kind: rules` (every rule names the code enforcing it), `external:` with a `Neighbours` note, and an `## Ask` table in the Index. `spec-plan.md` tells the planner a note lint reports stale is a lead to check, not a fact. Lint enforces the size, plain-words and dead-path rules ([[CLI]]).
- Never write `model:` or `effort:` into `agents/kaizen-*.md`: the installed files are links shared by every project, and a frontmatter line beats the env defaults. An older SKILL.md did write `effort:`, which turned the links into copies; the installer (`linkState` in `cli/install.ts`) relinks a copy that differs only by that line.
- `skills/kaizen/` is the source; `.kaizen/spec*.md` in a project are copies (`kaizen --check` reports drift). In this repo the copies are not committed (`.gitignore`).
- Roadmap mode is for more than one module; a single screen or feature stays one run, and outside roadmap mode the foundation questions stay one round.
- A task's user picks its first step and what follows, or finishes there: `step`, `steps`, `direct`, `ended` in `state.json`, written by `cli/task-path.ts` through the board only. `awaiting: concept` waits for that choice. `ended` runs may open again (nothing was built).
- `stage` must be one of `explore`, `plan`, `build`, `review`, `done`, `abandoned` — `columnOf()` in `cli/state.ts`; any other word shows as planning (`.kaizen/memory.md`).
- Global skill links on this machine point at `~/kaizen`, a separate clone: a skill change is live elsewhere only once `~/kaizen` has it (`.kaizen/memory.md`).
- Agents set `stage`, `awaiting` and `iteration` with `kaizen state <id> key=value` (spec.md, Stage 0); `done` still goes through `kaizen done`. The stored `track` word is the nearest standard one (`code`, `writing`, …), mapped again by `trackOf()` in `cli/knowledge.ts`, while the free description lives in `00-request.md`.
- Every gate item in a plan ends with `— proof: <how>`; the builder also answers the request's own requirements as `R PASS`/`R FAIL` lines before handing over (spec-plan.md item 6, spec-build.md gate block).
- Area lessons go in each area note's `## Watch out`, not `.kaizen/memory.md` (spec-review.md); memory.md keeps cross-project lessons.
- `auto_guard` (`max_files`, `stop_on`) stops an auto run at the final approval (spec-main.md *Auto guard*); planners run `kaizen related` on their manifest and add `Related:` to the Framing (spec-plan.md). Stage times exist only for runs with a `stages.log`: file mtimes move when `02-approval.md` gets its accepted line.

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
- Follow-up titles: a `00-request.md` opening with `Question asked at …` (a follow-up started from an approval question) is titled by `requestTitle` from its `Roadmap line:`, else its `Answer:`; spec tells such follow-ups to put one line naming the work first.

Every stage reports with `kaizen report`; see *Reporting to the board* in `spec.md` and the Web board note.
