---
id: TASK-200
aliases:
- TASK-200
title: Keep the July campaign playable with escorts and boss retries
slug: round-seven-escort-boss
status: done
priority: 1
owner: ''
projects: []
customers: []
tags:
- bug
- story
- combat
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-11-30
updated: 2026-11-30
---

# Keep the July campaign playable with escorts and boss retries

## Plan

- [x] Audit the tour and four story chapters for talk versus objective input and inspect NPC spots against the shipped palace doors.
- [x] Keep Peter's route and position through indoor travel, shifts, knockouts and Continue. Let the chair topic grant the same clue as examination.
- [x] Move Soll clear of the Registratur doorway and guard dialogue against held input and spent topics.
- [x] Hold oil throughout a boss fight, preserve phase, return spent Balsam on knockout and point back through the active anchor.
- [x] Walk the July marker route against shipped terrain and doors. Simulate the Strohmann with the main-route Silberstab at level 8.
- [x] Verify the full hosted browser suite. The remaining hand-play checks moved to TASK-202.

## Audit and follow-ups

- Peter is the only authored player escort. The tour group uses the guide-led walk runtime in the present. Court escorts are forced-movement scenes and release the player on shifts. The ending pack is created separately in each past visit.
- The palace doorway audit uses room plans extracted from the shipped shell. The July Soll placement moves off the reveal. The escort waits where it stopped and rejoins from clear nearby outdoor ground.
- The marker route to the Strohmann has zero guaranteed oil bottles or refills before the boss. July starts with 720 seconds outdoors, with half-rate indoor burn. After the torch there is one Lampenöl reward and the existing full 900-second stage.
- Hand-play the fire and smoke route to the Festsaal, then the garden and kennel. Verify the player sees the choice before the fallback and can follow the exit marker after a smoke or pack return.
- Hand-play the 1796 Westblick return and the later hunt. Browser fixtures cover the ending and credits with scripted actions. Check the choice, epilogue and credits at human pace, including reduced-motion touch and Continue during the handoff.

## Closing audit (2026-11-30)

Done. #178 shipped objective-input priority, outdoor escort recovery, chair credit from
either path, the clear Registratur doorway, and phase/oil/Balsam recovery. The proof is
`tests/npc-encounter.test.ts`, `tests/chapter-k3-recovery.test.ts`,
`tests/combat-autosave.test.ts`, `tests/campaign-wayfinding.test.ts` and
`tests/combat-balance.test.ts` (including the level-8 Strohmann). Main's full run 46382397881
passed after the merge. The human fire, Westblick, hunt and credits checks are in TASK-202.
