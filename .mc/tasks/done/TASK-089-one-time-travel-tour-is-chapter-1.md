---
id: TASK-089
aliases:
- TASK-089
title: 'Story structure: travel in time once and stay; the tour is chapter 1, „Der Hof“ is chapter 2'
slug: one-time-travel-tour-is-chapter-1
status: done
priority: 1
owner: ''
projects: []
customers: []
tags:
- dev
- story
- quests
- saves
- content
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-11-28
updated: 2026-12-01
---

# Story structure: travel in time once and stay; the tour is chapter 1, „Der Hof“ is chapter 2

## Goal

Owner feedback (2026-11-28, verbatim): "we need to revise the first 'timetravel' thing. it does
not make sense that we travel in time, then just 'look' and travel back. i just want to travel
once and stay there. if i travel, tutorials (chapter 1 finishes) and chapter 2 begins (outside the
castle)."

Today the tour ends with a 15-second look at 1789, a fade to black and a return to the present;
„Der Hof“ then asks for a second touch of the spring. After this task the first touch is the
journey: the tour (chapter 1, the tutorials) ends at the jump, the player stays in 1789 at the
spring below the palace, and chapter 2 „Der Hof“ begins there, outside the gate.

## Acceptance criteria

- [x] One „Wasser berühren“ and control returned in 1789. `00-tour.story.json` uses one
  `quelle:touch` gate at `t17` and a resumable shift at `t18`; `01-kapitel-1.story.json`
  continues the handover. `story-runtime.test.ts` checks the single touch, free movement,
  and that the handover preserves the player’s place and era.
- [x] „Der Hof“ / „Kapitel 2 · Sommer 1789“ at the Brunnenstube, then the coat. The runtime
  test checks card order, the Bleiche lead and the usable „Rock nehmen“ prompt.
- [x] The five chapter cards and Pause → Kapitel use the shared story titles. `story.test.ts`
  checks all five titles and numbers. Chapter 4 is „Der Nachmittag“, as shipped in TASK-192.
- [x] All eleven tripods and their discoveries are present-only. `src/systems/travel/` filters
  them by era and `travel-era.test.ts` verifies every past era and the return.
- [x] Tutorials carry through the handover. `tour-slice.test.ts` checks the guide, walk, dogs,
  photo, staff and spring sequence. `k1-disguise.test.ts` and `story.test.ts` check the coat,
  admission, return anchor and day/night lantern rules. Combat’s dodge lesson and the hunt’s
  concealment tips remain in `src/systems/combat/` and the K1 story respectively.
- [x] Legacy saves load at every row in the save table. `tour-handover.test.ts` covers
  `tour/t1…t18`, both arrival eras, the retired second touch, prelude and courtyard progress,
  all retired prologue beats and later chapters. The marker-driven tests in
  `story-runtime.test.ts` reload and play every current beat to each of the three credits.
- [x] Four local gates and hosted browser coverage. Main `119b922f` passed the
  [full browser suite](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46591320620)
  and the [uninterrupted campaign](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46591320435).
- [x] The PRD §4.2, tour design, story bibles and story README describe the one-shift handover.

## Analysis

### 1. Current flow (title → first hour of 1789)

Chapter ids and files: `tour` (`content/story/00-tour.story.json`, `order -1`, card „Die Führung“ /
„Prolog · heute, ein Novembernachmittag“, `next: k1`), `k1` (`01-kapitel-1.story.json`, „Der Hof“ /
„Kapitel 1 · Sommer 1789“), `k2` „Die Flucht“ / „Kapitel 2 · …“, `k3` „Die Nacht“ / „Kapitel 3 · …“,
`k4` „Der Steinbruch“ / „Kapitel 4 · …“, `enden`. The story JSON of `k1…k4` is edited directly (no
builder writes it); `scripts/content-build/kapitel1.mjs` / `kapitel2.mjs` write the K1/K2 quest
files and all `kapitel-N.pack.json`; the tour files have no builder.

