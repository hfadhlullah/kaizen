# Kaizen — implement stage

Read with [`spec.md`](spec.md) (core: track, intake, resume). This file is the
builder's contract. The planner and reviewer do not read it.

---
## Stage 2 — Implement

**Agent:** builder. **Input:** `01-plan.md`, `02-approval.md`, the track.
**Output:** the deliverable itself, plus `03-impl.md`.

The builder produces whatever the track's deliverable is — code, a chapter, the
campaign copy, the runbook — and nothing else.

This file is the contract whether the builder is a dispatched agent or the main
thread working inline (see `build.executor`). Working inline changes who is typing,
not what is owed: the plan is still the scope, a step that turns out wrong still
stops the stage instead of being improvised around, and `03-impl.md` is still written
before the reviewer is called. The temptation inline is to skip the file because the
work is already visible in the conversation — but the reviewer never sees that
conversation, and reads the file instead.

Rules:

- Work only within the plan's scope. Something out of scope that clearly needs doing
  is written to `03-impl.md` as a note, not produced.
- If a step turns out to be impossible or wrong, stop and report. Do not improvise a
  different approach — that silently discards the approval the plan received.
- Match what is already there: a codebase's conventions and idioms, a manuscript's
  voice and structure, a brand's tone. New work should be indistinguishable in style
  from the surrounding material.
- Carry out the plan's verification and record the real result, whatever the track's
  verification is.
- Every technique the plan's `reason`-tier gate covers — a new dependency, a new
  abstraction, a new file, a new section — is allowed, and costs one written line
  saying what it serves. The line is the price of the technique, not a request for
  permission. No line means the reviewer records a finding.
- The `git.*` settings apply only where the work sits in a git repository. In a plain
  folder there is no branch to make and no commit to skip, and that absence is not a
  finding.

**Build on the run's own branch, where `git.worktree_per_run` is `true`, or `ask` and the
plan approval chose a new worktree or the mode is `auto`** (in a git repository with a remote;
a chosen current folder skips this and builds in place). Right after `stage: "build"` is written and before the
first edit, run `kaizen worktree start` with the run id from the project folder. It
makes `.kaizen/wt/<id>` on the branch `kaizen/<id>`, cut from the remote default branch,
and records `worktree` and `branch` in `state.json`. From then on every edit, test run
and commit of the code happens inside that folder, and never in the project folder,
which other sessions may be using. Everything the run *records* stays in the project's
`.kaizen/runs/<id>/`: `03-impl.md`, `progress.md`, attachments and `state.json` are
written there by absolute path. The docs vault is committed, so its notes are updated in
the worktree with the code. The worktree has its own checkout: run `bun install` or the
project's equivalent there before the baseline. Fix iterations and the reviewer read the
code in the same folder. If `kaizen worktree start` fails, say why and stop; do not fall
back to the project folder unasked. A run whose `state.json` has no `worktree` builds in
place, exactly as before.

**Hand the build to a second agent, when the run gets a worktree.** This applies under every
runner, `lite` included: the second agent is a board terminal, not a subagent. The agent the user is
talking to stays with them. Before `kaizen worktree start`, it writes into `02-approval.md`
every decision made in chat that the plan lacks: the second agent never sees the chat. After
it, it runs `kaizen handoff start <id>`. Exit 0: say the worktree agent is building, and end
the turn; the board types a one-line pointer into this terminal when that agent ends. Exit
3: no board terminal or none answered, so build here in the worktree as above. The second
agent reads the run's files, runs build, review and the fix loop in the worktree, under the
same rules (it is the coordinator if the plan has approved workers), and ends with
`kaizen handoff done` or `kaizen handoff blocked "<reason>"`. It never runs `kaizen done`
or `kaizen worktree land`. It takes no bypass from Orchestration. `runs/<id>/handoff.json`
is written only by these commands and the board. A worktree cut while the project is on a
branch other than the default is cut from that local branch and records `base_branch`,
except with `--default`.

**A side run** (opened while another run is in flight, `SKILL.md` *Follow-ups are runs
too*) starts its worktree with `kaizen worktree start <id> --default`, so its branch comes
off the remote default branch and it never builds in the other run's folder. When the user
picked a second agent: exit 0 from `kaizen handoff start` means say the worktree agent is
building the side run, then go back to the run in flight instead of ending the turn; its
files, worktree and stage are untouched. Exit 3: ask the user whether to build the side run
here, in its own worktree, or leave it at its approved plan; never build it in the other
run's worktree. A side run without a remote to branch from stops and says so.

