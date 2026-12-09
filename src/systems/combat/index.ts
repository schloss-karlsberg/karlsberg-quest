/**
 * Feature "combat" — the player's Lebenskraft / Atem / Bannlicht, the Messstab (Hieb combo,
 * Wuchthieb), the dodge roll, spectral enemies with telegraphed attacks, four bosses, hit-stop,
 * screen shake and particles (docs/ACTION-RPG.md §4–§5, ARCHITECTURE §12.1 "combat").
 *
 * Modules: rules.ts (pure numbers, unit-tested), sim.ts (the deterministic simulation), bosses.ts,
 * bodies.ts + visuals.ts (instanced spectral bodies, rings, particles), viewmodel.ts (the staff),
 * audio.ts (procedural sfx), hud.ts (vitals, Bannlicht pips, boss bar, captions, numbers).
 *
 * Contract (src/systems/contracts.ts): listens to enemy:spawn / despawn (quests, story),
 * stats:changed / equip:change / item:use (progression), era:change, hub:enter / leave,
 * memorial:set, npc:spawn / despawn / conversation, game:start, save:loaded, settings:change,
 * travel:poi (cache checkpoint);
 * emits enemy:spawned / killed / cleared / aggro, boss:phase, combat:hit / state / bann,
 * player:damaged / healed / died, xp:grant (kills) and player:caught {by:'combat'}.
 * Input actions: attack (LMB / K; hold = Wuchthieb), bannlicht (RMB / G), dodge (Space), the
 * abilities skill1–3 (T / Z(Y) / U: Ausfall from level 2, Erdstoß from 4, Wirbel from 6).
 * Respects flags['combat.disabled'], flags['tools.measuring'], modals, conversations, memorials,
 * the home base (the spring; src/systems/home.ts) and the 6 m around a placed NPC (safe zones).
 * State: `state.systems.combat` (CombatSlice, src/rpg/types.ts).
 */
import { segmentDistance } from './rules';
import { loadBundledQuests } from '../quests/data';
import '../contracts';
import './strings';
import type { GameContext } from '../../core/context';
import type { PlayerState } from '../../core/state';
import type { Settings, SettingsStore } from '../../core/save';
import { defineSystem } from '../../core/systems';
import { t, tInput } from '../../i18n';
import { enemyDef } from '../../rpg/enemies';
import { itemDef } from '../../rpg/items';
import { deriveStats } from '../../rpg/stats';
import type { CombatSlice, DerivedStats, EnemyGroupState } from '../../rpg/types';
import { h } from '../../ui/dom';
import { type SettingsRow, addSettingsRows } from '../../ui/settings';
import { actionLabel, bannlichtKey } from '../../ui/actionLabel';
import { Frustum, Matrix4, Quaternion, Vector3 } from 'three';
import { atmosphere } from '../../world/atmosphere';
import { lineFree } from '../../world/route';
import { lanternPose } from '../hunt/lantern';
import { CombatAudio } from './audio';
import { FightLog, type FightReport, type FightView } from './fightlog';
import { CombatHud, type PipTarget, type SkillSlot } from './hud';
import { CAMPAIGN_BOSS_BALMS, DODGE, SHAKE, crustState, SKILLS, SKILL_IDS, type SafeReason, type SkillId, forageOnly, forwardOf, safeReason, segmentHitsBody, skillCooldown, skillsForLevel, upsertGroup, wrapAngle, headingOf } from './rules';
import { BAUMAGAZIN_WAVE } from './packs';
import { CombatSim, type Enemy, canReform, KINDS, type SimEvent, type SimInput, type TimeOfDay, touchable } from './sim';
import { KUECHENHOF_LETTERS } from './packs';
import { dodgeLessonKey, BOSS_GUARD, BOSS_OPENING_LABEL, BOSS_TITLE, TELL, bossOpeningLesson, reformLessonKey } from './strings';
import { BOSS_OPENING_TAUGHT, bossOpeningVisible } from './bosses';
import { CombatVisuals, type DissolveKind, hullDistance } from './visuals';
import { Viewmodel, stageOf } from './viewmodel';
import { type TargetCandidate, Targeting } from './targeting';
import { cameraHints } from '../../player/camera';
import { PLAYER_RADIUS } from '../../world/crowd';

declare module '../../core/state' {
  interface SystemStates {
    combat: CombatSlice;
  }
}

declare module '../../core/context' {
  interface GameContext {
    /** Living combat bodies in the current era, for the encounter's navigation lead. */
    combatTargets?: () => readonly import('../quests/wayfinding').EncounterTarget[];
    combatTargetBar?: (id: string) => boolean;
    combatSavePose?: (player: PlayerState) => void;
  }
}

declare module '../../core/save' {
  interface Settings {
    /** Floating damage numbers ("Schadenszahlen", default on). */
    damageNumbers?: boolean;
  }
}

declare module '../../core/events' {
  interface GameEvents {
    /** combat → hunt: a staff swing (the hunt shows a line when it passes through a hound). */
    'combat:swing': { x: number; z: number; yaw: number; reach: number };
    /** The player rolled aside (the tour's first fight waits on it). */
    'combat:dodge': { perfect: boolean; stumble: boolean };
    /**
     * The tour's guided first fight moved on (CombatSim TRAINING_LESSON): `dodge` after the first
     * blow that landed (or `helped` after the wait), `free` after the lesson blow (`dodged`: rolled
     * out of it; `helped`: the lesson ran out).
     */
    'combat:lesson': { step: 'attack' | 'dodge' | 'free'; dodged: boolean; helped: boolean };
    /**
     * combat → forage: the staff came down. A swing sweeps `arcDeg` around `yaw` out to `reach`
     * from x/z; an ability's ring is a full circle (`arcDeg` 360). Plants are cut there.
     */
    'combat:arc': { x: number; z: number; yaw: number; reach: number; arcDeg: number; heavy: boolean };
    /**
     * forage → combat: a thrown chestnut flew from a to b this tick. Combat fills `receipt` when it
     * struck an enemy (`CombatSim.pelt`): `result` 'hit' (a sting and a flinch) or 'glance' (armour,
     * elites, bosses). Mist, lights and veils let it through (no hit).
     */
    'combat:pelt': { /** Only hits strictly before this segment fraction can take effect. */ before?: number; ax: number; ay: number; az: number; bx: number; by: number; bz: number; receipt: { hit: boolean; result?: 'hit' | 'glance'; x?: number; y?: number; z?: number; kind?: string } };
    /** forage → combat: where the locked or soft target's body is, for the throw's aim (`receipt.found`). */
    'combat:aim': { receipt: { found: boolean; x: number; y: number; z: number } };
  }
}

export interface SpawnOpts {
  x?: number;
  z?: number;
  /** Metres in front of the view (default 6) and degrees to the right. */
  dist?: number;
  angle?: number;
  count?: number;
  boss?: boolean;
  tier?: number;
  group?: string;
  era?: string;
  radius?: number;
  time?: 'any' | 'dusk' | 'night';
}

export interface CombatHooks {
  state(): CombatSlice & { inCombat: boolean; exhausted: boolean; dead: boolean; god: boolean; boss: { kind: string; hp: number; max: number; phase: number } | null };
  /** Spawn a group as content would (default 6 m in front of the view, current era). Returns the group id. */
  spawn(kind: string, opts?: SpawnOpts): string;
  /** Undo enemies: a group, an enemy id, a kind — or all. Returns how many. */
  kill(groupOrId?: string): number;
  /** Swing n light hits (as if K was tapped n times; steps the loop). */
  hit(n?: number): void;
  bann(): void;
  dodge(): void;
  god(on?: boolean): boolean;
  groups(): Record<string, EnemyGroupState>;
  /** Live enemies (copy). */
  enemies(): { id: string; group: string; kind: string; x: number; y: number; z: number; hp: number; max: number; state: string; stun: number; phase: number; heading: number }[];
  /** Place an enemy (or every member of a group) at x/z; `facePlayer` turns it to the player. */
  place(idOrGroup: string, x: number, z: number, facePlayer?: boolean): void;
  /** Force an enemy into its wind-up (screenshots): attack id optional. */
  windup(idOrGroup: string, attack?: string, progress?: number): void;
  /** Freeze the enemies' AI (perception and visuals keep running). */
  freeze(on?: boolean): void;
  /** Use an ability (as if its key was pressed; steps the loop once). Returns why not, or 'ok'. */
  skill(id: SkillId): string;
  /** Damage the player (tests). */
  hurt(amount: number): void;
  heal(amount?: number): void;
  /** Contract events seen so far (name, payload, tick). */
  events(): { name: string; payload: unknown; tick: number }[];
  /** Camera shake trauma (0 = still). */
  shake(): number;
  sim(): CombatSim | null;
  /** Readability (round 6): how far the camera is pulled out of a big body (m), each enemy's dither (1 = solid). */
  view(): { pull: number; vis: Record<string, number> };
  /** Lock-on (third-person camera): lock / switch like Tab (no id), lock an id, or null to release. Returns the lock. */
  lock(id?: string | null): string | null;
  /** The locked and the soft target. */
  target(): { locked: string | null; soft: string | null };
  /** Fight metrics (fightlog.ts, docs/BALANCE.md): the last fights and totals. */
  report(): FightReport;
  /** Clear the fight metrics. */
  reset(): void;
}

declare module '../../debug/hooks' {
  interface KqHooks {
    combat?: CombatHooks;
  }
}

declare module '../../core/context' {
  interface GameContext {
    combatBossActive?: () => boolean;
    combatDepartureCaption?: () => boolean;
    /** A defeated boss is riding off: its kill (and quest credit) lands when it is gone. */
    combatBossLeaving?: () => boolean;
    combatKnockedOut?: () => boolean;
    combatDodgeInvulnerable?: () => boolean;
  }
}

export function createCombatSlice(): CombatSlice {
  return { hp: 100, stamina: 100, bann: 2, groups: {}, deaths: 0 };
}

const DISSOLVE_STYLES: readonly DissolveKind[] = ['mist', 'sparks', 'smoke', 'ash', 'paper', 'grit-rising', 'fade'];

/** Seconds of calm after which an ability unlock no level card took is told by a toast. */
const ABILITY_TOAST_AFTER = 10;
/** Seconds of cooldown a boss keeps on every attack while an award waits for or holds the band. */
const AWARD_BOSS_HOLD = 0.3;
/**
 * Game seconds Laub's opening lesson must have been up to count as heard: the dialogue card's own
 * read minimum (presenter.ts MIN_READ_S), so a player who taps it on once read is not told again.
 */
const LESSON_WHOLE_S = 2.2;
/**
 * Most game seconds one boss supply award may hold the boss's attacks and captions: the reveal title
 * (2.3 s) and the notice's 4.2 s with some slack. The supply comes once per boss, so this bounds the
 * whole hold of a fight; past it the fight goes on as if no award waited.
 */
export const AWARD_HOLD_MAX = 8;
/**
 * A fight that starts while a story line is speaking (Laub explaining the Irrlichter as the player
 * arrives at the Wachhaus, round 14 R14-5) holds the ordinary enemies' attacks until the line has
 * ended plus BRIEFING_AFTER game seconds, or until the player swings, banns or uses a skill. At
 * most BRIEFING_MAX seconds per fight, so a stream of lines cannot stop it.
 */
export const BRIEFING_AFTER = 3;
export const BRIEFING_MAX = 20;

class Combat {
  readonly sim: CombatSim;
  readonly visuals = new CombatVisuals();
  readonly viewmodel = new Viewmodel();
  readonly audio: CombatAudio;
  readonly hud: CombatHud;
  /** Lock-on / soft target, the ring under it, indicators round the character (targeting.ts). */
  readonly targeting: Targeting;
  private cands: TargetCandidate[] = [];
  private statsFromProgression: DerivedStats | null = null;
  private readonly memorials = new Map<string, { x?: number; z?: number; r?: number; era?: string; room?: string; active: boolean }>();
  private readonly npcs = new Map<string, { x: number; z: number; era?: string }>();
  private talking = false;
  private inHub = false;
  private safe: SafeReason = null;
  private deadT = -1;
  private caughtSent = false;
  private bossAttempt: { group: string; balms: number; approach: Pick<PlayerState, 'x' | 'y' | 'z' | 'yaw'> | null } | null = null;
  private readonly barSight = new Map<string, { at: number; ok: boolean }>();
  private wakeBalms = 0;
  private trauma = 0;
  private shakeNow = 0;
  private bannFx: { t: number; x: number; z: number; yaw: number; range: number; angle: number } | null = null;
  private readonly log: { name: string; payload: unknown; tick: number }[] = [];
  /** Fight metrics (`kq.combat.report()`). */
  readonly fights = new FightLog();
  private fightView: FightView | null = null;
  private frozenAI = false;
  private mouseTick = -10;
  /** The pack chases you (running costs Atem). */
  private hunted = false;
  /** Caught (by anything): the next teleport is the wake. */
  private wakePending = false;
  private anchorHealed = false;
  private hooksInstalled = false;
  private lastCaption = new Map<string, number>();
  /** Rules taught once per session (the first reform per kind). */
  private readonly lessons = new Set<string>();
  /** A line is being spoken (dialogue:active): Laub's opening lesson waits for it. */
  private speaking = false;
  private moving = 0;
  /** Abilities known (level) — null before the first stats pass (no unlock toast on load). */
  private skillsKnown: SkillId[] | null = null;
  /** A newly unlocked ability waiting for the level card (or, failing that, a toast). */
  private pendingAbility: SkillId | null = null;
  private pendingAbilityT = 0;
  /** Ausfall streak start (visuals). */
  private lungeFrom: { x: number; z: number } | null = null;
  /** A boss's reveal: the camera turns to it for a moment (off with reduced motion). */
  private introCam: { e: Enemy; t: number; dur: number } | null = null;
  /** A boss undone: the fight runs slow for a moment (s left; off with reduced motion). */
  private deathSlow = 0;
  /** Seconds of game time the boss's title card stays up. */
  private titleLeft = 0;
  /** Seconds (game time) the boss reveal still holds the dialogue. */
  private revealLeft = 0;
  private bookBrief: { enemy: Enemy; id: string; left: number; presenting: boolean; seen: boolean; seenAt: number; caption: boolean } | null = null;
  /** Smoothed camera pull-back out of a big body (m, visual only). */
  private clearPull = 0;
  private readonly clearDir = new Vector3();
  private readonly stonePoint = new Vector3();
  private readonly stoneForward = new Vector3();

