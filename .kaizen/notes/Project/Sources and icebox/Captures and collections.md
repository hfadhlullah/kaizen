---
description: Items you add to the icebox yourself: kinds, tags, collections, snooze, link previews and their pictures, and the icebox verbs in the terminal
tags: [project, sources]
sources: [cli/sources.ts]
updated: 2026-12-28
---
# Captures and collections

Part of [[Sources and icebox]].

## In plain words
Anything you type or paste into the icebox yourself: a client's ask, something you found, a link. Each gets a kind, a few tags and, when you want, a collection to sit in. A link shows its page title and picture, and an item can be put to sleep until a later day.

## What it does
`capture()` in `cli/sources.ts` stores a hand-typed item as `source: "manual"`, deduped by the same row key as gathered items. It checks kind, collection, tags and duplicates first, then reads the first http(s) link (`linkIn`, `readLink`), then writes through `addRow()` (as `addItem()` does).

## Where it lives
- Item fields (all optional, no migration): `kind` (`client` | `finding` | `people`, labels in `KINDS`), `sorted` (`me` | `agent` | `ai` | `rules`; `rules` reads as unsorted), `board`, `tags` (max 8 × 24 chars, lowercase, `cleanTags`), `snoozed` (local `YYYY-MM-DD`), `link` (`{ url, title?, summary?, image? }`).
- Kind: `kindOf(item, boards)` returns a chosen kind, else the rule (`ruleKind`: client collection → client, social source → people, other gathered → client, manual → finding), worked out again on each read. `ingest()` stores the rule kind with `sorted: "rules"`.
- Collections ("boards" in the code) live in `boards.json` beside the icebox (`readBoards`, `saveBoard`, `removeBoard`); one marked `client` is the client's name and makes its items Client. `removeBoard` moves the collection's items back to the Inbox (deletes `board`) before dropping it.
- Link previews: `readLink()` keeps the page's `og:title`, `og:description` and an https `og:image` (`imageOf`) as `link.image`, read through `fetchText(..., "html")` (public https only); with a Firecrawl key, `scrape(url, { formats: ["summary"] })` from `cli/research.ts` supplies title and summary. A block page (`BLOCKED`: "Blocked", "Just a moment"…) is dropped.
- Reddit answers a plain fetch with a block page: `redditPost()` gives a post its share-preview picture and a slug title at once; after the save `mediaLater` (`cli/web.ts`, one browser read at a time) has the kaizen browser read the post's own pictures (`redditMedia` in `cli/browser.ts`) and stores them with `setLinkMedia`.
- Changes: `editItem` (own `manual` items only: write-back finds a gathered row by its text), `setKind`, `setTags`, `setBoard`, `snooze` (`snoozeUntil`: `1d`/`1w`/`1m`/date, future, ≤ 1 year; waiting items only), `unsnooze`; `isSnoozed(item, now)` needs no write when the date passes.
- `promote()` labels own items "Your note" and drops the outside-text line only when every picked item is the user's; a chosen kind and any collection go in as one `Kind: … · Board: …` line.
- Terminal: `kaizen icebox add|edit|kind|tag|board|snooze|unsnooze|boards` (text only from `--file`, stdin, or typed words; never built by an agent on the command line; `CLAUDECODE`/`KAIZEN_RUN_ID` mark a given kind `sorted: "agent"`).
- Route `/icebox` ops `add` (kind, board, client, tags, files), `edit`, `kind`, `tag`, `board`, `snooze` (`until`), `unsnooze`, behind the same `strict()` guard; `GET /sources` adds `kind`, `sorted`, `asleep` per item and a `boards` list. The board drops `asleep` items from the list, its count, Swipe and the side-menu number.

## How it connects
- ChatGPT giving a capture its kind and tags a few seconds later: [[Sources and icebox/AI sorting]].
- The capture box, the collection picker and the cards that draw the preview picture: [[Sources and icebox/Icebox page]].

## Watch out
- The duplicate check runs before the link is read, so a duplicate spends no Firecrawl credit (comment in `capture()`).
- A link the owner dropped in alone stays Finding even after an AI sort: `kindOf` returns `finding` for `sorted: "ai"` on a bare link; only a person or an agent picking another kind changes it. Tags still apply.
- `setLinkMedia` replaces a title only while it is generic (empty, "reddit", or the slug title), and leaves alone an item someone removed meanwhile.
