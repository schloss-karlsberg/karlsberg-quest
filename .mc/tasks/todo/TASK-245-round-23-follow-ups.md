---
id: TASK-245
aliases:
- TASK-245
title: Round 23 follow-ups
slug: round-23-follow-ups
status: todo
priority: 2
owner: ''
projects: []
customers: []
tags:
- dev
- bug
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-12-08
updated: 2026-12-09
---

# Round 23 follow-ups

- [ ] Hand-play the tour and the first court quests on touch at 667 × 375 and keyboard at
  640 × 360 with two or three live quests. Check the lead row, dialogue footer, viewfinder
  shutter, and the Die Enge warning beside the vitals.
- [ ] Replay the deer stop upright, crouched, after a miss and a chestnut, and after the
  animals flee. Time the cues and verify the offset marker leaves both animals clear.
- [ ] Time the fights with a first-time human player. Check the first Foliant lesson and the
  Küchenhof exit, the Rund count, the Schuldbuch opening, and Die Enge from both an initial
  approach and a retry. The marker bots measure pacing under repeatable controls.
- [ ] Hand-play the Bleiche with Liese watching, looking away and distracted. Try the favour
  path, then complete the actual Musterung at the Ehrenhofgitter. Decide whether the Bleiche
  teaches timing clearly enough when a visitor takes the easiest route.

One E press can intentionally take the Rock at the Bleiche. The clue requires
`k1.rock.frei` in reach of the coat. A standing approach into Liese's watched part of
the wash pulls that permission if she can see the visitor. The route behind the laundry
or a gap in her watch can preserve it, and asking Liese opens the favour. The Musterung
is the later held-E letter inspection at the Ehrenhofgitter. See `k1_0b` and `k1_0c`
in the shipped Chapter 1 story and the Bleiche runtime tests.

- [ ] Hand-check the alternate travel hint after several return points in each chapter.
  The unit cases check the travel system at the authored wake points. Time the full HUD
  and speech together when a player holds Q, pauses, heads off the marker, or gets caught.
- [ ] Listen to the revised Laub clips after TASK-014, especially over a payout or a
  same-tick turn-in. The presenter tests use the live text from the five scenes.

## Train 33 follow-up

- [ ] Walk the complete Musterung from the Bleiche on a normal build and listen across both
  payouts. The headless tests walk the real gate and the campaign marker route. Check the
  timing with installed voice clips. Check that the coat pickup and admission receipts remain
  readable on both layouts when a payout or subtitle is nearby.
- [ ] Hand-play the Karlslust Q return and check the opening tips at the start of chapter 2
  (the chapter displayed as „Kapitel 3“). The train-33 visit did not reach these screens.
- [ ] At touch 667 × 375, check the tour group photo, the deer cue and 2× opening, and the
  Wuchthieb prompt in the Küchenhof. At keyboard 640 × 360, check the first court chapter
  with several tracked quests, including the Schuldbuch rule and the Registratur doorway.
- [ ] Check the amber Die Enge outline at night. Train 33 checked dusk only. Also check that
  a Streuner shove across the boundary leaves the player time to regain control.
- [ ] Check the later Weiher–Quelle brook look and its caption while walking with the group,
  and the trough direction before the Bussole pickup. The story regression checks the
  actual receipt events and ordering. The terrain, framing and reading time need a live pass.

## Round 24 follow-up

- [ ] Review the opening match shot of ending stage `burn` (Verbrennen), at the
  Quelle under the caption „[Ein Streichholz flammt auf]“. The frame is very dark
  and two thick black loops fill the centre over the spring, obscuring the
  match and page. Check for the visitor's glasses intersecting the camera before
  adjusting the framing or lighting. Round 24 screenshot 06 shows the issue.
- [ ] Hand-play Behalten from the choice through the party and credits into
  free exploration. Round 24 played Verbrennen and verified its recap and
  credits, leaving Behalten for a separate run.
- [ ] Hand-check the new return confirmation and held Festsaal chip on short
  touch and keyboard layouts during speech and while a different prompt is
  nearby. Check the stand-up prompt after the 1796 hounds lie down.

