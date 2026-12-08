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
- [ ] At Karlslust, start north of the reported deep-water point around 1819/177. Keep the
  Rund and Bären counts open on an old save. Follow each gold detour from both banks and
  compare the tracker, map and world marker. The controller regression covers the real
  Schwanenweiher-to-Rondell leg from 1852/248. Review probe (marker follower, not committed):
  from 1822/90, 1819/150, 1810/160, 1819/170 and 1845/165 the Rondell lead stays dry and
  arrives; from 1830/160 and 1860/160 it runs down the east shore of the upper pond at
  x ≈ 1876 and the controller, stepping exactly along the waterline, stalls at 1876/212.
  Walk that east shore by hand and say whether a real player can get stuck there.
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
     expect no chase. Check that the draining eye reads as "still watching".
  5. Upright, stop at the growl and walk on as soon as the hounds go quiet (eye still half
     full): expect a chase without a second growl. Say whether that reads as fair.
  Also check the marker when the pack releases the player at the garden gate, and that no
  hound walks into a wall, a hedge or the jaguar's path in a way that looks broken.
- [ ] Check the July Raffschatten near Hanne in the Küchenhof and the Kabinett, Soll at the
  Registratur, and Peter by the chair. Start on the marker and advance toward the NPC during
  each fight. Log whether a reachable talk prompt can stop the encounter and whether it is
  actually on the same floor with line of sight. The validator uses horizontal distance.
- [ ] In a fresh February run, verify the Abschied handoff with both the clue and quest paths.
  Return to the Ehrenhof after a failed hunt and check Jost, the exit lead and the horn.
  Continue an early July Festsaal choice and check the Brunnen anchor after returning from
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

Still open (next package, by harm):

- [ ] Chapter 1 boss and Irrlichter: the quest tracker shows "Das Schuldbuch … bezwingen" /
  "Irrlichter … bannen" and hides the story objective that says how (Bannlicht first). Without
  Bannlicht, the fight bot was knocked out at the Schuldbuch and at the Irrlichter.
- [ ] First real fight (Küchenhof, six Mahnbriefe and a Foliant, about 12 min into chapter 1)
  knocks out a hesitant player in about 25 s, right after the gentle tour lesson.
- [ ] "Aufgabe erfüllt" notices arrive 20–78 s late in chapter 1 and only 1.5 s before the next
  "Neue Aufgabe" banner.
- [ ] Small things: the Bleiche coat lead sticks at a waypoint until the player walks on. Soll's
  "Nach Matthes fragen" shows as asked before the quest is taken. The garden POI ambush wake line
  names M while the objective says Q (R19-6). "Die Laterne brennt nicht ewig" is shown twice.
  A stale "Zu tief zum Waten" toast appears after waking. A "[Knurren, ganz nah]" caption appears
  near the jaguar while the pack is calm. At the spring, Laub's lantern callback comes before
  Marlene's greeting.
