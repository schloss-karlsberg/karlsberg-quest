---
id: TASK-108
aliases:
- TASK-108
title: Keep queued clue pages behind conversation prompts
slug: queued-clue-page-during-talk-prompt
status: done
priority: 2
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
updated: 2026-11-30
---

# Keep queued clue pages behind conversation prompts

A deferred clue page can open under the interaction button while a talk prompt is on
screen. The press can dismiss the page or be lost before the conversation gets it.

## Plan

- [x] Use the HUD's current prompt owner for clue-page eligibility.
- [x] Preserve the conversation hold when the prompt gives way to a conversation.
- [x] Test walking away and ending a conversation with a pending page.

## Progress

- Branch `fix/night-gameplay-bundle`.
- The page waits while the NPC prompt owns the HUD and opens when it clears, or when the
  conversation ends. `tests/cards.test.ts` covers both release paths.
- PR https://github.com/schloss-karlsberg/karlsberg-quest/pull/164.
- TASK-202 extends the hold to other world prompts, including the lantern and listen prompts
  at the cart echo. A visible clue page owns the input, hides the world prompt and shows its
  dismissal control. The card director and hosted Chapter 5 tests cover the handoff.
