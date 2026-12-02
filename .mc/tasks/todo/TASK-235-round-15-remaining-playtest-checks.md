---
id: TASK-235
aliases:
- TASK-235
title: 'Round 15: verify opening audio and compact HUD details'
slug: round-15-remaining-playtest-checks
status: todo
priority: 3
owner: ''
projects: []
customers: []
tags:
- story
- ui
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-12-03
updated: 2026-12-03
---

# Round 15: verify opening audio and compact HUD details

- **R15-12:** Reproduce the Küchenhof opening on a playable build with recorded audio. Laub's voice-giver directions reportedly lost the channel to Marlene after 0.5 s on one load. The reduced-motion Continue unit fixture with no voice output keeps his line up; trace audio and subtitle timing separately before changing the sequence.
- **R15-15:** Locate the clipped „rger“ label in the 1796 minimap. The only text drawn by the minimap itself is north; distinguish lettering in the cropped historical raster from a separate HUD label before choosing a fix.
- **R15-11:** Recheck the reported caption overflow in the original 640×360 keyboard iframe setup, using both ambient and combat captions. The tracker overlap has a separate regression test and fix; keep the HUD geometry checks at this size.
