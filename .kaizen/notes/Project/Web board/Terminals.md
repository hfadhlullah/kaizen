---
description: Agent and shell sessions the board owns: the PTY, how the board types into an agent, the asking mark, new shells, restart resume, Windows
tags: [project, web-board]
sources: [cli/pty.ts, cli/conpty.ts, cli/state.ts, cli/state-snap.ts, web/term/term.ts]
updated: 2026-12-31
---
# Terminals

Part of [[Web board]].

## In plain words
Agents and shells run inside the board, each in a terminal the board owns, so you can watch an agent work and type to it from a card, a workspace tab or your phone. The board can also type for you: an approval, a fix request or a note goes into the agent's open terminal. A card shows an amber mark while its agent waits on a question. When the board restarts, the terminals and agents it had open are started again.

## What it does
- `codexRequest` reads the first `event_msg` of type `user_message` within the first MiB of the selected Codex rollout, skipping injected context.
- `cli/pty.ts` runs each agent or shell in a pseudo-terminal held by the board process; `web/term/term.ts` is xterm.js on the board's `/pty` WebSocket. Several pages may attach to one session.
- The board reads the screen text to tell whether an agent is asking or working, and types into a live agent through `submitPty`.
- `POST /shell` opens a login shell or a known agent in a project or workspace folder.
- This note is the core; screen, phone keys, the Terminal page, mounts and dictation are the notes linked below.

## Where it lives
- `cli/pty.ts` — `startPty`, `attachPty` (replays the session, then streams), `frames`, `writePty`, `submitPty`, `exitPty`, `killPty`, `resizePty`, `ptyState`, `asking`, `lastLine`, the tmux helpers for kept-alive agents, `loginEnv` / `adoptLoginEnv`.
- `cli/conpty.ts` — the Windows ConPTY host (below).
- `cli/state.ts` — the launch side: `launchRun`, `bypassFlags`, `skillsReadDir`, `runSettingsFlags`, `ownerOf`, `firstSession`, `sweepSessions`.
- `cli/state-snap.ts` — the file-and-git half of `GET /state`, built on a Worker.
- `web/term/term.ts` — the terminal in the page, bundled into `web/dist/term.js`; mounted through `window.kzTerm` ([[Web board/Kept panes]]).
- `cli/web.ts` — the routes: the `/pty` socket, `POST /shell`, `GET /shells`, `/pty/exit`, `/pty/kill`, `/resume`, and `saveLive` (restart resume).

