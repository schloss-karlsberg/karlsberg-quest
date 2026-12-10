# Guided tour opening and party endings

The guided tour with time travel has been the default opening since v0.7.0. The
[story bible](../../../content/bible/00-overview.md) contains the story, Codex and voice design.
This directory records the feature design and owner decisions. The work packages and original
slice notes document the rollout. The [live story files](../../../content/story/README.md)
define shipped content.

## Index

| File | What |
|---|---|
| [Player-facing glossary](../glossary.md) | Canonical German terms for interface copy and content |
| [`content/bible/00-overview.md`](../../../content/bible/00-overview.md) | Story, chapters, set pieces, unlocks and fiction |
| [`content/bible/01-prolog.md`](../../../content/bible/01-prolog.md) | Shipped beats, route, handover and optional quest design |
| [`content/bible/06-enden.md`](../../../content/bible/06-enden.md) | Three choices, epilogue and party at dusk |
| [`content/bible/07-codex.md`](../../../content/bible/07-codex.md) | Codex sources, tour-card proposals and open source questions |
| [`content/bible/08-stimmen.md`](../../../content/bible/08-stimmen.md) | Gerold Imhoff, the modern doubles, Marlene and barks |
| [`storyboard-beats.md`](storyboard-beats.md) | 28 storyboard beats mapped onto `SHOTS`, and the shots they replace |
| [`impact.md`](impact.md) | 25 work packages with files, change, size and dependencies |
| [`systems.md`](systems.md) | Photo mode, cinematic, tour group, animals, Quelle home base, party, training flag; pacing targets |
| [`open-questions.md`](open-questions.md) | 16 questions, all resolved by the owner |

## Decisions recorded (owner, 2026-11-20, via the coordinator)