| Step | Where | What happens |
| --- | --- | --- |
| Title | `src/systems/story/title/flow.ts` | „Neues Spiel“ → content warning → name → route card „Tour starten“ → `story.start()` → `tour/t1` |
| `t1`–`t2` | car park, today | card „Die Führung“; prompts WASD / look, E „Gerold zuhören“; flags `combat.disabled`, `laub.silent` |
| `t3`–`t9` | Felsenpfad, slope | follow the group (Q hold = „Zur Gruppe“), run prompt (`t5`), two fade shortcuts (`t4`, `t11`), dog cinematic (`t8`, skippable) |
| `t10` | deer | sneak prompt, photo mode (N), cinematic `content/cinematics/reh.json` |
| `t13` | Weiher | Marlene lends `item.stab.esche` |
| `t14`–`t16` | Quelle | Gerold's station, „Ruh dich hier kurz aus“ (`imhoff.t.pause`), the group leaves on `p-aufstieg` |
| `t17` | trough | Bussole (`item.bussole`, `story.compass`, `story.laub`), Laub's five lines, flags `quelle.call` / `quelle.guide`, explicit `autosave`; completes on `quelle:touch` (`src/systems/quelle/index.ts`); exit: `shift → 1789, reason quelle` |
| `t18` „Sommer 1789“ | spring, 1789 | `player.q.wo`, `laub.t.1789` („… Für heute genügt ein Blick.“), `laub.t.seite`, **fade to black**, flag `tour.ende`; exit grants relief 3, kartograf 1, `item.p.seite`, 4 Balsam, 1 Lampenöl, 549 XP (level 3), unlock `k1` |
| hand-over | `StoryEngine.completeBeat` → `goto('k1')` | tour `leave` (flags off, group and animals despawn, fade back in); `chapterEntered` reads K1's `checkpoint {… era: today}` and **sets the era back to today** (hard cut, `story/index.ts:706`); card „Der Hof“ |
| `k1_0` „Morgengrauen an der Quelle“ | spring, today, `look dawn` | NPC spawns for the chapter, `q.k1.ankunft` offered (objective `quelle` = `quelle:touch`), radio + `marlene.k1.morgen.quelle` („Morgen, {Name}! …“), `laub.k1.morgen.quelle` („… Ein zweites Mal also.“); completes on a **second** `quelle:touch`; exit `shift → 1789` |
| `k1_0b` „Die Brunnenstube, Sommer“ | 1789, outside the palace | flag `k1.vorspiel` (no oil timer), Liese at the Bleiche, Hofgärtner and guards (`court:on`), `q.k1.kleider` then `q.k1.brief`; Laub: `laub.k1.brunnenstube`, `laub.k1.fremde`; optional first fight (Liese's Mahnbriefe) |
| `k1_0c` „Die Musterung“ | gate | show the letter → `court.admitted` |
| `k1_1`… | Ehrenhof | oil meter 360 s starts (`oel-a`); at 75 s toast „Halte [Q], um ins Heute zurückzukehren …“; registry (first mandatory fight), Bauplatz, Zwinger; `k1_5` exit „Gehen wir erst nach Hause“ → `k1_6` „Q halten: zurück ins Heute“ → present → Tschifflik anchor → `k1_7`… night part |

Era switches in that stretch: today → 1789 (`t17`) → today (K1 checkpoint) → 1789 (`k1_0`). Saves:
an autosave on every beat entry (`pendingAutosave`, written in the same tick, so a `tour/t18` save
still has `era: today`), explicit autosaves at `t17` and in later K1 beats; being caught wakes the
player in the present at the beat's `wake` (K1: Quelle, Ehrenhof, Zwinger, Tschifflik).

Beyond the first jump the whole campaign is built on the present as hub: every chapter `k1…k4`
starts at the Quelle today with a Q anchor to walk to, each has „…heute“ reactions that re-arm
the anchor, the oil meter and every defeat send the player to the present, and K1 itself has two
authored returns (`k1_6`, `k1_15`). PRD pillar 5 and tour decision 11 describe this loop.

### 2. Challenge to the brief

The brief reads the feedback as "no return to the present until the ending". The code says that
would be a redesign of all four chapters (hub, anchors, oil, wake, chapter openers, K1's voiced
„Gehen wir erst nach Hause“), not a rework of "the first time travel thing". This plan fixes what
the owner named, the look-and-return, and makes the first stay last until the story itself goes
home (owner decision 1 below sets how far „stay“ reaches).

### 3. Target flow

1. `t1`–`t17` unchanged. Chapter 1 is the tour with its tutorials.
2. **The jump (`t17` → `t18`).** The touch shifts to 1789 as today. `t18` stays as the arrival
   beat with the same id: `player.q.wo` („Wo sind die alle hin?“), `laub.t.1789` without its last
   sentence, `laub.t.seite`. No fade. The beat completes when the lines are done **and** the era
   is 1789; its exit grants are unchanged (level 3, relief 3, kartograf 1, the page, Balsam,
   Lampenöl, unlock `k1`). Toast „Abgeschlossen: Die Führung“.
3. **Chapter 2 „Der Hof“ begins where the player stands**: at the Karlsbergquelle in 1789, the
   invented Brunnenstube (FIKTION, cx.42) in the ravine below the Orangerie, about 310 m west of
   the palace gate. Same place, other time (pillar 1), so no teleport. K1's `checkpoint` becomes
   `era: 1789`; a chapter `wake` keeps the Quelle today as the wake spot.
4. `k1_0` keeps its id and becomes the arrival beat in 1789: the chapter set-up it has today (NPC
   spawns, flags, staff, `q.k1.ankunft`), no dawn, no radio, no touch. It completes in 1789 and
   runs into `k1_0b` unchanged: `laub.k1.brunnenstube` („Sommer 1789. Kies, Hunde, irgendwo eine
   Geige. Und mittendrin Sie. In Orange.“), `laub.k1.fremde`, first objective „Ein Rock, der nicht
   leuchtet: hinunter zur Bleiche am Bach“ (72 m), then the paper, the letter, the Musterung.
5. From `k1_0b` on, content is unchanged in slice 1.

Kept / moved / cut:

| Item | Fate |
| --- | --- |
| `player.q.wo`, `laub.t.seite` | kept in `t18` |
| `laub.t.1789` (voiced, 8.8 s) | kept, last sentence „Für heute genügt ein Blick.“ removed → **the one line that needs a new recording** |
| `t18` fade to black, `tour.ende` | fade cut; the flag stays as the "lines done" latch |
| `k1_0` dawn look, second touch, `quelle.call` / `quelle.guide`, objective „An der Quelle: E – das Wasser berühren“ | cut |
| `marlene.k1.morgen.quelle`, `laub.k1.morgen.quelle` (neither is voiced) | cut from story and pack (`kapitel1.mjs`); they also contradict the one-afternoon rule (tour decision „Time“, WP-12) |
| `q.k1.ankunft` | objective `quelle` removed, `wechsel` no longer `after` it; `summary_de` and Laub's offer line reworded (unvoiced): no „über Nacht“, no „Erst die Quelle“ |
| K1 chapter set-up (spawns, staff, flags) | stays in `k1_0` |
| Every other voiced line (`laub.k1.*` 25, `laub.t.*` 4, `player.*`) | untouched |

Chapter names for the player (ids, file names, quest / clue / voice ids stay `tour`, `k1…k4`):

| id | Card title | `sub_de` |
| --- | --- | --- |
| `tour` | Die Führung | Kapitel 1 · heute, ein Novembernachmittag |
| `k1` | Der Hof | Kapitel 2 · Sommer 1789 |
| `k2` | Die Flucht | Kapitel 3 · Nacht vom 9. auf den 10. Februar 1793 |
| `k3` | Die Nacht | Kapitel 4 · Sonntag, 28. Juli 1793 |
| `k4` | Der Steinbruch | Kapitel 5 · 1796 → 1840 → heute |
| `enden` | Was das Feuer nicht fraß | heute · Morgengrauen (unchanged) |

Tutorials (nothing twice, nothing lost):

| Tutorial | Before | After |
| --- | --- | --- |
| Walk, look, talk (E), run, follow / „Zur Gruppe“ (Q hold), skip a cinematic, sneak, photo (N) | tour `t1`–`t10` | same |
| „Wasser berühren“ | `t17` and again `k1_0` | `t17` only |
| Being watched (court), disguise | `k1_0b` | same, now the first thing in chapter 2 |
| First fight, dodge hint | optional at Liese (`k1_0b`), mandatory in the Registratur (`k1_2`); dodge hint from combat | same |
| Q hold home, lantern oil | toast 75 s after admission (`lauf-zurueck`) | same in slice 1; reworded in slice 3 |
| Q at an anchor (present → past) | „…heute“ objectives after a return | same |
| Hide from the pack (C / X / L) | Jost `k1_5`, night `k1_11` | same |

What depended on the present between the jump and the stay: only the dawn look, Marlene's radio
line and the second touch, all cut. The guide and group are already gone to the plateau (`t15`),
which `player.q.wo` plays on. Phone / photo mode works in every era („Kein Netz“ in the past).
The home ring (heal, respec) exists only today and is reached as before by holding Q. The Q
mechanic itself is unchanged: Q at an anchor crosses, Q held in the past goes home.

### 4. Save compatibility

No `STATE_VERSION` bump; migrations detect the old shape (`src/core/state.ts` `deserializeState`).

| Old save | Today | After |
| --- | --- | --- |
| `tour/t1…t16` | plays on | unchanged |
| `tour/t17` (before the touch) | touch → `t18` | unchanged; lands in the new `t18` |
| `tour/t18` (saved with `era: today`, shift not saved) | flag completes it, K1 resets the era anyway | `t18` gets `shift → 1789` with `onResume: true` and waits for the era, so Continue finishes the jump, then hands over |
| `k1/k1_0` at the spring today (dawn, `quelle.call` set, `q.k1.ankunft` open) | waits for the second touch | new `migrateFirstJump`: era → 1789, player at the spring, `quelle.call` / `quelle.guide` / `shift.*` cleared, present look back to `day`; the beat's arrival lines are `onResume`. Safety net in content: `k1_0` gets the same „heute“ reaction as `k1_0b` (anchor at the spring, „Zurück in den Sommer 1789: Q an der Quelle“), so even an unmigrated or Q-returned player never needs a touch |
| `k1/k1_0b`, `k1_0c`, later, also standing in the present | „…heute“ reactions | unchanged; a saved `quelle` count on `q.k1.ankunft` is ignored (objective gone), `wechsel` / `wache` / `fluegel` counts keep |
| legacy `prolog` (`src/core/legacy-prologue.ts`) | → `k1/k1_0`, `era: today` | → `k1/k1_0`, `era: 1789` (same target id, so `tests/title.test.ts` and `tests/tour-handover.test.ts` shapes hold) |
| `k2…k4`, `enden` | | unchanged |

Chapter replay (Pause → Kapitel → „Der Hof“) and `kq.story.goto('k1')` use the present-day
checkpoint and the Q anchor. The `?kapitel=2` shortcut starts in 1789.

### 5. Blast radius

Content: `content/story/00-tour.story.json` (`t18`, `sub_de`), `content/story/01-kapitel-1.story.json`
(`checkpoint`, new `wake`, `k1_0`, `k1_1` enter, `sub_de`), `02`–`04` (`sub_de`),
`scripts/content-build/kapitel1.mjs` → `content/packs/kapitel-1.pack.json`,
`content/quests/01-kapitel-1.quests.json`.

Code: `src/core/legacy-prologue.ts`, `src/systems/story/migrate.ts` + `src/core/state.ts` (new
migration), `src/boot.ts` (`?kapitel`), `src/i18n/de.content.ts` (`ui.keys.measure` „ab Kapitel …“).
No engine change in slices 1–2. `src/systems/quelle/tour.ts` (`t18` stays in `QUELLE_BEATS`) and
`src/systems/court-k1` need no change.

Unit tests: `tests/story.test.ts` (K1 opening block, about lines 660–800), `tests/tour-slice.test.ts`,
`tests/tour-handover.test.ts`, `tests/title.test.ts`, `tests/voice-pipeline.test.ts` (`tour:t18` line
list), `tests/content-progression.test.ts`, `tests/k1-disguise.test.ts`, `tests/quests-tracker.test.ts`,
`tests/save-fuzz.test.ts`, `tests/barks.test.ts`; new cases for the migration and the `t18` resume.

e2e: `e2e/helpers/tour.ts` (`throughTour`, `expectHandover`), `e2e/helpers/k1.ts` (`boot`,
`touchSpring`, `openAtSpring`, `playK1`), `e2e/helpers/prolog.ts` (`touchSpring`), then
`chapter-prolog`, `chapter-k1-quelle` (rewrite: arrival, wake, Q back), `chapter-k1`, `quelle`
(the touch scene moves to `t17`), `smoke`, `story`, `tour-slice`, `campaign`, `integration`,
`quests` (`?kapitel` numbers); check `pacing`, `pol-flow`, `touch`, `pikeur-credit`, `chapter-k2`,
`chapter-k1-disguise`, `mobile/tour.pw.ts` (they import the helpers).

Docs: `docs/PRD.md` (changelog row, §1 pitch, §3.1, §4.2 „The first shift“ and chapter structure,
decision log D-012), `docs/design/tour/README.md` (new decision, note on 10 / 11),
`docs/design/tour/slice-v0.md`, `sources.md`, `storyboard-beats.md`, `content/bible/00-overview.md`,
`01-prolog.md`, `02-kapitel-1.md` §1.1, `content/story/README.md`, `docs/ACTION-RPG.md` (§11.0,
unlock table, §14 log row), `docs/ARCHITECTURE.md` (migration note), `CONTRIBUTING.md`,
`docs/RELEASE.md`, `docs/NEXT-SESSION.md`, `AGENTS.md` (id ↔ chapter number mapping).

Testing aids: `?kapitel=N` follows the number on the card: `2` „Der Hof“ (`k1`, new, with the tour
hand-over grants) … `5` „Der Steinbruch“ (`k4`). `kq.story.goto('k1')` now starts in 1789.
`CAMPAIGN_FROM` / `CAMPAIGN_TO` keep the internal ids. TASK-086 quotes the old numbers.

## Plan
_Status: approved 2026-11-28_ (by the coordinator; the owner's answers are pending and may still correct it)

**Decisions (coordinator, 2026-11-28):**
1. Scope of „stay“: option (b). The first jump is one-way and the day part of „Der Hof“ has no oil
   eviction, so the first return is the story's own. (c) and (d) are follow-up notes below, not built.
2. Arrival at the spring in 1789, the coat at the Bleiche as first objective. The spring may move
   (TASK-087): positions come from the shared constant (`HOME`, `QUELLE`); a unit test ties the story
   files to it.
3. Five numbered chapters, ids unchanged.
4. Voice: `laub.t.1789` was cut from its own raw take, so no new recording and no fourth PR (see
   Progress).

**Changes to the plan made while building slice 1:**
- K1's `checkpoint` stays in the present. A new key `continues` on the story file skips the
  checkpoint when the story runs into the chapter, so the player keeps era and place (they may have
  walked on during Laub's lines; the checkpoint used to pull back anyone more than 30 m away). A
  replay from Pause → Kapitel and debug jumps start at the spring in the present as before, where
  `k1_0.heute` makes the spring the Q anchor. This keeps every `goto('k1', beat)` in specs and tools
  working as it did.
- The shift moved from `t17`'s exit to `t18`'s entry with `onResume`, so the `t18` autosave (written
  before the shift runs) finishes the jump on Continue.
- `k1_0` holds through the chapter card: all people of the chapter and the prelude stand at once,
  Laub's two arrival lines come from its 1789 reaction once the card has faded, and only then
  `k1_0b` offers the coat quest and the arrival quest. The first real-GPU strip showed the coat
  quest's banner on top of the chapter card and its offer line before „Sommer 1789. Kies, Hunde …“.
  The coat quest is still offered on the first tick of `k1_0b`: the static progression check (and a
  fast player) must never take the coat before it counts.

**Playtest findings of 2026-11-28 on the arrival path, and where they go:**
| Finding | Where |
| --- | --- |
| F2 the tease and the return; F12 the touch step shown twice | slice 1 |
| F5 the servant stands inside the player | slice 1: coordinates for him, and a room-bound NPC placed before the interiors can answer no longer takes the player's storey |
| F7 overlay pile-up at the hand-over | the card hold is TASK-085's (src/ui); slice 1 removes the era mismatch and the dawn lines; re-check on the real GPU after rebasing onto its PR |
| F9 Marlene has nothing to say | slice 1: two lines about the staff |
| „25 s without input“ | slice 1: the player moves as soon as the shift is done; the hand-over no longer pulls them back |
| F8 the coat: marker, prompt, the sneak | slice 3 |
| F13 / F14 the trough prompt, the Bussole picks itself up | TASK-081 (tour `t16`), not here |

**Approach:** Slice 1 made the jump one-way with content edits and a save migration. Slices 2 and 3
share a branch based on `integrate/all` and implement the owner's present-only tripod decision.
The edited voice line shipped with slice 1.

**Files to touch:** see „Blast radius“.

**Steps verified on main and the round-13 branch:**

1. [x] `t18` shifts on resume and completes in 1789 after Laub’s shortened line. The one-touch
   and no-black-fade assertions are in `tour-handover.test.ts`.
2. [x] `k1_0` continues the arrival, and its present-day reaction sets the Q anchor. The replay
   checkpoint and wake are at today’s Quelle. `story.test.ts` checks the shared coordinates and
   the fallback route.
3. [x] `kapitel1.mjs` generates the arrival quest without the retired touch. The unit test loads
   the generated quest and checks its remaining objectives.
4. [x] `migrateFirstJump` and `migrateLegacyPrologue` put the retired openings into 1789.
   `tour-handover.test.ts` exercises each save-table row, including later quest progress.
5. [x] The unit suites exercise the tour, title Continue, quest progression, voice, anchor and
   survey contracts. The marker-driven story-runtime test also verifies every beat on Continue.
6. [x] `e2e/helpers/tour.ts` and `e2e/helpers/k1.ts` exercise the revised handover. The full
   browser and campaign runs on main linked above cover the tour, spring and later chapters.
7. [x] The linked design and behaviour docs describe the shipped flow.
8. [x] `story.test.ts` checks the display names and numbers, including TASK-192’s Chapter 4 name.
9. [x] `story/devstart.ts` maps the visible chapter numbers, covered by `e2e/quests.spec.ts`.
10. [x] `oel-tag` stops daytime oil and `oel-b` starts the night meter. `story.test.ts` and
    the Chapter 2 browser leg cover the split.

**Test plan:** gates per PR. Manual: `/?nosave&fresh` new game through the tour; with
`kq.story.goto('tour','t17')` for the jump; old saves built in unit tests from the shapes above.
Screenshots before / after (real GPU): the moment after the touch, the card „Der Hof“, the first
objective, Pause → Kapitel.

**Risks:**
- e2e blast radius: about 12 specs and three helpers open K1 through the touch; the campaign shard
  takes hours in CI. Mitigation: change the helpers first, keep beat ids.
- A burst at arrival (level-3 card, two skill cards, „Abgeschlossen“ toast, chapter card) now plays
  over the 1789 view instead of black. Check on a real GPU; if crowded, delay the chapter card.
- The static validator and `content-progression` start K1 from the checkpoint era; an event
  objective removed from `q.k1.ankunft` may trip its one-shot rules.
- The wow moment murmurs until PR 4.
- Slice 3 changes K1 balance (no 6-minute eviction); it is one reaction and easy to revert.
- The seams between later chapters still return to the Quelle and still imply several days
  (Marlene's „Erzähl’s mir morgen“, „Brötchen auf der Stufe“). Not changed here.

**Open questions:** owner decisions, each with the default taken without an answer.

1. **How far does „stay there“ reach?** (a) only the first jump is one-way; (b) also no oil
   eviction during the day part of „Der Hof“, so the first return is the story's own „Gehen wir
   erst nach Hause“ after the Zwinger (PR 3); (c) no present at all in „Der Hof“: needs wake-in-
   the-past in the engine, a rewrite of about 20 beats and re-recording `laub.k1.nacht` and
   others, a follow-up task; (d) the whole game: a new design (PRD pillar 5, tour decision 11),
   not sliceable here. Recommendation and default: **(b)**.
2. **Arrival spot.** The spring in 1789 (Brunnenstube, 310 m from the gate), first objective the
   coat at the Bleiche, versus a new arrival nearer the palace. Recommendation and default: the
   spring, no teleport.
3. **Chapter numbers.** Five numbered chapters (table above), „Prolog“ gone, internal ids
   unchanged. Default: as in the table.
4. **Voice.** Re-record `laub.t.1789` with MOSS (synthetic Laub voice, one line). Default: yes,
   the text ships in PR 1, the clip in PR 4 when the machine is free.

## Follow-ups (not built)

- **(c) „Der Hof“ without the present.** Needs: a wake in the past (`validate.ts` requires
  `wake.era: today`, `updateCaught` always shifts home), no Q-hold home or a home in 1789
  (heal, respec, hunt reset live in the present ring), the walk or a cut to the Karlslust in 1789
  instead of `k1_6` „Zurück“ (Geisterblick is present-only), about 20 beats with „…heute“ reactions,
  and new recordings for at least `laub.k1.nacht` („Gehen wir erst nach Hause“). Its own task.
- **(d) the whole game without the present.** Every chapter opens at the Quelle today, changes
  era there (1789 → 1793 → 1796) and wakes the player there; PRD pillar 5 and tour decision 11
  describe that loop. A new design document first.
- The seams between the later chapters still imply several days (Marlene's „Erzähl’s mir morgen“,
  „Brötchen auf der Stufe“), against the one-afternoon rule.
- The level card („Stufe III“ with three unlocks) still comes up over Laub's lines about 15 s
  after the hand-over, once the soft hold of 8 s has run out (real-GPU strip, frame 31). Holding it
  until the speech is done is TASK-085's change in `src/ui`.

## Progress

- 2026-11-28: analysis and plan written (planning run, no code changes).
- 2026-11-28: go from the coordinator with the decisions above. Slice 1 built on
  `feat/task-089-one-way-jump`.
- 2026-11-28, review of #138: rebased onto main + #137 + #140 + #139 (the spring moved to the
  south-west flank: wake yaw 204, anchor 1058.5/−831). The new story literals (the `k1_0` wake and
  its „heute“ anchor) follow, and `tests/story.test.ts` „keeps every spring position …“ ties them
  to `HOME` / `QUELLE` next to #139's `tests/quelle-place.test.ts`. #137's tracker case for the
  arrival lost its subject (the touch step is gone) and now checks that. `migrateFirstJump` only
  moves a save of the old beat (`quelle.call` set or the objective `k1.quelle`): a save of
  today's `k1_0` waiting in the present for Q (chapter chosen from Pause → Kapitel) loads as
  written, because there the player decides when to cross.
- Slice 2 (`feat/task-089-chapter-numbers`): the five chapter cards, `ui.keys.measure`, a unit test for
  the labels, and the id table in `content/story/README.md` and AGENTS.md. `?kapitel=2…5` maps displayed
  numbers to internal ids via `src/systems/story/devstart.ts`, including „Der Hof“ with the tour's
  starter supplies.
- Slice 3 (`feat/task-089-first-stay`): no oil meter in the day part (`oel-tag` stops an old save's
  meter, `lauf-zurueck` moved to the night), and the coat: marker on the coat, „Rock nehmen“
  (`prompt_de` on clues), Liese sees an upright walk between her lines (`k1.rock.frei`).
- 2026-11-28, second real-GPU look (moved spring) and the coordinator's two points, on the slice 3
  branch: (1) the arrival faced the fountain and the wooded flank; the spring's scene now puts
  the player six metres from the water and turns them to the palace at the shift's midpoint
  (`arrivalSpot`; turned in place the camera craned over the flank and looked down). (2) A still showed a quest banner
  across the chapter card. That frame came from my capture script, which called `story.flush()`
  under the card; no way into the chapter did that. One real gap was next to it: on a replay with
  Laub's lines already said, a quick Q could hand on while the card still showed. `k1_0` now also
  waits for `k1.karte` (set by a card-gated entry action), and the capture script steps instead of
  flushing. Also from that look: the arrival quest is offered before the coat quest so the coat
  leads the tracker, and the coat objective is set with Laub's second line.
- Voice: the raw take of `laub.t.1789` (sha256 as in the manifest) is silent below −50 dB from 7.51 s to
  8.01 s between „Atmen Sie.“ and the last sentence. Cut at 7.70 s with an 80 ms fade-out and run through `processClip`
  (`scripts/voice/audio.ts`, same pause cap) like every clip: 7147 ms, −17.9 LUFS, −1.5 dBTP; the
  uncut take through the same chain gives the committed 8760 ms. Manifest entry: new files, text and
  speech hash of the shortened line, `chars` 94, `durationMs`, an `edit` note; voice id, model,
  licence and attribution unchanged. `pnpm voice:plan` lists the line as up to date. Checked by
  level analysis, not by ear.
- PR #149 review on `feat/task-089-stay-numbers-tripods`: the night lantern tip records its display
  and names the active return control. Older daytime saves lose their obsolete oil meter before
  Hunt can drain the lantern. A present-day `tour/t18` save resumes the palace-facing arrival
  at the midpoint. The first map tutorial waits for a visible banner in the present, including
  after a shift or load. `?kapitel=2` equips Marlene’s Messstab and grants the Bussole page through
  progression. The tour design and the Chapter 5 Küchenhof lines reflect the playable tour.
  Browser checks in `chapter-prolog`, `photo` and `quests` await CI.
  All four local gates passed on Node 24. Unit tests reported 2,752 passed, 17 todo and 0 failed
  across 247 files. Content validation reported 0 errors and 28 warnings.
  PR: https://github.com/schloss-karlsberg/karlsberg-quest/pull/149
- 2026-11-28: integrated slices 2 and 3 on `feat/task-089-stay-numbers-tripods` using
  `9e85e709`, `013361a7` and `b9250b7b`. Rebuilt the generated quest and pack outputs.
- Owner decision of 2026-11-28: stream and discover Laub's eleven tripods only in the present.
  The map keeps known destinations. No historical story or quest objective requires a tripod.
  The 1796 Westblick bottle uses the point's coordinates as a reference and has its own placement
  and interaction. `tests/travel-era.test.ts` checks past eras and the return to today.
- Verification on Node 24: all four local gates passed. Unit tests reported 2,744 passed, 17 todo
  and 0 failed across 247 files. Validation reported 0 errors and 28 warnings. Playwright coverage
  for the chapter cards, spring arrival, daytime lantern, chapter jumps and survey points awaits CI.

- 2026-12-01: round 13 verified the acceptance criteria on `119b922f` and added load cases
  for each tour beat and the later chapters, plus a legacy arrival quest that advances to the
  Registratur using its retained counts. The later-chapter dialogue variants in the historical
  proposals above remain outside the one-shift handover.
