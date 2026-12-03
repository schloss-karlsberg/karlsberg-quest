---
id: TASK-235
aliases:
- TASK-235
title: 'Round 15: verify opening audio and compact HUD details'
slug: round-15-remaining-playtest-checks
status: done
priority: 3
owner: ''
projects: []
customers: []
tags:
- story
- ui
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-12-03
updated: 2026-12-03
---

# Round 15: verify opening audio and compact HUD details

- **R15-12:** `tests/story-runtime.test.ts` holds Laub’s directions through the first two seconds on Continue. `tests/dialogue-presenter.test.ts` exercises both Marlene’s normal arrival and the early-preemption path with a playing clip. The shipped voice manifest has no clip for these two opening texts. A normal Marlene line queues behind Laub, and non-interrupting priority cues now wait for the briefing too.
- **R15-15:** `tests/minimap.test.ts` checks the 1796 minimap's place name beside north: drawn whole when it fits, left out when it does not (no cut letters, no ellipsis). The clipped „rger“ was the survey sheet's own printed lettering cut by the minimap's crop; the sheet stays (reviews of PR #205 and PR #209: without it the minimap is nearly blank paper).
- **R15-11:** `e2e/desktop-layout.spec.ts` measures ambient and combat captions, dialogue and controls at 640×360 and 800×450.
