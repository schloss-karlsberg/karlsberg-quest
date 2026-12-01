---
id: TASK-191
aliases:
- TASK-191
title: Follow up on lower-priority campaign audit findings
slug: campaign-audit-follow-ups
status: done
priority: 3
owner: ''
projects: []
customers: []
tags:
- gameplay
- ux
sprint: ''
milestone: ''
depends_on:
- TASK-190
due_date: ''
created: 2026-11-29
updated: 2026-12-01
---

# Follow up on lower-priority campaign audit findings

## Evidence

- `tests/chapter-k2-runtime.test.ts` saves before, during and after the Westblick
  view and Continues each slot in a fresh runtime. It also checks legacy 1789
  saves and the wake after defeat.
- `tests/chapter-k3-recovery.test.ts` checks that the 75-second fallback counts
  nearby time in July, pauses on departure and still allows manual release.
- `tests/campaign-wayfinding-k2.test.ts` walks the existing February recovery
  lead from the dam to the missed Landremont memory on the shipped terrain.
