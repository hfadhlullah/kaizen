---
description: The run workspace: its address, tabs and split panes, the pane keys, the run panel with its document tabs and footer
tags: [project, web-board]
sources: [web/lib/run/workspace.ts, web/lib/run/ws-derive.ts, web/lib/run/ws-store.ts, web/lib/run/ws-draw.ts, web/lib/run/ws-actions.ts, web/lib/run/ws-tabs.ts, web/lib/run/use-run-lifecycle.ts, web/lib/run/layout.ts, web/lib/run/layout-store.ts, web/lib/run/run-view-store.ts, web/lib/run/grip.ts, web/lib/run/doc.ts, web/lib/run/panel-store.ts, web/lib/run/panel-actions.ts, web/lib/run/panel-derive.ts, web/lib/run/use-panel-run.ts, web/components/run, web/components/decision/decision-bar.tsx, web/lib/run/tab-move.ts]
updated: 2026-12-30
---
# Run workspace

Part of [[Web board]].

## In plain words
The page a project folder opens into. Across the top is a row of tabs: agents, terminals, a browser, a preview, notes, an editor. Any tab can be split right or down, and the pieces dragged between tabs. On the right sits the panel of one run, with its plan, review and backlog and the buttons to approve or fix. Leaving the page and coming back keeps everything as it was.

## What it does
- A History row opens inside the tab as a page to read (`RunRead` in `run-history.tsx`, sections from `reading()` in `doc.ts`): What you asked, Plan, What was done, Result, Review.
- A workspace is one folder (a project or one of its worktrees) with a tab bar over it; it holds terminals, the Browser and the like, never runs. A run's or task's old address resolves to its workspace and picks that run in the panel (header of `web/lib/run/workspace.ts`).
- A tab is a screen whose layout is a tree of panes; split right or down divides the focused pane and gutters resize. Panes are placed by rectangle and never moved in the DOM, so a split, drag or redraw reloads nothing.
- The run panel docks on the right and shows one run, chosen in its picker: document tabs, a stage bar, and a footer with the decision buttons.
- An empty workspace opens a shell in its folder; opening a run shows its agent terminals or resumes its recorded conversation.

