/**
 * The quest state machine (pure: no DOM, no three.js, no ctx). Unit-tested headless in
 * tests/quests.test.ts; the quests system (./index.ts) wires it to the game's events, HUD and
 * conversations.
 *
 *   hidden → offered → active → ready → done      (or failed; reset → hidden)
 *
 * Every change is mirrored into the story flags (`quest.<id>` = state, `quest.<id>.<objective>` =
 * count; the story's `quest` condition reads them, story/engine.ts questHolds) and announced with
 * the events of src/systems/contracts.ts (quest:offered / accepted / progress / objective / ready /
 * completed / failed) plus the requests enemy:spawn / despawn, loot:place / clear, xp:grant,
 * item:grant, skill:grant and codex:unlocked.
 *
 * Objectives run in parallel unless `after` names others that must be complete first; an objective
 * becomes "active" the moment its `after` list is complete, and only then does it spawn its enemies
 * (`spawn` → enemy:spawn with group / quest / objective) and place its pickups (`place` →
 * loot:place). `optional` objectives are not needed for "ready" and pay `bonus_xp`.
 */
import { BAUMAGAZIN_WAVE } from '../combat/packs';
import { allOf, isOneOf, numberRecord } from '../../core/saved';
import type { Era } from '../../core/era';
import type { GameEvents } from '../../core/events';
import type { CombatSlice, EnemyGroupState, FlagValue, ItemDef, QuestDef, QuestLine, QuestObjective, QuestPlace, QuestProgress, QuestRewards, QuestSlice, QuestState, QuestTopic, GiverMark, ProgressionSlice, SpawnSpec } from '../../rpg/types';
import { isCleared } from '../../rpg/enemy-groups';
import '../contracts';
import type { MenagerieSlice } from '../menagerie';

export type QuestDefIn = QuestDef & { chapter: string };

/** Story-spawned menagerie animals by calm ID, for saves whose spawn record was cleared. */
const STORY_ANIMALS: Readonly<Record<string, string>> = { kasuar: 'cassowary', 'k3.jaguar': 'jaguar' };

export interface QuestEnv {
  /** The story flags (mutable: the book writes its mirror here). */
  flags: Record<string, FlagValue>;
  /** state.codex.facts (mutable: turn-ins push the facts they unlock). */
  codex: string[];
  /** The current save's menagerie, including animals calmed before a quest opens. */
  readonly menagerie?: MenagerieSlice;
  emit<K extends keyof GameEvents>(name: K, payload: GameEvents[K]): void;
  /** Game seconds (meta.playSeconds) for QuestProgress.t. */
  now(): number;
  /** 0..1, deterministic in tests (drop rolls). */
  rng(): number;
  hasCalmed?(animal: string): boolean;
  takenPickups?(): readonly string[];
  sideClosed?(id: string): boolean;
  canOfferAtNpc?(npc: string, chapter: string): boolean;
  holdPayout?(id: string, held: boolean): void;
}

/** Where the player is (reach / escort / survive objectives). */
export interface QuestWhere {
  x: number;
  z: number;
  era: Era;
  /** Palace room (catalogue id or full id), '' outside. */
  room?: string;
}

/** Actual payout for the HUD notice. */
export interface QuestPayout {
  id: string;
  title: string;
  xp: number;
  items: { item: string; count: number }[];
  itemNotes?: { item: string; bag: 'full' | 'stowed' }[];
  /** Codex facts unlocked by this turn-in (new ones only). */
  codex: string[];
  skills: { id: string; tier: number }[];
  quiet: boolean;
  main: boolean;
}

/**
 * Difficulty tier of a chapter's ordinary enemies when a spawn names none (docs/ACTION-RPG.md §5.4).
 * Bosses keep tier 1 (their HP is tuned per boss).
 */
export const CHAPTER_TIER: Readonly<Record<string, number>> = { k1: 1, k2: 2, k3: 3, k4: 4 };
const BOSS_KINDS = new Set(['schuldbuch', 'pikeur', 'strohmann', 'steinbrecher']);

export const QUEST_FLAG = (id: string) => `quest.${id}`;
export const OBJ_FLAG = (id: string, obj: string) => `quest.${id}.${obj}`;
const MAX_TRACKED = 3;
const pickupId = (quest: string, objective: string, index: number) => `${quest}.${objective}.${index}`;
const dropPrefix = (quest: string, objective: string) => `${quest}.${objective}.drop.`;

const QUEST_STATES = allOf<QuestState>()(['hidden', 'offered', 'active', 'ready', 'done', 'failed']);

export function createQuestSlice(): QuestSlice {
  return { quests: {}, tracked: [], unseen: [] };
}

/** Fill the fields of an older / partial slice (old saves). */
export function normaliseSlice(s: Partial<QuestSlice> | undefined | null): QuestSlice {
  const out = (s ?? {}) as QuestSlice;
  if (!out.quests || typeof out.quests !== 'object' || Array.isArray(out.quests)) out.quests = {};
  if (!Array.isArray(out.tracked)) out.tracked = [];
  if (!Array.isArray(out.unseen)) out.unseen = [];
  if (out.bestiary !== undefined) out.bestiary = numberRecord(out.bestiary);
  // A corrupt replay attempt is dropped: the earned results in `quests` stay.
  const replay = out.replay as Partial<NonNullable<QuestSlice['replay']>> | undefined;
  const replayOk = !!replay && typeof replay === 'object' && typeof replay.chapter === 'string'
    && !!replay.quests && typeof replay.quests === 'object' && !Array.isArray(replay.quests);
  if (replay !== undefined && !replayOk) delete out.replay;
  for (const quests of [out.quests, out.replay?.quests ?? {}])
    for (const [id, p] of Object.entries(quests)) {
      // A corrupt entry restores as never seen (the story re-offers what it needs).
      if (!p || typeof p !== 'object' || Array.isArray(p) || !isOneOf(QUEST_STATES, p.state)) {
        delete quests[id];
        continue;
      }
      p.counts = numberRecord(p.counts);
      if (typeof p.t !== 'number') p.t = 0;
    }
  return out;
}

/**
 * The quest log's „Laufend“ list: every quest that runs (active / ready) and every main quest on
 * offer — the next main step waits at its giver and belongs in the log as soon as the story gave it
 * (playtest round 10, F-41: „Der Bauplatz …: Hanne“ led the HUD while the log listed side quests
 * only). Main first, then the latest change first.
 */