1. The opening is a guided tour (a tutorial). The player is an ordinary visitor with the owner's avatar. The former surveyor opening and field-station hub are retired.
2. The guide is big, skinny and bald, modelled on a real living guide whose consent is pending. **Placeholder name: Gerold Imhoff** in all docs and dialogue; the swap is one name. No real name, no personal details.
3. Route: meet at the car park at the forest edge (Wanderparkplatz; the building there is the Karlsberger Hof) → the hook along the farm track to the Felsenpfad → along the Karlsbergweiher → the Karlsbergquelle. The place name "Karlsberger Hof" may be named as a location (guide dialogue, map label, docs); no logo, signage, slogans, products, advertising tone or beer talk; FAKT texts stay neutral and sourced.
4. The group has 15 people, including modern doubles of the Duke, Mannlich, Hanne, Jost and Soll, plus Peter and Liese; modern Jost has two dogs. The circle closes at the party.
5. The tour teaches walking, camera, talking, map, codex, photo mode and sneaking. No combat in the present-day tour; the first fight is a short guided training in 1789. Since round twenty that training is the tour's own last part, right after the arrival (see "The first fifteen minutes, round twenty").
6. A mysterious moment: the wind picks up and the two dogs run barking into the forest (foreshadowing the Meute).
7. The deer scene is the first wow moment and the sneak tutorial: a roe doe and her fawn (November: no spots, grey winter coat, still following the doe), a good smartphone photo, may be a cinematic. Roe deer, not red deer.
8. Smartphone photo mode in the present; good photos fill an album and unlock codex cards; no signal in the past (running joke).
9. Marlene is a forester (Forstamt) along the route; the measuring quests become her optional side quests, during the tour and later in the present.
10. At the Quelle the player takes a break, the group walks on; the brass compass lies in the water, it talks; the first time travel is the spring touch. Since 2026-11-28 that touch is the journey: the visitor stays in 1789 and the tour ends there (see "Travel once and stay" below).
11. The whole time journey happens during that break. The Quelle is the home base and wake spot (caught respawn, Q-hold return and arrival effects). Pause provides saving and the feature pages.
12. Season: mid-November, golden leaves, slightly dusky light.
13. The three endings stay; after each comes a credits party on today's palace plateau at dusk with the guide and the group (cake, mulled wine, fairy lights), the historical characters as their modern doubles; per ending: museum → the guide shows the chronicle, burn → a fire bowl, keep → two dogs at your feet.
14. Kept: FAKT/FIKTION labels, tone rules, German player-facing content, the XP budget (prologue incl. the 1789 training ends at level 3).
15. Unverified facts (the Weiher's date and purpose, whether the Quelle fed the palace, palace-era quarrying on the Felsenpfad) are never FAKT; they are marked open, in the guide's mouth too.
16. The owner ruled that the disputed use of the Baumagazin should be dropped from cx.32. The builder update is pending. [Codex source notes](../../../content/bible/07-codex.md#offene-quellenfragen)

The owner confirmed on 2026-11-25 that the Bauwagen belongs at its old spot by the track as a
hidden present-day easter egg. The guided route, map and campaign omit the trailer. Pause provides
saving and access to feature pages.

## Travel once and stay (2026-11-28, TASK-089)

Owner feedback: "it does not make sense that we travel in time, then just 'look' and travel back.
i just want to travel once and stay there. if i travel, tutorials (chapter 1 finishes) and chapter 2
begins (outside the castle)." The scope below was set by the coordinator while the owner's answers
are pending; PRD D-012.

- **Chapter numbers.** The tour is chapter 1, „Der Hof“ is chapter 2, and the remaining chapters
  are numbered 3–5. The testing aid `?kapitel=2…5` follows those numbers.
- **One touch.** The touch ends `t17`. Movement returns after the shift and the short arrival
  shot. During `t18` the visitor asks where the group went, Laub answers and introduces himself.
  The guided fight (`t19`) and the completion card (`t20`) follow before the title card of
  „Der Hof“. Continue picks up at the interrupted line. The tracker shows „Laub zuhören“
  through the arrival lines.
- **„Der Hof“ continues where the visitor stands** (`continues` in the story file). Its first beat
  `k1_0` sets up the chapter under the card. Laub gives the coat and papers brief and Bleiche directions
  after the card fades, including on a direct start.
  `k1_0b` opens the coat quest, marker, Bussole bearing, „Rock nehmen“ and Liese’s watch together.
  Anyone already inside her watch circle has two seconds to crouch or move out. Pause → Kapitel
  starts a replay at the spring in the present, where Q leads into the summer. The `?kapitel=2` testing aid
  starts at the 1789 arrival spot with the staff, Bussole page and three chestnuts.
- **Arrival spot:** the spring itself, the invented Brunnenstube (cx.42), about 310 m from the
  palace gate. Positions come from the shared home constant (`src/systems/story/hub/home.ts`).
- **Arrival view:** during the shift the visitor takes six steps from the water and turns to the
  palace. Place and yaw are computed from the stand to the Corps de logis. From there the slope
  hides all but a roof line, so a five-second shot (`content/cinematics/ankunft.json`, skippable,
  two stills with reduced motion) rises above the slope and closes in on the palace front before
  the view returns to the visitor (round twenty, R20-5). Ambient sound captions stay off the
  time-shift tunnel and start again in 1789 once it has cleared.
- **Cut:** the dawn opening, Marlene's radio line and Laub's „Ein zweites Mal also“, the arrival
  quest's „das Wasser berühren“ step. The next-morning framing also broke the one-afternoon rule.
- **How far "stay" reaches:** the first jump is one-way and the day part of „Der Hof“ has no oil
  eviction, so the first return is the story's own („Gehen wir erst nach Hause“ after the Zwinger).
  Holding Q returns to the present once the opening transfer finishes, including during a court
  escort. The active return marker and the Q or „Epoche“ prompt use the same named anchor for
  the next shift when one is available. See TASK-089 for the original design follow-ups.
- **Survey tripods (owner, 2026-11-28).** The eleven tripods, their beams and walk-up discovery
  belong to the present. Known survey points still serve as map destinations. Story and quest
  markers in the past come from their own objectives.

## The deer stop (2026-11-28, TASK-080)

The playtest of 2026-11-28 called the deer photo the weakest moment of the first fifteen minutes:
both animals stood behind ferns, the photo scored „Perfekt!“ with no deer in the picture, and the
doe seemed never to react. Measured on that build, she did react, but out of sight: an upright
walker made her bolt at 20 m without a word, and the pair landed behind a row of ferns. Scope set
by the coordinator; decision 7 (the first wow moment, the sneak tutorial, grey winter coat, no
fail state) stands.

- **Seeing them.** The `reh` cinematic hands the view back facing the doe. The tour group gathers
  east of the guide, leaving the downhill approach to the glade clear. The `reh` stop’s
  `clear` circle keeps scattered props out of the 8.5 m glade around 698 / −773. The white winter
  rump patch is larger, and the animal waymark floats 1.5 m higher. Within 45 m, grazing deer
  lift their heads for 2 s with 7–11 s between glances. The staged reaction takes over the pose
  as soon as the doe goes on alert.
- **What they look like (round sixteen).** A roe doe and her fawn on a deer model: slender legs,
  a long neck carried upright, large ears, a short face, a white rump patch and no tail to speak
  of. The fawn is four fifths of the doe's height, with a child's larger head and shorter muzzle.
  Until then both were the horse model scaled down, and from the sneak path they read as two
  ponies. Checked on a real GPU from the marker approach at 30, 20 and 15 m, in third person and
  through the viewfinder at 1× and 2×, at pixel ratio 1 and 2 (set in the page; the Hoch tier
  renders at most 1.25×) and on the Niedrig tier. At 30 m in third person each animal is about a dozen pixels
  tall: what reads there is the white rump and the raised head. The slower-device shutter cost
  stays with TASK-202.
- **Chestnut prompt.** A visitor carrying a chestnut gets the throw prompt once Gerold has
  finished the briefing and while the deer are still at the stop. After a flight it does not come
  (round twenty-one, R21-4: it used to come when the pair had already gone).
- **Her reactions, in the order they escalate.**
  1. Head up, a look at the player: „[Die Ricke hebt den Kopf]“. Upright and walking: from about
     27 m. Crouched and slow: from about 10 m. Outside 20 m she only watches, however long.
  2. One step aside, away from the player, and she watches again.
  3. The flight: „[Die Rehe springen ab]“, then „Und weg.“ and Gerold's „Zu schnell.“ at any
     distance. The flight caption is visible in the phone viewfinder. Upright walking inside 20 m, running, or creeping on once she has stepped aside.
  Standing still when she looks up ends the alert, as the guide says. The pair stops 25 m on, on
  open ground where there is some, and grazes again; after a flight the stop moves on within
  about 25 s, once „Und weg.“, „Zu schnell.“ and Gerold's tip have played (round twenty-one,
  R21-4; 60 s until then), without one at 80 s (180 s and 260 s before round 14, R14-2). At 60 s without a photo Gerold
  says „Wer noch ein Foto will: jetzt. Gleich gehen wir weiter.“ (38 s until round twenty, when
  the call came with the visitor still 25 m out, R20-6). Those clocks stand still while photo mode
  is open and for 25 s after it closes, and the stop never ends (or moves the player to the group)
  under the lens (round thirteen, R13-7: the timeout fired while the player searched in the
  viewfinder). The winter coat is a darker grey-brown than the November haze, so the pair and the
  white rump patch read at 15 m.
- **The photo counts what is in it.** When the shutter can measure the drawn subject within its
  time budget, less than 35 % visible is „Verdeckt“. On a slow GPU or during rapid shooting, the
  game uses terrain, wall and tree sight rays from the same lens and awards up to two stars.
  „Perfekt!“ needs both animals measured at least 70 % in the open, closer than 16 m and big in the frame, which from the sneak path means the 2×
  zoom. The card says in one sentence what to change. Between about 10 and 17 m the wide lens
  still gives two stars, which is all the tour asks for.
- **Chestnuts.** One that lands within about 13 m of the pair makes them look toward it for 8 s
  („[Die Ricke horcht auf]“): a photo in that time is the one Gerold praises with „Sie hat dich
  angesehen.“ One that hits a deer sends both running („Und weg.“). A toast says so once, when the
  player stalks the deer with a chestnut in the pack.
- At the deer stop the phone opens at 2×, so the pair can earn two stars from the marked spot
  just outside the doe's 20 m flee distance. The approach cue stays visible if the visitor pauses and stands again. The arrow clears as the visitor moves past the spot
  towards the deer. The objective stays in the tracker, and a distant successful shot can suggest
  moving closer while crouched for a third star.

The first nearby chestnut prompt says to walk over it. At the spring, the trough instruction
gets its own turn before the proximity pickup hands over the Bussole.

## The first fifteen minutes, round twenty (2026-12-08)

Round twenty played the live build by hand and rated the tour 6/10 and a new player's first
fifteen minutes 5.5/10: about eight minutes of listening and walking, an empty first station, no
early reward, no fight, and a pile of notices at the hand-over. The scope below was set by the
coordinator under the owner's standing word („pick what you think is best“). The step list with
measured times is in the pull request.

- **No fast travel on the tour (R20-4).** While the tour chapter runs, the map names the reason
  („Während der Führung bleibst du bei der Gruppe. Reisen kannst du danach.“), no shortcut is
  announced and discovery banners wait. A point found on the way counts afterwards.
- **Station 1 (R20-2).** The look prompt ends when the view turns to within 32° of the bearing to
  the palace, or when Gerold calls the visitor over after Jost's line and three more seconds.
  When the visitor looks, the palace's outline stands among the trunks for about three seconds
  and is gone. Nobody in the group notices. **FIKTION**: a foreshadowing of the time shift, not a
  reconstruction. Since round twenty-one (R21-6) it is the palace's own silhouette, projected
  from the footprint data the 1789 palace is built on (`public/data/palace/footprints.json`: the
  corps de logis, its wings and the Ehrenhof pavilions, walls to the eaves and hipped roofs to
  the ridge) as seen from the visitor's side, a faint glowing body with eaves, storey and corner
  lines on the walls that face the visitor. It fades in over 0.9 s, holds 1.4 s and fades out
  over 1 s. Reduced motion shows it without the flicker; reduced flash caps its brightness. Gerold's talk at the car park (the Baumagazin, the fire of
  1793) is the real exchange behind „Gerold Imhoff zuhören“.
