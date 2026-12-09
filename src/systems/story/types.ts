/**
 * Story schema (content/story/*.story.json). Pure data, validated by `validateStories`
 * (src/systems/story/validate.ts), which `pnpm validate` and the vitest suite run.
 *
 * A story file is one chapter: an ordered list of BEATS. A beat runs its `enter` actions, then
 * waits until its `complete` condition holds, runs `exit`, and moves to `next` (default: the
 * following beat). When the last beat completes, the chapter is complete, `unlocks` chapters are
 * unlocked and `next` chapter starts.
 *
 *   { "chapter": "tour", "order": -1, "title_de": "Die Führung", "start": "t1",
 *     "beats": [ { "id": "t1", "enter": [ { "do": "say", "speaker": "imhoff", "text": "…" } ],
 *                  "complete": { "enter": { "x": 524, "z": -770, "r": 7 } } } ] }
 */
import type { Era } from '../../core/era';
import type { Action as InputAction } from '../../player/input';
import type { NpcWatch, ThreatConfig, ThreatKind } from '../contracts';
import type { AnimalAction as AnimalRequestFields } from '../animals/types';
import type { CinematicPlay } from '../cinematic/types';
import type { WalkRequest } from '../walk/types';
import type { HornSignal, StorySound } from './sfx';

export type FlagValue = boolean | number | string;

/** Where the player is put when a chapter starts or a beat is resumed after being caught. */
export interface Checkpoint {
  x: number;
  z: number;
  /** Degrees, 0 = north, 90 = east (like the debug hooks). */
  yaw?: number;
  era?: Era;
}

// ---------------------------------------------------------------------------------------------
// Conditions
// ---------------------------------------------------------------------------------------------

/** Player inside a circle (local frame), optionally only in an era. */
export interface EnterCond {
  enter: { x: number; z: number; r: number; era?: Era; orTalk?: string; sight?: boolean };
}
/** Leave a circle (e.g. "walk away from the spring"). */
export interface LeaveCond {
  leave: { x: number; z: number; r: number };
}
/**
 * An event fired while the beat is active (latched: once seen it stays true for the beat, also
 * across save/load). `match` = payload fields that must be equal; `gte`/`lte` = numeric bounds
 * (e.g. { "event": "fire:progress", "gte": { "t": 0.5 } }). `times` = how often (default 1).
 */
export interface EventCond {
  event: string;
  match?: Record<string, FlagValue>;
  gte?: Record<string, number>;
  lte?: Record<string, number>;
  times?: number;
}
/** A state flag is set (truthy), or equals `eq`. */
export interface FlagCond {
  flag: string;
  eq?: FlagValue;
}
/** Seconds of simulated time since the beat started. */
export interface TimerCond {
  timer: number;
}
/** Current era. */
export interface EraCond {
  era: Era;
}
/** A clue / noun / item is in the inventory (state based, so it also holds after a reload). */
export interface HaveCond {
  have: { clue?: string; noun?: string; item?: string };
}
/**
 * Confirmed Chronik entries: at least `n` confirmed entries in `case`, or (with `prefix`) across
 * all cases whose entry id starts with the prefix (robust against case id naming).
 */
export interface ConfirmedCond {
  confirmed: { case?: string; prefix?: string; n: number };
}
/** All fact entries of a case confirmed (needs the case in ContentDB) or `chronik:case-complete` seen. */
export interface CaseCompleteCond {
  caseComplete: string;
}
/** Relief scan mode at least `n` (1 hillshade, 2 local relief, 3 VAT). */
export interface ScanCond {
  scan: number;
}
/** 1840 map overlay on. */
export interface MapCond {
  map: true;
}
/** Player stance (e.g. lying flat for the finale). */
export interface StanceCond {
  stance: 'stand' | 'crouch' | 'prone';
}
/** The lantern is lit (player stats). */
export interface LanternCond {
  lantern: boolean;
}
export interface AllCond {
  all: Condition[];
}
export interface AnyCond {
  any: Condition[];
}
export interface NotCond {
  not: Condition;
}
/** Never completes by itself (only via `kq.story.skip()` / a chapter switch). */
export interface ManualCond {
  manual: true;
}
/**
 * The player stands in a walkable palace room (interiors): catalogue id ('B06.1.bildergalerie'),
 * full id ('KB-B06/B06.1.bildergalerie') or building id ('KB-B06'). Reads the flags
 * 'interior.room' / 'interior.building' kept by the interiors system (and `room:enter/leave`).
 * Also true when a matching room was entered while the beat ran (latched).
 */
