# Browser coverage and CI measurements

## Coverage inventory

Playwright discovery at `e8c26a4c` registered 251 cases in 64 specs. The reviewed merge suite
registers 255 cases in 66 specs. The separately configured uninterrupted campaign adds one
case. Platform-dependent skips follow the existing test rules.

The chapter walkthroughs retain their names and share their helpers with both campaign modes.
The merge suite compares the autosave produced by each leg against the progress loaded by
Continue before resume actions run. It retains the Tour start and handover assertions, the K1
mid-chapter reload, the completed-beat checks for K1–K4 and the ending, and all of the earned
Keep, epilogue and credits assertions. The three authored choices also run individually.

### Changed cases

| Lane | Spec | Test |
| --- | --- | --- |
| Before | `campaign.spec.ts` | campaign: new game → tour → chapters 1–4 → ending → credits |
| Before | `campaign.spec.ts` | campaign: all three endings render their scene, epilogue and credits |
| After merge suite | `campaign-handoffs.spec.ts` | campaign: each chapter continues the preceding chapter’s autosave through to credits |
| After merge suite | `campaign-endings.spec.ts` | campaign: the museum ending renders its scene, epilogue and credits |
| After merge suite | `campaign-endings.spec.ts` | campaign: the burn ending renders its scene, epilogue and credits |
| After merge suite | `campaign-endings.spec.ts` | campaign: the keep ending renders its scene, epilogue and credits |
| After quick tier | `quick.spec.ts` | quick: start from the title, hear Laub, cross eras, fight, then Continue |
| After quick tier | `quick.spec.ts` | quick on a landscape phone › boots with the touch controls and reduced motion |
| After slow lane | `campaign.spec.ts` | campaign: new game → tour → chapters 1–4 → ending → credits |

### Same test names before and after

The following 249 names remain in the merge suite.

**`accessibility.spec.ts`** (3)

- release notes open at the top on a short viewport
- title, settings and new-game screens follow the keyboard and the saved motion setting
- pause and journal restore focus after opening pages and changing a filter

**`animals.spec.ts`** (7)

- animals (a): demo deer; walking upright straight at them → animal:alert, then animal:fled
- animals (b): after a restore, a crouched sneak to ≤ 22 m → no alert, no flight
- animals (c): the dogs follow the player; a run with back → animal:returned for both
- animals (d): t10 shows both deer from the stop and hands the view back on the doe
- animals (d): t10 shows both deer from 23 m back and hands the view back on the doe
- animals (e): after the reh shot the view faces the deer: both show in the own view at the stop (TASK-080)
- animals (f): the tour deer in their glade from 12 m, crouched: the 1× photo of both earns at least two stars (TASK-080)

**`art.spec.ts`** (3)

- art foundation › SwiftShader starts on the low tier: no shadows, no bloom / AO
- art foundation › ?q=high: sun shadows render, bloom and AO on; a CC0 model loads and is lit by the world
- art foundation › „Lizenzen & Quellen“ lists the CC0 art assets from LICENSES.json

**`avatar-mpfb.spec.ts`** (2)

- the MPFB avatar loads and swaps into the court costume and back
- crouched idle keeps the head over the hips and the feet on the ground, in both outfits

**`bauwagen.spec.ts`** (1)

- the hidden Bauwagen is a local Codex discovery on a Niedrig touch profile

**`camera.spec.ts`** (4)

- third-person camera (round 10) › F-03 / F-07 / F-08: fights on the forest slopes
- third-person camera (round 10) › F-03 on Mittel: model trees and ferns dither in front of the character
- third-person camera (round 10) › F-35: the Küchenhof by the Nordflügel stairs, a fight with the boom zoomed out
- third-person camera (round 10) › F-31: the Registratur and a conversation with Soll

**`chapter-k1-disguise.spec.ts`** (4)

- k1 disguise: modern clothes are refused at the gitter; coat taken unseen, letter, Musterung → admitted
- k1 disguise: the favour — Liese asked, three Mahnbriefe out of her linen, the coat lent
- short Bleiche HUD clears the centre and keeps the touch eye unobstructed
- 640×360 keyboard: long dialogue clears the vitals at both court meter anchors

**`chapter-k1-quelle.spec.ts`** (2)

- chapter 1 at the Karlsbergquelle: no second touch, Q into summer 1789, the walk up to the court
- chapter 1: caught on the walk up, you wake at the spring and Q there takes you back

**`chapter-k1.spec.ts`** (2)

- chapter 1 "Der Hof": the whole chapter as quests, both parts
- chapter 1: no oil timer by day; caught in Teil A or by the pack in Teil B costs nothing, you wake at the anchor

**`chapter-k2.spec.ts`** (4)

- chapter 2: Die Flucht, played through
- chapter 2: leaving during the departure unlocks the lantern choice without discovering the echo
- chapter 2: caught in the hunt → home, nothing lost, anchor B back into the hunt
- frost patrol: the catch is explained and every indicator leads back to the Parkzaun

**`chapter-k3-autosave.spec.ts`** (2)

- Chapter 3 Continue starts q.k3.festsaal in the first k3_3 autosave
- Chapter 3 Continue starts q.k3.hunde in the first k3_7 autosave

**`chapter-k3.spec.ts`** (5)

- chapter 4 "Der Nachmittag": played through
- chapter 3 replay from Pause leaves time to accept Peter’s chair quest
- chapter 3: the Festsaal fuse runs out → "nichts", and the table stays empty
- chapter 3: Continue on a fresh page restores the Festsaal floor and allows a pickup
- the Küchenhof memory gives E to the Naturalienkabinett crates

**`chapter-k4.spec.ts`** (3)

- Continue recovers a kennel save with a remembered echo and no well credit
- chapter 4: Der Steinbruch, from the station to the kennel, and the endings
- chapter 4: the threats are fair (Steinfraß catch, soft homecoming, the empty lantern)

**`chapter-prolog.spec.ts`** (3)

- an old classic bookmark starts the tour and the legacy chapter is unavailable
- landscape touch Continue with reduced motion › Continue during the first shift arrives facing the palace and gives back control
- landscape touch Continue with reduced motion › a release slot resumes at the K1 spring in 1789, saves and reloads

**`chronik.spec.ts`** (3)

- chronik › world: markers, examine card, relief scan, lantern, echo, capture
- chronik › Codex opens from a clue or Pause and returns focus on Back and Escape
- chronik › Karte opens from M or Pause and Back only closes the map

**`cinematic.spec.ts`** (1)

- cinematic › orbit: start, camera moves, avatar visible, frozen, skip, clean hand-back; reduced motion

**`combat-variety.spec.ts`** (5)

- combat variety › the Foliant blocks, the Wuchthieb breaks its guard; the ability row shows
- combat variety › abilities: Erdstoß ring, Wirbel, Ausfall; cooldown rings fill
- combat variety › the Scherbling throws the Bannlicht back
- combat variety › the summer rains embers; the Rufer calls out of the fog
- combat variety › a pack worth the name brings a second wave from another side

**`combat.spec.ts`** (6)

- combat › the staff, a Nebelling undone, the dodge, vitals
- combat › Irrlicht: untouchable until the Bannlicht; a telegraph with its ground ring
- combat › undone at 0 Lebenskraft: caught by combat, wake, nothing lost
- combat › reduced motion keeps the camera still; reduced flash keeps hits local
- combat › the four bosses and the boss bar
- combat › the Bannlicht scatters the hounds; they take no damage

**`court.spec.ts`** (5)

- court: holding Q through the escort fade lets the player walk after the reduced-motion shift
- court: a watcher sees the hi-vis vest — meter, caption, lossless ejection with the first-time hint
- court: running and the staff are tells; in the coat walking is not
- court: the gate inspection — no letter refused, no coat ejected, running in the ring ejected, a pass opens the gate
- court: the costume follows the coat and the era; fast travel lands outside until admitted

