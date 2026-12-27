---
description: The Settings page itself: its pages and sidebar, how a row is drawn, saved, scoped and searched, and which note holds each page's detail
tags: [project, web-board]
sources: [web/pages/settings-page.tsx, web/lib/settings/settings.ts, web/lib/settings/settings-store.ts, web/lib/settings/settings-actions.ts, web/lib/settings/panel-settings.ts, web/components/settings/settings-nav.tsx, web/components/settings/settings-item.tsx, web/components/settings/setting-row.tsx, web/components/settings/stepper.tsx, web/components/settings/settings-scope.tsx, web/components/layout/page-frame.tsx, cli/settings.ts, cli/config-values.ts, cli/research.ts, cli/research.test.ts]
updated: 2026-12-28
---
# Settings

Part of [[Web board]].

## In plain words
The Settings page: a list of pages on the left and one page of switches and choices on the right, with a search box and a choice between settings for all projects and settings for one project. This note covers how the page works as a whole; agents, skills, the phone, dictation and updates each have their own note, linked at the end.

## What it does
**The page.** `web/pages/settings-page.tsx` draws it in `PageFrame` (`web/components/layout/page-frame.tsx`: a sidebar plus a card; `SettingsLoading` is the same frame as a skeleton). The sidebar is `SettingsNav` (`web/components/settings/settings-nav.tsx`): Back to app (`#sback`), the search box (`#sq`; Ctrl+F focuses it while the page shows, Esc clears it, or closes the panel when empty), the scope picker, and the pages in four groups with an icon tile each (`Tile`). Laid out after macOS System Settings (run `2026-11-13-settings-macos-layout`). On desktop widths `body.setv` (set by the router for the settings view, `web/lib/router/route-rules.ts`) hides the rail and the panel's own header and footer (`web/ui/legacy/board.css`).

**The page map** is `SETTINGS_NAV` in `web/lib/settings/settings.ts`, read 2026-12-28: App (General, Appearance, Notifications, Keyboard & Dictation, Terminal), Agents (Agents, Models, AI Accounts, Skills), Workflow (Runs, Approvals, Auto-fix, Orchestration, Automations, Git), Connections (Integrations, Phone with id `mobile`, Brain, Backup). `PLACES` and `placeOf(key)` put each key of `cli/settings.ts` on a page and subsection (an unplaced key falls to General → Other); `SUB_ORDER` fixes the subsection order (General: Updates, Storage, Folders, App; Keyboard: Shortcuts, Dictation); `pageId()` resolves the old `?page=voice` and `?page=shortcuts` to `keyboard`. The map is page-only: `group` in `cli/settings.ts` still decides scope and the TUI's headings. `web/lib/settings/settings.test.ts` checks that every setting lands on a real page and that every tile's icon exists in `web/components/shell/sprite.tsx`.

**One page at a time.** `shownPage()` picks it: the page picked if it has a match, else the first match while searching, else nothing on a phone (the list of pages). `pickPage()` in `web/lib/settings/settings-actions.ts` keeps it in the store and in `?view=settings&page=` with `replaceState`, so Back to app leaves in one step. Each page has a header with a large tile, the About bar (`UpdateBar`) on General, then its sections (`SettingsSection`). A phone starts on the page list and each page has a Settings back row.

**Rows.** Every row of a page is an `Item` (`id`, `kind`, lowercase search words `q`, a `ref`) built by `genericSections` and `pageSections` in `web/lib/settings/settings.ts`; `web/components/settings/settings-item.tsx` draws it by kind, so a new kind of row is a case there and a branch in `pageSections`. `filterSections` narrows by the search words. A save posts, toasts and reads the whole page again; React keeps the DOM, so focus, an open select, typed text and an open agent row survive it. `ask()` (`web/lib/core/ask.ts`) replaces `confirm()`: `if (!(await ask({...}))) return`.