export interface RoomCond {
  room: string;
}
/** An NPC was talked to (flag `talked.<chapter>.<npc>[.<topic>]`, set by the npc system). */
export interface TalkedCond {
  talked: { npc: string; chapter?: string; topic?: string };
}
/**
 * A reading (LESART) was chosen in the Chronik: `reading` = the entry's story flag
 * (CaseEntry.flag, e.g. "flag.k1_lohn") or the entry id; `eq` = noun id / variant ("will_nicht").
 */
export interface ReadingCond {
  reading: string;
  eq?: string;
}
/** A story meter (oil, smoke, vergessen, custom) is at least `gte` / at most `lte` (0..1) or full. */
export interface MeterCond {
  meter: { id: string; gte?: number; lte?: number; full?: boolean };
}
/** A choice was answered (any option, or the option with `option` key / index). */
export interface ChosenCond {
  chosen: string;
  option?: string | number;
}
/** Seconds since the chapter started (game time). */
export interface ChapterTimerCond {
  chapterTimer: number;
}

export type Condition =
  | EnterCond
  | LeaveCond
  | EventCond
  | FlagCond
  | TimerCond
  | EraCond
  | HaveCond
  | ConfirmedCond
  | CaseCompleteCond
  | ScanCond
  | MapCond
  | StanceCond
  | LanternCond
  | AllCond
  | AnyCond
  | NotCond
  | ManualCond
  | RoomCond
  | TalkedCond
  | ReadingCond
  | MeterCond
  | ChosenCond
  | ChapterTimerCond
  | SpeedCond
  | PhotoCond
  | QuestCond
  | LevelCond
  | FacingCond
  | NoticesCond
  | FightCond;

/**
 * Action-RPG (docs/ACTION-RPG.md §9.3): a quest's state (default 'done'), or an objective's count.
 * Read from the flags the quests system mirrors: `quest.<id>` = state, `quest.<id>.<objective>` = count.
 *   { "quest": { "id": "q.k1.lohn" } }                          → turned in
 *   { "quest": { "id": "q.k1.lohn", "state": "active" } }       → exactly that state ('active' also
 *                                                                  matches 'ready': still running)
 *   { "quest": { "id": "q.k1.lohn", "objective": "zettel", "gte": 1 } }
 */
export interface QuestCond {
  quest: { id: string; state?: 'offered' | 'active' | 'ready' | 'done' | 'failed'; objective?: string; gte?: number };
}
/** The player's level is at least `level` (flag `rpg.level`, mirrored by progression). */
export interface LevelCond {
  level: number;
}

/**
 * The view points at a place: the heading is within `within` degrees (default 30) of the bearing to
 * x/z, whatever the pitch. The tour's first look prompt ends when the visitor turns to the hill
 * (round twenty, R20-2): `{ "facing": { "x": 1216, "z": -1114, "within": 28 } }`.
 */
/**
 * No card, notice or page is on screen or waiting for the shared slot (src/ui/cards.ts `idle`).
 * The tour's last beat waits on it, with a timer beside it, so its completion card is read whole
 * before the next chapter's title card: `{ "notices": "clear" }`.
 */
export interface NoticesCond {
  notices: 'clear';
}
/**
 * No enemy has the player (combat's `combat:state`). A remark about a won fight waits on it beside
 * its kill count, so it is not spoken while an escort is still striking (playtest round 22):
 * `{ "all": [{ "quest": { … "gte": 4 } }, { "fight": "over" }] }`.
 */
export interface FightCond {
  fight: 'over';
}
export interface FacingCond {
  facing: { x: number; z: number; within?: number };
}
/**
 * The player's horizontal speed (m/s, flying excluded) is at least `gte` / at most `lte`.
 * Walking ≈ 3.2, running (Shift) ≈ 6.2: `{ "speed": { "gte": 4.5 } }` = running.
 */
