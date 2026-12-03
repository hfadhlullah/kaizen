---
description: The Tasks page, the task forms, inbox stamps and when a task retires
tags: [project, web-board]
sources: [web/pages/tasks-page.tsx, web/pages/task-page.tsx, web/components, web/lib, cli/tasks.ts, cli/task-results.ts, cli/task-service.ts, cli/state.ts, cli/web-tasks.test.ts, cli/tasks.test.ts, cli/task-results.test.ts]
updated: 2026-12-03
---
# Tasks

Part of [[Web board]].

## Badge and the picked project (2026-12-03-tasks-badge-preview-images)
The side menu's Tasks badge counts tasks that need you in every project (`needYouCount`), while the list shows the picked project only (`scope`). With a project picked and others holding such tasks, the list's top line says "N more need you in other projects" with **Show all projects** (`host.pickProject("all")`); the count is `elsewhereNeedYou(tasks, scope)` in `web/lib/task/tasks.ts`. "Needs you" includes drafts ready to start and interrupted tasks.

## React pages (2026-11-14)

The Tasks list and the task page are React pages: `web/pages/tasks-page.tsx` and `task-page.tsx`, built from `web/components` and `web/ui`, with data and actions in `web/lib` (`hooks/use-tasks.ts`, `hooks/use-task.ts`, `store.ts`, `api.ts`, pure rules in `tasks.ts` and `task-results.ts`). The Board App (`web/pages/board/pages.tsx`) draws each into its container (`#tasksv`, `#taskpagev`) the first time its view opens (`Once`, from `lib/shell`'s `seen`, set by `go()` in `views.ts`). The old `tasks.ts`, `task-page.ts` and `task-results.ts` are gone. The same routes and payloads as before: `GET /tasks?all=1`, `GET /task?id=&dir=` (polled every 4 s and when the project changes), `POST /task` with `op, id, dir, operationId, revision`. A redraw is React's, so an open filter or "..." menu is never closed by a refresh and a click lands first time. The Tasks page docks the board's `#bq`, `#hx` and `#newtop` with `useDock` and puts them back on leaving; `#bq`/`#newtop` sit in `.kz-keep` slots so the reset leaves them alone. The "..." menu is `ActionMenu`; Delete and Abandon ask through `ConfirmDialog`. Details below that name `.tp-*` classes or `dock()` describe the same behaviour in its old files.

## Task page redesign (2026-11-18)

- The right panel is `TaskPanel` (`web/components/task/task-panel.tsx`) in the shared `PanelFrame` (`web/components/shared/panel-frame.tsx`: header, body, foot and an icon strip down the right edge; `PanelStrip`, `PanelProgress`, `PanelPicker`), the layout of the run workspace's panel, built from the kit's tokens not the board's old `#panel` CSS, with the run panel's measured metrics (width `--rpanel-w` 340px, a 44px strip, paddings 6/12/8 header, 8/12/12 body, 8/12 foot, the canvas colour, no border). Header: the task as a picker of the project's tasks (`useServer` tasks), its project, a thin progress bar (`taskProgress` in `web/lib/task/task-progress.ts`: stage word, fixed steps, tone) and the agent row. The strip (Conversation, The request, Files) folds the panel to itself; the foot holds the message box and quiet Archive and Abandon (the ⋯ menu's handlers). The run workspace's panel is not changed and could adopt the frame.