- **The first photo (R20-1).** After the talk Gerold asks for a group photo (`t2b`). The group
  turns to the visitor (since R21-5 the half circle opens towards the visitor and Gerold faces
  them), the photo prompt names the phone control, and a picture with the guide
  in it scores at once (target `tour.gruppe`, anchored to his figure). Without a photo the tour
  sets out after 22 s, after Gerold's „Na gut, dann später eins.“ (R22d-1: it lapsed without a
  word before). The deer are the second, harder picture.
- **Less waiting (R20-1).** The group holds six seconds after the wind shot instead of sixteen.
  A line whose recording was heard out stays about two seconds, not its full reading time again,
  which shortens every stop's talk. A line longer than 120 characters shows sentence by sentence.
  The first chestnut names a small goal („Sammle fünf“), and five bring the codex card „Der
  Karlsberg heute“ (cx.39, which mentions the Herzogskastanien), without XP. The running count
  shows in the pickup line. The throw keeps its uses: turning the doe's head at the deer stop and
  drawing Liese away at the Bleiche.
- **The deer (R20-6).** The close-up starts on the line from the stop to the glade and ends about
  twelve metres from the doe, so the pair read as deer. A crouched visitor who crosses 24 m
  gets one real look: the doe raises her head for about two and a half seconds. Holding still
  lets it pass. Creeping on makes her step aside, which costs the framing; she flees only by
  the rules above. The crouch cue stays through the approach, the photo cue comes within 22 m
  (or after 30 s).
