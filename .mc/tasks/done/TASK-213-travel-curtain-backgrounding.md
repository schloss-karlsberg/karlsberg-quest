---
id: TASK-213
aliases:
- TASK-213
title: Keep a pending fast trip suspended while the tab is hidden
slug: travel-curtain-backgrounding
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

# Keep a pending fast trip suspended while the tab is hidden

- A non-manual reduced-motion trip remains under the departure curtain while hidden.
  `tests/travel-journey.test.ts` freezes both curtain intervals, checks the remaining milliseconds
  after return, and verifies one arrival and autosave.
- Returning to the title cancels a paused trip. The same fixture verifies that showing the tab
  again does not restore the retired timer.
