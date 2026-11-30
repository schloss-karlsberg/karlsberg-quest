---
id: TASK-108
aliases:
- TASK-108
title: Keep queued clue pages behind conversation prompts
slug: queued-clue-page-during-talk-prompt
status: todo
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

Package P:

- [ ] Reproduce the remaining lost E or touch action when a queued clue page becomes eligible
  in the same frame. Keep the current action with its original owner and add a regression
  spanning prompt release and the page opening. Start with `src/ui/cards.ts` and the NPC/Chronik
  prompt priority. Check keyboard and touch.

The ordinary talk-prompt and conversation holds shipped in #164. `tests/cards.test.ts` covers
waiting until the prompt clears or a conversation closes.