- **Marlene (R20-9)** stays at the Weiher until the group has reached the spring, so the visitor
  can talk to her after Gerold's stop.
- **The trough (R20-7).** The water is offered after three lines, about 17 s after the find
  (98 s before). Laub's instruction plays with the offer up. He introduces himself in 1789.
- **The first fight (R20-14).** About half a minute after the arrival, mist rises at the water:
  three Nebellinge of the prologue tier (tier 0: 60 % life and damage, no re-forming). The staff
  prompt and then the dodge prompt name the control of the device in use. While the story flag
  `combat.training` is set, no blow takes the visitor below 30 % of the life bar. Since round
  twenty-one the fight is a lesson (see below). **FIKTION**, like every enemy.
- **The hand-over (R20-3).** One thing at a time: the level card carries the tour's completion
  („Die Führung abgeschlossen“, one card for both levels, with the Kartograf unlock on it), then
  the Relief-Blick card, then the title card of „Der Hof“, then Laub's brief alone with its
  marker, then one „Neue Aufgabe“ banner for the coat. Laub's remark on a new tool waits for the
  tool's first use (the VAT view, a map overlay). The way in („Zu Fuß, außer einem“) is offered
  with the letter done, at the Musterung. The tour's last beat waits until the notice slot is
  clear (at most 30 s), so the title card never interrupts a card.
- **Touch (R20-8).** The tour starts with stick, look, Aktion, crouch, prone, lantern and the
  phone. The attack button comes with the staff (or as the shutter), Ausweichen with the first
  fight, Bannlicht, Zielen, Balsam, the abilities and Epoche when the tour is over. Epoche also
  shows while it offers „Zur Gruppe“. On touch layouts taller than 820 px the dialogue card
  clears the resting stick and its label; from 501 to 820 px it docks in the top band (R21-7).
- **Small things.** One mouse hint at the start (R20-10). A rejoin lands inside the guide's
  resume radius and keeps his call-outs quiet through the fade; a teleport drops a pending stall
  tip (R20-12). The Felsenpfad stop's dialogue sits where every other stop's does (R20-13). No
  come-along bark for 18 s after a fade sets the visitor down (R20-15).
- **Checked, unchanged (R20-16).** „Der Karlsbergweiher hier ist von der Schlossanlage
  geblieben.“ is sourced as a surviving feature ([sources](sources.md)); it states neither the
  pond's date nor its purpose, which the next two lines mark as open (decision 15).

## The first fifteen minutes, round twenty-one (2026-12-08)

Leftovers from the review of round twenty (TASK-241).

