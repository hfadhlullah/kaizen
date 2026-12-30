---
description: Board cards and columns: order, compact done cards, the action button, card notes, search and the add sheet
tags: [project, web-board]
sources: [web/pages/board-page.tsx, web/components/board, web/lib/board, web/lib/core/board.ts, web/lib/core/board.test.ts, web/lib/server, web/lib/search, web/components/search, web/lib/project/add-project.ts, web/components/project/add-project-dialog.tsx, web/lib/notes, web/components/notes, web/lib/run/grip.ts, cli/add-project.ts, cli/add-project.test.ts, cli/usage.test.ts, cli/board.test.ts]
updated: 2026-12-30
---
# Cards

Part of [[Web board]].

## In plain words
The cards on the board: how they sort, what each shows, the one button that says what a run needs from you, and the notes you can write on a card. It also covers Search, which jumps to anything, and the sheet that adds a project or a workspace.

## What it does
- The Board has two modes, switched in the header (`BoardModeSwitch`; `kz-board-mode` in localStorage, default Workspaces). **Runs** is five columns of cards. **Workspaces** is four columns (`WS_COLS`: Todo, In progress, In review, Done) of one card per workspace.
- `refreshBoard()` (`web/lib/board/snapshot.ts`) is the one place the Board's content is worked out: the server's cards filtered by project (the Showing ticks), archive, status chip and search text, handed to the page as a snapshot (`BoardSnap` in `board-store.ts`). It runs on a new `/state` and when a filter changes, and sets the tab title to `(n) kaizen` while n things need you.
- The page (`web/pages/board-page.tsx`) only draws the snapshot. Its own state lives in `useBoard` (tab, sort order, pick mode, unfolded columns and children, the open form or popup), so a redraw never closes a card menu or empties a typed form.
- The pure rules are `web/lib/core/board.ts`: which cards a column lists and in what order, `actionOf`, chips and marks, `menuItems`.

## Where it lives
- `web/pages/board-page.tsx` — the Board, drawn into `#board`; `web/pages/board/pages.tsx` shows a skeleton until the first `/state`.
- `web/components/board` — `board-column`, `board-card`, `card-footer`, `card-kids`, `card-form`, `run-form`, `task-form`, `ws-card`, `board-mode-switch`, `filter-box`, `status-strip`, `clear-menu`, `severity-menu`, `board-popups`.
- `web/lib/board/snapshot.ts` — `refreshBoard()`, `startBoard()`; `ws-board.ts` — the Workspaces rules (`columnOf`, `groupWs`, `cardLine`; `ws-board.test.ts`); `board-store.ts` — `useBoard` and what it keeps per browser or tab; `on-state.ts` — what a new `/state` does (notifications, the slide and flash, following a task to its run); `board-actions.ts` — every request a card makes; `popups.ts` — `formPopup`, `runPopup`, `newTask`, the entry points other modules call; `board-open.ts` — opening a card or a backlog item.
- `web/lib/core/board.ts` — the card rules, tested in `web/lib/core/board.test.ts`; `cli/board.test.ts` tests `menuItems()` for every kind and phase.
- `web/lib/server` — the one poller and store every page reads: `poller.ts` (`load`, `refreshEvery`, `readTasks`, `readSources`, `readShells`, the `/events` stream), `server-store.ts`, `attention.ts` (the counts), `poll-rules.ts` (the gaps), `types.ts`.
- `web/lib/search`, `web/components/search/search-palette.tsx` — Search.
- `web/lib/project/add-project.ts`, `web/components/project/add-project-dialog.tsx`, `cli/add-project.ts` — the add sheet and its server-side checks.
- `web/lib/notes`, `web/components/notes` — a card's Notes tab.
- `web/lib/run/grip.ts`, `web/components/run/panel-grip.tsx` — the run panel's drag-to-resize edge.

