# Story files (`*.story.json`)

One file per chapter, played in `order`. The story system (`src/systems/story/`) runs them as a
state machine of **beats**; `pnpm validate` and `tests/story.test.ts` check every file
(schema: `src/systems/story/types.ts`, validator: `src/systems/story/validate.ts`).
The [story bible](../bible/00-overview.md) holds the writing and design notes, including the
[guided tour](../bible/01-prolog.md) and [party endings](../bible/06-enden.md). The story files
define the shipped beats. Edit chapter beat JSON directly. The builders in `scripts/content-build/`
write the generated packs and K1/K2 quest files. `node scripts/content-build/build.mjs` also
updates the generated objective in `05-enden.story.json`. Pass `--story` to sync its fallback
epilogue, whose surrounding beats are hand-authored. Run `node scripts/content-build/routes.mjs`
separately for routes with a spec in `scripts/content-build/routes/`. Placeholders carry
`"placeholder": true`.

```jsonc
{
  "chapter": "tour", "order": -1, "title_de": "Die Führung", "sub_de": "Kapitel 1 · …",
  "start": "t1", "next": "k1",                // next chapter starts when the last beat completes
  "checkpoint": { "x": 529, "z": -777, "yaw": 215, "era": "today" }, // chapter start / after being caught
  "on": [ /* chapter-wide reactions */ ],
  "beats": [
    {
      "id": "t1", "title_de": "Treffpunkt",
      "enter": [ /* actions when the beat starts */ ],
      "complete": { "any": [{ "enter": { "x": 524, "z": -770, "r": 7 } }, { "timer": 25 }] },
      "exit": [ /* actions when it completes */ ],
      "checkpoint": "t1",                     // beat to resume at after being caught
      "on": [{ "id": "am-treffpunkt", "when": { … }, "do": [ … ], "repeat": false }]
    }
  ]
}
```

A beat with `timerWhile` can set `resumeTimer: true` to keep its counted seconds on Continue.
Older saves without gated clock progress and checkpoint retries start that timer at zero.

A beat can mark itself a climax with `"climax": true` (a reveal, a boss arrival, a chase, a timed
choice, the finale, the endings). While it runs, the level receipts, the quest payout card and a
standalone skill card wait and come up whole once the story is in a beat without the mark; a card
already on screen stays. Pages the player opens, quest banners and toasts are not held. A quest
that is ready when its turn-in person is addressed is handed over in that person's own lines, with
no turn-in card and no „Übergeben“ button. Mark short beats that are the moment itself, and leave
an unmarked beat after them for the held cards. Do not mark a beat with open ground and side quests
in it: `k3_2` (the Strohmann) stays unmarked, or a Kabinett payout would wait through `k3_3`–`k3_5`. Marked today: `k1_13`–`k1_14c`, `k2_8`, `k2_10`,
`k2_11`, `k3_3`–`k3_5`, `k3_8`, `k4_6`, `k4_9`–`k4_13b`, `e1`–`e3`.

## Chapter ids and the numbers on the cards

The player sees five numbered chapters. The ids in files, saves, quests, clues and voice clips are
one behind, because the tour used to be a prologue. Renaming them would touch every save.

| id | file | card (`title_de` / `sub_de`) |
| --- | --- | --- |
| `tour` | `00-tour.story.json` | Die Führung / Kapitel 1 · heute, ein Novembernachmittag |
| `k1` | `01-kapitel-1.story.json` | Der Hof / Kapitel 2 · Sommer 1789 |
| `k2` | `02-kapitel-2.story.json` | Die Flucht / Kapitel 3 · Nacht vom 9. auf den 10. Februar 1793 |
| `k3` | `03-kapitel-3.story.json` | Der Nachmittag / Kapitel 4 · Sonntag, 28. Juli 1793 |
| `k4` | `04-kapitel-4.story.json` | Der Steinbruch / Kapitel 5 · 1796 → 1840 → heute |
| `enden` | `05-enden.story.json` | Was das Feuer nicht fraß / heute · Morgengrauen |

In docs and code comments "K1" … "K4" usually mean the ids. The testing aid `?kapitel=2…5`
uses the displayed chapter numbers.

The new-game tour finishes in 1789 after a single touch at the trough. `k1` continues in the same
era and place and leads to the coat at the Bleiche. Choosing `k1` from the chapter menu starts
at the spring in the present, with Q available there. Continue resumes an unfinished
`tour/t18` crossing and moves saves waiting for the retired second touch to 1789.

A beat reaction's `enter` condition can name `orTalk: "<npc>"` inside the circle. An accepted
conversation with that speaker then checks the reaction before choosing a reply. The condition's
era and any quest prerequisites still apply, and the conversation closes when the handover plays.

