---
description: The Simple view: one chat with live task cards and a Tasks panel, on the same data as the full board, and how a device picks it
tags: [project, web-board]
sources: [web/lib/simple, web/components/simple, web/pages/simple, cli/claude-sessions.ts, web/components/shell/view-switch.tsx]
updated: 2026-12-30
---
# Simple view

Part of [[Web board]].

## In plain words
kaizen has two views of the same work. Full is the board as it was. Simple is one chat: you say what you want, and each task is a card in the chat that keeps itself up to date and asks you to approve or answer there. Your tasks sit in a panel beside it, and agents, terminals, the browser and the editor open in tabs. Each computer or phone remembers its own view and never changes it by itself. Full is the default.

## What it does
- **Picking the view.** `pickUi()` in `web/lib/simple/view.ts` reads localStorage `kz-ui` once, when the page loads (`web/pages/board/main.ts`); only `switchUi()` writes it, then reloads. Full's switch is `ViewSwitch` (`web/components/shell/view-switch.tsx`): the foot of the side menu, an icon when that is folded, and beside the title of a phone's Home. Simple's is "Full view" in the three dots.
- **A link into Full** (`fullHref`, `?ui=full`) shows Full in that browser tab only, until the switch is pressed (sessionStorage `kz-ui-visit`). The stored choice stays.
- **What a task needs.** `stateOf()` in `model.ts` gives each task one state: Ready for review, Needs input, Stopped, Working, To do, Resolved. `askOf()` in `acts.ts` says which answer it takes.
- **Five seconds to take a decision back.** `later()` in `store.ts` waits 5 s before an approval is sent; hiding or leaving the page sends it at once. After that `onItsWay()` shows the task as moving until the agent has taken the answer, or for 2 minutes.
- **How chat takes a message.** `SIMPLE_WAYS` in `cli/chat.ts`: a question is answered, a normal change is done directly, big or risky work becomes a saved task with a Start button. Chat never starts a run by itself, and its allowed commands are the same as in Full. A Claude reply that edited files can be put back with Undo (`POST /chat/undo`); a Codex reply and a change made by a command cannot.
- **One chat per place.** `chatOf` in `web/lib/simple/talk.ts` opens the chat this device kept for a project, else its newest, and never one of another project. A chat still loading when another place is opened is dropped (`dropShow`), or it would show, and be kept, under the wrong project.
- **Writing while it answers.** Send always works: the message shows at once as Waiting (`QueuedMessages` in `web/components/shared/queued.tsx`, Full's Chat too), with Edit and Remove, and goes when the answer is done. `sending` in `home-store.ts` is about the open chat only, so one chat never blocks another; `anySending()` covers all. See [[Web board/Home chat agent]].
- **The pill at the top** (`Now` in `web/components/simple/frame.tsx`) says what is running, counts what waits for you and opens a bubble with both lists. The "things wait for you" message at the end of the chat only greets: it goes once you write something in that visit. A run the board calls "Stopped while ..." is Stopped here, not Working.
- **One project at a time, or all.** `scopeOf()` in `store.ts` is the project the chat, the tab row and the Sessions list are narrowed to; its row stays marked and its name is the title. Everything, and the other pages, show all. `showOpen()` goes to the project of what it opens when another one was chosen. The saved layout always holds every project's tabs; `panes.tsx` only draws fewer.
- **Computer frame.** The page is a card with a 14 px curve beside the menu (`Frame`); with the menu folded it fills the window. On the terminal page the tab row is the top line: `Panes` takes `start` (title for screen readers, the menu button) and `end` (Tasks), so `Top` is not drawn there.
- **Project rows** say how many sessions are open, the same ones the Sessions list holds, and a dot when something waits. The total stands at Tasks. `Logo` in `parts.tsx` draws a project's own logo everywhere, else its first letter.
- **Home** is the work outside any project (`home` in `store.ts`, view `home` in `data.ts` is its folder). It is the first row under Projects, `+` opens there with nothing chosen, and Ctrl+Alt+A goes there and back. The KAIZEN logo goes to Everything.
- **Counts follow the place.** `isIn()` in `model.ts`: in a project the pill, the Tasks button and the panel count and list that project; the menu's Tasks row is always the total. Home has no Tasks button. `onScreen()` in `data.ts` says which session a place shows, and so which task stands beside it.
- **A task's page** shows what the agent does now (`Doing` in `decide.tsx`, from the run's activity). A task not started can be edited, title, notes and project in one form: op `edit` with `notes`, then op `move` on `/task` (`moveDraft` in `cli/task-service.ts`: its inbox line and files go along, nothing starts). A finished one offers Continue session (`/resume`), Commit without a push (`commitHere`) and a pull request with its own title and text (`ship.tsx`).
- **A plan's questions** (`questions.tsx`) have Simple's own look: a group of choices per question, the reason small under each label, a note on request, at full height because the page scrolls (footer under the browser: 60vh). Which options start picked and the lines sent to the agent are shared with Full's form (`usePlanAnswers` in `components/decision/plan-answers-form.tsx`).
- **Dragging a pane or tab** onto a tab joins it, onto a tab's edge puts it beside, and anywhere else on the tab row gives it a tab of its own.
- **Tabs and panes** use the same rules as the run workspace (`lib/run/layout.ts`), saved per device in `kz-simple`. A phone has one tab at a time, and an open terminal has the whole page there: no bottom bar (`app.tsx`), the menu leads to the chat and the tasks. Showing a session on a phone (`showOpen()`) closes the task page and `Look`, which would cover it.
- **Edge swipes on a phone** (`frame.tsx`). From the left edge the menu opens, over a task page too; from the right edge the page's top right button is pressed (`data-corner`: Search, a task's menu). While the browser has a page to go back to, `useEdges` takes touches within 24px of an edge from it and makes their tap or scroll itself. The key bar of a terminal keeps its own swipes on the right, and a page inside the browser pane gets its touches itself.
- **A session's project** stands beside its name in the Sessions list, its tab and its split pane while every project is listed (`whereOf()` in `data.ts`); inside one project, or where the title already says it, it is left out.
- **Sessions** lists what the board runs, and Claude Code opened outside kaizen (`cli/claude-sessions.ts` reads `~/.claude/sessions`: title, folder, state, time, nothing else).