export function journalRunning<Q extends QuestDef>(all: readonly Q[], progress: (id: string) => QuestProgress | undefined): Q[] {
  const st = (q: Q) => progress(q.id)?.state ?? 'hidden';
  return all
    .filter((q) => st(q) === 'active' || st(q) === 'ready' || (q.kind === 'main' && st(q) === 'offered'))
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'main' ? -1 : 1) || (st(a) === 'offered' ? 1 : 0) - (st(b) === 'offered' ? 1 : 0) || (progress(b.id)?.t ?? 0) - (progress(a.id)?.t ?? 0));
}

/** The bus events a running objective subscribes to. Reach, escort and survive are polled. */
const objectiveEvent: Partial<Record<QuestObjective['type'], string>> = {
  kill: 'enemy:killed', collect: 'item:pickup', use: 'item:use', talk: 'npc:talk',
  room: 'room:enter', examine: 'clue:found', echo: 'echo:end', calm: 'menagerie:calmed', photo: 'photo:good',
};
export function objectiveEvents(o: QuestObjective): string[] {
  const name = o.type === 'event' ? o.event : objectiveEvent[o.type];
  if (o.type === 'collect' && o.drop) return ['item:pickup', 'enemy:killed'];
  return name ? [name] : [];
}

export function need(o: QuestObjective): number {
  if (o.type === 'survive') return Math.max(1, Math.round(o.seconds ?? o.count ?? 1));
  return Math.max(1, Math.round(o.count ?? 1));
}

/** The npc a quest is turned in at, the voice that takes it back, or 'auto'. */
export function turninOf(q: QuestDef): { npc: string } | { voice: string } | 'auto' {
  const t = q.turnin ?? 'giver';
  if (t === 'auto') return 'auto';
  if (t === 'giver') return 'npc' in q.giver ? { npc: q.giver.npc } : { voice: q.giver.voice };
  return 'npc' in t ? { npc: t.npc } : { voice: t.voice };
}

/**
 * The deed contract for physical choices (docs/ACTION-RPG.md §8.6): taking one of these things in
 * the world (`item:pickup`) sets the flag the epilogue reads. The Festsaal (Ch. 3): whichever of the
 * three objects is carried out first is `flag.k3_objekt`; leaving with none is the story's
 * `nichts`. Quest-file items add theirs with `deed`.
 */
const DEED_ITEMS: Readonly<Record<string, { flag: string; value: string }>> = {
  'item.charm.tuergriff': { flag: 'flag.k3_objekt', value: 'tuergriff' },
  'item.charm.dukat': { flag: 'flag.k3_objekt', value: 'dukat' },
  'item.charm.uhr': { flag: 'flag.k3_objekt', value: 'uhr' },
};

export function itemDeed(item: string, def: ItemDef | undefined) {
  return DEED_ITEMS[item] ?? def?.deed;
}

export function recordItemDeed(item: string, def: ItemDef | undefined, flags: Record<string, FlagValue>) {
  const deed = itemDeed(item, def);
  if (!deed) return;
  const current = flags[deed.flag];
  if (current !== undefined && current !== '' && current !== 'nichts') return;
  flags[deed.flag] = deed.value;
  return deed;
}

export function giverId(q: QuestDef): string {
  return 'npc' in q.giver ? q.giver.npc : q.giver.voice;
}

export function isVoice(q: QuestDef): boolean {
  return 'voice' in q.giver;
}

/** Spawn group of the i-th spawn of an objective (default `<quest>.<objective>[.<i>]`). */
export function spawnGroup(q: Pick<QuestDef, 'id'>, o: QuestObjective, s: SpawnSpec, i: number): string {
  return s.group ?? (i === 0 ? `${q.id}.${o.id}` : `${q.id}.${o.id}.${i}`);
}

/** Era of a place: its own, the objective's zone, the quest's. */
function placeEra(q: Pick<QuestDef, 'era'>, o: QuestObjective, p: QuestPlace | undefined): Era {
  return (p?.era ?? o.where?.era ?? q.era ?? 'today') as Era;
}

/** Whether a real kill event credits a kill objective. */
export function killMatches(q: Pick<QuestDef, 'id' | 'era'>, o: QuestObjective, p: Record<string, unknown>): boolean {
  // a pack's escort gives XP, never a quest kill (combat packs.ts)
  if (p.escort === true || (typeof p.group === 'string' && p.group.endsWith('+escort'))) return false;
  // A primary Glutling can spend itself in the fight. Its slot is gone, so credit its own
  // objective even when the player dodged the burst. Incidental kills still need a player hit.
  if (p.quest === q.id && p.objective === o.id) return true;
  if (p.by === 'env') return false;
  if (o.group && p.group === o.group) return true;
  if (!o.enemy || p.kind !== o.enemy || o.group) return false;
  // A kill of the right kind that is not one of the objective's own spawns (quest /
  // objective / group above) counts only at the objective's place, in its era: an Irrlicht
  // banned in 1789 at the Schwanenweiher is not one over the dam today.
  const spawn = o.spawn?.[0];
  const place = o.where ?? (spawn && { x: spawn.x, z: spawn.z, r: spawn.radius ?? 6, era: spawn.era });
  if (!place) return true;
  const era = placeEra(q, o, place);
  if (typeof p.era === 'string' && p.era !== era) return false;
  const x = Number(p.x), z = Number(p.z);
  return !Number.isFinite(x) || !Number.isFinite(z) || Math.hypot(x - place.x, z - place.z) <= Math.max(30, (place.r ?? 6) * 2);
}

function sameRoom(a: string, b: string): boolean {
  return !!a && !!b && (a === b || a.endsWith(`/${b}`) || b.endsWith(`/${a}`));
}

function inPlace(p: QuestPlace, w: QuestWhere, scale = 1): boolean {
  if (p.era && p.era !== w.era) return false;
  if (p.room && !sameRoom(p.room, w.room ?? '')) return false;
  return Math.hypot(w.x - p.x, w.z - p.z) <= (p.r ?? 6) * scale;
}

/** Shallow match of an event payload against `match` (string compare, so 1 ≡ "1"). */
export function matches(payload: unknown, match: Record<string, FlagValue> | undefined): boolean {
  if (!match) return true;
  if (!payload || typeof payload !== 'object') return false;
  const p = payload as Record<string, unknown>;
  return Object.entries(match).every(([k, v]) => String(p[k]) === String(v));
}

