---
id: TASK-213
aliases:
- TASK-213
title: Keep a pending fast trip suspended while the tab is hidden
slug: travel-curtain-backgrounding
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

# Keep a pending fast trip suspended while the tab is hidden

- [ ] In free play today, turn on reduced motion and stand more than 25 m from the
  Karlsbergquelle. Open „Karte“ and choose „Hinreisen“ for the Karlsbergquelle.
  Switch tabs before the destination reveal. Stay away long enough for background
  timers to run, then return. The arrival and autosave may already have run
  under the hidden tab. Keep the remaining curtain time and arrival suspended
  until play is visible again.

The update loop already pauses under the travel curtain. The journey uses a
wall-clock timer so it can still finish, and adding the hidden pause reason
does not notify the journey. Reproduce deterministically in the travel fixture
by starting a non-manual trip, adding the `hidden` pause reason before 450 ms,
then advancing fake timers. Check the arrival event and autosave, then remove
`hidden` and check that the trip can finish once.
