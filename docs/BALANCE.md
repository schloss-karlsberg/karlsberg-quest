# Karlsberg Quest — combat balance by numbers

The round-four campaign checks walk into authored combat groups with their real spawn IDs,
positions, times of day, and pack rules. The bots start fighting at the first aggro event.
The frost-trail regression also runs combat during marker-following with the terrain and player
controller, including both generated cache groups. Their guards and the quest detour are out of
reach of the trail. The earlier counts below describe the balance runs made at those revisions.

Living document (started 2026-11-20, docs/NEXT-SESSION.md §3.2). It holds the **fight metrics**
the game records, the **headless human-like bot** that plays every enemy family and every boss
about 50 times through the game's own combat simulation, the latest results, and the balance
changes they suggested. The lead applied all five recommendations on 2026-11-20 (balance round,
§5); playtest round 10 changed combat rules the same day (§6). §3 shows the current results, §5 and §6 the before / after.

## 1. Tools

| What | Where | How |
| --- | --- | --- |
| Fight metrics in the game | `src/systems/combat/fightlog.ts`, fed by `combat/index.ts` every step with the real camera frustum | `kq.combat.report()` (the last 30 fights plus totals), `kq.combat.reset()` |
| Human-like bot | `tests/combat-human.ts` (uses `FightLog` too) | `pnpm sim:combat` (50 runs per row, ≈ 6 s), `--runs N`, `--only <text>`, `--write` replaces the block in §3 |
| Smoke test | `tests/combat-human.test.ts` (part of `pnpm test`, < 0.1 s) | — |
| Older bots (tank, masher, skilled; pass / fail gates) | `tests/combat-bots.ts`, `tests/combat-balance.test.ts` | `pnpm test` |

### 1.1 What a fight is

A fight starts when an enemy aggroes or the first blow lands, in either direction. It ends when
every enemy engaged in it is undone or gone (`won`), when the player goes down (`lost`), or after
8 s without a combat event (`timeout`, for example a leash reset).

### 1.2 What is measured per fight

`report().fights[i]` (`FightRecord`):

| Field | Meaning |
| --- | --- |
| `outcome`, `seconds`, `timeToKill` | won / lost / timeout / open; length; seconds to the last KO (wins only) |
| `kinds`, `boss` | enemies engaged by kind (`streuner*` = elite); the boss kind |
| `hpStart`, `hpEnd`, `hpMax`, `damageTaken`, `hitsTaken` | the player's side |
| `unfairHits`, `unfair { offscreen, shortWindup, noWindup }` | hits with **no on-screen telegraph**: the attack (attacker, ground ring or bolt) was on screen for less than the 0.25 s reaction time before it landed, or it had no wind-up, or a wind-up shorter than 0.25 s |
| `hitsBy["kind.attack"] { hits, damage, unfair, seen }` | per attack; `seen` = mean seconds on screen before it landed |
| `windups["kind.attack"] { n, min, mean, belowReaction, offscreenStart }` | every wind-up against the reaction time |
| `dodges { attempted, successful, noThreat, perfect }` | a dodge is successful if a blow it was meant for missed (i-frames or distance) within 1.1 s; `noThreat` = rolled with nothing coming |
| `damageDealt`, `feedback { hits, hitStop, flash, knockback, sound, particles, shake, numbers, hitStopMs }` | feedback events per staff hit dealt |

`report().totals` sums the same fields over the kept fights and adds `fights`, `won`, `lost` and
`timeout`.

**Feedback the game really emits on a staff hit** (sim.ts `hitEnemy`, index.ts `onEvent 'hit'`):

- local hit-stop: 60 ms light, 110 ms heavy or kill, 198 ms Gnadenstoß, halved with reduced motion;
- the enemy's white flash (`e.flash`);
- knockback: 0.4 m light, 1.2 m finisher, 2.6 m heavy (bosses ×0.12, the Steinfresser ×0.35);
- family particles (`visuals.hit`);
- the hit sound plus a clank on armour (`audio.hit` / `clank`);
- camera shake (off with reduced motion);
- a floating damage number (setting "Schadenszahlen");
- for an armoured boss blow: a glance spark and the "Abgeprallt" caption.

In the bot runs (every content encounter, 3 runs each, 2213 staff hits):

- flash on 100 % of hits;
- hit-stop on 97 %;
- knockback (> 1 m/s push) on 75 %: none on bosses, little on the Steinfresser.

Nothing in the game marks a hit as missing feedback.

## 2. How faithful the simulation is

**Real game code:**

- The whole fight runs in the game's `CombatSim` (`src/systems/combat/sim.ts`): enemy AI and states, attack tokens and the rhythm gap, surround slots, kiting, hit-and-run, packs, elites and their extra moves, escorts, second waves, era hazards, Rufer calls, Nebelweber veils, Foliant guards, Scherbling mirrors, bosses with reveal, phases, roars, adds, seal, armour and the Pikeur's balk at water, projectiles and lobbed blocks with their landing rings, and the burst cap.
- The player's side: Hieb combo, Wuchthieb charge, the roll with its i-frames and perfect window, stamina and exhaustion, the Bannlicht cone and charges, the three abilities by level, the drink lock, hit-stop and slow motion.
- The player's numbers come from the real `deriveStats` at the build each chapter expects (`tests/combat-bots.ts` `CHAPTERS`: prologue L2, K1 L4, K2 L6, K3 L8, K4 L10, with staff and talents).
- The encounters come from the real content (`tests/combat-encounters.ts`, the quest and story spawns with their tiers, escorts and waves). The four escort-only kinds are fought as a drill of two.
- The measurements come from the same `FightLog` class the game uses.

**Approximations:**

- **Ground.** The ground is flat and open: no walls, trees, reeds, slopes or water, except a 2 m strip of water for the Pikeur's dam at x = 7.
- **Movement.** The player's feet walk at 3.2 m/s and run at 6.2 m/s. The roll and knock-back pushes are integrated as in `combat-bots.ts`. The Laufschritt (travel, ×1.45 on the sprint, from 1.0 s of held Shift since playtest round 10, 1.8 s before) is off in every fight, chase and pack, so the sim leaves it out.
- **Camera.** The camera is modelled, not rendered: 70° vertical FOV at 16:9, a 3.6 m boom plus the fight pull-back of `camera.ts`, and a 1.1 m shoulder. It has no occlusion, so it never ends up inside reeds or behind a trunk. The game's `kq.combat.report()` uses the real frustum, but that has no occlusion either.
- **The human:**
  - **Seeing.** It sees a wind-up when the attacker, its ring or its bolt is on screen. It notices an off-screen wind-up (sound, edge chevron) only 30 % of the time, and 150 ms later.
  - **Reacting.** It reacts after 250 ms plus Gaussian jitter (σ 60 ms) and times the roll for the middle of the i-frames (σ 70 ms). It misreads or ignores 15 % of the telegraphs it sees.
  - **Aim.** Its aim wanders (σ 12°; the soft aim assist covers 25°), and its preferred distance wanders too (σ 0.35 m).
  - **Moves.** It uses Hieb combos, a Wuchthieb on what the game has shown it is armoured or guarded (and 12 % of the time anyway), the roll (stamina permitting) and the abilities its level knows. It drinks Balsam below 35 %: 1 in the prologue, 2 in other fights, 3 against bosses, at most one per 2 s, with the real 0.6 s drink lock and 45 HP × healing. **The game has no Balsam cooldown**, so this models restraint, not a rule.
  - **Bannlicht.** It flares when the game has told it the staff goes through ("immune"). It also flares by habit when the charges are full and two or more enemies stand in the cone.
  - **Learning.** It learns a boss's way in only from what the game shows: the hint caption after the title card (read 85 % of the time), or the "Vorne prallt alles ab" caption after 4 bounces in a row. Rows marked *title hint missed* skip the first; rows marked *never learns* skip both.
