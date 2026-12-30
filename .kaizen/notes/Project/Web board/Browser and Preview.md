---
description: The workspace's Browser and Preview tabs: when they open by themselves, Run app, `kaizen preview`, framing rules, the desktop webview
tags: [project, web-board]
sources: [web/components/panes/browser-pane.tsx, web/components/panes/preview-pane.tsx, web/lib/run/browser.ts, web/lib/run/preview.ts, desktop/src/browser-pane.ts, desktop/src/pane-preload.ts, cli/preview.ts, cli/preview.test.ts, cli/ports.ts, cli/ports.test.ts]
updated: 2026-12-30
---
# Browser and Preview

Part of [[Web board]].

## In plain words
Two tabs of a workspace show the app being built. Browser is a small web browser on the app's local address, with back, forward and reload. Preview shows what a run reported: its screenshots and the address it used. Both can open by themselves when an agent finishes or shows something, and the Run app button starts the project's dev server and opens it.

## What it does
- The Browser tab frames a localhost page (or, in the desktop app, loads it in a webview) and keeps one address per workspace.
- The Preview tab shows a frame, a screenshot, or the run's `## Preview` report with its screenshots in a grid.
- Three things open them without a click: a run reaching review or done, an agent running `kaizen preview`, and the Run app button.

## Where it lives
- `web/components/panes/browser-pane.tsx` — `BrowserPane`: address bar, Back/Forward/Reload, a New tab link, the "refuses to be shown inside the board" card, the Annotate button and panel ([[Web board/Annotator]]), the iframe or `<webview>`, and `UNLOAD_MS`.
- `web/lib/run/browser.ts` — the address and history as data (`Nav`; a page that navigated by itself only changes the address), the per-workspace key `kz-browse:<workspace key>` (default `http://localhost:3000`), and the calls to `/expose` and `/open-url`.
- `web/components/panes/preview-pane.tsx` — `PreviewPane`; reads its run again when the layout store's `previewTick` is bumped, and the old picture stays up until the new one is ready.
- `web/lib/run/preview.ts` — what the Preview shows (`planPreview`: frame, image or report; `splitShots` lifts screenshots into a grid) and the rules `loopbackUrl`, `previewIn`, `previewOpens`, `fetchPreview`.
- `cli/preview.ts` — `kaizen preview <url|image>` (`setPreview`): writes `<state>/preview.json` with the folder it was run from and the time; a URL must be localhost, an image (png, jpg, gif, webp) is copied under the state dir's `attachments/`. It never launches a browser. Tested in `cli/preview.test.ts`.
- `cli/ports.ts` — a dev server that cannot start because its port is taken: `conflictPort` reads the port from the terminal's text, `holders` says who has it, `stopPort` stops it (Linux `ss` and `/proc`, macOS `lsof`, Windows not covered). Also behind the Resources popup's Ports list. Tested in `cli/ports.test.ts`.
- `desktop/src/browser-pane.ts`, `desktop/src/pane-preload.ts` — the desktop app's webview rules and its relay for the annotator.
- Server routes, all in `cli/web.ts`: `GET /preview`, `GET /devports`, `GET /shell/conflict`, `POST /port/stop`, `POST /open-url`, `GET /frameable`, `POST /expose`.