export interface SpeedCond {
  speed: { gte?: number; lte?: number };
}
/**
 * Photo mode is open, or was closed less than `within` seconds ago (game time; default 0). A beat
 * timer that must not run out under the lens: `"timerWhile": { "not": { "photo": { "within": 20 } } }`
 * (round thirteen: the deer stop timed out while the player searched in the viewfinder).
 */
export interface PhotoCond {
  photo: { within?: number };
}

export const CONDITION_KEYS = [
  'enter',
  'leave',
  'event',
  'flag',
  'timer',
  'era',
  'have',
  'confirmed',
  'caseComplete',
  'scan',
  'map',
  'stance',
  'lantern',
  'all',
  'any',
  'not',
  'manual',
  'room',
  'talked',
  'reading',
  'meter',
  'chosen',
  'chapterTimer',
  'speed',
  'quest',
  'level',
  'photo',
  'facing',
  'notices',
  'fight',
] as const;

// ---------------------------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------------------------

interface ActionBase {
  /** Seconds to wait before this action (relative to the previous action of the same list). */
  delay?: number;
  /** Skip when the beat is re-entered after being caught / after loading (default: shift & teleport skip). */
  onResume?: boolean;
}

/** A spoken line. Either inline (`speaker` + `text`) or a ContentDB dialogue line (`line`). */
export interface SayAction extends ActionBase {
  do: 'say';
  /** Stable line id (bible ids, e.g. "laub.p.intro"); lines with an id are spoken only once. */
  id?: string;
  speaker?: string;
  text?: string;
  line?: string;
  /** Play this line only while the item is in the pack. */
  requiresItem?: string;
  /** Routine chatter yields to instructions. */
  routine?: boolean;
  /** Latest first start, in game seconds after emission. */
  startWithin?: number;
  /** Display time override (ms). */
  ms?: number;
  /**
   * Start the rest of this action list once this line has finished or been skipped. Needs `id` or
   * `line`. A line that is waited for keeps its turn in the queue however long the talk ahead of
   * it takes (an ordinary line of a beat is dropped after 20 s); its `until`, a beat change and an
   * era change still end it.
   */
  wait?: boolean;
  /** Speak before ordinary dialogue, pausing and later resuming the interrupted line. */
  interrupt?: boolean;
  /** Put the phone away and keep it down through this line. */
  phoneDown?: boolean;
  /** The giver’s hand-in line, heard before this quest’s payout. */
  turninQuest?: string;
  /** Label: fiction (default true for fictional speakers) / echo of a memory. */
  echo?: boolean;
  /** Repeat even if already said. */
  repeat?: boolean;
  /** Drop the line (waiting or showing) once this holds: the objective it explains is done. */
  until?: Condition;
  /**
   * Era-dependent text: the entry for the current era wins, else `text`. Placeholders in any text:
   * {Name}/{name} (player name), {jahre:1793} (years since 1793 in words; fallback "über
   * zweihundert" when the clock's year is implausible), {jahr} (current year).
   */
  text_by_era?: Partial<Record<Era, string>>;
  /**
   * A running joke: with an `id`, the n-th time this action runs speaks `variants[n]` (counted per
   * id in the story slice); after the last variant it stays silent, or repeats the last with
   * `repeat`. `text` is not needed.
   */
  variants?: string[];
}
export interface ObjectiveAction extends ActionBase {
  do: 'objective';
  /** null / omitted clears the objective. */
  text?: string | null;
  /** Use this animal's saved position when the action runs, with x/z as a fallback. */
  animal?: string;
  x?: number;
  z?: number;
  id?: string;
}
/** Extra ThreatConfig fields (declared by the feature systems, e.g. pack mode/target) pass through. */
export interface ThreatAction extends ActionBase, Omit<ThreatConfig, 'kind' | 'active'> {
  do: 'threat';
  kind: ThreatKind;
  active: boolean;
  intensity?: number;
  center?: { x: number; z: number };
  radius?: number;
  seconds?: number;
}
export interface FlagAction extends ActionBase {
  do: 'flag';
  set: Record<string, FlagValue | null>;
}
export interface ShiftAction extends ActionBase {
  do: 'shift';
  to: Era;
  instant?: boolean;
  reason?: string;
}
/** Bind Q to an anchor: sets the shift.* flags the era-shift feature reads. `null` closes it. */
export interface AnchorAction extends ActionBase {
  do: 'anchor';
  to: Era | null;
  x?: number;
  z?: number;
  r?: number;
}
export interface SkillAction extends ActionBase {
  do: 'skill';
  id: string;
  tier: number;
  /** Toast text (German). */
  toast?: string;
  /**
   * `use`: Laub keeps his remark on this unlock until the tool is first used (the relief view's
   * mode, a map overlay), instead of explaining it under the unlock card (round twenty, R20-3).
   */
  remark?: 'use';
}
export interface GiveAction extends ActionBase {
  do: 'give';
  clue?: string;
  noun?: string;
  item?: string;
  /** Clue kind for the clue:found payload (default from ContentDB or 'document'). */
  kind?: string;
  toast?: string;
}
export interface ToastAction extends ActionBase {
  do: 'toast';
  /** A time-sensitive receipt of a pickup or count. */
  receipt?: boolean;
  /** An award notice (a chapter's own completion line): shown in a fight's wake like other awards. */
  award?: boolean;
  text: string;
  ms?: number;
  /** Replace {key} with the current keyboard binding or touch button. */
  action?: InputAction;
  /** Set when the toast becomes visible. */
  onceFlag?: string;
}
export interface TeleportAction extends ActionBase {
  do: 'teleport';
  x: number;
  z: number;
  yaw?: number;
  /** Storey inside a building: the floor nearest this height (from afar the game would pick the
   * clue room's floor, e.g. the Festsaal above the vestibule). */
  y?: number;
  /** Skip if this save flag is set. Set it after the teleport runs. */
  onceFlag?: string;
}
/** Full-screen title card (chapter openings, cliffhangers). */
export interface CardAction extends ActionBase {
  do: 'card';
  title: string;
  sub?: string;
  note?: string;
  seconds?: number;
}
/** A positional / UI sound, always with a caption for players who cannot rely on sound. */
export interface SoundAction extends ActionBase {
  do: 'sound';
  sound: StorySound;
  x?: number;
  z?: number;
  caption?: string;
  /** Horn signal: anblasen (one long), fährte (two short), verloren (falling), sammeln (three long). */
  signal?: HornSignal;
}
/**
 * Times of day a `look` action can set (`dawn`: Morgengrauen, chapter 4's end and the endings;
 * `tour`: the guided tour's mid-November afternoon, low golden sun, a little dusky).
 */
