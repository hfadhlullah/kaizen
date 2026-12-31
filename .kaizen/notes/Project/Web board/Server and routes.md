---
description: The board server: what cli/web.ts serves, its main routes by topic, automations and orchestration, and which note holds guards, updates and file routes
tags: [project, web-board]
sources: [cli/web.ts, cli/state.ts, cli/install.ts, cli/settings.ts, cli/automations.ts, cli/logo.ts, cli/hermes.ts, cli/usage.test.ts, web/components/settings/automation-rows.tsx, web/components/settings/orchestration-flow.tsx, web/pages/board/main.ts, web/pages/board/use-boot.ts, web/lib/run/panel-store.ts, web/lib/run/panel-actions.ts, web/lib/run/use-panel-run.ts, web/lib/run/panel-derive.ts, web/checks/structure.test.ts, web/dist/term.css]
updated: 2026-12-31
---
# Server and routes

Part of [[Web board]].

## In plain words
The program behind the board. It hands the pages to your browser, answers their questions about your projects, starts agents and terminals when you ask, and runs a few jobs in the background, such as schedules that start a run by themselves. Who may reach it, how it updates itself and how it serves files each have their own note, linked below.

## What it does
- GET `/shell/request?key=…` accepts a live board Codex terminal key and checks the origin. It uses the resumed ID or matches the account, working folder and launch window to find the first user prompt.
`cli/web.ts` is one `Bun.serve` server (`web()`): pages and bundles from `web/html` and `web/dist`, JSON routes, a server-sent `/events` stream that makes open pages reload their state, and WebSockets for terminals (`/pty`) and language servers (`/lsp`). Every request passes the Host check first; every write passes `strict()` ([[Web board/Server guards and hosts]]). The server keeps no current project: a page names its project with the `x-kz-dir` header or a `dir` parameter, and the handler resolves it per request.

## Where it lives
- `cli/web.ts` — the server: routes such as `/state`, `/run`, `/backlog`, `/decide`, `/fix`, `/commit`, `/pr`, `/events`, `/vault`, `/pty`, `/shell`, and the timers beside them (the 2 s poll, the 1 s task pump, the 60 s automations tick, the 30 min update check).
- `cli/state.ts` — everything kaizen knows about a project's `.kaizen/`, shared with the [[Terminal board]]: runs, cards, findings, backlog, git, launching agents (`launchRun`), `webHosts()`.
- `cli/install.ts` — the CLI entry; `kaizen web` starts the server from here, and `docs lint` is dispatched before the default terminal board starts (it adds no web route).
- `cli/settings.ts` — the settings the server reads per request (`listSettings`), see [[Web board/Settings]].
- `cli/automations.ts` — schedules that start a run; `web/components/settings/automation-rows.tsx` is their Settings page.
- `web/components/settings/orchestration-flow.tsx` — the picture above the generic rows of Settings → Orchestration.
- `cli/logo.ts` — `projectLogo()` (fixed file names only), behind `GET /project-logo`.
- `cli/hermes.ts` — sending a file to a chat: the native WhatsApp bridge first, Hermes on PATH as the fallback.
- `cli/usage.test.ts` — also holds the `/shell` route test (Home terminals).
- `web/pages/board/main.ts` — the board page's entry, bundled into `web/dist/board.js` by `bun run build:web`: it boots the shell, renders the App and starts the engines that are not effects of it. `web/pages/board/use-boot.ts`, a hook of the App, starts the side menu's feeds, Search keys and the add-project sheet (`initRail`) and the first-run onboarding (`initOnboarding`).
- The run panel's client side: `web/lib/run/panel-store.ts` holds its state, `web/lib/run/panel-actions.ts` the asks (`openPanel`, `openAt`, `deep`, `closePanel`, `redrawPanel`, `refetchPanel`, `pickPanelTab`, `stepPanelTab`; each is a store write), and `usePanelRun` (`web/lib/run/use-panel-run.ts`) reads the open card's `/run` reply and publishes what the header, tabs, body and footer show through the pure `web/lib/run/panel-derive.ts`. See [[Web board/Run workspace]].
- `web/checks/structure.test.ts` — the front end's structure rules (which body classes a page may set, no hand-built dialogs, imports only downward).
- `web/dist/term.css` — terminal styles, served as built.