- **Time of day.** It is always night, except at the Schuldbuch (dusk). The time of day changes no fight numbers.
- **Determinism.** The simulation is deterministic. Each run varies the bot's seed and the approach (8–12 m, ±25°).

## 3. Results (after the 2026-11-20 balance round and the round-10 combat rules, §6)

<!-- sim:combat:begin -->
Generated by `pnpm sim:combat` — 50 runs per row, human bot (250 ms ± 60 ms reaction, 15 % misread, σ 12° aim), the game's own `CombatSim`. HP left is % of max over all runs (a loss counts 0).

| Encounter | Lvl | Win | HP left mean / median | Time to kill (s, wins) mean / median | Hits taken / fight | Unfair hits / fight | Dodge success | Balsam used | Top damage (share) |
|---|---|---|---|---|---|---|---|---|---|
| Nebelling — prolog Bussole (4 + wave 2) | 2 | 100 % | 65 % / 63 % | 21 / 22 | 5.7 | 0.0 | 86 % (3.8/fight) | 0.0 | nebelling.lunge 100 % |
| Irrlicht — "Lichter am Weiher" (3, lake) | 2 | 100 % | 98 % / 100 % | 7 / 7 | 0.3 | 0.0 | 82 % (2.1/fight) | 0.0 | irrlicht.funke 100 % |
| Irrlicht — "Lichter am Weiher", no habit flare | 2 | 100 % | 96 % / 100 % | 9 / 8 | 0.6 | 0.0 | 88 % (3.3/fight) | 0.0 | irrlicht.funke 100 % |
| Irrlicht — K1 Karlslust (5) | 4 | 100 % | 59 % / 56 % | 30 / 30 | 7.0 | 0.0 | 80 % (8.8/fight) | 0.1 | irrlicht.funke 73 %, irrlicht.funkenfaecher 19 % |
| Irrlicht — K2 Lichter 3 (2 + Nebelweber + wave) | 6 | 100 % | 93 % / 94 % | 9 / 6 | 1.2 | 0.0 | 87 % (2.0/fight) | 0.0 | irrlicht.funke 75 %, nebelweber.eisnadel 12 % |
| Streuner — K1 Zwinger (4 + wave) | 4 | 100 % | 67 % / 66 % | 16 / 16 | 4.5 | 0.1 | 88 % (5.6/fight) | 0.0 | streuner.sprung 61 %, streuner.biss 27 % |
| Mahnbrief — K1 Registratur (6 + Foliant + wave) | 4 | 100 % | 60 % / 57 % | 22 / 22 | 7.0 | 0.1 | 84 % (4.8/fight) | 0.1 | mahnbrief.schnitt 35 %, foliant.zuklappen 34 % |
| Nebelweber — drill (2, K1) | 4 | 100 % | 99 % / 100 % | 5 / 5 | 0.2 | 0.0 | 83 % (1.8/fight) | 0.0 | nebelweber.eisnadel 100 % |
| Foliant — drill (2, K1) | 4 | 100 % | 92 % / 96 % | 9 / 9 | 0.9 | 0.0 | 79 % (2.6/fight) | 0.0 | foliant.zuklappen 66 %, foliant.rammen 34 % |
| Rufer — drill (2, K2) | 6 | 100 % | 100 % / 100 % | 5 / 5 | 0.0 | 0.0 | 92 % (1.0/fight) | 0.0 | – |
| Raffschatten — K3 Nachmittag (4 + wave) | 8 | 100 % | 46 % / 46 % | 33 / 33 | 9.7 | 0.0 | 76 % (6.2/fight) | 1.1 | raffschatten.schlag 71 %, raffschatten.goldwirbel 27 % |
| Glutling — K3 Festsaal (4) | 8 | 100 % | 61 % / 59 % | 18 / 17 | 6.9 | 0.0 | 86 % (4.1/fight) | 0.1 | glutling.zerplatzen 50 %, scherbling.splitter 15 % |
| Scherbling — drill (2, K3) | 8 | 100 % | 96 % / 100 % | 7 / 6 | 0.9 | 0.0 | 83 % (1.8/fight) | 0.0 | scherbling.splitter 50 %, scherbling.scherbenfaecher 26 % |
| Grusling — K4 Zeichen (8) | 10 | 100 % | 80 % / 80 % | 23 / 22 | 4.5 | 0.1 | 87 % (3.9/fight) | 0.0 | nebelweber.frostkugel 33 %, nebelweber.eisnadel 33 % |
| Steinfresser — K4 Karren (3 + wave) | 10 | 90 % | 44 % / 46 % | 32 / 31 | 9.5 | 0.0 | 74 % (6.3/fight) | 1.1 | steinfresser.hieb 46 %, steinfresser.stampfen 36 % |
| BOSS Schuldbuch (K1) | 4 | 98 % | 48 % / 51 % | 56 / 54 | 17.6 | 0.0 | 74 % (11.1/fight) | 1.9 | mahnbrief.schnitt 42 %, schuldbuch.siegel 32 % |
| BOSS Schuldbuch (K1), title hint missed | 4 | 98 % | 46 % / 48 % | 65 / 63 | 19.5 | 0.0 | 68 % (14.4/fight) | 2.2 | mahnbrief.schnitt 40 %, schuldbuch.siegel 31 % |
| BOSS Schuldbuch (K1), never learns | 4 | 4 % | 1 % / 0 % | 86 / 86 | 24.3 | 0.0 | 59 % (15.4/fight) | 3.0 | schuldbuch.seitenschlag 42 %, schuldbuch.siegel 41 % |
| BOSS Pikeur (K2) | 6 | 100 % | 48 % / 49 % | 50 / 48 | 12.4 | 0.0 | 70 % (10.7/fight) | 1.1 | streuner.sprung 45 %, pikeur.peitsche 35 % |
| BOSS Pikeur (K2), title hint missed | 6 | 100 % | 49 % / 50 % | 51 / 52 | 13.5 | 0.1 | 70 % (11.6/fight) | 1.4 | streuner.sprung 42 %, pikeur.peitsche 38 % |
| BOSS Strohmann (K3) | 8 | 100 % | 62 % / 63 % | 51 / 51 | 6.0 | 0.0 | 76 % (9.2/fight) | 0.1 | strohmann.garbe 51 %, glutling.zerplatzen 31 % |
| BOSS Strohmann (K3), title hint missed | 8 | 100 % | 58 % / 57 % | 55 / 55 | 7.1 | 0.0 | 78 % (9.7/fight) | 0.2 | strohmann.garbe 49 %, glutling.zerplatzen 35 % |
| BOSS Strohmann (K3), never learns | 8 | 100 % | 46 % / 48 % | 77 / 78 | 14.3 | 0.0 | 69 % (11.7/fight) | 2.1 | strohmann.garbe 61 %, glutling.zerplatzen 20 % |
| BOSS Steinbrecher (K4) | 10 | 92 % | 31 % / 38 % | 117 / 114 | 27.3 | 0.0 | 83 % (23.3/fight) | 2.2 | steinbrecher.beben 52 %, grusling.kratzen 25 % |
| BOSS Steinbrecher (K4), title hint missed | 10 | 82 % | 29 % / 39 % | 120 / 115 | 30.7 | 0.1 | 81 % (26.3/fight) | 2.5 | steinbrecher.beben 49 %, grusling.kratzen 28 % |
| BOSS Steinbrecher (K4), never learns | 10 | 0 % | 0 % / 0 % | – / – | 36.3 | 0.0 | 80 % (23.8/fight) | 3.0 | steinbrecher.beben 46 %, steinbrecher.quaderwurf 33 % |

