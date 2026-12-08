---
id: TASK-242
aliases:
- TASK-242
title: Round 21 follow-ups
slug: round-21-follow-ups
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
updated: 2026-12-08
---

# Round 21 follow-ups

- [ ] From a fresh campaign after the Musterung, follow the story on keyboard and a 667 × 375
  touch device through each chapter and all three endings. When a hint appears, do the action
  before the first caption finishes. Check that the reminder clears and stays gone, including
  Bannlicht and the staff at the Schwanenweiher, the lantern at the Rondell and Parkzaun, and
  the stance controls in the cold approach, smoke and kennel. Rebind the relevant keyboard
  controls before starting. Check that cards never cover another notice or intercept a
  prompted press and keep their visible duration across Pause.
- [ ] Check the remaining spoken key names on both devices, including the map and low-oil
  radio remarks (M and Q), the February passage warning (Q), the July Strohmann and Hanne
  at the Pforte (E), and the Westblick, rewind, Steinfraß warning and Brunnen (E and Q).
  Record replacement takes with device-neutral speech if the direction changes. Verify that
  each matching prompt still gives the bound control. The Geisterblick line already uses
  the active binding or the touch survey menu.
- [ ] At Karlslust, load an old save with the Rund and Bären counts still open. Follow each
  gold detour and compare tracker, map and world marker on keyboard and touch. The round-21
  crouched marker walks from 1830/160 and 1860/160 stayed dry past 1819/177. Check the
  east waterline if a different approach still leads to it.
