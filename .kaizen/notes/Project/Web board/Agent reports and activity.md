---
description: How an agent tells the board about its run: `kaizen report`, the blocked, stale and unverified card signals, and the live build activity line
tags: [project, web-board]
sources: [cli/report.ts, cli/activity.ts, cli/activity.test.ts]
updated: 2026-12-28
---
# Agent reports and activity

Part of [[Web board]].

## In plain words
An agent can say what it is doing, that it is stuck on a question, or that it finished a stage, and the board shows that on the run's card. When an agent goes quiet for too long, or its terminal ends in the middle of a build, the card says so. While a Claude Code agent builds, the run's Backlog tab also shows a live line of what it is doing right now, such as the file it reads or the test result.

## What it does
- `kaizen report` writes a small file in the run's folder; it needs no board and no secret. The board reads it and turns it into a card signal.
- Separately, a Claude Code run launched by the board carries hooks that append one plain line per tool call to an activity file. This comes from the harness, not from what the agent says.

## Where it lives
- `cli/report.ts` — `runs/<id>/report.json`: `reportPhase` (a phase text, 120 characters), `reportBlocked` (a question and up to 4 options), `reportUnblock`, `reportDone` (the hand-back: stage, fix round, outcome `succeeded` or `failed`, summary, files), `readReport`, and `signalOf`. From a worktree the report goes to the project's state dir (`stateOf`).
- The command line is in `cli/install.ts`: `kaizen report phase <text> | blocked <question> [--options a,b] | unblock | done --outcome … --summary … [--files a,b] [--stage s] [--run id]`; the run id defaults to `KAIZEN_RUN_ID`.
- `cli/activity.ts` — the hook script: `summarize` turns one hook payload into a line ("Reading cli/web.ts", "Running: …", a finished test run's totals), `readActivity` gives a run's lines. Tested in `cli/activity.test.ts`.
- `cli/state.ts` — `runHooksFile` writes the one `--settings` file a board-launched Claude run carries (PreToolUse for every tool, PostToolUse for Bash only; with Yolo it also holds the bypass-warning acceptance, since Claude takes only one `--settings`), `runSettingsFlags` adds it to the launch, `stageEnv` passes `KAIZEN_STAGE`.
- `cli/web.ts` — `/state` computes each card's signal with `signalOf` and `agent.heartbeat_minutes`; `/run/<id>` returns `activity` for the session named in the run's `state.json`.
- `web/components/run/doc-body.tsx` — `Activity`: on a building run's Backlog tab, the newest line with a pulse and "now" while under 45 s old, the five before it beneath.

### Card signals (`signalOf`)
- `blocked` — the report holds a question. A hand-back (`reportDone`) clears it.
- `stale` — the board's terminal for the run is alive, not busy and not asking, a report exists, and neither the report nor the terminal's output is newer than two heartbeat intervals.
- `unverified` — the board's terminal ended during build or review with no hand-back for that stage and that fix round.
- None for a done or abandoned run, a run waiting on the user, or a run with no board terminal: without one, quiet and dead look alike from outside.

### Activity file
- `<project>/.kaizen/activity/<session>.jsonl`, found from the hook payload's `cwd`. Cut to 100 lines once past 40 KB; files unused for 14 days are removed. Secrets in commands are hidden (`redact`: names holding KEY, TOKEN, SECRET, PASSWORD, and Bearer or Basic values).
- The script never prints and always exits 0: every error is swallowed so it cannot fail the agent.
- Only Claude Code; other agents show no activity. The checklist above it is still the agent's own progress file.

## How it connects
- [[Web board/Run workspace]] — the Backlog tab that draws the activity.
- [[Web board/Cards]] — where a card's signal shows.
- [[Web board/Terminals]] — `busy` and `asking`, which `signalOf` reads, and the launch flags.
- [[Workflow]] — when a stage is expected to report.

## Watch out
- Agents cannot run on a timer: they report at each step, so a missing report is not proof of a dead agent. That is why no signal is given without a board terminal (comment above `signalOf`).
- Each fix round owes its own hand-back: `signalOf` compares the hand-back's `iteration` with the run's.
- The activity hook runs on every tool call; it must stay tiny (header of `cli/activity.ts`).

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
