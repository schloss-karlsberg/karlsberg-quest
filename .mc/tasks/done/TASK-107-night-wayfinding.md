---
id: TASK-107
aliases:
- TASK-107
title: Route campaign markers around palace walls and polish the tour and Bleiche
slug: night-wayfinding
status: done
priority: 1
owner: ''
projects: []
customers: []
tags:
- bug
- story
- ux
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-11-29
updated: 2026-11-30
---

# Route campaign markers around palace walls and polish the tour and Bleiche

## Plan

- [x] Use the existing collision and interior door data for each campaign marker surface.
- [x] Audit the objective legs and directions against the shipped geometry.
- [x] Clear the deer viewing and crouching lane and teach the chestnut throw at the stop.
- [x] Fix the Bleiche objective, loan, greeting, prompt and caught presentation.
- [x] Tie the VAT remark to its unlock card and cover the changes with unit tests.
- [x] Run the gates and verify the stacked PR in CI.

## Progress

- Branch `fix/night-wayfinding`, stacked on package A (PR #164).
- Campaign legs now use the live door graph and walking collision data. The regression covers the
  west inspection approach, both directions through the north-wing passage, the upper Festsaal, and
  the resolved quest markers across all four historical chapters.
- Deer viewing and crouch approach, Liese's fight and handover, the coat greeting, approach prompt,
  caught banner and Relief-Blick card order are covered by focused tests.
- Follow-up from F-M9: check the Ehrenhof's ambient captions at real-time speed and during
  Bullet-Time in the same build. The note observed a wall-clock reading-time difference while
  stepping the simulation. The subtitle tests cover expiration and the spacing of the fiction label.
- Follow-up for a live playthrough: inspect sight lines and photo visibility from the deer stop
  and walk both palace detours on touch and keyboard at natural game speed.
- Local gates passed with 255 test files, 3,080 passing tests and 17 existing TODOs.
  Content validation reported 28 warnings and zero errors. Production build passed.
- CI iteration 1: Soll's extended prompt took E at the Schlözer shelf in the Registratur and
  at the Pachtbrief in the Baumagazin. Extended talk reach now applies to Liese and the
  Hofgärtner. The NPC encounter tests cover both of Soll's document interactions.
- Review PR #167. The HUD regression checks that the compass, world marker, beam and stall hint
  agree on the active detour and advance to the final destination as it clears.
- CI iteration 1 also reproduced the inherited Liese test failure immediately after a debug
  teleport. Package A's merged test waits for the drawable NPC to publish the talk
  interaction. The favour spec then uses E and checks the fight, return marker and coat loan.
- The first full run also hit the inherited Quelle and court failures. Package A's merge brings
  those corrections. The minimap spec now checks that its lead agrees with the quest guidance
  and that the leg clears the shipped colliders from the kitchen side.

## Closing audit (2026-11-30)

Done. PR #167 (`aad86263`) and `13dccde8` landed the route surfaces and minimap assertions.
`tests/campaign-wayfinding.test.ts` exercises door geometry, the west-gate approach and chapter
leads. `tests/story-runtime.test.ts`, `tests/npc-encounter.test.ts` and
`e2e/chapter-k1-disguise.spec.ts` cover the Bleiche sequence, cue, handover and Soll's documents.
The deer approach and chestnut cue shipped with the stop changes. The VAT remark and the unlock
share their ordered presentation. The natural-speed detours, deer view and caption timing are
in TASK-202.