- The page (`web/pages/task-page.tsx`) is a title and four tabs on the left and the conversation on the right; a phone gets `web/components/task/task-phone.tsx` instead (`usePhone()` from `web/lib/core/use-phone.ts` picks). Both draw `useTaskPage` (`web/lib/task/use-task-page.ts`): the selected result, what the server allows (`t.actions?.stop`, `resume`), the ⋯ menu, the one send.
- Title: `taskTitle()` (`web/lib/task/tasks.ts`) is the person's words without `# Request`, `# Inbox` and `<!-- added -->`; the page, the browser tab, the Tasks row and the side menu use it. `cleanRequest()` does the same to the first user message.
- Tabs Plan, Result, Changes, Review (`web/lib/task/task-tabs.ts`): `tabFor` opens the one that needs the person (Plan while a decision waits or the agent plans, else Result) and moves there when that changes; `tabMarks` puts amber (waits on you), a ring (an agent works) or green (accepted) on it. Changes and Review read the latest run through `useTaskRun` (`GET /run/<id>?dir=`: plan, findings, git rows), read-only; fixing and committing stay in the run workspace.
- The decision card (`DecisionBar` sections) sits in the Plan tab: neutral card, amber edge and "Waiting for your approval". "Detailed plan" is the agent's own `details` markdown through `PlanText`; the board's old `section h2` rule (a sticky bar) would catch a heading inside a card, so `plan-text.tsx` resets it.
- Conversation: `conversationItems()` (`web/lib/task/conversation.ts`) turns events into messages, quiet lines (the plan waiting, a stop, an approval) and handoff dividers. The "Plan ready" line shows only while the newest proposal waits. The header holds the agent chip (`agent-chip.tsx`) with Resume or Stop; collapsing leaves a rail (`ConversationRail`, a div: the old CSS pins any `aside`).
- Agents: `taskView().agents` (`cli/task-service.ts`) is one entry per tool across the task's runs (`state.json` `agent`), `working` or `stopped` for the live run, `done` for the rest. `addEvent` takes an optional `agent`, which `taskEvent` fills from the run for `reply`, `question`, `proposal`, `work` and `result`. A handoff divider appears between two assistant messages from different agents; nothing is written for it.
- Phone: Tasks replaces Runs in the bottom bar (the route id stays `device`); `Runs()` in `phone-home.tsx` groups Needs you, Working, Not started, Done with each row's agent mark. The task screen has no tabs: the decision docks above the message box, "Detailed plan" and the result open in sheets.

## Task page layout (2026-11-11)

Result first: a file strip with thumbnails (`.tp-rail`) beside one large stage, the conversation in a docked right column (`#tp-drawer`, inside `.tp-layout`; on a phone it replaces the result while open, opened by the header chat button; it opens itself only while a decision waits; it starts below the header so Start planning and Accept stay reachable), and one message bar at the bottom. Accept ("Looks good") and the ⋯ details menu (checks, agent, runs, task id) live in the header. Result images sit in `.tp-zoom`, wired by `web/lib/task/zoom.ts`: pinch, ctrl/plain wheel, drag, double-click, and −/100%/+ buttons. It is a `div`, not an `aside`: the board's global `aside` rules hide it.

## Actions and stuck states (2026-11-13)

- `allowedActions()` in `cli/task-service.ts` is the one place that says which buttons a task may use (`accept` with an `acceptWhy`, `stop`, `resume`, `abandon`, `archive`, `delete`, `start`). `taskView()` adds it as `actions` (and `agentAlive` when given the hooks); `web/pages/task-page.tsx` only draws it, and `taskAction` refuses the rest, so page and server cannot disagree. The status line shows "Waiting for permission [Allow] [Deny]" while `agentAsking` (the board's reading of the agent's terminal, see Terminals → Waiting for permission and bypass) and the agent is alive; Allow types the first option (`1`), Deny presses Esc, through `POST /task` op `prompt`; the status line hides "the agent is planning" while it waits, and after a Deny says the agent is waiting for an instruction (type it in the message box). Looks good is not offered while the run is live (still reviewing) or awaiting a decision, with one exception: a run left at `review` with `awaiting` empty, the task holding a result, and its agent quiet for `QUIET_MS` (2 min, `hooks.idle`) or gone, counts as approvable (`leftInReview`), so Looks good comes back and sends the run's `approvals.review` approval through the `approve` hook (run 2026-11-16-ux-walkthrough: a Haiku agent stopped there and the task had no button).
- `reconcile()` runs on every task read and repairs states that have no exit: `normalizePause` clears a pause or error on any status except stopping, interrupted and failed (the old "ready but paused" task); a `stopping` task with no live terminal becomes `interrupted`; one with a live terminal gets the kill sent again. `taskHooks.find` (`cli/web.ts`) finds the terminal of a run with no `launch.pty`; with none, Stop says the agent may still run outside the board.
- Stop is a no-op unless a live run exists (or the agent is alive on a failed/interrupted task). Resume works from stopping. Abandon checks the revision first and does the kill and `abandonRun` inside the locked mutation; a done, abandoned or missing run counts as success and archives the task. Delete only before any run exists.
- A refused result (unreceipted input, unconfirmed proposal, bad output) only adds a `result-refused` event; only a failed copy to disk (507) pauses and fails the task. A result that arrives while stopping or interrupted is saved and the stop stands.
- Stop, Abandon and Archive whose page revision equals the one read just before `reconcile` bumped it use the post-reconcile revision; an older page still fails, and every other action stays strict.
- A ready task whose run is still in review and whose agent is gone offers Resume (relaunches the agent to finish the review). A stopping task can always be abandoned, and the 1-second task pump in `cli/web.ts` runs `reconcile` for stopping tasks so a live terminal is asked to stop again.
- `reconcile` also puts a working or interrupted task back to `ready` when it has a current result, every input applied or failed, and its run reached `done` (or healed): Looks good is offered and no second run starts. A Stop whose confirm write loses the race with the pump re-reads the task and counts as success.
- Known residual: a tmux-kept agent missing from the resume list reads as dead after a board restart.

