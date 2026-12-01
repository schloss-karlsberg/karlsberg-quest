---
id: TASK-231
aliases:
- TASK-231
title: 'Tour: fill the silent group walks (t9, t14) and fix the "Wir warten vorne" leash'
slug: tour-silent-walks
status: done
priority: 3
owner: ''
projects: []
customers: []
tags:
- story
- content
- dev
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-12-01
updated: 2026-12-01
---

# Tour: fill the silent group walks (t9, t14) and fix the "Wir warten vorne" leash

Round-thirteen playtest, new-player run: "A lot of following the group with nothing to do. Long
silent stretches of 40–70 s on t9 and t14." Also suspected: "the group walks faster than walking
speed: „Kommst du? Wir warten vorne.“ while I was 11–14 m behind and they kept moving."

## Evidence

- Every playable leg has optional remarks within 20 seconds at walking pace. The route and
  story tests cover all six legs, once-only delivery, conversation, distance and shortcuts.
- Two existing chestnuts make a new mid-leg cluster off the Quelle path. The count and
  persistent pickup IDs stay at 24. `tests/tour-kastanien.test.ts` checks the detour.
- The leash checks the nearest following member and only requests the recorded call once the
  visitors settle. `tests/walk-system.test.ts` checks the hold, call and catch-up at the tail.
- No changes to the required stop events. The marker-only campaign still uses its existing route.
