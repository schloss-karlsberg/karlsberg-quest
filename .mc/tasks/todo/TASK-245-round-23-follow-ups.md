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

- [x] Review the opening match shot of ending stage `burn` (Verbrennen), at the
  Quelle under the caption „[Ein Streichholz flammt auf]“. The frame is very dark
  and two thick black loops fill the centre over the spring, obscuring the
  match and page. Check for the visitor's glasses intersecting the camera before
  adjusting the framing or lighting. Round 24 screenshot 06 shows the issue.
  The staged endings now take the camera slot with the character hidden (the
  lens stood inside the head, so the loops were most likely the glasses; not
  reproduced), and the scene opens on a close-up of the last page with a match
  whose flame lights it (`endings/match.ts`). `e2e/endings-pictures.spec.ts`
  attaches the frames.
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
- [x] Make the 640 × 360 talent shortcut tappable in the production phone sweep: it stacks above
  the touch surface (z-index 15) and the sweep taps it open.
- [ ] Play with physical touch input when a payout or level card appears beside the buttons, and
  start the floating stick right next to the talent shortcut: it must steer, not open Talente.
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
## Round 25 world and progress

- [x] Put both Orangerie servants, Sultan's mark and the gallery encounter on reachable outdoor approaches. The real-world follower checks the four approaches in `campaign-r25-wayfinding.test.ts`.
- [x] Make the gallery candle an explicit examination with a page, even after earlier finds. See the Bodenbrett case in `chronik-session.test.ts`.
- [x] Lead from Hanne to the Quader before Soll. The wayfinding regression resolves the first authored objective through the quest runtime.
- [x] Move the Lehnstuhl pack out of the solid at (1195, −1097). The placement audit checks its new ground at (1203, −1102).
- [x] Give the Bleiche exterior waypoints a 2.5 m arrival radius on both sides of the lines. `bleiche.test.ts` checks stepping in two metres short and the Karlslust follower walks the actual route.
- [x] Route visitors on the south side of the July vestibule around its exterior wall before pointing through the open door. `campaign-r25-wayfinding.test.ts` checks collision from a grid around the door.
- [x] Retain the active gallery objective alongside the chapter return, and keep the 1789 errand listed in the present. Both cases use the real quest definitions in `quests-runtime.test.ts`.
- [x] Give the hunt chip three seconds of „Weiter“. The route bot crosses all four patrols without a catch across 15 seeds each. The stationary grid checks recovery to the beat.
- [x] Give each level its receipt and expose unspent points by the XP bar. The marked campaign checks the receipt clock, and the progression and phone specs stage the presentation.
- [x] Keep the Fuhrleute prerequisite visible while facing away and quiet full-bag pickups. See `chronik-session.test.ts` and `progression-level-hud.test.ts`.
- [x] Warn early when upright in the Prunktreppe smoke and allow at least eight seconds before the first catch. `fx-fire.test.ts` uses the shipped smoke room.
- [x] Explain overflow and stowed quest charms on the receipt. `quests-runtime.test.ts` tests the real July rewards and Jost’s charm.
- [x] Give the Kasuar a readable charge and retain dodges on a short retry. `kasuar-dodge.test.ts` uses the errand and combat input over 15 seeds.
- [x] Keep thrown chestnuts short of both tour deer. The forage tests use the authored stop and the camera tests score both deer from the marked approach.
- [x] Open Pause on the first pointer-lock release, remove the coat’s promise of stealth and move the first courtyard ambush away from the door. Unit coverage uses the unlock event and the shipped quest positions.
- [ ] Rewalk the Bleiche head-on and with a short stop before each drying line with voice on. Rewalk the July vestibule from the south with fire and speech active.
- [x] Put the Rund count marker and examination on the west bank at (1899, 87). The real route test walks there outside the moat and the audit checks the point against the footprint and rooms.
- [x] Move the Baumagazin location entry to (502.6, −835.1), the scorched page to (1235.6, −1185.1) and the Grusling lead and spawn to (1242, −1105). The placement audit checks the corrected ground.
- [ ] At the Rund, check the island and Menagerie landscape views and the encounter from each side. The views and Mahnbriefe direction anchor at (1935, 87) touch KL-B40, KL-B41 and KL-B41a without a routable room. The group uses a player-relative spawn within 9 m toward the anchor.
- [ ] At the Baumagazin, check the viewing sides of Soll’s pact at (495, −845) and Peter’s cart stone at (496.5, −822). Both sit in scenery solids outside the KB-B29 footprint, with exterior ground within about one metre.
- [ ] Hand-play Behalten and the credits, the Steinfresser stoop, the first Steinfresser group and the first Strohmann phase.
- [ ] Hand-play Kisten, Lehnstuhl, Kabinett and Gruslinge, then take a fresh look at the Kasuar.
- [x] Let Laub point out the Schuldbuch on the final approach while keeping the route lead available from Soll. The marked replay checks that the line starts within the old 6.25 s wait and measured immediate playback.
- [x] Clear the 640 × 360 keyboard smoke gauge and ducat receipt immediately after the Festsaal
  choice: the tick feed steps aside on short desktop screens while a threat gauge is up.
