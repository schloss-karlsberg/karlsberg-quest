---
id: TASK-203
aliases:
- TASK-203
title: Review overlapping chapter test fixtures
slug: review-shared-test-fixtures
status: done
priority: 3
owner: ''
projects: []
customers: []
tags:
- dev
- test
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-11-30
updated: 2026-12-01
---

# Review overlapping chapter test fixtures

- [x] Reviewed the four chapter walkers and prompt helpers. K1 stops at echoes and authored
  beat changes, K2 follows the patrol with real inputs, K3 routes through rooms and resettles
  targets, and K4 uses stepped teleports. The existing card helpers are shared where appropriate.
  Removed the unused `SPRING_TO_COURT` route from `e2e/helpers/k1.ts`.
- [x] Used `e2e/helpers/common.ts` for the identical console and page-error listeners and
  ignore patterns. The smoke spec layers its request-failure and HTTP-status checks on top.
- [x] Kept the K4 engine fixture for precise synchronous autosave assertions. The shared
  session fixture uses the real Story runtime with caller-owned mocks, and
  `story-runtime.test.ts` uses that runtime to verify live events and presentation order.
  The K4 fixture exercises an independent boundary, including the write before the next
  update. Its tests and the story-runtime tests run in the unit gate.