  /**
   * Laub's opening lesson on its way: it counts as taught once her line has been shown whole
   * (round thirteen: marked when she started it, a save and load in the middle lost the lesson).
   * `at`: game time it was asked for; a line that never starts (dropped) frees it after 3 s.
   */
  private lessonLine: { group: string; started: boolean; at: number; startedAt: number } | null = null;

  private sayLesson(group: string, text: string): void {
    this.lessonLine = { group, started: false, at: this.ctx.loop.time, startedAt: 0 };
    this.emit('dialogue:say', { speaker: 'laub', text, id: `laub.combat.bossOpening.${group}`, ms: 4400, priority: 'now' });
  }

  /**
   * dialogue:active: Laub's lesson line began, or ended. Ended after it was up long enough to read
   * (LESSON_WHOLE_S of game time), it is taught and checkpointed;
   * cut off sooner (a knockout, another speaker), it stays untaught and the next opening gives it.
   */
  private followLesson(speaker: string | null): void {
    const line = this.lessonLine;
    if (!line) return;
    if (speaker === 'laub') {
      if (!line.started) line.startedAt = this.ctx.loop.time;
      line.started = true;
    } else if (line.started) {
      this.lessonLine = null;
      if (this.ctx.loop.time - line.startedAt < LESSON_WHOLE_S) return;
      const flags = this.ctx.state.mutable.flags;
      flags[BOSS_OPENING_TAUGHT] = true;
      flags[`combat.bossOpeningLesson.${line.group}`] = true;
      this.ctx.save.autosave('combat-boss-lesson', true);
    }
  }
  private readonly clearWakeOnStateChange: () => void;

  private groupInChase(group: import('../../rpg/types').EnemyGroupState): boolean {
    const pack = this.ctx.state.state.systems.hunt?.pack;
    if (pack?.era !== group.era || pack.opts.mode !== 'parforce' || !pack.opts.target) return false;
    if (!group.group.startsWith('poi.') && (!group.quest || !this.sideQuests.has(group.quest))) return false;
    const points = [pack.opts.from ?? { x: pack.opts.x ?? group.x, z: pack.opts.z ?? group.z },
      ...(pack.opts.via ?? []), pack.opts.target];
    const clearance = 35 + (group.radius ?? 0);
    return points.slice(1).some((b, i) => {
      const a = points[i]!;
      return segmentDistance(a.x, a.z, b.x, b.z, group.x, group.z).d <= clearance;
    });
  }

  private readonly sideQuests = new Set(loadBundledQuests().flatMap(({ data }) =>
    data.quests.filter((quest) => quest.kind === 'side').map((quest) => quest.id)));

  constructor(readonly ctx: GameContext) {
    this.audio = new CombatAudio(ctx.audio);
    this.sim = new CombatSim(
      {
        stoneInView: (x, z) => this.stoneInView(x, z),
        hidesGroup: (group) => this.groupInChase(group),
        heightAt: (x, z, y) => ctx.world.heightAt(x, z, y),
        // Inside the palace the rooms' walls hold enemies as they hold the player (round 22). The
        // probe is the player's own; it runs while the player is in a room or the spot asked about
        // lies in a walkable building, so a fight in the open pays one bounds check per question.
        wallAt: (x, z, feetY) => (typeof ctx.state.state.flags['interior.room'] === 'string' || (ctx.world.spaceAt?.(x, z, feetY) ?? -1) !== -1)
          && ctx.world.collider.hits(x, z, ENEMY_WALL_R, feetY),
        roomFloor: (room) => ctx.world.roomAnchor?.(room)?.y ?? null,
        isWater: (x, z) => ctx.world.surfaceAt(x, z) === 'water',
        waterDepth: (x, z) => ctx.world.water?.depthInside(x, z) ?? -Infinity,
        walkable: (x, z) => {
          const w = ctx.world;
          if (w.collider.enabled && w.collider.footprintAt(x, z) >= 0 && !ctx.state.state.flags['interior.room']) return false;
          return w.heightfield.slopeDeg(x, z) < 50;
        },
      },
      this.slice().groups,
      { holdIntro: (enemy) => this.bookBrief?.enemy === enemy, gentle: ctx.settings.state.gentleMode, reducedMotion: ctx.settings.state.reducedMotion, stats: this.computeStats(), sweep: false, konter: false, waerme: false, dritter: false },
      ctx.state.mutable.flags,
    );
    this.applyStats();
    this.loadResources();
    ctx.scene.add(this.visuals.object);
    ctx.scene.add(this.viewmodel.root);
    this.visuals.setQuality(ctx.quality.level);
    this.visuals.setAssets(ctx.quality.level === 'low' ? null : ctx.assets);
    ctx.quality.listeners.push((_p, level) => this.visuals.setAssets(level === 'low' ? null : ctx.assets));
    this.hud = new CombatHud(ctx.ui.hud, ctx.ui.layer('combat'));
    ctx.combatTargetBar = (id) => this.hud.hasPip?.(id) === true;
    ctx.ui.bossBand?.watch(this.hud.tell);
    this.targeting = new Targeting(ctx.scene, ctx.ui.layer('combat'));
    this.viewmodel.setStage(stageOf(ctx.state.state.systems.progression?.equipped?.weapon));
    this.wire();
    this.clearWakeOnStateChange = ctx.state.subscribe((_state, reason) => {
      if (reason !== 'load' && reason !== 'new') return;
      // Boot teleports to the incoming checkpoint before the combat load handler runs.
      this.wakePending = this.caughtSent = false;
      this.wakeBalms = 0;
    });
    ctx.renderer.domElement.addEventListener('mousedown', (e) => {
      if (e.button === 0) this.mouseTick = ctx.loop.tick;
    });
  }

  slice(): CombatSlice {
    const s = this.ctx.state.slice('combat', createCombatSlice);
    if (!s.groups || typeof s.groups !== 'object') s.groups = {};
    if (typeof s.deaths !== 'number') s.deaths = 0;
    return s;
  }

  private computeStats(): DerivedStats {
    if (this.statsFromProgression) return this.statsFromProgression;
    const st = this.ctx.settings.state;
    return deriveStats(this.ctx.state.state.systems.progression ?? null, { gentle: st.gentleMode, rauhnacht: st.rauhnacht === true || this.ctx.state.state.flags['rauhnacht'] === true });
  }

  private applyStats(): void {
    const prog = this.ctx.state.state.systems.progression;
    const talents = prog?.talents ?? {};
    const weapon = prog?.equipped?.weapon;
    this.sim.setStats(this.computeStats());
    this.sim.setGentle(this.ctx.settings.state.gentleMode);
    this.sim.setNovice((prog?.level ?? 1) <= 2);
    this.sim.opt.reducedMotion = this.ctx.settings.state.reducedMotion;
    this.sim.opt.sweep = itemDef(weapon ?? '')?.effect?.sweep === true;
    this.sim.opt.konter = (talents['stab.konter'] ?? 0) > 0;
    this.sim.opt.waerme = (talents['laterne.waerme'] ?? 0) > 0;
    this.sim.opt.dritter = (talents['stab.dritter'] ?? 0) > 0;
    // abilities by level (combat variety pass); a new one is announced once
    const skills = skillsForLevel(prog?.level ?? 1);
    const before = this.skillsKnown;
    this.sim.opt.skills = skills;
    this.skillsKnown = skills;
    // one toast even when several unlock at once (a level jump): the newest, with its key
    const fresh = before ? skills.filter((id) => !before.includes(id)) : [];
    if (fresh.length) this.announceSkill(fresh[fresh.length - 1]!);
  }

  private skillKey(id: SkillId): string {
    const action = (['skill1', 'skill2', 'skill3'] as const)[SKILL_IDS.indexOf(id)]!;
    return actionLabel(this.ctx.input, action);
  }

  /**
   * A new ability rides on the level card that comes with it (one card, not a card and a toast);
   * if no level card takes it within `ABILITY_TOAST_AFTER` s of calm, a toast says it instead.
   */
  private announceSkill(id: SkillId): void {
    this.pendingAbility = id;
    this.pendingAbilityT = 0;
  }

  private abilityRow(id: SkillId): { name: string; tier: string; key: string; desc: string } {
    return { name: t(`combat.skill.${id}`), tier: '', key: this.skillKey(id), desc: t(`combat.skill.${id}.desc`) };
  }

  private framePendingAbility(dt: number): void {
    const id = this.pendingAbility;
    if (!id) return;
    if (!this.ctx.ui.cards.held) this.pendingAbilityT += dt;
    if (this.pendingAbilityT < ABILITY_TOAST_AFTER) return;
    this.pendingAbility = null;
    const r = this.abilityRow(id);
    this.ctx.ui.toast(t('combat.skill.unlock', { name: r.name, key: r.key, desc: r.desc }), 6500, undefined, 'award');
  }

  private emit<K extends keyof import('../../core/events').GameEvents>(name: K, payload: import('../../core/events').GameEvents[K]): void {
    this.ctx.events.emit(name, payload);
  }

  private wire(): void {
    const ev = this.ctx.events;
    const ctx = this.ctx;
    // the level card takes a waiting ability unlock along (src/ui/cards.ts sources)
    ctx.ui.cards.source('ability', () => {
      const id = this.pendingAbility;
      this.pendingAbility = null;
      return id ? [this.abilityRow(id)] : [];
    });
    ev.onAny((name, payload) => {
      if (/^(enemy:|boss:|combat:(hit|state|bann)|player:(damaged|healed|died|caught)|menagerie:calmed|xp:grant)/.test(name)) {
        this.log.push({ name, payload, tick: ctx.loop.tick });
        if (this.log.length > 400) this.log.shift();
      }
    });
    ev.on('enemy:spawn', (r) => {
      if (!enemyDef(r.kind)) {
        console.warn(`[combat] enemy:spawn with unknown kind '${r.kind}'`);
        return;
      }
      upsertGroup(this.slice().groups, { ...r });
    });
    ev.on('enemy:despawn', ({ group }) => this.sim.despawn(group));
    ev.on('dialogue:active', ({ speaker }) => {
      this.speaking = speaker !== null;
      this.followLesson(speaker);
    });
    ev.on('stats:changed', ({ stats }) => {
      this.statsFromProgression = stats;
      this.applyStats();
    });
    ev.on('equip:change', ({ slot, item }) => {
      if (slot === 'weapon') this.viewmodel.setStage(stageOf(item));
      this.applyStats();
    });
    ev.on('talent:learned', () => this.applyStats());
    ev.on('item:use', ({ item }) => this.useItem(item));
    // a thrown chestnut (src/systems/forage): the first body on its way this tick takes it
    ev.on('combat:pelt', (q) => {
      if (q.receipt.hit) return;
      let best: Enemy | null = null;
      let bestT = q.before ?? Infinity;
      for (const e of this.sim.enemies) {
        if (e.state === 'dissolve' || e.state === 'leave') continue;
        const at = segmentHitsBody(q.ax, q.ay, q.az, q.bx, q.by, q.bz, e.x, e.y, e.z, Math.max(e.radius, 0.3) + 0.12, this.visuals.topOf(e));
        if (at !== null && at < bestT) {
          bestT = at;
          best = e;
        }
      }
      if (!best) return;
      const result = this.sim.pelt(best, q.ax, q.az);
      if (result === 'through') return;
      Object.assign(q.receipt, { hit: true, result, kind: best.kind, x: q.ax + (q.bx - q.ax) * bestT, y: q.ay + (q.by - q.ay) * bestT, z: q.az + (q.bz - q.az) * bestT });
    });
    ev.on('combat:aim', ({ receipt }) => {
      const id = this.targeting.current;
      const c = id ? this.cands.find((x) => x.id === id) : undefined;
      if (!c || c.open === false) return;
      Object.assign(receipt, { found: true, x: c.x, y: c.y + Math.min(c.top * 0.55, 1.4), z: c.z });
    });
    ev.on('travel:poi', ({ kind }) => {
      // Cache XP can change live HP before the next combat step. Travel still holds saves here.
      if (kind === 'cache') this.syncResources();
    });
    ev.on('settings:change', ({ key }) => {
      if (key === 'gentleMode' || key === 'rauhnacht' || key === 'reducedMotion') this.applyStats();
      if (key === 'graphics') this.visuals.setQuality(ctx.quality.level);
    });
    ctx.combatBossActive = () => this.sim.bossFightActive();
    ctx.combatDepartureCaption = () => this.deferredCaptions.some((caption) => caption.cls === 'boss departure') ||
      this.hud.tell.querySelector('.departure:not(.gone)') !== null;
    ctx.combatBossLeaving = () => this.sim.enemies.some((e) => e.boss && e.state === 'leave');
    ctx.combatKnockedOut = () => this.sim.p.dead;
    ctx.combatDodgeInvulnerable = () => this.sim.dodgeInvulnerable;
    ctx.combatSavePose = (pose) => {
      const approach = this.bossAttempt?.approach;
      if (approach && this.sim.bossFightActive()) Object.assign(pose, approach, { flying: false });
    };
    ev.on('era:change', ({ from, to, restoring }) => {
      this.bossAttempt = null;
      this.awardHoldLeft = 0;
      this.deferredCaptions.length = 0;
      // a shift into the past is a fresh start: Lebenskraft and Bannlicht full (playtest round 4:
      // the third try at the Pikeur began at 61/172)
      if (!restoring && from === 'today' && to !== 'today' && !this.sim.p.dead) this.restore('shift');
      this.sim.clearPlayerActions();
      this.sim.dematerialise();
      this.hud.clearWorld();
      this.visuals.clearParticles();
      this.hud.hideTitle(true);
      this.titleLeft = 0;
      this.ctx.ui.hud.busy('reveal', false, 0);
      this.revealLeft = 0;
      this.introCam = null;
      this.deathSlow = 0;
    });
    ev.on('hub:enter', () => {
      this.inHub = true;
      this.restore('home');
    });
    ev.on('hub:leave', () => (this.inHub = false));
    ev.on('memorial:set', (m) => {
      if (m.active) this.memorials.set(m.id, { x: m.x, z: m.z, r: m.r, era: m.era, room: m.room, active: true });
      else this.memorials.delete(m.id);
    });
    ev.on('npc:spawn', (n) => {
      if (n.x !== undefined && n.z !== undefined) this.npcs.set(n.npc, { x: n.x, z: n.z, era: n.era ?? ctx.era.current });
    });
    ev.on('npc:despawn', ({ npc }) => {
      if (npc === '*') this.npcs.clear();
      else this.npcs.delete(npc);
    });
    ev.on('npc:conversation', ({ open }) => (this.talking = open));
    ev.on('photo:combat-blocked', ({ text }) => this.caption(text, 'info', 2200, true));
    ev.on('save:loaded', () => {
      this.lessonLine = null;
      this.bookBrief = null;
      this.bossAttempt = null;
      this.deathSlow = 0;
      this.awardHoldLeft = 0;
      this.deferredCaptions.length = 0;
      this.wakeBalms = 0;
      this.introCam = null;
      this.titleLeft = 0;
      this.revealLeft = 0;
      this.hud.hideTitle(true);
      ctx.ui.hud.busy('reveal', false, 0);
      this.statsFromProgression = null;
      this.sim.loadGroups(this.slice().groups, ctx.state.mutable.flags);
      this.applyStats();
      this.loadResources();
      this.sim.p.dead = false;
      this.deadT = -1;
      this.hud.clearWorld();
    });
    ev.on('game:start', ({ resumed }) => {
      if (!resumed) {
        this.bossAttempt = null;
        this.wakeBalms = 0;
        this.sim.loadGroups(this.slice().groups, ctx.state.mutable.flags);
        this.sim.restore();
      }
    });
    // a player who wakes up after being undone gets everything back
    ev.on('player:caught', () => {
      this.wakePending = true;
      // no damage tally left floating over the curtain into the wake (playtest round 5: "−117")
      this.hud.clearWorld();
      // The retry is a new encounter: its first blocked hit names the Bannlicht again.
      for (const key of [...this.lastCaption.keys()]) if (key.startsWith('bannlicht:')) this.lastCaption.delete(key);
    });
    ev.on('hunt:alert', ({ state }) => (this.hunted = state === 'chasing'));
    ev.on('hunt:end', () => (this.hunted = false));
    ev.on('player:teleport', () => {
      if (this.wakePending || this.sim.p.dead) {
        this.hud.clearWorld();
        // the wake opens on a level view at the player's own zoom (R13-9: still tilted at the sky)
        ctx.player.resetView?.();
      }
      if (this.sim.p.dead && this.caughtSent) this.revive();
      // caught by a story threat (fire, pack, oblivion) and woken: whole again too
      else if (this.wakePending) this.restore('wake');
      this.wakePending = false;
    });
    addSettingsRows(damageRows);
  }

