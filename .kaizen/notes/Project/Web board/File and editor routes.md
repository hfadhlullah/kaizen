---
description: The server routes that read and write a project's files: attachments, the file tree and preview, the Editor's open, save, search, replace and file operations, find files, and language servers
tags: [project, web-board]
sources: [cli/project-files.ts, cli/project-files.test.ts, cli/project-tree.test.ts, cli/web-file.test.ts, cli/lsp.ts, cli/lsp.test.ts]
updated: 2026-12-28
---
# File and editor routes

Part of [[Web board]]. The server around it: [[Web board/Server and routes]]. The Editor that calls these: [[Web board/Editor]].

## In plain words
The board can show a project's files, let you edit and save them in its Editor, find a file by name, search and replace across the project, and give the Editor code hints from a language server. This note lists the server side of that: which addresses do it, which folders they may touch, and what stops a save from overwriting someone else's change.

## What it does
All routes are wired in `cli/web.ts` (read 2026-12-28); the file rules are in `cli/project-files.ts`.

**Every Editor route names a known project** (`dir`, never the home state: 404 "choose a project") **and a root**: the project folder, or the workspace folder `ws` when `root=worktree` (a git worktree of the project, checked against git's own list through `rootOf`). `resolveIn` keeps a path inside that root. Reads are open to the board's pages; every write goes through `strict()`.

| Route | What it does |
|---|---|
| `GET /project-tree` (`dir`, `root`, `ws`, `path`, `hidden`) | one folder level (`listDir`); answers `entries` and `worktree` |
| `GET /project-file` | a file's `content`, `hash` and `crlf` (`readText`) |
| `POST /project-file` (`content`, `base`) | saves with `saveText`, guarded by the hash the page read; a changed file answers 409 `{conflict, content, hash}` |
| `GET /project-find` (`q`) | `{files}`: `listFiles` ranked by `rankFiles` |
| `POST /project-search`, `/project-replace` (`q`, `regex`, `matchCase`, `replace`, `files`) | search across the root, and replace in the listed files (each with its hash) |
| `POST /project-op` (`op`: `create`, `mkdir`, `rename`, `delete`) | one file operation inside the root |
| `POST /editor/tell` (`key`, `files`) | types one line into a live agent's terminal naming the files edited (at most 12), only when that agent is open in this project (409 otherwise) |
| `GET /project-text` | the 64 KiB text preview (larger answers 415), project root only; `download` sends it as a plain-text attachment |
| `GET /editor.js` | the Editor's bundle |
| `GET /lsp/servers` (`path`) | which language server fits the file, whether it is installed, its install hint, and the root's absolute path |
| `GET /lsp` (`server`) | a WebSocket relaying LSP to one server process, which dies with the socket |
| `POST /lsp/install` (`server`) | runs the one install command the table in `cli/lsp.ts` holds for that server id |
| `GET /file?dir=&p=` | an attachment of a run or of the state dir |

## Where it lives
- `cli/project-files.ts` — `rootOf`, `resolveIn`, `listDir`, `readText`, `saveText`, `listFiles`, `rankFiles`.
- `cli/project-files.test.ts` — paths, conflicts, worktree refusal, and the routes on a real board.
- `cli/project-ops.ts` — search, replace and the file operations behind `/project-search`, `/project-replace` and `/project-op`; described in [[Web board/Editor]], tested in `cli/project-ops.test.ts`.
- `cli/project-tree.test.ts` — the path and content boundaries of the tree and the preview.
- `cli/web-file.test.ts` — what `/file` serves and refuses.
- `cli/lsp.ts` — the table of language servers, the message framing, `startServer`, `installServer`; `cli/lsp.test.ts` covers the table, framing, the relay with a fake server on PATH, the cap and process cleanup.
- `cli/web.ts` — the wiring. This note does not list it as a source; [[Web board/Server and routes]] does.

## How it connects
- [[Web board/Server and routes]] — the server and its other routes.
- [[Web board/Server guards and hosts]] — `strict()` and the Origin rule the `/lsp` socket shares with `/pty`.
- [[Web board/Editor]] — the Editor pane, its palette, search and file operations, which call these.
- [[Web board/Run workspace]] — the workspace the Editor and the Files pane sit in.
- [[Web board/Workspaces]] — the worktrees a `root=worktree` request may name.

## Watch out
- `GET /file` serves only what `attachmentPath()` in `cli/web.ts` allows: a file under `attachments/` of the state dir or of `runs/<id>/`, in subfolders too (`attachments/inc1/x.png`), never a `.` or `..` segment (`cli/web-file.test.ts`). Before 2026-12-03 a subfolder was refused, so such screenshots showed as broken images. It answers with `content-security-policy: sandbox`.
- The `/lsp` command comes only from the fixed table in `cli/lsp.ts` and starts in a root the board already allows; a request names a server id, never a command. Running servers are capped (`MAX_SERVERS`, 503 beyond it), and a missing server answers 404 with its name.
- `/editor/tell` strips control characters and backticks from file names before typing them into the agent (`cli/web.ts`).
- `/project-find` lists with git (`ls-files -co --exclude-standard`), else a walk without dot entries and the skip list, and answers 40 files at most (comment and code in `cli/project-files.ts`).

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
