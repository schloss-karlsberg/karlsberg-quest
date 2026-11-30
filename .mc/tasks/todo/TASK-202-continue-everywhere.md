---
id: TASK-202
aliases:
- TASK-202
title: Continue through the campaign with real saves
slug: continue-everywhere
status: in-progress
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
created: 2026-11-30
updated: 2026-11-30
---

# Continue through the campaign with real saves

## Plan

_Status: approved 2026-11-30 (Package U brief)_

- [ ] Follow the live campaign markers through save and resume boundaries, including transient states.
- [x] Audit autosave callers and make checkpoint writes safe through browser navigation and scene transitions.
- [x] Verify released and changed train saves preserve earned progress after migration.
- [x] Verify the title, both existing slots, and unavailable storage in unit tests.
- [ ] Run the four gates and hosted Continue verification.

## Progress

- Branch `fix/continue-everywhere` from `e8c26a4c`.
- Fresh-runtime marker follower covers authored campaign beats and main objective completions on
  all three ending routes. Added targeted checks for phase reloads, the Pikeur's departure, hunt
  reconstruction, ordinary indoor poses, interrupted cinematics and crossings, the fall and wake,
  and browser storage failure.
- Added v0.9.0 and main-train fixtures for migration and historical save semantics. TASK-099's
  already-said line stays in history. The existing v0.6.0–v0.8.0 tests remain in the gate.

- The Continue browser cases live in the existing epilogue spec. The gallery persistence
  test now uses writable boot. The read-only news badge clears in session memory.

## Follow-ups

- Run a manual desktop and phone Continue pass with real storage. The headless marker follower
  models movement and some feature inputs, so it does not prove the full collision and UI path
  from every saved point.
- Check gallery image durability when a tab closes during asynchronous image encoding. The
  in-save album and quest credit are checkpointed synchronously.
- Check historical or edited saves with a pose inside solid scenery. The room matrix covers
  legitimate occupied rooms on the intact plan.