- **The first fight is a lesson (R21-1, `t19`).** Three steps, run by the combat sim while
  `combat.training` is set (`TRAINING_LESSON` in `src/systems/combat/sim.ts`):
  1. *Strike.* „Zuschlagen: den Nebelling treffen“ with the attack control of the device in use.
     The Nebellinge come close but do not attack. A hit leaves them at least half their life, so
     the lesson's later steps still have someone to fight.
  2. *Dodge.* After the first hit (or 12 s of fighting without one) the nearest Nebelling in
     front of the visitor crouches for 1.6 s, a clear telegraph, before it lunges; the prompt
     reads „Ausweichen, wenn er sich duckt“ with the dodge control. A roll during the crouch or
     the lunge counts (event `combat:lesson` with `dodged: true`, prompt „Ausgewichen! Jetzt die
     Nebellinge vertreiben“). A missed dodge gets one more lunge 2.2 s later; after two the
     lesson moves on by itself (`helped: true`).
  3. *Free.* Normal fighting until the three are undone. A visitor who never struck is prompted
     again once the lesson frees them (about 18 s in) and the beat ends at 32 s; any visitor is
     carried on at 45 s (90 s before). A bot with average timing clears the fight in about 9 s of game time with
     perfect aim; a person needs about 20–30 s.
  `combat.training` and the lesson flags are cleared on the beat's exit and when the tour is left;
  no other fight sees them. The objective no longer carries a marker (it pointed at the empty
  spawn point before the mist rose).
- **No loot from training enemies (R21-2).** Enemy groups whose id starts with `tour.` drop
  nothing (`isTrainingGroup`).
- **Deer (R21-4).** The crouch prompt appears on the approach at 70 m, before the doe’s
  notice radius. The photo stop moves on within about 25 s of a flight, and the chestnut
  prompt does not come after one.
- **Weiher (R21).** The chestnut and staff tips wait for the gap after Imhoff’s station talk.
- **Group photo (R21-5).** The gathered group forms its half circle towards the visitor and Gerold
  turns to them. Three stars need the group seen from the front (the lens within 80° of Gerold's
  facing) and at least 60 % of the visitors in the frame; otherwise the shot keeps two stars and
  the card says „Für drei Sterne: von vorn, mit der ganzen Gruppe im Bild.“ Since round twenty-two
  (TASK-243) the group poses: while the phone is up, every still figure of the gathered group
  (Gerold included) within 40 m looks into the lens and waves now and then, each on a seeded clock
  (the first wave after 0.2–4.7 s, then every 4–7 s; a wave lasts about two seconds, so about a
  third wave at a time and never all at once). Reduced motion keeps the look and drops the waves.
  The pose ends when the phone goes down, the group walks on or a conversation takes the body
  (`POSE` in `src/systems/walk/runtime.ts`).
- **Station-1 shimmer (R21-6).** The palace's own silhouette, see station 1 above.
- **Layout at 842 × 596 (R21-7).** The photo result card keeps its place while that is free; when
  the dialogue card, a touch control, the minimap, the vitals, the tracker or the prompt covers
  it, it moves (its own column, the right edge, the left edge, across) and shrinks to 85 % or
  72 % if it must (`src/systems/photo/cardPlace.ts`). On touch layouts from 501 to 820 px tall the
  dialogue card docks in the top band. `e2e/touch-layout.spec.ts` checks both at 842 × 596
  (keyboard and touch) and 667 × 375 touch.

## Between stops (TASK-231)

