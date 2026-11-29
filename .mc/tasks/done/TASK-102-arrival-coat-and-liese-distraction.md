---
id: TASK-102
aliases:
- TASK-102
title: Fix the 1789 arrival, coat lockout and chestnut distraction
slug: arrival-coat-and-liese-distraction
status: done
priority: 2
owner: ''
projects: []
customers: []
tags:
- dev
- bug
- tour
- ux
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-11-28
updated: 2026-11-29
---

# Fix the 1789 arrival, coat lockout and chestnut distraction

## Goal

Address the evening playtest of main at 1b1086f7, from the deer stop to the Ehrenhof.

## Acceptance criteria and plan

- [x] F-E1. Show Liese's catch in the tracker and over her head until the visitor leaves the green. Continue preserves a caught save.
- [x] Design. Use watcher distraction at the Bleiche, count witnessed throws and hits, and give Laub a conditional chestnut hint.
- [x] F-E2. Release movement before the shortened arrival dialogue, explain the coat first and keep the coat step gated until the brief.
- [x] F-E5. Keep the lantern and oil gauge off in the 1789 daylight approach to the gate.
- [x] F-E3. Caption the first step of an investigation and use the glance caption when the watcher stays put.
- [x] F-E4. Aim at watcher bodies and sweep the chestnut through each flight step with its physical radius.
- [x] F-E10. Start the Chapter 2 shortcut at the 1789 spring with the staff, Bussole page and three chestnuts.
- [x] F-E11. Remove queued and visible sprint tips while the deer goal asks for a crouch.

## Progress

- Branch `fix/bleiche-arrival-and-distraction`.
- Unit regressions cover all eight items. Updated the tour, disguise, court and quest browser specs for CI.
- Four gates passed. Vitest reported 250 files, 2,894 passing tests, 17 todo and zero failures. Content validation reported 0 errors and 28 warnings. The production build transformed 506 modules.
- Playwright collected 15 tests across the four updated specs. Browser execution is pending in CI.

## Outcome

PR #158 shipped the Bleiche arrival and watcher changes. PR #160 tightened the Continue replay and added body-hit coverage.

### Night gameplay follow-up

The train guards arrival replay by the saved era and checks both coat representations. For
older saves at the arrival that already have the coat, any remaining coat directions are
skipped as well, even when only part of the brief was queued. `tests/story-runtime.test.ts`
covers both arrival beats, the disguise flag, the legacy clue and Continue from today.
The gate objective keeps the stand-still directions in view even if Laub is skipped and names the actions that would raise suspicion.