  dispose(): void {
    this.clearWakeOnStateChange();
    delete this.ctx.combatBossActive;
    delete this.ctx.combatDepartureCaption;
    delete this.ctx.combatBossLeaving;
    delete this.ctx.combatKnockedOut;
    delete this.ctx.combatDodgeInvulnerable;
    delete this.ctx.combatSavePose;
    delete this.ctx.combatTargetBar;
    this.visuals.dispose();
  }

  /** Full heal: the home base (the spring, on hub:enter), anchors, waking up. */
  restore(by: string): void {
    const p = this.sim.p;
    const before = p.hp;
    this.sim.restore();
    // The wake checkpoint and balm grant can run synchronously in the teleport handler.
    this.syncResources();
    const amt = p.hp - before;
    this.syncResources();
    if (amt > 0) this.emit('player:healed', { amount: amt, hp: p.hp, max: p.max, by });
  }

  /** Find ground on the player's side of a campaign boss, beyond its notice radius. */
  private bossApproach(e: Enemy): Pick<PlayerState, 'x' | 'y' | 'z' | 'yaw'> | null {
    if (!this.ctx.save.capturePlayer || !CAMPAIGN_BOSS_BALMS[e.group]) return null;
    const { player, world } = this.ctx;
    const range = this.sim.bossApproachRange(e);
    const angle = Math.atan2(player.position.z - e.home.z, player.position.x - e.home.x);
    const bounds = world.bounds();
    for (const offset of [0, -1, 1, -2, 2, -3, 3, 4]) {
      const direction = angle + offset * Math.PI / 4;
      const x = e.home.x + Math.cos(direction) * range;
      const z = e.home.z + Math.sin(direction) * range;
      if (x < bounds.x0 || x > bounds.x1 || z < bounds.z0 || z > bounds.z1) continue;
      if (world.surfaceAt(x, z) === 'water' || world.heightfield.slopeDeg(x, z) >= 35) continue;
      const y = world.heightAt(x, z);
      if (world.collider.footprintAt(x, z) >= 0 || world.collider.hits(x, z, PLAYER_RADIUS, y)) continue;
      return { x, y, z, yaw: headingOf(e.home.x - x, e.home.z - z) };
    }
    return null;
  }

  private balmCount(): number {
    return this.ctx.state.state.systems.progression?.inventory?.['item.balsam'] ?? 0;
  }

  private supplyBossBalms(group: string): void {
    const minimum = CAMPAIGN_BOSS_BALMS[group];
    if (!minimum) return;
    const flag = `combat.bossSupply.${group}`;
    const flags = this.ctx.state.mutable.flags;
    if (flags[flag] === true) return;
    // The grant can autosave synchronously. Save the receipt with the supply itself.
    flags[flag] = true;
    const shortfall = minimum - this.balmCount();
    if (shortfall > 0) {
      this.emit('item:grant', { item: 'item.balsam', count: shortfall, quiet: true, reason: 'combat:boss-supply' });
      this.ctx.ui.actionAward(t('combat.bossSupply', { count: shortfall }), 4200);
      this.awardHoldLeft = AWARD_HOLD_MAX;
    } else this.ctx.save.autosave('combat-boss-supply', true);
  }

  private revive(): void {
    this.deadT = -1;
    this.caughtSent = false;
    this.ctx.player.resetView?.();
    this.restore('wake');
    const missing = this.wakeBalms - this.balmCount();
    this.wakeBalms = 0;
    if (missing > 0) this.emit('item:grant', { item: 'item.balsam', count: missing, quiet: true, reason: 'combat:wake' });
    this.viewmodel.jolt();
  }

  private useItem(item: string): void {
    const e = itemDef(item)?.effect;
    if (!e) return;
    const s = this.sim.opt.stats;
    if (e.heal || e.stamina || e.bann || e.burst) this.sim.drink();
    const healed = e.heal ? this.sim.heal(e.heal * s.healing, item) : 0;
    if (e.stamina) {
      const st = this.sim.p.st;
      st.stamina = Math.min(st.max, st.stamina + e.stamina);
      st.exhausted = false;
    }
    if (e.bann) this.sim.p.bann = Math.min(this.sim.p.bannMax, this.sim.p.bann + e.bann);
    if (e.burst) {
      const n = this.sim.burst(e.burst);
      if (n) this.caption(t('combat.burst'), 'info');
    }
    // Progression saves as soon as item use returns, even with the simulation paused.
    this.syncResources();
    if (healed > 0) this.emit('player:healed', { amount: healed, hp: this.sim.p.hp, max: this.sim.p.max, by: item });
  }

  private loadResources(): void {
    this.sim.loadResources(this.slice());
  }

  private syncResources(): void {
    const s = this.slice();
    s.hp = Math.round(this.sim.p.hp * 10) / 10;
    s.stamina = Math.round(this.sim.p.st.stamina);
    s.bann = this.sim.p.bann;
  }

  // ---- input ----------------------------------------------------------------------------------

  private timeOfDay(): TimeOfDay {
    const ctx = this.ctx;
    const L = ctx.world.look;
    if (ctx.era.info.night || L.disc === 'moon' || L.sky.stars >= 0.6) return 'night';
    if (L.sun.elevation < 7) return 'dusk';
    return 'day';
  }

  /** An interact target (E prompt from npc / chronik / story) takes the left mouse button. */
  private interactTarget(): boolean {
    // in a fight the left button always swings (the prompt is hidden then)
    if (this.sim.p.inCombat) return false;
    return !!this.ctx.ui.hud.el.querySelector('.kq-prompt.show');
  }

  private safeNow(): SafeReason {
    const ctx = this.ctx;
    const p = ctx.player.position;
    const f = ctx.state.state.flags;
    const room = typeof f['interior.room'] === 'string' ? (f['interior.room'] as string) : '';
    return safeReason({
      x: p.x,
      z: p.z,
      era: ctx.era.current,
      disabled: f['combat.disabled'] === true,
      hub: this.inHub,
      talking: this.talking,
      modal: ctx.ui.modals.count > 0,
      memorials: [...this.memorials.values()],
      room: room || undefined,
      npcs: [...this.npcs.values()],
      engaged: this.sim.p.inCombat,
    });
  }

  private input(): SimInput {
    const ctx = this.ctx;
    const inp = ctx.input;
    const pl = ctx.player;
    const f = ctx.state.state.flags;
    let fx = 0;
    let fz = 0;
    if (!pl.frozen) {
      if (inp.isDown('forward')) fz -= 1;
      if (inp.isDown('back')) fz += 1;
      if (inp.isDown('left')) fx -= 1;
      if (inp.isDown('right')) fx += 1;
    }
    const c = Math.cos(pl.yaw);
    const s = Math.sin(pl.yaw);
    const moveX = fx * c + fz * s;
    const moveZ = -fx * s + fz * c;
    this.moving = Math.min(1, pl.stats.speed / 4);
    const disabled = f['combat.disabled'] === true;
    // the guided tour: the borrowed staff cuts ferns and grass, nothing else (rules.ts forageOnly)
    const forage = forageOnly(f) && this.armed();
    const blocked = !inp.enabled || ctx.ui.modals.count > 0 || pl.flying || pl.frozen || f['tools.measuring'] === true || (disabled && !forage) || this.talking;
    let attackPressed = inp.wasPressed('attack');
    // LMB belongs to the interact target (examine, talk) when there is one
    if (attackPressed && this.mouseTick >= ctx.loop.tick - 1 && this.interactTarget()) attackPressed = false;
    if ((attackPressed || inp.wasPressed('bannlicht')) && disabled && !forage) this.captionOnce('lowered', t('combat.lowered'), 'info', 6);
    const skill: SkillId | null = forage ? null : inp.wasPressed('skill1') ? 'ausfall' : inp.wasPressed('skill2') ? 'erdstoss' : inp.wasPressed('skill3') ? 'wirbel' : null;
    // targeting (third-person camera): Tab / middle mouse locks; swings go at the lock or the soft target
    this.cands = this.candidates();
    if (inp.wasPressed('lockOn') && !blocked) this.targeting.press(this.cands, pl.position.x, pl.position.z, pl.yaw);
    this.targeting.update(this.cands, pl.position.x, pl.position.z, pl.yaw, pl.thirdPerson && !blocked);
    const aim = blocked ? null : this.targeting.aimYaw(this.cands, pl.position.x, pl.position.z);
    return {
      x: pl.position.x,
      y: pl.position.y,
      z: pl.position.z,
      yaw: aim ?? pl.yaw,
      moveX,
      moveZ,
      attackDown: inp.isDown('attack'),
      attackPressed,
      attackCancelled: inp.wasCancelled('attack'),
      bannPressed: !forage && inp.wasPressed('bannlicht'),
      dodgePressed: !forage && inp.wasPressed('dodge'),
      skill,
      running: inp.isDown('sprint') && (fx !== 0 || fz !== 0) && pl.stance === 'stand',
      hunted: this.hunted,
      blocked,
      noDodge: pl.flying || pl.stance === 'prone',
      safe: this.safe,
      era: ctx.era.current,
      time: this.timeOfDay(),
    };
  }

  /** The equipped staff is in the pack (both camera modes draw it then). */
  private armed(): boolean {
    const gear = this.ctx.state.state.systems.progression;
    const weapon = gear?.equipped?.weapon;
    return !!weapon && (gear?.inventory?.[weapon] ?? 0) > 0;
  }

  /** Enemies the player can target (alive, here, not leaving). */
  private candidates(): TargetCandidate[] {
    const out: TargetCandidate[] = [];
    for (const e of this.sim.enemies) {
      if (e.state === 'dissolve' || e.state === 'leave' || e.state === 'intro') continue;
      const hull = this.visuals.hullOf(e);
      out.push({ id: e.id, x: e.x, y: e.y, z: e.z, r: Math.max(e.radius, Math.min(hull.r, hull.f + 0.4)), top: this.visuals.topOf(e), boss: e.boss, windup: e.state === 'windup', aggro: e.aggro, open: touchable(e), pinned: e.stun > 0 && !e.boss });
    }
    return out;
  }

  targets(): Enemy[] {
    return this.sim.live().filter((e) => !e.add && e.hp > 0 && e.state !== 'leave');
  }

  /** Game seconds the boss supply award may still hold attacks and captions (AWARD_HOLD_MAX at most). */
  private awardHoldLeft = 0;

  /** The boss supply award waits for or holds the band, within its bounded hold. */
  private get holdingForAward(): boolean {
    return this.awardHoldLeft > 0 && !!this.ctx.ui.actionNotices?.awardPending;
  }

  /** Pinned captions held back while an award has the notice band (F-A2); shown once it is gone. */
  private readonly deferredCaptions: { text: string; cls: string; ms: number }[] = [];

