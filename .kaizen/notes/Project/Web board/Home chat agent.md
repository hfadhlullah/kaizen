---
description: Which agent Home Chat runs on (Codex or Claude Code), what Claude may do there, and the skill offers in the chat brief
tags: [project, web-board]
sources: [cli/chat.ts, cli/chat.test.ts, cli/add-project.ts]
updated: 2026-12-31
---
# Home chat agent

Part of [[Web board]] and [[Web board/Home, chat and phone]].

## In plain words
Home Chat answers using Codex or Claude Code, whichever you use; this note says which one it picks, what Claude is allowed to do in Chat, and how Chat offers kaizen skills.

## What it does
Chat runs on Codex or Claude Code, chosen per chat (`chatAgent` in `cli/chat.ts`): the user's default agent when it is one of the two and installed (the board hands it in as `Board.defaultAgent`), else Codex, else Claude Code; neither shows "Chat needs Codex or Claude Code". The chat keeps `agent` (a chat from before had Codex) and never switches: its thread or session would not resume, so a removed agent says so. Claude runs `claude -p --output-format stream-json --verbose` with the brief on stdin, `--resume <session>` on the next message, always in the scratch folder (its sessions belong to the folder they began in, so a project switch keeps the thread; every project is added with `--add-dir`). It cannot ask, so `CLAUDE_ALLOW` is the whole permission set: Read, Glob, Grep, web search and fetch, read-only commands and `kaizen task|icebox|status|recall|related|roadmap|search|scrape|send|version`; `kaizen uninstall|upgrade|prune` are denied. Edit and Write are allowed only as `Edit(//<folder>/**)` and `Write(//<folder>/**)` for each project folder and the scratch folder: a bare `Edit`/`Write` rule lets Claude write to any path, even with the user's own settings off (checked 2026-11-16), so never add one. On Windows the rule path is `//c/Users/a/…` (from Claude Code's docs; not run on Windows, and a rule that does not match fails closed: the write is refused). A refused command shows as a failed step. `parseClaudeLine` turns the stream into the same events as Codex's `parseLine`; the model and effort are Settings → Models → Claude Code's (`agentFlags`, Claude's own default when unset). The chat's project `CLAUDE.md` (else `AGENTS.md`, first 16,000 characters) goes in as `--append-system-prompt` each turn, since Claude runs in the scratch folder and would not load it. Not in Chat: Gemini, OpenCode, Antigravity, Cursor. Run 2026-11-16-chat-default-agent. The brief carries `OFFER` from `cli/add-project.ts` (see CLI → The kaizen note in a project): a plain message that fits a kaizen skill gets a one-line offer, and on a yes the agent reads the skill's SKILL.md and follows it in the chat; a build request keeps the numbered lite/full offer and the `[[kaizen:run …]]` directive (run 2026-11-16-offer-skills). Adding a project from the board also writes the kaizen note into it, and the Existing folder dialog says so.

Simple’s Everything and project chat composers use `GET /chat/model` for the selected agent and its configured default. A new chat sends its draft model with the first message. An existing chat saves its choice through `POST /chat/model` and keeps its thread. The configured model is used when the override is cleared. Codex falls back to GPT-6 Luna when unset, and Claude Code falls back to its CLI default.



`takeMoves()` returns every `[[kaizen:task …]]` and `[[kaizen:task-add …]]` line of a reply (`tasks`, `taskAdds`); the turn saves each once, in order, with a step line per task. Of several project moves or run lines only the last counts.
- **A new app, a design or "let's plan" becomes a task** in Simple, never work in the chat: one round of questions, then the task line, with the details after `||` and the advised first step as `start=`. A new project is made before its task, and that ends the turn. A stopped reply still saves the tasks it wrote, since its text says so.
- **A question with choices** is `[[kaizen:ask <question> | <choice> | …]]`, or `[[kaizen:ask task <id> | …]]` about a task: it stays in the reply as numbered text (`about` keeps the task), and Simple draws it as buttons.

In the [[Web board/Simple view]] the brief carries `SIMPLE_WAYS` in place of the offers and the "which way" question: a normal change is done at once, big work becomes a saved task. `Msg.undo` names a saved copy of the files a Claude reply edited; `POST /chat/undo` puts them back unless they changed since. `CLAUDE_ALLOW` and `CLAUDE_DENY` are the same in both views.

**Messages while it answers.** A page that sends `queue: true` gets its message kept in the chat file (`Chat.queue`, at most 20) when a turn runs; any other page still gets "this chat is still working". `runChat` sends all of them together as one turn once the answer, and the rest of a request after a project move, is done; the open stream gets a `next` event, and it works with no page open. The running turn saves its own copy of the chat, so the queue is changed on that copy (`live`). After a stopped or failed answer, or a board that closed, they are `held`: `POST /chat/queue` `{id, op: "send"}` sends them, `{op: "remove", item}` takes one back. A message that waited never answers a `[[kaizen:run]]` offer, since it was written before it.

## Where it lives
- `cli/chat.ts` — `chatAgent`, `CLAUDE_ALLOW` and `CLAUDE_DENY`, `parseClaudeLine`, the brief; `cli/chat.test.ts` tests them.
- `cli/add-project.ts` — `OFFER` (the skill offers the brief carries) and the kaizen note written into a project's agent instruction file. Since 2026-12-05 that note says `kaizen send` with neither `--localsend` nor `--whatsapp` does not guess: the agent asks the person which one. `kaizen send` is on Chat's allowed commands, so the same rule reaches Chat through the project's instructions.

## How it connects
- [[Web board/Home, chat and phone]] — the Home page, the chat routes and the popup.
- [[Web board/Settings agents and accounts]] — the default agent and Claude Code's model, which Chat reads.
- [[CLI]] — the kaizen note in a project and `kaizen send`.