The intermittent binding-capture check now passes four isolated hosted accessibility runs
on the EE2 branch. The delayed keyboard-layout unit test retains focus, the armed label,
and the next key press.

## Realistic HUD hand checks (PR #237)

- [ ] Play the Festsaal choice inside the room on touch from arrival through the stair door.
  Check the lead, all object prompts and the timer with the complete player HUD.
- [ ] On a real 844×390 phone, carry chestnuts and read the patrol chip through sniff, growl,
  settle, clear and chase. Check both the resting and moving stick and reduced motion.

## Train 34 follow-up

- [x] Guard the chapter-end hold across the hand-in tick and wait for a fresh hold.
  The story runtime test places the held key on the Zwinger hand-in tick and verifies
  that the new beat requests confirmation before crossing.
- [x] Close quest exchanges after their last line. A hand-in that unlocks a new errand
  with the same giver (Hanne's jaguar, Jost's dog tags, Soll's Pachtzettel) leads into
  that offer instead. The authored NPC tests cover those offers and the Pikeur's farewell.
- [x] Dock the keyboard reward clear of the smoke gauge. The 640 × 360 Festsaal
  HUD case checks the full Prunktreppe receipt with the „Rauch“ tube and label.
- [x] Check the text-only patrol chip. The phone sweep holds the growl and reads
  „Knurren · ducken · 3“ with chestnuts and reduced motion.
- [x] Check the shortest landscape HUD at 568 × 320 and at 667 × 375 with safe
  areas. The phone sweep checks the tour banner, patrol captions, Codex notice,
  boss payout, Pikeur caption and the separate chapter return prompt.
- [ ] Hand-check a nearby talk or listen prompt against the deadline prompt, including
  releasing and trying the return again after leaving interaction range.
- [ ] Interrupt a required radio line both early and late with a payout. Listen for
  the whole silent line after the payout has cleared.
- [ ] Play with physical touch input when a payout or level card appears beside the
  buttons. Check hit targets while the floating stick is moving.
- [ ] Play Der Hof at 640 × 360 with two or three active quests and follow a lead
  belonging to a later row through a fight.

## Round 25 dialogue and HUD follow-ups

- [x] Retire late positional instructions and combat advice with authored expiry conditions. The story runtime checks the Zwinger stance, the Steinbrecher payout, the February-to-July seam and replacement horn signals.
- [x] Explain the Festsaal choice before it accepts E. The Festsaal runtime tests verify the three spoken lines and 90-second clock.
- [x] Keep Soll’s farewell errand to one delivery before meeting Hanne. The shipped dialogue test covers both the prior delivery and the Hanne visit.
- [x] Count the three horn notes in the tracker and report short holds. The marker campaign checks the tracker and the horn unit cases use exact 2.2-second holds.
- [x] Retire quest banners with an already completed first step and pay the Karlslust quest on reaching the Tosbecken. The story runtime covers both with shipped quests.
- [x] Resolve room echoes and accept known conversation topics. The Chronik test pits the König against the overlapping Küchenhof echo. The story runtime credits the early Jost lesson.
- [x] Keep the gallery echo and Laub’s trapdoor comment in separate reading slots. The story runtime checks that early credit and an unrelated echo ending leave the trapdoor comment waiting for the gallery's final caption.
- [x] Fill the February and July tracker seams and keep accepted side-quest steps visible. The marked campaign checks the authored main rows and the live horn count.
- [x] Show available side offers with their givers and places. The journal test uses the shipped Festpläne offer. Story runtime cases cover stale completion toasts and the first free slot for new side banners.
- [x] Delay July fire ambience until the smoke beat. The renderer regression starts with the shipped July arrival and smoke configuration.
- [x] Page the short touch radio in whole rows. Hosted screenshots at 568 × 320 and 667 × 375 show the first two Jaguar pages with the real HUD.
- [ ] Review the revised radio lines with installed clips during the July gallery and before the Festsaal choice. Check the phone pages at 568 × 320 and 667 × 375 on real devices, including the last line of each page.
- [ ] Hand-play the optional detour after the Karlslust payout and verify delayed quest notices during both chapter returns.
