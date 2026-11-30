---
id: TASK-106
aliases:
- TASK-106
title: Clear the queued armchair clue before talking to Peter in the campaign
slug: peter-campaign-topics
status: todo
priority: 2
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
created: 2026-11-29
updated: 2026-11-30
---

# Clear the queued armchair clue before talking to Peter in the campaign

## Current work

- Capture card, pause and NPC prompt state the next time the hosted campaign reports
  `peter: topic q:q.k3.lehnstuhl in []`. Determine whether the interaction was consumed by a
  page, Peter had yet to publish a prompt, or the topic was unavailable after the menu opened.
- Verify the resulting fix in the hosted campaign. TASK-108 covers the related clue-page race.

## Problem

The full campaign occasionally fails at the first Peter exchange with an empty list
of NPC topics. Run [46179946828](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46179946828)
captured the armchair clue modal still open after the failure. The snapshot showed
the July 1793 HUD, Peter's talk prompt and the quest marker. Run
[46199112797](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46199112797)
failed at the same assertion. Its campaign context contained the source excerpt.
The campaign artifacts contained chapter-start screenshots. A failure screenshot
and trace were unavailable at the Peter assertion. The separate integration
failure in the first run expected the tour title card at new game.

## Cause and fix

The test's cleanup stepped 120 simulation ticks across 12 calls to `k.step(10)`.
Those calls contributed only 12 presentation frames, or 0.20 seconds, to the
card clock. The slot has a 0.35-second gap after a card closes, and a hard
hold such as combat can also delay a clue page. The helper could exhaust its
cleanup and press E while a clue modal was open. A modal disables world input,
so the helper read the closed conversation's empty topic list.

The quest was already offered before the exchange. Its offer and marker are
published by the quest runtime, and the NPC menu builds synchronously after the
greeting drains. Peter only starts following after acceptance. The Laub story
line uses a separate presenter. The card gap and one-frame debug stepping
predate #158. Passing runs include the merge of #158, so the runs do not
establish a regression from that PR.

Advance simulation and presentation clocks together while a modal page is open,
or queued with nothing holding it back (no hard hold such as `talk` or the HUD's
action). A page held back stays queued and does not take the E press, and a
slide-in card (reward, level, skill) never does, so neither of them blocks. Close
the pages as they appear, and fail with card and pause state if they cannot
be cleared within the two-second simulated budget. Send one E press and check
the actual NPC and topic immediately after draining the greeting.

## Verification

- [x] Reproduced the card-clock ordering using `FixedStepLoop` and `CardDirector`
  in Node. The original loop left a clue page queued after 12 frames. The new
  timing opened and cleared it in 3 frames.
- [x] Install, typecheck, unit tests, content validation and build passed. Vitest
  reported 253 files, 3,000 passed and 17 todo. Content validation reported zero
  errors and 28 warnings. The build transformed 508 modules.
- [x] Verify in a browser. CI selects `campaign`, `chapter-k3`, `chapter-k4`,
  `smoke` and `touch`. Playwright game execution was unavailable locally. The
  train-5b failure has no snapshot of the modal state, and the separate tour
  title-card failure remains undiagnosed.

## Follow-up

- A queued clue page could wait while a talk prompt is on screen, so it never opens under the player's finger (review of #162, not blocking).

## Audit (2026-11-30)

`991d3869` and `7a2ea92d` repaired the Peter fixture's presentation stepping. The shared July
flow in `e2e/helpers/k3.ts` examines the armchair before talking to Peter and checks the live
quest topic. The Chapter 3 and campaign paths passed during the integration rounds. The empty
topic assertion still fails intermittently, so keep the task open for that remaining failure.
