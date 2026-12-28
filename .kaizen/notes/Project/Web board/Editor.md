---
description: The Editor pane: opening and saving project files, conflicts, language servers, the palette, project search and replace, file operations, the phone key row
tags: [project, web-board]
sources: [web/editor, web/lib/editor, web/lib/run/editor-store.ts, web/lib/core/editor-handle.ts, web/components/panes/editor-pane.tsx, web/components/panes/editor-keys.tsx, web/components/panes/editor-palette.tsx, web/components/panes/editor-search.tsx, web/components/panes/project-files.tsx, web/components/panes/root-switch.tsx, cli/project-files.ts, cli/project-ops.ts, cli/project-ops-run.ts, cli/project-ops.test.ts, cli/lsp.ts]
updated: 2026-12-28
---
# Editor

Part of [[Web board]].

## In plain words
A code editor inside a workspace, beside the agents and terminals. You open the project's files in tabs, edit and save them, search and replace across the project, and create, rename or delete files. When the agent changed a file while you were editing it, you see both versions side by side and choose. Where a language's helper program is installed you also get errors, completion and go to definition. On a phone a row of extra keys sits above the keyboard.

## What it does
- The + after the open files (`adding` in `editor-pane.tsx`) shows the folder's tree in place of the text; the open files stay open.
- Editor is a pane kind: `+` and both split menus offer it (`openNew("editor")`). One pane holds file tabs; several panes may exist. An empty pane lists the folder's files itself, and the run panel's strip has a Files button (`#pfiles`, `ProjectFiles`).
- The engine is CodeMirror 6, bundled apart from the board and loaded the first time an Editor pane shows.
- A save carries the hash the file had when loaded; when the disk differs the pane opens a side-by-side merge.
- The layout saved in `kz-runtabs` keeps only paths, the shown file and the root, never text; unsaved text lives in the kept-mounted view, so it survives tab switches and splits.

## Where it lives
- `web/editor/editor.ts` — the engine, bundled to `web/dist/editor.js`; sets `window.kzEditor` with `open` (one file) and `merge` (the `MergeView` of a clashed save). Colours are the board's CSS tokens. Vim (`@replit/codemirror-vim`) and the minimap sit behind Compartments, off by default.
- `web/editor/find-panel.ts` — the find and replace bar inside a file (`findPanel`), drawn by kaizen instead of CodeMirror's stock form: one row to find (text, three toggles, previous, next, close), one to replace, floating top right. It keeps CodeMirror's own search state, so Ctrl+F, F3 and Shift+F3 still work; `editor.ts` passes it to `search({ createPanel })`.
- `web/editor/lsp.ts` — the language-server client: one `@codemirror/lsp-client` `LSPClient` per pane, server and folder, over the board's `/lsp` WebSocket.
- `web/lib/core/editor-handle.ts` — the types of the handle (`KzEditor`, `EditorHandle`, `MergeHandle`, `LspOpen`) and `editorNow`; `web/lib/editor/editor-loader.ts` — `editorLoad()`.
- `web/lib/editor/` — pure rules: `editor-rules.ts` (language by name, CRLF, tab and save state, `TELL_IDLE_MS`), `lsp-rules.ts` (URI, URL and chip rules), `palette-rules.ts` (parsing and filtering), `ops.ts` (search, replace, install requests; `replacePlan`), `use-worktree.ts` (`useIsWorktree`).
- `web/lib/run/editor-store.ts` — per-pane state (Zustand), keyed by workspace and item: open files, shown file, root, the Tell-agent batch, `gotoReq` (open at line), `doFileOp` / `followFileOp`, `fetchLsp`, and `usePrefs` (localStorage `kz-editor`: vim, minimap).
- `web/components/panes/` — `editor-pane.tsx` (`EditorPane`), `project-files.tsx` (the Files list with its inline name box and hover buttons), `root-switch.tsx` (Project | Worktree), `editor-palette.tsx`, `editor-search.tsx`, `editor-keys.tsx`.
- `cli/project-files.ts` — file access: `rootOf` (which folder a request may touch), reading a text file with a hash, saving only when the file is still what was opened, `listFiles`, `rankFiles`. Limits: `MAX_FILE` 2 MB, `MAX_ENTRIES` 200 per folder, and `SKIP` (node_modules, dist, `.git`, `.kaizen` and the like, left out of the tree unless hidden entries are shown).
- `cli/project-ops.ts` and `cli/project-ops-run.ts` — project search, replace and file operations; tested in `cli/project-ops.test.ts`.
- `cli/lsp.ts` — the fixed table of servers (ts, py, css, html, json, yaml, rust, go: binary names, args, install hint and command), the Content-Length framing, and the process.
- Routes in `cli/web.ts`: `GET /project-tree`, `GET|POST /project-file`, `GET /project-find`, `POST /editor/tell`, `POST /project-search`, `POST /project-replace`, `POST /project-op`, `GET /lsp/servers`, the `/lsp` socket, `POST /lsp/install`.