**`enge-save.spec.ts`** (1)

- Die Enge resumes between waves and after two reinforcements fall

**`epilogue-resume.spec.ts`** (3)

- Weiter restores the museum epilogue and its celebration
- Weiter restores the burn epilogue and its celebration
- Weiter restores the keep epilogue and its celebration

**`flaschen.spec.ts`** (2)

- Fläschchen › all 24 bottles stand in their eras, on a surface, in view
- Fläschchen › pickup updates the toast, Sammlungen and the saved count

**`forage.spec.ts`** (1)

- forage: the staff cuts a fern, a chestnut drops, is picked up and thrown (TASK-090)

**`framerate.spec.ts`** (6)

- render pacing › pause menu: at most 15 fps, and with ?idle its frame is held
- render pacing › title: at most 30 fps
- render pacing › bullet time with ?idle: frames only on request; step, pilot and screenshotReady still draw
- render pacing › a stepping loop draws once; animation frames paint the rest (TASK-075)
- render pacing › without ?idle (e2e default) bullet time keeps paced rendering
- render pacing › settings: Bildrate 30 / 60 / unbegrenzt (default 60) and Energiesparen persist and act

**`fun-combat.spec.ts`** (3)

- combat fun pass › the four bosses reveal themselves; one comes apart
- combat fun pass › a pack with its elite and escort; the Nebelweber; telegraphs on sand and in the night
- combat fun pass › the Gnadenstoß: a reeling elite falls to one Wuchthieb

**`fx.spec.ts`** (7)

- fx › era shift: today → 1789, the palace rises out of the LiDAR ground
- fx › era shift: 1789 → 1796 seen from the air, instant and reduced-motion variants
- fx › Q shifts only when the story allows it
- fx › scan pulse runs over the relief
- fx › fire: the palace burns, rooms follow the schedule, smoke catches the player
- fx › Steinfraß: the ruin dissolves, the grey closes in, oblivion catches the player
- fx › era ambience: snow, fireflies, mist

**`hunt-ext.spec.ts`** (6)

- hunt extensions › snow tracks: your prints, the pack crossing them, reading them
- hunt extensions › drive mode: the pack herds from behind and the flanks; turning back brings you home
- hunt extensions › finale at the kennel: the circle, lying down with the light, the calm
- hunt extensions › persistence: an active pack config comes back after a load
- menagerie › cassowary: it charges, you go down, you get up
- menagerie › 1793-07: dromedaries on the dam, the jaguar beyond the lantern light

**`hunt.spec.ts`** (3)

- hunt › eyes in the fog, lantern, the Pikeur and his horn
- hunt › chase and caught sequence
- hunt › story activation, determinism and the lantern oil

**`integration.spec.ts`** (2)

- integration: the tour and K1 across story, fx, hunt and chronik
- integration: round 2 tour (interiors, npc, skills/tools, snow tracks)

**`interiors.spec.ts`** (6)

- interiors › Festsaal 1789: candle-lit, mirrors, parquet
- interiors › Bildergalerie 1789: the salon hang on green damask
- interiors › Festsaal 28 July 1793: burning, smoke under the ceiling
- interiors › Bildergalerie 1796: a ruin under the open sky
- interiors › doorway: walk in from outside, room:enter fires
- interiors › walls hold, doors open onto the Prunktreppe, the stair ramp leads down

**`jaguar-quest.spec.ts`** (2)

- accepting after three flares credits the saved calm exactly once
- loading a stranded save pays once even after the jaguar spawn was cleared

**`k3-stage.spec.ts`** (1)

- K3 on stage: Ehrenhof, torch, fire from outside, Zwinger

**`kastanien.spec.ts`** (1)

- kastanien: E, walking over and the touch button pick them up; the count is saved; the tour end clears the rest (TASK-002)

**`minimap.spec.ts`** (6)

- minimap hides in other views and remembers the German setting
- minimap measures local Canvas 2D draws, routes the Registratur lead and yields to staged HUD
- tall landscape touch layout › fits a wrapped toast below the minimap and clear of the unlocked skills
- small landscape phone › minimap fits beside the controls and dialogue inside the safe area
- small landscape phone › draws the prepared terrain layer on the first historical frame
- shortest landscape phone › a lit action hides the map and returns its space to dialogue and notices

**`notes.spec.ts`** (2)

- F8 notes and arrow-key turning › arrow keys turn the view (third and first person), PageUp / PageDown tilt, A / D still strafe
- F8 notes and arrow-key turning › F8 saves a note with screenshot and context; Esc cancels; the pause menu exports and deletes

**`npc.spec.ts`** (3)

- npc: Hanne at the building site (1789) – figure, conversation, clue; story conditions and actions
- npc: people are drawn solid (Marlene today, the Hofgärtner in 1789); a ghost only where it is asked for
- barks: one per 45 s, idle after 60 s, quiet at the Rondell; Codex from the Pinnwand returns to the hub

**`pacing.spec.ts`** (4)

- the tour gives the player movement during its opening card
- the test quest holds its payout during combat and shares the notice slot
- queued clue pages open one at a time above Pause
- Escape handles the top panel, then the visible toast, then pause

**`party.spec.ts`** (6)

- party (a): ?party=burn — ready, bodies, credits, spotlights, W hands the camera back, Enter skips, talk to the guide
- party (c): ?party=museum — the world is quiet: no tripod beam, no marker, no survey toast; all back after
- party (d): ?party=museum from the title (no ?debug, no ?notitle) goes straight to the party, no tour
- party (b): Escape dismisses the credits and the dogs lie at the player's feet
- landscape phone › animated credits fit above the letterbox and a touch drag takes back the camera
- landscape phone › OS reduced motion keeps the credits still, swipe scrolls, and tap dismisses

**`perf.spec.ts`** (5)

- performance › bench route: every scene within the draw-call and triangle budget
- performance › bytes and time before the first input
- performance › quality presets: Niedrig / Mittel / Hoch change pixel ratio, MSAA, trees
- settings and accessibility › settings page: sections, keyboard focus, volumes, key remapping
- settings and accessibility › high-contrast HUD with large subtitles, colour-blind relief

**`photo.spec.ts`** (10)

- photo mode › N at the car park, shoot the board: stars, then the album has one entry
- photo mode › 1789: „Kein Netz“, the picture comes out white, nothing in the album
- photo mode › N raises, reverses and pockets the phone, and the pose follows F5 (TASK-005, TASK-104)
- photo mode › reduced motion: N cuts straight to camera mode and a static pose (TASK-005)
- photo mode › gallery: every shot is kept on the device (IndexedDB); G opens it; full size, share / download, Album button, delete (TASK-006)
- photo mode › blocked while the camera is taken over: a toast, the phone stays down
- photo mode › the viewfinder hides an active measuring tool and a visible quest giver glyph
- photo mode › the first map tutorial survives a shift while the photo phone hides it
- photo mode on a phone (iPhone 13 landscape) › the top-row camera button opens it, the attack button is the shutter
- photo mode on a phone (iPhone 13 landscape) › the phone bar’s „Galerie“ opens the gallery by touch; a photo opens full-size and is deleted by taps (TASK-006)

**`pikeur-credit.spec.ts`** (1)

- chapter 2 restores a missed chase echo, credits the early Pikeur kill and repairs a stalled save

**`pilot.spec.ts`** (2)

- pilot selects the chapter-two inline choice and applies the selected branch
- pilot: act, observe, frames, look, telegraph, dialogue

**`pol-flow.spec.ts`** (4)

- HUD: the top-left column, skill cards, dialogue and subtitles do not overlap (3 sizes)
- chapter 1: the guard calls out a runner; caught in Teil B → awake at the Tschifflik terrace
- the printout card sketches the palace site
- endings: epilogue fits 1280×720, "Ende noch einmal wählen", ending C: the hounds follow

