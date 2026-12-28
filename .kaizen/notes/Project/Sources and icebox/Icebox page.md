---
description: The board's Icebox page: capture box, search and filters, Cards | Sort, Swipe, item menus and the Sources drawer
tags: [project, sources, web-board]
sources: [web/pages/icebox-page.tsx, web/components/icebox, web/lib/icebox]
updated: 2026-12-28
---
# Icebox page

Part of [[Sources and icebox]].

## In plain words
The page where you throw things into the icebox and sort them out: a box to type in, a search box, your collections, and your items as cards or as a fast list. Swipe shows one waiting request at a time to keep or dismiss. The places kaizen reads from sit in a drawer at the side.

## What it does
`web/pages/icebox-page.tsx` draws the page from `GET /sources`, filtered by `deriveIce` (`web/lib/icebox/icebox.ts`), and sends every action through `web/lib/icebox/icebox-actions.ts` to `/icebox`, `/sources`, `/reply`, `/chatgpt` and `/google`.

## Where it lives
- `web/pages/icebox-page.tsx` — `IceboxPage` shows only while the route's page is `icebox` (`useRoute`); the Board App draws it into `#icev` inside `Once page="icebox"` (`web/pages/board/pages.tsx`). The view is named `sources` (`?view=icebox` is its address, `web/lib/router/route-rules.ts`) and is in `AREA` in `web/pages/board/views.ts`, so the run panel closes as it does for Tasks. The project pickers and the `body.ice` class are the board's.
- `web/components/icebox/` — the pieces: `capture-box`, `request-row`, `request-card`, `request-phone-row`, `request-detail`, `request-actions`, `request-badges`, `request-images`, `promote-form`, `reply-box`, `request-menu` (a card's ⋯: every action, so a card never changes under the pointer), `request-choices` (the Kind and Collection lists), `kind-label`, `board-chip`, `snooze-menu`, `choice-menu`, `collection-dialog`, `bulk-bar`, `swipe-deck`, `source-drawer`, `source-card`, `source-form`, `service-chip`, `favicon`; `icebox.test.ts` renders them. Shared pieces (`Picker`, `Segmented`, `Pager`, `ConfirmDialog`, `MicButton`) come from `web/components/shared`.
- `web/lib/icebox/` — `icebox.ts` (types, `deriveIce`, `catOf`, `searchText`, `deckOf`, `stepPast`, `faviconUrl`, `linkImage`, words), `icebox-actions.ts` (requests and toasts), `icebox-store.ts` (Zustand page state), `icebox-view.ts` (clicks), `use-icebox.ts` (data), `use-ice-keys.ts` (keys), `use-card-drag.ts` and `use-row-swipe.ts` (gestures); `swipe.test.ts`.
- Data: `refreshIce()` in `use-icebox.ts` runs only while the page is `icebox`: one request at a time, a stale answer dropped, refetched when the server store's `changed` slice moves, on every `/state` change (`onState`) and when the "Showing" picker changes (`useShown`).
- Header: the waiting count, a search box (`store.q`, matched against `searchText`: words, notes, link, tags, collection, project; `/` focuses it, Escape clears), and the `Sources · n` button that opens the drawer.
- Store: filters, view (`kz-ice-view` per browser), checked items, open item, the capture text, files and picked collection, the add-source draft. The cursor (`cur`) is the row `j`/`k` walk and the row whose actions show.
- Keys: `web/pages/board/keys.ts` calls `iceKeys(e)` first while the view is `sources`; it leaves keys to a text field or an open Radix popup (`data-state=open`). `j`/`k` walk, `o` opens, `x` checks, `p` promotes, `d` dismisses, `h` snoozes a week; in Swipe the arrows decide and `z` undoes (header of `use-ice-keys.ts`).
- Swipe (`store.swipe`, `swipe-deck.tsx`, `use-card-drag.ts`): one waiting request at a time from the same filtered list as the page (`deckOf`); a drag, arrow keys or buttons post `promote` / `dismiss` per item; Undo restores only the last dismiss (a promote already made a task); skip only reorders this session. The daily streak is `localStorage` `kz-ice-streak:<dir|all>`.
- Capture box: saves to the board's project, else the picked one (`cap.dir`), else the one shown, else the first; a collection picked for another project never goes along. Its picker's *New collection…* asks through `pickCaptureBoard`, and its × calls `removeCollection` after a confirm.
- Dialogs: `collection-dialog` and `confirm-dialog`, asked as promises from `icebox-actions.ts` (`askCollection`, `askConfirm`) and drawn by the page from `store.ask`.
- Pictures: `favicon.tsx` draws the four social platforms from sprite marks (`b-<platform>`) and asks other hosts for their own `/favicon.ico` (`faviconUrl`, Google's static host for Sheets and Docs) without a referrer; `request-card.tsx` draws a link's preview picture (`linkImage`).
- Dictation: `MicButton` in `capture-box.tsx` and `reply-box.tsx`; the page stops dictation when it unmounts (`stopDictation`).
- Styles: Tailwind in the components; the legacy rules left are `#icev` and `body.ice .hdr #showc` in `web/ui/legacy/board.css`. Kind colours are theme names (`text-kind-client|finding|people`).

## How it connects
- What the server stores and checks for each action: [[Sources and icebox/Captures and collections]], [[Sources and icebox/Gathering and write-back]], [[Sources and icebox/Social browser and replies]].
- Routes: [[Web board/Server and routes]].

## Watch out
- A phone never reaches this page: `resolveView` (`web/lib/router/route-rules.ts`) sends `sources` to Home on a phone. The phone rows, swipe-by-drag and the swipe deck are kept (`request-phone-row`, `use-row-swipe`, `swipe-deck`); a narrow window on a computer still draws `RequestPhoneRow` (`useNarrow`).
- The Sources drawer stays shut until asked for (`srcShow`), even with no sources; the empty Icebox then says what it is for and offers Add a source, which opens the drawer. Its add form is `srcAdd`.
- `deriveIce` returns the filters as they hold (an unknown collection, category or source cleared); the page writes them back, so a filter that comes back later does not reapply. The *Inbox* chip is `INBOX` (`"\ninbox"`, never a one-line name).
- Bulk actions, `j`/`k` and select-all act on the current page only (`store.order`); Swipe covers every filtered request (`store.deck`).
- Instagram and Threads serve `/favicon.ico` with `Cross-Origin-Resource-Policy: same-origin`, so the board cannot load them as `<img>`; that is why the social platforms use bundled marks. (2026-10-15-source-favicons)

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
- Cards or List on a phone too (2026-12-28): the same saved view (`kz-ice-view`), two columns, the switch on the first line. An item opened from its card returns to the cards when closed (`fromCard` in `icebox-view.ts`), at every size. Swiping rows is List only.