- [ ] Time compulsory passive stretches with sound and without skipping. Check the Musterung
  and escorts in Der Hof, the Orangerie and Wachbuch echoes, the wagons, Jost and the spring
  closing card in Die Flucht, the Festsaal choice and kennel in Der Nachmittag, and the
  Westblick, Brunnen, kennel finale, and all three ending handoffs. Record start and release
  game times, including any time when the objective marker allows onward movement. Measured
  subtitle-only (reduced motion, no recordings): the spring dialogue `k2_12` → `k2_13` →
  `k2_13b` takes 13.7 s to the completion card (15.4 s on b5123f79, 17.6 s before #215); with the gate callback
  (`k2_12-licht` / `k2_12-dunkel`) and the 7 s card `k2_13b` it stays above 20 s
  (about 25 s). The July table `k3_10` plus the cold smoke `k3_11` now end when their lines
  are heard (about 17 s instead of a fixed 30 s; `k3_11` keeps at least 10.5 s for the smoke).
  With recordings the lines may run longer: time both from Continue at the spring and at the table.
- [ ] July patrols (`k3_6` garden after the Festsaal, `k3_7` from the Pforte to the Streuner).
  Both now use three sentry beats east of the marked route (garden 1293–1318/−1218 to −1256,
  about 10 m clear of the walk past the rotunda; Zwinger 1276–1293/−1452 to −1482, north of
  the jaguar's area, so Hanne's lantern errand is not watched). Daytime: keep the lantern out,
  and put it out again after the jaguar before the road north. On
  keyboard and on a 667 × 375 touch device, play each patrol five ways and log growls, chases
  and catches:
  1. Crouched all the way: expect no growl.
  2. Upright, ignoring the growl: expect a growl most of the time and a chase every time.
  3. Upright, crouch at the growl and keep going: expect no chase.
  4. Upright, stop at the growl and wait until the eye has fully closed (about 9 s), then walk:
     expect no chase. Check on both devices that „Warten“ reads as an instruction and „Weiter“
     makes the release clear.
  5. Upright, stop at the growl and walk on as soon as the hounds go quiet (eye still half
     full): expect a chase without a second growl. Say whether that reads as fair.
  Also check the marker when the pack releases the player at the garden gate, and that no
  hound walks into a wall, a hedge or the jaguar's path in a way that looks broken.
- [ ] Check the July Raffschatten near Hanne in the Küchenhof and the Kabinett, Soll at the
  Registratur, and Peter by the chair. Start on the marker and advance toward the NPC during
  each fight. Log whether a reachable talk prompt can stop the encounter and whether it is
  actually on the same floor with line of sight. The validator uses horizontal distance.
- [ ] In a fresh February run, verify the Abschied handoff with both the clue and quest paths.
  After a failed hunt, check that Q from the Ehrenhof returns to the parterre, the tracker
  and lead agree, and the horn re-arms within three seconds with no movement. Continue an early July Festsaal choice and check the Brunnen anchor after returning from
  1796. These exercise the progression validator's optional and recovery branch warnings.

## Round 21 hand play (train 28, 2026-12-08)

Played on `?q=low`, one unbroken run from the title through the tour (854 s, round 20: 1069 s)
and chapter 1 (about 42 min including five knockouts). Checked on that build:

- Steinplatz: the payout came 22–23 s after a quick pickup (required clue line plus the
  Gruslinge in the trench hold it). Fair, since a fight is on; owner can reverse. The Brunnen
  directions (`laub.k4.x.relief`) waited about 90 s for a free card slot while routine notices kept
  coming, so they arrived after the Brunnen. Fixed: they wait for a free slot for at most 24 s and
  are dropped once the player is within 90 m of the Brunnen.
- July patrols, five ways each, matched the expected outcomes. On the Zwinger, walking on with the
  eye at 0.16 got through, because the hounds walk away. The draining eye is only the edge
  vignette and the "Hund" arrow, which does not read clearly as "still watching".
  Follow-up: a patrol alert meter (eye, bar and word: „Knurren · 3“, „Wachsam“, „Ruhig“,
  „Hetzt!“) now shows the warning window and the settle; the first growl names the answer once.
  Recheck the five ways with it on keyboard and at 667 × 375. Review of PR #219: with the
  lantern lit the hint now says to put it out first (standing still beside it is chased), the hint
  replaces the growl's own caption, and a key prompt plus the chip stack at 640 × 360.
- July table → quarry and the February closing: no line cut. Karlslust from 1830/160 and 1860/160:
  the crouched marker follower went down x ≈ 1822–1838 (not the 1876 shore) and did not stall.
  The quest banners came 5.0 s apart.

## Round 21 follow-up hand checks

- [ ] Reproduce the Schuldbuch stall after a knockout. At the Bauplatz in 1789, fight without
  Bannlicht until the boss has lost part of its health, let it defeat you, then return via Q
  from the Ehrenhof. On the retry, try Bannlicht outside the reveal and again after the first
  attack, then strike while the seal is open. If it stalls near 323/390, record the boss
  state, phase, seal and exposure timers, attack and any live bolt; note whether the boss is
  attacking, whether hits land, and whether Laub’s or the supply notice is visible. The marker-route
  simulator advanced from a phase-1 retry to phase 3 and defeated the Schuldbuch on a phase-3
  retry. It did not reproduce the hand-play stall.
- [ ] Test Küchenhof from the Nordflügel on keyboard and a small touch screen. Let the initial
  three Mahnbriefe close in and wait eight seconds before reacting. Time the first hit and the
  full clear, and check that the bound dodge prompt appears with the telegraph. The real-player
  controller simulation measured 24.2 s fighting, 30.4 s after an eight-second hesitation,
  and 68.2 s to an idle knockout.
- [ ] Follow the coat, letter, gate and Soll in order with recorded speech and a 667 × 375
  touch viewport. Log completion notices from the action and from the first free slot. Keep
  moving and open Pause while a payout is visible. Expect five visible game seconds and the
  next task banner after it. Try a Rund receipt during the lantern instruction and again
  while in combat. During the tour, pick up a chestnut at the dam and check that the queued
  chestnut and staff tips wait for the station talk. At the February spring, check both gate
  choices with recordings and on Continue.
- [ ] Time the Küchenhof fight with an active fighter by hand. The same controller cleared it in
  12.9 s before round 21 and in 24.2 s after, so a player who needed about 23 s before may now
  need clearly longer. Say whether that still reads as the first real fight or drags.


## Round 22 notices and captions

- The authored quest and beat table in `tests/story-runtime.test.ts` covers all 34 campaign
  quests. The tour has no quest payout. Tested delays after the last blocker are 0.1–0.5 game
  seconds, with a five-second reading window and the next banner behind it. The Abschied and
  Liese turn-in tests exercise the giver’s line. Recorded timings on a physical short touch
  screen remain part of the hand-play checks above.
- `tests/hud-subtitles.test.ts` checks the remaining reading time across 30 seconds in Pause,
  the seven-second growl lesson and deduplication. The real HUD test also checks that the
  patrol reading window outlasts the soft hold without holding a receipt or payout.
  `tests/hunt-meter.test.ts` checks „Warten“ and „Weiter“ on all four shipped patrols. `tests/dialogue-presenter.test.ts` checks
  the recording and page stay together. The former also checks a payout and receipt during
  patrol watch, a payout held during a chase, and the full duration of the deferred tip.
- `tests/prompt-input.test.ts` checks shipped control placeholders against their touch labels.
  The live Karlslust scene checks the stealth toast. Spoken recordings still need the device
  checks above.
- The compact Bannlicht rows are covered by the live tracker test and the 640 × 360 keyboard
  and 667 × 375 touch cases in `e2e/touch-layout.spec.ts`. The real-terrain Bleiche test
  checks the marker hand-off every 0.25 m, from 2 m short to 1 m past.

## Round 22 runtime evidence

- The gate payout is one of the 34 quest rows. The table measures from the last presentation
  blocker. A separate gate sequence with the authored permission line and the Wache page
  measured 0.6 game seconds from page close to payout. The historical 8.2-second run still
  needs a physical input trace to identify its exact hold.
- The tour’s first Codex receipt appeared at 44.0 game seconds with the group photo and 60.4
  seconds after the lapse. In the runtime timing test, the dog line and two wait barks
  lasted 4.8, 2.7 and 3.9 seconds without recordings. The sprint prompt cleared by 12.2
  seconds. Repeat with physical input and recordings if a line stays on screen again.
- The Festsaal doorway stays within the building during the transition to the Prunktreppe.
  The interior fixture walks the actual doorway and confirms that the building flag clears
  outdoors. The other room-leave reaction only removes the Festsaal choice prompt.
