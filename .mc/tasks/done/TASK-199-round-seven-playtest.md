---
id: TASK-199
aliases:
- TASK-199
title: Fix the round-seven campaign playtest findings
slug: round-seven-playtest
status: done
priority: 1
owner: ''
projects: []
customers: []
tags:
- bug
- ux
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-11-30
updated: 2026-11-30
---

# Fix the round-seven campaign playtest findings

## Plan

- [x] Keep echo clocks on game time and make prompts and E use the same live eligibility. Audit each echo and its next clue. Run the full marker follower with the real listen hold.
- [x] Hold oil through boss openings, dialogue and cinematics. Use the same return anchor for the Q prompt, tracker and marker, including after oil and combat returns.
- [x] Point kill leads at living encounter targets. Preserve the committed walking label during a pending replan.
- [x] Give authored sequences priority over barks and keep the first combat phone refusal readable.

## Progress

- Branch `fix/round7-playtest`, based on train 9. [PR #177](https://github.com/schloss-karlsberg/karlsberg-quest/pull/177).
- The old marker follower only credited the active quest clue and directly emitted completion events. It missed the optional Küchenhof listen and skipped the runtime E gate. It now takes the offered hold and presses E through Chronik.
- The walking state had no speed multiplier. Echo progression consumed one render delta per presentation frame, so batched gameplay or a starved render clock left the memory behind. Discovery and cues now use the fixed clock. Departing files the transcript immediately and releases story speech and the shared card slot.
- Regression coverage includes every shipped echo across 20 successor cases, all four boss openings, the authored kill objectives, and the forced crossing paths in the marker follower.
- The hosted campaign and Der Hof spec exposed a page-dismissal helper waiting for a transcript while a talk prompt held E. The helper leaves the queued page for the shared card slot, and the walker puts it away once it opens beyond the talk prompt.
- The hosted lantern spec showed that an ambient low-oil bark could pause the oil at 20%. The pause applies to dialogue, while ambient notices leave the drain running.

- The Rondell browser path now lights the lantern only when needed and checks the live E prompt from a steady stance before requiring one tap to pick up the page.

## Follow-ups

- In the next hand playtest, walk from Küchenhof through the Waffensammlung on a low-frame-rate device. Check the live mix and the prompt at the upstairs crates both before and after the echo’s staging boundary.
- On touch hardware, check the return prompt and first phone refusal on the short HUD layout, and the waypoint label on the straw-cart approach.

## Closing audit (2026-11-30)

Done. #177 landed fixed-clock echo progression, transcript filing on departure, shared return
anchors, boss oil holds, live kill leads, held waypoint labels and authored audio precedence.
`tests/campaign-conditions.test.ts`, `tests/campaign-wayfinding.test.ts`,
`tests/chapter-k2-runtime.test.ts`, `tests/hunt-session.test.ts` and
`tests/story-runtime.test.ts` cover the campaign conditions. The chapter and lantern browser
fixes landed with that train. The slower-device mix and short touch HUD are in TASK-202.
