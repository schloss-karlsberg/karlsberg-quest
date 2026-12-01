---
id: TASK-207
aliases:
- TASK-207
title: Continue through the campaign with real saves
slug: continue-everywhere
status: done
priority: 2
owner: ''
projects: []
customers: []
tags:
- dev
- bug
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-11-30
updated: 2026-12-01
---

# Continue through the campaign with real saves

## Evidence

- The four gates passed on the round-13 branch. Hosted run
  [46638726603](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46638726603)
  passed epilogue-resume, campaign-handoffs, integration and smoke.
- `tests/story-runtime.test.ts` follows live markers across fresh runtimes at every authored beat
  and main objective on all three ending routes, including dialogue, an overlay, an unfinished echo
  and prone stance. Checkpoints compare objectives, quest credit, era, inventory and NPC and walk state.
- `tests/save-lifecycle.test.ts`, `tests/story-runtime.test.ts` and `tests/campaign-handoff.test.ts`
  cover safe navigation checkpoints through shifts, cinematics and the fall and wake.
- `tests/story-runtime.test.ts` loads released v0.6.0–v0.9.0 and development fixtures, preserving
  earned items, fight progress and dialogue history.
- `tests/title.test.ts` and `tests/story-epilogue-resume.test.ts` cover both title slots and
  unavailable browser storage.

Hands-on verification is tracked in TASK-202.
