---
id: TASK-105
aliases:
- TASK-105
title: Fix chestnuts and watchers from the night playtest
slug: night-chestnuts-and-watchers
status: done
priority: 3
owner: ''
projects: []
customers: []
tags:
- bug
- dev
- ux
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-11-28
updated: 2026-11-30
---

# Fix chestnuts and watchers from the night playtest

## Current work

- Check watcher replacement and the first fixed update after a standalone body loads for grazing chestnut contacts.
- Verify the landed projectile and watcher transitions in hosted court and disguise runs. The fixed-step flight change is already on the base.

## Goal

Address the Bleiche and court findings from the 2026-11-28 night playtest, guard the arrival replay,
and make the route builder reproduce the staged spring departure.

## Acceptance criteria and plan

- [x] Verify a body hit at Liese’s authored placement and use the existing caught reaction.
- [x] Show a distinct body marker and save the first close-landing hint.
- [x] Keep witnesses watching the thrower and ignore the witnessed projectile’s landing.
- [x] Play Liese’s shout ahead of Laub’s coat re-brief on desktop and touch.
- [x] Refresh the throw hint when touch mode activates.
- [x] Hide watcher fans while the phone owns the lens.
- [x] Restrict Continue replay to 1789 before getting the coat.
- [x] Advance both court browser flight loops without drawing.
- [x] Reproduce the staged spring departure byte for byte.
- [x] Run the four gates and list the affected Playwright specs.

## Progress

- Branch `fix/night-chestnut-and-watchers`, based on `f2642daf` from `integrate/train-4`.
- F-N4. A watcher’s existing body intersection takes precedence over combat aim assist. The
  projectile is tested against Liese’s authored placement on the 1789 terrain. A direct hit runs
  the coat’s existing caught actions and keeps her looking toward the thrower.
- F-N4/F-N9. A static amber diamond marks a body intersection. A close landing keeps the glance
  caption and adds a one-time German toast, saved with the forage hints.
- F-N8. The old 0.25/s decay consumed the throw’s suspicion in under two seconds. The watcher now
  holds suspicion for three seconds, keeps watching the player and ignores that projectile’s noise.
- F-N7. Laub’s quest offer could already be playing or queued when the catch used ordinary dialogue
  priority. Liese’s shout now cuts in, then the interrupted line restarts.
- F-N10. A visible throw hint follows the actual input mode, including auto touch after pickup.
- F-N12. The court hides its fan mesh on photo open and throughout the camera’s lens ownership.
- TASK-102 follow-up. The Continue replay checks the saved era and both representations of coat
  ownership, the disguise flag and the coat clue.
- TASK-095 follow-up. Both chestnut flight loops advance fixed ticks without drawing.
- Route builder. The spec supplies the hand-staged departure. The checked-in JSON passes the same
  byte-for-byte test as the other routes.
- Follow-up. F-N7’s touch eye-marker overlap belongs to the separate HUD work. Browser execution and
  screenshots are pending. Playwright is used locally only to list specs.
- All four gates passed. Vitest reported 253 files, 3,013 passed, 17 todo and 0 failed. Content
  validation reported 0 errors and 28 warnings. Playwright listed 19 tests in five specs.
- PR: <https://github.com/schloss-karlsberg/karlsberg-quest/pull/160>.
- PR review, round 1. The queued shout plays when the phone closes. Only a cut-short line
  restarts, with its original group and completion marker. Desktop and touch tests cover both.
- PR review, round 1. A separate chestnut thrown from cover can lure a watcher during the
  witnessed-throw hold if the watcher cannot see the player when it lands.
- PR review, round 1. Aim and flight both check the drawn body, including the live figure
  bound to a placement. Loading and hidden watchers leave combat aim and flight clear.
- PR review gates passed. Vitest reported 253 files, 3,023 passed, 17 todo and 0 failed. Content
  validation reported 0 errors and 28 warnings. The build transformed 508 modules. Playwright
  listed five court tests.
- PR review follow-up (`src/systems/npc/index.ts:175–183`). A fixed step before the newly loaded standalone body draws can miss a grazing chestnut, while a bound body becomes eligible as soon as its model resolves. A pending live replacement can also take over before the old visible body stops drawing.

### Night gameplay follow-up

Watcher readiness now gates court sight, inspection, aiming and flight contact. Loaded standalone
bodies get their placement and opacity before the next fixed step. A bound replacement takes
over together with its visible body at the presentation frame. Tests cover the load boundary,
the pending replacement and the inspector prompt. The Ehrenhof travel rule still checks an assigned post beyond draw range. The train already has the amber target on a
body (F-N9), Liese's direct hit, the close-landing hint, witness behaviour and touch throw text.

## Closing audit (2026-11-30)

Done. PR #160 (`f1830484`) and integration #164 cover Liese's body hit, amber diamond, saved
close-landing hint, witness behavior, shout order, touch hint and photo fan ownership. See
`tests/forage-system.test.ts`, `tests/npc-encounter.test.ts`, `tests/story-runtime.test.ts`,
`e2e/court.spec.ts` and `e2e/chapter-k1-disguise.spec.ts`. The readiness regression covers the
first fixed step and the pending live replacement. Continue requires the 1789 arrival era and a missing
coat (either the coat flag or clue suppresses the replay).
Both court flight loops step without drawing. `tests/routes.test.ts` and the route rebuild
confirm the staged spring departure round-trips.