/** Does a story-flag `available` block hold? (side quests) */
export function availableHolds(q: QuestDef, st: (id: string) => QuestState, flags: Readonly<Record<string, FlagValue>>, era: Era | null): boolean {
  const a = q.available;
  if (!a) return true;
  if (a.after?.some((id) => st(id) !== 'done')) return false;
  if (a.flag && !flags[a.flag]) return false;
  if (a.era && era !== a.era) return false;
  if (a.level && Number(flags['rpg.level'] ?? 1) < a.level) return false;
  return true;
}

/**
 * Tracker order of a quest's rows: the open required steps before the open bonus ones, each in
 * content order (round 22: the Festsaal's „Bonus: Glutlinge …“ row came first and the tight tracker
 * at 640×360 cut the choice's own step off). Done rows keep their place.
 */
export function requiredFirst<T extends { optional: boolean; done: boolean }>(rows: readonly T[]): T[] {
  const late = (r: T) => (r.optional && !r.done ? 1 : 0);
  return rows.map((r, i) => ({ r, i })).sort((a, b) => late(a.r) - late(b.r) || a.i - b.i).map(({ r }) => r);
}

/** The lines of a list that are spoken now: those without `when`, and those whose flag condition holds. */
export function spokenLines<T extends QuestLine>(lines: readonly T[] | undefined, flags: Readonly<Record<string, FlagValue>>): T[] {
  return (lines ?? []).filter((l) => {
    const w = l.when;
    if (!w) return true;
    const v = flags[w.flag];
    return (w.eq === undefined || v === w.eq) && (w.ne === undefined || v !== w.ne);
  });
}

const DEFAULT_ACCEPT = 'Ich kümmere mich darum.';

/**
 * History lines told at a turn-in itself (playtest round 3: four-line lectures). The rest waits
 * for "Erzähl mehr" (npc givers) or the quest log (voices); every line's codex card unlocks at once.
 */
export const HISTORY_AT_TURNIN = 1;

/** History lines the turn-in of `q` tells (its `history_at_turnin`, else HISTORY_AT_TURNIN). */
export function historyAtTurnin(q: { history_at_turnin?: number }): number {
  return Math.max(0, q.history_at_turnin ?? HISTORY_AT_TURNIN);
}

export class QuestBook {
  /** Called after any change (UI refresh, autosave). */
  onChange: (reason: string, checkpoint?: boolean) => void = () => {};
  /** Called on every turn-in with what it paid. */
  onPayout: (p: QuestPayout) => void = () => {};
  private readonly drops = new Map<string, number>();
  /** The story chapter now ("Erzähl mehr" topics stay in their chapter); null = any. */
  chapter: string | null = null;

  constructor(
    readonly defs: ReadonlyMap<string, QuestDefIn>,
    private currentSlice: QuestSlice,
    readonly env: QuestEnv,
  ) {}

  get slice(): QuestSlice {
    return this.currentSlice;
  }

  set slice(slice: QuestSlice) {
    if (slice !== this.currentSlice) this.survive.clear();
    this.currentSlice = slice;
  }

  // ---- queries --------------------------------------------------------------------------------

  def(id: string): QuestDefIn | undefined {
    return this.defs.get(id);
  }

  state(id: string): QuestState {
    return this.progressOf(id)?.state ?? 'hidden';
  }

  progressOf(id: string): QuestProgress | undefined {
    return this.slice.replay?.quests[id] ?? this.slice.quests[id];
  }

  count(id: string, obj: string): number {
    return this.progressOf(id)?.counts[obj] ?? 0;
  }

  objectiveDone(q: QuestDef, o: QuestObjective): boolean {
    return this.count(q.id, o.id) >= need(o);
  }

  /** Active = its `after` objectives are complete (and the quest runs). */
  objectiveActive(q: QuestDef, o: QuestObjective): boolean {
    const st = this.state(q.id);
    if (st !== 'active' && st !== 'ready') return false;
    return (o.after ?? []).every((a) => {
      const pre = q.objectives.find((x) => x.id === a);
      return !pre || this.objectiveDone(q, pre);
    });
  }

  /** Objectives that count now: active and not complete. */
  openObjectives(q: QuestDef): QuestObjective[] {
    return q.objectives.filter((o) => this.objectiveActive(q, o) && !this.objectiveDone(q, o));
  }

  /** Every required objective is complete. */
  requiredDone(q: QuestDef): boolean {
    return q.objectives.every((o) => o.optional || this.objectiveDone(q, o));
  }

  running(): QuestDefIn[] {
    return [...this.defs.values()].filter((q) => {
      const s = this.state(q.id);
      return s === 'active' || s === 'ready';
    });
  }

  /**
   * The tracker's quests, main first. A running main quest is always among them (playtest round 10,
   * F-30 / F-41: the main quest vanished from the tracker): one missing from the list (an old save,
   * an entry lost on the way) is put back at the front before the list is read.
   */
  tracked(): string[] {
    if (this.running().some((q) => (q.kind === 'main' || q.id === 'q.k2.kisten') && !this.slice.tracked.includes(q.id))) this.track('', true);
    return this.slice.tracked.filter((id) => this.defs.has(id));
  }

  /**
   * The next main step when no main quest runs: the main quest on offer at its giver (the story
   * offered it, nobody took it yet), the current chapter's first in content order. Null while a
   * main quest runs or none is on offer (between chapters the story's own line leads).
   */
  mainOffer(chapter: string | null = this.chapter): QuestDefIn | null {
    const offered: QuestDefIn[] = [];
    for (const q of this.defs.values()) {
      if (q.kind !== 'main') continue;
      const st = this.state(q.id);
      if (st === 'active' || st === 'ready') return null;
      if (st === 'offered') offered.push(q);
    }
    return offered.find((q) => !chapter || q.chapter === chapter) ?? offered[0] ?? null;
  }

  // ---- lifecycle ------------------------------------------------------------------------------

  private prog(id: string): QuestProgress {
    return this.progressOf(id) ?? (this.slice.quests[id] = { state: 'hidden', counts: {}, t: this.env.now() });
  }

  private setState(id: string, st: QuestState): void {
    const p = this.prog(id);
    p.state = st;
    p.t = this.env.now();
    this.env.flags[QUEST_FLAG(id)] = st;
  }