- [ ] Listen for Soll’s Rechenbrett aside during the Registratur visit with installed voice clips. The marker replay measures 12.25 s after examining it while Laub’s Registratur line finishes. The earlier order started the aside in 9.25 s by showing only 1.5 s of the preceding line in the same replay.


## Round 26

- [x] Stage the Kisten hounds before the crates and keep the accepted quest in the tracker.
  The real combat and quest tests check the two pairs, their break, and progression through hand-in.
- [x] Pay out the trench side quest after all three waves. The quest test walks the three kill counts and checks each spawn and the final award.
- [x] Arm the fire on direct July jumps, allow the crouched escape and put the retry at the foot of the south stair. Covered by the story and fire runtime tests.
- [x] Explain the Festsaal props in order, change the instruction when the choice unlocks and
  place stair loot in the ground-floor vestibule. The real choice and loot tests cover this.
- [x] Make Glutling self-bursts readable and suppress Laub’s praise when one bursts. The July story-runtime test distinguishes a burst from a player clear.
- [x] Give the Strohmann two attacks before phase two, cover a late Garbe dodge, commit the Quaderwurf target and buffer the light follow-up. The boss-opening tests and the fifteen-seed table cover the timing.
- [x] Pay at Jost’s handover, expire Laub’s line outside the Zwinger and require a fresh press for each horn note. The shipped story and hunt runtime tests cover the handoff.
- [x] Truncate the room label and retire its toast when the visitor leaves. The desktop HUD
  check covers 900 × 520 and the interiors test shows the announcement retiring on exit.
- [x] Advance nearby indoor bends with a clear next leg, wait with the staff tip during threats,
  and use sentence case for held controls on touch.
- [x] Give the phone radio priority over the compass distance and stale pickup toast.
  The short-phone browser case and notice clock tests cover the two conditions.
- [ ] Hand-play Kisten at level 6 with the campaign kit to judge the margin for hurried play.
  The fifteen-seed hesitant bot won every attempt with seven Balsam.
- [ ] Hand-play Lehnstuhl and Kabinett in July.
- [ ] Read the wake text after a fire catch on the escape route.
- [ ] Hand-play Strohmann phases 2 and 3.
- [ ] Play the first court chapter with two or three live quests at 640 × 360.
- [ ] Check a talk or listen prompt against the deadline prompt.
- [ ] Hand in Soll’s Baumagazin and accept the Pachtzettel offer.
- [ ] Check a payout or level receipt against the touch buttons.

### Round 26 review

- [x] Show the Strohmann's knot closed when the first opening's cap is reached and let later
  blows bounce visibly (the cap had turned them into silent zeros with the weak-point cue). The
  recovery keeps its length: ending it early cost the hesitant marker bot 18 more HP.
- [x] Name the Türgriff after Matthes' wall („Türgriff · aus Matthes’ Wand“), not „Hannes Saal“.
- [x] Show a side quest's last step even when it lies in another era (Matthes' Zeichen in 1796
  after stone 3 showed a bare title, the same blank row as Gräben).
- [x] Audit that every completing clue, kill group, pickup, talk partner and story progress of
  chapters 1-4 exists in the shipped content.
- [x] Keep the Steinbrecher briefing's instruction (only „Hinter Ihnen“ goes).
- [x] A press still held after a Wuchthieb starts the next charge instead of a stray Hieb.
- [ ] Hand-play the Strohmann's first phase: the knot marker goes out mid-window at the cap, the
  boss stays down for the rest of its recovery and blows bounce („Abgeprallt“); judge whether
  that reads.
- [ ] After a fire catch on the escape, Q returns to a fresh palace fire (clock 0, the south stair
  smokes after about 18 s): check that the younger fire does not look odd.


## Train 36b follow-up

- [x] Lead from the Festsaal props, the Prunktreppe door and the upstairs
  Kabinett down the south servants’ stairs. The walker in
  `campaign-wayfinding-k3.test.ts` checks the ordered rooms and both stair landings.
- [ ] Decide whether to join the gallery wing to the south escape route. The
  real graph takes that start through the Sammlungsflügel and the north
  passage. Walking that route gets outdoors without the Prunktreppe or either Kabinett.
  Review: in KB-B03, KB-B04 and KB-B06 the objective now reads „Geduckt zur
  nördlichen Durchfahrt“, so it matches that lead.
- [x] Review: a collapsed room no longer walls the player into its own door. The
  walker now runs the fire during the walk and also starts at fire time 110 s,
  when the south stair collapses under a crouched player from the Festsaal.
- [x] Keep the marked climb and both escape routes walkable until the escape
  beat advances. The real-controller delay and Continue grid in
  `campaign-wayfinding-k3-fire.test.ts` checks the late climb, the choice,
  the two passages and the fresh south-stair retry. A crouched visitor
  left still indoors gets the smoke warning and wake after about a minute.
