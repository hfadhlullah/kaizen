---
description: Settings → Agents, Models and AI Accounts: per-user agent preferences, the model lists read from each tool, and extra logins per tool
tags: [project, web-board]
sources: [cli/agent-prefs.ts, cli/keep-awake.ts, cli/accounts.ts, cli/models.ts, cli/models.test.ts, cli/state.ts, web/components/settings/agent-rows.tsx, web/components/settings/account-rows.tsx, web/lib/settings/use-model-choices.ts]
updated: 2026-12-28
---
# Settings agents and accounts

Part of [[Web board]]. The page around these rows: [[Web board/Settings]].

## In plain words
Three Settings pages about the AI tools kaizen runs. Agents: which ones are on, which is the default, and what each may do without asking. Models: which model each tool uses. AI Accounts: who is signed in to each tool, and extra logins to switch between.

## What it does
**Agents.** Laid out after Orca's (run `2026-10-31-settings-agents-page`). `web/components/settings/agent-rows.tsx` (`AgentDefaultRow`, `AgentPermissionRow`, `AgentCard`) draws Default agent (chips, `agent.default`, scoped), Permissions and Installed above the ordinary rows (Running agents). The run's workflow choices are on the Runs page and models on the Models page. Per-user preferences live in `~/.kaizen/agents.json` (0600, `cli/agent-prefs.ts`; `GET`/`POST /agent-prefs`, POST under `strict()`): enabled, permissions, command, arguments, environment. No file means launches are unchanged. `agentUsable()` in `cli/state.ts` gates every offered list and Auto; `launchRun` refuses a turned-off agent; turning off the global default moves it to Auto (in the `/agent-prefs` POST), and `POST /settings` refuses a turned-off default ("That agent is turned off"). An agent that is not installed shows "Not installed. Install it to use it." with no Enabled switch.

**Models.** The model fields offer the tool's own current models: `GET /models?agent=<cmd>` (only a known agent command; `modelsOf` in `cli/models.ts`, kept 10 minutes) reads Claude Code's `~/.claude/cache/model-catalog/*-cc.json` (plus the aliases opus/sonnet/haiku/fable) and Codex's `~/.codex/models_cache.json`, and runs `gemini models`, `agy models` and `opencode models`; `useModelChoices` (`web/lib/settings/use-model-choices.ts`) fills the field's datalist. A tool that lists nothing leaves a free text; any typed name is still taken. `agent.model.<tool>` (installed tools only) feeds `agentConfig`, ahead of a hand-written `agent.<tool>` block; Claude has a row too (the main session) beside `subagents.model` and the per-stage `subagents.planner|builder|reviewer` rows. `agent.handoff_model.<tool>` rows sit in Models → Handoff session (`PLACES` in `web/lib/settings/settings.ts`).

**AI Accounts.** `cli/accounts.ts` (run `2026-10-31-provider-accounts`): `~/.kaizen/accounts.json` (0600) and a 0700 folder per account, which the tool fills; kaizen stores no token. `resolveAccount` takes a pick, "" for the normal login, or the tool's default, and returns an error rather than falling back. `launchRun` resolves pick, then the run's latest session record (`account`; a run started on the normal login stays there), then the default, and sets `CLAUDE_CONFIG_DIR` or `CODEX_HOME` on the launch. `/shell` and Claude resume follow too. Other headless calls (commit message, gather, chat) stay on the normal login.

## Where it lives
- `cli/agent-prefs.ts` — the preferences file, `bypassForLaunch`, and what the page may see of them.
- `cli/keep-awake.ts` — `agent.keep_awake` (off/auto/on, machine-wide): holds `systemd-inhibit` or `caffeinate` while the board runs agents (auto) or is open (on).
- `cli/models.ts` — each tool's model list; `cli/models.test.ts` checks the Claude catalog and Codex cache parsers.
- `cli/accounts.ts` — accounts, `resolveAccount`, `loginStatus`.
- `web/components/settings/agent-rows.tsx`, `web/components/settings/account-rows.tsx` — the rows (`NormalLoginCard` is the "Your login" row).
- Routes in `cli/web.ts`: `/agent-prefs`, `/models`, `/accounts`, `/agents` (the choices a launch form offers).

## Details
- Bypass: a Settings bypass goes through the Run form's `yolo` path, so the session record and card mark follow. New agent launches also have a per-launch bypass switch: in the phone's New sheet (`web/components/phone/phone-sheets.tsx`) and at the top of the agent list in the workspace's add menu (`web/components/run/run-add-menu.tsx`). It starts from the saved default (`bypassDefault` from `/agents`) and resets each time the menu opens; only a flipped switch sends `yolo`, so an untouched one leaves each agent's own saved setting in force. `bypassForLaunch` gates it by the flags a tool supports; account sign-in never gets bypass flags.
- Environment reaches an agent as `env K=V` argv (visible in the process list; `envWorks` is false on Windows), never in the command returned to the page, and the page only sees names. Command and arguments refuse shell characters because the manual command joins them unquoted.
- Normal login (run 2026-11-09-accounts-normal-login): `GET /accounts` also returns `normal` (one per installed tool: `signedIn`, `who`, `plan`, `via`, `usage`, `isDefault` when no account is the default) and `who`/`plan`/`via` on each account. They come from `loginStatus()` in `cli/accounts.ts`: `claude auth status --json` / `codex login status`, with `CLAUDE_CONFIG_DIR` / `CODEX_HOME` for an account and unset for the normal login, raced against a timeout, cached a minute in `cli/web.ts` (`acctLogin`, cleared on any account change). Its Default posts `id: ""`; Sign in posts `/shell` with `home: true`, `account` and `login: true`, so the login opens in the Home window (see [[Web board/Home workspace]]).
- Usage per account reads the account's credentials file server-side, so on macOS, where Claude uses the Keychain, it may show nothing. A usage check that fails keeps the row's last good reading (`keepGood`); with none the row reads "Usage unavailable (<reason>)", and an expired login reads "Sign-in expired. Sign in again" (`web/lib/settings/settings.ts`).
- Gemini CLI (runs 2026-11-13-gemini-accounts, 2026-11-13-gemini-keychain-agy): an account runs with `GEMINI_CLI_HOME=<account folder>` and `GEMINI_FORCE_FILE_STORAGE=true`, since Gemini CLI 0.68 keeps its login in the keychain; the normal login counts the keychain entry's existence (`keychainHas`). Antigravity shows a "Your login" row and no accounts. Cursor is not offered: kaizen launches `cursor`, while the CLI is `cursor-agent`.

## How it connects
- [[Web board/Settings]] — the page, its scope and how a row saves.
- [[Web board/Terminals]] — what a launch does with the agent, account and bypass picked here.
- [[Web board/Home chat agent]] — Home chat reads Claude Code's model from the Models page.

## Watch out
- The Claude model catalog is an undocumented cache of Claude Code and may change shape; a listed id must still pass `plainModel()` because it ends up in a launch line (comment at the top of `cli/models.ts`).
- Keep-awake holders watch the board's pid, so a crash releases them; auto counts board-run agents only (`cli/keep-awake.ts`).

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
