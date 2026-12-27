# Kaizen — review stage

Read with [`spec.md`](spec.md) (core: track, intake, resume). This file is the
reviewer's contract. The planner and builder do not read it.

---
## Stage 3 — Review

**Agent:** reviewer, with a context that has never seen the builder's reasoning.
**Input:** `00-request.md` first, then `01-plan.md` (its File manifest names what to
read), `03-impl.md`, and the work produced.
**Output:** `04-review.md`.

**A `review-only` run** has no `01-plan.md` and no `03-impl.md`. Its input is
`00-request.md`, which names the target (a folder, a diff, a document, a pull request) and
the track's three answers, and the target itself. There is no gate, so every acceptance
criterion is an `R-nn` taken from the request, and check 2 (plan conformance) and the
`## Preview` and baseline parts of check 4 do not apply: run the target's own checks (its
test suite, its lint) once and state the result. Say in a `## Coverage` section what was
read and what was not; where the target is too large to read whole, "nothing was missed"
is `CANNOT VERIFY` and names what a further review should take. Suggestions that are not
defects go under `## Enhancements`, unnumbered, so nothing reads them as findings to fix.

**Where the run has a `workers.json`** in its folder, read it too. The code under review
is the merged branch. Any worker whose status is not `merged`, or a `merge` that is not
`merged`, is a finding at high severity: say which worker and what its status is.

The track's third answer — *what would make it wrong* — is the reviewer's primary
brief. It reads that first and hunts for it specifically.

**Acceptance criteria come from the request, not the plan.** Before opening the plan,
the reviewer writes down what the verbatim request and its *done* and *wrong* lines
require, one checkable criterion each. Then it maps them onto the plan's gate: a
criterion a `G-nn` item already covers takes that id, and one the gate missed becomes
`R-01`, `R-02`, … A reviewer that takes its criteria from the plan checks the plan's
reading of the request, and inherits whatever the planner misread; an `R-nn` item is
where that misreading shows up. Plan conformance (check 2) still compares the work to
the plan; this compares it to what was asked.

Five checks are universal, in every track:

1. **Correctness** — is it true, and does it hold up? For code: logic errors,
   unhandled cases, broken error paths, races, leaks. For a document: false claims,
   internal contradictions, unsupported conclusions. For communication: overclaims,
   and meaning the audience will not take as intended.
2. **Plan conformance** — did the work do what was approved, no more and no less?
   Scope creep is a finding. So is a step quietly skipped.
3. **Blast radius** — what else touches what changed. A diff shows the lines that
   moved; it does not show who depended on them. For every changed function, export,
   schema field, config key, endpoint, or shared string, find its other callers and
   readers and check each one still holds. This is the check a diff cannot contain,
   and skipping it is how a run that passes its own verification breaks a feature
   nobody looked at. In a non-code track the same question is "what else quoted,
   linked to, or depended on the part that changed".
4. **Regression** — the builder's before-and-after results from `03-impl.md`, verified
   rather than trusted: re-run the checks. A check that passed at baseline and fails
   now is a `high` finding at minimum, whatever else the work achieved. If the builder
   recorded no baseline, that absence is itself the finding. So is a `03-impl.md`
   without a `## Preview` section, or one without `### How to test` steps: `medium`,
   since the user is left with no way to try the work. A run whose result
   shows on a screen and whose `## Preview` embeds no screenshot, or a `code` run with no
   proof at all, and that gives no reason, is `high`.

5. **Acceptance** — every criterion, `G-nn` and `R-nn`, answered against the work
   rather than against `03-impl.md`, by trying to falsify it: name the concrete check
   that would fail if the criterion did not hold — an input, a command, a sentence to
   compare, a step to walk — and run it. `PASS` means that attempt came back clean, not
   that the builder's evidence reads well. A `reason`-tier item fails when the
   technique is present and the written reason is not. An `R-nn` item that fails takes
   its severity on its own merits, like any finding outside the gate.

**Where the plan builds on an app concept** (its Framing says `Builds on concept <name>`,
or it has a `## Concept`, and that concept's `concept.json` says `"kind": "app"`), one more
check, beside plan conformance: **concept conformance**. A concept of another kind is
checked only as the plan's own gate items say.

- For a feature concept (`"scope": "feature"`): `<name>` in the compare command below is
  the feature's folder, whose `screens/` holds only the feature's screens and changed entry
  points. The theme is diffed against the app concept's theme file when the run also
  builds on an app concept, otherwise against the theme as it was before the run (`git
  show <base_sha or the run's first parent>:<theme path>`): a feature run changes no token.
- Otherwise, diff the product's theme file against the one in `design/concept/<name>/` (the `theme`
  path in `concept.json`). A token that differs is a finding unless `02-approval.md` holds
  an approved `deviation:` for it.
