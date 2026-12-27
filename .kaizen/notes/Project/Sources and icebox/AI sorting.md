---
description: The icebox's ChatGPT side: sorting board captures, task drafts on Promote, discover sorting and Explore's findings
tags: [project, sources]
sources: [cli/chatgpt.ts, cli/icebox-ai.test.ts, skills/kaizen/discover.md]
updated: 2026-12-28
---
# AI sorting

Part of [[Sources and icebox]].

## In plain words
With ChatGPT connected, what you drop into the icebox on the board gets its kind and a few tags a few seconds later, and Promote opens with a drafted task you edit. Agents sort what is still unsorted, and Explore offers its findings for the icebox.

## What it does
`sortItem()` and `draftTask()` in `cli/chatgpt.ts` ask the user's ChatGPT plan for a kind with tags, or a task title with details; neither writes. `applySort()` in `cli/sources.ts` stores a sort only while nobody else has sorted the item.

## Where it lives
- `cli/chatgpt.ts` — `sortItem()` (schema `icebox_sort`: kind from `KINDS`, at most 3 tags, cleaned with `cleanTags`) and `draftTask()` (schema `icebox_task`: title cut at 200, details at 1500) over `ask()`; the item and `about(state)` go in the user message only, and the instructions say they are data.
- `cli/sources.ts` `applySort(state, id, kind, tags)` — re-reads the file and writes only while `sorted` is still `rules`, then sets `sorted: "ai"`: a person's (`me`) or an agent's kind is never overwritten.
- `cli/web.ts` — after `/icebox` `add` without a kind and with ChatGPT connected, `sortLater()` runs the sort after the answer, one at a time per project (a promise chain per dir), then `changed()`; a failure is logged and the item stays unsorted. Op `task-draft {ids}` answers `{ok,title,details}`, 409 when not connected or the plan fails, 404 for an unknown id.
- Settings `sources.model` / `sources.effort` (`cli/settings.ts`, "ChatGPT model/effort for the icebox") are what both calls use.
- `cli/icebox-ai.test.ts` — the tests, against a local stand-in for ChatGPT.
- Agents: `skills/kaizen/discover.md` step 2 sorts `?` items with `kaizen icebox kind` / `tag` (stored `sorted: agent`); the Explore skill (`skills/kaizen-explore/SKILL.md`) offers its sourced findings as a multi-select and adds only ticked ones with `kaizen icebox add --file … --kind finding`.

## How it connects
- Sign in with ChatGPT and the one streaming call: [[Sources and icebox/Social browser and replies]].
- What a kind, a tag and `sorted` mean on an item: [[Sources and icebox/Captures and collections]].
- Explore itself: [[Workflow/Explore]].

## Watch out
- `KAIZEN_CHATGPT_URL` points the ChatGPT host at a local stand-in for tests; only `http://127.0.0.1:<port>` or `http://localhost:<port>` is taken, so the plan's token cannot be sent elsewhere.
- Real calls took about 7–8 s (measured 2026-11-09): that is why the sort never runs before the capture answers.
- A link the owner saved on its own is a Finding: the prompt says so, and `applySort` stores `finding` for a bare link whatever the model answered.