**`polish-art.spec.ts`** (4)

- people: period costumes by day and by night
- forest: species, LOD and seasons
- palace fire: the Festsaal threatening on arrival, then burning
- hounds: readable in fog at 30–60 m

**`progression.spec.ts`** (3)

- XP bar, level-up stamp card (steps aside for a title card), rpg.level flag
- a glowing pickup at dusk: walk over it → feed → H uses it; E picks up; enemy loot drops
- I and Pause open Ausrüstung & Talente, and learning a talent changes the stats

**`quelle.spec.ts`** (2)

- Karlsbergquelle: E at the trough, the still moment, the one shift to 1789, Q home
- the title backdrop of a save that rests at home shows the spring (TASK-087)

**`quests.spec.ts`** (5)

- quests: Hanne gives a task, the tracker counts, the turn-in tells the history; the quest log keeps it
- quests: save and load keep the task and its count; reset withdraws the world
- Chapter 2 shortcut arrives in 1789 with Marlene’s staff, the Bussole page and chestnuts
- chapter 4 opener: the "there: Q" place has its marker in the present
- chapter 5 opener: the "there: Q" place has its marker in the present

**`readability.spec.ts`** (5)

- round 6 readability › enemies at range and up close; numbers beside the target; no camera inside a big body
- round 6 readability › HUD zones: tracker, vitals, abilities, feed and boss bar never overlap (three sizes)
- round 6 readability › no edge markers during a boss reveal; the tracker steps back
- round 6 readability › K2 sight cones read under the frost fog at 25 and 40 m
- round 6 readability › the carts echo turns the view to the carts

**`scenery.spec.ts`** (4)

- scenery › 1796: the quarry at the Baumagazin, its wall holds, the Hohenburg in the west
- scenery › 1789: building site, kennels, the passage out of the Tempelzimmer, the Ehrenhof gate, fireworks
- scenery › February 1793: the park fence, Mannlich’s windows, no snow in the gallery
- scenery › dawn: Morgengrauen at the Quelle

**`setpieces.spec.ts`** (7)

- set pieces › K1: the par force hunt down the cascade, the stand at the narrows
- set pieces › K1: the fireworks echo fills the sky over the Rondell
- set pieces › K3: the Festsaal — four things in the burning hall, E on one
- set pieces › K4: the Steinfraß eats in from the edge
- set pieces › ending staged in the engine: museum
- set pieces › ending staged in the engine: burn
- set pieces › ending staged in the engine: keep

**`skills.spec.ts`** (7)

- skills and survey tools › gating, unlock card with Laub, maps 1840 and 1935
- skills and survey tools › an unlock card steps aside while a story title card shows (no overlap)
- skills and survey tools › measuring the gallery (Kartograf 3) gives the model length
- skills and survey tools › Baumeister: plan sheet and confidence view
- skills and survey tools › Röntgenblick: ground points under the canopy, trees fade
- skills and survey tools › Spurenleser: horn meaning and pack routes
- skills and survey tools › settings: Rauhnacht, captions, indicators, graphics; key help

**`smoke.spec.ts`** (11)

- the tour starts with audio and Continue restores the read-only autosave
- the title protects an unreadable autosave when New Game is cancelled
- the title asks before replacing an autosave that appears during name entry
- saved-game actions keep their positions when ready (ordinary save)
- saved-game actions keep their positions when ready (ending slot)
- title screen clears busy state if terrain loading fails
- title screen startup reports a renderer error before the title mounts
- desktop › title screen takes over the first-paint Bussole in place
- phone › title screen takes over the first-paint Bussole in place
- world › renders every era and scan mode without errors
- world › player walks, crouches, uses spirit view only today, and state saves

**`stage-k2k4.spec.ts`** (10)

- staged set pieces (K2 / K4 / endings) › K4: the rewind — carts roll backwards uphill, the stones fly back into the wall
- staged set pieces (K2 / K4 / endings) › K4: November 1840 — Laub at the theodolite, twelve pairs of eyes, he runs
- staged set pieces (K2 / K4 / endings) › K4: after W8 — the hounds lie round Jost, he kneels by one; prints in the hoarfrost
- staged set pieces (K2 / K4 / endings) › K2: the Kabinett door — the eye at the crack, the room behind it, the other crack; the frost on the compass
- staged set pieces (K2 / K4 / endings) › K2: the sneak — sight cones of the hounds, then "Sicher. Aufstehen."; the candle; the thaw
- staged set pieces (K2 / K4 / endings) › K2: the departure — wagons and torches roll out north and go small in the fog
- staged set pieces (K2 / K4 / endings) › K2: Landremont — the riders gallop past you up to the palace (no caption)
- staged set pieces (K2 / K4 / endings) › Endings: the burn shows its memories through the burning pages; the museum needle; the keep prints
- staged set pieces (K2 / K4 / endings) › Endings: the museum needle settles north; the keep ending leaves prints before the step
- staged set pieces (K2 / K4 / endings) › Bussole cues (lid, needle, ticking) and the Registratur papers; the passing frost

**`story.spec.ts`** (8)

- story: new game flow (warning → name → tour map) starts the tour
- story: save from Pause, cancel overwrite, then continue
- story: saves the final era during storage backoff when players hide the tab
- story: saves the final era during storage backoff when players return to the title
- story: home at the Quelle by day and night, dialogue portraits
- story: Pause chapters, objective and Bussole
- story: caught by the pack → home at the Quelle
- story: ending, epilogue and credits

**`touch.spec.ts`** (13)

- HUD stays in the safe area with the full touch arc and a viewfinder result
- touch on iphone-13 › walk, look, hit and navigate Pause
- touch on pixel-7 › walk, look, hit and navigate Pause
- touch on ipad-pro-11 › walk, look, hit and navigate Pause
- survey tools on a landscape phone › the Rondell highlights the lantern while standing in the light
- survey tools on a landscape phone › opens one survey menu and uses relief, measurement and spirit view by touch
- survey tools on a landscape phone › replaying an ending from Pause refreshes the controls after landing
- notices on a small landscape phone › outside taps dismiss, while drags, action buttons and modal scrolling still work
- touch at the Karlsbergquelle › uses Pause for chapters and Aktion for the water
- touch at the Chapter 4 kennel › a stranded save finishes with Hinlegen then Laterne
- touch at the Chapter 4 kennel › one Hinlegen tap settles the gathered pack
- touch: title and settings by tap › new game by taps; Touch-Steuerung Aus hides the controls
- touch: title and settings by tap › portrait keeps title menus usable and shows the rotate overlay during play

**`tour-slice.spec.ts`** (3)

- the guide takes E at the car park only: no empty talk at the Felsenpfad, the Weiher and the Quelle (TASK-076)
- tour: car park → Felsenpfad → wind and dogs → the deer photo → Weiher → Quelle → 1789 → chapter 1
- landscape phone › the parking-lot objective fits with the touch HUD active

**`travel-paths.spec.ts`** (1)

- travel: the Wegweiser on the Waldweg › at the Weiher the motes show and follow the north-shore path, not the crow line

**`travel-session.spec.ts`** (1)

- going to the title during fast travel keeps the departure autosave

**`turn-light.spec.ts`** (2)

- turning: light › the haze under the trees stays as it is while the view turns (forest edge, Niedrig)
- turning: light › a rebuild of the tree lists leaves the sun shadows in view as they were (plateau, Mittel)

**`twins-echo.spec.ts`** (2)

- Chronik echoes: the twin hook keeps the smoke silhouette › k1: Mannlich in the Pfeilersaal is still the smoke figure
- Chronik echoes: the twin hook keeps the smoke silhouette › k2: the seated Duke at the Kabinett desk is still the smoke figure

**`voice.spec.ts`** (1)

- voice: a recorded line plays through its chain, its subtitle shows and types to the clip

