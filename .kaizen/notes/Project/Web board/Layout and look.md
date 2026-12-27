---
description: Sizes, colour, theme, motion, the shared controls, the page shells and the desktop app's window rules of the board
tags: [project, web-board]
sources: [web/lib/shell, web/boot/boot.ts, web/lib/core/motion.ts, web/ui/legacy, web/ui/theme.css, web/html/board.html, web/html/notes.html, web/html/popup.html, web/popup/popup.ts, web/components/context, web/lib/context, cli/ui-audit.ts, cli/ui-audit.allow.json]
updated: 2026-12-28
---
# Layout and look

Part of [[Web board]]. The side menu and the footer are [[Web board/Side menu and footer]]; a phone's layout is [[Web board/Phone layout]].

## In plain words
How the board looks: its sizes and colours, light and dark, how much it animates, and the buttons, switches and pickers every page shares. Grey is the default look; blue is a choice in Settings. The same look is used by the Notebook and the Video page, and by the desktop app, which adds a few rules for its window.

## What it does
- **One stylesheet under the kit.** The board's own CSS is `web/ui/legacy/board.css`, all inside `@layer legacy`, which the file orders under the Tailwind layers (`legacy, theme, base, components, utilities`), so neither restyles the other. `web/ui/theme.css` maps Tailwind names (`bg-background`, `text-muted-foreground`, `border-border`) onto the board's variables, so light, dark, blue and the motion setting reach React components with no extra code.
- **Tokens** on `:root` in `board.css`: `--row` 28px, `--row-h` 32px, `--ico`/`--ico-s` 14/12px, `--btn-xs`/`--btn-s`/`--btn` 24/32/36px, `--tabbar` 36px, `--pane-h` 24px, `--fs-xs`/`--fs-s`/`--fs`/`--fs-l` 11/12/13/14px, `--gap` 6px, `--padx` 8px, radii `--r-xs` 4px to `--r-l` 12px. `web/ui/legacy/notes.css` carries a copy ("line for line", its own comment says; `cli/notes.test.ts` compares blocks of `notes.css` and `video.html` with `board.css`).
- **Colour.** Monochrome by default: surfaces, ink, `--accent` and `--run` are grey, while `--ok`, `--warn` and `--danger` keep their hue. `:root[data-color=blue]` is the navy palette. `--on-accent` is themed (dark monochrome's accent is near white).
- **Theme, colour, motion and the menu fold are per browser**, in localStorage `kz-theme`, `kz-color`, `kz-motion`, `kz-rail`, applied as `data-theme`, `data-color`, `data-motion`, `data-rail` on `<html>`. `applyStoredLook()` (`web/lib/shell/stored-look.ts`) sets them; it is the whole of `web/boot/boot.ts`, served as `/boot.js` and loaded as a blocking script in the head of the board, Notebook and chat popup shells, so the first paint already has the person's theme. `bootShell()` (`web/lib/shell/appearance.ts`) repeats it when the bundle starts, follows the system theme and the window width, and applies a change made in another tab (a `storage` listener). `setTheme`, `setColor`, `setMotion` and `toggleTheme` are what Settings, onboarding and the menu's sun/moon button call; a change bumps `look` in the shell store and repaints every terminal (`termNow()?.retheme()`).
- **Motion.** `motion()` and `vt()` in `web/lib/core/motion.ts` gate JS motion: `data-motion` when set, else the system's reduced-motion preference; `vt(fn)` runs `fn` as a view transition when motion is on and the browser has them. The CSS rule that removes transitions applies under the OS preference unless `data-motion=full`, and always under `data-motion=reduce`, and covers the `::view-transition-*` pseudo-elements. A card that changes column slides (old and new element share a `view-transition-name`, `web/lib/board/on-state.ts`); menu clicks and Back run inside `vt()` (`web/lib/router/route-store.ts`); `@view-transition{navigation:auto}` crossfades page loads.
- **Computer layout** (641px and up): `body` is a grid of menu, page (`.app`) and a third column, with the footer across the bottom row. `.app` is the one rounded, bordered panel (`--r-l`); the menu and footer sit on the canvas. Page headers (`.app .hdr`), the docked panel's header and the run bar share a 52px rule; a later rule makes the run bar `#rbar` 40px.

## Where it lives
- `web/html/board.html`, `web/html/notes.html`, `web/html/popup.html` — shells: head, `/boot.js`, one stylesheet, `#root`, one bundle. `notes.html` carries `data-kit` on `<html>`. `web/checks/structure.test.ts` holds them free of inline style, script and markup.
- `web/popup/popup.ts` — the chat popup's entry (`kaizen chat`), bundled to `web/dist/popup.js`; it only renders `web/pages/popup/App.tsx` into `#root`. Its CSS is `web/ui/legacy/popup.css`, with its own grey tokens.
- `web/boot/boot.ts` — the blocking head script: `applyStoredLook()`, `fitStandalone()`, then `data-boot` on `<html>`.
- `web/lib/shell/stored-look.ts` — the stored look and the fold rule (`folded()`, `applyFold()`, `WIDE` 1100px, `PHONE` 640px); no imports, tested in `stored-look.test.ts`.
- `web/lib/shell/appearance.ts` — `bootShell()`, the setters, `toggleRail()`.
- `web/lib/shell/shell-store.ts` — `useShell`: `dark`, `min` (menu folded), the Setup row, `look`. `help-store.ts` opens the shortcut list.
- `web/ui/legacy/board.css`, `notes.css`, `popup.css` — the three pages' own CSS; `web/ui/theme.css` — the Tailwind theme, compiled by `bun run build:web`.
- `web/components/context/context-panel.tsx` over `web/lib/context` — the Project context pane (`#context`, opened by `#ctx-open`).
- `cli/ui-audit.ts`, `cli/ui-audit.allow.json` — the measured alignment audit.

## Shared controls
One set on every page; a new control uses these instead of drawing its own. React pieces are in `web/ui` (button, switch, select, dialog, popover, dropdown-menu, tooltip, sheet and more); the legacy classes below still style the old markup.
- **Button** `.btn`: min-height `--btn-s` (32px).
- **Icon button** `.ib` 32px (`--btn-s`), `.ib.sm` 26px, `.ib.xs` 24px (`--btn-xs`).
- **Switch** is `web/ui/switch.tsx`.
- **Select** `.sel`: the bordered field look for selects and inputs.
- **Popups**: every popup, menu, dialog and toast the kit opens is drawn into `#kz-portal` (`web/pages/board/portal.tsx`), which also mounts the board's dialogs (Search, Add a project, the board's forms, onboarding, the file viewer).
- **Measured, not eyeballed**: `bun run audit:ui` starts a scratch board, drives headless Chromium through every screen in light and dark at 1400px and 400px, and flags rows off centre, column edges 1-4px apart, one control class at two heights, and top bars that do not share a centre. Deliberate exceptions, each with a reason, are in `cli/ui-audit.allow.json`. See [[Release and testing]].

