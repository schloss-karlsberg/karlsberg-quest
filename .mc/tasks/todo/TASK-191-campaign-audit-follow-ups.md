---
id: TASK-191
aliases:
- TASK-191
title: Follow up on lower-priority campaign audit findings
slug: campaign-audit-follow-ups
status: todo
priority: 3
owner: ''
projects: []
customers: []
tags:
- gameplay
- ux
sprint: ''
milestone: ''
depends_on:
- TASK-190
due_date: ''
created: 2026-11-29
updated: 2026-11-30
---

# Follow up on lower-priority campaign audit findings

Package U:

- [ ] On Continue, show the short Westblick view when a save was written before its first
  shift. `src/systems/story/index.ts` currently clears `k4.westblick.pending` on entering
  `k4_4` after a load. Use the persisted pending flag and era to distinguish before the view,
  during the view and after the return. Preserve the current recovery from 1789 and use the
  existing save fields. Extend the Westblick cases in `tests/chapter-k2-runtime.test.ts`.

Done in Package Y: Jost's 75-second clock counts time near the July kennel using the existing
story timer. `tests/chapter-k3-recovery.test.ts` checks departure, return, the player's release
and the timed fallback. The February recovery lead from the dam to the Orangerie already
routes around obstacles. `tests/campaign-wayfinding.test.ts` walks it on the shipped terrain.
