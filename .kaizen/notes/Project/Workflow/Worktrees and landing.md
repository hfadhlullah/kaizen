---
description: Worktrees, handoff to a second agent, preflight and how a run lands
tags: [project, workflow]
sources: [cli/worktree.ts, cli/workers.ts]
updated: 2026-12-05
---
# Worktrees and landing

Part of [[Workflow]].

## In plain words
How a run gets its own branch and folder, how it can be handed to a second agent, and how its work is checked and merged back.

## Where it lives
- Before anything lands, agents run `kaizen preflight <id>` and on exit 2 ask the user (rebase first, wait for CI, land the other first, go ahead anyway, stop); `--checked` only after a go-ahead (`spec-main.md`, *Preflight before anything lands*).
- `cli/handoff.ts` — on a worktree run from a board terminal, `kaizen handoff start` asks the board for a second agent in the worktree; it ends with `kaizen handoff done|blocked`, and the board wakes the first agent, which reports and takes the final approval. State is `runs/<id>/handoff.json`; exit 3 means build here. A run cut from a non-default local branch records `base_branch` and lands by local merge. A side run (requested while another run is in flight, `SKILL.md` *Follow-ups are runs too*) uses `kaizen worktree start <id> --default`: off the remote default branch, never adopted into the folder it is run from, no `base_branch`; handoff applies under `lite` too, and the first agent returns to its own run.
- `cli/worktree.ts` — each run builds on branch `kaizen/<id>` in `.kaizen/wt/<id>` (`git.worktree_per_run`); a run set up by hand (a roadmap on one feature branch) records its real branch in `state.json` `branch`, and `branchFor(project, id)` returns that when it is a safe branch name, else `kaizen/<id>`: the Git tab, push, PR, merge, land and cleanup all go through it, never the base it lands on (remote default, feature base, HEAD). Land and cleanup keep the worktree and branch while another run's `state.json` still records the same worktree or branch (`sharer`), and cleanup says which run. Workers read the run's branch through `branchFor` too; creating a worktree and worker branches still use `branchOf`; `kaizen worktree start|land <id>` makes and lands it, and `state.json` records `worktree` and `branch`. Run notes stay in the project's `.kaizen/runs/`. It also lists a project's workspaces (`workspaces()`), places a run in one (`wsOf()`) and adds a branch worktree for the board (`addWorktree()`): see [[Web board]].

## Landing
A land rebases first, resolves only `git.generated` paths, runs `git.land_check` after pulled commits, and records a failure in `runs/<id>/land.json`. The board reads it as the card's `land` and each agent's `land`, showing `Conflict` or `Land failed` with a red `!`.
