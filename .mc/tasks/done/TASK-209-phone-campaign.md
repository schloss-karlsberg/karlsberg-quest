---
id: TASK-209
title: Make the whole campaign playable on phones
status: done
priority: 2
tags: [touch, ui]
created: 2026-11-30
updated: 2026-12-01
---

## Acceptance Criteria

- [x] Compact HUD and campaign pages are usable at the supported landscape sizes and safe-area insets.
- [x] Campaign controls work with one or two fingers, including holds and dismissals.
- [x] Hidden tabs, rotation, interrupted WebGL rendering and slow first paint have usable recovery paths.
- [x] Run the four gates and hosted touch and touch-layout checks on one branch and one PR.

## Plan

_Status: approved 2026-11-30_

**Approach:** Keep phone gameplay in landscape and use the existing touch actions and pause reasons. Reserve screen space with the compact HUD, keep long copy readable in scrollable surfaces, and check browser geometry with production CSS.

**Files to touch:** touch and HUD code and styles, the boot/render lifecycle, focused tests and the touch spec.

**Steps:**
- [x] Verify the gameplay control paths and improve gesture and hold handling.
- [x] Pause on phone interruptions and report loading or renderer recovery.
- [x] Expand the HUD and page layout matrix and repair compact styles.

**Test plan:** Input and lifecycle unit tests, four local gates, and the hosted touch and touch-layout specs.

## Progress

- Branch: `fix/touch-everywhere`
- Input and lifecycle unit tests cover gesture cancellation, browser resize and interrupted frame clocks. The touch spec covers real multi-touch and production-CSS layout fixtures.
- Physical phone verification is tracked in TASK-202.
- Audit: player combat has no separate block action. The block mechanic belongs to enemies. Bullet-Time is a deterministic debug stepping mode. The Festsaal campaign choice is an in-world Aktion prompt.
- Hosted run 46422243421 passed 12 cases. Corrected three failures in the listening prompt, radio advance slot, and tracker/vitals spacing after inspecting hosted screenshots.
- Hosted run 46426907511 passed all three touch-layout checks. The live touch shard passed 11 of 12 tests. The remaining test found a duplicate label while landing. The prompt now uses the live button label.
- Gates green: 260 unit test files, 3,622 tests passed, 17 existing todos, content validated with 28 existing warnings, and production build passed.
- Review branch: https://github.com/schloss-karlsberg/karlsberg-quest/pull/185

## Verification on main (2026-12-01)

- Compact HUD and pages: PR #185 merged; `e2e/touch-layout.spec.ts` (fixtures and the production phone case at 640×360 to 932×430) passes on main.
- One- and two-finger controls: `tests/touch-controls.test.ts` and the multi-touch cases in `e2e/touch.spec.ts` (PR #185).
- Hidden tabs, rotation, context loss, slow first paint: `tests/` lifecycle cases from PR #185 and the „first paint explains loading“ case in `e2e/touch-layout.spec.ts`.
- Gates and hosted touch checks on one branch and one PR: PR #185 passed Gates and all Playwright shards (run 46466885279) before it merged on 2026-11-30.
