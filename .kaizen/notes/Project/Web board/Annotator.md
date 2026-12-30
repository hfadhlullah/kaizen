---
description: The Browser tab's annotator: the proxy that adds the picker to a localhost page, the notes, and how they reach the agent
tags: [project, web-board]
sources: [cli/annotate.ts, cli/annotate-proxy.ts, web/annotate/annotate.ts, web/lib/annotate, web/components/annotate]
updated: 2026-12-30
---
# Annotator

Part of [[Web board]].

## In plain words
In a workspace's Browser tab you can turn on Annotate, click an element, a piece of text or drag an area on the page of your own app, and write a note on it. The notes collect in a list. Copy turns them into text, and Send types them to the run's agent together with small pictures of what you marked.

## What it does
- The Annotate button reloads the framed localhost page through a proxy on a port of its own, which adds one script to the page's HTML. The script is the picker, note box, markers, pause and crop.
- The page and the board talk only by `postMessage`; the board takes a message only from the frame window, from the proxy's origin, carrying the token handed out when the proxy was opened.
- Send needs a live agent on the run and types the notes into its terminal as one fenced paragraph of quoted data.

## Where it lives
- `cli/annotate-proxy.ts` — `openProxy`: one `Bun.serve` per target origin on `127.0.0.1` (never the board's port, so the framed app's scripts cannot reach board APIs or terminals). Loopback targets only; the Host header is checked against DNS rebinding; a redirect off the target's origin is refused (`rewriteLocation`); `x-frame-options` and CSP headers are dropped; WebSockets are relayed for hot reload; `<script src="/__kz/annotate.js?t=<token>">` is added to HTML. An idle proxy closes after 6 hours.
- `cli/annotate.ts` — what a page may send and how it is written: `parseNotes` (at most 20 notes, 2000 characters a field), `parseCrop` (a small real PNG, 1 MB at most), `line` (the fenced paragraph for the terminal, headed by `FENCE`), `markdown` (for Copy), `saveCrops` (crop files under the run's attachments, with names the server makes). Detail levels: compact, standard, detailed, forensic.
- `web/annotate/annotate.ts` — the page script, bundled by `bun run build:web` into `web/dist/annotate.js`; served by the board at `/annotate.js` and by the proxy at `/__kz/annotate.js`. It runs when the page is framed or when the desktop preload set `__kzHost`.
- `web/lib/annotate/session.ts` — the board side: a Zustand store per Browser tab (notes, settings, picking, pause, hide, the proxy and its token, key and message listeners, Copy and Send, `injectNow`).
- `web/lib/annotate/rules.ts` — `accept`, `acceptHost`, `mapUrl`; `web/lib/annotate/notes.ts` — notes kept in localStorage `kz-ann:<workspace>` without crops, settings in `kz-annotate`; `web/lib/annotate/page.ts` — the page-side rules that need no page (selection geometry, where the note box opens, what a note holds, the crop plan), imported by the script. Each has a test beside it.
- `web/components/annotate` — `AnnotatePanel` (mounted by `BrowserPane`), `annotate-bar.tsx` (the dark icon pill floating bottom-right: four pick modes, pause, markers, copy, send, clear, notes list with a count, settings, close), `notes-list.tsx` (an overlay panel; a comment is edited in place), `annotate-settings.tsx`.
- Routes in `cli/web.ts`, all `strict()`: `POST /annotate/open` (loopback URL only, never the board's own port; answers the proxy origin, token and URL), `POST /annotate/format` (markdown for Copy), `POST /annotate/send` (409 with nothing saved when the run has no live agent; else `saveCrops`, then `submitPty`).

### Desktop app and public sites
- In the desktop app the page is a webview, not a frame. `desktop/src/pane-preload.ts` relays the page's messages (marked `out: 1`) to the board on the `kz-ann` channel, accepted by `acceptHost()` on the per-open token, and the board answers with `webview.send`.
- A page that is not localhost is loaded directly there, with Annotate on: on each `dom-ready` the board runs the script in it with the token set first (`injectNow`). `web/annotate/annotate.ts` takes the token from `__kzAnnToken` before its script URL. A browser board (iframe) cannot annotate public sites; localhost always goes through the proxy.

### Behaviour worth knowing
- Close is the same as turning Annotate off: the address bar's Annotate button stays and brings it back, notes kept.
- A saved note keeps its marked box outlined (`.b.mk`, dashed; solid while its number is hovered), not only its number.
- The note box sits above everything else the script draws (`.c` has a `z-index`): each repaint adds the selection box after it, which would otherwise cover it.
- The annotator takes keys, notes and markers only while its pane is in front (`live` in the session store).

## How it connects
- [[Web board/Browser and Preview]] — the Browser tab that hosts it, and the webview.
- [[Web board/Terminals]] — `submitPty`, how typed text reaches an agent.
- [[Web board/Run workspace]] — the tabs and panes around it.

## Watch out
- What a note says comes from a web page: it is data, flattened and fenced, never obeyed (header of `cli/annotate.ts`).
- `/annotate/open` refuses the board's own port: a proxy to it would forward `/pty` with an Origin rewritten to the board's own (comment in `cli/web.ts`).
- A marker on the page must stay clickable: repainting replaces every marker, so a hover must not repaint the marker it is already on.
- Not built: layout mode, MCP or webhook delivery. Static dev servers give no source file for an element.

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
