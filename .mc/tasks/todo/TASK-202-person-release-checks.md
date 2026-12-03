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
updated: 2026-12-03
---

# Checks a person must do before a release

Use the release candidate and record its SHA, browser, device, GPU, graphics tier and motion
setting. Play at normal speed, beginning on a physical landscape phone with touch controls.
Repeat the marked views on the reference GPU with keyboard and mouse.

- [ ] Use the phone's movement and look together, then attack, hold „Aktion“ to listen, and
  tap or hold „Epoche“ as prompted. Open and close the field book, map and pause menu.
  Rotate upright and back during play, then background the tab and return. The view and held
  controls should settle without moving, attacking or advancing a held action on their own.
- [ ] Car park and first trail bends (TASK-022, TASK-100): pass the gathering from both directions.
  Inspect the group at 5–20 m on Niedrig, including turns and the dogs' departure. Capture a clip
  if a walker disappears or a dog slides, warps or blocks a gap.
- [ ] Tour view on a phone (TASK-230): walk inside the group on a narrow trail and stand in the
  gathering at the Felsenpfad and the Quelle. Nobody at the lens should be drawn, the person
  walked up to should stay whole, and at the trough the camera should stay behind the visitor.
- [ ] Deer stop (TASK-080, TASK-104, TASK-107): watch the camera hand the view back to the doe,
  approach crouched, and check flight captions in the finder and the retry tip clear of the
  shutter. Take the first photo on the slower device and record the frame stall, the result
  and any shot with the subjects hidden. If it stalls, measure the visibility readback and the
  ray fallback separately. Check the full motion and reduced-motion hand-back. On the phone's
  screen, say whether the pair reads as a roe doe and her fawn from the stop, from the sneak
  path and in the finder (the deer model of round sixteen).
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
  restores the engagement count and starts at the reached phase. Fight with ordinary controls
  and the gear earned on the route. Repeat for the Pikeur, Strohmann and Steinbrecher.
- [ ] Night birdsong (TASK-197): use `?kapitel=2&fresh&nosave`. Turn on subtitles for the session.
  Listen for birds and their caption in the daylight forest. Follow the story from the
  Bärenkästen into the 1789 night, let Laub finish speaking and listen outside for 30 seconds.
  Check that both the birds and their caption are quiet. Compare again outdoors in daylight.
- [ ] Karlslust and February frost (TASK-194, TASK-196, TASK-197, TASK-199): at the Rondell,
  follow the lamp-off prompt, then light it for the steps on a physical phone. At the Wachhaus,
  confirm a defeated escort stays gone after a knockout. Hear the frost-catch recording on
  waking and check the short HUD's return prompt and straw-cart waypoint label.
- [ ] Pikeur at the dam (TASK-200, TASK-201): repeat the empty-bag, reveal and knockout check.
- [ ] „Abbestellt“: in July, finish „Das graue Buch“, then ask Soll about „Die Etiketten“ before
  leaving the palace. Defeat the four Raffschatten in the Küchenhof, pick up all four labels and
  hand them to Soll. Check the journal and reward. Repeat or reload after collecting some labels
  and check that the remaining labels are obtainable and the hand-in pays once.
- [ ] July palace (TASK-103, TASK-107, TASK-199, TASK-200, TASK-021): walk the palace detours on
  touch and keyboard. On a slower physical GPU, use `?perf&q=high` and record the displayed
  frame rate during the walk from Küchenhof through Waffensammlung. At low frame rates, check
  the upstairs crate prompt and audio mix on either side of the echo's staging boundary.
  At the west vestibule door, fight with the wall close behind the camera and check shoulder
  framing and the first smoke caption on the physical phone. At rest, check that the Messstab
  follows the avatar's spine.
  In the Festsaal, find the choice before the fallback. Follow the exit through the garden and
  kennel after a smoke or pack return. For GPU acceptance, run the paired
  `e2e/gpu/palace-fire.gpu.ts` benchmark from PERFORMANCE §3.8 on the idle reference GPU.
  Record Hoch p95 for fixed and advancing fire (target ≤ 16.7 ms), compare Hoch and Mittel held
  images, then compare Niedrig on the physical phone with touch and reduced motion.
- [ ] Westblick, Brunnen, Zwinger and endings (TASK-200, TASK-201): hand-play the brief rewind.
  Walk beyond the Brunnen after the 1840 memory, follow the shared return marker and tap
  „Epoche“. At the Zwinger tap „Hinlegen“ and „Laterne“ as the pack gathers. Read the choice,
  epilogue and one full credit roll at normal speed. Check the return of movement and sound at
  the end. On another run, leave during the credits, then try Continue. Repeat the touch
  sequence with reduced motion. At the party confirm that Imhoff waits for the visitor, and verify
  that „Zum Titel“ followed by „Weiter“ restores free roam on a physical touch device.
  At the Orangerie, confirm the wall-side approach stays quiet and the view is clear at the marker.
- [ ] Saves and Continue: use a separate browser profile without `?nosave`. Make ordinary saves
  by playing, then leave for the title and choose „Weiter“. Also close the tab and reopen the
  game. Try after a quest payout, around the first era crossing, during a boss attempt, and
  before and after the ending choice. Compare place, era, objective, items, XP and boss phase.
  With copies of older saves available, open each in the same test profile and check that its
  earned progress is still present after a save and reload. Return to the title during a
  shot and check that Continue hands back control. Repeat during a required unfinished
  memory and confirm that the interact control can restart it (TASK-204).
- [ ] WebGL recovery: in a disposable `?nosave` session on the reference GPU, start an action
  with a visible timer. In the browser console run
  `const r = kq.ctx.renderer; r.forceContextLoss(); setTimeout(() => r.forceContextRestore(), 5000)`.
  Watch for a recovery message and a stopped game, then check the restored picture, sound,
  controls and timer. Repeat during a timed choice and check that its remaining time is
  readable. Repeat with the pause menu open and check that it stays paused (TASK-204).
- [ ] Chronik prompt priority (TASK-108, TASK-205): use E and touch with a clue page
  waiting behind a conversation or cart-echo prompt. Check that the first action goes to
  the visible prompt and that the queued page opens after the interaction releases it.
- [ ] Boss openings and late encounters (TASK-206): hand-play Strohmann and Steinbrecher
  on a physical touch device with unspent talents. Compare roll-to-staff range and the
  fight length with the 60–150 second simulation target. Check the opening chime against
  combat music on speakers with sound indicators off. Fight the Goldraffer in the
  Küchenhof and on the Prunktreppe with the live camera, smoke and collisions.
- [ ] Continue with real browser storage (TASK-207): walk the marker route from the saved
  positions on desktop and phone. Check the last safe pose after closing during a crossing or
  knockout. Try a historical or edited save with its player pose inside solid scenery. Close
  a tab while a gallery image is encoding and compare the stored image with album and quest
  credit after Continue.
- [ ] Recorded German dialogue (TASK-014, TASK-208): listen to the shipped clips for
  pronunciation and check their subtitles and the live control cues on a physical phone.
- [ ] Phone campaign (TASK-209): play the full route on a physical iPhone and Android phone.
  Check first-run frame pacing, browser bars and gesture gutters, two-thumb reach,
  foreground audio and graphics recovery while the tab and portrait pauses overlap.
