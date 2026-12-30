---
description: The board at phone width: the bottom tab bar, the phone header, the phone Home and Runs pages, the status button, haptics and the installed app's fit
tags: [project, web-board]
sources: [web/components/phone/phone-home.tsx, web/lib/phone/phone-home.ts, web/lib/phone/phone-store.ts, web/components/phone/haptic.tsx, web/lib/phone/sheet-swipe.ts, web/components/board/status-strip.tsx, web/lib/board/strip.ts]
updated: 2026-12-30
---
# Phone layout

Part of [[Web board]]. Split from [[Web board/Layout and look]] on 2026-12-28.

## In plain words
What the board does on a phone. The side menu becomes a bar of tabs along the bottom: Tasks, Home, Search, Chat and Terminal. Home lists your computers, the tasks that moved last and your plan usage. The Board is for a computer; a phone asking for it lands on Home. The Icebox opens from Search. Every button is big enough for a finger. Every tap gives a small tick you can turn off in Settings.

## What it does
- **Phone means 640px and under** (`PHONE` in `web/lib/shell/stored-look.ts`, `isPhone()` in `web/lib/core`, and the `@media(max-width:640px)` blocks of `web/ui/legacy/board.css`). There is no separate phone page: the same App and stylesheet rearrange. 640 itself is a phone everywhere: Tailwind compiles `max-[640px]` to "under 640", so `cli/build-web.ts` rewrites it to `max-width:640px`; before that a window exactly 640 wide drew half of each layout.
- **Bottom tab bar.** The menu (`.rail`) becomes a row in the page flow (`order:2`), not a fixed bar, and owns the bottom safe-area inset. CSS `order` gives Tasks, Home, Search, Chat, Terminal. The computer's Board, Tasks and Icebox items, the Projects heading row and list, the footer (`#foot`), the context button and the bottom row's icon buttons are hidden; so is Settings in the bar, and the logo and theme toggle. The phone-only items carry class `ponly` in `web/components/shell/rail.tsx`.
- **Which page.** `resolveView()` (`web/lib/router/route-rules.ts`) sends a phone asking for the Board to Home; the Icebox has its own phone list and swipe view, opened from Search. A phone's Home is the phone Home page (`phomev`), Chat is its own view (`?view=chat`), and `?view=device` is the Runs page. A task, and a phone's run workspace, light the Tasks tab (`litItem`).
- **Phone Home and Runs** (`PhonePage` in `web/components/phone/phone-home.tsx`, inside `#phome`; rules in `web/lib/phone/phone-home.ts`, tested in `phone-home.test.ts`). Home: one card per workspace with an agent open, those asking first (`agentGroups`); "Kaizen on your Tailnet", this computer first with its projects and run counts (`homeStats`), then the others that run kaizen (`GET /boards`, `loadBoards`), two devices shown and the rest behind Show more (`shownDevices`; the rows are `web/components/phone/device-row.tsx`, shared with the footer's switch); "Tasks", the twelve runs that moved last (`recentRuns`); "Usage". Runs: a "Search and filter tasks" button to the Tasks page, then Needs you, Working, Not started and Done, Done folded (`runGroups`). The line under a row is what it waits on, else its stage and age (`subline`). Detail of Home's cards and phone setup: [[Web board/Home, chat and phone]].
- **The header** on a phone is one row: a 20px title and at most one action. On the Runs page New task is a round 40px `+`; Home's New chat gets the same shape. In a run workspace or on the Terminal page, a visible terminal hides the tab bar; the header's menu button (`#phone-menu`, `toggleMenu()`) brings it back (`body.phone-menu-open`), and any navigation resets that. A workspace's header names its project, then the run or branch (`setTitle(title, project)` from `showRunView()` in `web/lib/run/workspace.ts`).
- **Simple or Full.** The switch is beside the title of phone Home (`#uiswitch`). See [[Web board/Simple view]].
- **Pickers.** A page only a phone draws uses `NativeSelect` (`web/ui/native-select.tsx`), which opens the phone's own picker (the New sheet's workspace). Everything else keeps `Select`.
- **Sizes.** Buttons and fields are 40px on a phone: `--btn-s` and `--btn-xs` are both 40px there (the token blocks of `web/ui/legacy/board.css`, `notes.css` and `web/html/video.html`), and the shared controls that carry a size of their own (`IconButton`, `Chip`, `Segmented`, `SelectTrigger`, menu and list rows) have a `max-[640px]` one. A switch, a checkbox and the "?" keep their look and widen only the area that takes the tap (a `before:` box).
- **Tabs.** In a workspace, the Home window and the Terminal page the tabs scroll in a strip of their own, so + stays on screen, and only the tab shown has a ×. Over three tabs (`FEW_TABS`), `TabMenu` (`web/components/shared/tab-menu.tsx`) adds a button with the count that lists every tab by its whole name, and a workspace's Run app moves into the + menu. Tabs that share a name are numbered (`numbered()` in `web/lib/shared/numbered.ts`).
- **Status button.** The board's status chips (`StatusStrip`, in `.ftr` under the cards) are hidden on a phone; `StatusButton` (`#fbtn`, in the header) opens the same chips in a popover. `stripChips()` (`web/lib/board/strip.ts`): one chip per status that has cards, Running always, then Archive N or Back to board; a click filters to that status. `stripDot()`: an amber dot while a run waits, an accent dot while a filter or the archive is on. Neither shows in Workspaces mode.
- **Run panel as a sheet.** On a phone the run panel is a bottom sheet over the workspace. `web/lib/phone/sheet-swipe.ts` decides a close: a drag down of more than 100px, or a flick (30px in under 250 ms), or a tap outside; it stays on touch events because the drag has to cancel the browser's scroll. `web/pages/board/panel.tsx` binds it.
- **Haptics.** `Haptic` (`web/components/phone/haptic.tsx`, mounted in the portal) ticks on every trusted tap of a button, link, summary, label, select or checkbox on a phone: `navigator.vibrate(8)` where it exists, else it toggles a hidden iOS switch checkbox through its label. `kz-haptic` = `off` in localStorage turns it off (Settings).
- **Installed app.** Under `display-mode:standalone` the body is fixed to the top at `100dvh` with `overscroll-behavior:none`, and safe-area padding applies on phones and in standalone at any width. `fitStandalone()` stops pinch zoom and, on iOS, scrolls back to the top on resize.

