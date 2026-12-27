---
description: kaizen's own browser for X, TikTok, Instagram and Threads, ChatGPT picking which posts fit, and replying to a gathered post
tags: [project, sources]
sources: [cli/browser.ts, cli/chatgpt.ts]
updated: 2026-12-28
---
# Social browser and replies

Part of [[Sources and icebox]].

## In plain words
Social posts are read by a browser kaizen runs out of sight, signed in once by you. Your ChatGPT plan, or your agent, picks which posts are about your project. You can answer a post from the icebox: a draft is written for you, you edit and approve it, and only then is it posted in public.

## What it does
Social sources are read by kaizen's own headless browser (`cli/browser.ts`, a profile the user signs in with `kaizen browser login`); the user's ChatGPT plan (`cli/chatgpt.ts`) or the agent via `/kaizen gather` picks which posts fit. A gathered post can be answered from the Icebox: ChatGPT drafts (`draftReply`, in a style from `REPLY_STYLES`; Regenerate passes the old draft as `avoid`), the user edits and approves, and the browser posts it (`sendReply`).

## Where it lives
- `cli/browser.ts` — finds Chrome/Chromium/Edge (`findBrowser`), drives it over the DevTools protocol (Bun `WebSocket`, no dependency; `browse`, `Page`), reads posts by their links (`POST`, `readPosts`, `readPage`), `login()`; `postLink()` and `sendReply()`/`replyOn()` post a reply (selectors per platform in `REPLY`); `redditMedia()` reads a Reddit post's own pictures for a captured link. Its fixed waits (page settle, scroll passes, reply confirm) go through `nap()`, scaled by `KAIZEN_BROWSER_PACE` (default 1); `cli/browser.test.ts` runs at 0.1.
- `cli/chatgpt.ts` — Sign in with ChatGPT (`authorizeUrl`, `callback`, `status`, `signOut`), `models()`, judging read posts by number (`gatherSource`), `draftReply()`, and the icebox's `sortItem()` / `draftTask()` ([[Sources and icebox/AI sorting]]).
- Routes `/reply` and `/chatgpt` in `cli/web.ts`: [[Web board/Server and routes]].

## How it connects
- Sheets, docs and GitHub issues are fetched without the browser: [[Sources and icebox/Gathering and write-back]].
- The reply box and the Connect ChatGPT chip: [[Sources and icebox/Icebox page]].

## Watch out
- Social gathers judge posts against what the project is for: `about()` in `cli/chatgpt.ts` sends the README (else the notebook Index), first 1500 chars, to ChatGPT; `gather.md` tells the agent the same. Without either, it falls back to generic "asks for something".
- The browser only opens the source link and post links on its platform or host (`readPage`); post links are found by URL shape, not CSS classes, so a platform redesign breaks less.
- `~/.kaizen/browser/` holds live sign-in cookies (0700). A visible login window locks the profile; a read meanwhile says to close it.
- The timed gather (`sources.every`) reads social sources through ChatGPT when `sources.agent` is `chatgpt` and it is connected; otherwise it skips them and only Gather reads them. Web search (ChatGPT `web_search`, `site:` queries) found zero posts on X, TikTok, Instagram and Threads alike: do not go back to it.
- TikTok often lays a closable captcha over posts it already shows: `readPage` clicks `#captcha_close_button` and reads on, failing only when no posts come through. Instagram opens each post page, so a 40-post read takes ~3 minutes.
- `readPage` stops after 3 scans with nothing new only once some post was seen; an empty page scans all 12 rounds (~20 s), since TikTok can render its search late.
- The ChatGPT-plan Responses API with `store: false` sends `response.completed` with `output: []`; the answer exists only in `response.output_item.done` events. A fake stream that puts the answer in `completed` passes tests while the real thing fails.
- Reply styles: only `promo` and `helpful` send the README to ChatGPT, so `casual`/`fun` cannot name the project. The style from the client is checked with `Object.hasOwn` (a plain lookup lets `constructor` through). The board keeps the style per project (`kz-reply-style:<dir>`) and shows the picker and Regenerate only when ChatGPT is connected.
- Replying posts publicly and cannot be undone. `/reply` `draft` writes nothing; only `send` with the user's text posts, and pressing the platform's send button stamps `replied` on the item even when the page never confirmed, so a retry cannot double post. Tests must only drive `replyOn` against a local fixture with an explicit platform, never a real post link.
- `REPLY` selectors are per platform and break on a redesign; the fixture test only covers the X shape. Threads replies in the inline composer under the post: its send is an icon button (`svg[aria-label="Reply"]`) that appears only once text is typed (issue #6). `FIND` looks for the send button nearest the box first (walking up from `[data-kaizen-box]`), then the last dialog, then the page.
- Fixing a broken `REPLY` selector: probe the real page through `browse()` in the kaizen profile, type with `Input.insertText` and dump the buttons after typing, but never click send.
- Chromium's `SingletonLock` is a dangling symlink: `existsSync`/`readFileSync` say it is absent; only `lstatSync` sees it. A second Chromium on a busy profile hands its URLs to the running one and exits at once.
- Browser tests that spawn a fixture server in the test process must run the reader with async `Bun.spawn`; `spawnSync` blocks the event loop and the page never answers. CI's windows-latest has Chrome, so browser tests run there: guard Linux-only tools (`ss`, `pgrep`).
- Headless Chrome under a scratch HOME/USERPROFILE never starts on Windows runners and never answers Page.navigate on macOS; browser tests keep the profile in the scratch home but hand Chrome the real home. `Bun.spawn` without `env` passes the process's startup environment, not later `process.env` edits. (2026-10-15-ci-macos-windows)
