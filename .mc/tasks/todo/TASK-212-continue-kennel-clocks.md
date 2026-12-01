---
id: TASK-212
aliases:
- TASK-212
title: Keep timed kennel progress through Continue
slug: continue-kennel-clocks
status: todo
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

- [ ] In July 1793 at the kennel, reach `k3_8` and wait 60 game seconds within
  35 m of 1238/−1570 without opening the gate. Save, close the tab and choose
  „Weiter“. Stay in range for another 20 game seconds. Jost's fallback has
  restarted from zero. Restore the elapsed local time for new checkpoints.
  Older slots may have counted out-of-range time and should still get a fresh
  clock, as covered by `tests/chapter-k3-recovery.test.ts`.
- [ ] In the present-day kennel finale (`k4_12`), lie prone with the lantern lit
  until `q.k4.stellen.hinlegen` is credited and the hounds start to lie down.
  Save and Continue before they finish fading. The quest keeps the credit
  while the reconstructed pack gathers again. Resume the calm scene using the
  earned objective, and test that the scene reaches Jost without a second
  `calmed` award.
