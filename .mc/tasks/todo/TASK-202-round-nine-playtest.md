---
id: TASK-202
aliases:
- TASK-202
title: Close the round-nine campaign playtest findings
slug: round-nine-playtest
status: review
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
updated: 2026-11-30
---

# Close the round-nine campaign playtest findings

## Plan

- [x] Reproduce the active Zwinger drive on campaign terrain, align its marker and pack, and verify the retry and other chases.
- [x] Show a refused crossing immediately and hold boss supplies until the title leaves.
- [x] Keep queued clue pages clear of world interaction prompts and show their close hint.
- [ ] Pass the four gates and the full hosted Playwright suite.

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