**`walk.spec.ts`** (5)

- walk (a): demo — the guide and the group walk to abzweig with the player following
- walk (b): the player stays put → group:waiting (and a bark), comes close → group:resumed
- walk (c): a teleport > 60 m ahead snaps the guide to the stop ahead (skipped); warp goes on
- walk (e): the group held on the dam leaves a lane, the player walks through to the waiting guide (TASK-082)
- walk (d): perf — 16 bodies vs. none at the high, medium and low tiers; screenshots

**`world.spec.ts`** (4)

- world › survey points: walk up to one, open the map, travel there, blocked in a fight
- world › route POIs: a guarded cache opens, a Fundstück is found, and a Wegstein heals and refills oil
- world › wayfinding: the park gate stands open, the Wegweiser goes round the palace
- world › set pieces: Apfelallee, menagerie, Festsaal, the Zwinger today, rolling carts, the Westblick

## Hosted measurements

Times use actual job durations and exclude waits for a runner.

| Run | Coverage | Wall time | Runner-minutes |
| --- | --- | ---: | ---: |
| [46411918908](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46411918908) | Before, full at `e8c26a4c` | 60m 50s | 354.2 |
| [46422156978](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46422156978) | Quick, Tour and three endings | 2m 37s | 3.9 |
| Same selection | Early check alone from plan start | 1m 45s | 1.8 |
| [46420249623](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46420249623) | Uninterrupted run from the initial split | 43m 53s in Playwright job | 43.9 |

The six-spec [stress run](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46423236153)
passed all 39 cases. Test time was 47.7 runner-minutes, down from 81.0 for those specs in the
baseline. The longest shard took 12m 42s before recalibration. Its full Tour case took 6.7 minutes.

The first full [pull-request run](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46445096531)
reported the quick result after 1m 30s. Its longest shard took 30m 02s. In the shards that
reached Playwright, 228 cases passed on the first attempt, a court caption check passed on its
retry, and five cases were skipped by the existing platform rules. A stale apt index blocked
FFmpeg installation and prevented 22 cases in one shard from running. The next plan uses the
229 observed case durations and refreshed totals for 43 complete specs. The encoder step now
refreshes the apt index and retries if the initial install fails.

The split walkthroughs measured 3.0 minutes for K1, 3.2 for K2 and 1.4 for K3. The Keep leg
from the earned choice save took 0.8 minutes. K4 took 5.3 minutes with the finale animation
clock and the explicit dismissal of queued field-book pages. The K4 job passed on its first
attempt. See the [chapter pass](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46432330994)
and [K4 retest](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46439737434).

On the early check, checkout took 5s, artifact download 1s, pnpm and Node setup 4s,
install 1s, and the warm browser cache plus install 3s. Vite preview became available 0.37s
after launch. The planning job took 26s including one shared Vite build and artifact upload.
The earlier baseline's campaign runner spent 11s on checkout, 4s downloading the artifact,
13s setting up pnpm and Node, 1s installing dependencies and 26s on Chromium plus system
dependencies. Its shared build took 4s within the 38-second plan job.

| Gate | Local before | Local branch probe | Hosted before | Hosted branch probe |
| --- | ---: | ---: | ---: | ---: |
| Typecheck | 1.66s | 0.82s | 3s | 2s |
| Unit tests | 96.18s | 51.27s | 243s | 135s |
| Content validation | under 1s | 0.35s | 1s | 1s |
| Build | 1.64s | 1.30s | 4s | 3s |

Hosted Gates probes [before](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46416580304)
and [after splitting the collision-route unit tests](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46423449047).
The route checks use the same physics and colliders and can run on separate Vitest workers.
Moving the independent indoor checks into their own file reduced a later local unit run to 29.74s.

### Push runs on main over budget (2026-11-30)

Three push runs on `main` ended red with no failed test: shards reached the 36-minute Playwright
budget and the remaining tests did not run
([46500009387](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46500009387):
shards 2, 5, 8, 17 tests not run;
[46501237645](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46501237645): shard 8;
[46511777612](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46511777612)
at `2ff3a7fc`: shards 2, 5, 8, 13 tests not run). Causes, measured from their `e2e-timings-*` reports:

- Pushes were capped at 10 runners (nine regular shards). The suite now measures about 300
  runner-minutes (slowest attempt per case across the three runs: 309), so a nine-shard plan
  carries about 34 minutes per shard.
- The planner believed 27 minutes per shard because the weights were stale: the same-run campaign
  chain (`campaign-handoffs`) was estimated at 16 minutes and took 24.7 to 26.1; the new
  `touch-layout` viewport loop had no measurement (1.5-minute default) and took 9.8 to 11.8; the
  iPad touch case was weighted 2.4 and took 5.7 to 8.6. Measured case weights rose from 201.5 to
  309.0 runner-minutes in total.

Fix: every full suite plans on up to 14 runners, the weights are the slowest sample per case
(`scripts/ci/e2e-calibrate.ts`), the planner warns above 27 planned minutes, and tests a shard
never reached are listed as a planning failure. Planned now: 12 regular shards of 25.6 minutes
and the chain's shard at 26.1 (estimates, slowest samples).

### Campaign HUD checks

A HUD check uses the realistic loadout for its beat. Call
`applyCampaignHud(page, 'chapter/beat')` after staging the scene and its main quest.
The checked-in loadouts record the marker follower's level, XP, unlocked skills, pack,
Bussole and lantern state. The fixture seeds up to two side quests that are active, ready or
offered in that chapter on the marker route, all as active tracked quests, to exercise the
crowded tracker. Level and skill changes are applied quietly, so the level and unlock cards
that a real player sees at a level-up are not on screen; stage those cards explicitly (the
production phone sweep in `touch-layout` does). The scene keeps its era, input mode and main lead. Apply the loadout once per test.
The helper writes XP and skills directly and uses the existing quiet hooks to refresh
the visible level and pack. Already accepted side quests seed the tracker without
replaying acceptance announcements. The helper needs one fixed step and no campaign traversal.
Isolated CSS stress fixtures should say why they use a fixed HUD.

`tests/story-runtime.test.ts` compares the checked-in loadouts with the marked campaign.
After intentional campaign changes, regenerate them with:

```sh
UPDATE_CAMPAIGN_HUD=1 pnpm exec vitest run tests/story-runtime.test.ts -t 'campaign lead to the keep credits with Continues \(touch false\)'
```

Draw each checked view, then call `expectHudLayout(page, state)`. It checks visible HUD
controls and text for intersections, viewport and ancestor clipping, and fade masks. Its
selector list and intentional stacking exceptions live in `e2e/helpers/hud-layout.ts`.
Dialogue scrolls within its reading panel (its footer scrolls with it) and active modals own the screen.
Text inside a pill, chip, notice, card or caption line must also stay inside that box.
Failures report the elements and their boxes. Attach screenshots to existing cases and
adjust the case weights when a view adds meaningful hosted time. The short HUD gives
the current instruction and fixed controls first claim on space, then captions,
then whole notices and receipts. Secondary navigation, item labels and decoration
yield first. This includes the Bussole when the prompt or captions need its corner.
Runtime placement code that keeps world labels clear of HUD panels (`src/ui/waymark.ts`,
`src/systems/npc/glyphs.ts`, `src/systems/hunt/overlay.ts`) caches the panel boxes and
re-measures them at most four times a second or on resize, never every frame.

The shortest phone cases check 568 × 320 and 667 × 375 (with safe areas on the latter).
They stage the tour banner, kennel growl and chestnuts, a Codex notice, the Pikeur payout,
departure caption and the subsequent return prompt. The Festsaal case stages a whole
receipt beside the Prunktreppe smoke gauge at 640 × 360 on keyboard.

