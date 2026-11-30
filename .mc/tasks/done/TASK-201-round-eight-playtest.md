---
id: TASK-201
aliases:
- TASK-201
title: Resolve the round-eight campaign playtest findings
slug: round-eight-playtest
status: done
priority: 1
owner: ''
projects: []
customers: []
tags:
- bug
- ux
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-11-30
updated: 2026-11-30
---

# Resolve the round-eight campaign playtest findings

- [x] Generate prerequisite and gesture cases from the shipped clue data. Check the lit Taleingang echo in the browser path.
- [x] Check stance taps and holds with real input and use the same availability for the finale prompt.
- [x] Follow the same Brunnen anchor in 1796 that Q uses and verify the Zwinger lead after crossing. The old follower only checked agreement once a target existed and let the automatic crossing skip the past-era leg.
- [x] Clear the Festsaal escape instruction as the garden turn-in takes over and test the Galerie boundary and successor interaction.
- [x] Supply every campaign boss once, verify the four margins and tune the outlying optional Küchenhof pack. Verify a fresh combat instance skips the reveal at a reached phase.

## Hosted regression

- The first court run caught a Q hold lost to the guard escort movement freeze. The return hold now continues through the escort, while anchor taps still require an available player.

## Follow-ups

- On a phone, walk beyond the Brunnen after the 1840 memory, follow the return marker and tap „Epoche“. At the Zwinger, tap „Hinlegen“ and „Laterne“ while the pack gathers.
- In a hand playtest, arrive at the first two boss approaches with an empty bag. Check that the supply notice is readable with the reveal and that the refill on knockout matches the starting count.

## Closing audit (2026-11-30)

Done. #179 passed Gates and End-to-end tests before `e8c26a4c`. The shipped clue prerequisites
and gestures, Brunnen Q agreement, garden turn-in and Galerie boundary are covered by
`tests/campaign-conditions.test.ts`, `tests/story-touch.test.ts`,
`tests/campaign-wayfinding.test.ts` and `tests/chapter-k3-recovery.test.ts`. Boss supplies,
retry reveals and Küchenhof balance are covered by `tests/combat-autosave.test.ts` and
`tests/combat-balance.test.ts`. The guard escort Q hold is covered in the court browser flow.
Physical phone and empty-bag checks move to TASK-202. The remaining Zwinger lead revision is
Package P's work.
