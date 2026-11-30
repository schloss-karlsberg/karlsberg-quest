---
id: TASK-197
aliases:
- TASK-197
title: Fix the round-six campaign playtest findings
slug: round-six-playtest
status: done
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
created: 2026-11-29
updated: 2026-11-30
---

# Fix the round-six campaign playtest findings

## Plan

- [x] State the Rondell lantern rule at the goal and prompt. Audit the other echo, stance, phone, era and light conditions.
- [x] Stop obsolete advice after the player acts, including the offer triggered by the coat quest.
- [x] Explain the frost patrol catch on waking and expire the instruction when the return shift starts.
- [x] Base ambient cues on the actual lighting and season. Drop location-bound notices on departure.
- [x] Keep the short touch HUD clear and name the gate on the east approach.
- [x] Verify the deer camera hand-back on a rendered frame in the hosted spec.

## Progress

- Branch `fix/round6-playtest`. [PR #175](https://github.com/schloss-karlsberg/karlsberg-quest/pull/175). The interaction audit covers the campaign's placed echoes,
  both lantern states, and the other prerequisites below. The marker-only campaign follower
  handles a lantern change at the destination.
- Train 8 reported the catch event and failed on the recording assertion. The hosted spec now
  waits for the decoded clip by ID before committing the catch and checks both subtitle and voice.
  A paused presenter starts a deferred recording on its first unpaused frame.
- The first hosted campaign run reached the Westblick. Its transcript opened while the next line
  was queued. The test now dismisses that transcript, and manual steps can advance subtitles
  while a recording waits for an unpaused frame.

| Step | Condition | Guidance |
| --- | --- | --- |
| Tour deer | Lower the phone for Gerold, then crouch and pause when the doe looks up | Briefing, sneak control, persistent tracker, then the camera cue |
| Tour Quelle | Reach the front of the trough, then listen before touching the water | Glint waypoint and proximity handover, listening objective, then water prompt |
| Bleiche | Stay unseen at the coat or do Liese’s favour | Crouched or outside approach in the hint and the retreat instruction after a catch |
| Ehrenhof | Carry coat and letter. Stand still during the Musterung | Gate tracker and brief, inspection caption while the guard watches |
| Rondell | Lantern off in 1789 | Tracker, local lantern control, Laub after three seconds, then hold-to-listen prompt |
| Rondell steps and Parkzaun | Lantern on in the historical era | Tracker and local lantern control |
| Other placed echoes | Reach the clue in its era. Hear or skip the memory to complete it | Return anchor in the present, then the local hold prompt or automatic echo |
| Frost hedge | Crouch or lie down with the lantern out for stealth | Stealth tracker with input controls. The chase alternative leads to the same hedge |
| Departure | Lantern state selects the available response | Choice labels name both states |
| Festsaal | Reach the upper room in July 1793 | Return anchor, floor-aware marker and choice on arrival |
| Finale | Stay in the circle, lie down and light the lantern, unless one-key mode applies | Quest objective and condition-specific prompt |
| Scripted day and night | Campaign changes the active look | The story advances these transitions. Players do not wait for a world clock |

## Follow-up

- Check the exact Rondell visit and compact HUD on a physical touch device during the next hand playtest.

## Closing audit (2026-11-30)

Done. #175 shipped the prerequisites and guidance, notice expiry, season and lighting cues,
and compact layout. `tests/campaign-conditions.test.ts`, `tests/story-runtime.test.ts` and
`tests/campaign-wayfinding.test.ts` check the shipped echo and objective conditions, including
the lantern. `e2e/chapter-k2.spec.ts` and `e2e/tour-slice.spec.ts` cover the catch voice and
the deer camera's rendered hand-back. The Rondell and compact HUD phone check is in TASK-202.
