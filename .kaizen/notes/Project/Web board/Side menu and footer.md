---
description: The side menu's items and fold, the collapsed project dock, which page an address opens, and the footer bar
tags: [project, web-board]
sources: [web/components/shell, web/components/rail/rail-dock.tsx, web/components/rail/rail-filter.tsx, web/lib/router, web/pages/board/header.tsx, web/components/footer, web/lib/footer, cli/usage.ts]
updated: 2026-12-30
---
# Side menu and footer

Part of [[Web board]]. Split from [[Web board/Layout and look]] on 2026-12-28.

## In plain words
The menu down the left side of the board: Search, Chat, Icebox, Tasks, then your projects, with Settings and the light/dark button at the bottom. It folds to a strip of icons where each project becomes one square button. The thin bar along the bottom shows how much of your Claude and Codex plan is used, how many terminals are open and whether your phone is connected.

## What it does
- **One menu for two pages.** `Rail` (`web/components/shell/rail.tsx`) is drawn by the board's App and by the Notebook page. Top to bottom: the wordmark and the fold button (`#fold`), Search (`#gsearch`), Chat (the Home view; it reads Home on a phone), Icebox with its source marks (`#rail-srcs`) and count of new requests (`#ice-n`), Tasks with a count of tasks that need you, a Setup row while onboarding is unfinished (`#rsetup`), the Projects heading row, the Projects list (`#plist`, see [[Web board/Workspaces]]), the dock, then Settings (a dot while an update waits), Report an issue (`/issue`), Keyboard shortcuts (`#kbd`) and the theme toggle (`#themet`). Three more items (Chat, Tasks, Terminal, class `ponly`) show only on a phone: [[Web board/Phone layout]].
- **The Projects heading row** (`.psec`): the heading is a search input (`RailSearch`), then the Board toggle (`a.pbd`), the filter (`RailFilter`) and `+` (`#padd`, Add project or workspace). Video has no menu entry; it stays at `/video`.
- **Counts** come from the server store: `needYouCount(tasks)`, `iceNewCount(sources)` (new and not asleep) and the hidden Terminal tiles (`web/lib/server/attention.ts`, `useHiddenTerminals`).
- **Fold.** `toggleRail()` flips `data-rail` between `min` and `full` and keeps the choice in `kz-rail`. With no choice the width decides (`WIDE`, 1100px and under folds); a phone always gets icons (`folded()` in `web/lib/shell/stored-look.ts`). Folded, `.rail` is 60px instead of 280px and labels are visually hidden.
- **The dock** (`RailDock`, `web/components/rail/rail-dock.tsx`, `.pdock`, shown by CSS only while folded): one 36px square per project with its logo or initial, Home's with a house icon. The project the address names (`currentWs`) gets `aria-current`, a filled tile and a 20px bar at the menu's edge; hover shows an 8px bar. A badge rolls up the expanded list's rows (`dockItems()` in `web/lib/rail/rules.ts`): an amber count of what waits on you ("9+" past nine), else a red dot when something is stalled, else a pulsing dot while something runs. The tooltip on the right is the name and a status line ("2 waiting on you · 1 running · 3 workspaces", or "Nothing running"). A click opens the project's main workspace in place (`openWs`); a modified click keeps the link. A `+` tile ends the list. The dock follows the Projects filter and pins but ignores a project's fold. It is hidden at 640px and under.
- **Which page shows** is the router's (`web/lib/router`). `resolveView()` maps a `?view=` name to a view (`icebox` is `sources`, `ws` is `run`, `ideas` is `tasks`, unknown is Home). `bodyClasses()` gives the `<body>` classes the stylesheet shows one page area by (`paged`, `ice`, `setv`, `termv`, `homev`, `phomev`, `taskv`, `taskpagev`, `runv`); `useRouteClasses()` applies them. `litItem()` says which menu item is lit and `viewTitle()` the header's title. `startRouter()` takes clicks on `.rail a[data-view]` and Back/Forward; `menuGo()` opens a page with a history entry.
- **Board is a toggle.** A second press on the Board icon goes back to where the first came from (`boardBack` in `route-store.ts`), or to Home when it was not opened from the menu.
- **The header** (`web/pages/board/header.tsx`) is one row for every view: the title (`setTitle(title, project)` lets a workspace show "project / branch or run"), the project and Showing pickers, the status button, the filter box, the Workspaces | Runs switch, the Terminal page's layout modes, New task, and Home's Pop out and New chat. CSS keyed on the body classes shows the ones each view uses.
- **The footer** (`.foot`, drawn by `FootBar` in `web/components/footer/foot-bar.tsx`): usage chips with a refresh button, the resource monitor button, the live terminal count (a link to the Terminal page, only when above zero) the switch to another computer's kaizen (`KaizenSwitch`, `kaizen-switch.tsx`, hidden while Tailscale is off) and the phone chip. The switch lists only computers that answer with a kaizen board (`GET /boards`, read when it opens); a pick goes there in the same tab, or in the default browser from the desktop app, whose window stays on its own board. `startFooter()` (`web/lib/footer/footer-store.ts`) reads `/usage` and `/phone` once, then usage every 5 minutes and the phone every 15 s; a pressed refresh spins for at least 700 ms.