## Static progression checks

Run `pnpm validate` after editing beats, quests or packs. Each progression finding gives the
file and the chapter/beat, reaction, or quest/objective id.

- A chapter starts at `start`. The check follows `next`, fallthrough and forward checkpoints.
  A reaction marked `legacyRecovery: true` can read prerequisites earned later in old saves.
  Its condition still runs normally in the game and is exempt from the fresh-path reachability audit.
  A delayed exit cue arrives in the following beat. An immediate exit cue belongs to the
  outgoing beat. A timer that completes the beat also cuts off reactions that would fire later.
- An `npc:arrived` wait must match a reachable walk's NPC, route and destination. Pickup waits
  count matching events, including quantity and bounds, and spend the placements they use.
  A repeatable event reaction needs a new matching emission after its latch resets.
- Flags must have a reachable writer with the required value. Writers include story actions,
  runtime interactions such as court admission and shift anchors, choice options, quest payouts,
  item deeds and clue rewards. Chronik confirmation gates require legacy-save or debug progress.
- Inline choices check each option's `when` before applying its effects. A positive timeout can
  select the fallback while the choice stays open. Reusing a choice id overwrites its saved answer.
  The diagnostic identifies an authored choice path that leaves a later prerequisite unset.
  Optional reactions from earlier beats and unreachable alternatives can produce warnings.
- Use a `say.until` condition for instructions tied to an objective count, a choice, an
  era, or a phase flag written by a boss reaction. The runtime checks the condition at
  delivery and while the line waits, including under an echo or payout.
- Every occurrence of a `say` id must resolve to the same text, including pack references,
  era overrides and ordered variants. Conflicts identify both definitions. Keep the recorded
  text intact when correcting a trigger.
- A beat-scoped line must be reachable before an automatic handoff. The check allows listening
  time before a player-controlled gate. Reactions may be skipped by leaving their context, and
  lines can opt out with `until`, `requiresItem` and once-only IDs. Delayed exit lines are checked
  against the beat that receives them.
- World movement, combat and the timing of independent reactions are approximated. The search
  warns when it reaches its limit of 64 paths in one chapter. Debug chapters also warn about
  beats intended for direct entry with `goto`.

The small authoring fixtures and the campaign regression run in
`pnpm exec vitest run tests/content-progression.test.ts`.

## Chapter file

| Key | Meaning |
| --- | --- |
| `chapter`, `order`, `title_de`, `sub_de?` | id, play order, title card (5.5 s; the opening beat's `enter` timeline starts counting once it has faded, so its sounds, lines, objectives and quest offers keep their relative timing and need no extra `delay`, and its `timer` / `chapterTimer` conditions count from that moment too; only silent setup at time 0 — look, flag, npc, item, anchor, threat, shift, skill, teleport … — runs under the card; lines from other sources wait for it too) |
| `start`, `next?`, `unlocks?` | first beat; chapter that follows; chapters unlocked at the map table |
| `era?`, `checkpoint? {x,z,yaw?,era?}` | chapter era; start position (also where being caught returns to) |
| `ownsCompletion?` | `true`: the chapter's last beats show its completion themselves (the tour's labelled level card), so the automatic „Abgeschlossen: …“ toast at the hand-over is left out |
| `continues?` | `true`: when the story runs into the chapter from the one before, the checkpoint is not applied and the player keeps their era and place. A replay or a jump still starts at the checkpoint. „Der Hof“ goes on in 1789 where the tour's touch of the spring left the player |
| `placeholder?` | skeleton chapter (title card says so) |
| `test?` | test chapter (`99-test.story.json`): validated, but loaded only with `?storytest` |
| `dev?` | dev chapter: loaded only with the URL switch of that name, and a new game then starts in it |
| `leave?` | actions run once when the story leaves the chapter for another, whichever way (last beat, chapter list, debug jump): the tour sends its group home and lifts its rules (no combat, Laub silent) |
| `on?` | chapter-wide reactions `{id, when, do, repeat?, cooldown?, sameEra?}` (`cooldown`: with `repeat`, not again within that many seconds; `sameEra`: see below) |
| `beats` | `{id, title_de?, enter?, complete, exit?, next?, checkpoint?, wake?, on?, placeholder?, climax?}` |

Starting or replaying a chapter resets reaction cooldowns and rising-edge state.

