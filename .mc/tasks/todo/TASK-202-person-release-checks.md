---
id: TASK-202
aliases:
- TASK-202
title: Checks a person must do before a release
slug: person-release-checks
status: todo
priority: 3
owner: ''
projects: []
customers: []
tags:
- playtest
- release
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-11-30
updated: 2026-11-30
---

# Checks a person must do before a release

Use the release candidate and record its SHA, browser, device, GPU, graphics tier and motion
setting. Play at normal speed, beginning on a physical landscape phone with touch controls.
Repeat the marked views on the reference GPU with keyboard and mouse.

- [ ] Car park and first trail bends (TASK-022, TASK-100): pass the gathering from both directions.
  Inspect the group at 5–20 m on Niedrig, including turns and the dogs' departure. Capture a clip
  if a walker disappears or a dog slides, warps or blocks a gap.
- [ ] Deer stop (TASK-080, TASK-104, TASK-107): watch the camera hand the view back to the doe,
  approach crouched, and check flight captions in the finder and the retry tip clear of the
  shutter. Take the first photo on the slower device and record the frame stall, the result
  and any shot with the subjects hidden. Check the full motion and reduced-motion hand-back.
- [ ] Quelle and first shift (TASK-022, TASK-087, TASK-100, TASK-198): walk uphill from the Weiher
  and confirm the spring is on the right before the hairpin. Inspect the brook and overflow on
  the real GPU. At the trough, check the group and dogs walk away, the Bussole pickup appears
  once, and the three arrival lines are audible before „Der Hof“. Sprint from the shift to the
  linen, then try Continue from the arrival card.
- [ ] Bleiche and Ehrenhof (TASK-103, TASK-104, TASK-107, TASK-194, TASK-196, TASK-198):
  check caught, fight, briefing and notice order with the phone held horizontally. Return to
  Liese at walking speed and capture F8 and the last kill position if the lead flickers.
  Compare the court meter beside raised radio, ambient captions at normal speed and Bullet-Time,
  and temporary shadow visibility on the reference GPU. Raise, reverse and lower N at a palace
  doorway. If N unexpectedly fails outside combat, record the beat and `kq.photo.state().blocked`.
  Record the first blocked-N caption during combat.
- [ ] Schuldbuch (TASK-200, TASK-201): arrive with an empty Kräuterbalsam bag. Read the supply
  cue during the reveal. Spend some Balsam, get knocked out and verify that the next attempt
  restores the engagement count and starts at the reached phase.
- [ ] Karlslust and February frost (TASK-194, TASK-196, TASK-197, TASK-199): at the Rondell,
  follow the lamp-off prompt, then light it for the steps on a physical phone. At the Wachhaus,
  confirm a defeated escort stays gone after a knockout. Hear the frost-catch recording on
  waking and check the short HUD's return prompt and straw-cart waypoint label.
- [ ] Pikeur at the dam (TASK-200, TASK-201): repeat the empty-bag, reveal and knockout check.
- [ ] July palace (TASK-103, TASK-107, TASK-199, TASK-200, TASK-021): walk the palace detours on
  touch and keyboard. On the slower device, walk from Küchenhof through Waffensammlung and
  inspect the upstairs crate prompt and audio mix on either side of the echo's staging boundary.
  In the Festsaal, find the choice before the fallback. Follow the exit through the garden and
  kennel after a smoke or pack return. For GPU acceptance, run the paired
  `e2e/gpu/palace-fire.gpu.ts` benchmark from PERFORMANCE §3.8 on the idle reference GPU.
  Record Hoch p95 for fixed and advancing fire (target ≤ 16.7 ms), compare Hoch and Mittel held
  images, then compare Niedrig on the physical phone with touch and reduced motion.
- [ ] Westblick, Brunnen, Zwinger and endings (TASK-200, TASK-201): hand-play the brief rewind.
  Walk beyond the Brunnen after the 1840 memory, follow the shared return marker and tap
  „Epoche“. At the Zwinger tap „Hinlegen“ and „Laterne“ as the pack gathers. Read the choice,
  epilogue and credits at human pace. Check Continue during the handoff and repeat the touch
  sequence with reduced motion.
