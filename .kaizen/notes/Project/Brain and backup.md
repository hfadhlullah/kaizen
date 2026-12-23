---
description: kaizen brain (the user's notes for any AI) and kaizen backup (daily encrypted restic copy)
tags: [project, cli]
sources: [cli/brain.ts, cli/brain.test.ts, cli/brain-sync.ts, cli/brain-sync.test.ts, cli/brain-update.ts, cli/brain-update.test.ts, cli/timer.ts, cli/web-brain.test.ts, cli/backup.ts, cli/backup.test.ts, skills/kaizen-brain/SKILL.md, web/components/settings/backup-rows.tsx, web/components/settings/brain-row.tsx, web/components/settings/backup-setup.tsx, web/components/settings/every-pick.tsx]
updated: 2026-12-23
---
# Brain and backup

## In plain words
The brain is a folder of plain notes about the user's own work that Claude, Codex and Gemini all read, so changing AI loses nothing. The backup sends an encrypted copy of it, the chats and the runs away from this computer every day.

## What it does
- `cli/brain.ts`: `~/.kaizen/brain/notes/now.md` and `<slug>.md`. The index is built on each read, never stored. `private: true` keeps a note out of load, list, export and session start. A save refuses credentials by line number through `credentialReason()` in `cli/knowledge.ts`, the half of `secretReason()` that lets hosts and addresses through.
- Session start: `kaizen recall --session` (the hook already in `~/.claude/settings.json`) prints the index while `brain/.connected` exists; `connect` also writes a marked block to `~/.codex/AGENTS.md` and `~/.gemini/GEMINI.md`.
- Importing Claude's memory is a step of the skill, not code: only a Claude session has the tools.
- Settings → Brain: Update brain starts Claude in a Home terminal (`host.open.homeStart`, which runs in `~`: Claude's memory is per folder); Open is `/notebook?dir=~/.kaizen/brain`. `cli/web.ts` lets only the vault routes take that folder (`vaultDirs`). `POST /brain` has `sync` (its own process; from a page only an https or ssh address), `connect` and `disconnect`; `meets()` in `cli/brain.ts` says per agent whether it starts with the brain.
- `cli/brain-sync.ts`: the brain folder is a git repository with one private remote. `syncForLoad()` before a load, `syncSoon()` (own process, 4 s after the last of a burst) after a save, a session start and a Notes edit. A conflict keeps this computer's text and writes the other as `<name>-conflict`. The credential check runs again in each sync, since Notes edits skip `brain save`.
- In `cli/web.ts` a read route checks its folder itself and all POST routes share one check: the brain is allowed in `GET /vault`, `GET /links` and, on the shared check, `/vault` only.
- Git never works in the live folder: `sync()` reads `notes/` once, checks and stores those bytes, merges blob by blob (`merge-file` for notes), pushes, then `apply()` writes what came in. `refs/kaizen/live` is the commit the folder is brought to; it moves before `apply()`, after everything still to be written is listed in `kaizen-behind.json`, so a killed sync is done again. Do not bring back `git add` or `git merge` there: both let an edit made during a sync skip the credential check. A GitHub address it cannot confirm is private is refused.
- What this computer cannot read or write (an unmounted link, two names that differ only in capitals on macOS or Windows) stays in the repository and is named as `apart`; `.git/kaizen-behind.json` keeps, per path, the version the folder still has (`""` for none). That text is old, not an edit: without it, the next sync would push it over the other computer's change. An edit made on top of it is joined with the version that never arrived. `apply()` removes before it writes, since there a renamed note is still the old file. `KZ_SYNC_DIR` points `cli/brain-sync.test.ts` at a disk to test on, such as a tmpfs with `casefold`.
- `git()` drops git's own variables: from a hook, `GIT_DIR` would send the notes to that project's remote.
- A note that seems to hold a credential is held back alone: its last clean version stays in the repository. `credentialReason()` in `cli/knowledge.ts` tests the value, not only the name; `kaizen remember` uses it too.
- An ssh address is resolved with `ssh -G`, so an alias for GitHub is checked as GitHub.
- `warnIfLate()`: a desktop notice, at most once a day, when the last good backup is 3 or more days old. Scheduled runs and the open board both ask it. A lock carries its process's start time, so a reused process number does not block a backup.
- `cli/backup.ts`: settings in `~/.kaizen/backup.json`, state in `backup-status.json`, password in `~/.config/kaizen-backup/password` (0600). `sources()` decides what goes in; `health()` is the one place that says whether it is fine.
- `GET`/`POST /backup` (POST under `strict()`): `on`, `off`, `time`, `now`, `test`.

## How it connects
- Settings → Backup: [[Web board/Settings]]. Commands: [[CLI]]. Lessons across projects stay in `kaizen remember`.

## Watch out
- `setup` refuses without a terminal, so an agent does not see the password by running it. The page can show it at first setup (`beginSetup`, `finishSetup`) and save the recovery file (`savedRecovery`): both only through `onThisComputer()` in `cli/web.ts`, never to a phone, a tailnet host or a proxy, and never in `view()`.
- `cli/timer.ts` holds the systemd timer both the backup and the brain update use.
- `cli/brain-update.ts`: `claude -p` in the home folder and in each project used since (memory is per folder) returns notes as JSON; kaizen saves them with `ifNewer`. It writes over a note only while the `imported:` print in its header still matches the text (`untouched()`), and never brings back a name in `known` whose file is gone. The guard is a PreToolUse hook that refuses every tool but `memory_list` and `memory_read`. Do not swap it for `--tools ""` or a deny rule on Read: both take the memory tools away too (tried with Claude Code 2.1.357).
- `moveTo()` changes the destination from the page or `kaizen backup to`, with the password already on disk. It takes only an rclone remote from `rclone listremotes` or a folder: a free restic or rclone address can name a command to run. Setup, in the user's terminal, takes any.
- `every` (day, week, month) sets the timer's days and after how many days a backup counts as late; both live in `EVERY`.
- `forget` groups by host only: the list of paths changes, and restic's default grouping would keep every old list's copies forever.
- restic exit 3 means a copy was made with files missing: it is `partial`, never `lastSuccess`.
- A sync writes inside a folder the board watches: `GET /vault` for the brain asks for one at most once a minute, or the page and the sync would call each other forever.
- The unit must not point at `/tmp`: the desktop app runs from an unpacked copy there (`runner()`).
- Tests put a stub `systemctl` first on PATH. Without it they would touch the real timer.

## Notes