  /** Make a quest available at its giver. Voice givers speak and it is accepted at once. */
  offer(id: string): boolean {
    const q = this.defs.get(id);
    if (!q) return false;
    const st = this.state(id);
    if (st !== 'hidden' && st !== 'failed') return false;
    this.setState(id, 'offered');
    this.env.emit('quest:offered', { id, giver: giverId(q), main: q.kind === 'main' });
    if (isVoice(q)) return this.accept(id) || true;
    this.onChange('offer');
    return true;
  }

  /** Take the quest (conversation, voice giver, story `start`). */
  accept(id: string): boolean {
    const q = this.defs.get(id);
    if (!q) return false;
    const st = this.state(id);
    if (st !== 'hidden' && st !== 'offered' && st !== 'failed') return false;
    const p = this.prog(id);
    p.counts = q.kind === 'side' || this.slice.replay?.quests[id] ? Object.fromEntries(q.objectives
      .filter((o) => o.optional && o.bonus_xp && this.objectiveDone(q, o))
      .map((o) => [o.id, need(o)])) : {};
    delete p.reason;
    for (const o of q.objectives) this.env.flags[OBJ_FLAG(id, o.id)] = this.count(id, o.id);
    this.setState(id, 'active');
    this.track(id);
    this.env.emit('quest:accepted', { id });
    this.activate(q, new Set());
    // A conversation pauses fixed updates, so credit saved calms before saving acceptance.
    for (const o of this.openObjectives(q)) this.settleCalm(q, o);
    this.checkReady(q);
    this.onChange('accept');
    return true;
  }

  /**
   * Put a quest into the tracker (main quests first, at most three). A running main quest cannot
   * be taken out (the quest log's toggle, `kq.quests.track(id, false)`), and every running main quest
   * missing from the list comes back with any call.
   */
  track(id: string, on = true): void {
    const q = this.defs.get(id);
    const isMain = (x: string) => this.defs.get(x)?.kind === 'main';
    const runningMain = (x: string) => isMain(x) && (this.state(x) === 'active' || this.state(x) === 'ready');
    if (!on && runningMain(id)) on = true;
    let t = this.slice.tracked.filter((x) => x !== id && this.defs.has(x));
    if (on && q) t = q.kind === 'main' ? [id, ...t] : [...t, id];
    for (const m of this.running()) if (m.kind === 'main' && !t.includes(m.id)) t.unshift(m.id);
    // Keep the Diener's active job beside the campaign until the crates are handed over.
    const kisten = 'q.k2.kisten';
    const keepKisten = this.state(kisten) === 'active' || this.state(kisten) === 'ready';
    const list = [...t.filter(isMain), ...(keepKisten ? [kisten] : []),
      ...t.filter((x) => !isMain(x) && (!keepKisten || x !== kisten))];
    const canEvict = (x: string) => !isMain(x) && (!keepKisten || x !== kisten);
    // a voice's side quest (Laub, Marlene) never pushes out one the player accepted from a person
    const isVoice = (x: string) => {
      const g = this.defs.get(x)?.giver;
      return !!g && 'voice' in g;
    };
    // a main quest that is not running (done, failed, reset) never holds a place
    for (let i = list.length - 1; i >= 0; i--) if (isMain(list[i]!) && !runningMain(list[i]!) && list[i] !== id) list.splice(i, 1);
    while (list.length > MAX_TRACKED) {
      let i = list.findIndex((x) => canEvict(x) && x !== id && isVoice(x));
      if (i < 0 && isVoice(id) && !isMain(id)) i = list.indexOf(id);
      if (i < 0) i = list.findIndex((x) => canEvict(x) && x !== id);
      if (i < 0) break;
      list.splice(i, 1);
    }
    this.slice.tracked = list.slice(0, MAX_TRACKED);
  }

  /**
   * Add `n` to an objective (default 1). Ignored unless the objective is active and open.
   * `force` (story `quest progress`): also counts an objective whose `after` is not met yet.
   */
  progress(id: string, obj: string, n = 1, force = false): boolean {
    const q = this.defs.get(id);
    if (!q) return false;
    const o = q.objectives.find((x) => x.id === obj);
    if (!o) return false;
    const st = this.state(id);
    if (st !== 'active' && st !== 'ready') return false;
    if (!force && !this.objectiveActive(q, o)) return false;
    const goal = need(o);
    const before = this.count(id, obj);
    if (before >= goal || n <= 0) return false;
    const activeBefore = new Set(q.objectives.filter((x) => this.objectiveActive(q, x)).map((x) => x.id));
    const now = Math.min(goal, before + n);
    this.prog(id).counts[obj] = now;
    this.env.flags[OBJ_FLAG(id, obj)] = now;
    this.env.emit('quest:progress', { id, objective: obj, count: now, need: goal });
    if (now >= goal) {
      this.env.emit('quest:objective', { id, objective: obj, optional: !!o.optional });
      if (o.optional && o.bonus_xp) {
        if (this.slice.replay?.quests[id]) this.slice.quests[id]!.counts[obj] = goal;
        this.env.emit('xp:grant', { amount: o.bonus_xp, reason: `quest:${id}:${obj}` });
      }
      this.activate(q, activeBefore);
    }
    this.checkReady(q);
    this.onChange('progress', now >= goal);
    return true;
  }

  /** Spawn enemies and place pickups of objectives that just became active. */
  private activate(q: QuestDef, before: Set<string>): void {
    for (const o of q.objectives) {
      if (before.has(o.id) || !this.objectiveActive(q, o) || this.objectiveDone(q, o)) continue;
      this.requestWorld(q, o);
    }
  }

  private isBossKind(kind: string): boolean {
    return BOSS_KINDS.has(kind);
  }

