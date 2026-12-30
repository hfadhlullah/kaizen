---
description: Who may call the board server: the Host check, local() for reads and strict() for every write, the names it answers to, per-request project, and how a route's error reaches the page
tags: [project, web-board]
sources: [cli/web.ts, cli/web-devports.test.ts, cli/desktop-env.test.ts]
updated: 2026-12-30
---
# Server guards and hosts

Part of [[Web board]]. The server around it: [[Web board/Server and routes]].

## In plain words
The board runs on your own computer, and any web page open in your browser could try to talk to it. This note says how the board tells its own pages from a stranger's: which addresses it answers to, what a page must prove before it may change anything, and how your phone is let in over Tailscale.

## What it does
All of it is in `cli/web.ts`, read 2026-12-28.

- **Host check**, first thing in `fetch`: the `Host` header must be `127.0.0.1`, `localhost` or a name in `webHosts()`, else 403. A hostname rebound to 127.0.0.1 by an attacker's DNS still arrives with that hostname in `Host` and gets nothing. A `.ts.net` name must also carry `tailscale-user-login`, which `tailscale serve` stamps on tailnet requests and `tailscale funnel` (the public internet) does not.
- **`local(req)`**, for reads only: no `Origin`, or an Origin whose hostname is loopback or in `webHosts()`. It does not look at the port, so a page on another local port passes it. Used by `GET /preview`, `/devports`, `/shell/conflict`, `/ports`, `/frameable`, the reads of `/phone/setup` and `/whatsapp`, the `refresh` of `/usage`, and the dev reload.
- **`strict(req)`**, for every write: `sameOrigin()` (no Origin, or its host:port equals the request's `Host`) plus a JSON content type, which forces a preflight that a foreign page cannot pass. It answers 403 "cross-origin request refused" or 415 "json body expected". Since 2026-12-28 every POST route with a JSON body uses it, the ones that used `local()` alone included: `/settings`, `/upgrade`, `/desktop-update`, `/cleanup`, `/google`, `/chatgpt`, `/onboarding`, `/whats-new`, `/pick-folder`, `/pty/exit`.
- **Bodies that are not JSON** (`POST /dictation` with `audio/wav`, `/term-file`, `/term-image`, and the chat routes, which take a multipart form) check `sameOrigin()` and their own content type or size instead. The one POST left on `local()` is `/__dev/reload`, which exists only under `bun run dev`.
- **WebSockets** (`/pty`, `/lsp`) require the Origin's host:port to equal `Host` exactly.
- **`onThisComputer(req, srv)`**: the viewer sits at this machine (a loopback address, a loopback `Host`, and none of the proxy or Tailscale headers); `GET /backup` sends it as `here`.

## Where it lives
- `cli/web.ts` — `local`, `sameOrigin`, `strict`, `onThisComputer`, the Host check at the top of `fetch`, `routeError`.
- `webHosts()` in `cli/state.ts` — the names besides loopback: `KAIZEN_WEB_HOSTS` (comma-separated) and `~/.kaizen/web-hosts` (one per line, written by `kaizen setup` and by the phone connect card), read on every call, exact match, port and case ignored.
- `cli/web-devports.test.ts` — the error handler and the source test that keeps `srv`/`req` out of `runUpgrade`.
- `cli/desktop-env.test.ts` — the desktop app's variables do not reach terminals (its fake shell answers the login-shell probe).

## Projects and hosts
- The server keeps no current project (run 2026-10-16-board-project-per-page): each page sends its pick as `x-kz-dir` (`dirHeader()` in `web/lib/board/on-state.ts`) and the handler resolves `state` per request, falling back to the folder the board started in. A phone picking another project never moves a desktop tab. A new board fetch that depends on the project must send that header or pass `dir`, or it reads where the board started. `/cd` only checks the folder (and sets up a fresh one).
- An incoming state dir is put in the registry's spelling (`canonState`, symlinks resolved), so a symlinked project still matches.
- `GET /manifest.webmanifest` makes the board installable on a phone (guide: "From your phone"). `GET /settings` exposes the saved `.ts.net` hosts as `phoneUrls`; these are saved addresses, not a live Serve status.
- `/file` and `/project-logo` answer with `content-security-policy: sandbox`, so an SVG or HTML file opened directly runs nothing on the board's origin.

## How it connects
- [[Web board/Server and routes]] — the routes these guards sit in front of.
- [[Web board/Updates and restart]] — `/upgrade`, `/desktop-update` and `/whats-new`, all under `strict()`.
- [[Web board/File and editor routes]] — reads open to the board's pages, writes under `strict()`, plus their own path rules.
- [[Web board/Home, chat and phone]] — the phone connect card that runs `tailscale serve` and saves the host name.
- [[Web board/Terminals]] — the `/pty` socket and its Origin rule.

## Watch out
- `local()` is for reads only. A POST guarded by `local()` alone accepted a `text/plain` POST (no preflight) from a page on another localhost port: on 1.94.4 `POST /settings` took `git.land_check` that way, and `/upgrade`, `/cleanup`, `/google`, `/chatgpt`, `/pick-folder`, `/pty/exit` shared the check. Fixed 2026-12-28: every write uses `strict()`, and the comment above `local` in `cli/web.ts` says so. A new write route takes `strict()`, never `local()`. (2026-12-28-audit-kaizen-code, finding 2)
- Tests that POST must send `content-type: application/json`, or `strict()` answers 415.
- `sameOrigin()` compares host and port, so it no longer accepts any port on a tailnet name (2026-11-06 security pass).
- A route that throws: `Bun.serve`'s `error` is `routeError`, which logs the stack to stderr (the journal under systemd) and answers `500 {error: message}`, so the page's toast shows the real reason. Without it Bun answered an HTML page and the toast said only "That did not work" (issue #90). Test: `cli/web-devports.test.ts`.
- Desktop bundled board: `KAIZEN_DESKTOP_BUNDLED` and the app's `KAIZEN_HOME` (the read-only bundled copy) are removed from `process.env` in `web()` *after* `adoptLoginEnv()`. The login-shell probe runs with the board's original environment and echoes back what was deleted at load, and `adoptLoginEnv` re-adds any key the board lacks: that is how terminals kept `KAIZEN_HOME=/tmp/.mount_…` and `kaizen upgrade` in a board terminal failed with `EROFS`. A user's own `KAIZEN_HOME` (not bundled) is kept. Test: `cli/desktop-env.test.ts`.
- `/popup/open` and `/popup/board` trust their caller beyond `strict()`: the server is loopback-only, but `tailscale serve` forwards to it. See [[Web board/Home, chat and phone]].

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