## Desktop app
- `applyStoredLook()` adds `html.desk` (and `html.mac` on macOS) when `window.kaizenDesktop` exists; `paint()` in `appearance.ts` calls `kaizenDesktop.titleBar(dark)` when the app offers it.
- Under `html.desk` chrome (buttons, the menu, headers, tabs, menus, chips, labels) is `user-select:none` and pressables use `cursor:default`; `.hdr` and `.rail>.top` are `-webkit-app-region:drag` with their controls `no-drag`; so is `#rbar`.
- `--wco` (the width the window buttons take, from `env(titlebar-area-*)`) and `--wch` (their height) live on `html.desk`; `.hdr` and `#rbar` add `--wco` on the right. A new bar that can reach the window's top right needs the same.
- With a mouse (`(hover:hover) and (pointer:fine)`) every scrollbar is thin and transparent.

## How it connects
- [[Web board/Side menu and footer]] — the menu's fold uses `data-rail` set here.
- [[Web board/Phone layout]] — what the same stylesheet does at 640px and under.
- [[Web board/Settings]] — where theme, colour and motion are chosen.
- [[Notebook]] and [[Web board/Video]] — share the tokens and the menu's CSS.
- [[Conventions and gotchas]] — the React layers (`web/ui` -> `web/components` -> `web/pages`).

## Watch out
- `board.css` has a global `ul{list-style:none;display:flex;flex-direction:column}` for the columns. It also hits lists in rendered markdown; a new surface that renders a list must reset it (`.kaizen/memory.md`).
- The Project context pane sits beside the page only from 1701px (`WIDE` in `context-panel.tsx`); `@media(max-width:1700px)` in `board.css` makes it a fixed panel over the page, and a window that narrows past that closes it. `body.paged` hides it and its button on every page but the Board, and the phone block hides `#ctx-open`.
- `video.html` is still a whole page with its own copy of the tokens, menu CSS and theme script (`window.setTheme`, `setColor`, `setMotion`): a change to the shared look is made there too, and `cli/notes.test.ts` fails when the copies differ.
- Headless Chromium cannot emulate hover or pointer media, and has no window-controls overlay: test the scrollbar rules by injecting them unwrapped, and set `--wco`/`--wch` by hand.
- `fitStandalone()` (an installed iOS app) adds `maximum-scale=1,user-scalable=no` to the viewport and blocks `gesturestart`; see [[Web board/Phone layout]].

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