  /** enemy:spawn / loot:place for one active objective (idempotent by group / pickup id). */
  private requestWorld(q: QuestDef, o: QuestObjective): void {
    (o.spawn ?? []).forEach((s, i) => {
      const group = spawnGroup(q, o, s, i);
      this.env.emit('enemy:spawn', {
        group,
        kind: s.kind,
        x: s.x,
        z: s.z,
        era: s.era,
        count: s.count,
        radius: s.radius,
        boss: s.boss,
        tier: s.tier ?? (s.boss || this.isBossKind(s.kind) ? undefined : CHAPTER_TIER[(q as QuestDefIn).chapter]),
        leash: s.leash,
        time: s.time,
        quest: q.id,
        objective: o.id,
        // a fight in a palace room stands on that room's floor (combat: `roomFloor`)
        ...(o.where?.room ? { room: o.where.room } : {}),
        ...(s.escorts ? { escorts: s.escorts } : {}),
        ...(s.wave ? { wave: s.wave } : {}),
        ...(s.aggro ? { aggro: true } : {}),
        ...(s.veiled ? { veiled: true } : {}),
      });
    });
    if (o.type === 'collect' && o.item)
      (o.place ?? []).forEach((p, i) => {
        this.env.emit('loot:place', { id: pickupId(q.id, o.id, i), item: o.item!, x: p.x, z: p.z, era: placeEra(q, o, p), room: p.room, quest: q.id });
      });
  }

  /** After a load: re-declare the spawns and pickups of every running objective. */
  reassert(combat?: CombatSlice, progression?: ProgressionSlice): void {
    if (combat?.groups) this.recoverCombat(combat.groups, progression);
    // Older builds required a present-day scan after the last trench kill.
    const trenches = this.def('q.k4.graeben');
    if (trenches) this.checkReady(trenches);
    for (const q of this.running()) for (const o of this.openObjectives(q)) {
      // The old optional wave could already be saved while Soll was waiting for hand-in.
      if (q.id === 'q.k4.baumagazin' && o.id === 'krumen' && this.state(q.id) === 'ready') {
        this.env.emit('enemy:despawn', { group: BAUMAGAZIN_WAVE });
        continue;
      }
      this.requestWorld(q, o);
    }
  }

  private recoverCombat(groups: CombatSlice['groups'], progression?: ProgressionSlice): void {
    for (const quest of this.running()) {
      // Older autosaves could record a pack's kills before all its quest events had run.
      if (quest.chapter !== 'k1' && !['q.k2.spur', 'q.k2.wachbuch', 'q.k3.festsaal', 'q.k4.baumagazin', 'q.k4.graeben'].includes(quest.id)) continue;
      for (const objective of quest.objectives) {
        if (objective.type !== 'kill' || !this.objectiveActive(quest, objective) || this.objectiveDone(quest, objective)) continue;
        const killed = (objective.spawn ?? []).reduce((total, spawn, index) => {
          const group = groups[spawnGroup(quest, objective, spawn, index)];
          if (group?.quest !== quest.id || group.objective !== objective.id) return total;
          return total + Math.min(group.killed, group.count);
        }, 0);
        const missing = killed - this.count(quest.id, objective.id);
        if (missing > 0) this.progress(quest.id, objective.id, missing);
      }
    }

    const quest = this.def('q.k1.lohn');
    const boss = groups['q.k1.lohn.buch'];
    if (!quest || boss?.quest !== quest.id || boss.objective !== 'buch' || boss.killed < 1 || this.count(quest.id, 'buch') < 1) return;
    const slip = this.openObjectives(quest).find((objective) => objective.id === 'zettel')?.item;
    if (!slip) return;
    if ((progression?.inventory?.[slip] ?? 0) > 0) this.progress(quest.id, 'zettel');
    else if (!Object.values(progression?.placed ?? {}).some((pickup) => pickup?.item === slip)) {
      this.env.emit('loot:place', { id: `${quest.id}.zettel.recovered`, item: slip, x: boss.x, z: boss.z, era: boss.era, quest: quest.id });
    }
  }

  /** Re-write the whole flag mirror from the slice (load, old saves). */
  mirror(): void {
    for (const q of this.defs.values()) {
      const p = this.progressOf(q.id);
      if (p) this.mirrorProgress(q, p);
    }
  }

  private mirrorProgress(q: QuestDefIn, p: QuestProgress): void {
    this.env.flags[QUEST_FLAG(q.id)] = p.state;
    for (const o of q.objectives) this.env.flags[OBJ_FLAG(q.id, o.id)] = p.counts[o.id] ?? 0;
  }

  /** Replay already-paid main quests in a separate attempt. The original progress stays in history. */
  startChapter(chapter: string, replay: readonly string[] = []): void {
    this.chapter = chapter;
    const previous = this.slice.replay;
    const leavingReplay = previous !== undefined && (replay.length > 0 || previous.chapter !== chapter);
    if (leavingReplay) {
      for (const id of Object.keys(previous.quests)) {
        const q = this.defs.get(id);
        if (q) this.cleanup(q);
      }
      this.slice.tracked = this.slice.tracked.filter((id) => !previous.quests[id]);
      delete this.slice.replay;
    }
    const quests: Record<string, QuestProgress> = {};
    for (const id of replay) {
      const q = this.defs.get(id);
      const earned = this.slice.quests[id];
      if (q?.chapter === chapter && q.kind === 'main' && earned?.state === 'done') {
        quests[id] = this.replayAttempt(q, earned);
      }
    }
    const startingReplay = Object.keys(quests).length > 0;
    if (startingReplay) this.slice.replay = { chapter, quests };
    if (!startingReplay && !leavingReplay) return;
    this.mirror();
    this.onChange('restore');
  }

  private replayAttempt(q: QuestDefIn, earned: QuestProgress): QuestProgress {
    const counts = Object.fromEntries(q.objectives
      .filter((o) => o.optional && o.bonus_xp && (earned.counts[o.id] ?? 0) >= need(o))
      .map((o) => [o.id, need(o)]));
    return { ...earned, state: 'hidden', counts };
  }

  private checkReady(q: QuestDefIn): void {
    if (this.state(q.id) !== 'active' || !this.requiredDone(q)) return;
    this.setState(q.id, 'ready');
    this.env.emit('quest:ready', { id: q.id });
    if (turninOf(q) === 'auto') this.complete(q.id);
  }

  /** The groups this quest's objectives spawned. */
  groups(q: QuestDef): string[] {
    const out: string[] = [];
    for (const o of q.objectives) (o.spawn ?? []).forEach((s, i) => out.push(spawnGroup(q, o, s, i)));
    return out;
  }

  /**
   * Turn in: rewards, codex, state done, next quest. Only from 'ready' unless `force` (story
   * `quest complete`: cut-scenes grant the rewards at once from any state but done).
   */
  complete(id: string, force = false): QuestPayout | null {
    const q = this.defs.get(id);
    if (!q) return null;
    const st = this.state(id);
    if (st === 'done' || (!force && st !== 'ready')) return null;
    // Progression can autosave from individual rewards, before the quest is marked done.
    this.env.holdPayout?.(id, true);
    try {
      return this.pay(q);
    } finally {
      this.env.holdPayout?.(id, false);
    }
  }

