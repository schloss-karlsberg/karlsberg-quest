---
id: TASK-100
aliases:
- TASK-100
title: Fix the first 15 minutes of the guided tour
slug: first-15-minutes-playtest-fixes
status: todo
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
updated: 2026-11-30
---

# Fix the first 15 minutes of the guided tour

- [ ] Optional tour writing: decide whether to give Marlene and the guide a conversation at the
  early stop. This needs an authored exchange and belongs with tour writing.
- [ ] If a save from the unmerged #151 revision turns up with Liese placed during `tour/t18`,
  preserve its raw slot in a fixture and check whether her favour opens before the arrival
  dialogue ends. Start with `src/systems/npc/index.ts` and the `k1_0b` enablement in
  `content/story/01-kapitel-1.story.json`. The shipped tour does not spawn that placement.

Done on main: visitor and dog passage clearance, shared tour bearing, first-shift goals,
the reachable coat and its recorded briefing, clink pacing, wrapping and the first chestnut
hint (#151, #164; `tests/crowd-slide.test.ts`, `tests/tour-slice.test.ts`,
`tests/story-runtime.test.ts`, `e2e/tour-slice.spec.ts`, `e2e/chapter-k1-disguise.spec.ts`).
The existing runtime also exercises Continue at the chapter card and both forms of early coat
ownership. `tests/tour-handover.test.ts` now asserts exactly one resumable shift. Live traversal,
recorded speech and slow phone timing are in TASK-202.
