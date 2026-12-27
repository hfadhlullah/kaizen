---
description: How work is done in this repo, and the traps that have bitten before
tags: [project, conventions]
sources: [.kaizen/memory.md, design.md, .github, .gitattributes, .gitignore, .prettierrc, AGENTS.md, CLAUDE.md, CONTRIBUTING.md, LICENSE, README.md, docs/README.md]
updated: 2026-12-28
---
# Conventions and gotchas

## In plain words
The house rules that apply everywhere in this project and are not obvious from any one file: how several agents share one folder safely, what never to run, and the traps that have bitten before. The rules for the board's screens have their own two pages, listed under Topics.

## What it does
The rules that are not visible in any one file. Cross-area lessons are in `.kaizen/memory.md`, kept by kaizen's reviewer; lessons about one area sit in that area's note under *Watch out*. This hub keeps the ones that apply everywhere; the front-end rules are in the topics.

## Topics
- [[Conventions and gotchas/React layers]] — Where front-end code goes: the layers, feature folders, import rules, the kit's rules and what the structure test fails on
- [[Conventions and gotchas/Component map]] — Which ready-made piece to use for a button, menu, form, card or settings row

## Where it lives
- `.kaizen/memory.md` — cross-area lessons (not committed: `.gitignore` keeps only `.kaizen/notes/Project/`); area lessons are in the area notes.
- `design.md` — the visual system for every surface. Monochrome is the default palette, blue the alternative (`data-color=blue`, `kz-color`); green, amber and red stay for state.
- `CLAUDE.md`, `AGENTS.md` — the agent instructions: the docs pointer, *Kaizen skills first* (offer the matching skill, start it on a yes), the project structure table, *Sending a file* (`kaizen send --localsend` or `--whatsapp`). `CLAUDE.md` alone has *Showing a change* (`kaizen preview`).
- `README.md`, `CONTRIBUTING.md`, `LICENSE`, `docs/README.md` (one line per doc) — root docs.
- `.gitignore` — `.kaizen/*` except the docs vault, the bot's key file and data, `docs/mockups/`, and local leftovers (`/.claude/`, `/.codex/`, `/output/`, `/videos/`).
- `.gitattributes` — LF everywhere (tests and the board split files on blank lines), and `merge=union` for the vault's `Log.md` so two runs that each add a line both keep theirs.
- `.prettierrc` — `printWidth` 120.
- `.github/` — the issue form (`ISSUE_TEMPLATE/bug.yml`, `config.yml`), `PULL_REQUEST_TEMPLATE.md`, and the two workflows described in [[Release and testing]].

## Shared tree
- More than one session works in this checkout at once. Never `git stash` or `git checkout` a path to get a baseline, and never append cleanup commands to a build; take baselines from a `git worktree` (`.kaizen/memory.md`).
- A run builds in its own worktree (`.kaizen/wt/<id>`, branch `kaizen/<id>`), so the stash and checkout ban matters for runs without one. Never `git worktree remove` one that holds unlanded work. See [[Workflow]].
- Two runs in one tree can land in one commit; check `git log --stat -1` before believing nothing is committed (`.kaizen/memory.md`).

