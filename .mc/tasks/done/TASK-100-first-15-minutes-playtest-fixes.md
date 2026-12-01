---
id: TASK-100
aliases:
- TASK-100
title: Fix the first 15 minutes of the guided tour
slug: first-15-minutes-playtest-fixes
status: done
priority: 2
owner: ''
projects: []
customers: []
tags:
- dev
- tour
- ux
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-11-28
updated: 2026-12-01
---

# Fix the first 15 minutes of the guided tour

- [x] Optional tour writing (Marlene and the guide at the early stop): decided against an extra
  exchange (round thirteen, owner can reverse). The first minutes stay short and every line in
  them is recorded; a new exchange would add unvoiced talk before the player walks.
- [x] Liese placed during `tour/t18` from the unmerged #151 revision: that revision never shipped,
  so no player save can carry the placement, and the shipped tour does not spawn it. Nothing to
  preserve; reopen only if such a save is reported.
- [x] Dogs in a crowd gap (earlier notes): `tests/crowd-slide.test.ts` keeps both tour dogs a
  player's passage away from every visitor and on their walk slots.

Done on main: visitor and dog passage clearance, shared tour bearing, first-shift goals,
the reachable coat and its recorded briefing, clink pacing, wrapping and the first chestnut
hint (#151, #164; `tests/crowd-slide.test.ts`, `tests/tour-slice.test.ts`,
`tests/story-runtime.test.ts`, `e2e/tour-slice.spec.ts`, `e2e/chapter-k1-disguise.spec.ts`).
The existing runtime also exercises Continue at the chapter card and both forms of early coat
ownership. `tests/tour-handover.test.ts` now asserts exactly one resumable shift. Live traversal,
recorded speech and slow phone timing are in TASK-202.