**One journey.** The tour's `t17` ends on `quelle:touch`; `t18` shifts to 1789 (`onResume`, so a
Continue from its autosave finishes the jump), plays the arrival shot and Laub's arrival lines.
`t19` is the guided first fight (it ends with the mist undone, or after 90 s), `t20` shows the
tour's completion and points to the Bleiche, then hands over once the notice slot is clear.
„Der Hof“ `continues`: `k1_0` sets the chapter up under the card (all its people stand at
once), then Laub says where you are and what is needed while you can keep walking toward the
Bleiche. `k1_0b` follows with the coat quest and allows the pickup; the way in (`q.k1.ankunft`)
is offered in `k1_0c`, with the letter done.
Started from the chapter list, `k1_0` runs in the present and its `k1_0.heute` reaction makes the
spring the Q anchor and `k1.karte` holds the beat until its chapter card clears. The spring's
„Wasser berühren“ is offered in `t17`. During the day in „Der Hof“, the story clears any old oil
meter and the scripted return happens after the Zwinger. The night in the Karlslust uses the
lantern timer. Voluntary returns and wake places still work.

**Wake places.** `wake {x, z, yaw?, era: "today", text?}` on a beat: being caught or an empty
meter while it runs brings you to the present *there* (the resumed beat's `wake` wins, else the
running beat's, else the chapter `checkpoint`), and `text` replaces the default "Du wachst an der Quelle auf". Chapters 1 and 2 wake you at the anchor of the part you were in (Ehrenhof, Tschifflik
terrace, Parkzaun) so Q takes you straight back.

**Objective directions.** The authored position is the destination. The marker, beam, compass and
stall hint lead through walkable corners and interior doors on the way there. Give indoor quest
objectives a catalogue room id or use a clue anchored to its room. Outdoor quest leads can use the
open carriage arches and route around enclosed rooms. Place the destination on the player's side of
a barrier for prompts such as a door-spy echo or a clue read from outside an enclosure. Use landmarks
for directions that the player can follow from different approaches. Objective placeholders
`{lantern}`, `{listen}`, `{crouch}` and `{prone}` display the current control. On touch, the formatter turns the relevant verb and parenthesized control into a single button instruction. A step the player
has already done leaves the line (`dropDoneSteps` in `src/ui/actionLabel.ts`): „Laterne anzünden
({lantern})“ with the lantern lit, „Laterne aus ({lantern})“ with it out, „Hinlegen ({prone})“ lying
down; write those steps in these exact words so the rule finds them. Clues with
`requires.lantern` state whether the lantern must be lit (`true`) or extinguished (`false`).
Chronik reads the same live clue status for the HUD and E. It offers the lantern or relief
control until the requirement is met. A clue behind a story flag or another undiscovered clue
enters the interaction pool once the preceding step is complete. An anchor to today marks an
in-place crossing from the past. At the Brunnen the authored crossing can start automatically
within the anchor or be started with a tap of the era control there. A quest's authored
`hint_de` can use the same placeholders to explain a required lantern state in a stalled hint.

**Listening, fighting and crossing.** Echo duration uses fixed game ticks. For a memory over 20 s
started with the listen hold, releasing the control after 12 s credits the memory and files its
transcript as a note. Its remaining captions continue within earshot. Scripted and danger-bound
memories keep their full playback. The Wachbuch can be examined after the Wache memory is credited. Leaving the staging
area ends the memory, saves the transcript quietly and releases its dialogue and card holds.
Another interactable clue can take E while an echo is playing and file the old transcript. A
prerequisite echo also files when the player leaves its place and reaches the dependent clue.
Clues that share a location keep their authored listening order. A kill objective follows its
boss or nearest living objective enemy when available. In the present, the tracker and Q prompt
use the current return anchor. Oil pauses through dialogue, cinematics, the boss reveal and the
three opening seconds after it. Authored dialogue reserves its pauses from ambient barks.