- On the six playable legs, Gerold and the visitors make brief remarks about the trail, dogs
  and what is in view. Spacing is at most 20 seconds at the guide's regular pace. The remarks
  use existing dialogue presentation without new recordings (caption and murmur; texts and
  FIKTION labels in [sources.md](sources.md#walking-remarks-t3t14)). A remark plays while the
  player is within 25 m of the guide or the nearest visitor; a conversation, a shortcut or
  lagging farther behind skips it. Following the marker is enough to reach each stop.
- Between the Weiher and Quelle, two of the tour's 24 chestnuts lie together about 5 m off the
  path below the trail. They can be picked up on foot or with Aktion. The guide keeps the
  regular route.
- The guide stops beyond 25 m from the nearest following visitor or the guide, and resumes
  when the player is within 12 m or goes ahead. The wait call comes once the group has
  settled beside the path.

In third person, solid people at the lens and between the lens and the visitor are not drawn
(gone within a metre of the sight line, whole from 1.5 m; the line ends a metre before the
visitor, so the person walked up to stays whole). The conversation partner stays solid, as do
people seen from the phone or a cinematic. Visitors walk in two files along the trail, leaving
the centre open, and the two dogs heel in single file on the outer side of Jost's file. A dog
that a visitor or the player walks into turns to where it goes instead of sliding. The Felsenpfad
fittings and Quelle scenery dither against the lens, and the boom passes over the low ones (the
trough, the dry wall, boulders, benches) instead of pressing into the visitor's head. On a sharp
outdoor ridge the boom tries a clear path to either side.

## First 15 minutes (2026-11-28, TASK-100)

- The car-park gathering leaves room to pass between visitors from either side of the arcs. On the path, the goal line and its world marker both measure to the moving group waypoint.
- At the car park (t2) the story calls the visitor to Gerold (`prompt {npc}`): within 4.8 m, with a clear line of sight, „Mit Gerold Imhoff sprechen“ is on screen and one E press opens the talk in any facing direction. The story no longer shows its own „E bei Gerold: zuhören“, which stood on screen while E had no one to talk to (round-twelve retest F-A3).
- The deer close-up starts when Gerold reaches the stop or when the visitor comes within 34 m
  of the glade. This gives a visitor on the downhill side of the marker the shot before the
  doe’s 30 m notice radius. After the shot, walking closer upright makes her wary and running
  at her flushes her. Crouching and holding still when she looks leaves time to approach for a
  photo while she grazes.
- At the deer stop, the crouch cue and the objective point past the group. The photo cue
  appears when Gerold's briefing ends and the phone is available. Continue can play the
  remaining briefing lines, and the cue uses the camera button on touch even if the keyboard
  key was rebound. If the doe bolts, Gerold acknowledges it, asks the player to stay with the
  group and offers a tip for next time instead of a second shutter cue. Both routes use the
  same one-minute stop clock; the protected photo window still pauses the clock.
- The first chestnut pickup shows the throw hint beside the vitals, with the bound key or the Kastanie touch control.
- At the trough, approaching from the forecourt after the glint hands over the Bussole. Laub's instructions then make „Wasser berühren“ available from the same area, in any facing direction. The marker stays visible into interaction range. The pickup notice goes ahead of routine notices when the dialogue box clears.
- Arrival cards and unlock notices use the shared slot one at a time. A quest payout gets the next free slot after an open page or card and the same quest’s hand-in line. Visitors can keep walking.
- An eligible clue takes interaction priority over a nearby talk prompt. A queued field-book page
  waits for the talk prompt or conversation to clear.
- The glass clink at the 1789 spring is captioned on its first sound and at least 30 seconds apart thereafter.
- The full goal is visible as soon as it changes. Chapter 2 has a 30 m fallback for arrivals that
  missed the Bleiche brief. Reaching the one-metre waypoint ring behind the second line advances the marker to the coat. Liese can lend it through her favour.
- Once asked, Liese sends the player to the Mahnbriefe and their Foliant escort. The tracker
  follows the fight, then Liese herself for the handover. The Hofgärtner recognises the coat at the
  next conversation. The gold marker leads around the west of the walls to the letter inspection
  prompt outside the Ehrenhofgitter. A guard turns unadmitted visitors back to the forecourt if
  they reach the courtyard by a service approach. After the inspection and the gate echo the route
  continues through the North Wing's carriage passage to the Registratur.
- At the Bleiche, Liese can catch a visitor once her body is available. She then turns toward them,
  with an eye overhead and retreat instructions
  in the tracker until the visitor leaves the green. On touch, overhead glyphs move to the nearest
  free position around the dialogue and vitals panels. A chestnut can draw her away for a sneak, and
  Laub mentions this when the visitor has one. A clear aim at her body changes the landing circle
  to an amber diamond. A hit makes her look for the thrower and triggers the same catch as being
  seen. Her shout takes priority over Laub’s re-brief on both desktop and touch. A watcher that
  saw a throw keeps looking at the visitor, and a too-close landing teaches the spacing once.
- Continue replays the arrival brief in 1789 while the visitor still needs the coat. An arrival save that already has it skips the rest of the brief.
- The lantern, oil gauge and Laterne touch button stay off before the gate on the daytime visit.
  The sprint tip clears during the deer sneak, while Liese has caught the visitor, during court
  alerts and briefly after a catch or alert. Fictional ambient captions separate the label from
  the caption text with a space.

Gameplay on phones uses landscape. Starting the tour upright shows the rotate hint and holds
the simulation until the device turns. The title and setup screens remain usable in portrait.
Aktion shows progress when listening or presenting a letter. The photo view keeps the shutter,
zoom and Pause within reach.

On short landscape screens, desktop dialogue sits at the bottom and touch dialogue stays in the
upper-left. The rotate hint applies to portrait. Landscape at 568 × 320 is a supported
layout. Its banner and ordinary captions use the reading lane above the thumb controls.
When that lane is busy, the minimap yields. The compass yields to a radio line at widths
up to 600 px, and the notice dock gives a Codex entry room to wrap beside the fixed controls.
At 667 × 375 the reading lane also respects the safe-area insets.

## Round-three handoff (2026-11-29, TASK-192)

Laub’s directions to the coat remain useful until Liese gives the paper fight or the player gets
the coat. The Laufschritt tip appears on the first eligible outdoor sprint and expires if held
behind another notice. The Ehrenhof guard gives his running warning once.

- At the Bleiche, combat callouts have the screen during the fight. Laub's gate briefing waits for
  calm, and the next quest banner waits for the shared notice slot. Background sound captions
  return in pairs at most. Compact landscape radio leaves room for the compass and debug chip.

## Round-five campaign verification (TASK-192)

The continuous follower starts at the tour and uses the active navigation lead through the credits.
The tracker, compass, minimap and world marker use that same target, including intermediate bends
and doorway approaches.
It follows the moving group, checks the Quelle approach for the Bussole handover and water touch,
and runs Continue at every chapter start. It uses the campaign's earned level and weapon for combat
and follows the return anchor after encounters, patrols, Parforce, empty oil, smoke and Steinfraß.
The follower models feature interactions and walking steps at system boundaries. Separate
collision-backed tests cover route legs, stairs, door reveals and the west-gate approach from
the east. Browser and owner playthroughs cover camera, input, cue timing and presented audio.

## Phone and HUD polish (2026-11-28, TASK-103)

- N and the touch camera button reverse the phone from its current pose in either direction. A
  ready chestnut throw on the same tick as a reversal during lowering leaves the phone closed.
  Combat engagement puts the phone away on the same simulation step. A tight doorway can use the
  fallback eye position with the phone hand tucked away. If the lens has no clear position, the
  phone closes and a hint asks for more room.
- An open viewfinder keeps its lens when F5 changes the view. The avatar holds the phone in third
  person on both rigs. Reduced motion cuts straight to the lens and a static pose. Court sight fans
  stay hidden until the camera has handed the lens back.
- The deer shot hides the dotted route trail and the waymarks until the camera returns to the
  player. The roe’s white rump patch keeps a bright centre with a soft edge. Diane and Bijou
  dither at the third-person lens and stay solid when framed by the phone or a cinematic.
- Sound captions, toasts, the card slot's gap and holds, action notices
  and title cards count game time (fixed updates, `src/ui/gameClock.ts`), so 60 fps play, a slow
  renderer and bullet time see the same reading times. The clock stops while hidden, paused or
  held; rendered frames only let a toast step aside for a page and back.

## Decisions (owner, 2026-11-20)

The owner's answers to the open questions, plus the earlier rulings:

- **Guide:** "Gerold Imhoff" is the placeholder name until the real guide gives written consent; the swap is one name. No real name, no personal details.
- **Karlsberger Hof:** the name may be used as a location only; no logo, signage, slogans, products, advertising tone or beer talk; FAKT texts neutral and sourced. **Q2 resolved:** no detailed model exists, so the tour starts at the Wanderparkplatz, the building is not modelled in the present (no new mesh), the name appears only where it occurs naturally (an address, the road name), and the guide points toward it in one line.
- **Animals:** roe deer (doe and fawn), not red deer.
- **Unverified facts** (the Weiher's date and purpose, whether the Quelle fed the palace, palace-era quarrying on the Felsenpfad) are never FAKT; they are marked open, in the guide's mouth too. The cx.32 re-check is an open task.
- **Time:** strict, one afternoon (≈ 14:30–16:50): the present is one November afternoon, from the tour through dusk to the party at nightfall. WP-12 is approved.
- **Doubles:** as proposed: the Duke (Carl Herzog), Mannlich (Christian Mann), Hanne Matz + Peter, Jost Fendel with two dogs, Herr Soll, Liese Wendling; the child Mats with the toy compass is the Laub nod; 7 extras, 15 in total.
- **Q-hold** teleports to the Quelle.
- **Old saves** are migrated without XP loss.
- **The tour is skippable on replay**, starting at the break at the Quelle.
- **Photo mode:** N toggles the viewfinder in every era. It shows „Kein Netz“ in the past. Good photos in the present unlock codex cards. Photos give no XP.
- **Storyboard:** 66–68 shots accepted; the budget is raised.
- **Party drinks (Q12):** mulled wine plus children's punch, nobody drunk, no brands, no fireworks; fairy lights; a fire bowl in the burn ending.
- **Jacket (Q13):** the default visitor wears a bright red outdoor jacket. Laub and the coat quest refer to that colour.
- **Messstab (Q14):** Marlene lends it and says „Ach, behalt ihn“ at the party. **Return leg (Q15):** the group goes uphill to the plateau. **cx.32 (Q16):** the brewery / villa sentence is dropped.

All open questions are resolved.

## Owners of the work packages

| Owner | Work packages |
|---|---|
| kq-mobile | WP-02 (safe ring, heal, respec), WP-05 (fast travel, POIs), WP-14 (photo mode) |
| kq-systems (new session) | WP-15 (cinematic), WP-16 (path-walk group), the Quelle home ring (WP-01) and return teleport (WP-04) |
| kq-characters | WP-17 (animals), WP-13 costume |
| 3D subagent (later) | WP-18 party set (props, lights, fire bowl) |
| kq-integrate | WP-22 (e2e) |
| kq-story | everything else (content, strings, story files, generators, unit tests for content, docs, storyboard) |

The story contracts these owners build against are in [`systems.md`](systems.md) § "Story contracts".

## Original rollout proposals

These notes describe the initial design. The [prologue bible](../../../content/bible/01-prolog.md) records the shipped grants, beats and save migration.

- **Prologue-only grants:** relief 1–2 from Marlene at the Weiher (main path), relief 3 unlocked there and taught at the Quelle; `item.bussole` + `story.compass` + `story.laub` + kartograf 1 when the compass comes out of the trough (t10); `item.stab.esche` lent by Marlene (t7). All on the main path, none in an optional quest.
- **Epilogue deeds:** the slot `vermessung` (read `q.p.trichter/meiler/irrlichter`) becomes `fuehrung`, counting Marlene's optional quests with a default line for none, plus Irrlichter and album add-ons.
- **First fight, Bannlicht, Meute:** a guided training in 1789 right after the touch (3 Nebelinge, 2 Mahnbriefe for the Bannlicht) before K1's k1_0b; Jost (K1 1.5) and the first Meute (K1 1.10) keep the pack tutorials; the old p9b Streuner/hounds go; Liese's Mahnbriefe become the first application, not a second tutorial.
- **Old saves and POI ids:** a `migrate` map p1…p11 → t1/t14/t15 with grants; station positions moved to the spring; quest ids kept; POI routes kept in order and the new route appended.
- **Pacing:** "first fight < 60 s" is replaced by: first wow ≤ 8 min, time travel ≤ 15 min, first fight ≤ 17 min (humans); bot limits 5 / 9 / 10 min (`systems.md`).

Continue finishes the transfers to the Felsenpfad and the Weiher if a save preceded the move.
Once the player has arrived, Continue keeps the saved position on that path.

Tab hide and page exit record the live pose when the tour can resume it. During the first crossing,
Continue uses the preceding checkpoint until the destination has been saved. An interrupted tour
cinematic completes as skipped on Continue. The wind stop keeps the dogs’ saved movement.
The tour photo’s album entry and completed memories
are checkpointed when earned.

## German copy

The deer objective names the two animals and where to photograph them. The crouch cue and Gerold’s briefing teach the approach. After an alert photo, Gerold acknowledges the shot alone. The alternate shot keeps the player’s reaction and Gerold’s aside. See the [German glossary](../glossary.md).

The drawn deer viewfinder check in `e2e/tour-slice.spec.ts` starts with a visible travel trail and checks that the finder hides it along with the waymarks and world beacons.

## Opening control hints

The opening walk and Felsenpfad sprint hints use the active movement bindings on
keyboard and describe the stick on touch. The walk hint clears when the visitor
moves, and the sprint hint stays suppressed once the visitor has run. The deer
stop skips the crouch hint if the visitor is already low and skips the phone
hint once the visitor has opened the camera. The photo objective still names
the animals and their location.

The group’s departure from the first station unlocks „Der Karlsberg heute“ in the Codex and shows a
receipt on both photo paths. Five collected chestnuts earn their own receipt.

The viewfinder appears as soon as the player opens photo mode. The camera still glides into place.
E or click takes the photo on keyboard and mouse, and the shutter („Auslöser“) takes it on touch.

The first station pays 10 XP when the group photo succeeds, or when Gerold moves on after
its 22-second lapse. The completion grant is 539 XP, for 549 scripted XP across the tour.

On the walk uphill, Gerold points back to the Weiher. Looking back after his remark unlocks
„Die Karlsbergquelle“ in the Codex, which describes how the stream joins the two stops.
The tour keeps moving while the visitor looks.

The crouch cue belongs to the deer objective and appears when the visitor looks towards the
animals in range. The photo cue follows the approach. After an unsuccessful photo, putting
the phone away can reveal the optional chestnut hint. The marker stays on the approach.

The photo card only suggests 2× zoom when the shot used 1×. At the deer stop the phone opens at 2×.
