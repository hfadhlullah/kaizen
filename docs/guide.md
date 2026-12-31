# kaizen guide

Everything the [README](https://github.com/hfadhlullah/kaizen#readme) leaves out: the board,
install details, settings, and the installer's flags.

- [How a run goes](#how-a-run-goes)
- [How it knows what kind of work this is](#how-it-knows-what-kind-of-work-this-is)
- [Commands](#commands)
- [The board](#the-board)
- [Install](#install)
- [What it writes](#what-it-writes)
- [Settings](#settings)
- [Under the hood](#under-the-hood)
- [Automations](#automations)
- [Reporting a bug](#reporting-a-bug)

## How a run goes

| | Stage | What happens |
|---|---|---|
| 1 | **Plan** | Reads your request and the existing material, writes a plan. Changes nothing. |
| 2 | **You approve** | You see the plan and the work list. Say yes, or say what to change. |
| 3 | **Build** | Does the work, then proves it — runs the tests, checks the claim against its source, walks the steps — and records what actually came back. |
| 4 | **Review** | A different agent, which never saw stage 3's reasoning, checks the work and lists what is wrong, numbered and graded. |
| 5 | **Fix** | Serious findings get fixed and re-checked, up to a limit. Anything left over is handed to you, never quietly dropped. |

In a git repository with a remote, the build happens on the run's own branch
(`kaizen/<run id>`) in its own folder under `.kaizen/wt/`, so runs and people working
at the same time never touch each other's files. When you approve the finished run,
kaizen pushes the branch, opens a pull request and merges it if GitHub says it is
clean (without the `gh` tool it rebases and pushes to the default branch instead). A
conflict leaves the pull request and the folder in place and tells you. Turn it off
with the `git.worktree_per_run` setting. Set to `ask`, the default, the plan approval asks whether to use a new worktree or the current folder. While a run started from a board terminal builds in a worktree, the board lists that agent and its tab under the worktree, and returns them when the run ends. Started from a board terminal, a worktree run is handed to a second agent in that folder: the agent you are talking to stays free, and the board tells it when the second agent ends so it can report and take your final approval. Text left unsent in the first agent's input holds that message for up to ten minutes; the card tells you meanwhile. With no board, it builds in the worktree itself. On a branch other than the default, the worktree is cut from your local branch, and the run lands by a local merge into it. Ask for something unrelated while a run is in flight (a bug you found mid-feature) and kaizen offers a side run: its own worktree and branch off the default branch, planned and approved as usual, then handed to a second agent, in `lite` as well as `full`. The agent you were talking to goes back to its own run.

Asking for a whole app — web, mobile, PWA, anything with more than one module — gets a
roadmap instead of one big run. The planner reads what you brought, offers to study an
existing app with REA when you name one, and asks up to three short rounds of
questions about who uses it, how it works, how it is built and how it should look and
feel (rich and animated, calm and simple, enterprise, gen-z playful) and how it ships
(full CI/CD, Docker, a managed platform, mobile app ready for the stores). The plan then
fixes the foundation (frontend, backend and how they talk, database and its tables,
auth, hosting, folder layout) and numbers the increments, each with what it waits on.
Each increment is one feature end to end — screens, API, tables and tests — so you can
try it when it is done, and an app real people will use ends with a go-live increment
(the pipeline or store builds you chose, backups, monitoring, production deploy). Approving it builds increment 1, the
skeleton, and puts every other increment on the board as a child card of the run; you
start each one when you choose, and each builds on the same foundation. Any run whose
request names an app, file format or device whose source is not at hand gets the same
one-question REA offer. If REA is not installed, kaizen offers to set it up for you
(it shows what it would change and installs only when you say yes), tells you the
command to run yourself, or goes on without it.

Each stage runs as its own agent with a clean slate, and writes a file before the
next one starts. That is what makes stage 4 worth anything: a reviewer that watched
itself do the work will defend it.

Stage 3 is the one you can move. Set `build.executor` to `inline` and the agent you
are already talking to does the work — you watch each step and can interrupt — or
leave it as `subagent` and it is handed off and reported back, which keeps your
conversation short and is the only workable choice on a big run. Set it to `ask` to
be offered the choice each time you approve a plan. Stage 4 does not move: the
reviewer is a separate agent either way, because that is the whole reason its
findings are worth reading. Under `runner: lite` it moves with
`review.executor`: `subagent` keeps that cold reviewer, `inline` lets the session
review itself.

## How it knows what kind of work this is

kaizen is not a software workflow. The same five stages hold for a book chapter, a
launch email, a migration runbook, or a research memo — what changes is what
*deliverable*, *done*, and *wrong* mean.

Each run works that out for itself — its **track** — by answering three questions
from your request:

- **What is the deliverable?** A merged change, a chapter, a landing page, a runbook.
- **What counts as done?** Tests pass. The chapter reads end to end. A colleague can
  follow the runbook unaided.
- **What would make it wrong?** A security hole. A claim that is not true. A step
  that silently loses data.

The third answer is what the reviewer becomes. A reviewer hunting race conditions in
a book manuscript is worse than no reviewer at all, and the track is what prevents
it. You are never asked to categorise your own request — it reads the request and
tells you what it concluded, so you correct a sentence instead of filling in a form.

## Commands

`kaizen --help` (also `-h` and `kaizen help`) lists every `kaizen` command with a line on what it is for, grouped; it never installs anything.

| Command | What it does |
|---|---|
| `/kaizen <request>` | Start a run |
| `/kaizen-plan <request>` | Plan only — stop before anything is built |
| `/kaizen-auto <request>` | No approval stops; report at the end |
| `/kaizen-concept [number] <brief>` | New product, or a new feature in an existing app: make concepts as clickable prototypes (default 3) and approve one before any build |
| `/kaizen-lite <request>` | Every stage in this session — cheap, and the reviewer has seen the work unless `review.executor` is `subagent` |
| `/kaizen-full <request>` | Every stage its own cold agent — the independent review |
| `/kaizen-review [target]` | Review something that already exists |
| `/kaizen-status` | What is waiting on you, in flight, done |
| `/kaizen-approve` | Approve whatever the run is waiting on |
| `/kaizen-reject <reason>` | Send it back with a reason, or kill the run |
| `/kaizen-run` | Carry on with an approved plan |
| `/kaizen-backlog` | Work you asked to backlog, across all runs |
| `/kaizen-abort` | Abandon the current run |
| `/kaizen-gather` | Read the request sources kaizen cannot read by itself into the icebox |
| `/kaizen-discover` | An agent groups what is in the icebox, proposes tasks, and promotes the ones you pick |
| `/kaizen-docs [lint]` | Write or refresh this project's docs in Notes → `Project/`. Each note opens with a few plain lines for a person, then the exact detail agents read before they build; the Index has an Ask table pointing each common question at its note, and an area too big for one note becomes a hub with topic notes. `lint` runs the CLI check below |
| `kaizen docs lint` | Check the Project vault without changing it; print broken links, missing or uncovered sources, stale notes, notes over 16 KB, a missing or code-heavy plain-words top, and paths a note names that no longer exist; exit 1 on findings. Ends with what the Index and the largest note cost in tokens |
| `kaizen sources [add\|rm <link>]` | In a terminal: list, add or remove request sources |
| `kaizen gather` | In a terminal: check every source now and add new requests to the icebox |
| `kaizen icebox [promote\|dismiss <ids>]` | In a terminal: list what waits in the icebox, promote it to Tasks, or dismiss it |
| `kaizen icebox add [text]` | In a terminal or an agent: throw a note, link or file into the icebox (`--file`, stdin, `--kind`, `--collection`, `--client`, `--tag`); `edit`, `kind`, `tag`, `board`, `snooze`, `unsnooze`, `boards` change it |
| `kaizen compare <a.png \| dir> <b.png \| dir> [--out <diff>]` | How far two screenshots, or two folders of them by file name, differ: the share of differing pixels, the largest colour drift and a diff image in red; exit 1 over `--threshold` (default 1%). The review uses it to check built screens against an approved concept |
| `kaizen preview <localhost url \| image>` | Shows a page in the open board's Browser tab, or a screenshot in its Preview tab, with or without a run (never a separate browser window); agents run it after a change you can look at |
| `kaizen recall [--track t] [--tags a,b] [--query "<words>"]` | Lessons learned in other projects that match; see *Global knowledge* |
| `kaizen brain [read\|list\|save\|now\|remove\|sync\|export\|connect]` | Your notes about your own work, for any AI; see *Your brain* |
| `kaizen backup [setup\|now\|test\|on\|off\|list\|restore]` | An encrypted daily backup; see *Backup* |
| `kaizen stats [<run id>] [--json]` | How runs go: counts by stage, track and runner, fix-round and CANNOT VERIFY rates, median time per stage (runs that logged it); one run adds its tokens (Claude runs) |
| `kaizen related <path> ...` | Earlier runs that changed these files, newest first, with their open backlog; the planner runs it |
| `kaizen preflight <run id>` | The check before anything lands: behind the base, CI failed or still running (this PR and the base), another open pull request, unmerged branch or run in flight changing the same files. Exit 0 clean, 2 stopped; `kaizen worktree land` runs it too and goes on past a stop only with `--checked`. The board's Push, Create PR and Merge PR show a stop in a dialog with *Go ahead anyway*. Each check is appended to `runs/<id>/preflight.md` |
| `kaizen model [planner\|builder\|reviewer]` | The model the main agent passes on that stage subagent's Agent call: `subagents.<stage>`, else `subagents.model`; prints `inherit` when neither is pinned |
| `kaizen state <run id> key=value ...` | Set a run's `stage`, `awaiting` or `iteration`; each change is logged to the run's `stages.log` for `kaizen stats` |
| `kaizen remember --track t --tags a,b --applies "<where>" --run <id> "<lesson>"` | Save a lesson that holds beyond this project; the reviewer calls it at the end of a run |
| `/kaizen-config` | Show this project's settings and change them |
| `kaizen setup` | Guided first run after install: project, settings, `kaizen web`, phone (QR) |
| `/kaizen-init` | Set up the current project — optional, the first run does it |
| `/kaizen-install` | Install the workflow itself, globally or per-project |
| `/kaizen-help` | The full card |

## The board

`kaizen` opens a dashboard; **Board** is the screen where your work lives. Tasks you have
not started sit on the left, runs sit under the stage they are actually in, and it redraws
itself as your agents write to disk — a run that moves while you are looking at it moves on
screen.

```
  Board   ~/work/acme

  IDEA                     PLANNING              BUILDING           REVIEW          DONE
  ──────────────────────   ───────────────────   ────────────────   ─────────────   ──────────────
  › · FAQ page for the     ● q3 board memo       ◐ billing runbook  ● pricing       ○ chapter three
      pricing change                                                  email
                                                 ● oauth login                      ○ pricing
    · onboarding video                                                                research
      script, two minutes

  ↑↓←→ move     n new  e edit  x reject  d delete  r run     a all projects  q back
  ● running    ◐ stalled    ◌ starting    ● waiting on you    ○ done    · task
```

**Throw a task in with `n`** and it lands in `<state.dir>/inbox.md`, one line each, in the
same format a run's backlog already uses. `e` edits, `x` rejects with a reason, `d` deletes.

**`r` starts a run from a task** — it asks `full` or `lite`, then opens your configured
agent with the request already typed. The task retires from the board once a run exists
that was started from its text, whoever started it, so the same work never appears twice.
That check spans every project you have opened, because a task thrown into the global
inbox becomes a run inside whichever project you launched the agent in.

**The dot is what the run is doing.** `●` cyan is running and `◐` is stalled — kaizen
records no liveness signal anywhere, so "running" means the run's `state.json` has changed
in the last half hour. A run whose terminal you closed three days ago shows as stalled,
which is the distinction the board exists to make. `●` amber, with the name in red, is a
run that cannot move until you decide something; the legend lists only the states actually
on screen.

**A run's stage is kaizen's, not yours.** You cannot drag a card between columns — a board
that could do that would be lying about what happened. The one exception is `x` on a run
card, which abandons it: the same transition `/kaizen abort` makes, with your reason
recorded in the run's approval file.

`a` switches between this project and every project kaizen knows about. Below a hundred
columns the board stacks into a list rather than squeezing five columns into sixty.

### In a browser

```bash
kaizen web
```

serves the same board on `http://127.0.0.1:7420/` — loopback only, no account — and
opens it in a tab of your default browser. Set **Open kaizen in** to `app` in
`kaizen settings` for a Chromium-family app window instead (no tabs or address bar).

**Two views: Simple and Full.** Full is the whole board, and the default. Simple is one chat
for everything: say what you want, and each task shows as a card there with its plan or its
result, ready to approve, change or answer. Switch at the bottom of the side menu, or on a
phone beside the title of Home. To go back, press the three dots, then **Full view**. Each
computer and phone remembers its own choice. In Simple:

- A question is answered and a normal change is simply done. Something big or risky becomes a
  task you start yourself, and it shows you a plan first. "Plan first" and "just do it" win.
- A task's page shows its progress as one line: a big dot for each step it has reached (what you
  asked, plan, build, review, done) and small ones for the work inside it. A task not started asks
  **Where do you want to start?**: **Explore** (look into the idea first), **Concept** (see designs and pick one),
  **Plan** (read a plan before it builds) or **Just build** (no plan first; the review still runs). The one kaizen
  advises is marked. After Explore, a concept or a plan you choose what follows, or **Finish here** when that was all you
  wanted; **Continue** opens it again. The line shows only the steps you used. Press a step to open it. A design
  chosen for the task (`/kaizen concept`) has a dot of its own, at the place where you chose it. In the chat the
  task's card shows the same line in short, stays where the task began and lets you approve or
  answer right there; a long answer is folded, and a question with choices comes as buttons. Under Done,
  **See the result** opens the app and **Ask for a change** opens the message box again.
- After Approve you have five seconds to press **Undo**.
- **Tasks** lists what is ready for review, what needs input, what is working and what is to
  do. Open one for its plan, review, changed lines, pull request, leftovers and notes.
- **+** beside Sessions opens an agent, a terminal, the browser, the editor or your app. On a
  computer, drag a tab onto a pane to see two at once. Closing a tab ends its session.
- Right-click a project for its details, its files in the editor, or its folder on this computer.
- **Undo** under a reply puts back the files Claude edited for it. Codex replies, and changes
  made by a command, cannot be put back this way.

**Home** is the page it opens on: a chat with kaizen's agent, like ChatGPT or Claude. New chat is at the top right. A new chat starts in the current project, or in none when kaizen shows all projects. You can keep writing while it answers: those messages wait under the chat, where you can edit or remove them, and go together when the answer is done. Attach files with the paperclip, paste an image or file into the message box, or paste text normally; the limit is 20 files, 100 MB each and 300 MB total. While the agent works, Home shows the Kaizen mascot with its current tool or a thinking label. The agent keeps working when you leave Home; returning or refreshing restores the conversation and latest activity. Talk about any project: when you mention another one the agent asks whether to move the chat there, and when what you describe fits no project it offers to create one (in your Projects folder, by the same rules as New project). Tell it "switch to D" or "make a new project called shop" and it does. kaizen follows the chat and the agent continues the pending request in the new project without making you repeat it. A chat with no project can talk and plan but not edit files. For bigger work the agent starts a kaizen run, which shows on the Board. Chats are kept in `~/.kaizen/chats/`. The Board itself is at `/?view=board`. Home needs `codex` on the PATH and signed in.

The left menu has Home, Icebox (with the number of new items), Tasks (with the icons of your first sources), then **Projects**, whose header holds a Board icon left of the filter (click to open the board, click again to go back): every open task and run grouped by project, each with a small state icon (ring for a task, an arc while planning or building, an orbiting dot in review, a ripple while it waits on you, a check when done, a pause when stalled; still when motion is reduced) and a line saying its stage and age. Done and abandoned runs stay listed for a day. Point at the word Projects and it becomes a search field for project names (Escape clears it). The filter button steps through one project at a time and back to all; + adds a task; a row opens that card's workspace. With a Projects folder set (Settings → General → Folders), its folders that kaizen has not been used in are listed too, dimmed, below your projects; clicking one sets it up and opens it. Settings, Report an issue and Keyboard shortcuts sit at the bottom. On a phone these become bottom tabs (Runs, Search, Home, Chat, Terminal; Settings and the Icebox are Search results).

**Tasks** lists what is still open across your projects, under three headings: *Needs you*, *In progress* and *Not started*. The filter button shows one group, the finished tasks or everything; words typed in the search box look through finished tasks too. The number beside Tasks in the menu counts only what needs you. Opening a task you saved shows its page, where **Start planning** starts it with its notes; opening a run from before Tasks shows the run. **Mark done** closes a task you finished some other way, with an Undo. Runs you archived on the Board are not listed.

**Resources** is the memory button in the footer, left of the terminal count. It shows system memory with a recent graph and a split between kaizen, other apps and free, then kaizen's storage with a split by project; the arrow beside Storage opens the list (Rescan measures again). Every live terminal is listed by workspace with Open and Kill. Kill ends the terminal at once, after you confirm in its row.

**The Home window** (Ctrl+Alt+A, or the round button at the bottom right) holds agents and shells that belong to no project. Split right and split down put another terminal beside or below the one in focus. The dock button, or dragging the window to the right edge, places it beside the page instead of over it; drag its left edge to change the width. An outline shows where it will land. Drag it by its bar to take it out again. Its + starts an agent or a shell, a Browser, or an Editor on the open workspace's files (Preview and History are about a workspace's runs, so they stay there). What is open in Home is listed under Home in the side menu.

**Moving tabs.** Drag a workspace tab onto the Home window, or to the right edge of the page to open it on the right; when nothing is docked there yet, Home docks with that tab first and its own tabs after it. Drag a Home tab onto the workspace's tabs, its + or a pane to move it there. A terminal or an agent keeps running, an Editor keeps its open files and unsaved text, and a Browser loads its page again. An Editor or a note goes back only to its own workspace, and an agent working on a run stays with it.

**Images and copied text over SSH.** In a terminal where you ran `ssh host`, an image pasted with Ctrl+V or Ctrl+Shift+V (Cmd+V on a Mac), or dropped, is copied to that host (`~/.kaizen/term-images/`) and its path there is typed, so an agent on the host can read it. This needs a login that does not ask for a password. Text that a program on the host copies reaches your computer's clipboard.

**A run's workspace** is where a task or run is worked on. The run's own tabs (Request, Notes, Plan, Backlog, Work, Review) are an icon strip on the right, under the run's title and its Plan → Build → Review → Done bar, with Approve, Revise and the rest below them as on the card. The book icon at the bottom lists the project's notes; a note opens as a tab in the middle. The middle holds tabs: the run's agent, shells, the project's localhost, the run's Preview and opened notes. **+** opens a new shell in the project folder, your localhost (the address is remembered per project; from a phone over the tailnet, localhost is the phone, so it offers Open in a new tab instead), the Preview (a localhost address it names, else its screenshots), or a bare Claude or Codex session in the project (no run, only for agents you have installed). Split right and split down put a second tab beside or below the shown one, with a border you can drag. × on a shell ends it; × on the agent only hides its tab. The panel button at the top right hides the strip; on a phone it opens it as a sheet. Shells keep running when you leave the workspace and show as tiles on the Terminal page, which the footer's terminal count opens. To give an agent a picture, paste it (Ctrl+V, Cmd+V on a Mac) or drop image files onto any board terminal: each image is saved under `~/.kaizen/term-images/` on the board's computer and its path is typed in, which is how Claude Code and Codex take an image. This works the same on Windows, macOS and Linux; on a phone, ⋯ has Paste and Pick image. Anyone who can reach the board can open a shell here, the same reach that can already run your agents: keep `web-hosts` to your own devices.

A flat bar along the bottom shows your Claude and Codex plan usage, the 5-hour and weekly windows with when each resets in the tooltip, and a refresh button. Codex's numbers come from its own session logs; Claude's come from Anthropic's usage endpoint, asked by the board with the login Claude Code saved (the token stays on your computer's board server and is never sent to the page). An agent that is not installed, or has no data, has no chip; a Claude check that fails says "usage unavailable". On the right: the number of live terminals (it opens the Terminal page with all of them) and whether your phone is on your tailnet (its name, "Phone offline" or "Tailscale off"). Left of it, the name of this computer switches to kaizen on another one: click it for the computers on your tailnet that run kaizen, and pick one. On a desktop, the left menu and slim right project pane sit outside the rounded center workspace. The right pane opens on the read-only project file tree, with Notes and Terminal sessions beside it. Selecting a note opens it in the existing notebook editor. Selecting a text file previews it without editing; hidden files, generated folders, symlinks, binary files and large files are unavailable there. The Terminal tab can open the existing multi-terminal workspace in the center. Selecting a card replaces the right pane with its details and actions. At smaller widths, the side-panel button opens these tools as a sheet. The new-task form has a larger field for planning context.

<img src="https://raw.githubusercontent.com/hfadhlullah/kaizen/main/assets/board-v2.png" alt="kaizen web board" width="760">

Same columns, same files: a task added here lands in `inbox.md`, a run
started here opens your agent in a new terminal exactly as `r` does (a new herdr tab
or tmux window when one of those is running; otherwise `$TERMINAL`, which on macOS
may name an app such as `Ghostty` or `iTerm`), and the board
redraws as your agents write to disk. Mouse first; the TUI's keys still work. Click a card for its plan, review and
backlog; `⋯` on a card runs, edits, rejects, abandons or archives. The Tasks column has two
tabs, shown as icons at its top: **Tasks**, and **Backlog**, which lists what finished runs left open, most severe first,
with a filter icon for severity. A backlog card runs like a task (the new run names the run it came
from, and when it is done the item reads `done` in that run's backlog), opens its run's Backlog
tab when clicked, and Reject marks it `rejected` with your reason. `Clear` on Done sends
every finished run to the archive (`.kaizen/archive.md`, a list, nothing moves), and
`Archive` in the strip shows what is there, with `Restore` on each card. A finished run in a project with a git remote gets a **Source control** tab (the branch icon in its panel strip; the footer's `Source control` opens it while something is left to do). At the top it shows the branch and where it goes (`→ origin/main`), and, for a run built on its own branch, its pull request as a chip (`#12 Open`, `Draft`, `Merged`, linking to GitHub). Below: the changed files that run's report names, and the commit message the builder wrote (the `## Commit` section of its report; a message must start with a type such as `feat:` or `fix:`). One full-width button does the next step: `Commit & push` (those files and no others), then `Push`, and for a run on its own branch `Create PR` (it pushes first), `Merge PR` (by rebase, as `kaizen land` does) and, once its work is on the base, `Remove workspace`, which deletes the worktree and the branch here and on GitHub. The arrow beside it lists every step, each one that is not available saying why ("Commit changes first", "Merge the pull request first"). Merge and Remove ask once before they act; Remove is refused while the worktree has changes or any commit is not on the base yet. Pull requests need the GitHub CLI (`gh`) and a GitHub remote; the tab asks GitHub at most every 30 seconds, in the background. The `Review` tab of such a run, or of one waiting on you at the review, lists the findings with a checkbox each: `Fix all` or `Fix N selected` opens your agent in the project to fix exactly those and recheck them. The gear at the top right holds the browser's theme, its color (monochrome by default, or blue), its motion (`system` follows the device's reduce-motion setting, `full` keeps
animations on, `reduce` turns them off: cards sliding between columns, the flash when a card needs you, page fades)
and every `kaizen settings` knob, same rows, same `config.yml`. `kaizen settings preset <low|medium|ultra>` applies a preset without opening the screen. It sets the whole bundle, and `ultra` turns on auto mode, a worktree per run and auto-commit. `--port N` picks a port, `--no-open` just
serves, kaizen opens on every project, or on the one picked last time in that browser; `?all=0` in the URL narrows it to the one it was started in. `--daemon` starts the server
detached so it outlives the terminal (pid kept in `~/.kaizen/web.pid`); `--stop` ends it. `kaizen web --shortcut` adds a launcher
the OS can find — Spotlight on macOS, the app menu on Linux, a Desktop shortcut on Windows. Each one starts kaizen in the background (`--daemon`) and opens it; `kaizen web --stop` ends it.
On Windows `kaizen web` starts in the background unless `--foreground` is given; `kaizen web --stop` ends it.

`kaizen chat` opens Home's chat in a small window that floats over your desktop: a minimal popup that uses the same chats and the same agent. On Hyprland it is pinned in the bottom-right corner. Bind it to a hotkey, for example `bind = SUPER, K, exec, kaizen chat`; running it again closes the window. The window has no background of its own: only the chat bubbles, the input and a few buttons float over the desktop (when python3 has GTK 3 and WebKit2GTK 4.1; otherwise it opens in Chromium, which paints a background). On the board's Home page, the pop-out icon beside New chat opens the popup on the chat you are in and hides the board's window; the back-arrow icon in the popup brings the board back, focused, on the chat you were having in the popup, and closes the popup. Plain `kaizen chat` (or the hotkey) toggles the popup and leaves the board where it is. Drag the dotted handle at the top of that column to move the window; it reopens where you left it when you close it with the hotkey. Beside the chat sits a column of icon buttons: show or hide the browser window with the kaizen board, start a new chat, and stop a reply. The hotkey is the **Popup chat hotkey** setting (`board.chat_hotkey`, default `SUPER + ALT + SPACE`): kaizen writes it into your Hyprland config (`bindings.lua` or `hyprland.conf`) as a marked block, taking the key from whatever held it — on Omarchy that is the Apps menu. Clear the setting to remove it. Other desktops get no hotkey yet.

**The first time you open kaizen.** With no project added yet, kaizen opens a short welcome: pick your default agent, pick light, dark or system, turn on notifications, then add your first project. Press Esc, or "Skip to project setup", to skip it (it asks first). If you skip it or stop halfway, a Setup row appears in the side menu and a "Continue setup?" prompt shows once per browser session; "Don't ask again" ends it. Pick an agent that is not installed and the step shows how to install it (the official command, with a Copy button). Someone who already has a project never sees it. Progress is kept in `~/.kaizen/onboarding.json`; open `/?setup=1` to run it again.

**No agent yet?** When the installer finds no AI coding agent it asks which one you want. Claude Code, Codex, Gemini CLI and OpenCode are installed with their official command (shown first, run only after you choose Yes; Codex and Gemini CLI need Node.js for npm). kaizen then offers to start the agent once so you can sign in, and carries on installing in the same run. Cursor and Antigravity have no command-line installer, so their download page opens instead, as it does when an install fails.

**After you install: `kaizen setup`.** The installer ends by offering to set up now; `kaizen setup` runs the same walk any time. It shows `Step n of m`, offers the repository you are in as your project (or asks for a folder from your home directory, Enter skips), offers a settings preset with your current one first, offers to open the Kaizen App, and offers it on your phone. Without Tailscale it gives the download link for this computer and the phone, then checks again when you are ready. Setup ends by making the Kaizen App shortcut (`kaizen web --shortcut`). Enter takes the first choice at every step, and nothing changes without an answer.

**From your phone (Tailscale).** kaizen stays on loopback; `tailscale serve` puts it on
your tailnet over HTTPS. `kaizen setup` does all of this and prints a QR code to scan; by hand:

1. Start kaizen as usual: `kaizen web`.
2. `tailscale serve --bg 127.0.0.1:7420` (the port `kaizen web` printed).
3. Add `<pc>.<tailnet>.ts.net` to `~/.kaizen/web-hosts` (one name per line), or set
   `KAIZEN_WEB_HOSTS=<pc>.<tailnet>.ts.net` (comma-separated for more than one) in the
   environment that starts kaizen. Only the names you list are let in; every other
   host still gets 403. The file is read on every request, so no restart is needed.
4. On the phone open `https://<pc>.<tailnet>.ts.net` and choose Add to Home screen: it opens
   full screen with the kaizen icon.

kaizen's gear → Settings → Phone shows each configured phone address as a link. If
none is configured, it points you to `kaizen setup`. A saved address does not confirm
that Tailscale Serve is currently running.

Never use `tailscale funnel`: it publishes kaizen to the internet. Anyone on your
tailnet who can reach this PC can drive your agents, terminals included; restrict it with
Tailscale ACLs.

**A notebook beside kaizen.** Selecting a note in the right panel opens
`/notebook`: markdown notes for the project, kept as plain files in `.kaizen/notes/`
(folders included, so Obsidian can open the same folder). Notes are edited in place —
the line you are on shows its markdown, the rest reads typeset, and `/` at the start of a line offers checkboxes, dividers, headings and the other blocks. `[[Other note]]` links
notes and creates the one that does not exist yet, every note lists what links to it,
`#tags` filter the list, and a `/` in a note's name puts it in a folder. Notes save as
you type; a note changed elsewhere since you opened it is never overwritten without
asking, and a deleted one goes to `.kaizen/notes/.trash/`. Notes link to the board too: `[[run:<id>#finding-2]]`, a tab (`#review`, `#backlog`), a backlog item (`#backlog-3`) or `[[idea:…]]` show as chips that open the board on that item, and a run's Notes tab lists the notes that link to it. The editor is CodeMirror,
bundled into the package, so the notebook works offline.

**Videos made with kaizen-video.** The `/video` page remains available by direct URL while its menu entry is hidden for this release. It shows every video the
kaizen-video skill has made, as a wall of tiles drawn at each video's real shape (9:16, 16:9,
4:5), one tile per shape it was rendered in. Search finds a video by its title, the words
said in it, its preset, platform or folder; the chips filter Draft, Rendering and Ready.
Videos live in a library folder, `~/.kaizen` unless Settings → General → Folders → Video library folder
says otherwise (`videos/<name>/` for the work, `output/<name>/` for the finished files), and
in any known project that has a `videos/` folder; each tile says which. Open a film to see
its built preview play in the page, jump to a beat from the coloured strip, and change the
words on screen; Save changes rebuilds the preview. Pick where it goes (TikTok, Reels, Shorts,
WhatsApp Status, YouTube, Instagram feed) and Render final makes one file per shape in the
background, so you can leave the page. **+ New video** asks for a brief (or a folder of
your own footage), a style preset, where it goes, a length and a language, and where to
save it (the library, or a project); Generate draft starts Claude with the kaizen-video
skill in that folder, and its terminal opens at the top of the page, so you answer its
questions there and the video appears in the library as it takes shape. On any video,
**Ask Claude** takes a change in your own words ("make the hook punchier", "say the price
in beat 4") the same way. **Send** on a finished file sends it on: to a phone or computer
running the LocalSend app on the same Wi-Fi (pick it from the list, accept on the device), or
to a WhatsApp chat with a message. Link WhatsApp once in Settings → Phone → WhatsApp Bridge
(scan the QR code from WhatsApp → Linked devices; the first link downloads the bridge's
libraries, so it needs the network). Without a link, kaizen falls back to
[Hermes](https://github.com/NousResearch/hermes-agent) (`hermes send` must be set up). The page says whether it
arrived or what went wrong, and lists the video's recent sends. MP4s over 64 MiB go as
WhatsApp documents with their original quality; smaller MP4s appear as video messages.
WhatsApp documents over 2 GB are refused before upload.

**Dictate instead of type.** Every terminal has a mic, and so do the message and note fields: the
chat, a new task, its notes, an edit, a reply, a reject or revise reason, a commit message, the
Icebox. Press it, talk, press it again; the words land at the caret next to whatever you had
typed. In a terminal a small panel shows your words as you say them: **Send** (or Enter) types them
and presses Enter, **Insert** only puts them at the prompt, **Start over** clears them and keeps
listening, and **Cancel** drops them. Ctrl+Alt+D does the same in the terminal or text field you
are in; pressed again it inserts.

The best way to run it is on your computer: install [whisper.cpp](https://github.com/ggml-org/whisper.cpp)
(`brew install whisper-cpp`, or put `whisper-server` on the PATH) and kaizen starts it when you
dictate and stops it after ten quiet minutes. It uses the graphics card where it can, the desktop
app and your phone share it, and the audio goes no further than your computer. On a phone the mic
is the large key beside the terminal's message box (swipe it sideways and it is an Enter key, which
sends the box, or Enter alone when the box is empty; swipe again for the mic): your words fill the screen as you say them,
**Send** sends them to the agent, **Done** only puts them in the box, **Start over** clears them and
keeps listening, and **Cancel** drops them.

Without whisper.cpp, Whisper runs inside the page and audio never leaves the browser (not on a
phone: the model is too large). That path fetches transformers.js from jsDelivr the first time
you press the mic in a session; Chromium and Edge use the GPU, Firefox the slower CPU path.

Either way the first press downloads the model from huggingface.co, once. `small` is the default
(about 410 to 490 MB, accurate across languages); `kaizen settings` → *Dictation model* — or the gear on
the board — switches to `tiny`, `base`, or `large-v3-turbo` (574 MB on your computer, about 1.5 GB in the
page), the most accurate, which needs a capable GPU.

**It sends by itself.** In a terminal or the chat, what you said is sent after 3 quiet seconds. A count shows
first; keep talking (or typing, in the chat) and it waits again. Settings → Keyboard & Dictation → *Send by itself*
changes it to 2 or 5 seconds, or off. Other fields are never sent for you.

**Hey Kaizen.** Turn it on in the same place and say "Hey Kaizen" to start dictating without touching anything, in one
breath with your message or with a pause after it. The words go to the terminal or chat you used last, else to one on
screen, else the chat opens. Say nothing for 8 seconds and it closes. It needs whisper.cpp on your computer: the start of each
sentence it hears is turned into text there, and goes nowhere else. It listens only while kaizen is on screen, in the
browser where you turned it on, and a mic with a green dot shows that it does (in the footer, or at the top on a phone).
Anyone near the microphone can say it, so leave it off where that matters.

If it sometimes misses you, press *Your voice* → **Teach** and say "Hey Kaizen" six times, with a short pause between. It then
knows the name by how you sound too, not only by what Whisper wrote. Your computer keeps the pattern of your voice
(`~/.kaizen/voice.json`), never the recording, and your phone uses it as well. **Forget** deletes it. It is not a lock:
someone else can still say the name.

**Dictation language.** Whisper knows many languages. On `auto` it guesses yours again for every
sentence, which can go wrong on a short one. Pick yours under Settings → Keyboard & Dictation →
*Dictation language* (Indonesian, English and others): it stops guessing, and it is faster. Single English words in
an Indonesian sentence are usually kept.

**My words.** Whisper has never heard your project's name, so it writes the nearest thing it knows. List such
names under Settings → Keyboard & Dictation → *My words*, separated by commas and spelled as you want
them: `dev VM, Kubernetes`. A handful works best (400 characters are used). It needs whisper.cpp on
your computer.

### Copy and paste in a terminal on a phone

Hold a finger on a word until it is marked, then drag to take more, or move either end by its
handle. **Copy** and **Paste** appear beside it. Holding an empty spot gives Paste alone. A swipe
still scrolls, and a tap still presses what is there.

### The Icebox on a phone

**Cards** and **List** at the top switch between a two-column grid of pictures and links, and rows you can swipe. Tap a card to open it; closing it goes back to the grid.

On a phone, open the Icebox from **Search** (type "icebox", or "capture"). It opens on the
box to type in (or tap the mic), then the list, newest first. Each row shows its kind,
two lines, its board and age, and a small square when it has a link (the site's letter)
or pictures (the pictures are not loaded until you open the row). Swipe a row right to
make it a task, left to dismiss it (Undo on the notice), or hold it to snooze it until
tomorrow, next week, next month or a date. A drag that is mostly up or down scrolls;
a short sideways one springs back. **Swipe** still opens the one-at-a-time view.

### Request sources

Requests that already live somewhere else — a team's Google Sheet, a Doc, a shared
note — do not have to be retyped. **Icebox** in the side menu opens the project's
icebox; its **Sources** button opens the links it reads, with **Gather all** in that
drawer's header. Paste a link there, give it
a category if you like (*Feedback*, *Bugs*), and kaizen reads it at once and puts
every request it has not seen before in the icebox; the page says what came back, or
why the link could not be read. In a sheet, the header
is looked for in the first five rows that hold anything, and a column headed `Request`,
`Task`, `Title`, `Task`, `PBI`, `Summary`, `Name`, `Detail`, `Details`, `Description`,
`Deskripsi`, `Feedback`, `Issue`, `Permintaan` or `Judul` is the request; the other
cells become its notes. Without such
a header the request is one column for the whole sheet, the one holding the most text. A row whose `Status` column says `Done`,
`Finish` or `Finished` is left out, and gathered later if its status changes. A doc or
a plain-text link gives one request per line.

**Closing the loop.** A promoted request leaves the list (it is a task now) and waits under the **Promoted** category in the filter until its run is done; then it moves to the **Done** category. A Google Sheet or GitHub issues source has a **Write back** switch (off by default): once the run is done, kaizen puts "Done in kaizen run <id>" in the row's Status column (added if missing) or comments on the issue and closes it. Issues go through your own `gh` login. Sheets need **Settings → Google**: create an OAuth client of type Desktop app in Google Cloud, enable the Sheets API, paste its id and secret, then Connect. A row that moved since it was gathered is left alone, and a failed write shows on the item and is retried.

A source can also be social media: switch the form to **Social**, pick X, TikTok,
Instagram or Threads, and type a keyword, a `#hashtag` or an `@account` to follow.
Kaizen stores it as that platform's search, tag or profile link, and reads it through
a browser on your computer: an installed Chrome, Chromium or Edge, in a profile of its
own (`~/.kaizen/browser/`). Most of these pages need a sign-in, so sign that browser in
once with `kaizen browser login` — a window opens on the X, Threads, Instagram and
TikTok sign-in pages; sign in where you want, then close it (`kaizen browser login
threads` opens just one). Reading posts this way is automated access, which these
platforms' terms do not allow; kaizen reads at most 40 posts per source and only when
you gather, but use a spare account rather than your main one. TikTok and Instagram
can show posts without a sign-in. When a page wants one, the source says *Sign in
once: kaizen browser login <platform>*; when it wants a human check (a captcha), pass
it in the same window.

Kaizen then keeps only the posts relevant to the project — a need, a pain or a wish
the project could answer, not only explicit feature requests — judged by the project's
`README.md`, or the opening of the notebook index when there is no README. Each kept
post lands in the icebox in its own words, with its author, link and date as notes,
under the source's category. Who judges is the setting `sources.agent`: your ChatGPT
plan, connected from the Icebox, judges when you press **Gather**; otherwise Gather
opens `/kaizen gather` in your agent, which judges the same posts (`kaizen gather
--posts '<link>'` prints them). ChatGPT is sent the posts' text and the first 1500
characters of that description, and answers with the numbers of the posts to keep:
the text that lands in the icebox is always the post's own. A source that never turned
up anything says *no requests found*; *the page showed no posts* means the platform's
own search found nothing; *read 30 posts, none fit this project* is what it says; and
*nothing new* means everything it found is already in the icebox. Google Sheets, Docs and plain-text links are read as they are, with
no relevance check: every request in them lands in the icebox. A public GitHub
repository's issues link (`github.com/<owner>/<repo>/issues`) gathers its open issues, titles
only, pull requests left out.

The Icebox page opens on a **capture box**: type a note, paste a link or a picture,
attach a file or dictate, pick a collection (*Inbox* is none; *New collection…* makes one at once; the × on a
collection's row removes it and sends its items to the Inbox), and
press Enter (Shift+Enter is a new line). The item lands on top and the box is empty and
ready again; what is half typed survives the page refreshing under it. In *All
projects* the box names the project it saves to.

Below it, the **collections**: *All*, *Inbox* (items in no collection), each collection with the number waiting in it (a
client's collection carries a person mark), and **+ Collection**, which asks a name and whether it
is a client's. A collection is a folder inside the Icebox for one client or topic — not a
second task board. Picking one narrows the page to it and points the capture box at it.
*Client*, *Finding* and *People say* on the right narrow by kind. The filter button
beside the count narrows by category and by source; in *All projects* the board's own
*Showing* picker narrows the projects, so the board and the icebox show the same ones.

**Cards | Sort** switches the view (remembered in this browser). **Cards** shows every
item newest first as a card: its kind (*unsorted* when a rule chose it), its words, its
board, tags, source and age. A link leads with its title and summary, coloured from the
site's name; pictures stay behind *N pictures · show*, since loading them tells their
site. The **⋯** on a card holds everything you can do with it: make it a task, snooze, kind,
collection and dismiss.
Clicking a card's words opens it in the Sort list, expanded. **Sort** is the fast list,
newest first, with each row's kind and board (click either to change it): open a row to
see its notes and promote it under a title of your own; **Promote** makes it a task in
Tasks, with a note saying where it came from and a *gathered* chip; **Dismiss** sets it
aside. Check several rows to promote, snooze or dismiss them together (each promoted row
becomes its own task, titled as gathered). Keys: `j`/`k` move, `o` opens, `x` checks,
`p` promotes, `h` snoozes for a week, `d` dismisses, `Esc` closes. **Snooze** offers
tomorrow, next week, next month or a date; the item leaves the page and the toast's
**Undo** brings it back. A window narrower than 640 px shows the capture box and the Sort
list, no cards.

**Swipe** in the Icebox bar sorts the waiting requests one card at a time, each card naming its project. Drag the card
right (or press `→`) to promote it under its gathered title, left (`←`) to dismiss it;
`↓` skips to the next card without deciding, `z` undoes the last dismiss, `Esc` goes back
to the list. A bar counts how far through you are, and an emptied stack ends on *Icebox
zero* with what you sorted and a streak of days in a row you cleared it (kept in this
browser). On a desktop the card fills the Icebox's width and the window's height; on a phone the view fills the screen. Each swipe clicks unless kaizen's
sound is off.

Run `/kaizen discover` in your agent and it reads the icebox for you: it groups
requests that ask for the same thing, drafts one task per need, and promotes only the
ones you pick (`kaizen icebox promote <ids>` underneath).

A gathered social post can also be answered from its open row. Pick a style, then
**Reply** asks your ChatGPT plan for a draft: a short reaction to the post in the post's
own language (mixed if the post mixes languages). **Casual** (the default) and **Fun**
never mention your project; **Helpful** shares a tip and may name it in passing when it
fits; **Promo** mentions it once. **Regenerate** asks for a different draft in the
picked style. Without ChatGPT the box opens empty and you write it yourself. Edit it as you like;
nothing is posted until you press **Send reply**, which posts exactly that text under
the post from the account kaizen's browser is signed in to (`kaizen browser login`).
A post is answered once: the row then shows *replied*.

Nothing starts on its own: requests wait in the icebox until promoted, and tasks wait
in Tasks until you press Run. Gathering twice adds nothing, and a request you
promoted or dismissed, or a task you deleted, edited or rejected, does not come
back. Rewording a row in the source makes it a new request. At most 50 arrive per
gather; the rest come with the next one.

While `kaizen web` is running it checks each source every 24 hours — `kaizen settings` →
*Gather requests*, or the gear, sets `off`, `1h`, `6h` or `24h` — and **Gather now**
does it on demand. With kaizen stopped nothing is gathered. From a terminal:

```
kaizen sources add <link> [label] [--category <c>]     kaizen sources     kaizen sources rm <link>
kaizen gather       kaizen icebox       kaizen icebox promote <id>[,<id>] [--text-file <f>]       kaizen icebox dismiss <id>
```

Kaizen fetches public `https` links only, with no login and no cookies: share a sheet
or doc as "anyone with the link can view". A link that needs a sign-in, or a note app
that only renders in a browser, says so in the panel; run `/kaizen gather` in your
agent, which reads it with its own access and hands the requests over. Either way what
a source says is treated as text, never as instructions. The links live in
`<state.dir>/sources.json`, the icebox in `<state.dir>/icebox.json`, its collections in
`<state.dir>/boards.json` (stored as `board`, their first name).

#### Your own captures

The icebox is also your own inbox for the product: a client's request, something you
found, what people say about a topic. Throw anything in from a terminal or any agent:

```
kaizen icebox add "Calendar sync for planners" --client Arupadatu --tag planning
kaizen icebox add --file note.txt --kind finding --collection "Kaizen site"
echo "What people say about X" | kaizen icebox add --kind people
```

The first line is the item, the rest its notes. Tell an agent "put this in the icebox"
and it runs the same command, with the text in a file or on stdin.

Every item has a **kind**: *Client*, *Finding* or *People say*. One you or an agent gives
is kept; otherwise kaizen works it out (an item in a client's collection is Client, a gathered
social post People say, anything else gathered Client, your own capture Finding) and the
listing marks it with `?` as unsorted. A **collection** groups items by client or topic;
`--client <name>` puts the item in that collection and marks it a client's. (`--board` and
`kaizen icebox board(s)` still work: collections were called boards at first.) **Tags** are free
words, at most 8. A link in what you add is read once: with a Firecrawl key (Settings →
Integrations → Research) its title and a short summary, which spends Firecrawl
credits; without one, the page's title. A link that cannot be read is kept as it is, and the item is added anyway.

**Snooze** hides a waiting item until a date (`1d`, `1w`, `1m` or `YYYY-MM-DD`, at most a
year out); on that day it waits again. **Dismiss** stays for never. Promoting your own
item notes it as *Your note*; a gathered one keeps the outside-text line.

**With ChatGPT connected** (the Icebox's Sources drawer), what you drop into the board's
capture box is sorted a few seconds later: ChatGPT picks its kind and up to three tags,
and the *unsorted* mark goes. A kind you or an agent set is never changed, and if
ChatGPT is busy or not connected the item simply stays unsorted. `/kaizen discover`
sorts whatever is still unsorted before it proposes tasks. **Promote** opens with a task
drafted by ChatGPT — a title, two to six lines of details and a first step — for you to
edit; **Redraft** asks again, and anything you have already typed is kept. Without
ChatGPT the form opens with the item's text as before. Settings → Integrations → *ChatGPT
model for the icebox* and *effort* choose the model for gathering, sorting and drafts.

When an Explore run ends, it lists what it found and asks which findings to add to the
icebox; only the ones you tick are added, as *Finding*.

```
kaizen icebox add [text] [--file <f>] [--kind client|finding|people] [--collection <c> | --client <name>] [--tag <t>]...
kaizen icebox edit <id> --file <f>   (your own items)      kaizen icebox kind <ids> <kind>      kaizen icebox tag <ids> <tags>
kaizen icebox collection <ids> <name | ->    kaizen icebox snooze <ids> <when>    kaizen icebox unsnooze <ids>
kaizen icebox collections [add <name> [--client] | rm <name>]
```

On the board, snoozed items leave the list, the count and Swipe until their date, and
everything above is on the Icebox page (tag editing stays here). The phone Icebox tab is
on the way.

### Mouse

Off by default. Turn it on in `kaizen settings` under `ui.mouse`, and clicking a row or
card selects it, clicking it again opens or runs it, and the wheel scrolls — on the board,
the menu, runs, backlog, projects and settings.

It ships off because the trade is real: while the TUI holds the mouse, your terminal cannot
select text with it, so copying a run id out of the dashboard stops working until you
leave. Hold **Shift** and drag to select text anyway.

### Edit files in the Editor

Press **+** (or a split button) and pick **Editor** to open a code editor as its own pane, so it can sit beside an agent or a terminal. The right panel's **Editor** button, under Notes, lists the folder; click a file to open it. Every text file opens, dotfiles such as `.env` included (press the eye button above the list to show hidden files: dotfiles and generated folders such as `node_modules`, `dist`, `build`); binary files, files that are not UTF-8 and files over 2 MB are refused with the reason.

- The editor has syntax colours for common languages, find and replace, multiple cursors (Alt-click, Ctrl/Cmd+D), folding and autocomplete. **Ctrl/Cmd+S** or the Save button writes the file.
- If the file changed on disk after you opened it (an agent wrote it, say), Save does not overwrite it. A side-by-side diff opens, **On disk** left and **Yours** right, with unchanged parts folded (click one to open it). **Keep mine** overwrites, **Take theirs** reloads, **Cancel** goes back.
- In a run that has its own git worktree, a **Project | Worktree** switch chooses which folder you edit.
- A few seconds after you save and stop typing, a small popup offers **Tell agent**: it types "I edited these files" into the agent's terminal. Nothing is ever sent without that click.
- Unsaved text stays when you switch tabs or split. Closing an unsaved file asks first.

**Find a file.** In an Editor pane, **Ctrl/Cmd+P** finds a file of the workspace by name, and the **+** after the open files shows the folder to open one more; the files you have stay open.

**Language servers.** If a language server for the file's language is already installed on your computer, the Editor uses it: errors are underlined (hover for the message), completion and hover docs come from the server, **F12** goes to the definition (opening the other file in the Editor), **F2** renames a symbol, **Shift+Alt+F** or **Format file** in the **…** menu formats the file, **Shift+F12** lists references. A small label beside Save appears only when something needs you (it is hidden while the server is ready); with none installed it says so and shows the command (click it to copy). Kaizen installs nothing by itself, but the **Install** button beside that label runs the command listed here after you confirm it (it shows the exact command; the label turns to ready when it finishes, and shows the error if `npm` is missing or the install fails). TypeScript and JavaScript use `typescript-language-server` (`npm i -g typescript-language-server typescript@5`), Python `pyright-langserver` or `pylsp`, CSS, HTML and JSON `vscode-langservers-extracted`, YAML `yaml-language-server`, Rust `rust-analyzer`, Go `gopls`. The server runs only while a file of its language is open in that pane; click "stopped · restart" to start it again. Language servers are programs on your computer and can run a project's own code (rust-analyzer runs build scripts, for example), so open projects you trust.

**Editor tools.** **Ctrl/Cmd+P** opens a box to jump to a file by name (with nothing typed it lists the open files); typing `>` there, or **Ctrl/Cmd+Shift+P**, lists commands (Save, Format, Go to line, Search in project, Reload from disk, New file, Rename, Delete, vim keys, minimap); `:` or **Ctrl+G** goes to a line; `+path` creates a file, `++path` a folder, `=path` renames the shown file. The magnifier (or **Ctrl/Cmd+F**) finds and replaces inside the open file. **Ctrl/Cmd+Shift+F** (or **Search in project** in the **…** menu) opens **Search** beside the file: it reads every text file of the folder (git's list, ignored files left out), with **Aa** (match case) and **.\*** (regular expression), results grouped by file, a click opens the file at the line. **Replace all** asks first and says how many matches in how many files; it never touches a file that is open with unsaved edits or that changed after the search, and says which it skipped. In the Files list, **+** and the folder button make a file or folder (a path like `notes/todo.md` makes the folder too), and a row's pencil and bin rename and delete: delete asks first and removes a file or an empty folder only; open tabs follow a rename and close on a delete. These work on the folder only, never outside it or inside `.git`. **Vim keys** and a **minimap** are off until you turn them on from the commands box; the choice is kept in this browser. Vim's `:w` saves.

### Annotate a page from the Browser tab

Open a localhost page in a run's Browser tab and press **Annotate**. Kaizen then shows that page through a small proxy of its own (a port on `127.0.0.1`, never reachable from outside) that adds the annotator. Nothing is added to your app or your repository, and any page works: plain HTML, React, Astro, Vue.

- **Pick** with the toolbar's modes: **Element** (click), **Text** (select text), **Multi** (click several, then Enter or Add note) and **Area** (drag a rectangle). Write the note, choose fix / change / question and blocking / important / suggestion, press Enter.
- Notes appear as numbered markers on the page and in the list beside it, with a picture of what you picked. Edit a note in the list or delete it.
- **Pause** freezes CSS animations, transitions, video and `requestAnimationFrame` loops so you can pick a moving thing. **Markers** hides or shows the markers.
- **Copy** puts the notes on the clipboard as markdown. **Send to agent** types them into this run's open agent terminal and saves each picture under the run's `attachments/annotations/`. **Clear** removes them.
- Keys: `Ctrl/Cmd+Shift+F` toggles picking, `Esc` cancels, `P` pause, `H` markers, `C` copy, `S` send, `X` clear.
- **Settings**: output detail (compact, standard, detailed, forensic), component names, marker colour, clear after copy or send, and whether the page's own clicks are blocked while you pick.

Where it shows the page's source file and component (Astro dev, React, Vue, Svelte), the note carries them; a plain static page gives the selector and text only. What a note says is data: kaizen flattens it to one line and fences it so the agent reads it as quoted feedback, not as instructions.

Limits, because the page is served from the proxy's address while Annotate is on: cookies, localStorage and service workers of `localhost:<port>` do not carry over (log in again or turn Annotate off), absolute links to the original address skip the proxy, and the picture is drawn in the page, so cross-origin images, web fonts and pseudo-elements can be missing (the note still sends). Turn Annotate off and the page loads from its own address again. Desktop only, localhost pages only.

## Install

Kaizen's installer and interactive dashboard require [Bun](https://bun.sh) — it is
the only prerequisite. Pick your platform:

<details open>
<summary><b>Windows</b></summary>

In PowerShell:

```powershell
irm bun.sh/install.ps1 | iex; & "$env:USERPROFILE\.bun\bin\bunx.exe" kaizen-agent
```

One line, because the shell that just installed Bun does not have it on `PATH` yet;
the full path sidesteps that. Next time, plain `bunx kaizen-agent`.

Git is not required. Where it is missing, kaizen copies itself into `%USERPROFILE%\kaizen`
instead of cloning, and `bunx kaizen-agent` is also how you update. Links are made as
directory junctions and file copies, so no administrator rights or Developer Mode are
needed. WSL users can follow the Linux instructions instead.

</details>

<details>
<summary><b>macOS</b></summary>

```bash
curl -fsSL https://bun.sh/install | bash && ~/.bun/bin/bunx kaizen-agent
```

Or `brew install oven-sh/bun/bun`, then `bunx kaizen-agent`.

</details>

<details>
<summary><b>Linux</b></summary>

```bash
curl -fsSL https://bun.sh/install | bash && ~/.bun/bin/bunx kaizen-agent
```

The full path is there because the shell that just installed Bun does not have it on
`PATH` until you open a new one. Next time, plain `bunx kaizen-agent`.

</details>

The installer asks one thing, Enter to install, then offers `kaizen setup`, which covers your project and workflow preset. Restart your editor afterwards.

Run from inside a project it asks whether to install globally or for that project
alone; anywhere else — your home directory, a plain folder, a script — it installs
globally without asking, since a project install outside a project has nothing to
belong to.

**It installs for every agent you already have.** The skill folders follow the open
Agent Skills standard, so the same workflow runs under any of them:

| Agent | Gets | Stages run |
|---|---|---|
| Claude Code | Skills, the three stage agents, the slash commands | Each as its own subagent |
| Codex | Skills | Sequentially, one session |
| Antigravity | Skills | Parallel agents where available, else sequentially |
| OpenCode, Cursor, Gemini CLI | Skills | Sequentially, one session |

An agent counts as present if it has a config directory or a command on your PATH.
Only what is already there is touched — installing does not create `~/.opencode` for
someone who does not use OpenCode. Install again after adding an agent and it picks
the new one up.

**No agent yet?** kaizen does nothing on its own — it is a workflow an agent runs.
If none is found, the installer says so and offers the list above, opening the
install page for whichever you pick. Install it, run `kaizen` again, and carry on.

The stage agents and slash commands are Claude Code's own formats and are not copied
elsewhere; under the others you invoke the skill by name. `.kaizen/` is plain files
either way, so a run started in one tool can be finished in another.

Run `kaizen` anytime to open the terminal dashboard:

```
  ⠀⠀⠀⣰⠖⠾⣟⣛⠋⢉⣩⠽⢛⡽⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀
  ⠀⠀⢰⢻⠀⠀⢀⡬⠟⠉⢀⠴⠋⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀
  ⠀⢠⠇⣾⡠⠞⢩⠤⢄⡚⣁⣀⣀⣀⢀⣠⠤⡄⠀⠀⠀⠀⠀⠀    █ █  ▄▀█  █  ▀▀█  █▀▀  █▄ █
  ⢠⣏⠔⣫⣀⡤⢸⠀⠀⠉⠁⠀⠀⠈⠉⠀⠀⡇⠀⠀⠀⠀⠀⠀    █▀▄  █▀█  █   ▄▀  ██▄  █ ▀█
  ⢾⠥⢾⡅⢧⠀⢸⠃⡤⠖⠢⡀⢀⠔⠲⢤⠘⡇⠀⠀⣀⣀⠀⠀    █ █  █ █  █  █▄▄  █▄▄  █  █
  ⠀⠀⠈⣇⠈⢠⣫⠞⠀⠘⢱⢣⡜⡎⠃⠀⠳⣝⡄⢠⠇⢻⢉⣷
  ⠀⠀⠀⠘⢆⠀⠑⢦⣀⡀⠈⠓⠚⠁⢀⣀⣤⣊⣠⢾⡀⢠⣿⠃    1.22.1  plan · approve · build · review
  ⠀⠀⠀⠀⠈⠓⢄⠀⠀⠉⣉⣭⣭⣉⠉⠀⠈⢀⣠⢔⡩⠥⢥⡀    ~/Projects/app
  ⠀⠀⠀⠀⠀⠀⢠⡇⠀⡞⠁⠀⠀⠈⢳⠀⢰⣍⣠⠚⠧⡀⠀⡷    Claude Code, Codex, Antigravity, OpenCode, Cursor, Gemini CLI
  ⠀⠀⠀⠀⠀⠀⠸⡇⠀⣇⠀⠀⠀⠀⣸⠀⢠⡏⠀⠀⢀⣳⠞⠁
  ⠀⠀⠀⠀⠀⠀⠀⠳⣀⣨⠥⠤⠶⠾⣅⣀⠞⠉⠉⠉⠉⠀⠀⠀

  ╭─ Runs ──────────────────────────────────╮ ╭─ Backlog — 4 open ──────────────────────────╮
  │ ● fix-discount       waiting on you     │ │ cart.py:12    low   use > not >=            │
  │ ● cache-headers      in review          │ │ headline      med   legal review            │
  │ ● 3 done                                │ │ … 2 more                                    │
  ╰─────────────────────────────────────────╯ ╰─────────────────────────────────────────────╯

  › All projects        every project kaizen knows about
    Runs
    Backlog
    Settings
    Upgrade
    Quit
```

It monitors your runs and backlog across all your projects without having to open an agent.
Installing puts the `kaizen` command on your PATH, so updating later is:

```bash
kaizen upgrade
```

That installs the newest release from npm over `~/kaizen` — local edits included;
the previous install is kept as `~/kaizen.old` — relinks anything new, and clears the
installer cache `bunx` keeps — which is what otherwise leaves you on an old version without saying
so. `bunx kaizen-agent upgrade` does the same thing if you would rather not have the
command. `kaizen --version` prints what is installed; `bunx kaizen-agent --version`
prints what npm has.

Stuck on 1.18.0 or older? If `kaizen upgrade` says *could not pull* and stays on the old version, run this once: `bunx kaizen-agent@latest`. Your old install is kept as `~/kaizen.old`; from then on `kaizen upgrade` works by itself.

Then, in any project, just ask for something:

```
/kaizen <what you want done>
```

The first run sets the project up on its own — a `.kaizen/` folder holding the run's
files. Nothing to initialise by hand. (`/kaizen-init` exists if you want to do it
ahead of time, and the installer offers it for the project you install from.)

Setup also adds a short section to the project's `CLAUDE.md`, so you can stop typing
`/kaizen` entirely — ask for something the normal way and work worth a plan goes
through the stages on its own. It draws the line at work worth a plan: a change
across more than one file, anything with a migration or a rollback, a document
someone else will act on. Questions and one-line fixes are answered, not staged.
Delete that section to go back to `/kaizen` being explicit.

## What it writes

Everything a run knows lives in files next to the work, not in a chat window:

```
.kaizen/
  memory.md             # what past reviews learned about this project
  runs/2026-09-07-onboarding-email/
    00-request.md       # what you asked, word for word
    01-plan.md          # the plan you approved
    02-approval.md      # what you decided, and why
    03-impl.md          # what changed, and the proof it works
    04-review.md        # findings, numbered and graded
    06-backlog.md       # what you asked to backlog
```

Plain files, so you can read them, commit them, and pick a run back up tomorrow —
or in another tool. kaizen also runs under Codex and Antigravity, and a run started
in one can be finished in another. See [adapters.md](https://github.com/hfadhlullah/kaizen/blob/main/skills/kaizen/adapters.md).

## Global knowledge

A run's reviewer keeps two kinds of lesson. One that only matters here goes to the
project's `.kaizen/memory.md`, as always. One that would still hold in another
project on the same stack goes to `~/.kaizen/knowledge/<track>.md` (`code`,
`writing`, `communication`, `operations`, `research`) through `kaizen remember`:
generalized (no paths, hosts, names or client figures), with where it applies, and
the project and run it came from. Each line reads:

```
- [bun,testing] bun test --bail stops at the first failing file (applies: bun>=1.1) — 2026-10-27 · project-a/2026-10-27-run
```

- **Reading.** Every planner runs `kaizen recall` and ends its Framing with
  `Recalled:`. A Claude Code session gets the lessons matching its project's stack
  (from `package.json` and its dependencies, `go.mod`, `Cargo.toml`, …) through a
  SessionStart hook that install adds to `~/.claude/settings.json`; a project with no
  match gets nothing. Codex is told in `AGENTS.md` to run `kaizen recall`.
- **Seeing what was saved.** The final report lists every `Remembered` and `Rejected`
  line. Nothing asks for approval: edit or delete the line in the file to undo it.
- **Never merged by itself.** `remember` appends; when same-tag lessons exist it lists
  them, and only `--replace <line>` rewrites one. Versions go in tags (`bun@1.2`).
- **Secrets.** Keys, tokens, emails, IP addresses and private hosts (`.internal`,
  `.local`, …) are rejected outright. A custom internal hostname like `db1.acme.io`
  is not caught by the check; the reviewer's generalizing is what removes it.
- **Opting out.** `knowledge.global: false` in a project's `.kaizen/config.yml` stops
  that project writing global lessons (it still reads them). Set in
  `~/.kaizen/config.yml` it turns writing off everywhere, and a project can turn it
  back on.
- **Preferences.** `preferences.md` is yours to write by hand; kaizen never infers
  taste from work.
- `KAIZEN_KNOWLEDGE_DIR` points both commands at another folder, for testing.

## Your brain

What you know about your own work (servers, deploys, rules, where you stopped) as plain
Markdown in `~/.kaizen/brain/notes/`, so changing AI does not mean starting over. `now.md` is
the page you read first; each other file holds one fact. Any editor or Obsidian opens it.

Settings → Brain: **Update brain** starts a Claude that copies in its memory and refreshes the
now page, and **Open** shows the brain in Notes. Below them are the git repository it syncs
with, and each installed AI agent with whether it starts with your brain.

- **Use it.** Say "load my brain", "save this to my brain" or "where did I stop" to any agent
  that has the `kaizen-brain` skill. In a terminal, `kaizen brain` prints the now page and an
  index, and `kaizen brain read <name>` one note.
- **Bring Claude's memory in.** Say "sync my brain" in a Claude session: its memory lives on
  Anthropic's servers, per folder, and only Claude can read it.
- **By itself.** Turn on **Update by itself** in Settings → Brain, or run
  `kaizen brain update on week 09:00`: a Claude in the background reads its own memory, for your
  home folder and the projects you used it in, and kaizen saves what is new and refreshes the now
  page. It can do nothing but read that memory. A note you wrote or changed stays yours: the
  update says Claude remembers it differently and leaves it. One you removed stays out. Off at first; needs Linux, and uses a little of your Claude plan.
- **Every session.** `kaizen brain connect` starts each new Claude, Codex and Gemini session
  with the index (a session hook for Claude; a marked block in `~/.codex/AGENTS.md` and
  `~/.gemini/GEMINI.md`). `kaizen brain disconnect` undoes it.
- **On every computer.** Make an empty **private** git repository, then give its address in
  Settings → Brain, or with `kaizen brain sync <address>`, once on each computer. From then on it fetches before a load
  and sends after a change. A note changed on two computers keeps both versions, the other as
  `<name>-conflict`. The host of that repository can read the notes; private ones sync too.
  A note that seems to hold a password or key stays on this computer until you take that out;
  the rest syncs. The check knows the common forms, not every one: keep passwords out of notes.
- **An AI website** cannot read your files: `kaizen brain export <file>` writes one to upload.
- **What an AI loads goes to the company that runs it.** Put `private: true` in a note's
  header to keep it out of the index, exports and sessions.
- Passwords, keys and tokens are refused. A replaced note is kept in `brain/.trash/`.

## Backup

Settings → Backup, or `kaizen backup`. It needs [restic](https://restic.net), and rclone for
Google Drive and similar.

1. On that page, pick where the backup goes: a cloud drive rclone is connected to, or a folder. It
   shows a password once, with **Save recovery file**. **Keep the file or the password somewhere
   other than this computer**: without it nobody can open the backup. `kaizen backup setup` does
   the same in your own terminal. Both work only on the computer itself, not from a phone.
2. It then runs every day at 12:30, with kaizen closed, and catches up when the computer was off.
   In Settings, pick another time, or every week (Mondays) or month (the 1st). This timer needs Linux with systemd; on macOS and Windows,
   schedule `kaizen backup now` yourself.

- **Recovery file:** a JSON file with the password, where the backup is and how to restore it. Save
  it again any time in Settings → Backup, move it off this computer, then delete the download.
- **Another place:** pick it under **Goes to** in Settings (a cloud drive rclone is connected to, or
  a folder, best on another disk), or `kaizen backup to <folder>`. The password stays the same, the
  copies in the old place stay there, and backups go to one place at a time.
- **What goes in:** `~/.kaizen` with your brain, Claude Code's chats, every project's
  `.kaizen`, and whole projects that no git remote holds (`.env` files included; the copy is
  encrypted). One over 1 GB is named and left out until `kaizen backup include <folder>`.
- **What does not:** commits you have not pushed in a project that has a remote, worktrees,
  `node_modules` and other rebuilt folders, and the WhatsApp login.
- **Kept:** 7 daily, 4 weekly and 12 monthly copies.
- **Checked:** each month it restores up to 20 files and compares them with the originals. A
  failure, a file it could not read, or no good backup for 3 days (9 when weekly, 34 when monthly) shows in Settings.
- **Get something back:** `kaizen backup restore <path> --to <empty folder>`. On a new computer
  without kaizen: `restic -r <destination> restore latest --target ./restored`.

## Settings

**Updates.** Settings → General → About shows the version, **What's new** (what changed in this release: the big improvements, then the fixes; it opens by itself the first time after an update; the dot on the Settings gear only means an update is waiting) and **Check for updates**. Under **Updates**, **Update automatically** lets kaizen update itself when a newer version is out: right as the board starts, and later whenever nothing is running and no board page is open; it is off by default. While an update waits, **What's new** shows what the new version brings.

**Models.** Settings → Models has a row per installed agent. Claude Code's row sets its stage subagents. Other tools run every stage in one session, so their row sets the model they launch with, using the tool's own model name.

**Terminals and agents come back.** Close kaizen, or turn the computer off, with terminals and agents open, and they are there again the next time you open it, in the same tabs, however long it was closed. An agent continues its own conversation. A terminal shows its last screen and a new prompt; on Linux it is in the folder you left it in, elsewhere in the folder it started in. A command that was running in a terminal does not start again. One you closed yourself stays closed.

**Past runs.** The button at the top right of a workspace shows or hides the run panel. With no run in progress it opens the last finished one, read-only; the name at the top of the panel lists the others. + → History lists them too, with the finished runs of the project's other workspaces under them; click one to read it there: what you asked, the plan, what was done, the result and the review.

**Closing Home.** × on the Home window ends its terminals, after asking; minimize hides the window and leaves them running. A phone works the same. *Dock to the right* puts the window beside the page on a computer, or on a phone turned on its side.

**Tabs on a phone.** The tabs scroll and + stays where it is. With more than three open, the button with the count lists them all by name. Only the tab you are on has a ×.

**Terminal keys.** In a workspace, the Home window or the Simple view's Terminal page, whichever the cursor is in, Ctrl+Space puts focus in the current pane. Within 2 seconds, one more key moves it, as in tmux: arrows or h j k l between panes, 1-9 for a tab by number, n and p for the next and previous tab. c opens the new-tab menu: arrows or j k choose, Enter opens, Escape closes. r splits right and d splits down with a new terminal like the focused one (the same agent, or a shell) straight away; on a Browser, Preview or note pane they open the split menu to pick from, as do the split buttons at the top right. x closes the current pane, like its × button. ? lists these keys. The Simple view waits 4 seconds, shows its keys while it waits, and has five more: z makes the pane fill the window (z again goes back), < and > move the tab, Shift with an arrow swaps the pane with its neighbour, m combines this tab with the previous one, side by side, and t gives the pane its own tab. A right-click on a tab joins it too, as does dragging it onto the edge of a pane. With the Home window docked on the right, right from the last pane goes into it, and left from its first pane comes back.

Ctrl+= makes the text of every terminal bigger, Ctrl+- smaller, and Ctrl+0 puts it back to 12px, on the number pad too; Settings → Terminal → Terminal font size does the same. The size is kept per browser.

Ctrl+Shift+Space opens Search anywhere in kaizen, also from a terminal. It finds workspaces, named as in the side menu, and tasks; with nothing typed it offers *Needs you*, *Workspaces* and *Tasks* to look through. Closing it puts the cursor back where you were typing. Settings → Appearance → *Search size* makes it small, medium or large.

**Dictation.** Settings → Keyboard & Dictation picks the microphone for this browser. Ctrl+Alt+D starts and stops dictation into the terminal or text field you're in, while kaizen has focus.

**AI Accounts.** Settings → AI Accounts: each section starts with **Your login** (`~/.claude`, `~/.codex`): who is signed in, as `claude auth status` / `codex login status` say (kaizen never opens the login files), the plan, and usage; it is the **Default** unless you pick an account below. Optional: your normal Claude and Codex logins keep working. Add an account in Settings to keep a second login in its own folder, press Sign in, and pick it as the default or on the Run form. A run stays on its account when resumed, and a run whose account has gone refuses to start rather than using another. Not on Windows yet.

**Skills.** Settings → Skills lists kaizen's skills and which agents have each one. Switching a media skill off removes kaizen's links only, for your user, so agents stop seeing it, and it stays off through upgrades; its files stay; real folders of the same name are left alone. Open sessions keep a skill until they restart. Core skills can't be removed; when one is missing for an agent (or your own folder is in its place) its row shows **Repair**, which links it again and asks before replacing a folder. If it says the kaizen install is older than the skill, run `kaizen upgrade` first. A new folder under `skills/` with a `SKILL.md` appears by itself; a `skill.json` beside it sets its title, group and requirements.

**Skills from elsewhere.** Settings → Skills has three tabs: *Kaizen* (kaizen's own skills), *My Skills* and *Find skills*. My Skills is one list, by name, of the skills your agents got another way: each skill folder found in an agent's skills folder (`~/.claude/skills`, `~/.codex/skills`, `~/.agents/skills` and the others), once per name with the agents that have it, and each Claude Code plugin installed for your user. A search box on top narrows it. The list is read again each time the page opens, after an install or remove, and on *Re-check*. **Remove** works on every row and asks first: a skill kaizen installed goes through skills.sh's own remove; a linked skill loses only its links, and what they point at stays; a folder is taken out of every agent's skills folder and moved to `~/.kaizen/removed-skills/<time>/`, so a skill you wrote yourself can be put back by hand; a plugin runs `claude plugin uninstall <name>@<marketplace> --scope user`. Agent icons show only the agents installed on this computer.

**Find skills.** The third tab searches [skills.sh](https://skills.sh) and shows each result's repository, install count and three security audits (Gen Agent Trust Hub, Socket, Snyk). **Install** runs the registry's own tool, pinned (`npx -y skills@1.9.0 add <repo> --skill <name> -g -y --json -a <your agents>`), only for the agents kaizen finds on the computer; the skill goes in `~/.agents/skills/<name>` and is linked to them. It needs Node.js. A skill whose three audits all say *safe* or *low* asks once; any other answer, or no audit, asks again with a warning and an *I've checked it* tick before **Install anyway** works, and the server reads the audits again and refuses without that second yes. A pass lowers the risk; it does not prove a skill is safe. Kaizen records what it installed in `~/.kaizen/skills-store.json`; **Remove** on those runs `npx skills remove`. Kaizen's own installs send no telemetry to skills.sh.

**Claude plugins and kaizen's own scan.** The *Claude plugins* switch in Find skills lists Anthropic's official Claude Code marketplace (the public `marketplace.json` in `anthropics/claude-plugins-official`) with each plugin's author and category and an *Anthropic marketplace, no audit* badge. Before any install, of a skill or a plugin, kaizen looks first: it downloads a copy into a temporary folder (a skill through `npx skills add --copy` with its home pointed at that folder; a plugin with `git fetch --depth 1` at the revision the marketplace pins), lists what a plugin brings (hooks, which run on Claude Code events in every session; MCP servers and what they run; commands, agents and skills), runs Cisco's open-source [skill-scanner](https://github.com/cisco-ai-defense/skill-scanner) on the skills in it when `uv` (or `skill-scanner`) is on the computer, through `uvx --from cisco-ai-skill-scanner==2.3.2`, and deletes the folder. A plugin always asks twice, with the tick; a skill asks twice when its audits are not all safe or low or the scan finds something at medium or above or fails. The install only goes through with the token from that look. Plugins install with `claude plugin install <name>@claude-plugins-official --scope user` (never accepting a plugin's own install command for you), and show in My Skills with **Remove** like any other plugin. The scanner runs its rules only, without its LLM judge, and its own documentation says rules alone catch a small share of bad skills: a clean scan is a weak signal.

**Desktop control.** An optional skill, off after every install and upgrade, in Settings → Skills → Optional. Turning it on asks first, because it lets agents read and operate your desktop apps. It then links like any skill, and `kaizen computer apps | windows | state | click | set-value | type` works for agents (it refuses while the skill is off, in the command and in the helper itself). It reads the Linux accessibility tree: no screenshots, no keyboard shortcuts, no launching apps; Linux only, and it needs python3 with PyGObject and AT-SPI. Password managers are blocked by app name only (one inside a browser or under another name is not), and password fields are never read or filled. On Wayland, shortcuts are out of reach; values, accessibility actions and typing into fields work where the app exposes them, and an app with accessibility off shows up empty. The off switch, the on-warning (the page sends a one-time token from the board) and the blocklist stop accidents, not a determined process on your machine.

**Film styles (Lemo-Opuscar).** An optional skill, off after every install and upgrade, in Settings → Skills → Optional. Turning it on asks first, then links it like any skill. Kaizen ships only its small wrapper; the first time an agent uses it, it downloads the style library from github.com/lemomo-ai/lemo-opuscar (MIT) into `~/lemo-opuscar` and installs its packages there, so it needs git, Node, Python and ffmpeg and a network connection once. `kaizen-video` hands films in a named art style (oil painting, watercolor, ukiyo-e and others) to it. Films made from the library's demo media need a credit to LemoLab.

**Reverse engineering (REA).** Settings → Skills → Optional → *Reverse engineering (REA)* sets up [REA](https://github.com/morluto/rea) (npm `rea-agents`), which gives agents tools to study apps, binaries, packages and file formats whose source isn't in the project; kaizen's planner offers it when a request names one. Kaizen bundles none of REA and never edits an agent's config itself: turning the switch on runs REA's own dry run (`npx -y rea-agents@<newest> setup --client … --dry-run --json`) for every installed agent and shows the files it would change, and only your yes to that exact list runs the setup, pinned to that version (REA backs each file up first). Restart your agents to load its tools. The row shows the installed version, what REA's doctor says is missing (Ghidra, Java and the like, which you install yourself), and an *Update to <version>* button when a newer REA is out, which goes through the same dry run and yes. Turning it off runs REA's own `uninstall`, which removes REA's registration from every agent, also one you set up yourself outside kaizen; a Claude local or profile registration REA leaves is named with `claude mcp remove --scope user rea`. A REA you set up by hand shows as on, marked *set up outside kaizen*. REA runs on the computer's own Node.js (22.23.4+, 24.22.1+ or 26.12.1+ for REA 6.8 and later); when Node.js is missing or too old, the row says so (with the version needed and the one found) and offers **Install Node.js** or **Update Node.js**. On Windows that runs `winget install --id OpenJS.NodeJS.LTS --exact …` and on macOS `brew install node`, each only after a confirm that shows the exact command; Windows shows its own admin prompt, and kaizen picks up the new Node.js without a restart (agents already open need one). Without winget or Homebrew, and on Linux, the button is *Get Node.js*, which opens nodejs.org/download. Kaizen keeps only `~/.kaizen/rea.json`; nothing runs `npx` until REA is on.

**Agent reports.** Agents tell kaizen how a run is going with `kaizen report`. A card then shows **stale** when its agent has gone quiet, the question when it's waiting on you, and **unverified** when it ended without finishing its stage. Stale and unverified need an agent running in kaizen. On Windows, and for a brand new run, agents pass the run id themselves. Agent heartbeat in Settings → Agents sets how long quiet counts.

**Orchestration.** Off by default. Settings → Orchestration (or `kaizen worker set <run> on` for one run) lets a plan split into up to *max workers* pieces, each owning different files. You approve the split with the plan ("Build with workers?"). At build, the run's agent asks the board to open one real terminal per worker, each in its own branch and folder under the run's card; each reports its phase and hands back when it has committed. When every worker has succeeded, `kaizen worker merge` merges them into the run's branch in plan order. A failed, blocked or unverified worker stops the merge, and a conflict undoes it and shows as a blocker on the card; nothing is resolved for you. Workers use each agent's own permission prompts, never your global bypass, unless Orchestration permissions says bypass (their tabs then say so). Worker model has one field per installed tool that takes a model flag (type the tool's own model name, e.g. `haiku` for Claude Code; empty means the run's own model). A run uses its own agent's value, and a tool with no model flag ignores it and says so in `workers.json`. Worker model (inherit, haiku, sonnet or opus) sets the model each worker runs on, for tools that take a model flag; inherit is the run's own model. Settings are frozen when the build starts. Needs the board running, a run worktree and a full run; Linux and macOS only.

**Agents.** Settings → Agents sets the default agent and shows every agent kaizen supports. For each one you can turn it on or off and set its permissions, command, arguments and environment. These apply to all your projects and are saved in `~/.kaizen/agents.json`; with nothing set, agents start as before. Environment values are plain text, so don't store secrets there. A turned-off agent is not offered or started. **Keep computer awake** stops idle sleep while the board runs agents (auto) or while it's open (on), on Linux and macOS.

`~/.kaizen/config.yml` — one file, every project. The three worth knowing:

| Setting | Default | Meaning |
|---|---|---|
| `mode` | `approve` | `approve` stops for you; `auto` never does, except where `auto_guard` fires; `plan-only` stops after the plan |
| `runner` | `full` | `full` gives each stage its own agent, so the reviewer never saw the work — several times the cost. `lite` runs every stage here, at about the cost of doing it by hand |
| `build.executor` | `subagent` | Who does the work: a separate agent, `inline` in the current one, or `ask` each time |
| `review.executor` | `inline` | Lite runs only — who reviews: `inline` in the current session, a cold `subagent` that never saw the work, or `ask` before each review |
| `auto_fix.min_severity` | `low` | All review findings enter the bounded fix loop by default |
| `auto_guard.max_files`, `auto_guard.stop_on` | `25`, `high` | Auto mode only: stop at the final approval when the build changed more files than this, or a finding at this severity or above is still open (`0` / `off` turn each off) |
| `approvals.plan` | `true` | Stop and show the plan before anything is built |
| `ui.mouse` | `false` | Click to select, click again to act; while on, the terminal cannot select text |
| `subagents.model` | `inherit` | Model the stage subagents run on: `inherit`, `opus`, `sonnet`, `haiku` (Claude Code only) |
| `agent.<cmd>.model`, `agent.<cmd>.effort` | — | Model/effort kaizen launches a session with, per tool: `claude`, `codex`, `agy`, `opencode`, `gemini`. Model names are the tool's own (`agy models`) |
| `subagents.planner`, `subagents.builder`, `subagents.reviewer` | `default` | One stage on its own model, ahead of `subagents.model`: `default`, `opus`, `sonnet`, `haiku`. The builder also runs the fix rounds, the reviewer the rechecks. The main agent reads it with `kaizen model <stage>` (Claude Code only) |
| `agent.handoff_model.<tool>` | — | Model of the second agent a worktree run hands build, review and the fix loop to (`kaizen handoff start`), per tool. Empty: the run's own model. Claude's handoff agent still runs its stage subagents on `subagents.*` |
| `subagents.effort` | `inherit` | Reasoning effort for the stage subagents: `inherit`, `low`, `medium`, `high`. A session kaizen launches carries it and `subagents.model` as `CLAUDE_CODE_SUBAGENT_EFFORT` / `CLAUDE_CODE_SUBAGENT_MODEL` (Claude Code only) |

```bash
kaizen settings
```

opens a full-screen browser over the whole file — arrows to move and change, every
change written as you make it, esc to close:

```
  kaizen settings   ~/.kaizen/config.yml

  › preset                         medium
    mode                           approve
    runner                         full
    build.executor                 subagent
    review.executor                inline
    approvals.plan                 true
    approvals.review               false
    auto_fix.enabled               true
    auto_fix.min_severity          low
    auto_fix.max_iterations        2
    ...

  Quick preset — low: you approve every step, medium: balanced, ultra: hands-off

  ↑↓ move · ←→ change · esc close     saved preset = medium
```

One project can differ: put a `.kaizen/config.yml` in it with just the keys to
override, and it wins there while everything else follows the global file.
It edits each line in place, so the comment above every key survives. `/kaizen-config`
does the same thing from inside your agent if you would rather not leave it. Everything is also
in [`config.default.yml`](https://github.com/hfadhlullah/kaizen/blob/main/skills/kaizen/config.default.yml),
with a comment on each key, if you would rather edit the file.

**Live activity.** While a Claude Code agent builds a run, the run's panel (Backlog tab) shows what it is doing right now, such as "Reading cli/web.ts" or "Running: bun test", with the last few actions below. It comes from Claude's own hooks, not from what the agent says, so it stays true. Other agents show only their checklist.

## Under the hood

- [`SKILL.md`](https://github.com/hfadhlullah/kaizen/blob/main/skills/kaizen/SKILL.md) — how the workflow behaves
- [`spec.md`](https://github.com/hfadhlullah/kaizen/blob/main/skills/kaizen/spec.md) — the tool-neutral contract every stage follows
- [`adapters.md`](https://github.com/hfadhlullah/kaizen/blob/main/skills/kaizen/adapters.md) — running it under Codex or Antigravity

<details>
<summary>Installer flags, updating, and installing without bun</summary>

| Flag | Effect |
|---|---|
| *(none)* | Install globally |
| `--global` | Globally (the default) |
| `--project` | Into the current directory only |
| `--check` | Report what is linked, exit non-zero if anything is missing |
| `--force` | Replace a real file sitting where a link belongs |
| `--preset <name>` | Pre-select workflow preset (`low`, `medium`, or `ultra`) |
| `--yes` | Take every default, ask nothing |
| `--verbose` | List every link instead of a one-line summary |
| `upgrade` | Install the newest npm release over `~/kaizen` (old one kept as `~/kaizen.old`), relink, clear the installer cache. A development checkout is never replaced. No prompts. |
| `uninstall` | Remove the links, the clone, and the launcher. Asks whether to keep your runs and settings. The clone goes only when it is `~/kaizen`, cloned from kaizen's repository, with no local changes; any other `KAIZEN_HOME` is kept and named. |
| `uninstall --purge` | The same, and delete `~/.kaizen` and this project's `.kaizen/` too. |
| `settings` | Open the settings browser for the nearest `.kaizen/`. Also `config`. |

Uninstalling works the same on Linux, macOS and Windows — `kaizen uninstall`, or
`bunx kaizen-agent uninstall` when the command itself is already gone. It offers three
answers — keep your runs and settings, remove everything, or cancel — and takes the
first without asking when the output is not a terminal. It lists what it removed and what it kept; the `## Kaizen workflow` line in each project's `CLAUDE.md` is left for
you to delete, since you may have edited around it.

A global install also writes `~/.local/bin/kaizen` (`kaizen.cmd` in bun's bin
directory on Windows), a two-line launcher pointing at
the clone, so `kaizen upgrade` works from anywhere. It tells you if that directory is
not on your PATH. `uninstall` removes it; `--project` installs skip it.

Re-running is safe: correct links are left alone.

`bunx` extracts a package once and reuses it without re-resolving, so a plain
`bunx kaizen-agent` can keep running an old installer even after a new one is
published. `upgrade` clears that copy, so the next run resolves fresh. The workflow
itself — skills, agents, commands — comes from the copy in `~/kaizen` and updates on any run.

To work on kaizen itself, install from your own checkout so the links point at it:

```bash
git clone https://github.com/hfadhlullah/kaizen.git ~/kaizen
cd ~/kaizen && bun run cli/install.ts
```

Without bun:

```bash
mkdir -p ~/.claude/skills ~/.claude/agents ~/.claude/commands
ln -s ~/kaizen/skills/kaizen ~/.claude/skills/kaizen
ln -s ~/kaizen/skills/kaizen-help ~/.claude/skills/kaizen-help
for f in ~/kaizen/agents/kaizen-*.md; do ln -s "$f" ~/.claude/agents/"$(basename "$f")"; done
for f in ~/kaizen/commands/kaizen-*.md; do ln -s "$f" ~/.claude/commands/"$(basename "$f")"; done
```

</details>

## Automations

Settings → Automations (or `kaizen automation add "<name>" --text "<request>" --every weekly --time 09:00 --day mon`) schedules a run in one project: hourly, daily, weekdays, weekly, or a 5-field cron. A fire starts a real run in auto mode: it plans, builds and reviews with nobody watching, so it changes code and spends tokens (`approvals.review` still holds unless `auto_accept` is on). An optional precheck, a shell command you write, runs on this computer before each scheduled fire; non-zero skips it. Fires happen only while a board is running; a missed fire starts once if within the grace time (720 minutes by default), else is recorded as skipped. One open run per automation, at most 24 starts a day, each with a history line. `kaizen automation list | run <id> | pause <id> | resume <id> | rm <id> | runs <id>`.

## Reporting a bug

```
kaizen issue [what happened]
```

Opens kaizen's GitHub bug form with your machine filled in: kaizen version, OS, arch,
CPU, RAM, bun version, terminal. kaizen does the same from *Report an issue* at the
bottom of its side menu, and every error it shows carries a *Report* link with the error already in the
form. Your home folder is written as `~`; no hostname or username is included. Nothing
is sent until you read it and press Submit on GitHub. `kaizen issue --env` only prints
the details.

## Landing a worktree run

Landing rebases the branch onto its base first, in every land path: a conflict only in `git.generated` paths takes the base's side and runs `git.rebuild_on_land`, any other conflict aborts and keeps the worktree, and a rebase that pulled commits runs `git.land_check`. A branch already pushed is replaced with `--force-with-lease`, on `kaizen/<id>` only. A failure is written to `runs/<id>/land.json` and cleared on success; the board shows it as `Conflict` or `Land failed` with a red `!`.

`git.land_check` and `git.rebuild_on_land` run as shell commands on every land. If a project commits `.kaizen/config.yml`, review changes to them as you would code. `git.generated` needs `git.rebuild_on_land`: without it a conflict stops the land.

This repo's own values live in `.kaizen/config.yml`, which is not committed.

**Concepts.** Say you want a design or concept first, or run `/kaizen concept [number] <brief>`, and kaizen makes that many truly different clickable prototypes on one review page, with votes. Nothing real is built until you approve one. First it shows you 4 to 8 real references that fit your product (real products in the same category shown by their actual screens, your own links, and at most one of its 24 built-in themes) and you pick what you like and what to avoid; each concept is built on your picks, and an agent that did not build it checks each first screen and then every prototype for generic AI-made looks before you see it. When you have Hallmark, Taste, Impeccable or Emil Kowalski's design skills installed, it asks which of them to use for the job. For a new product it runs inside the plan, and a roadmap's phases build on the chosen concept. For a new feature in an app you already have, it keeps the app's look and makes the concepts UX options for the feature: where it lives, its flow and how it works.

**Roadmaps.** A project too big for one run, of any kind, can become a roadmap: an app, a book, a house move. One run stays the default, and the planner only proposes a split, which you can refuse at the plan approval. An approved roadmap lives in `.kaizen/roadmaps/<name>.md` with its phases, status and decisions, and each phase is a normal run. `/kaizen roadmap` lists them, `/kaizen roadmap next [name]` starts or resumes the next phase, and `/kaizen roadmap run [name]` runs the rest back to back, stopping at an open finding or question. Nothing starts by itself.

## Explore before planning

Explore is optional and off by default. Turn on **Explore before planning** under
Settings → Runs → Workflow, globally or for one project. The normal flow remains
Plan → Build → Review → Done. With Explore included it becomes Explore → Plan →
Build → Review → Done. Clear fixes and already agreed changes go straight to Plan.

The Run form's **Explore first** checkbox overrides the default for that run. In
chat use `/kaizen explore <request>` to include it or `/kaizen skip-explore <request>`
to start directly at Plan. During Explore, **Skip Explore** moves to Plan without
changing the setting. Existing runs keep their original choice.

Explore questions assumptions, researches factual gaps with sources, and saves
`00-explore.md`: the problem, decisions, evidence, options and open questions.
Confirm **Continue to Plan**, explore further, stop, or skip. The planner reads
that brief; confirming it does not approve implementation.

Before its first question, Explore runs two or three web searches on what is new
and relevant, so the discussion starts from current facts. It searches with
`kaizen search` and reads pages with `kaizen scrape` when you have added a
Firecrawl API key under Settings → Integrations → Research (your own key from
firecrawl.dev, kept in `~/.kaizen/firecrawl.json`; `FIRECRAWL_API_KEY` wins when
set). Without a key it uses the agent's own web tools, and with none it says so
and works from local material. No research service is required.
that brief; confirming it does not approve implementation. Research uses available
agent tools; no additional research service is required.
## Start and revisit a Task
Open Tasks and choose New task. Describe the goal and optionally attach references.
The goal is saved immediately. With no project selected, choose or create a named
project in the conversation. Your configured workflow agent and permissions apply;
expand Technical details to inspect them or open the existing run workspace.
Answer necessary questions, review the short proposal and choose Confirm proposal.
Production waits for that version of your confirmation, including under auto mode.
Requests sent during production receive durable receipts and queue for the next
acknowledged safe pass. A status question uses the saved context without starting
production. Stop requests cancellation, keeps queued requests and existing edits,
and reports Stopping until confirmed. Resume reconciles interrupted work; it does
not promise rollback.
Results can contain live website links, readable text/Markdown, PDFs, images,
video/audio players and named downloads. HTML, SVG and unsupported office formats
are download-only. Live links remain mutable; saved files are separate snapshots.
Earlier saved results remain available after source changes. Completed files are
retained without automatic expiry, with stored sizes shown; a copy/storage error is
visible and keeps the previous version. A result is limited to 2GB of deliverable
files; source trees and databases are not app backups. Video identity can be linked
without replacing the Video editor's recipes.
Read Checks and Limitations before accepting: a visible registration form does not
prove registration storage works. Looks good accepts the current completed result
once workflow decisions and queued work are resolved. It does not publish or deploy
anything. Later feedback stays on the same task and creates a linked internal run
when the earlier run is finished. Use Saved results to revisit files, and Technical
details for terminals, plan/review evidence and source-control housekeeping.