The long-echo coverage in `tests/chronik-session.test.ts` checks that credited memories
finish their captions without reopening their prompt. The receipt coverage in
`tests/cards.test.ts` checks waiting, continuous display and the full timer.

### Frames on request (TASK-094, package Q2/Q3)

Most hosted cases assert game state or DOM layout, but every fixed step and every browser
animation frame used to paint a SwiftShader frame, and each Playwright command queued behind
those frames. Cases that load `e2e/helpers/logic-page.ts` (`logicPage(page)` or
`logicTest`) set a flag before navigation. Under WebDriver only, the game then prepares every
frame (fixed updates, UI, camera, transforms) and paints only when the test asks for it:
`kq.screenshotReady(n)`, `kq.step(n, { draw: true })`, an explicit capture. Players never get
the flag, and nothing in the game or the save format changes.

Measured on hosted runners (same cases, minutes):

| Case | Before (slowest of runs on main) | After |
| --- | ---: | ---: |
| Same-run campaign chain | 24.7 to 26.1 | 2.6 |
| Quality presets (one real frame per preset) | 5.0 | 0.8 to 1.1 |
| Chapter 4 | 4.9 | 0.7 |
| Ten state and layout specs (hunt, hunt-ext, combat, combat-variety, fun-combat, chronik, twins-echo, scenery, npc, readability) | 26.4 | 9.6 |
| Four set-piece specs (setpieces, k3-stage, cinematic, stage-k2k4) | 15.0 | 4.3 |
| Whole regular suite, test minutes | 309 | 107 |

Where the coverage went:

- Every assertion still runs in the merge suite. Rendering at each graphics preset still
  draws one real frame per preset (`perf.spec.ts`), and every view that a case used to
  photograph still draws one frame before the case goes on, so draw errors still fail it.
  Cases that never photographed on hosted runs but used to draw on every `?manual` step
  (combat, combat-variety, fun-combat, stage-k2k4, chapter 4) draw one real frame at each
  view they would photograph locally (`drawOnce` in `e2e/helpers/logic-page.ts`). A throw
  injected into the real-draw path fails such a case under `CI=1` within seconds: in this
  mode `kq.screenshotReady` rejects on an uncaught error while it waits for its frames (before
  that fix the case hung until its 30-minute timeout).
- Only real frames run `scene.onBeforeRender` / `onAfterRender` work: the NaN watchdog and
  the shift shader warm-up. Converted cases check those at drawn views only.
- The campaign chain no longer paints its 38 minutes of game time. The painted title-to-credits
  run stays in the post-merge lane: `campaign.yml` runs after every push to `main` and opens
  the issue "The uninterrupted campaign is red on main" when it fails, and closes it at the
  next green run on `main`.
- Review PNGs (not compared by any assertion) are written only with `KQ_E2E_SCREENSHOTS=1`
  on hosted runs, and always locally.
- Specs that measure real frames keep painting: frame pacing (`framerate`, except its
  settings case, which checks settings and the pacing policy), photo grading (it reads
  pixels), the pixel and photo-star cases in `animals`, `turn-light`, `party` (draw-call
  counts), the dither and tier samples in `walk`, `notes` (screenshot in the note), `minimap`, and the first `touch-layout`
  cases (its production phone case uses frames on request, see below).

When a spec may use frames on request: it asserts game state, events or DOM layout, and every
view it would photograph locally still draws at least one real frame on hosted runs
(`screenshotReady(1)` or `drawOnce`). It must not when it reads pixels or screenshots, counts
draw calls or triangles, measures frame times or pacing, or waits for something that advances
only on drawn frames (`onBeforeRender` / `onAfterRender`, `kq.perf()`). A wait added only to get
past a state that clears on drawn frames is a finding, not a fix. Locally `logicPage` does
nothing, because review screenshots are on; run with `CI=1` to get the hosted behaviour.

`touch-layout`'s production phone case (6 to 12 minutes, the heaviest regular case) first failed
with frames on request: it never showed the level card, because the card director's clocks ran
on rendered frames. Since the card slot, notices and title cards count game time (fixed
updates, `src/ui/gameClock.ts`), the case runs with frames on request. It draws one real frame
(`drawOnce`) at every size of every view it measures, in `fits()` and `apart()`, and its boss
views also draw through `kq.step(n, { draw: true })`.
Since round twelve it also measures the phone's boss band at 640×360, 667×375, 844×390 and
932×430: the boss bar, the slot under it (once with a telegraph caption, once with the notice:
they share the slot) and the short Aktion pill („Halten – Lauschen“) do not overlap, the slot
starts below the bar, the pill below the slot, and below 700 px width the map is hidden while the
bar is up. Two more passes over the sizes, each with `drawOnce`.

Full runs, times without waiting for a runner (plan job + longest shard + result job):

| | Before: [46519216295](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46519216295) | After: [46529359667](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46529359667) |
| --- | ---: | ---: |
| Full suite | 28m 19s | 12m 27s (22m 18s on the clock: the shards waited for runners used by other runs) |
| Longest shard | 27m 35s | 11m 50s (`touch-layout` production case: 9.8 min alone) |
| Runner-minutes (plan, quick, shards) | 267 | 115 |
| Quick check | 1m 41s | 1m 28s |
| Shard start to Playwright (checkout, artifact, pnpm, browser cache) | 14 to 37 s, mean 20 s | 13 to 37 s, mean 18 s |

The planner now puts the heaviest case alone on a shard and fills the other shards to its length
(12 regular shards at 9.8 estimated minutes). Every full suite can use 14 runners and selected
runs 10. Most pull requests change shared code and run the full suite, so the full suite is also
the typical pull-request time.

### Round 15 shard plan

