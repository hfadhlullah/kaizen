---
description: The final-approval gate and how task-linked runs end
tags: [project, workflow]
sources: [skills/kaizen/spec-main.md, skills/kaizen/spec.md]
updated: 2026-12-28
---
# Final approval and tasks

Part of [[Workflow]].

## In plain words
The last stop of a run, where a person accepts the work before it counts as done, and how runs started from a persistent task finish.

## Watch out
- Review-only runs (`/kaizen review`): `spec-main.md` *Review-only runs* and the review-only paragraph of `spec-review.md` are their contract since 2026-12-28. Findings always stop at `awaiting: findings`; fixes the user picks run as `05-iterations/NN-fix.md`, which stands in for `03-impl.md` at the Preview gate, Docs gate and final approval.
- *Follow-ups are runs too* is written once, in `spec.md` Stage 0 (with the side-run rule); `SKILL.md` and `spec-main.md` point at it. `cli/worktree.test.ts` G-07 checks the side-run wording there.
- Final-approval gate (`gateOf` in `cli/state.ts`): with `approvals.review` on, a run id from 2026-10-29 on (`GATE_FROM`) whose `03-impl.md`/fix reports name existing files in backticks under a heading with "chang" or "files" (`changedPaths`; whole report when none) is accepted only by a line `accepted: <ISO> by user via board|chat` or `accepted: <ISO> auto (auto_accept)` in `02-approval.md` (`acceptance`, `recordAcceptance`). The board's `/decide` approve-as-is at review and `POST /accept` write it; the main thread writes the chat line. Without it a done run is "done, not approved" and `commitPush` refuses. `auto_accept` (top-level, default false) lets `auto` runs write the auto line. The rule text is in `spec-main.md` *Final approval*. `reviewGateOn` ignores comments, CRLF and quotes; `boardCards` caches the gate per run by the mtimes of the files it reads. The `approvals.review` setting row shows in every mode. Agents can still write `stage: done`, but `readRuns` reports a gate-`needs` done run as `review` / `approvals.review` (via the cached `accepted()`), and `healRuns` (called from `/state` and the terminal board, never from `readRuns`) rewrites its state.json that way (atomic, skipped if the file changed; checks `"stage": "done"` cheaply before parsing) and sets `healed: true`, which `readRuns` and the card carry (`finishRun` clears it). A healed card's panel (`web/lib/run/use-panel-run.ts`) shows only Approve, which posts `/accept` (acceptance line + `finishRun`, no agent launch; `/accept` refuses a genuine review), and no findings/Fix form; Commit & push stays for the finished run. Genuine reviews keep `/decide`. `finishRun` / `kaizen done <id> [--user-approved]` is the sanctioned finish: refused while the gate says `needs`, the flag records the `via chat` line first. The card's `accept: needs` now only appears if the file still says done, so the board's Approve for a healed run is the normal review Approve (`/decide`, which records the line and resumes the agent to run `kaizen done`). Runs before `GATE_FROM` (e.g. all of Zen-Landing) stay done.

## Persistent Tasks (2026-11-08)

Task-linked runs freeze task_id and task_policy in state before spawn; initial plan confirmation overrides saved auto defaults under both full and lite. The sanctioned state/done writers reject production before the current proposal confirmation. Source spec.md documents portable task ack/question/proposal/work/receipt/boundary/result events. The launch prompt supplies the current CLI and source protocol for older installed skill copies. Task feedback explicitly authorizes a linked follow-up after done/abandoned (the task-specific exception to the general follow-up question); never reopen finished runs. Task Looks good remains separate from run completion, git housekeeping and publication. Since 2026-11-16 the protocol tells the agent how a task-linked run ends after its result: `kaizen done <run>` with `approvals.review` off, `awaiting=approvals.review` with it on, never `review` with `awaiting` empty (the board offers Looks good there only after two quiet minutes).
