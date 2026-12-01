---
id: TASK-212
aliases:
- TASK-212
title: Keep timed kennel progress through Continue
slug: continue-kennel-clocks
status: done
priority: 3
owner: ''
projects: []
customers: []
tags:
- dev
- bug
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-12-01
updated: 2026-12-01
---

# Keep timed kennel progress through Continue

## Evidence

Finished by #198 (`fix(story): resume both kennel timing sequences`), landed with train 18.

- July gate clock: `tests/chapter-k3-recovery.test.ts` „continues the July kennel clock with only
  the saved in-range seconds“ saves the elapsed local time, continues from it, and gives older slots
  a fresh clock.
- Present-day calm scene: `tests/hunt-session.test.ts` „continues the earned kennel calm scene
  through to Jost without a second award“ continues after `q.k4.stellen.hinlegen` is credited and
  reaches Jost with a single `calmed` award.

## Cases

- [x] In July 1793 at the kennel, reach `k3_8` and wait 60 game seconds within
  35 m of 1238/−1570 without opening the gate. Save, close the tab and choose
  „Weiter“. Stay in range for another 20 game seconds. Jost's fallback has
  restarted from zero. Restore the elapsed local time for new checkpoints.
  Older slots may have counted out-of-range time and should still get a fresh
  clock, as covered by `tests/chapter-k3-recovery.test.ts`.
- [x] In the present-day kennel finale (`k4_12`), lie prone with the lantern lit
  until `q.k4.stellen.hinlegen` is credited and the hounds start to lie down.
  Save and Continue before they finish fading. The quest keeps the credit
  while the reconstructed pack gathers again. Resume the calm scene using the
  earned objective, and test that the scene reaches Jost without a second
  `calmed` award.
