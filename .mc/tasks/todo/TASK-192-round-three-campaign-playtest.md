---
id: TASK-192
aliases:
- TASK-192
title: Fix campaign wayfinding and round-three playtest regressions
slug: round-three-campaign-playtest
status: in-progress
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
updated: 2026-11-29
---

# Fix campaign wayfinding and round-three playtest regressions

## Plan

- [x] Advance route leads through the ring and keep direction stable through bends, doors and open passages.
- [x] Walk the reported palace stalls with the real player controller and check the camera at the Nordflügel arch.
- [x] Simulate the campaign's marked quest legs and NPC return trips.
- [ ] Offer ready turn-ins on E and extend quest dialogue reach on a clear indoor approach.
- [ ] Reduce simultaneous pressure in the Küchenhof and on the Raureif trail, with level-appropriate combat simulations.
- [ ] Retire obsolete coat and sprint hints, limit the guard bark and align the Chapter 4 opening card.
- [ ] Verify gates and hosted Playwright checks.

## Progress

- Branch `fix/night-route-marker` from integration train 6.
- The 60 Hz follower reaches Hanne from the Registratur, the carriage passage and the courtyard stairs.
  It also follows the west approach to the Ehrenhof and takes both directions between the
  Registratur and the Küchenhof. The Nordflügel camera test covers normal and reduced motion.