**Workers, only when the run has them.** When `01-plan.md` has a `## Workers` section and
`02-approval.md` says `workers: approved`, the build agent is the coordinator. Run
`kaizen worker init`: if it refuses, say why in `03-impl.md` and build the whole plan
yourself as usual. Otherwise run `kaizen worker start <wid>` for each worker whose
`after:` workers have succeeded (it asks the board to open the worker's own terminal, in
its own branch and folder; no board running means it says so and nothing starts), and
watch `kaizen worker status`. A worker owns only its paths, commits, and hands back with
`kaizen worker report done`. You never edit a worker's paths yourself. On any worker
that fails, blocks or ends unverified, stop and report it with the worker's id: do not
merge, and do not start the rest. When every worker has succeeded, run
`kaizen worker merge` in place of building the halves: it merges in plan order, and a
conflict undoes the whole merge and stops you with a blocker, so tell the user and wait.
Then the baseline, the gate and `03-impl.md` run on the merged branch as for any build.
A worker's terminal never starts in bypass unless Settings > Orchestration says so; the
setting is frozen in `workers.json` at init, which any local process can edit, so bypass
is visible (tab title and card) rather than guarded. A worker with `after:` branches off
the worker it follows; `merge` refuses a branch that changed paths outside its `owns:`,
and reports any worker folder or branch it could not remove.

**Keep `progress.md` while you work.** Before the first change, write
`runs/<id>/progress.md` with one line per bullet of the plan's Work list, in order:
`- todo: <bullet text>`. Change a line's prefix to `- doing:` when you start that item
and to `- done:` when it is finished, with exactly one `doing` at a time. Rewrite the
prefix only, never the text or the order. The board shows this file live on a building
run, so it is how a person sees where the build is. It is a progress report, not the
record — `03-impl.md` still is — and fix iterations do not touch it.

**Baseline first, in any track with an existing suite of checks.** Before changing
anything, run whatever already proves the existing material correct — the test suite,
the linter, the link checker, the fact-check pass — and record the result in
`03-impl.md`. Run it again after. Two results, before and after, are what turn "my
change works" into "nothing else broke". A check already failing before the change is
not this run's finding; a check that passed before and fails after is, and it stops
the stage.

**Keep the working transcript small.** Everything the builder reads stays in its
context and is re-read on every request that follows, so a full test-suite dump at the
start of the stage is paid for again at every step after it. Pipe long output through
a filter that keeps the decisive lines — the failure count, the failing test names, the
first error — and read the full output only when a check actually fails. The same holds
for reading material: open the manifest's paths at the ranges the plan names, not whole
files, and never re-read a file this stage already changed. `03-impl.md` records the
result, not the transcript.

**Keep the project's docs vault current.** Where `notes/Project/Index.md` exists in the
state directory (see `/kaizen docs`), every note there lists the files it describes in
its `sources`. For each note whose `sources` include a file this run changed, re-read
the note, correct what the change made untrue or left out — never the `## Notes`
section, which is the user's — and set its `updated` to today. Refresh the note's line
in `Index.md` if its `description` changed, and append one line to `Log.md`:
`- YYYY-MM-DD run <id> — <notes touched>`. Name the notes touched in `03-impl.md`. A
change no note covers is not written up here: list it in `03-impl.md` as "no note
covers `<path>`" — the main thread's *Docs gate* in `spec-main.md` documents it before
the run is done. No Index, nothing to do.

**Build from the concept, where the plan builds on one.** When the Framing says `Builds on
concept <name>` or the plan has a `## Concept`, and that concept's `concept.json` says
`"kind": "app"`, the concept's export in
`design/concept/<name>/` is the starting code, not a picture to redraw:

- Copy its theme file and components from `src/` into the product, as files, before
  writing any screen. Where the product already has them from an earlier run, check they
  still equal the concept's and leave them.
- Start each screen the plan maps to a concept screen from that screen's file, then wire
  in real data, real calls and real routes. Keep its layout, components and tokens.
