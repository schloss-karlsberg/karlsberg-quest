# Karlsberg Quest — Action-RPG rework (living design spec)

> Version 1.0 · 2026-11-15 · Owner: schloss-karlsberg maintainers · Decision: PRD **D-008** (supersedes D-003 "no combat"
> and the "no XP" rule of PRD §6.1). Contracts: `src/systems/contracts.ts`, `src/rpg/types.ts`.
> This file is the source of truth for the rework; change it when you change the design.
>
> **Opening (since v0.7.0):** a new game starts with the **guided tour** ("Die Führung", no combat) and the first
> time travel at the Karlsbergquelle, which is the home base; every ending closes with a party. Concept and owner
> decisions: [`design/tour/README.md`](design/tour/README.md). The earlier surveyor framing (field station /
> Bauwagen, prologue "Vermessung") is retired; where this spec still names it, it is history (§14 log) or legacy
> code that TASK-007 removes.

**The owner's request (2026-11-15, verbatim):** "it should not that much 'quiz' things and no 'word
quizzes' or games in this. more like people give you a 'quest' and you need to go and collect some
things or 'kill' some things - like in wow or witcher. improve that - it should be a fun, action learn
role play game."

**In one sentence:** Karlsberg Quest becomes a dark first-person **action RPG** on the real LiDAR
terrain of the Karlsberg: ghosts of the court give you **quests**, you go into the land and its eras to
**fight spectral things, collect, find and escort**, and when you come back they **tell you the real,
sourced history** — which lands in your codex. Nobody ever asks you to fill in a blank.

