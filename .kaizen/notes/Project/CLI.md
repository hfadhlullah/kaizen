---
description: The kaizen command — a hub; its topics are the sub-notes below
tags: [project, cli]
sources: [cli/look.ts, cli/settings.ts, cli/add-project.ts, cli/localsend.ts, cli/localsend.test.ts, cli/preflight.test.ts, cli/automations.test.ts, cli/computer.ts, cli/workers.test.ts, cli/install.ts, cli/stats.ts, cli/stats.test.ts, cli/state-set.test.ts, cli/install-unknown.test.ts, package.json, cli/compare.ts, cli/compare.test.ts]
updated: 2026-12-28
---
# CLI

## In plain words
The kaizen command you type in a terminal: it installs kaizen for your coding agents, upgrades or removes it, changes settings, tidies old runs, and starts the boards. Most other commands are small helpers the agents call while they work.

## What it does
`kaizen` / `kaizen-agent` (both `cli/install.ts`, see `package.json` `bin`) is one top-level script. It installs the workflow as links into the agent's folders and dispatches on its first word: a word not in `COMMANDS` is refused with `unknown command` and the help list, never run as an install. `kaizen --help`, `-h` and `help` print `HELP`, one line per command in four groups (Get started, Runs, Notes and ideas, Tools for you and your agents); `cli/install-unknown.test.ts` fails when a dispatched word is missing from `COMMANDS` or has no help line. Bare `kaizen` in a terminal, once installed, opens the [[Terminal board]]. Flags and behaviour for users: `docs/guide.md` ("Commands", "Install", "Under the hood").

## Topics
- [[CLI/Install and upgrade]] — Installer, setup, links, upgrade and uninstall, the Windows launcher
- [[CLI/Settings and config]] — The terminal settings browser and how config.yml keys are read
- [[CLI/Run commands]] — worktree, handoff, done, worker, automations, preflight, model, preview and other agent-called commands
- [[CLI/Board helpers]] — Helpers with no command of their own that the board calls: ports, dictation, model lists, the desktop app's update
- [[CLI/Docs lint]] — kaizen docs lint: its checks and the cost line

## Where it lives
- `cli/install.ts` — the entry: `COMMANDS`, `HELP`, every dispatch block, the installer and `removeEverything()` (uninstall). `brain` and `backup` are dispatched to `cli/brain.ts` and `cli/backup.ts` ([[Brain and backup]]); uninstall also removes the brain pointers and the backup and brain-update timers, and its "Remove everything" choice deletes `~/.kaizen/brain` too.
- `cli/localsend.ts` — `kaizen send <file>... --localsend [--to <name | address>]`, `--default <name | address>`, `--devices` (`cli()`): one session for all files so the device asks once; a `--to` that looks like an address, or the saved default in `~/.kaizen/localsend.json`, skips multicast and probes `GET /api/localsend/v2/info` over HTTPS then HTTP, which is how a phone over Tailscale is reached. `--whatsapp [--to <chat | self>] [--text ..]` goes through the linked WhatsApp (`cli()` in `cli/whatsapp.ts`). With neither route and files given, a terminal asks and an agent gets the question back with exit 1.
- `cli/add-project.ts` — `writePointer()`: the `## Kaizen workflow` block in a project's agent files (see *Notes* below for its rules).
- `cli/stats.ts` — `stats [<id>] [--json]` and `related <path...>`, read-only: counts and medians over every run, a run's tokens from its Claude session log inside the run's time window, earlier runs that changed the given files.
- `kaizen state <id> key=value` — the one writer for a run's `state.json` (`setRunState()` in `cli/state.ts`): refuses unknown `stage`/`awaiting` words and `stage=done`, which stays `kaizen done`; every stage or awaiting change appends a line to `runs/<id>/stages.log`, the only source of stage times. `cli/state-set.test.ts` covers it.
- `cli/compare.ts` — `kaizen compare <a> <b>`: how far two PNGs, or two folders of them paired by file name, differ: the share of pixels where any channel, composited over white, is more than `--tolerance` (default 2 of 255) apart, plus the largest channel drift. `--out` writes a diff image, `--json` prints the pairs. Exit 0 within `--threshold` (default 0.01), 1 over it or on a size or pairing mismatch, 2 on a usage, read or write error. PNGs are decoded in the file with `node:zlib` (interlaced ones are refused). The review's concept-conformance check in `skills/kaizen/spec-review.md` runs it and treats the number as evidence, not the verdict.
- `cli/computer.ts` — `kaizen computer`: desktop control, only while its optional skill is on ([[Workflow]]).
- `cli/settings.ts`, `cli/look.ts` — see [[CLI/Settings and config]] and [[CLI/Install and upgrade]].
- `kaizen task show` and task events — `cli/task-service.ts` coordinates the Task protocol; a task-linked state change honours the frozen proposal confirmation before build, review and done.

