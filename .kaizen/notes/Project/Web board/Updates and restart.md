---
description: How the board learns of a new version, updates itself (button, automatic, desktop app from another computer), restarts, brings agents back, and shows What's New
tags: [project, web-board]
sources: [cli/auto-update.ts, cli/auto-update.test.ts, cli/whats-new.ts, cli/whats-new.json, cli/whats-new.test.ts, cli/desktop-update.ts, cli/desktop-update.test.ts, cli/restart.test.ts, web/lib/settings/update.ts, web/lib/settings/whats-new.ts, web/components/settings/update-bar.tsx, web/components/settings/whats-new-card.tsx]
updated: 2026-12-31
---
# Updates and restart

Part of [[Web board]]. The server around it: [[Web board/Server and routes]]. The page that shows it: [[Web board/Settings]].

## In plain words
The board tells you when a new kaizen is out, with a dot on Settings and a small card with Update now and Later. Updating restarts the board on the same address, the page reloads by itself, and agents that were working pick up where they were. Closing kaizen or turning the computer off works the same: the terminals and agents you had open are there again when you open it, however long it was closed. You can let it update by itself, and after an update a What's New card lists what changed.

## What it does
- The restart test also checks that a live Codex terminal returns its first question to the board and refuses cross-origin reads.
**Update alert.** `GET /version` in `cli/web.ts` (running version against npm `latest`, cached 6 h; `?fresh=1` asks npm now) answers `version`, `latest`, `update`, `notes`, `failed`, and `behind` when npm is newer but this board cannot update itself (the desktop app's copy). The page (`web/lib/settings/update.ts`, drawn by `web/components/settings/update-bar.tsx`) shows a dot on the Settings menu item, a bottom-right card (Update now, or Later, which silences that version in `localStorage` `kz-upd-later`) and the About bar at the top of Settings → General, with Check for updates, What's new and, while an update waits, What's in the update. A failed check leaves the existing alert in place.

**Update.** `POST /upgrade` (`strict()`) calls `runUpgrade()`, which runs `install.ts upgrade` in the server, then spawns a new board on the same port; that one stops this one through the stale-board path in `web()`, and the page reloads on the new boot id. The stale-board path waits for the port (up to 8 s, SIGKILL at 5 s) and never walks up to the next port while a board it signalled still holds it: a board on another port is unreachable through `tailscale serve`, which proxies one port only. Answers: 409 while an upgrade runs, on the desktop app's copy, or while the board is still starting; 400 "Up to date" when npm has nothing newer; 409 when the upgrade went to `~/kaizen` but this board runs from another folder (a git checkout); 500 with the upgrade's last lines when it failed.

**Automatic update** (`board.auto_update`, default off; Settings → General → Updates). `autoUpdateTick` in `cli/auto-update.ts` runs the same `runUpgrade()` when the switch is on, npm has a newer version, it is not the desktop app's copy, no terminal (agent or shell) is alive and no board page is open. The board runs it 2 s after it starts (npm asked fresh, open pages ignored: nothing can be lost yet) and every 30 minutes after. `runUpgrade` refuses to restart when the install brings no newer version, so a start cannot loop.

**Agents across a restart.** In-card agents die with the old board, so before a restart the board writes `~/.kaizen/resume-after-upgrade.json` (`saveLive`: each live in-card session's key and owning run, stamped with the time; it then ends those agents itself); the next board reads it once at start, deletes it, and runs `resumeRun` on each entry, the same code as `POST /resume`: mid-stage runs get the resume prompt in their own conversation, runs waiting on a decision get their conversation back quietly, abandoned runs are skipped. The same list covers every stop and crash (run 2026-10-29-agents-survive-board-restart): the SIGINT/SIGTERM `stop` calls `saveLive()`; while running, a 3 s tick (`keepList`) rewrites it with `crash: true`, and an entry resumed after a crash carries `resumed` so a board dying again within 2 min (`CRASH_AGAIN_MS`) leaves it on Resume. Each live card's last 64 KB (`ptyTail`) goes to `~/.kaizen/pty/<key>.log`; `resumeRun` seeds the new terminal with that tail plus `RESUMED` (a dim "board restarted · agent resumed" line). Auto-resume only happens in card mode (never opens a window). The + menu's terminals and agents are in the same list, whatever closed the board; how each comes back is in [[Web board/Terminals]]. The list is written beside and renamed into place, readable by its owner only. Tests: `cli/restart.test.ts`.

**What's New** (2026-11-16). The What's new button opens an inline card under About (`web/components/settings/whats-new-card.tsx`, store `web/lib/settings/whats-new.ts`): the installed version's big improvements, a Fixes list, a Full release notes link and Got it. The text is `cli/whats-new.json` (newest first, written by hand at release time) and `cli/whats-new.ts` picks the entry for exactly the installed version, and shows nothing for a version with no entry of its own. `GET /whats-new` answers it with `unseen`; `POST /whats-new` (`strict()`) records it in `~/.kaizen/whats-new-seen.json`, per machine. The card opens by itself while unseen. A brand-new install (no project yet) is recorded as having seen it, so it gets the welcome, not the card. While an update waits, `GET /whats-new` also returns `next`: the newest release's own entry (`upcoming()`, read from the release's copy of `whats-new.json` on GitHub), and the card shows it ("ready to install") instead of the installed one (`shownEntry`).

## Where it lives
- `cli/web.ts` — `/version`, `/upgrade`, `/desktop-update`, `/whats-new`, `runUpgrade`, `saveLive`, `keepList`, the resume at start. This note does not list it as a source; [[Web board/Server and routes]] does.
- `cli/auto-update.ts` — when the board may update itself (`autoUpdateDue`, `autoUpdateTick`); `cli/auto-update.test.ts` checks each reason it waits.
- `cli/whats-new.ts`, `cli/whats-new.json` — the What's New entries and which one shows; `cli/whats-new.test.ts` checks version order, the exact-version rule and the seen file.
- `cli/desktop-update.ts` — the folder the desktop app and its board share for an update asked from another computer; `cli/desktop-update.test.ts` checks when the board offers it and the request it leaves.
- `cli/restart.test.ts` — the restart and resume paths.
- `web/lib/settings/update.ts` — the page's side: check, Later, Update, and the desktop app's own updater through `window.kaizenDesktop`.
- `web/components/settings/update-bar.tsx`, `whats-new-card.tsx` — the About bar, the bottom-right card, the What's New card.

## Platforms
- Windows will not rename `~/kaizen` while the board holds files in it, so the board starts a detached `install.ts upgrade --wait <pid> --restart <port>` (output in `~/.kaizen/upgrade.log`) and exits; that process waits for the board to go, upgrades, and starts a board on the port. The helper runs from a copy of `cli/` in `~/.kaizen/upgrader/`. The next board reads `upgrade.log` once at start (`upgradeFailed`) and, when it failed, `/version` carries `failed` and the About bar says so.
- systemd: a board that is a service's own process (`serviceBoard`: Linux, `INVOCATION_ID`, parent at start is `systemd`) saves its agents and exits 75 after the install, and the unit's `Restart=` starts the new version. Spawning the next board there failed: it is in the unit's cgroup and died with the old one. A unit with `Restart=no` stays down after an Update.
- Desktop app: `/version` and `/upgrade` stand down when `KAIZEN_DESKTOP_BUNDLED=1` (the app runs its own read-only copy, see `docs/desktop.md`): no Update button, and `/upgrade` answers 409. Inside the app, `web/lib/settings/update.ts` uses `window.kaizenDesktop` (the app's preload) instead, so Check for updates and Update ask the app's own updater.
- The desktop app from another computer (`cli/desktop-update.ts`, `desktop/src/remote-update.ts`): the app writes `~/.kaizen/desktop/update.json` (`app`, `downloaded`, `platform`, `error`); a bundled board's `GET /version` then answers `update: true, desktop: true, latest: <downloaded>` when the download is newer and the app is not on macOS (`installable`). `POST /desktop-update` (`strict()`, bundled boards only, 409 elsewhere) writes `install-request`; the app watches for it (`watchRequests`), drops a request older than 2 min (`STALE_MS`), and installs; a failure goes back as `error`, which `/version` reports as `failed`. The page asks "Update the Kaizen app…", posts there, and reloads on the new boot id or after 90 s.
- `agent.keep_alive: tmux` (Linux/macOS with tmux; default `off`) runs the card agent inside a tmux session, so a restart only detaches and the next board reattaches when the session is alive, else resumes. The tmux command line, the `systemd-run --user --scope` wrapper (`scopeCmd`) and `killTmux` are in `cli/pty.ts`; see [[Web board/Terminals]].

## How it connects
- [[Web board/Server and routes]] — the server these routes live in.
- [[Web board/Server guards and hosts]] — `strict()`, which every POST here goes through.
- [[Web board/Settings]] — General → About and Updates, where this is drawn.
- [[Web board/Terminals]] — what resuming does in a terminal, and tmux keep-alive.
- [[Release and testing]] — `bun run release`, which wants a `cli/whats-new.json` entry for the new version.
- [[CLI/Install and upgrade]] — `kaizen upgrade` itself.

## Watch out
- `runUpgrade` (Update button and the automatic update) lives in `web()`, not in the request handler: use `server`, never the handler's `srv`. Since c2cdaa5 (1.89.0) it read `srv.port` after the install, threw a ReferenceError, and the board never restarted (issue #90; the automatic update failed the same way, silently). A source test in `cli/web-devports.test.ts` keeps `srv`/`req` out of it.
- The Settings gear's dot shows only an update waiting to be installed, never an unseen What's New.
- A card terminal that ends signals its whole process group, so `nohup`'d children go too; with tmux keep-alive, stopping a board run as a systemd unit no longer kills the tmux server, but logout still ends it without `loginctl enable-linger` (`scopeCmd` in `cli/pty.ts`).

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