**Beat scope.** Delayed actions belong to the beat that ran them (`exit` actions to the next beat;
chapter reactions to none). When a new beat begins, the old beat's delayed presentation
(`say/toast/sound/card/prompt/echo/choice`) is dropped and its delayed state changes run at once;
waiting dialogue lines of the old beat get 3 s to start (barks are dropped). Pack dialogue queued
by the event that satisfies the beat's completion keeps its place through retirement and natural
chapter handoffs. An active completing reaction can finish across the handoff. This covers event
latches, clue discovery for `have.clue` and quest turn-in for `quest`. Silent events can complete the
beat without protecting earlier dialogue. Queue limits, timeouts, place checks and presentation
holds still apply. If the game is saved and reloaded in the few seconds while a completing
reaction is still waiting to be shown, that line is not replayed.
Deferred recordings can start on resume while their subtitle is fresh and its directions still apply.
Put other lines the player needs to hear early in a reaction or into the beat's `exit`
(lines already said stay silent, see k4_9). A scripted `grant` can be followed by a `say` of the
clue's triggered line to reserve reading time before the next action (see the photo in k4_14).
| `epilogue?` | fallback epilogue data (the endings pack's `epilog:line` lines win, see below) |

**`sameEra` reactions.** On a chapter or beat reaction, `sameEra: true` drops the reaction's pending
(delayed) actions when a shift starts or the era changes, instead of running them in the other era.
Queued and active lines from those reactions also expire. K2 uses it for Jost's horn lead-in and the pack's arming, so the
parforce pack never spawns in the present.

**Chapter 3 recovery.** The Festsaal restages its objects while the choice is still open in July
1793. Hanne's and Laub's lines explain the choice; then the gauge `k3.wahl` („Hanne wartet“, 90 s,
`prominent`) runs while the player is in the upper Festsaal in that era, and takes `nichts` when it is full.
Leaving the hall stops the gauge, and it starts again on the way back in. A saved
`choice.k3.objekt` restores `festsaal.took` on load. A checkpoint retry or chapter replay keeps the
completed choice and its original charm payout. The choice beat releases Hanne for the gate
turn-in when it exits. The garden, gate and kennel beats reassert the same jaguar spawn in July
1793, even when continued from the present. Leaving Chapter 3 for replay elsewhere removes the
jaguar with `keepProgress: true`.

**Campaign recovery.** The tour's Felsenpfad and Weiher teleports use a saved arrival flag.
Continue completes the transfer if necessary and keeps a pose already reached. The dam beat can
play Landremont's memory again at the Orangerie-Parterre until discovered, even after the departure
echo was interrupted. Holding the interaction control still works if the automatic echo was blocked.
Loading a slot discards the outgoing echo and its pending interaction. After a shift, the Festsaal
choice instructions resume on returning to the room.

In July 1793 the kennel pack appears only before the gate is opened. Continue credits the opening
from the saved gate if the release arrived too late to be counted. While players are in the present,
the story points to the current return anchor. The Westblick rewind returns a saved 1789 view to
1796 at the saved location. The scripted rewind controls era shifts until it returns to 1796.
A defeat at the Baumagazin resumes at that beat. After the crossing at the Brunnen, the drive
marker follows the pack's current `via` point and then the Zwinger. The destination stays marked
after the pack leaves. Laub’s earlier lines stay heard on retry. The pack warns about taking the old shortcut and a soft catch restarts the drive beside the Brunnen. Continue uses the saved position to find the active leg.

## Conditions

Exactly one key per condition object. Event-like conditions are latched while the beat runs.
An `echo:end` condition counts a heard or skipped memory by default. Use a separate condition
with `match: { "aborted": true }` to respond to an interruption, as the Chapter 2 lantern choice
does when the departure scene closes. Clue discovery and quest credit require a heard or skipped memory.

| Condition | True when |
| --- | --- |
| `enter {x,z,r,era?}` / `leave {x,z,r}` | inside / outside the circle |
| `event` (+ `match`, `gte`, `lte`, `times`) | the game event happened (payload match) |
| `flag` (+ `eq`) | a state flag is truthy / equals |
| `timer` | seconds in the beat (in chapter `on`: in the chapter). A beat's optional `timerWhile` counts only while its live condition holds, without event latches. |
| `chapterTimer` | seconds since the chapter started (game time) |
| `era`, `scan` (≥ mode), `map`, `stance`, `lantern` | world / player state |
| `have {clue\|noun\|item}`, `confirmed {case?\|prefix?, n}`, `caseComplete` | inventory and Chronik |
| `room` | the player stands in a walkable palace room: catalogue id `"B06.1.bildergalerie"`, full id `"KB-B06/B06.1.bildergalerie"` or a building `"KB-B06"` (interiors flags `interior.room` / `interior.building`); also latched when a matching `room:enter {roomId, building, id, name}` happened in the beat |
| `talked {npc, chapter?, topic?}` | an NPC was spoken to (flags `talked.<chapter>.<npc>[.<topic>]`; chapter defaults to the running one) |
| `reading` (+ `eq?`) | a reading was chosen: the entry's story flag (`CaseEntry.flag`, e.g. `flag.k1_lohn`) or its entry id; `eq` = noun id or bare key (`n.r_will_nicht` ≡ `will_nicht`, `offen`) |
| `meter {id, gte?, lte?, full?}` | a story meter's value (0 empty … 1 full) |
| `chosen` (+ `option?`) | a choice was answered (flag `choice.<id>` = option key or index) |
| `quest {id, state?, objective?, gte?}` | Action-RPG (docs/ACTION-RPG.md §9.3): the quest is in `state` (default `done`; `active` also holds while `ready`; `offered`, `ready`, `failed`), or its `objective` count ≥ `gte` (default 1). Reads flags `quest.<id>` / `quest.<id>.<objective>` |
| `level` | the player's level (flag `rpg.level`) is at least n (1–12) |
| `photo {within?}` | photo mode is open, or closed less than `within` s ago (game time) — e.g. a beat `timerWhile` that must not run out under the lens (tour t10) |
| `facing {x, z, within?}` | the view heading is within `within` degrees (default 30) of the bearing to x/z, whatever the pitch: the tour's look prompt at the car park (t2) |
| `notices: "clear"` | no card, notice or page is on the shared slot or waiting for it: the tour's last beat (t20) waits on it, with a timer beside it, so its completion card is read before the next title card |
| `fight: "over"` | no enemy has the player (combat's `combat:state`): Laub's remark after the Prunktreppe waits on it beside the kill count, so it is not spoken while something still strikes |
| `speed {gte?, lte?}` | the player's speed in m/s (walk 3.2, sprint 6.2; 0 while flying) — e.g. the guard who calls out runners |
| `all`, `any`, `not` | combinations |
| `manual` | never (only `kq.story.skip()`) |

Entering / leaving a room is also an event: `{ "event": "room:enter", "match": { "roomId": "B01.2.og-festsaal" } }`
(payload `roomId`, `building`, `id`, `name`; `room:leave` without `name`).

## Actions

Each action may carry `delay` (seconds after the previous one; spoken lines take their reading
time) and `onResume` (repeat when a beat is resumed after loading / being caught; default: all
except `say/shift/teleport/card/sound/toast/cue/chronik/ending/echo/grant`).

| Action | Fields | Effect |
| --- | --- | --- |
| `say` | `id?, speaker, text \| line, text_by_era?, ms?, echo?, repeat?, variants?, wait?, phoneDown?` | a spoken line (`id` lines once; a line that will not be spoken costs no reading time in its run). `wait` waits for the line to finish before the next action. `phoneDown` puts the phone away through the line. `text_by_era {era: text}` wins in that era. `variants [text…]` (needs `id` and `speaker`): a running joke, the n-th run speaks the n-th text, then silence (or the last again with `repeat`). Placeholders: `{Name}`/`{name}`, `{jahre:1793}` (years since 1793 in words; "über zweihundert" when the clock is implausible), `{jahr}` |
| `objective` | `text \| null, x?, z?, id?, animal?` | Objective and Bussole target. With `animal`, resolve its saved position when the action runs, using x/z as a fallback. |
| `threat` | `kind, active, intensity?, center?, radius?, seconds?, …` | `threat:configure`; every ThreatConfig field passes through. Pack extras: `mode` patrol \| drive \| finale \| parforce \| follow, `target`, `via`, `from`, `headStart`, `goalRadius`, `heel`, `burst`, `keepPace`, `snow`, `hounds`, `pikeur`, `sight`, `seed` (docs/ARCHITECTURE.md §12) |
| `flag` | `set {flag: value \| null}` | write / delete flags |
| `shift`, `anchor` | `to, reason?, instant?` / `to \| null, x, z, r` | era shift / Q anchor |
| `skill`, `give` | `id, tier, remark?` / `clue \| noun \| item, kind?, toast?` | skills, inventory. `remark: "use"` keeps Laub's line on the unlock for the tool's first use (the relief view in that tier's mode, a map overlay) |
| `grant` | `clue` | discover a clue the Chronik way (`clue:grant`: nouns, codex, flags; no card) |
| `toast`, `card`, `prompt`, `sound` | as before; `toast {award?}`, `prompt {until?}` | presentation. An `award` toast is not held back as a tip after a fight. A prompt with `until` (a live condition) hides when it holds. `cue {id: "codex:unlock", data: {fact}}` adds a codex card quietly, without XP |
| `teleport` | `x, z, yaw?, onceFlag?` | move the player and optionally set the heading. With `onceFlag`, skip the move if that flag is set and record it after moving. Use with `onResume` for arrivals that Continue should finish once. |
| `look` | `time: day \| dawn \| dusk \| night, era?` | time of day (`dawn` = Morgengrauen: chapter 4's end, the endings): the present (home at the Karlsbergquelle) or, with `era`, that past era (e.g. 1789 dusk / night in the Karlslust; `day` restores the era's preset). Persisted, re-applied whenever that era is entered |
| `cue`, `chronik`, `unlock`, `ending`, `autosave` | `cue {id, data?}` | `story:cue`, open the board, map table, endings. `cue menagerie:spawn` with `data {animal, x, z, id?, heading?, count?, era?}` places escaped animals. `menagerie:clear {id?, keepProgress?}` removes them and clears their partial flares by default. |
| `choice` | `id, prompt, note?, options[], seconds?, fallback?, modal?` | see below |
| `npc` | `op: spawn \| despawn, npc, x?, z?, room?, era?, yaw?, chapter?, topics?, mood?, pose?, look?` | place / remove a person (`npc:spawn` / `npc:despawn`; drawn solid, `look: "ghost"` makes it a translucent apparition and is required for `pose: "kneel"`; x/z default to the player (on the player's storey), era to the current one, chapter to the running one; `room` = a palace room id: its centre and its storey, upstairs too; `npc: "*"` removes all) |
| `meter` | `id, active, seconds?, label?, full?, text?, lossless?, still?, prominent?, intensity?, center?, radius?` | see below; `prominent` (story gauges): a chip at the top centre with the seconds left, for a limit the player must not miss |
| `echo` | `id` | play a Chronik echo (`echo:play`). Heard out, it is filed in the Chronik with a receipt; only the first memory of a save opens its transcript as a page (docs/ACTION-RPG.md §8.5) |
| `memorial` | `id, active?, x?, z?, r?, era?, room?` | a memorial place: no barks there (`memorial:set`; `room` = catalogue id, full id or building) |
| `readings` | `fill: "offen", cases?` | every reading without an answer becomes `offen` ("Leer lassen") |
| `quest` | `op: offer \| start \| progress \| complete \| fail \| reset, id, objective?, n?, afterShift?` | Action-RPG: `quest:command` to the quests system (`offer`: the giver shows `!`; `start`: active at once; `progress`: +n on an objective, for `manual` objectives). A deadline with `afterShift: true` waits for the preceding era shift to finish. One-shot on resume unless `onResume` |
| `enemy` | `op: spawn \| despawn, group, kind, x?, z?, era?, count?, radius?, boss?, tier?, leash?, respawn?, time?, room?, escorts?, wave?, aggro?, veiled?, near?` | `enemy:spawn` / `enemy:despawn` to combat (kinds: `src/rpg/enemies.ts`; x/z default to the player, era to the current one; `group: "*"` despawns all). `escorts` / `wave`: the pack's company and second wave (`[]` = none); `aggro`: an ambush, it closes in at once; `veiled`: only the Bannlicht tears its veil; `near`: spawn that many m from the player on the line towards x/z. Idempotent by group |
| `loot` | `id?, item?, x?, z?, era?, count?, room?, group?, clear?` | `id` and `item` place a glowing pickup (`loot:place`). `group` can tag it. With `clear: true`, supply exactly one of `id` or `group` to remove matching pickups (`loot:clear`) |
| `xp`, `item` | `amount, reason?, label?` / `item, count?, quiet?` | XP and items to the progression system (`xp:grant`, `item:grant`; ids: `src/rpg/items.ts` or a quest file's `items`). `label` replaces „Erfahrung gesammelt“ on the level card the grant brings up („Die Führung abgeschlossen“). One-shots |

**Prompts on a touch screen.** `prompt {key, text, touch?}`: `touch` replaces `text` in touch mode
(Touch-Steuerung, read when the prompt shows and again when the mode switches). Write it in touch
words („Wischen: Schauen“, „Bannlicht, dann Hieb“; the button names are in `src/player/touchMap.ts`)
and keep it within 22 characters when an interact prompt also labels the Aktion button. A stick
prompt (`key: "W A S D"`, `Umschalt`) or one a button answers shows only in the phone prompt
lane and may take two short lines (48 characters, „Links ziehen: gehen · Rechts wischen: umsehen“). The dialogue
card's hint says „Enter weiter“, on touch „Tippen: weiter“ (a tap on the card advances).

**A call to talk.** `prompt {npc}` calls the player to talk to that person: within the wider
quest talk range (4.8 m, always with a clear line of sight, even close by) E opens the conversation
without facing the person, and the person's own prompt („Mit Gerold Imhoff sprechen“) is the one on screen. The story
shows no prompt of its own for it, so a prompt never promises an E that does nothing (tour t2).

**Choices.** `modal` (default) is a field-book card that pauses the game; options are picked by
click or keys 1–n. `modal: false` is an inline card while the game runs on; an option with
`when` (any condition without events) is taken as soon as it holds. If every option omits
`when`, the inline answers are buttons and accept keys 1–n. The gate uses these explicit
answers after the departure memory, with a 60-second deadline and darkness as its fallback. The fuse (`seconds`) burns on game time
(real time while a modal pauses the game; `kq.step` drives it headless); when it runs out,
`fallback` (index) is taken. The answer writes the option's `set` flags and
`choice.<id>` = option `key` (or index), emits `story:choice {id, option}` and runs the option's
`then` actions.

```jsonc
{ "do": "choice", "id": "k3.objekt", "prompt": "Was nimmst du mit?", "seconds": 20, "fallback": 0,
  "options": [{ "label": "Den Türgriff", "key": "tuergriff", "set": { "flag.k3_objekt": "tuergriff" } }, …] }
```

**Meters.** Game time only (never wall clock); gentle mode +50 %, Rauhnacht −30 %.
- `oil`: the lantern burns `seconds` (hunt's lantern via `threat:configure {kind:'pack', seconds}`,
  an active pack keeps its configuration; `lantern:request {lit:true, refill}` lights it).
  Empty in the past → the memory lets go: curtain (`text`) and back to the checkpoint (prologue, 90 s).
- `smoke`: starts the fx fire threat (chapter 3); its value mirrors `fire:progress`; fx catches the player.
- `vergessen`: starts the fx Steinfraß (chapter 4); value mirrors `oblivion:progress`.
- any other id: a story gauge (HUD bar with `label`) that fills over `seconds` in its era, waits
  during echoes, conversations and the curtain, fills `still`× faster while the player stands still.
  Full → `full`: `return` (default; curtain with `text`, back to the checkpoint, nothing lost),
  `caught` (`player:caught`), `none` (only `story:meter-full` / the `meter {full:true}` condition).
- `lossless: true` sets `flags['chronik.noLoss']` for the rest of the chapter: being caught loses
  nothing (bible 4.6) and the curtain says "Die Meute hat dich heimgebracht."
- `active: false` stops it (and the fire / Steinfraß it started). A resumed beat keeps the value.

## Dialogue from the content packs

Pack lines (`content/packs/*.pack.json`, generated by `scripts/content-build/`) are spoken when
their trigger matches (`src/content/triggers.ts`): `era`, `flag` (+ `value`), `below`/`above`,
`hasClue`, `chapter`/`beat` (from the payload, else the running story), any payload key.
Lines with `step` play in order as one sequence. Who speaks what:
- **story runner**: every event except `echo:*` (the Chronik plays echoes), `epilog:line`
  (assembled), `npc:talk` (the npc system plays conversations) and bark lines (`*.bark.*`,
  `marlene.gen.*`; the barks system), and except example / placeholder packs (unless `?placeholder`).
  Lines triggered by `player:caught` wait until the curtain lifts.
- **npc** (`src/systems/npc/`): `npc:talk {npc, chapter, topic, step?}` — `greet` opens, every other
  topic except `bye` is a question in pack order, `bye` closes. First talk: `clue:grant
  clue.<chapter>.<npc>`, flags `talked.*`; while the NPC is placed its talk clue has no Chronik marker
  (flag `npc.owns.<clue>`).
- **barks** (`src/systems/barks/`): one random line per group, the same line not within 10 min,
  at most one bark per 45 s, none during echoes, dialogue, conversations, modals, the curtain, the
  first 12 s of a chapter, at memorial places (built-in Rondell 1815/348 r 20, `memorial` action,
  flag `barks.quiet`). It also emits `bark:idle` (60 s without input) and `bark:enter-fire` (a fire
  starts, or `room:enter` into a burning room).

The radio keeps a speaker's lines in emission order within a game tick. Routine remarks wait
for the tick to end and give way when an instruction, plot line or turn-in arrives with them.
If a payout waits for its own hand-in words while earlier radio lines are held, the hand-in
can play. Urgent lines (`now`, such as a fight's dodge lesson) keep their exemption: they
neither wait behind a held line of the same speaker nor lose their interruption.

An interrupt or payout lets a newly visible line have at least 1.5 seconds, or a third of its
reading time if longer. An authored situational line gives a queued payout a short window to claim the screen. A required
line put aside before two thirds restarts from the beginning with its recording.
Once either the text or recording has reached two thirds, it returns as whole, silent text. Optional interrupted lines
drop. An attack wind-up call has only the current frame to start. It can replace routine speech,
and the wind-up caption covers cases where the radio is busy. The same speaker's same words are
shown once per 30 game seconds (three minutes for low-priority remarks), unless marked `repeat`.

The radio trims optional history and ambient remarks first once more than two lines are waiting
or an optional line has waited six game seconds. Optional includes barks, walk remarks, memory
asides, quest history and low hints. Mark authored chatter with `routine` and give situational
lines an `until` condition when their action is done. Awaited lines can outlast the normal queue
timeout. They still respect place and beat restrictions. Pickup and inspection acknowledgements
use the receipt slot.

At the Musterung, two awaited lines at the writing table precede the gate marker. A visitor who
lingers by the table can hear the Knigge aside. The gate instructions follow on the forecourt.
At the end of February, use `wait` on closing lines and a bounded timer as a fallback before
opening July. The July handoff clears the February queue.

**Epilogue.** The endings pack's `epilog:line {block, ending?, flag?, value?}` lines are assembled
(`endings/assemble.ts`, bible 06-enden §6): one sentence per block in pack order; a flagged block
takes the line whose `value` equals the flag (reading flags: `n.r_x` ≡ `x`), else its `offen`
line (`nichts` for the object). Without such lines the story file's `epilogue` data is used.
Continuing from `enden/e2` restores the chosen epilogue from the saved ending and deeds while
`story.party` is pending. Boot checks the modal count after `game:start` handlers run, so the mouse
stays free to click Zum Fest. Zum Fest (the epilogue's button, `ending-credits`) sets
`story.party` to start `e3`. The `ending` save slot holds the pre-choice state for Ende noch
einmal wählen.

The saved `flag.end` completes `e1`. Continue opens the confirmed scene card if the save was
taken before `e1` advanced. In `e2`, a party handoff that matches the confirmed ending advances
to the party. Continue reopens the epilogue when the handoff is missing or mismatched.

Starting `e1` via chapter replay clears the previous ending run and its spoken line IDs while
keeping chapter history and deeds. Older replay saves can still carry the previous ending and its
Keep route. Migration uses the legacy choice latch in `e1` and clears stale credits and route state
so the new ending can complete normally.

In `e3`, `story.party.arrived` checkpoints the trip to the plateau before the party begins. For
older saves, elapsed beat time and the saved position distinguish a pending trip from a player who
already arrived. Continue restores the free-play hint on completed endings with a missing objective.

## Skills and survey tools

**Skills** (`skill {id, tier}`, system `skills`): ids `relief` (1–3), `kartograf` (1 map 1840, 2 map 1935,
3 Messen R), `baumeister` (1 Planblatt B, 2 Konfidenzansicht, 3 Raumfolge), `roentgen` (1 Röntgenblick V),
`spurenleser` (1 horn meaning, 2 pack routes). Each raise shows the unlock card; Laub comments once
`flag {set: {"story.laub": true}}` has been set. Measuring: `{event: 'measure:done', match: {building: 'KB-B06'}}`
or `flag measured.KB-B06` (the measured distance). Chronik clue requirements use `skill: 'kartograf:3'`.

Laub's eleven world tripods and their discovery triggers are present-only. For a goal in the past,
author an objective with its own coordinates and era. Known survey points can still be map
destinations.

## Hunt modes, snow tracks and the menagerie

Example beats (a test file, not loaded by the game, validated in `tests/hunt-ext.test.ts`):
`content/test/hunt-menagerie.test.story.json`. Useful conditions:
`{"event":"hunt:goal","match":{"mode":"drive"}}`, `{"event":"hunt:finale","match":{"outcome":"faded"}}`,
`{"event":"hunt:tracking","match":{"on":false,"why":"water"}}`, `{"event":"player:caught","match":{"soft":true}}`,
`{"event":"menagerie:yield","match":{"id":"dromedare"}}`.

## Test chapter

`99-test.story.json` (`"test": true`) exercises the NPC talk, inline + modal choices, meters,
readings, rooms, memorials and the epilogue (beats t1–t6, `e2e/npc.spec.ts`) and the round-2
tour (beats r1–r4: Festsaal doorway, a ghost upstairs, Kartograf 3 + measuring the gallery, snow
tracks; `e2e/integration.spec.ts`): `?storytest`, then `kq.story.goto('test')` / `goto('test', 'r1')`.
Beats q1–q2 are the Action-RPG example: Hanne offers `q.test.lohnzettel`
(`content/quests/99-test.quests.json`), the beat completes on `{quest: {id}}` (`goto('test', 'q1')`).
The full list of actions, conditions and recipes for wiring chapters: `docs/ARCHITECTURE.md` §12
"How to wire a chapter".

## Debug (browser console)

`kq.story.goto('tour', 't17')`, `.state()`, `.skip()`, `.flush()`, `.choose(i)`, `.choice()`,
`.meters()`, `.meter(id, v)`, `.room(id | null)`, `.caught(by, holdMs)` (the curtain holds
`holdMs` of game time), `.epilogue(id)`; `kq.npc.list/spawn/despawn/talk/ask/advance/finish/drain/close/state`;
`kq.barks.state/advance/reset`.

A scripted giver hand-in can set `turninQuest` on its `say` action. The quest payout waits for that line to finish.
