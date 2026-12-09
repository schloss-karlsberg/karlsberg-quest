/**
 * Feature "quests" — quest givers, objectives, turn-in, the quest and Codex pages and the HUD tracker
 * (docs/ACTION-RPG.md §8–§9; ARCHITECTURE.md §12.1 "quests").
 *
 * Contract (src/systems/contracts.ts, "quests"): listens to quest:command (story), quest:accept /
 * decline / turnin / told (npc), enemy:killed, item:pickup, npc:talk, room:enter, clue:found,
 * echo:end, menagerie:calmed, item:use (and any event an `event` objective names), story:chapter,
 * chronik:open (→ opens Codex); emits quest:offered / accepted / progress / objective /
 * ready / completed / failed, npc:topics, npc:marker, npc:follow, codex:unlocked, and the requests
 * enemy:spawn / despawn, loot:place / clear, xp:grant, item:grant, skill:grant. Mirrors
 * `flags['quest.<id>']` (state) and `flags['quest.<id>.<objective>']` (count) for the story's
 * `quest` condition. The state machine is the pure ./logic.ts (tests/quests.test.ts).
 * State: `state.systems.quests` (QuestSlice, src/rpg/types.ts).
 */
import type { KqHooks } from '../../debug/hooks';
import '../contracts';
import './strings';
import './quests.css';
import type { GameContext } from '../../core/context';
import type { GameEvents } from '../../core/events';
import { defineSystem } from '../../core/systems';
import { t } from '../../i18n';
import { actionLabel, bannlichtKey, objectiveInputText } from '../../ui/actionLabel';
import { addPausePage, openPausePage, pausePageHandle, refreshPausePage } from '../../ui/pause-pages';
import { itemDef, ITEMS } from '../../rpg/items';
import type { GiverMark, ItemDef, QuestCard, QuestDef, QuestLine, QuestPlace, QuestSlice, QuestTopic } from '../../rpg/types';
import { acceptSound, objectiveSound, pageSound, readySound, tickSound, turninSound } from './audio';
import { Beacons, type BeaconSpec } from './beacons';
import { type HintContext, type WayDeps, type WayPoint, StallWatch, distanceText, hintFor, objectiveTarget, storyHint, storyMarkerRadius, storyStallHeld, targetVisible, whereText } from './wayfinding';
import { enemyDef } from '../../rpg/enemies';
import { combatRow } from './combatRule';
import { giverPlacedIn, loadBundledQuests, questsInPlay, sideQuestClosed } from './data';
import { loadBundledStories } from '../story/stories';
import type { ObjectiveState } from '../story/engine';
import { anchorInRange, inPlaceReturn, isReturnHold, shiftAnchor } from '../story/shiftAnchor';
import { Feed, RewardNotice, questBanner, Tracker, type RewardView, type TrackerQuest } from './hud';
import { Waymark } from '../../ui/waymark';
import { hideWhileQuiet } from '../../core/quiet';
import { focusFacts, focusNote, renderCodex, renderQuests, renderSets, type PageData } from './pages';
import { type QuestDefIn, type QuestPayout, QuestBook, createQuestSlice, giverId, historyAtTurnin, need, objectiveEvents, normaliseSlice, recordItemDeed, requiredFirst, spokenLines, turninOf } from './logic';
import { viaLine } from './stepText';
import { QuestRoute, questNavigation, RouteSearchBudget, WAYPOINT_RADIUS } from './routeLead';
import { coatApproach } from '../bleiche/layout';
import { EHRENHOF_COURTYARD, gardenApproach } from '../court/zones';
import { pointInRing } from '../../world/collision';

declare module '../../core/context' {
  interface GameContext {
    questRewardPending?: () => boolean;
    questReturnDeadline?: (chapter: string) => readonly QuestDef[];
    questClueActive?: (id: string) => boolean;
  }
}

declare module '../../core/state' {
  interface SystemStates {
    quests: QuestSlice;
  }
}

export interface QuestsHooks {
  /** The quest slice (deep copy). */
  state(): QuestSlice;
  /** Quest ids in play (test files only with ?storytest). */
  ids(): string[];
  offer(id: string): boolean;
  accept(id: string): boolean;
  progress(id: string, objective: string, n?: number): boolean;
  /** Force-complete (story `quest complete`): rewards now, from any state but done. */
  complete(id: string): boolean;
  /** Turn in a ready quest (as the conversation does): grants, history unlocks and payout notice. */
  turnin(id: string): boolean;
  reset(id: string): boolean;
  tracked(): string[];
  /** Quest topics / glyph for an NPC right now. */
  topics(npc: string): QuestTopic[];
  mark(npc: string): GiverMark;
  /** Reward card on screen. */
  reward(): boolean;
  /** Reward cards waiting for the centre slot (src/ui/cards.ts). */
  rewardPending(): number;
  beacons(): { id: string; alpha: number; lead?: boolean }[];
  /** The goal the HUD leads to (compass, waymark, Bussole): quest / objective / place. */
  lead(): { quest: string | null; objective: string | null; x: number | null; z: number | null; label: string } | null;
  /** The stall hint on screen (null: none). */
  hint(): string | null;
  /** Tests: let `seconds` pass without progress; returns the hint, if one came up. */
  stall(seconds: number): string | null;
  markers(): { id: string; kind: string; bearing: number }[];
}

declare module '../../debug/hooks' {
  interface KqHooks {
    quests?: QuestsHooks;
  }
}

export { createQuestSlice };

const OFFER_RANGE = 150;
const BANNER_START_GAP = 5;
const TRENCH_QUEST = 'q.k4.graeben';
const TRENCH_WARNING = 'laub.k4.graben.ambush';

interface TrenchGrace { x: number; z: number; rewardRead: boolean; warned: boolean; spawnAt?: number }
const BEACON_RANGE = 200;
/** A tracked side goal this close (m) gets its own silver waymark. */
const SIDE_MARK_RANGE = 90;

const PATROL_ROUTE_STEPS = new Set(['k2.allee', 'k2.reagieren', 'k2.leise', 'k2.lauf']);
const KARLSLUST_STEPS = new Map([
  ['k1.lichter', 'lichter'], ['k1.karlslust-retry', 'rondell'], ['k1.rondell', 'rondell'],
  ['k1.feuerwerk', 'rondell'], ['k1.seite', 'seite'],
]);
const PARFORCE_ROUTE_STEPS = new Set(['k2.jagd', 'k2.mauer', 'k2.parterre', 'k2.hang', 'k2.damm']);
const QUARRY_RETRY_STEPS = new Set(['k4.hof-retry']);
export const SCRIPTED_ROUTE_STEPS = new Map([
  ['q.k1.kleider', new Set(['k1.rock.abholen'])],
  ['q.k1.karlslust', new Set(['k1.karlslust-retry', 'k1.rondell', 'k1.flucht', 'k1.enge', 'k1.wasser'])],
  ['q.k2.spur', PATROL_ROUTE_STEPS],
  ['q.k2.parforce', PARFORCE_ROUTE_STEPS],
  ['q.k3.festsaal', new Set(['k3.festsaal', 'k3.hinaus', 'k3.garten'])],
  ['q.k4.steinplatz', QUARRY_RETRY_STEPS],
]);
const STORY_TRACKER_STEPS = new Set([
  'k1.rock.caught', 'k3.wahl', ...KARLSLUST_STEPS.keys(), ...[...SCRIPTED_ROUTE_STEPS.values()].flatMap((ids) => [...ids]),
]);

/** Rough reading time of a spoken line (game seconds). */
const lineSeconds = (s: string) => 1.6 + s.length * 0.055;

const SKILL_NAME: Record<string, string> = { relief: 'Relief-Blick', kartograf: 'Kartograf', baumeister: 'Baumeister', roentgen: 'Röntgenblick', spurenleser: 'Spurenleser' };

type CompassKind = 'obj' | 'offer' | 'offer-main' | 'ready';

/** The goal the HUD leads to (compass, waymark, Bussole, lead beam, stall hints). */
interface Lead {
  quest: QuestDefIn | null;
  obj: QuestDefIn['objectives'][number] | null;
  target: WayPoint | null;
  label: string;
  story?: ObjectiveState;
  movingGroup?: boolean;
  markerLabel?: string;
  shift?: boolean;
}

/** m: the waymark over an animal objective floats this much higher, so „36 m“ never sits on the deer (TASK-080). */
export const ANIMAL_MARK_LIFT = 1.5;

