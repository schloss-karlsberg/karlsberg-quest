---
id: TASK-194
aliases:
- TASK-194
title: Fix the remaining round-four campaign playtest findings
slug: round-four-playtest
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
created: 2026-11-29
updated: 2026-11-29
---

# Fix the remaining round-four campaign playtest findings

## Plan

- [x] Walk the frost trail with combat and both cache groups active, stage the detour, and verify retries.
- [x] Start the authored encounters from a walking approach and address newly exposed pack overlaps.
- [x] Lead to Hanne before acceptance and check the other main offers and objective prerequisites.
- [ ] Mark Soll’s campaign topic.
- [ ] Verify compact touch radio and chapter-card spacing.
- [ ] Stabilise the return marker to Liese or record a follow-up.
- [ ] Verify hosted gates and Playwright.

## Progress

- The old Streuner cache was a separate fight on the frost trail. Its pack used default escorts.
  Both trail caches keep their saved IDs and are now off the route. The bonus hounds and the
  Streuner cache use two opening hounds, followed by the Leithund alone.
- The Wachhaus and Schwanenweiher have smaller opening groups. Trench objectives open in order,
  including after loading a save with all three groups already present.
- The main offer and its NPC now drive the marker before acceptance. The Hanne reaction that
  could point to the Quader early has been removed. The frost patrol’s active stealth or flight
  direction takes precedence over the later Orangerie goal.