## Cards and columns
- **Order.** `columnCards()` puts waiting runs first, then Newest or Oldest: runs by `moved`, tasks by `added` (the inbox stamp), inbox position as the tiebreak. A column shows `FOLD` (6) cards, then a "more" line. The filter matches title, request text and run id.
- **The one ask.** A waiting run's button reads what opening it does (`actionOf()`): "Review exploration", "Review plan", "See findings", "Review work", "Approve" for a healed run, and "Sent to agent" once answered from this page. The card menu's Open item uses the same words. A resumable stalled run gets Resume (`resumeRun` in `web/lib/run/run-actions.ts`).
- **Done cards are one line** (`compact` in `board-card.tsx`: column 4, not the archive), with no footer.
- **Child cards.** A card whose `parent` (`parentOf` in `cli/state.ts`) names a run on the board that is not archived and not done is drawn only inside that run's card (`kidsOf`, `isNested`): a folded "N children · M done" toggle (`card-kids.tsx`). Once the parent is done, archived or gone, children are back in their own columns.
- **Workspaces mode.** `columnOf()` places a workspace: In review if an open run is `wait` or `review`, else In progress if any run is open, else Done if its newest finished run is done (archived ones count), else Todo. Tasks never move a column; a task whose agent asks only lights the dot. Neither search nor the project filter hides a workspace in In review. A card matching no listed workspace goes to the project's main checkout. `cardLine()` gives "waiting on you · plan approval" style words. A card (`ws-card.tsx`) opens the workspace in place through `host.open.ws`; a modified click keeps the link.
- **Slide and flash.** `on-state.ts` gives a card that changed column the same `view-transition-name` on its old and new element and redraws inside `vt()`, so it slides; a card that starts needing you is in `flash` for one render. The first load is not news.
- **Forms** (Edit, Reject, Delete, Move, Run, New task) are state: inline in the column (`useBoard.form`, kept in sessionStorage `kz-form`) or in a dialog when asked from a panel, the Tasks page or the header (`useBoard.popup`, drawn by `BoardPopups` in the portal). Drafts use `kz-d:` sessionStorage keys (`useDraft` in `web/lib/shared/use-draft.ts`).
- **Explore.** The Run form offers Explore first, initialised from the project's `/agents` answer and sent only when the person touched it. Explore is a stage before Plan; an exploring run has Skip Explore (`POST /explore/skip`: the run must be at `explore`; the server tells the live agent, which records the transition itself, so no server write races it).
- **The filter box** (`FilterBox`, id `bq`): its text is kept per tab (`kz-d:bq`). `/` focuses it on the Board and Tasks (`web/pages/board/keys.ts`).

## Reads and counts
- `load()` reads `/state` for the page's project; `refreshEvery()` reads `/state?all=1` for the side menu, Terminal page and tab title, at most once per `BADGE_GAP` (2 s), with overlapping calls coalesced and an unchanged body skipped. Tasks follow at `TASKS_GAP` (2 s), `/sources` at `SOURCES_GAP` (30 s).
- `waitingCount()` (`attention.ts`) is the tab title's number: the tasks that need you where the task list is known, else runs waiting plus live agents asking.
- A `/events` message `changed` reloads quietly; a `hello` with a new boot id reloads the page, but waits while Home's chat shows.
- The run panel's width is dragged from its left edge (`PanelGrip`, `#rgrip`), kept in localStorage `kz-rpanel-w` and clamped from 260px to 60% of the window (`gripWidth`).

## Card notes
The Notes tab (`components/notes/notes-chat.tsx` over `lib/notes`): the notes file read as messages (`[YYYY-MM-DD HH:MM] text`), and a box that adds one; a done, abandoned or archived run shows no box. A plain line written as `Label: … Label: …` renders one paragraph per label (`pretty()` in `web/lib/notes/notes.ts`, built on `brief()`). The box formats as you type (`rich.ts`): a contenteditable editor over a hidden textarea that stays the field's value for drafts, dictation and send; typing `**b**`, a backticked word, `- `, `1. ` or `# ` re-renders it.

