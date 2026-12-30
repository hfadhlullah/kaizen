---
description: Where front-end code goes — layers, feature folders, imports, the kit's rules and what the structure test fails on
tags: [project, conventions, web]
sources: [web/checks/structure.test.ts, web/README.md, web/ui, web/pages]
updated: 2026-12-30
---
# React layers

Part of [[Conventions and gotchas]].

## In plain words
The rules for where a piece of the board's screens belongs. Every button, menu and dialog comes from one shared kit, pages are built only from those pieces, and an automatic check refuses code that breaks the order.

## What it does
The board, the Notebook and the chat popup are React 19 with Radix (through `radix-ui`), cmdk, Tailwind v4 and Zustand, all exact-pinned devDependencies in `package.json`; users install nothing because the bundles in `web/dist/` are committed. `web/README.md` is the map of every folder and rule; this note keeps what an agent must not get wrong, and `web/checks/structure.test.ts` enforces it.

## Where it lives
- `web/README.md` — the full map: what each top-level folder holds, one row per feature folder, the rules, the import aliases. Read it before adding a file.
- `web/checks/structure.test.ts` — the whole-tree test; every rule below names the constant or test that holds it.
- `web/ui/` — the kit: one file per control (button, dialog, popover, select, sheet, switch, tabs, tooltip, command, …), `index.ts` as its barrel, `theme.css` (the Tailwind theme, layer order and the scoped reset) and `legacy/` (the page styles `board.css`, `notes.css`, `popup.css`).
- `web/pages/` — `board/`, `notebook/` and `popup/` each hold the page's `App.tsx`; beside them one file per view. The test holds the board's `App.tsx` under 80 lines and free of state.
- `web/html/` — `board.html`, `notes.html`, `popup.html` are shells: a root, one stylesheet, `/boot.js` and one bundle, no inline style, script or markup (test *small shells*). `video.html` is still a whole page.
- `tsconfig.json` — the `paths` aliases; `package.json` ships it because the CLI imports web code through them (last test in the file).

## The rules the test holds
- **Layers, imports only downward** (`MAY`): `pages/` -> `components/` -> `ui/` -> `lib/core/utils.ts`; `lib/` imports only `lib/`. Only `ui/` imports a Radix package or cmdk (`PRIMITIVES`).
- **Feature folders** (`MAX_FILES`): `components/` and `lib/` hold only folders, each with an `index.ts`, at most 25 files (tests not counted), no folder inside. From outside a folder import its index, never a file in it; `BRIDGE_DIRECT` lists the seven files allowed a direct import (the board's `main.ts` and `use-boot.ts`, `ws-board`, `home-window`, `rail-boot`, `ws-tabs`, `search-rows`).
- **Aliases**: `@web/…`, `@lib/<feature>`, `@components/<feature>` across folders, never `../../`; siblings stay relative. A folder alias is its `index.ts`.
- **Nothing draws by hand**: no `innerHTML`, `insertAdjacentHTML`, hand-built dialog or `createElement` (canvas, link, script and style aside) outside `video/`, except the eight files in `EXEMPT`, each with a reason and the most uses it may keep.
- **Imperative by design** (`BY_DESIGN`, 18 files): the xterm and CodeMirror engines, the annotator's page script, the note editor, the microphone engine and the pointer gestures. Each must still show its signature; a new `Worker`, `getUserMedia`, `EditorView` or `Terminal` elsewhere fails until it is named.
- **No element lookup** by id or selector except the counted places in `ENGINE_LOOKUPS` and `DOC_LOOKUPS`.
- **No module polls or sets a page class** (`polls`, `setsPageClass`): `lib/server` is the only reader of `/state`, `/shells`, `/sources` and the event stream, `lib/router` the only owner of the view; a read of one project's shells (`/shells?dir=`) is allowed. There is no router library.
- **`web/` top level** is folders and `README.md` only; `web/board/` is gone and must stay gone.

## Kit rules
- Popovers, menus, selects, dialogs and tooltips come from `web/ui` and render into the portal root the page hands over (`setPortalRoot` / `portalRoot()` in `web/lib/core/utils.ts`): the board's `#kz-portal` or the Notebook's `#kz-kit`.
- `Button` has `variant` `primary` (the one main action of an area), `default`, `ghost`, `danger` and `size` `md` or `sm`; an icon-only control is `IconButton` (`web/ui/button.tsx`).
- Every input goes through `Field` (`web/components/shared/field.tsx`): it hands the control `id`, `aria-describedby` and `aria-invalid`, and a label id for a group: `{(props, labelId) => <Input {...props} />}`. `row` is the settings row, stacked under 520 px.
- A question before something that cannot be undone is `ask()` (`web/lib/core/ask.ts`), drawn by `AskHost`; a message is `toast` (`web/lib/core/toast.ts`), one at a time.
- New kit piece: `components.json` points shadcn at `web/ui`, `web/ui/theme.css` and `web/lib/core/utils`; give the new file one line in `web/ui/index.ts`.

## Legacy CSS and bundles without React
- `web/ui/theme.css` declares `@layer legacy, theme, base, components, utilities`; the old page styles in `web/ui/legacy/` sit in `legacy`, so a utility always wins over an old rule.
- Tailwind's reset applies only inside `.kz-ui` (the React roots and the popup container). `.kz-keep` marks a legacy element inside one that the reset must leave alone.
- The Video page carries no React. Code it shares with the board reaches the Notebook's stores through `window.kzKit` (`web/lib/notebook/kit.ts`, `kit-loader.ts`) instead of importing them.
- A page leaves through `leave()` (`web/lib/core/leave.ts`), which first runs the writers registered with `onLeave`; the Notebook registers its save there.

## How it connects
- [[Conventions and gotchas/Component map]] — which piece to reach for.
- [[Web board]] and [[Notebook]] — what each page does with these layers.
- [[Release and testing]] — `bun run build:web` and the stale-bundle test.

## Watch out
- The desktop app has no `window.prompt()`: ask for text in a kit dialog, as `askCollection()` in `web/lib/icebox/icebox-actions.ts` does (run 2026-11-09-icebox-collections).
- A file's count in `EXEMPT` or a lookup table is a ceiling: a new use fails until the number is raised on purpose, and a file that stops being imperative fails until its line is removed.
- An open Radix layer has `data-state=open`; test for that, not for a role alone.

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
