---
id: TASK-099
aliases:
- TASK-099
title: Keep dialogue triggered by a completing story event
slug: keep-reaction-to-completing-event
status: review
priority: 3
owner: ''
projects: []
customers: []
tags:
- dev
- story
- bug
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-11-28
updated: 2026-11-29
---

# Keep dialogue triggered by a completing story event

## Goal

The campaign test sometimes misses `laub.k4.nur_steine`. Discovering the clue queues Laub's
line in `k4_14` and advances the story to `k4_15`. With other dialogue still playing, the
line can spend the entire three-second retirement grace waiting.

## Acceptance criteria

- [x] The pack reaction to the event that completes a beat keeps its queue position through
      beat retirement and natural chapter handoffs. The queue still expires ordinary dialogue.
- [x] Silent events can complete the beat without protecting a preceding voiced event.
- [x] Runtime tests reproduce the loss behind a long line and verify ordinary retirement.
- [x] All four local gates pass.
- [ ] The hosted chapter 4 and campaign runs verify the dialogue in the browser.

## Plan

- [x] Trace beat completion and audit matching dialogue triggers in the packs.
- [x] Reproduce the race in the story runtime test.
- [x] Protect the completing event's waiting dialogue group at the transition.
- [x] Document the retirement rule and run the focused story tests.
- [x] Run the four local gates.

## Progress

- Branch `fix/story-keep-completing-reaction`.
- PR https://github.com/schloss-karlsberg/karlsberg-quest/pull/150.
- 2026-11-28. The runtime test reproduced the missing line before the fix. Both retirement
  tests now pass. Hosted browser verification remains pending.
- 2026-11-28. All four gates passed. Vitest reported 2,735 passed, 0 failed and 17 todo.
  Content validation reported 0 errors and 29 warnings.
- 2026-11-28. Review follow-up covers both silent completion attribution and the endings handoff
  with the reaction queued or on screen. The shared chapter 4 and campaign flow checks line order.

## Follow-ups

- If the game is saved and reloaded in the few seconds while a completing reaction is still
  waiting to be shown, that line is not replayed.

### Night gameplay follow-up

The train preserves the completing line through the live transition and the handoff to the ending.
`tests/story-runtime.test.ts` and the shared chapter 4 / campaign flow assert the order. A reload
during the short pending window still loses the line. The existing save writes it as said when
queued, so it cannot distinguish those saves from ones where it appeared.