export type LookTime = 'day' | 'dawn' | 'dusk' | 'night' | 'tour';
/**
 * Time of day for the present-day era. With `era` (a past era) the time
 * of day of that memory instead (e.g. 1789 dusk / night in the Karlslust); `day` restores its preset.
 */
export interface LookAction extends ActionBase {
  do: 'look';
  time: LookTime;
  era?: Era;
}
/** Prompt line at the bottom of the HUD (null clears). */
export interface PromptAction extends ActionBase {
  do: 'prompt';
  key?: string | null;
  /** Resolve the current binding or touch button label for this action. */
  action?: InputAction;
  /** Hide when this live condition holds, including when restoring the prompt. */
  until?: Condition;
  text?: string | null;
  /**
   * The text in touch mode (Touch-Steuerung; read when shown and again when the mode switches):
   * touch words instead of mouse and keys („Wischen: Schauen“). Short: an interact prompt also
   * labels the Aktion button (about 18 characters fit).
   */
  touch?: string;
  /**
   * A call to talk to this person: E opens the conversation from the talk range without facing
   * the person, and the person's own prompt („Mit Gerold Imhoff sprechen“) is the one on screen.
   * The story shows no prompt of its own for it, so a prompt never promises an E that does
   * nothing (round-twelve retest F-A3: „E bei Gerold: zuhören“ stood on screen while the player,
   * 2 m away, looked past Gerold and E had no one to talk to).
   */
  npc?: string;
}
/** Generic cue for other features (`story:cue` event): set pieces, camera moves … */
export interface CueAction extends ActionBase {
  do: 'cue';
  id: string;
  data?: Record<string, FlagValue>;
}
/** Open the Chronik board (emits chronik:open). */
export interface ChronikAction extends ActionBase {
  do: 'chronik';
  caseId?: string;
}
export interface UnlockAction extends ActionBase {
  do: 'unlock';
  chapter: string;
}
/** Open the final choice scene (endings). */
export interface EndingAction extends ActionBase {
  do: 'ending';
}
export interface AutosaveAction extends ActionBase {
  do: 'autosave';
}
/**
 * A choice. `modal` (default): a field-book card that pauses the game, picked with a click or
 * keys 1–n. `modal: false`: an inline card in the HUD while the game runs on. Options with
 * `when` resolve automatically. When every option omits `when`, click or use keys 1–n.
 * After `seconds` (game time) the `fallback` option is taken. The answer is stored as
 * `choice.<id>` = option key (or index) plus the option's `set` flags; `then` actions run.
 */