### Saving and telling the agent
- `POST /project-file` carries the sha256 the file had when loaded (`base`); a different disk hash answers 409 with the disk text, and the pane shows the merge ("On disk" read only, "Yours" editable) with Keep mine, Take theirs, Cancel. A clean file follows the disk silently when the window regains focus.
- Project | Worktree shows only when the workspace is a git worktree; the server accepts `root=worktree` only for a workspace `rootOf` allows.
- Tell agent: 4 s (`TELL_IDLE_MS`) after typing stops following a save, with an agent open, a popup offers it; `POST /editor/tell` types which files were edited through `submitPty`. Never automatic.
- Limits: text only (binary, non-UTF-8 and files over 2 MB are refused with the server's reason), symlinks refused, no `..` or absolute path.

### Language servers
- A file whose language has a server on PATH gets errors, completion, hover, signature help, go to definition (into other files too, opened in the same pane), rename, format and references. The pane asks `GET /lsp/servers` before opening a file and shows a chip beside Save.
- The `/lsp` socket: one process per socket, started in the root, killed when the socket closes (SIGKILL follows after 2 s), at most `MAX_SERVERS` (8). The last file closing ends the socket. Nothing a request names is ever started.
- Install: the chip's Install button confirms, then `POST /lsp/install {server}` runs that server's `cmd` from the table (`installServer`); the request names only the id.
- TypeScript: typescript-language-server has no TypeScript of its own, so the relay adds `initializationOptions.tsserver.path` from the `typescript` beside the server binary when the page gave none (`withTsserver`).

### Palette, search and file operations
- Palette (`editor-palette.tsx`): Ctrl/Cmd+P finds files (`GET /project-find`, ranked by `rankFiles`; the open files when empty), `>` commands, `:` line, `+` new file, `++` new folder, `=` rename (parsed in `web/lib/editor/palette-rules.ts`).
- Project search and replace (`editor-search.tsx`): the regex runs in a child process (`cli/project-ops-run.ts`) with a 3 s deadline, so a catastrophic pattern cannot hang the board. Caps: 200 matches, 60 files, 20 per file. Replace is hash-guarded per file, and `replacePlan` skips files with unsaved edits in any Editor pane.
- File operations (`POST /project-op`: create, mkdir, rename, delete): confined to the root, `.git` segments and symlinks refused; delete takes only a file or an empty folder. `doFileOp` refuses while a touched file is dirty, then `followFileOp` moves or closes tabs.

### Phone key row
- `editor-keys.tsx`, shown on a phone while a file is open: Space (a tap types one; hold and slide moves the caret, `bindSpaceDrag`), Tab, Esc and `{ } ( ) [ ] ; "`. Every key keeps focus in CodeMirror (pointerdown is prevented).
- While the row is mounted it holds `trackTerminalViewport()`, so the page fits the area above the soft keyboard ([[Web board/Terminal on phone]]).

## How it connects
- [[Web board/Run workspace]] — the panes, the layout it is saved with, and the panel's Files button.
- [[Web board/Kept panes]] — why an Editor's unsaved text survives leaving the workspace.
- [[Web board/Terminals]] — `submitPty`, used by Tell agent.
- [[Notebook]] — also CodeMirror, a different bundle.

## Watch out
- The Notebook editor is CodeMirror too: a selector meant for the Editor pane must be `.edpane` (the pane root), never a bare `.cm-editor`. The phone viewport's focus test counts `.edpane` for the same reason (`web/lib/terminal/viewport.ts`).
- A language server binary that is on PATH but cannot start (a rustup shim without the component) shows "stopped".
- Palette keys are caught on the pane in the capture phase so the browser's own Ctrl+P (print) does not fire.

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