### When they open by themselves
- **A run reaches review or done** (`autoBrowse` in `web/lib/run/workspace.ts`, on each `/state` while the run view shows): only runs seen short of review on the previous tick (`notYetReviewing`, `toOpen` in `web/lib/run/ws-tabs.ts`), only when the run's `## Preview` names a localhost address (`loopbackUrl`), once per run (`seen` in the saved layout). A workspace's first tick only records, so runs already in review do not open it.
- **`kaizen preview`** (`pollPreview`, every 3 s): opens only when `previewIn` says it was written from this workspace or a folder inside it, never from a `.kaizen/wt/` worktree under it, and only when written after the last one this visit recorded (`previewOpens`): a click, a workspace switch or a reload never opens a tab or reopens a closed one. An image opens Preview, a URL the Browser. A preview written while you were elsewhere stays reachable through + → Preview.
- **Run app** (`previewApp` in `web/lib/run/ws-actions.ts`; the play icon at the right of the tab bar): a port from `/devports` opens at once. Otherwise `POST /shell` with `dev: true` runs the folder's dev script (`devCommand()` in `cli/web.ts`; every word from fixed lists, never from the request) in a terminal here, and the page polls `/devports` for up to a minute. The toast offers Stop server (`/port/stop`). When the terminal says the port is taken (`/shell/conflict`), a dialog names the holder and offers "Stop it and run the app"; the board's own port is never stopped. No dev script: the run's Preview tab and a toast.
- `/devports` (Linux only, else empty) lists loopback ports held by processes whose cwd is in the workspace, never the board's own port and never a known agent's (Claude Code listens on a port of its own).

### Framing
- `GET /frameable?url=` answers one boolean: whether X-Frame-Options or CSP frame-ancestors allow framing. Loopback URLs are never followed through a redirect; a public URL must pass `publicHost()` and its redirects are followed by hand, up to 5 hops, each checked the same way; 4 s timeout; unknown counts as frameable. On a refusal the Browser tab shows its card with Open in new tab and Open in app window.
- `POST /open-url` (`strict()`): only a loopback http(s) URL, opened as a Chromium `--app=` window with its own profile under `~/.kaizen/app-window`.
- On a phone, Annotate opens the page through the annotator proxy and serves that port with `/expose`, so comments work there too (`openToTailnet` in `cli/annotate-proxy.ts` lets in only the board's own tailnet name).
- `POST /expose` (`strict()`): serves a loopback port to the tailnet with `tailscale serve` so a phone can open it; never funnel.
- The iframe is sandboxed and carries `allow="display-capture; microphone; camera; clipboard-read; clipboard-write; fullscreen"`.
- A request for an address (`requestBrowse`) is skipped only on the pane's first effect when the tab was just made on it; a later request for the same address loads it again.

### The desktop app's webview
- `BrowserPane` makes a `<webview>` instead of an iframe in the desktop app. Why: the board sits on `127.0.0.1`, so a framed `localhost:8000` is cross-site and its `SameSite=Lax` session cookie is not sent on a framed POST.
- The webview lives in the partition `persist:kaizen-browser` (`PANE_PARTITION`). `paneAttach` forces the partition and our preload and refuses a `src` that is not http(s); `paneAllows` gives media, display-capture, clipboard-read and the like only to loopback pages; `desktop/src/main.ts` wires `will-attach-webview` and the permission handler.
- `did-navigate` keeps the address bar in step. `desktop/src/pane-preload.ts` sets `__kzHost` and relays the annotator's messages to the board.

### A hidden Browser tab
- A kept Browser frame of a workspace not shown is blanked (`about:blank`) after `UNLOAD_MS` (30 s) and its address loaded again on return, so its page does not run on (timers, audio, sockets, a camera stream). A short visit elsewhere keeps scroll and typed text; after 30 s they are lost, and a cross-origin page comes back at the address the pane last set. See [[Web board/Kept panes]].

## How it connects
- [[Web board/Run workspace]] — the tabs these panes live in, and the layout store that carries `requestBrowse`.
- [[Web board/Annotator]] — the Annotate button in the address bar.
- [[Web board/Resource monitor]] — its Ports list uses `cli/ports.ts` too.
- [[Web board/Server and routes]] — the guards `strict()` and `local()`.

## Watch out
- Auto-open needs a localhost address in the run's `## Preview`; with none, nothing opens. Guessing the lowest port in the workspace once opened Claude Code's own local port (comment in `autoBrowse`).
- Preview frames the address only when the report has no images and the board runs on the same computer: the dev server a run used is often gone, and a dead frame hides the proof (comment on `planPreview`).
- `preview.json` is one file per state dir, shared by a project and its worktrees; `previewIn` is what keeps main and its worktrees from catching each other's previews.

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