The [TASK-094 baseline](../.mc/tasks/done/TASK-094-fast-merge-signal.md#round-15-baseline-2026-12-01)
separates runner queue, setup and test durations. The refreshed weights use the slowest
successful observation per case from three full runs. At 14 jobs those weights planned up to
9.4 minutes of tests per shard before setup. A full plan can now use 19 of 20 slots and aims
for seven minutes of tests per shard to leave room for setup and worker overhead. The
10-job cap on a selected run still lets two PR selections share the pool. Other workflows
can occupy free slots, so the 11-minute wall target also depends on runner availability.

The two deer-shot approaches are independent Playwright cases. The animals and group-walk
cases that assert movement and events use frames on request and still capture their review
views. Photo HUD and state checks draw at their checked views. The deer pixel shares and
photo stars, and the walk dither/pacing and draw-count probes, still use the real renderer.
The high-tier art wiring check renders the loaded stump once on hosted runs. The gallery
continues making and testing the two actual photos, with its review PNGs captured on request.
The campaign handoff chain keeps its reloads and remains a single case.

### PR selection audit

Quick passed on all five sampled PR heads. #195 requested all 67 specs through the
`full-e2e` label. #196, #198 and #199 changed boot or other shared runtime code, so their
full suites were appropriate. #197's ten jobs covered 48 of 67 specs, including all its
changed specs. The post-merge full runs passed. #197 omitted `touch-layout` even though its
production-phone case spawns a boss through the changed combat system. Combat and shared
HUD changes now include that case. An isolated change to the phone boss band selects
its three covering specs plus quick and smoke. Story and quest validators run in Gates,
so changes limited to those modules only need the quick browser check.

### Painted campaign setup and waits

The campaign workflow skips Chromium installation on an exact browser-cache hit. Its
K4 dialogue waits check and advance in the same browser call. It still waits for the live
hunt's fade event and advances the same three seconds after the fade for the Jost handoff.
Once the fade arrives it skips the unused end of the 24-second wait budget. Title, chapter
beats, ending and credits run in one painted session; the reload is tested in the handoff suite.
Chapter 4 now logs station timings in the standalone workflow as well as the handoff run.

The first [rebalance run](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46710069203)
passed 265 tests in 10:20 with 18 jobs. Its longest job took 9:32, including 14 seconds of
setup. The next plan assigns fresh weights to both deer-shot cases and uses up to 19 slots.
Hosted Festsaal, Chronik and NPC checks cut repeat warm-up draws while retaining each real
checked frame and the fire's two measured mesh draws. The painted campaign keeps its
configured viewport for the whole run. The Chapter 2 and autosave tests retain their
desktop views during the chapter and at the handoff, even without review PNGs.

The [painted branch run](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46713081124)
passed in a 13:45 job with 13:23 in Playwright. The
[base commit's main run](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46702582736)
took 29:48 in the job and 29:29 in Playwright. Both played 36 minutes of game time.
K3 and K4 through credits took 6:26 combined on the branch versus 20:10 at the base.
Recent main samples range from 13:32 to 29:48 in the job. The observed 16:03 saving includes
runner variation as well as avoiding the unnecessary 720p viewport and wait work.

The [final full branch run](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46715832783)
passed 265 cases with five existing platform skips. Wall time was 8:40 and the longest
job was 7:36. Browser jobs waited 3–9 seconds for runners and took 14–38 seconds to set up.
The full-run summary reports wall time and longest job, with a warning for regular jobs
over nine minutes.

The review kept the mid-K1 reload and its autosave assertions in the regular handoff suite.
The painted campaign now follows the authored Tour from the title, checks all 18 completed
Tour beats, and stays in the same page through credits. It uses the Tour's timed deer-photo
alternative. The successful photo remains covered by the Tour slice. Chapter helpers still
use debug controls for movement, combat and advancing the test clock.

In the PR selection replay, the combat changes in #197 also require the boss Continue and
staff-foraging specs. That full matrix could occupy 19 runners at once, so another run's plan,
Gates or Quick job could wait for capacity. The planner gives Quick its own job in every PR matrix.

## Browser setup and runner queues after #200

The voice spec synthesizes an Opus/WebM and AAC/M4A tone. Only its shard needs an FFmpeg
encoder at the paths the spec checks. Playwright's own FFmpeg handles video capture and
does not supply this encoding interface. The shard reuses an existing system FFmpeg or
downloads the [pinned FFmpeg 6.1.1 build](https://github.com/eugeneware/ffmpeg-static/releases/tag/b6.1.1).
Gates reuses an existing `cwebp` or extracts that binary from
[Google's WebP 1.6.0 distribution](https://developers.google.com/speed/webp/docs/precompiled).
The GLTF packer regression exercises actual image resizing. Each download verifies SHA-256
before installation and has bounded retries and a two-minute step timeout. The encoder
is used by one job per workflow, so there is no per-matrix artifact to distribute.

Quick, regular shards and the campaign use the existing Playwright Chromium cache. A cold
cache downloads the Playwright-pinned full Chromium with `--no-shell`. Ubuntu supplies
the runtime libraries. Planning, the build and deployment jobs need neither a browser nor
these encoders. No workflow invokes apt.

### Hosted setup measurements

Setup runs from job start through the start of Playwright (or Vitest for Gates). Queue
time runs from job creation through runner start. Both use the job and step timestamps
from `gh api 'repos/{owner}/{repo}/actions/runs/<id>/jobs?per_page=100' --paginate`.
The [previous Gates run](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46987986218)
took 20s to reach Vitest, including 5s for WebP.
The [new Gates run](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46998189837)
took 17s, including 1s for WebP.
The [voice probe](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46998184543)
took 15s to reach Playwright, including 1s for FFmpeg, and passed its single case.

Every browser job in the table restored Chromium from cache. Browser job setup in seconds. Job numbers identify matrix rows within each run. The
planner can assign different cases to the same job number.

| Browser job | 46987099695 | 46987986363 | 46990247559 | 46998552200 | 46998556437 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Quick browser checks | 20 | 18 | 17 | 14 | 19 |
| Playwright shard 2 | 15 | 21 | 15 | 14 | 25 |
| Playwright shard 3 | 27 | 17 | 20 | 18 | 16 |
| Playwright shard 4 | 15 | 21 | 22 | 14 | 23 |
| Playwright shard 5 | 19 | 17 | 18 | 16 | 13 |
| Playwright shard 6 | 18 | 15 | 14 | 25 | 21 |
| Playwright shard 7 | 27 | 52 | 834 | 22 | 77 |
| Playwright shard 8 | 18 | 22 | 13 | 13 | 20 |
| Playwright shard 9 | 16 | 24 | 34 | 34 | 19 |
| Playwright shard 10 | 19 | 18 | 21 | 20 | 17 |
| Playwright shard 11 | 20 | 20 | 22 | 16 | 19 |
| Playwright shard 12 | 17 | 23 | 14 | 13 | 14 |
| Playwright shard 13 | 20 | 14 | 21 | 16 | 14 |
| Playwright shard 14 | 15 | 23 | 14 | 16 | 16 |
| Playwright shard 15 | 23 | 15 | 14 | 25 | 37 |
| Playwright shard 16 | 15 | 25 | 37 | 17 | 19 |
| Playwright shard 17 | 20 | 18 | 16 | 13 | 17 |
| Playwright shard 18 | 16 | 15 | 19 | 17 | 19 |
| Playwright shard 19 | 33 | 18 | 37 | – | – |

### Uninterrupted campaign

| Sample | Runner queue | Setup | Playwright step | Tour | K1 | K2 | K3 | K4 and credits |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [13m 45s job before review](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46713081124) | 2s | 17s | 13:23 | 0:44 | 3:37 | 2:27 | 2:10 | 4:16 |
| [Combined branch](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46990253624) | 2s | 17s | 19:51 | 3:10 | 4:30 | 3:37 | 2:45 | 5:40 |
| [Landed main](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46993954402) | 3m 13s | 19s | 19:47 | 3:06 | 4:15 | 3:27 | 2:57 | 5:50 |
| [This branch](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46998329893) | 3s | 17s | 15:06 | 2:20 | 3:30 | 2:41 | 2:17 | 4:08 |

Chapter times are differences between the lap timestamps printed by Playwright. Later
chapter columns include the preceding handoff. The three successful workflows published
Playwright's console output. Their artifact lists contain handoff saves for the manual
runs and no standalone Playwright report.

The review commit `46761022` replaced the Tour shortcut with the authored route and removed
the mid-K1 reload from the continuous run. The review version reached K1 at 595s of game time,
versus 50s before review. That accounts for about 2m 22s of the 6m 24s increase in the
Playwright step on main. The intermediate [failed campaign report](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46721695531)
already recorded a 3m 01s Tour and reached the K2 opener at 921s of game time. It failed
before K2 gameplay because the quest was still hidden. The later opener fix (`f3520f4e`)
waits for the quest to activate.

After the Tour, both newer samples printed the same game-time counters at chapter boundaries
and finished at 45 minutes total, versus 36 before review. The review also kept the
campaign at 640×360 through K2, where the fast sample used 480×270 for most frames. That
is 78% more pixels for SwiftShader during those frames and is consistent with the extra
59–69s in K2 despite slightly less K2 game time. The K4 helper kept its early exit from the
hunt fade and the other readiness waits. K4 plus credits still took about 1m 34s longer
on main. The branch replay kept those same helpers, logged identical game-time chapter
boundaries, and took 4m 41s less in Playwright. Its K4 took 4m 08s, close to the early
4m 16s sample. This is evidence that painted simulation throughput can account for a
large part of the gap. The historical samples cannot isolate the cost of each runner
and scenario difference.
Main's additional 3m 13s runner queue accounts for most of its 23m 30s workflow wall time
above the 19m 47s Playwright step.

The campaign still checks the full Tour, all chapters and earned credits in one navigation.
The workflow drops the unused HTML report build and publishes the JSON report on success.
Failure uploads retain screenshots and JSON. The branch passed in 15m 32s wall time
and published both the Playwright report and the handoff saves.

### Runner capacity

The pre-change regular matrix used 18 shards plus Quick. The three baseline full runs had
median browser job queues of 3s, 62s and 4s respectively. On the second run, which started
about five minutes after the first, 11 of 19 browser jobs waited over 10s and the longest
wait was 2m 55s. On the combined branch, the longest queue was 98s, on a different shard
from the 13m 39s FFmpeg install. The main campaign waited 3m 13s before its runner started.

To compare caps, replay the planner on the same Playwright discovery list, varying
`KQ_E2E_MAX_SHARDS` from 9 to 19. Sum actual case durations from each of the three baseline
runs' `e2e-timings-*` reports for the new assignments. The replay uses 30s of plan time,
27s of overhead per shard, 15s for the result job, and a 20-slot first-available-runner
model with one campaign job and two four-minute Gates jobs. The result job queues
after its matrix completes. The replay pairs each of the three duration samples with
each sample for the other run. The table shows simulated medians
of the slower workflow's wall time at each stagger.

| Total matrix jobs, including Quick | Single run | Two simultaneous | Starts 2m apart | Starts 5m apart | Median across 15s increments from 0 to 5m |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 13:51 | 15:11 | 14:47 | 14:45 | 14:45 |
| 16 | 9:25 | 16:09 | 14:09 | 11:10 | 13:35 |
| 17 | 10:03 | 14:58 | 12:58 | 10:32 | 12:47 |
| **18** | **8:56** | **14:41** | **12:41** | **9:53** | **12:09** |
| 19 | 9:19 | 16:33 | 14:33 | 11:33 | 13:48 |

The 18-job cap gave the lowest overlap median among the evaluated caps and leaves two slots
for Gates and the campaign during one full run. In this model, capped execution of an
already partitioned 19-job matrix would leave a separate wave of shards, so the planner
balances the cases over the lower cap directly. With two full matrices active, runners
can still queue. The selected-run cap stays at ten.

The branch dispatched the two full matrices two seconds apart while the campaign and
Gates were active. The observed queues are heavier than the five-minute stagger in the
baseline pair. Wall times are workflow creation through completion.

| Run | Wall | Longest browser job | Browser queue range (median) | Voice install |
| --- | ---: | ---: | ---: | ---: |
| [46987099695](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46987099695) | 9:37 | 8:19 | 3–4s (3s) | 0:11 |
| [46987986363](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46987986363) | 11:37 | 8:38 | 2–175s (62s) | 0:30 |
| [46990247559](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46990247559) | 22:02 | 21:09 | 3–98s (4s) | 13:39 |
| [46998552200](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46998552200) | 12:32 | 9:12 | 3–13s (3s) | 0:01 |
| [46998556437](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46998556437) | 20:44 | 10:54 | 21–518s (373s) | 0:01 |

Both branch matrices passed with 270 cases apiece, including five existing skips. The
second matrix's accessibility focus check timed out once and passed on retry. It passed
on its first attempt in the other matrix on the same commit. In the first branch run the
result job queued for 2m 19s. Its measured plan, longest browser job and result job took
10m 05s in total, a single-run equivalent with free runners. The second result job queued
for 2m 15s. Its browser jobs waited up to 8m 38s, and the 10m 54s shard included the retry.
Repeating the cap replay with both new timing reports still favored 18 matrix jobs across
the tested staggers (12m 43s overlap median, versus 13m 15s at 19 and 14m 47s at 10).

### Round 13 unit Gates baseline

The five latest green PR Gates runs and the five latest green Pages runs on `main`
gave the baseline below. Gates has no push trigger. Pages ran the same four commands
on `main` across its check and build jobs. Workflow wall time includes queueing and,
for Pages, deployment. All times are seconds. The cache column is the number of pnpm
store restores (one per PR job and two per Pages run). Per-file durations came from
the Vitest lines in the hosted logs.

| Run | Ref | Wall | Install | Typecheck | Unit | Validate | Build | Files | Sum of file time | Sum / unit wall | Passes | Store hits |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [48053624993](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/48053624993) | PR | 317 | 1 | 3 | 258 | 0 | 4 | 300 | 689.2 | 2.67 | 4558 | 1 |
| [48048086745](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/48048086745) | PR | 432 | 1 | 5 | 405 | 2 | 5 | 300 | 1090.1 | 2.69 | 4554 | 1 |
| [48045047061](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/48045047061) | PR | 415 | 2 | 4 | 383 | 1 | 5 | 292 | 1022.4 | 2.67 | 4538 | 1 |
| [48044438844](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/48044438844) | main | 506 | 1 | 4 | 254 | 1 | 4 | 292 | 662.0 | 2.61 | 4472 | 2 |
| [48043899361](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/48043899361) | PR | 481 | 1 | 4 | 349 | 1 | 6 | 300 | 922.9 | 2.64 | 4554 | 1 |
| [48043299984](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/48043299984) | PR | 327 | 2 | 3 | 296 | 1 | 5 | 293 | 784.5 | 2.65 | 4507 | 1 |
| [48041940323](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/48041940323) | main | 396 | 1 | 4 | 294 | 1 | 6 | 292 | 774.2 | 2.63 | 4472 | 2 |
| [48009604043](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/48009604043) | main | 353 | 1 | 3 | 290 | 1 | 6 | 289 | 754.6 | 2.60 | 4422 | 2 |
| [48007066684](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/48007066684) | main | 971 | 1 | 4 | 295 | 1 | 4 | 289 | 794.0 | 2.69 | 4422 | 2 |
| [47977245263](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/47977245263) | main | 297 | 1 | 3 | 213 | 1 | 6 | 288 | 511.8 | 2.40 | 4362 | 2 |

Median file times across runs in which each file appeared follow. The top twenty account
for 94.5% of the 825.1 s sum of file medians. Sum divided by unit wall estimates effective
file concurrency, about 2.4–2.7 in this sample. File durations include contention while
other workers run, so the ratio is not a CPU utilization percentage.

| Unit test file | Median seconds | Share |
| --- | ---: | ---: |
| `tests/campaign-wayfinding-hunt.test.ts` | 278.60 | 33.8% |
| `tests/campaign-wayfinding-indoor.test.ts` | 85.12 | 10.3% |
| `tests/campaign-wayfinding.test.ts` | 71.72 | 8.7% |
| `tests/campaign-wayfinding-k3.test.ts` | 70.37 | 8.5% |
| `tests/campaign-wayfinding-k2.test.ts` | 64.41 | 7.8% |
| `tests/story-runtime.test.ts` | 54.82 | 6.6% |
| `tests/campaign-wayfinding-k1.test.ts` | 43.98 | 5.3% |
| `tests/campaign-wayfinding-k4.test.ts` | 25.37 | 3.1% |
| `tests/festsaal-room.test.ts` | 19.16 | 2.3% |
| `tests/combat-balance.test.ts` | 17.45 | 2.1% |
| `tests/combat-interior-fights.test.ts` | 12.43 | 1.5% |
| `tests/campaign-camera-interior.test.ts` | 9.71 | 1.2% |
| `tests/travel-cache-margin.test.ts` | 6.01 | 0.7% |
| `tests/voice-service.test.ts` | 4.97 | 0.6% |
| `tests/combat-steinfresser.test.ts` | 3.30 | 0.4% |
| `tests/npc-encounter.test.ts` | 3.19 | 0.4% |
| `tests/scenery.test.ts` | 2.64 | 0.3% |
| `tests/camera-palace.test.ts` | 2.54 | 0.3% |
| `tests/flaschen.test.ts` | 2.31 | 0.3% |
| `tests/interiors-runtime.test.ts` | 1.72 | 0.2% |

### Round 13 hosted unit layout

Four Vitest jobs use `--shard=i/4`. The CI sequencer assigns discovered files by descending
weight from `scripts/ci/unit-file-ms.json`, with a small fallback for new and fast files.
Each file runs on one shard. The unweighted four-way hash split from the latest PR file set
was estimated at 34 / 564 / 179 / 49 seconds of summed file time, before runner startup.
The largest file sets the floor for the longest shard. Keep the weights current by taking
medians from comparable green runs and keeping entries of at least one second.

Each shard publishes `unit-timings-<n>` with file and case times, case timeouts, worker count
and runner core count. The final Gates job checks all four reports and prints the total passes.
GitHub Actions also reports the wall time of each job and step, including setup and cache
restore. For a hosted single-job comparison on the same commit, dispatch Gates with
`gh workflow run gates.yml -f unit_baseline=true --ref <branch>`. Local `pnpm test`
still discovers and runs all files in one invocation.

#### Round 13 hunt split and timeout audit

The hunt cases are distributed across four files. The Karlslust file also covers the Bleiche
approach. The chases file covers the frost patrol, the scripted chases and the present-day
drive. The two July files divide both patrol routes by how the player responds to a warning.
Both keep the authored walk and parameter matrices. Runtime Vitest collection before and after
the split found 45 names each, with an empty sorted diff.

Use the `wallMs` field in each shard artifact for the Vitest wall. For the Gates result, measure
from the workflow attempt's start timestamp through completion of the final `Gates` job. This
includes runner startup, dependency setup and the final report. Use the job and step timestamps
to identify waits for runners and stalls during setup. A manual dispatch measures from dispatch,
and a rerun measures from its own attempt start.

| Before split | Vitest shard walls (s), 1 / 2 / 3 / 4 | Gates result (s) | Wait or setup on the critical path |
| --- | --- | ---: | --- |
| [48060664780, attempt 3](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/48060664780/attempts/3) | 236.0 / 78.5 / 69.6 / 83.7 | 282 | Shard 1 reached Vitest 32 s after the attempt started |
| [48082307185](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/48082307185) | 143.5 / 76.9 / 88.4 / 55.0 | 188 | Shard 1 reached Vitest after 27 s |
| [48084386990](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/48084386990) | 185.6 / 104.2 / 73.7 / 69.4 | 767 | Shard 2 reached Vitest after 647 s, including a stalled pnpm cache restore |
| [48102104629, train 31](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/48102104629) | 123.4 / 55.2 / 90.8 / 105.4 | 237 | Shard 1 reached Vitest after 28 s. The aggregate job started 69 s after that shard finished |

The [first hunt split run](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/48103082517)
passed the aggregate check for all 305 files. Its Vitest shard walls were
93.0 / 69.0 / 60.9 / 52.3 s. The indoor wayfinding file occupied 91.1 s on shard 1.
The July indoor scenario now runs in its own file, preserving all five indoor cases.
Gates took 326 s. Shard 1 started 83 s after dispatch and spent 133 s in setup before
Vitest ran.

The [July indoor split run](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/48104456025)
passed all 306 files and returned Gates in 142 s. Vitest shards took
52.3 / 74.8 / 69.9 / 99.3 s. The two July hunt files shared the final shard and were
its two longest files, at 96.0 and 95.8 s. The refreshed weights take the median of
the two green runs for each hunt file and use the first measured time for each new
indoor file. With those weights the two July hunt files start on different shards.

The calibrated commit passed Gates three times in a row under three minutes. Each run
checked 306 files (4,677 passed cases and five pre-existing skips). Two shard samples
were below the 60 s lower end of the target band. The longest sample was 95.8 s.

| Calibrated Gates attempt | Vitest shard walls (s), 1 / 2 / 3 / 4 | Gates result (s) | Shard startup / aggregate wait (s) |
| --- | --- | ---: | --- |
| [48105179242, attempt 1](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/48105179242/attempts/1) | 93.8 / 70.6 / 86.3 / 55.2 | 140 | 13 / 3 |
| [48105179242, attempt 2](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/48105179242/attempts/2) | 90.9 / 95.8 / 66.8 / 67.1 | 145 | 15 / 3 |
| [48105179242, attempt 3](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/48105179242/attempts/3) | 68.6 / 66.1 / 89.5 / 54.4 | 160 | 13 / 24 |

For timeout headroom, divide the effective test timeout by the case duration from the
artifact. The table follows the ten tightest cases in the first hunt split run.
Each retained its walk, camera positions or simulation samples. Further samples can
change the order, so compare the worst duration for each case across comparable runs.

| Case | Before timeout / wall (s) | Before | After timeout / slowest wall (s) | After |
| --- | ---: | ---: | ---: | ---: |
| checks room directions in k3 | 90 / 53.35 | 1.69× | 280 / 62.23 | 4.50× |
| recovers from every round-3 stall and follows the Nordflügel passage to Hanne | 15 / 6.05 | 2.48× | 45 / 8.14 | 5.53× |
| leads around B03 to the Waffensammlung from either end of its passage | 30 / 11.90 | 2.52× | 80 / 19.99 | 4.00× |
| keeps every Karlslust hound on its dry beat while nobody comes near (TASK-240 review) | 30 / 11.42 | 2.63× | 75 / 17.41 | 4.31× |
| F-35: in the Küchenhof by the Nordflügel stairs the lens never ends up inside the wing | 5 / 1.89 | 2.65× | 15 / 3.16 | 4.74× |
| walks from the Hofgärtner’s table to the inspection point around the west end | 5 / 1.87 | 2.67× | 20 / 2.30 | 8.70× |
| bounds ground-search work while the player stands in the burning Ehrenhof | 5 / 1.77 | 2.82× | 20 / 2.60 | 7.69× |
| Schuldbuch lets a novice win within three tries and rewards practiced play | 5 / 1.74 | 2.88× | 25 / 2.62 | 9.54× |
| Steinbrecher lets a novice win within three tries and rewards practiced play | 5 / 1.67 | 2.99× | 25 / 1.90 | 13.13× |
| checks each k1 quest marker leg from the preceding objective or giver | 180 / 57.92 | 3.11× | 300 / 59.28 | 5.06× |

Three route cases outside that list were already tight on the slowest of five green hosted runs
(the three calibrated attempts and PR head runs 48107253852 and 48114014551; the last ran on
slower runners, up to 1.4× the earlier durations). Their allowances aim for about 4× that slowest
duration, so a real slowdown still fails:

| Case | Before timeout | Slowest wall (s) | After timeout | After |
| --- | ---: | ---: | ---: | ---: |
| checks each k3 quest marker leg from the preceding objective or giver | 180 | 98.3 | 400 | 4.07× |
| checks each k2 quest marker leg from the preceding objective or giver | 180 | 65.2 | 300 | 4.60× |
| walks back from the dam to Landremont’s missed memory | 20 | 11.7 | 50 | 4.28× |

Local train 31 baseline on a machine reporting 18 logical CPUs and load below 8 was 73.96 s
for `pnpm test` (302 files and 4,682 cases, all passed). The local configuration keeps Vitest's
default fork pool and worker selection (17 available workers on that machine). For a future local comparison on a busy machine, try an
explicit lower `--maxWorkers` to test for contention. The round 13 package allows one full local
run, so it uses hosted runs for the after measurement.

The browser plan still builds Vite once and shares `e2e-dist` with Quick and all regular
shards. The Chromium cache key is scoped to the runner OS, architecture and Playwright
version, so unrelated lockfile changes can use it. A restored legacy key with the same
Playwright version also supplies Chromium. Task files and Markdown at the root or in `.github/`, `.claude/` and
`.agents/` report all three named checks without a build, Vitest or Chromium. Other docs (`docs/`,
the story bible, Markdown under `scripts/`) skip Chromium but run every Gates job, because unit
tests read them (`scripts/ci/docs-only.ts`). Forks and the `full-e2e` label still
get full browser coverage.