## How it connects
- `web` starts the [[Web board]]; `sources`/`gather`/`icebox` (with `icebox add|edit|kind|tag|board|snooze|unsnooze|boards`, text from `--file` or stdin) and `browser login` drive [[Sources and icebox]].
- `remember`/`recall` (`cli/knowledge.ts`), `automation` (`cli/automations.ts`), `preview`, `handoff`, `worker`, `worktree`, `preflight`, `model`, `search`/`scrape`: [[CLI/Run commands]].
- `docs lint` (`cli/docs.ts`): [[CLI/Docs lint]].

## Watch out
- A new command needs its word in `COMMANDS` and a line in `HELP`, or `cli/install-unknown.test.ts` fails. Its dispatch block also belongs above the no-agent guard, which no test checks on a machine that has an agent ([[CLI/Install and upgrade]]).
- Never run `kaizen uninstall` against the real install or this checkout ([[CLI/Install and upgrade]]).

## Notes
<!-- yours: /kaizen docs never rewrites this section -->

## Explore state (2026-11-08)

`kaizen state` accepts `stage=explore`, `awaiting=explore` and validates `explore_status=active|completed|skipped`. `kaizen stats` reports Explore time separately from Plan. The installed core `kaizen-explore` skill is discovered by the existing bundle scanner. `/kaizen explore` and `/kaizen skip-explore` are agent skill commands, not standalone shell subcommands.

## The kaizen note in a project (2026-11-16)
`writePointer(dir, agents, create)` in `cli/add-project.ts` writes the `## Kaizen workflow` section into a project's `CLAUDE.md`, and into `AGENTS.md` when a non-Claude agent is on PATH (`kaizen init`) or the file exists. Its skills paragraph is `OFFER`: when a plain message is what a kaizen skill does and the person did not name it, the agent offers the skill in one line and starts it only on a yes (`kaizen`, `kaizen-explore` for research and "should we X or Y", `kaizen-concept`, `kaizen-video`, `kaizen-deck`, `kaizen-book`, `kaizen-game`, the icebox); never for a question about how something works, an explanation, reading code or a one-line fix. `OFFER` has one copy; Home Chat's brief imports it. Re-running `kaizen init` replaces the old skills line, or an earlier wording of the rule that kaizen shipped (`PREVIOUS`; when `OFFER` changes, add its old text there so it reaches every project), with the current one, adds the paragraph when it is missing, and leaves a paragraph the person edited alone; in a folder already set up it only updates an existing section (`create: false`), never adds one. Only that section is touched: the rest of a user's file is kept byte for byte. The board's add-project paths (existing folder, new, clone, `notePointer` in `cli/web.ts`) call it too, and a folder that cannot be written still adds. Measured 2026-11-16 (`claude -p`, Haiku and Sonnet, run 2026-11-16-offer-skills): with the note 7 of 7 skill messages were offered and none started, a README question and a typo fix were not offered; without it 0 of 6. Before this, the upgrade in `kaizen init` never ran for a folder that already had `.kaizen/`.

## Help and plain settings words (2026-11-16)
`kaizen --help`, `-h` and `help` print the grouped list in `HELP` (`cli/install.ts`: Get started, Runs, Notes and ideas, Tools for you and your agents), one line for every word in `COMMANDS`; `cli/install-unknown.test.ts` fails when a command has no line, and an unknown first word still exits 1 with the same list. Before, `--help` fell through to the installer. The installer's last screen adds "Or open the board: kaizen web" (`nextSteps`, `cli/look.ts`). Settings rows carry `labels` (`PLAIN` in `cli/settings.ts`): the option names the board and the terminal screen show (Ask me, Automatic, Plan only, Review only; Separate agents, One session; Own agent, This session, Fresh agent; Yes, No; Same as main, Same as above; capitalised severities), while `config.yml` keeps the stored words (`approve`, `auto`, `full`, `lite`, `subagent`, `inline`, `ask`, `true`, `false`, `inherit`, `default`); a test fails when a label names a value the row does not have, or a hint reads like the config file (`auto_accept`, `subagent`, `inline`, `lite`, `true`, `false`). Hints name the option as shown, and an idle row says "No effect unless Agents per run is One session" (`optionLabel`).