export interface ChoiceOption {
  label: string;
  set: Record<string, FlagValue>;
  /** Stable key (stored in `choice.<id>`; default: the index). */
  key?: string;
  /** Inline choices: the option is taken as soon as this holds. */
  when?: Condition;
  /** Actions after this option was chosen. */
  then?: Action[];
}
export interface ChoiceAction extends ActionBase {
  do: 'choice';
  id: string;
  prompt: string;
  options: ChoiceOption[];
  seconds?: number;
  fallback?: number;
  modal?: boolean;
  /** Small handwritten note under the prompt. */
  note?: string;
}
/** Place / remove an NPC (npc system). The tour's walk ops are `NpcWalkAction`. */
export interface NpcAction extends ActionBase {
  do: 'npc';
  op: 'spawn' | 'despawn';
  npc: string;
  x?: number;
  z?: number;
  era?: Era;
  yaw?: number;
  /** Chapter of the npc:talk lines (default: the running chapter). */
  chapter?: string;
  topics?: string[];
  mood?: 'warm' | 'eerie' | 'neutral';
  /** 'kneel': down on one knee by something on the ground (npc system; needs `look: 'ghost'`). */
  pose?: 'kneel';
  /** 'ghost': a translucent apparition instead of a solid, living person (the default). */
  look?: 'ghost' | 'solid';
  /**
   * A walkable palace room (catalogue id 'B01.2.og-festsaal' or full id): x/z default to its
   * centre and the ghost stands on that room's storey (upper floors too).
   */
  room?: string;
  /**
   * A court watcher ("Unauffällig", src/systems/court): `{fov, range, sweep?: [yawA, yawB],
   * period?, set?, inspector?, zone?, who?}` (degrees, metres, seconds; see NpcWatch).
   */
  watch?: NpcWatch;
}
/**
 * The tour group (design contract C2, src/systems/walk): `{ "do": "npc", "op": "walk" | "group" |
 * "follow" | "gather" | "hold" | "release" | "warp", … }` and `{ "do": "npc", "op": "despawn",
 * "group": … }` are sent as `npc:walk` with the action's fields minus do / delay / onResume.
 */
export type NpcWalkAction = ActionBase & { do: 'npc' } & WalkRequest;
/** The npc ops that go to the walk system (a `despawn` with `group` and no `npc` too). */
export const WALK_OPS: readonly string[] = ['walk', 'group', 'follow', 'gather', 'hold', 'release', 'warp'];
/** Is this npc action a walk request (contract C2)? */
export function isWalkAction(a: { op?: unknown; group?: unknown; npc?: unknown }): boolean {
  return WALK_OPS.includes(String(a.op)) || (a.op === 'despawn' && typeof a.group === 'string' && a.npc === undefined);
}
/** An in-game cut-scene (contract C1, src/systems/cinematic): sent as `cinematic:play`. */
export type CinematicAction = ActionBase & { do: 'cinematic' } & CinematicPlay;
/** An animal request (contract C5, src/systems/animals): sent as `animal:request`. */
export type AnimalStoryAction = ActionBase & AnimalRequestFields & { do: 'animal' };
/**
 * A full-screen fade to black (`to: 1`) or back (`to: 0`) over `seconds` (default 0.6): the tour's
 * transitions („Kommt, wir kürzen ab.“ → fade → warp → teleport → fade in).
 */
