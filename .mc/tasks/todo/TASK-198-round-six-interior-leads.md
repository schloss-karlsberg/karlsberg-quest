---
id: TASK-198
aliases:
- TASK-198
title: Fix round-six interior leads and tour arrival
slug: round-six-interior-leads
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

# Fix round-six interior leads and tour arrival

## Plan

- [x] Reproduce the Waffensammlung loop and fix outdoor-to-indoor lead handoffs.
- [x] Drive indoor objectives through the shipped shell, reveals, stairs and furniture.
- [x] Restore the three tour lines and verify the chapter handoff in both motion modes.
- [x] Preserve saved settings in read-only playtests and show blocked phone attempts in combat.
- [x] Pass the four local gates.
- [ ] Pass the full hosted Playwright run.

## Progress

- Branch `fix/round6-interior-leads`, based on `295129a7`. [PR #176](https://github.com/schloss-karlsberg/karlsberg-quest/pull/176).
- The first hosted run found that the framerate and minimap specs expected writes under
  `?nosave`. Both now change settings in a writable session and load those values in a
  read-only session. The framerate spec also checks that read-only updates stay in memory.
- The previous quest-leg test walked from the Raffschatten objective on the kitchen side and
  missed the court-side approach. It used an empty palace mesh for opening extraction,
  ran a separate player from the room system, and tolerated short lead reversals. The new
  follower reads the shipped mesh, processes room updates on its walking player and fails on
  a short A–B–A sequence. The route now chooses a ground approach around the Nordflügel for
  the Waffensammlung and handles the upper Kabinett landing and blocked Kopfvestibül doorway
  found by the expanded starts.
- The owner playthrough can check the tour arrival at natural speed and the combat
  caption on a physical touch device.
- The remaining voice follow-up is to record `laub.t.seite` with the current Ausrüstung wording. Local MOSS reported
  that Metal was unavailable. The two other arrival lines have current recordings. The page
  line plays via the game's subtitle and murmur fallback.