- Build a screen marked `new, not in concept` only from the concept's components and
  tokens, following its `DESIGN.md`.
- Sample data from the concept never ships; it may stay as test fixtures.
- Capture the `## Preview` screenshots of every mapped screen at the concept's widths, with
  data that matches the concept's sample where it can, at the same pixel size as the
  concept's shots, named `<screen id>-<width>.png` and saved together in
  `runs/<id>/attachments/concept/`, so the reviewer can lay them beside `screens/` and run
  `kaizen compare` on the two folders. List in `03-impl.md` how to reach each
  mapped screen in the product: its URL or route, the sign-in or seed data it needs, and
  any steps.
- A change to how a mapped screen looks that the plan did not approve as a deviation is a
  wrong step: stop and report it, as with any step that turns out wrong. Do not "tidy" a
  concept component on the way.

For a native lock, where the concept is an HTML imitation, the theme values and layout are
followed and the screens are redrawn in the native toolkit; say so in `03-impl.md`.

For a feature concept (`"scope": "feature"`), the app's theme file and components are
already the product's: do not copy them over it. Copy only the components the feature
concept added, start the feature's screens and the changed entry points from its `src/`,
and leave every other screen of the app as it is.

**Read the plan's File manifest instead of searching.** The planner already located
every path this run touches. Search the material only for what the manifest does not
cover, and note in `03-impl.md` what was missing from it.

`03-impl.md` must list: what was produced or changed with a one-line reason each,
deviations from the plan and why, verification carried out with its actual result,
anything deliberately left undone, a `## Preview` section with its `### How to test`
steps, and — in a git repository — a `## Commit` section, both described below. A
report without `## Preview` leaves the board's Preview tab empty, in every runner. Write each changed path in backticks, relative
to the repository, and no other path that way: the board commits a run by the changed
files its report names, so a changed path written any other way is left out of the
commit, and a backticked path the run did not change is taken into it. Report failures honestly; a false claim of
success poisons the review stage, which trusts this report.

**A `## Preview` section says how to see the result.** Where the result shows on a screen, also run `kaizen preview <localhost url | screenshot.png>` so the board shows it (a page in Browser, a screenshot in Preview) (never a new browser window). For an app or service: the
commands to start it locally and the URL to open, copied from the material's own README
where one exists. An app with a dev server: leave it running when the build ends
(started in the background, its log in a file), and write its full `http://localhost:<port>`
address here; the board's Browser opens that address on its own, a phone included, and
its Run app button starts the folder's `dev` script when the server has stopped. For anything else — a document, copy, a runbook, a memo — the path
to open, or the result itself when it fits in a screen. The board shows this section on
the run's card, so a person can try the work without reading the rest of the report.
Every run whose result shows on a screen must put at least one screenshot of it here,
on any track and in every runner — this is required, not optional: run the result and capture it.
A UI (a page, a board, a terminal screen, an app window) gets a screenshot of the changed
screen; a document gets one of it rendered; a CLI gets one of the terminal running it, with
the real output also pasted in a code block. Only a result with no screen at all — a
library, an API — may give command output alone. A report with no screenshot is incomplete. Save each under
`runs/<id>/attachments/` (letters, digits, `.`, `-`, `_` only) and embed it as
`![what it shows](attachments/<name>.png)`; the board shows them in the Preview tab. A link
the user should open from the board (a video, a captions file) goes there too, as
`[label](attachments/<name>)`: the board serves nothing else, and shows any other relative link as its path.
A headless browser does it: `playwright screenshot <url> runs/<id>/attachments/<name>.png`,
or `chromium --headless --screenshot=<abs path>.png --window-size=1280,900 <url>` where
playwright has no browser installed. A file (document, diff, output) opens as `file://<path>`.
Where no proof can be produced, say why in one line under `## Preview` — but a missing
browser is never that reason. Before giving up, try each of: `playwright screenshot`,
`bunx playwright screenshot`, `chromium --headless`, `google-chrome --headless`,
and `bunx playwright install chromium` then retry. Start the app if it is not running.
Only a result with no screen, or a capture that failed after every one of these (quote
the error), may skip the screenshot.