- [x] Teach Ducken on the climb with at least twenty seconds from an empty
  gauge. `fx-fire.test.ts` starts the shipped Prunktreppe at fire time zero.
- [x] Require a fresh press for each horn note and name the next step after
  the third. `hunt-session.test.ts` covers both input modes and the post-horn
  objective. The Festsaal unit tests confirm the 90-second choice stays untimed
  while the explanation is locked.
- [x] Check silent gaps at every chapter seam. The marked campaign includes
  the actual Raureif and Morgengrauen transitions and checks the objective text node.
- [x] Hold the authored Hinauf line for a pending payout and keep a mostly
  read Jost line silent when it resumes. `dialogue-presenter.test.ts` uses both shipped lines.
- [x] Identify where the Türgriff went and combine partly fitting balm and
  overflow into one row. The progression and quest runtime tests use the
  shipped Festsaal handle and Strohmann balm rewards.
- [x] Give the touch talent chip a five-second window after a long hide.
  `talent-chip.test.ts` checks the game-time clock and interruption by prompts.

### First physical play session after train 36

- [ ] July, follow the marker from each end of the Festsaal to the south
  servants’ stair. Check turns and wall clearance, room names and fire, then
  read the catch curtain and follow Q onto the retry landing. Check the first
  upright climb and a crouched climb with combat and voice active.
- [ ] At 640 × 360, inspect the Prunktreppe lighting and smoke on the climb.
  The review found the stairs washed out. On a slow escape, watch the
  Rauch gauge rise while crouched (with the „Rauch: Raus an die Luft!“
  caption) and check how the overdue collapses read once the visitor is
  outside: they come down one by one, 1.2 s apart, behind the visitor. While
  the escape runs, an overdue route room is drawn fully ablaze next to
  collapsed neighbours: judge whether that reads as threatened.
- [ ] Hear the Strohmann payout and Hinauf in order. At Jost’s July hand-in,
  hold Q as early as allowed and listen for the handover once. Check the dark
  return to the Quelle, the table receipt and the chapter change with clips installed.
- [ ] Try the Festsaal handle with free and full slots, then take a partly
  fitting balm award. Read the held and counting timer at 640 × 360.
- [ ] At 667 × 375 and 568 × 320, read radio with unspent points. Watch the
  chip resurface after 30 seconds, tap it, and drag the stick right beside it.
  At the 1796 Zwinger, hold both E and Aktion across the breath between tones.
- [ ] From PR #245, play the two Kisten pairs with the campaign kit, hand in
  all three Gräben groups, read the Glutling burst and try late Garbe and
  Quaderwurf dodges. Judge the capped Strohmann weak-point recovery and the
  buffered light follow-up. Check the short hold prompts and the room names at
  the 900 × 520 and 568 × 320 HUD sizes.
- [ ] From PR #246, play all three endings with a real GPU, normal and reduced
  motion. Inspect the Verbrennen flame and lift, the Behalten rime, prints and
  eyes, and the Museum hounds and dawn exposure. At each party, read the
  host from the new approach. Walk into the credits holding W, check skipping
  and the last group picture at 640 × 360, then return to free exploration.

## Round 26 follow-up (the endings' pictures)

- [x] Verbrennen: a visible match flame with its own warm light on the paper, the
  surroundings held dark, the paper catching (round 26 shot 12 was dark).
- [x] Behalten: the camera turns round and comes down to five prints in the hoarfrost
  that end where the player stands, then lifts along them to the eyes (the prints of
  round 26 lay under the trough and behind the wall, out of every shot).
- [x] Ins Museum: all five hounds before the lens (the middle one stood behind the
  spring house, and the camera flew 6 m up into the fog).
- [x] The epilogue's button says „Zum Fest“.
- [x] The player arrives at the party four and a half to seven metres from the host, who faces
  them; Hanne and Jost stand next to him when they speak (round 26: 22 to 27 m).
- [x] The credits camera takes the game; a key held from the walk in does not cancel it.
- [x] A last picture (the group in two rows, the player in the middle) and a closing
  card with „Ende“, the title, the years, the dedication and the thanks.
- [ ] On a real GPU, judge what the hosted frames cannot show: the flame's size and
  glow under bloom, the rime and the prints at night on Mittel and Hoch, the eyes on
  the bank, the faces in the group picture behind the card at 640 × 360 and on a
  phone, and whether 148 seconds without control during the credits feel right
  (holding Enter skips). The pull request lists the moments to look at.
- [ ] The party has no group photo of its own to take; the tour's group pose
  (TASK-243) is still open.

## Real-screen render follow-up

- [ ] At Hoch on a real GPU, watch the running pack in the February 1793 par force chase
  with and without the Pikeur. Check for black discs or bloom halos. The fixed-step unit
  test verifies finite breath-puff alpha at expiry, including two ticks between frames.