export interface FadeAction extends ActionBase {
  do: 'fade';
  to: 0 | 1;
  seconds?: number;
}

/**
 * Chapter meters. `oil`: the lantern burns `seconds` (hunt's lantern: lit + refilled; empty =
 * the memory lets go → back to the spring). `smoke`: the fire's smoke meter (fx fire threat).
 * `vergessen`: the Steinfraß / oblivion meter (fx). Any other id: a story gauge that fills over
 * `seconds` of game time (paused during echoes and conversations; `still` fills faster while
 * standing still). Full → `full` (default 'return': curtain with `text`, back to the spring).
 * `lossless`: being caught / returned loses nothing (bible 4.6). `active: false` stops it.
 */
export interface MeterAction extends ActionBase {
  do: 'meter';
  id: string;
  active: boolean;
  seconds?: number;
  /** Keep a freshly filled oil meter unlit until the player uses the lantern. */
  light?: boolean | 'keep';
  label?: string;
  full?: 'return' | 'caught' | 'none';
  /** Curtain line when full ('return'). */
  text?: string;
  lossless?: boolean;
  /** Custom gauges: fill this much faster while the player stands still. */
  still?: number;
  /**
   * Custom gauges: show it as a chip in the HUD's top-centre dock (where the court and patrol
   * chips are) with a draining bar and the seconds left, instead of the small bar under the
   * tracker. For a limit the player must not miss: the Festsaal's „Hanne wartet“ (round 22: under
   * the tracker it sat among the vitals, and at 640×360 a marker covered its label).
   */
  prominent?: boolean;
  /** fx threats (smoke, vergessen): forwarded intensity / center / radius. */
  intensity?: number;
  center?: { x: number; z: number };
  radius?: number;
}
/** Play a Chronik echo (emits echo:play; its lines are the pack's echo:start lines). */
export interface EchoAction extends ActionBase {
  do: 'echo';
  id: string;
}
/** A memorial place: no barks, no jokes (circle and/or room). `active: false` lifts it. */
export interface MemorialAction extends ActionBase {
  do: 'memorial';
  id: string;
  active?: boolean;
  x?: number;
  z?: number;
  r?: number;
  era?: Era;
  room?: string;
}
/** Readings: fill every unset reading flag (of `cases`, default all) with 'offen' ("Leer lassen"). */
export interface ReadingsAction extends ActionBase {
  do: 'readings';
  fill: 'offen';
  cases?: string[];
}
/** Grant a clue the Chronik way (nouns, codex, flags) — e.g. a talk outside the npc system. */
export interface GrantAction extends ActionBase {
  do: 'grant';
  clue: string;
  /** Show the Chronik clue card as if the clue had been examined. */
  card?: boolean;
}

// ---- Action-RPG (docs/ACTION-RPG.md §9.3): requests to the quests / combat / progression systems ----

/** Quest control (`quest:command`): offer at its giver, start (accept now), progress a manual objective, complete, fail, reset. */
export interface QuestAction extends ActionBase {
  do: 'quest';
  op: 'offer' | 'start' | 'progress' | 'complete' | 'fail' | 'reset';
  id: string;
  objective?: string;
  n?: number;
  /** Apply the deadline after the preceding era shift has finished. */
  afterShift?: boolean;
}
/**
 * Spawn / remove an enemy group (`enemy:spawn` / `enemy:despawn`). kind = src/rpg/enemies.ts id.
 * x/z default to the player, era to the current one. Idempotent by `group`.
 */
export interface EnemyAction extends ActionBase {
  do: 'enemy';
  op: 'spawn' | 'despawn';
  group: string;
  kind?: string;
  x?: number;
  z?: number;
  era?: Era;
  count?: number;
  radius?: number;
  boss?: boolean;
  tier?: number;
  leash?: number;
  /** Seconds after a full clear until the group returns (ambient packs). */
  respawn?: number;
  time?: 'any' | 'dusk' | 'night';
  room?: string;
  /** Pack overrides (src/rpg/types.ts EnemyGroupState): escorts / second wave ([] = none), an ambush, a Bannlicht veil. */
  escorts?: { kind: string; n: number }[];
  wave?: { kind: string; n: number }[];
  aggro?: boolean;
  veiled?: boolean;
  /**
   * Spawn `near` m from the player, on the line towards x / z (an ambush that comes out of the
   * nearest side of a place, not the far one). Needs x / z.
   */
  near?: number;
}
/**
 * Place a glowing pickup (`loot:place`); `clear: true` removes it (`loot:clear`). `group` tags the
 * pickup (its `quest` field). A clear targets either an `id` or all pickups with a `group`.
 */