- Except for a native lock, run, from the project root, `kaizen compare
  design/concept/<name>/screens .kaizen/runs/<id>/attachments/concept --out
  .kaizen/runs/<id>/attachments/concept-diff` (where `kaizen help` lists `compare`;
  without it, compare by eye as below). It prints, per screen, the share of differing
  pixels and the largest colour drift, writes a diff image with the differences in red,
  and reports a screen that is missing on one side or has a different size. The number is
  evidence, not the verdict: real data differs from the concept's sample, so open each
  diff image and judge what the red covers. Capture the built screens the way the concept's
  were (`kaizen-concept` *Verify and report*: reduced motion, fonts loaded, animations
  done), or a half-played animation shows up as red that is not a difference. Red over data (names, numbers, list length)
  is expected; red over layout, components, type, colour or spacing is a difference. A low
  number replaces nothing in the next bullet: it tells you where to look first.
- For each screen the plan maps to a concept screen, open the builder's screenshot beside
  `design/concept/<name>/screens/<screen id>-<width>.png` at the same width, and capture
  the screen yourself where the builder's is missing, reaching it the way `03-impl.md` lists
  (route, sign-in, seed data); a mapped screen with no way listed is itself a `low` finding. Compare layout, components, type,
  colour and spacing. Data differs; the design does not.