## Where it lives
- `web/lib/simple/` holds the rules and stores: `view` (which view), `model` (states, grouping), `data` (one derived store over `lib/server`), `store` (page, open task, pending answers), `acts` (requests), `detail` (one task in full), `talk` (the chat's timeline), `sessions`.
- `web/components/simple/` holds the pieces, `web/pages/simple/` the page (`app.tsx`) and its start (`boot.ts`: host hooks, notifications, deep links).
- Styles are Tailwind; the few rules it needs beside that are scoped to `html[data-ui=simple]` in `web/ui/legacy/board.css`.
- Tests: `web/lib/simple/simple.test.ts`, `cli/web-simple.test.ts`, `cli/claude-sessions.test.ts`. The approved design is `design/concept/duet-simple-view/`.

## How it connects
- [[Web board/Server and routes]] for its reads (`/run-diff`, `/claude-sessions`), [[Web board/Home chat agent]] for the chat, [[Web board/Tasks]] for task actions, [[Web board/Annotator]] for comments from the browser.

## Watch out
- Simple is a second page over the same stores, not a second copy of the rules: a new task or run rule goes in the shared `lib/` folder, never in `lib/simple`.
- Only Full has: advanced settings, Icebox sources and sorting, staging files one by one, older result versions, the archive and the shortcut list. Simple links there.
- In Simple avoid bare `<section>`, `<main>`, `<aside>` and `<ul>`: the old stylesheet has rules for those tags. Use a `div` with a role.
- Pictures and files (pasted, dropped or attached) go with a message to a task, a task's note and a new task: `web/components/simple/files.tsx` holds them as chips. A message saves each on the board's computer first (`/term-image`, `/term-file`, `web/lib/simple/files.ts`) and sends its path, as a terminal does; one that cannot be saved stops the message. Text wins over the picture Excel or Word puts beside it.
- The focus ring is drawn inside what it marks (`outline-offset:-2px`), since a scrolling list cuts an outside one; white buttons keep it outside. Page columns are centred with padding on the element that scrolls, so its scrollbar is at the window's edge.
- `.press` shrinks a button while it is held; its `:active::after` keeps the click area full size, or a press on the rim is lost.

- Never save the pane layout before `settled` (sessions read once): an early, empty list would take saved splits apart.

## Movement
- Four classes at the end of `web/ui/legacy/board.css`, outside its layer: `.press` (tap), `.in-up` (messages, pages, tabs, opened rows), `.push` (goes back out the same way, `Push` keeps the page 380 ms; a phone's task page) and `.slide` (its menu). The Motion setting and the system's reduced motion turn all of them off.
- Check them with a browser that does not ask for reduced motion, or they look missing or fine by mistake.