**A revise retakes the screenshots.** When the run being revised, or the run a follow-up
names in `Follow-up of:`, already shows screenshots in its `## Preview`, the build that
answers the revise captures the same views again after the change. In a revised run,
overwrite each stale image under the same name (or replace its embed) so the Preview tab
never shows the result from before the revise; in a follow-up run, embed the new ones in
its own `## Preview`. A view the revise removed is dropped, not left showing the old result.

It also says how to test the result, under a `### How to test` subhead: numbered steps a
person follows to check the run did what was asked, each an action and what they should
see — "open Settings → Board, clear the field: it shows `not set`". Derive the steps
from the plan's gate, covering what the request asked for rather than every internal
check. An automated check goes in too, as its command and the result it should give,
but never alone: a test command tells a person the code passes, not that the work does
what they wanted. Use `###` subheads inside the section, never `##`: the board ends the
section at the next `##`.

**A `## Commit` section is the commit message for the work**, where the work sits in a
git repository. The first line is a Conventional Commits subject,
`<type>(<scope>): <what changed>`, with the type one of `feat`, `fix`, `refactor`,
`perf`, `docs`, `test`, `build`, `ci`, `chore`, `style`, `revert`, the scope optional,
and at most 72 characters. It says what this run produced, not what was asked: the
request is often a symptom or a wish, and the log should read as what changed. A body
may follow after a blank line. The board offers this message at commit and push and
refuses one without a type. A fix iteration that changes what the work is rewrites it.

**The gate block closes the stage.** `03-impl.md` ends with one line per gate item
from the plan's Verification section:

```
G-01 PASS: ran `php artisan test --filter=Payroll` — 214 passed, 0 failed
G-02 PASS: cash→transfer switch exercised in the UI; bank rows validated, 422 gone
G-03 FAIL: payslip PDF still prints the old label
```

A `PASS` states what was actually done and what came back — the command and its
output, the page opened and what appeared, the person who read it and what they
understood. `PASS` on its own is not a result, and neither is a restatement of the
gate item; both are read as an admission the check did not happen.

**Work that was never executed cannot pass.** In any track where the deliverable can
be run, opened, or read by someone, doing so is part of building it: the suite run,
the page opened and clicked, the runbook walked start to finish, the copy read aloud.
A gate item whose evidence is an argument that the code should work is a `FAIL`.

Then check the request itself, as the reviewer will: each requirement in the verbatim
request and its *done* and *wrong* lines in `00-request.md` that no `G-nn` covers gets a
line `R PASS: <what was tried and what came back>` or `R FAIL: <what>`. The reviewer
writes its own criteria cold and trusts none of these; they exist so a gap the plan
missed is found here instead of costing a fix round.

The stage does not hand off with a `FAIL` standing. Fix it and re-run the gate, or —
if it cannot be fixed inside the plan's scope — stop and report, exactly as with an
impossible step. A `FAIL` carried into review wastes the reviewer's pass on something
already known to be broken.

## Stage 4 — Fix loop

Governed by `auto_fix`. See the skill's fix-loop section for the exact behavior.

Each iteration writes `05-iterations/NN-fix.md` (what the builder changed) and
`NN-recheck.md` (what the reviewer found afterward). The loop ends when the reviewer
reports nothing at or above the threshold, or `max_iterations` is reached.

A finding the loop could not close is escalated to the user with the reviewer's
description intact — never quietly downgraded to make the run look clean.

**An iteration reads the finding, the work, and the gate.** Not the plan. Fixing a
named defect needs the reviewer's line, the diff so far, and the gate the result must
still pass; it does not need the framing, the alternatives rejected, or the out-of-scope
list, all of which were settled before the finding existed. Read `01-plan.md` only when
a finding turns on what was approved — a scope question, or a fix that would take the
work outside it.

Fix what the finding names and stop. A second defect noticed while fixing the first is
a note in the iteration file, not a second fix: it has not been reviewed, and the
recheck is scoped to what the iteration claims to have changed.


## Task-linked runs

For a task-linked run, acknowledge the supplied launch/input ids, obey frozen proposal confirmation, and publish real work/receipt/boundary/result events using spec.md. A safe boundary promises no active writes and all dispatched receipts acknowledged. Preserve settled deliverable files; report snapshot failures and validation limitations. A boundary lets the board deliver one queued batch to the same agent.
