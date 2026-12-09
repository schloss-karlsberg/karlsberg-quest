---
id: TASK-243
aliases:
- TASK-243
title: Round 22 follow-ups
slug: round-22-follow-ups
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

# Round 22 follow-ups

- [ ] Review stealth tension. The current design feels all or nothing: crouched and dark avoids
  detection even while fighting beside a patrol. Seven hounds at the kennel pose little suspense. Repeat the five patrol
  approaches in TASK-242 when testing a change.
- [ ] Give the tour group a pose for the group photo and verify it through the viewfinder.
- [ ] Review Marlene's portrait in the ending.
- [ ] Record and check the replacement February and July radio takes. The authored wording
  changed for the patrol reaction, the carriage approach and the warning about lantern light.
- [ ] Hand-play the July escape retry and the February bend and Registratur entrance with
  physical input and recordings. Confirm that the room name is current at the Damm,
  Ehrenhof and Forsthaus and that the listening ring retires before Soll's arrival.
- [ ] Hand-check the tracker on short screens with two or three quests running: the lead row
  must stay visible when it belongs to a later quest (a ready quest whose giver is in another
  era, the main offer row above it), also in a fight. The e2e check moves the lead quest in
  the DOM; play it with real quest states.

## Z3 patrol follow-up

The four sneak patrols gained the sniff cue and nearby combat warning. Paired marked-route
tests over 15 seeds per patrol reported no captures or growls when the player stopped on the
announcement. A nose's growl is answered only by keeping still, lying down or leaving its
range; walking on through it brings the chase (caught 15, 1, 11 and 15 of 15 runs). The Zwinger
Streuner encounter keeps its required fight clear of the new noise warning.

- [ ] Hand-play the four patrols with the nose: is the rhythm readable and fun or annoying,
  and is a chase after an ignored nose growl fair? February's nose sniffs a few metres before
  the safe hedge, so a chase there mostly loses the race; move its side beat earlier if that
  feels toothless.
- [ ] A prone crawl (0.6 m/s) is never sniffed. Decide whether that slow way should stay safe.

- [ ] Design a kennel-specific tell at the gate. The pen and its seven hounds use a scripted
  release with no capture. A patrol warning there would punish approaching the required latch.
  A positional sniff or growl could add tension if it leaves the latch and release available.
- [ ] Hand-play the 1796 lie-down after the patrol change. The finale gathers a lit, prone player
  into a circle and prompts them to stay down. Any extra sniff would need a readable beat before
  gathering that preserves the required lit lantern, the one-key option and the resumed calm.
- [ ] Walk the February Parkzaun in play from both sides of the Torhaus and along the
  approach to the hedge. The painted trail now avoids the sentry box. The fixed-update
  marker follower passed from the reported wall positions with the February collision data
  and route budget. Capture the precise gold lead and pose if the stall recurs.
- [ ] Extend the segment audit to every dynamically generated outdoor quest lead, including
  alternate approach positions and scenery that changes on interaction. The fixed polyline
  audit covers the shipped tour walks, the painted frost trail and the authored player chase directions. The three kennel-release segments intersect July
  yard solids in the straight-line probe. They are the released hounds’ run, so check their
  movement with the gate open in the kennel playtest.
- [ ] Align the remaining approximate radio walk paths with walkable ground. The solid
  segment audit currently records 16 crossings on the Zwinger approach in 1789 (5),
  February Orangerie and Wachhaus walks (2 each), present-day Taleingang walk (3),
  and the 1796 Westblick, Baumagazin, Steinplatz and Brunnen walks (1 each). Compare with
  the actual gold leads before changing paths, since the current paths time Laub's remarks.
- [ ] Recheck long memories by hand on keyboard and touch, with sound. Check that the release
  hint is readable and the sourced captions remain understandable while walking.
- [ ] Hand-play the Steinfresser counters on the uneven ground at the Wachhäuser and
  Baumagazin. Try a backward roll, a sideways roll and walking out of the stomp. Try a
  distant Mauerbrecher throw separately and check the directional falling-stone warning
  while turning the camera.
- [ ] Hand-play the Festsaal approach from both sides of the stair door with keyboard and touch,
  including reduced motion. Check the first look, the next second of walking and the readable
  timer during the joystick tutorial on a short touch screen.
- [ ] Blow the Zwinger horn using the real Aktion button at 667 × 375, including releasing
  a note early and pausing. Check the Morgengrauen cards after an uninterrupted ending.
- [ ] Play the Festsaal choice through from inside the room with physical touch input.
- [ ] At 844×390 on a real phone, carry chestnuts and read the complete patrol chip
  through sniff, growl, settle, clear and chase.


## Round 24 follow-up

Round 24 released the Strohkarren and Wache holds at about 11 seconds, read the
Wachbuch after credit and kept the Galerie captions readable while walking. The
older passive-wait report is resolved by those checks. Physical touch input and
recorded-audio timing remain in the checklist above.

- [ ] Hand-play a February catch and return to the same patrol and chase objective.
  Round 24 was bitten twice and reached the Damm without a catch.
- [ ] Knock out the player at the Baumagazin and return to the same pack in the
  same session. Round 24 never lost a fight, so it could not verify retained wounds.
- [ ] Draw out the Wachhäuser fight past 6.5 seconds of active contact after the
  first strike. The stones need a tier-positive pack of at least three, with a
  live nearby enemy still aggroed. The timer resets during breaks in that contact
  and bosses suppress the hazard. The two hand-fought kills were inside the first
  six seconds and the bot cleaned up the third. Finishing before the first stone
  is intended. The runtime tests separately prove a sustained fight can start the
  hazard and that damage requires a visible landing warning.

## Train 34 follow-up

- [x] Resume the beat after an answered growl. The 15-seed grid covers 10,425
  visits without captures. Each hound that warned the visitor reaches its beat
  more than six metres away within 12 seconds of the answer.
- [x] Keep the unaccepted jaguar in its enclosure in July. The authored k3_7 spawn
  test keeps the jaguar quiet until its errand is active and then hears its growl.
- [ ] Trigger a fire catch while following the new escape route and read the wake text.
- [ ] Walk the February Orangerie and the 1796 Taleingang–Kuppe route and listen for
  repeated lines in both directions. The review reached only the February approach.
- [ ] Fight the Steinbrecher with combat enabled and read the first Quaderwurf prompt
  at the actual wind-up. The debug jump at the horn left combat disabled.
