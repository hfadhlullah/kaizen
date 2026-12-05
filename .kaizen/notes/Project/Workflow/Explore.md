---
description: The optional Explore stage before Plan: interviews, research and the saved brief
tags: [project, workflow]
sources: [skills/kaizen-explore]
updated: 2026-12-05
---
# Explore

Part of [[Workflow]].

## In plain words
An optional first step that questions an idea and researches it before any plan is made, then saves what was decided.

## Optional Explore (2026-11-08)

`explore.enabled` defaults false. New or unclear work can use Explore → Plan → Build → Review → Done; clear fixes skip Explore. The per-run checkbox and `/kaizen explore` or `/kaizen skip-explore` override the setting without changing it. `skills/kaizen-explore/` is core and uses prerequisite-aware interviews plus source-tracked iterative research. It saves `00-explore.md`, decisions and evidence limits. `stage: explore`, `explore_status: active|completed|skipped`; `awaiting: explore` is confirmation of a ready brief, not an interview round. The main thread handles dialogue under both runners. Completing or skipping enters Plan and keeps plan approval. Resume honors saved state.

## Explore looks around first (2026-11-09)

`skills/kaizen-explore/SKILL.md` has Explore run 2–3 web searches on what is new, what exists and hard limits after reading local material and before its first question, recording links and dates in `00-explore.md`. Web tools in order: `kaizen search` / `kaizen scrape` (Firecrawl, the user's key; exit 2 means none), then the host's own web tools, then local material only, said in the brief.

## Explore asks before it investigates (2026-11-16)

After the 2–3 searches, Explore asks its first round (at least who it is for and how deep) before any hands-on work: driving the app, walking screens, or a wide study. A request that is itself research (an audit, a walkthrough) is not delivered inside Explore before its scope is set. `00-explore.md` is saved step by step. Came from run `2026-11-16-ux-walkthrough`, which audited for 5 minutes before asking anything.

## Explore offers its findings (2026-11-09)

Before its exit choice, Explore lists the brief's sourced findings as a multi-select and adds only the ticked ones to the icebox (`kaizen icebox add --file … --kind finding`). See [[Sources and icebox/AI sorting]].
