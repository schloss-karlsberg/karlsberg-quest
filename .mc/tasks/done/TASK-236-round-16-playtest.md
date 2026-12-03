---
id: TASK-236
aliases:
- TASK-236
title: 'Round 16 playtest fixes'
slug: round-16-playtest
status: done
priority: 2
owner: ''
projects: []
customers: []
tags:
- story
- combat
- ui
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-12-03
updated: 2026-12-03
---

# Round 16 playtest fixes

- **1. R16-1** — `campaign-walk-gaps.test.ts` checks both paths on all 18 legs and a same-session checkpoint retry.
- **2. R16-2 and R15-13** — `campaign-wayfinding-hunt.test.ts` runs the authored crouch bypass and an upright walk through the cones. `story-runtime.test.ts` checks each retry's warning.
- **3. R16-3 and R16-10** — `combat-autosave.test.ts` and `combat-lifecycle.test.ts` check the Baumagazin wave and the end of the Foliant's attack. `combat-balance.test.ts` checks pressure in both encounters.
- **4. R16-4** — `devstart.test.ts` checks the chapter shortcut's gear. `story-runtime.test.ts` checks the Taleingang balm through retry and Continue.
- **5. R15-4** — `story-runtime.test.ts` checks one Wachhaus briefing. `combat-autosave.test.ts` checks eligibility for the first attack after the briefing.
- **6. R15-8** — `quests-runtime.test.ts` holds the tracker wording through chapter 2 and chapter 4 navigation and while Soll is out of range.
- **7. R16-5** — `combat-autosave.test.ts` checks the actual telegraph, the current binding and the touch label.
- **8. R16-6** — `dialogue-presenter.test.ts` checks the three-minute repeat guard. Walk and story tests cover arrival and the revised lines.
- **9. R16-7 and R15-12** — `dialogue-presenter.test.ts` covers the radio queue, recording length and interruptions. Story and travel tests cover the opening map hint.
- **10. R16-9** — `story-runtime.test.ts` picks up the stones out of authored order and checks counts through Continue.
- **11. R16-11** — `npc-address.test.ts` checks every authored speaker's menu greeting and quest lines against the voice bible.
- **12. R16-8** — `player-avatar.test.ts` covers the first finder frame and `camera.test.ts` covers the clearance at the photo lens.
- **13. R16-10** — `bleiche.test.ts` checks the linen shader's shared lens fade. `k1-disguise.test.ts` covers stealth at the Bleiche.
- **14. PR #205 review** — `quests-runtime.test.ts` checks the beacons through the deer shot and camera hand-back. `desktop-layout.spec.ts` measures the full HUD stack at 640×360 and 800×450.
- **15. R16-13** — `story-runtime.test.ts` and `tour-slice.spec.ts` check the opening bearing while the player is free to walk, before the coat pickup opens.
- **16. Existing contracts** — Walk, story, combat and animal regressions exercise the pacing and staged fights. The marked campaign unit simulation reaches each of the three endings across Continues.