**Bosses**: how the way in was found and what the armour or seal threw back (per fight, mean).

| Boss | Learnt the way in | Learnt after (s) | Blows bounced ("Abgeprallt") | Blows into the reveal / phase roar (`bossGuard`: „… – warte.“; before 2026-11-20 the „erst das Bannlicht“ line) |
|---|---|---|---|---|
| BOSS Schuldbuch (K1) | 100 % | 3 | 4.4 | 6.5 |
| BOSS Schuldbuch (K1), title hint missed | 100 % | 4 | 7.6 | 6.7 |
| BOSS Schuldbuch (K1), never learns | 0 % | – | 34.4 | 6.5 |
| BOSS Pikeur (K2) | 88 % | 3 | 0.0 | 6.6 |
| BOSS Pikeur (K2), title hint missed | 0 % | – | 0.0 | 6.6 |
| BOSS Strohmann (K3) | 100 % | 3 | 18.5 | 6.6 |
| BOSS Strohmann (K3), title hint missed | 100 % | 5 | 21.7 | 6.6 |
| BOSS Strohmann (K3), never learns | 0 % | – | 43.9 | 6.7 |
| BOSS Steinbrecher (K4) | 100 % | 3 | 31.1 | 6.3 |
| BOSS Steinbrecher (K4), title hint missed | 100 % | 5 | 32.4 | 6.2 |
| BOSS Steinbrecher (K4), never learns | 0 % | – | 59.4 | 6.4 |

**Attacks** (the default rows only): wind-up (s) against the 0.25 s reaction time, how often it began off screen, the hits it landed, how many of them were unfair and how long the attack was on screen before it hit (mean). *Margin* = wind-up − 0.25 s reaction − 0.08 s until the roll’s i-frames start: the time a human has left to decide.

| Attack | Wind-up min / mean | Margin (s) | Wind-ups | Began off screen | Hits | Unfair | Seen before hit (s) |
|---|---|---|---|---|---|---|---|
| foliant.rammen | 0.95 / 0.95 | 0.62 | 177 | 1 % | 70 | 0 (0 %) | 1.13 |
| foliant.zuklappen | 0.85 / 0.85 | 0.52 | 230 | 0 % | 109 | 0 (0 %) | 0.93 |
| glutling.funkenspei | 0.70 / 0.70 | 0.37 | 48 | 4 % | 11 | 0 (0 %) | 0.97 |
| glutling.zerplatzen | 0.60 / 0.60 | 0.27 | 622 | 0 % | 267 | 0 (0 %) | 0.64 |
| grusling.grusstoss | 0.80 / 0.80 | 0.47 | 14 | 0 % | 2 | 0 (0 %) | 0.94 |
| grusling.kratzen | 0.55 / 0.55 | 0.22 | 2480 | 0 % | 1012 | 0 (0 %) | 0.62 |
| hazard.fire | – | – | 0 | – | 18 | 0 (0 %) | 1.00 |
| hazard.stone | – | – | 0 | – | 12 | 0 (0 %) | 1.00 |
| irrlicht.funke | 0.80 / 0.80 | 0.47 | 948 | 38 % | 322 | 0 (0 %) | 1.05 |
| irrlicht.funkenfaecher | 1.00 / 1.00 | 0.67 | 144 | 39 % | 58 | 0 (0 %) | 1.31 |
| mahnbrief.schnitt | 0.55 / 0.55 | 0.22 | 1530 | 0 % | 738 | 0 (0 %) | 0.71 |
| mahnbrief.siegelwurf | 0.80 / 0.80 | 0.47 | 99 | 25 % | 37 | 4 (11 %) | 0.89 |
| nebelling.lunge | 0.75 / 0.75 | 0.42 | 651 | 0 % | 317 | 0 (0 %) | 0.92 |
| nebelweber.eisnadel | 0.60 / 0.60 | 0.27 | 223 | 24 % | 87 | 4 (5 %) | 0.78 |
| nebelweber.frostkugel | 0.95 / 0.95 | 0.62 | 172 | 27 % | 48 | 0 (0 %) | 1.74 |
| pikeur.anreiten | 1.00 / 1.00 | 0.67 | 91 | 1 % | 26 | 0 (0 %) | 1.51 |
| pikeur.peitsche | 0.70 / 0.70 | 0.37 | 490 | 0 % | 207 | 0 (0 %) | 0.78 |
| raffschatten.goldwirbel | 1.00 / 1.00 | 0.67 | 180 | 0 % | 86 | 0 (0 %) | 1.10 |
| raffschatten.schlag | 0.80 / 0.80 | 0.47 | 811 | 0 % | 420 | 0 (0 %) | 0.89 |
| rufer.stoss | 0.60 / 0.60 | 0.27 | 96 | 0 % | 18 | 0 (0 %) | 0.65 |
| scherbling.reflect | – | – | 0 | – | 52 | 0 (0 %) | 1.00 |
| scherbling.scherbenfaecher | 0.90 / 0.90 | 0.57 | 168 | 5 % | 69 | 0 (0 %) | 1.15 |
| scherbling.splitter | 0.80 / 0.80 | 0.47 | 199 | 0 % | 68 | 0 (0 %) | 0.88 |
| schuldbuch.seitenschlag | 1.00 / 1.00 | 0.67 | 315 | 0 % | 135 | 0 (0 %) | 1.16 |
| schuldbuch.siegel | 0.90 / 0.90 | 0.57 | 231 | 8 % | 184 | 1 (1 %) | 1.32 |
| steinbrecher.beben | 1.30 / 1.30 | 0.97 | 719 | 1 % | 343 | 1 (0 %) | 1.39 |
| steinbrecher.quaderwurf | 1.10 / 1.10 | 0.77 | 716 | 5 % | 191 | 0 (0 %) | 2.40 |
| steinfresser.brocken | 1.00 / 1.00 | 0.67 | 112 | 13 % | 45 | 0 (0 %) | 2.10 |
| steinfresser.hieb | 0.90 / 0.90 | 0.57 | 317 | 0 % | 181 | 0 (0 %) | 0.99 |
| steinfresser.stampfen | 1.10 / 1.10 | 0.77 | 311 | 0 % | 152 | 0 (0 %) | 1.18 |
| streuner.biss | 0.50 / 0.50 | 0.17 | 413 | 0 % | 208 | 0 (0 %) | 0.57 |
| streuner.hetzjagd | 0.90 / 0.90 | 0.57 | 47 | 11 % | 15 | 0 (0 %) | 1.21 |
| streuner.sprung | 0.60 / 0.60 | 0.27 | 731 | 2 % | 386 | 4 (1 %) | 0.79 |
| strohmann.funkenregen | 1.20 / 1.20 | 0.87 | 205 | 0 % | 61 | 0 (0 %) | 1.29 |
| strohmann.garbe | 1.00 / 1.00 | 0.67 | 454 | 0 % | 120 | 0 (0 %) | 1.13 |
<!-- sim:combat:end -->

## 4. Reading (after the balance round)

### 4.1 Unfair hits (wind-up < 0.25 s, off screen)