export interface LootAction extends ActionBase {
  do: 'loot';
  id?: string;
  group?: string;
  item?: string;
  x?: number;
  z?: number;
  era?: Era;
  count?: number;
  room?: string;
  clear?: boolean;
}
/** Grant XP (`xp:grant`). */
export interface XpAction extends ActionBase {
  do: 'xp';
  amount: number;
  reason?: string;
  /**
   * The kicker of the level card this grant brings up, in place of „Erfahrung gesammelt“: the
   * tour's completion and its levels are one card („Die Führung abgeschlossen“, R20-3).
   */
  label?: string;
}
/** Put an RPG item into the inventory (`item:grant`), e.g. the Messstab in the prologue. */
export interface ItemAction extends ActionBase {
  do: 'item';
  item: string;
  count?: number;
  quiet?: boolean;
}

export type Action =
  | QuestAction
  | EnemyAction
  | LootAction
  | XpAction
  | ItemAction
  | SayAction
  | ObjectiveAction
  | ThreatAction
  | FlagAction
  | ShiftAction
  | AnchorAction
  | SkillAction
  | GiveAction
  | ToastAction
  | TeleportAction
  | CardAction
  | SoundAction
  | LookAction
  | PromptAction
  | CueAction
  | ChronikAction
  | UnlockAction
  | EndingAction
  | AutosaveAction
  | ChoiceAction
  | NpcAction
  | NpcWalkAction
  | CinematicAction
  | AnimalStoryAction
  | FadeAction
  | MeterAction
  | EchoAction
  | MemorialAction
  | ReadingsAction
  | GrantAction;

export const ACTION_KINDS = [
  'say',
  'objective',
  'threat',
  'flag',
  'shift',
  'anchor',
  'skill',
  'give',
  'toast',
  'teleport',
  'card',
  'sound',
  'look',
  'prompt',
  'cue',
  'chronik',
  'unlock',
  'ending',
  'autosave',
  'choice',
  'npc',
  'meter',
  'echo',
  'memorial',
  'readings',
  'grant',
  'quest',
  'enemy',
  'loot',
  'xp',
  'item',
  'cinematic',
  'animal',
  'fade',
] as const;

/** Reaction inside a beat or chapter: when `when` becomes true, run `do` once. */
export interface Reaction {
  /** Its prerequisites are supplied by old saves rather than a fresh campaign route. */
  legacyRecovery?: boolean;
  id: string;
  when: Condition;
  do: Action[];
  /** Fires on every rising edge of `when` (default: once per beat / chapter run). */
  repeat?: boolean;
  /** With `repeat`: not again within this many seconds (game time) of the last firing. */
  cooldown?: number;
  /** Drop this reaction's pending (delayed) actions when a shift starts or the era changes. */
  sameEra?: boolean;
}

export interface Beat {
  id: string;
  title_de?: string;
  /** Placeholder beat (skeleton chapters): shown with a "Platzhalter" label. */
  placeholder?: boolean;
  enter?: Action[];
  /** Accumulate beat timer seconds only while this live condition holds (without event latches). */
  timerWhile?: Condition;
  /** Keep this gated timer on Continue. A checkpoint retry starts a new timer. */
  resumeTimer?: boolean;
  /**
   * A climax (a reveal, the finale, a timed choice): while this beat runs, the level card, the
   * quest payout card and a standalone skill card wait and show whole right after it, and a quest
   * handed in at the start of a conversation is taken in the person's own words (no turn-in card).
   */
  climax?: boolean;
  complete: Condition;
  exit?: Action[];
  /** Next beat id (default: the following beat in the list; none = chapter complete). */
  next?: string;
  /** After being caught, resume at this beat (default: this beat). */
  checkpoint?: string;
  /**
   * Where the player comes to after being caught / a meter returning them while this beat runs
   * (the resumed beat's `wake` wins, else this one's, else the chapter checkpoint). `text` replaces
   * the curtain's "Du wachst an der Quelle auf" line.
   */
  wake?: Checkpoint & { text?: string };
  on?: Reaction[];
}

