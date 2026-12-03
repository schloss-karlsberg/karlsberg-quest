---
id: TASK-237
aliases:
- TASK-237
title: 'Round 17 playtest fixes'
slug: round-17-playtest
status: done
priority: 1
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

# Round 17 playtest fixes

- **1. R17-3** — `shift-lifecycle.test.ts` proves cinematic hand-back and idle debug scrub recovery, and checks stalled crossings before and after the midpoint.
- **2. R17-1** — `campaign-wayfinding.test.ts` follows the shipped vestibule and Prunktreppe to the upper storey. `campaign-wayfinding-indoor.test.ts` and `quests-runtime.test.ts` cover interior leads and disconnected rooms.
- **3. R17-2** — `fx-fire.test.ts` verifies smoke instruction, warning, motion settings and saved retry timings. `campaign-wayfinding.test.ts` verifies the outdoor wake.
- **4. R17-4** — `story-runtime.test.ts` covers the coat at the prompt edge and through talk. `story-handover-range.test.ts` audits shared proximity and talk ranges. `tour-handover.test.ts` covers the Bussole pickup.
- **5. R17-5** — `content-bindings.test.ts` audits named keys. `story-runtime.test.ts` checks the remapped flight instruction and touch wording.
- **6. R17-6** — `combat-packs.test.ts` checks the 2/2/1 groups and breaks. `story-runtime.test.ts` and `chapter-k4.spec.ts` verify the Gräben retry. `docs/BALANCE.md` records the comparative encounter measurements.
- **7. R17-9** — `quests-runtime.test.ts` exercises the late chapter 3 steps and the chapter 4 VAT lead through its prerequisites, eras and completion.
- **8. R17-10** — `cards.test.ts` covers the three-second receipt target, full display time and 20-second expiry.
- **9. R17-11 and R16-6** — `story-runtime.test.ts` covers the gate approach, the order of the Knigge remark, and the single delivery of the date and Hohenburg fact.
- **10. R17-12** — `story-runtime.test.ts` and `story-epilogue-resume.test.ts` exercise flight and travel holds and the return to route remarks.
- **11. R17-8** — `npc-address.test.ts` checks menus and direct address in the campaign's Hanne and Peter dialogue. The changed text has no shipped recording.
- **12. R17-13** — `chronik-session.test.ts` checks the two sourced captions in live echo playback. The voice bible and PRD document their primary sources.
- **13. R17-14** — `campaign-wayfinding-hunt.test.ts` follows both Bleiche waypoints and tests the Karlslust patrol with both stances and light states.
- **14. R17-7** — `campaign-camera-interior.test.ts` probes the shipped Festsaal lintel, the central flight and the upper balustrade.
- **15. Smaller findings** — `combat-autosave.test.ts` covers the staged Baumagazin caption and timing. `dialogue-presenter.test.ts`, `barks-runtime.test.ts` and `story-runtime.test.ts` cover the Wachhaus reading window, light warning and midpoint patrol remark.
- **16. Existing contracts** — Campaign walk cadence, chase, stealth, staged encounters, supplies, Bleiche order and all three credits paths are exercised by the existing walk, hunt, combat and marked-campaign suites.

## Hand-play follow-ups

- Record the inputs and any active fade if a smoke knockout still leaves a shift frozen.
- Recheck the new staircase framing, Rauch warning, and Gräben pacing on a phone and in an uninterrupted hand playthrough.