- **No wind-up is shorter than the reaction time.** The floor is now 0.5 s (`TELEGRAPH_MIN`, was 0.4 s). Across all default rows about one hit in 400 is unfair. The unfair ones are flank hits: a Streuner's *Sprung* or *Hetzjagd*, a Nebelweber's *Eisnadel*, a stray Quaderwurf.
- **The tightest attacks now leave a human some time.** Streuner *Biss* (0.50 s) has a 0.17 s margin, and Grusling *Kratzen* (0.55 s) and Mahnbrief *Schnitt* (0.55 s) have 0.22 s. Before the round the margins were 0.07 s and 0.12 s.
- **The kiters still start a third to a half of their wind-ups off screen.** These are the Irrlicht and the Nebelweber. Their bolts come into view 1.1–1.4 s before they land on flat ground.

### 4.2 Hard

- **Der Steinbrecher (K4, L10)** is still the hardest fight, but now winnable.
  - With the way in known: win 88 %, 32 % HP left, about 120 s per fight.
  - Without the way in: still 0 %. This is deliberate: the way in is the fight.
- **Das Schuldbuch** is fine with either caption.
  - With the title caption: win 100 %.
  - With only the bounce caption, now after 2 bounces: win 100 %, learnt after 4 s instead of 7 s.
  - With no hint at all it stays unwinnable (6 %). Now the closed seal throbs as well.
- **The Steinfresser pack (K4)** did not move with *Stampfen* 18 → 15: win still 86 %, 43 % HP left.
  - *Hieb* (16) now deals the larger share of the damage.
  - It is the one regular fight that still loses 14 % of human runs.
  - Next lever if wanted: *Hieb* 16 → 14, or wave 3 → 2 Gruslinge.
- **The Raffschatten pack (K3)** now wins 100 % with 46 % HP left (was 98 % / 39 %).

### 4.3 Too easy (unchanged)

- **The escort kinds on their own** leave 92–100 % HP. That is fine, because content only uses them as escorts.
- **The Irrlicht fights on open ground** leave 94–98 % HP. See §4.4.
- **The Strohmann** is won 96 % of the time even blind.

### 4.4 The round-9 complaints

**"Irrlichter at the lake hit hard and invisibly".** The flat-ground sim does not reproduce it. Timing and geometry are fair, and the burst cap holds: never more than 30 % HP in 1.2 s.

The sim leaves out what makes the lake different:

- the lights over the water, up to 1.2 m from the shore;
- the reeds;
- the camera dipping into the reeds (a known weak spot);
- dusk.

A light behind reeds, or a camera inside them, hides the wind-up and the bolt. The frustum test cannot see occlusion either.

Next steps:

- play the lake with `kq.combat.report()` running and read `unfair.offscreen` and `hitsBy['irrlicht.funke'].seen`;
- fix the reed camera before touching the Irrlicht numbers.

**"Bosses (Schuldbuch, Pikeur) bounce frontal hits with no early hint to circle behind".** Neither boss is about circling.

- **The Schuldbuch.** Its seal holds against every side until the Bannlicht opens it.
- **The Pikeur.** He has no armour. What players took for bouncing were blows into the reveal and phase roar, about 6.5 per boss fight. Those used to show the immune line, "Der Stab geht hindurch – erst das Bannlicht (G)".
- **Fixed in the balance round:**
  - Those blows now emit `bossGuard`, with a soft glance and a per-boss "… – warte." caption.
  - The bounce caption is per boss and comes after 2 bounces. The Schuldbuch's names the seal, and the Pikeur has none.
  - The closed seal throbs.

## 5. The 2026-11-20 balance round (applied)

The lead decided to apply all five recommendations from the first measurement.

| # | Change | Where |
| --- | --- | --- |
| 1 | Steinbrecher HP 1150 → 950 | `src/rpg/enemies.ts` |
| 2 | Blows into a boss's reveal / phase roar emit `bossGuard` (soft glance, `audio.whiff`, per-boss caption `BOSS_GUARD`: „Der Pikeur bäumt sich auf – warte.“ …) instead of `immune` („erst das Bannlicht“) | `sim.ts`, `index.ts`, `strings.ts`, `debug/pilot.ts` (event `bossGuard`) |
| 3 | Per-boss bounce caption after **2** bounces (`BOSS_BOUNCE`, `BOSS_BOUNCE_AFTER`): Schuldbuch „Das Siegel hält jeden Schlag ab – Bannlicht!“, Strohmann „Vorne ist das Stroh zu dicht. Geh ihm in den Rücken, wo die Garben gebunden sind.“, Steinbrecher „Vorne prallt alles ab. Triff die Fugen – von der Seite, von hinten.“, Pikeur none (no armour). The closed seal throbs (`sealClosedPulse`, gentler with reduced flashing) | `index.ts`, `strings.ts`, `visuals.ts` |
| 4 | Telegraph floor 0.4 → **0.5 s** (`TELEGRAPH_MIN`); Streuner *Biss* 0.40 → 0.50, Grusling *Kratzen* 0.45 → 0.55 (no other attack or elite extra was under 0.5) | `rules.ts`, `enemies.ts`, tests |
| 5 | Steinfresser *Stampfen* 18 → 15, Raffschatten *Schlag* 13 → 11 | `enemies.ts` |

**Before / after** (rows that changed; 50 runs each; the human bot now also learns from the bounce caption after 2 bounces):

| Encounter | Win before → after | HP left before → after | Time to kill before → after (s) | Hits taken / fight before → after |
| --- | --- | --- | --- | --- |
| Steinbrecher (K4) | 68 → **88 %** | 21 → **32 %** | 127 → 120 | 35.9 → 29.0 |
| Steinbrecher, title hint missed | 64 → **82 %** | 19 → 29 % | 134 → 122 | 35.6 → 30.4 |
| Schuldbuch, title hint missed | 98 → 100 % | 46 → 48 % | 67 → **61** (learnt after 7 → 4 s) | 19.8 → 18.4 |
| Raffschatten pack (K3) | 98 → **100 %** | 39 → **46 %** | 34 → 34 | 9.7 → 9.7 |
| Steinfresser pack (K4) | 86 → 86 % | 42 → 43 % | 32 → 33 | 9.3 → 9.6 |
| Streuner Zwinger (K1) | 100 → 100 % | 60 → 61 % | 18 → 17 | 5.7 → 5.4 |
| Gruslinge (K4) | 100 → 100 % | 81 → 78 % | 21 → 22 | 4.2 → 4.6 |
| Pikeur (K2) | 100 → 98 % | 51 → 46 % | 52 → 51 | 12.9 → 12.5 |

Wind-up margins changed too:

| Attack | Margin before → after | Hits landed before → after |
| --- | --- | --- |
| Streuner *Biss* | 0.07 → 0.17 s | 259 → 228 |
| Grusling *Kratzen* | 0.12 → 0.22 s | 1369 → 1063 |

**About the noise:** the Pikeur and Gruslinge rows moved by a few points with no change to them. That is the bot noise at 50 runs, about ±5 points.

**Still open:**

- **The Steinfresser pack** (see §4.2).
- **The Irrlichter at the lake**: an in-game measurement first.
- **Occlusion in the frustum test**: a raycast against reeds and trunks would make `unfair.offscreen` honest at the lake.

## 6. Playtest round 10 combat rules (2026-11-20)

docs/PLAYTEST-ROUND10.md reported swallowed inputs, whiffs at 3.2–3.4 m, an exhaustion that also
blocked the roll, a fight that reset on one roll, and a "reform" on killing blows that looked
random. These are rule fixes, not number tuning. No enemy number changed.