  /**
   * A caption in the boss band. While an award waits for or holds the band (round-twelve retest
   * F-A2), a short hint is dropped (it comes again) and a pinned lesson waits for the award to go:
   * the award is shown whole, once, and the caption keeps its full time after it.
   */
  private caption(text: string, cls = '', ms = 1400, pin = false): void {
    if (this.holdingForAward) {
      if (pin && !this.deferredCaptions.some((c) => c.text === text)) this.deferredCaptions.push({ text, cls, ms });
      return;
    }
    if (pin) this.hud.caption(text, cls, ms, true);
    else this.hud.caption(text, cls, ms);
  }

  /**
   * While an award waits for or holds the band, a boss engaged in the fight starts no new attack
   * (its wind-up's caption would take the band): the award comes up in the first free moment and
   * stays its full time. Pinned captions held meanwhile follow once it has gone. Only the boss
   * supply award holds, once per boss and for AWARD_HOLD_MAX game seconds at most: a band that
   * never comes free cannot stop the fight.
   */
  /** Seconds left of the post-line quiet, the hold used this fight, and whether the player joined. */
  private briefingQuiet = 0;
  private briefingUsed = 0;
  private briefingJoined = false;

  /** See BRIEFING_AFTER. `briefingJoined` is set by the player's first attack of the fight (see update). */
  private holdForBriefing(dt: number): boolean {
    const sim = this.sim;
    if (!sim.p.inCombat) {
      this.briefingUsed = 0;
      this.briefingJoined = false;
    }
    const speech = this.ctx.storySpeech;
    if (speech?.reading ?? speech?.active) this.briefingQuiet = BRIEFING_AFTER;
    else this.briefingQuiet = Math.max(0, this.briefingQuiet - dt);
    if (this.briefingJoined || this.briefingQuiet <= 0 || this.briefingUsed >= BRIEFING_MAX) return false;
    if (sim.live().some((e) => !e.boss && e.aggro)) this.briefingUsed += dt;
    return true;
  }

  private holdForAward(dt: number): void {
    if (this.holdingForAward) {
      this.awardHoldLeft = Math.max(0, this.awardHoldLeft - dt);
      this.sim.holdBossAttacks(AWARD_BOSS_HOLD);
      return;
    }
    this.awardHoldLeft = 0;
    for (const c of this.deferredCaptions.splice(0)) this.hud.caption(c.text, c.cls, c.ms, true);
  }

  private advanceBookBrief(dt: number): void {
    const brief = this.bookBrief;
    if (!brief || this.revealLeft > 0) return;
    if (brief.enemy.state !== 'intro') {
      this.bookBrief = null;
      return;
    }
    const ctx = this.ctx;
    const radio = ctx.storySpeech && ctx.state.state.flags['story.laub'] === true;
    if (!brief.presenting) {
      if (!radio && this.holdingForAward) return;
      brief.presenting = true;
      const text = bossOpeningLesson('schuldbuch', false);
      if (radio) {
        this.emit('dialogue:say', { speaker: 'laub', text, id: brief.id, ms: 3100, interrupt: true, phoneDown: true });
      } else {
        this.caption(text, 'boss', 3500, true);
        brief.left = 3.5;
        brief.caption = true;
      }
    }
    brief.left -= dt;
    const showing = radio && ctx.storySpeech?.currentId === brief.id;
    if (showing && !brief.seen) {
      brief.seen = true;
      brief.seenAt = ctx.loop.time;
    }
    if (brief.left > 0 && (!brief.seen || showing)) return;
    if (!brief.seen && !brief.caption) {
      if (this.holdingForAward) return;
      this.caption(bossOpeningLesson('schuldbuch', false), 'boss', 3500, true);
      brief.left = 3.5;
      brief.caption = true;
      return;
    }
    this.bookBrief = null;
    if (showing) {
      // Still on the radio when the protection ends: the lesson follows that line to its end
      // (followLesson), so the first opening does not give it a second time.
      this.lessonLine = { group: brief.enemy.group, started: true, at: brief.seenAt, startedAt: brief.seenAt };
      return;
    }
    ctx.state.mutable.flags[BOSS_OPENING_TAUGHT] = true;
    ctx.state.mutable.flags[`combat.bossOpeningLesson.${brief.enemy.group}`] = true;
    ctx.save.autosave('combat-boss-lesson', true);
  }

  /** Give the prerequisite once per encounter, even with dialogue subtitles turned off. */
  private showBannlichtHint(e: Enemy): void {
    const ctx = this.ctx;
    const id = `bannlicht:${e.group}`;
    if (this.lastCaption.has(id)) return;
    this.lastCaption.set(id, ctx.loop.time);
    const key = e.kind === 'schuldbuch' ? 'combat.bannBook' : 'combat.bannFirst';
    const hint = t(ctx.input.touchMode ? `${key}.touch` : key, {
      key: bannlichtKey(ctx.input),
    });
    this.caption(hint, 'info', 2400, true);
    if (ctx.input.touchMode) ctx.events.emit('touch:cue', { button: 'bannlicht', ms: 2400 });
  }

  private captionOnce(key: string, text: string, cls = '', every = 4, ms = 1600): void {
    const now = this.ctx.loop.time;
    const last = this.lastCaption.get(key);
    if (last !== undefined && now - last < every) return;
    this.lastCaption.set(key, now);
    if (this.ctx.settings.state.subtitles === false && cls !== 'boss') return;
    this.caption(text, cls, ms);
  }

  // ---- update ---------------------------------------------------------------------------------

  update(dt: number): void {
    const ctx = this.ctx;
    this.installHooks();
    if (ctx.chronikFullEcho?.()) return;
    this.safe = this.safeNow();
    this.sim.training = ctx.state.state.flags['combat.training'] === true;
    const inp = this.input();
    // a boss undone: the world of the fight slows for a breath
    const slowK = this.deathSlow > 0 ? 0.3 : 1;
    this.deathSlow = Math.max(0, this.deathSlow - dt);
    if (this.revealLeft > 0) {
      this.revealLeft -= dt;
      if (this.revealLeft <= 0) ctx.ui.hud.busy('reveal', false, 0);
    }
    // The boss title fades on game time like the reveal: rendered frames do not advance in ?manual
    // stepping, and the boss supply notice waits for the title (round-ten playtest F-X1).
    if (this.titleLeft > 0) {
      this.titleLeft -= dt;
      if (this.titleLeft <= 0) this.hud.hideTitle();
    }
    this.advanceBookBrief(dt);
    this.holdForAward(dt);
    inp.briefing = this.holdForBriefing(dt);
    const evs = this.frozenAI ? this.stepFrozen(dt * slowK, inp) : this.sim.step(dt * slowK, inp);
    // One step's events land in one autosave: a last guard's kill XP must not persist a cleared
    // cache group before travel opens the cache on enemy:cleared.
    ctx.save.hold('combat:step', true, false);
    try {
      for (const e of evs) {
        // any attack of the player's joins the fight: a swing, the Bannlicht, an ability, or a hit
        // that landed (a chestnut, an ability's ring), so the hold never gives free strikes
        if (e.type === 'swing' || e.type === 'bann' || e.type === 'skill' || e.type === 'hit') this.briefingJoined = true;
        this.onEvent(e, inp);
      }
      // that autosave carries the vitals after this step's hits and kill rewards (a level-up heals)
      this.syncResources();
    } finally {
      ctx.save.hold('combat:step', false);
    }
    this.fights.observe(dt, evs, this.viewForFights());
    // the player's movement hooks
    const pl = ctx.player;
    // a lock keeps its target in the picture (the view turns only when it would slip out)
    if (this.targeting.locked && !pl.lookLocked && !pl.frozen && ctx.ui.modals.count === 0 && !this.introCam) pl.yaw = this.targeting.keepInView(this.cands, pl.position.x, pl.position.z, pl.yaw, dt);
    pl.moveScale = this.sim.moveScale;
    pl.canSprint = this.sim.canSprint;
    // anchors heal (the story's shift anchor: shift.allowed and within its radius)
    const f = ctx.state.state.flags;
    const atAnchor = f['shift.allowed'] === true && typeof f['shift.x'] === 'number' && typeof f['shift.z'] === 'number' && Math.hypot(pl.position.x - (f['shift.x'] as number), pl.position.z - (f['shift.z'] as number)) <= ((f['shift.r'] as number) || 8);
    if (atAnchor && !this.sim.p.inCombat && !this.anchorHealed) {
      this.anchorHealed = true;
      this.restore('anchor');
    } else if (!atAnchor) this.anchorHealed = false;
    // death → the story's curtain
    if (this.deadT >= 0) {
      this.deadT += dt;
      if (this.deadT > 0.9 && !this.caughtSent) {
        this.caughtSent = true;
        this.slice().deaths++;
        // the curtain names what threw you down (by family: mist, paper, stone ...)
        const def = enemyDef(this.sim.lastHitBy);
        const fam = def?.family;
        const boss = def?.boss === true || this.sim.live().some((e) => e.boss && e.aggro);
        this.sim.knockOut();
        this.emit('player:caught', { by: 'combat', ...(fam ? { family: fam } : {}), ...(boss ? { boss: true } : {}) });
      }
      // no story to wake us (or it never teleports): get up after a while
      if (this.caughtSent && this.deadT > 8 && !pl.frozen) this.revive();
    }
    this.syncResources();
  }

  /** What the fight log needs each step: the camera frustum as last drawn and the feedback settings. */
  private viewForFights(): FightView {
    const cam = this.ctx.camera;
    _fightM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    _fightFrustum.setFromProjectionMatrix(_fightM);
    const st = this.ctx.settings.state;
    const v = (this.fightView ??= {
      sim: this.sim,
      onScreen: (x, y, z) => _fightFrustum.containsPoint(_fightP.set(x, y, z)),
      feedback: { sound: true, particles: true, shake: true, numbers: true },
    });
    v.feedback.shake = !st.reducedMotion;
    v.feedback.particles = !st.reducedMotion;
    v.feedback.numbers = st.damageNumbers !== false;
    return v;
  }

  /** Debug freeze: the enemies hold still, the player's side still runs. */
  private stepFrozen(dt: number, inp: SimInput): SimEvent[] {
    const saved = this.sim.enemies.map((e) => ({ e, x: e.x, z: e.z, t: e.t, state: e.state, h: e.heading }));
    const out = this.sim.step(dt, inp);
    for (const s of saved) {
      if (s.e.state === 'dissolve' || s.state === 'dissolve') continue;
      if (s.e.hp <= 0) continue;
      s.e.x = s.x;
      s.e.z = s.z;
      s.e.heading = s.h;
      if (s.e.state !== 'gebannt' && s.e.state !== 'stagger' && s.e.state !== 'leave') {
        s.e.state = s.state;
        s.e.t = s.t;
      }
    }
    return out;
  }

  private posOf(e: Enemy, up = 0.8): { x: number; y: number; z: number } {
    return { x: e.x, y: e.y + up, z: e.z };
  }

