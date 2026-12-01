---
id: TASK-206
aliases:
- TASK-206
title: Make boss attack openings readable on the marker route
slug: readable-boss-openings
status: done
priority: 1
owner: ''
projects: []
customers: []
tags:
- combat
- ux
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-11-30
updated: 2026-12-01
---

# Make boss attack openings readable on the marker route

## Plan and verification

- [x] Give all four bosses a stationary weak-point opening after their damaging attacks and rings.
- [x] Extend the window for a well-timed dodge and teach it once after two reduced hits.
- [x] Use the boss bar, world diamond, sound and existing captions. Distinguish mitigated hits, weak hits, dodges and incoming damage with reduced motion.
- [x] Compare 50 marker-route seeds for both profiles across the four bosses and six regular encounters. Exercise a knockout and phase retry with returned Balsam.
- [x] Add the reduced-motion browser regression at 640 × 360 and 844 × 390.

Manual combat and audio verification is tracked in TASK-202.

## Verification on main (2026-12-01)

- Openings, dodge window, feedback and the 50-seed comparison: PR #186 merged; `tests/boss-openings.test.ts`, `tests/combat-human.test.ts`, `tests/combat-balance.test.ts`.
- Reduced-motion browser regression at 640 × 360 and 844 × 390: `e2e/touch.spec.ts` (PR #186).
