---
description: How a board terminal draws and takes input: font size, colours and theme answers, resize, copy and search, pasted pictures and files, terminals inside ssh
tags: [project, web-board]
sources: [web/term/term.ts, web/term/term-paste.ts, web/lib/terminal/term-font.ts, cli/term-image.ts, cli/term-image.test.ts, cli/term-ssh.ts, cli/term-ssh.test.ts]
updated: 2026-12-28
---
# Terminal screen and paste

Part of [[Web board]].

## In plain words
How a terminal in the board looks and behaves on a computer: its colours follow the board's light or dark look, the text size is yours to change, and resizing a window does not make the agent redraw over and over. You can copy text, search the output, and paste or drop a picture, which reaches the agent as a file. When the terminal is logged in to another computer, the picture is copied there first.

## What it does
- Links open with `openLink` (`term.ts`): a new browser tab, or in the desktop app the default browser. Labelled links (OSC 8) use `linkHandler`; xterm's own asks with a box, then opens an empty window, which the desktop app refuses. Pointing at one shows its real address.
- `web/term/term.ts` sets up xterm.js with WebGL drawing, Unicode 11 widths, clickable links and a search strip, and handles keys, paste, drop and resize.
- A pasted or dropped image is uploaded, saved on the board's computer (or copied to the ssh host) and its path typed into the terminal, which is how Claude Code and Codex take an image.
- The terminal answers a program's "dark or light?" and colour queries itself, since xterm.js answers neither.

## Where it lives
- `web/term/term.ts` — the terminal: palettes `ORCA_DARK` and `ORCA_LIGHT`, `theme()`, `fitTerm`, `size()`, `connect()` (the `/pty` socket and its retries), `ctrlV`, the top-right `.termtools` strip.
- `web/term/term-paste.ts` — `imageFiles`, `pathsText` (paths with a space are quoted), `osc52Text`. Tested beside it.
- `web/lib/terminal/term-font.ts` — the font size: `FONT_MIN` 8, `FONT_MAX` 24, `FONT_BASE` 12, kept per browser in localStorage `kz-term-font`; `fontSet` writes it and tells every mounted terminal.
- `cli/term-image.ts` — `saveImage` (type from the magic bytes, random name, 10 MB cap, under `~/.kaizen/term-images/`) and `saveFile` (any file, 25 MB cap). Tested in `cli/term-image.test.ts`.
- `cli/term-ssh.ts` — a terminal inside `ssh host`: `sshTarget` reads the options and host from the ssh command line, and the saved file is copied to the host over a second connection. Tested in `cli/term-ssh.test.ts`.
- Routes in `cli/web.ts`: `POST /term-image`, `POST /term-file`, `GET /term-host`; each takes `?key=<terminal>`.

### Drawing
- `@xterm/addon-webgl` renders (the DOM renderer lagged on a full-screen agent's constant redraws; a lost context falls back to DOM). `@xterm/addon-unicode11` gives emoji and CJK two cells, as agents and tmux count them.
- Font weight 500 / 700, line height 1, block cursor. Colours are Orca's defaults, picked by the board's light or dark; `theme()` sets `--term-bg` on `<html>`, which the pane behind the terminal uses so the background runs edge to edge.
- The search (`.tsearch` in `term.ts`, styles in `web/ui/legacy/board.css`) opens as a card over the output with which match is shown; the strip's other buttons hide until it closes. Full and Simple share it.
- Font size keys in the terminal: Ctrl/Cmd+= bigger, Ctrl/Cmd+- smaller, Ctrl/Cmd+0 reset, on the number pad too (`fontStep`), and with the cursor outside the terminal while one shows (a window listener in `term.ts`; text boxes keep their keys); the same code in Full, Simple and the desktop app. Settings → Terminal shares the store. A change refits every mounted terminal, so the agent gets the new grid.

### Resize
- Nothing refits while a divider or the window moves; one fit and one `{t:"r"}` go out 150 ms after the size settles. A pane that just appeared fits at once; a hidden one (width 0) sends nothing.
- `fitTerm` replaces FitAddon's fit: the cell is measured in device pixels over the pixel ratio (a stable column count on scaled screens) and the container's own padding is taken off.

### Theme answers
- On the board's light/dark toggle xterm is recoloured, and a program that enabled mode 2031 is told (`CSI ?997;1n` dark, `?997;2n` light). A one-off `CSI ?996n` is answered whether or not the program subscribed, and OSC 10 / 11 `?` with the palette's foreground and background. Claude Code on theme auto reads these.
- Output in the first 150 ms after the socket opens is taken as the attach replay (`replaying`): its old queries are not answered again, or the reply would be typed into whatever runs now.

### Copy, search, links
- Copy: Ctrl/Cmd+Shift+C, or Ctrl+C while text is selected; with nothing selected Ctrl+C stays the interrupt. The desktop app adds a right-click menu (`context-menu` in `desktop/src/main.ts`).
- OSC 52 (how Claude Code and tmux copy over ssh): the text goes to this computer's clipboard, never from a replay or a page not in view, and a clipboard read (`?`) is never answered.
- The `.termtools` strip: search (Enter / Shift+Enter, Esc; Ctrl/Cmd+Shift+F from the terminal), plus Paste when there is no phone key bar. URLs open in a new tab.
- A dropped `/pty` socket shows Reconnect in the strip and retries by itself after 1, 2, 4, 8, 15 s; a reopen resets the screen, since the board replays the whole session on attach.

### Pictures, files and ssh
- A `paste` (capture phase, before xterm's text-only handler) or `drop` holding image files POSTs each to `/term-image` and types the saved paths. A text paste is left to xterm; a refused image shows a short note in the corner.
- Ctrl+V (`ctrlV`) is `^V` to the program, except for a picture when `GET /term-host` says the terminal is in ssh: then it is uploaded. The picture is read from the browser's own `paste` event; with no paste event within 300 ms, `^V` is sent alone. Ctrl+Shift+V is a plain-text paste.
- In ssh: `cli/term-ssh.ts` looks at the job in front on that terminal (only the job's leader, so an ssh a local agent runs does not count). The file is copied to the same place under the host's `~/.kaizen` with the person's own connection options, in BatchMode, so a host that asks for a password gives an error note; the host's path is typed.
- Not covered: ssh inside a tmux the person started, a second ssh from the first host, Windows boards.

## How it connects
- [[Web board/Terminals]] — the session behind the screen, and the replay it receives.
- [[Web board/Terminal on phone]] — the phone's key bar, which the same file draws.
- [[Web board/Kept panes]] — when a terminal is mounted, hidden and refitted.
- [[Web board/Dictation]] — the mic tool in the strip.
- [[Web board/Settings]] — the Terminal font size setting.

## Watch out
- Each resize makes a full-screen agent redraw; keep resizes rare (comment above the resize code in `web/term/term.ts`).
- The 150 ms replay window is a timing guess, recorded as such in `web/term/term.ts`.
- `/term-image` takes raw bytes, so it is guarded by same-origin and an image content type rather than `strict()`.

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
