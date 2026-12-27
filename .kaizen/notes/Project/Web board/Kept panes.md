---
description: Where a board terminal mounts, which panes of a workspace stay mounted when you leave it, the cap on them, and when one goes away
tags: [project, web-board]
sources: [web/components/panes/terminal-pane.tsx, web/lib/run/term-loader.ts, web/lib/run/kept.ts, web/lib/run/card-terminal.ts, web/lib/core/term-handle.ts]
updated: 2026-12-28
---
# Kept panes

Part of [[Web board]].

## In plain words
When you leave a workspace for another page and come back, its terminals, browser page and notes are exactly as you left them, because the board only hides them instead of closing them. To keep the browser from running out of resources it does this for a few recently visited workspaces only; an older one is rebuilt when you return, and its terminals reconnect and show their screen again. The programs themselves always keep running on the computer either way.

## What it does
- A terminal is mounted once and then only hidden. Panes are keyed by workspace and item and placed by rectangle, so a split, resize, drag, tab switch or `/state` tick keeps the same mount and the same `/pty` socket.
- Every workspace visited keeps all its panes (terminals, the Browser frame, notes iframes, History, Preview) hidden by CSS, up to a cap.
- A kept terminal whose session is gone is unmounted at once.

## Where it lives
- `web/components/panes/terminal-pane.tsx` — `TerminalPane`: renders a `kz-keep contents` wrapper around one `.term` div React never draws into, and in an effect keyed by the session key calls `mount(el, sessionKey, onEnd, termMic)`; the cleanup unmounts. `onEnd` defaults to the run view's `termEnded`; `focus` puts the cursor in once it is up. Since 2026-12-24 it hands the terminal the page's dictation (`termMic`), because term.js is its own bundle.
- `web/lib/run/term-loader.ts` — `termLoad()`: loads `/term.css` and `/term.js` the first time a terminal shows; that script sets `window.kzTerm`.
- `web/lib/core/term-handle.ts` — the handle's type: `KzTerm(el, key, onEnd?, mic?)` returns the unmount function, plus `retheme()` and `font(n)` for every mounted terminal; `TermMic` is the dictation contract.
- `web/lib/run/kept.ts` — the cap, pure, tested in `web/lib/run/kept.test.ts`: `KEEP_WORKSPACES`, `KEEP_TERMINALS`, `touch`, `keepKeys`, `evict`, `liveKeys`, `pruneDead`.
- `web/lib/run/card-terminal.ts` — the in-card agent terminal of the run panel: `showTerm` sets the panel body to `term` and adds the session to the panel store's `terms`; `termStop`; `pruneTerms`.
- `web/lib/run/workspace.ts` — `pruneKept`; `web/components/run/run-panes.tsx` draws the kept panes (`kept` in the run view store).

### The three places a terminal mounts
- **Run workspace**: every workspace visited keeps its panes in `kept`, by workspace key, in first-seen order. Leaving hides them with `display: none`, so they take no keys, focus or size; coming back shows the same xterm node, socket and iframe. A hidden terminal sends no resize and fits when it appears. A kept Preview reads nothing while hidden.
- **In-card agent terminal** (run panel): one per session opened this visit, mounted once and hidden while another tab shows, the panel closes or another card opens.
- **Terminal page**: tiles stay mounted once the page was opened ([[Web board/Terminal page]]).

### The cap
- The shown workspace always stays, then the most recently visited ones while there are at most `KEEP_WORKSPACES` (4) and their terminals number at most `KEEP_TERMINALS` (12). Why: each terminal holds a 5000-line scrollback and a WebGL context, and Chrome keeps about 16 contexts, dropping the oldest; the Terminal page and in-card terminals share them.
- The walk stops at the first workspace that does not fit, so a recent one is never dropped for an older, smaller one.
- An evicted workspace is made again on return: terminals reattach (`/pty` replays the session), a Browser frame loads its address again, an Editor reads its files from disk again.

### When a pane goes away
- Its tab is closed (that one pane), its workspace is evicted by the cap, or its session is gone from the server's lists.
- `pruneKept` (over `pruneDead`) runs on every `/state`, when the shells list changes, and when a kept terminal's socket closes (`termEnded`). It reads `/shells` first, because that list lags a session started a moment ago. Only terminals of workspaces not shown are dropped; the shown one is left to its own redraw.
- `pruneTerms` does the same for card terminals: one whose session no card has any more is unmounted.
- The shell or agent itself always keeps running on the server.

### Hidden Browser frames
- A kept Browser frame is blanked after 30 s away and reloaded on return ([[Web board/Browser and Preview]]). The annotator takes keys and notes only while its pane is in front ([[Web board/Annotator]]).

## How it connects
- [[Web board/Run workspace]] — the panes and the run view store that carries `kept`.
- [[Web board/Terminals]] — the session a mount attaches to, and its replay.
- [[Web board/Terminal screen and paste]] — what `window.kzTerm` sets up inside the div.
- [[Web board/Dictation]] — `termMic`, passed in at mount.

## Watch out
- React must never draw inside the `.term` div: xterm's toolbar, search and paste button live there.
- `kz-keep` on the wrapper is what lets the terminal's own strip and the phone's key bar keep the board's CSS inside the kit's hosts; the kit's preflight would reset them (comment in `terminal-pane.tsx`).
- The run panel body mounts again when the route goes between the workspace and the Board or the window crosses 640 px, so a card terminal opened on the Board is reconnected after Board, run, Board ([[Web board/Run workspace]]).
- A `MicButton` stops only a dictation session it started when it unmounts.

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