  private onEvent(ev: SimEvent, inp: SimInput): void {
    const ctx = this.ctx;
    const st = ctx.settings.state;
    const rm = st.reducedMotion;
    switch (ev.type) {
      case 'spawned': {
        const e = ev.e;
        if (!e.add) this.emit('enemy:spawned', { id: e.id, group: e.group, kind: e.kind, x: e.x, z: e.z, era: ctx.era.current, boss: e.boss });
        break;
      }
      case 'aggro':
        if (ev.e.boss) {
          if (ev.on) {
            const approach = this.bossApproach(ev.e);
            this.supplyBossBalms(ev.e.group);
            this.bossAttempt = { group: ev.e.group, balms: this.balmCount(), approach };
          } else if (this.bossAttempt?.group === ev.e.group) this.bossAttempt = null;
        }
        this.emit('enemy:aggro', { id: ev.e.id, kind: ev.e.kind, on: ev.on });
        break;
      case 'lesson':
        this.emit('combat:lesson', { step: ev.step, dodged: ev.dodged, helped: ev.helped });
        break;
      case 'foliantLesson': {
        const text = tInput('combat.foliant.lesson', ctx.input.touchMode, { key: actionLabel(ctx.input, 'attack', 0, 'Mouse0') });
        this.caption(text, 'boss', 4200, true);
        if (ctx.state.state.flags['story.laub'] === true) {
          this.emit('dialogue:say', { speaker: 'laub', id: 'laub.tut.foliant', text: t('combat.foliant.laub') });
        }
        break;
      }
      case 'telegraph': {
        const e = ev.e;
        const key = `${e.kind}.${ev.attack.id}`;
        const text = TELL[key];
        const kitchenTell = e.group === KUECHENHOF_LETTERS && key === 'mahnbrief.schnitt' && !this.lastCaption.has('kuechenhof-dodge');
        const firstQuader = key === 'steinbrecher.quaderwurf' && ctx.state.state.flags['tut.quaderwurf'] !== true;
        if (firstQuader) {
          ctx.state.mutable.flags['tut.quaderwurf'] = true;
          this.lastCaption.set(`tell:${key}`, ctx.loop.time);
          const hint = tInput('combat.tut.quaderwurf', ctx.input.touchMode, { key: actionLabel(ctx.input, 'dodge', 0, 'Space') });
          this.caption(hint, 'boss', 2200, true);
          if (ctx.input.touchMode) this.emit('touch:cue', { button: 'dodge', ms: 2200 });
        } else if (kitchenTell) {
          this.lastCaption.set('kuechenhof-dodge', ctx.loop.time);
          this.lastCaption.set(`tell:${key}`, ctx.loop.time);
          const reminder = tInput('combat.tut.dodge.reminder', ctx.input.touchMode, { key: actionLabel(ctx.input, 'dodge', 0, 'Space') });
          this.caption(reminder, 'info', 2200, true);
          if (ctx.input.touchMode) this.emit('touch:cue', { button: 'dodge', ms: 2200 });
        } else if (text) {
          if (e.boss) this.captionOnce(`tell:${key}`, text, 'boss', 0.5, Math.max(1200, ev.dur * 1000 + 300));
          else this.captionOnce(`tell:${key}`, text, '', 2.5, Math.max(900, ev.dur * 1000 + 200));
        }
        this.audio.telegraph(this.posOf(e), e.def.family, e.boss, ev.dur);
        // A wind-up with a useful lesson teaches dodge once per save. Before meeting
        // Laub this is a HUD caption so the encounter does not reveal him early.
        const lesson = !e.boss && ev.attack.damage > 0
          ? dodgeLessonKey(e.kind, ev.attack.kind) : null;
        if (lesson && ctx.state.state.flags['tut.dodge'] !== true && Math.hypot(e.x - inp.x, e.z - inp.z) <= ev.attack.range + 2.5) {
          ctx.state.update((s) => (s.flags['tut.dodge'] = true), 'combat');
          const line = tInput(lesson, ctx.input.touchMode, { key: actionLabel(ctx.input, 'dodge', 0, 'Space') });
          if (ctx.state.state.flags['story.laub'] === true) this.emit('dialogue:say', { speaker: 'laub', text: line, id: 'laub.tut.dodge', ms: 2600, priority: 'now', windup: true, interrupt: true });
          else this.caption(line, 'boss', Math.max(2200, ev.dur * 1000 + 900));
        }
        if (e.kind === 'pikeur' && ev.attack.kind === 'charge') this.audio.horn(this.posOf(e, 2.4));
        // off-screen attacker → arrow at the screen edge (settings.soundIndicators)
        this.arrowFor(e);
        break;
      }
      case 'strike': {
        const e = ev.e;
        if (ev.attack.kind === 'area') {
          this.audio.slam(this.posOf(e, 0.2), e.boss);
          if (e.kind !== 'glutling') this.visuals.dust(e.x, ctx.world.heightAt(e.x, e.z), e.z, Math.min(6, ev.attack.range));
          const d = Math.hypot(e.x - inp.x, e.z - inp.z);
          if (d < ev.attack.range + 6) this.addShake(e.boss ? 0.1 : 0.05);
        }
        if (ev.attack.kind === 'summon') this.audio.roar(this.posOf(e, 1.5));
        break;
      }
      case 'swing': {
        this.audio.swing(ev.kind === 'heavy', ev.combo);
        this.emit('combat:swing', { x: inp.x, z: inp.z, yaw: inp.yaw, reach: ev.kind === 'heavy' ? 3 : 2.6 });
        break;
      }
      case 'whiff':
        this.audio.whiff();
        break;
      case 'arc':
        this.emit('combat:arc', { x: ev.x, z: ev.z, yaw: ev.yaw, reach: ev.reach, arcDeg: ev.arcDeg, heavy: ev.kind === 'heavy' });
        break;
      case 'hit': {
        const e = ev.e;
        const top = this.visuals.topOf(e);
        const y = e.y + Math.max(0.4, Math.min(top * 0.55, 1.6));
        const x = e.x - ev.dirX * e.radius * 0.65;
        const z = e.z - ev.dirZ * e.radius * 0.65;
        if (ev.armored) {
          if (!st.reducedMotion) this.visuals.glance(x, y, z);
          this.audio.clank(this.posOf(e, 1));
          // Only a sealed book needs the Bannlicht; a chestnut also glances off an open one.
          if (e.kind === 'schuldbuch' && e.sealOpen <= 0 && e.exposed <= 0) this.showBannlichtHint(e);
          else this.captionOnce('bounce', t('combat.bounce'), 'info', 2, 900);
        } else {
          if (!st.reducedMotion) this.visuals.hit(e.def.family, x, y, z, ev.dirX, ev.dirZ, ev.heavy || ev.finisher || ev.weak, st.reducedFlash);
          this.audio.hit(this.posOf(e, 1), e.def.family, ev.heavy, ev.finisher);
          if (ev.weak) {
            this.audio.weakHit();
            this.captionOnce('weakHit', t('combat.weak'), 'info', 2, 1000);
          }
          this.addShake(ev.heavy ? SHAKE.heavy : ev.finisher ? SHAKE.heavy * 0.6 : SHAKE.light);
        }
        // at the body (not above the head: at melee range a boss's head projects onto the boss bar)
        const quality = ev.armored ? 'armored' : ev.weak ? 'weak' : '';
        if (st.damageNumbers !== false) this.hud.number(String(ev.damage), e.x, e.y + Math.min(top * 0.6, 1.5), e.z, `${ev.heavy || ev.finisher ? 'heavy ' : ''}${quality}`, `${e.id}:${quality}`, this.numberSpan(e));
        this.emit('combat:hit', { target: 'enemy', id: e.id, kind: e.kind, damage: ev.damage, heavy: ev.heavy, x: e.x, z: e.z });
        break;
      }
      case 'bossOpening': {
        this.audio.opening(this.posOf(ev.e, 1));
        this.caption(this.openingCaption(ev.e), 'boss', Math.min(2400, ev.seconds * 1000));
        break;
      }
      case 'bossLesson': {
        const laub = ctx.state.state.flags['story.laub'] === true;
        const line = this.lessonLine;
        if (line && !line.started && ctx.loop.time - line.at > 3) this.lessonLine = null;
        const pending = ev.announce && laub && this.lessonLine?.group === ev.e.group;
        if (ev.announce && laub) {
          // Laub's lesson counts as taught only once her line has been shown whole (followLesson
          // marks it and checkpoints): a save and load in the middle gives it again (round thirteen).
          // She never cuts into her own line either (round-eleven retest F-Z2: the interrupted line
          // then played again from the start); the sim gives it again at this boss's next opening
          // (exposeBoss), also after a wipe or Continue from the checkpoint saved here, never twice.
          const flags = ctx.state.mutable.flags;
          delete flags[BOSS_OPENING_TAUGHT];
          delete flags[`combat.bossOpeningLesson.${ev.e.group}`];
        }
        ctx.save.autosave('combat-boss-lesson', true);
        if (!ev.announce) break;
        const text = bossOpeningLesson(ev.e.kind, ctx.loop.manual);
        if (laub) {
          if (!this.speaking && !pending) this.sayLesson(ev.e.group, text);
        } else this.caption(text, 'boss', 4400, true);
        break;
      }
      case 'immune': {
        const e = ev.e;
        if (!rm) this.visuals.glance(e.x, e.y + 0.5, e.z);
        this.audio.immune(this.posOf(e, 0.5));
        if (this.safe) this.captionOnce('safe', t('combat.safe'), 'info', 8);
        else this.showBannlichtHint(e);
        if (st.damageNumbers !== false) this.hud.number('–', e.x, e.y + 0.8, e.z, 'immune', undefined, this.numberSpan(e));
        break;
      }
      case 'bossGuard': {
        // the reveal / the phase roar: nobody is hurt for that moment — a soft glance, and "wait"
        const e = ev.e;
        if (!rm) this.visuals.glance(e.x, e.y + 1, e.z);
        this.audio.whiff();
        this.captionOnce('bossGuard', BOSS_GUARD[e.kind] ?? t('combat.bossGuard'), 'info', 5, 1800);
        break;
      }
      case 'immuneHint': {
        this.audio.whiff();
        if (ev.refilled) this.captionOnce('immuneRefill', t('combat.immuneRefill'), 'info', 12);
        break;
      }
      case 'reform': {
        // playtest round 10 (F-22 / F-34): shown every time (puff, a ring pulling in, a word over it),
        // explained in full the first time per kind; the bar said „formt sich neu“ beforehand
        const e = ev.e;
        if (!rm) this.visuals.hit(e.def.family, e.x, e.y + 0.6, e.z, 0, 0, false, st.reducedFlash);
        this.visuals.wave(e.x, e.y + 0.2, e.z, 1.6, 0.3, 0.45, e.kind === 'nebelling');
        this.audio.whiff();
        this.hud.number(t('combat.reform'), e.x, e.y + 1.3, e.z, 'immune', undefined, this.numberSpan(e));
        // the first reform per kind is a lesson: always shown (also with subtitles off), pinned so the
        // telegraph captions that follow cannot push it out
        if (!this.lessons.has(`reform:${e.kind}`)) {
          this.lessons.add(`reform:${e.kind}`);
          this.lastCaption.set('reform', ctx.loop.time);
          this.caption(t(reformLessonKey(e.kind)), 'info', 4600, true);
        } else this.captionOnce('reform', t('combat.reform'), 'info', 10, 1200);
        break;
      }
      case 'resist': {
        const e = ev.e;
        this.visuals.glance(e.x, e.y + 0.8, e.z);
        this.audio.immune(this.posOf(e, 0.8));
        this.captionOnce('resist', t('combat.resist', { name: e.title ?? e.def.name_de }), 'info', 6, 2000);
        break;
      }
      case 'killed': {
        const e = ev.e;
        const style = (DISSOLVE_STYLES as readonly string[]).includes(e.def.dissolve) ? (e.def.dissolve as DissolveKind) : 'mist';
        const gy = ctx.world.heightAt(e.x, e.z);
        if (ev.by !== 'env' || e.boss) this.visuals.pop(e, gy, st.reducedFlash);
        this.visuals.dissolve(e, style, st.reducedFlash);
        this.audio.dissolve(this.posOf(e, 1), style, e.boss);
        this.addShake(e.boss ? SHAKE.heavy * 1.5 : e.elite ? SHAKE.heavy : SHAKE.light * 1.5);
        if (e.boss) {
          // the wow: slow motion, a burst of its own matter, a column of light, a fountain of loot
          this.visuals.bossBurst(e, gy, st.reducedFlash);
          this.visuals.lootFountain(e.x, gy, e.z, st.reducedFlash);
          this.audio.bossDown();
          this.hud.hideTitle();
          this.titleLeft = 0;
          ctx.ui.hud.busy('reveal', false, 0);
          this.revealLeft = 0;
          if (!rm) this.deathSlow = 1.4;
          this.addShake(0.35);
          if (e.kind !== 'pikeur') this.captionOnce(`down:${e.id}`, t('combat.bossDown', { name: e.def.name_de }), 'boss', 0, 3200);
          // the blast throws you back a few steps, so its end is seen, not lived between its legs
          const pp = ctx.player.position;
          const dx = pp.x - e.x;
          const dz = pp.z - e.z;
          const dd = Math.hypot(dx, dz) || 1;
          const want = e.radius + 5;
          if (dd < want) {
            const sec = 0.55;
            const v = ((want - dd) * 2) / sec;
            ctx.player.impulse((dx / dd) * v, (dz / dd) * v, sec);
          }
        }
        const g = this.slice().groups[e.group];
        // an escort that drifted off after its pack was not undone by anyone: no fact to report
        if (e.escort && ev.by === 'env') break;
        const stairLoot = (g?.quest === 'q.k3.festsaal' && g.objective === 'glut') ||
          (e.escort && e.group === 'q.k3.festsaal.glut+escort');
        const dropAt = stairLoot ? { x: 1258.4, y: 346.2, z: -1126, room: 'B01.1.eg-vestibuel' } : undefined;
        this.emit('enemy:killed', { id: e.id, group: e.group, kind: e.kind, x: e.x, z: e.z, era: ctx.era.current, boss: e.boss, by: ev.by === 'skill' || ev.by === 'hazard' ? 'heavy' : ev.by, ...(g?.quest ? { quest: g.quest } : {}), ...(g?.objective ? { objective: g.objective } : {}), ...(e.escort ? { escort: true } : {}), ...(dropAt ? { dropAt } : {}) });
        // escorts give XP too; nothing for what drifted off or burst by itself
        // …but nothing for what a Rufer called out of the fog (no farming a caller)
        if ((!e.add || e.escort) && !e.called && ev.by !== 'env' && e.def.xp > 0) this.emit('xp:grant', { amount: Math.round(e.def.xp), reason: `enemy:${e.kind}`, x: e.x, z: e.z });
        if (ev.fixedDefeat) ctx.save.autosave('encounter-reinforcement', true);
        if (ev.e.kind === 'pikeur') ctx.save.autosave('pikeur-defeat', true);
        break;
      }
      case 'cleared':
        this.emit('enemy:cleared', { group: ev.group, kind: ev.kind });
        break;
      case 'bump':
        ctx.player.impulse(ev.vx, ev.vz, 0.12);
        break;
      case 'playerHit': {
        const p = this.sim.p;
        this.emit('player:damaged', { amount: ev.damage, hp: p.hp, max: p.max, by: ev.by, x: ev.x, z: ev.z });
        this.emit('combat:hit', { target: 'player', kind: ev.by, damage: ev.damage, heavy: ev.heavy, x: ev.x, z: ev.z });
        this.audio.hurt(ev.heavy);
        if (st.reducedMotion) this.captionOnce('hurt', t('combat.hurt'), 'info', 1.2, 1000);
        else {
          this.hud.hurt(0.45 + Math.min(0.55, ev.damage / 30));
          this.viewmodel.jolt();
        }
        this.addShake(SHAKE.player);
        // pushed 1.2 m away from the blow (a dodge roll keeps its own push)
        if (!this.sim.p.dodge) ctx.player.impulse(ev.pushX, ev.pushZ, 0.25, true);
        if (st.damageNumbers !== false) this.hud.vitalNumber(ev.damage, 'in');
        // where it came from, if off screen
        this.arrowAt(ev.x, ev.z, `hit:${ev.by}`);
        break;
      }
      case 'evade':
        this.audio.evade();
        break;
      case 'died':
        this.wakeBalms = this.sim.bossFightActive() ? this.bossAttempt?.balms ?? 0 : 0;
        this.bossAttempt = null;
        this.deadT = 0;
        this.emit('player:died', { by: ev.by });
        break;
      case 'dodge':
        ctx.player.impulse(ev.vx, ev.vz, ev.dur);
        this.emit('combat:dodge', { perfect: ev.perfect, stumble: ev.stumble });
        this.audio.dodge(ev.perfect);
        if (ev.perfect) this.captionOnce('perfect', t('combat.perfect'), 'info', 1.5, 900);
        else if (ev.stumble) this.captionOnce('stumble', t('combat.stumble'), 'info', 12, 1400);
        else if (st.reducedMotion) this.captionOnce('dodge', t('combat.dodged'), 'info', 1.2, 900);
        break;
      case 'step':
        // the light Hieb's step-in towards its target (playtest round 10, F-06 / F-37)
        ctx.player.impulse(ev.vx, ev.vz, ev.dur);
        break;
      case 'bann': {
        this.bannFx = { t: 1, x: ev.x, z: ev.z, yaw: ev.yaw, range: ev.range, angle: ev.angle };
        this.audio.bann();
        this.visuals.bannMotes(ev.x, ctx.player.position.y, ev.z, ev.yaw, ev.range, ev.angle);
        // the flare lights the lantern if it was dark (the pack will see you)
        if (!ctx.player.stats.lanternLit) this.emit('lantern:request', { lit: true });
        this.emit('combat:bann', { x: ev.x, z: ev.z, yaw: ev.yaw, range: ev.range, angle: ev.angle });
        break;
      }
      case 'stun': {
        const e = ev.e;
        this.audio.stun(this.posOf(e));
        break;
      }
      case 'heal':
        this.emit('player:healed', { amount: ev.amount, hp: this.sim.p.hp, max: this.sim.p.max, by: ev.by });
        if (st.damageNumbers !== false) this.hud.vitalNumber(ev.amount, 'heal');
        break;
      case 'phase': {
        const e = ev.e;
        this.emit('boss:phase', { id: e.id, kind: e.kind, phase: ev.phase, hp: e.hp });
        ctx.save.autosave('boss-phase', true);
        this.audio.roar(this.posOf(e, 1.5));
        this.captionOnce(`phase:${e.id}:${ev.phase}`, t('combat.phase', { name: e.def.name_de, n: ev.phase }), 'boss', 0, 2200);
        this.addShake(SHAKE.heavy);
        break;
      }
      case 'summon':
        break;
      case 'shot':
        this.audio.shot({ x: ev.p.x, y: ev.p.y, z: ev.p.z }, ev.p.kind.startsWith('irrlicht'));
        break;
      case 'impact':
        if (ev.p.lob) {
          this.audio.slam({ x: ev.p.tx, y: ctx.world.heightAt(ev.p.tx, ev.p.tz), z: ev.p.tz }, true);
          this.visuals.dust(ev.p.tx, ctx.world.heightAt(ev.p.tx, ev.p.tz), ev.p.tz, 2);
          if (Math.hypot(ev.p.tx - inp.x, ev.p.tz - inp.z) < 8) this.addShake(0.08);
        }
        break;
      case 'balk':
        this.audio.balk(this.posOf(ev.e, 1.5));
        this.captionOnce('balk', t('combat.balk'), 'boss', 3, 2400);
        break;
      case 'block':
        this.visuals.block(ev.x, ev.y, ev.z);
        this.captionOnce('block', t('combat.block'), 'info', 20, 2200);
        break;
      case 'leave':
        ctx.save.autosave('pikeur-departure', true);
        this.audio.verloren(this.posOf(ev.e, 2.4));
        this.caption(t('combat.leave'), 'boss departure', 3600, true);
        break;
      case 'burst':
        this.visuals.burst(ev.e.x, ctx.world.heightAt(ev.e.x, ev.e.z), ev.e.z, st.reducedFlash);
        this.audio.burst(this.posOf(ev.e, 0.4));
        if (ev.e.group === 'q.k3.festsaal.glut') {
          this.captionOnce('stair-glutling-burst', t('combat.glutlingBurst'), 'info', 2, 2400);
          this.emit('story:cue', { id: 'combat:stair-glutling-burst' });
        }
        break;
      case 'blink':
        this.visuals.glance(ev.fromX, ev.e.y, ev.fromZ);
        break;
      case 'tired':
        this.hud.denied();
        this.audio.denied();
        this.captionOnce('tired', t('combat.tired'), 'info', 4, 900);
        break;
      case 'noBann':
        this.hud.denied();
        this.audio.denied();
        this.captionOnce('noBann', t('combat.noBann'), 'info', 4, 1200);
        break;
      case 'charge':
        break;
      case 'chargeFull':
        this.audio.chargeFull();
        break;
      case 'combat':
        this.emit('combat:state', { inCombat: ev.on });
        // the dialogue card shrinks to a subtitle strip while fighting (story.css)
        if (typeof document !== 'undefined') document.body.classList.toggle('kq-in-combat', ev.on);
        // level / skill cards and tips wait until about 3 s after the fight
        ctx.ui.hud.busy('combat', ev.on, 3);
        break;
      case 'resetGroup':
        break;
      case 'intro': {
        const e = ev.e;
        if (e.kind === 'schuldbuch' && ctx.state.state.flags[`combat.bossOpeningLesson.${e.group}`] !== true) {
          this.bookBrief = { enemy: e, id: `laub.combat.bossOpening.${e.group}`, left: 8, presenting: false, seen: false, seenAt: 0, caption: false };
        }
        ctx.save.autosave('combat-boss-reveal', true);
        const [name, epithet] = BOSS_TITLE[e.kind] ?? [e.def.name_de, ''];
        this.hud.title(name, epithet);
        this.titleLeft = ev.dur - 0.3;
        // the reveal is the boss's moment: the story's dialogue waits it out (story held()); counted
        // in game time (update), so it ends with ?manual stepping too
        ctx.ui.hud.busy('reveal', true);
        this.revealLeft = ev.dur;
        this.audio.sting(e.kind);
        this.audio.roar(this.posOf(e, 1.5));
        if (!rm) this.introCam = { e, t: 0, dur: ev.dur };
        this.addShake(0.12);
        break;
      }
      case 'finishable':
        this.captionOnce(`finishable:${ev.e.id}`, t('combat.finishable', { name: ev.e.title ?? ev.e.def.name_de }), 'boss', 0, 2200);
        break;
      case 'finisher': {
        const e = ev.e;
        this.audio.finisher(this.posOf(e, 1));
        this.captionOnce('finisher', t('combat.finisher'), 'boss', 0.5, 1200);
        this.addShake(0.3);
        this.viewmodel.jolt();
        break;
      }
      case 'enrage':
        this.captionOnce(`enrage:${ev.e.id}`, t('combat.enrage', { name: ev.e.title ?? ev.e.def.name_de }), 'boss', 0, 1600);
        this.audio.eliteCall(this.posOf(ev.e, 1), ev.e.def.family);
        break;
      case 'packAlert': {
        const lead = this.sim.enemies.find((x) => x.elite && (x.group === ev.e.group || `${x.group}+escort` === ev.e.group) && x.state !== 'dissolve');
        if (lead) {
          this.captionOnce(`elite:${lead.id}`, t('combat.elite', { name: lead.title ?? lead.def.name_de }), 'boss', 0, 1800);
          this.audio.eliteCall(this.posOf(lead, 1), lead.def.family);
        }
        break;
      }
      case 'drift':
        break;
      // ---- combat variety pass ----
      case 'blocked': {
        const e = ev.e;
        const dx = e.x - inp.x;
        const dz = e.z - inp.z;
        const dd = Math.hypot(dx, dz) || 1;
        if (!rm) this.visuals.guardSpark(e.x - (dx / dd) * e.radius, e.y + 1, e.z - (dz / dd) * e.radius, dx / dd, dz / dd, st.reducedFlash);
        this.audio.blocked(this.posOf(e, 1));
        if (!rm) this.viewmodel.jolt();
        this.addShake(SHAKE.light);
        if (st.damageNumbers !== false) this.hud.number('–', e.x, e.y + 1.2, e.z, 'armored', e.id, this.numberSpan(e));
        this.captionOnce('blocked', t('combat.blocked'), 'info', 8, 2400);
        break;
      }
      case 'guardBreak':
        if (!rm) this.visuals.guardBreak(ev.e.x, ev.e.y + 1, ev.e.z);
        this.audio.guardBreak(this.posOf(ev.e, 1));
        this.addShake(SHAKE.heavy * 0.6);
        this.captionOnce('guardBreak', t('combat.guardBreak'), 'boss', 3, 1300);
        break;
      case 'crustBreak':
        if (!rm) this.visuals.guardBreak(ev.e.x, ev.e.y + 1.2, ev.e.z);
        this.audio.guardBreak(this.posOf(ev.e, 1.2));
        this.captionOnce('crustBreak', t('combat.crustBreak'), 'info', 8, 1600);
        break;
      case 'flank':
        this.captionOnce('flank', t('combat.flank'), 'info', 10, 1000);
        break;
      case 'ward': {
        for (const o of ev.targets) this.visuals.shatter(o.x, o.y + 0.8, o.z, false, st.reducedFlash);
        this.audio.veil(this.posOf(ev.e, 1.5), false);
        this.captionOnce('ward', t(ctx.input.touchMode ? 'combat.ward.touch' : 'combat.ward', { key: actionLabel(ctx.input, 'bannlicht', 1, 'KeyG') }), 'info', 12, 2600);
        break;
      }
      case 'wardBreak':
        this.visuals.shatter(ev.e.x, ev.e.y + 0.8, ev.e.z, false, st.reducedFlash);
        this.audio.veil(this.posOf(ev.e, 1), true);
        this.captionOnce('wardBreak', t('combat.wardBreak'), 'info', 4, 1200);
        break;
      case 'warded':
        if (!rm) this.visuals.glance(ev.e.x, ev.e.y + 0.8, ev.e.z);
        this.captionOnce('warded', t('combat.warded'), 'info', 10, 1800);
        break;
      case 'reflect': {
        const e = ev.e;
        this.visuals.reflectBeam(e.x, e.y, e.z, inp.x, inp.y + 1.4, inp.z, st.reducedFlash, st.reducedMotion);
        this.audio.reflect(this.posOf(e, 0), false);
        this.captionOnce('reflect', t('combat.reflect'), 'boss', 6, 2800);
        break;
      }
      case 'crack':
        this.visuals.shatter(ev.e.x, ev.e.y, ev.e.z, true, st.reducedFlash);
        this.audio.reflect(this.posOf(ev.e, 0), true);
        this.captionOnce('crack', t('combat.crack'), 'info', 4, 1200);
        break;
      case 'dazzled':
        this.hud.denied();
        this.audio.denied();
        this.captionOnce('dazzled', t('combat.dazzled'), 'info', 3, 1200);
        break;
      case 'call':
        this.audio.call(this.posOf(ev.e, 2));
        this.captionOnce('call', t('combat.call', { n: ev.n }), 'boss', 4, 2000);
        break;
      case 'callBroken':
        this.audio.callBroken(this.posOf(ev.e, 2));
        this.captionOnce('callBroken', t('combat.callBroken'), 'info', 2, 1100);
        break;
      case 'emerge': {
        const e = ev.e;
        this.visuals.emerge(e.x, ctx.world.heightAt(e.x, e.z), e.z);
        this.audio.emerge(this.posOf(e, 0.5));
        this.arrowFor(e);
        break;
      }
      case 'waveIncoming': {
        const gy = ctx.world.heightAt(ev.x, ev.z);
        this.visuals.emerge(ev.x, gy, ev.z);
        this.audio.waveIncoming({ x: ev.x, y: gy + 1, z: ev.z });
        const rel = wrapAngle(ctx.player.yaw - headingOf(ev.x - inp.x, ev.z - inp.z));
        if (ev.group === BAUMAGAZIN_WAVE) {
          const message = t('combat.wave.baumagazin');
          if (st.subtitles === false) this.caption(message, 'boss', 4200, true);
          else ctx.ui.hud.subtitle(null, `[${message}]`, 4200);
        } else this.captionOnce('wave', t(Math.abs(rel) > 2.1 ? 'combat.wave' : 'combat.wave.side'), 'boss', 6, 2400);
        // the wave always gets its arrow when off screen (that is the point: turn round)
        if (st.soundIndicators !== false && !ctx.ui.hud.staged && Math.abs(rel) > (35 * Math.PI) / 180) this.hud.arrow(`wave:${ev.group}`, rel);
        break;
      }
      case 'hazard': {
        const d = Math.hypot(ev.x - inp.x, ev.z - inp.z);
        if (d < 18) this.audio.hazardWarn({ x: ev.x, y: ctx.world.heightAt(ev.x, ev.z) + 2, z: ev.z }, ev.kind);
        if (ev.kind === 'stone' && !this.lastCaption.has('hazard.lure') && st.subtitles !== false) {
          this.lastCaption.set('hazard.lure', ctx.loop.time);
          this.caption(t('combat.hazard.lure'), 'info', 3600, true);
        } else if (d < ev.r + 4) {
          this.captionOnce(`hazard.${ev.kind}`, t(`combat.hazard.${ev.kind}`), 'info', 10, 1800);
        }
        break;
      }
      case 'hazardHit': {
        const gy = ctx.world.heightAt(ev.x, ev.z);
        this.visuals.hazardLand(ev.kind, ev.x, gy, ev.z, ev.r, st.reducedFlash);
        this.audio.hazardLand({ x: ev.x, y: gy, z: ev.z }, ev.kind);
        if (Math.hypot(ev.x - inp.x, ev.z - inp.z) < ev.r + 5) this.addShake(ev.kind === 'stone' ? 0.1 : 0.04);
        break;
      }
      case 'skill': {
        const pp = ctx.player.position;
        if (ev.id === 'ausfall') {
          ctx.player.impulse(ev.vx, ev.vz, ev.dur);
          this.lungeFrom = { x: pp.x, z: pp.z };
          this.audio.lunge();
        } else if (ev.id === 'erdstoss') this.audio.slamRaise();
        else this.audio.whirl();
        break;
      }
      case 'skillImpact': {
        // the Erdstoß's ring and the Wirbel mow what stands around
        if (ev.id !== 'ausfall') this.emit('combat:arc', { x: ev.x, z: ev.z, yaw: inp.yaw, reach: ev.r, arcDeg: 360, heavy: true });
        if (ev.id === 'erdstoss') {
          this.visuals.groundSlam(ev.x, ctx.world.heightAt(ev.x, ev.z), ev.z, ev.r, st.reducedFlash);
          this.audio.groundSlam();
          this.addShake(0.22);
          this.viewmodel.jolt();
        }
        break;
      }
      case 'skillDenied': {
        if (ev.why === 'locked') break;
        const name = t(`combat.skill.${ev.id}`);
        this.hud.denied();
        this.audio.denied();
        if (ev.why === 'cooldown') this.captionOnce(`cd:${ev.id}`, t('combat.skill.cooldown', { name, s: Math.ceil(this.sim.p.cds[ev.id]) }), 'info', 1.5, 900);
        else if (ev.why === 'tired') this.captionOnce('skill.tired', t('combat.skill.tired', { name }), 'info', 3, 1000);
        break;
      }
      case 'deflect':
        this.visuals.glance(ev.p.x, ev.p.y, ev.p.z);
        this.audio.evade();
        break;
    }
    void rm;
  }