| # | Finding | Change | Where |
| --- | --- | --- | --- |
| 1 | F-12: at 0 Atem the roll was blocked until 25 Atem | Exhausted, the roll still comes out as a **stumble** (`STUMBLE`): 2.5 m instead of 4.5 m, i-frames 0.10–0.25 s instead of 0.08–0.33 s, never perfect (no refund, no slow motion), free, at most one per 1.1 s, and it does not delay the Atem coming back. Swings and the Wuchthieb stay blocked. Caption once: „Kein Atem – du stolperst nur zur Seite.“ | `rules.ts`, `sim.ts` (`dodgeKind`, `tryDodge`), `index.ts`, `strings.ts` |
| 2 | F-05: one roll towards the field station (safe zone, r 40 m; the Damm pack sits ≈ 50 m from its centre) ended the fight, and the two wounded Nebellinge healed to full in ≈ 1.5 s on the way home (+50 %/s) | The leash or a safe zone must hold for **4.5 s in a row** (`RESET.grace`) before an enemy gives up; no leash under 15 m; **no healing on the way home**; back home an enemy heals only after 6 s, at 10 %/s; **quest, escort, wave and prologue (tier 0) enemies keep their wounds** (`keepsWounds`). Bosses still reset in full at home (phase 1, seal shut): that is a boss rule. | `rules.ts`, `sim.ts` (`think`) |
| 3 | F-22 / F-34: Nebellinge and Mahnbriefe "reformed" on some killing blows | The rule existed (`reforms`: a light, non-finisher blow on a tier ≥ 1 Nebelling or Mahnbrief that had not reformed yet; escorts excluded). It is now one stated rule: **every** tier ≥ 1 Nebelling or Mahnbrief (pack, escort, second wave or called by a Rufer; not elites, bosses, a boss's summons, the tier-0 tutorial ones) emptied by a **lone Hieb** (the first of a chain) pulls together **once** at 40 %. **Two Hiebe in a row** (the 2nd or 3rd of a chain), **a Wuchthieb, an ability, or a blow on one the Bannlicht has touched** (held now or flared before in its life) undo it (follow-up §6.1). Telegraph: its bar shows „formt sich neu“ from half strength while it still can; on the reform a puff, an inward ring and „Formt sich neu!“ over it; the first reform per kind is a **lesson** that is always shown (also with subtitles off) and pinned, so the telegraph captions after it cannot push it out („Nebel formt sich nach einem einzelnen Hieb einmal neu – zwei Hiebe in Folge, ein Wuchthieb oder das Bannlicht lösen ihn ganz auf.“ / „Papier faltet sich …“); the bestiary notes say it too. | `sim.ts` (`canReform`, `reforms`), `index.ts` (`traitOf`, `reform`), `hud.ts`, `strings.ts`, `rpg/enemies.ts` |
| 4 | F-23: clicks ≈ 0.2–0.3 s after a hit and one dodge did nothing | Cause: during hit-stop (60–198 ms) the sim skipped the player's moves, so a press in those frames was lost. Now an attack or dodge press is **buffered for 0.25 s** (`INPUT_BUFFER`), through hit-stop, a swing not yet in its last part and a roll still rolling. During an ability presses are still dropped (the ability owns the hands; buffering them made the scripted skilled bot fire unintended swings after every ability). | `rules.ts`, `sim.ts` (`step`, `playerMoves`) |
| 5 | F-06 / F-37: whiffs at 3.2–3.4 m from the centre | Reach was already measured to the body (2.6 m + radius: Nebelling 3.15 m, Foliant 3.3 m), so these were just outside. Now the light Hieb has a **target** (the nearest enemy within the aim assist's angle; the locked or soft target the game aims at) and, if its body is just out of reach, **steps in** up to 1 m (`STEP_IN`, a 0.12 s push that ends before the impact) and **reaches 0.4 m further against it**. A light pinned by the Bannlicht keeps its own +1.2 m and gets no step (otherwise a masher cleared a pair of Irrlichter in 4 s). | `rules.ts`, `sim.ts` (`startLight`, `swingTarget`, `resolveSwing`), `index.ts` (`step` → `player.impulse`), bots |

Rejected while testing: a roll cancelling a light swing's recovery (F-23 suggestion). The roll already
comes out during a swing; the cancel only cost the scripted bots their queued hits.

**The bots** now model what a human would do with the new rules: the human bot rolls when exhausted
if a stumble is available, and both bots integrate the step-in push like the roll.

**Before / after** (`pnpm sim:combat`, 50 runs per row; "before" = §3 as of `dcbee43`, "after" = §3 now):

| Encounter | Win | HP left mean | Time to kill mean (s) | Hits taken / fight | Dodges / fight (success) |
| --- | --- | --- | --- | --- | --- |
| Nebelling — prolog Bussole | 100 → 100 % | 62 → 65 % | 21 → 21 | 6.3 → 5.7 | 3.4 → 3.8 (87 → 86 %) |
| Irrlicht — "Lichter am Weiher" | 100 → 100 % | 98 → 98 % | 7 → 7 | 0.3 → 0.3 | 2.1 → 2.1 |
| Irrlicht — K1 Karlslust (5) | 100 → 100 % | 65 → 59 % (first version 53 %) | 26 → 30 (first version 33) | 5.5 → 7.0 (8.7) | 7.7 → 8.8 |
| Irrlicht — K2 Lichter 3 | 100 → 100 % | 94 → 92 % | 9 → 9 | 1.1 → 1.3 | 1.9 → 2.0 |
| Streuner — K1 Zwinger | 100 → 100 % | 61 → 67 % | 17 → 16 | 5.4 → 4.5 | 5.4 → 5.6 |
| Mahnbrief — K1 Registratur | 100 → 100 % | 58 → 60 % | 21 → 22 | 7.2 → 7.0 | 4.2 → 4.8 (90 → 84 %) |
| Foliant — drill | 100 → 100 % | 92 → 92 % | 9 → 9 | 0.9 → 0.9 | 2.6 → 2.6 |
| Raffschatten — K3 | 100 → 100 % | 46 → 46 % | 34 → 33 | 9.7 → 9.7 | 6.2 → 6.2 |
| Glutling — K3 | 100 → 100 % | 63 → 61 % | 18 → 18 | 6.7 → 6.9 | 4.3 → 4.1 |
| Grusling — K4 | 100 → 100 % | 78 → 80 % | 22 → 23 | 4.6 → 4.5 | 3.7 → 3.9 |
| Steinfresser — K4 | 86 → 90 % | 43 → 44 % | 33 → 32 | 9.6 → 9.5 | 6.8 → 6.3 |
| BOSS Schuldbuch (K1) | 100 → 98 % | 48 → 48 % | 54 → 56 | 17.7 → 17.6 | 9.7 → 11.1 |
| BOSS Pikeur (K2) | 98 → 100 % | 46 → 48 % | 51 → 50 | 12.5 → 12.4 | 10.8 → 10.7 |
| BOSS Strohmann (K3) | 100 → 100 % | 61 → 62 % | 53 → 51 | 6.2 → 6.0 | 9.7 → 9.2 |
| BOSS Strohmann, never learns | 96 → 100 % | 39 → 46 % | 79 → 77 | 15.6 → 14.3 | 11.1 → 11.7 |
| BOSS Steinbrecher (K4) | 88 → 92 % | 32 → 31 % | 120 → 117 | 29.0 → 27.3 | 24.3 → 23.3 |
| BOSS Steinbrecher, title hint missed | 82 → 82 % | 29 → 29 % | 122 → 120 | 30.4 → 30.7 | 25.0 → 26.3 |
| BOSS Steinbrecher, never learns | 0 → 0 % | 0 → 0 % | – | 37.0 → 36.3 | 21.8 → 23.8 |

**Reading:**

- **Nothing got trivialised.** Every row moved within the bot noise (about ±5 points at 50 runs; §5).
  The unwinnable "never learns" rows stay unwinnable, and no fight got shorter by more than 3 s.
- **K1 Karlslust** was 53 % / 33 s with the first version of the reform rule (its Nebelling escorts
  reform too, as F-22 asked); the follow-up (§6.1) brings it back to 59 % / 30 s.
- **The stumble does not show in the human bot's numbers.** The bot keeps more than 22 Atem for its
  swings, so it is rarely exhausted when a blow comes. The rule is for players who spend everything,
  like the playtester (3 swings + 2 dodges).
- **The step-in hardly shows either.** The bot stands at 2.0 m + 0.6 × radius (± 0.35 m), inside
  reach. It matters to players who circle at 3.0–3.4 m, as the Nebellinge do.
- **The older scripted bots** (`combat-balance.test.ts`) all pass unchanged. One rule had to change
  for that: presses during an ability are dropped (row 4). With them buffered, the skilled bot's K2
  Spur fight went from 43 to 65 s.

**Tuning changes**: none. The perfect-dodge window, Atem costs, enemy HP and damage are unchanged.
The new numbers (`STUMBLE`, `INPUT_BUFFER`, `STEP_IN`, `RESET`) are rules with the reasons above.

### 6.1 Follow-up: a gentler reform so Karlslust keeps its pace (2026-11-20)

Lead decision: the reform rule stays the same for every tier ≥ 1 Nebelling and Mahnbrief, escorts
included. K1 Karlslust should be back near its old feel (≤ ~30 s, ≥ 60 % HP left).

**What did not help** (each measured on the 50 Karlslust runs): a lower `REFORM_HP` (0.4 → 0.2 or even
0.01: no change at all), a shorter stagger (0.3 s: none), a longer one (1.8–2.5 s: noise). A reformed
escort dies to the next blow whatever its HP. The cost is the extra blow and the bot's way back to it,
about 1.5 s per reform at about 3.7 reforms a fight. So the lever is **how often** it reforms.

**Chosen** (both learnable, both said in the lesson caption and in the bestiary):

1. **Two Hiebe in a row finish it.** Only a lone Hieb (the first of a chain) scatters it; the 2nd Hieb
   of a chain already undoes it, like the 3rd did. The lesson becomes "zwei Hiebe in Folge".
2. **The Bannlicht's mark lasts.** One the flare has touched (`lastBann`) can no longer reform, even
   after its hold has worn off (was: only while gebannt). This widens the gebannt window.

It is still at most once per enemy (`reformed`; unit-tested).

Also tried: the reformed one staying where it was (no knock-back). It gave Karlslust 61 % but broke
two of the older scripted bots' gates (the prologue masher came out too well, the K1 skilled bot
lost 74 %), so it is not in.

**The first reform is always taught**: the first reform per kind now goes through a lesson path: once
per session, shown even with subtitles off, and **pinned** (`hud.caption(…, pin)`, `captionToDrop`).
The two-line caption limit drops the oldest *unpinned* line, so the telegraph captions after it
cannot push it out. Unit-tested (`tests/combat-round10.test.ts`).

| Encounter | First version (§6) | Follow-up |
| --- | --- | --- |
| Irrlicht — K1 Karlslust: win / HP left / time to kill | 100 % / 53 % / 33 s | **100 % / 59 % / 30 s** (before round 10: 100 % / 65 % / 26 s) |
| Nebelling — prolog Bussole | 100 % / 61 % / 24 s | 100 % / 65 % / 21 s |
| Mahnbrief — K1 Registratur | 100 % / 59 % / 23 s | 100 % / 60 % / 22 s |
| every other row | — | unchanged (they have no reformers) |

Karlslust lands at 59 % (median 56 %), one point under the 60 % aim and inside the ±5-point noise.
The next lever, if wanted, is the no-knock-back reform above, once the older scripted gates are
re-based.

## 7. Main-route campaign audit (2026-11-29)

`tests/combat-balance.test.ts` runs 24 fixed human-model seeds for each of 16 required or
route-dependent encounters. The player has the staff available before each fight, conservative
levels (3–5 in Der Hof, 5–6 in Die Flucht, 7–9 in Die Nacht, and 9–10 in Der Steinbruch), and
unspent talents. The bot can use one Balsam in regular fights and two against bosses. The floor is
18 wins per encounter. These trials start each fight at full health on open ground. Section 3
records the earlier balance round at its original builds.

- Schuldbuch health falls from 420 to 390, Bannlicht opens the seal for 5.5 seconds instead of 4,
  and each summoning brings one fewer Mahnbrief.
- The two mandatory Raffschatten packs in Die Nacht use tier 2. Their objective counts, escorts,
  and second waves still follow the encounter definitions.
- The first two Steinfresser encounters use tier 2. The Taleingang wave has one Grusling. The
  Baumagazin has one Grusling escort and its second wave brings a Grusling and a Rufer.
- Steinbrecher health falls from 950 to 900 and each summoning brings one fewer Grusling.
  The Pikeur and Strohmann use their existing combat values.


### Round-eight boss supplies and the Küchenhof

The main-path approach hands over only the amount needed to meet the minimum. A per-encounter
receipt uses the existing save flags and survives Continue and repeatable summon actions. The
knockout refill uses the amount in the bag after the handover. Continue opens at the saved phase.
The reveal plays once, even if the player uses Continue during phase one.

The main-path gear regression uses 50 seeds per encounter with unspent talents, the chapter's
earned level and the guaranteed supply.

| Boss | Level | Minimum balms | Wins | Mean HP left | Runs with at least 25% HP |
| --- | ---: | ---: | ---: | ---: | ---: |
| Schuldbuch | 4 | 4 | 50 / 50 | 49% | 50 |
| Pikeur | 6 | 3 | 50 / 50 | 46% | 46 |
| Strohmann | 8 | 2 | 50 / 50 | 52% | 50 |
| Steinbrecher | 10 | 4 | 50 / 50 | 46% | 49 |

At the Schuldbuch, two balms won 42 of 50 seeds and three won 48. Four reached 50 wins
and the fight still averaged 56 seconds.

With one balm, the two required Küchenhof approaches won 50 / 50 at levels seven and eight.
The optional Kabinett pack won 23 / 50 at level eight before tuning. Bringing it to the other
Küchenhof packs' tier and removing the Glutling escort brought it to 50 / 50 with 44% mean HP.
The test compares those three fights with the Festsaal fight.

### Readable boss openings and marker-route players

Run `pnpm sim:combat --marker-route` to repeat 50 seeds per profile at the content rosters and earned
gear. The four bosses use their guaranteed Balsam supplies. Regular encounters start with one Balsam.

The novice reacts in 520 ms ± 120 ms with a 350 ms floor, misreads 40 percent of seen wind-ups, and
reaches for Balsam below 16 percent health after a variable delay of 1.25–3.75 seconds. It approaches
the target directly, usually takes one swing per opening once it learns the cue, and sometimes keeps
swinging into a wind-up. The competent profile reacts in 250 ms ± 60 ms, misreads 24 percent of seen
wind-ups and starts reaching for Balsam at 50 percent health. Both profiles use the real combat state
machine and item healing value. The sim models input and movement on flat ground, and reuses the
recorded boss phase and starting supplies on a retry.

| Encounter | Lvl | Balsam | Profile | First-try wins | Wins within limit | Median win (s) | Median Balsam left | Median hits taken | Longest attempt (s) |
| --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Schuldbuch | 4 | 4 | Novice | 45/50 | 50/50 | 108.4 | 2.0 | 15.0 | 146.5 |
| Schuldbuch | 4 | 4 | Competent | 50/50 | 50/50 | 41.9 | 3.0 | 8.5 | 56.1 |
| Pikeur | 6 | 3 | Novice | 43/50 | 50/50 | 94.8 | 2.0 | 14.5 | 141.4 |
| Pikeur | 6 | 3 | Competent | 50/50 | 50/50 | 44.3 | 3.0 | 5.0 | 59.2 |
| Strohmann | 8 | 2 | Novice | 49/50 | 50/50 | 86.1 | 2.0 | 10.0 | 134.8 |
| Strohmann | 8 | 2 | Competent | 50/50 | 50/50 | 37.1 | 2.0 | 2.0 | 49.4 |
| Steinbrecher | 10 | 4 | Novice | 50/50 | 50/50 | 98.2 | 4.0 | 12.0 | 123.7 |
| Steinbrecher | 10 | 4 | Competent | 50/50 | 50/50 | 46.8 | 4.0 | 4.0 | 62.2 |
| Küchenhof (Nachmittag) | 7 | 1 | Novice | 50/50 | 50/50 | 22.4 | 1.0 | 5.0 | 32.0 |
| Küchenhof (Nachmittag) | 7 | 1 | Competent | 50/50 | 50/50 | 22.4 | 0.0 | 7.0 | 32.3 |
| Küchenhof (Buch) | 8 | 1 | Novice | 50/50 | 50/50 | 21.6 | 1.0 | 5.0 | 29.7 |
| Küchenhof (Buch) | 8 | 1 | Competent | 50/50 | 50/50 | 24.3 | 0.0 | 7.0 | 32.8 |
| Küchenhof (Kabinett) | 8 | 1 | Novice | 50/50 | 50/50 | 22.8 | 1.0 | 6.0 | 33.2 |
| Küchenhof (Kabinett) | 8 | 1 | Competent | 50/50 | 50/50 | 25.7 | 0.0 | 9.0 | 32.6 |
| Prunktreppe | 8 | 1 | Novice | 50/50 | 50/50 | 14.2 | 1.0 | 5.0 | 20.2 |
| Prunktreppe | 8 | 1 | Competent | 50/50 | 50/50 | 15.9 | 1.0 | 5.0 | 23.6 |
| Steinfresser (Karren) | 9 | 1 | Novice | 50/50 | 50/50 | 13.3 | 1.0 | 4.0 | 33.6 |
| Steinfresser (Karren) | 9 | 1 | Competent | 50/50 | 50/50 | 14.8 | 1.0 | 3.0 | 26.3 |
| Steinfresser (Baumagazin) | 9 | 1 | Novice | 50/50 | 50/50 | 17.4 | 1.0 | 3.0 | 36.7 |
| Steinfresser (Baumagazin) | 9 | 1 | Competent | 50/50 | 50/50 | 20.5 | 1.0 | 5.0 | 32.2 |

The medians describe the winning attempt. Every trial showed a new attack in phase two. One competent
Strohmann run was hitless. All standard novice Steinbrecher runs won first try. A separate missed-roll
trial with the full four Balsam loses and wins on retry in phase three. The Prunktreppe model covers
the Glutling roster on open ground. Camera occlusion, stairs, smoke and chime audibility require
live play.


### Round 17, Gräben

The west trench had 151 HP across its five counted Gruslinge (including the elite), 170 HP
of automatic escorts and up to 76 HP of automatic wave enemies. The authored five keep their
151 HP, with a peak of two live at once and four game seconds before the next pair or elite.
The Baumagazin comparison has 480 HP in its Steinfresser stage and 170 HP in its Gruslinge stage.

In the same competent seeded headless run (seed 17, four balsams at 45 HP each before modifiers),
the old west trench dealt 11.6 HP over 11.9 s (0.97 HP/s). The staged trench dealt 0 HP over 12.1 s.
Both Baumagazin stages dealt 0 HP in this seed. This uses the shared combat simulation. The
playtest's run at 196 HP spent four balsams in 20 s and was knocked out. The headless run uses
the encounter fixture's 238 HP build and omits the story's Steinfraß clock.


### Round 18 Pikeur reinforcement pass

Twenty-four seeded competent runs used mandatory-route gear and the boss fight's guaranteed
balm floor. The HP column sums every distinct opponent's maximum HP, including summoned adds,
at the median of winning runs. Incoming damage per second uses the same winning runs.

| Encounter | Median enemy HP | Median seconds | Incoming HP/s | Balms |
| --- | ---: | ---: | ---: | ---: |
| Schuldbuch | 530 | 42.0 | 2.18 | 4 |
| Pikeur before | 700 | 42.0 | 1.61 | 3 |
| Pikeur after | 628 | 40.7 | 1.29 | 3 |
| Steinbrecher | 1,028 | 48.0 | 0.77 | 4 |

The Pikeur calls at most two Streuner per phase and fields at most two at once. Calls stop at
25% health, including the phase-change roar. The seeded fight is already between the other
bosses in incoming pressure, so the 12% departure and the reached-phase retry are retained.
The approach provides one of the three guaranteed balms earlier, before the fight starts.


### Round 22, Steinfresser on the marker route

The round-22 sitting was knocked out twice at the Baumagazin and once at the cache pair uphill,
and found the Steinbrecher easier than both. `tests/combat-steinfresser.test.ts` measures the three
Steinfresser encounters against the boss with the bots of `tests/combat-marker-bots.ts`: the real
`Player` walks in on key presses, the real `CombatSim` builds the group from the quest or cache
spawn, and a knockout goes through the game's own `knockOut`. Ten seeds per row.

- **good** sees 85 % of wind-ups and rings, rolls 0.3 s into a wind-up, waits for the blow before
  stepping back in, answers an intact crust with a Wuchthieb 70 % of the time, heals below 45 %.
- **hesitant** stands 4 s after contact, swings half as often, sees half the wind-ups and a third
  of the rings, rolls 0.5 s in and walks straight back, freezes 0.8 s when hit, tries the Wuchthieb
  on one crust in four, heals below 30 % after 1.5 s.
- **idle** presses nothing. **playtest** is the tester's bot (rolls the moment anything within 5 m
  winds up, walks straight back in, swings every 0.38 s, no eye for rings).

