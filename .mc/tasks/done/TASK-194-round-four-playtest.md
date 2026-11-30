---
id: TASK-194
aliases:
- TASK-194
title: Fix the remaining round-four campaign playtest findings
slug: round-four-playtest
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

# Fix the remaining round-four campaign playtest findings

## Plan

- [x] Walk the frost trail with combat and both cache groups active, stage the detour, and verify retries.
- [x] Start the authored encounters from a walking approach and address newly exposed pack overlaps.
- [x] Lead to Hanne before acceptance and check the other main offers and objective prerequisites.
- [x] Mark Soll’s campaign topic.
- [x] Add browser checks for compact touch radio and chapter-card spacing.
- [x] Check the return marker to Liese and record the live verification follow-up.
- [x] Verify hosted gates and Playwright.

## Progress

- The old Streuner cache was a separate fight on the frost trail. Its pack used default escorts.
  Both trail caches keep their saved IDs and are now off the route. The bonus hounds and the
  Streuner cache use two opening hounds, followed by the Leithund alone.
- The Wachhaus and Schwanenweiher have smaller opening groups. Trench objectives open in order,
  including after loading a save with all three groups already present.
- The main offer and its NPC now drive the marker before acceptance. The Hanne reaction that
  could point to the Quader early has been removed. The frost patrol’s active stealth or flight
  direction takes precedence over the later Orangerie goal.
- Auditing clue requirements found three missing prerequisites for the Karlslust page, Mannlich’s
  second memory and the Kabinett farewell. Their quest rows now follow the clue requirements.
- Soll’s existing “Nach Matthes fragen” topic gets its quest glyph while the objective is open.
  The layout spec checks a long radio line above full vitals and “Der Hof” above two ambient
  captions at 844 × 390 and 640 × 360.
- Follow-up for the next human playthrough: record the player’s approach path and final kill
  position if “Zurück zu Liese” flickers again. The collision-backed follower entered Liese’s
  interaction range without a waypoint-to-goal reversal from three different fight positions.
  No navigation hysteresis was added.
- Draft PR #170. The first push passed all four gates locally with 256 test files, 3,179 passing
  tests and 17 existing TODOs. Content validation had 25 warnings and zero errors.
- CI iteration 1: the new frost-trail walk exceeded Vitest’s five-second default on the hosted
  runner. The test has a 20-second budget. Its walking and collision limits are unchanged.
- CI iteration 2: the campaign helper sometimes cleared both Schwanenweiher groups in one call.
  The chapter helpers now check all quest kills and run the final fight if targets remain. The
  balance tests check the opening size and the elite’s arrival for both Irrlicht encounters.
- The touch shard also caught a clipped goal footer at 640 × 360 with simulated safe-area insets.
  The radio keeps its earlier body height and uses a short shadow above the vitals.

## Round-five follow-up

- [x] Share the live Q anchor across the tracker, compass, minimap and world marker.
- [x] Keep the active trail marker visible in the wide compass’s outer band.
- [x] Keep the frost patrol at the hedge until it resolves and explain a catch on the curtain and on waking.
- [x] Expire the inspection and coat instructions after admission or Liese's favour.
- [x] Route the east approach to the exterior inspection point and route an indoor start through a door.
- [x] Hold the acquired final leg through small deviations and check Liese's three walking approaches.
- [x] Record and preload `laub.k2.patrouille-gestellt` with the game’s MOSS voice pipeline.
- Manual verification of the Liese handoff and deployed catch audio moved to TASK-202.

The route hysteresis changes the final leg's corridor from 3.2 m to 4.8 m after acquisition.
The previous three collision-backed approaches to Liese still pass. The first hosted run of
PR #174 passed the frost catch check and both era-shift opener checks. The new boundary regression
tests sustained movement across the old threshold.

## Closing audit (2026-11-30)

Done. The frost packs, ordered enemy waves, main-offer routing, prerequisite gates, Soll's
topic and compact HUD shipped in #170. Its Gates and End-to-end tests passed.
`tests/campaign-wayfinding.test.ts`, `tests/combat-balance.test.ts`,
`tests/campaign-conditions.test.ts`, `tests/npc-encounter.test.ts` and
`e2e/touch.spec.ts` cover those acceptance points. The live Q anchor, wide compass,
catch instruction/recording, inspection approach and return-leg retention shipped in #174 with
`tests/chapter-k2-runtime.test.ts` and the collision-backed Liese walks. Deployed audio and
the natural-speed Liese check are in TASK-202.