  /** The body a damage number must keep clear of: half its width and its height (m). */
  private numberSpan(e: Enemy): { r: number; top: number; base: number } {
    const hull = this.visuals.hullOf(e);
    return { r: Math.max(e.radius, Math.min(hull.r, hull.f + 0.5)), top: e.y + this.visuals.topOf(e), base: e.y };
  }

  private arrowFor(e: Enemy): void {
    this.arrowAt(e.x, e.z, e.id);
  }

  private arrowAt(x: number, z: number, id: string): void {
    if (this.ctx.settings.state.soundIndicators === false) return;
    // a boss reveal or a staged climax: no markers round the edge of the picture
    if (this.ctx.ui.hud.staged) return;
    const pl = this.ctx.player;
    // third person: the chevrons round the character show every enemy out of the picture
    if (pl.thirdPerson) return;
    const rel = wrapAngle(pl.yaw - headingOf(x - pl.position.x, z - pl.position.z));
    // within the view (±35°): no arrow needed
    if (Math.abs(rel) < (35 * Math.PI) / 180) return;
    this.hud.arrow(id, rel);
  }

  /**
   * A boss's reveal: the view turns to it and pulls back a little, then hands back (the player's
   * own yaw is untouched; reduced motion skips it). It eases in and out over the intro.
   */
  private revealCamera(dt: number): void {
    const c = this.introCam;
    if (!c) return;
    c.t += dt;
    const e = c.e;
    if (c.t >= c.dur || e.state === 'dissolve' || this.ctx.settings.state.reducedMotion || !this.sim.enemies.includes(e)) {
      this.introCam = null;
      return;
    }
    const k = c.t / c.dur;
    const w = k < 0.22 ? smooth(k / 0.22) : k > 0.78 ? smooth((1 - k) / 0.22) : 1;
    const cam = this.ctx.camera;
    const top = this.visuals.topOf(e);
    _target.set(e.x, e.y + top * 0.62, e.z);
    // frame it: dolly along the line to a distance where the boss fills the view (playtest round 4:
    // the Schuldbuch was 60 px tall at a 23 m reveal), or pull back a little when it is too close
    _back.set(cam.position.x - e.x, 0, cam.position.z - e.z);
    const d = _back.length() || 1;
    _back.multiplyScalar(1 / d);
    const want = Math.max(6.5, top * 1.9);
    const move = Math.max(-16, Math.min(1.6, want - d));
    cam.position.addScaledVector(_back, move * w);
    const ground = this.ctx.world.heightAt(cam.position.x, cam.position.z) + 1.3;
    cam.position.y = Math.max(ground, cam.position.y + 0.45 * w);
    _look.lookAt(cam.position, _target, _up);
    _qLook.setFromRotationMatrix(_look);
    cam.quaternion.slerp(_qLook, w * 0.92);
    cam.updateMatrixWorld();
  }