export interface StoryFile {
  $schema?: string;
  chapter: string;
  order: number;
  title_de: string;
  /** Small handwritten line on the title card, e.g. "heute · ein Novembernachmittag". */
  sub_de?: string;
  era?: Era;
  /** Placeholder/skeleton chapter. */
  placeholder?: boolean;
  /** Test chapter (e2e / examples): not loaded unless the URL has `?storytest`. */
  test?: boolean;
  /**
   * Dev chapter behind a URL switch: loaded only when the URL has this parameter, and then a new
   * game starts in it instead of the first chapter.
   */
  dev?: string;
  /**
   * Run once when the story leaves this chapter for another one, whichever way (its last beat
   * done, the bench's chapter list, a debug jump): the tour sends its group home and lifts its
   * own rules (no combat, Laub silent), so no later chapter starts under them.
   */
  leave?: Action[];
  /**
   * The last beats show the chapter's completion themselves (the tour: its notice, the level card
   * and the skills come before the next chapter's card), so the automatic „Abgeschlossen: …“
   * toast at the hand-over is left out.
   */
  ownsCompletion?: boolean;
  start: string;
  /** Where the chapter starts (teleport + era) when chosen at the map table. */
  checkpoint?: Checkpoint;
  /**
   * The chapter goes on where the one before it ended: when the story runs into it (its
   * predecessor's last beat done) the checkpoint is not applied, so the player keeps their era and
   * place. A replay or a jump still starts at the checkpoint. „Der Hof“ begins in 1789 where the
   * tour's touch of the spring left the player, who may have walked on during Laub's lines; chosen
   * from the chapter list it starts at the spring in the present, with Q as the way back.
   */
  continues?: boolean;
  /**
   * Where a caught player comes to when no beat names a `wake` (default: the checkpoint). Home at
   * the Quelle for a chapter that starts somewhere else.
   */
  wake?: Checkpoint & { text?: string };
  /** Chapter that starts automatically when this one completes. */
  next?: string;
  /** Chapters unlocked when this one completes (next is unlocked implicitly). */
  unlocks?: string[];
  beats: Beat[];
  /** Reactions active during the whole chapter. */
  on?: Reaction[];
  /** Endings data (only in the endings file). */
  epilogue?: EpilogueData;
}

// ---------------------------------------------------------------------------------------------
// Endings / epilogue
// ---------------------------------------------------------------------------------------------

export type EndingId = 'museum' | 'burn' | 'keep';

/** A reading (LESART) sentence slot of the epilogue. */
export interface EpilogueReading {
  id: string;
  /** Chronik entry id holding the reading (any case). */
  entry?: string;
  /** Fallback flag names (e.g. "flag.k1_lohn", "k1_lohn"). */
  flags?: string[];
  /** Noun id → variant key (e.g. "n.r_will_nicht" → "will_nicht"). Unmapped ids: strip "n.r_"/"n.". */
  nouns?: Record<string, string>;
  /** Variant key → sentence. Must contain "offen" (no reading chosen). */
  text: Record<string, string>;
  /** A sentence always appended after this slot. */
  always?: string;
  /**
   * Deeds (docs/ACTION-RPG.md §8.6): the first whose flag holds (equals `eq` when given) tells this
   * slot's sentence; none → the variant / "offen" logic above. Quest deeds read the mirrored quest
   * state (`quest.<id>` = "done").
   */
  deeds?: { flag: string; eq?: string | number | boolean; text: string }[];
}

export interface EpilogueData {
  intro: Record<EndingId, string>;
  readings: EpilogueReading[];
  /** Saved object (flag.k3_objekt) per ending. */
  object: { flags: string[]; text: Record<string, Record<EndingId, string>> };
  outro: Record<EndingId, string>;
  /** Small handwritten coda per ending (may be empty). */
  coda?: Partial<Record<EndingId, string>>;
}
