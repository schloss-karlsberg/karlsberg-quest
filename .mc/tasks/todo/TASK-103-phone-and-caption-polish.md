---
id: TASK-103
aliases:
- TASK-103
title: Polish phone controls and HUD lifetimes
slug: phone-and-caption-polish
status: review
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
updated: 2026-11-29
---

# Polish phone controls and HUD lifetimes

## Current work

- Investigate a chestnut bouncing off a wall it is already leaving. The phone, caption and buffer fixes shipped in PR #157.

## Goal

Address the phone and HUD findings from the evening playtest on main at 1b1086f7 and cover the camera and chestnut review cases.

## Acceptance criteria and plan

- [x] Cover both camera directions and both avatar rigs while the phone is open.
- [x] Make the camera toggle reverse a raise and finish lowering, including a simultaneous ready throw.
- [x] Trace both HUD clocks and test any live timing repair.
- [x] Exercise a closed door in the 1789 Vestibül lens test.
- [x] Prove that the touch throw buffer is exercised.
- [x] Run the four gates and update the photo browser spec for CI.

## Progress

- Branch `fix/phone-and-caption-polish`.
- F-E7. The open phone pose follows view switches on both avatar rigs. Reduced motion places a static pose in third person.
- F-E6. Keyboard and touch reverse the raise and skip lowering. A ready throw finishing the same lowering still leaves the phone closed.
- F-E9. Sound captions use browser timers and manual toasts use presentation time. Live toasts count up to 250 ms per foreground frame after a chance to paint, with regressions for slow frames, a first-paint stall, a hidden-tab gap, a game pause and a HUD hold.
- TASK-005. The 1789 Vestibül regression uses a blocked room to close the reveal and checks that neither lens candidate is accepted.
- TASK-095. The touch buffer test checks both delivery after cooldown and cancellation on mute.
- Follow-up. A chestnut can bounce off a wall it is leaving.
- Browser verification is pending for `e2e/photo.spec.ts`.
- The four gates passed. Vitest reported 2,886 passed, 17 todo and 0 failed. Content validation reported 0 errors and 28 warnings.

### Night gameplay follow-up

A chestnut contacting an outward-facing wall edge only bounces if it travels into the footprint.
Both polygon windings and a flight that leaves the wall are covered by `tests/forage-system.test.ts`.
The interval between notices can finish during an idle pause with no renders. Queued and
interrupted notices still retain their foreground reading time. `tests/cards.test.ts` covers that gap.

## Nov 29 follow-up

- Both toggle reversals were already present on the integration base. Reversing
  now keeps the selected zoom. Combat engagement frees the camera and attack
  immediately in all three active phone phases.
- Camera tests cover open and obstructed doorway reveals, low beams, walls
  between the eye and forward lens, and concealment near the avatar. Both avatar
  rigs are covered. Check the rendered phone motion in a real palace doorway.

- Package PR [#165](https://github.com/schloss-karlsberg/karlsberg-quest/pull/165).