  /**
   * Camera clearance (round 6): a big body — a boss, a Steinfresser, an elite — never wedges the
   * lens. When the camera ends up inside a body's hull (shoved by a charge, a dodge into it, an arm
   * swung over you) the view eases back out along the line from its axis, a little up, until it
   * sits just outside; the player's own position (and the fight) is untouched. What still overlaps
   * dithers (visuals.occlusionVis). A bump, never a jolt: it eases in and out.
   */
  private cameraClearance(dt: number): void {
    const cam = this.ctx.camera;
    let need = 0;
    let dx = 0;
    let dz = 0;
    for (const e of this.sim.enemies) {
      if (e.state === 'dissolve' || e.state === 'leave') continue;
      const hull = this.visuals.hullOf(e);
      const reach = Math.max(e.radius, hull.r, hull.f);
      // only bodies big enough to swallow the view (a Nebelling's puff is dithered, not pushed)
      if (reach < 0.9 && !e.boss) continue;
      const top = this.visuals.topOf(e);
      if (cam.position.y < e.y - 0.5 || cam.position.y > e.y + top + 0.5) continue;
      const ox = cam.position.x - e.x;
      const oz = cam.position.z - e.z;
      const d = Math.hypot(ox, oz);
      if (d > reach + 1 || d < 1e-3) continue;
      const q = hullDistance(e, hull, cam.position.x, cam.position.z);
      // a boss is kept a step further off: outside its hull is not yet seeing it
      const want = e.boss ? 1.3 : 1.08;
      if (q >= want) continue;
      // how far out along the radial line until the hull is cleared (the ellipse scales with d)
      const out = Math.min(e.boss ? 3 : 1.2, d * (want / Math.max(q, 0.2) - 1));
      if (out > need) {
        need = out;
        dx = ox / d;
        dz = oz / d;
      }
    }
    const k = Math.min(1, dt * (need > this.clearPull ? 9 : 3));
    this.clearPull += (need - this.clearPull) * k;
    if (need > 0) this.clearDir.set(dx, 0, dz);
    if (this.clearPull < 0.005) {
      this.clearPull = 0;
      return;
    }
    cam.position.addScaledVector(this.clearDir, this.clearPull);
    cam.position.y += this.clearPull * 0.25;
    // never into the ground (a slope behind you)
    const ground = this.ctx.world.heightAt(cam.position.x, cam.position.z) + 0.6;
    if (cam.position.y < ground) cam.position.y = ground;
    cam.updateMatrixWorld();
  }

  /** Where the current (locked or soft) target stands, for the avatar to face. */
  private targetPos(): { x: number; z: number } | null {
    const id = this.targeting.current;
    const e = id ? this.cands.find((c) => c.id === id) : undefined;
    return e ? { x: e.x, z: e.z } : null;
  }

  /** How far the camera is pulled back out of a body right now (m; debug / tests). */
  get cameraPull(): number {
    return this.clearPull;
  }

  private addShake(a: number): void {
    if (this.ctx.settings.state.reducedMotion) return;
    this.trauma = Math.min(0.6, this.trauma + a);
  }

  // ---- frame ------------------------------------------------------------------------------------

  frame(frameDt: number): void {
    const ctx = this.ctx;
    this.installHooks();
    // with ?manual (tests) a render frame does not advance the simulation: keep the visuals in step
    const dt = ctx.loop.manual ? Math.min(frameDt, 1 / 60) : frameDt;
    const st = ctx.settings.state;
    this.framePendingAbility(frameDt);
    const cam = ctx.camera;
    const pl = ctx.player;
    const p = this.sim.p;
    const frozen = this.sim.freeze > 0;
    // camera shake (off with reduced motion): trauma² of small rotations and offsets
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    if (!st.reducedMotion && this.trauma > 0.001) {
      const k = this.trauma * this.trauma;
      const tt = ctx.loop.time * 38;
      cam.rotation.x += Math.sin(tt * 1.3) * k * 0.35;
      cam.rotation.y += Math.sin(tt * 1.7 + 1) * k * 0.35;
      cam.position.y += Math.sin(tt * 2.1 + 2) * k * 0.25;
      cam.updateMatrixWorld();
      this.shakeNow = k;
    } else this.shakeNow = 0;
    this.revealCamera(dt);
    this.cameraClearance(dt);
    // the Bannlicht flare: the lantern blazes for a moment (local, never a full-screen flash)
    if (this.bannFx) {
      this.bannFx.t = Math.max(0, this.bannFx.t - dt / 0.55);
      const f = this.bannFx.t;
      // (round 9: ×4 lantern light under bloom blew the frame to white; now a firm, tonemapped pulse)
      const boost = st.reducedFlash ? 0.8 : 1.5;
      const L = atmosphere.uLantern.value;
      if (L.lengthSq() < 0.01) L.set(1, 0.58, 0.24).multiplyScalar(2.7 * f);
      else L.multiplyScalar(1 + boost * f);
      atmosphere.uLanternRadius.value = (atmosphere.uLanternRadius.value as number) * (1 + 0.5 * f);
      if (f <= 0) this.bannFx = null;
    }
    lanternPose.side = -1;
    lanternPose.lift = this.bannFx ? this.bannFx.t : 0;
    // world visuals
    this.visuals.frame({
      enemies: this.sim.enemies,
      projectiles: this.sim.projectiles,
      rings: this.sim.rings,
      camera: cam,
      viewportH: ctx.renderer.domElement.clientHeight || window.innerHeight,
      time: ctx.loop.time,
      dt: this.deathSlow > 0 ? dt * 0.3 : dt,
      frozen,
      heightAt: (x, z) => ctx.world.heightAt(x, z),
      reducedFlash: st.reducedFlash || st.reducedMotion,
      reducedMotion: st.reducedMotion,
      bann: this.bannFx,
      // the reveal camera looks at the boss: nothing may stand in the way of it
      focus: this.introCam ? [{ x: this.introCam.e.x, y: this.introCam.e.y + this.visuals.topOf(this.introCam.e) * 0.5, z: this.introCam.e.z, id: this.introCam.e.id }] : undefined,
    });
    // an ability under way: the Wirbel's ring of motes, the Ausfall's streak
    if (p.skill && !frozen && !st.reducedMotion) {
      const gy = ctx.world.heightAt(pl.position.x, pl.position.z);
      if (p.skill.id === 'wirbel') this.visuals.whirl(pl.position.x, gy + 0.2, pl.position.z, SKILLS.wirbel.radius * 0.7, ctx.loop.time, st.reducedFlash);
      if (p.skill.id === 'ausfall' && this.lungeFrom) {
        this.visuals.lungeStreak(this.lungeFrom.x, gy + 1.1, this.lungeFrom.z, pl.position.x, pl.position.z, st.reducedFlash);
        this.lungeFrom = { x: pl.position.x, z: pl.position.z };
      }
    } else this.lungeFrom = null;
    // the staff
    const f = ctx.state.state.flags;
    const sw = p.swing;
    const armed = this.armed();
    this.viewmodel.frame({
      camera: cam,
      dt,
      time: ctx.loop.time,
      frozen,
      swing: sw ? { kind: sw.kind, combo: sw.combo, t: sw.t, dur: sw.dur } : null,
      skill: p.skill ? { id: p.skill.id, t: p.skill.t, dur: p.skill.dur } : null,
      charge: p.charging ? Math.min(1, Math.max(0, (p.hold - 0.18) / (1.0 - 0.18))) : null,
      dodge: p.dodge ? p.dodge.t / DODGE.dur : null,
      drink: p.drink,
      flare: this.bannFx?.t ?? 0,
      hurt: 0,
      moving: this.moving,
      // Both camera modes use the equipped staff once it is in the inventory.
      hidden: pl.flying || ctx.ui.modals.count > 0 || (this.deadT >= 0 && this.caughtSent) || !armed || ctx.pause.reasons.has('title'),
      lowered: (f['combat.disabled'] === true && !forageOnly(f)) || pl.stance === 'prone',
      reducedMotion: st.reducedMotion,
      reducedFlash: st.reducedFlash,
      thirdPerson: pl.thirdPerson,
      swingYaw: sw?.yaw ?? pl.yaw,
      inCombat: p.inCombat,
      dead: this.deadT >= 0,
      armed,
      target: this.targetPos(),
    });
    // the third-person camera frames the fight (pull back so every enemy near you fits)
    this.cands = this.candidates();
    const fight: typeof cameraHints.fight = [];
    let bossR = 0;
    if (p.inCombat) {
      for (const c of this.cands) {
        if (!c.aggro || Math.hypot(c.x - pl.position.x, c.z - pl.position.z) > 16) continue;
        fight.push({ x: c.x, z: c.z, r: c.r, top: c.top });
        if (c.boss) bossR = Math.max(bossR, c.r);
      }
    }
    cameraHints.fight = fight;
    cameraHints.boss = bossR;
    cameraHints.bodies = this.cands.filter((c) => c.boss && Math.hypot(c.x - pl.position.x, c.z - pl.position.z) < 14).map((c) => ({ x: c.x, z: c.z, r: c.r, top: c.top }));
    this.targeting.frame({
      dt,
      time: ctx.loop.time,
      camera: cam,
      c: this.cands,
      player: pl.renderPos,
      third: pl.thirdPerson,
      heightAt: (x, z) => ctx.world.heightAt(x, z),
      viewYaw: pl.yaw,
      inCombat: p.inCombat && !p.dead,
      staged: ctx.ui.hud.staged,
      reducedMotion: st.reducedMotion,
      viewportW: ctx.renderer.domElement.clientWidth || window.innerWidth,
      viewportH: ctx.renderer.domElement.clientHeight || window.innerHeight,
    });
    // HUD
    const bannFrac = p.bann < p.bannMax ? Math.min(1, p.bannT / Math.max(0.1, this.sim.opt.stats.bannRecharge)) : 1;
    this.hud.setVitals({ hp: p.hp, max: p.max, st: p.st.stamina, stMax: p.st.max, exhausted: p.st.exhausted, bann: p.bann, bannMax: p.bannMax, bannFrac, calm: !p.inCombat, key: actionLabel(ctx.input, 'bannlicht', 0, 'Mouse2') });
    // the abilities row (dock 'vitals' 25)
    const slots: SkillSlot[] = (this.sim.opt.skills ?? []).map((id) => {
      const cd = skillCooldown(id, this.sim.opt.gentle);
      const left = Math.max(0, p.cds[id]);
      return { id, name: t(`combat.skill.${id}`), key: this.skillKey(id), frac: left <= 0 ? 1 : Math.max(0, Math.min(0.999, 1 - left / cd)), left, tired: p.st.exhausted || p.st.stamina < SKILLS[id].cost * this.sim.opt.stats.staminaCost };
    });
    this.hud.setSkills(slots, !p.inCombat);
    const b = this.sim.boss();
    if (b) {
      const marks = b.def.phases ?? [];
      const weak = bossOpeningVisible(b);
      const phase = `Phase ${b.phase} von ${marks.length + 1}`;
      const label = BOSS_OPENING_LABEL[b.kind] ?? t('combat.open');
      this.hud.setBoss({ name: b.def.name_de, frac: b.hp / b.maxHp, phase: b.phase, phases: marks.length + 1, marks, sub: weak ? `${phase} · ◆ ${label}` : phase, weak });
    } else this.hud.setBoss(null);
    const pips: PipTarget[] = [];
    for (const e of this.sim.enemies) {
      if (e.boss || e.state === 'dissolve') continue;
      const d = Math.hypot(e.x - pl.position.x, e.z - pl.position.z);
      const show = d < 32 && (e.aggro || e.hp < e.maxHp || e.stun > 0);
      // over the body's crown (not floating above it): the bar sits on the silhouette
      pips.push({ id: e.id, x: e.x, y: e.y + this.visuals.topOf(e) + 0.05, z: e.z, frac: e.hp / e.maxHp, gebannt: e.stun > 0, immune: e.def.needsBann === true && e.stun <= 0, show: (show || e.elite) && this.barInSight(e, cam.position), dist: Math.hypot(e.x - cam.position.x, e.z - cam.position.z), title: e.title, finish: e.finishable, trait: traitOf(e) });
    }
    const lowHp = p.dead ? 0 : Math.max(0, (0.3 - p.hp / p.max) / 0.3);
    this.hud.frame({ dt, camera: cam, reducedFlash: st.reducedFlash, reducedMotion: st.reducedMotion, lowHp, pips, dazzle: p.dazzle, staged: ctx.ui.hud.staged });
    const stone = this.sim.hazards.find((hazard) => hazard.kind === 'stone' &&
      Math.hypot(hazard.x - pl.position.x, hazard.z - pl.position.z) < hazard.r + 4);
    cam.getWorldDirection(this.stoneForward);
    const dx = stone ? stone.x - cam.position.x : 0;
    const dz = stone ? stone.z - cam.position.z : 0;
    const behind = !!stone && dx * this.stoneForward.x + dz * this.stoneForward.z < 0;
    let cue: string | null = null;
    if (behind && !ctx.ui.hud.staged) {
      const right = -this.stoneForward.z * dx + this.stoneForward.x * dz > 0;
      cue = right ? `${t('combat.hazard.behind')} ↱` : `↰ ${t('combat.hazard.behind')}`;
    }
    this.hud.setStoneCue?.(cue);
    this.audio.heartbeat(dt, lowHp);
  }