## Routes by topic
- **State.** `/state` sends three project lists: `projects` (the picker, filtered by the Projects folder), `rail` (dirs with a card the picker leaves out) and `known` (every known project; the Notes tab lists these, #86). Projects carry `logo`; `GET /project-logo?dir=` serves it sandboxed, and `ProjectMark` in `web/components/shared/project-mark.tsx` draws it or the folder initial. Cards of runs with a `workers.json` carry `workers`.
- **Projects.** `POST /projects/order {dirs}` (run 2026-11-13-project-dnd-order) is the sidebar rank: at most 500 entries, only known project state dirs (not the global one), and `reorderProjects()` rewrites `~/.kaizen/projects` with them first. `/cd` only checks the folder (and sets up a fresh one). `POST /new-project` shares `makeProject` with Home chat.
- **Runs.** `GET /run/<id>` includes `explore` (`00-explore.md`). `POST /run` accepts an optional boolean `explore` launch override, ignored for resumed runs. `POST /explore/skip` validates the project, run id and `stage: explore`, then submits a skip to the live agent or resumes its conversation; it changes no config or stage itself. `/decide` accepts `awaiting: explore` for a ready brief. See [[Workflow]].
- **Terminals.** `POST /shell` opens a shell or agent; it accepts an optional boolean `yolo` for a new agent (`bypassForLaunch` in `cli/agent-prefs.ts` resolves it ahead of the saved preference and gates it by supported flags; omitted, saved defaults stand) and an optional `prompt` for the agent. `/agents` includes `bypassDefault`. With `home: true` it opens in the Home workspace, see [[Web board/Home workspace]]. `POST /pty/exit` asks an agent to `/exit` and ends it if it will not. See [[Web board/Terminals]].
- **Simple view.** `GET /run-diff?dir&id&path` gives one changed file of a run, line by line, at most 400 lines (`fileDiff` in `cli/state.ts`; only files the run owns). `GET /claude-sessions` lists Claude Code open outside kaizen, for this board's pages only. `POST /chat/undo` puts back the files a chat reply edited. `POST /pr` with `op: "ready"` takes a draft out of draft.
- **Tasks.** `POST /task` create takes `start: false` (save it only) and `pick` (agent, account, lite or full, yolo, explore); `op: "edit"` rewords a task that has not started. `GET /tasks` (`all=1` for all registered states), `GET /task`, `GET /task-artifact`, and `POST /task`. The 1 s task pump in `web()` reconciles stopping and ready tasks, restarts a working task whose agent died, and dispatches queued input of safe tasks, independently of an open page. See [[Web board/Tasks]].
- **Icebox.** `POST /icebox` ops: `promote`, `add`, `edit`, `kind`, `tag`, `board`, `snooze`, `unsnooze`, `boards`, `dismiss`, `restore`. `GET /sources` adds per item `kind`, `sorted`, `asleep`, and a top-level `boards` list. See [[Sources and icebox]].
- **Sending.** `GET`/`POST /whatsapp` is the bridge's status and connect ([[Web board/Settings phone and dictation]]). WhatsApp MP4s over 64 MiB use Hermes' `[[as_document]]` directive, keeping the MP4 bytes and filename; smaller MP4s stay inline videos (`cli/hermes.ts`).
- **Settings pages.** `/settings`, `/agent-prefs`, `/accounts`, `/models`, `/skills…`, `/rea`, `/research-key`, `/google`, `/chatgpt`, `/cleanup`, `/backup`, `/brain`, `/onboarding`: see [[Web board/Settings]] and the notes it links.

## Background jobs
- **Automations.** A schedule that starts a kaizen run in one project, in auto mode, through the same `launchRun` as the Run button. Rules live in `<state>/automations.json`, history in `<state>/automation-runs.json` (`cli/automations.ts`). A 60 s tick in `cli/web.ts` (own busy flag, cleared at shutdown) calls `tickAutomations` for every project state (never the home state), so fires happen only while a board runs. `/automations` (GET; POST ops `create`, `update`, `pause`, `resume`, `delete`, `run` under `strict()`; project from `x-kz-dir`, 404 "Open a project first." without one) feeds Settings → Automations; the create form warns that runs are unattended. The tick and op `run` both pass `pick: () => inCard`, so a fired run starts in a card terminal of this board and its changes reach open pages.
- A fire is skipped, with the reason on its history line, when the rule's agent is turned off (`skipped_unavailable`), after `DAILY_CAP` (24) launches in a day (`skipped_cap`), while the rule's previous run is not finished (`skipped_overlap`), when its precheck command fails (`skipped_precheck`), or when the board was not running within the rule's grace time (`skipped_missed`). A scheduled fire is claimed by an atomic mkdir, so two boards on one machine start one run. A launch that throws is recorded as `launch_failed` (left as `pending` it read as a run still open).
- **Orchestration.** `spawnWorkers` in `cli/web.ts` (on the file watcher and the 2 s poll) is the only place a worker's terminal starts; a worker asks for it in the run's `workers.json` and shows nested under the run's card.
- **Updates and resume at start**: [[Web board/Updates and restart]].

## How it connects
- [[Web board/Server guards and hosts]] — the Host check, `local()` for reads, `strict()` for writes, the names the board answers to, per-request project, `routeError`.
- [[Web board/Updates and restart]] — `/version`, `/upgrade`, `/desktop-update`, `/whats-new`, the automatic update, and agents coming back after a restart.
- [[Web board/File and editor routes]] — `/file`, `/project-tree`, `/project-file`, `/project-find`, `/editor/tell`, `/lsp`.
- [[Web board/Settings]] — the Settings routes; [[Web board/Home, chat and phone]] — `/chat`, `/popup`, `/phone/setup`, `/onboarding`; [[Web board/Home workspace]] — `/shell {home: true}`.
- [[Terminal board]] — the other reader of `cli/state.ts`.

## Watch out
- Guards: a new write route takes `strict()`, never `local()`. The finding behind that rule (2026-12-28-audit-kaizen-code, finding 2: a `text/plain` POST from another localhost port got through `local()`) is fixed and written up in [[Web board/Server guards and hosts]].
- `web/html/board.html` is a small shell served as it is; the notify rule `notifier()` is `web/lib/core/notifier.ts`, bundled into `board.js` and re-exported by `cli/state.ts`, so it must stand alone (no imports, no outer constants).
- Pages and bundles are served from `web/html` and `web/dist`; each page's one stylesheet is `/board.css`, `/notebook.css` or `/popup.css`, and every served file is in `AT_START` in `cli/web.ts`: read at start and served from memory once the copy on disk belongs to another version than the running board. `web/dist` is committed: after editing anything under `web/`, run `bun run build:web`, or a test fails on the stale bundle ([[Release and testing]]).
- A new board fetch that depends on the project must send `x-kz-dir` or pass `dir`, or it reads where the board started ([[Web board/Server guards and hosts]]).
- Anything a page persists while handling a server change event is overwritten by whichever open tab refreshes last, since every tab reloads its state on every event; persist from the handler the user triggered (recorded 2026-10, when the reload lived in `board.html`).
- `runUpgrade` and the other helpers defined in `web()` run outside a request too: use `server`, never the handler's `srv` ([[Web board/Updates and restart]]).

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