Contents: [1 Pillars](#1-pillars) · [2 Core loop](#2-core-loop) · [3 Controls](#3-controls) ·
[4 Combat](#4-combat) · [5 Enemies](#5-enemies) · [6 Progression](#6-progression) ·
[7 Loot and collections](#7-loot-items-collections) · [8 Quests, Codex, history](#8-quests-codex-and-how-history-is-taught) ·
[9 Technical contract](#9-technical-contract) · [10 HUD layout](#10-hud-layout) ·
[11 Quest catalogue](#11-quest-catalogue) · [12 Removed / kept](#12-removed-and-kept) ·
[13 Tracks](#13-tracks-file-ownership-and-merge-order) · [14 Risks](#14-risks-and-open-questions)

---

## 1. Pillars

1. **The land remembers** (kept). The real 1 m LiDAR terrain is the world; every era is the same place
   seen again. Quests send you across it: the Ehrenhof, the Karlslust, the Apfelallee, the Baumagazin.
2. **People ask, you act.** Every task comes from a person (a ghost, Laub in the compass, Marlene the
   forester) with a reason. Objectives are verbs you *do*: bann, fight, collect, reach, listen, calm,
   escort, survive. No quizzes, no word games, no blank-filling, no multiple choice.
3. **Fights are short, readable and juicy.** Telegraphed attacks, a dodge with i-frames, the lantern's
   Bannlicht, hit-stop and knockback, spectral enemies that come apart in mist, sparks, ash and rising
   grit. Never blood, never gore, never a real person.
4. **History is the reward, not the test.** At turn-in the giver tells you what really happened, with
   sources; the codex card unlocks with its confidence label. Learning happens by playing, listening
   and reading.
5. **Grim truth, labelled fiction** (kept). Real cruelty, debt and destruction told plainly; the
   supernatural (and every enemy) is invented and says so.
6. **Dark world, warm home** (kept). The Karlsbergquelle as home base, Laub's dry voice, Marlene, the tour group and the party after the ending.

Tone rules (PRD §4.4) still apply in full; combat adds three:
- **No real person is ever an enemy.** Historical people (the duke, Mannlich, Pfeiffer, Landremont …)
  and real victims (the 1785 fireworks dead, unpaid workers, villagers) are never targets, never
  enemies, never "killed". The looters of 1793 are not enemies: the *Raffschatten* are greed given a
  shape, and Laub says so.
- **The animals of the menagerie are calmed or caught, never hurt.** Attacks pass through them.
- **Memorial places are no battlefields.** No spawns, no attacks, no fanfare at the Rondell (1785) or
  in the Festsaal (W5); `memorial:set` areas switch combat off.

## 2. Core loop

```mermaid
flowchart LR
    H[Karlsbergquelle / anchor<br/>home, safe, Laub] --> G[Talk to a giver<br/>! over the head]
    G --> Q[Quest accepted<br/>tracker + compass marker]
    Q --> X[Into the land and its eras<br/>walk, scan, Q era shift]
    X --> F[Fight · collect · find<br/>bann · calm · escort · survive]
    F -->|Lebenskraft 0| W[Wake at the anchor<br/>nothing lost]
    W --> X
    F --> T[Turn in<br/>? over the head]
    T --> R[XP · loot · upgrade<br/>+ the real history, told<br/>+ codex card]
    R --> L[Level up · talent ·<br/>survey skill opens a route]
    L --> G
```

A chapter is a **main chain** of 4–6 quests (the story beats, the set pieces, the wow moments) and
**2–4 side quests** that open while the chapter runs. A session: 20–40 min; a quest: 5–15 min.
Being undone costs nothing but the walk back (no lost progress, no lost items, enemies of an
unfinished group regain their strength).

### First court visit

The table briefing gives the invented identity and names the Duke’s permission rule before
the Musterung marker appears. Laub gives the held-letter instruction on the forecourt. The
stolen coat and admission give short receipts. The Schuldbuch tracker describes both openings,
using „Bannlicht · nach Hieb“ on narrow screens. A dodge call can take over routine radio at the
start of a wind-up. The HUD captions the attack when the radio is occupied.

## 3. Controls

The guided tour uses movement, conversation, sneaking and the phone camera. Marlene lends the
player the Messstab at the Weiher. Combat starts in Chapter 2; in the tour the Messstab already
cuts ferns and grass, and chestnuts can be thrown from the first one picked up (§7.1).

| Verb | Desktop (default, remappable) | Notes |
| --- | --- | --- |
| **Smartphone camera** (photo mode) | **N** | The viewfinder opens in any era and shows „Kein Netz“ in the past. Good photos taken in the present unlock codex cards. Photos give no XP. |
| Move / run / crouch / lie flat | WASD, Shift, C, X | Running costs **Atem** only while in combat |
| Look | Mouse; keyboard `,` `.` Bild↑ Bild↓ | |
| **Camera** | **Mouse wheel** zooms (1.8–8 m, kept in the save); **F5** switches over-the-shoulder ↔ first person (also in Einstellungen → Steuerung) | Third person is the default; the spirit view is always first person |
| **Ziel erfassen** (lock-on) | **Tab** or **middle mouse**: lock the best enemy in view, press again for the next, hold off / walk away (30 m) to release | Without a lock, swings snap to the nearest enemy within 7.5 m and ±70° (third person) |
| **Hieb** (light attack, 3-hit combo) | **LMB** or **K** | Shares LMB with the measuring tape: while measuring (3), LMB measures |
| **Wuchthieb** (heavy, charged) | **hold LMB / K** ≥ 0.45 s, release | Breaks armour, staggers; slows you while charging |
| **Ausweichen** (dodge roll, i-frames) | **Space** (+ direction) | Space still stands you up from crouch / prone and climbs while flying |
| **Bannlicht** (lantern flare) | **RMB** or **G** | Cone; stuns spectral enemies, makes Irrlichter hittable, scatters the pack |
| **Schnellgegenstand** (quick-use) | **H** | Kräuterbalsam by default. Choose the item in the Ausrüstung section. |
| **Kastanie werfen** (§7.1) | **F**: hold shows the arc and the landing ring, letting go throws; a tap throws at once | Needs a chestnut in the pack. Touch: the „Kastanie“ button in the thumb arc, shown with the count while there are chestnuts. |
| **Etwas sagen** | **J** (desktop only, no touch button) | A fun extra: the player character repeats one of his recorded lines, shuffled. Silent during dialogue, scenes, menus, photo mode and at memorial places; story speech cuts it off (`src/systems/say/`). |
| **Fähigkeiten** (abilities, §4.2): Ausfall · Erdstoß · Wirbel | **T** · **Z** (Y on a US layout) · **U** | Unlocked at levels 2 · 4 · 6; one row of free keys; a HUD slot each with a cooldown ring |
| Talk / examine / pick up / listen (hold) | **E** | Accept / turn in quests in the conversation |
| **Das Horn blasen** (Chapter 5, at the Zwinger) | **hold E** (touch: hold Aktion) | Three long notes, 2.2 s each. One long hold blows all three; a note let go early breaks off and is blown again (§11.4) |
| **Pause** | **Esc** or tap Pause | Aufgaben, Codex, Sammlungen (including Funde), Ausrüstung & Talente, Karte, Album and Kapitel. I opens Ausrüstung & Talente directly. |
| Lantern | L | |
| Era shift | Q (at an anchor), hold Q to return | Kept |
| Survey tools | **1** Geisterblick · **2** Relief (Shift+2 backwards, ^ off) · **3** Messen · **4** Röntgenblick · **5** Planblatt · **M** Karte | Open „Erkunden“ on touch. Relief cycles through the modes you’ve unlocked. |

Accessibility (ARCHITECTURE §5 contract, extended): `settings.reducedMotion` → no camera shake, no
roll camera tilt, shorter hit-stop, a brief steady beam from reflected Bannlicht, and a static
„Geblendet“ indicator for the debuff; `settings.reducedFlash` → no full-screen flashes from combat at
all, hit flashes are local and ≤ 25 %; telegraphs always use **shape + motion + sound + caption**, never
colour alone; `settings.soundIndicators` shows screen-edge arrows for off-screen attackers; gentle mode
(below) makes fights forgiving; every combat key is remappable; keyboard-only play works (K, G, H, T / Z / U).

## 4. Combat

Over the shoulder by default (camera track, 2026-11-19), first person as an option
(Einstellungen → Steuerung, F5). The player (§4.7) holds the **Messstab**
(an iron-shod ranging pole, right hand, upgraded through the campaign) with the
**lantern** on the belt; in first person both are the view model as before.

### 4.0 Camera and targeting (camera track, `src/player/camera.ts`, `src/systems/combat/targeting.ts`)

- **Spring arm:** pivot at the head, 0.62 m right shoulder offset, distance = wheel zoom (default
  3.6 m). It never sits inside a wall, a palace collider, a tree trunk (`forest.trunksNear`), under
  the terrain or above a room's ceiling (`world.ceilingAt`): it snaps in at once and eases back out.
  In reduced motion, it cuts outward once the boom sweep clears at the extended shoulder offset.
- **Fights:** aggro enemies within 16 m are written to `cameraHints.fight`; the arm pulls back and
  lifts until they fit in the frame (a boss adds its radius). With a wall or ridge behind the character
  the boom can end under 3 m (the tour's first fight at the Quelle headwall): outdoors the lens then rises up to
  1.1 m and the view tilts until the feet are in frame (`FIGHT_PIN_*`), so the character is never cropped.
  **Conversations:** the talking NPC's
  head (within 8 m) is `cameraHints.focus`; the view eases into an over-the-shoulder two-shot.
- **Lock-on:** Tab / middle mouse picks by distance + angle off the view (aggro and bosses first),
  a second press cycles, it breaks at 30 m or on death; the view is kept within ±26° of the target.
  A ground ring (`combat-target-ring`) marks the locked or soft target; swings, the heavy and
  abilities turn to it. Off-screen aggro enemies get chevrons on an ellipse around the character
  (`.kqc-around`, pulsing on a wind-up; none during staged beats).

### 4.1 Player resources

| Resource | Base | Per level | Regenerates |
| --- | --- | --- | --- |
| **Lebenskraft** (HP) | 100 | +12 | Out of combat after 6 s: 4 / s; fully at the home base (Karlsbergquelle) and at anchors |
| **Atem** (stamina) | 100 | +3 | 25 / s after 0.8 s without spending |
| **Bannlicht charges** | 2 | talents | 1 per 11 s (`bannRecharge`; 8 s until the combat variety pass) |

Atem costs: Hieb 10 · Wuchthieb 25 · Ausweichen 20 · running 8 / s (only while `combat:state
{inCombat:true}`). At 0 Atem you cannot swing, charge or run (`player.canSprint = false`) until it is back to 25;
the roll still comes out as a **stumble** (playtest round 10, `STUMBLE`: 2.5 m, i-frames 0.10–0.25 s, never
perfect, free, at most one per 1.1 s). A **perfect
dodge** gives 12 Atem back (combat variety pass: dodging a pack's rhythm well pays for itself).
Abilities cost Atem too: Ausfall 15 · Erdstoß 25 · Wirbel 28.

### 4.2 Moves

- **Hieb**: 3-hit combo (0.38 s each), 70° arc, 2.6 m reach (to the enemy's body: + its radius), soft aim
  assist towards the nearest enemy within 25° (gentle mode: 40°). Third hit ×1.4 damage and a knockback
  push. Playtest round 10 (`STEP_IN`): against its target (the locked or soft-aimed enemy, not a light)
  the Hieb **steps in** up to 1 m when the body is just out of reach and reaches 0.4 m further.
- **Input buffer** (playtest round 10, `INPUT_BUFFER`): an attack or dodge press is kept 0.25 s — through
  hit-stop, a swing's recovery or a roll still rolling — and fires as soon as it can. During an ability
  presses are dropped. A blocked input clears queued actions, and a refused ability leaves the
  current combo in place. Crossing eras ends the active move and keeps ability cooldowns.
  Knockout ends the active move. Continue clears unfinished actions and ability cooldowns while
  restoring saved vitals and encounter progress.
- **Wuchthieb**: hold 0.45–1.0 s (move speed ×0.5, `player.moveScale`), release for ×2.2 damage
  before talents, a big stagger and broken frontal armour on the Steinfresser. Bosses use their
  own armour and openings (§5.2).
  Losing pointer lock or browser focus cancels a dropped attack hold without spending Atem.
- **Cleave** (2026-11-16, playtest): a swing hits the nearest enemy in its arc fully and the next
  ones at 50 %, at most 2 (Hieb) / 3 (Wuchthieb) / 4 (Laubs Lot sweep) targets (`CLEAVE`, rules.ts).
- **Bosses** never skip a phase: one hit stops just under the next phase line, and a boss rising into
  its next phase (`roar`) cannot be hurt.
- **Ausweichen**: 0.35 s roll of ~4.5 m in the move direction (backwards without one) via
  `player.impulse()`; i-frames 0.08–0.33 s. A dodge in the last 0.15 s before a hit is a **perfect
  dodge** (slow-mo 0.25 s unless reduced motion; talent "Konterschritt": next hit ×2).
- **Bannlicht**: the lantern flares (lights it if it was dark — the pack will see you): a 60° / 9 m cone.
  Spectral enemies in it are **gebannt** (stunned, `bannStun` s), Irrlichter fall and become hittable,
  Mahnbriefe drop to the ground, boss weak points open (Schuldbuch's seal). **A tool, not a nuke**
  (combat variety pass, `BANN` in rules.ts): the flare itself does no damage; the first blow on a
  gebannt enemy deals ×1.3 and wakes it (an Irrlicht stays down for its stun); flared again within 8 s
  it is held half as long; a charge takes 11 s. It also **tears veils** (Nebelweberin), **breaks a
  Rufer's call**, and is **thrown back by an uncracked Scherbling** in the cone (1.5 s dazzle — no
  aim assist, no flare — and 6 damage).
- **Abilities** (combat variety pass, `SKILLS` in rules.ts; T / Z / U; a HUD slot each in the vitals
  dock with glyph, key and a conic cooldown ring that fills; gentle mode cooldowns ×0.8; while one
  runs you cannot swing, roll or flare):
  - **Ausfall** (level 2, 7 s, 15 Atem): a 0.3 s lunge of ~6.5 m (aim assist 35°, it carries you
    past the target): ×1.7 to everything in the line, staggers the first; invulnerable while lunging.
    For reaching a Rufer or a Nebelweberin and getting round a Foliant's board.
  - **Erdstoß** (level 4, 11 s, 25 Atem): the staff driven into the ground after 0.42 s: a 4.6 m shock
    ring, ×1.5 with falloff, staggers and knocks back, **breaks every guard and armour** it reaches;
    invulnerable around the impact. Two rings, dust, ember cracks, a deep boom.
  - **Wirbel** (level 6, 13 s, 28 Atem): three hits all round (3.3 m, ×0.85 each) over 0.95 s while you
    keep moving at 75 %; bolts within 2.6 m glance off (`deflect`). It emits
  `combat:bann`: the **hunt** scatters pack hounds in the cone for 4 s (they cannot be damaged — "Die
  Meute schlägt man nicht. Man entkommt ihr."), the **menagerie** jaguar retreats.
- **Schnellgegenstand** (H): drink / use in 0.6 s (can be interrupted by a hit).
- **Briefing hold** (round 14, R14-5; `BRIEFING_AFTER`, `BRIEFING_MAX` in combat/index.ts): a fight that
  opens while a story line is speaking (Laub explaining the Irrlichter at the Wachhaus) holds the ordinary
  enemies' attacks until 3 s after the full line's reading time, even if audio is still keeping the card
  open, or until the player attacks in any way (a swing, the
  Bannlicht, an ability, or any hit that lands, a chestnut included); at most 20 s per fight. Bosses keep their own reveal and award holds.

### 4.7 The player character (`src/player/avatar.ts`)

> The default avatar is now the authored MPFB player (`scripts/chars/mpfb`, `specs/player.json`), an ordinary
> visitor in a bright outdoor jacket (tour decision Q13). The paragraph below describes the earlier CC0 surveyor,
> still available as `?avatar=surveyor`.

A rigged CC0 Quaternius human (`public/assets/models/camera/surveyor.glb`) recoloured as a modern
surveyor: olive field jacket with a hi-vis orange vest panel, dark work trousers, boots, an orange
backpack; the brass lantern hangs on the left hip and is the hunt lantern's light origin; the
Messstab rides across the back and comes to hand in a fight. Upper and lower body blend apart:
idle / walk / run / sprint by real ground speed (strafe and back-pedal while locked on), the combo
as forehand – backhand – wide slash and the heavy from a full wind-up, scrubbed to the combat
timing; dodge roll, hit, death, interact and wave as full-body or upper-body actions. The crouch
is a pose over whatever clip plays (`CROUCH` in `src/player/avatar.ts`): the hips sink and each
knee bends as far as it takes to keep the foot where the clip put it (two-bone IK, `legBend.ts`),
with a lean at the waist and the head up, so idle and walk keep their foot plants (the CC0
surveyor, whose feet are not on its leg chain, leans and sinks). With the staff in hand the lean
is smaller, so the staff's shoe stays out of the ground. Prone lays the body forward. The body turns smoothly toward travel (or the target in a fight). Low tier
loads the same model (0.6 MB). `kq.avatar.state()` / `setMode()` for tests.

### 4.3 Feel ("juice")

| Effect | Light hit | Heavy hit / kill | Player hit | Reduced motion / flash |
| --- | --- | --- | --- | --- |
| Hit-stop (local: enemies + weapon freeze) | 60 ms | 110 ms | 80 ms | halved |
| Camera shake | 0.03 | 0.12 | 0.15 | off |
| Knockback (enemy) | 0.4 m | 2–3 m | player pushed 1.2 m | kept (no camera tilt) |
| Particles | mist puffs / sparks / grit by family | the dissolve (§5.3) | screen-edge frost vignette | fewer, no white flash |
| Sound (Web Audio, procedural) | dull wooden thock + family layer | crack + whoosh + dissolve | breath + heartbeat at < 30 % | — |
| Screen | — | — | vignette pulse | no full-screen flash |

Fun pass (2026-11-16): enemies **flinch** away from each staff hit (big bodies barely move), elites
stagger only on a Wuchthieb, every kill **pops** (a quick swell, a ring and a family-coloured spray)
before the dissolve; armour **clanks**. Below 25 % an elite **reels** (white double ring, a white
beating heart, „Gnadenstoß“ on its bar): one Wuchthieb then ends it — the **Gnadenstoß** (long hit-stop,
0.4 s slow motion, crack + bell; no slow motion with reduced motion).

Hit-stop never uses the global pause stack (`ctx.pause`): combat freezes its own simulation and
viewmodel for the duration. Optional floating damage numbers (handwritten, small): setting
"Schadenszahlen" (combat adds the row under "Spiel", default on).

Armour, guard, mirror glass and wards use a clank and a brief „Abgeprallt“ or the relevant guard
caption. Reduced hits use muted numbers. A weak-point hit has a diamond beside its number and an
extra low note. Numbers merge only with the same hit quality. Reduced motion keeps the damage
numbers still, skips the hit flashes and replaces the hit vignette with „Du wurdest getroffen.“
The dodge whoosh and „Ausgewichen“ distinguish a roll from the staff's impact and the damage breath.

### 4.4 Enemy telegraphs and AI

Every attack has a wind-up ≥ 0.5 s (`EnemyAttackDef.telegraph`, `TELEGRAPH_MIN`, unit-tested; 0.4 s until the balance round of 2026-11-20, docs/BALANCE.md) shown by **pose + glow +
sound + caption**; area attacks also draw a ground ring (decal) that fills up. States: idle / patrol →
notice (a short call, `enemy:aggro`) → approach → wind-up → strike → recover (the opening) → … →
**gebannt** (stunned) → undone. At most **two enemies attack at once** (token system); the others circle.
Groups leash to their spawn (`leash`, default 40 m, never under 15 m) and reset when the player leaves —
only after the leash (or a safe zone) has held for 4.5 s in a row (playtest round 10, `RESET`). No
healing on the way home; back home an enemy heals 10 % / s after 6 s, and quest, escort, wave and
prologue enemies keep their wounds; bosses still reset in full. Gentle mode:
telegraphs ×1.4, one attacker at a time, enemy HP ×0.75.

**Pack tactics (fun pass, `sim.ts`):**
- **Surround**: aggro'd non-boss enemies spread around the player by angular repulsion (`assignSlots`);
  flankers (Streuner, Raffschatten, Grusling) and elites lean to the player's back. Waiting enemies
  circle on their slot ring instead of queuing in front.
- **Rhythm**: besides the two tokens, a blow may only *land* ≥ 0.85 s after the previous one
  (1.3 s gentle) and wind-ups start ≥ 0.45–0.75 s apart, so a pack's blows come one after another and
  each can be read and dodged (unit-tested: no two blows within 0.5 s).
- **Steinfresser take turns** (playtest round 22): two Steinfresser blows land at least 2.4 s apart
  (`ATTACK_GAP.stoneLand`), the fist comes every 2.8 s, the stomp every 7 s with a 1.4 s wind-up and
  a 3.8 m ring, and after each blow the Steinfresser needs 2.2 s to pull its fist out of the ground
  (`STONE_RECOVER`). That recovery is the opening a Wuchthieb fits into (§5.1).
- **Inside the palace** (playtest round 22): while the player is in a room, the rooms' walls hold
  enemies as they hold the player (`SimWorld.wallAt`, the collider's probe at the enemy's own
  storey): no step, knock-back, blink, slip or body push goes through a wall, flyers included. An
  enemy keeps to the floor under its feet (`heightAt` with its height as the hint), a group
  declared in a room steps out on that room's floor (`roomFloor`), a spawn spot a wall stands in
  is pulled towards the group's centre (`clearSpot`), and reinforcements out of the fog rise on the
  player's floor with no wall between. An idle enemy does not notice the player through a wall
  (`inSight`, five looks a second), and a bolt ends at a wall. A bar is hidden while a wall stands
  between the lens and its enemy (checked five times a second per enemy, `barInSight`).
- **Retreat and return**: hit-and-run kinds (Streuner, Mahnbrief, Raffschatten, Nebelling) back off for
  0.55–0.95 s after ~60 % of their strikes and come back from a shifted angle.
- **Alert**: one member noticing you wakes the whole pack and its escort; the elite calls („Der
  Leithund führt sie an!“).
- **Kiting**: the Nebelweber and Irrlichter keep their distance; the Nebelweber slips ~8.5 m away when
  you close to 4 m (once every 6–8 s).
- **Raffschatten** run once per life, for at most 1.4 s, then turn and fight.
- **Bosses** keep a stand-off matched to their size and are untouchable during their reveal (§5.2).

### 4.5 Being undone, waking up

Lebenskraft 0 → `player:died` → `player:caught {by:'combat'}` → the story's curtain ("Der Nebel hat
dich niedergeworfen.") → wake at the beat's `wake` place / the chapter checkpoint (as for the pack). The wake opens on a
level third-person view with the smoothing settled and the player's chosen zoom kept
(`Player.resetView`, round thirteen R13-9).
Quest progress, items and XP carry through a knockout. Only surviving encounter members can
rematerialise after a knockout or era shift. A pack of two or more that was being fought keeps its
wounds through a knockout for the rest of the session (`CombatSim.knockOut`, playtest round 22: a
234 HP Mauerbrecher stood up whole three times): the survivors return with the Lebenskraft they
were left with, an elite also with its rage or its Gnadenstoß mark. The wounds are not in the
save, so Continue starts the survivors whole with the saved kills. Single enemies and packs the
player merely walked away from return at full health.
Bosses rematerialise at the start of the recorded phase after a knockout or era return. Continue
restores primary kills and boss phases from the save and skips a reveal the player already saw.
The main-route encounters top up Kräuterbalsam once per boss, to four for the Schuldbuch, three for
the Pikeur, two for the Strohmann and four for the Steinbrecher. Oil pauses during conversations,
cinematics and boss fights. Ambient remarks leave it running. On a boss knockout the player wakes with at least the
Balsam they held on engagement. The attempt inventory baseline lasts for that session. The marker
points to the return anchor in the present, then to the encounter after the shift.
Fixed escort and second-wave defeats carry through Continue using the existing save flags.
Older saves keep the encounter progress they recorded.

### 4.6 Where fighting happens — and where not

- Combat is on in every era, but **enemies only exist where content spawns them** (quest objectives,
  story `enemy` actions, ambient groups declared by chapters). The present (today) is calm by default.
  Removing an encounter also clears its airborne attacks and their landing warnings.
- **Safe zones** (no spawns, attacks do nothing, enemies leash out after 4.5 s): the home at the Karlsbergquelle (r 40 m; until tour WP-01 the field station),
  memorials (`memorial:set`), conversations, NPC talk radius (6 m), and `flags['combat.disabled']`
  (story sets it, e.g. the finale W8 and the endings).
- **The hunt (die Meute) stays a threat, not a fight**: stealth, chases, par force, the drive and the
  finale keep their rules. The Bannlicht scatters hounds for a breather; that's all. The fightable
  hounds are the **Streuner** (strays).
- **Fire and Steinfraß** (fx) stay timers; combat adds enemies inside them (Glutlinge, Steinfresser).
- **The finale W8 is deliberately not a fight**: you lie down and light the lantern. The Messstab
  stays lowered ("Du hebst den Stab nicht."). The one battle you win by not fighting.
- **Court zones vs service zones (1789, "Unauffällig", `src/systems/court`, docs/IDEAS-ROUND11.md §2.6):**
  the court zones (`court.orangerie`, the teaching zone, tells ×0.6; `court.ehrenhof` east of the gitter
  plus the rooms of KB-B01/B02/B03/B06, ×1, ×0.5 once `court.admitted`; data in `court/zones.ts`) are
  watched, not fought in: a blow, a lock-on or a Wuchthieb charge where a watcher sees you is a tell
  (a blow is instant "Aufgefallen"), and being caught there is a lossless escort to the zone's exit (no
  damage, oil, XP or era change; never `player:caught`). Fights stay in the **service zones** with no
  checks: Küchenhof, Bauplatz, Ladehof, Jägerhaus yard, Zwinger, the woods, the Karlslust. Guards are
  people: not targetable. Content keeps spectral spawns out of court zones.

## 5. Enemies

All invented, all spectral, all with German names. Data: `src/rpg/enemies.ts` (ids are a contract).

### 5.1 Roster

| Id | Name | Era(s) | Role | Weakness / counter | Undone as |
| --- | --- | --- | --- | --- | --- |
| `nebelling` | Nebelling | today (tutorial), 1789, 1793-02, 1796 | slow trash, lunges | anything; teaches attack + dodge | mist |
| `irrlicht` | Irrlicht | today dusk, 1789 night, 1793-02 | floats, blinks, cold spark bolts | **immune until Bannlicht**, then falls | sparks |
| `streuner` | Streuner (stray hound of the pack) | 1789 night, 1793-02, 1793-07, 1796 | fast, flanks, pounces (crouch-growl-eye-flare) | dodge the pounce, hit the recovery; Bannlicht staggers | lies down, eyes go out, smoke |
| `mahnbrief` | Mahnbrief (unpaid decree) | 1789, 1793-02 | swarms, paper-cut swoops | Bannlicht drops them | paper → grey flakes |
| `raffschatten` | Raffschatten (greed shade) | 1793-07 | carries a sack, flees, fights when cornered | corner it; drops what it grabbed | ash |
| `glutling` | Glutling | 1793-07 (burning rooms, Ehrenhof) | leaps, swells, bursts | kill before it swells / dodge the burst | sparks |
| `grusling` | Grusling | 1796 | crumb swarm from robbed-out trenches | sweep (Wuchthieb, Laubs Lot) | grit rising upward |
| `steinfresser` | Steinfresser | 1796 | slow, frontal armour, ground slam; they take turns | Wuchthieb breaks the crust; hit the back. **The crust shows on the body** (round 22, `crustState`): *closed* = pale slabs over chest, belly and shoulders, bar tag „Kruste“; *cracked* = for 2.2 s after its own blow, while it reels or is held by the Bannlicht, the seams across the chest slab are lit pale gold and it stays bent over its fist, tag „Riss – Wuchthieb!“ (the wind-up is the raised fist and the ember tell, a different pose and colour); *broken* = for 6 s after a Wuchthieb the slabs are gone, the dark rock and the bare glowing heart show, tag „Kruste gebrochen“ and the caption „Die Kruste ist gebrochen – jetzt trifft jeder Hieb.“ No pulse carries any of it, so reduced motion and reduced flash see the same three looks | grit rising upward (W7) |
| `nebelweber` | Nebelweber (fun pass) | 1789, 1793-02, 1793-07, 1796 (escort only) | **caster**: keeps 8–16 m away, spins a slow *Frostkugel* that lands where you stood (landing ring) and quick *Eisnadeln*; slips away when you close in; lays a **Schleier** on up to 3 of its pack within 10 m (9 s, blows ×0.25; pip tag „Schleier“) | run it down between casts, dodge sideways off the ring; the **Bannlicht tears the veil** | mist |
| `foliant` | Foliant (combat variety pass) | 1789, 1793-02 (escort) | **front blocker**: carries its board before it — a light blow from the front bounces off (6 Atem, „Deckung“ tag), it turns slowly; *Zuklappen* and a short *Rammen* lunge | a **Wuchthieb** or the **Erdstoß** breaks the guard (5 s, ×1.25, staggers); **from the side or back** ×1.15; hit it while it swings (the board is open) | paper |
| `scherbling` | Scherbling (combat variety pass) | 1793-07, 1796 (escort) | **mirror**: hovering shards, a splinter fan and a splinter ring; **throws the Bannlicht back** (dazzle + 6) while uncracked, blows on it ×0.6 („Spiegel“) | a Wuchthieb or the Erdstoß **cracks** it (then ×1.3 and the flare works); never flare with it in the cone | sparks |
| `rufer` | Rufer (combat variety pass) | 1793-02, 1796 (escort) | **summoner**: keeps 6–12 m off and **calls** one of the small fry out of the fog on the far side (1.5 s wind-up, every 8 s, at most 2 about; called ones give no XP) | **prioritise**: any blow or the Bannlicht during the call breaks it; the Ausfall reaches it | smoke |

### 5.2 Bosses (one per chapter, the finale excepted)

| Chapter | Boss | Arena | Phases | Mechanic | Ends with |
| --- | --- | --- | --- | --- | --- |
| 1 | **Das Schuldbuch** (`schuldbuch`) — a ledger as big as a door with the ducal seal for a heart | Bauplatz at the gallery's east end, 1789 dusk (1276/−1228) | 3 | page-slam rings, summons Mahnbriefe, seal bolts; the **Bannlicht breaks the seal open** (5.5 s window) | pages scatter in the wind; Matthes' Lohnzettel drops |
| 2 | **Der Pikeur** (`pikeur`) — the faceless rider | the Karlsbergweiher dam, 1793-02 night (819/−875), end of the par force | 3 | charges along the dam (horse rears + horn = telegraph), whip, calls Streuner; he **cannot cross running water**: lure his charge onto the overflow and he balks (stagger) | he is **not defeated**: he blows "verloren" and rides into the fog (he returns in Ch. 4 as Jost) |
| 3 | **Der Strohmann** (`strohmann`) — the straw of the hundred wagons, risen with arms | Ehrenhof straw carts, 1793-07 dusk (1210/−1114), before the torch | 3 | flail sweeps, spark rain (glowing ground rings), Glutlinge; soft at the back where the bundles are tied | collapses into ash and smoke — the fire still comes (history doesn't change) |
| 4 | **Der Steinbrecher** (`steinbrecher`) — a giant of robbed-out blocks | Ehrenhof as stone yard, 1796 (1216/−1114) | 3 | block throws, quake rings, Gruslinge; hits on the joints knock blocks loose that **fly west towards Homburg** | falls apart into the empty court → the Steinfraß (W7) takes over |
| Finale | — (W8: lie down, light the lantern) | Zwinger, today night | — | no fight; combat is disabled | the hounds lie down |

**Decisions the owner can reverse**

- A boss holds its facing after a damaging attack resolves. The opening lasts **3.2 / 2.7 / 2.2 s**
  by phase. A full roll against the same attack in its last **0.32 s**, or a roll that evades its
  damage, adds **1.2 s**. The opening starts when the dash or projectile finishes. Melee reach
  rings disappear on impact. Summons leave the boss in ordinary recovery. A new phase ends the
  preceding opening and begins with a roar.
- A steady, outlined white diamond over the boss, the same shape in the boss bar, an ascending
  two-note sound and a caption signal the opening. The bar reads „Siegel offen“, „Deckung offen“,
  „Knoten frei“ or „Fugen frei“. Any angle deals weak-point damage during that window. Both
  diamond cues work in reduced motion and the message uses the existing caption channel.
- During a closed window the frontal light/heavy factors are **0.30 / 0.50** for the Schuldbuch
  (its seal holds from any angle), **0.45 / 0.65** for the Pikeur, **0.35 / 0.55** for the
  Strohmann and **0.25 / 0.35** for the Steinbrecher. The opening factor is **×1.25** except
  the Strohmann's **×1.1**. The Strohmann's rear and Steinbrecher's joints still give **×1.6**
  and **×1.3** respectively outside the opening. Bannlicht opens the seal for **5.5 s**.
- Phase two mixes ranged attacks or spark rain into the close attack rotation as well as calling
  reinforcements. Phase three builds on that pattern with quicker cooldowns, larger fans and ring
  groups where applicable, and Pikeur charges from beyond **4.6 m** instead of **7 m**. The
  Schuldbuch's seal fan lands at most one hit per cast. The Strohmann's sweep and rain wind-ups
  last **1.25 s** and **1.4 s**. The sweep has a **5 s** base cooldown. Boss HP is 390, 520,
  560 and 900.
- Two reduced hits prompt „Weich dem Angriff aus, dann schlag zu, sobald die Raute erscheint.“
  The Schuldbuch gets „Weich aus, dann triff das offene Siegel. Bannlicht öffnet es auch.“
  Active Bullet-Time adds „Bullet-Time hilft beim Timing.“ The game checkpoints the existing flags
  when Laub gives the lesson or the player first lands a hit during an opening.
  The first opening of the first boss the player meets also gives the lesson once, even before any
  hit (`combat.bossOpeningTaught`, round ten), so a player who hits the opening by luck still hears
  the rule; later bosses teach only after glancing hits. Laub never cuts into her own line for
  it: while a line is spoken, the lesson waits for the next opening with nobody speaking (round
  eleven retest). A waiting lesson is not marked as taught, so a wipe or Continue before that
  opening still gives it. Her lesson counts as taught (and is checkpointed) only once her line has
  been up long enough to read (2.2 s of game time, the dialogue card's read minimum), so a save
  and load in the middle of it, or a knockout or another speaker cutting it short, gives it again
  (round thirteen). The Bullet-Time sentence appears only under `?manual` / the pilot's bullet time.
- The marker-route check uses open ground, earned gear and unspent talents. Across the 50 fixed
  seeds per fight, the novice wins within three tries and the competent profile wins first try.
  The second phase introduces an attack in every boss trial. The three Küchenhof fights, the
  Prunktreppe and both Steinfresser groups meet the win targets with their current numbers. See [BALANCE.md](BALANCE.md).

**Reveal (fun pass):** the first time a boss engages you in a save it **reveals itself** for 2.6 s
(`BOSS_INTRO`, state `intro`): it rises, throws up its arms and flares; the view turns to it and pulls
back a little (eased in and out; off with reduced motion); a title card in the lower third —
„DER PIKEUR — Herr der Meute“, „DAS SCHULDBUCH — Was niemand bezahlt hat“, „DER STROHMANN — Das
Feuer, das noch kommt“, „DER STEINBRECHER — Was von den Mauern blieb“ — and a music sting (two drum
blows under a low minor brass chord, a root per boss). Nobody can hurt anybody during the reveal.
A reset boss (after a catch) comes straight at you.

**Death:** 1.4 s at 0.3× speed (not with reduced motion), a ring running 14 m over the ground, a storm
of its own matter, a column of pale light and a **loot fountain** of golden glints; a long falling
chord. The caption „… – bezwungen.“ (not for the Pikeur, who leaves).

**Models (procedural, `bodies.ts`):** the Pikeur rides a black ghost horse with a trotting gait, pale
ghost-fire mane and tail, a tricorn rider with ember eyes, a brass horn loop and the whip, two hounds
trotting at heel; the Schuldbuch is a floating ledger with brass-cornered covers, pages that turn,
ribbons, an octagonal glowing seal and orbiting scraps; the Strohmann is a striding giant of bound
sheaves (≈ 5.7 m) with a crown of straw, **real flame particles** licking from head, shoulders and
flails, and a soft glowing back; the Steinbrecher strides on separate legs with knees, a chest plate,
elbows and fists, hot joints only at back and sides. Slabs near the lens dither away (the camera is
never inside a boss).

### 5.3 Rules for enemies

- **Dissolve, never die**: `DissolveStyle` mist / sparks / smoke / ash / paper / grit-rising / fade.
  Kill feedback is the dissolve + sound + XP number, never a body, never blood, never a scream of pain.
- **No humans**: shades and figures are faceless; no enemy wears a uniform of a real army, no
  national symbols; no enemy has the shape of a victim.
- **Readable at 30–60 m in fog** (like the pack): silhouettes + ember eyes / glow cores pierce fog.
- **Notes are labelled fiction** (`note_de` ends with "(Fiktion)", unit-tested); the journal's bestiary
  page shows them.
- **Paper and mist pull together once** (playtest round 10, `canReform` / `reforms` in sim.ts): a
  Nebelling or Mahnbrief of tier ≥ 1 (pack, escort or wave; not elites, bosses, a boss's summons or
  the prologue's tier-0 ones) emptied by a lone Hieb (the first of a chain) comes back once at 40 %
  after a stagger. Two Hiebe in a row (the 2nd or 3rd of a chain), a Wuchthieb, an ability, or a blow
  on one the Bannlicht has touched (now or before) undo it. Its bar says „formt sich neu“ from half
  strength while it still can; the reform shows a puff, an inward ring and the word „Formt sich
  neu!“; the first one per kind is a pinned lesson caption (shown even with subtitles off); the
  bestiary notes say it too.

### 5.4 Difficulty tiers

`tier` 1–4 = chapter 1–4; a quest spawn without its own `tier` takes its chapter's (`CHAPTER_TIER`,
quests/logic.ts: prolog 1, k1 1, k2 2, k3 3, k4 4; bosses keep tier 1, their HP is tuned per boss;
`tier: 0` = 60 %, the prologue's first Nebelling). Enemy HP × (1 + 0.45 (tier − 1)), damage ×
(1 + 0.15 (tier − 1)) (2026-11-16: until then every quest spawn ran at tier 1 and the playtests found
regular fights trivial; `tests/combat-balance.test.ts` keeps a non-dodging bot honest). The player's
level curve (§6) keeps pace; side quests are optional XP.

### 5.5 Packs, elites, escorts (fun pass, `src/systems/combat/packs.ts`)

A group of **three or more** in the past (not today, not a boss) is a pack:
- its last member is the **elite** (`ELITES` in `src/rpg/enemies.ts`): a name over its bar, an ember
  halo on the ground, three circling motes, tinted eyes, ×1.9–2.4 HP, ×1.2–1.3 damage, ×3 XP, bigger,
  and one **extra move** — Nebelmutter (Frosthauch ring), Sumpflicht (spark fan), **Leithund**
  (*Hetzjagd* charge), Pfändungsbefehl (seal throw), Goldraffer (gold whirl ring), Glutkern (spark
  spit), Grusvater (grit blast ring), Mauerbrecher (thrown block with landing ring), Nebelspinnerin
  (frost ring). An elite turns **rasend** at 50 % (cooldowns ×0.7) and **reels** at 25 % (Gnadenstoß,
  §4.3). Once undone it stays undone (`EnemyGroupState.eliteDown`, saved).
- it brings an **escort** of other kinds (mixed groups; combat variety pass in bold): Nebelinge + a
  Nebelweber (**+ a Foliant** in 1789 / 1793-02), Irrlichter + 2–3 Nebelinge, Streuner by era (1789 3
  Mahnbriefe **+ a Foliant**; 1793-02 a Nebelling, a Mahnbrief **+ a Rufer**; 1793-07 a Raffschatten **+
  a Scherbling**; 1796 2 Gruslinge **+ a Rufer**), Mahnbriefe **+ a Foliant** (+ a Nebelweber from four),
  Raffschatten + 2 Glutlinge **+ a Scherbling** (+ a Nebelweber from four), Glutlinge + a Raffschatten
  **+ a Scherbling**, Gruslinge + a Nebelweber **+ a Rufer**, Steinfresser + 3–4 Gruslinge **+ a Rufer**. Escorts live in the group
  `<group>+escort`, never count for the group or a kill objective (they give XP), and drift off into
  the fog 1.1 s after their pack is gone. `kq.combat.kill(group)` takes the escort too.

- **Second wave** (combat variety pass, `waveOf` / `WAVE`): a pack fight gets reinforcements once —
  12 s in or at its first kill, announced 1.8 s ahead at a point 10.5 m from you on the side away
  from the pack (a fog column, a low call, the caption „Da kommen mehr – von hinten!“ and an edge
  arrow), then they rise out of the ground. 1789 Streuner: a hound + 2 Mahnbriefe; 1793-02: 2
  Nebelinge + a Mahnbrief; later Streuner: a hound + 2 Nebelinge; Nebelinge / Irrlichter: 2 Nebelinge;
  Mahnbriefe 3; Raffschatten: one + 2 Glutlinge; Glutlinge 3; Gruslinge 4; Steinfresser: one + 2
  Gruslinge. Wave members are escorts (no objective credit, XP yes).
- **Per-fight overrides** (playtest round 5): a quest or story spawn may set `escorts` and `wave`
  (`[{kind, n}]`, `[]` = none), `aggro` (the group comes at you at once — an ambush) and `veiled`
  (a ward only the Bannlicht lifts); a story spawn may set `near` (spawn that many metres from you,
  towards x / z). Hounds fight with hounds. The K3 basket thieves are
  Raffschatten only. A boss that reached phase 2 or 3 resumes there after a death
  (`EnemyGroupState.bossPhase`), and big bosses (radius ≥ 2.5) keep you 1.4 m off their body.
- **Cache guards beside the marker route** (playtest round 22): Steinfresser guarding a cache
  stand at tier 2 at most (`cacheGuardTier`), like the marker route's own, and the three 1796
  caches the marker's line passed within 2–10 m of (`poi.k4-west.1`, `poi.k4-hinauf.2`,
  `poi.k4-standpunkt.1`) stand 27–36 m off it, outside what the guards and their escorts notice
  (`ROUTE_CACHES`; `tests/travel-cache-margin.test.ts` walks the real marker legs). A cache fight
  is something the player turns off the path for. The Tour grants and equips the Messstab, and
  weapons stay in the pack through subsequent chapters. The Pächter's three Steinfresser are tier 2 too.
- **Era hazards** (`hazardOf` / `HAZARD`): in a pack fight, every 6.5 s: **1793-07 Glut** — two 2.3 m
  rings fill for 1.4 s with embers falling into them, then burn (10 to you, 30 % of their HP to
  enemies, elites half); **1796 Steinschlag** — one 2.1 m ring for 1.5 s, a dressed block falls onto
  it (14, 45 %). The second fire ring targets an enemy from the triggering pack. Enemies from
  other packs can also take damage if they enter a ring.
  In 1796, a player hit starts the falling-stone hazard for that fight. Stones can hurt the
  engaged pack, and a one-time caption explains how to lure it into the ring. Player damage
  requires a clear view of the landing marker for at least one continuous second. A directional
  cue warns of a landing behind the camera. Removing the pack cancels its warning rings, any falling stone and the
  pending damage. Other encounters keep their attacks.

**Balance (`tests/combat-balance.test.ts`, bots in `tests/combat-bots.ts`):** per chapter, at the
intended build (§6), a standard encounter (prologue 4 Nebelinge today; K1 3 Streuner 1789; K2 4
Streuner 1793-02 tier 2; K3 4 Raffschatten tier 3; K4 3 Steinfresser tier 4 — each with its elite,
escort, second wave and the era's hazards from K1 on):
- the **tank** (stands, swings, never dodges) loses ≥ 40 % Lebenskraft (≥ 20 % in the prologue) or is
  undone;
- the **masher** (runs at the nearest, hammers the attack, flares whenever it can, never dodges, no
  abilities) takes **≥ 15 s** (≥ 12 s in the prologue) and loses **≥ 40 %** or is undone — from K2 on
  it usually goes down;
- the **skilled** bot (rolls out of telegraphs and hazard rings, backs off when winded, Rufer and
  Nebelweberin first, Wuchthieb on guards, mirrors and armour, flares only for veils, Irrlichter or
  three in the cone and never into an uncracked mirror, Ausfall / Erdstoß / Wirbel when they pay) wins
  every one with **more than a third** of its Lebenskraft in **18–75 s** (measured 2026-11-17:
  prologue 45 s, K1 66 s, K2 29 s, K3 37 s, K4 27 s; it loses 8–52 %).
- Gentle mode: the masher clears K2 and the tank survives it.
- **Per content encounter** (round 5, `tests/combat-encounters.ts` reads every quest and story
  spawn): in each chapter's first fight the masher lives with ≥ 10 % and the skilled bot wins in
  ≤ 50 s; in every regular fight the skilled bot wins with a third of its Lebenskraft in ≤ 75 s;
  Irrlicht pairs last ≥ 12 s. At the Chapter 2 and 3 opening builds, a masher keeps at least 18 %
  in the staged Registratur and Raureif fights. Earlier measurements for the unchanged encounters
  were 77 % (K3 Nachmittag), 67 % (K4 Karren); the prologue's first fight is meant to be lost by a
  masher; the Enge 36–40 %; Irrlicht pairs about 18 s.

## 6. Progression

### 6.1 XP and levels (1–12)

Total XP to reach level n (`LEVEL_XP` in `src/rpg/stats.ts`): 0 · 150 · 400 · 750 · 1200 · 1800 · 2600 ·
3600 · 4800 · 6200 · 7800 · 9600. Targets: end of prologue L3, Ch. 1 L5–6, Ch. 2 L7–8, Ch. 3 L9–10,
Ch. 4 L11–12 with side quests (main only ≈ L10–11).

| Source | XP |
| --- | --- |
| Main quest | 150–800 (Ch. 4 finale 800) |
| Side quest | 100–300 |
| Bonus objective | 20–60 |
| Enemy | 4–30; boss 200–400 |
| New codex card (from echoes, examined documents, quests) | 10 |
| Collection complete | 100–200 |

Level up: +12 Lebenskraft, +3 Atem, +4 % damage, **1 talent point**, a stamp card ("Stufe 4") with a
chime (no flash). From level 6: a second charm slot. Mirrored as `flags['rpg.level']`.

### 6.2 Talents (`TALENTS` in `src/rpg/stats.ts`)

Three short branches, 11 points over the campaign, respec free at the home base (the Karlsbergquelle since tour WP-02):

| Stab (staff) | Laterne (lantern) | Feldbuch (field book) |
| --- | --- | --- |
| Wucht (3): heavy ×+0.25 | Weites Licht (2): +2 m, +10° | Spürsinn (2): collectibles on the compass within 40/80 m |
| Der dritte Hieb (1): combo finisher staggers | Lange Glut (2): recharge ×0.85 | Kräuterkunde (2): healing ×1.2, +5 % loot |
| Standfest (2): +15 HP | Lichtkreis (1): +1 charge, stun ×1.3 | Langer Atem (2): stamina costs ×0.88, +10 Atem |
| Konterschritt (1): perfect dodge → next hit ×2 | Laternenwärme (1): heal on banishing | Gedächtnis (1): XP ×1.1 |

### 6.3 The Messstab and charms

Marlene lends the first staff during the tour. Quests upgrade it through four further stages.

| Stage | Item | From | Damage |
| --- | --- | --- | --- |
| I | Messstab (Eschenstab) `item.stab.esche` | Marlene’s loan at the Weiher (tour beat `t13`), with a pickup notice | 12 |
| II | mit Eisenbeschlag `item.stab.eisen` | Ch. 1 "Matthes' Lohn" (Hanne) | 16 |
| III | mit Silberdraht `item.stab.silber` | Ch. 2 "Die Parforcejagd" | 19 ×1.15 |
| IV | mit Bannkerben `item.stab.bann` | Ch. 3 "Die Hunde los" (Jost) | 23 ×1.2 |
| V | mit Laubs Lot `item.stab.lot` (heavy = sweep) | Ch. 4 "Der Steinplatz" | 26 ×1.25 |

**Charms** (1 slot, 2 from L6): Solls Rechenpfennig (+loot), Josts Hundemarke (−8 % damage taken),
Kasuarfeder (cheaper dodge), Matthes' Zeichen (cheaper Atem), and **the object you saved from the
Festsaal**: Türgriff (stagger), Dukat (XP), Uhr (Bannlicht recharge) — or nothing, by choice.

### 6.4 Survey skills become quest rewards that open routes

The tour and quests grant survey skills (`skill:grant`, unlock cards and Laub’s remarks).

| Skill | Granted by (quest) | Opens |
| --- | --- | --- |
| Relief 1–3 | Tour exit (`t18` grants tier 3) | wall lines, Hohlweg, pits; hidden side-quest spots |
| Kartograf 1 | Tour exit (beat `t18`) | map 1840 (M) |
| Kartograf 2 | Ch. 1 "Die Karlslust bei Nacht" | map 1935; the Torhaus anchor → Ch. 2 |
| Kartograf 3 (Messen, 3) | Ch. 2 "Die Parforcejagd" | measuring; bonus objective in the gallery (Ch. 3) |
| Spurenleser 1–2 | Ch. 1 "Tausend Hunde" (Jost), Ch. 2 "Die Spur im Raureif" | horn meanings; pack routes (stealth stretches) |
| Baumeister 1–2 | Ch. 3 "Das graue Buch" | room names, confidence view |
| Röntgenblick | Ch. 3 "Die Hunde los" | point cloud: Grusling burrows and hidden stones in Ch. 4 |

## 7. Loot, items, collections

- **No currency** (PRD: no shop, no grind). Loot is consumables, lore and quest items.
- **Consumables** (`src/rpg/items.ts`): Kräuterbalsam (heal 45), Riechsalz (Atem), Lampenöl (lights
  the lantern, adds half a tank up to capacity and restores up to two Bannlicht charges), Kalkstaub
  (thrown: stuns spectral enemies in 6 m — "Das sind Kalköfen"). Stack 5–9. Successful use from
  Ausrüstung or the quick slot checkpoints the consumed item and its effects together (Kalkstaub,
  whose stun lasts only for the running fight, saves on the regular autosave interval). Quick-use
  presses act during active play. A conversation, a cinematic and knockout block both ways of using
  a consumable; Laub's radio lines do not (they play during fights). Gear still allows deliberate
  use during Pause.
- **Loot numbers (progression track, 2026-11-16)**: tables retuned so a small enemy drops about every
  third kill (`loot.klein` balsam 22 % / oil 10 % / salts 6 %, `loot.licht`, `loot.raff`, `loot.stein`
  raised, `loot.boss` adds a Kalkstaub); every empty roll in a row adds +6 % to the next (at most
  +30 %), so a dry streak never lasts. Rolls are seeded (enemy id + drop counter): a reload does not
  re-roll. `tests/rpg-contracts.test.ts` needed no change (level curve, talents and `deriveStats`
  untouched).
- **Additive type changes (progression track)**: `ProgressionSlice` gained the optional `codexXp`
  (facts that already paid +10 XP), `placed` (world pickups by id, persisted), `drops` (loot seed
  counter) and `dry` (empty rolls in a row); new `PlacedPickup` (the `loot:place` payload + `drop`).
  `src/rpg/items.ts` adds `lootTable()` / `collectionDef()`, `src/rpg/stats.ts` adds `talentDef()`,
  `talentBlock()`, `spentPoints()`, `weaponPower()`. No contract event changed.
- **Drops**: enemy `loot` tables roll on `enemy:killed`; drops appear as **glowing pickups** (warm
  core + slow bob + motes, era-tinted, visible through fog to 40 m; E or walking over picks up).
  `loot:drop` → `loot:place` → `item:pickup`. Boss summons yield no loot because they can recur
  throughout the fight while the oil clock is held.
- **Quest items**: placed by `collect` objectives (`place`) or dropped (`drop`), declared in the
  chapter's quest file (`items`, ids `item.<chapter>.<name>`).
- **Collections** (Pause → Sammlungen, sets in `COLLECTIONS`, members declared by quest files
  with `set`): **Seiten der Chronik** (one page per chapter — the narrative spine, now literal
  pickups), **Die Namen der Hunde** (five collars: Diane, Sultan, Fanfare, Rauhreif, Bijou), **Matthes'
  Zeichen** (four marked stones across eras), **Planblätter**, **Mannlichs Festpläne**. A complete set
  gives XP and a line from its owner. Relief patterns (rm.01–08) stay codex cards.
- **Funde** in Sammlungen shows route discoveries with a count and a FIKTION label on each find.
- A partly collected stack stays visible. Replaying its placement after a load keeps the quantity
  left on the ground. Picking up the last item retires the placement.
- **Fläschchen** (hidden collectibles, docs/IDEAS-ROUND11.md §4; `src/systems/flaschen/`, state
  `systems.flaschen`): 24 small bottles hand-placed at named places in all five eras (today 6, 1789 6,
  Feb 1793 4, Jul 1793 3, 1796 5; the spring holds one in every year), never guarded, no glow, no map
  mark, no Bussole marker, not shown by Spürsinn. Hints: a soft clink within 6 m every 8–12 s
  (captioned with its side) and a glint when the camera faces one within 15° and 12 m in light. Some
  need a verb: a Wuchthieb, or a thrown chestnut that strikes within 2 m of them (§7.1), shakes two
  out of apple trees and one out of the spring's icicles; one shows
  only in lantern light at night, one only with the lantern out. E „Fläschchen aufheben“ → toast
  „Fläschchen n/24“. Pause → Sammlungen shows era counts and one bottle per find. Marlene speaks
  at 8 and Laub at 16. Finding all 24 awards the lantern glass „Flaschengrün“ and the
  FIKTION card cx.47 „Treibgut“. Shaking down or taking a bottle immediately requests a save;
  completing the set reconciles the lantern glass and Codex card on load without duplicate rewards.
  **No XP per bottle** (the doc's 15 XP would push the prologue past
  L3: its margin is 4 XP, `tests/quests-content-a.test.ts`) and no talent point; only cx.47's usual
  codex XP. The bottle carries the real beer label as the owner's swappable placeholder: the text lives
  in `content/collectibles/flaschen.json` → `label` only, drawn to one texture / one material
  (`label.ts`); `tests/flaschen.test.ts` fails if it appears in any other file.
  A bottle stays hidden inside a memorial, inside a threat arena of at most 100 m (the pack's arena
  as `hunt:start` announces it, Hunt's default radius included) and while a boss is past phase 1,
  also a boss rebuilt in a later phase after a load or a defeat. On a slot change, saved memorials
  and the incoming encounter determine bottle visibility. A cover that disappears also releases its
  collision shape.
- **Collectibles** (item kind `collectible`, TASK-002): plain things gathered for their count. They
  stack to 99, cannot be used or equipped, and lie in the world as small glowing pickups: no light
  column, ordinary pickup sound. The feed counts them („+ Kastanie ×1 (7)“). The first is
  `item.kastanie`: the tour places 24 chestnuts along the walked sections
  (`docs/design/tour/slice-v0.md`). Story `loot` actions tag them with `group: tour.kastanien`, and
  the tour's `leave` clears what is still lying. There is no XP, no collection reward and no item
  grant, so the prologue margin holds.
- **Inventory** in the Ausrüstung section shows the weapon, charm slots, consumables (with
  quick-use selection), quest items, readable lore and collectible counts under „Fundstücke“.
  Talente is the second section of the same screen, with a shortcut at the top.
- **Hidden Bauwagen.** A present-day detour off the forest track below the dam. Looking at the
  trailer door in reach reveals the examine action on E and touch. The fictional surveyor's note
  unlocks „Die letzte Messung“ in Pause → Codex and appears in the discovery feed. The find grants
  no XP and has no objective, marker or campaign prerequisite.

### 7.1 Foraging: throwing chestnuts, cutting plants (`src/systems/forage`, TASK-090)

The loop is forage → throw → forage: the staff cuts small plants, some hide a chestnut, and a
chestnut is thrown.

**Throwing** (`THROW` in `forage/logic.ts`). F, or the touch button „Kastanie“. Holding the key
draws the arc and a ring where it lands; letting go throws. The landing point is where the view
meets the ground, between 2 and 22 m from the hand. A crosshair on a placed person's body aims at
that height, and a locked or soft combat target within 45° uses its existing target point. The
swept projectile checks body height and its own radius. The flight lasts 0.55–1.25 s under a gravity
of 16 m/s². One chestnut leaves the pack per throw (`item:take`); the arm is
free again after 0.55 s, and a tap up to 0.4 s early is kept. The chestnut bounces at most twice,
lies for a second and is gone. Water swallows it.

| It strikes | What happens |
| --- | --- |
| A small enemy (base Lebenskraft ≤ 40, no armour, no guard, not an elite) | 4 damage, a flinch, and 0.3 s off its feet, at most once every 4 s per enemy (`PELT` in `combat/rules.ts`) |
| Armour, a guard, an elite, a boss, the Pikeur | 1 damage, no flinch |
| An Irrlicht before the flare, a veiled or warded body | It flies through |
| Any enemy | It wakes: one can be pulled out of a pack. It never takes the last point of Lebenskraft: the last blow is the staff's |
| A tree trunk, a palace wall, a placed person, a person or a dog of the tour | It bounces off and drops. Nobody is hurt (`world:pelt`: the npc system answers for placed people) |
| A court watcher | It is alerted, not distracted (below) |
| A roe deer of the tour, or the ground within 0.9 m of one | It bounces off and both deer bolt (`animal:fled` by `hit`, TASK-080) |
| The ground | A noise (`world:noise`, loudness 0.7; half of that off a body, 0.5 in water) |
| Within 2 m of a hanging Fläschchen (trunk, wall or ground) | The bottle falls, as after a Wuchthieb |

Along each flight step, the first wall, trunk or body reached stops the chestnut.
The noise is what animals and the pack hear. The tour's roe deer add it to their notice meter:
a chestnut that lands within about 13 m of them makes them look toward it and keep watching the
spot for 8 s (`animal:heard`, caption „[Die Ricke horcht auf]“), time to raise the phone for the
photo with the doe's head up. Noises never fill the meter, however many (TASK-080). A chestnut
that strikes a deer (`world:pelt`), or comes down within 0.9 m of one, bounces off and sends both
running (`forage:impact` → `animal:fled` by `hit`, „[Die Rehe springen ab]“); they stop on open ground and graze again as
after any flight. The first time the player stalks calm deer with a chestnut in the pack, one
toast says so („Wirf eine Kastanie neben die Rehe …“).
A pack on patrol that is calm or only suspicious sends its
nearest hound within 14 m to the spot (`PackSim.noise`, `NOISE` in `hunt/sim.ts`) and listens for
about ten seconds; the hound that went stays warier while that fades, so the next glimpse of the
player counts for more. A pack that is searching or chasing ignores it, and so do the staged
modes (the chapter 2 chase, the drive, the kennel finale).

**Distracting a watcher** (TASK-095, `court/distract.ts`). This is what chestnuts are for at
court: a watcher that hears one land goes to look, and the player passes behind it.

- **Earshot** is 17 m × the loudness, so about 12 m for a landing chestnut. The watchers' fans
  reach 12–14 m and a throw carries 22 m, so the player can stand outside a fan and land one
  beyond or beside the watcher.
- **What the watcher does:** it turns to the noise at once (0.7 s), walks towards it at 1.7 m/s,
  never more than 8 m from its post and stopping 1.5 m short, looks around for 4 s with its head
  swinging ±40°, and walks back. Walls, water and steep banks end the walk early; a noise less
  than a step away is looked at from the post. Its fan points where it looks the whole time,
  along its way home on the way back. The court's heading takes priority over looking at a nearby
  player. From the first head turn to the post that is about 9–15 s.
- **How it reads:** the fan travels and turns with the watcher. The first step away from the post
  shows „[Ein Gardist horcht auf und geht nachsehen]“. A close or blocked landing that only earns
  a glance shows „[… dreht nur kurz den Kopf]“. The first chestnut too close to lure a watcher
  also shows a saved hint to aim a few steps farther away. The return has its own caption.
- **Aimed throws:** the ground circle becomes a static amber diamond on a watcher’s body, including
  in reduced motion. The phone hides the sight fans for the viewfinder and capture.
- **Not a free pass.** Back at its post a watcher is wary for 20 s and only turns its head for
  1.8 s („[… dreht nur kurz den Kopf]“). A watcher that is busy with one noise ignores the next.
  The gate's inspector never leaves the gate and only glances. A watcher that reaches Misstrauen
  breaks the search off and walks back. At Misstrauen it ignores landing noises.
- **A chestnut that strikes a watcher** alerts it: it faces the thrower for 3 s, takes 0.55
  suspicion at once whatever its fan saw (tell „du wirfst mit Kastanien“), and is wary for 30 s.
- **Throwing in view** is a tell of its own. Every watcher that sees the throw gains 0.45
  suspicion. The watcher keeps looking at the thrower and holds suspicion for three seconds
  before ordinary decay. It ignores that chestnut’s landing. The caption describes the reaction.
- **At the Bleiche**, Liese uses the same distraction phases while watching Kaspar's coat. The
  player can cross the front of the green unseen while her attention is elsewhere. A catch turns
  her toward the visitor and shows an eye over her head and retreat instructions in the tracker
  until the visitor leaves the green. A direct hit also catches the visitor. Liese’s shout takes
  priority, and interrupted dialogue resumes afterward.

The watcher's placement stays its post; the court sends the npc system where the figure stands
for now (`npc:offset`), which is never saved. `court:distracted {watcher, phase}` reports each
step (`turn`, `walk`, `look`, `back`, `post`, `glance`, `alert`).

No throw in a scene that lowers the staff (`combat.disabled` outside the tour), in photo mode, in
a conversation, while measuring, in the spirit view or lying flat. When another input owner mutes
the throw, any held aim or buffered throw is cancelled. A throw animation expires while the avatar
is hidden and is cleared on teleport.

**Cutting.** Every swing reports where the staff came down (`combat:arc`: a Hieb or Wuchthieb
mows the half-disc ahead, the Erdstoß's ring and the Wirbel the whole disc). Ferns, flower clumps
and bushes up to 1.25 m in that circle are cut to a stub of a fifth of their height, and grass,
meadow flowers and reeds are mown with them. They grow back over 75 s of game time, at 45 % from
41 s and 75 % from 60 s. Rocks, logs, stumps and tall bushes stand. Cut plants are not saved.

A freshly cut plant (not a stub) rolls for a chestnut: 10 %, plus 3 % for every plant in a row
that gave nothing, at most 34 %; outside the forest the chance is halved (`DROP`,
`rollDrop`). The roll is seeded by the plant's spot and the number of plants cut so far, so the
same play finds the same chestnuts. The chestnut is placed as an ordinary pickup a step beyond the
plant, outside the walk-over radius, and counts like any other.

**In the guided tour** fighting is off (`combat.disabled`). With the Messstab in the pack the
Hieb and the Wuchthieb still work there and cost no Atem (`forageOnly`: `combat.disabled` and
`tour.slice`); the dodge, the Bannlicht and the abilities stay off. Scenes that lower the staff
without the tour (chapter 4, the endings) keep it lowered.

**Teaching.** The first chestnut pickup shows throw help beside the vitals for seven seconds,
with the bound key or the Kastanie touch button. The staff tip enters the notice queue at the
first gap in speech or after 12 seconds. Each tip shows once per save. While there are chestnuts,
the vitals dock shows the key and count on desktop, and the touch button carries the count.

**Feedback.** The avatar throws with the right arm over the walking legs (0.45 s, the body turns
to the view), also with reduced motion. Procedural sounds for the throw, the landing (ground,
wood, body, water), the cut and a find. Cut plants throw leaves in their own colours, a landing chestnut a few shell bits;
the chestnut draws a short trail. With reduced motion there are no leaves and no trail, and the
landing ring holds still.

**State and events.** `systems.forage` holds the cut and dry-streak counters, totals and the
hints shown. `forage:throw`, `forage:impact`, `forage:cut` and `forage:nuts` (the count for the
touch button) are the system's own events. Debug: `kq.forage` (`state`, `throw`, `aim`, `plants`,
`cut`, `rig`, `flying`).

## 8. Quests, Codex and how history is taught

### 8.1 Lifecycle

`hidden → offered → active → ready → done` (or `failed`). Mirrored as `flags['quest.<id>']`;
objective counts as `flags['quest.<id>.<objective>']`.

- **Main quests** are offered by the story (`{"do":"quest","op":"offer"|"start"}` in a beat), so the
  chapter's beats stay the backbone (era shifts, set pieces, endings). A beat waits for
  `{"quest":{"id":…}}` (done) or an objective.
- **Side quests** offer themselves while their chapter runs and `available` holds (after quests, a
  flag, an era, a level). A side quest can be declined and taken up later.
- **Givers**: placed ghosts (`giver {npc}`: Hanne, Soll, Jost, Peter, the gardener, the servant …) or
  voices (`giver {voice: laub | marlene}`: spoken, accepted at once). Historical people are never
  givers (their words must be sourced; a request would be invented).
- **Turn-in**: at the giver (default), someone else (`{npc}`), or `auto` (voices, set pieces).

### 8.2 Conversation flow (npc system)

E near a giver opens the field-book conversation. Quest topics come first, marked:
**!** (offer; main quests: ! in a brass ring), **?** (ready to turn in), grey **?** (active),
**§** ("Erzähl mehr", after a turn-in).

1. *Offer*: the giver speaks `offer` lines → the **quest card** (an RPG offer card in the
   conversation: kicker "Neue Aufgabe" / "Nebenaufgabe", title, "von <giver>", the pitch
   (`summary_de`), the goals (bonus ones marked, counts ×n), the reward preview: EP, items,
   skills, "n Codex-Karte(n)") → buttons **Annehmen: „<accept_de>“** / **Später.** (side quests).
   Voice givers (Laub, Marlene) accept at once: the banner shows title, first goal and EP.
2. *While active*: `progress` lines (a hint in the giver's voice — never a riddle).
3. *Turn-in*: `turnin_lines` → the **turn-in card** (every goal ticked, the reward) → **Übergeben**
   → one history line (`HISTORY_AT_TURNIN` in `src/systems/quests/logic.ts`, with its source and
   codex card under the line) → `next` quest offered. A compact HUD notice summarizes the payout
   after the conversation. The other history lines wait for the **„Erzähl mehr: <title>“** topic
   at the same giver in the same chapter (`quest:told` when heard) and are
   available under Aufgaben. Voiced or automatic turn-ins say one thanks line and one history
   line. Combat holds those lines back. The notice points to Codex for the unlocked history.

The Steinplatz receipt gets three visible game seconds, or until the player walks over four metres
from the pickup. Laub warns before the trench quest and its first wave arrive. During an era
return, the tracker still names local open side quests and the map shows their destinations.

No stance cards, no answer grids: see §8.6.

### 8.3 Markers

| Where | What | Shape (colour-blind safe) |
| --- | --- | --- |
| Over a giver's head | offer / main offer / ready / active | `!` · `!` in a ring · `?` · grey `?` |
| Compass (Bussole strip) | tracked objective; givers with offers within 150 m; turn-ins | diamond · `!` · `?` |
| World | objective zones within 200 m | a faint era-tinted light column that fades when you are inside |
| World | the tracked objective ("lead") within 420 m | a tall gold volumetric beam + pulsing ground ring |
| Screen | the lead | waymark: diamond + distance, label when looked at; clamps to the edge with an arrow off screen |
| World | pickups | warm glow + motes |

**Always know what to do (2026-11-19, `src/systems/quests/wayfinding.ts`, `src/ui/waymark.ts`):**

- **The lead** is the first tracked quest (main first) with a place: `objectiveTarget()` resolves
  every type (escort → waiting follower or destination, collect → the nearest pickup left, talk → the npc, examine / echo →
  `where` or the clue's own place from the content pack, else `where` / `place`). A ready quest
  leads to its turn-in npc. When the main quest has no place, the story's objective leads, never
  a side quest. An unaccepted main quest can lead to its available giver in the current era.
  One lead drives the compass diamond (`kqq:obj`), minimap, waymark, gold beacon and tracker.
  The lead can resolve to the next walkable bend, exterior door, room or stair. While a return
  step or scripted pursuit is active, it points to the crossing or the immediate route ahead.
- **Interaction priority:** in-range objective clues, echo holds, gate actions and shift prompts
  take precedence over nearby talk. A quest hand-in takes precedence over ambient talk and opens
  the hand-in choices on E. Talk requires facing the speaker with a clear approach indoors.
  Closing a conversation requires a fresh interaction press to open it again.
- **Escorts** follow on nearby clear outdoor ground in their own era. They wait at their saved
  position if the player goes inside, shifts or walks out of reach. The side marker leads to the
  waiting escort, then to the destination when rejoined. Both must reach the destination.
- **Objective text** says what and where ("Am Damm: Taste 2 (Lokales Relief) drücken, dann zur
  Markierung gehen"); objectives may carry `hint_de`.
- **Stall hint:** no progress for `STALL_SECONDS` (60 s; then every 90 s) → a "Tipp" under the
  tracker and a toast (`quest:hint`). Progress is an objective count change or walking 12 m closer;
  the clock stops during fights, modals and an open dialogue. `hintFor()` builds the text from the
  type, the scan key, Bannlicht for `needsBann` enemies, a time jump when the target is in another
  era, and the compass direction. Hooks `kq.quests.lead()`, `hint()`, `stall(seconds)`.
- **Prompts name the action** („E – Messstab nehmen“). The spring offers „Wasser berühren“ in reach
  during the tour from any facing. A later water interaction requires facing the water.

### 8.4 Pause pages and tracker

- **Tracker** (HUD top-left column, `hud.stack(el, 35)`): up to three tracked quests (main first),
  title + active objectives with counters ("Irrlichter bannen 2/5"), ticks when done, a soft pulse
  on progress (no flash).
- **Pause** opens **Aufgaben** (quests, tracking and turn-in history), **Codex** (sourced history,
  confidence labels and fiction disclosures), **Sammlungen** (sets, bestiary, Fläschchen and Funde),
  **Ausrüstung & Talente**, **Karte**, **Album** and **Kapitel**. Back or Esc closes the page and
  returns focus to the Pause entry. Clue cards can also open Codex. The Codex has a fourth filter,
  **Chronik**: everything the player has examined, read or heard, newest first, each with its text
  and, for a memory, its transcript („Mitschrift“, sourced quotations with their page). After a
  find that left a receipt the Codex opens on that entry; „Codex öffnen“ on a field-book page
  opens the fact cards (`chronikNotes`, `focusNote` in `src/systems/quests/pages.ts`). Selecting another unlocked
  chapter asks for confirmation before replay. K3 replay starts fresh opening main-quest attempts and
  retains earned rewards. Peter stays in the Ehrenhof through the opening quests. A completed
  ending saves its free-roam hint. On load the hint points to Pause → Sammlungen and Codex,
  and includes the ending replay action when its save slot is available.

### 8.5 How history is taught — without quizzes

1. **Told at turn-in**: 1–4 sourced lines in the giver's voice (Hanne tells what a journeyman earned;
   Soll the debts; Jost the kennel). Each `fact` unlocks its codex card on the spot.
2. **Codex cards** with source, confidence label and FAKT / STRITTIG / LEGENDE / FIKTION, readable any
   time in Pause → Codex. Contested facts stay contested (flight date, place of death, bear boxes).
3. **Echoes** (hold E, kept): voices of what happened here, labelled "Erinnerung (Fiktion)", quotes
   marked.
4. **Examined documents and objects** (E, kept): the Rechenbrett, the Kaufbrief, the Wachbuch …

**A page for what is read, a note for the rest (round 22, R22-5).** A field-book page pauses the
game, and one after nearly every echo and examine broke the flow (about 8 in „Die Flucht“, 10 in
„Der Nachmittag“; „Das graue Buch“ alone five in four minutes). The rule is `opensPage` in
`src/systems/chronik/logic.ts`, from what the packs already say about a clue:

- **Reading matter opens its page**: kind `document`, `map` or `relief`, or a thing with writing on
  it (`prop` book, paper, scroll or tablet: the Rechenbrett, the grey book of 1789).
- **The first thing examined and the first memory heard open a page once each** per save. They show
  what the Chronik keeps (the sketch, the transcript, „Neu im Codex“). Echoes over 20 seconds
  go straight to the field book as notes. After 12 seconds of holding Listen, releasing credits the
  memory and lets its remaining captions run within earshot (the memory's leash round its centre:
  at least 16 m, or its radius plus 10 m). Until those captions end or the player leaves earshot
  (`echo:over`), story speech, barks and the memory's staging still wait, so nothing is spoken
  over them; the receipt „Notiert · Chronik“ and a payout may show at the release. Scripted and danger-bound sequences
  play through. At the February Wachhaus, listen at the fire to make the Wachbuch interaction
  available.
- Opening „Codex“ manually from Pause or its shortcut starts on „Alle“. Opening it from
  a „Notiert · Chronik“ receipt starts on „Chronik“. The opening action selects the tab.
- **Everything else is noted**: a receipt „Notiert · Chronik · ‹Titel› (Esc → Codex)“ (on touch
  „Pause → Codex“; the label comes from `actionLabel`), 4.2 s in the notice dock, and the entry is
  in the Codex under Chronik. An entry with nothing to read never opens a page: the Kuppe memory
  whose transcript is the one caption „[Die Bussole tickt rückwärts]“ is noted even as a first echo.
  A wandering stone (`src/systems/story/stones.ts`) has the story's receipt „Wandernde Steine n/4 –
  …“ as its note, and the Chronik adds no second one.
- **No late pages.** A page that waits because the player walked on, or that came by itself after
  an echo, opens only within 12 game seconds of its find (`PAGE_FRESH_S`). After that it becomes the
  receipt. A document the player asked for and still stands at opens whenever the slot is free; a
  page the story grants with `card: true` always opens.

Quest objectives, clue prerequisites, facts and nouns do not depend on the page: the find is filed
the moment it is examined or heard out. Pages for a marker-following player (main quests and beat
conditions, `tests/chronik-pages.test.ts`): tour 0 → 0, „Der Hof“ 9 → 6 (10 → 7 with the coat taken
from the line instead of lent), „Die Flucht“ 8 → 1 (the Wachbuch), „Der Nachmittag“ 9 → 1 (the grey
book), „Der Steinbruch“ 8 → 3 (Marlene's note, the Pachtbrief, the Anschlag).
5. **Lore collectibles** with short texts (collars, pages, stones, plan sheets).
6. **Laub's remarks and Marlene's radio** (kept): the dry footnote, the present-day context.
7. **Optional "Erzähl mehr" topic** at a giver after turn-in: deeper sourced lines, no XP needed.
8. **Bestiary notes** say plainly which parts are fiction.

Never: fill-in-the-blank, word or noun selection, multiple choice with a right answer, "confirm three",
hint ladders for puzzles, losing knowledge when caught.

### 8.6 Deeds, not stances (playtest round 3)

The stance cards (two or three replies at a turn-in) still read like a quiz and are **gone** (the
quest validator rejects `stance`). What the epilogue tells now comes from what the player **did**:

| Deed | How it is recorded | Epilogue slot |
| --- | --- | --- |
| side quests done (all 16) | the quest state mirror `quest.<id>` = `done` | one per chapter: `vermessung` (prolog), `hof` (K1), `flucht-tat` (K2), `brand` (K3), `steine` (K4); `meute-namen` (K1 Hundenamen) |
| the lantern at the gate (K2) | `flag.k2_tor` = `leuchten` · `dunkel` (explicit inline story choice) | `flucht` |
| what is carried out of the Festsaal (K3) | `flag.k3_objekt` = `tuergriff` · `dukat` · `uhr` · `nichts` | `objekt` (per ending) |
| lying down at the Zwinger (K4) | `quest.q.k4.stellen` = `done` | `meute` |

**Flag contract for physical choices** (`DEED_ITEMS` in `src/systems/quests/index.ts`, event
`quest:deed {flag, value, item}`): picking up (`item:pickup`) `item.charm.tuergriff` / `.dukat` /
`.uhr` sets `flag.k3_objekt` = `tuergriff` / `dukat` / `uhr`; the first one taken wins (a set flag
stays, `nichts` may be overwritten). Leaving the Festsaal with nothing is the story's `nichts`.
Quest-file items declare more with `deed: {flag, value}` (`ItemDef.deed`, schema). The set-pieces
track makes the three objects physical and only has to place the pickups; the epilogue needs no
change.

Each slot is ONE sentence in priority order (the first deed that holds), else its `offen` sentence
(empty for add-on slots: nothing is said), written as a first-person story ("Im Sommer 1789 bekam
Hanne den Lohnzettel ihres Mannes zurück, … Den entlaufenen Kasuar ließ ich laufen, bis er müde
war …"). One source for the words: `scripts/content-build/epilogue-deeds.mjs` (the endings pack
via `enden.mjs`; the story fallback in `05-enden.story.json` via `node
scripts/content-build/enden.mjs --story`). The old stance flags (`flag.p_spuren`, `flag.k1_lohn`,
…) are no longer written or read; `k4_15` keeps the `readings` action for old saves only.

The two story choices stay story choices, and both are physical: the gate (`k2.tor`, lantern up or
down) and the Festsaal object (`k3.objekt`, which also becomes a charm). The gate asks after
the departure memory ends. Keys 1 and 2 or the answer buttons set the lantern and record the
deed. The lantern control previews the light. The gate chooses darkness after 60 game seconds.

## 9. Technical contract

### 9.1 Systems (registered in `src/systems/index.ts`, after `scenery`)

| System | Folder | Owns | State slice |
| --- | --- | --- | --- |
| `progression` | `src/systems/progression/` | XP, levels, talents, inventory, equipment, consumables, loot rolls, world pickups, collections, level-up card, XP bar, Ausrüstung & Talente page | `ProgressionSlice` |
| `combat` | `src/systems/combat/` | Lebenskraft / Atem / Bannlicht, the viewmodel (staff + lantern), attacks, dodge, enemies (AI, visuals, audio), groups and spawns, bosses, hit-stop / shake / particles, death → caught, vitals + boss bar | `CombatSlice` |
| `quests` | `src/systems/quests/` | quest state machine, offers / turn-ins, objective tracking, spawns + pickups for objectives, rewards, codex unlocks, Pause pages (Aufgaben / Codex / Sammlungen), tracker, giver markers, beacons, compass markers | `QuestSlice` |

Pure shared modules (no three.js, no DOM): `src/rpg/types.ts` (all shapes), `src/rpg/enemies.ts`
(roster), `src/rpg/enemy-groups.ts` (group clearance), `src/rpg/items.ts` (items, loot, collections),
`src/rpg/stats.ts` (level curve, talents, `deriveStats`). Systems may import these; they never import each other.

### 9.2 Events (`src/systems/contracts.ts`)

Requests are imperative, facts past tense. Payloads are plain JSON.

| Event | Emitted by | Listened by | Payload |
| --- | --- | --- | --- |
| `quest:command` | story (`quest` action) | quests | `{op, id, objective?, n?}` |
| `quest:offered` / `accepted` / `progress` / `objective` / `ready` / `completed` / `failed` | quests | story (conditions via flags), progression, HUD, barks | see contracts |
| `npc:topics` | quests | npc | `{npc, topics: QuestTopic[]}` |
| `npc:marker` | quests | npc | `{npc, mark}` |
| `npc:follow` | quests (escort objectives) | npc (the ghost walks after the player) | `{npc, follow}` |
| `quest:accept` / `decline` / `turnin` / `told` | npc | quests | `{id, npc}` |
| `quest:deed` | quests (a thing taken: §8.6) | anyone | `{flag, value, item}` |
| `enemy:spawn` / `enemy:despawn` | quests, story | combat | group spec / `{group}` |
| `enemy:spawned` / `killed` / `cleared` / `aggro`, `boss:phase` | combat | quests, progression, story, barks | see contracts |
| `combat:hit` / `combat:state` / `combat:bann` | combat | fx, audio, barks, hunt, menagerie | |
| `player:damaged` / `healed` / `died` | combat | HUD, barks | |
| `player:caught {by:'combat'}` | combat | story (curtain + wake), npc | |
| `menagerie:calmed` | combat (menagerie behaviour) | quests | `{id, animal}` |
| `xp:grant`, `item:grant`, `loot:place`, `loot:clear` | quests, story, combat | progression | |
| `xp:gain`, `level:up`, `item:pickup`, `item:use`, `loot:drop`, `equip:change`, `talent:learned`, `stats:changed` | progression | quests (collect / use), combat (stats), HUD | |
| `codex:unlocked` | quests (turn-in), chronik (clues) | journal, progression (+10 XP) | `{factId}` |
| `skill:grant` | quests (rewards), story | skills | unchanged |

Existing events the RPG systems use: `npc:talk`, `room:enter`, `clue:found`, `clue:grant`,
`echo:end`, `story:chapter`, `story:beat`, `era:change`, `memorial:set`, `hub:enter`,
`chronik:open`, `game:start`, `save:loaded`, `settings:change`.

### 9.3 Story schema additions (`src/systems/story/types.ts`, validated)

Actions (`quest`, `xp`, `item` are one-shots on resume; `enemy`, `loot` are idempotent by id):

```jsonc
{ "do": "quest", "op": "offer", "id": "q.k1.lohn" }               // offer | start | progress | complete | fail | reset
{ "do": "quest", "op": "progress", "id": "q.k1.karlslust", "objective": "rondell", "n": 1 }
{ "do": "enemy", "op": "spawn", "group": "k1.weiher", "kind": "irrlicht",
  "x": 1854, "z": 214, "era": "1789", "count": 5, "radius": 18, "time": "night", "respawn": 0 }
{ "do": "enemy", "op": "despawn", "group": "k1.weiher" }          // "*" = all
{ "do": "loot", "id": "k1.seite", "item": "item.k1.seite", "x": 1811, "z": 363, "era": "1789" }
{ "do": "xp", "amount": 50, "reason": "first-shift" }
{ "do": "item", "item": "item.stab.esche" }
```

Conditions:

```jsonc
{ "quest": { "id": "q.k1.lohn" } }                                 // done (default)
{ "quest": { "id": "q.k1.lohn", "state": "active" } }              // offered | active (also ready) | ready | done | failed
{ "quest": { "id": "q.k1.lohn", "objective": "zettel", "gte": 1 } }
{ "level": 4 }
{ "event": "enemy:killed", "match": { "group": "k1.weiher" }, "times": 5 }
{ "event": "enemy:cleared", "match": { "group": "k3.strohmann" } }
```

Flags: `quest.<id>` (state), `quest.<id>.<objective>` (count) — quests; `rpg.level` — progression;
`combat.disabled` — story (finale, endings); `tools.measuring` — tools (LMB belongs to the tape).

### 9.4 Quest files (`content/quests/<nn>-<chapter>.quests.json`)

One per quest chapter (`01-kapitel-1` … `04-kapitel-4`; `99-test` is the worked example, loaded
only with `?storytest`). Schema `content/schema/quests.schema.json`; authority
`src/systems/quests/validate.ts` (run by `pnpm validate` and `tests/rpg-contracts.test.ts`): ids
`q.<chapter>.<name>` (prolog → `p`, enden → `end`), known speakers (historical speakers need
sources), codex facts, clues, enemy kinds, items, places inside the playable area, no `stance`
(§8.6), collect objectives have enough places, … The story validator rejects unknown quest ids and
items. Abridged example (full: `content/quests/99-test.quests.json`):

```jsonc
{
  "chapter": "k1",
  "items": [{ "id": "item.k1.lohnzettel", "kind": "quest", "name_de": "Matthes’ Lohnzettel", "text_de": "…" }],
  "quests": [{
    "id": "q.k1.lohn", "kind": "main", "era": "1789",
    "title_de": "Matthes’ Lohn", "summary_de": "Hanne wartet seit einer Woche auf den Lohn ihres Mannes …",
    "giver": { "npc": "hanne" }, "turnin": "giver",
    "offer": [{ "speaker": "hanne", "text": "…" }],
    "progress": [{ "speaker": "hanne", "text": "…" }],
    "turnin_lines": [{ "speaker": "hanne", "text": "…" }],   // a line may carry "when": { "flag": "…", "eq" | "ne": … }
    "history": [{ "speaker": "hanne", "text": "Zwei Tage arbeitet ein Geselle für einen Gulden …", "fact": "cx.08" }],
    "objectives": [
      { "id": "soll", "type": "talk", "text_de": "Den Kanzlisten nach Matthes fragen", "npc": "soll", "topic": "matthes" },
      { "id": "buch", "type": "kill", "text_de": "Das Schuldbuch bezwingen", "enemy": "schuldbuch", "after": ["soll"],
        "where": { "x": 1276, "z": -1228, "r": 25, "era": "1789" },
        "spawn": [{ "kind": "schuldbuch", "x": 1276, "z": -1228, "era": "1789", "boss": true, "time": "dusk" }] },
      { "id": "zettel", "type": "collect", "text_de": "Den Lohnzettel aufheben", "item": "item.k1.lohnzettel", "after": ["buch"],
        "drop": { "enemy": "schuldbuch", "chance": 1 } }
    ],
    "rewards": { "xp": 400, "items": [{ "item": "item.stab.eisen" }], "codex": ["cx.10"] },
    "next": "q.k1.traenen"
  }]
}
```

Objective types: `kill` (enemy / group / spawn) · `collect` (item; `place` pickups or `drop`) · `reach`
(where) · `talk` (npc, topic) · `room` (palace room) · `examine` (clue found) · `echo` (echo ended) ·
`calm` (menagerie animal) · `escort` (npc to a place) · `survive` (seconds with spawns) · `use`
(item) · `event` (any event + match — escape hatch, e.g. `hunt:goal {mode:'parforce'}`) · `manual`
(story `quest progress`). `after` orders objectives; otherwise they run in parallel. `optional` +
`bonus_xp` for bonus objectives.

### 9.5 Other hooks added for the tracks

- **Input** (`src/player/input.ts`): actions `attack` (LMB, K), `bannlicht` (RMB, G), `dodge` (Space),
  `quickUse` (H), `inventory` (I); shared pairs C crouch/down, LMB interact/attack, Space up/dodge;
  the canvas suppresses the context menu.
- **Player** (`src/player/player.ts`, additive): `moveScale`, `canSprint`, `impulse(vx, vz, s)`,
  `pushed`.
- **HUD** (`src/ui/hud.ts`): `hud.dock('vitals' | 'boss' | 'feed', el, order)` (§10) next to
  `hud.stack(el, order)`.
- **Pause pages** (`src/ui/pause-pages.ts`): `addPausePage({id, label, order, render, badge?, hide?})`.
- **Debug** (`window.kq`): `kq.quests`, `kq.combat`, `kq.progression` (each track extends its own:
  e.g. `kq.quests.accept/complete/progress/turnin`, `kq.combat.spawn/hit/kill/god/state`,
  `kq.progression.grant/xp/level/equip/use/state`).
- **Combat track additions** (no change to `contracts.ts`): event `combat:swing {x, z, yaw, reach}`
  (declared in `src/systems/combat/index.ts`), setting `Settings.damageNumbers` („Schadenszahlen“,
  game section, default on), `lanternPose {side, lift}` exported by `src/systems/hunt/lantern.ts`,
  `PackSim.scatter()` in the hunt, `MenagerieSlice.calmed: string[]`.
- **Combat variety additions** (additive): `EnemyDef.guard?: 'front'` (a frontal guard: the Foliant)
  and `EnemyDef.reflectsBann?: boolean` (the Scherbling) in `src/rpg/types.ts`; enemy ids `foliant`,
  `scherbling`, `rufer` and the Nebelweber's `schleier` attack in `src/rpg/enemies.ts`;
  `BASE_STATS.bannRecharge` 11; input actions `skill1` / `skill2` / `skill3` (T / Y / U, rebindable,
  labels `action.skill1–3`); `kq.combat.skill(id)`. `enemy:killed.by` keeps its union: an ability
  kill or a hazard kill reports `'heavy'`.
- **Test chapter**: `?storytest`, `kq.story.goto('test', 'q1')` — Hanne offers `q.test.lohnzettel`
  (kill 3 Mahnbriefe → collect the Zettel → turn in: the turn-in card, one history line, „Erzähl mehr“) and then the side quest
  `q.test.irrlichter` (Laub, two Irrlichter). Every track's e2e can start there.

### 9.6 Additions by the quests track (additive only)

- `src/rpg/types.ts`: `QuestTopic.history?: QuestHistoryLine[]`, `QuestTopic.card?: QuestCard` (the
  offer / turn-in card the quests system builds and the npc system draws), topic kind `more`
  ("Erzähl mehr"), `QuestProgress.told`, `ItemDef.deed` (§8.6);
  `QuestSlice.bestiary?: Record<string, number>` (kills per enemy kind for the journal's bestiary).
- `src/systems/contracts.ts`: `npc:follow {npc, follow}` (escort objectives; npc moves the ghost).
- Transient flag `npc.near` (npc): set while a ghost is within talk radius, so the Chronik leaves E
  and its prompt to the conversation.

## 10. HUD layout

| Area | What | Owner |
| --- | --- | --- |
| Top-left column (`hud.stack`) | era 0, status 10, room 20, story objective 30, **quest tracker 35**, story gauges 40 | core / tools / story / **quests** |
| Top centre | compass strip (markers), threat eye, **boss bar** (`dock('boss')`) | core / **combat** |
| Bottom-left (`dock('vitals')`, above the oil gauge) | **Lebenskraft + Atem** 10, **Bannlicht charges** 20, **abilities** (glyph, key, cooldown ring) 25, **level + XP bar** 30, **quick-use slot** 40 | **combat** / **progression** |
| Right edge | shared notice dock for quest payouts and HUD toasts, above the pickup feed and objective ticks (`dock('feed')`) | **core** / **progression** / **quests** |
| Bottom centre | prompt, subtitles, dialogue card (kept) | story / npc |
| Bottom-right | Bussole (kept), fx gauges | story / fx |
| Over the world | giver glyphs (npc), beacons (quests), pickups (progression), enemy health pips + gebannt ring + trait tags „Deckung“ / „Schleier“ / „Spiegel“ / „Rufer“ (combat), **target ring** under the locked enemy and **chevrons around the character** for off-screen attackers (combat, third person) | |

Field-book look (ink, paper, brass), high-contrast rules for every new piece (solid backing,
≥ 4.5 : 1), no meaning by red vs green alone (HP red-orange + a notch pattern, Atem pale blue,
XP brass). `e2e/pol-flow.spec.ts` overlap checks extend to the new boxes.

A beat's own on-screen instructions suppress generic tracker tips for that same step. Ambient
idle and proximity barks wait for a calm scene and a present idle speaker. Climaxes, choices,
combat, chases, fire and smoke suppress the idle chatter.

When the tracked Steinfresser's combat bar is visible, it takes the place of the attached
world waymark. The objective stays in the tracker and on the compass and map.

The patrol chip fits between the resting stick and chestnut control on compact touch
screens (landscape up to 950×430): its right edge stays at least 8 px left of Kastanie
whatever the text length. At widths up to 600 px the chip shows words alone. „Knurren ·
ducken · 3“, „Schnüffelt · still“, „Warten“, „Weiter“ and „Hetzt!“ distinguish the states
without colour or motion, including the countdown digit. Patrol, court and story timer
chips have priority over projected giver glyphs and waypoint labels. A hound that has warned a still, crouched visitor in the dark turns back onto its
beat as the pack settles. A later pass keeps four metres clear of the same quiet spot,
and movement, light or standing brings back ordinary sight and scent. On short keyboard views the Festsaal choice reserves space for the
whole instruction above the full vitals dock. On short keyboard views the quick-use
and chestnut slots share a row. A payout takes the right reading lane while the
caption band keeps clear. When the smoke gauge is active, the receipt moves left of it. The touch Bussole sits right of the resting stick.

The Festsaal approach centres the third-person lens in the stair door and shortens the boom
to fit the opening. The player's feet set the lower frame edge as long as the doorway
framing is active. The regular indoor framing eases back in beyond the threshold.

**Zones** (round 6, `src/ui/hud.ts`): the areas above are zones that never share pixels. The
top-left column ends 18 px above the bottom-left zone (vitals dock, or the oil gauge); in a fight
(`data-kq-mode="combat"`, while `hud.acting('combat')`) the tracker shows only the tracked quest's
title and its next goal; a column still too tall folds the other quests to their titles
(`.kq-tl-tight`) before its bottom is cut with a fade. Within a quest the open required steps come
before its open bonus rows (`requiredFirst`, round 22: the Festsaal's choice was cut off under „Bonus:
Glutlinge …“ at 640×360); done rows keep their place. During a boss reveal or a staged climax
(`hud.staged`, `data-kq-mode="staged"`) the column's lines and the feed step back and **no edge
markers** are drawn (combat's attacker / wave arrows, the hunt's sound arrows). Damage numbers are
capped (`clamp(16px, 3.2vh, 25px)`, heavy ≤ 29 px) and sit beside the target's projected body,
never on it. `e2e/readability.spec.ts` checks 1280×720, 1366×768 and 1920×1080 in a fight with a
boss bar.

**Shared card slot** (`src/ui/cards.ts`, docs/ARCHITECTURE.md §5). Clue pages, level and skill cards,
quest payouts and HUD toasts use the same slot. A requested Pause page can open in front of a notice. A covered notice resumes with its remaining reading time. Fights, chases, boss reveals and
NPC conversations hold automatic notices back. Skill unlocks can ride on the level card.
A find that opens no page (§8.5) leaves a receipt in the notice dock. Captions delay an unseen receipt and a payout
waits for a visible receipt to finish. The Westblick rewind follows
its echo in the same update, so the slot is held while `k4.westblick.pending` is set and the
receipt („Wandernde Steine 1/4“, the stone's note) comes up when the view is back in 1796.
A story beat marked `climax` (content/story/README.md) keeps the level card, the payout card and a
standalone skill card back until the story has left it (round 22, R22-12: „Stufe XI“ over „Sich
stellen“, the turn-in card before Jost's first word). The cards then show in their usual order,
each for its full time. A card that is already up when the climax starts stays. Pause does not
drop a waiting card, and a level card still does not survive a load. In such a beat a quest that is
ready is handed over as its conversation opens, in the person's own lines (`handOver` in
`src/systems/npc/index.ts`); outside one, the turn-in card with „Übergeben“ opens first as before.
A card or notice does not come up until it can stay, and once up it is shown whole for its full
time (round-twelve retest F-A1): a line that starts, or is about to start (a scheduled story step
within 1.5 s), keeps a waiting card back but never makes one on screen flicker out and back. A
level or skill card that is ready goes before waiting routine toasts. A payout takes precedence
over radio lines and routine toasts, preserving their reading time. The same quest’s hand-in
dialogue and open pages or cards go first. The side dock can show a payout in ordinary combat or
while a pack is watching. Only what covers the screen or takes the player's input (a
fight, a page, a menu, a curtain or title card, a conversation) still puts an up card aside, its
clock stopped; a pickup notice still goes in front of a slide-in card.

Action refusals use a short notice clear of the radio. The boss supply award uses that space after
the title fades. It does not come up until it can stay, and once up it is shown whole for its full
time, once (round-twelve retest F-A2: at the Strohmann it showed in five slices between the
telegraph captions). While it waits for the band or shows, a boss in the fight starts no new attack
(its approach and a wind-up already under way go on), short combat hints are dropped (they come
again) and pinned lessons wait and follow it with their full time. In practice the award comes right
after the reveal title and the boss's first attack follows about four seconds later. The hold is
bounded: only the supply award holds, once per boss, for at most 8 s of game time
(`AWARD_HOLD_MAX`); if the band is still not free by then, the fight and its captions go on. A response to
the player's input still goes in front of it, and a page or the pause menu stops its clock.

Discovery receipts can use the notice dock during ordinary combat. On short landscape touch
screens they keep the notice dock and wait while subtitles fill its band (the right column below
the skill row holds crouch, prone and the Aktion pill); that wait does not age them, so they show
in the next gap instead of being dropped. A transcript, crossing or staged scene still holds them
back.

On short screens the active tracker instruction, prompts and story chips have priority
alongside the fixed touch controls. Captions get the next available space, followed by
whole notices and receipts. Secondary navigation, item labels and decoration yield
first. The Bussole steps aside when a prompt or caption needs its space, and the world
waypoint moves or hides to keep projected labels clear of the HUD and sound cues.

**Boss band on a landscape phone** (≤ 500 px tall, touch; round-twelve retest). One centred
column: the boss bar on top and exactly one slot 8 px under it, as wide as the bar and 8 px clear of
the Epoche button. A telegraph caption owns the slot while it is up (16 px type, two lines fit at
640×360); the notice (an award or a refusal) uses the same slot after it: an award waits for the
caption, and a refusal waits for it too and then shows whole. A refusal already up when a caption
comes stays whole and moves under the caption (round thirteen: they shared the slot for about a
second). The Aktion pill leaves the band
while the bar is up: it sits low at the left of the thumb arc, above Balsam and Kastanie, left of
the Laterne and under the Epoche button, clear of the stick's left 42 % of the screen. When the column runs past the pill's top (a pinned
lesson of three or more lines, or a caption with a refusal under it, at 640×360 and 667×375), the
pill steps back, hidden and not tappable, until the text goes (`src/ui/bossBand.ts`). Below 700 px
width the map steps back while the bar is up and returns when it leaves. With a radio line up the
bar keeps its place between the radio card and the map and the caption and notice stay under the
card and the bar, 8 px clear of the Epoche button (round thirteen: at 640×360 the notice lay over it,
and the caption covered the bar's „Phase 1 von 3“ line). One telegraph caption at a time, everywhere:
the newest replaces the one before (round thirteen R13-1: the telegraph and „◆ Knoten frei – jetzt
zuschlagen!“ stood together at every opening), except that an info line („prallt ab“) never pushes
out a telegraph: boss lines outrank plain telegraphs, which outrank info lines, and the lowest rank
goes first (`captionToDrop`). A pinned lesson stays beside it. Ambient captions
(„[Hitze …]“) take the bottom edge between the vitals and the Kastanie button while the bar is up,
the newest sound caption only; a spoken line stays (R13-2). Desktop and taller touch layouts are unchanged. `e2e/touch-layout.spec.ts` measures the band
at 640×360, 667×375, 844×390 and 932×430. Background clue pages yield to world prompts. A page the player requested stays eligible at its source. An open page hides the prompt and keeps „Notiert“ and the keyboard's Esc hint in view while the page text scrolls.

The payout names the quest and summarizes earned EP, items that fit in the inventory, skill gains
and the number of newly unlocked Codex entries. Their sources and confidence badges are in the Codex. Quest items reported here skip the pickup row. Inventory-full feedback still appears.
The payout lasts five visible game seconds while the player walks on. Toasts
deduplicate by text and queue up to six waiting messages.

In free play Escape dismisses the visible payout or toast. A separate press opens pause when the
slot is clear. Enter, Space or E can dismiss only when gameplay, the current dialogue and the
focused UI have no use for the key. The top modal handles Escape first and required choices stay
open until answered. A touch tap on the play surface outside the notice dismisses it. Tapping a
closable modal's backdrop closes that modal. Movement, camera drags, buttons and scrolling remain
available. Reduced motion removes both fades.

## 11. Quest catalogue

Coordinates are local metres (x east, z south) from the existing story / bible / packs; **(prüfen)**
marks new spots the content tracks must check on the terrain (`scripts/content-build/probe.mjs`,
`terrain.mjs`). Codex ids from `content/packs/codex.pack.json`. XP values are starting points.
Main quests are offered by the chapter's beats; their order is the chapter's beat order.

### 11.0 Historical prologue "Vermessung" (today → first shift 1789)

> New games open with „Die Führung“ ([live tour beats](design/tour/slice-v0.md)). Old
> `?classic` bookmarks also open the tour. Continuing a save in „Vermessung“ begins „Der Hof“
> at the Karlsbergquelle in the present with the tour's level 3 handover, earned progress and
> quest history (TASK-007).

The catalogue below records the surveyor opening as shipped in earlier releases
(see `content/quests/00-prolog.quests.json` at tag `v0.8.0`). The current build retains quest
history and unpaid rewards in `src/core/legacy-prologue-quests.ts` for old saves.

| Id | Kind | Giver → turn-in | Objectives (place) | Enemies | Rewards | History taught |
| --- | --- | --- | --- | --- | --- | --- |
| `q.p.feldstation` "Der Messstab" | main | Marlene (radio, while you walk) → auto | pick up the **Messstab** (763/−900, 3 m from the door; the Bussole hangs on it); **3 Nebelinge** rise on the flat ground at the foot of the slope to the dam (809/−890, just outside the station's safe ring; visible from x ≈ 790, playtest round 10 F-04) — the first fight, ~10–20 s after "Neues Spiel" | nebelling ×3 (tier 0) | 20 XP, `item.stab.esche`, Kartograf 1 | cx.34 Laserscan 2025, cx.35 Schauen, nicht graben |
| `q.p.relief` "Was der Wald verbirgt" | main | Marlene → auto | the dam (819/−875) with Relief; the wall remnant (813/−903); the Orangerie step (1237/−966) | — | 80 XP, Kräuterbalsam ×2 | rm.07 Fundament, rm.08 Weiher und Damm |
| `q.p.quelle` "Wasser, das sich erinnert" | main | Laub (beat p3q, right after he wakes at the Orangerie wall) → auto | down the slope to the **Karlsbergquelle** (1059.3/−833.1, r 7; motes down the brook and a light column guide); at the log trough **E „Wasser berühren“** (≈ 2.7 s scene on game time: dip, ripple, freeze, the brook runs back → `quelle:touch`) → the **first shift, to 1789**: the Brunnenstube, Laub's rule (p3r); hold Q home | — | 30 XP | cx.41 Die Karlsbergquelle (FAKT), cx.42 Das Wasser erinnert sich (FIKTION) |
| `q.p.bussole` "Die Bussole spricht" | main | Laub (beat p4, back in today after the spring) → auto | Ehrenhof (1216/−1114); map compare (M); Hohlweg (1172/−1238); the **Eiskeller** pit (1508/−1296), then **4 Nebelinge** rise (combat tutorial) | nebelling ×4 | 95 XP, Kräuterbalsam ×2 | cx.01 Ehrenhof, rm.01, cx.33 Karte 1836–41, rm.04 Hohlweg, rm.02 Eiskeller |
| `q.p.punktwolke` "Spuren in der Punktwolke" | main | Marlene (tablet) → auto (home) | examine the point cloud (granted on the tablet where you stand, before Marlene's radio lines); **Q → 1789** at the Ehrenhof (1789, r30; the second, self-made shift, p9 „Der eigene Wechsel“; the first was the spring's); the servant's echo (`echo.p.diener`); **one Streuner** (1185/−1112, Bannlicht tutorial); hold Q home | streuner ×1 | 105 XP, Lampenöl; stance `flag.p_spuren` (hunde / wild / messfehler / offen) | cx.03 Karl II. August, cx.36 Die Wilde Jagd (LEGENDE), cx.38 Fiktionsliste |
| `q.p.meiler` "Kohlplatten" | side | Marlene (after `q.p.relief`) | find 3 charcoal-kiln platforms with Relief (reach; no pickup) | — | 50 XP, Lampenöl | rm.03 Meilerplatz |
| `q.p.trichter` "Nicht anfassen" | side | Marlene (after `q.p.bussole`) | find the bomb crater, **do not touch**, report it on the radio (story reaction `trichter-melden`) | — | 40 XP | rm.06 Bombentrichter, cx.35 |
| `q.p.irrlichter` "Lichter am Weiher" | side | Laub (after `q.p.punktwolke`) | bann **3 Irrlichter** over the Karlsbergweiher (820/−869) | irrlicht ×3 | 50 XP, Lampenöl ×2 | rm.08 |

### 11.1 "Der Hof" (Chapter 2, 1789, day → dusk → night) — tier 1, levels 3–6

As built (`content/quests/01-kapitel-1.quests.json`, `scripts/content-build/kapitel1.mjs`); ends at level 6.

**Opening at the Karlsbergquelle** (owner, 2026-11-20; one-way since 2026-11-28, TASK-089;
story `k1_0` → `k1_0b` → `k1_0c` → `k1_1`): the chapter goes on in 1789 where the tour's touch left the
player (`continues`: no teleport, no era change at the hand-over). `k1_0` „An der Brunnenstube“ sets
the chapter up under the card (all people, flags, the prelude's `k1.vorspiel`). Laub introduces
the coat and papers before the Bleiche directions while the player walks in `t18`. The `k1_0.damals`
reaction supplies the same lines after the card on direct starts and ends the beat (`k1.angekommen`).
The chapter checkpoint is the trough stand in the present (`HOME.spawn`) for a replay from
Pause → Kapitel, where `k1_0.heute` makes the spring the Q anchor. The `?kapitel=2` shortcut
starts at the 1789 arrival spot with the staff, Bussole page and three chestnuts. `k1_0b` „Die
Brunnenstube, Sommer“ (the coat quest and the arrival quest, offered after Laub's lines) is the walk up on foot by the trail west of the Orangerie to the
Ehrenhof gate (1200/−1116, r 14). The daytime visit has no story oil timer. The lantern and oil gauge stay off before the gate,
including when Bannlicht is used. Loading removes an obsolete daytime meter before Hunt's first
update. The night in the Karlslust starts an oil meter
(`oel-b`) if there is none, keeps the saved meter on Continue and shows the lantern and return tip (`lauf-zurueck`). Flag `k1.vorspiel` kept the oil meter and the return tip off until
`k1_1` clears it. Caught or back in today on the way: you wake at the spring, and Q there (anchor
1058.5/−831 r 10) takes you back. **Anchor rule:** Q never anchors inside the Ehrenhof before the
flag `court.admitted`; `k1_1` sets it (also `k1_2`/`k1_3`, so older saves keep their anchor), and the
`k1_1`–`k1_3` today reactions anchor at the Ehrenhof only with it, else at the spring. Old saves in `k1_0`
that waited in the present for the second touch load in 1789 at the spring (`migrateFirstJump`). e2e `chapter-k1-quelle.spec.ts`, unit `tests/story.test.ts`.

**"Unauffällig": the disguise** (round 11 phase 2, design `docs/IDEAS-ROUND11.md` §2, system §4.6 /
`src/systems/court`). `k1_0b` „Die Brunnenstube, Sommer“ now switches the court's watch set `k1` on
(`court:on`) and spawns Liese at her Bleiche (1004.85/−870.3, local coat watch, see §7.1), the Hofgärtner
on the Orangerie lawn (1221/−993, watch, zone `court.orangerie`, the teaching zone), the gate's
Gardist (`gardist-tor`, 1194.6/−1111.5, watch with `inspector: true`, pike), a second Gardist
(1218/−1100, pike) and a Lakai (1238/−1124) inside the gitter. It offers `q.k1.kleider`; when that is
done, `q.k1.brief`. Taking the coat (E behind line B at COAT_REACH 1001.08/−880.9, `clue.k1.rock`) sets
`disguise.coat`, `flag.k1_kleid = genommen`, hides the coat (`scenery:coat`) and emits `court:take`;
the favour sends the player to three Mahnbriefe and their Foliant escort on the meadow at 998/−890. Return to Liese afterward for the coat, her handover line and `geliehen`. Paper: talk to the Hofgärtner („papier“, grants `clue.k1.papier`); the
letter: E at his table (1226/−1003, `clue.k1.brief`, cx.46) sets `disguise.letter`. `k1_0b` completes
with coat + letter (or `court.admitted`, for old saves). `k1_0c` „Die Musterung“ (same wake / anchor
rules, still `k1.vorspiel`) completes on `court.admitted`, which the court system sets when the
inspection at the gate passes (and opens the gate, `scenery:gate`). `k1_1` still sets the flag and cues
the gate open (fallback, as do `k1_2`/`k1_3`); `k1_2` switches the set off (`court:off`), so the
festplaene Mahnbriefe and the Bijou in the Orangerie zone come only after the watchers stop. The
chapter's court lines (inspection, refusals, barks, `court.eject.<zone>.1–8`) live in
`src/systems/court-k1` (content strings, loaded after `court`). Epilogue: deed slot `kleid`. Route
spring → Bleiche → lawn → gate ≈ 430 m, about 4–5 min with the talks; the prelude stays under 8 min.
e2e `chapter-k1-disguise.spec.ts` (helper `playDisguise`, used by `playK1` and the long walk in
`openAtSpring`), unit `tests/k1-disguise.test.ts`, `tests/story.test.ts`.

The arrival quest completes its gate step on admission. Its marker is inside the exterior
inspection range, west of the closed gitter. During the 1789 prelude, approaching the courtyard
through a service passage or loading a save inside sends the visitor to the forecourt once the
player has control and any conversation or fight has ended. The gate echo needs admission and
precedes Laub's wings clue. Continue restores the inspection as the first unfinished arrival
step for older saves that skipped it. Journal entries stay available and count once the player
passes the inspection.

The marker remains visible into narrow clue ranges. Scripted pursuit and patrol directions have
priority while those scenes run. At the Karlslust the marker goes to Die Enge before the
water. In the frost chapter the first patrol trigger and the quest's Apfelallee step use the
same 16 m radius, then the hedge or escape direction takes over.

**Die Enge** (`k1_14b`, Kaskade in 1789): three Streuner are followed by four reinforcements.
On resume, if the first group is cleared and the second is missing, the story schedules the
reinforcements using the saved kill counts. When the player resumes at the present-day wake point,
Laub's reinforcement warning and the spawn wait for the return to 1789. If the second group already
exists, combat restores its survivors. A saved second-wave clear advances to „Zum Wasser“. Combat
holds autosaves until it has dispatched the tick's kill events and applied their XP and loot rewards.

**Continue and replay (TASK-041).** Saves already at Ankunft count the spring prerequisite even
if they predate the touch objective. A combat autosave takes the full kill batch, including quest
credit, drops and the current HP, stamina and Bannlicht. Older K1 saves recover missing quest
counts from their own defeated groups. A missing Lohnzettel appears at the Schuldbuch's spawn. If an
old autosave captured only the boss's first loot drop, Continue also restores the rest of the loot,
kill XP and bestiary credit once. The gardener accepts the Kasuar already led home, even after K1 cleared
its spawn record, and pays on turn-in. Starting K1 again through Kapitel clears the old Die Enge packs and keeps quest rewards.
An older replay saved before Die Enge also clears leftover packs, including a lone first pack.
Saves after the encounter keep their recorded clears.

| Id | Kind | Giver → turn-in | Objectives (place) | Enemies | Rewards | History taught |
| --- | --- | --- | --- | --- | --- | --- |
| `q.k1.ankunft` "Zu Fuß, außer einem" | main | Laub → auto | E at the Karlsbergquelle (`quelle`, event `quelle:touch`); on foot up to the Ehrenhof gate in 1789 (`wechsel`, id kept for saves, 1200/−1116 r 14); the guard's echo (`clue.k1.wache`); the wings (`clue.k1.fluegel`) | — | 60 XP | cx.11 Zu Fuß, außer einem |
| `q.k1.kleider` "Kleider machen Leute" | main | Laub → auto | the coat (`rock`, manual, set by the story: taken unseen from line B, or) Liese asked (`bitte`, optional) → **3 Mahnbriefe** out of her linen (`zettel`, optional, 998/−890) | mahnbrief ×3 (optional) | 60 XP, Kaspars Rock | cx.46 (FIKTION) |
| `q.k1.brief` "Ein Brief in fremdem Namen" | main | Laub → auto (after `q.k1.kleider`) | paper from the Hofgärtner (`papier`, talk, 1221/−993); write the letter at his table (`schreiben`, `clue.k1.brief`, 1226/−1003); then the Musterung at the gitter (beat `k1_0c`) | — | 70 XP, Empfehlungsschreiben | cx.44, cx.43 (STRITTIG), cx.45 |
| `q.k1.registratur` "Der Kanzlist zählt" | main | Soll (Registratur, 1198.8/−1152.6) → Soll | Rechenbrett, Kaufbrief, Schlözer-Heft (room); **6 Mahnbriefe** flutter into the Küchenhof (1212/−1180) | four Mahnbriefe and a Foliant, then two including the Pfändungsbefehl | 100 XP (was 130), Solls Rechenpfennig | cx.07, cx.05, cx.02 (STRITTIG) |
| `q.k1.lohn` "Matthes' Lohn" | main | Hanne (Bauplatz, 1287/−1228) → Hanne | ask Soll about Matthes (`matthes`); Matthes' mark (`clue.k1.zeichen`, item `item.k1.zeichen`); at dusk **Das Schuldbuch** rises at 1294/−1234; pick up the **Lohnzettel** it drops | **schuldbuch** (boss) | 260 XP, **Messstab II**; stance `flag.k1_lohn` | cx.08, cx.10, cx.09 (LEGENDE) |
| `q.k1.zwinger` "Tausend Hunde" | main | Jost (Zwinger, 1174.6/−1571) → Jost | Jost's hiding lesson (`verstecken`); 5 pieces of meat (Jägerhaus yard ~1210/−1625); bring them to the kennel; **3 Streuner** (1169/−1636) | streuner ×3 | 120 XP (was 160), Josts Hundemarke, Spurenleser 1 | cx.06, cx.37 |
| `q.k1.karlslust` "Die Karlslust bei Nacht" | main | Laub → auto (`quiet` turn-in) | Q at the Tschifflik terrace (1822/70); count the Rund; bear boxes; **5 Irrlichter** over the Schwanenweiher (1852/248, the pack waits until they are out); the **Rondell** (memorial: quiet, no spawns) — `clue.k1.feuerwerk`; the **Chronikseite**; run to the Tosbecken (1812/203); home | irrlicht ×5; the pack (threat) | 180 XP (was 240), Kartograf 2 | cx.12, cx.13 (STRITTIG), cx.14 (quiet), cx.15 |
| `q.k1.kasuar` "Der Kasuar ist los" | side | the gardener (`gaertner`, 1903/87) → gardener (after `q.k1.lohn`) | **calm the cassowary** (menagerie: never an enemy) | — | 90 XP, Kasuarfeder | cx.12 |
| `q.k1.festplaene` "Mannlichs Festpläne" | side | the servant (`diener`, Pfeilersaal) → servant (after `q.k1.registratur`) | **4 Mahnbriefe** in the Orangerie garden (1274/−986); collect 3 Festplan sheets (collection `festplaene`); Mannlich's echoes (`clue.k1.mannlich`, `clue.k1.mannlich_lohn`) | mahnbrief ×4 | 100 XP | cx.04, cx.40, cx.15 |
| `q.k1.hundenamen` "Die Namen der Hunde" | side | Jost (after `q.k1.zwinger`) → Jost | five collars (collection `hundemarken`), each guarded by one Streuner | streuner ×5 | 130 XP | hound names (FIKTION), cx.06 |

### 11.2 Kapitel 2 "Die Flucht" (9/10 Feb 1793, night, frost) — tier 2, levels 6–8

As built (`content/quests/02-kapitel-2.quests.json`, `scripts/content-build/kapitel2.mjs`); ends at level 8.

| Id | Kind | Giver → turn-in | Objectives (place) | Enemies | Rewards | History taught |
| --- | --- | --- | --- | --- | --- | --- |
| `q.k2.spur` "Die Spur im Raureif" | main | Laub → auto | Q at the Parkzaun (1680/−400); the wool scrap (`clue.k2.zaun`); up the Apfelallee — eyes in the fog: **sneak** (the pack); the Orangerie; its echo (`clue.k2.orangerie`); bonus: **3 Streuner** east of the trail (1415/−815, +40 XP) | two Streuner, then the Leithund (optional); the patrol (threat) | 200 XP, Spurenleser 2 | cx.16 |
| `q.k2.wachbuch` "Das Wachbuch" | main | Laub → auto | the Wachhaus (1171/−1123): **4 Irrlichter** round the fire pan (the memory waits until they are out); the echo (`clue.k2.wache`); the Wachbuch | irrlicht ×4 | 170 XP | cx.17 (STRITTIG) |
| `q.k2.warnung` "Hinter der Tür" | main | Laub → auto | from the Wachhaus through the Küchenhof to the Ehrenhof, then through the vestibule to the Kabinett door: `clue.k2.warnung`, `clue.k2.abschied` (no combat in the palace) | — | 200 XP; stance `flag.k2_pfeiffer` (treu / dorf / lohn / angst / offen) | cx.16, cx.18 |
| `q.k2.parforce` "Die Parforcejagd" | main | Jost (Ehrenhof) → auto (home) | the departure + gate choice (`flag.k2_tor`, kept); the hunt is **run**, never fought — W4 "Das sind Kalköfen" (`clue.k2.landremont`); at the dam (826/−868) **Der Pikeur** stands: strike him back until he rides off (he never dies); home | **pikeur** (boss); the pack (threat) | 420 XP, **Messstab III**, Kartograf 3; stance `flag.k2_stelle` (gewarnt / geschwiegen / gefuehrt / offen) | cx.19 |
| `q.k2.bodenbrett` "Das Bodenbrett" | side | Laub (after `q.k2.wachbuch`) → auto | **2 Irrlichter** in the gallery (1205/−1205); watch Soll's candle (`clue.k2.soll`) | irrlicht ×2 | 80 XP | cx.25, cx.26 |
| `q.k2.lichter` "Lichter im Wald" | side | Laub (after `q.k2.wachbuch`) → Laub | three lights on the slope, each two Irrlichter; the kiln (`clue.k2.koehler`) | irrlicht ×6 | 120 XP, Kalkstaub ×3; stance `flag.k2_lichter` (kalkoefen / fackeln / wachfeuer / laternen / offen) | cx.19, rm.03 |
| `q.k2.kisten` "Bepackte Wagen" | side | the servant (`diener`, 1268/−950) → servant (after `q.k2.spur`) | 4 crates for Mannheim in the snow; **4 Streuner** sniff at them | streuner ×4 | 110 XP, Riechsalz ×2 | cx.20 |

The Ehrenhof warning before taking the hunt counts active February side quests. „Das Bodenbrett“
and „Lichter im Wald“ use the February world and close when July starts. A single notice gives
the failure count. The chapter completion card follows the Quelle dialogue before the July title.

The Orangerie memory starts within 8 m of its marker and requires a clear sight line to it. The Chronik turns or pulls the ordinary camera off close walls during a memory or clue card.

The Orangerie beat advances once the trail quest pays out, not on its echo alone: a missed Allee
waypoint stays in the tracker. At the Wachhaus, reading the book early counts but does not skip the
four lights or the fire memory; the fire unlocks chapter-wide, so older saves already past the
Wachhaus can still clear the lights and finish the quest. Jost's horn lead-in belongs to the night:
shifting away drops the pending pack, and a save or title Continue made before the pack appeared
lets the chase restart at the Ehrenhof. An active pack and earned quest progress survive (TASK-042).

The Landremont echo and the Pikeur fight can happen in either order. Hearing the echo after the
fight credits the recorded clear of `k2.pikeur` and opens the return to the Quelle. Loading a stalled
save applies the same credit. If the player is already in the present, the quest also credits the
return. The combat payout belongs to the original fight.

### 11.3 Chapter 4 "Der Nachmittag" (28 Jul 1793, afternoon → fire) — tier 3, levels 8–10

| Id | Kind | Giver → turn-in | Objectives (place) | Enemies | Rewards | History taught |
| --- | --- | --- | --- | --- | --- | --- |
| `q.k3.nachmittag` "Der Nachmittag" | main | Laub → Hanne | Q at the Ehrenhof (1210/−1114); the straw echo (`clue.k3.stroh`); examine the gilded armchair or ask Peter about it (`clue.k3.lehnstuhl`); Küchenhof (1212/−1180): **5 Raffschatten** snatch Hanne's basket — drive them off, bring the basket back | raffschatten ×5 | 350 XP; stance `flag.k3_pluenderer` | cx.23 Die Plünderung, cx.22 (straw from Metz) |
| `q.k3.buch` "Das graue Buch" | main | Soll (empty Registratur, inside by the desk at 1198.8/−1152.6) → auto | Waffensammlung (B04.1.eg-waffensammlung, empty); Naturalienkabinett crates (B04.2.og-naturalienkabinett, `clue.k3.kisten`, bonus `clue.k3.koenig`); the gallery (W6, `clue.k3.galerie`); bonus: **measure the gallery** (R, `clue.k3.messen`), the Tempelzimmer (`clue.k3.papier`); the loose board (`clue.k3.falltuer`) → the grey book (`clue.k3.chronik`) → pick up **the one page** (`item.k3.seite`, Chronikseiten) | raffschatten ×3 at the Durchfahrt (1201/−1163: the gallery floor is above the terrain, no fights up there) | 400 XP, Baumeister 1 + 2 | cx.20 Rettung der Sammlungen, cx.21 Das abbestellte Naturalienkabinett, cx.24 Bibliothek (STRITTIG), cx.25, cx.26 |
| `q.k3.strohmann` "Der Strohmann" | main | Laub → auto | dusk: the straw carts in the Ehrenhof (1214/−1110) rise as **Der Strohmann** — defeat it; then the commissioner's torch (`clue.k3.fackel`, 1225/−1118): the fire starts | **strohmann** (boss; its own Glutlinge) | 350 XP | cx.22 Der Brand |
| `q.k3.festsaal` "Der Festsaal" | main | Laub (voice, at the torch) → Hanne (at the Gärtnerei gate 1270/−1293) | up the Prunktreppe under the smoke meter, bonus: **Glutlinge** on the stairs (1258/−1138; not in the Festsaal: memorial); W5 — **choose the object** (`k3.objekt`: Türgriff / Dukat / Uhr / nichts → charm, given by the choice; each thing is offered within 1.5 m, „nichts“ at the stair door when leaving, or when the 90-s gauge „Hanne wartet“ is full); out by (a) / (b) / (c) (the Tempelzimmer passage); sneak through the garden (the pack by ear) to the gate | glutling ×4 (bonus) | 500 XP, the chosen charm | cx.27 Ein Türgriff, ein Dukat, eine Uhr; cx.28 Was schnell gebaut wurde (paper marble) |
| `q.k3.hunde` "Die Hunde los" | main | Laub (voice, at the gate) → Jost (Zwinger, 1250/−1568) | north past Marstall and Remisen (the pack by ear), **3 Streuner** on the road (1263/−1520), the Zwinger (1258/−1566); Jost and the cages (`clue.k3.jost`) | streuner ×3, the pack (threat) | 300 XP, **Messstab IV (Bannkerben)**, Röntgenblick | cx.06 (the kennel, its end) |
| `q.k3.jaguar` "Der Jaguar" | side | Hanne (in the gate conversation after handing in `q.k3.festsaal`) → auto (Laub) | aim at the jaguar (1276/−1418), then use **two Bannlicht flares** to send it home | — (menagerie) | 200 XP | cx.12 (the menagerie's end) |
| `q.k3.kabinett` "Abbestellt" | side | Soll (after `q.k3.buch`) → Soll (Registratur, later at the gate) | 4 Raffschatten in the Küchenhof (1222/−1172) drop the 4 specimen labels (`item.k3.etikett`) | raffschatten ×4 | 200 XP | cx.21 (the cabinet sold to Holland, then cancelled — `clue.k3.holandre`) |
| `q.k3.lehnstuhl` "Der vergoldete Lehnstuhl" | side | Peter, Hanne's boy, with one of the chairs (Ehrenhof 1202/−1104; `mann` has no roster figure yet) → Peter | three Raffschatten (1195/−1097) want the chair: drive them off, then **escort** Peter to the court gate (1196/−1112.7) | raffschatten ×3 | 150 XP | cx.23 (what the villages took — and why), comic-dark |

The July entry and Strohmann beats allow 720 seconds of outdoor oil on a full tank. There is no
required oil pickup or reward before the Strohmann. The boss quest awards one bottle after the
torch and the following beat starts a full 900-second stage for the fire, garden and kennel route.
Soll leaves the Registratur doorway clear while he briefs the player. Peter waits outdoors until
the final return to the present at the end of the July chapter. At the Orangerie, the February echoes take priority
near the Parterre marker, leaving the nearby servant’s offer and hand-in accessible.

The jaguar stays by its enclosure until Hanne's errand is active. Bannlicht can still
calm it there early and the saved calm counts on acceptance. The jaguar and patrol
hounds react to the visitor independently. Jaguar growls and attacks do not feed the
patrol's nose, hearing or combat warning.

An acceptance closes the giver's conversation. On hand-in, acknowledgements and the first
history line play before close. A hand-in that unlocks a new errand with the same giver
continues directly to that offer instead: Hanne's Festsaal hand-in to the jaguar, Jost's
Zwinger hand-in to the five dog tags, Soll's Baumagazin hand-in to the Pachtzettel. The
Pikeur gives his horn farewell as the last line of his hand-in. The rest of a quest's
history stays available by talking to the giver again.

At the July kennel, Jost's automatic release waits for 75 seconds spent within 35 m of the kennel
area in the correct era. Continue keeps the counted time on new saves. The player can pull the
latch before the fallback and get the same credit.

### 11.4 Kapitel 4 "Der Steinbruch" (1796 → 1840 echo → today) — tier 4, levels 10–12

| Id | Kind | Giver → turn-in | Objectives (place) | Enemies | Rewards | History taught |
| --- | --- | --- | --- | --- | --- | --- |
| `q.k4.zettel` "Ein Zettel auf der Stufe" | main | Marlene (note) → auto | read Marlene's note (`clue.k4.marlene`); Laub's confession (1); Q at the Taleingang (497/−900) | — | 100 XP | — |
| `q.k4.karren` "Die Karren nach Westen" | main | Laub → auto | hold E or Aktion for the carts echo (`clue.k4.karren`); **3 Steinfresser** gnaw the valley guard houses (KB-B63/64, 508/−900) — stop them; the west viewpoint (200/−905): the Hohenburg (`clue.k4.hohenburg`), the carts run backwards (`echo.k4.rueckwaerts`) | Two tier-1 Steinfresser, then the elite; no escorts or extra wave. At the nearby Baumagazin the elite also waits for the first two Steinfresser to fall. | 250 XP | cx.31 Steine auf Wanderschaft |
| `q.k4.baumagazin` "Das letzte Haus" | main | Soll (Baumagazin, 496/−842) → Soll | the lease letter (`clue.k4.pacht`); Peter's cart: Matthes' mark (`clue.k4.stein_karren`, stone 2/4); **3 Steinfresser** (tier 2: two, then the Mauerbrecher) gnaw at the stockpile in the yard (478/−852); then 6 Gruslinge in pairs. One Kräuterbalsam is handed out at Soll's table before the fight (`baumagazin-balsam`, once) | steinfresser ×3, grusling ×6 | 300 XP | cx.32 Das Baumagazin, cx.30 |
| `q.k4.steinplatz` "Der Steinplatz" | main | Laub → auto | Ehrenhof 1796 (1216/−1114): the notice on the pillar (`clue.k4.anschlag`, 1195/−1112); **Der Steinbrecher** (1224/−1116) — defeat it (W7 follows: the Steinfraß); the robbed-out trench (`clue.k4.graben`, 1240/−1193) and its page (`item.k4.seite`) | **steinbrecher** (boss) | 450 XP, **Messstab V (Laubs Lot)** | cx.29 Tod und Schulden (STRITTIG), rm.05 Ausbruchgraben |
| `q.k4.standpunkt` "Standpunkt siebzehn" | main | Laub → auto | the Forsthausbrunnen (1386/−1477): Laub's echo of 1840 (`clue.k4.laub_1840`); Laub's confession (2); the pack **drives** you (lossless) to the Zwinger (today, 1216/−1571) | the pack (drive, threat) | 350 XP; stances `flag.k4_zerstoerer` | cx.33 (the 1840 survey Laub belonged to) |
| `q.k4.stellen` "Sich stellen" | main | Laub (voice) → Jost (the Pikeur, Zwinger today) | **W8: lie down (X or Hinlegen) and light the lantern (L or Laterne) in either order.** One-key mode only needs the prone action. If the pack is still waiting, the reminder suggests landing, lying down or lighting the lantern according to the player's state. Combat is disabled. Jost takes off his hat; the horn. After the hand-over the player **blows the hunt off** (beat `k4_13b`, below). | — (no fight) | 800 XP, **Das Horn**; stance `flag.k4_meute` | cx.39 Der Karlsberg heute |
| `q.k4.zeichen` "Matthes' Zeichen" | side | Peter (Baumagazin, 494/−826) → auto (Laub) | the four marked stones: 1 (bonus: `clue.k1.zeichen`, counts if seen), 2 (Peter's cart, `clue.k4.stein_karren`), 3 in the Ehrenhof rubble 1796 (1240/−1105, guarded by Gruslinge), 4 today — seen from the road at the Karlsberger Hof (483/−839, private ground: look, never enter) | grusling ×8 | 300 XP, Matthes' Zeichen (charm); stance `flag.k4_steine` | cx.31 (Karlsberg stones in Homburg houses) |
| `q.k4.graeben` "Gruslinge im Graben" | side | Laub (after `q.k4.steinplatz`) → auto | clear 3 robbed-out trenches of Grusling swarms (1232/−1188, 1236/−1180, 1226/−1194), pays out at the last Grusling; the Relief 3 comparison remains an independent discovery | grusling ×15 | 250 XP | rm.05 Ausbruchgraben (the "walls" of the prologue are trenches) |
| `q.k4.pacht` "Die Pächter" | side | Soll (after `q.k4.baumagazin`) → Soll | recover 3 lease and demolition notices from Steinfresser lairs on the slope (650/−930, 800/−960, 1000/−1000; they drop them) | steinfresser ×3 | 250 XP | cx.30 Pacht und Abriss (1796) |

**Continue and chapter replay:** The valley entrance, Steinbrecher, well and kennel beats restore
missing quest starts without resetting accepted quests. The drive resumes the shift into today and
marks the kennel even if the player is too far from the well for the pack to appear. A remembered
1840 echo credits the well visit, including in saves already at the drive or kennel. The Pacht
cutoff pays a ready quest and issues a failure only once. A save with the lie-down objective credited resumes
with the pack already gathered and plays the calm sequence through to Jost. The player still talks to Jost and turns in the quest for the horn. At dawn, Continue
finishes an interrupted arrival or keeps the saved position and heading if the player already
arrived. Both final clues are recorded before the chapter can end.

**The horn (`k4_13b` „Abblasen“, playtest round 22):** Jost says „Abblasen musst du“, and the
player does it. Handing in `q.k4.stellen` pays the horn and ends `k4_13`; Jost and the resting
hounds stay. Once the conversation is closed, the prompt „E halten – Horn blasen“ owns E (Jost and
clues wait, as at the kennel gate), three rings under the middle of the view count the notes, and
each note has a caption („[Horn: lang – Ton 2 von 3]“). The horn is the natural horn the
hunt already uses; it sounds while the key is down.

- A note counts after **2.2 s**; a breath of **0.6 s** follows. A key kept down blows all three
  (7.8 s); a press per note works too.
- Letting go early breaks that note off („[Der Ton bricht ab]“). It is blown again; finished notes
  stay.
- The hounds prop themselves up when the horn is raised and settle one after another with the
  notes, the last with the third; then all are down and their eyes are out. With reduced motion
  nobody moves and the eyes go out one pair at a time.
- A player who does nothing for **25 s** hears Jost once (`jost.k4.09`); **12 s** after his line finishes, the horn
  sounds by itself. The idle clock restarts with every press and waits while a line is spoken or
  the conversation is open.
- After the third note Jost's last line (`jost.k4.08`) is heard out, he and the hounds fade, and
  `k4_14` brings the dawn. A reload in the middle keeps the beat and starts the notes over.

Rules live in `src/systems/hunt/hornBlow.ts`; the hunt system runs them on the story cue
`hunt:blow` and reports `hunt:blow {phase, n}`. Tests: `tests/horn-blow.test.ts`,
`tests/hunt-session.test.ts`.

**The way back from the Westblick (round 22):** `k4_3` leads 308 m west to the Kuppe and `k4_4`
333 m back to Soll. The order stays: swapping the beats moves the same spur into the 801 m climb
to the Ehrenhof (1,443 m in total either way) and breaks Laub's hand-overs („Gehen wir ihnen ein
Stück nach“, „Oben im Ehrenhof …“). After the view Laub offers the map, the story makes the travel
point „Taleingang“ known (cue `travel:announce`) and a tip names the map key. The trip leaves 53 m
to Soll. A player who walks hears the `k4-magazin` remarks. Test: `tests/k4-walk-back.test.ts`.

**Decisions the owner can reverse**

- The horn uses the listen key (E, Aktion on touch) and takes it from Jost while the prompt shows.
  The game has no gamepad input; the hold is bound to the action, so a later mapping covers it.
- Note length 2.2 s, breath 0.6 s, idle prompt after 25 s and automatic playing 12 s after the prompt finishes (`HORN_BLOW`).
- An early release costs only the note in the air.
- Notes are not saved: a reload asks for all three again.
- The Museum ending's hint reads „Die Jagd bleibt abgeblasen“ now that the player has blown the
  horn; Laub's voiced lines in the endings are unchanged.
- The way back from the Westblick is an offer (map travel), not an automatic move.

### 11.5 Endings

The [ending design](../content/bible/06-enden.md) covers the choice at the table (museum / burn / keep), the plateau party with credits, and the epilogue assembled from
the player's deeds (§8.6: side quests done, the lantern at the gate, `flag.k3_objekt`), told as a
first-person story, credits, "Ende noch einmal wählen" (title and, after the credits, the pause
menu). The last K4 beat (`k4_15` "Das Feldbuch") has Laub say that what you did and what you left
both count. After the credits the HUD points to Sammlungen, Codex and the ending replay action in
Pause. The ending card presents the ending's own lines, and the presenter is cleared at the credits.
Weiter restores the chosen epilogue when the save is waiting for Zum Fest (the epilogue's button) and keeps the mouse free
while the epilogue is open. Ende noch einmal wählen loads the separate save from before the choice.
`flags['combat.disabled']` is set from the finale on (`k4_11` … `e2`; cleared after the credits).
The fallback epilogue keys accept the pack's value spellings (`herzog_selbst` ≡ `herzog` …).

## 12. Removed and kept

**Removed (from the player's path):**
- The **Chronik board**: case pages with blanks, noun selection, "Prüfen", **batches of three**,
  confirmed / unconfirmed entries (`chronik:fill`, `chronik:batch`, `chronik:case-complete` are no
  longer emitted in play).
- **Noun / word quizzes** of every kind; nouns as an inventory the player sees.
- **Laub's hint ladder for cases** (4 / 8 / 12 min) and "Laub fragen".
- **Losing unconfirmed finds when caught** (nothing is ever lost now).
- **Case completion as chapter gates** (`confirmed`, `caseComplete`, `reading` conditions stay in the
  engine for old saves and tests, but the campaign no longer uses them; turn-ins gate instead).
- The old skill grants on "satz-N" (Chronik confirmations) — they move to quest rewards.
- The PRD's "no combat" (D-003) and "no XP / no levels / no loot" (§6.1) rules.

**Kept:** the real terrain and every era; Q era shifts and anchors; interiors and the burning palace;
the fire and the Steinfraß; the hunt (patrol, par force, drive, finale, snow tracks) as threat; the
menagerie (now calmed in side quests); ghosts / NPC figures and conversations; echoes (hold E) and
examined clues; the codex (40 cards + 8 relief patterns) with sources and confidence; survey skills
and tools (scan, maps, measure, X-ray, plans, pack routes); Laub's dry voice and Marlene; the home base
at the Karlsbergquelle; story beats, checkpoints and wake places; memorials; endings and epilogue; every wow moment
W1–W8; gentle mode and Rauhnacht; accessibility; performance budget; procedural art, sound effects and ambience
(D-007); save format (new slices only, `STATE_VERSION` unchanged).

The Chronik **content** in the packs (cases, nouns, hints) stays in the files for now (validated,
unused); a later cleanup may drop it.

## 13. Tracks, file ownership and merge order

Five parallel tracks. One owner per file; shared files are edited only by their owner. The
architect's contract files are frozen except for additive, documented changes.

| Track | Owns (writes) | Uses (read-only) | Must not touch |
| --- | --- | --- | --- |
| **quests** | `src/systems/quests/**`, `src/systems/npc/**`, `src/systems/chronik/**`, `content/quests/99-test.quests.json`, `content/quests/README.md`, `content/schema/quests.schema.json`, `tests/quests*.test.ts`, `tests/chronik.test.ts`, `e2e/quests.spec.ts`, `e2e/chronik.spec.ts`, `e2e/npc.spec.ts` | contracts, `src/rpg/*`, story actions / conditions, `src/ui/pause-pages.ts`, `hud.stack/dock` | combat / progression folders, `src/ui/hud.ts`, chapter story / quest files, packs |
| **combat** | `src/systems/combat/**`, `src/rpg/enemies.ts` (numbers, new ids), `src/player/player.ts` (additive), `src/systems/hunt/**` (Bannlicht scatter), `src/systems/menagerie/**` (calm / catch), `tests/combat*.test.ts`, `e2e/combat.spec.ts` | contracts, `src/rpg/types.ts`, `src/rpg/stats.ts` (`deriveStats`) | quests / progression / npc / chronik / story folders, `src/ui/hud.ts`, content |
| **progression** | `src/systems/progression/**`, `src/rpg/items.ts`, `src/rpg/stats.ts`, `src/ui/hud.ts` (only if a dock is missing; prefer docks), `tests/progression*.test.ts`, `e2e/progression.spec.ts` | contracts, `src/rpg/types.ts`, `src/ui/pause-pages.ts` | combat / quests / npc / story folders, content |
| **contentA** | `content/story/00-prolog`, `01-kapitel-1`, `02-kapitel-2`.story.json; `content/quests/00-prolog`, `01-kapitel-1`, `02-kapitel-2`.quests.json; `scripts/content-build/{prolog,kapitel1,kapitel2}.mjs` (+ their generated packs); `content/bible/01–03` (rework notes); `e2e/helpers/{prolog,k1,k2}.ts`, `e2e/chapter-{prolog,k1,k2}.spec.ts`; their `it` blocks in `tests/story*.test.ts`; `tests/quests-content-a.test.ts` | everything else | system code, other chapters, `codex.mjs` / `speakers.mjs` (ask the architect) |
| **world** (round 2) | `src/world/**` (`route.ts`, era looks), `src/systems/scenery/**`, `src/systems/travel/**` (survey points, map UI, route POIs, Wegweiser), `tests/travel.test.ts`, `e2e/world.spec.ts`, `e2e/scenery.spec.ts` | contracts, combat / story / quests hooks and events, `src/ui/pause-pages.ts` (`addPausePage`) | combat / quests / story folders, content |
| **contentB** | `content/story/03-kapitel-3`, `04-kapitel-4`, `05-enden`.story.json; `content/quests/03-kapitel-3`, `04-kapitel-4`.quests.json; `scripts/content-build/{kapitel3,kapitel4,enden}.mjs` (+ packs); `content/bible/04–06`; `e2e/helpers/{k3,k4}.ts`, `e2e/chapter-{k3,k4}.spec.ts`, `e2e/campaign.spec.ts`; their `it` blocks; `tests/quests-content-b.test.ts` | everything else | system code, other chapters |

Architect-owned (frozen, additive changes only, announce in this file): `src/systems/contracts.ts`,
`src/rpg/types.ts`, `src/systems/story/{types,engine,validate,validate-cli}.ts` (RPG parts),
`src/player/input.ts`, `src/ui/pause-pages.ts`, `src/systems/index.ts`, `docs/ACTION-RPG.md`,
`docs/PRD.md`, `docs/ARCHITECTURE.md` (each track adds its own system section at the end of §12).

**Merge order:** progression → combat → quests → contentA → contentB (content last: it depends on
the systems only through the contract, so it can be written in parallel and merged last). After the
merge: full `pnpm e2e` once, then the campaign spec.

**Every track:** `pnpm typecheck`, `pnpm test`, `pnpm validate`, `pnpm build` green; e2e: smoke + its
own specs on its `KQ_E2E_PORT`, with screenshots `test-results/screens/<prefix>-*.png` that the
track looks at; ARCHITECTURE.md section for its system; commits end with the co-author line.

## 14. Risks and open questions

| Risk | Mitigation |
| --- | --- |
| The studio credit could block loading feedback or start a game on skip (TASK-248) | Keep the dial and errors above the credit (about 1.25 s from its first painted frame). The menu stays inert until timeout, click, tap, Enter, Space or Escape. Reduced motion keeps the credit static. Returning to the title skips it. |
| The tour group stood stiff for the group photo: the walk bodies had no clip for a pose (round 22, TASK-243) | While the phone is up, a gather that faces the player looks into the lens and waves on seeded clocks (the first wave after 0.2–4.7 s, then every 4–7 s; about a third wave at a time). Reduced motion keeps the look and drops the waves. The pose ends when the phone goes down, the group moves off or a conversation takes the body. The photo judge scores positions, so the stars do not change. |
| A direct July jump showed scenery fire without Rauch (round 26) | The climb, choice and escape all configure the threat. Smoke tracks individual room polygons and floor heights, plus proximity to burning rooms. On the 300-second schedule, the vestibule burns at ignition, the Prunktreppe smokes after 11.4 s, the south servants’ stair after 18.4 s and the south Durchfahrt after 20 s. The Festsaal holds the clock during the choice and shelters the visitor while inside the room. Crouching on the escape drains Rauch. |
| The Festsaal implied that its locked props were ready to take (round 26) | The choice objective changes after the explanation. The prompts describe the commemorative handle, the ducat and the ticking clock. Stair loot stays in the ground-floor vestibule. |
| The Glutlinge disappeared from the stair while Laub praised a player who stood still (round 26) | Their area attack consumes them. A caption reports the burst, and the encounter keeps its count while Laub’s praise requires a clear without self-bursts. |
| One punish window could end the Strohmann’s first phase (round 26) | The first half of the phase is the damage budget until the second attack opens a recovery. Reaching it shows the knot closed at once (marker and boss band; the recovery keeps its length), and further blows glance off with the bounce cue (never a silent zero). Garbe uses its late tell for a full roll. The Quaderwurf retains the point from the committed part of its wind-up (the shared 70 % commit, 0.33 s before release). The Wuchthieb queues one light follow-up; a press still held when it ends starts the next charge. |
| Jost’s payout arrived after the horn, and a long hold began a second note (round 26) | The payout can use the regular notice lane before dawn. Each 2.2-second note takes another press. Laub’s Zwingerhaus line expires at the site boundary. |
| Room labels, compass distances and delayed notices overlapped live controls (round 26) | Room labels truncate before the compass. On the shortest phones distance text yields to the radio. Room notices expire on leaving. A pickup that spends its full lifetime under the radio is discarded. The staff hint waits for a quiet moment. |
| The Diener’s side quest overwhelmed the winter loadout (round 26) | Four ordinary hounds come in pairs, with four seconds between them. A hound that would spawn within eight metres enters along a clear lane ahead. The crates open after the fight. The loading yard leads to the current Mannheim step while the accepted job stays in the tracker until hand-in or expiry. |
| A side quest whose last step lay in another era showed a bare title (round 26 review: „Matthes’ Zeichen“ in 1796 after stone 3) | The tracker hides another era's step only while a step of this era is open; a present-day step that does not say so reads „Heute: …“. |
| Burning Ehrenhof quest routing (R19-1) | Fire keeps the vestibule and stair approach walkable until collapse. The optional Glutlinge marker routes through the stairwell. All quest leads share 1,024 expanded ground nodes per frame and 4,096 per rolling game second. Failed searches wait for a changed start cell, destination or collision state and a retry delay. A door or objective marker remains available while routing. |
| A tour dog can obscure the player at the third-person lens (round sixteen) | Apply the same distance and sight-line fade band as for tour visitors to Diane and Bijou. The viewfinder and camera overrides keep their full bodies. |
| Route guidance can cross a cinematic subject (round sixteen) | Hide waymarks and the travel trail for the lifetime of the camera override, including the hand-back blend. The route and its remaining display time resume with the player’s view. |
| Laub talks while the first arrival gives the player nowhere to go (round sixteen) | Point to the Bleiche as soon as the player is free in 1789. Keep the coat interaction and quest offers after the briefing. |
| The deer shot can show the objective beam, and a crowded 640×360 fight HUD overlaps (round sixteen) | Keep quest beacons hidden until the cinematic camera slot releases. Use the single-line pointer-lock instruction on narrow landscape screens and check the boss, telegraph, caption, radio and notice together. |
| Stealth and checkpoint instructions arrive too late or conflict (TASK-240) | Show crouch, prone and lantern controls at the last Irrlicht. At the Taleingang, starting the echo clears the stall hint. The map hint waits while the era crossing is available at the wake anchor. A July fire wake names the Ehrenhof, and smoke cannot claim a player already knocked out by combat. |
| The Karlslust patrol crosses the marked sneaking approach (TASK-240) | Give the hounds three patrol beats on the dry west and south shore of the Schwanenweiher, at least 17 m east of the Schwanenweiher–Rondell approach (crouched, unlit sight is about 14 m). Every beat end is on land, so no hound slides along the bank toward the route. The crouched, unlit route stays clear through patrol cycles and pauses; upright without the lantern is risky; a lit walker is caught. The Wegstein that stood on the shore moves to the meadow west of the pond. |
| Hanging sheets obscure the Bleiche fight at the lens (round sixteen) | Apply the scenery surface fade to the animated linen shader. The sheets still cast shadows and provide cover for stealth. |
| The initial finder frame can show the player’s sleeve and bark at the lens (round sixteen) | Hide the avatar when the raise reaches the finder. Clear trunks at the phone lens, keeping the scenery along the shot. |
| A topic question can switch the speaker’s form of address (round sixteen) | Declare the address for each topic menu in the voice bible and check the matching spoken lines. |
| The collection notices can show 3/4 before 2/4 (round sixteen) | Count found clues at discovery and suppress any stale count when the notice reaches the HUD. |
| An opening map hint or a second speaker can cut the radio line (round sixteen) | Queue priority hints behind the current reading slot, keep shorter clips visible, and pause and resume the original line for explicit scene interrupts. Hold the opening map announcement behind the briefing. |
| A repeated remark or a remark about an approach the player has finished can interrupt the chapter’s rhythm (round sixteen) | Guard spoken text for three minutes, including lines queued in the same scene. Keep retry prompts available and retire a walking remark at its arrival zone. |
| The dodge lesson describes a jump during other wind-ups (round sixteen) | Pick the instruction from the eligible attack. Use the active dodge control and keep the early HUD version before Laub is introduced. |
| A route recalculation or a loading NPC can change a running objective’s wording (round sixteen) | Keep the goal text in the quest lead. Use the world mark for generic route directions, and resolve Soll’s approach and offer as one goal. |
| The Wachhaus repeats its approach explanation and delays the first attack (round sixteen) | Give the instruction once, and let enemies take position during the reading grace with their next wind-up held. |
| A paused caption could expire (round 22) | HUD captions and their queue run on game time. The recorded voice pauses with its subtitle page. |
| Parenthesized key labels repeat a touch button’s name (round 22) | Goal and hint text uses a single button name with the touch gesture or intended action. |
| Bannlicht crowds the tracker on a short screen (round 22) | Short objective labels and a separate control line leave room for the tracker, vitals, minimap and prompt. |
| Radio lines delay payouts (round 22) | The side dock gives the payout five visible game seconds before deferred radio lines or the next banner. A giver’s hand-in and open pages go first. |
| A player can spend their healing before reaching the Wachhäuser (round sixteen) | Hand over one Kräuterbalsam on approach to the Taleingang, in either era, and keep the receipt through Continue and retries. The chapter shortcut includes the late July quest payouts. |
| The Baumagazin announces a return while another group is about to engage (round sixteen) | The Steinfresser clear first. An audiovisual warning gives six seconds before the Gruslinge arrive two at a time. Soll’s hand-in opens when all six are gone. The Bleiche Foliant folds away with the last Mahnbrief. |
| A crouching player gets close to the frost sentries on the marked bypass (round sixteen) | Move the sentry beats away from the bypass. Keep the 12-second reading window and the upright risk in the cones. Repeat the warning on a new approach when needed. |
| A player can walk straight to the marker and then retry from a checkpoint (round sixteen) | Place remarks along both the drawn route and the direct shortcut. Retire deferred remarks on arrival and remember heard remarks for the session. |
| A campaign walk slot can pass during story dialogue (round sixteen) | Keep one deferred remark per route leg, and offer it in the next quiet slot, including at the end if the leg is still active. The route spacing stays the same. |
| First approach to the Festsaal | The fixed-step marker follower starts the authored July smoke clock, walks upright and waits three seconds at the west vestibule door. It reaches the Festsaal at 0.526 smoke in 22.83 seconds. The first-attempt and retry exposure rates are covered by `fx-fire.test.ts`. |
| Credits skip feedback | The Enter hint fills over the one-game-second hold and resets on release. The fill has no easing and works for both the ticker and the reduced-motion list. |
| A clue's turn-in starts under its page | A discovery can queue a page after publishing its event. The matching authored reaction and automatic turn-in wait one update for the page to queue and then wait until it closes. A discovery without a page releases speech on the next update. |
| Round 18 freeze recovery and short camera booms | A crossing checks live holds when it finishes. If a cinematic camera owner fails, the camera returns to the player. Close walls bring the lens to shoulder height, and the avatar's lens fade keeps the view ahead open; with the lens inside the head (under 0.5 m) the avatar is not drawn at all, in a fight too, so no dithered body or spectacles float over the view. |
| Smoke and crowded boss captions on compact screens | The smoke gauge and subtitles have separate space. A live boss telegraph and notice shorten the radio card's scrolling viewport while the caption and telegraph keep their full text. |
| Cropped place names and interrupted briefings (TASK-235) | The minimap keeps the survey sheet under its paths and footprints and draws the nearest place name beside north only if it fits in full (otherwise none). Names printed on the sheet itself are part of the raster and can still be cropped at the edge. A priority cue queues behind a story or quest line still being read or voiced unless it explicitly interrupts. |
| Keyboard HUD collisions in small windows (TASK-235) | At 640×360 and 800×450, the left column holds the objective, tracker and vitals. The central combat band clears the map. Captions clear the dialogue, and Pause uses three columns. Playwright checks paired HUD boxes and viewport bounds. |
| The tour deer did not read as deer from the sneak path (TASK-080, 2026-12-03) | Both wore the horse model scaled down. They now wear the CC0 deer of the same pack (same rig and clips), re-proportioned toward a roe per bone and recoloured: winter coat, white rump patch round the haunches, white chin. The fawn is four fifths of the doe's height with a child's head. Grazing uses the long neck from a level back on straight legs. Behaviour, radii, captions and the photo targets are unchanged. Open: the first shutter's cost on a slower device (TASK-202). |
| Interrupted conversations and quest hand-ins (2026-12-01) | Record each once-only NPC line when its full text is visible. Save hand-in rewards with quest completion in one checkpoint. A room objective can credit current occupancy when it opens or resumes. |
| Skipping the Westblick view on Continue (TASK-191, 2026-12-01) | Restart the authored view from a pending 1796 checkpoint. An in-view checkpoint in 1789 returns to 1796 at the saved position. After the return the Baumagazin lead remains available. |
| Combat state at input and save boundaries (round 13, 2026-12-01) | Bolts and charges check their path between samples. A non-finite encounter tier uses tier one. Hound lunges read the same dodge window as combat. Continue clears unfinished combat actions and any rewards queued by the outgoing session. |
| The travel map can distract from a chase retry (2026-12-01) | Travel suggestions wait while the Karlslust chase, the frost patrol or the February Parforcejagd needs to be played, and fast travel waits in their past era. The present keeps the map's way back to the anchor. |
| Hidden-tab travel (TASK-213, 2026-12-01) | The arrival curtain clock stops while the tab is hidden. Landing and its autosave wait for visibility and the rest of the clock. |
| Tour camera crowding (TASK-230, 2026-12-01) | Nearby people and selected scenery dither at the third-person lens. The guide stays solid during a conversation. The walk formation leaves the trail centre open, and the outdoor rig tests lateral clearance when the terrain crane is exhausted. |
| Tour view on the real GPU (TASK-230, TASK-022, round sixteen, 2026-12-03) | People at the lens or between it and the character are not drawn at all (a 20 % ghost the size of the frame was a screen of noise). The boom passes over low props (solids carry a top), so the Quelle's trough, wall and boulders no longer press the camera into the head. The tour dogs heel outside Jost's file and turn to where they go when the crowd moves them. |
| Guided tour walks (TASK-231, 2026-12-01) | Route-distance remarks and a short chestnut detour give the walks optional activity. The nearest group member sets the wait distance. The guide stops first and calls once the visitors settle beside the trail. |
| World transitions can overlap (2026-12-01) | An interrupted trip releases its curtain and its pause. A slot load discards the outgoing era effect and its arrival actions. The phone lowers on a crossing or capture. The Festsaal choice waits while the player is frozen, and an era change retires waiting barks. |
| Kennel progress restarts on Continue (TASK-212, 2026-12-01) | Preserve the July gate’s local clock on new saves. The present-day pack resumes calming with the objective already earned and proceeds to Jost. |
| July kennel fallback fires on arrival (TASK-191, 2026-11-30) | Only local July game time counts toward Jost's 75-second fallback, leaving the latch action available after time spent elsewhere. |
| Interrupted play and presentation (TASK-204, 2026-11-30) | Continue closes interrupted shots as skipped and lets unfinished echoes start again. An active cinematic suspends court ejection, and WebGL context loss pauses the game before threat clocks can advance. Defeated casters lose their projectiles and their landing warnings. See the [17 decisions](PRD.md#decided-2026-11-30). |
| Finale drive and notice visibility (TASK-205, TASK-108, 2026-11-30) | Drive navigation follows the pack's intermediate waypoints. Continue derives the current leg from the saved position. A warning explains the shortcut and a soft catch restarts beside the Brunnen. On marked chase legs, players can walk or stop for 20 seconds, and bites still cost ground. The frost marker skirts the sentries. The active-hunt follower uses the shipped terrain and player collision. Input refusals stay readable during radio and boss reveals, and granted supplies wait out the title. Deferred clue pages release after interaction prompts clear. |
| Losing progress while closing or restoring the game (TASK-207, 2026-11-30) | Snapshot the live pose, defer through crossings, falls and cinematic playback, and write objective completions and finished memories immediately. Continue settles the Pikeur's departure without restarting the fight. Keep old slot bytes on write failure. |
| German campaign text (TASK-208, 2026-11-30) | Use the player-facing glossary in `docs/design/glossary.md`. Keep objective copy within 72 characters after resolving the default controls. Name the marked document in its prompt, place extra directions in contextual hints, and retire patrol advice when the relevant action is done. |
| Round-seven playtest (TASK-199, 2026-11-30) | The echo clock follows fixed updates. Leaving its staging area files the memory without a modal and releases dialogue and the card slot. A second clue can take E even before the player crosses the staging boundary. The shift prompt, tracker and shared lead use the same anchor on return. Oil drain runs after the combat update and pauses through staged scenes, dialogue, cinematics, boss reveals and the whole boss fight, with a minimum three-second opening pause after a reveal. An engaged kill lead follows its living target at its current height. Waypoint labels hold through inconclusive route refreshes. Authored speech suppresses barks between its lines, and early combat captions keep the phone refusal readable. |
| Doorway reversals, skipped tour arrival and playtest feedback (TASK-198, 2026-11-30) | The shared objective lead selects an entrance connected to the destination, keeps its direction through reveals and checks door clearance against the walking collider. The follower checks both palace doors and room starts on the loaded shell. The tour's three arrival lines finish before the chapter card. A blocked phone attempt uses an immediate combat caption with a short cooldown. `?nosave` keeps settings changes in memory. |
| Unstated conditions and mistimed guidance (TASK-197, 2026-11-29) | Both input modes name the lantern condition at the Rondell and at dark documents. The Rondell reminder waits three seconds in range, then expires on compliance or departure. The admission marker names the gate throughout its approach, and offers leave existing arrival briefings in charge of the coat. Local instructions expire on departure. Bird and court loops and captions follow the active world lighting and the season. Compact touch tests exercise the visible minimap alongside the compass, vitals and Bullet-Time chip. |
| Interrupted campaign scenes and required fights (TASK-190, 2026-11-29) | Restore tour transfers and the Westblick return from saves. Recover the February chase memory at the Orangerie and the July kennel release from the open gate. Show return anchors in the present and mark the finale approach. Use main-route combat builds to verify the mandatory encounters. |
| Turns, throws and framing in the night playtest (TASK-105, 2026-11-28) | The body aim and close-landing hint explain the difference between a hit and a lure. Aim and flight use the drawn watcher body, including a live character bound to the placement. Witnessed throws hold suspicion and cannot lure that watcher. A separate throw made from cover can still lure the watcher during the hold if the player is out of sight at impact. Liese’s shout cuts in on both layouts, including when lowering the phone. A cut-short line restarts with its original dialogue group and completion marker. A line counts as delivered once its recording ends or its unvoiced text has been fully visible for at least 2.2 seconds. The phone hides sight fans through lowering. |
| Night playtest HUD and render fixes (TASK-104, 2026-11-28) | Dialogue holds arrival rewards and notices in the shared slot. At the spring, the Bussole notice takes priority and clears on the jump once shown. A queued Bussole waits through the entire shift and appears once the slot clears in 1789. Short landscape layouts free the centre and give the readouts and touch glyphs room. The lantern touch button follows availability. Phone motion reverses from its current position. Stealth and caught warnings suppress the sprint tutorial. Shadow draws restore temporary visibility even on error. An unseen award card is skipped on load, while earned items, levels, skills and talent points are retained and unspent talent points get one reminder with the route to Ausrüstung & Talente. |
| Own-work model credits (TASK-003, 2026-11-28) | Release original models as CC0 and name the author in `public/assets/LICENSES.json`. Link to the Git-tracked editable source under `art/<track>/` on the repository's GitHub `main` branch. |
| Slow arrival and unclear coat lockout (TASK-102, 2026-11-28) | The first shift releases movement before Laub speaks. The brief explains the coat before giving directions. A catch shows retreat instructions and an eye until the player leaves the green. Liese shares watcher distraction and takes witnessed throws or hits as tells. The pre-gate lantern stays off, watcher captions follow actual movement, and the sprint tip clears at the deer objective. |
| Laub's „Nur Steine“ line can expire while earlier dialogue plays (TASK-099, 2026-11-28) | Pack dialogue from the event that completes the beat keeps its place through beat retirement and the handoff into the endings. Runtime tests cover waiting and active reactions, plus ordinary retirement. |
| Chestnut distraction review (TASK-095, 2026-11-28) | A chestnut hits the first obstacle or body along its flight. A court heading takes priority over proximity gaze, the 20 s wary period starts on arrival at the post, and Misstrauen suppresses noise feedback. Muting the throw cancels aim and buffered throws. Throw animations expire while hidden and clear on teleport. |
| A chestnut as a free pass through the court (TASK-095, 2026-11-28) | A distracted watcher is away for 9–15 s, then wary for 20 s and only glances; the gate's inspector never leaves; a throw seen by a watcher and a chestnut that strikes one raise suspicion; a watcher that reaches Misstrauen breaks its search off. |
| Present-day survey tripods appeared in historical eras (TASK-089, owner decision 2026-11-28) | Travel streams and activates the eleven tripods only in the present. Era changes discard their meshes and close their discovery banners. The first map tip records completion after its banner has had a chance to paint and names the active map control. A pending tip stays in the save and can appear on returning to the present. Known map destinations remain usable under the existing travel rules. `tests/travel-era.test.ts` covers every playable past era. |
| After the spring moved to the south-west flank the arrival in 1789 faced the fountain and a wooded slope, the palace behind the player (TASK-089, 2026-11-28) | At the shift's midpoint (screen covered), after touching the water or continuing a present-day `tour/t18` save, the spring puts the player six metres from the water on the line to the Corps de logis and turns them to it (`arrivalSpot`, `PALACE_SIGHT` = the fire's centre, `ARRIVAL_PITCH`), and lets the camera go from the water. The steps are needed: turned in place at the trough, the over-the-shoulder boom was squeezed against the fountain and craned over the flank, looking down on the player's head. Computed, so it follows the spring to either flank. `tests/quelle-arrival.test.ts`; real-GPU frames from `e2e/gpu/arrival.gpu.ts`. |
| A quest banner on the chapter card of „Der Hof“ (seen in a capture that ran the timeline under the card) | `k1_0` also waits for `k1.karte`, which only its entry list sets in an action the card holds back; so `k1_0b` and its two offers never start while the card shows, also on a replay where Laub's lines are already said. A beat jumped to directly is the opening beat and its offers are gated as before. `tests/story-card-hold.test.ts`. |
| Round-three campaign playtest (TASK-192, 2026-11-29) | Ready givers offer „Übergeben“ when approached, with a clear indoor range of 4.8 m and space to interact with nearby documents. The Küchenhof and Raureif encounters stage their counted enemies while retaining quest credit and saved kills. Liese’s favour expires Laub’s earlier directions, the sprint tip expires when delayed, and the court guard warns once per playthrough. Chapter 4 opens with the same afternoon named by its first quest. |
| Round-five combat and interaction playtest (TASK-196, 2026-11-29) | A knockout, era shift or Continue keeps recorded primary kills and fixed escort and second-wave defeats. A Glutling that bursts on the Prunktreppe still counts toward its own bonus objective. The Taleingang echo starts on a completed listen hold and offers the prompt again after an early release. Combat takes the HUD first at the Bleiche. The gate briefing and new-task banner wait for the fight, with background captions limited to two at once. |
| Round-five marker playtest (TASK-192, TASK-194, 2026-11-29) | The return lead shares the actual shift anchor, and the Bussole, compass strip, map and world marker follow its current walking leg. The final leg has a 4.8 m corridor after acquisition compared with 3.2 m for intermediate legs. The frost patrol ends at the hedge or with a catch and a wake instruction on the radio. The Parforce marker advances over the terrace and around the Orangerie. Returning to the Festsaal after smoke keeps the upper-storey target. |
| Round-four campaign playtest (TASK-194, 2026-11-29) | The marker leads to an offered main quest’s reachable giver. Conversation topics that advance an open talk objective use the quest exclamation mark. The Karlslust page, Mannlich’s second memory, and the farewell at the Kabinett wait for their prerequisite clues. The two frost-trail caches and the Raureif detour stand clear of the route. The Wachhaus and Schwanenweiher lights arrive in groups of two and three respectively before their final pairs. The trench packs follow West, North, South. |
| Round-three wayfinding (TASK-192, 2026-11-29) | Arriving within a 1.6 m waypoint ring or passing its approach advances the marker. The route keeps its progress through walkable bends and carriage passages. The controller-driven follower checks the shared lead with real collision, slopes and interior floor transitions. The Nordflügel passage keeps outdoor camera framing through its arches. |
| Palace and campaign wayfinding (TASK-107, 2026-11-29) | The tracker, diamond, beam, Bussole, compass and minimap use the same clear lead point. A needed corner stays visible until the next leg is walkable. Save loads, era changes and teleports recompute the route from the new position. Following it takes the west approach to the Ehrenhof inspection, then the carriage passage in the North Wing to the Registratur. The room graph picks the next open door or stair landing. The Wegweiser and stall hint follow the lead point as the player rounds a corner. The campaign audit checks each resolved quest marker leg with terrain, building walls, gates and scenery colliders (`tests/campaign-wayfinding.test.ts`). |
| Deer stop and Bleiche playtest (TASK-107, 2026-11-29) | Gerold's visitors gather east of the downhill deer approach. The throw prompt appears at the stop when the visitor carries a chestnut. Taking the coat and earning it remain distinct ways into the court. Asking Liese brings a Foliant alongside the three Mahnbriefe, after which the marker brings the player back to her. Her warning interrupts radio chatter and holds the quest banner until the caught moment ends. Liese and the Hofgärtner can offer conversation from 4.8 m on a clear approach. Soll keeps the shorter reach so the player can examine documents at the Registratur shelf and on the Baumagazin table. The Hofgärtner recognises Kaspar's coat, and Laub explains VAT as its own unlock card closes. |
| Tour and Der Hof progression (2026-11-29, TASK-081/100/102/103/105/106) | The Bussole comes up when the player approaches the glint from the forecourt. The water prompt uses the same facing-independent reach after Laub's introduction. A hidden or still-loading deer contributes zero visible pixels. Diane and Bijou wait outside the parking-lot visitor gaps before following Jost. Continue skips the obsolete arrival brief when the coat is already owned. The gate objective keeps the inspection directions visible. Watchers participate once their body can draw. The Ehrenhof travel redirect still uses the assigned post when the camera is far away. A chestnut leaving a footprint edge carries on. A deferred clue page gives the talk prompt and conversation the interaction button. Continue restores Laub’s pending final Chapter 5 clue line from the owned clue, the current beat and the list of delivered lines. A long idle pause can finish the gap between notices while preserving their reading time. |
| The coat at the Bleiche: marker 4 m off, „E Untersuchen“, and walking in upright had no consequence (playtest 2026-11-28, TASK-089) | The story objective and the quest step point to the reach spot behind line B (`COAT_REACH`). The marker, bearing, prompt and watch open together in `k1_0b`. Players already in the watch circle get two seconds to react. A clue can name its prompt (`prompt_de`: „Rock nehmen“). `k1_0b.liese-sieht`: upright inside the front of the green (3.6 m round the lines before her) clears `k1.rock.frei`, which the coat's clue requires; Liese calls out and the objective says to back off. `k1_0b.liese-ruhig` frees it once the player is 14 m away. Crouched, round behind line B, or after asking her, nothing happens. `tests/k1-disguise.test.ts`. |
| Six minutes after the gate the lantern sent the visitor back to the present (TASK-089, 2026-11-28) | No oil meter in the day part of „Der Hof“. Load clears obsolete daytime meters before Hunt can empty a saved lantern. The story calls for the return at `k1_6` after the Zwinger. At night, the return tutorial records completion when it appears and names the keyboard binding or the touch button „Epoche“. `tests/story.test.ts`, `tests/hunt-session.test.ts`, `e2e/chapter-k1.spec.ts`. |
| Chestnuts as a ranged weapon or a free way past the pack (TASK-090, 2026-11-28) | A throw does 4 damage (a third of a first Hieb), 1 against armour, elites and bosses, never the last point, and staggers a small enemy at most once every 4 s. Only a calm or suspicious patrol follows the noise, with one hound, and that hound is warier afterwards. The chapter 2 chase, the drive and the kennel finale ignore it. |
| „The spring is not in the live game anymore … the spring is on the right side of the Schlucht“ (owner, TASK-087, 2026-11-28; with TASK-081) | Nothing had been deleted: the set and the water still built in every era. Three things hid it. **Title:** sets and the spring's water are built in the fixed steps, which stand still under the title, and since the spring is home every save rests there, so „Weiter“ opened on the bare hollow; the title now builds the home set and its water per frame (`TITLE_SETS`). **Side:** the set stood at the OSM node on the north-east flank, on the left of the tour path, its wall end towards the arriving group, the guide's stop behind the wall. OSM puts the node 2.3 m right of the footpath and inside its hairpin, the brook stays on that side, and the 1 m LiDAR shows the spring hollow and the channel at the foot of the south-west bank (1058.5/−830.5). `QUELLE` moved 1061.0/−834.5 facing 234° → 1058.5/−831.0 facing 24°; the trough stand 1059.3/−833.1 stays (yaw 50 → 204), so chapter checkpoints keep their place. The brook leaves the trough to the right, the trail forks off the path to the forecourt and on to the hairpin, the steps reach the path's upper leg, the guide stops on the trail left of the trough and the group stands across it (14 slots). **Water:** the brook's run is a hand wide with moving sky streaks and foam, the trough runs over at its low end in a fall of half a metre, big ferns and mossy boulders dress the shaded hollow. **Find (TASK-081):** during „Nachsehen, was im Trog glänzt“ E „Untersuchen“ is offered anywhere before the trough, whatever the view (`quelle.find` → `quelle:find`); the marker is on the forecourt the arrival trail leads to. `tests/quelle-place.test.ts` holds the side, the registration, the wakes, the stop and the markers; relief re-baked (`pnpm prepare-data --mesh-detail`) |
| The deer photo scored „Perfekt!“ with no deer in the picture, and the doe seemed never to react (playtest 2026-11-28, TASK-080) | The judge marched sight rays that plants do not block. Targets with a drawn body are now measured by pixels once at the shutter (`photo/visibility.ts`: each subject alone, the scene without them, the subjects depth-tested against the scene and each other, one 360 px target): under 35 % of the silhouette is „Verdeckt“, the third star needs 70 % in the open and 1.8 × `minFrac` of the frame, a bound pair scores as its weakest member, and the card names what to change. The doe did react, unseen: an upright walker made her bolt at 20 m without a word and the pair landed behind ferns. Now: a glade at the grazing spot (route stop `clear`), glances while grazing, alert from about 27 m but only watching outside the flee radius, one step aside, a flight that ends on open ground, captions for the head lift and flight, „Und weg.“ / „Zu schnell.“ after every flight and 60 s for another try. Continue restarts the minute if the retry was still pending when the game was saved. Chestnuts: a landing nearby turns their heads for 8 s, a hit sends them off. Not done: the wide 1× lens still shows the pair small (the tip names the 2× zoom), and the coat stays grey as designed. `tests/photo.test.ts`, `tests/photo-visibility.test.ts`, `tests/animals-deer.test.ts`, `tests/animals-system.test.ts`, `e2e/tour-slice.spec.ts`. |
| The first time travel was a look and a return: 25 s in 1789, a fade, the present again, a second touch (TASK-089, 2026-11-28) | The touch at the trough is the journey. `tour/t18` is the arrival (shift with `onResume`, no fade, completes in 1789), „Der Hof“ `continues` where the player stands, `k1_0` asks for no touch. Old saves: `migrateFirstJump` (`src/systems/story/migrate.ts`), the `k1_0.heute` anchor as a net. A room-bound NPC placed before the interiors can answer no longer gets the player's storey, so it moves into its room instead of standing on the player; the servant also has coordinates. `tests/tour-handover.test.ts`, `tests/story-runtime.test.ts`, `e2e/quelle.spec.ts`, `e2e/chapter-k1-quelle.spec.ts`. |
| Phone and HUD polish (TASK-103, 2026-11-28) | N or the touch camera button reverses the raise and skips to closed during lowering. The open lens survives camera switches, and both third-person rigs hold the phone even when the lens hides the avatar. Reduced motion uses a static phone pose. The 1789 Vestibül test covers open and closed door reveals. Sound captions run on browser timers, and live toasts spend up to 250 ms per visible, unpaused frame after a chance to paint. |
| First-tour crowd bottlenecks and late guidance (TASK-100, 2026-11-28) | Gathered visitors leave player-width passages between arcs. The tracker shares the moving group waypoint distance with the marker. The Bussole follows navigable approaches on door routes. The 1789 arrival shows „Laub zuhören“, Laub gives the Bleiche brief in the first 1789 dialogue, and the coat step opens after the arrival dialogue. The first chestnut shows throw help in the HUD. At least 30 seconds pass between captions for the spring's glass clink. |
| The tour guide offers a talk at his stops that opens an empty box (TASK-076, 2026-11-27) | A person takes E only while it has something to say: a greeting that can still play, a menu topic, a quest topic, or a silent figure without any lines. A forced open with nothing to say shows „(Schweigt und sieht dich an.)“. The guide's car-park greetings belong to stop 1 (flag `tour.station1.ready`). `tests/npc-talk-waits.test.ts` keeps beats from waiting for a talk with someone who has nothing to say; `tests/npc-has-words.test.ts`, `tests/npc-encounter.test.ts`, `e2e/tour-slice.spec.ts`. |
| Photos vanish on reload and cannot be kept (TASK-006, 2026-11-26) | Every shot with signal is stored on the device: IndexedDB `kq-photos` holds a full JPEG (≤ 1920 px), a thumbnail and the shot's metadata, or memory where IndexedDB is blocked. The gallery opens with G on the phone, its „Galerie“ button on touch, or Pause → Album. It shows a grid, a full-size viewer, Löschen, Herunterladen and Teilen (the OS share sheet where files can be shared, else a download). At most 100 photos; beyond that a toast instead of a silent drop. The photos are not in the save, and the gallery says they live only on this device. `tests/photo-gallery.test.ts`, `e2e/photo.spec.ts`. |
| Talk prompts read „Mit Der Hofgärtner sprechen“ (TASK-078, 2026-11-27) | The prompt takes the speaker's dative form (`dative_de` in the speakers pack, e.g. „dem Hofgärtner“, „einem Gardisten“), else the name. Every speaker named with an article has one; `tests/npc-prompt-name.test.ts` checks the packs and every placed person, `tests/npc-encounter.test.ts` the HUD text. |
| Era hazards outlive their pack or target a different pack (TASK-028, 2026-11-26) | The second fire ring targets a member of the triggering pack. Despawning or dematerialising the responsible pack cancels its hazards. Regression tests cover the impact window for falling stones and both removal orders for fire rings. |
| Photo handoff on busy frames and uneven ground (TASK-005 review, 2026-11-28) | The shutter waits for the placed lens. The glide checks terrain, walls and room boundaries and stays at the shoulder when blocked. The lens can sit in an open door reveal with wall, floor and lintel clearance. Combat, scenes and chestnut throws can end lowering early. Pressing N on the same tick as a throw during lowering leaves the phone closed. Photo zoom and gallery follow phone input, and switching to first person or enabling reduced motion cuts an active glide. |
| The phone cuts into camera mode with no sense of a real device (TASK-005, 2026-11-27) | N and the touch button take the phone out of the pocket: the upper-body Interact from the hip to the arm held out, a phone made in code in the right hand, the camera gliding from the shoulder into the lens, then the viewfinder; about 0.9 s up, 0.7 s back. N reverses the current motion and the shutter can finish a raise. Every forced close (fight, cut scene, death, era change, menu) still snaps shut at once, a shot is always taken from the lens. Reduced motion and first person cut to the lens. `tests/photo-raise.test.ts`, `tests/camera-photo.test.ts`, `tests/photo-hud.test.ts`, `e2e/photo.spec.ts`. |
| Hounds follow the Warner’s prints after player prints expire (TASK-028, 2026-11-26) | Patrol and search use the same lookup for player prints, skipping story trails. |
| The tour deer are hard to see from the stop and the sneak path (TASK-080, 2026-11-28) | The `reh` shot hands the view back facing the doe (a cinematic `face` target) instead of where the player looked before. Grazing deer lift their heads now and then within 45 m (clip only: the sneak rules stay). The winter rump patch is larger (sourced). The `reh` stop keeps an 8.5 m glade round the pair free of rocks and ferns (route stop `clear`). The waymark of an animal objective floats 1.5 m higher. From the stop (36 m) they are in view but small in the haze; on the sneak path they read clearly, and a crouched 1× photo from 12 m earns at least two stars. |
| Attacks linger after an encounter disappears (TASK-028, 2026-11-26) | Removing an encounter clears its airborne attacks with its warnings. The regression tests also cover reloading earned kills and reached boss phases, restoring Bannlicht charges and capping healing. |
| The Wegweiser can draw through a wall or miss a reachable detour (TASK-026, 2026-11-26) | The solver checks grid edges during search and can try more than one approach to a free off-grid goal. It uses player clearance (less a little for a player pressed against a wall) and the wading limit to leave the start, keeps the quick straight route when clear, and stops at a reachable approach when it cannot finish. An enclosed start with no reachable leg hides the trail. |
| Legacy garden saves can have every required objective credited after Continue without a turn-in topic (TASK-037, 2026-11-26) | After restoring counts, Continue marks the quest ready when its required objectives are complete. Hanne then offers the normal turn-in and pays once. Laub's exit lines queue first. The quests start on entry and queue their offers before the autosave. |
| A Chapter 3 autosave can strand the player before a mandatory quest starts (TASK-037, 2026-11-26) | „Der Festsaal“ starts on entering „Hinauf“, and „Die Hunde los“ starts on entering „Zum Zwinger“, before each beat autosaves. „Hinaus“ also records the room and choice objectives on entry. Continue repairs missing quest progress proven by the saved beat. Hanne and Jost still handle turn-ins and rewards. |
| „Vögel zwitschern.“ appears every few seconds in the forest (TASK-079, 2026-11-27) | Recurring ambience captions (birds, 1789 hooves and court) show on the first sound after the bed starts, on entering it, landing or an era change, and then at most every 30 s. The sounds keep their own rhythm. Wind and water already caption once per era or visit, and story and effect captions are unchanged (`tests/ambience.test.ts`). |
| Captions doubled, the tracker showed one step twice, a prompt stood under the dialogue, „VAT“ unexplained (TASK-093, 2026-11-28) | `Hud.subtitle` keeps one line per speaker and text and extends it on a repeat. The tracker's „→“ line (`viaLine`, `src/systems/quests/stepText.ts`) drops a story line that differs from the quest goal only by key hints or punctuation. Conversations block HUD prompts like cinematics (`src/ui/promptBlocks.ts`). Laub's relief tier III line spells out VAT. |
| A late pointer lock can capture the mouse over the title, a menu or the staged ending (TASK-070, 2026-11-27) | Closing the pause menu or the ending chooser requests the lock, and „Zum Titelbild“ or the staged ending opens in the same click, before the browser grants it. The game now releases a lock that lands after it let go of the mouse, and the staged ending frees the mouse, so „Weiter“ and „Überspringen“ take mouse clicks. |
| Pointer lock can intercept Abspann after desktop Weiter (TASK-039, 2026-11-26) | Boot requests pointer lock after the startup handlers run and only when the modal stack is empty. |
| The epilogue disappears on continue (TASK-039, 2026-11-26) | Weiter restores the saved ending's epilogue and its Abspann button. The button starts that ending's party and credits. |
| Motion and focus regressions (TASK-032 review, 2026-11-26) | Verify shoulder clearance before extending the reduced-motion camera. Keep steady cues for the torch, reflected Bannlicht, fireworks, survey markers, loot and party lights. Both credits views honor the OS preference. Release notes open at the top, and inline pilot choices apply through the story API. |
| Involuntary motion and lost keyboard focus (TASK-032, 2026-11-26) | Reduced motion uses still title and map views, camera cuts and short fades. Survey activations, the lantern and staged effects retain steady cues. Menus keep Tab inside the active dialog and restore focus after a page closes or a journal filter changes. |
| Storage failures can stall play or leave a stale checkpoint after a cinematic (TASK-031, 2026-11-26) | The first failure allows an immediate retry. From the second consecutive failure onward, autosaves back off for one second of elapsed time. The game retries queued forced checkpoints, and hiding the tab or returning to the title gives one immediate attempt when there is no active cinematic hold. |
| A failed checkpoint or interrupted input can affect the next play session (TASK-031, 2026-11-26) | A rejected save preserves the last checkpoint time and retry eligibility. Pause and focus changes clear pending input. Switching touch off cancels queued taps. Fingers and keyboard or assistive technology activations on Hieb share one attack until all holds end. |
| Several autosave requests in one update can stall play if storage keeps failing (TASK-031, 2026-11-26) | The first failure allows an immediate retry. From the second consecutive failure onward, autosaves wait one second between attempts. |
| A failed checkpoint or interrupted input can affect the next play session (TASK-031, 2026-11-26) | A rejected save preserves the last checkpoint time and retry eligibility. Pause and focus changes clear pending input. Switching touch off cancels queued taps, and two fingers holding Hieb sustain one attack. |
| Photo mode interrupts story captions and overlaps survey tools (TASK-017, 2026-11-26) | Inline choices and required deer dialogue keep the phone down. Other captions wait through the viewfinder. The first good deer photo determines the reply, which resumes on Continue. Measurement and its surface taps pause in photo mode, and survey activation banners appear once the phone closes. |
| HUD clutter and short deer photo range (TASK-017, 2026-11-26) | Photo mode hides gameplay overlays until the phone closes. A steady 2× shot of the pair works at about 20–25 m. Upright players build suspicion faster and crouching gives room to aim. [Tour tuning](design/tour/slice-v0.md#deer-photo-and-sneak-tuning-task-017) |
| A full dialogue queue can swallow the dodge tutorial or break a sequence (TASK-029 review, 2026-11-26) | Urgent tutorials can interrupt without a waiting slot and have eviction priority over unplayed ordinary lines. An interrupted sequence keeps its place until it resumes. |
| Interrupted memories affect quest credit and scene-dependent choices (TASK-029, 2026-11-26) | The end event releases the scene and lets Chapter 2's lantern choice resolve as the departure closes. Clue discovery and quest credit require a completed or skipped memory. |
| A full dialogue queue can swallow the dodge tutorial (TASK-029 review, 2026-11-26) | Urgent tutorials can interrupt a regular line even when all six waiting slots hold a sequence's next lines. The remaining lines keep their places. |
| Interrupted memories advance quests and story beats (TASK-029, 2026-11-26) | Capture and era changes can interrupt memory playback. The end event releases the scene and signals the interruption so the quest and story engines wait for a heard memory. |
| The K2 sneak passes only because the pack runs off on the Warner's trail (TASK-065, 2026-11-26) | Since TASK-048 the hounds ignore the Warner's prints, so the sentries walk their beats for the first time. While calm on their beats they notice you only by sight and hearing, as their cones show, and do not pick up your prints. Once they have noticed you, the searching pack picks your prints up where it lost you. The e2e sneak waits for gaps between the cones instead of walking straight. |
| Palace interiors and the Festsaal fire miss 60 fps (TASK-021, 2026-11-26) | The sun-depth pass skips palace surface shading after applying cutouts. Room lights keep their existing budget and Festsaal sparks use smaller quads. The reference benchmark checks Hoch p95 at fixed and advancing fire clocks. Hardware timing, matched stills and a physical-phone check are pending (PERFORMANCE §3.8). |
| Palace interiors and the Festsaal fire miss 60 fps (TASK-021, 2026-11-26) | The sun-depth pass skips palace surface shading after applying cutouts. Room lights keep their existing budget and Festsaal sparks use smaller quads. Hardware timing and look checks are pending (PERFORMANCE §3.8). |
| Cache XP raises max HP during a checkpoint (TASK-025, 2026-11-26) | Combat mirrors the live HP after the XP grant and before travel releases the cache's save hold. Reloading preserves the HP from the new level. |
| Partial consumable or cache saves (TASK-025, 2026-11-26) | Consumable use mirrors the restored resources before it checkpoints. Cache clearing checkpoints the opened flag, seeded pickups and XP together, after any cinematic hold. Both checkpoints bypass the autosave interval; Kalkstaub stays on the regular interval because its stun is not saved. Combat holds autosaves across each step's events, so the last guard's kill and the cache opening share one write. Loading restarts the Bannlicht recharge timer. |
| Partial consumable or cache saves (TASK-025, 2026-11-26) | Consumable use mirrors the restored resources before it checkpoints. Cache clearing checkpoints the opened flag, seeded pickups and XP together, after any cinematic hold. Both checkpoints bypass the autosave interval. |
| A second tab writes an autosave during tour setup (TASK-024 review, 2026-11-26) | The title checks the stored bytes when the player selects „Neues Spiel“ and again before the tour starts. An occupied slot with changed bytes needs a fresh confirmation. Cancellation or a failed setup preserves the slot. |
| An unreadable autosave appears to be resumable (TASK-024, 2026-11-26) | The title tests whether the autosave can be read and shows a German explanation when loading is unavailable. „Neues Spiel“ asks before replacing any occupied writable slot. Cancellation preserves the original bytes. |
| A read-only playtest resumes its temporary tour or advances HUD time twice per fast step (TASK-019 review, 2026-11-26) | „Weiter“ reloads the saved chapter and beat from the title. „Neues Spiel“ in `?nosave` opens the content warning directly. Deferred paints reuse the presentation from the step, and K3 waits for the skill card only for screenshots. |
| A playtest overwrites a stored game or spends most of a chapter drawing intermediate steps (TASK-019, 2026-11-26) | `?nosave` protects save slots during „Neues Spiel“. The campaign uses `?manual&faststep` for subtitle timing and batched draws while still testing quest state, save and continue, and all three endings. |
| The minimap leads through the Nordflügel wall or away from historical paths, and notices collide with touch controls (TASK-015, 2026-11-26) | The minimap follows the entrance route for the story lead and prepares the historical path overlay during loading. The touch notice dock clears the action pill and unlocked skills. Dialogue and notices reclaim the space when the map hides. |
| The next turn or the tour group is hard to find at a glance (TASK-015, 2026-11-26) | The local minimap uses a steady north-up view, live tour dots and the compass objective. Map layers follow the era, distant markers retain their bearing along the edge, and reduced motion snaps the heading arrow. |
| Cinematic hand-back and court transitions can leave stale state (TASK-055, 2026-11-26) | Consecutive shots restore the gameplay field of view. Cinematic disposal clears its marker before flushing the autosave. A load, era change or system disposal releases an interrupted court escort's movement lock. |
| Returning home during an escort or loading after cinematic disposal can stop play (TASK-055 review, 2026-11-26) | The shift takes over movement after the court releases the escort and restores it at the end. A deferred autosave retains the interrupted cinematic's ID for one skipped completion on load. |
| Cinematic hand-back and court transitions can leave stale state (TASK-055, 2026-11-26) | Consecutive shots restore the gameplay field of view. A load, era change or system disposal releases an interrupted court escort's movement lock. Loading clears the inspection ring and letter hold timer. |
| Indoor and scenery state can outlive its room, era or save slot (TASK-059, 2026-11-26) | Restore the saved storey (also from a doorway); while the palace streams, the room catalogue holds the floor and walls. A shift away from the Festsaal choice hides its objects and prompt until the player returns; a fire that ends releases them. A shift drops the previous scenery obstacles, and slot loads restore the gate, coat and lit windows. |
| A load during a hunt or while collecting can carry an encounter or reward across slots (TASK-058, 2026-11-26) | The incoming slot restores the pack configuration, bottle count, lantern glass and codex receipt. Tests cover partial pickups, a bottle saved mid-fall, and loading a peaceful slot during a capture. |
| Very large headings in shared links can freeze horizontal look (TASK-060, 2026-11-26) | Wrap the starting heading within one turn before converting it to radians so look input can adjust it. |
| Invalid shared positions and interrupted gameplay events (TASK-060, 2026-11-26) | Both URL coordinates must be finite before teleporting. Each event observer can fail independently, so later listeners still receive the era change, reward or pause event. |
| Slow renders can stall manual skill and level card checks (TASK-062, 2026-11-26) | Fixed simulation ticks advance the stamp and reading time. Tests also advance the shared slot through its holds and gap. |
| Shader warm-up can upload buffers before the first shift, and a pending title fade can hide the reopened menu (TASK-056, 2026-11-26) | Warm-up uses the shift effect's own geometries so teardown can release their buffers. Returning to the title cancels its pending hide. |
| Replaying scenes or changing era can accumulate resources (TASK-056, 2026-11-26) | Stage pieces and Festsaal choices dispose their owned render resources. An era change drops retired interior distance records. Teardown clears the stage listeners and the shift's reusable passes. Repeated lifecycle tests check those resource counts. |
| A display change or a restored GPU context leaves a held view stale (TASK-061, 2026-11-26) | Resize at the current display density and request a frame. Restore the active era's sky, shadows and reflections after context loss. |
| Player transitions can leave a pending attack, a blocked lens or stale motion (TASK-057 review, 2026-11-26) | Cancel the pending charge when focus drops the held attack, sweep the shoulder from the pivot, clear frozen flight velocity, and snap the avatar to the placement yaw under the travel curtain. |
| Camera and movement state can carry across focus and placement changes (TASK-057, 2026-11-26) | Drop stale input on pointer-lock loss or blur. Clamp the shoulder offset against a wall on contact. Reset stride and avatar motion at placement boundaries and hold spirit flight during a movement freeze. |
| Capture and audio work carry across a session change (TASK-054 review, 2026-11-26) | Replacing the session cancels the capture curtain, deferred dialogue and wake teleport. A new idle-bark countdown starts after any load or new game. Voice requests made during playback take priority over background preloads, including during manifest loading. |
| Dialogue and bark state after load (TASK-054, 2026-11-26) | Loading ends the previous session's clip and clears its waiting subtitles and bark requests. Saved bark cooldowns resume with the loaded clock. When a recording is unavailable at playback time, the subtitle and murmur start immediately and the recording moves to the head of the preload queue. |
| An occupied waypoint, a steep ridge or a mid-line reload can interrupt the guided tour (TASK-016 review, 2026-11-26) | Dogs can round a blocked waypoint at the collision circle's edge. Player and dog collision share the visitor circles and only resample moved visitors. The final camera sweep pulls in immediately and eases out on release. Gerold's saved route destination distinguishes the unfinished departure line from an active walk. |
| Tour crowd and dog save review (TASK-022, 2026-11-26) | Skinned parts have local sort bounds before rendering. Dogs stay planted if a save is loaded mid-reversal. The leash regression checks delivered wait dialogue, and the portrait tour test uses touch emulation. |
| Tour dogs lag at fades and visitors disappear in view (TASK-022, 2026-11-26) | Dogs land with Jost and plant their feet before reversing. Solid visitors use opaque materials and shared skinned bounds. The group walks on during the Bussole beat and leaves with the era shift. The wait-bark regression uses the existing lagging-player step. |
| Crowd and terrain obscure the guided tour (TASK-016, 2026-11-26) | An elevated shot frames both dogs. Visitors face Gerold and use soft collision circles. The first departure waits for the spoken line or displayed subtitle. Trail slots, camera pull-in and a raised dialogue card keep the Felsenpfad scene clear. |
| Fast travel can save the departure pose or leave a curtain on a newly opened game (TASK-030, 2026-11-26) | The autosave captures the arrival pose before the travel pause is released. Loading a slot or starting a game clears the curtain during its fade. |
| Travel effects can outlast the action that started them (TASK-030, 2026-11-26) | A loaded game cancels pending fast travel. The outdoor sprint boost clears on combat entry. Regression tests also exercise one-time lore XP and the 120-second Wegstein cooldown across a reload. |
| The Pikeur browser fixture can reset to the Quelle or start the earlier Orangerie echo (TASK-036 review, 2026-11-26) | The fixture jumps to the dam beat before setting the era and position. It records the earlier Orangerie and Fackeln echoes as heard so E starts Landremont after the fight. |
| An early Pikeur fight stalls Chapter 2 (TASK-036, 2026-11-26) | Once the Landremont echo is complete, the quest credits the saved clear of the named Pikeur encounter during play and on load (§11.2). |
| The Chapter 4 kennel reminder could highlight a button the player had already used or could no longer see (TASK-035, 2026-11-26) | The reminder follows flight, stance and the lantern. Ending replay refreshes the touch controls once the player is back on foot. |
| Touch players could stall at the Chapter 4 kennel (TASK-035, 2026-11-26) | Hinlegen and Laterne expose the two finale actions. Hinlegen suffices in one-key mode. Continuing at „Sich stellen“ restores the encounter and the empty-lantern fallback. |
| A combat autosave records Die Enge kills before their rewards, or Laub warns from the present-day wake point (TASK-038 review, 2026-11-26) | Combat releases the autosave after all rewards from the tick have been applied. The reinforcement reaction waits for 1789. Unit and browser coverage check the survivors' regular and elite XP. |
| Saving between the waves of Die Enge strands Chapter 1 (TASK-038, 2026-11-26) | The story restores the wave transition from saved group counts. A partial second wave resumes with its survivors, and a completed second wave advances the beat. Only actual kills award XP and roll loot. Coverage lives in `tests/story-enge.test.ts` and `e2e/enge-save.spec.ts`. |
| Accepting „Der Jaguar“ while Hanne’s conversation is open delays saved calm credit (TASK-040 review, 2026-11-26) | The acceptance autosave includes the payout. For a save recovered at the title, „Weiter“ presents the reward dialogue and notice. „Neues Spiel“ drops that presentation. A quest finished on acceptance shows no „Nebenaufgabe“ banner after its payout. |
| Driving the jaguar away early strands Hanne’s quest at 0/1 (TASK-040, 2026-11-26) | „Der Jaguar“ credits the saved calm on acceptance or when an active save loads, and automatically grants its 200 base XP and two Lampenöl once. |
| A skipped subsecond survival bonus can look complete in Aufgaben (TASK-047) | The journal uses the quest engine's target for ticks and progress counts. Survival targets round to whole seconds with a minimum of one. |
| A finished quest can look as if it paid every optional bonus (TASK-047) | In Aufgaben, a bonus objective is checked only if its saved count reached the target, even after turn-in. The journal does not award XP. |
| Campaign encounter reloads and terrain edges (TASK-048 review, 2026-11-26) | The selected save restores cassowary misses and jaguar flares. Overlapping animals separate on walkable ground. A saved deer follows a valid departure chain, with invalid chains restored as gone. Scripted trails cap sampling along each segment. The Soll reload test rebuilds his placement and verifies single rewards. |
| Encounters contradict the player's save or tracks (TASK-048, 2026-11-26) | Loading restores permanent calming, not misses/flares from later play. A departing fawn stays with its doe. Overlapping animals split the displacement. Hounds track the player's boots, not the Warner's; a held trail does not extend other prints' lifetimes. |
| Tour control cues and revision labels (TASK-034 review, 2026-11-26) | The deer hint cues Fotomodus before the camera opens and the shutter afterward. The sprint prompt belongs to the movement stick. The Zeitsprung button has a temporary accessible name for regrouping, and the news footer shares the in-game revision label. The localization test checks visible story prompt fields. |
| Inconsistent menu and control terminology (TASK-034, 2026-11-26) | Use the [player-facing glossary](design/glossary.md) for save, travel, progression and Codex text. The localization test checks translation tables and the exact story exceptions for former surveyor terminology. |
| The controls reference can misstate fixed shortcuts and modifier-only bindings (TASK-027 review, 2026-11-26) | Pause shows Escape. A bound Shift key cycles Relief-Blick backward on its own. Printable keys use the keyboard layout when available. The phone row describes the toggle in any era. |
| The controls reference can become stale after keyboard remapping (TASK-027, 2026-11-26) | Pause → Steuerung shows the current keys, including alternates, unbound actions and feature-added survey tools. It uses the same keyboard-layout labels as the settings editor. |
| A progression gate can rely on a pickup already taken, a depleted enemy group, or a late reaction (TASK-052, 2026-11-26) | The validator tracks stack-limited pickups and remaining enemies, measures reactions against beat deadlines, and carries forward quest state and rewards through the runtime transition rules. Laub's chapter-three basket cue checks the saved pickup objective before speaking. |
| An objective can open after its only pickup or event (TASK-052, 2026-11-26) | Content validation checks offers, objective order, item sources and one-shot events against the story. The quest authoring guide describes backfilled objectives. |
| Phone notices and ending credits crowd the controls (TASK-020, 2026-11-26) | On short touch screens, the standalone skill card and combat callouts share the clearance below dialogue and to the left of the thumb arc; callouts also stay right of the vitals column. The skill card yields to the floating stick and dismisses on a tap on the play surface. Phone credits hide gameplay controls and keep the scrollable reduced-motion list and the Skip button inside the safe area. |
| Phone credit gestures and skill notice timing (TASK-020 review, 2026-11-26) | Drags outside the credit strip and Skip button can take back the camera while the crawl continues. The skill card waits for the stick to be released and resumes its reading time if movement interrupts it. Early dismissal still queues Laub's eligible remarks. |
| Touch surface during the credits orbit (TASK-020, 2026-11-26) | The unlocked orbit keeps the touch surface active while the phone controls are hidden. The crawl continues to advance after the player drags to take back the camera. |
| Round 24 campaign (2026-12-09) | A sentry warns before encroaching on a stationary, dark visitor and turns during the settle. A low, dark visitor who calmed a growl and keeps still on that spot is left alone (no growl on every pass of the beat; the sentry turns 4 m short), and the chip adds „ducken“ when stillness no longer answers (an upright visitor seen within 4 m, or growled at again after standing still through a growl). A stationary crouched, dark visitor at the sentry beats and at points up to 12 m off the marked route, 15 seeds, a fresh patrol per stop: caught 489 of 2,745 (Karlslust), 405 of 2,655 (February), 559 of 2,520 (July garden) and 637 of 2,505 (Zwinger) before, 0 in every cell after (the first count published for this change, about 2,500 per patrol, came from a test that re-used one patrol across all stops). An obedient upright or crouched visitor a few metres off a beat gets at most two growls instead of a growl every ten seconds. Marked routes, 15 seeds, sniff on: freezing on the announcement 0 caught; never stopping caught 15, 1, 11 and 15; walking on through growls (stopping only between them) caught 12, 11, 14 and 13; stopping at the growl, a late stop and the random walker 0; upright dark 0 caught; lit 15 of 15. The July escape ends through the Durchfahrt of KB-B02; the garden lead (k3.garten) then goes back north through the Durchfahrt, along the north side and down the east side of KB-B01 („Durch die Durchfahrt und außen herum“, `gardenApproach` in `court/zones.ts`, never through the burning vestibule, 23 s sprinting) before the Pforte, so the garden patrol stays on the route. The final hold home names the active side quests at risk by count and requires a fresh hold within ten game seconds. The 1796 Brunnen handoff is an automatic crossing with its spoken warning. Hanne has the floor on entering the Festsaal, with the waiting chip visible before the 90-second fuse begins. The escape lead uses the southern route when the vestibule is burning. After the kennel, the return objective and the farewell run together. The Zwinger wait owns its interaction, and a prone visitor gets the stand-up prompt before talking to the Pikeur. A crouched dodge keeps the crouch. The Gärtnerei hand-in offers the jaguar in the same conversation, with two aimed Bannlichter. The Steinbrecher’s first throw names the dodge control. |
| The Festsaal choice runs out silently and two things cannot be taken (round 22, R22-2, 2026-12-08) | The clock's console stood in the stair door, 0.54 m from the way out; the tip was a notice, and the room holds the notice slot during the choice, so it came after the 50-s limit; the prompts needed a ±57° facing at a point inside Hanne or the wall ledge. The three things now stand at the far end of the hall with a glint, a light column and a floor ring each, and are offered within 1.5 m from any side. The way out is the stair door, for a player who has been in and has turned to leave. Hanne's and Laub's lines come first; then the gauge „Hanne wartet“ runs 90 s in the hall (it stops outside it and starts again on the way back in). Quest lines can carry `when: {flag, eq / ne}`: Hanne's thanks and Laub's show-case line have a variant for empty hands. The camera follows through the hall's double door (`doorView`), and the low tier's chandeliers hang with their lowest drop 2.9 m up. The limit is a chip in the top-centre dock (meter action `prominent`), not the small bar under the tracker; a line the script waits for (`say` with `wait`) is no longer dropped after 20 s in the queue (with Laub's recorded lines about the fire and the hall ahead of her, Hanne's explanation never came on screen and the limit started without it); `clue.k3.retten` requires `flag.k3_objekt`, so the door has no „Untersuchen“. **Decisions the owner can reverse:** 90 s on the gauge; the things lined up along the far wall, more than 3 m apart, Hanne west of her door and the clock east of it; no facing test for a thing; the way out only at the stair door; the limit as a chip with the seconds left; pale seat silk. Tests: `tests/festsaal-room.test.ts`, `tests/festsaal-choice.test.ts`, `e2e/festsaal-choice.spec.ts`. |
| Festsaal retry, Continue, and jaguar quest ordering (TASK-043 review, 2026-11-26) | Hanne accepts the gate turn-in after a retry with a saved choice. The 50-second fallback runs only while the player is in the July Festsaal. Partial flares survive a visit to an earlier chapter and clear when the encounter or quest ends. |
| Chapter 3 loses the Festsaal choice or jaguar progress (TASK-043, 2026-11-26) | Continuing restages the Festsaal objects only while the choice is open. A committed choice and its charm survive a checkpoint retry or chapter replay. The jaguar is restored in July 1793 until the kennel turn-in, without respawning a calmed animal. Saves retain successful Bannlicht flares, and the tracker hint names the flare instead of dodging. |
| Early well echo and repeated dawn arrival (TASK-044, 2026-11-26) | The 1840 echo also credits the well visit, including in older drive and kennel saves. The drive cutoff pays a ready Pacht quest and records failure once. Dawn records the spring teleport so Continue keeps the player's saved position and heading after arrival. |
| Side-quest deadlines, one-time finds and post-credits saves leave stale or blocked progress (TASK-046, 2026-11-26) | Story deadlines withdraw offers and settle ready quests. Chapter replay can re-offer missed quests without duplicating an earned bonus; recorded fixed pickups and the already-homed cassowary count. Bottle progress and the free-roam hint survive reloads. |
| K3 replay skipped Peter's offer window, Pacht retries lost saved slips, and old free-roam saves omitted the ending replay action (TASK-046, 2026-11-26) | K3 story gates use current quest attempts while earned payouts stay recorded. Previously collected Pacht slips count on retry, and the live deadline follows the shift to today. The completed-ending autosave retains the Pause hint and restore rebuilds it from the available ending slot. |
| Tour resume and HUD fixes (TASK-018, 2026-11-26) | Continue plays the remaining Quelle instruction and persists the water unlock. The compass guide label has its own row at every bearing. The title reserves its ending replay action at load start, and the chapter card's clock waits for both gameplay and tab visibility. |
| Tour HUD and spring handoff (TASK-018, 2026-11-26) | The tour uses the forecourt for trough access and offers the water after Laub speaks. The Bussole objective updates on pickup. The compass gives the group its own edge row and gold diamond, and the guide call-out has a 15 s cooldown across variants. Scene controls take precedence over interaction prompts. |
| Separate collection and progression entries crowd Pause (TASK-007, 2026-11-26) | Sammlungen includes the Funde section. I and Pause open Ausrüstung & Talente, with both sections on one scrollable page. The Pause entry counts unspent talent points. |
| The spring’s general E menu competes with the water interaction (TASK-007, 2026-11-26) | The water uses E or the touch action when the story calls for it. Pause handles saving, chapter replay and collections. Entering the present-day spring ring still heals, refills oil, resets the hunt and enables respec. Q-hold return and the wake spot stay at the spring. |
| K1 progression on Continue and chapter replay (TASK-041, 2026-11-26) | Restore the arrival prerequisite and recorded combat progress, including a missing Lohnzettel; make kill autosaves coherent, credit the already calmed Kasuar, and separate new Die Enge replays from previous clears. |
| K1 save recovery review (TASK-041, 2026-11-26) | Remove stale Die Enge groups before the encounter and retain clears after it. Recover the missing Schuldbuch rewards from the old first-drop autosave and capture updated vitals in new kill autosaves. |
| Following the tour group is dull (TASK-002, 2026-11-25) | 24 chestnuts (`item.kastanie`, kind `collectible`) lie in small clusters along the sections the group walks. Most are 1.5–4 m off the path, a few up to 10 m. None lie near a stop or before the deer. E, walking over one or the touch interact button picks one up, and the feed counts. Gerold, Herr Soll and Gerold again remark on the 1st, 12th and 24th. There is no XP, so collecting never delays the group: Gerold's 25 m wait and the find-the-group help are unchanged. `tests/tour-kastanien.test.ts`, `e2e/kastanien.spec.ts`. |
| The tour deer are too far to see (TASK-001, 2026-11-25) | Ricke and Kitz graze 36 m below the `reh` stop in haze and cover a few dozen pixels in the normal view. Beat t10 opens with the skippable `reh` shot (fov 40 → 18, Kitz then Ricke). The camera stands 2.5 m ahead of the stop, clear of Gerold and the group, so the shot does not depend on where the player waits. The [C] prompt follows the shot. `e2e/animals.spec.ts` (d) measures the deer's share of the frame. |
| Hoch first-input payload (TASK-008, slice 4) | The present-day title loads the opening scenery surfaces. The historic palace mesh and six surface pairs stream after play starts. Browser transfer and GPU checks are pending (docs/PERFORMANCE.md §2 and §4). |
| Hidden Bauwagen (TASK-007, 2026-11-25) | The present-day trailer at its former site offers a local examine action and a FIKTION Codex reward. The tour and endings stand on their own. The owner confirmed „Wissen“ as the talent heading. |
| Retired station references in old saves (TASK-007, 2026-11-25) | Continue keeps playable chapters in progress and moves their former station objectives to the Karlsbergquelle. The survey map retains known live points and found POIs. The „Wissen“ talent branch retains its earned ranks. |
| Guided-tour story bible (TASK-007, 2026-11-25) | The [bible](../content/bible/00-overview.md) brings together the guided opening, endings, Codex and voice design. It records the shipped handover and distinguishes pending designs and earlier surveyor-era material. |
| Weiher staff handoff and survey controls (TASK-007, 2026-11-25) | Marlene lends the staff during the tour and the pickup feed confirms it. Both camera modes require the equipped staff to be owned before drawing it. The tour still grants 549 XP. Survey tools use the number row and M, or „Erkunden“ on touch. |
| Surveyor content retirement (TASK-007, 2026-11-25) | The guided tour is the sole opening in the content catalog. The Bussole page stays in the Chronik collection and shared nouns and facts remain available. Older saves keep finished quest log entries and ending deeds and receive pending payouts once. |
| Tour onboarding and audio activation (TASK-007, 2026-11-25) | „Schloss Karlsberg Tour“ shows movement, interaction and the current survey shortcuts. After the content note and name entry, a static paper map shows the four stops. One click or tap on „Tour starten“ starts play and unlocks Web Audio. The map fits short viewports, and reduced motion skips the title fade. |
| Guide narration and casting (TASK-010, 2026-11-25) | All four stations use the reviewed German script. The group waits through the narration or skip, and the parking-lot greeting stays in the conversation panel. The owner selected the deep documentary voice D. Replacement recordings are queued. [Tour script and sources](design/tour/sources.md) |
| Tour ambience and speech clarity (TASK-010, 2026-11-25) | The outdoor mix crossfades from forest into the Weiher shore, the Quelle ravine and the exposed palace plateau. Winter stills the water beds. In 1789, distant hoofbeats and court murmurs near the plateau are captioned as Fiktion. The speech mix attenuates ambience and score through separate gains, and Gerold's voice follows his tour body. |
| Guided-tour sound cues (TASK-010, 2026-11-26) | Checks cover Imhoff's lines at all guided stops and ambience along both routes in today and 1789. In the dog scene, Bijou yaps first and Diane answers. Leaf litter rustles as the deer shot opens, and brass clinks when the player picks up the Bussole. Present-day gravel paths use the existing footstep synthesis. Gravel footsteps are audible and uncaptioned like other footsteps. Sound captions for scene cues, wind, birds, water and 1789 activity follow the sound-caption setting. Effects follow the SFX slider, and speech ducks the ambience bed. The shipped voice directory is 12.97 MB including the manifest, within the 80 MB limit. |
| Saves from the surveyor opening (TASK-007, 2026-11-24) | Continue in „Der Hof“ at the Karlsbergquelle. Apply the tour's handover as minimums, award pending quest payouts once and retain earned progress. Retired objectives leave the tracker. Old bookmarks open the tour. |
| Feldbuch navigation and save wording (TASK-007, 2026-11-24) | Pause opens Aufgaben, Codex, Sammlungen, Funde, Ausrüstung, Talente, Karte and Album on desktop and touch. I and M retain their shortcuts. Clue cards and the Pinnwand open Codex. The title and save actions use „Neues Spiel“, „Weiter“ and „Speichern“. |
| Quest payouts and HUD toasts crowd the world view (TASK-009, 2026-11-24) | A shared HUD slot shows one compact notice at a time and pauses its timer whenever a modal covers it. Escape and outside touch taps dismiss one layer at a time. |
| Loading feedback (TASK-011, 2026-11-24) | The Bussole starts on the night background and stays in place as the title takes over. The ring fills as terrain or an explicit asset area loads. In play the indicator appears after 300 ms for nearby scenery batches, era prefetch still pending after a shift and Röntgenblick. Players can keep moving. The operating-system preference and the in-game reduced-motion setting both keep the needle still. |
| "Unauffällig" in chapter 1 (content, 2026-11-20): gaps in the court system | **Bleiche:** watchers count only in court zones and there is none at the Bleiche, so Liese has no watch block; the coat is "unseen" by geometry (COAT_REACH behind line B, out of her view) and `court:take` is still emitted. Needed: a `court.bleiche` zone (around 1001.5/−876.5, r ≈ 11, exit on the trail ≈ 1016/−866) that counts only `take` (no `hivis` there, or the talk path breaks), an escort line by Liese; content then adds her watch and a `court:ejected` handler that hangs the coat back. **Strings:** `court/strings.ts` registers at import, after the content packs, so chapter lines must load after it (`src/systems/court-k1`, one loader line after `court`); a content hook in the system would be cleaner |
| First-person melee feels floaty | third person by default (camera track); viewmodel anticipation + follow-through, hit-stop, knockback, sound layers; soft lock and lock-on; tune in e2e screenshots and by hand |
| Combat breaks the dread | few enemies, placed by content; the hunt stays unfightable; memorials are quiet; nights stay dark |
| SwiftShader e2e too slow for fights | `?manual` + `kq.step`, debug hooks (`kq.combat.kill`, `god`), short arenas |
| Performance (many enemies + fog + forest) | instanced spectral bodies (like the pack), ≤ 12 active enemies, `PERF_BUDGET` bench scene "combat" |
| Story beats waiting on Chronik confirmations | content tracks replace every `confirmed` / `caseComplete` / `reading` gate with `quest` conditions (the validator can be tightened afterwards) |
| Old saves mid-chapter | old flags kept; quests start fresh per chapter (story re-offers the current beat's quest on resume with `onResume: true`) |
| "Looks like a 1990 game" (owner, real GPU, 2026-11-19) | D-009: stylized modern look, CC0 assets allowed; render baseline (soft sun shadows, AO, bloom, ACES, per-era grade, stylized sky) and the asset pipeline in place (docs/ART-DIRECTION.md); four art tracks (nature, architecture, characters, FX + UI) build on it |
| Nature track cost (ground splat, grass, props, planar water reflection) | ground splat and scattered props on medium / high; reflection only on high, half resolution, nearest body in view; grass / props in rings around the player with tile caches. Open: the open meadow view at high measured ≈ 25–35 fps on an Apple M5 Pro at 1440 × 900 (forest ≈ 35–65, lake ≈ 50–75) — below the 60 fps target; the grass ring or the meadow tree impostors are the next knobs. Tri-budget phase A (2026-11-21, docs/PERFORMANCE.md §3.4): the reflection only for a body on screen within 150 m and off-phase with the shadow map, grass culled to the view with a sparse distance tuft, the forest's full ring only from the air. Tri-budget phase B (2026-11-21, docs/PERFORMANCE.md §3.5): heavy CC0 props re-packed to 1.8–8.9 k triangles, the Quelle ferns as a distance LOD, the tree impostor ring at 72·k, and tree shadow casters with lod1 geometry and a CPU reach cut; Hoch averages are now 1.2–2.0 M (was 1.6–2.7 M) |
| Present-day ground cover on Niedrig (TASK-008) | Sparse procedural tufts, flowers and reeds use the existing terrain weights. The tread and furnished Quelle hollow stay clear. The layer has a three-draw ceiling and no asset requests. Matched GPU views and phone timing are pending (docs/PERFORMANCE.md §2). |
| Tour stop readability (TASK-008, slice 2) | Benches, German wayfinding and low sandstone mark three present-day stops on all graphics presets. The shipped route and terrain tests verify a clear walking corridor and dry placements. Matched GPU views and the Quelle timing recheck are pending (docs/PERFORMANCE.md §2). |
| Palace plateau dressing (TASK-008, slice 5) | The present-day track through the former Ehrenhof has weathered benches, broken sandstone courses and verge stones (FIKTION). Placement uses the shipped paths and terrain and keeps the walking corridor clear. Niedrig draws fewer stones. |
| Castle understory (TASK-008, slice 6) | Shrubs and dry seed heads (FIKTION) use the present-day canopy and terrain data at the Weiher, Quelle and plateau. They leave room for the group, the spring interaction and existing fittings. Niedrig draws a smaller subset. |
| Present-day terrain detail (TASK-008, slices 3 and 7) | Mittel and Hoch stream 1 m DGM shading and near mesh detail after play starts. Dry banks and terrace edges gain local relief along the tour and palace approach. The walking surface uses the 2 m heightfield. The tread, the spring and shores keep the existing mesh surface. |
| Architecture still reads as flat boxes | architecture track (2026-11-19): CC0 PBR surface layers on the palace, scenery, interiors and Bauwagen; CC0 prop models near the player on medium / high; low tier unchanged (docs/ART-DIRECTION.md §8.2) |
| Characters look like 1990 (procedural capsules) | characters track: rigged animated CC0 humans for NPC ghosts, CC0 wolf / horse rigs for hounds, Raffschatten and the Pikeur under spectral shaders, a better view-model hand; low tier keeps the procedural bodies; other enemy kinds and the hunt still procedural |
| Four art tracks + round 6 readability in one build (integration, 2026-11-20) | merged into `main`; one look per docs/ART-DIRECTION.md §12 (1789 sun / haze, greener meadows, clumped grass, cattails, rig dither). Real GPU (Apple M5 Pro, Metal, 1440 × 900, high, 20 s each): forest ≈ 76 fps (was ≈ 52 before the leaf-shader LOD), fight with 5 rigged enemies in the forest ≈ 71, 1789 meadow / palace / Festsaal / Feb-1793 lake at the 100 fps cap; ≤ 199 draw calls, ≤ 6.3 M triangles (the forest-floor props are ≈ 5.6 M of them: next knob). Assets 25 MB on disk (budget 150), first load ≈ 31 MB incl. terrain / palace data (budget 40). Open: distant impostors still flat cards, 1796 palace ruin a box from afar, Festsaal paintings / mirrors unplaced, mist / paper / straw / stone enemies and three bosses still procedural |
| Art assets: licence or payload creep | CC0 only from the listed sites, every file in `public/assets/LICENSES.json`, `tests/assets.test.ts` checks records, sizes and budgets (150 MB total, 40 MB first load); lazy per area / era |
| Players stuck at the lake (owner, 2026-11-19) | the Mauerrest step had no marker and said "press E"; now every examine step points at its clue, the text names key 2 and "no E needed", the stall hint repeats it; the Feldstation prompt no longer hijacks E at the start (§8.3) |
| Real-GPU playtest round 7 (2026-11-19, two testers): stuck at the wagon, at the lake, at doors; ugly / slow | **Wagon:** the Messstab leans by the wagon door (762.2 / −912.3) in its beam, its E wins over the hub's. **Lake:** the player wades in up to 0.8 m from the shore line, deeper water holds like a wall (toast „Zu tief zum Waten“); every enemy is eased back to within 1.2 m of the shore (`SHORE_REACH_M`), so the Irrlichter are always reachable; every tracked quest keeps a compass mark. **Relief-Blick** switches back to the normal view 4 s after a find and the status line says how to leave it. **Doors:** a goal inside a building leads to the best outer door first (marker, beam, „Eingang: …“). **Spirit view** climbs over the canopy on its own. **Talking** eases the view onto the speaker. **Opening fights:** level 1–2 take 55 % / 75 % damage, one attacker at a time, bodies keep 1.45 m off the camera; the first Messstab comes with two Balsam; FOV 80. **1793-07** always burns (scenery fire). **Perf** (M5 Pro, Metal, 1440 × 900, high, vsync 60): station 45 → 60 fps, forest 47 → 60–66 fps (mid ring 130 m, floor props to 60–95 m); the forest's mid ring was the cost, not triangles. Open: CC0 tree / enemy models, the 1796 ruin kit, the 1789 Ehrenhof props, the Zwinger planks, the Hohenburg silhouette |
| Nature round 2 (2026-11-19): card trees, pale palisade, photo-scan rock blobs, brown haze, slow forest | 16 CC0 Quaternius tree models (common / pine / twisted / dead) with real leaf geometry, season colours, wind, lod0 → lod1 → baked impostors with dither cross-fades; stand proportions (crown kept, trunk stretched and slimmed, low limbs pruned); stylised ferns, bushes, flower clumps and boulders in clump-noise clusters; clearer day grade, stronger moon fill, no day-sky motes. Real GPU (M5 Pro, 1440 × 900, high, uncapped): densest forest 40 → ≈ 100 fps (p95 34 → 13 ms), title 47 → 85. Open: Festsaal fire ≈ 35 fps and palace ≈ 59 (fire / interior cost), sun-shadow receiving ≈ 7 ms |
| Creature & boss models (2026-11-19) | every procedural family a sculpted multi-part body with spectral / paper / flame / crystal / rock / straw surfaces, a see-through heart, outline, size variance and a per-family burning dissolve; Schuldbuch open ledger with page wings and seal eye, Strohmann burning sheaves, Steinbrecher carved blocks with ember seams, Pikeur's rider = CC0 human rig in the saddle (ART-DIRECTION §15). Gameplay numbers unchanged. Real GPU (M5 Pro, high): 92–100 fps in every showcase scene |
| Round 7 follow-up (2026-11-19): remaining stuck points, a lived-in 1789 Ehrenhof | **Doors:** markers lead door by door through a building's plan (`world.routeTo`: in by the right outer door, room to room, out by the door nearest an outside goal: Registratur → Küchenhof), labelled „Eingang: …“ / „Tür: …“. **Geisterblick:** one name for the flight everywhere; while flying the prompt lists the controls (W fliegt, wohin du schaust · Leertaste steigt · C sinkt · Umschalt schneller · F landet). **Zeitwechsel anchor:** the prologue's „Q drücken“ marker sits in the middle of the court (it flipped between two trigger rings). **Side goals:** a small second waymark for the nearest other tracked goal within 90 m (the Irrlichter at the lake while the lantern quest leads); in a fight the tracker keeps the quest whose zone you stand in. **After being caught** in K1 the beat's „Q am Ehrenhof“ is set again (repeatable reactions re-arm on a beat resume) and the tracker shows that step under the quest goal; the Mahnbriefe only fly out in 1789. **Ehrenhof 1789:** paving with a rosette at the anchor, lanterns, orange tubs, flags, coach, market, ghost guards / courtiers / servants / coach (docs/ART-DIRECTION.md §14) |
| Non-redistributable voice clips land in the public repo | `public/voice/` holds credited MOSS-TTS-v1.5 clips. Synthetic output is CC0. Real-person output requires written public consent in moss-service, a named credit in `LICENSES.json` and a game-only licence. `tests/voice-assets.test.ts` checks licences, credits, seed and reference pins, manifest coverage, filenames and the 80 MB size limit (warning above 60 MB). Raw WAVs and private test audio stay local. |

| Third-person camera + player character (camera track, 2026-11-19) | Over-the-shoulder spring arm with wall / trunk / terrain / ceiling collision, wheel zoom, fight pull-back, conversation two-shot; rigged CC0 surveyor (one 0.6 MB GLB, 16 clips); Tab / middle-mouse lock-on with ground ring, soft target, chevrons; journal on J only. Real GPU (M5 Pro, Metal, 1440 × 900, high): see docs/ART-DIRECTION.md §16. Open: no IK (feet slide a little on slopes, the left hand does not touch the staff), the roll / sprint are the stock clips, the first-person view model stays for the option |
| Round 8 integration (2026-11-19): nature 2 + creature models + lived-in Ehrenhof + third-person camera on `main` | merged with `--no-ff` (LICENSES union: 29 tree / floor models + the surveyor); docs renumbered (ART-DIRECTION §14 Ehrenhof, §15 creatures, §16 camera, §17 integration). Real GPU uncapped: forest 160–210 fps, palace / Ehrenhof 1789 ≈ 100, fire night ≈ 90, boss fights in third person 260–290, forest pack ≈ 175; Festsaal fire bench avg 15 ms, p95 20 ms. Fixed: a stale boss title card that stayed when two reveals followed closely. Gates: typecheck, unit, validate, build, full low-tier e2e. Open: Festsaal fire worst frames, avatar can hide a close enemy dead ahead, no IK |
| Round 9 real-GPU playtest (2026-11-20, new player + tour): stuck moments and blockers | Irrlichter: the lock and the swing prefer a hittable target (a gebannt light within +1.2 m reach), a wider Bann cone, a burst cap (non-boss damage ≤ 30 % max HP per 1.2 s); a Pikeur KO drops its telegraph rings; after a boss title the first way in is captioned. Prolog: the bed beat also completes after 150 s, the objective names the door; the Bussole quest waits for Laub's introduction; the starter Balsam is saved at once. The quest mark sits in the doorway (`routeTo` → `mark`), keeps out of the tracker / vitals, and a goal behind goes to the side edge. Lantern oil does not burn in conversations and burns half indoors. Camera pitch clamped −55°…+35° with auto-level; the Bauwagen is solid. KO curtain keeps „Niedergeworfen“ on the way up. Palace drawn in 48 m cells. Gates: typecheck, unit 530, validate, build, area e2e + smoke, campaign (low). Open: 1793-07 flames / smoke, 1796 ruins, card queue during combat, pointer-lock retry, Messstab in hand |
| Playtest tooling (2026-11-20, NEXT-SESSION §3.3 / §3.4): the player's own feedback and keyboard-only play | **F8** opens „Notiz an die Entwickler“ (modal: pauses, frees the mouse; Enter saves, Esc cancels): the note, a 480 px JPEG of the view (rendered again and read back, no `preserveDrawingBuffer`), position / yaw / heading, era, story chapter / beat, the quest the HUD leads to and its objective, HP / level, quality tier / fps and the last 30 s of game events go into IndexedDB (`kq-notes`). Passive, local telemetry: time per quest (accept → turn-in, active play), deaths / KOs with place and killer, stuck episodes (≥ 3 min of active play with an objective and no progress). Pause menu: „Notizen exportieren (n)“ (one JSON) and „Notizen löschen“. Hooks `kq.notes.*`, `kq.telemetry.state()`. **← / →** now turn the view (eased to 120°/s, fixed step; Komma / Punkt still work), ↑ / ↓ still walk, Bild↑ / Bild↓ tilt, A / D strafe; while locked on, the lock's keep-in-view still wins (same as the mouse). No network calls. Gates: typecheck, unit 541, validate, build, `e2e/notes.spec.ts` |
| Balance by feel, not numbers (2026-11-20, NEXT-SESSION §3.2) | **Fight metrics** `src/systems/combat/fightlog.ts` → `kq.combat.report()` / `reset()` (per fight: time to kill, damage / hits taken, hits with no on-screen telegraph, wind-ups vs 0.25 s reaction, dodge success, feedback per hit; real camera frustum). **Human-like bot** `tests/combat-human.ts` (250 ms ± 60 ms reaction, 15 % misread, σ 12° aim, the real moveset, learns boss ways in only from captions) through the real `CombatSim`: `pnpm sim:combat` (every family + every boss × 50, ≈ 6 s) → docs/BALANCE.md. Findings: no wind-up < 0.25 s, ≈ 1 hit in 500 unfair on open ground; Steinbrecher 68 % win (0 % without its hint); Schuldbuch 6 % without any hint; the Pikeur has no armour — his "bounce" is the `immune` caption („erst das Bannlicht“) on blows into reveal / roar (≈ 6.5 per boss fight); the lake Irrlichter are easy on flat ground (reeds / camera are the suspect). **Balance round (lead decision, same day, BALANCE.md §5):**

1. Steinbrecher HP 1150 → 950.
2. Blows into a boss reveal or roar emit `bossGuard` with a per-boss „… – warte.“ caption, not the Bannlicht line.
3. A per-boss bounce caption after 2 bounces (the Schuldbuch's names the seal), and the closed seal throbs.
4. Telegraph floor 0.5 s: Biss 0.5, Kratzen 0.55.
5. Stampfen 15, Schlag 11.

Results: Steinbrecher win 68 → 88 %, Raffschatten pack HP left 39 → 46 %. The Steinfresser pack is unchanged at 86 % (still open). |
| Bullet-time play (2026-11-20, NEXT-SESSION §3.1): Claude should play and feel fights, not script them | `kq.pilot.act({hold, tap, mouse {dx, dy, turnDeg, left/right: click \| hold}, steps, frames, keep})` simulates ≈ 0.25 s in `?manual` (or `kq.pilot.bulletTime(true)`) and returns an observation: HP / Atem, position, facing, era, lock, enemies ≤ 40 m with bearing, HP, AI state and **wind-up time left**, on screen or not; objective + marker bearing; open dialogue with numbered options (`kq.pilot.choose(n)`); combat events since the last act (hits dealt / taken, dodges, KOs, bounces, telegraphs); a strip of small JPEG frames rendered during the act. Mouse look without pointer lock (`input.addLook` → `player.look()` per step). HUD chip „⏸ Bullet-Time“. See docs/ARCHITECTURE.md §11. Open: projectiles in flight and boss ground rings are not listed separately (their wind-up is), occlusion is not checked for `onScreen` |
| Karlsbergquelle (2026-11-20, NEXT-SESSION §3.6, `21dc108` + `b90a311`): the first time travel had no cause the player saw (a bare Q at the Ehrenhof) | The real spring (OSM node 368031320 → 1061/−834.5, facing 234°) as scenery set `src/systems/scenery/quelle.ts` in all five eras (today log trough, dry wall, pipe, sunk spring house, steps, info board; 1789 invented baroque Brunnenstube with stone basin and bronze spout; Feb 1793 icicles and ice; 1796 plundered) and system `src/systems/quelle/` (layout, water shaders, sound, index; registered after travel): flag `quelle.call` → E „Wasser berühren“ → ≈ 2.7 s scene on game time → `quelle:touch` → story shift to 1789. Story p3q / p3r between p3 and p4, p9 renamed „Der eigene Wechsel“; `q.p.quelle` (30 XP), `q.p.bussole` 95, `q.p.punktwolke` 105 (prologue still ends at level 3), P8 rule lines; cx.41 (FAKT), cx.42 (FIKTION), cx.38. Forest and nature-prop clearings (`NatureProps.addClearing`), `KEEP_CLEAR` for caches. Look pass: lighter hexes for untextured kit pieces (docs/ART-DIRECTION.md §19). Debug `kq.quelle.info / touch / hold`. Gates: unit tests updated. Open: e2e pacing / prolog helper / campaign and look polish (other sessions); the spring is no anchor or fast-travel point; no ice-crust touch in Feb 1793 |
| Playtest round 10 combat rules (2026-11-20, F-05 / F-06 / F-12 / F-22 / F-23 / F-34 / F-37) | **Exhausted:** the roll comes out as a stumble (2.5 m, short i-frames, never perfect, one per 1.1 s); swings stay blocked. **Reset:** leash ≥ 15 m and 4.5 s of broken leash / safe zone before enemies give up; no heal on the way home; quest, escort, wave, prologue enemies keep their wounds, others heal 10 %/s after 6 s at home. **Reform:** one rule (a lone Hieb on a tier ≥ 1 Nebelling / Mahnbrief incl. escorts; two Hiebe in a row, a Wuchthieb, an ability or a Bannlicht touch undo it), shown on the bar („formt sich neu“), on reform (ring, word), taught once per kind by a pinned lesson caption and in the bestiary. **Input:** 0.25 s buffer for attack / dodge (through hit-stop); the Hieb steps in ≤ 1 m to its target and reaches 0.4 m further against it. `pnpm sim:combat` before / after in docs/BALANCE.md §6: nothing trivialised; K1 Karlslust 65 → 59 % HP left, 26 → 30 s (escort reform, after the follow-up). Open: the Atem bar has no threshold notch yet; e2e by the lead |
| Smartphone photo mode (WP-14, tour redesign, after 0.5.0): judging must feel fair without pixel analysis, and the past must not leak targets | Geometric judging only (`src/systems/photo/core.ts`: middle third, size, 2 of 3 clear sight lines, distance, a steady 0.3 s, `calm()`), German verdicts that say what to fix, a fallback distance after 90 s near a shy subject; past eras answer „Kein Netz“ with a white picture and never emit `photo:good`. N toggles (touch: camera button, the attack button turns shutter); closed in menus, talks, fights, cut scenes. No XP for photos (the codex grant is `noXp`); the album keeps target ids only (≤ 60), JPEGs live for the session. Targets are content (`content/photo/targets.json`, validated); the shipped ones are placeholders. Open: real targets and cards from kq-story, the deer's live `at()` / `calm()` from the animals system, e2e on a real GPU (trees at the car park) |
| New render cost on weak GPUs / headless e2e | tiers: `low` has no shadows / AO / bloom; SwiftShader and `?q=low` start on `low`; auto-downgrade unchanged; the bench route still gates draw calls and triangles |
| Fan round (2026-11-20, owner: loud fans on a 120 Hz MacBook Pro; research `perf-mobile-research.md` wins 1–5) | **Render pacing** in `core/loop.ts`: settings „Bildrate“ 30 / 60 / unbegrenzt (default 60; `FramePacer` draws every 2nd frame at 120 Hz, the fixed 60 Hz updates follow the wall clock as before); `renderRate`: title ≤ 30 fps, still panels (pause menu, journal, map, cards, hub, confirms; `modals.open({backdrop: 'still'})`) hold their frame, live panels (dialogue, choices) 15 fps after a 1.5 s settle, bullet time only on request (`requestRender`: pilot, `kq.step`, `screenshotReady`, hooks, real input), hidden tab nothing + AudioContext suspended, the rAF loop parks when idle. Under WebDriver bullet time / still menus keep the old behaviour unless `?idle` (e2e unchanged). Pixel ratio Hoch 1.25, Mittel 1; shadow map re-used every 2nd frame while the focus moved < ¾ texel and the map is ≤ 25 ms old (never in fights or bullet time; no swimming, checked on the real GPU); „Energiesparen“ (30 fps, pixel ratio 1, no AO, no water reflection, one battery hint). Real GPU: forest Hoch 66 → 60 renders/s (≈ 69 % load, 87 fps uncapped), menus / journal / bullet time 65 → 0, title 53 → 30 (docs/PERFORMANCE.md §5.1). Gates: typecheck, unit, validate, build, e2e framerate + pilot + perf + smoke + art. Open: wins 6–8 (missed-frame auto-quality, Apple GPUs → Mittel on first run, dynamic resolution) |
| Touch phase 1 (2026-11-20, docs/PERF-MOBILE-RESEARCH.md §B): the game was not playable on phones or tablets (look only through pointer lock, no stick, pause unreachable) | `src/ui/touch.ts`: floating stick, drag to look, thumb arc (Hieb with a hold ring, Ausweichen, Bannlicht, Ziel, Balsam, abilities), Interagieren with the prompt text (hold for Lauschen), Epoche (hold to return), top row Relief / Feldbuch / Karte / Pause. `Input.press` virtual actions, no pointer lock on touch, prompts as touch icons. "Touch-Steuerung" Auto / An / Aus. Phones start on Niedrig. `e2e/touch.spec.ts` (iPhone / Pixel / iPad landscape). Phase 2: analog movement, key-free captions, combat assist |
| Open-source / release tooling round (2026-11-20, PRD 0.4.6): the repo is public, but each publish was a hand-run rewrite, and players had no way to see what changed | `scripts/release/publish.sh` (mirror clone → `rewrite-history.sh` → noreply / `.env` / personal-string checks → fast-forward-only push; `--dry-run`); Conventional Commits (CONTRIBUTING, `.github/workflows/pr-lint.yml`); release-please (`.github/workflows/release.yml`, `release-please-config.json`, bootstrap at the first public commit, `release-as` 0.5.0 once) with the player notes `content/release-notes/vX.Y.Z.md` prepended to the GitHub Release; title screen: „Version … · Build …“ (`define` in `vite.config.ts`, `src/buildInfo.ts`) and „Neuigkeiten“ with an unseen badge (`src/ui/news.ts`, `src/ui/releaseNotes.ts`: safe markdown subset, no HTML); `neu.html` built by a vite plugin. Unit `tests/releaseNotes.test.ts`. Open: GitHub-side merges (release PRs) cannot be published by the mirror flow until the in-place rewrite (docs/RELEASE.md §0a) |
| Round 10 look fixes (2026-11-20, docs/PLAYTEST-ROUND10.md F-04, F-14): dark Nebelinge, floating slabs | **Nebelinge readable on the forest floor:** the spectral rim is a light in the family tint (stronger in day fog), a brighter heart, and an inverted-hull outline in the tint instead of ink (a pale-blue halo, no white blob; checked in all eras, at dusk and at night). **Ferns, bushes and flowers part round creatures on the ground** (`src/world/vegetation/duck.ts`: 8 slots filled by combat each frame, read by the swaying props' vertex shader). **2025 foundations sit in the ground:** a run down a slope steps in short stones sunk 0.3 m below their lowest corner (`foundationStones`); KB-B10 went from 74 floating vertices (up to 0.7 m) to 0; the stone is lighter. Real-GPU before / after (docs/ART-DIRECTION.md §20). Gates: typecheck, unit, validate, build, e2e art + smoke + interiors + readability. Open: F-15 black cone not reproduced (suspect: one exploded triangle); camera findings in the camera session |
| Pilot rough edges (playtest round 10 §5, 2026-11-20): radio not observed, stale prompt, turns spread over the act, real-time waits, racing `choose()`, silent dropped inputs, `left:'hold'` gave a light swing | `src/debug/pilot.ts`: the observation has `radio {showing, who, speaker, tag, text, typing}` (the spoken-line box) and `hud.prompt` / `promptOwner` from the HUD's prompt state (`hud.promptShown()`; '' when none is shown or a fight hides it). `turnDeg` is done up front (first `turnSteps`, default 3 steps); taps in the same act go down on the step the turn completes; `dx`/`dy` keep spreading over `lookSteps` (default all). `Enter` taps also go to the page (the radio skips). A second `choose()` before an `act`/`observe` is rejected (null + `chooseRejected`). Swallowed presses come as `inputDropped {input: attack \| dodge, reason: recovery \| hitstop \| blocked \| skill \| dodging \| tired \| noDodge \| interact \| dead}` (read-only around `CombatSim.step`, combat unchanged). A held attack (`left:'hold'`, `hold: ['KeyK']`) presses once no swing / hit-stop / ability runs, so the hold can become a Wuchthieb (≥ 30 steps or `keep`). Game time in bullet time (`src/core/bullet.ts`): the era shift advances on the fixed steps when frames are drawn only on request (frame time before; WebDriver e2e and normal play unchanged); fast travel arrives at once in runtime bullet time as in `?manual` (1.1 s + 0.65 s `setTimeout` before). Open: the story's caught-curtain removal (2.6 s) and toast / subtitle lifetimes are still wall-clock; frame-driven cards advance ≤ 0.1 s per pilot render (use `frames` ≥ steps / 6 when a card must run out) |
| Playtest round 10, F-30 / F-33 / F-41 (2026-11-20): the main quest vanished from the tracker and the Feldbuch „Laufend“ list; NPCs talked with their back to the player | **Quests** (`logic.ts`): a running main quest is always tracked (`tracked()` heals a lost entry, `track(id, false)` ignores it, journal shows „Hauptaufgabe – wird immer verfolgt“); `mainOffer()`: with no main quest running, the main quest on offer (the story offered it, e.g. „Matthes’ Lohn“ after „Der Kanzlist zählt“) heads the tracker as „! … – Bei Hanne annehmen“ (`.kqq-offer`, not `.kqq-main`: the story’s line still leads); `journalRunning()` lists running quests plus main quests on offer under „Laufend“; with no main quest at all the journal shows the story’s line as „Hauptweg: …“ (F-30 after „Spuren in der Punktwolke“; the missing next main *quest* there is content). Quests also restore on a state `load` (before the story’s resume). **NPC** (`npc/logic.ts` `approachYaw` / `shortestArc` / `yawToward`): a conversation turns the person round in 0.4 s (`TALK_TURN_S`), back to its idle heading in 1.2 s afterwards; a story line it speaks (`dialogue:say`) faces a player within 10 m; reduced motion snaps. Tests `tests/quests-tracker.test.ts`, `tests/npc-turn.test.ts` |
| Long walks (playtest round 10, F-10 / F-25): a 430 m Damm → hohe Stufe leg into the Weiher with no visible Waldweg, and an 840 m marker to the Feldstation for a tablet clue | `r10/travel`: portable clues give no world marker (`wayfinding.ts`); the present-day Wegweiser counts the lake as blocking (`wayLineBlocked`) and its A* prefers OSM path cells (`PATH_COST` 0.6), so the motes take the north-shore Waldweg (~10–25 ms per lake route, tested on real data; `e2e/travel-paths.spec.ts`); route `p-weiher` adds POIs on that walk (appended, no saved id moves); Ehrenhof tripod activates within 16 m; Laub announces points from 400 m; Laufschritt from 1.0 s; a tripod at the Karlsbergquelle clear of the trough's E. Open: a Steg over the outflow (B3) only if the walk still feels long; a mid-leg event and teaching the Geisterblick earlier are kq-story's |
| A huge flat black wedge over the screen, player gone, not reproducible (playtest round 10 F-15, Lichtung, today) | **Detector** `kq.nanWatch` (`src/debug/nanWatch.ts`, docs/ARCHITECTURE.md §11): with `?debug` / WebDriver every 30 frames it checks the camera, the avatar, the viewmodel, skinned meshes and their bones, and meshes within 60 m for non-finite matrices or bounding spheres and exploded radius (> 5000 m) / centre (> 10 km); logs each broken object once with its parent chain, era, positions and a stack, keeps the last 20, and the pilot's `observe()` reports `nanWatch: { n, last }`. Off (and free) in normal play. The fix itself (NaN guards in camera / avatar math) is a separate change |
| Historical twins, API only (2026-11-20): the story's echoes need stable ids for Mannlich and the Duke before their visuals exist | Roster `mannlich`, `herzog` (+ alias `karl-ii-august` via `rosterId`), `historical: true`, `TWINS` / `isTwin`; generic official look for now. `NpcPlacement.look` ('ghost' / 'solid', solid honoured once the authored models land). `twinEcho()` / `EchoFigureLike` / `EchoTwin` in `npc/twins.ts` (returns null until then). docs/ART-DIRECTION.md §21; `tests/twins.test.ts`. The visuals follow on an authored-mesh pipeline |
| Round 10 camera (2026-11-20, PLAYTEST-ROUND10 F-03 / F-07 / F-08 / F-15 / F-21 / F-31 / F-35 + the fight notes): trunks and ferns hid the fight, the lens in the head on slopes, enemies filling the screen, the camera inside the Nordflügel stairs and in rooms' doorways, dialogue shots past the speaker | **See-through** instead of trunk collision: trees (procedural + model), ferns, bushes and rocks in the cone from the lens to the character (wider in a fight), to the locked / soft target or the speaker are screen-door dithered (≤ 82 %), anything at the lens vanishes, crowns overhead and shadows stay (`SEE_GLSL`, `player/seeThrough.ts`; one vec4 test per instance / vertex, no extra pass). **Spring arm:** never leaves the character's walkable space (`world.spaceAt`: no lens through a door, the Durchfahrt or into a stair block; walls up to 3.4 m over the feet), rising ground cranes it up instead of shortening it, under 1.2 m it rises over the shoulder, a keep-in-frame tilt holds the head on screen after a dodge; an enemy at the lens lifts the camera and fades out (`lensVis`, render only); the avatar never fades under 45 % in a fight. **Indoors:** boom ≤ 2.3 m, 0.32 m higher. **Talk:** two-shot from the side with room (character left, speaker right, both heads above the box), over the shoulder when cramped. **F-15** (a huge black cone, likely one exploded triangle): NaN guards in the camera and avatar maths (`player/guards.ts`). Tests: tests/camera.test.ts, tests/camera-palace.test.ts (real 1789 plan), e2e/camera.spec.ts. Open: no FOV change indoors, the target cone covers one subject |
| People contract v0 (2026-11-20): the tour redesign needs a group of modern NPCs (guide, ~15 tour members, modern doubles, a child) walking paths, built now while the authored character meshes are still in the Blender pipeline | Frozen mesh-independent contract `src/systems/people/types.ts` (`Person` handle: `root`, `setSpeed`, `play`, `face`, `lookAt`, `setLook`, `setVisible`, `ready`; `PeopleApi` on `ctx.people`; distance LOD 15 / 40 / 60 m, tier budgets, 18 provisional spec ids; v0.1: `speaker` + `bySpeaker`, the npc system binds a story placement to a walking person so the guide is talkable). Stand-in on the rigged Quaternius humans: per-spec colours and height, measured strides, phase-locked idle / walk / run, upper-body one-shots, head look, solid or ghost look, frustum-culled skinned parts, clean disposal. `kq.people` hooks; `tests/people.test.ts` loads the real GLBs in node. The authored meshes replace `standin.ts` behind the same interface. docs/ARCHITECTURE.md "people" |
| Fauna contract v0 (2026-11-20): the tour prologue needs a roe doe and her fawn (a photo / sneak moment) and Jost's dogs Diane and Bijou (following, bolting, sitting at stops, lying at the party), built now behind an interface like the people | Frozen mesh-independent contract `src/systems/fauna/types.ts` (`Animal` handle: `root`, `setSpeed`, `play`, `face`, `lookAt`, `headWorld`, `setEyeShine`, `setVisible`, `ready`; `FaunaApi` on `ctx.fauna`; distance LOD 15 / 40 / 60 m and `keepAlive`; 4 provisional spec ids, unknown → a generic dog). Bodies only: the behaviour (flee / sneak, follow, events, save) is kq-systems' `src/systems/animals/`, which declares `after: ['fauna']`; nothing spawns by default. Stand-in on the rigged Quaternius wolf and horse: shoulder heights and lengths per spec, recoloured with paint rules (roe winter grey with a white rump, no spots on the fawn; Diane liver and white, Bijou wheaten), measured strides, phase-locked idle / walk / gallop, procedural alert / graze / sniff / sit / lie / sleep (leg IK onto the ground) and dog bark / shake one-shots, head look, eye glints. `kq.fauna` hooks; `tests/fauna.test.ts` loads the real GLBs in node. The authored meshes replace `standin.ts` behind the same interface. docs/ARCHITECTURE.md "fauna" |
| Tour group walk (2026-11-20, WP-16, contract C2): no NPC path-walk existed; the tour opening needs the guide walking a route with 14 followers, waiting for the player and surviving teleports, fades and saves | Feature system `walk` (`src/systems/walk/`, docs/ARCHITECTURE.md §12): `npc:walk` ops group / follow / walk / gather / hold / release / despawn / warp (also `story:cue {id: 'walk'}`), leash events `group:waiting` / `group:resumed`, `npc:arrived {skipped}`, come-along barks as `walk:bark` (bark lines trigger on it), pause while the player talks to the guide, era `today` only, snap-ahead after a jump > 60 m, warp for the story's fades (never backward), save slice `walk`; bodies from `ctx.people` (required, no fallback: without it no bodies spawn and one console.error is logged); `kq.walk` hooks; tests `tests/walk-system.test.ts`, `e2e/walk.spec.ts` |
| Tour animals (2026-11-21, contract C5): the fauna bodies need behaviour: a shy doe and fawn for the t6 sneak-and-photo moment, Jost's dogs following, the t5 bolt, the party lie | Feature system `animals` (`src/systems/animals/`, docs/ARCHITECTURE.md §12): `animal:request` (also `story:cue {id: 'animal'}`) over a pure core (`deer.ts` notice meter from stance noise / visibility in line of sight, crouched and slow scales notice by 0.35 so the 14 m photo range is reachable, 1.5 s tell, bound 25 m, settle, no fail state; `dogs.ts` follow / sit / sniff / bolt with bark and return / lie); events `animal:alert` / `animal:fled` / `animal:settled` / `animal:returned`; era `today` only; save slice `animals`, restore without events; calm is script-only (photo mode does not calm); photo and cinematic targets through dormant-until-present bridges; `kq.animals` hooks; tests `tests/animals-*.test.ts`, `e2e/animals.spec.ts`. Open: no dog bark SFX, no noise events |
| In-game cinematics (2026-11-20, WP-15, tour contract C1): the tour opening and the party endings need short camera moves (the deer close-up, the party orbit) without each feature writing the camera | `src/systems/cinematic/`: `cinematic:play` (full spec, keys / `content/cinematics/<ref>.json` / orbit) → `cinematic:start` / `cinematic:end` (always once); production camera takeover `ctx.cinematic.takeCamera` on boot's override slot (single owner, character visible, frozen player with yaw / pitch back, 0.4 s hand-back, auto-release on era change / death / load, `camera:override` events); skip after 0.5 s; HUD steps back but subtitles stay; autosaves held; reduced motion = two stills or a skip. Story wiring and the animals' targets follow (kq-story, kq-characters) |
| End-of-game party (2026-11-21, WP-18, systems.md §6, bible 06 §8): the endings need a party on today's plateau with the credits over it, per ending variant, before free play | Feature system `party` (`src/systems/party/`, docs/ARCHITECTURE.md §12): `party:set {variant, at?}` / `party:credits {lines?}` / `party:clear` (also `story:cue`), events `party:ready`, `party:spotlight {who, i}`, `credits:start {seconds}`, `credits:done {skipped}` (once); 16 people from `ctx.people` at the §8.1 spots with speakers bound (Marlene on an `extra.7` stand-in), the dogs via `animal:request` (new `shine` op for the keep ending), a 2-draw-call placeholder set behind `PartySet`; the credits strip (game clock, reduced motion steps) and a keys cinematic on the r 14 circle holding ≥ 2 s on each double and Mats, Gerold last (moving hands the camera back via the new `cinematic:stop`, the strip runs on; Enter or the „Abspann überspringen" button skips); save slice `party {variant, credits}` (no bodies); `?party=museum\|burn\|keep`; `kq.party` hooks; tests `tests/party.test.ts`, `e2e/party.spec.ts`. Open: the story beat and lines (kq-story), authored set meshes (3D) |
| Party credits (2026-11-24, TASK-013) | All three endings and the fallback page credit contributors from `content/credits.json` and asset authors from `public/assets/LICENSES.json`, alongside tools and data sources. Enter, Escape and „Überspringen“ dismiss the credits. Reduced motion keeps a scrollable list open until dismissal and suppresses the orbit. See `docs/design/tour/systems.md` §6. |
| Ending checkpoints (2026-11-26, TASK-045) | The confirmed choice and the party arrival are persisted separately. Dismissing credits completes e3 and saves its NPCs, free-play objective and Keep return route together. Loading a different slot discards the old credits; replay clears only the ending run's flags, not chapter history or deeds. |
| Legacy ending recovery (2026-11-26, TASK-045) | Continue restores a pending epilogue handoff, keeps identifiable post-arrival poses and restores a missing free-play objective. Old chapter replays can choose again and establish the new ending's route. Fresh replays reset the finale's spoken line IDs. |
| People full-rate animation band 15 → 25 m (2026-11-21): the LOD is measured from the camera, and a trailing third-person camera sits 15–25 m from the tour group, where the 10 Hz animation stuttered visibly | `PEOPLE_LOD.fullRate` 15 → 25 (slow 40 m, draw limit 60 m, LOD1 unchanged); CPU headroom measured on a real GPU: +1–1.5 ms with 16 bodies. Fauna keeps its own literal bands (15 / 40 / 60), untouched. `tests/people.test.ts` updated; docs/ARCHITECTURE.md "people" |
| The Karlsbergquelle is home (tour WP-01 + WP-03, 2026-11-20, owner decision 11 in docs/design/tour): the Feldstation trailer was home, hub, safe place and wake spot, but the tour opening has no surveyor and no Bauwagen | **Home** `src/systems/story/hub/home.ts` `HOME` (1061/−834.5, r 12, spawn 1059.3/−833.1 yaw 50, troughR 2.5, safeR 40); the trailer mesh, its collider, `pushOut` and its forest clearing are gone (`hub/station.ts` deleted). **Hub** at the spring in today: `hub:enter` / `hub:leave` as before (heal, hunt reset and oil, free respec follow), tiles Chronik, Handy (Marlene's lines as messages), Mauerkante, Mauernische, Karte, Bank (`rest()` saves `auto` / `bench`); `bed` → `bench` and `radio` → `phone` stay aliases in the validator and the engine. **E:** within troughR of the water while `quelle.call` is set (or the Quelle's prompt is up) the hub shows no prompt and E does not open it (`hubAt()`), so „Wasser berühren“ wins. **Checkpoints and wakes:** K2, K3, K4 and the endings start at HOME.spawn (K1 already did); the caught fallback is HOME.spawn; „Du wachst an der Quelle auf …“; k3_9 „Zur Quelle“, k4_14 teleports to the spring, K2 „Q halten: zurück zur Quelle“. **Bridge:** the prologue still starts at the old spot (checkpoint 760/−902, the Messstab and the first fight there) but wakes at the spring (new chapter field `wake`); p10 goes home to the spring (walk, the `karlsbergquelle` tripod, or the `feldstation` one until it retires), p11 ends on the bench. The hub clues lie inside the spring wall (1060.3/−835.9, r 0.5), Marlene's notes across the trail (1051.3/−827.4, r 8), her K4 note by the steps (1056.4/−835.4, r 1.2); a later chapter's clues stay out of the world until the story reaches it (chronik gating, was prologue-only). **Q-hold (WP-04):** on `shift:done` with reason `return` into today the player is brought to HOME.spawn and `home:arrived { reason: "return" }` fires (`bringHome()`); caught, the spring touch, anchors, echoes, endings and content shifts without a reason stay put; k1_16 / k2_12 say „An der Quelle“. Open: the safe ring / respec texts / travel start point (WP-02 / WP-05, kq-mobile), the tour itself (WP-06) |
| Authored people, first body (2026-11-21): 16 stand-ins cost about 10–15 draw calls each with per-person materials, no LOD1 and no real point; the guide needed a real body without changing the people contract | MPFB featured / extra tiers in the Blender pipeline (scripts/chars/mpfb/README.md): every colour baked into vertex colours, ONE material `People` per GLB (`kqchar/palette.py`, six palette slots), a decimated LOD1 (`avatar-body_lod1`, about 50 %) in the same GLB on the same rig, a budget check. Placeholder guide „Gerold Imhoff“ (`specs/guide.json`, invented generic face): 1.95 m, lanky, bald, softshell, lanyard; LOD0 11.9k tris, LOD1 6.0k, 1 draw call each; clips retargeted plus a Point made from Interact and a Talk loop made from Idle (round 4: forward lean, a jacket that hangs from the shoulder blades, stiff collar, vertex-colour yoke / chest pocket / zip garage, chunky shoes with light soles, a walk arm swing; round 5: the shared face style B, `specs/_style_b.json`, and toon shading; round 6: calmer shared eyes, soft painted age lines, a symmetric smile under a side sun, beige skin, a leaner stand and closer walking arms). People system (`authored.ts`, docs/ARCHITECTURE.md §12 people): spec `authored` draws the GLB with one shared `MeshStandardMaterial` for every authored person, LOD1 beyond 15 m, contract unchanged; other specs keep their stand-ins. Opt-in for now (`?people=authored`; `PEOPLE_AUTHORED_DEFAULT` false) until the guide's look passes review. Open: the other specs' bodies, a sitting clip, foot IK |

- **contentB (Ch. 3–4) speaker / roster needs** (roster figures for `gaertner`, `diener` and `mann` added at integration, 2026-11-16; the jaguar and the chair quests could move back to their §11.3 givers in a later content pass): `gaertner` and `mann` are in the quests validator's
  roster but have no NPC figure in `src/systems/npc/roster.ts` (the story validator warns "generic
  ghost"). Ch. 3 therefore gives the jaguar to Hanne and the gilded chair to Peter (Hanne's boy). With
  a gardener / villager figure (architect) both can go back to their §11.3 givers.
- **contentB:** (resolved at integration: the quests system settles known clues after every accept / objective) examine / echo objectives only count clues found while the quest runs (`settleKnown`
  runs on restore); Ch. 3–4 bridge this with story "settle" reactions (`quest progress` when the clue
  is already in the inventory). A `settleKnown` on accept in the quests system would make them redundant.
- **Q-11** Ranged option (thrown Kalkstaub is the only one) — enough? Lean: yes for v1.
- **Q-12** Damage numbers default on? Lean: on, small, handwritten; one switch.
- **Q-13** Respec cost? Lean: free at the home base (the Karlsbergquelle since tour WP-02).
- ~~**Q-14**~~ (resolved at integration: roster + validator know `gaertner`, `diener`, `mann`) (contentA) The story validator's NPC set (`src/systems/story`) knows soll, hanne, jost, peter, matthes, pikeur but not the side-quest givers `gaertner` and `diener`: their spawns validate as "generic ghost" warnings (k1_0 ×2, k2_0 ×1), and `src/systems/npc/roster.ts` has no look for them yet. Needs: add both to the roster/validator set (src owner).
- ~~**Q-15**~~ (resolved at integration: settle on accept / objective) (contentA) QuestBook counts a clue only when its objective is open; clues found earlier settle only on restore. The prolog/k1/k2 stories work around it with `settle.<quest>.<obj>` reactions. Nicer: settle known clues on accept in QuestBook.
- ~~**Q-16**~~ (resolved: `k4_15` fills every open reading with „offen“ when any stance flag is missing, so an unset `flag.k2_lichter` is covered) (contentA) Kapitel 4 still reads `flag.k2_lichter` as before; it is now set by the stance of `q.k2.lichter` (a side quest), so it may be unset — K4 needs an `offen` fallback.
- **Playtest round 1 (2026-11-16), fixed:** kill objectives count only at their place and era; chapter
  tiers for quest spawns, steeper tier HP, cleave falloff, bosses never skip a phase, bodies push the
  player out; a first small fight at the dam in the prologue; the K2 lantern refills on each trip and
  burns only in the past (Laub warns at half / low), a caught player wakes at the anchor and is told
  to press Q; outside K2 the lantern is full on every trip into the past; K4 Steinfresser after the
  carts echo, the 1796 breach opened, Steinfraß explained, 330 s; one centre card at a time, the
  dialogue card a subtitle strip in fights; stances as two or three spoken replies; missed side quests
  say why; Sie/du and wording fixes; the Hanne greeting before "Angewiesen"; no staff before the
  Messstab.
- **Playtest round 1, left open (by design or for a later pass):** Mahnbrief waves (Streuner flank
  AI, HP bar depth and boss intros: done in the fun pass); fireworks echo timing; Westblick carts; title screen save
  summary; camera clipping into walls at tight corners; pickup pole and crate meshes; stacked sound
  indicators; a number on the Lampenöl gauge; Laub offering side quests by voice; the K2 route gap
  between the Wachhaus and the Orangerie; Festsaal fire decals; Matthes' counter; a quest offer card
  preview of rewards.
- **Playtest round 2 (2026-11-16), fixed:** Schuldbuch and Strohmann spawns clear of NPC safe zones
  (`NPC_SPAWN_CLEAR`, an error for bosses), an engaged fight ignores NPC bubbles; content warning
  rewritten for an action RPG (gentle mode says what it changes); dialogue lines carry `until`
  (dropped once their moment passed) and `priority: 'now'` (cuts in), queued lines speed up; the
  dodge tip fires only in reach; the lantern does not burn behind a modal; the Karlslust Rund
  (19 houses, the count lights the doors); fireworks echo turns the view, readable sparks, era label
  1785; HUD calm (`hud.busy`: cards and story toasts wait for the fight, merged hit and EP numbers,
  incoming damage beside the vitals, skill cards top centre, no x/6 toasts, voice quests never push
  NPC quests out of the tracker); bosses keep a size-matched stand-off, near puffs fade and slabs
  dither away from the lens, boss swings draw their reach; Steinbrecher dark with face, plate and
  back/side joints, bigger darker Gruslinge, varied Steinfresser, prompts hidden and LMB always swings
  in a fight, the lantern drops in fights; credits roll on under the cursor (wheel / arrows scrub),
  clean data credits, no repo paths in source notes (validator); six-second ending vignettes (fog
  lifts and hounds lie down / fire and eras / eyes in the dark); the combat curtain names the
  enemy family; an era change clears combat particles; Raffschatten flee only once.
- **Combat fun pass (2026-11-16), fixed:** smarter packs (surround with flankers at the back, a
  rhythm of blows, retreat-and-return, pack alert), Raffschatten run once and briefly, the Nebelweber
  caster, named elites with an extra move and a Gnadenstoß, mixed escorts, Nebelinge 30 HP, a balance
  bot per chapter (tank loses ≥ 40 %, dancer wins); boss reveals (camera, title card, sting) and
  deaths (slow motion, burst, loot fountain), new procedural boss models with gaits, turning pages and
  flames; rims that contrast with the era's fog, less fog on enemies, HP bars on the crown that shrink
  with distance (nearer on top) and show the elite's name, red/white telegraph rings with a dark
  under-edge (sand, snow, night), flinch, kill pop, armour clank.
- **Combat fun pass, left open:** the Pikeur's black horse still reads pale grey at 12 m+ in the
  snowy night (lighting, not the rim); the dodging bot needs ~95 s for K2 (cautious bot, not the
  fight); the Gnadenstoß has no dedicated camera move; the title card is DOM over the frame.
- **Playtest round 2, left open:** banned Irrlichter drifting,
  Eiskeller Nebelinge threat, Strohmann phase-2 punish window (AI tuning pass);
  world markers on the death screen; the story.back objective after the K4 catch; Hanne's „Worauf
  warten Sie?“, the duplicate Serenissimus joke, Regal leftovers and the Messstab „(E)“ text (content
  pass); the Talente tab key, codex badge spacing, clue card coordinate captions, the compass waypoint
  to Hanne; a Steinfraß catch wipe.
- **Playtest round 2, world track (2026-11-16), fixed:** Vermessungspunkte — 11 glowing tripods,
  walked up to they measure in with a beam burst; M / Journal "Karte" opens the 1836–41 map with
  "Hinreisen" (not in a fight, a chase, a locked phase or, in the past, an active threat); Laub
  points at a known point when the goal is far; sprint grows to ×1.45 out of a fight. Route POIs
  every ~120 m on 17 chapter routes: guarded caches (2–4 era enemies), 26 Fundstücke (cards, Journal
  "Funde", no quizzes), Wegsteine (heal + lantern). Wegweiser motes round buildings (A* on the
  collider) when the straight line is blocked or the player is lost; the park gate east of the
  Torhaus stands 6 m open (the sentry box moved out of the slot). Set dressing: the Apfelallee
  (summer fruit, snow, felled in 1796), menagerie cages / bear boxes / boards, the Festsaal choice
  objects (clock, ducat, the handle-less door) with stacked paintings and the fallen chandelier, the
  Zwinger today (bowls, straw), Peter's gilded Lehnstuhl beside him in July 1793, rolling ox carts in 1796, a warmer, contrastier 1796 look and the
  Westblick haze lifting for the Hohenburg.
- **Playtest round 2, world track, left open:** Peter's gilded armchair follows Peter beside him
  (read from `kq.npc.list()`, not carried in his hands); the Festsaal choice objects are placed but the story's
  choice still runs through the dialogue (no physical pick-up); ~~the Hohenburg stays small from the
  Westblick~~ (round 3: magnified there); ~~the east-wing corner on the way to Hanne is handled by
  the Wegweiser~~ (round 3: the route bug fixed, a finger post and lamps); POI guards do not
  respawn after a reload of a cleared cache only (by design).
- **World track, round 3 (2026-11-16), fixed:** the Wegweiser led *into* the east-wing corner — its
  A* stepped 2 m across the interiors' thin walls (and probed doors at the player's feet, so the
  real Durchfahrten read shut); every move's midpoint is now tested, near goals on a 1 m grid,
  each probe at the ground-floor height, so the route to Hanne runs through the north wing's
  Durchfahrt or the Corps de logis' vestibule. While the straight line to a goal is
  blocked the compass shows a chalk-blue "Weg" marker at the route's next bend, so no marker sends
  you through a building. A finger post "Zum Garten — durch die Durchfahrt" stands in that corner,
  lamps mark the Durchfahrt on both sides. From the Westblick the Hohenburg's castle hill is drawn
  ×1.8 wide, ×3 tall with less haze and lit stone (it was a smudge). The Festsaal is hung: two
  portraits and a pier glass over the clock, an askew painting by the door, pale patches where the
  stacked paintings hung, fauteuils and a canapé, the second chandelier still hanging with burning
  candles. The Zwinger today has readable kennel rows, enamel bowls, a board and lanterns. Closed
  caches carry a warm light column (seen from the previous POI) that flares and goes out when the
  lid springs.
- **World track, round 3, left open:** ~~the Festsaal choice is still made in the dialogue~~
  (integrated: the set-pieces pickups stand on the dressed console and ledge); a ghost-hound mount (not cheap enough); the 1796 look is unchanged since round 2.
- **Playtest round 3 (2026-11-16), fixed (quest UX, dialogue flow, no quiz):** stance cards removed
  (§8.6: the epilogue is told from deeds as a first-person story; the item deed contract for the
  Festsaal objects; no "Wird fortgesetzt" / "Fortgesetzt im November" placeholders); quest offer
  card (title, giver, pitch, goals, EP / items / skills / codex preview, Annehmen / Später) and
  turn-in card (Übergeben); one history line per turn-in, the rest on „Erzähl mehr“; the banner
  names the first goal and EP; tracker objectives wrap under their text and the Bussole follows the
  tracked main quest's goal (its turn-in npc once ready); dialogue: a queued line older than 3 s
  after its beat / place changed is dropped, normal lines expire after 20 s, lore after 50 s, lore
  and long lines wait while the player fights (`hud.acting('combat')`), barks stay ≤ 120 chars;
  the Serenissimus joke, Burger / Falltür, Soll's „Vierzehn Bürger“, Horstmann and the 1796 intro
  are said once; the ending's lines are not replayed after the credits (`story:ending` lines are
  assembled, the presenter is cleared); post-game the HUD line and the pause menu say what is left
  (free roam, Feldbuch, „Ende noch einmal wählen“); the Regal shows RPG stats (Stufe, Aufgaben,
  Geister, Codex, Sammlungen, Gegenstände); one codex legend (FAKT … FIKTION; D/I/N/U on hover);
  no coordinates in clue card captions; the Messstab objective without „(E)“; an echo shows its own
  date in the era label („Erinnerung · 1840“).
- **Playtest round 3, left open:** ~~the Festsaal objects as physical pickups~~ (integrated, see
  below); offer cards for voice givers (they still accept at once with a banner);
  „Erzähl mehr“ is offered only within the turn-in's chapter.
- **Set pieces pass (2026-11-16):** K1 finale as a real par force hunt — eight hounds (up to ten),
  the Pikeur a silhouette ≥ 38 m up the slope, two flankers that run wide and cut off the route,
  lunges (crouch, eye flare, growl, leap where you will be; dodge [Leertaste] → miss; a bite shoves
  and jolts, three bites — gentle five — and they have you), then the stand at the narrows (the arc
  behind, two across the way out, two waves of strays to fight, breaking out draws a lunge), then
  the dash to the water (k1_14 → k1_14b → k1_14c; `tests/hunt-k1.test.ts` plays it through with
  simulated runners). Fireworks echo: shells high over the Rondell (chrysanthemum with pistil,
  willow, palm, crossette, crackle with strobing glitter and late pops, salvos), trails, powder
  smoke lit by the next bursts, stronger light on snow and pavilions, sound arriving late, the view
  framed up to the bursts for 4.5 s. K3: the Festsaal choice as four things in the room (E; flag
  `festsaal.took`, the fuse: 40 s after the offer Hanne takes you by the arm → `nichts`; since round
  22 a 90-s gauge after the spoken explanation); charred
  beams fall in rooms that catch fire near you; Glutling cores and every enemy's eyes drawn after
  the smoke; the Zwinger pack behind bars (`kennel`) bursts out of the gate past you when Jost is
  done. K4: the Steinfraß edge — the ground lifts off as grains in a band that moves in with the
  meter, an on-screen explanation with the goal the first time, an objective marker to the
  trenches; W8: as the last hound lies down the horn blows „Sammeln“, the night greys, dawn after.
  Endings staged in the engine before the card (museum / burn / keep; skippable, reduced motion =
  still shots). Screenshots `fun-setpieces-*` (`e2e/setpieces.spec.ts`).
- **Set pieces pass, left open:** smoke stratification inside rooms (one ceiling layer as before),
  no collider for fallen beams (deliberate), fireworks echo still at the 1789 Rondell set (no extra
  palace light rig), the K1 stand's strays are generic Streuner (no hound-shaped fighters).
- **Round 3 integration (2026-11-16):** the four tracks (combat, world, quests, set pieces) merged.
  Seams: the Festsaal pickups (`interiors/festsaal.ts`) take the world set's fixed spots for the
  clock (console under the pier glass) and the ducat (window ledge) — `festsaalSpots(…, anchors)`
  from `scenery/worldsets.ts` — and the world set no longer draws its own clock and coin, so the room
  holds one of each; E → `festsaal.took` → the story sets `flag.k3_objekt` + the charm item
  (`DEED_ITEMS` sees the flag already set) → the deed epilogue. A boss reveal marks
  `hud.busy('reveal')` for its 2.6 s (counted in game time by the combat update) and the story's
  presenter holds every line but `now` until it ends (title card and sting are not talked over). A pack's escort kill carries `escort: true`
  and never counts for a kill objective (XP only); route POI guards of the right kind, era and
  place do count. After a wake the travel track's hint names the nearest measured
  Vermessungspunkt when it is far nearer the goal than the wake spot. Found by the full e2e run
  and fixed: M stays the 1840 overlay key while the prologue asks for the map comparison (story
  flag `map.compare`; travel hands M to the survey with `survey:cycle-map`), otherwise M opens the
  travel map; the long-walk sprint boost is off while a pack is out (`hunt:start` … `hunt:end`) and
  inside palace rooms (it overshot the K2 walk into the Schlafzimmer and was never meant for the
  tuned chases); route cache guards do not rise while a pack is out and go back into the fog when
  one starts (a K1 cache by the Tempelplatz woke Mahnbriefe into the par force hunt); the stand
  lunges only at a player moving *out* of the ring (arriving from the cascade at its back edge, or
  being shoved by a stray's blow, drew a bite); when the stand breaks, hounds at the player's heels
  fall back with the ones in the way, and the dash's head start is 3 s (was 1.5; Laub's „Jetzt!“
  needs a moment to read); the Journal's Karte tab sits last (Aufgaben 1, Codex 2, Sammlungen 3
  keep their digits). The campaign run found one more: a quest turned in at a beat change (K4's „Die Karren nach
  Westen“ at the rückwärts echo) queued its turn-in line and its long history line, and the beat's
  own line („Da steht er …“) waited behind both past its moment; a beat's non-lore line is now
  queued ahead of lore that has not started. The campaign's check of Jost's farewell (`jost.k4.08`)
  raced the level card being clicked away (real-time animation, game time stepped meanwhile); the
  helper now asks `kq.story.shown()` (ids of every line shown this session) whether it was on screen.
- **Playtest round 4 (2026-11-17), fixed:** route caches arm only in their own chapter (lore and
  shrines from theirs on); POI guards stay down within 40 m of a survey point or a quest fight and
  for 3 s after arriving. Combat: three swings through an Irrlicht bring the Bannlicht hint and lend
  a charge; Mahnbrief and Nebelling re-form once (40 % HP, unless finished by a heavy blow); an elite
  shrugs off a Bannlicht in its first 3 s of aggro (`resist`); `BANN.damageMul` 1.3; Streuner
  escorts by era (1789 Mahnbriefe, 1793-02 Nebelling + Mahnbriefe, 1793-07 Raffschatten + Glutling,
  1796 Grusling); tougher K3 trash, bigger K1 packs, the Baumagazin in two waves (four Steinfresser);
  the boss bar goes with the boss; HP refilled on a shift to the past and on a wake; a boss's death
  throws you back. Running costs Atem at half rate while a pack chases you (`SimInput.hunted`), down
  to 30 (a dodge and a half; it never stops you running). The
  reveal camera frames the boss; bosses rebuilt (Schuldbuch oxblood ledger with gilt tooling, the
  Strohmann golden straw with stalks and fire, the Steinbrecher hunched dressed stone, the Pikeur's
  horse a black mass with ember eyes) with stone and straw surfaces in the solid shader (material
  id in the 4th emissive channel). Story: a non-boss fight's wake at the nearest surveyed point when
  it is 60 m nearer; era-bound lines (lantern, hunt, oil) expire on a shift, oil lines once the
  gauge moves; Q objectives cleared by the shift; k4_8 is its own checkpoint and stops Steinfraß;
  „Ende noch einmal wählen“ resumes the beat; side quests end two chapters on; the NPC panel resets
  its speaker. Hunts: K2 par force with lunges from a flanker, heel / burst / keep pace and six bites for its
  130 s route; a pack switching mode keeps the new heel / burst / keep-pace settings; while hunted,
  the run cost wins over a fight's (an Irrlicht by the K2 escape route used to run you dry);
  the K1 Pikeur (kept far) rides past within ~5 m once, early, horn at your ear. K4: the 1840 echo
  shows the eyes in the fog (`hunt:tableau eyes`). Balsam drops: K1 8 %, K3 10 %, K4 26 %.
- **Combat variety pass (2026-11-17):** regular fights were five seconds of clicking (the Bannlicht
  one-shot a group). Now: the **Foliant** (front guard, flank or Wuchthieb), the **Scherbling**
  (mirrors the Bannlicht until cracked), the **Rufer** (calls adds from the far side; interrupt it),
  the Nebelweberin's **Schleier** (Bannlicht tears it); a **second wave** from another side; era
  **hazards** (1793-07 embers, 1796 falling stones) that hurt enemies too; the Bannlicht as a tool
  (no damage, one ×1.3 blow, half stun when repeated within 8 s, 11 s recharge); a perfect dodge gives
  12 Atem back; the pack's blows come a little further apart (`ATTACK_GAP` 0.5 / land 1.0 s); three
  **abilities** (Ausfall L2, Erdstoß L4, Wirbel L6 on T / Z / U) with HUD cooldown rings; masher and
  skilled bots in the balance test (§5.5). **XP cap reviewed:** summing `content/quests` gives
  main-only ≈ 6360 quest XP by the end of K4 (L10) and ≈ 8790 with every side quest; bosses (~1250),
  codex and collections (~600) and enemies bring the full run to the 9600 cap (L12) in K4 — the
  §6.1 targets (K4 L11–12 with side quests, main only L10–11) hold, so `LEVEL_XP` stays. To keep it
  so, what a Rufer calls gives **no XP** (no farming a caller); wave members give normal XP.
- **Playtest round 4, K3 on stage (fixed):** the chapter's stage directions are events now, not
  captions (`fx/k3-*`, one `K3Stage` owned by the fx system, era 1793-07 only). The Ehrenhof lives
  in the afternoon: instanced ghost figures (sepia ink bodies, a pale rim, hatching; they thin out
  near the camera so the player walks and fights through them) carry bales from the carts to the
  doors, plunderers walk out through the gate with paintings, chairs and bundles, French soldiers
  stand guard, a straw cart rolls in, stops, is unloaded and rolls out (`k3-crowd.ts`, scenes
  `afternoon` / `dusk` / `fire` from the story's beat and the fire). At dusk the commissioner
  stands on his cart with the torch, a crowd in rings raises fists to the „Ça ira“; the Strohmann's
  cart bursts into flying straw when it rises (the caption is down to „[Stroh knistert]“). The
  torch (`clue.k3.fackel`): the echo is reordered so the commissioner shouts and the crowd sings
  first, then the torch flies in a real arc from his hand (sparks trail), strikes a ground-floor
  window of the Corps de logis with a flash (0.2 with `reducedFlash`) and the ground floor catches
  window by window (`k3-torch.ts`: the palace model's own glass via `extractOpenings`, emissive
  panes, three flame tongues per opening, smoke from the openings), the view turns to it (a cut in
  reduced motion), and only then Mannlich, cut to one line. From then on the fire is a macro layer
  seen from the park and the Zwinger (`k3-blaze.ts`: up to six smoke columns 150–220 m tall leaning
  with the wind and lit from below, roof glows, a dome glow, 900 embers in the sky). The Zwinger
  (`hunt/kennelGate.ts`, KennelMode): Gittertüren in the yard's east wall; „E – Riegel ziehen“ 3–7.5 m
  outside them (or Jost alone after 75 s); the leaves swing outward with an overshoot, the seven
  hounds — real dogs here, dense coats, no wisps, no ember eyes — are bunched at the bars and burst
  out, their way bent `KENNEL_PASS` = 4.5 m beside the player (`kennelRoute`; the e2e measures
  3–6 m), the view eases to the gate and thumps once as they go by (neither in reduced motion);
  `hunt:release` grants `clue.k3.jost` (Jost shouts them out), then Laub's „Echte Hunde …“ —
  after the release, not before. After the turn-in Jost says „Einer muss sie ja wieder heimholen“
  and runs off with a swinging lantern (`k3:jost-run`), the horn is heard far off; at the field
  station a thread of cold smoke rises from the Bussole (`k3:wisp`). Removed: the galerie's
  „[Die Bilder verblassen …]“ line, the Zwinger toast, every long bracketed caption in K3.
- **Playtest round 4, left open:** the K3 ghost crowd is figures, not people (no faces, no
  individual animation beyond walk, arm and load); the released hounds reuse the pack's particle
  bodies in coat colours, not a modelled dog; the galerie's paintings do not hang again during
  their echo; stage directions inside spoken lines („(Er schneidet mit dem Hirschfänger.)“ in
  Jost's turn-in) are still text; the
  trench route's 1.4 m step (A* step limit, north-wing breach); the blue slab and black discs (not
  reproduced). (Fixed elsewhere: the Rückwärts / Jost / burn-ending memories —
  K2 / K4 / endings staged, below; an early fight, cards held in combat and the tracker — onboarding
  & pacing, below; the XP cap — combat variety pass, above.)
- **Onboarding, pacing and card flow (2026-11-17), fixed:** *First minute* — "Neues Spiel" puts
  you outside the trailer with one goal: the Messstab three metres away (the Bussole hangs on it);
  Marlene's radio greeting and her offer play while you walk; three tier-0 Nebelinge rise on the
  slope down to the dam (803/−889, just outside the station's 40 m safe ring) and the first
  wind-up within reach teaches the dodge (combat's `tut.dodge`), the prompt teaches LMB; first
  fight ~6 s of play after control in the e2e walker (`e2e/pacing.spec.ts`: ≤ 45 s asserted).
  Pinnwand / Regal / Schublade are optional (chapter reactions, no quest). *No standing still* —
  `scripts/content-build/audit-waits.mjs` lists every action chain > 12 s of speech while no marked
  goal (objective with a target, or a started / offered quest) is up; the goal now comes first and
  the lines play while you walk in p1, p7 (back to the Ehrenhof), p11 (the bed), k1_0, k2_0, k3_0
  (the quest starts first) and k4_2 (the carts quest before Laub's line, the echo 3 s after it);
  what the audit still lists is intentional (arrivals in 1789 with an echo, chapter ends, the K4
  lie-down finale and the dawn ending). Walking out of an echo files its transcript and releases
  its holds (toast instead of the card). Hold E for 0.9 s to start an echo. The Galerie memory follows that room's
  walkable boundary, while outdoor memories use the distance from their staging area. A new clue
  can take E inside the room and file the preceding echo without opening its card. *Cards* — one centre card at a time with a queue (§10), held in fights
  and conversations, level + skill merged, reward cards auto-dismiss (5 s or walking away), the
  tracker folds done goals away, two toasts at most, the quest banner waits for the chapter card.
  *The Rund* (K1 k1_9) — no lap round 19 huts: walking up to the ring (46 m) lights the doors one
  after the other round the circuit (w → n → o → s, a chalk light running the ring) while Laub
  counts, then three Mahnbriefe tear out of the north doors (`k1.rund`). Screenshots
  `s5-pacing-*`.
- **Onboarding & pacing, left open:** the station hub is still a menu (no walk-in trailer); the
  remaining long chains of the audit (above); a real ghost hound running the Rund (the chalk light
  runs it instead); the first Nebelinge have no rising-from-the-ground animation of their own.
- **Playtest round 4, K2 / K4 / endings staged (2026-11-17):** "climaxes are told in captions, not
  shown" — every bracketed stage direction in K2, K4 and the endings is now something you see, with
  at most a short sound caption beside it (`src/systems/fx/stage/`, debug `kq.stage`). The echo
  director paces a staged memory through a registry (`chronik/staging.ts`: intro / outro, pace,
  minimum length, voice-only speakers, figures at the clue with marks — where each speaker stands,
  walks to, looks, sits) and announces each subtitle (`echo:line`), so the set piece times itself
  on the words. **K4:** the Rückwärts echo — a dressed-stone wall 15 m ahead unbuilds into the air
  and the stones fly back into it, three carts with their carters roll backwards uphill to the wall
  ends, dust converges, the view's grade shifts, the Bussole ticks backwards (13 s; reduced motion:
  no ripple; reduced flash: no glints). The 1840 echo — Laub at his theodolite with a lantern, a
  horn far off, twelve pairs of eyes opening one by one round you in the fog, Laub runs and fades,
  the eyes follow and go out, a cut to black. The Steinbrecher's stones shove into a heap (cue
  `k4-quader`). After W8 the pack stays down where it lay (`hunt:tableau rest`, `from: 'pack'`),
  Jost kneels by one hound (NPC `pose: 'kneel'`: legs folded in the figure shader, lowered by the
  knee) and scratches it when asked about the names; at dawn five prints lie in the hoarfrost round
  your spot (`end-prints`). **K2:** frost grows over the Bussole glass and the edges of the view at
  the start of the chapter (back on a load / jump: `story:beat`), and thaws with a thread of smoke at
  the end; a candle lights behind a gallery window (placed on the facade by a ray from your eye);
  the departure echo rolls three wagons with torchbearers north into the fog. **K2 pacing:** the
  308 m crouch-walk is now a ≤ 60 s sneak — three hounds patrol a 34 m area across the trail, each
  casting an amber sight cone on the frost (`flags['hunt.cones']`: as long as the range it would
  notice you at right now, as wide as its view; it deepens to red when it sees you; in a chase the
  fill fades to 30 % and the inked borders carry the shape, round thirteen; reduced motion stops its
  pulse and marching rim), until the
  hedge 80 m on: "Sicher. Aufstehen." (toast + Laub), the pack leaves. Sentries on their beats keep
  their noses up: only the cones and their ears give you away, never your prints (TASK-065). The Kabinett door (68 s of
  listening) is two short looks through the crack (< 20 s together): E puts your eye to the gap
  between the dark door leaves (DOM frame over the world), behind it the candlelit room plays —
  the Duke at his desk, Schügens, the physician, Pfeffel bursting in; A / D moves your eye to the
  other crack; the second look is the farewell. The full quotes stay on the clue cards and in the
  codex. **Endings:** the burn ending shows its memories through the hole the flame eats into one
  page after another, played by the world (the world's era is lent, `World.setEra`, and given back):
  the Ehrenhof in 1789 light, fireworks over the palace, the pack in the frost fog of the Apfelallee
  (15.5 s; reduced motion: three still shots in 7 s); the museum ending's Bussole needle settles
  north in the corner of the picture; the keep ending leaves five prints in the hoarfrost before the
  step, leading in and not away. **Lectures:** a quest's `history_at_turnin` (default 1) — Laub's
  Positionsblätter line (`q.k4.standpunkt`) moved to the calm morning at the Feldstation (k4_14),
  the WaldPark / Hörpfad line (`q.k4.stellen`) to the codex (both facts still unlock).
- Landremont’s memory holds the pack, including its lunges and horn, through the whole scene.
  Memories started in danger are only discovered on completion. Leaving the stage or moving on
  to another interaction aborts the scene and allows another listen.
- **Integration (2026-11-17):** Landremont's riders (K2 W4, `clue.k2.landremont`) are staged too
  (`fx/stage/k2-reiter.ts`): as the craftsman answers, three dark horses with blue-coated riders —
  the leader's sabre up — gallop past you 7 m to the side, up to the palace, and go small in the
  fog with their hoofbeats; the caption is down to „[Galopp]“. Staged climaxes (the stage pieces,
  the K3 torch, the Zwinger breakout) hold the card queue like a fight, without a linger (the
  memory's own page comes right after it); the Zwinger hold starts as the gates open, so Jost's
  clue page waits until the hounds are through (a page on screen also stops the pack); a new
  ability rides on the level card; K1's last beat frosts the compass glass instead of a caption.
  Stone fall (1796 hazard) also strikes Gruslinge down: a trench can be half cleared before you
  arrive, and it counts.
- **Integration, last captions (2026-11-18):** the remaining long captions in the prologue, K1 and
  K4 happen on screen now. The HUD Bussole takes story cues (`bussole:jolt`: the needle is flung
  round, the case jumps and glows, and with x / z or a bearing it settles there — the Ehrenhof in
  p6, south-east at K1's end; `bussole:tick`: the needle ticks backwards in K4; `bussole:open`: the
  lid springs open and a page rises out, p7); it shows for the cue even before the story turned it
  on. K1's Registratur: the reminders whirl up off the desk and stream out towards the Küchenhof
  (`k1-papers`, caption „[Ein Fenster schlägt auf]“). The prologue's last night: a passing frost on
  the compass and the view's edges (`frost-breath`, „[Reif knistert]“). Sounds the player is not
  meant to see (barking behind the wall, a growl, a hiss from the pit where the Nebelinge then
  rise, paper rustling behind the Rund's doors) keep a short SFX caption (≤ 30 characters). The two
  stage directions inside spoken lines (Jost's „(Er schneidet mit dem Hirschfänger.)“, Soll's „(Er
  sieht auf seine eigenen Hände.)“) are gone from the text. e2e: `stage-k2k4.spec.ts` „Bussole
  cues … papers … passing frost“ (`s5-k2k4stage-bussole-deckel`, `-reif`, `-k1-papiere`). From the
  screenshots: the pack's own sound captions („[Hecheln, nah]“, „[Pfoten im Gras]“ …) keep quiet for
  12 s after the Zwinger breakout (they stood over the running hounds); the K4 rewind ticks the HUD
  Bussole back; the first survey point's map tip rides on its banner (a toast sat under it).
- **K2 / K4 staging, left open:** the
  sight cones read pale on bright frost from far away; Jost turns to face you when you come within
  8 m (the kneel reads best from the side); the burn memories' hounds open their eyes on the hunt's
  own clock (on a slow renderer only two or three pairs open in the 3 s shot).
- **Playtest round 5 (2026-11-18), fixed:** *Shown, not told:* every line is checked by
  `stageDirection` (no caption-only lines, captions ≤ 30 characters, no „(Pause.)“ in speech — a
  mid-line „…“ makes the subtitle breathe); the K4 Kommissär's „[Geräusch]“ line is a crowbar sound
  at the spot; the 1840 echo has bigger eyes over dark bodies, a cold night grade and denser fog
  at a slower pace; the burn memory's seven hounds stand 6 m off and open their eyes within 2 s
  (`hunt:tableau` `stagger`); the burn ending's card no longer retells the scene. *Slow start:*
  Marlene speaks before the first quest card; „Drück mal die Eins“ comes 3.5 s after the Damm
  card, and the second Relief key only after the first was used. *Fights:* per-fight escorts /
  waves / ambush / veil from content (§5.5); one kind per prologue fight, no Irrlichter on
  prologue routes, 2 Balsam from the Relief quest; a prologue death wakes at the nearest landmark
  ≥ 22 m off with its own line (Laub's horn advice only after a pack); the K1 Rund ambush comes at
  you from 9 m; K4 Karren tier 3, Baumagazin 3 Steinfresser; boss phase resumes after a death and
  big bosses keep a stand-off; armoured boss hits show „Abgeprallt“, after four in 12 s the hint
  where to hit; captions never stack the same line twice, at most two; no floating damage left
  after a death. *Cards:* soft holds (ARCHITECTURE: slide-in cards wait out a spoken line, an
  active pack, the Festsaal, a playing echo; 1.2 s linger); the level card shows the level reached;
  a lore line a fight interrupts plays again after it. *K2 sneak:* three hounds walk sentry beats
  across the way (`threat` `beats`), the hedge is 47 m on instead of 80 m, the cones are a darker
  amber with a marching rim. *Small:* stage pieces (the K1 papers, riders, wagons, stones) go on a
  death; the echo prompt no longer shows E twice; the K3 tracker no longer spoils the torch; the
  post-game objective names „Ende noch einmal wählen“ only when that save exists.
- **Playtest round 5, from the e2e run:** the K3 afternoon wanted 5 kills of the 4 Raffschatten it
  now spawns (a softlock): the quest validator rejects a kill objective its spawns cannot meet;
  Marlene's greeting is the first line of the Feldstation offer (a story `say` delays the actions
  after it by its speaking time, which held the quest back 13 s); the Damm rule does not wait for
  Relief 1 (Marlene's "Eins" line drops at the Damm instead); soft holds cap at 8 s. Gates:
  typecheck, 462 unit tests, validate, build; e2e smoke, combat, fun-combat, combat-variety,
  pacing, chapter prologue / K1–K4, stage-k2k4, story, chronik, integration, k3-stage; the full
  campaign (1.2 h) and the three endings.
- **Playtest round 5, left open:** the sight cones are still pale under the frost fog's grade from
  more than ~25 m; a dark rim on enemies and dithering bodies near the camera; damage-number
  clamping; the Steinfresser against sand; the quest tracker runs under the vitals panel in a busy
fight (seen in the K1 Rund shot); the carts echo does not yet turn your view to the
  carts; the gallery echo is still two quotes; HUD overlaps at small widths; edge markers during a
  boss reveal. (Round 6, below: all of these fixed but the gallery echo.)
- **Round 6, readability & HUD layout (2026-11-18), fixed** (most of round 5's "left open"):
  *Enemies* — every solid piece has an inverted-hull **ink outline** a fixed ~1.7 px wide (dark on
  pale fog, sand, snow and day; fog-lit at night; none on chips and thin seams), smoke bodies a
  firmer dark rim on bright backdrops, eyes larger at range (min 5.5 px), drawn after the ambient
  mist and less fogged. The **Steinfresser** is sooty grey rock with hotter seams (it was sandstone
  on sand). A body the camera is wedged into, or one between the boss-reveal camera and the boss,
  is screen-door dithered to ~30 % (`occlusionVis`, elliptical hull per body). **Camera
  clearance**: inside a big body's hull the view eases back out (≤ 3 m for a boss, to 1.3 × its
  hull), the player and the fight untouched. **Damage numbers** are capped (≤ 25 px, heavy ≤ 29 px,
  `vh`-scaled) and sit beside the target's projected body on alternating sides — above its crown
  when it fills the view, never on the boss bar. *K2 cones* — rendered after the ground mist and
  snow, with a per-pixel ink border and a marching amber line, plus a low glowing **fence** along
  the fan's outline that stands up off the frost: the fan reads at 25 and 40 m. *HUD* — zones
  (§10): a compact tracker in fights, a folded one when the column runs short, an 18 px gap above
  the bottom-left zone; during a boss reveal or a staged climax the tracker and feed step back and
  **no edge arrows** (combat attacker / wave, hunt sound arrows) are drawn; the boss title card
  sits higher (71 %) so the dialogue strip does not cover its epithet. *Carts echo* — the convoy
  is brought up the road beside the memory and the view eases to the nearest cart (a cut with
  reduced motion). e2e `readability.spec.ts` (screenshots `r6-read-*`: eras near / far, the
  Steinfresser on sand, a number beside its target, the Steinbrecher wedge, HUD at 1280×720,
  1366×768, 1920×1080 in a fight with a boss bar, the clean reveal, K2 cones at 25 / 40 m, the
  carts), unit `tests/readability.test.ts`.
- **Round 6, readability, left open:** the gallery echo is still two quotes (content); a boss
  that fills the view at melee is readable but still large (the stand-off, not the camera, keeps
  you off it); the outline is per box (a piece's inner edges are inked too, which reads as
  carved stone and paper, intentionally); HUD numbers / vitals do not scale up at 1920×1080;
  the dialogue strip can still start while a boss title card is up when a story line is
  `now`-priority.
- **Story track, 2026-11-20 — Kapitel 1 opens at the Karlsbergquelle** (IDEAS-ROUND11 §1, phase 1):
  the chapter checkpoint moves to the spring; `k1_0` is dawn at the spring and completes on the touch;
  the new `k1_0b` is the walk up in 1789 (no enemies within 40 m, the oil paused by `k1.vorspiel`,
  wake at the spring). Q never anchors in the Ehrenhof before `court.admitted` (set by `k1_1`).
  `q.k1.ankunft` gains the objective `quelle`, `wechsel` moves to the gate; cx.42 adds the drop that
  dries overnight. Old `k1_0` saves are teleported to the spring on resume. No change to the quelle
  system or its 3D.
- **Story track, 2026-11-20 — prologue pacing (playtest round 10 F-04, F-10, F-25, F-30):** the
  first three Nebelinge rise at 809/−890 on the flat ground by the water (277 m) instead of
  803/−889, 4.5 m below a convex crest where only their HP bars showed; still ~55 m from the
  station (outside the 40 m safe ring). p7 grants `clue.p.punktwolke` (beep + toast) before
  Marlene's radio lines, so the portable clue's station anchor is never the tracker's goal.
  p3 teaches the Geisterblick once the wall's Nebelling is gone (reaction `flug`, or on leaving the
  dam by 60 m; not during that fight) and keeps „F: darüber fliegen“ in the objective; Marlene's
  `marlene.p.halbweg` halfway up (enter 1000/−905 r 40) teases the Kohlplatten the side quest asks
  for at the top. No encounter on the leg: the prologue XP is unchanged (still level 3). p10's
  objective offers the map at once („M – Karte, die Feldstation anklicken, hinreisen (oder F:
  fliegen)“, M prompt) and `travel:arrived {id: feldstation}` counts as home (the journey lands
  23.7 m from the bed's circle centre); the ≥ 9 s dusk still holds. Geisterblick gating checked
  (F works in 2025 from the start; only the lesson moved): enter zones test x/z only, but each
  flight-sensitive step guards itself — the spring touch needs landing (`quelle.call`, not flying),
  the Eiskeller clue needs Taste 3 within 7 m and its fight needs landing (combat is off in the
  air), the Streuner is in 1789 where F is off, p10's 9 s is beat time. Teaching F in p1/p2 would
  only compete with the Messstab, the first fight and the wall's Nebelling, so p3 after the wall
  fight is the earliest safe beat.
- **Fläschchen (2026-11-20, docs/IDEAS-ROUND11.md §4)**: 24 hidden bottles (`src/systems/flaschen/`),
  the Journal row, the station Regal, Marlene at 8, Laub at 16, the lantern glass and cx.47 „Treibgut“
  at 24; no XP per bottle (§7). Every spot was checked against the terrain, the colliders and the
  keep-clear rules (`tests/flaschen.test.ts`) and screenshotted in its era (`e2e/flaschen.spec.ts`,
  `test-results/screens/fl-*.png`); spots that were inside a building, a wall, a walled yard, near an
  NPC or clue, or in the Steinbrecher's ground were moved (≤ 40 m from their anchor). The bottle shows
  the real beer label as the owner's placeholder from one switch file. *Left open:* the Messstab
  tape-stripe cosmetic (the staff uses a shader material), a 3D look pass on the bottle and covers, and
  the doc's verbs crouch / relief / open / unseen are flavour only (no mechanic gates them).
- **"Unauffällig" MVP system (2026-11-20, kq-story; spec docs/IDEAS-ROUND11.md §2.6/§2.10):** `src/systems/court/`
  (`logic.ts` pure + `tests/court.test.ts`, `zones.ts`, `strings.ts`, `index.ts`). Watchers are placed
  NPCs with a `watch` block on the story's npc spawn (`{fov, range, sweep?, period?, set?, inspector?,
  zone?, who?}`, validated); sets switch with `cue court:on {set}` / `court:off`. Four MVP tells (hi-vis
  without `disguise.coat`, running ≥ 4.8 m/s, the staff, an `unseen` pickup via `court:take`); bow, lawn,
  lantern, tape, the back route and interior lackeys are LATER (their rates sit in `TELLS`). The HUD shows
  the highest watcher as an eye + bar under the threat eye, captions name the tell, the first ejection
  shows a hint card. The gate inspection (inspector, E hold 1 s, 2.5 s ring at ×3) refuses without the
  letter, ejects without the coat, and on a pass opens the gate (`scenery:gate`) and sets `court.admitted`.
  The court emits `player:costume` ('court' iff coat and not today). Fast travel to `ehrenhof` while the
  court watches and you are not admitted lands at 1180/−1112. `SightCones` takes a list of fans (the pack
  maps itself with `packCones`, no behaviour change); npc gains `npc:yaw` / `kq.npc.setYaw`, the watch
  sweep and a `pike` look flag (pike in the rigged hand, `PIKE_BESIDE` on the low tier). Content (k1
  quests, roster looks, lines, codex) comes next, against this API.
- **Story track, 2026-11-20 — tour opening and party endings (drafts only):** the owner's redesign of
  the opening as a guided tour (visitor, guide placeholder Gerold Imhoff, Karlsberger Hof → Felsenpfad
  → Weiher → Karlsbergquelle, no combat, roe deer photo, the Quelle as home base, the whole journey
  during the break) and a credits party on the plateau after each ending. Drafts, work packages,
  systems, pacing targets and open questions in `docs/design/tour/` (status: draft for the release
  after 0.5.0); nothing built, §11.0 unchanged until then.
- **Story track, 2026-11-20 — echoes route Mannlich and the Duke through the twin hook**: the echo
  director asks `twinEcho()` (src/systems/npc/twins.ts) for every speaker's figure before it builds
  the smoke silhouette, and passes a mark's `sit` on (the Duke at the k2 Kabinett desk). The hook
  returns null until kq-characters' authored twin models land, so every echo still shows the smoke
  figure: k1 `clue.k1.mannlich`, `clue.k1.mannlich_lohn`, `echo.k1.mannlich_menagerie`,
  `clue.k1.feuerwerk`; k2 `clue.k2.warnung` (seated), `clue.k2.abschied`; k3 `clue.k3.koenig`,
  `clue.k3.galerie`, `clue.k3.fackel`. Tests: tests/echo-twins.test.ts, e2e/twins-echo.spec.ts.

### Phone campaign (TASK-209)

Erkunden opens the quest journal and equipment and includes view controls. Phone gameplay pauses
beneath the rotate hint and while the tab is hidden or WebGL is unavailable. Held inputs are
canceled on interruption. Listening and letter inspection show progress on Aktion. Cinematics
use a visible skip control on touch.

### Parforce corridors and the February retry

While a parforce hunt is active, optional quest and point-of-interest encounters within 35 m
of a leg from the pack's start through its waypoints to its goal (plus the encounter's spawn
radius) are out of play. Remaining enemies can return after the hunt. The rule includes escorts
and reinforcements, and keeps any kills already recorded.

A catch in the February chase wakes the player at the Ehrenhof in the present. Q returns the
player straight to the Orangerie parterre and re-arms the hunt without waiting for Jost or movement. The tracked objective follows
the chase's current route instruction.

A catch during the Festsaal escape preserves the chosen object. Q from the Ehrenhof
restarts the escape at the bottom of the Prunktreppe in the Vestibül. A knockout on
the 1796 uphill leg wakes at the Ehrenhof. On return, Laub recaps the cart road and the
player walks to the Steinplatz before starting the next beat. The wake bypasses any
remaining walk remarks and roadside optional encounters. It bypasses no mandatory quest
objective or clue.

These retries apply to every way a catch can happen in those beats: the pack, the fire, a lost
fight and the story's own curtain when the lantern runs dry (`StoryRuntime.caught`).

The February carriage approach ends a few steps inside the Ehrenhof so returning at the
wake spot does not start the departure. The two Karlslust parforce legs and the February
hunt use the same corridor rule. On the shipped routes it covers the Karlslust cache
`poi.k1-karlslust.3` on the first leg, no optional group on the second, and `k2.lichter.1`
and `k2.lichter.2` in February, including their escorts and waves.

### Sniffing hounds

On a sneak patrol one sentry takes a short beat beside the marked approach while the
player crouches with the lantern out. The nose stops with its head up. Its direction marker,
caption and the nose chip appear together before the 2.5-second sniff. The first announcement
lasts 2.5 seconds and teaches stillness, with subsequent announcements lasting 1.25 seconds.
The game waits at least 7 seconds plus a seeded offset before repeating. Gentle mode shortens
the sniff to 1.5 seconds and raises that wait to 14 seconds.

An unlit, crouched player who moves above 0.2 m/s for 0.8 s of the active sniff, within 14 m
and with no building wall between, draws the ordinary three-second growl. A stop up to about
0.6 s into the sniff is forgiven. Fences, carts and other set dressing do not block the nose;
house and interior walls do. Prone movement stays hidden.

A growl raised by the nose has teeth. Crouching is what the nose already heard through, so
only keeping still (below 0.2 m/s), lying down or being more than 14 m from the nose when the
three seconds run out answers it. A player who keeps moving is found: the pack chases, as it
does for an upright player who ignores a growl, and a catch ends in that hunt's usual wake
place and retry. The first growl of a session that comes from the nose teaches „[Knurren]
Still stehen. Warten, bis das Auge zu ist.“, and that line replaces the first sniff's hint.
The first sniff of a session waits while a story line or another teaching line is in the
caption box.

A hound within 20 m of a staff swing or combat impact (clear of building walls) can warn once
per fight. Its three-second window waits until the fight has been quiet for 4 s, so nobody has
to stand still while a Streuner swings; after that it is answered like a nose growl. The
required Zwinger Streuner encounter ground is exempt, and no other required fight lies within
20 m of a patrol nose, so on the shipped routes the fight warning comes only from a fight that
is dragged into a patrol. The kennel release and the 1796 lie-down keep their own rules.

The closed kennel gate (July, `k3_8`) has a tell of its own, and it asks nothing of the player.
One hound stands at the bars. Within 14 m the barking stops for 4 s and it sniffs („[Schnüffeln
am Gitter]“); within 8 m of the gate, at least 2 s later, it growls („[Knurren hinter dem
Gitter]“), then the pack breaks loose again. Each approach is told once; more than 20 m away
arms it again. The wording differs from the patrols' cues, there is no alert, chip or chase, and
„Riegel ziehen“ and the release work at every moment of it (`KENNEL_TELL` in
`src/systems/hunt/modes.ts`).

All hunt hounds bark, howl, growl and sniff with generated clips (`src/audio/clips.ts`,
`public/sfx/hounds/`), pitched per hound. The spectral pack keeps its ghostly echo; the living
hounds of the kennel sound dry. The synthesised voices step in until the clips are decoded, and
when they cannot be loaded.

`PATROL_SNIFF.enabled` (`src/systems/hunt/sniff.ts`) switches the nose and the fight warning off.

| Sneak patrol | Nose | Side beat (x/z) |
| --- | --- | --- |
| Karlslust | Diane | 1848/282 to 1848/292 |
| February | Diane | 1473/−570 to 1477/−573 |
| July garden | Sultan | 1299/−1228 to 1301/−1232 |
| Zwinger | Diane | 1273/−1460 to 1276/−1462 |

Fifteen paired seeds per marked approach (`KQ_SNIFF_REPORT=1 pnpm exec vitest run
tests/hunt-sniff-routes.test.ts`), with the shipped patrol settings, give caught / growled of
15 with the nose:

| Way of crossing (crouched, dark unless named) | Karlslust | February | July garden | Zwinger |
| --- | --- | --- | --- | --- |
| Freezes on every announcement | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| Never stops, ignores the growl | 15 / 15 | 1 / 15 | 11 / 15 | 15 / 15 |
| Walks until a growl, then answers it | 0 / 15 | 0 / 15 | 0 / 15 | 0 / 15 |
| Stops 0.6 s into the active sniff | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| Upright, answers growls (unchanged) | 0 / 15 | 0 / 0 | 0 / 15 | 0 / 15 |
| Lantern lit (unchanged) | 15 / 15 | 15 / 15 | 15 / 15 | 15 / 15 |
| Stops at random, answers growls | 0 / 12 | 0 / 14 | 0 / 15 | 0 / 14 |

February's nose sniffs a few metres before the hedge where the patrol ends, so a chase there
mostly loses the race to it. Random stops are slow, not stuck: the slowest Zwinger run took
longer than the old 210-second test cap and arrived.

| Attentive crossing | Mean before (s) | Mean with sniff (s) |
| --- | ---: | ---: |
| Karlslust | 59.2 | 64.2 |
| February | 59.8 | 64.8 |
| July garden | 74.8 | 79.8 |
| Zwinger | 133.2 | 142.0 |

Laub gives the Musterung instructions on the approach and at the gate. The running guard only
calls while the player is still running. The coat and gate acknowledgements can wait for a free
slot for up to two game seconds after the action.

Die Enge marks the pack’s boundary with a steady amber outline. The old 0.2–0.3 m band gave way to a 0.7 m ribbon and a 0.3 m
upright curb draped over the slope every half metre (`src/systems/hunt/standBoundary.ts`),
pulled slightly towards the camera so grass does not hide it; it reads from 10 m outside at
640×360. Laub explains the rule before the first wave spawns, and again after a catch. The first outward crossing draws an audible warning and a
caption, with 1.25 game seconds before the pack can lunge or catch the player. A Streuner’s hit
pauses that rule through knockback and one second of recovery. The player has to move farther
out under their own control to draw a fresh warning.

The first Foliant gives Laub’s Wuchthieb lesson with the current hold control, approaches
slowly and gives a longer attack tell. It stays, with its blows halved, until a Wuchthieb or a
blow from the side has landed on it, and then leaves with its defeated group (round 24b: the
Küchenhof Foliant left with the last paper before it ever reached the player). The Bleiche
Foliant still folds away with its pages; an untaught one hands the lesson to the next. The
Küchenhof uses its own wind-up captions for the ram, the snap and the elite’s thrown seal,
with Laub’s radio reserved for the Foliant lesson. When a
quest enemy group is defeated, its other remaining escorts dissolve immediately. The Rund keeps its three Mahnbriefe and its counting receipt.
The two caches beside the garden approach field only their counted guards.

At the Schuldbuch, Laub teaches two ways to open a damage window. Bannlicht opens the seal,
and the book also opens after its attack. The first reveal protects the book through this briefing.

Quest banners resolve the current first open step when they appear. A quest that has already
moved beyond its opening step shows a title-only banner. If a main quest settles before its
title reaches the tracker, its title-only banner can follow the payout. At the Registratur the
tracker follows the inner doorway when the player crosses it from the west passage and then
leads through Soll’s paperwork and the fight.

On the return to the present before the Karlslust, the terrace’s Q instruction is the
lead from the first controllable moment. The Karlslust is available in the travel list,
and alternate travel tips wait until seven quiet seconds of standing or moving away from
the active waypoint, or twelve quiet seconds of walking towards it (a visitor who obeys the
lead still hears the shortcut once: the Karlslust is a long walk, and the chapter openings
must not start with a march). A wake or crossing resets both timers.


### Round 25 dialogue, notice and hold rules

A situational line uses the authored `until` condition to name the quest step, choice or
world state that retires it. Local reactions also retire when the player leaves their
area. An urgent horn interpretation belongs to the signal that caused it. Starting an
echo pauses the current radio recording immediately. The early Chronik credit releases
the card slot, and the final echo caption releases the radio.

At the Festsaal, Laub introduces the room before Hanne and Laub explain the choice.
The props remain in view. Interaction and the choice clock open together after the
explanation, or after 45 seconds in the hall if the explanation is held up. „Nichts“ at the
stair door is available at once. A saved explanation remains credited on Continue. The escape leads south
via the servants’ stair. The first July visit has no ambient fire before the torch scene.

A queued quest banner is relevant for up to ten game seconds. Finishing its first step
drops it. An accepted side quest can use the next open banner slot during the main
banner spacing interval. Pause → Aufgaben lists unaccepted side quests under „Angebote“.
Karlslust earns the reward on reaching the Tosbecken. The subsequent Q hold returns
the player to the Quelle. Chapter completion is announced once and expires ten game
seconds after completion if it has yet to appear.

The horn shows one tracker count and a progress bar for the current 2.2-second note.
Releasing early updates the prompt with „Länger halten.“ A short listen is treated the
same way when the gesture did not also examine an object. The listen hold still takes
0.9 seconds. Short landscape touch radio measures the available text width and pages
whole rows, with the goal footer yielding to two rows of speech.

### July escape and chapter handoffs (round 26b)

The Festsaal lead uses the south servants’ stair and the south Durchfahrt. The
route from the Festsaal goes via the Audienzzimmer, Paradeschlafzimmer and
Garderobe. The Kabinett has its own door onto the upper landing. Laub’s wrong-way warning
is reserved for the burning rooms that the marked escape skirts. On a short screen the main tracker takes priority over projected giver marks. The gallery
can reach the Ehrenhof via the Sammlungsflügel and the north passage; while the player is in the
north wing, the Sammlungsflügel or the gallery, the objective says „Geduckt zur nördlichen
Durchfahrt“ instead of naming the south stair. A room that collapses around the player (a stair
hall at 121–128 s of fire) closes once the player is in another room or outside, never while they
stand in one of its own door passages.

Smoke from the vestibule reaches the Prunktreppe before it ignites. An upright
climb raises the gauge at a rate that gives at least twenty seconds from an
empty gauge. The escape still uses the normal fire rates.

The standing instructions at the Quelle carry the visitor from the completed
chapter into the next. After the final horn note, the instruction asks the
visitor to hear Jost out.

Each Festsaal thing (handle, ducat, watch) gets a receipt that names where it went: „angelegt“, or „im Beutel · Ausrüstung (I)“ when the charm slots are full. The ducat and the watch keep their own line before it; the handle's long line was dropped because it covered Hanne's last words at 640×360. A reward
that partly fits names the amount taken and the overflow together on one row.

An authored situational line briefly waits when a payout is already queued. A line
interrupted after two thirds of either its reading time or recording returns
silently if it is still needed. The touch talent shortcut resurfaces after
thirty hidden seconds and gets five visible seconds clear of action prompts.