  private pay(q: QuestDefIn): QuestPayout {
    const { id } = q;
    const replay = !!this.slice.replay?.quests[id];
    const r: QuestRewards = replay ? {} : q.rewards ?? {};
    const xp = r.xp ?? 0;
    const reason = `quest:${id}`;
    const xpReceipt = { amount: 0 };
    if (xp > 0) this.env.emit('xp:grant', { amount: xp, reason, receipt: xpReceipt });
    const items: QuestPayout['items'] = [];
    const itemNotes: NonNullable<QuestPayout['itemNotes']> = [];
    for (const i of r.items ?? []) {
      const receipt: NonNullable<GameEvents['item:grant']['receipt']> = { amount: 0 };
      this.env.emit('item:grant', { item: i.item, count: i.count ?? 1, reason, receipt });
      if (receipt.amount > 0) items.push({ item: i.item, count: receipt.amount });
      if (receipt.bag) itemNotes.push({ item: i.item, bag: receipt.bag });
    }
    const facts = replay ? [] : [...(q.history ?? []).map((l) => l.fact).filter((f): f is string => !!f), ...(r.codex ?? [])];
    const fresh: string[] = [];
    for (const f of facts) {
      if (this.env.codex.includes(f) || fresh.includes(f)) continue;
      this.env.codex.push(f);
      fresh.push(f);
      if (!this.slice.unseen.includes(f)) this.slice.unseen.push(f);
    }
    for (const s of r.skills ?? []) this.env.emit('skill:grant', { skill: s.id, level: s.tier });
    for (const [k, v] of Object.entries(r.flags ?? {})) this.env.flags[k] = v;
    this.setState(id, 'done');
    for (const f of fresh) this.env.emit('codex:unlocked', { factId: f });
    this.env.emit('quest:completed', { id, xp, main: q.kind === 'main' });
    this.cleanup(q);
    this.track(id, false);
    if (!replay && !this.slice.unseen.includes(`q:${id}`)) this.slice.unseen.push(`q:${id}`);
    const pay: QuestPayout = { id, title: q.title_de, xp: xpReceipt.amount, items, ...(itemNotes.length ? { itemNotes } : {}), codex: fresh, skills: [...(r.skills ?? [])], quiet: !!q.quiet, main: q.kind === 'main' };
    if (!replay) this.onPayout(pay);
    if (q.next) this.offer(q.next);
    this.onChange('complete');
    return pay;
  }

  private cleanup(q: QuestDef): void {
    for (const g of this.groups(q)) this.env.emit('enemy:despawn', { group: g });
    this.env.emit('loot:clear', { quest: q.id });
  }

  fail(id: string, reason = 'story'): boolean {
    const q = this.defs.get(id);
    const state = this.state(id);
    if (!q || state === 'done' || state === 'failed') return false;
    this.setState(id, 'failed');
    this.prog(id).reason = reason;
    this.cleanup(q);
    this.track(id, false);
    this.env.emit('quest:failed', { id, reason });
    this.onChange('fail');
    return true;
  }

  /** Active side quests tied to the leaving chapter’s past era. */
  activePastSideQuests(chapter: string): QuestDef[] {
    return [...this.defs.values()].filter((q) =>
      q.chapter === chapter && q.kind === 'side' && q.era && q.era !== 'today' && this.state(q.id) === 'active');
  }

  /**
   * A new chapter: main quests of earlier chapters still running and unaccepted offers leave the
   * log (a chapter select or story jump skipped them; in a straight run they are all done); side
   * quests of a past era of an earlier chapter end (ready → paid, active → failed).
   */
  dropEarlier(chapter: string): number {
    let failed = 0;
    const order = ['tour', 'k1', 'k2', 'k3', 'k4', 'enden'];
    // a chapter outside the campaign (the e2e `test` chapter) comes after all of it
    const at = order.includes(chapter) ? order.indexOf(chapter) : order.length;
    for (const q of this.defs.values()) {
      const i = order.indexOf(q.chapter ?? '');
      if (i < 0 || i >= at) continue;
      const st = this.state(q.id);
      // main quests of a skipped chapter, and offers whose (chapter-bound) giver is gone
      if (q.kind === 'main' && (st === 'offered' || st === 'active' || st === 'ready')) this.reset(q.id);
      // Past-era side quests expire at the next chapter, present-day ones two chapters on.
      // A ready quest still pays out, an active one fails, an untaken offer is withdrawn.
      else if (q.kind === 'side' && (st === 'offered' || (q.era && q.era !== 'today') || at - i >= 2)) {
        this.close(q.id, 'chapter');
        if (st === 'active') failed++;
      }
    }
    return failed;
  }

  /**
   * Close a quest at a story or chapter cutoff: a finished one pays out, an active one fails, an
   * untaken offer is withdrawn (or stays failed after an earlier attempt). Repeats are no-ops.
   */
  close(id: string, reason = 'story'): void {
    const state = this.state(id);
    if (state === 'ready') this.complete(id, true);
    else if (state === 'active') this.fail(id, reason);
    else if (state === 'offered') {
      const previous = this.progressOf(id)?.reason;
      if (previous) this.fail(id, previous);
      else this.reset(id);
    }
  }

  /** Back to hidden: counts cleared, spawns and pickups withdrawn. */
  reset(id: string): boolean {
    const q = this.defs.get(id);
    if (!q) return false;
    this.cleanup(q);
    const attempt = this.slice.replay?.quests[id];
    if (attempt) {
      const fresh = this.replayAttempt(q, this.slice.quests[id]!);
      this.slice.replay!.quests[id] = fresh;
      this.mirrorProgress(q, fresh);
    } else {
      delete this.slice.quests[id];
      delete this.env.flags[QUEST_FLAG(id)];
      for (const o of q.objectives) delete this.env.flags[OBJ_FLAG(id, o.id)];
    }
    this.track(id, false);
    this.onChange('reset');
    return true;
  }

  /** "Erzähl mehr" heard: the rest of a quest's history is told (the topic goes away). */
  told(id: string): boolean {
    const p = this.progressOf(id);
    if (!p || p.state !== 'done' || p.told) return false;
    p.told = true;
    if (this.slice.replay?.quests[id]) this.slice.quests[id]!.told = true;
    this.onChange('told');
    return true;
  }

