---
description: The Tasks page, the task forms, inbox stamps and when a task retires
tags: [project, web-board]
sources: [web/pages/tasks-page.tsx, web/pages/task-page.tsx, web/components/task, web/lib/task, cli/tasks.ts, cli/task-results.ts, cli/task-service.ts, cli/state.ts, cli/web-tasks.test.ts, cli/tasks.test.ts, cli/task-results.test.ts]
updated: 2026-12-30
---
# Tasks

Part of [[Web board]].

## In plain words
The Tasks page lists what you asked for, the things that need you first. Opening a task shows its plan, its result, the changes and the review on one side and the conversation with the agent on the other. One task keeps its goal, conversation, decisions and saved results through every change, and you approve the plan and the result there.

## Where it lives
- `web/pages/tasks-page.tsx` — the list: filters (`TASK_FILTERS`: Open first and by default, Needs you, In progress, Not started, Completed, All; words typed under Open search finished tasks too), a heading per group, its own search box (the text is the Board's filter text), arrow keys and Enter, and paging through `usePager("tasks")`.
- `web/pages/task-page.tsx` — one task; a phone gets `web/components/task/task-phone.tsx`.
- `web/components/task` — the pieces: `task-row`, `task-tabs`, `task-panel`, `plan-view`, `result-view`, `changes-view`, `review-view`, `saved-results`, `artifact-view`, `result-checks`, `conversation`, `chat-bubble`, `composer` (the message box, with the dictation `MicButton` since 2026-12-24), `agent-chip`, `agent-mark`, `filter-menu`, `reference-files`, `status-badge`, `typing-dots`.
- `web/lib/task` — `use-tasks.ts` and `use-task.ts` (fetch, poll and every action, with `revision` and `operationId` on each `/task` call), `use-task-page.ts`, `use-task-run.ts`, `tasks.ts` (pure rules), `task-tabs.ts`, `task-progress.ts`, `conversation.ts`, `task-results.ts`, `zoom.ts`, `use-saved-text.ts`, `use-live-frame.ts`.
- `cli/tasks.ts` (records, locks, revisions), `cli/task-service.ts` (launches, actions, reconcile), `cli/task-results.ts` (saved results); tests `cli/tasks.test.ts`, `cli/task-results.test.ts`, `cli/web-tasks.test.ts`.

## Badge and the picked project (2026-12-03-tasks-badge-preview-images)
The side menu's Tasks badge counts tasks that need you in every project (`needYouCount`), while the list shows the picked project only (`scope`). With a project picked and others holding such tasks, the list's top line says "N more need you in other projects" with **Show all projects** (`host.pickProject("all")`); the count is `elsewhereNeedYou(tasks, scope)` in `web/lib/task/tasks.ts`. "Needs you" includes interrupted tasks, not work that was never started: that is its own group, `not-started` (`notStarted()` in `cli/tasks.ts`), outside every count.

## Rows from before Tasks, and inbox lines (2026-12-28)
- `taskList()` (`cli/task-service.ts`) lists runs and open inbox lines no task holds. It asks the Board's own rules: `requestIndex()` (`cli/state.ts`, shared with `boardCards`) for titles and for lines that already became a run (`retired`), and `readArchive`. An abandoned run is over whatever its `awaiting` says (`attention.abandoned`: no green tick, `aband` dot).
- A click on such a run opens the run, never `adopt`: adopting reopened finished work. `adopt` leaves a finished run accepted; `reconcile` heals ones left interrupted.
- An inbox line is known by its words and its `added` stamp (`task.inbox`, `inboxRef()`), plus a count for exact twins; never by its place in the file. Older keys (`inbox:<stamp>:<place>`) match the same way. A task not started whose line is gone, closed or became a run is not listed.
- Delete, Archive and Mark done change only that line (`setLine`); a task typed in Tasks has no line and touches none. Start reads the line again, so the run gets its notes.
- `done` / `reopen` ops: finished without a run (`markedDone()`), the row's Mark done button with Undo, and the task page's menu.
- `splitTitle()` shows "(roadmap #4 · after #1)" in grey under the title; `repeatedTitles()` names the run where rows share a title.

## React pages (2026-11-14)

The Tasks list and the task page are React pages. The Board App (`web/pages/board/pages.tsx`) draws each into its container (`#tasksv`, `#taskpagev`) the first time its view opens (`Once` in `web/pages/board/host.tsx`, from the route store's `seen`). Routes: `GET /tasks?all=1`, `GET /task?id=&dir=` (polled every 4 s, `use-task.ts`), `POST /task` with `op, id, dir, operationId, revision`. A redraw is React's, so an open filter or "..." menu is never closed by a refresh. The Tasks page has no header of its own: it carries its own search box and New task button, in `kz-keep` slots. The "..." menu is `ActionMenu`; Delete and Abandon ask through `ConfirmDialog` (both in `web/components/shared`).

## Task page redesign (2026-11-18)

- The right panel is `TaskPanel` (`web/components/task/task-panel.tsx`) in the shared `PanelFrame` (`web/components/shared/panel-frame.tsx`: header, body, foot and an icon strip down the right edge; `PanelStrip`, `PanelProgress`, `PanelPicker`), the layout of the run workspace's panel, built from the kit's tokens not the board's old `#panel` CSS. Header: the task as a picker of the project's tasks (`useServer` tasks), its project, a thin progress bar (`taskProgress` in `web/lib/task/task-progress.ts`: stage word, fixed steps, tone) and the agent row. The strip (Conversation, The request, Files) folds the panel to itself; the foot holds the message box and quiet Archive and Abandon (the ⋯ menu's handlers).

- The page (`web/pages/task-page.tsx`) is a title and four tabs on the left and the conversation on the right; a phone gets `web/components/task/task-phone.tsx` instead (`usePhone()` from `web/lib/core/use-phone.ts` picks). Both draw `useTaskPage` (`web/lib/task/use-task-page.ts`): the selected result, what the server allows (`t.actions?.stop`, `resume`), the ⋯ menu, the one send.
- Title: `taskTitle()` (`web/lib/task/tasks.ts`) is the person's words without `# Request`, `# Inbox` and `<!-- added -->`; the page, the browser tab, the Tasks row and the side menu use it. `cleanRequest()` does the same to the first user message.
- Tabs Plan, Result, Changes, Review (`web/lib/task/task-tabs.ts`): `tabFor` opens the one that needs the person (Plan while a decision waits or the agent plans, else Result) and moves there when that changes; `tabMarks` puts amber (waits on you), a ring (an agent works) or green (accepted) on it. Changes and Review read the latest run through `useTaskRun` (`GET /run/<id>?dir=`: plan, findings, git rows), read-only; fixing and committing stay in the run workspace.
- The decision card (`DecisionBar` sections) sits in the Plan tab: neutral card, amber edge and "Waiting for your approval". "Detailed plan" is the agent's own `details` markdown through `PlanText`; the board's old `section h2` rule (a sticky bar) would catch a heading inside a card, so `plan-text.tsx` resets it.
- Conversation: `conversationItems()` (`web/lib/task/conversation.ts`) turns events into messages, quiet lines (the plan waiting, a stop, an approval) and handoff dividers. The "Plan ready" line shows only while the newest proposal waits. The header holds the agent chip (`agent-chip.tsx`) with Resume or Stop; the panel's icon strip folds the panel to itself (`onFold` in `task-panel.tsx`).
- Agents: `taskView().agents` (`cli/task-service.ts`) is one entry per tool across the task's runs (`state.json` `agent`), `working` or `stopped` for the live run, `done` for the rest. `addEvent` takes an optional `agent`, which `taskEvent` fills from the run for `reply`, `question`, `proposal`, `work` and `result`. A handoff divider appears between two assistant messages from different agents; nothing is written for it.
- Phone: Tasks replaces Runs in the bottom bar (the route id stays `device`); `Runs()` in `phone-home.tsx` groups Needs you, Working, Not started, Done with each row's agent mark. The task screen has no tabs: the decision docks above the message box, "Detailed plan" and the result open in sheets.

## Result images
Result images sit in `.tp-zoom` (`web/components/task/artifact-view.tsx`), wired by `wireZoom()` in `web/lib/task/zoom.ts`: pinch, wheel, drag and double-click, from 1x to 8x.

## Actions and stuck states (2026-11-13)

- `allowedActions()` in `cli/task-service.ts` is the one place that says which buttons a task may use (`accept` with an `acceptWhy`, `stop`, `resume`, `abandon`, `archive`, `delete`, `start`). `taskView()` adds it as `actions` (and `agentAlive` when given the hooks); `web/pages/task-page.tsx` only draws it, and `taskAction` refuses the rest, so page and server cannot disagree. The status line shows "Waiting for permission [Allow] [Deny]" while `agentAsking` (the board's reading of the agent's terminal, see Terminals → Waiting for permission and bypass) and the agent is alive; Allow types the first option (`1`), Deny presses Esc, through `POST /task` op `prompt`; the status line hides "the agent is planning" while it waits, and after a Deny says the agent is waiting for an instruction (type it in the message box). Looks good is not offered while the run is live (still reviewing) or awaiting a decision, with one exception: a run left at `review` with `awaiting` empty, the task holding a result, and its agent quiet for `QUIET_MS` (2 min, `hooks.idle`) or gone, counts as approvable (`leftInReview`), so Looks good comes back and sends the run's `approvals.review` approval through the `approve` hook (run 2026-11-16-ux-walkthrough: a Haiku agent stopped there and the task had no button).
- `reconcile()` runs on every task read and repairs states that have no exit: `normalizePause` clears a pause or error on any status except stopping, interrupted and failed (the old "ready but paused" task); a `stopping` task with no live terminal becomes `interrupted`; one with a live terminal gets the kill sent again. `taskHooks.find` (`cli/web.ts`) finds the terminal of a run with no `launch.pty`; with none, Stop says the agent may still run outside the board.
- Stop is a no-op unless a live run exists (or the agent is alive on a failed/interrupted task). Resume works from stopping. Abandon checks the revision first and does the kill and `abandonRun` inside the locked mutation; a done, abandoned or missing run counts as success and archives the task. Delete only before any run exists.
- A refused result (unreceipted input, unconfirmed proposal, bad output) only adds a `result-refused` event; only a failed copy to disk (507) pauses and fails the task. A result that arrives while stopping or interrupted is saved and the stop stands.
- Stop, Abandon and Archive whose page revision equals the one read just before `reconcile` bumped it use the post-reconcile revision; an older page still fails, and every other action stays strict.
- A ready task whose run is still in review and whose agent is gone offers Resume (relaunches the agent to finish the review). A stopping task can always be abandoned, and the 1-second task pump in `cli/web.ts` runs `reconcile` for stopping tasks so a live terminal is asked to stop again.
- `reconcile` also puts a working or interrupted task back to `ready` when it has a current result, every input applied or failed, and its run reached `done` (or healed): Looks good is offered and no second run starts. A Stop whose confirm write loses the race with the pump re-reads the task and counts as success.
- A `proposal` event, and the plan's approval, mark every `dispatched` input `applied` (`settleDispatched` in `cli/tasks.ts`): the plan was made from them. A `queued` one stays queued. `dispatchInputs` sends a leftover `dispatched` input again with the next batch once the task is `safe`, instead of holding the batch back (2026-12-30: an approved plan never started because the agent sent no receipt).
- `dispatchReady` writes nothing when there is nothing to send; the pump calls it every second.
- A saved message or approval nothing can send for `STUCK_MS` (60 s) makes `reconcile` set the task `interrupted` with that reason, so it shows under Needs you with Resume. `autoRecover` leaves it to the user.
- Two boards on one project (the desktop app and a dev or test board): `launch.board` (`boardMark()`: pid and start time) names the board that started the agent. While that process runs (`boardRuns()`), `elsewhere()` in `cli/task-service.ts` keeps every other board from judging, recovering, dispatching or confirming a stop; a decision given on another board is saved and the owner's pump sends it. A launch from before this has no `board` and is judged as before.
- The list of open agents (`~/.kaizen/resume-after-upgrade.json`) names its board too. A board that starts while that one runs (`beside` in `cli/web.ts`) starts none of them again and never writes the list; its own agents are not brought back after it closes.
- A task marked as ended while its terminal is alive in this board goes back to `working` (`MISJUDGED`).
- Test boards must be spawned with a `cwd` outside this repo: a board opened in the checkout lists the checkout's real tasks, whatever its `HOME`.
- Known residual: a tmux-kept agent missing from the resume list reads as dead after a board restart.

## What it does

The shared Tasks surface is an attention-first list and a stable task page at ?view=task&task=<uuid>&dir=<state>. Goals and
optional files are saved before resolving a named project. The page keeps conversation,
versioned decisions, queued receipts, latest/earlier results and acceptance together;
Technical details opens existing run workspaces. Board keeps its columns.
cli/tasks.ts owns schema-1 records in .kaizen/tasks/<uuid>/task.json, cross-process
mutation locks, revision CAS and operation-id replay. Inbox rows are adopted
on opening by words and stamp. An adopted run waiting on Explore (`awaiting: explore` with `00-explore.md`) becomes a `question` decision carrying the brief (Continue to Plan / Explore further), not `interrupted`. Draft transfer commits
the destination before an alias; original files stay readable. cli/task-service.ts
coordinates launches only after persisting intent, task policy, run identity and
receipts. No busy timeout dispatches work. A structured acknowledgement plus no active
writes enables an ordered batch on the same live terminal; interrupted launches need
explicit recovery. Stop pauses the queue and waits for process termination, without
undoing edits. Finished runs stay finished; later changes create linked internal runs.

Initial production requires confirmation of the current proposal/run/iteration/result
under full/lite and auto, without changing account/tool permissions or global config.
Users see it as the plan; stored data keeps `proposal`. A decision given in one place
settles the others:
- Plan: task page "Approve plan", run panel Approve (`/decide` on `approvals.plan` routes to
  the task's `confirm` op; plan question answers follow as one message; a revise is a
  `message`), or a yes typed to the agent, which sends task event `approved`.
- Question: task page reply, run panel footer (options + Reply, posting `/task` `message`;
  cards carry `task.question` from `/state`), or an answer typed to the agent, which sends
  task event `answered {text}`.
- Result: task page Looks good (on a run awaiting `approvals.review`/`findings`, or left at `review` with nothing awaited and a quiet or gone agent, it sends the
  run's Approve through the `approve` hook; on a done run it records the run's acceptance),
  run panel Approve or Looks good, or `kaizen done --user-approved`. `reconcile` accepts a
  ready task whose run has a user acceptance written after the current result; the pump
  reconciles ready tasks every second for the terminal path.
While the task is `working` and has no result, the result area shows a spinner and the
conversation a typing indicator.
Task acceptance is separate from technical completion and publishing. Current completed
results cannot be accepted with queued work or unresolved decisions.

cli/task-results.ts preserves settled regular outputs atomically with hashes, sizes,
typed artifact ids and checks/limitations. Only project/worktree files pass containment;
symlink escapes/traversal are refused. Text/Markdown is escaped readable text, PDFs,
images and native media have viewers, other formats download. HTML/SVG always download
with sandbox CSP and nosniff. Saved artifacts support byte ranges. Live URLs remain
mutable; no source-tree/database restoration is promised. Copy/disk failures preserve
the previous version. Retention has no automatic expiry and a 2GB publication cap.

- A bare bullet typed into `inbox.md` by hand (`- text`, `* [ ] text`) reads as an open task (`readInbox()`, `cli/state.ts`).

- Each inbox bullet carries a hidden `<!-- added:<ms> -->` stamp (`writeInbox` sets it for new text, keeps it otherwise; stamps are used once per line, so re-adding words an old line holds gets a fresh stamp). `boardCards` retires a task only against runs whose `00-request.md` is not older than that stamp, so an old run with the same words cannot swallow a new task. Unstamped legacy lines match as before.
- A started task also retires when its board launch record (`sessions/<key>.json`, same text) is owned by a run per `ownerOf` — the run's `state.json` `session` matching the launch's id — so a run that reworded the request does not leave the task stuck in planning beside it.
- The Icebox's Add pop-up is gone (2026-11-09-icebox-desktop): its inline capture box (`#ice-cap`, see [[Sources and icebox]]) takes text, pasted pictures, files, dictation and a board; `/icebox` `add` takes `files`, saved to `<state>/attachments/` and linked in the item notes.
## Explore integration (2026-11-08)
The Run form offers Explore first and preserves a user change as a per-run launch override; an untouched default leaves routine-fix routing to intake. See [[Web board/Cards]].
The composer stays mounted through polling; draft text and retry operation ids survive
navigation.