/** The waymark's label: the objective in a few words (up to the first colon or 46 characters). */
function shortLabel(s: string): string {
  const cut = s.split(/[:(·–]/)[0]!.trim() || s;
  return cut.length > 46 ? `${cut.slice(0, 44).trimEnd()} …` : cut;
}

/** Seconds without progress before a hint (docs/ACTION-RPG.md §8.3). */
export const STALL_SECONDS = 60;

interface QuestBannerView {
  id: string;
  el: HTMLElement;
  left: number;
}

class QuestRuntime {
  readonly book: QuestBook;
  readonly defs: Map<string, QuestDefIn>;
  private readonly objectiveRooms = new Map<string, string>();
  private readonly retired: Map<string, QuestDefIn>;
  readonly items: Map<string, ItemDef>;
  private readonly tracker = new Tracker();
  private readonly feed = new Feed();
  private readonly reward: RewardNotice;
  private readonly restoredPayouts: QuestPayout[] = [];
  private restoring = false;
  private payoutClue: string | undefined;
  private bannerGap = 0;
  private readonly bannerQ: { expires: number; side: boolean; make: () => QuestBannerView | null }[] = [];
  private banner: QuestBannerView | null = null;
  private readonly beacons: Beacons;
  private readonly sentTopics = new Map<string, string>();
  private readonly sentMarks = new Map<string, GiverMark>();
  private readonly compass = new Map<string, { kind: CompassKind; bearing: number }>();
  private readonly following = new Set<string>();
  private lead: Lead | null = null;
  /** Reuse the walking path for each visible lead as the player follows it. */
  private readonly routes = new Map<string, QuestRoute>();
  private routeSearchReady = true;
  private readonly routeBudget = new RouteSearchBudget();
  private routeTime = 0;
  private readonly startRouteSearch = () => {
    if (!this.routeSearchReady) return false;
    this.routeSearchReady = false;
    return true;
  };
  private leadDetour = false;
  private rawLead: Lead | null = null;
  private readonly stall = new StallWatch(STALL_SECONDS);
  private hintKey = '';
  private listeningTo: string | null = null;
  private hint: { quest: string; obj: string; text: string; touch: boolean; shift: string } | null = null;
  private shiftLabel = 'Q';
  private shiftSideQuests: TrackerQuest[] = [];
  private trenchGrace: TrenchGrace | null = null;
  private leadDist = '';
  /** What the tracker's lead line was last rendered from (quest / objective / label). */
  private leadKey = '';
  private bannlichtLabel = '';
  /**
   * A second, silver waymark over the nearest tracked side goal that is not the lead (playtest:
   * „Lichter am Weiher“ had a compass mark only; at night nobody found the Irrlichter).
   */
  private readonly sideMark = new Waymark();
  /** The tracked quest whose open goal zone the player stands in (it heads the tracker in a fight). */
  private here: string | null = null;
  private interest = new Set<string>();
  private readonly clueObjectives = new Map<string, (QuestPlace | undefined)[]>();
  private dirty = true;
  /** Set when a quest was accepted or an objective closed: saved actions settle next tick (Q-15). */
  private settle = false;
  private availIn = 0;
  private markIn = 0;
  private pending: { at: number; run: () => void }[] = [];
  private gameTime = 0;
  private readonly offs: (() => void)[] = [];

  constructor(private readonly ctx: GameContext) {
    const { quests, items, retired } = questsInPlay(loadBundledQuests(), ctx.params.has('storytest'));
    this.sideMark.el.dataset.testid = 'waymark-side';
    this.sideMark.el.classList.add('kq-wm-near');
    this.defs = quests;
    for (const quest of quests.values()) for (const objective of quest.objectives) {
      const where = objective.where;
      const room = objective.room ?? where?.room;
      if (where && room) this.objectiveRooms.set(`${where.era ?? quest.era}/${where.x}/${where.z}`, room);
    }
    this.retired = retired;
    this.items = items;
    const self = this;
    const stories = new Map(loadBundledStories().map(({ story }) => [story.chapter, story]));
    this.book = new QuestBook(this.defs, this.slice(), {
      get flags() {
        return ctx.state.mutable.flags;
      },
      get codex() {
        return ctx.state.mutable.codex.facts;
      },
      get menagerie() {
        return ctx.state.state.systems.menagerie;
      },
      emit: (n, p) => ctx.events.emit(n, p),
      now: () => ctx.state.state.meta.playSeconds,
      rng: Math.random,
      hasCalmed: (animal) => animal === 'cassowary' && ctx.state.state.systems.menagerie?.calmed?.includes('kasuar') === true,
      takenPickups: () => ctx.state.state.systems.progression?.taken ?? [],
      holdPayout: (id, held) => ctx.save.hold(`quest-payout:${id}`, held),
      sideClosed: (id) => {
        const story = ctx.state.state.systems.story;
        return sideQuestClosed(stories.get(story?.chapter ?? ''), story?.beat ?? null, id);
      },
      canOfferAtNpc: (npc, chapter) => {
        return giverPlacedIn(ctx.state.state.systems.npc?.placed?.[npc], chapter);
      },
    });
    ctx.questClueActive = (id) => {
      const p = ctx.player.position;
      return this.clueObjectives.get(id)?.some((where) => !where ||
        ((!where.era || where.era === ctx.era.current) && Math.hypot(p.x - where.x, p.z - where.z) <= (where.r ?? 6))) === true;
    };
    this.book.onChange = (why, checkpoint) => self.changed(why, checkpoint);

    // ---- DOM ------------------------------------------------------------------------------
    ctx.ui.hud.stack(this.tracker.el, 35);
    ctx.ui.hud.dock('feed', this.feed.el, 20);
    this.reward = new RewardNotice(ctx.ui.hud.noticeDock, ctx.ui.cards);
    ctx.questReturnDeadline = (chapter) => this.book.activePastSideQuests(chapter);
    ctx.questRewardPending = () => this.reward.open || this.reward.pending > 0;
    if (ctx.ui.cards) ctx.ui.cards.rewardWaiting = () => this.reward.ready;
    this.beacons = new Beacons((x, z) => ctx.world.heightAt(x, z));
    ctx.scene.add(this.beacons.group);
    // 'world:quiet' (the party): the objective beacons hide, the tracker and compass stay
    const quiet = hideWhileQuiet(ctx.events, this.beacons.group);
    this.offs.push(() => quiet.dispose());
    this.registerPages();

    // ---- events ---------------------------------------------------------------------------
    const ev = ctx.events;
    this.offs.push(
      ev.on('quest:command', ({ op, id, objective, n }) => {
        if (op === 'offer') this.book.offer(id);
        else if (op === 'start') this.book.accept(id);
        else if (op === 'progress' && objective) this.book.progress(id, objective, n ?? 1, true);
        else if (op === 'complete') this.book.complete(id, true);
        else if (op === 'fail') this.book.close(id);
        else if (op === 'reset') this.book.reset(id);
      }),
      // The slot stays taken through the blend back into the player's camera.
      ev.on('camera:override', ({ active }) => {
        const covered = active && !!ctx.cinematic?.cameraOwner;
        ctx.ui.hud.waymark.el.hidden = covered;
        this.sideMark.el.hidden = covered;
        quiet.set('cinematic-camera', covered);
      }),
      ev.on('quest:accept', ({ id }) => this.book.accept(id)),
      ev.on('quest:decline', () => (this.dirty = true)),
      // an objective's „Laterne anzünden (L)“ step leaves the line once it is done (R13-6)
      ev.on('lantern:toggle', () => (this.dirty = true)),
      ev.on('player:stance', () => (this.dirty = true)),
      ev.on('quest:told', ({ id }) => this.book.told(id)),
      ev.on('quest:turnin', ({ id }) => {
        this.book.complete(id);
        // An errand this hand-in unlocks is on offer at once, so the giver's conversation can lead
        // into it (npc handOver) instead of closing before the once-a-second offer check runs.
        this.offerAvailable();
      }),
      ev.on('story:cue', ({ id, data }) => {
        if (id !== 'quest:deadline-warning' || typeof data?.chapter !== 'string') return;
        const chapter = data.chapter;
        const flag = `quest.deadlineWarned.${chapter}`;
        if (ctx.state.state.flags[flag]) return;
        const count = this.book.activePastSideQuests(chapter).length;
        if (!count) return;
        ctx.state.mutable.flags[flag] = true;
        ctx.ui.toast(t('quest.deadline.warning', { count }), 6500, undefined, 'receipt');
      }),
      ev.on('story:chapter', ({ id, replay }) => {
        this.availIn = 0;
        this.book.startChapter(id, replay);
        const failed = this.book.dropEarlier(id);
        if (failed > 0) ctx.ui.toast(t(failed === 1 ? 'quest.deadline.failed.one' : 'quest.deadline.failed.many', { count: failed }), 5000, undefined, 'receipt');
        // the main quest on offer is the chapter's (renderTracker)
        this.dirty = true;
      }),
      ev.on('objective:set', () => { this.markIn = 0; this.dirty = true; }),
      ev.on('echo:start', ({ id }) => {
        this.listeningTo = id;
        if (this.lead?.obj?.clue !== id) return;
        this.hint = null;
        this.stall.reset();
        this.dirty = true;
      }),
      ev.on('echo:end', ({ id }) => {
        if (this.listeningTo === id) this.listeningTo = null;
      }),
      ev.on('clue:found', () => { this.markIn = 0; this.dirty = true; }),
      // What was just noted without a page is what the Codex shows first (its Chronik list).
      ev.on('chronik:noted', ({ id }) => {
        focusNote(id);
        refreshPausePage('codex');
      }),
      ev.on('enemy:spawned', () => { this.markIn = 0; }),
      ev.on('player:teleport', () => {
        this.resetRoutes();
        // „Die Markierung ist 60 m entfernt“ counted before a fade moved the player (R20-12)
        this.stall.reset();
        if (this.hint) {
          this.hint = null;
          this.dirty = true;
        }
      }),
      ev.on('era:change', () => {
        this.availIn = 0;
        this.resetRoutes();
        this.dirty = true;
      }),
      ev.on('story:beat', () => (this.availIn = 0)),
      ev.on('level:up', () => (this.availIn = 0)),
      ev.on('chronik:open', () => {
        focusFacts();
        openPausePage(ctx.ui.modals, 'codex');
      }),
      ev.on('game:start', ({ resumed }) => {
        if (resumed) this.presentRestoredPayouts();
        else this.restoredPayouts.length = 0;
      }),
      ev.on('save:loaded', () => {
        this.restore();
        this.presentRestoredPayouts();
      }),
      // a new game replaces the whole state: the book must follow the new slice, or it keeps
      // writing into the old one and nothing it records is saved any more
      // (a load too, at once: save:loaded reaches the story first, whose resume runs quest
      // commands that must land in the loaded slice, not in the one being replaced)
      ctx.state.subscribe((_s, reason) => {
        if (reason !== 'new' && reason !== 'replace' && reason !== 'load') return;
        this.clearBanner();
        // „Weiter“ reloads the slot that boot already recovered (and autosaved): keep its payouts.
        if (reason !== 'load' || !this.ctx.pause.reasons.has('title')) {
          this.restoredPayouts.length = 0;
          this.reward.clear();
        }
        this.restore();
        if (reason !== 'load') this.presentRestoredPayouts();
      }),
      ev.on('codex:unlocked', ({ factId }) => {
        const s = this.book.slice;
        if (!s.unseen.includes(factId)) s.unseen.push(factId);
        refreshPausePage('codex');
      }),
      ev.on('discovery:found', ({ title }) => this.feed.push(t('quest.discovery.feed', { title }), 'done')),
      // deeds: a thing taken in the world sets its flag (first taken wins)
      ev.on('item:pickup', ({ item }) => {
        const d = recordItemDeed(item, this.items.get(item), ctx.state.mutable.flags);
        if (!d) return;
        ctx.events.emit('quest:deed', { flag: d.flag, value: d.value, item });
      }),
      ev.on('enemy:killed', ({ kind }) => {
        this.markIn = 0;
        const b = (this.book.slice.bestiary ??= {});
        b[kind] = (b[kind] ?? 0) + 1;
      }),
      // own facts → HUD
      ev.on('quest:accepted', ({ id }) => {
        this.settle = true;
        this.onAccepted(id);
      }),
      ev.on('quest:progress', ({ id, objective, count, need: n }) => this.onProgress(id, objective, count, n)),
      ev.on('quest:objective', ({ id, objective }) => this.onObjective(id, objective)),
      ev.on('quest:ready', ({ id }) => this.onReady(id)),
      ev.on('quest:failed', ({ id }) => {
        const q = this.defs.get(id);
        if (q) this.feed.push(`${t('quest.failed')}: ${q.title_de}`, 'tick');
      }),
      ev.onAny((name, payload) => {
        if (!this.interest.has(name)) return;
        const previous = this.payoutClue;
        if (name === 'clue:found' || name === 'echo:end') this.payoutClue = (payload as GameEvents[typeof name]).id;
        try {
          this.book.handle(name, payload);
        } finally {
          this.payoutClue = previous;
        }
      }),
    );
    this.book.onPayout = (p) => {
      if (this.restoring) {
        // a title reload can recover the same payout again: present it once
        const i = this.restoredPayouts.findIndex((q) => q.id === p.id);
        if (i >= 0) this.restoredPayouts.splice(i, 1);
        this.restoredPayouts.push(p);
      }
      else this.presentPayout(p);
    };
    this.restore();
  }

  /** A good photo of this target exists (the photo system's save slice `systems.photo.good`). */
  private hasPhoto(id: string): boolean {
    const p = (this.ctx.state.state.systems as Record<string, unknown>).photo as { good?: unknown } | undefined;
    return Array.isArray(p?.good) && p.good.includes(id);
  }

  private settleKnown(): void {
    const { era, inventory, systems } = this.ctx.state.state;
    const group = systems.combat?.groups?.['k2.pikeur'];
    this.book.settleKnown((c) => inventory.clues.includes(c), (id) => this.hasPhoto(id), group && { group, era });
  }

  slice(): QuestSlice {
    return normaliseSlice(this.ctx.state.slice('quests', createQuestSlice));
  }

  private resetRoutes(): void {
    this.routes.clear();
    this.markIn = 0;
  }

  /** Load / init: slice → book, flag mirror, spawns and pickups re-declared, npc topics re-sent. */
  restore(): void {
    this.trenchGrace = null;
    this.resetRoutes();
    this.book.slice = this.slice();
    const { combat, progression, story } = this.ctx.state.state.systems;
    const chair = this.book.slice.quests['q.k3.lehnstuhl'];
    // The old Strohmann cutoff could fail an accepted escort in a save that is still in July.
    if (chair?.state === 'failed' && chair.reason === 'story' && story?.chapter === 'k3' &&
        this.ctx.state.state.flags['k3.fackel_gesehen'] && !this.book.env.sideClosed?.('q.k3.lehnstuhl')) {
      chair.state = 'active';
      delete chair.reason;
      this.book.track('q.k3.lehnstuhl');
    }
    this.book.mirror();
    this.book.reassert(combat, progression);
    this.restoring = true;
    try {
      this.settleKnown();
      this.book.reconcileDeadlines(this.chapter());
    } finally {
      this.restoring = false;
    }
    this.sentTopics.clear();
    this.sentMarks.clear();
    for (const npc of [...this.following]) this.ctx.events.emit('npc:follow', { npc, follow: false });
    this.following.clear();
    this.availIn = 0;
    this.changed('restore');
  }

  private changed(why: string, checkpoint = false): void {
    this.clueObjectives.clear();
    for (const q of this.book.running()) {
      for (const o of this.book.openObjectives(q)) {
        if (o.clue && (o.type === 'examine' || o.type === 'echo')) {
          const places = this.clueObjectives.get(o.clue) ?? [];
          places.push(o.where);
          this.clueObjectives.set(o.clue, places);
        }
      }
    }
    this.markIn = 0;
    this.dirty = true;
    // conversations read their topics at once (accept → progress topic in the same menu)
    this.syncNpcs();
    this.interest = this.computeInterest();
    this.syncFollow();
    // Save only on quest changes so a fresh boot leaves the save slot empty.
    // An objective completion, such as a long walk, is a checkpoint too.
    if (why !== 'restore') this.ctx.save.autosave(`quest-${why}`, checkpoint || why === 'accept' || why === 'complete' || why === 'fail');
  }

  private computeInterest(): Set<string> {
    const s = new Set<string>();
    for (const q of this.book.running())
      for (const o of this.book.openObjectives(q)) for (const name of objectiveEvents(o)) s.add(name);
    return s;
  }

  private syncNpcs(): void {
    for (const npc of this.book.npcs()) {
      const topics = this.book.topicsFor(npc).map((tp) => (tp.kind === 'offer' || tp.kind === 'turnin' ? { ...tp, card: this.card(tp.quest, tp.kind === 'turnin') } : tp));
      const objectives = this.book.talkObjectivesFor(npc);
      // the card's ticks are part of the key: a bonus done after the quest became ready shows on it
      const key = JSON.stringify([objectives, topics.map((x) => [x.quest, x.kind, x.card?.objectives.map((o) => (o.done ? 1 : 0)).join('') ?? '', x.card?.codex ?? 0])]);
      if (this.sentTopics.get(npc) !== key) {
        this.sentTopics.set(npc, key);
        this.ctx.events.emit('npc:topics', { npc, topics, objectives });
      }
      const mark = this.book.markFor(npc);
      if (this.sentMarks.get(npc) !== mark) {
        this.sentMarks.set(npc, mark);
        this.ctx.events.emit('npc:marker', { npc, mark });
      }
    }
  }

  private syncFollow(): void {
    const want = new Set<string>();
    for (const q of this.book.running()) for (const o of this.book.openObjectives(q)) if (o.type === 'escort' && o.npc) want.add(o.npc);
    for (const npc of want) if (!this.following.has(npc)) this.ctx.events.emit('npc:follow', { npc, follow: true });
    for (const npc of this.following) if (!want.has(npc)) this.ctx.events.emit('npc:follow', { npc, follow: false });
    this.following.clear();
    for (const n of want) this.following.add(n);
  }

  // ---- reactions (juice) --------------------------------------------------------------------

  private onAccepted(id: string): void {
    const q = this.defs.get(id);
    if (!q) return;
    acceptSound(this.ctx.audio);
    // Resolve the banner when the shared slot is free and the quest still applies.
    const first = q.objectives.find((o) => !o.optional && !o.hidden && !(o.after ?? []).length);
    const xp = this.book.slice.replay?.quests[id] ? 0 : q.rewards?.xp ?? 0;
    this.bannerQ.push({ expires: this.gameTime + 10, side: q.kind === 'side', make: () => {
      const state = this.book.state(id);
      if (state !== 'active' && state !== 'ready') return null;
      if (first && (this.book.objectiveDone(q, first) || this.clueAlreadyKnown(first))) return null;
      const current = this.primaryObjectives(q).find((objective) => !objective.hidden);
      const sub = current && current === first
        ? [objectiveInputText(current.text_de, this.shiftLabel, this.ctx.input), xp > 0 ? t('quest.xp', { n: xp }) : ''].filter(Boolean).join(' · ')
        : '';
      const el = questBanner(q.kind === 'main' ? t('quest.new') : t('quest.newSide'), q.title_de, q.kind === 'main', sub);
      return { id, el, left: sub ? 4.2 : 3.4 };
    } });
    // voice givers speak their request (the dialogue presenter queues it)
    // (they lose their point once the first step is done: "Geh zum Damm" while you stand on it)
    const until = {
      any: [
        ...(first ? [{ quest: { id, objective: first.id, gte: first.count ?? 1 } }] : []),
        { quest: { id, state: 'ready' } },
        { not: { quest: { id, state: 'active' } } },
      ],
    };
    // The gate briefing can wait if the papers are still attacking at the Bleiche.
    if ('voice' in q.giver) for (const [index, line] of q.offer.entries()) {
      // The stair warning expires with the Glutlinge. Laub can still tell the player where to go.
      const expiry = id === 'q.k3.festsaal' && index === 1
        ? { any: [...until.any, { quest: { id, objective: 'glut', gte: 4 } }] } : until;
      this.say(line, expiry, id === 'q.k1.ankunft');
    }
    this.dirty = true;
  }

  private onProgress(id: string, obj: string, count: number, n: number): void {
    const q = this.defs.get(id);
    const o = q?.objectives.find((x) => x.id === obj);
    if (!q || !o) return;
    // the step shows in the tracker line (counter + pulse), not as a toast each (playtest round 2:
    // four stacked toasts at a fight's end)
    if (count < n) tickSound(this.ctx.audio);
    this.dirty = true;
    // pulse after the tracker re-rendered
    queueMicrotask(() => {
      this.renderTracker();
      this.tracker.pulse(id, obj);
    });
  }

  private onObjective(id: string, obj: string): void {
    this.settle = true;
    const q = this.defs.get(id);
    const o = q?.objectives.find((x) => x.id === obj);
    if (!q || !o) return;
    objectiveSound(this.ctx.audio);
    const text = objectiveInputText(o.text_de, this.shiftLabel, this.ctx.input);
    this.feed.push(o.optional && o.bonus_xp ? `${text} · +${o.bonus_xp} EP` : text, 'done');
  }

  private onReady(id: string): void {
    const q = this.defs.get(id);
    if (!q) return;
    if (turninOf(q) === 'auto') return;
    readySound(this.ctx.audio);
    this.feed.push(t('quest.turnin.feed', { title: q.title_de }), 'ready', 4200);
  }

  /** Story clears its dialogue queue on start and load. Present recovered payouts after that. */
  private presentRestoredPayouts(): void {
    if (this.ctx.pause.reasons.has('title')) return;
    for (const p of this.restoredPayouts.splice(0)) this.presentPayout(p);
  }

  /** Queue the payout notice; voice or auto turn-ins also give a short spoken line. */
  private presentPayout(p: QuestPayout): void {
    const q = this.defs.get(p.id);
    if (!q) return;
    turninSound(this.ctx.audio, p.quiet);
    const ti = turninOf(q);
    const flags = this.ctx.state.state.flags;
    const hist = spokenLines(q.history, flags);
    const view: RewardView = {
      title: p.title,
      duringClimax: p.id === 'q.k4.stellen',
      ready: () => this.ctx.storySpeech?.payoutReady !== false && !this.ctx.storySpeech?.turninPending?.(p.id),
      xp: p.quiet ? 0 : p.xp,
      items: p.items.filter((i) => !p.itemNotes?.some((note) => note.item === i.item && note.bag === 'full'))
        .map((i) => ({ name: this.itemName(i.item), count: i.count })),
      itemNotes: p.itemNotes?.map(({ item, bag }) => {
        const name = this.itemName(item);
        if (bag === 'full') {
          const count = p.items.find((i) => i.item === item)?.count;
          return count ? `${name} ×${count} · Rest: Beutel voll` : `${name}: Beutel voll`;
        }
        const key = this.ctx.input.touchMode ? '' : ` (${actionLabel(this.ctx.input, 'inventory', 0, 'KeyI')})`;
        return `${name}: Im Beutel · Ausrüstung${key}`;
      }),
      codex: p.codex.length,
      skills: p.skills.map((s) => `${SKILL_NAME[s.id] ?? s.id} ${s.tier}`),
      // voices tell one line; the rest is in the quest log (an npc offers "Erzähl mehr")
      more: p.codex.length > 0 || ((ti === 'auto' || 'voice' in ti) && hist.length > historyAtTurnin(q)),
    };
    if (p.id === 'q.k4.steinplatz' && this.ctx.era.current === '1796' && this.book.state(TRENCH_QUEST) === 'hidden') {
      const { x, z } = this.ctx.player.position;
      const grace: TrenchGrace = { x, z, rewardRead: false, warned: false };
      this.trenchGrace = grace;
      view.onRead = () => { grace.rewardRead = true; };
    }
    this.reward.push(view);
    if (ti === 'auto' || 'voice' in ti) {
      // a turn-in moment, not a lecture (playtest round 3): the thanks (one line) and one history
      // line, held back while a fight is on (the presenter's lore rule)
      // Explicit voice hand-ins and Laub’s Abschied response speak before their payout.
      // Other automatic turn-in remarks describe a pickup or a destination and follow the payout.
      for (const l of spokenLines(q.turnin_lines, flags).slice(0, 1)) this.say(l, undefined, true, false, this.payoutClue, ti !== 'auto' || q.id === 'q.k2.warnung' ? q.id : undefined);
      for (const l of hist.slice(0, historyAtTurnin(q))) this.say(l, undefined, true, true, this.payoutClue);
    }
    this.dirty = true;
    refreshPausePage('quests');
    refreshPausePage('codex');
    refreshPausePage('sets');
  }

  /** The RPG quest card (offer / turn-in) the conversation draws. */
  card(id: string, turnin = false): QuestCard | undefined {
    const q = this.defs.get(id);
    if (!q) return undefined;
    const r = this.book.slice.replay?.quests[id] ? {} : q.rewards ?? {};
    const facts = new Set([...(q.history ?? []).map((l) => l.fact).filter((f): f is string => !!f), ...(r.codex ?? [])]);
    const receiver = turninOf(q);
    const g = turnin && typeof receiver === 'object'
      ? ('npc' in receiver ? receiver.npc : receiver.voice)
      : giverOf(q);
    return {
      title: q.title_de,
      giver: this.ctx.content.speakers.get(g)?.name_de ?? t('common.unknownPerson'),
      pitch: q.summary_de,
      main: q.kind === 'main',
      objectives: q.objectives
        .filter((o) => !o.hidden)
        .map((o) => ({ text: objectiveInputText(o.text_de, this.shiftLabel, this.ctx.input), optional: !!o.optional, need: need(o), done: turnin ? this.book.objectiveDone(q, o) : undefined })),
      xp: r.xp ?? 0,
      items: (r.items ?? []).map((i) => `${(i.count ?? 1) > 1 ? `${i.count}× ` : ''}${this.itemName(i.item)}`),
      skills: (r.skills ?? []).map((s) => `${SKILL_NAME[s.id] ?? s.id} ${s.tier}`),
      codex: [...facts].filter((f) => !this.ctx.state.state.codex.facts.includes(f)).length,
    };
  }

  private say(l: QuestLine, until?: unknown, lore = false, history = false, afterClueCard?: string, turninQuest?: string): void {
    this.ctx.events.emit('dialogue:say', {
      speaker: l.speaker, text: l.text, ms: Math.round(lineSeconds(l.text) * 1000), until, keep: true,
      lore: lore || undefined, history: history || undefined, turninQuest, ...(afterClueCard ? { afterClueCard } : {}),
    });
  }

  itemName(id: string): string {
    return this.items.get(id)?.name_de ?? itemDef(id)?.name_de ?? t('common.unknownItem');
  }

  // ---- per tick -----------------------------------------------------------------------------

  update(dt: number): void {
    const ctx = this.ctx;
    if (!ctx.pause.paused) this.gameTime += dt;
    if (this.pending.length && ctx.ui.modals.count === 0) {
      const due = this.pending.filter((p) => p.at <= this.gameTime);
      this.pending = this.pending.filter((p) => p.at > this.gameTime);
      for (const p of due) p.run();
    }
    const p = ctx.player.position;
    const room = String(ctx.state.state.flags['interior.room'] ?? '');
    if (this.settle) {
      this.settle = false;
      this.settleKnown();
    }
    this.book.tick(dt, { x: p.x, z: p.z, era: ctx.era.current, room }, (npc, to) => this.npcDistance(npc, to));
    this.book.chapter = this.chapter();
    this.tickTrenchGrace();
    if ((this.availIn -= dt) <= 0) this.offerAvailable();
    // The payout card and the quest banner count game time (src/ui/cards.ts): rendered frames do
    // not age them. The director holds the payout during a conversation.
    this.tickNotices(dt);
  }

  private offerAvailable(): void {
    this.availIn = 1;
    this.book.offerAvailable(this.chapter(), this.ctx.era.current, this.trenchGrace ? TRENCH_QUEST : undefined);
  }

  private tickTrenchGrace(): void {
    const grace = this.trenchGrace;
    if (!grace) return;
    const ctx = this.ctx;
    if (ctx.era.current !== '1796' || this.chapter() !== 'k4') {
      this.trenchGrace = null;
      return;
    }
    if (ctx.pause.paused || ctx.ui.modals.count > 0) return;
    const p = ctx.player.position;
    if (!grace.warned && (grace.rewardRead || Math.hypot(p.x - grace.x, p.z - grace.z) > 4)) {
      grace.warned = true;
      ctx.events.emit('dialogue:say', {
        id: TRENCH_WARNING, speaker: 'laub', text: t('quest.trenchWarning'), priority: 'now',
        until: { not: { era: '1796' } },
      });
    }
    if (grace.warned && grace.spawnAt === undefined && (!ctx.storySpeech || ctx.storySpeech.currentId === TRENCH_WARNING))
      grace.spawnAt = this.gameTime + 1;
    if (grace.spawnAt !== undefined && this.gameTime >= grace.spawnAt) {
      this.trenchGrace = null;
      this.availIn = 0;
    }
  }

  /** The payout card and the banner: `dt` of game time (none while paused). */
  private tickNotices(dt: number): void {
    if (!this.reward.open && !this.reward.pending && !this.banner && !this.bannerQ.length && this.bannerGap === 0) return;
    if (this.ctx.pause.paused) dt = 0;
    this.reward.tick(dt);
    this.tickBanner(dt);
  }

  private bleicheCaught(): boolean {
    return this.ctx.era.current === '1789' && this.ctx.state.state.systems.story?.objective?.id === 'k1.rock.caught' &&
      !this.ctx.state.state.flags['talked.k1.liese.rock'] && this.book.count('q.k1.kleider', 'bitte') === 0;
  }

  /** The clue can already be in the Chronik before the quest reconciles its receipt. */
  private clueAlreadyKnown(o: QuestDefIn['objectives'][number]): boolean {
    return !!o.clue && (o.type === 'examine' || o.type === 'echo') &&
      this.ctx.state.state.inventory.clues.includes(o.clue);
  }

  private primaryObjectives(q: QuestDefIn) {
    const open = this.book.openObjectives(q).filter((o) => !this.clueAlreadyKnown(o));
    const favour = q.id === 'q.k1.kleider' && open.find((o) => o.id === 'zettel');
    return favour ? [favour] : open.filter((o) => !o.optional);
  }

  private chapter(): string | null {
    const s = (this.ctx.state.state.systems as Record<string, unknown>).story as { active?: boolean; chapter?: string | null } | undefined;
    return s?.chapter ?? null;
  }

  private npcPlaced(npc: string): { x: number; z: number; era: string; room?: string } | null {
    const s = (this.ctx.state.state.systems as Record<string, unknown>).npc as { placed?: Record<string, { x: number; z: number; era: string; room?: string }> } | undefined;
    return s?.placed?.[npc] ?? null;
  }

  private npcDistance(npc: string, to?: { x: number; z: number; r?: number }): number {
    const n = this.npcPlaced(npc);
    if (!n || n.era !== this.ctx.era.current) return Infinity;
    if (to && Math.hypot(n.x - to.x, n.z - to.z) > (to.r ?? 6)) return Infinity;
    const p = this.ctx.player.position;
    return Math.hypot(p.x - n.x, p.z - n.z);
  }

  frame(dt: number): void {
    const ctx = this.ctx;
    const shift = actionLabel(ctx.input, 'shift', 0, 'KeyQ');
    if (shift !== this.shiftLabel) {
      this.shiftLabel = shift;
      this.dirty = true;
    }
    const bannlicht = ctx.input.touchMode
      ? t('quest.combat.bannlicht.touch')
      : t('quest.combat.bannlicht', { key: bannlichtKey(ctx.input) });
    if (bannlicht !== this.bannlichtLabel) {
      this.bannlichtLabel = bannlicht;
      this.dirty = true;
    }
    // Paused (a page, the menu): no game time passes, but the payout and banner still step aside.
    if (ctx.pause?.paused) this.tickNotices(0);
    const p = ctx.player.position;
    this.routeTime += dt;
    const refreshMarkers = (this.markIn -= dt) <= 0;
    if (refreshMarkers) {
      this.markIn = 0.1;
      this.routeSearchReady = true;
      this.routeBudget.beginFrame(this.routeTime);
      this.syncCompass();
      this.syncBeacons();
      this.stallTick(0.1);
      // the lead line's distance, refreshed with the markers (the tracker re-renders on change only)
      const tg = this.lead?.target ?? null;
      const ld = tg ? Math.hypot(tg.x - p.x, tg.z - p.z) : null;
      const dtxt = tg && ld !== null && ld >= Math.max(8, tg.r) ? distanceText(ld) : '';
      if (dtxt !== this.leadDist) {
        this.leadDist = dtxt;
        this.dirty = true;
      }
    }
    if (this.dirty) {
      this.dirty = false;
      this.renderTracker();
    }
    this.tracker.tick();
    this.beacons.frame(dt, p.x, p.z, ctx.settings.state.reducedMotion, ctx.camera.position.y);
    const canvas = ctx.renderer?.domElement;
    const cw = canvas?.clientWidth || window.innerWidth;
    const ch = canvas?.clientHeight || window.innerHeight;
    ctx.ui.hud.waymark.frame(Math.min(dt, 0.1), ctx.camera, p.x, p.z, cw, ch, ctx.combatTargetBar);
    this.sideMark.frame(Math.min(dt, 0.1), ctx.camera, p.x, p.z, cw, ch, ctx.combatTargetBar);
  }

  private bannerApplies(banner: QuestBannerView): boolean {
    const state = this.book.state(banner.id);
    return state === 'active' || state === 'ready';
  }

  private tickBanner(dt: number): void {
    this.bannerGap = Math.max(0, this.bannerGap - dt);
    if (!this.banner && !this.bannerQ.length) return;
    const { ui: { cards, hud }, pause } = this.ctx;
    const payout = this.reward.open;
    while (this.bannerQ[0] && this.bannerQ[0].expires < this.gameTime) this.bannerQ.shift();
    const held = pause.paused || this.bleicheCaught();
    if (this.banner) {
      if (!this.bannerApplies(this.banner)) {
        this.closeBanner();
        return;
      }
      const visible = !held && cards.claim('quest-banner') && !cards.held;
      this.banner.el.hidden = !visible;
      hud.questBannerVisible(visible);
      if (!visible) return;
      this.banner.left -= dt;
      if (this.banner.left <= 0) this.closeBanner();
      else if (this.banner.left <= 0.8) this.banner.el.classList.add('kqq-out');
    } else if (this.bannerQ.length && !held && !payout && cards.claim('quest-banner')) {
      while (!this.banner) {
        const side = this.bannerQ.findIndex((entry) => entry.side);
        const next = side < 0 && this.bannerGap === 0 && this.bannerQ.length ? 0 : side;
        if (next < 0) break;
        this.banner = this.bannerQ.splice(next, 1)[0]!.make();
      }
      if (!this.banner) {
        cards.release('quest-banner');
        return;
      }
      this.bannerGap = BANNER_START_GAP;
      hud.questBannerDock.append(this.banner.el);
      hud.questBannerVisible(true);
    }
  }

  private closeBanner(): void {
    if (!this.banner) return;
    this.banner.el.remove();
    this.banner = null;
    this.ctx.ui.hud.questBannerVisible(false);
    this.ctx.ui.cards.release('quest-banner');
  }

  private clearBanner(): void {
    this.bannerGap = 0;
    if (!this.banner && this.bannerQ.length === 0) return;
    this.bannerQ.length = 0;
    if (this.banner) this.closeBanner();
    else this.ctx.ui.cards?.release('quest-banner');
  }

  // ---- HUD ----------------------------------------------------------------------------------

  private dormantSideQuest(quest: QuestDefIn): TrackerQuest | null {
    if (quest.kind !== 'side' || this.ctx.era.current !== 'today' || !quest.era || quest.era === 'today') return null;
    if (this.primaryObjectives(quest).some((objective) => objective.where?.era === 'today')) return null;
    // a short date for a muted tracker row: the era label „9. Februar 1793, nachts“ is too long there
    const when = ({ '1793-02': 'Februar 1793', '1793-07': 'Juli 1793' } as Record<string, string>)[quest.era] ?? quest.era;
    return { id: quest.id, title: `${quest.title_de} (${when})`, main: false, ready: false, dormant: true, objectives: [] };
  }

  private renderTracker(): void {
    const list: TrackerQuest[] = [];
    let first = true;
    // no main quest runs: the main quest on offer heads the tracker (playtest round 10, F-30 /
    // F-41: between two main quests the tracker showed side quests only).
    // The offer leads when its giver is reachable in this era.
    const offer = this.book.mainOffer(this.chapter());
    const goal = this.ctx.state.state.systems.story?.objective;
    if (goal?.id === 'k4.horn' && goal.text) {
      list.push({ id: goal.id, title: goal.text, main: true, ready: false, objectives: [] });
      first = false;
    }
    const returning = this.lead?.shift ? this.lead : null;
    if (returning) {
      const text = objectiveInputText(this.rawLead?.label ?? returning.label, this.shiftLabel, this.ctx.input);
      const row = { id: 'shift', text, count: 0, need: 1, done: false, optional: false, lead: true, dist: this.leadDist };
      const quest = returning.quest;
      if (quest) list.push({ id: quest.id, title: quest.title_de, main: true, ready: false, objectives: [row] });
      this.showTracker([...list, ...this.shiftSideQuests]);
      return;
    }
    if (offer) {
      const g = giverId(offer);
      const name = this.ctx.content.speakers.get(g)?.name_de ?? t('common.unknownPerson');
      const lead = this.lead?.quest === offer ? this.lead : null;
      const text = objectiveInputText(lead?.label ?? t('quest.offerAt', { name }), this.shiftLabel, this.ctx.input);
      list.push({ id: offer.id, title: offer.title_de, main: !!lead, offer: true, ready: false, objectives: [{ id: 'offer', text, count: 0, need: 1, done: false, optional: false, lead: !!lead, dist: lead ? this.leadDist : undefined }] });
      first = false;
    }
    for (const id of this.book.tracked()) {
      const q = this.defs.get(id);
      if (!q) continue;
      const st = this.book.state(id);
      const dormant = this.dormantSideQuest(q);
      if (dormant) {
        list.push(dormant);
        continue;
      }
      const ready = st === 'ready';
      const ti = turninOf(q);
      const who = typeof ti === 'object' ? this.ctx.content.speakers.get('npc' in ti ? ti.npc : ti.voice)?.name_de ?? t('common.unknownPerson') : null;
      // A side quest's step in another era stays hidden while something here is still open. When it
      // is the only step left, it is shown (round 26: Gräben sat on a blank tracker row in 1796).
      const thisEra = (o: QuestDefIn['objectives'][number]) => q.kind === 'main' || !o.where?.era || o.where.era === this.ctx.era.current;
      const openHere = q.objectives.some((o) => thisEra(o) && this.book.objectiveActive(q, o) && !this.book.objectiveDone(q, o) && !(o.optional && o.noMarker));
      list.push({
        id,
        title: q.title_de,
        main: q.kind === 'main',
        ready,
        readyText: ready && who ? t('quest.readyAt', { name: who }) : undefined,
        // the running objectives (done ones keep their tick); once ready only the open bonus ones
        // (open required steps before open bonus rows: `requiredFirst`)
        objectives: requiredFirst(q.objectives
          .filter((o) => this.book.objectiveActive(q, o) && !(o.hidden && this.book.objectiveDone(q, o)))
          .filter((o) => !(o.optional && o.noMarker) && !this.clueAlreadyKnown(o) && (thisEra(o) || !openHere))
          .filter((o) => q.id !== 'q.k1.kleider' || this.lead?.quest !== q || this.lead.obj?.id !== 'zettel' || o.id === 'zettel')
          .filter((o) => !ready || (o.optional && !this.book.objectiveDone(q, o)))
          .map((o) => {
            const lead = this.lead?.quest === q && this.lead.obj === o;
            const scripted = lead && STORY_TRACKER_STEPS.has(this.lead?.story?.id ?? '');
            let text = scripted ? this.rawLead!.label : o.text_de;
            if (!thisEra(o) && o.where?.era === 'today' && !/heute/i.test(text)) text = `Heute: ${text}`;
            let bannFirst: string | undefined;
            let bannCompact: string | undefined;
            if (!scripted && o.type === 'kill' && !this.book.objectiveDone(q, o)) {
              const alone = q.objectives.filter((x) => x.type === 'kill' && x.enemy === o.enemy).length === 1;
              ({ text, bannFirst, bannCompact } = combatRow(text, o.enemy, this.bannlichtLabel, alone, text === o.text_de));
            }
            return { id: o.id, text: objectiveInputText(text, this.shiftLabel, this.ctx.input), bannFirst, bannCompact, count: this.book.count(id, o.id), need: need(o), done: this.book.objectiveDone(q, o), optional: !!o.optional, lead, dist: lead ? this.leadDist : undefined };
          })
          .filter((o) => o.text.trim() !== ''))
          // the focused (first) quest lists its objectives; the others only their next open one
          // (playtest: three quests ran 9+ lines into the vitals)
          .filter((o, _i, all) => first || (!o.done && o === all.find((x) => !x.done))),
        hint: this.hint?.quest === id ? this.hint.text : undefined,
        here: this.here === id || (id === 'q.k2.kisten' && this.lead?.quest === q),
        // the story's own step leads (its place, its words): say it under the quest's goal, unless
        // it only rewords that goal (a „Q …“ line the story shows above the tracker itself: story/objectives.ts)
        via: this.lead?.quest === q && !STORY_TRACKER_STEPS.has(this.lead.story?.id ?? '') &&
          viaLine(this.rawLead?.label ?? this.lead.label, this.lead.obj?.text_de) ? this.lead.label : undefined,
      });
      first = false;
    }
    // at most three blocks (the offer takes the place of the last side quest)
    this.showTracker(list);
  }

  private showTracker(list: TrackerQuest[]): void {
    const localKisten = this.lead?.quest?.id === 'q.k2.kisten'
      ? list.find(({ id }) => id === 'q.k2.kisten') : undefined;
    const visible = (localKisten ? [localKisten, ...list.filter((quest) => quest !== localKisten)] : list).slice(0, 3);
    if (!this.ctx.pause?.paused && this.ctx.ui.modals.count === 0) {
    }
    this.tracker.render(visible);
  }

  private bearing(x: number, z: number): number {
    const p = this.ctx.player.position;
    return ((Math.atan2(x - p.x, -(z - p.z)) * 180) / Math.PI + 360) % 360;
  }

  // ---- wayfinding (playtest 2026-11-19: "got stuck at the lake") ----------------------------

  private wayDeps(): WayDeps {
    const ctx = this.ctx;
    const p = ctx.player.position;
    return {
      era: ctx.era.current,
      player: { x: p.x, z: p.z },
      enemies: ctx.combatTargets?.(),
      clue: (id) => {
        const c = ctx.content.clues.get(id);
        if (!c) return null;
        return { x: c.where.x, z: c.where.z, r: c.where.radius, eras: Array.isArray(c.where.era) ? c.where.era : [c.where.era], scan: c.requires?.scanMode, anchor: c.where.anchor };
      },
      npc: (id) => this.npcPlaced(id),
      escortNear: (id) => ctx.npcEscortNear?.(id) ?? true,
      pickups: (quest, obj) => {
        const pr = (ctx.state.state.systems as Record<string, unknown>).progression as { placed?: Record<string, { x: number; z: number; era?: string }> } | undefined;
        const pre = `${quest}.${obj}.`;
        return Object.entries(pr?.placed ?? {})
          .filter(([id]) => id.startsWith(pre))
          .map(([, v]) => v);
      },
    };
  }

  /** Where an objective is now (null: nowhere to point, or not in this era / inside a room). */
  private targetOf(q: QuestDefIn, o: QuestDefIn['objectives'][number], deps = this.wayDeps()): WayPoint | null {
    const tg = objectiveTarget(q, o, deps);
    return targetVisible(tg, deps.era, q.era) ? tg : null;
  }

  private npcLead(q: QuestDefIn, npc: string, label: 'quest.offerAt' | 'quest.readyAt'): Lead | null {
    const n = this.npcPlaced(npc);
    if (!n || n.era !== this.ctx.era.current) return null;
    const name = this.ctx.content.speakers.get(npc)?.name_de ?? t('common.unknownPerson');
    return { quest: q, obj: null, target: { ...n, room: n.room ?? null, r: 2.5, kind: 'npc' }, label: t(label, { name }) };
  }

  /**
   * The goal the HUD leads to: the first tracked quest (main first) with an open objective that has
   * a place in this era; a ready quest leads to its turn-in npc. When the leading main quest has no
   * place to point at right now (a "Q halten" step), the story's own objective leads instead — never
   * a side quest over the main one (before, the compass pointed at the Kohlplatten).
   */
  private computeLead(): Lead | null {
    const deps = this.wayDeps();
    const tracked = this.book.tracked().map((id) => this.defs.get(id)).filter((q): q is QuestDefIn => !!q);
    const story = this.ctx.state.state.systems.story;
    const so = story?.objective;
    const flags = this.ctx.state.state.flags;
    const returning = inPlaceReturn(flags, this.ctx.era.current);
    if (returning?.point) {
      const label = t('quest.shiftToPresentAtMarker');
      const quest = tracked.find((q) => q.kind === 'main') ?? null;
      return { quest, obj: null, target: { ...returning.point, room: null, r: Math.min(6, returning.r), kind: 'zone' },
        label, story: { text: label, ...returning.point }, shift: true };
    }
    const anchor = deps.era === 'today' ? shiftAnchor(flags) : null;
    const toPast = anchor && anchor.to !== 'today' ? anchor : null;
    const timeInstruction = /\bQ\b/.test(so?.text ?? '');
    const holdToReturn = so ? isReturnHold(so.text) : false;
    const anchorLead = (): Lead | null => {
      if (!toPast) return null;
      const point = toPast.point;
      const label = so && point && timeInstruction && !holdToReturn &&
        so.x !== undefined && so.z !== undefined && anchorInRange(toPast, { x: so.x, z: so.z })
        ? so.text : t(point ? 'quest.shiftAtMarker' : 'quest.shiftHere');
      const quest = tracked.find((q) => q.kind === 'main' && q.era === toPast.to) ?? null;
      return { quest, obj: null, target: point ? { ...point, room: null, r: Math.min(6, toPast.r), kind: 'zone' } : null,
        label, story: { text: label, ...point }, shift: true };
    };
    // A return instruction and the Q action use the same anchor, including after a checkpoint
    // changes it. A hold in the past works from the player's current position.
    if (timeInstruction && !holdToReturn && toPast) return anchorLead();
    if (so && holdToReturn && deps.era !== 'today') {
      return { quest: null, obj: null, target: null, label: so.text, story: { text: so.text }, shift: true };
    }
    // The withdrawal instruction takes the coat row even if another main quest is tracked first.
    if (so && this.bleicheCaught()) {
      const quest = tracked.find((q) => q.id === 'q.k1.kleider');
      const obj = quest && this.book.openObjectives(quest).find((o) => o.id === 'rock');
      return obj && quest
        ? { quest, obj, target: null, label: so.text, story: so }
        : { quest: null, obj: null, target: null, label: so.text };
    }
    // „Der Gruppe folgen“: the tour walk leads to the group along its route, not to the next stop
    // (playtest 2026-11-28: walking at the stop's marker got the player stuck on a bank)
    const groupAt = so && typeof so.x === 'number' && typeof so.z === 'number' ? this.ctx.tourCrowd?.lead?.(so.x, so.z) ?? null : null;
    const storyRadius = storyMarkerRadius(story?.chapter, story?.beat, !!groupAt);
    const storyLead = (q: QuestDefIn | null, obj: Lead['obj']): Lead | null => {
      if (!so?.text || so.x === undefined || so.z === undefined) return null;
      // A checkpoint can send you back to a room whose quest visit was already counted.
      // Keep its storey when the story now supplies the coordinates.
      const room = so.id === 'k3.hinaus' ? null : this.objectiveRooms.get(`${deps.era}/${so.x}/${so.z}`);
      const target: WayPoint = { x: groupAt?.x ?? so.x, z: groupAt?.z ?? so.z, r: storyRadius, kind: 'zone', room };
      return { quest: q, obj, target, label: so.text, story: so, movingGroup: !!groupAt };
    };
    const chapter = this.chapter();
    // In the loading yard, keep the current fight or collection visible above the distant main lead.
    const kisten = tracked.find((quest) => quest.id === 'q.k2.kisten' && quest.era === deps.era);
    const yard = kisten?.objectives.find(({ id }) => id === 'hunde')?.where;
    if (kisten && yard && this.book.state(kisten.id) === 'active' &&
      Math.hypot(deps.player.x - yard.x, deps.player.z - yard.z) <= (yard.r ?? 6)) {
      const current = this.primaryObjectives(kisten)[0];
      const target = current && this.targetOf(kisten, current, deps);
      if (current && target) return { quest: kisten, obj: current, target, label: current.text_de };
    }
    const offer = this.book.mainOffer(chapter);
    if (offer && offer.chapter === chapter && 'npc' in offer.giver && !timeInstruction) {
      // The scripted approach and Soll’s offer describe the same stop.
      if (offer.id === 'q.k4.baumagazin' && so?.id === 'k4.baumagazin') {
        const approach = storyLead(offer, null);
        if (approach) return approach;
      }
      const at = this.npcLead(offer, offer.giver.npc, 'quest.offerAt');
      if (at) {
        if (so?.id === 'k1.registratur' && offer.id === 'q.k1.registratur' && at.target?.room !== this.ctx.state.state.flags['interior.room']) {
          return { ...at, label: so.text, story: so };
        }
        return at;
      }
      if (toPast && offer.era === toPast.to) return anchorLead();
    }
    for (const q of tracked) {
      // the story's own line (the main path between two main quests: „VAT (3): die Kante im Wald
      // ansehen“) comes before any side quest
      if (q.kind !== 'main') {
        const sl = storyLead(null, null);
        if (sl) return sl;
      }
      const st = this.book.state(q.id);
      if (st === 'ready') {
        const ti = turninOf(q);
        if (typeof ti === 'object' && 'npc' in ti) {
          const at = this.npcLead(q, ti.npc, 'quest.readyAt');
          if (at) return at;
          if (toPast && q.era === toPast.to) return anchorLead();
        }
        continue;
      }
      if (st !== 'active') continue;
      const open = this.primaryObjectives(q);
      // A retry or old save can leave the Rund and Bären counts open after the story moved on.
      const storyStep = q.id === 'q.k1.karlslust' && so?.id ? KARLSLUST_STEPS.get(so.id) : undefined;
      const storyObjective = storyStep && open.find((o) => o.id === storyStep);
      const current = storyObjective ? [storyObjective] : open;
      const first = current[0];
      if (first?.type === 'kill') {
        const living = this.targetOf(q, first, deps);
        if (living?.liveEnemy) return { quest: q, obj: first, target: living, label: first.text_de };
      }
      if (q.id === 'q.k3.festsaal' && so?.id === 'k3.wahl' && first?.id === 'wahl') {
        return { quest: q, obj: first, target: null, label: so.text, story: so };
      }
      if (so?.id && SCRIPTED_ROUTE_STEPS.get(q.id)?.has(so.id)) {
        const step = storyLead(q, first ?? null);
        if (step) return step;
      }
      for (const o of current) {
        const tg = this.targetOf(q, o, deps);
        if (tg) {
          if (q.kind === 'main' && tg.anyEra && toPast && (tg.era ?? q.era) === toPast.to) return anchorLead();
          return { quest: q, obj: o, target: tg, label: o.text_de };
        }
      }
      if (toPast && q.era === toPast.to && open.some((o) => o.type === 'escort')) return anchorLead();
      if (q.kind === 'main') {
        // the main quest's step has no place now: the story's line (if it has one) leads
        if (toPast && (q.era === toPast.to || open.some((o) => objectiveTarget(q, o, deps)?.era === toPast.to))) {
          return anchorLead();
        }
        return storyLead(q, open[0] ?? null) ?? { quest: q, obj: open[0] ?? null, target: null, label: open[0]?.text_de ?? q.title_de };
      }
    }
    return storyLead(null, null);
  }

  /** Door/stair transitions first, then a clear straight leg to that transition or the objective. */
  private navigate(lead: Lead, key: string): Lead {
    const { world: w, player, era } = this.ctx;
    if (!lead.target || lead.target.engaged || !w.water || lead.movingGroup) return lead;
    const drive = lead.obj?.event === 'hunt:goal' && lead.obj.match?.mode === 'drive'
      ? this.ctx.huntDriveWaypoint?.() : null;
    const p = player.position;
    // Leave the apple avenue before turning up the outer side of the sentries.
    const frost = (lead.story?.id === 'k2.leise' || lead.story?.id === 'k2.lauf') && p.z > -569
      ? (p.x > 1466 && p.z > -554 ? { x: 1460, z: -542, r: 6 } : { x: 1456, z: -573, r: 6 })
      : null;
    // The pack treats increasing distance to its active waypoint as retreat. Show this same
    // waypoint on the compass and in the world, retaining the final destination for the map.
    const coat = era.current === '1789' && (lead.story?.id === 'k1.ankunft' || lead.story?.id === 'k1.rock' ||
      (lead.quest?.id === 'q.k1.kleider' && lead.obj?.id === 'rock'))
      ? coatApproach(p.x, p.z) : null;
    // The July vestibule is burning: walk back out through the Durchfahrt and round the palace.
    const garden = era.current === '1793-07' && lead.story?.id === 'k3.garten' && !lead.target.room
      ? gardenApproach(p.x, p.z) : null;
    const via = drive ?? frost ?? coat ?? garden;
    const tg = via ? { ...lead.target, ...via } : lead.target;
    const markerLabel = drive ? t('quest.driveVia') : frost ? t('quest.frostVia') : coat ? t('quest.coatVia')
      : garden ? t('quest.gardenVia') : t('quest.viaPath', { label: lead.label });
    if (player.flying) return via ? { ...lead, target: tg, markerLabel } : lead;
    // Once the shift is actionable, guidance resolves straight to the same anchor as Q.
    if (lead.shift) {
      const anchor = shiftAnchor(this.ctx.state.state.flags);
      if (anchor && anchorInRange(anchor, player.position)) return lead;
    }
    let route = this.routes.get(key);
    if (!route) this.routes.set(key, route = new QuestRoute());
    // Before inspection, any route through the courtyard sends the player back out.
    const avoidCourt = tg.room === null && lead.obj?.event === 'court:admitted'
      ? (x: number, z: number) => pointInRing(x, z, EHRENHOF_COURTYARD) : undefined;
    const nav = questNavigation(route, w, player.position, tg, era.current, this.routeTime, this.startRouteSearch, avoidCourt, this.routeBudget);
    if (nav.kind === 'goal') {
      const room = tg.room && w.roomAnchor?.(tg.room);
      if (room && w.spaceAt && w.spaceAt(p.x, p.z, p.y) !== w.spaceAt(room.x, room.z, room.y)) {
        // A closed route must not point through the floor at the destination.
        return { ...lead, target: null };
      }
      return via || nav.waypointLabel ? { ...lead, target: tg, markerLabel } : lead;
    }
    const { point, kind, y } = nav;
    return {
      ...lead,
      target: { ...tg, x: point.x, z: point.z, r: WAYPOINT_RADIUS, kind: 'zone', mark: { x: point.x, y, z: point.z } },
      ...(avoidCourt ? { label: t('quest.viaGate') } : {
        markerLabel: t(kind === 'door' ? 'quest.viaInner' : kind === 'entrance' ? 'quest.viaDoor' : 'quest.viaPath', { label: lead.label }),
      }),
    };
  }

  private syncCompass(): void {
    const ctx = this.ctx;
    const want = new Map<string, { kind: CompassKind; x: number; z: number; dist?: number; edge?: boolean }>();
    const era = ctx.era.current;
    const p = ctx.player.position;
    const lead0 = this.computeLead();
    this.rawLead = lead0;
    const routed = lead0 && this.navigate(lead0, 'main');
    const lead = routed && { ...routed, label: objectiveInputText(routed.label, this.shiftLabel, ctx.input) };
    const detour = !!lead?.target && lead.target !== lead0?.target;
    if (detour !== this.leadDetour || (detour && (lead.target?.x !== this.lead?.target?.x || lead.target?.z !== this.lead?.target?.z))) {
      this.stall.reset();
      this.hint = null;
      this.dirty = true;
    }
    this.lead = lead;
    this.leadDetour = detour;
    // the tracker's „→“ line reads the lead, which can change without a quest event
    const leadKey = lead0 ? `${lead0.quest?.id ?? ''}/${lead0.obj?.id ?? ''}/${lead?.label}` : '';
    if (leadKey !== this.leadKey) {
      this.leadKey = leadKey;
      this.dirty = true;
    }
    if (lead?.target) want.set('kqq:obj', { kind: 'obj', x: lead.target.x, z: lead.target.z, dist: Math.hypot(lead.target.x - p.x, lead.target.z - p.z), edge: true });
    const tx = lead?.target ?? null;
    ctx.ui.hud.questLead = lead && { ...lead, destination: lead0?.target, tracker: !!lead.quest || lead.story?.id === 'k4.horn', shift: !!lead.shift };
    const tel = this.tracker.el;
    if (tx) {
      tel.dataset.tx = String(Math.round(tx.x * 10) / 10);
      tel.dataset.tz = String(Math.round(tx.z * 10) / 10);
    } else {
      delete tel.dataset.tx;
      delete tel.dataset.tz;
    }
    // the world waymark: a glowing diamond with the distance over the lead goal
    // also in the air: the Geisterblick is for finding the way (playtest: flying, only the compass
    // said where to go)
    if (lead?.target) {
      const mk = lead.target.mark;
      const label = shortLabel(lead.markerLabel ? objectiveInputText(lead.markerLabel, this.shiftLabel, ctx.input) : lead.label);
      ctx.ui.hud.waymark.set({ x: mk?.x ?? lead.target.x, y: mk?.y ?? ctx.world.heightAt(lead.target.x, lead.target.z), z: mk?.z ?? lead.target.z, r: lead.target.r, label, kind: lead.target.kind, main: lead.quest?.kind !== 'side', combatEnemy: lead.target.combatEnemy, ...(lead.story?.animal ? { lift: ANIMAL_MARK_LIFT } : {}) });
    } else ctx.ui.hud.waymark.set(null);
    // every other tracked quest keeps a (non-edge) compass mark too: a tracked side quest with no
    // marker at all read as "Wird verfolgt" and nowhere to go (playtest: the Irrlichter at the lake)
    const deps = this.wayDeps();
    const sideQuests: TrackerQuest[] = [];
    const sideGoals = [];
    if (lead?.shift) {
      for (const q of this.book.running()) {
        if (q.kind !== 'side') continue;
        const ready = this.book.state(q.id) === 'ready';
        const turnin = turninOf(q);
        const handIn = ready && typeof turnin === 'object' && 'npc' in turnin
          ? this.npcLead(q, turnin.npc, 'quest.readyAt') : null;
        const open = ready ? [] : this.primaryObjectives(q)
          .filter((objective) => !objective.where?.era || objective.where.era === era);
        const first = open.map((objective) => ({ objective, target: this.targetOf(q, objective, deps) }))
          .find((entry) => entry.target);
        const target = handIn?.target ?? first?.target;
        // a side quest of another era stays listed, muted with its short date (dormantSideQuest)
        const dormant = this.dormantSideQuest(q);
        if (!target && q.era !== era && !dormant) continue;
        const next = first?.objective ?? open[0];
        const objectives = next ? [{
          id: next.id, text: objectiveInputText(next.text_de, this.shiftLabel, ctx.input),
          count: this.book.count(q.id, next.id), need: need(next), done: false, optional: !!next.optional,
        } satisfies TrackerQuest['objectives'][number]] : [];
        sideQuests.push(dormant ?? { id: q.id, title: q.title_de, main: false, ready, readyText: handIn?.label, objectives });
        if (target) sideGoals.push({ x: target.x, z: target.z, text: q.title_de });
      }
    }
    if (sideQuests.length !== this.shiftSideQuests.length || sideQuests.some((q, index) => {
      const previous = this.shiftSideQuests[index];
      return q.id !== previous?.id || q.readyText !== previous.readyText || q.objectives[0]?.id !== previous.objectives[0]?.id;
    })) this.dirty = true;
    this.shiftSideQuests = sideQuests;
    ctx.ui.hud.questSideGoals = sideGoals;
    let side: (WayPoint & { d: number; label: string }) | null = null;
    let here: string | null = null;
    for (const id of this.book.tracked()) {
      const q = this.defs.get(id);
      if (!q || this.book.state(q.id) !== 'active') continue;
      if (lead?.shift && q.kind === 'main') continue;
      for (const o of this.primaryObjectives(q)) {
        const tg = this.targetOf(q, o, deps);
        if (!tg) continue;
        const d = Math.hypot(tg.x - p.x, tg.z - p.z);
        if (!here && d <= Math.max(tg.r, 12) + 6) here = q.id;
        if (q === lead?.quest) break;
        const routed = this.navigate({ quest: q, obj: o, target: tg, label: o.text_de }, `${q.id}.${o.id}`);
        const next = routed.target;
        if (next) {
          want.set(`kqq:trk:${q.id}`, { kind: 'obj', x: next.x, z: next.z, dist: Math.hypot(next.x - p.x, next.z - p.z) });
          if (d < SIDE_MARK_RANGE && (!side || d < side.d) && !(lead?.target && Math.hypot(lead.target.x - next.x, lead.target.z - next.z) < 4)) side = { ...next, d, label: routed.label };
        }
        break;
      }
    }
    if (here !== this.here) {
      this.here = here;
      this.dirty = true;
    }
    this.sideMark.set(side ? { x: side.x, y: side.mark?.y ?? ctx.world.heightAt(side.x, side.z), z: side.z, r: side.r,
      label: shortLabel(objectiveInputText(side.label, this.shiftLabel, ctx.input)), kind: side.kind, main: false, combatEnemy: side.combatEnemy } : null);
    if (!this.sideMark.el.isConnected) ctx.ui.hud.waymark.el.parentElement?.append(this.sideMark.el);
    for (const npc of this.book.npcs()) {
      const mark = this.book.markFor(npc);
      if (mark !== 'offer' && mark !== 'offer-main' && mark !== 'ready') continue;
      const n = this.npcPlaced(npc);
      if (!n || n.era !== era) continue;
      if (mark !== 'ready' && Math.hypot(p.x - n.x, p.z - n.z) > OFFER_RANGE) continue;
      const next = this.navigate({ quest: null, obj: null, target: { ...n, room: n.room ?? null, r: 2, kind: 'npc' }, label: '' }, npc).target;
      if (next) want.set(`kqq:npc:${npc}`, { kind: mark, x: next.x, z: next.z });
    }
    for (const id of [...this.compass.keys()])
      if (!want.has(id)) {
        ctx.ui.hud.setMarker(id, null);
        this.compass.delete(id);
      }
    const colour: Record<CompassKind, string> = { obj: '#f2d58a', offer: '#f2c14e', 'offer-main': '#ffd66b', ready: '#ffe08a' };
    for (const [id, w] of want) {
      const b = this.bearing(w.x, w.z);
      ctx.ui.hud.setMarker(id, b, colour[w.kind], { dist: w.dist, edge: w.edge, kind: w.kind });
      this.compass.set(id, { kind: w.kind, bearing: b });
    }
  }

  private syncBeacons(): void {
    const ctx = this.ctx;
    const era = ctx.era.current;
    const p = ctx.player.position;
    const deps = this.wayDeps();
    const lead = this.lead;
    const specs: BeaconSpec[] = [];
    for (const q of this.book.running()) {
      if (this.book.state(q.id) !== 'active') continue;
      if (lead?.shift && q.kind === 'main') continue;
      for (const o of this.book.openObjectives(q)) {
        if (this.clueAlreadyKnown(o)) continue;
        if (STORY_TRACKER_STEPS.has(lead?.story?.id ?? '') && lead?.quest === q && lead.obj === o) continue;
        const tg = this.targetOf(q, o, deps);
        if (!tg) continue;
        const isLead = this.rawLead?.obj === o && this.rawLead.quest === q && this.rawLead.target?.x === tg.x && this.rawLead.target?.z === tg.z;
        if (isLead) {
          const next = lead?.target;
          if (next) specs.push({ id: `${q.id}.${o.id}`, x: next.x, z: next.z, r: next.r, y: next.mark?.y, era, lead: true });
          continue;
        }
        if (q === lead?.quest && q.id === 'q.k1.kleider' && lead.obj?.id === 'zettel') continue;
        if (Math.hypot(p.x - tg.x, p.z - tg.z) > BEACON_RANGE + 30) continue;
        const next = this.navigate({ quest: q, obj: o, target: tg, label: o.text_de }, `${q.id}.${o.id}`).target;
        if (next) specs.push({ id: `${q.id}.${o.id}`, x: next.x, z: next.z, r: next.r, y: next.mark?.y, era, lead: false });
      }
    }
    // A story objective or ready turn-in can lead without an open quest objective at that place.
    if (lead?.target && (lead.target.kind !== 'npc' || this.leadDetour) && !specs.some((x) => x.lead)) specs.push({ id: 'kqq:lead', x: lead.target.x, z: lead.target.z, r: lead.target.r, y: lead.target.mark?.y, era, lead: true });
    this.beacons.sync(specs);
  }

  /**
   * No progress for a minute (no count change, not getting closer to the marker; fights,
   * conversations and modals stop the clock): a concrete hint under the lead objective in the
   * tracker, and a short toast.
   */
  private stallTick(dt: number): void {
    const ctx = this.ctx;
    const lead = this.lead;
    const o = lead?.obj ?? null;
    const q = lead?.quest ?? null;
    // a quest step, or (no quest objective leads) the story's own line
    const instruction = ctx.state.state.systems.story?.objective;
    const instructed = !!instruction?.text && !lead?.target && lead?.label === instruction.text;
    const key = instructed ? '' : q && o ? `${q.id}/${o.id}/${this.book.count(q.id, o.id)}/${ctx.era.current}` : lead?.target ? `story/${this.rawLead?.label ?? lead.label}` : '';
    const p = ctx.player.position;
    const d = lead?.target ? Math.hypot(lead.target.x - p.x, lead.target.z - p.z) : null;
    const listening = this.listeningTo !== null && o?.clue === this.listeningTo;
    const held = listening || (!(q && o) && !this.leadDetour && !!lead?.target && storyStallHeld(lead.target, p)) || ctx.ui.modals.count > 0 || ctx.ui.hud.acting('combat') || (typeof document !== 'undefined' && !!document.querySelector('.kqs-dlg.kqs-show'));
    if (key !== this.hintKey) {
      this.hintKey = key;
      if (this.hint) {
        this.hint = null;
        this.dirty = true;
      }
    }
    const due = this.stall.tick(held ? 0 : dt, key, d);
    const touch = ctx.input.touchMode;
    if (!lead || (!due && (!this.hint || (this.hint.touch === touch && this.hint.shift === this.shiftLabel)))) return;
    const text = this.leadDetour && lead.target
      ? t('quest.detourHint', { where: whereText(lead.target, p) })
      : q && o
        ? objectiveInputText(hintFor(o, this.hintContext(q, o, lead.target)), this.shiftLabel, ctx.input)
        : storyHint(objectiveInputText(this.rawLead?.label ?? lead.label, this.shiftLabel, this.ctx.input), lead.target, p);
    this.hint = { quest: q?.id ?? '', obj: o?.id ?? '', text, touch, shift: this.shiftLabel };
    this.dirty = true;
    if (!due) return;
    const valid = () => this.hintKey === key && this.hint !== null;
    ctx.ui.toast(`${t('quest.hint')} ${text}`, 7000, () =>
      this.hintKey === key && this.hint ? `${t('quest.hint')} ${this.hint.text}` : null, undefined, valid);
    ctx.events.emit('quest:hint', { id: q?.id ?? '', objective: o?.id ?? '', text });
  }

  private hintContext(q: QuestDefIn, o: QuestDefIn['objectives'][number], target: WayPoint | null): HintContext {
    const ctx = this.ctx;
    const p = ctx.player.position;
    const clue = o.clue ? ctx.content.clues.get(o.clue) : undefined;
    // the place lies in another era (a goal in 1789 seen from today): say "Q"
    const tg = objectiveTarget(q, o, this.wayDeps());
    const otherEra = (!target || target.anyEra) && tg?.era && tg.era !== ctx.era.current && !tg.room ? tg.era : null;
    return {
      target,
      otherEra,
      currentEra: ctx.era.current,
      touch: ctx.input.touchMode,
      shiftLabel: this.shiftLabel,
      player: { x: p.x, z: p.z },
      scan: clue?.requires?.scanMode,
      npcName: o.npc ? (ctx.content.speakers.get(o.npc)?.name_de ?? t('common.unknownPerson')) : undefined,
      itemName: o.item ? this.itemName(o.item) : undefined,
      needsBann: !!(o.enemy && enemyDef(o.enemy)?.needsBann),
    };
  }

  /** The current hint (tests): null until the player stalled. */
  hintNow(): string | null {
    return this.hint?.text ?? null;
  }

  // ---- pause pages ------------------------------------------------------------------------------

  private registerPages(): void {
    const ctx = this.ctx;
    const book = this.book;
    const logQuests = () => [...this.defs.values(), ...[...this.retired.values()].filter((q) => {
      const status = book.state(q.id);
      return status === 'done' || status === 'failed';
    })];
    const data: PageData = {
      ctx,
      quests: logQuests,
      progress: (id) => book.progressOf(id),
      count: (id, o) => book.count(id, o),
      objectiveVisible: (q, o) => {
        const ob = q.objectives.find((x) => x.id === o);
        return !!ob && book.objectiveActive(q, ob);
      },
      tracked: () => book.tracked(),
      track: (id, on) => {
        book.track(id, on);
        this.dirty = true;
      },
      item: (id) => this.items.get(id) ?? itemDef(id),
      questItems: () => [...ITEMS.filter((i) => !!i.set), ...this.items.values()],
      owned: (id) => {
        const pr = (ctx.state.state.systems as Record<string, unknown>).progression as { inventory?: Record<string, number> } | undefined;
        return pr?.inventory?.[id] ?? 0;
      },
      unseen: () => book.slice.unseen,
      seen: (id) => {
        const s = book.slice;
        const i = s.unseen.indexOf(id);
        if (i >= 0) s.unseen.splice(i, 1);
      },
      bestiary: () => book.slice.bestiary ?? {},
      speaker: (id) => ctx.content.speakers.get(id)?.name_de ?? t('common.unknownPerson'),
      giverPlace: (q) => {
        const giver = ctx.state.state.systems.npc?.placed?.[giverId(q)];
        if (!giver) return null;
        const room = giver.room && ctx.data.rooms?.find((r) => r.roomId === giver.room || r.id === giver.room);
        if (room) return room.name_de;
        let closest: { name: string; distance: number } | null = null;
        for (const point of ctx.data.pois ?? []) {
          const distance = Math.hypot(point.x - giver.x, point.z - giver.z);
          if (!closest || distance < closest.distance) closest = { name: point.name_de, distance };
        }
        return closest?.name ?? null;
      },
      storyStep: () => {
        const so = (ctx.state.state.systems as Record<string, unknown>).story as { objective?: { text?: string | null } | null } | undefined;
        return so?.objective?.text || null;
      },
    };
    const opened = () => pageSound(ctx.audio);
    const codexUnseen = () => book.slice.unseen.filter((x) => !x.startsWith('q:') && ctx.state.state.codex.facts.includes(x)).length;
    addPausePage({ id: 'quests', label: t('page.quests'), order: 10, opened, hide: () => { this.dirty = true; }, render: (el) => renderQuests(el, data), badge: () => logQuests().filter((q) => book.slice.unseen.includes(`q:${q.id}`)).length });
    addPausePage({
      id: 'codex', label: t('page.codex'), order: 20, render: (el) => renderCodex(el, data), badge: codexUnseen,
      opened: () => {
        opened();
        ctx.events.emit('chronik:opened', { caseId: null });
      },
      hide: () => ctx.events.emit('chronik:closed', {}),
    });
    addPausePage({ id: 'sets', label: t('page.sets'), order: 30, opened, render: (el) => renderSets(el, data) });
  }

  hooks(): QuestsHooks {
    const b = this.book;
    return {
      state: () => structuredClone(b.slice),
      ids: () => [...this.defs.keys()],
      offer: (id) => b.offer(id),
      accept: (id) => b.accept(id),
      progress: (id, o, n) => b.progress(id, o, n ?? 1, true),
      complete: (id) => !!b.complete(id, true),
      turnin: (id) => !!b.complete(id),
      reset: (id) => b.reset(id),
      tracked: () => b.tracked(),
      topics: (npc) => b.topicsFor(npc),
      mark: (npc) => b.markFor(npc),
      reward: () => this.reward.open,
      rewardPending: () => this.reward.pending,
      beacons: () => this.beacons.state(),
      lead: () => {
        const l = this.lead;
        return l ? { quest: l.quest?.id ?? null, objective: l.obj?.id ?? null, x: l.target?.x ?? null, z: l.target?.z ?? null, label: l.label } : null;
      },
      hint: () => this.hintNow(),
      stall: (seconds) => {
        // tests: pretend the player stood still for `seconds`
        this.stallTick(seconds);
        this.renderTracker();
        return this.hintNow();
      },
      markers: () => [...this.compass.entries()].map(([id, m]) => ({ id, kind: m.kind, bearing: Math.round(m.bearing) })),
    };
  }

  dispose(): void {
    delete this.ctx.questClueActive;
    delete this.ctx.questRewardPending;
    delete this.ctx.questReturnDeadline;
    if (this.ctx.ui.cards) this.ctx.ui.cards.rewardWaiting = null;
    for (const off of this.offs.splice(0)) off();
    for (const id of ['quests', 'codex', 'sets']) pausePageHandle(id)?.close();
    this.reward.clear();
    this.clearBanner();
    this.beacons.dispose();
    this.sideMark.el.remove();
    this.tracker.el.remove();
    this.feed.el.remove();
    for (const id of this.compass.keys()) this.ctx.ui.hud.setMarker(id, null);
  }
}

function giverOf(q: QuestDef): string {
  return 'npc' in q.giver ? q.giver.npc : q.giver.voice;
}

let rt: QuestRuntime | null = null;
let hooks: QuestsHooks | null = null;

export default defineSystem({
  id: 'quests',
  after: ['story', 'npc', 'chronik'],
  init(ctx: GameContext) {
    rt = new QuestRuntime(ctx);
    hooks = rt.hooks();
  },
  update(dt) {
    rt?.update(dt);
  },
  attachDebug(kq: KqHooks) {
    if (hooks) kq.quests = hooks;
  },
  frame(dt) {
    rt?.frame(dt);
  },
  dispose() {
    rt?.dispose();
    rt = null;
    hooks = null;
  },
});