  private stoneInView(x: number, z: number): boolean {
    const { camera, world } = this.ctx;
    const y = world.heightAt(x, z);
    this.stonePoint.set(x, y + 0.1, z).project(camera);
    if (Math.abs(this.stonePoint.x) > 0.85 || Math.abs(this.stonePoint.y) > 0.85 ||
        this.stonePoint.z < -1 || this.stonePoint.z > 1) return false;
    const lens = camera.position;
    const steps = Math.ceil(Math.hypot(x - lens.x, z - lens.z) / 0.5);
    for (let i = 1; i < steps; i++) {
      const f = i / steps;
      const px = lens.x + (x - lens.x) * f;
      const pz = lens.z + (z - lens.z) * f;
      const py = lens.y + (y + 0.1 - lens.y) * f;
      if (world.heightAt(px, pz) > py || world.collider.hits(px, pz, 0.08, py)) return false;
    }
    return true;
  }

  /**
   * No bar over an enemy the lens cannot see for a wall (round 22: a Glutkern's bar hung on the
   * window wall of the vestibule). Checked every `BAR_SIGHT_EVERY` s per enemy with the collider's
   * allocation-free probe, at the enemy's own storey; `barSight` forgets the bodies that are gone.
   */
  private barInSight(e: Enemy, lens: { x: number; z: number }): boolean {
    const now = this.ctx.loop.time;
    const seen = this.barSight.get(e.id);
    if (seen && now - seen.at < BAR_SIGHT_EVERY) return seen.ok;
    const feet = e.y - e.hover;
    const indoors = typeof this.ctx.state.state.flags['interior.room'] === 'string';
    const ok = barSightFree(lens, e, (x, z) => this.ctx.world.collider.hits(x, z, 0.08, feet), indoors);
    if (seen) {
      seen.at = now;
      seen.ok = ok;
    } else {
      if (this.barSight.size > 64) this.barSight.clear();
      this.barSight.set(e.id, { at: now, ok });
    }
    return ok;
  }

  private openingCaption(e: Enemy): string {
    return t('combat.bossOpening', { label: BOSS_OPENING_LABEL[e.kind] ?? t('combat.open') });
  }

  // ---- debug hooks --------------------------------------------------------------------------------

  private installHooks(): void {
    if (this.hooksInstalled || typeof window === 'undefined' || !window.kq) return;
    this.hooksInstalled = true;
    const self = this;
    const ctx = this.ctx;
    const find = (idOrGroup: string) => self.sim.enemies.filter((e) => e.id === idOrGroup || e.group === idOrGroup || e.kind === idOrGroup);
    let n = 0;
    const hooks: CombatHooks = {
      state() {
        const s = structuredClone(self.slice());
        const b = self.sim.boss();
        return { ...s, inCombat: self.sim.p.inCombat, exhausted: self.sim.p.st.exhausted, dead: self.sim.p.dead, god: self.sim.p.god, boss: b ? { kind: b.kind, hp: b.hp, max: b.maxHp, phase: b.phase } : null };
      },
      spawn(kind, o = {}) {
        if (!KINDS.includes(kind)) throw new Error(`unknown enemy kind '${kind}'`);
        const pl = ctx.player;
        const dist = o.dist ?? 6;
        const yaw = pl.yaw - ((o.angle ?? 0) * Math.PI) / 180;
        const fw = forwardOf(yaw);
        const x = o.x ?? pl.position.x + fw.x * dist;
        const z = o.z ?? pl.position.z + fw.z * dist;
        const group = o.group ?? `debug.${kind}.${++n}`;
        const def = enemyDef(kind)!;
        ctx.events.emit('enemy:spawn', { group, kind, x, z, era: (o.era ?? ctx.era.current) as never, count: o.count ?? 1, radius: o.radius ?? 2.5, boss: o.boss ?? def.boss === true, tier: o.tier ?? 1, ...(o.time ? { time: o.time } : {}) });
        // materialise now (manual stepping)
        self.sim.sync(ctx.era.current, self.timeOfDay(), pl.position.x, pl.position.z);
        for (const e of self.sim.enemies) if (e.group === group) e.heading = headingOf(pl.position.x - e.x, pl.position.z - e.z);
        return group;
      },
      kill(target) {
        return self.sim.killNow(target);
      },
      hit(count = 1) {
        for (let i = 0; i < count; i++) {
          ctx.input.simulate('KeyK', true);
          ctx.loop.step(1);
          ctx.input.simulate('KeyK', false);
          ctx.loop.step(Math.ceil(0.4 * 60));
        }
      },
      bann() {
        ctx.input.simulate('KeyG', true);
        ctx.loop.step(1);
        ctx.input.simulate('KeyG', false);
      },
      dodge() {
        ctx.input.simulate('Space', true);
        ctx.loop.step(1);
        ctx.input.simulate('Space', false);
      },
      god(on) {
        self.sim.p.god = on ?? !self.sim.p.god;
        return self.sim.p.god;
      },
      groups() {
        return structuredClone(self.slice().groups);
      },
      enemies() {
        return self.sim.enemies.map((e) => ({ id: e.id, group: e.group, kind: e.kind, x: e.x, y: e.y, z: e.z, hp: e.hp, max: e.maxHp, state: e.state, stun: e.stun, phase: e.phase, heading: e.heading }));
      },
      place(id, x, z, facePlayer = true) {
        const pl = ctx.player.position;
        for (const e of find(id)) {
          e.x = x;
          e.z = z;
          e.y = ctx.world.heightAt(x, z) + e.hover;
          e.home = { x, z };
          if (facePlayer) e.heading = headingOf(pl.x - x, pl.z - z);
        }
      },
      windup(id, attack, progress = 0.6) {
        const pl = ctx.player.position;
        for (const e of find(id)) {
          const a = e.def.attacks.find((x) => x.id === attack) ?? e.def.attacks.find((x) => x.kind === 'area') ?? e.def.attacks[0];
          if (!a) continue;
          e.aggro = true;
          e.engaged = true;
          e.heading = headingOf(pl.x - e.x, pl.z - e.z);
          (self.sim as unknown as { beginWindup(e: Enemy, a: unknown, inp: SimInput): void }).beginWindup(e, a, self.input());
          e.t = e.windup * progress;
          for (const r of self.sim.rings) if (r.owner === e.id) r.t = r.dur * progress;
        }
      },
      freeze(on) {
        self.frozenAI = on ?? !self.frozenAI;
      },
      skill(id) {
        const why = self.sim.skillReady(id);
        const code = ({ ausfall: 'KeyT', erdstoss: 'KeyY', wirbel: 'KeyU' } as const)[id];
        ctx.input.simulate(code, true);
        ctx.loop.step(1);
        ctx.input.simulate(code, false);
        return why;
      },
      hurt(amount) {
        self.sim.hurtPlayer(amount, 'debug', { x: ctx.player.position.x + 1, z: ctx.player.position.z });
      },
      heal(amount) {
        if (amount === undefined) self.restore('debug');
        else self.sim.heal(amount, 'debug');
      },
      events() {
        return self.log.slice();
      },
      shake() {
        return self.shakeNow;
      },
      sim() {
        return self.sim;
      },
      view() {
        const vis: Record<string, number> = {};
        for (const e of self.sim.enemies) vis[e.id] = self.visuals.visOf(e.id);
        return { pull: self.clearPull, vis };
      },
      lock(id) {
        const pl = self.ctx.player;
        self.cands = self.candidates();
        if (id === undefined) self.targeting.press(self.cands, pl.position.x, pl.position.z, pl.yaw);
        else self.targeting.locked = id;
        return self.targeting.locked;
      },
      target() {
        return { locked: self.targeting.locked, soft: self.targeting.soft };
      },
      report() {
        return self.fights.report();
      },
      reset() {
        self.fights.reset();
      },
    };
    window.kq.combat = hooks;
  }
}

/** Clearance (m) an enemy keeps from the walls of a palace room. */
const ENEMY_WALL_R = 0.3;
/** How often (s) a bar checks for a wall between the lens and its enemy. */
const BAR_SIGHT_EVERY = 0.2;

/**
 * Is the way from the lens to an enemy free of walls? The last metre before each end is left out:
 * the lens sits against walls all the time and a body may lean on one. Only while the player is in
 * a room (`indoors`): outdoors the collider's probe also answers for fences, carts, benches and tree
 * trunks, which a bar is seen over or past (review of PR 222: the Zwinger's and the Baumagazin's
 * bars would blink out behind every fence post and cart).
 */
export function barSightFree(lens: { x: number; z: number }, enemy: { x: number; z: number }, blocked: (x: number, z: number) => boolean, indoors = true): boolean {
  if (!indoors) return true;
  const dx = enemy.x - lens.x;
  const dz = enemy.z - lens.z;
  const d = Math.hypot(dx, dz);
  if (d < 2.4) return true;
  const a = 1 / d;
  return lineFree(lens.x + dx * a, lens.z + dz * a, enemy.x - dx * a, enemy.z - dz * a, blocked, 0.3);
}

/** What the HP pip should say about an enemy (combat variety pass). */
function traitOf(e: Enemy): PipTarget['trait'] {
  if (e.ward > 0) return 'veil';
  // paper and mist that will pull together once more: said on the bar before it happens (round 10)
  if (canReform(e) && e.hp <= e.maxHp * 0.5) return 'reform';
  const crust = crustState(e);
  if (crust !== 'none') return crust === 'closed' ? 'crust' : crust === 'cracked' ? 'cracked' : 'bare';
  if (e.def.guard && e.guardBroken <= 0) return 'guard';
  if (e.def.reflectsBann && !e.cracked) return 'mirror';
  if (e.kind === 'rufer') return 'caller';
  return undefined;
}

function damageRows(settings: SettingsStore): SettingsRow[] {
  const s = settings.state;
  const set = (fn: (d: Settings) => void, key: string) => settings.update(fn, key);
  const box = h('input', {
    type: 'checkbox',
    id: 'set-damage-numbers',
    checked: s.damageNumbers !== false,
    'aria-label': t('settings.damageNumbers'),
    'data-testid': 'set-damage-numbers',
    onchange: (e: Event) => set((d) => (d.damageNumbers = (e.target as HTMLInputElement).checked), 'damageNumbers'),
  });
  return [[t('settings.damageNumbers'), box, 'game', t('settings.damageNumbers.help')]];
}

const _fightM = new Matrix4();
const _fightFrustum = new Frustum();
const _fightP = new Vector3();
const _target = new Vector3();
const _back = new Vector3();
const _up = new Vector3(0, 1, 0);
const _look = new Matrix4();
const _qLook = new Quaternion();
const smooth = (x: number) => {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
};

let sys: Combat | null = null;

export default defineSystem({
  id: 'combat',
  after: ['hunt', 'menagerie', 'progression'],
  init(ctx: GameContext) {
    const combat = (sys = new Combat(ctx));
    ctx.combatTargets = () => combat.targets();
  },
  update(dt) {
    sys?.update(dt);
  },
  frame(dt) {
    sys?.frame(dt);
  },
  dispose() {
    sys?.dispose();
    sys?.viewmodel.dispose();
    sys?.targeting.dispose();
    sys = null;
  },
});