Levels are the floor the marker route has paid by then (the tour's grant, earlier main quests'
rewards and counted kills; no side quests, caches, codex cards or escorts): 5,506 XP at k4_2
(level 9), 5,906 at k4_4 (level 9), 6,388 at k4_5 and the boss (level 10). The sitting had level
9, 10 and 10. Staff: Bannkerben, no talents spent. Balsam: one at the Wachhäuser, none at the
Baumagazin and the cache before, one at the Baumagazin after, four at the boss. Damage counts
healing back in.

Before (base of this round):

| Fight | Lvl | Bot | Wins /10 | Knockouts /10 | Median win (s) | Median knockout (s) | Median damage | Won by 2nd try /10 |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| k4_2 Wachhäuser | 9 | good | 10 | 0 | 34.3 | – | 18 | 10 |
| k4_2 Wachhäuser | 9 | hesitant | 10 | 0 | 30.3 | – | 68 | 10 |
| k4_2 Wachhäuser | 9 | idle | 0 | 10 | – | 26.9 | 196 | 0 |
| k4_2 Wachhäuser | 9 | playtest | 10 | 0 | 25.2 | – | 78 | 10 |
| k4_4 Baumagazin | 9 | good | 10 | 0 | 47.1 | – | 0 | 10 |
| k4_4 Baumagazin | 9 | hesitant | 10 | 0 | 37.4 | – | 88 | 10 |
| k4_4 Baumagazin | 9 | idle | 0 | 10 | – | 25.4 | 196 | 0 |
| k4_4 Baumagazin | 9 | playtest | 9 | 1 | 28.5 | 41.2 | 126 | 10 |
| k4_5 cache pair | 10 | good | 10 | 0 | 46.9 | – | 0 | 10 |
| k4_5 cache pair | 10 | hesitant | 10 | 0 | 32.4 | – | 136 | 10 |
| k4_5 cache pair | 10 | idle | 0 | 10 | – | 23.6 | 208 | 0 |
| k4_5 cache pair | 10 | playtest | 7 | 3 | 28.8 | 39.6 | 157 | 10 |
| k4_6 Steinbrecher | 10 | good | 10 | 0 | 57.8 | – | 48 | 10 |
| k4_6 Steinbrecher | 10 | hesitant | 10 | 0 | 67.6 | – | 104 | 10 |
| k4_6 Steinbrecher | 10 | idle | 0 | 10 | – | 80.2 | 208 | 0 |
| k4_6 Steinbrecher | 10 | playtest | 10 | 0 | 50.4 | – | 128 | 10 |

