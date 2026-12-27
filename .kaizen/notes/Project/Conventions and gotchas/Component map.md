---
description: Which ready-made piece to use for a button, menu, form, card or settings row
tags: [project, conventions, web]
sources: [web/components/shared, web/components/decision, web/ui/index.ts]
updated: 2026-12-28
---
# Component map

Part of [[Conventions and gotchas]].

## In plain words
A lookup list for anyone adding to the board's screens: before building a button, a menu, a form or a card, find the piece that already exists here and use it, so the same thing looks and behaves the same everywhere.

## What it does
Names the existing piece for each recurring need. Every file below was found on disk (`ls web/ui web/components/<folder>` on 2026-12-28); a piece is imported through its folder's `index.ts` ([[Conventions and gotchas/React layers]]).

## Where it lives
Generic controls, `web/ui/`:
- `button`, `input`, `textarea`, `checkbox`, `label`, `select`, `switch`, `toggle`, `tabs`, `badge`, `icon` (the board's sprite), `spinner`, `skeleton`.
- Layers: `dialog`, `alert-dialog`, `sheet` (drawer and bottom sheet), `popover`, `dropdown-menu`, `tooltip`, `command` (cmdk), `sonner` (toasts).

Shared kaizen pieces, `web/components/shared/`:
- `icon-button` (every icon-only control), `chip`, `segmented`, `pager`, `empty-state`, `state-dot`, `status-mark`, `project-mark`, `client-mark`.
- `field` (label, control, help, error), `form-frame`, `attach-button`, `mic-button` with `dictation-live`.
- `action-menu` (the "..." menu), `picker` (a searchable choice), `filter-popover`, `confirm-dialog`, `ask-host` (draws `ask()`), `panel-frame`.

Decisions, `web/components/decision/`:
- `decision-bar` is the one approve / answer strip for a task and a run; its forms are `revise-form`, `plan-answers-form`, `task-reply-form`, and `inline-form` (a labelled input with a button).

By feature:
- Tasks, `web/components/task/`: `task-row`, `status-badge`, `filter-menu`, `chat-bubble`, `typing-dots`, `result-view`, `result-checks`, `artifact-view`.
- Icebox, `web/components/icebox/`: `request-row`, `request-card`, `request-phone-row`, `choice-menu`, `snooze-menu`, `collection-dialog`.
- Board, `web/components/board/`: `board-card` with `card-footer` and `card-kids`, `board-column` with `severity-menu` and `clear-menu`, the forms `card-form`, `run-form`, `task-form` shown by `board-popups`, `ws-card`, `board-mode-switch`.
- Run view, `web/components/run/`: `run-tabs`, `run-add-menu`, `pane-header`, `run-history`, `run-wait`, `run-empty`, `panel-head` with `phase-steps` and `run-progress`, `panel-tabs`, `run-picker`, `key-hint`, `project-notes`, `fix-form`, `run-footer` (wires the decision bar to the run actions).
- Source control, `web/components/git/`: `git-tab` and its `git-*` pieces.
- Settings, `web/components/settings/`: `setting-row`, `stepper`, `commit-input`, and `settings-item` to draw a row.

## How it connects
- [[Conventions and gotchas/React layers]] — where a new piece goes and what the structure test allows.
- [[Web board]] — the pages that use these pieces.

## Watch out
- What a card, the panel and the task page ask the server to do is in `web/lib/run/run-actions.ts` (`resumeRun`, `archiveCard`, `decideRun`, `acceptRun`, `acceptTask`, `answerTask`, `fixFindings`): a new button that does one of these calls it, so two places showing the same decision share one code path.
- A piece two features use goes to `shared` (`web/README.md`, *Where to add a thing*).

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