**Loading.** `loadSettings()` in `web/lib/settings/settings-store.ts` asks ten routes at once (`Promise.all`): `/settings?scope=`, `/google`, `/research-key`, `/agent-prefs`, `/accounts`, `/skills`, `/automations`, `/cleanup`, `/backup`, `/brain` (`/automations` and `/cleanup` are per project and carry the page's `x-kz-dir` header). The store (Zustand) holds that answer, the scope, the page, the search, the browser's own choices (`prefs`), and what a redraw must not lose (`local`, `openAgents`, `draft`, `typed`).

## Where it lives
- `web/pages/settings-page.tsx` — the page; `web/components/settings/` — its parts (`settings-nav`, `settings-scope`, `settings-section`, `settings-item`, `setting-row`, `stepper`, `browser-row`, and one file per special page).
- `web/lib/settings/settings.ts` — the rules (page map, `controlOf`, sections, search, `shownPage`); `settings-store.ts` — the state and the load; `settings-actions.ts` — every request the page makes.
- `web/lib/settings/panel-settings.ts` — `openSettings()`, the only part the board's panel runs.
- `cli/settings.ts` — the list of settings (`SETTINGS`), `listSettings`, `setSetting`, `resetSetting`; also the TUI's settings screen.
- `cli/config-values.ts` — reading and writing one dotted key in a config file while keeping its comments (`lineOf`); shared by Settings and the launch defaults without a state/settings import cycle.
- `cli/research.ts` — the Firecrawl key behind `kaizen search` / `kaizen scrape` and its Settings row; `cli/research.test.ts` runs it against a stand-in Firecrawl.
- Routes: `GET /settings?scope=<state dir>|all` and `POST /settings {key, value, scope}` or `{key, scope, reset: true}` in `cli/web.ts`; the POST goes through `strict()` (see [[Web board/Server guards and hosts]]).

## Rows, scope and search
- Controls (`controlOf()` in `web/lib/settings/settings.ts`, drawn by `web/components/settings/setting-row.tsx`): a `Switch` for on/off, joined segments for the preset, all-number lists and short lists (at most 5 options, 32 characters together), and a `Stepper` (`‹ value ›`, ids `<id>-prev`/`<id>-next`, `web/components/settings/stepper.tsx`) for every other choice. A stepper row saves 300 ms after the last click (`delay={300}`); ←/→ press its arrows and the group is named by its row's label (`aria-labelledby`). A row shows the picked value at once from the store's `local` map and the server's answer replaces it.
- Option names: a row's `labels` (from `PLAIN` in `cli/settings.ts`) are what its options are called on the page (`optionText`); the saved value is still the key, so choosing "One session" writes `runner: lite` (run 2026-11-16-quick-wins).
- Scope ("Settings for", the kit's `Select` in `web/components/settings/settings-scope.tsx`, not a native select, so it follows the theme): All projects edits `~/.kaizen/config.yml`, a project edits its own `.kaizen/config.yml`. The page always opens on All projects (`openSettings` resets `scope`), so a project's own settings are picked on purpose; changing it never moves the board. The server resolves the scope with `settingsScope` in `cli/web.ts`: an unknown project is 404, and a reset is refused unless the scope is a project. `resetSetting` removes the key and only the comment lines the defaults carry for it, and refuses a Board-group setting. Rows carry `own` (project scope: a Reset link). Without a scope, `listSettings`/`setSetting` resolve from the cwd (the TUI).
- A row whose `idle` reason is set (from `when` in `cli/settings.ts`) is drawn dimmed (`Field` `dim`), still clickable, the reason appended to its hint (`rowHint`).
- Phone search: on a narrow screen, while the search box is being typed in, `shownPage` returns no page, so the list stays (narrowed to matching pages) instead of opening the first hit and hiding the box; a tapped page button blurs the box first, since a tapped button takes no focus on iOS (run 2026-11-13-phone-settings-search).
- `GET /settings` also sends `projects`, `windows`, `phoneUrls` (the saved `.ts.net` hosts) and, while ChatGPT is connected, turns `sources.model` into a list of the plan's models.

## Smaller pages and rows
- Runs → Workflow has `explore.enabled` (off by default), a project/global switch independent of the installed core skill; `/agents` returns the resolved Explore default and the Run form can override it for one launch.
- Integrations → Icebox: `sources.model` / `sources.effort` are the ChatGPT model and effort for the icebox; `listSettings` marks the ChatGPT rows idle ("No effect until ChatGPT is connected in the Icebox") while it is not connected. See [[Sources and icebox]].
- Integrations → Research holds the Firecrawl key: a password field with Save, then Test (one search credit) and Remove. `GET`/`POST /research-key` (`cli/research.ts`; POST `{op: "save", key}`, `{op: "remove"}` or `{op: "test", key?}` under `strict()`) always answers `keyStatus()` (`set`, `source`, `hint`: the last four characters, never the key); a failed test answers 200 with `error`, so the page shows Firecrawl's reason. With `FIRECRAWL_API_KEY` in the board's environment the field is disabled and that key wins. Per user, so no scope.
- Brain and Backup pages: rows in `web/components/settings/brain-row.tsx`, `backup-rows.tsx` and `backup-setup.tsx` (first setup: a place, then the password) over `GET`/`POST /brain` and `/backup` (POST under `strict()`). See [[Brain and backup]].
- Automations and Orchestration pages: see [[Web board/Server and routes]].
- Tasks use the configured workflow agent, account, model and permissions; a task's own first-proposal gate is kept on its run and changes no saved setting. See [[Web board/Tasks]].

## How it connects
- [[Web board/Settings agents and accounts]] — the Agents, Models and AI Accounts pages.
- [[Web board/Settings skills]] — the Skills page's Kaizen tab: bundled skills, Repair, Desktop control, REA, the desktop app's setup.
- [[Web board/Skill store]] — the Skills page's My Skills and Find skills tabs.
- [[Web board/Settings phone and dictation]] — the Phone page's WhatsApp bridge, and Keyboard & Dictation.
- [[Web board/Updates and restart]] — the About bar, What's New and automatic updates on General.
- [[Web board/Home, chat and phone]] — the phone connect card and first-run onboarding, which saves through `POST /settings`.
- [[CLI/Settings and config]] — the same settings from the terminal.

## Watch out
- Settings fills the docked panel, but the page is React. `openSettings()` in `web/lib/settings/panel-settings.ts` only puts the panel in order (it sets the panel store: title, no head, no tabs, no footer, body `settings`; stops dictation and the card terminal) and calls `loadSettings(fresh, stale)`. Coming from another page (`fresh`) it drops typed-but-unsaved keys and secrets (`typed`), resets the scope to All projects and shows the skeleton until the fetch answers. `stale()` compares `pageGen`, so a slow answer after leaving never paints. The header's tab strip is emptied through the panel store, never cleared as DOM.
- A regex that skips a block with `(?:[ \t]+.*\n)*?` backtracks for seconds on a long commented config when the key is absent (`agentConfig`); write it `(?:[ \t][^\n]*\n)*?`. `agentChoices` runs it once per installed agent, so on a slow pattern every `/onboarding` read stalled the whole board.
- Dropdowns (run 2026-11-13-select-dark-options): a native `select.sel` takes the page `color-scheme` and its options get their own colours in `web/ui/legacy/board.css`; without that, options inherited a white text colour and showed white on white in dark.

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