The harness reproduces the direction of the sitting, not its count: the tester's bot loses one
Baumagazin run in ten and three at the cache pair, where the sitting lost two and one. The
clearest number is the still player: three Steinfresser knock one out in 25 s, the boss in 80 s.
The damage comes from the stomp's 4.5 m ring, two fists inside two seconds and the Steinschlag.

After:

| Fight | Lvl | Bot | Wins /10 | Knockouts /10 | Median win (s) | Median knockout (s) | Median damage | Won by 2nd try /10 |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| k4_2 Wachhäuser | 9 | good | 10 | 0 | 21.4 | – | 0 | 10 |
| k4_2 Wachhäuser | 9 | hesitant | 10 | 0 | 22.9 | – | 37 | 10 |
| k4_2 Wachhäuser | 9 | idle | 0 | 8 | – | 33.7 | 196 | 0 |
| k4_2 Wachhäuser | 9 | playtest | 10 | 0 | 23.7 | – | 90 | 10 |
| k4_4 Baumagazin | 9 | good | 10 | 0 | 28.5 | – | 14 | 10 |
| k4_4 Baumagazin | 9 | hesitant | 10 | 0 | 32 | – | 53 | 10 |
| k4_4 Baumagazin | 9 | idle | 0 | 10 | – | 30.9 | 196 | 0 |
| k4_4 Baumagazin | 9 | playtest | 10 | 0 | 22 | – | 74 | 10 |
| k4_5 cache pair | 10 | good | 10 | 0 | 8.5 | – | 0 | 10 |
| k4_5 cache pair | 10 | hesitant | 10 | 0 | 18.3 | – | 17 | 10 |
| k4_5 cache pair | 10 | idle | 0 | 10 | – | 35.6 | 208 | 0 |
| k4_5 cache pair | 10 | playtest | 10 | 0 | 16.3 | – | 18 | 10 |
| k4_6 Steinbrecher | 10 | good | 10 | 0 | 57.8 | – | 48 | 10 |
| k4_6 Steinbrecher | 10 | hesitant | 10 | 0 | 67.6 | – | 104 | 10 |
| k4_6 Steinbrecher | 10 | idle | 0 | 10 | – | 80.2 | 208 | 0 |
| k4_6 Steinbrecher | 10 | playtest | 10 | 0 | 50.4 | – | 128 | 10 |