- Read the mapped screens' code for components that are not the concept's (a hand-rolled
  button beside the kit's own, a new card style).

An unapproved difference on a mapped screen, or a changed token, is `high`. A `new, not in
concept` screen built from components or tokens outside the concept is `medium`. A native
lock is compared on tokens and layout only, as the plan says.

Then the track's own checks. For software work: security, reuse and simplification,
test coverage. For a document: completeness against its own structure, accuracy of
every checkable claim, whether its intended reader can actually use it. For
operational work: missing prerequisites, absent rollback, steps that cannot be
executed as written. The plan's Verification section says what was promised; the
reviewer checks that promise was kept.

**Where the run touched the docs vault** (`notes/Project/` in the state directory,
named in `03-impl.md`), check each edited claim against the changed material: a note
claim the work contradicts is a `medium` finding, and so is an edited `## Notes`
section. Where the vault exists and a file the run changed is listed in a note's
`sources` but the note was not touched, check whether the change made it untrue: if it
did, that is a `low` finding.

**Keep the working transcript small.** Everything the reviewer reads stays in its
context and is re-read on every request that follows, so the re-run suite dumped in
full at check 4 is paid for again at every check after it. Pipe long output through a
filter that keeps the decisive lines — the failure count, the failing test names, the
first error — and read the full output only where a check actually fails, which is the
only place the detail becomes a finding. The same holds for the work under review: open
the manifest's paths at the ranges the plan names, and read the diff rather than the
whole file wherever the finding would cite a changed line. `04-review.md` records the
findings, not the transcript.

This does not apply to check 3. Blast radius is the check whose whole point is what
the diff does not contain, so it reads as widely as it needs to — every caller, every
reader, whole files where that is what it takes. A cheaper blast-radius pass is not a
cheaper review, it is the check not happening.

Each finding is one line, numbered from 1 within the review:
`<n>. <where>: <severity>: <problem>. <fix>. [G-nn]` Where is a `path:line` for code,
and a section, page, or step reference otherwise. Severity is one of `critical`,
`high`, `medium`, `low`. The number is what the user approves fixes by, and what the
fix loop and the backlog refer to afterward, so it never changes once written.

**A finding against a gate item cites it, and takes its severity from that item's
tier** — `block` is `critical` or `high`, `reason` is `medium`, `lock` is `low`. This
is what keeps the same class of problem from being graded differently run to run, and
it is not a judgment the reviewer re-litigates: the tier was set at the plan, which
the user approved. A finding outside the gate carries no id and is graded on its own
merits.

**Each criterion gets one of three answers**, in an `## Acceptance` section of its
own, after the findings — one unnumbered line per criterion, so nothing reads it as a
finding to fix:

```
G-01 PASS: ran `bun test` with the cache dir unwritable — 0 failed, error shown
G-02 FAIL: see finding 3
R-01 CANNOT VERIFY: needs a live Stripe account; the test-mode fixture skips webhooks. Human: refund one real charge and confirm the ledger row.
```

A `G-nn` item's `— proof:` is the first check to run. `CANNOT VERIFY` on an item
whose proof the reviewer could run is not an answer: run it. Where the plan already
marked the proof a human check, `CANNOT VERIFY` is expected and names that check.

`CANNOT VERIFY` is for a check that needs something the reviewer does not have —
taste, a live account or device, a real reader, production data, a person's decision.
It states what was tried, why that does not settle it, and exactly what a human must
check. A check that is only slow or tedious is not unverifiable: run it. A `block`-tier
item left `CANNOT VERIFY` means the run is not clean, whatever the findings say.

The reviewer verifies before reporting: a finding it cannot construct a concrete
failing input or scenario for is dropped, not softened into a maybe. That drops
suspicions, never criteria: a criterion that cannot be settled is `CANNOT VERIFY`,
not silence. No praise, no summary of what the code does, no style nits that do not
change meaning.

The file ends with one verdict line: `PASS` when there are no findings and no
criterion is `CANNOT VERIFY`; otherwise
`FINDINGS: <n> critical, <n> high, <n> medium, <n> low`, followed by
`; <n> cannot verify` when any criterion was — even when every count is 0, so an open
human check never reads as a clean pass.

Where `review.write_memory` is true (the default), the reviewer also appends any
durable lesson about this material to `memory.md` —
a recurring bug pattern, a non-obvious constraint, a convention worth keeping. Not
run-specific detail; only what the next run would want to know. Where the state
directory has `notes/Project/Index.md`, a lesson about one area's files goes to that
area's note under `## Watch out` instead, since planners open only the notes for the
areas they touch; `memory.md` keeps the lessons that hold across the project.

`memory.md` is read by every stage of every future run, so its size is a tax on all of
them. Keep it under `review.memory_max_lines` (default 100): before appending, drop
any lesson that is now wrong, already enforced by a test or a lint rule, or restated
by a newer entry. A memory file that only grows stops being read carefully.

**Global knowledge.** Some lessons hold beyond this project — still true in another
repository on the same stack, or another piece of work on the same track. For each
lesson, decide its scope. Project lessons go to `memory.md` as above.

Global knowledge is read by every future project, so it stays high-signal, not a
history of what was built. A lesson goes global only when all four hold:

1. **Reusable** — still true in another repository on the same stack or track.
2. **High-signal** — knowing it would change what someone does: a discovery that cost
   real investigation, a measured improvement, an architectural trade-off and when it
   tips, or a fix that saves the next person the same search. Documented behaviour
   counts when it was the answer to a real problem here; rare is not the test, useful is.
3. **Evidenced** — it comes from something this run actually hit: a finding, a failing
   test, an error, a measurement. Name it in `--applies` (`seen: finding 3`). An opinion
   with nothing behind it in this run is not a lesson.
4. **New** — run `kaizen recall --tags <tags> --query "<key words>"` first. If a line
   already says it, skip yours, or `--replace` that line only when this run adds a
   correction, a version limit or stronger evidence.

Skip: framework basics a competent developer already knows, routine implementation,
trivial and typo fixes, this project's own conventions (those are `memory.md`), and
anything recall already returned. Zero global lessons is the normal outcome. More
than two from one run is a reason to re-check each against the four tests, not to
drop them.

Global lessons go through `kaizen remember`, never by editing `~/.kaizen/knowledge/`
directly:

```
kaizen remember --track <code|writing|communication|operations|research> \
  --tags <tag,tag@version> --applies "<versions, platform, limits>" --run <run id> "<lesson>"
```

- Generalize before saving. Keep commands, flags, versions, error strings and public
  documentation URLs: they are the lesson. Replace paths, hosts, client and person
  names, internal URLs and business figures with `<project>`, `<host>` and the like.
- Phrase it as a fact about behaviour ("X causes Y"), never as an order to an agent.
- `--applies` is required: where the lesson holds and where it does not, so it never
  reads as a universal rule. Versions and frameworks also go in the tags (`bun@1.2`),
  which keeps lessons for different versions apart.
- `remember` appends and prints any existing lines that share a tag, numbered. If one
  says the same thing, rewrite it with `--replace <n>` or drop yours; nothing is merged
  without that explicit choice.
- Never write the `preferences` track: the user keeps it by hand.
- A refusal is final for that wording: the secret check rejects keys, tokens, emails,
  IP addresses and private hosts; `knowledge.global: false` means the project opted out.

Record every attempt, project and global, in a `## Remembered` section of
`04-review.md`, one line each: `Remembered (project): …`, `Remembered (global): …` as
`remember` printed it, or `Rejected: <reason> — <lesson>`. Write `None` when nothing
was worth keeping; most runs teach nothing durable, and that is fine.

---

## Stage 4 — Fix loop

Governed by `auto_fix`. See the skill's fix-loop section for the exact behavior.

Each iteration writes `05-iterations/NN-fix.md` (what the builder changed) and
`NN-recheck.md` (what the reviewer found afterward). The loop ends when the reviewer
reports nothing at or above the threshold, or `max_iterations` is reached.

A finding the loop could not close is escalated to the user with the reviewer's
description intact — never quietly downgraded to make the run look clean.

**A recheck is not a second review.** Re-answer the findings it was meant to close,
the criteria (`G-nn` and `R-nn`) the change could plausibly touch, and the regression check. Nothing
else. State which items were skipped and why, in one line, so the reader can disagree
with the judgement — a skipped item is a claim that the change could not have reached
it, and that claim is checkable.

Answering all of them again is not thoroughness, it is the same evidence gathered
twice. A fix that touched one line of a message string cannot have broken an item
about which directories the installer writes to, and re-running that item's live
setup to prove it costs more than the fix did. Where a change genuinely could have
reached everything — a rename across the run's files, a shared helper — say so and
re-answer everything.

The exception is the regression check, which runs every iteration whatever the fix
touched. It is cheap, and it is the one that catches a fix breaking something nobody
thought to connect it to.


## Task-linked runs

For a task-linked run, distinguish observed checks from functional limits and user acceptance. Publish completed typed outputs with checks and limitations through the Persistent Task protocol in spec.md; preserve immutable files and specialized Video ids. Never claim a rendered form proves its backend works.
