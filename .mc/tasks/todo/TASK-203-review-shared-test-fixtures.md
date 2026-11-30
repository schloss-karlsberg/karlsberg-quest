---
id: TASK-203
aliases:
- TASK-203
title: Review overlapping chapter test fixtures
slug: review-shared-test-fixtures
status: backlog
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
updated: 2026-11-30
---

# Review overlapping chapter test fixtures

- [ ] After the CI spec split, compare the walking and prompt helpers in `e2e/helpers/k1.ts`,
  `k2.ts`, `k3.ts` and `k4.ts`. They use different stop conditions for beat changes, modal
  pages, echoes and input settlement. Share only the parts whose behavior can be verified
  on all callers. Remove the unimported `SPRING_TO_COURT` array when editing the K1 helper.
- [ ] Compare the remaining spec-local `trackErrors` implementations with `e2e/helpers/common.ts`.
  Preserve intentional differences in ignored errors when switching to the shared helper.
- [ ] Compare the lightweight story/save harness in `tests/k4-resume.test.ts` with
  `tests/story-session-fixture.ts` and `tests/story-runtime.test.ts`. Preserve the former's
  synchronous autosave assertions and the latter's real event and presentation ordering.
  Reuse the common setup if those assertions still exercise different boundaries.
