---
description: Helpers with no command of their own that the board calls — ports, dictation, model lists, the desktop app's update
tags: [project, cli]
sources: [cli/ports.ts, cli/ports.test.ts, cli/whisper.ts, cli/whisper.test.ts, cli/models.ts, cli/models.test.ts, cli/desktop-update.ts, cli/desktop-update.test.ts]
updated: 2026-12-28
---
# Board helpers

Part of [[CLI]].

## In plain words
Small workers behind things you see in the board: the list of ports your projects are using, speech to text on your own computer, the list of models each agent offers, and updating the desktop app from a page opened on another computer.

## What it does
Four modules in `cli/` that have no `kaizen` subcommand. `cli/web.ts` imports them and serves them as routes; each keeps its parsing in pure functions with a test beside it.

## Where it lives
- `cli/ports.ts` — a dev server whose port is taken, and the ports list. `conflictPort()` reads the port out of a terminal's error text (`EADDRINUSE`, "address already in use", "Port N is already in use"); `holders()` names the processes on it and `stopPort()` stops them; `listeners()` with `inProjects()` is the Resources popup's list, and `isKaizenProcess()` leaves kaizen's own processes out. Linux reads `ss` and `/proc`, macOS reads `lsof`, Windows is not covered (file header). Served at `GET /ports`.
- `cli/whisper.ts` — dictation on this computer through whisper.cpp's `whisper-server`. `findServer()` looks on PATH and in the Homebrew folders; `ensureWhisper(name)` downloads the model (`MODELS`: `tiny`, `base`, `small`, `large-v3-turbo`, each with its size and SHA-256; a download that does not match is thrown away) into `~/.kaizen/models` and starts the server on a loopback port; it is stopped after 10 quiet minutes (`IDLE_MS`). `transcribe(wav, language, words)` posts one piece of speech (at most `MAX_AUDIO`, 4 MB); `glossary()` turns the *My words* setting into a prompt of at most 400 characters, and `echoes()` / `heard()` catch Whisper writing that list back on noise. Served at `GET /dictation` (status) and `POST /dictation/start`. Without `whisper-server` the page runs Whisper itself (`web/lib/dictation/engine.ts`).
- `cli/models.ts` — `modelsOf(cmd)`: the models one agent tool offers, read from the tool itself: Claude Code's and Codex's catalog cache files in their home folders, a `models` command for Gemini CLI, Antigravity and OpenCode. Kept ten minutes; a tool that lists nothing gives `[]` and the Settings field stays free text. Every id must pass `plainModel()` because it ends up in a launch line. Served at `GET /models`.
- `cli/desktop-update.ts` — the board's half of updating the desktop app from another computer. The app writes what it downloaded to `~/.kaizen/desktop/update.json` (`desktop/src/remote-update.ts`); `desktopStatus()` reads it, `installable()` is true when a newer version is downloaded and the platform is not macOS, and `requestInstall()` writes `install-request` for the app to pick up, or returns the sentence to show. Served at `POST /desktop-update`.

## How it connects
- [[Web board/Server and routes]] — the routes that call these.
- [[Web board/Settings]] — the dictation rows (model, language, My words) and the model pickers.
- [[Release and testing]] — the desktop app and its own updater.

## Watch out
- `cli/whisper.ts` keeps its state (phase, process, port) in module variables: one engine per board process. The language goes with each piece of speech, so changing it needs no restart; a different model stops and restarts the server (`ensureWhisper`).
- A Mac cannot update the desktop app by itself (unsigned build): `requestInstall()` answers 409 with that sentence.
- Claude Code's model catalog is an undocumented cache (comment above `parseClaudeCatalog`); expect its shape to change.

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
