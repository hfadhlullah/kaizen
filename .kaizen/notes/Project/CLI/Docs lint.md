---
description: kaizen docs lint: its checks and the cost line
tags: [project, cli]
sources: [cli/docs.ts, cli/docs.test.ts]
updated: 2026-12-28
---
# Docs lint

Part of [[CLI]].

## In plain words
The check that keeps this project's notes honest: it reports notes that are behind the code, too long, missing their plain-words part, or pointing at files that are gone.

## What it does
`kaizen docs lint` (`lintDocs` in `cli/docs.ts`) only reads files; the one program it runs is `git` (`log`, `ls-files`, `rev-parse`). It returns its findings sorted, and the command exits 1 when there are any. The procedure a person follows is `skills/kaizen/docs.md`.

## Where it lives
- `cli/docs.ts` — `lintDocs(root)` and `docsCost(root)`. The wikilink rules come from `web/notebook/notes-lib.ts` (`wikilinks`, `boardLink`, `resolve`), the same ones the Notebook uses.
- `cli/docs.test.ts` — exercises small temporary projects.

## The checks, as the code has them
- **Links**: every `[[link]]` resolves to a note; board links are skipped. A bare `[[Name]]` that resolves into a folder is a finding (write `[[A/Name]]`); the Log and `Archive/` are exempt.
- **Listed**: every note but Index and Log is linked from the Index, or a sub-note `A/B` from its hub `A`.
- **Front matter**: `description`, `tags`, `updated` (a `YYYY-MM-DD` date) and, except Index and Log, `sources` as a one-line `[a, b]` list that is not empty and whose every path exists inside the repository.
- **Dead path**: a backticked span shaped like a path with an extension (`PATHLIKE`) whose first folder exists in the repository but whose file does not. Checked in every note but the Log, the `## Notes` section included.
- **Over budget**: a body (everything after the front matter) over 16 KB (`BUDGET`).
- **In plain words**: missing, over 8 non-empty lines, or over 2 backticked spans.
- **Stale**: `git log --after="<updated> 23:59:59"` over the sources finds a commit, or a modified, deleted or untracked file under them has an mtime after that day. Outside git, file mtimes alone.
- **Uncovered**: a tracked file that `sourceFile()` counts as source and no note's `sources` names or holds. Not counted: `.kaizen/`, `node_modules`, `vendor`, `dist`, `build`, `coverage`, lockfiles, images, media, fonts and other binaries, and a `.js` that has a `.ts` beside it.
- **Index**: under 60 lines.
- After the findings `cli/install.ts` prints a cost line from `docsCost` (tokens ≈ bytes ÷ 4: the Index, and the largest note other than Index and Log).

## How it connects
- [[Workflow]] — the *Docs gate* runs this before a run is done.
- [[Notebook]] — shares the link rules.

## Watch out
- An empty folder is enough to make a path "exist at its first folder": on 2026-12-28 an empty, untracked `board/` at the repository root made lint report a note's mention of a deleted file under it as a dead path.
- Notes under `Archive/` get only the link check; nothing else is checked there.
- The bare-link rule was found by the 2026-11-07 Zendekia eval (the Index linked `[[Attendance]]` for `Zendekia/Attendance`).

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