- **Simple or Full.** `ViewSwitch` sits at the foot of the menu; folded, it is one icon. See [[Web board/Simple view]].

## Where it lives
- `web/components/shell/rail.tsx` — the menu; `sprite.tsx` the SVG symbols (`i-*`, `r-*`, `t-*`); `wordmark.tsx` the logo.
- `web/components/rail/rail-dock.tsx` — the folded menu's project squares.
- `web/components/rail/rail-filter.tsx` — the Projects filter popover: every project (search when there are many), All projects, collapse or expand all, and the kinds of card; each tick applies at once.
- `web/lib/router/route-rules.ts` — the pure rules (`resolveView`, `bodyClasses`, `litItem`, `viewTitle`, `pageSeen`, `runOf`, `deepOf`), tested in `router.test.ts`.
- `web/lib/router/route-store.ts` — `useRoute` (view, lit item, title, project, the pages seen), `navigate()`, `menuGo()`, `startRouter()`, the engine hooks (`prepare`, `leave`, `enter`).
- `web/lib/router/use-route-classes.ts` — the body classes, plus `phone-menu-open`.
- `web/pages/board/header.tsx` — the header row.
- `web/components/footer/foot-bar.tsx`, `web/lib/footer/footer-store.ts`, `footer-rules.ts` (`phoneStatus()`, `terminalsTitle()`, tested in `footer.test.ts`).
- `cli/usage.ts` — the server side of the footer: `codexUsage` reads the last `rate_limits` of the newest Codex session logs (the 300 newest files at most; 300 minutes is the 5-hour window, 10080 the week); `claudeUsage` asks Claude's OAuth usage endpoint with the stored login, server-side only, and scrubs the token from any error; `phonePeers` reads `tailscale status --json` into phones (your own when you have one), the other computers and this one; `kaizenBoards` keeps those whose address answers with the page title `kaizen`.

## How it connects
- [[Web board/Workspaces]] — the Projects list inside the menu, its rows, folds, drag order and search.
- [[Web board/Layout and look]] — tokens, theme and the `data-rail` attribute.
- [[Web board/Phone layout]] — the same menu as a bottom tab bar.
- [[Web board/Server and routes]] — `GET /usage` (a 60 s cache in `cli/web.ts`; `?refresh=1` only from the board's own pages and at most every 5 s) `GET /phone`, and `GET /boards` (asked at most once a minute).
- [[Web board/Cards]] — Search and the Add sheet the menu opens.
- [[Web board/Video]] — its menu is static HTML in `video.html`, not `Rail`.

## Watch out
- Video's menu is a hand-kept copy. `cli/notes.test.ts` checks that every `/?…` link in `video.html`'s `<nav class="rail">` also exists in `rail.tsx`, and that shared CSS blocks match `board.css`. `web/video/video.ts` calls `initRail()` (`web/lib/rail/rail-boot.ts`) for the menu's start-up; folded, Video shows icons only, no dock.
- A phone has no Board or Icebox page and a computer has no Chat or Runs page: `resolveView()` sends those to Home, so a link to one is not an error.
- `navigate()` sets the store inside `flushSync` because a view transition reads the new title and lit item as the callback returns; it stays synchronous for callers that open a panel right after.
- A usage error keeps the last good reading for that agent instead of blanking the chip (`/usage` in `cli/web.ts`).

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
