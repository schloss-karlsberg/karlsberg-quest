---
id: TASK-104
aliases:
- TASK-104
title: Fix night playtest rendering and HUD
slug: night-render-and-hud
status: done
priority: 3
owner: ''
projects: []
customers: []
tags:
- bug
- dev
- ux
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-11-28
updated: 2026-11-30
---

# Fix night playtest rendering and HUD

## Current work

- Check the original shadow-visibility loss on real hardware and reproduce the radio line near the court meter in normal play.
- Play the deer scene live with the train-4 fix. See the progress log for the other package findings.

## Goal

Address the selected findings from the 2026-11-28 night playtest on the train-4 base.

## Acceptance criteria and plan

- [x] F-N1. Restore temporary shadow visibility after every pass and audit other render paths.
- [x] F-N5. Hold arrival cards and notices for dialogue and deliver the Bussole pickup promptly.
- [x] F-N7. Keep the caught marker clear of touch HUD panels.
- [x] F-N10. Hide the touch lantern action when unavailable.
- [x] F-N11. Free the view and resolve HUD overlaps on short landscape screens.
- [x] F-N3. Reverse the closing phone at its current pose.
- [x] F-N13. Space the fiction label and suppress the sprint tip during stealth.
- [x] Verify and document which story content is generated.
- [x] Pass the four gates and list the affected browser specs.

## Progress

- Branch `fix/night-render-and-hud` from `f2642daf`.
- F-N1. The outer shadow pass owns temporary visibility, restores it on errors, and rejects nested updates. Runtime tests cover throws, re-entry, and pre-hidden objects. The frame draws reflections after shadows. The reflection pass hides water and selected cover, while the photo visibility pass only hides live subjects. Capture and thumbnail draws go directly through post-processing. Cinematics use the main frame, and survey and minimap use the world shader and their own UI. The warm-up uses a stand-in scene before the frame draws shadows. No live trigger was proved.
- F-N5. The shared card hold lasts through successive story lines. Skill, level, payout and toast presentation uses one slot, with no movement pause. The Bussole joined the routine toast backlog, and the bullet-time toast clock counted presentation frames rather than the simulated route time. It now takes priority in that slot, waits for a clear moment and expires on the jump if it has already appeared. The animated shift holds the slot through completion, so a queued Bussole appears once in 1789 even if dialogue clears before the midpoint.
- F-N5 known limitation. An unseen award card is skipped on load, while earned items, levels, skills and talent points are retained and unspent talent points get one reminder with the route to Ausrüstung & Talente.
- F-N7. Touch NPC glyphs fit around the real dialogue and vitals rectangles, and the touch eye stays inside the device safe area. The geometry test covers a blocked 844 × 390 position and the disguise spec checks both live rectangles.
- F-N10. The hunt system publishes the same availability it uses for the lantern action and oil gauge. The touch button follows it in both directions.
- F-N11. Short landscape dialogue uses the lower band with keyboard with room beside the vitals at 640 × 360, and a narrower upper-left box on touch. Compact vitals leave room for the era label, and the court meter sits below the distance labels. The tour and disguise specs assert the layout at 844 × 367 and 844 × 390.
- F-N3. Keyboard and touch reverse a lowering at its current progress. Reduced motion keeps the cut and a simultaneous completed throw still takes precedence. Phone runtime tests and photo spec assertions cover the reversal.
- F-N13. Subtitle text includes the space before the fiction marker. The sprint tip clears for the deer sneak, Liese’s caught objective and court alerts, with a four-second quiet period after alerts and catches. Travel tests cover queued tips and the existing test covers visible tips at the deer stop.
- Content docs now distinguish authored chapter beats, generated packs and K1/K2 quests, the generated sections of the endings file and routes with their own builder specs.
- Follow-up. The exact original visibility trigger remains unknown. F-N2 is supplied by the train-4 deer change and needs a live rerun. F-N4, F-N6, the other half of F-N7, F-N8, F-N9, the other half of F-N10, F-N12, and the other F-N13 observations were outside this task.
- Follow-up from review. A forced raised radio line overlapped the court meter at 1280 × 720 in a CSS fixture. Reproduction in normal play is unconfirmed.
- All four gates passed. Vitest reported 3,013 passed, 17 todo, and 0 failed across 254 files. Content validation reported 0 errors and 28 warnings. The production build transformed 508 modules.
- Playwright listed 52 tests in the tour, disguise, touch, photo, quests, pacing, progression, integration, skills and pol-flow specs. Browser execution is pending.
- Second review gates. Install, typecheck, test, validation and build passed. Vitest reported 3,025 passed, 17 todo and 0 failed across 254 files. Content validation reported 0 errors and 28 warnings. The build transformed 510 modules.
- PR: https://github.com/schloss-karlsberg/karlsberg-quest/pull/161

## Nov 29 follow-up

- Raised desktop radio clears the active attention meter by 13 px in the
  1280 × 720 Chromium fixture. The touch spec covers the forced case.
- Holding the named Epoche control returns to the present, matching the keyboard
  wording. Authored Q objectives display the active binding or touch control.
- The deferred camera blocker notice checks its reason when the shared slot opens,
  and the no-signal viewfinder label replaces the duplicate delayed toast.

- Package PR [#165](https://github.com/schloss-karlsberg/karlsberg-quest/pull/165).

## Closing audit (2026-11-30)

Done. `tests/render-shadows-runtime.test.ts` covers shadow-pass failure, nesting and the
pre-hidden body. `tests/story-runtime.test.ts` and `tests/cards.test.ts` cover the arrival holds
and Bussole notice. `tests/npc-glyphs.test.ts`, `tests/story-touch.test.ts`,
`tests/photo-raise.test.ts` and `e2e/touch.spec.ts` cover touch glyph clearance, lamp action,
phone reversal and compact HUD spacing, including the forced raised radio at 1280 × 720.
Sprint tips and fiction spacing shipped in #161, and the authored/generated content split is
documented in AGENTS.md and the story README. The original real-GPU disappearance and normal
play court-meter reproduction move to TASK-202 for a fresh observation.
