---
id: TASK-204
aliases:
- TASK-204
title: Resolve the 17 runtime design questions
slug: resolve-runtime-design-questions
status: review
priority: 2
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

# Resolve the 17 runtime design questions

## Plan

- [x] Choose rules for title and Continue, court and combat ownership, room cues, and journal navigation.
- [x] Resolve touch look, survival timing, GPU recovery, and the post-processing switch.
- [x] Resolve autosave release, echo retirement, dialogue overflow and voice behavior, survey views, and shrine charges.
- [x] Replace all 17 unanswered tests and record the decisions in the PRD.
- [x] Sweep source comments for other unanswered behavior.

## Progress

- Branch `fix/design-questions`. The PRD records the decisions. Runtime-only state stays outside the save.
- The source sweep found automatic walking pitch correction still active with reduced motion. It is disabled in that mode and covered by the touch drag test.

Manual verification is tracked in TASK-202.
