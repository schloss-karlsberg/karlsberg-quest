---
id: TASK-190
aliases:
- TASK-190
title: Audit and fix campaign blockers from the title to the credits
slug: night-campaign-blockers
status: done
priority: 1
owner: ''
projects: []
customers: []
tags:
- bug
- gameplay
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-11-29
updated: 2026-11-30
---

# Audit and fix campaign blockers from the title to the credits

## Goal

A fresh player can finish the main campaign and all endings, including after saving or leaving an era.

## Plan

_Status: approved 2026-11-29_

**Approach:** Trace each story beat and its quest prerequisites, check progress producers against
the save and era lifecycle, and test the real content with interrupted play. Use the shipped combat
simulation to check required fights at their main-route level and with the staff earned by then.

**Steps:**

- [x] Repair interrupted tour transfers and the recovery path for the Landremont memory.
- [x] Restore July 1793 kennel progression and the way back after leaving the past.
- [x] Restore the Steinbruch rewind and mark the way to the finale.
- [x] Verify the main-route combat curve and review the three ending and credits paths.
- [x] Run the four local gates.
- [x] Verify the selected campaign specs in GitHub Actions.

**Test plan:** Unit regressions for each change and browser verification via the chapter specs, the
campaign spec and the integration and smoke specs.

## Progress

- Branch `fix/night-campaign-blockers`, based on `2c825b6c`.

- Tour transfers and the February pursuit are covered by `tests/chapter-k2-runtime.test.ts`
  and the missed-memory section of `e2e/pikeur-credit.spec.ts`.
- July continuation and the kennel gate are covered by `tests/chapter-k3-recovery.test.ts`
  and `tests/hunt-session.test.ts`.
- The two-era Westblick and present-day drive marker are covered by
  `tests/chapter-k2-runtime.test.ts` and `tests/k4-resume.test.ts`.
- Save slot isolation is covered by `tests/chronik-session.test.ts`.
- The lower-bound main-route builds pass the 16-encounter simulation. All three ending variants
  use the existing campaign, epilogue and party coverage.
- Lesser findings are ranked in TASK-191.

- Local gates passed. Vitest reported 3,092 passed and 17 todo. Content validation reported
  28 warnings and zero errors.
- [Pull request for the campaign audit branch](https://github.com/schloss-karlsberg/karlsberg-quest/pulls?q=is%3Apr+head%3Afix%2Fnight-campaign-blockers).

## Closing audit (2026-11-30)

Done. The recovery changes shipped in #166 (`626cd112`) with regression coverage in
`tests/chapter-k2-runtime.test.ts`, `tests/chapter-k3-recovery.test.ts`,
`tests/hunt-session.test.ts`, `tests/k4-resume.test.ts` and `tests/chronik-session.test.ts`.
`tests/combat-balance.test.ts` exercises the main-route combat curve, and the shared campaign
and epilogue paths cover the three endings through credits. The remaining optional rewind
interruption is in TASK-191, and the latest finale lead belongs to Package P.