  // ---- objective tracking ---------------------------------------------------------------------

  /**
   * A game event: count every open objective it satisfies. Returns true when something counted.
   * (kill · collect / drop · talk · room · examine · echo · calm · use · event · photo)
   */
  handle(name: string, payload: unknown): boolean {
    const p = (payload ?? {}) as Record<string, unknown>;
    if (name === 'echo:end' && p.aborted === true) return false;
    let hit = false;
    for (const q of this.running()) {
      for (const o of this.openObjectives(q)) {
        const n = this.counts(q, o, name, p);
        if (n > 0 && this.progress(q.id, o.id, n)) hit = true;
      }
      // drops: roll while a collect objective with `drop` is open
      if (name === 'enemy:killed')
        for (const o of this.openObjectives(q)) {
          if (o.type !== 'collect' || !o.drop || !o.item || o.drop.enemy !== p.kind) continue;
          if (this.env.rng() >= o.drop.chance) continue;
          const k = `${q.id}.${o.id}`;
          const i = (this.drops.get(k) ?? 0) + 1;
          this.drops.set(k, i);
          this.env.emit('loot:place', {
            id: `${dropPrefix(q.id, o.id)}${String(p.id ?? i)}`,
            item: o.item,
            x: Number(p.x ?? 0),
            z: Number(p.z ?? 0),
            era: (p.era as Era) ?? placeEra(q, o, undefined),
            quest: q.id,
          });
        }
    }
    return hit;
  }

  /** How much `name` counts towards `o` (0 = not at all). */
  private counts(q: QuestDef, o: QuestObjective, name: string, p: Record<string, unknown>): number {
    switch (o.type) {
      case 'kill':
        return name === 'enemy:killed' && killMatches(q, o, p) ? 1 : 0;
      case 'collect':
        return name === 'item:pickup' && p.item === o.item ? Math.max(1, Number(p.count ?? 1)) : 0;
      case 'use':
        return name === 'item:use' && p.item === o.item ? 1 : 0;
      case 'talk':
        return name === 'npc:talk' && p.npc === o.npc && (!o.topic || p.topic === o.topic) ? 1 : 0;
      case 'room': {
        if (name !== 'room:enter' || !o.room) return 0;
        const r = o.room;
        return p.roomId === r || p.id === r || String(p.id ?? '').endsWith(`/${r}`) ? 1 : 0;
      }
      case 'examine':
        return name === 'clue:found' && p.id === o.clue ? 1 : 0;
      case 'echo':
        return name === 'echo:end' && p.id === o.clue ? 1 : 0;
      case 'calm':
        return name === 'menagerie:calmed' && (p.animal === o.animal || p.id === o.animal) ? 1 : 0;
      case 'event':
        return !!o.event && name === o.event && matches(p, o.match) ? 1 : 0;
      case 'photo':
        return name === 'photo:good' && !!o.target && p.id === o.target ? 1 : 0;
      default:
        return 0;
    }
  }

  /**
   * Credit clues, good photos and calmed animals from the save when an objective opens or on load.
   * Recover permanent world actions whose events cannot happen again in a retry or older save.
   */
  settleKnown(
    found: (clue: string) => boolean,
    hasPhoto: (target: string) => boolean = () => false,
    pikeur?: { group: EnemyGroupState; era: Era },
  ): void {
    const pickups = new Set(this.env.takenPickups?.());
    for (const q of this.running())
      for (const o of this.openObjectives(q)) {
        if ((o.type === 'examine' || o.type === 'echo') && o.clue && found(o.clue)) this.progress(q.id, o.id, need(o));
        else if (o.type === 'talk' && o.npc && o.topic && this.env.flags[`talked.${q.chapter}.${o.npc}.${o.topic}`]) this.progress(q.id, o.id, need(o));
        else if (o.type === 'photo' && o.target && hasPhoto(o.target)) this.progress(q.id, o.id, need(o));
        else if (o.type === 'calm') {
          this.settleCalm(q, o);
          // the cassowary's homecoming also counts once its spawn record is gone
          if (q.kind === 'side' && o.animal && this.env.hasCalmed?.(o.animal)) this.progress(q.id, o.id, need(o));
        } else if ((q.kind === 'side' || this.slice.replay?.quests[q.id]) && o.type === 'collect' && pickups.size) {
          const placed = (o.place ?? []).filter((_, index) => pickups.has(pickupId(q.id, o.id, index))).length;
          const prefix = dropPrefix(q.id, o.id);
          const dropped = o.drop ? [...pickups].filter((id) => id.startsWith(prefix) && id.length > prefix.length).length : 0;
          this.progress(q.id, o.id, placed + dropped - this.count(q.id, o.id));
        }
      }

    // The story can spawn the Pikeur before the Landremont echo opens his objective.
    // Settle from the saved clear without replaying the kill event or its rewards.
    if (!pikeur || pikeur.group.group !== 'k2.pikeur' || pikeur.group.kind !== 'pikeur' || !isCleared(pikeur.group)) return;
    this.progress('q.k2.parforce', 'pikeur');
    // A stalled save may already be in the present. The normal prerequisite still applies.
    if (pikeur.era === 'today') this.progress('q.k2.parforce', 'heim');
  }

  private settleCalm(q: QuestDefIn, o: QuestObjective): void {
    const menagerie = this.env.menagerie;
    if (o.type !== 'calm' || !o.animal || !Array.isArray(menagerie?.calmed)) return;
    const animals = Array.isArray(menagerie.animals) ? menagerie.animals : [];
    const count = menagerie.calmed.filter((id) => {
      const animal = animals.find((spawn) => spawn.id === id)?.animal;
      // The calm ID outlives the spawn record once the story clears it (K1 ends, older garden saves).
      const kind = animal ?? STORY_ANIMALS[id];
      return id === o.animal || kind === o.animal;
    }).length;
    this.progress(q.id, o.id, count - this.count(q.id, o.id));
  }