## Where it lives
- `web/lib/run/workspace.ts` — the lifecycle: reads the address (`?view=ws&dir=&ws=`), decides what a workspace opens (`showRunView`), the Browser on a run's Preview (`autoBrowse`), the preview polling (`pollPreview`), dropping dead kept terminals (`pruneKept`), the router's enter and leave. On a phone the header names the project, then the run or else the branch (`setTitle` with `projName`, 2026-12-24).
- `web/lib/run/ws-derive.ts` (which tabs there are, pure), `ws-store.ts` (the workspace shown, its shells and agents), `ws-draw.ts` (the redraw and the panel's pick), `ws-tabs.ts` (`toOpen`, `notYetReviewing`; re-exports the preview rules).
- `web/lib/run/ws-actions.ts` — what a person does: open or close a tab, start a terminal or agent (`openNew`), split, move and drag items, the Run app button (`previewApp`, see [[Web board/Browser and Preview]]), `browseInWorkspace`, and the pane keys (`paneKey`).
- `web/lib/run/use-run-lifecycle.ts` — what runs only while the run view shows: the 3 s Preview polling, the reaction to a new `/state`, and `prefixKeys`, the Ctrl+Space prefix shared with the Home window.
- `web/lib/run/layout.ts` (pure: `splitAt`, `prune`, `reconcile`, `moveItem`, `rects`, `resize`, `edgeOf`, `nearestPane`) and `layout-store.ts` (Zustand; saved per workspace in localStorage `kz-runtabs`; `requestBrowse`, `refreshPreview`, `resizeAt`, `saveLayout`). Tested in `web/lib/run/layout.test.ts`.
- `web/lib/run/run-view-store.ts` — the snapshot React draws: tab bar, the + and split menus (`menu`), panes, key hint, the project notes list, `kept`, and `flip` (the panel folded; `<body>` carries `rflip`).
- `web/components/run` — `run-tabs.tsx` (tab bar and drag targets), `run-add-menu.tsx` (+ / split menus with the Bypass switch), `run-panes.tsx` (every open item as a `Pane`, with `PaneGutter`s), `pane.tsx` and `pane-header.tsx` (title, move menu, close, edge drop), `run-picker.tsx`, `panel-head.tsx`, `panel-tabs.tsx`, `panel-grip.tsx` (width, clamped by `web/lib/run/grip.ts`), `phase-steps.tsx` (Plan > Build > Review > Done dots), `doc-body.tsx`, `fix-form.tsx`, `run-footer.tsx`, `key-hint.tsx`, `file-viewer.tsx`, `run-history.tsx`, `run-wait.tsx`, `run-empty.tsx`.
- `web/lib/run/panel-store.ts`, `panel-actions.ts`, `panel-derive.ts` (pure; holds `TABS`, the document tabs), `use-panel-run.ts` (`usePanelRun` publishes the footer and the Fix findings form), `web/lib/run/doc.ts` (document rules, `hitNeedle`).
- `web/components/decision/decision-bar.tsx` — the footer strip `RunFooter` draws into `#pfoot` (`web/pages/board/panel.tsx`).

### Tabs, panes and keys
- `+` opens an item in a new tab; the split menus add one to the shown tab; a tab's × closes all its items, a pane's × one. Drag a tab or a split pane's header onto a tab, onto + or onto a pane edge, or use the pane's Move to menu (`moveItem`). A lone pane hides its header.
- Starting an agent from `+` or a split menu goes through the menu's Bypass (Yolo) switch for that launch (`run-add-menu.tsx`).
- A gutter drag calls `onSize` / `onDone` (`pane-gutter.tsx`; `RunPanes` passes `resizeAt` and `saveLayout`, so the Home window can reuse the bar). It listens on the window as well as capturing the pointer, and `body.rdrag` turns off pointer events on frames so an iframe under the pointer cannot swallow the moves.
- Ctrl+Space, then one key within 2 s (capture phase, so xterm never sees it): arrows or hjkl move between panes, 1-9 / n / p between tabs, c / r / d open the new-tab, split-right and split-down menus, x closes the pane, ? opens help. Since 2026-12-22 the keys act on the side the cursor is in: `mine` is false while the cursor is in the Home window (`inHome`), and → past the last pane moves into a docked Home window (`host.open.homeFocus`). Ignored while a dialog or menu is open (`layerOpen`).
- Phone (≤640px): a tab never shrinks and is capped at `min(15rem, 60vw)`, its title truncates, and the bar scrolls sideways (`run-tabs.tsx`).

### Opening a run
- Opening a run shows every board agent terminal it has. With none, `POST /shell {resume:true}` resumes the Claude session recorded in its `state.json`, unless `sessionLive()` sees it running elsewhere (409, and a tab says so). When that session runs in a board shell, `/shell` adopts it: `shellHosts()` in `cli/web.ts` matches the shell's pid up the `/proc` parent chain and returns that shell (Linux).
- Each workspace lists only its own shells: `/shell` takes the workspace's key as `run`. Switching workspaces hides the previous one's panes; the shells keep running. What stays mounted: [[Web board/Kept panes]].

### The run panel
- On a computer `Panel` (`web/pages/board/panel.tsx`) draws through `PanelFrame` (`web/components/shared/panel-frame.tsx`, shared with the task page) as `<aside id="panel">`; its width is `--rpanel-w`. The phone's sheet and the Board's drawer keep older markup, so the panel body mounts again when the route goes between the workspace and the Board or the window crosses 640 px.
- Document tabs (`TABS`: Request, Notes, Explore, Plan, Backlog, Work, Review, Source control, Preview) are React (`doc-body.tsx`): a backlog's `- open|done|rejected:` lines are checkboxes, a link to a finding or backlog item outlines its line, the Fix findings form sits under a review. On a building run the Backlog tab draws the run's progress list above the backlog and the live activity under it ([[Web board/Agent reports and activity]]).
- The footer: Revise, plan answers and the task reply form are state inside the strip, keyed by run, status and what it awaits. `planQuestions()` (`web/lib/decision/plan-questions.ts`) turns the plan's Open questions into the answer form. A done run not yet accepted shows Approve (`POST /accept`, `web/lib/run/run-actions.ts`).
- Fix all / Fix N (`/fix`) and decisions type into the run's live agent terminal when there is one and answer `reused: true`; only with none is a new agent launched (`cli/web.ts`).
- A plain click on a board link to an image inside a workspace opens it in that workspace's Browser tab (`browseInWorkspace`, called from `file-viewer.tsx`); other files open in the popup viewer.

## How it connects
- [[Web board/Workspaces]] — the side menu's list of workspaces and how a card maps to one.
- [[Web board/Terminals]] — the sessions the terminal tabs show, and `POST /shell`.
- [[Web board/Server and routes]] — the routes named here.
- Split from this note:
  - [[Web board/Browser and Preview]] — the Browser and Preview tabs, Run app, `kaizen preview`.
  - [[Web board/Annotator]] — notes pinned on the page in the Browser tab.
  - [[Web board/Editor]] — the Editor pane, language servers, search and file operations.
  - [[Web board/Agent reports and activity]] — `kaizen report`, card signals, live build activity.
  - [[Web board/Kept panes]] — which panes stay mounted, and the cap.

## Watch out
- The panel button (`#rside`, `run-bar.tsx`) always shows. With no run in progress the panel is parked, and the button asks `run.act.past(true)`: the last finished run opens read-only (`pastOpen` in `ws-draw.ts`), or, where the workspace has none, the History tab, which also lists the finished runs of the project's other workspaces (`elsewhere`). It opens only when asked, so an idle workspace keeps its full width.
- Nothing may write `#pfoot.innerHTML`: it is a React root and would be deleted.
- Anything that finds backlog rows by DOM order or text in the panel body must skip `[data-prog]` (the progress list, `doc-body.tsx`).
- The plan-approval answer form reads the Open questions shape pinned in `skills/kaizen/spec-plan.md` (`Q:` line, options with `(recommended)`). Changing that shape or the heading silently drops the board back to a plain Approve that sends no answers.
- The document tab names live twice: `TABS` in `web/lib/run/panel-derive.ts` and `TABS` in `web/lib/notebook/text.ts` (link names for `[[run:x#tab]]`). Change both together.
- A store selector that builds a new array (a filter inside `useRunView`) loops forever; filter after selecting.
- The pane section, its header and the terminal div sit inside a `kz-ui` root whose scoped preflight zeroes padding, margin and borders. Board classes inside a pane need `kz-keep` on their host; a `hidden` attribute does not hide a Tailwind `flex` element, so the pane also takes the `hidden` class.
- With many tabs the bar scrolls and Run app and the split buttons scroll out of sight.
- `tendHandoff` in `cli/web.ts` opens the second agent of a handed-off run and wakes the first; the handoff file is described by `cli/handoff.ts`.

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
