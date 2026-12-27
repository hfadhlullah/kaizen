---
description: Reading sheets, docs and GitHub issues into the icebox (fetching, sift, the timed gather) and reporting a done request back to its source
tags: [project, sources]
sources: [cli/sources.ts, cli/writeback.ts, cli/google.ts]
updated: 2026-12-28
---
# Gathering and write-back

Part of [[Sources and icebox]].

## In plain words
How kaizen reads a shared sheet, a doc or a list of GitHub issues and finds the requests in it, and how it marks a request as done at the place it came from once the work is finished. Writing back to a sheet needs your own Google sign-in, set once in Settings.

## What it does
`gatherSource()` in `cli/sources.ts` fetches a source's export (`exportUrl`, `fetchText`), `sift` picks the request rows, and `ingest` adds the new ones to the icebox. `writeBacks()` in `cli/writeback.ts` reports each done item to its source when that source's write-back switch is on.

## Where it lives
- `cli/sources.ts` — `exportUrl` (which export a link gets, and its kind), `fetchText` (the fetch, public hosts only: `checkUrl`, `resolvesPublic`), `sift` / `split` (rows to items), `record` (what the source card says after a gather), `gatherAll`, `gatherDirs`, `due` (the timed gather).
- Pictures: an icebox item's `images` (https links, max 4, `pics`) sit outside its dedup key; sheets read them from `htmlview` by row number (`imagesUrl`, `sheetImages`), docs from the html export by line (`docImages`), agents and `--posts` pass `img <url>` tokens in notes (`takeImages`). Google image links expire (403 later), so the board never opens a kept link: `GET /ice-image?dir&id&i` (`cli/web.ts`) reads the source again via `freshImages` and redirects to the fresh one.
- `cli/writeback.ts` — `writeBacks()`, run by a timer in `cli/web.ts` beside `markDone` (page loads only read). It reports each done item (`run`, `row` kept by `ingest`) when `Source.writeback` is on: GitHub via `gh issue close --comment` (args as an array), sheets via the Sheets API (re-reads the row and compares its text first, finds or adds the `Status` header). `written` / `writeError` live on the item; failures retry, successes never repeat.
- `cli/google.ts` — Google OAuth with the user's own Desktop client (`~/.kaizen/google.json`, 0600), set in Settings → Google; `sheets()` is the one Sheets API call. Routes `/google`, `/google-callback`.

## How it connects
- Social sources are not fetched here: [[Sources and icebox/Social browser and replies]].
- The source cards, their switches and Check now: [[Sources and icebox/Icebox page]].

## Watch out
- Social sources (x/twitter, tiktok, instagram, threads hosts, `socialOf`) are never fetched: `gatherSource` records `AGENT_ONLY` and the agent fills them through `kaizen gather --stdin`. `kaizen gather` therefore exits 1 whenever a project has one.
- A `github.com/<owner>/<repo>/issues` link is read from the public API (`exportUrl` kind `github`, `fetchText(..., json)`): open issues, pull requests dropped, notes `#n · link` only so an edited body is not a new item. Private repos answer 404; the 60/h unauthenticated limit answers 403 (shown as the sign-in note).
- `sift` recognises a sheet header by shape (a label-only row in the first five non-blank rows with a `HEADER` or `Status` cell not repeated in that column); the Done/Finish skip only works where that succeeds. Test any change to it with: a `#` header cell, a one-word title (`Feedback`) above the header, an unnumbered type column, a repeated header, and a names or reply column longer than the requests.
- Loosening the header test trades one shape for another: judge any change by running a fixed set of sheet shapes through the old and new version side by side (copy `git show HEAD:cli/sources.ts` to a scratch file with its `./` imports made absolute), not by the new test alone (`.kaizen/memory.md`).
- A row with a blank first cell and blank status takes the status of the row above: the TSV export leaves merged NO/STATUS cells blank below their top row.
- A named request column (`DETAIL`) loses to a column holding over 3× its request-like text in open rows: some sheets name the page in `DETAIL` and write the request in `NOTES`.
