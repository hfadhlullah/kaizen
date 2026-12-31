---
description: The footer's resource monitor: memory per terminal, the disk kaizen takes, listening ports, and killing a terminal
tags: [project, web-board]
sources: [cli/resources.ts, web/components/resources, web/lib/resources]
updated: 2026-12-28
---
# Resource monitor

Part of [[Web board]].

## In plain words
A small button in the board's footer shows how much memory kaizen is using. Clicking it opens a panel with the computer's memory over the last minutes, how much disk kaizen's files take, and every running terminal with its own memory, heaviest first. From there you can open a terminal, stop one that is stuck, stop a dev server that holds a port, or start a cleanup of the disk.

## What it does
- `GET /resources` reports system memory, kaizen's total and each live terminal's process tree; `GET /resources/storage` reports disk use from a background scan and never waits.
- The popup is a kit popover laid out like macOS Control Center: a Memory tile and a Storage tile side by side, each opening in place, then the terminals. It is React state, so a poll never closes it or drops a button's focus.
- Everything in `cli/resources.ts` is read only; killing goes through the PTY code.

## Where it lives
- `cli/resources.ts` — `systemMemory` (Linux reads MemAvailable, since free memory there leaves out the page cache), `parsePs` and the process table, `treeRss` (a tree's resident size), and `storage()` (the scan, a 5-minute cache, `?refresh=1`). Tested in `cli/resources.test.ts`.
- `web/components/resources/resources-popup.tsx` — the trigger button and the popover: Memory (headline, a graph of the samples kept in the page, split bar), Storage (headline, split bar of the top parts, Clean up and Rescan), Ports, and Terminals.
- `web/lib/resources/resources-store.ts` — the store; folded state per browser in `kz-res-mem` and `kz-res-disk`.
- `web/lib/resources/resources-actions.ts` — `loadResources` (keeps the last 60 memory samples), `loadDisk`, `loadPorts`, `killTerminal`, `openTerminal`, `startCleanup`.
- `web/lib/resources/rules.ts` — the pure rules (sizes, shares, the heaviest first), tested in `resources-rules.test.ts` beside it.
- Routes in `cli/web.ts`: `GET /resources`, `GET /resources/storage`, `GET /ports`, `POST /port/stop`, `POST /pty/kill`.

### Behaviour
- Polling: every 15 s while closed, every 3 s while open.
- Terminals: a tmux-kept agent is measured from its pane's pid, not from the board. Windows has no `ps`, so there the board reports its own memory and no figure per terminal.
- Kill asks in its row, then `POST /pty/kill` calls `killPty`: the whole process group at once, with no `/exit` first.
- Open asks the board to show that terminal in its workspace (`host.open.term`); on a page with no board to answer (the Notebook), the address changes instead.
- Clean up starts a new Claude Code in the Home window on the disk-cleanup skill (`host.open.homeStart`).
- Ports (`GET /ports`, Linux only, else empty): what this user's processes listen on inside the board's projects, without the board's own port and the agents' ports; each can be stopped (`POST /port/stop`).
- Storage scans `~/.kaizen`, the install and each project's `.kaizen`.

## How it connects
- [[Web board/Terminals]] — `killPty` and the sessions listed.
- [[Web board/Browser and Preview]] — `cli/ports.ts`, which the Ports list and Run app share.
- [[Web board/Home workspace]] — where Clean up opens its agent.
- [[Web board/Layout and look]] — the footer the button sits in.

## Watch out
- Resident sizes count shared pages more than once, so totals run a little high.
- The trigger keeps the footer's own legacy button class while the popup is a kit popover (comment at the top of `resources-popup.tsx`).
- The tiles are `ResourceTiles`, shared with Simple's computer panel (`wide`); `useResourceReads` does the polling. Full passes its own Open and broom.
- `isAgentProcess` (`cli/ports.ts`) keeps an agent's own ports out of the list: Claude Code's process is named after its version, and stopping one ends its session (2026-12-31).
- Not built: Kill all, CPU.

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