## Search
`#gsearch` in the side menu and Ctrl/Cmd+K anywhere (Cmd+J too on a Mac; Ctrl+Shift+Space even inside a terminal; plain Ctrl+K is left to a terminal) open one palette.
- Rows (`buildRows()`, `search-rows.ts`): workspaces from the side menu's own `railGroups` and `railFolders`, so names match it, and tasks. Work from before Tasks (`legacy`) opens its run or card, never its task page, which would adopt it. Pages and actions show only when a word of their name is begun (3 letters or more). Tabs, chats, terminals and files are not listed.
- Nothing typed shows no results but options (`SCOPES`: Needs you, Workspaces, Tasks, with counts). Typed: 5 of each group and "Show all N", the group with the best match first, New task last (`shownRows`, `search.ts`). A workspace is matched by its project's name; a path is never matched, since every one holds `.kaizen`.
- Closing gives the focus back: `focusKeeper()` (`focus-back.ts`) notes the field, and a rich box's caret, before the palette takes it; the palette calls it on close.
- Size (Settings, Appearance): `kz-search-size` in localStorage, small, medium or large.

## Add sheet
The Projects `+` opens a chooser (`openAdd()`; `Start` is `folder`, `clone`, `create` or `ws`), then one form with a way back. Every call is a JSON POST the server validates again, all behind `strict()` in `cli/web.ts`:
- `POST /add-project {path}` — an existing folder; makes its `.kaizen`, registers it, `already` true when it was known.
- `POST /new-project {name,to,git,check}`.
- `POST /clone {url,to,check}` — `gitUrl()` takes only `https://`, `ssh://` or `user@host:path`, no credentials, no `..`; `cloneInto()` runs `git clone -- url to` as argv with `GIT_ALLOW_PROTOCOL=https:ssh`, no prompts, a 5 minute limit and a 2 GB cap, and removes a folder it made when the clone fails. A target that exists and is not empty is a 409.
- `GET /branches?dir=` — `branchesOf()`: local and origin branches, `def` = origin's HEAD, else main, master, the current one.
- `POST /worktree {dir,branch,base?}` — a new workspace (`addWorktree()`, see [[Web board/Workspaces]]).
- `destDir()` refuses the root, home itself, anything inside `~/.kaizen` or a `.git`/`.kaizen` folder, `..`, a symlink, names Windows cannot hold, a place below an existing project, and a place outside home unless it is under the Projects folder setting.
- The new workspace's branch is the typed exact name, else a slug of the name, else `workspace-<4 random>` (`workspaceBranch()`).

## How it connects
- [[Web board/Tasks]] — a task card's own page; New task's form.
- [[Web board/Run workspace]] — what opening a run card shows.
- [[Web board/Workspaces]] — the workspace a Workspaces-mode card opens.
- [[Web board/Phone layout]] — the status chips' phone button.
- [[Web board/Git and landing]] — the card's git mark.
- [[Web board/Server and routes]] — `/state`, `/events` and who may call the add routes.

## Watch out
- A card field that needs git goes in `cardsGit` (the `/state` route), not `boardCards()` (`.kaizen/memory.md`).
- A run's `moved` (the running-versus-stalled signal) is the newer of `state.json` and `progress.md` (`cli/state.ts`), so a builder ticking its Work list stays running.
- Fresh rail data redraws Workspaces mode, but a `/state` that carried the cards draws them itself: `startBoard()` skips a snapshot that came with one, or the board would redraw twice per tick.
- A task's card goes when its run starts. `follow()` in `on-state.ts` moves an open panel to that run: the newest of the project's five most recent runs whose request holds the task's text; no such run closes the panel.
- The add routes sit before the generic POST block in `cli/web.ts` and read paths from the raw body: that block would normalise a `..` away before `destDir()` sees it.

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
