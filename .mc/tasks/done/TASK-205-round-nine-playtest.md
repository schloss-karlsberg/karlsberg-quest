---
id: TASK-205
aliases:
- TASK-205
title: Close the round-nine campaign playtest findings
slug: round-nine-playtest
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
created: 2026-11-30
updated: 2026-12-01
---

# Close the round-nine campaign playtest findings

## Plan

- [x] Reproduce the active Zwinger drive on campaign terrain, align its marker and pack, and verify the retry and other chases.
- [x] Show a refused crossing immediately and hold boss supplies until the title leaves.
- [x] Keep queued clue pages clear of world interaction prompts and show their close hint.
- [x] Pass the four gates.
- [x] Pass the full hosted Playwright suite on the branch head (run 46444629321).

## Progress

- Branch `fix/round9-playtest`, based on e8c26a4c.
- The collision-backed walk and sprint reproduce a soft catch. The marker heads directly to the
  Zwinger while the drive still measures retreat from its first intermediate waypoint.
- The live hunt and quest lead reach the Zwinger by marker at walking and running pace.
  The earlier full-campaign follower emitted the hunt goal without simulating the pack.
- The same collision fixture checks the cascade and Parforce chases with bite impulses enabled.
  A straight crouched approach intersects the frost patrol as intended. Chapter 3 exercises
  the cone-aware route and the Parkzaun recovery.
- Action notices have room beside the radio. Chapter 5's hosted spec exercises both landscape
  sizes and both input modes, and the cart echo checks the two waiting clue pages.
- Draft PR https://github.com/schloss-karlsberg/karlsberg-quest/pull/180. The campaign caught a
  requested Registratur page waiting indefinitely beside another document. A requested page
  remains eligible at its source, then defers to world prompts once the player moves on.
- The Chapter 3 helper uses the reported world-prompt hold when deciding whether to close a
  pending clue page before the next interaction. The card test covers that hold.
- The first hosted Chapter 5 run confirmed the refusal text and layout in all four viewport
  and input combinations. The award check now advances the title through its manual-mode
  frame clock before checking the new notice.

Manual prompt handoff verification is tracked in TASK-202.

## Verification on main (2026-12-01)

- Zwinger drive and chases: PR #180 merged; `tests/campaign-wayfinding.test.ts` walks them.
- Refused crossing and boss supplies: `tests/action-notices.test.ts`, `tests/combat-autosave.test.ts`.
- Clue pages and world prompts: `tests/cards.test.ts`.
- Gates and full hosted suite: PR #180 checks green (run 46444629321), merged 2026-11-30.