  /**
   * Per tick: reach (inside `where`), escort (the player — with the follower — inside `to`),
   * survive (seconds inside the zone while the objective runs). `follower` = distance of the
   * escorted npc to the player (m), Infinity when it is not with them.
   */
  tick(dt: number, w: QuestWhere, follower: (npc: string, to: QuestPlace) => number = () => 0): void {
    for (const q of this.running()) {
      for (const o of this.openObjectives(q)) {
        if (o.type === 'reach' && o.where && inPlace(o.where, w)) this.progress(q.id, o.id, need(o));
        else if (o.type === 'room' && o.room && sameRoom(o.room, w.room ?? '')) {
          // A load or a late quest start can put the player in the room before its entry event.
          const era = o.where?.era ?? q.era;
          if (!era || w.era === era) this.progress(q.id, o.id, need(o));
        } else if (o.type === 'escort' && o.to && inPlace(o.to, w) && (!o.npc || follower(o.npc, o.to) < 10)) this.progress(q.id, o.id, need(o));
        else if (o.type === 'survive') {
          if (o.where && !inPlace(o.where, w, 1.6)) continue;
          const k = `${q.id}.${o.id}`;
          const acc = (this.survive.get(k) ?? 0) + dt;
          const whole = Math.floor(acc);
          this.survive.set(k, acc - whole);
          if (whole > 0) this.progress(q.id, o.id, whole);
        }
      }
    }
  }
  /** Fractions belong to this attempt. Only whole seconds enter the saved objective counts. */
  private readonly survive = new Map<string, number>();

  /** Repair saved quests when a one-shot story deadline will not run again on resume. */
  reconcileDeadlines(chapter: string | null): void {
    for (const q of this.defs.values())
      if (q.kind === 'side' && q.chapter === chapter && this.env.sideClosed?.(q.id)) this.close(q.id);
  }

  /** Offer the side quests of `chapter` whose `available` holds now. Returns the ids offered. */
  offerAvailable(chapter: string | null, era: Era | null, deferred?: string): string[] {
    if (!chapter) return [];
    const out: string[] = [];
    for (const q of this.defs.values()) {
      if (q.kind !== 'side' || q.chapter !== chapter || q.id === deferred) continue;
      const state = this.state(q.id);
      if (state !== 'hidden' && state !== 'failed') continue;
      if (this.env.sideClosed?.(q.id)) continue;
      if (state === 'failed' && q.era && q.era !== era) continue;
      if ('npc' in q.giver && this.env.canOfferAtNpc?.(q.giver.npc, chapter) === false) continue;
      if (!availableHolds(q, (id) => this.state(id), this.env.flags, era)) continue;
      if (this.offer(q.id)) out.push(q.id);
    }
    return out;
  }

  // ---- conversations --------------------------------------------------------------------------

  /** The quest topics an NPC offers now: ready turn-ins, main offers, offers, then progress. */
  topicsFor(npc: string): QuestTopic[] {
    const out: { rank: number; t: QuestTopic }[] = [];
    const spoken = <T extends QuestLine>(lines: readonly T[] | undefined) => spokenLines(lines, this.env.flags);
    for (const q of this.defs.values()) {
      const st = this.state(q.id);
      const main = q.kind === 'main';
      const label = q.topic_de ?? q.title_de;
      const ti = turninOf(q);
      const atTurnin = typeof ti === 'object' && 'npc' in ti && ti.npc === npc;
      if (st === 'offered' && 'npc' in q.giver && q.giver.npc === npc)
        out.push({
          rank: main ? 1 : 2,
          t: { quest: q.id, kind: 'offer', label, main, lines: spoken(q.offer), accept: q.accept_de ?? DEFAULT_ACCEPT, declinable: q.declinable ?? !main },
        });
      else if (st === 'ready' && atTurnin)
        out.push({ rank: 0, t: { quest: q.id, kind: 'turnin', label, main, lines: spoken(q.turnin_lines), history: spoken(q.history).slice(0, historyAtTurnin(q)) } });
      else if (st === 'active' && atTurnin && q.progress?.length) out.push({ rank: 3, t: { quest: q.id, kind: 'progress', label, main, lines: spoken(q.progress) } });
      // after a turn-in at this npc: the rest of the history, when the player wants it (§8.5.7)
      else if (st === 'done' && atTurnin && spoken(q.history).length > historyAtTurnin(q) && !this.progressOf(q.id)?.told && (!this.chapter || q.chapter === this.chapter))
        out.push({ rank: 4, t: { quest: q.id, kind: 'more', label: `Erzähl mehr: ${label}`, main, lines: spoken(q.history).slice(historyAtTurnin(q)) } });
    }
    return out.sort((a, b) => a.rank - b.rank).map((x) => x.t);
  }

  /** The glyph over an NPC's head. Shape-coded: ? (ready) · ! ringed (main offer) · ! · grey ? (active). */
  markFor(npc: string): GiverMark {
    let best: GiverMark = null;
    const rank = (m: GiverMark) => (m === 'ready' ? 4 : m === 'offer-main' ? 3 : m === 'offer' ? 2 : m === 'active' ? 1 : 0);
    for (const q of this.defs.values()) {
      const st = this.state(q.id);
      const ti = turninOf(q);
      const atTurnin = typeof ti === 'object' && 'npc' in ti && ti.npc === npc;
      let m: GiverMark = null;
      if (st === 'offered' && 'npc' in q.giver && q.giver.npc === npc) m = q.kind === 'main' ? 'offer-main' : 'offer';
      else if (st === 'ready' && atTurnin) m = 'ready';
      else if (st === 'active' && atTurnin) m = 'active';
      if (rank(m) > rank(best)) best = m;
    }
    return best;
  }

  /** Existing conversation topics that advance a currently open quest step. */
  talkObjectivesFor(npc: string): { chapter: string; topic: string }[] {
    return this.running().flatMap((q) => this.openObjectives(q).flatMap((o) =>
      o.type === 'talk' && o.npc === npc && o.topic ? [{ chapter: q.chapter, topic: o.topic }] : []));
  }

  /** Every NPC with a quest conversation in play (for the topic / marker sync). */
  npcs(): string[] {
    const s = new Set<string>();
    for (const q of this.defs.values()) {
      if ('npc' in q.giver) s.add(q.giver.npc);
      const ti = turninOf(q);
      if (typeof ti === 'object' && 'npc' in ti) s.add(ti.npc);
      for (const o of q.objectives) if (o.type === 'talk' && o.npc && o.topic) s.add(o.npc);
    }
    return [...s];
  }
}

/** Small seeded generator (mulberry32) for deterministic drop rolls. */
export function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
