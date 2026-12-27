---
description: The Terminal page: every live agent and shell session as tiles, its layouts, keys, hidden tiles, ended sessions and the needs-you signals
tags: [project, web-board]
sources: [web/pages/terminal-page.tsx, web/components/terminal, web/lib/terminal/layout.ts, web/lib/terminal/terminal-store.ts, web/lib/terminal/terms-feed.ts, web/lib/terminal/sessions.ts, web/lib/terminal/use-arranged.ts, web/lib/terminal/use-terminal-keys.ts, web/lib/terminal/hidden-badge.ts]
updated: 2026-12-28
---
# Terminal page

Part of [[Web board]].

## In plain words
One page that shows every agent and shell the board is running, across all projects, as tiles side by side. You can arrange them in a grid, in columns or stacked, drag them to swap places, resize them, make one fill the window, or hide the ones you do not need. A tile whose agent is waiting for you pulses amber. On a phone it shows one terminal at a time with tabs above it.

## What it does
- The page (`?view=terminal`, opened from the footer's terminal count) tiles every in-card session the board knows, Tasks to Done, plus the board's shells.
- Nothing is drawn until the page is first opened; after that its tiles stay mounted and connected, and CSS hides them on other pages, so a page switch keeps each terminal's screen and connection.
- The layout is per browser, in localStorage `kz-terms`.

## Where it lives
- `web/pages/terminal-page.tsx` — `TerminalPage`: `TerminalBar` over `TerminalGrid`, drawn once `seen` is set in the store.
- `web/components/terminal` — `terminal-tile.tsx` (a header with state dot, name, Resume, open card, maximise, hide, exit over a `TerminalPane`), `terminal-bar.tsx` (the Hidden chips; the phone's tabs), `terminal-grid.tsx` (the grid and its border handles), `terminal-modes.tsx` (the header's layout switch).
- `web/lib/terminal/layout.ts` — the rules with no DOM, tested: `MODES` (Grid, Side by side, Stacked), the saved shape `Lay` (`mode`, `order`, `hidden`, `max`, `sizes` per grid shape; only the last 100 keys are kept), tile names, handle places, drag maths.
- `web/lib/terminal/terminal-store.ts` — the sessions, the saved layout, `seen`, and the page's own picks; `use-arranged.ts` — the arranged order.
- `web/lib/terminal/sessions.ts` — `terminalSessions(cards, shells)`: one tile per PTY across the all-project snapshot, including a card's secondary stage agents (`pty.all`); only the primary session carries asking and busy.
- `web/lib/terminal/terms-feed.ts` — pushes the sessions into the store when the server data changes, and wires Resume.
- `web/lib/terminal/use-terminal-keys.ts` — the page's keys.
- `web/lib/terminal/hidden-badge.ts` — `useHiddenTerminals`: the side menu's Terminal entry counts the tiles hidden on this page, on every page. The Notebook never loads a `/state`, so it shows none.

### Tiles
- Headed `<run name> - <project name>`. Drag a header onto a tile to swap; drag the borders to resize; maximise pins the tile over the window.
- Hide (−) moves a live tile into the Hidden chips. Exit (×) asks first, then `POST /pty/exit`. An ended session's tile is dimmed and labelled `ended`, offers Resume when it is a run, and its × just closes it.
- Each tile is a `TerminalPane`, another mount on the same `/pty` session (`attachPty` takes several listeners). Tiles are keyed by session and stay mounted through `/state` ticks.
- A tile seen for the first time is saved at the end of the order, so a run that sorts earlier later does not move the others.
- The board drops an ended session after 10 minutes (`KEEP_MS` in `cli/pty.ts`); the tile then leaves. A done or abandoned run's ended session is not listed at all (`ptyOf` in `cli/web.ts`).

### Keys
- Ctrl+Shift+M maximises or restores the tile being typed in (not on a phone). Alt+1…9 goes to the Nth tile. Both are read by key code in the capture phase, so the agent never gets them; Alt+arrows stay the shell's word jump.
- Header buttons hand focus back to the terminal (`focusTerminal`).

### Needs you
- A tile whose agent is asking gets a pulsing amber ring (`animate-ask`, only under `motion-safe`).
- On any board page, while the browser tab is hidden, a session that starts asking raises a notification tagged `ask:<pty key>`, so several tabs show one (`web/lib/board/on-state.ts`).

### Phone
- At phone width the page shows one tile at a time, full height, picked from a row of tabs above it; the tile header is hidden. Stacked tiles made every swipe land on a terminal, so the page could not be scrolled.
- The phone's Terminal menu opens this page across every project, independent of the project picker: the sessions come from the shared all-project cards (`every` in the server store).

## How it connects
- [[Web board/Terminals]] — the sessions, exit and resume.
- [[Web board/Kept panes]] — `TerminalPane` and the WebGL context budget this page shares.
- [[Web board/Terminal on phone]] — the key bar under a phone's tile.
- [[Web board/Resource monitor]] — its Open button brings a terminal up here.
- [[Web board/Layout and look]] — the side menu entry and the footer count.

## Watch out
- Re-appending every tile on each `/state` tick blurred the terminal, so typed keys fell to the page: tiles must only move when their order changes.
- Shells show as tiles too, but have no Open card button.
- The layout is a √n grid with draggable borders, not a split tree (comment at the top of `web/lib/terminal/layout.ts`).

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