What changed: Steinfresser blows land at least 2.4 s apart; the fist has a 2.8 s cooldown (2.4);
the stomp winds up for 1.4 s (1.1), reaches 3.8 m (4.5) and comes every 7 s (6); a Steinfresser
recovers for 1.3 s after a blow (0.7), which is the window the cracked look announces; the
Mauerbrecher has ×1.6 Lebenskraft (×1.9: 197 instead of 234 at the Baumagazin); cache and Pächter
Steinfresser are tier 2 (tier 4: 200 HP and 23 per fist each); the cache pair stands 27 m off the
marker route (2 m); a pack keeps its wounds through a knockout; one more Balsam at the Baumagazin.
The two idle Wachhäuser runs without a knockout ended with the Steinschlag undoing the last
Steinfresser. The model is flat open ground: the stockpile, the carts, the slope and the camera
are not in it, and neither bot uses an ability or a talent.


### Round 22, Prunktreppe

The four Glutlinge of the bonus objective stood at 1258.5/−1130: on the stair hall's north wall,
under the upper west landing, spread 1.6 m to both sides of the wall. With the pack rules they
brought a Raffschatten and a Scherbling and a second wave of three more Glutlinge, and the fight
is fought crouched under the smoke, where there is no roll. Same harness as above, level 8 (4,531
XP), Silberdraht, one Balsam, ten seeds, the player crouched:

| Roster | Bot | Wins /10 | Knockouts /10 | Median win (s) | Median damage |
| --- | --- | ---: | ---: | ---: | ---: |
| before: 4 Glutlinge + Raffschatten + Scherbling + wave of 3 | good | 8 | 2 | 24.1 | 128 |
| before | hesitant | 2 | 8 | 39.4 | 229 |
| after: 4 Glutlinge | good | 10 | 0 | 7.1 | 54 |
| after | hesitant | 10 | 0 | 18.2 | 67 |

The four now stand on the first metres of the central flight (1261.5/−1133.4, radius 1.3), in
sight of the door from the vestibule, with no escorts and no second wave. The walls, the stair and
the smoke are not in this model; `tests/combat-interior-fights.test.ts` checks the placement and
the walls on the real plan.



### Train 31 follow-up: reaching the Steinfresser opening

The roll travels 4.5 m in 0.35 s. An upright player walks at 3.2 m/s or sprints at
6.2 m/s. A minimum Wuchthieb takes 0.45 s to charge and 0.20 s to connect, reaching
3 m plus the target radius. Allow 0.35 s to recognize the opening. The table uses
3 m of centre-to-centre reach as a conservative bound and counts the whole roll
even if it starts before impact.

| Defence | Return to reach | Time from impact through reaction and Wuchthieb |
| --- | --- | --- |
| Roll back from the 2.6 m fist | 7.1 m to 3 m, sprint 0.66 s | 2.01 s |
| Roll sideways from the fist | 5.2 m to 3 m, sprint 0.36 s | 1.71 s |
| Walk out of the 3.8 m stomp | 4.7 m to 3 m, walk 0.53 s | 1.53 s |
| Stay in reach | No return needed | 1.00 s |
| Take the fist standing at 2.6 m | Up to 1.2 m knockback, then 0.8 m walking | Up to about 1.50 s |

The strike animation finishes 0.16 s after impact. The following recovery and
its visible crust tag now last 2.2 s. The backward-roll bot sees each close
wind-up, waits 0.35 s after recovery starts and sprints back into Wuchthieb
range. It landed in 2 of 121 windows before the change and 100 of 119 after
it, across the three regular marker-route fights. After the falling-stone correction the
same bot landed in 88 of 101 windows.

### Round 24 Steinbrecher opening

The hesitant marker follower won all ten first attempts. Median damage taken
by phase was 20, 36 and 50 HP. The first phase opens with a readable wind-up,
and the first Quaderwurf now names the bound dodge control. Damage, timing
and the Steinfresser profiles retain their previous values.