### Typing into an agent
- `submitPty(key, text)` writes the text, then Enter 300 ms later. In one write a TUI reads both as a paste and the Enter never submits.
- `/decide` and `/fix` type into the run's live agent terminal; a new agent starts only when none is open. A decision on a run started in Yolo keeps Yolo (`launchRun`).
- **Clicks in an agent.** Claude Code takes clicks only in its full-screen mode, which it turns on once, at its start. `keepModes` in `cli/pty.ts` keeps such modes when the start of the output is dropped (`CAP`) and sends them ahead of a replay; without it a page opened later could not click. Claude turns that mode off for good (`fullscreenAutoDisabled` in `~/.claude.json`; `/tui fullscreen` turns it on again) after a few hard kills in its first ten seconds, so `endGroup` asks a session younger than 20 s to end (SIGTERM) before it kills it, and a closing board waits for that (`endingMs`). Every terminal also starts with `CLAUDE_CODE_NO_FLICKER=1` (`clickEnv`), which turns the mode on whatever that switch says, unless the person chose one (`tui` in Claude's settings.json, or the variable). A session already running keeps the mode it started in. Seen with 2.1.358.
- **Clicks in the other agents** need nothing from kaizen. Codex 0.180 takes them in its chat by default, and turns them off on its "Trust this folder?" screen on purpose (tested 2026-12-31). Antigravity (`altScreenMode`) and Gemini CLI (`ui.useAlternateBuffer`, off by default) have a full-screen setting of their own; their docs name no click setting, and neither was tested.
- **Size with several pages open.** A session has the size of the page used last (typed in, clicked, focused): `resizePty` keeps each page's size, `usePty` gives it to the one in use, `leavePty` gives it back when a page closes. Before, a phone or a test browser left the PC's terminal small.
- `writePty` ignores what the page's xterm sends by itself (focus reports, mouse reports, query answers: the `REPORT` filter) when deciding that the user typed.

### Asking and working
- `asking()` reads the screen `QUIET_MS` (700 ms) after output stops, and every `ASK_EVERY` (400 ms) while it keeps arriving. `ASK` matches Claude Code's and Codex's prompts: "Trust this folder?", "Would you like to", "Do you want to", "Allow this", a menu's first option (`[❯›>]\s*1\.`, any number of spaces after the arrow, since Claude draws colour codes there), `(y/n)` forms.
- `busy` (the side menu's spinner, handoffs, workers) is `workSign()` in `cli/pty.ts`: a sign of work in the last `WORK_MS` (1.5 s). Claude Code draws its whole working line only at the start and end of a turn (twice in 17 s, recorded 2026-12-28) and single cells in between, so the signs are its terminal title (`◐`/`◑`, braille in older versions, about once a second; `✳` means it stopped), the spinner's cell drawn alone (tmux keeps titles to itself), and the `WORK` line for the other tools.
- A working line drawn after the last question clears it (`WORK`: Claude Code `(Ns ·`, Codex `esc to interrupt`, Gemini `(esc to cancel, N`, opencode `esc interrupt`). Never a bare "Esc to cancel": Claude's own question footer says that.
- `/state` carries `pty.asking` and `pty.busy`; the card shows the amber mark. `lastLine` gives the sidebar the agent's latest reply line: only lines starting with a reply marker the agent draws itself, a tool call as its name only, and nothing within 1.5 s of a keystroke or while a question is open, since an echoed line could be a password.

### Output and replay
- `frames`: the first chunk after quiet goes out at once (typing echo is not delayed), what follows within 16 ms goes as one message. A hidden terminal is deliberately not paused: an agent started in a hidden tab would get no answer to its startup queries.
- `attachPty` replays what the session printed. `replayOf` leaves terminal questions (cursor position, device attributes, modes) out of the replay, because a page opening the session again answered them a second time and the shell showed the answers as typed text ("RR"). Only the first page to open a session still gets one, and only when it is the last thing printed (2026-12-22).
- A session that ended is kept `KEEP_MS` (10 min), then dropped.

### New shells and agents
- `POST /shell` `{dir, agent?, ws?}`: a login shell, or a known agent that is installed, never a string from the page. `ws` must be an exact path of the project's `git worktree list`, else 400; it becomes the cwd. The key is `sh-<random>`. At most `SHELL_CAP` (8) live terminals per project (429). The record carries `ws` and `run` (the card or workspace key that opened it).
- Terminals get `KAIZEN_TERM`, drop an inherited `NO_COLOR` (`colorEnv`), and run with `TERM=xterm-256color`.
- An agent typed into a board shell shows as an agent while it runs (`shellAgent()` walks the shell's child processes, Linux only); its tab stays the shell.
- A board launch of Claude adds `--add-dir=<the skills folder> --` before the prompt (`skillsReadDir`), so kaizen's own spec reads do not ask for permission; without `--` the flag swallows the prompt.
- Yolo / bypass launches go through `bypassFlags`: the tool's skip-everything flag, and for Claude also `--settings ~/.kaizen/claude-bypass.json`, which accepts Claude's first-run bypass warning for that launch only.
- An agent's "Trust this folder?" (Claude Code; since 2026-12-31 every other agent too, `otherTrust` in `cli/pty.ts`: Codex's screen is tested, those of Gemini CLI, Antigravity and Cursor follow their usual wording and are not) is answered yes on a board launch inside the Projects folder (`board.projects_dir`, else `~/Projects`; `autoTrust` in `cli/state.ts`, read from the user's own config only) and in the home folder; anywhere else the agent asks the user (2026-12-30). `trustFolder` records it in Claude's config ahead of time for a run's folder, including repos with their own `.mcp.json` or `.claude/settings.json`. Where Claude asks anyway (`~` is trusted for one session only), `startPty`'s `trust` option types the answer: `trustKey` reads the arrow, Down on "No, exit", Enter on Yes. It stops at the first key the user types, at a sign of work, or after 60 s.
- `launchRun` drops inherited Claude Code session variables: a board started inside a Claude session would otherwise launch agents that save no transcript, leaving nothing to resume.

### Ending, resume and restart
- A tile's × calls `exitPty`: Escape, `/exit`, then SIGKILL of the group after 5 s. The resource monitor's Kill calls `killPty` at once.
- When an agent ends, the run's footer offers Resume (`/resume`). A conversation that opened another run hands its session to that run (`ownerOf`); the parent can still resume it (`firstSession`).
- Restart resume: `saveLive` in `cli/web.ts` keeps `~/.kaizen/resume-after-upgrade.json` current every 3 s (so a crashed board leaves it too) with the live run sessions and the + menu's terminals and agents. The next board starts them again, however old the list is; a shell whose run's own resume already brought the agent back is skipped.
- What comes back of a + menu terminal (`again` in `cli/web.ts`): the same key, which the pages' saved tabs and splits name it by. A shell: its last screen, a dim "opened again" line (`REOPENED`), and a new prompt in the folder it was in (read from `/proc`, so Linux only; elsewhere the folder it began in). What ran inside it does not. An agent: its own conversation. Claude and Gemini are given a conversation id at launch, and Claude's is read again as it runs (`claudeSid`, the nearest process, since `/clear` begins another); Codex, Antigravity and OpenCode are looked up in their own files (`terminalSession` in `cli/state.ts`). An agent never talked to starts afresh, since resuming a conversation not on disk ends at once. The first message it was started with is not sent again.
- A shutdown ends terminals and board together. One ended from outside by a signal in the last 5 s and not by kaizen (`cutOff` in `cli/pty.ts`) still counts as open; one the person closed does not come back.

### Windows
- Bun has no pseudo-terminal on Windows, so `cli/conpty.ts` runs a ConPTY host: Windows PowerShell compiles C# with `Add-Type` (`KzPty`) and bridges the console to pipes. Resize travels in-band as `ESC ] kzr;<cols>;<rows> BEL`. The agent runs under an inner PowerShell so `.cmd` shims resolve (`innerCommand`).
- Children get `defaultChildEnv()` with the tools' auto-updaters off: a background updater started without a hidden window flashed a Windows Terminal popup.
- Shell launches use `-NoExit -Command Set-Location -LiteralPath '<target>'` so a profile cannot move the shell out of the workspace. On exit the whole process tree is ended with `taskkill.exe /T /F /PID`. `adoptLoginEnv` adds registry `Path` entries and the usual agent folders when missing.

## How it connects
- [[Web board/Run workspace]] — the tabs that show these sessions; [[Web board/Workspaces]] — terminals following their run.
- [[Web board/Home workspace]] — agent and shell tabs outside any project.
- [[Web board/Agent reports and activity]] — card signals that read `busy` and `asking`.
- [[Web board/Server and routes]] — the origin guards on `/pty` and `/shell`.
- Split from this note:
  - [[Web board/Terminal screen and paste]] — font, colours, resize, copy, pasted pictures, ssh.
  - [[Web board/Terminal on phone]] — the phone's key bar, message box, history and keyboard fit.
  - [[Web board/Terminal page]] — every live session as tiles.
  - [[Web board/Kept panes]] — where a terminal mounts and what stays mounted.
  - [[Web board/Resource monitor]] — memory, storage, ports and Kill.
  - [[Web board/Dictation]] — speaking into a terminal.

## Watch out
- The board's main thread relays every terminal's bytes, so sync work there stalls typing in all open agents. Keep slow work off it (`cli/state-snap.ts` is the example).
- Anything judging "the user typed" for a board-owned session uses `ptyState().typedAt`, never tty atime: the tty also receives xterm's own focus and mouse reports.
- `asking()` is a screen-text heuristic and misses a prompt worded otherwise (comment in `cli/pty.ts`).
- Trust: an allowed tailnet host can open a shell here, as it can already drive agents.
- The task queue dispatches into a live run terminal only after a structured acknowledged safe boundary; busy and quiet flags never authorize a new writer ([[Web board/Tasks]]).

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