## Code style
- Comments explain why, at the top of a file and above non-obvious functions; `ponytail:` comments mark deliberate shortcuts with their ceiling (e.g. `cli/notes.ts`).
- Tests are plain `bun:test` files beside the code (`cli/*.test.ts`, `web/**/*.test.ts`) and in `bot/test/`; not every module has its own (`cli/dashboard.ts` and `cli/web.ts` have no file named after them).
- Optional tools (git) are shelled out to with a catch: `Bun.spawnSync` throws when the binary is missing (`.kaizen/memory.md`).
- A `Bun.spawn`/`spawnSync` of a console program passes `windowsHide: true`: a board started from the Windows shortcut has no console, so each child otherwise flashes a new console window (#16).
- Check a colour pair's contrast by calculation, not by the claim in `design.md` (`.kaizen/memory.md`).

## How it connects
- Every area note's *Watch out* cites its own lessons: [[CLI]], [[Web board]], [[Notebook]], [[Terminal board]], [[Sources and icebox]].
- [[Release and testing]] — how the structure test and the bundle freshness test run.

## Notes
<!-- yours: /kaizen docs never rewrites this section -->

- **A legacy mark inside React** (the `.si` state dot): Tailwind's reset also zeroes borders on `::before` and `::after`, which erased the check of a done dot; give such an element `kz-keep`.
- **Nothing in `web/` draws by hand (roadmap 2, phase 8b):** `web/checks/structure.test.ts` fails on `innerHTML`, `insertAdjacentHTML`, a hand-built dialog or any `document.createElement` (canvas, link, script and style aside) in every `web/` folder except `video/`, apart from the named files of `EXEMPT` (xterm's own bundle `term/term.ts`, the note editor `lib/notes/rich.ts`, the annotator page script, two CodeMirror widget files, `pages/tasks-page.tsx` and Video's fallback toast), each with a reason and a pinned count of uses; a stale line or a new use fails. `d.createElement`, `DOMParser` and `createContextualFragment` count too. A new `web/board/` file also needs a reason in `BOARD`.

**The side menu list is React (roadmap 2, phase 2).** `web/lib/rail` holds the rules (`rules.ts`: `railGroups`, `stateOf`, `currentWs`, the drag's `landingSlot` and `rankedOrder`; `agents.ts`: agent status and rows, pure and imported by old board modules into the notebook bundle), the zustand store (`rail-store.ts`; the filter, folds, pins and open agent lists keep their old localStorage keys `kz-rail-filter2`, `kz-rail-folded`, `kz-ws-pins`, `kz-wsopen`), the requests and menu items (`rail-actions.ts`) and the drag hook (`use-rank-drag.ts`). `web/components/rail` draws it. Old code only feeds it: `workspace.ts` keeps `last` (cards, projects, agents) and calls `feed()` into the rail API a page registered with `connectRail()` (the board in `host.ts`, the Notebook after `kitFor()` loads the kit); never import `@lib/rail` (zustand) from a module the notebook bundle carries, import `@lib/rail/rules.ts` or `agents.ts` directly (`lib/rail/rail-boot.ts`, `ws-tabs.ts` and `badge.ts` are in `BRIDGE_DIRECT`). The rows keep the board's legacy classes (`.pgrp`, `.proj`, `.wsc`, `.row.ws`, `.wag`, `.chip`, `.rtask`...) in the `@layer legacy` CSS of the three pages, because the Home window's row (`home-ws.ts`) and the collapsed and phone menus share them; the host is `#plist` itself, not a `kz-ui` container, so Tailwind's reset does not touch them. The drag line CSS is `.rlist>.pgrp` (the list wraps its groups in `.rlist`). `#pfilter-host` (all three pages' side menu, kept equal by a test) and `#res-host` (board footer) are React roots mounted over static elements; Video's host stays empty and its list unlisted.

**Run workspace panes (roadmap 2, phase 3).** Never move a pane element to change the layout: `RunPanes` keeps one flat list of keyed `Pane`s and gives each its rectangle (`lib/run/layout.ts` `rects()`), because moving a node reloads a frame and, for a terminal, would remount it. Everything that reads where panes are (the Ctrl+Space arrows) uses `rects()`/`boxesOf()`, not `getBoundingClientRect()`. Layout state is `lib/run/layout-store.ts`; `run-view.ts` must not keep a tree, build pane or frame elements, or touch `kz-runtabs` (a structure test checks it). A pointer drag listens on the `window` as well as capturing the pointer. Legacy CSS classes inside a `kz-ui` root need `kz-keep` or Tailwind (see Run workspace, Watch out).

**The Home window and the phone pages are React (roadmap 2, phase 4).** State and rules in `web/lib/home/home-window.ts` and `web/lib/phone/phone-home.ts` (tested, no DOM); drawing in `web/components/home/home-window.tsx` and `web/components/phone/phone-home.tsx`. The window's terminal is the run workspace's `TerminalPane` (one way to mount xterm). `lib/home/home-events.ts` is only the page-load rule for the phone's Home (`host.open.homeStart` and the Home half of `host.open.term` are answered by `pages/board/host-bridge.ts`); `board/phone.ts` is gone and `isPhone()` lives in `lib/core/utils.ts`. A floating window is a `<section aria-label>`, not a `role="dialog"` (the structure test bans hand-built dialogs; a non-modal window is not a Radix Dialog). A gesture that must stop the browser's own scroll (the run sheet's drag-down) stays on touch events with `{ passive: false }`: a pointer stream is cancelled once the browser starts that scroll. Test touch with CDP `Input.dispatchTouchEvent` (real touch events, `Emulation.setTouchEmulationEnabled`); a real phone is still a human check. The footer's usage chips and the status strip with the phone's status button moved in roadmap 2 phase 8a (below).

**Preview, Terminal page, footer, context pane and panel documents are React (roadmap 2, phase 8a).** Rules and state in `web/lib/run/preview.ts`, `lib/terminal`, `lib/footer`, `lib/board/strip.ts`, `lib/context`, `lib/run/doc.ts` (all with tests), drawing in `components/panes` (Terminal, Browser and Preview panes: `components/run` was over 25 files), `components/terminal`, `components/footer`, `components/board/status-strip.tsx`, `components/context`, `components/run/doc-body.tsx`. Traps met: (1) a concise effect arrow that returns a value (`useEffect(() => el?.scrollIntoView())`) makes React call that value as the cleanup ("c is not a function"): use braces. (2) A hover popover that closes returns the focus to its trigger (Radix `onCloseAutoFocus`), and an `onFocus` that opens it opens it again: open on `:focus-visible` only and cancel the return focus. (3) Drag handles listen on the window, not only through pointer capture (CDP and some browsers do not retarget moves to the captured element). (4) `Array(NaN)` in a track count: a grid with no tiles needs at least one track. (5) `term.js` puts the phone's key bar after the terminal element, outside `.term`: the host must be `kz-keep` or the kit's preflight strips its styling (`TerminalPane` wraps it in `kz-keep contents`). (6) `git add` of `bot/web/app.js` with every bundle rebuild: its first line holds the source hash. The Project context pane's open button is hidden by `board.html` at every width. Left for later: the in-card terminal's own chrome in `web/term/term.ts` (find box, paste, reconnect strip, font size and the phone key bar are plain DOM inside the xterm bundle: a separate lazily loaded bundle with no React, and the soft-keyboard focus rules there need a real phone to verify).
- **Structure test, final fix round (R87/R88):** the poll and page-class rules (`polls`, `setsPageClass` in `web/checks/structure.test.ts`) also catch a templated `fetch(`/shells?x=${y}`)`, `documentElement.classList` and `body.className`, with a self-test, and apply to the imperative-by-design files in `lib/` and `pages/` too. `BY_DESIGN` lists 15 files; `lib/icebox/use-card-drag.ts` joined it. A read of one project's shells (`/shells?dir=`) is not the poller's.

**Never try a change with a second board on the real `~/.kaizen` while kaizen is running.** It reads the same resume list and starts second copies of the live agent conversations (2026-12-22). Give it a home of its own: `D=$(mktemp -d); mkdir $D/.kaizen; cp ~/.kaizen/config.yml $D/.kaizen/; env -u SSH_ASKPASS GIT_CONFIG_GLOBAL=~/.gitconfig GH_CONFIG_DIR=~/.config/gh HOME=$D bun run dev --port 7431` (without the git settings, git there has no login and asks in windows).
