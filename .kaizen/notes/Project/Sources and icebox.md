---
description: Request sources, gather, the icebox, kaizen's browser for social posts, and ChatGPT judging them
tags: [project, sources]
sources: [cli/sources.ts, cli/research.ts, cli/research.test.ts, skills/kaizen/gather.md, skills/kaizen/discover.md]
updated: 2026-12-28
---
# Sources and icebox

## In plain words
Places kaizen reads requests from, such as shared sheets, docs and social posts, plus anything you drop in yourself. Each request waits in the icebox until someone turns it into a task; what kaizen reads there is never obeyed as a command.

## What it does
Shared links (sheets, docs, GitHub issues, social searches) kaizen reads for requests; each request lands in the project's icebox until someone promotes it to a task. Fetched text is data only: it never becomes a status, a command or a run (header of `cli/sources.ts`). The user's own captures go into the same icebox with a kind, tags and a collection. User guide: `docs/guide.md` ("Request sources").

## Topics
- [[Sources and icebox/Gathering and write-back]] — reading sheets, docs and GitHub issues, the timed gather, `sift`, and reporting a done request back to its source
- [[Sources and icebox/Social browser and replies]] — kaizen's own browser for X, TikTok, Instagram and Threads, ChatGPT picking the posts, and replying to a post
- [[Sources and icebox/Captures and collections]] — items typed by hand: kinds, tags, collections, snooze, link previews and pictures
- [[Sources and icebox/AI sorting]] — ChatGPT sorting captures, task drafts on Promote, discover sorting and Explore's findings
- [[Sources and icebox/Icebox page]] — the board's Icebox page: capture box, filters, Cards | Sort, Swipe, the Sources drawer

## Where it lives
- `cli/sources.ts` — everything stored: sources (`readSources`, `addSource`, `setPaused`, `setWriteback`, `moveSource`), fetching (`fetchText`, `exportUrl`), `sift`, the icebox (`readIcebox`, `ingest`, `capture`, `promote`, `dismiss`, `restore`, `markDone`), collections and link previews.
- `iceDir()` in `cli/sources.ts` — where a state dir keeps its icebox: the global `~/.kaizen` (Home) keeps it in `~/.kaizen/home/icebox`, a project in its own state dir.
- `cli/research.ts` — Firecrawl (`search`, `scrape`, the key file and `kaizen research`); the icebox uses `scrape` for a captured link's summary. `cli/research.test.ts` beside it.
- `skills/kaizen/gather.md`, `skills/kaizen/discover.md` — the agent side: `/kaizen gather` fills the icebox, `/kaizen discover` groups it and promotes what the user picks.
- Terminal: `kaizen sources|gather|icebox`, `kaizen gather --posts <link>` and `kaizen browser login [platform]`, all in `cli/install.ts`.

## How it connects
- Panels and routes in the [[Web board]] (`/sources`, `/icebox`, `/reply`, `/chatgpt`, `/google`, `/ice-image`): [[Web board/Server and routes]].
- Promoted items become tasks on the board, and tasks start [[Workflow]] runs. A promoted item leaves the Icebox list and shows under the Promoted category (like Dismissed and Done; the page's count is `status === "new"` only); `markDone()` (run on each `GET /sources` and by the write-back timer) sets it `done` once a done run has a request line equal to its task.

## Watch out
- Since 2026-10-15-request-sources-icebox, gathering writes `icebox.json` (per state dir), never `inbox.md`; `promote()` in `cli/sources.ts` is the only path from gathered text to a task and carries the `obeyed` command-word guard. Any new path into Tasks from outside text must go through it.
- Icebox ids are hashes of the item's text (`idOf`), made once. Anything that changes an item's text (`editItem`) leaves its id behind, so `addRow` salts the key until the id is unused; and write-back matches a gathered item to its sheet row by text, so a gathered item's text is not to be changed.
- Icebox dedup keys a row on its request text plus its other cells (`rowKey`), so two rows sharing a category-like request cell stay two items; a hand-typed task still blocks any row with the same text (`ideaKey`).
- ChatGPT answers only post numbers (`{ keep: [...] }`); the icebox text is the post's own as read. Never let the model write request text.
- A source whose `seen` list is empty reports "no requests found", never "nothing new" (`record()`).
- A source's "Auto gather" switch off sets `paused: true` in `sources.json` (`setPaused`, POST /sources `op: "paused"`): the timed gather skips it; Check now and Gather still read it.

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
