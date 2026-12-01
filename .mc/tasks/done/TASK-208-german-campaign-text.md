---
id: TASK-208
aliases:
- TASK-208
title: Proofread the German campaign text and controls
slug: german-campaign-text
status: done
priority: 2
owner: ''
projects: []
customers: []
tags:
- ux
- content
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-11-30
updated: 2026-12-01
---

# Proofread the German campaign text and controls

## Plan

_Status: approved 2026-11-30_

**Approach:** Review shipped German prose and controls from the tour through the credits.
Use the content builders for generated packs and quests. Use existing conditions to retire
advice and the voice manifest to verify the wording of recorded subtitles.

**Files to touch:** Authored and generated content, player-facing strings, text tests and design docs.

**Steps:**

- [x] 1. Inventory campaign strings, input actions, authored cues and the recording manifest.
- [x] 2. Correct and shorten copy, align labels, and resolve stale or repeated advice.
- [x] 3. Add regression coverage and update the glossary and the voice handoff.
- [x] 4. Rebuild the content and run all four local gates.
- [x] 5. Verify the hosted checks on the pull request head (run 46471523412).

**Test plan:** Use Vitest for authoring rules and runtime presentation, plus the hosted campaign
and subtitle checks. The wave uses hosted Playwright only.

**Risks:** Punctuation changes invalidate recording hashes unless the existing clip is explicitly
matched to the corrected subtitle. A short label may also appear in the tracker and on a marker.

**Open questions:** None.

## Progress

- Branch `fix/german-text-pass`, based on `e8c26a4c`.
- 2026-11-30: Audited 188 matching voice manifest entries. `laub.k4.x.relief` was already stale.

- 2026-11-30: Shortened campaign objectives, linked advice to current progress, and added caption
  and speaker label coverage. Seven subtitle hashes match the original audio after the copy pass.
- 2026-11-30: Rebuilt the generated packs and quests. The route builder reproduced the two tracked
  routes byte for byte.
- 2026-11-30: All four gates passed on Node 24. 260 test files, 3,623 tests passed,
  17 design todos and zero content validation errors.
- [PR #182](https://github.com/schloss-karlsberg/karlsberg-quest/pull/182). The branch run passed
  29 Playwright tests across six specs. The first PR run found an old stop label in the tour-map
  assertion. The test now expects „Karlsbergweiher“ in both the map and its accessible name.
  The gallery hint explicitly says photos stay on this device while keeping the language browser-neutral.

## Follow-ups

- TASK-014 lists the stale Relief-Blick direction and two existing hard-coded key cues for recording.
- Hosted browser checks cover font fit. The shipped speech hashes cover recording consistency.
  Hands-on pronunciation verification is tracked in TASK-202.

## Verification on main (2026-12-01)

- Every step done in PR #182 (merged 2026-11-30, hosted run 46471523412); `tests/campaign-text.test.ts` guards the copy rules; `pnpm validate` passes on main.
