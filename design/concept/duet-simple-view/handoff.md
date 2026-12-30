# Handoff

- **Approved:** 2026-12-30, by the user in chat, after a table of what Simple has and what only Full has.
- **Built in:** `web/lib/simple`, `web/components/simple`, `web/pages/simple` (run `2026-12-30-simple-view`). The build is the source from now on; `src/` is the prototype it started from, with sample data that never ships.
- **Pictures:** `screens/`, every main screen at 1280 and 390.
- **Decisions that bind:** Full stays unchanged and is the default. Each device remembers its own view. A question is answered, a normal change is done, only big or risky work is planned. Browser comments use kaizen's own annotator. Panes behave like Full's, on a computer only.
- **Changed while building:** "Up next" was dropped, since nothing real fills it. "Push what I approve" became "Commit when a task is done", the setting that exists. Big work from the chat waits for its Start button.
- **Rejected ideas:** two other concepts, kept local as context only.
- **To build the prototype again:** `src/build.ts` with the repo's own `node_modules`; `src/scenarios.js` lists its scenes, opened with `?s=<id>`.

## Picks
Liked: Claude Duet; Devin (needs you is good, but only that). Avoid: Grok Build, Linear Mobile, GitHub.