## Where it lives
- `web/components/phone/phone-home.tsx` — the Home and Runs pages.
- `web/lib/phone/phone-home.ts` — their rules, no DOM.
- `web/lib/phone/phone-store.ts` — `usePhone` (which page, the tailnet, usage); `openPhone("home")` reads `/phone`.
- `web/components/phone/haptic.tsx` — the tap tick.
- `web/lib/phone/sheet-swipe.ts` — when the run sheet closes.
- `web/components/board/status-strip.tsx`, `web/lib/board/strip.ts` — the status chips and the phone's button (`strip.test.ts`).
- `web/ui/legacy/board.css` — every phone rule, in `@media(max-width:640px)` blocks.

## How it connects
- [[Web board/Side menu and footer]] — the same `Rail` component and router.
- [[Web board/Home, chat and phone]] — phone setup, the phone Home's agent cards and sheets.
- [[Web board/Tasks]] — the Tasks tab opens the task list; a task has its own phone screen.
- [[Web board/Terminals]] — the terminal on a phone, its keys and paste.
- [[Web board/Layout and look]] — tokens and theme.

## Watch out
- A row that scrolls sideways inside a column that scrolls down needs `shrink-0`: `overflow-x-auto` lets it shrink to nothing. The Icebox's row of collections was 2px tall on a phone that way.
- The hidden iOS switch's label stops its synthetic click from propagating: a window listener would read it as a tap outside a sheet and close the sheet on every tap (comment in `haptic.tsx`).
- The tab bar is in the flow, so a fixed panel must leave room for it itself: the context pane's phone rule stops `calc(56px + env(safe-area-inset-bottom))` short of the bottom.
- The route id for the Runs page is still `device`, and its header title is "Tasks" (`TITLES` in `route-rules.ts`).
- Order in the bar is CSS only; several older `order` rules for the same items remain earlier in `board.css`, and the last one wins.

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
- Tasks and Icebox headers (2026-12-28): the title and one project picker on one line, no wider than its words. "Showing all" is not on Tasks at any size, because that list never read it. On a phone the Tasks row puts its age in the small line and Mark done is a tick button; no row is painted as the keyboard's.