## In plain words

One task keeps its goal, conversation, decisions and saved results through changes.

## What it does

- Orca Tasks layout (run 2026-10-30-ideas-icebox-orca-tasks, values read from Orca 1.4.244 `TaskPage`): Tasks and Icebox share `.tk-bar` (tinted toolbar) joined to `.tk-list` (bordered list), CSS in `board.html`; since 2026-11-09-icebox-desktop the Icebox's `.tk-bar.ice-bar` is a plain row (no tint or border) and its `.ice-list` is a box of its own. On Tasks, `dock()` in `tasks.ts` moves `#bq`, `#hx` and `#newtop` into the toolbar, leaving a comment node as each one's place; `undock()` on `kz-view` puts them back in the shared header, so Board keeps them. Only `#tk-list` and `#tk-chips` redraw. Open/Running/Done are `.tk-chip`s. Empty states: `.tk-empty`, Icebox's `.ice-zero`.
The shared Tasks surface is now an attention-first list (All, Needs you, In progress,
Completed) and a stable task page at ?view=task&task=<uuid>&dir=<state>. Goals and
optional files are saved before resolving a named project. The page keeps conversation,
versioned decisions, queued receipts, latest/earlier results and acceptance together;
Technical details opens existing run workspaces. Board keeps its columns.
cli/tasks.ts owns schema-1 records in .kaizen/tasks/<uuid>/task.json, cross-process
mutation locks, revision CAS and operation-id replay. Legacy inbox/run rows are adopted
on opening using stamp/index or run id, never title matching. An adopted run waiting on Explore (`awaiting: explore` with `00-explore.md`) becomes a `question` decision carrying the brief (Continue to Plan / Explore further), not `interrupted`. Draft transfer commits
the destination before an alias; original files stay readable. cli/task-service.ts
coordinates launches only after persisting intent, task policy, run identity and
receipts. No busy timeout dispatches work. A structured acknowledgement plus no active
writes enables an ordered batch on the same live terminal; interrupted launches need
explicit recovery. Stop pauses the queue and waits for process termination, without
undoing edits. Finished runs stay finished; later changes create linked internal runs.

Initial production requires confirmation of the current proposal/run/iteration/result
under full/lite and auto, without changing account/tool permissions or global config.
Users see it as the plan; stored data keeps `proposal`. Every decision can be given in
three places, and each one settles the other two:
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
- The Icebox's Add pop-up is gone (2026-11-09-icebox-desktop): its inline capture box (`#ice-cap`, see [[Sources and icebox]]) takes text, pasted pictures, files, dictation and a board; `/icebox` `add` takes `files`, saved to `<state>/attachments/` and linked in the item notes. Done cards (column 4, not the archive) are `compact`: one line, no footer. Empty Planning/Building/Review show a dashed hint (`li.hint`).
## Explore integration (2026-11-08)
The Run form offers Explore first and preserves a user change as a per-run launch override; an untouched default leaves routine-fix routing to intake. See [[Web board/Cards]].
The composer stays mounted through polling; draft text and retry operation ids survive
navigation. Phone Tasks is enabled and Runs links to it. The task projection supplies
shared attention reasons/counts and keeps git housekeeping separate. Home chat remains
its own configured Codex conversation and is not used as a task fallback.
