/**
 * The combat simulation (docs/ACTION-RPG.md §4–§5): the player's resources and moves, enemy groups,
 * the AI with its telegraphs, projectiles, ground rings and the bosses. Pure TypeScript — no
 * three.js, no DOM, no events bus: the system (index.ts) feeds it input and turns its `SimEvent`s
 * into contract events, sound, particles and HUD. Deterministic for a given input sequence.
 *
 * Hit-stop is LOCAL: `freeze` stops this simulation (enemies, projectiles, the swing) for a few
 * frames; the game loop, the player's walking and every other system keep running.
 */
import { ELITES, ENEMIES, enemyDef } from '../../rpg/enemies';
import { isCleared } from '../../rpg/enemy-groups';
import { BASE_STATS } from '../../rpg/stats';
import type { CombatSlice, DerivedStats, EnemyAttackDef, EnemyDef, EnemyGroupState, FlagValue } from '../../rpg/types';
import { segmentCylinderEntry } from '../../world/collision';
import { BAUMAGAZIN_WAVE, KUECHENHOF_LETTERS, callOf, eliteIndex, escortHost, escortsOf, hazardOf, isPairedPack, openingPackSize, packWorthy, trenchPackReady, waveOf } from './packs';
import { BOSS_BOUNCE_AFTER, BOSS_OPENING, BOSS_OPENING_TAUGHT, BOSS_TURN, type BossView, bossCooldown, bossHitMul, bossOpeningTime, chooseBossAttack, pikeurSummonSlots, sealBolts, sparkRain, summonOf } from './bosses';
import {
  AI,
  AttackTokens,
  BANN,
  CALL,
  GUARD,
  HAZARD,
  REFLECT,
  SKILLS,
  SKILL_IDS,
  STAMINA,
  type SkillId,
  WARD,
  WAVE,
  guardBlocks,
  segmentDistance,
  skillCooldown,
  COMBO,
  COST,
  DODGE,
  CLEAVE,
  HEAVY,
  bossPhaseFloor,
  HITSTOP,
  HP_REGEN,
  INPUT_BUFFER,
  KNOCK,
  PELT,
  RESET,
  STEP_IN,
  STUMBLE,
  keepsWounds,
  type SafeReason,
  type StaminaState,
  applyDamage,
  CRUST_BROKEN,
  armorFactor,
  isFrontal,
  assistYaw,
  attackTokens,
  bossPhase,
  canAct,
  dodgeInvulnerable,
  dodgeSpeed,
  enemyDamage,
  enemyHp,
  forwardOf,
  groupActive,
  headingOf,
  heavyCharge,
  hitDamage,
  inCone,
  isPerfectDodge,
  leashBroken,
  nextCombo,
  pikeurLeaves,
  regenStamina,
  remaining,
  shouldRespawn,
  spend,
  telegraphTime,
  wrapAngle,
} from './rules';

export type EnemyState = 'idle' | 'notice' | 'intro' | 'approach' | 'circle' | 'retreat' | 'windup' | 'strike' | 'recover' | 'gebannt' | 'stagger' | 'flee' | 'return' | 'roar' | 'leave' | 'dissolve';
export type KillBy = 'light' | 'heavy' | 'bann' | 'item' | 'env' | 'skill' | 'hazard';
export type TimeOfDay = 'day' | 'dusk' | 'night';
const REINFORCEMENT_FLAG = 'combat.defeated.';
const PIKEUR_DEPARTURE_FLAG = 'combat.pikeurLeaving.';
const PIKEUR_DEPARTURE_SECONDS = 3.2;

export interface Enemy {
  id: string;
  group: string;
  kind: string;
  def: EnemyDef;
  boss: boolean;
  tier: number;
  /** Summoned by a boss (not part of a persisted group). */
  add: boolean;
  x: number;
  y: number;
  z: number;
  /** Hover height above ground (Irrlicht, Mahnbrief). */
  hover: number;
  heading: number;
  vx: number;
  vz: number;
  radius: number;
  hp: number;
  maxHp: number;
  state: EnemyState;
  t: number;
  home: { x: number; z: number };
  leash: number;
  attack: EnemyAttackDef | null;
  windup: number;
  /** Where a lunge / charge / area is aimed. */
  aim: { x: number; z: number };
  dash: { vx: number; vz: number; t: number; hit: boolean } | null;
  cd: Record<string, number>;
  stun: number;
  stagger: number;
  phase: number;
  phaseAdds: number;
  sealOpen: number;
  /** Seconds left in the stationary opening after an attack. */
  exposed: number;
  openingDodged: boolean;
  lastBossAttack: string | null;
  openingsThisPhase: number;
  /** The Strohmann's first opening has dealt its share: the knot shows closed and blows bounce. */
  knotClosed: boolean;
  armorBroken: number;
  poise: number;
  orbit: number;
  orbitDir: number;
  /** 0..1 hit flash (visuals). */
  flash: number;
  aggro: boolean;
  /** Raffschatten: fled already (fights when cornered). */
  fled: number;
  blinkT: number;
  /** Seconds since the last token attempt. */
  tryT: number;
  seed: number;
  by: KillBy;
  quest?: string;
  objective?: string;
  /** Rings this enemy owns (removed at strike / interrupt). */
  rings: number[];
  /** Boss: awakened for its bar. Ordinary enemy: contacted by the player. */
  engaged: boolean;
  /** The pack's elite (named, glowing, an extra move; finishable below 25 %). */
  elite: boolean;
  /** Elite name ("Leithund"), shown over its bar. */
  title?: string;
  /** An escort of another kind walking with a group (`<group>+escort`): XP, no objective. */
  escort: boolean;
  /** Damage multiplier (elites). */
  dmgMul: number;
  /** Visual / body scale (elites). */
  size: number;
  /** Bearing (rad, atan2 z/x around the player) this enemy works towards: packs surround. */
  slot: number;
  /** Elite below half strength: quicker. */
  enraged: boolean;
  /** Elite below a quarter: a Wuchthieb finishes it. */
  finishable: boolean;
  /** Nebelweber: seconds until it can slip back again. */
  slipCd: number;
  /** Escort without its group: seconds until it drifts off. */
  orphan: number;
  /** Direction of the last staff hit (visual flinch). */
  hitX: number;
  /** Sim time of the last stagger from a thrown chestnut (`pelt`). */
  peltAt?: number;
  hitZ: number;
  /** Mahnbrief / Nebelling: came apart once and pulled itself together again. */
  reformed: boolean;
  /** Seconds the leash (or a safe zone) has been broken in a row (RESET.grace before it gives up). */
  leashT: number;
  /** Seconds since it noticed the player (elites shrug off the Bannlicht for the first 3). */
  aggroT: number;
  // ---- combat variety pass ----
  /** Guard knocked open (s left): no blocking, blows land harder. */
  guardBroken: number;
  /** Veiled by a Nebelweber (s left): staff blows glance off. */
  ward: number;
  /** A veil only the Bannlicht tears (group `veiled`, the prologue's lesson): every staff blow goes through. */
  veil: boolean;
  /** Mirror glass cracked by a heavy blow: no more reflecting. */
  cracked: boolean;
  /** Called out of the fog by a Rufer (no XP: it would be a farm). */
  called: boolean;
  /** A straggler of the second wave. */
  wave: boolean;
  /** Game time of the last Bannlicht on it (a second flare soon after holds it half as long). */
  lastBann: number;
  /** The flare's bonus blow is still to come (one blow per flare, then it wakes). */
  bannBonus: boolean;
  /** 0..1: still rising out of the fog / the ground (visuals). */
  rise: number;
}

export interface Projectile {
  id: number;
  kind: string;
  owner: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  t: number;
  life: number;
  damage: number;
  tier: number;
  /** Lobbed (Quader): lands at tx/tz after `life` s and hits within r. */
  lob: boolean;
  tx: number;
  tz: number;
  r: number;
  ring: number;
}

export interface Ring {
  id: number;
  x: number;
  z: number;
  r: number;
  t: number;
  dur: number;
  owner: string;
  kind: 'area' | 'landing' | 'rain';
}

interface EraHazard {
  group: string;
  kind: 'fire' | 'stone';
  x: number;
  z: number;
  r: number;
  t: number;
  dur: number;
  ring: number;
  projectile?: number;
  visibleFor?: number;
}

/** One blow of the staff (a swing, an ability): what the hit rules need. */
export interface Blow {
  /** Damage formula and armour: light (combo) or heavy (charge). */
  kind: 'light' | 'heavy';
  combo: number;
  charge: number;
  /** Extra multiplier (abilities). */
  mul: number;
  /** Breaks a front guard and cracks mirror glass (Wuchthieb, Erdstoß). */
  breaks: boolean;
  /** Never scatters paper / mist into a re-form (big moves end them). */
  final: boolean;
  /** The ability that struck (null: the swing). */
  skill: SkillId | null;
  /** Knock-back (m) and stagger (s) of an ability. */
  knock?: number;
  stagger?: number;
}

/** An ability in progress. */
export interface SkillAct {
  id: SkillId;
  t: number;
  dur: number;
  yaw: number;
  /** Ausfall: last position seen (the path is swept between steps). */
  lx: number;
  lz: number;
  /** Ids already struck (each enemy once per ability, the Wirbel once per turn). */
  hit: string[];
  /** Wirbel / Erdstoß: blows resolved so far. */
  done: number;
}

export interface Swing {
  kind: 'light' | 'heavy';
  combo: number;
  t: number;
  dur: number;
  impact: number;
  yaw: number;
  charge: number;
  resolved: boolean;
  hits: number;
  /** The enemy this light swing went for (locked / soft-aimed): it steps in and reaches a little further (STEP_IN). */
  target?: string;
}

export interface PlayerCombat {
  hp: number;
  max: number;
  st: StaminaState;
  bann: number;
  bannMax: number;
  bannT: number;
  /** Seconds since the last damage taken (regeneration). */
  calm: number;
  inCombat: boolean;
  swing: Swing | null;
  lastCombo: number;
  sinceSwing: number;
  /** Seconds the attack button is held (−1 = not holding). */
  hold: number;
  queued: boolean;
  /** Input buffer (s left): an attack / dodge press that could not act yet (INPUT_BUFFER). */
  bufAtk: number;
  bufDodge: number;
  /** Seconds until the next stumble (a roll out of Atem, STUMBLE.cd). */
  stumbleCd: number;
  charging: boolean;
  chargeFull: boolean;
  dodge: { t: number; perfect: boolean; stumble: boolean } | null;
  counter: boolean;
  /** Quick-use animation lock (s). */
  drink: number;
  flare: number;
  dead: boolean;
  god: boolean;
  /** Ability in progress. */
  skill: SkillAct | null;
  /** Ability cooldowns (s left). */
  cds: Record<SkillId, number>;
  /** Dazzled by a mirrored Bannlicht (s left): no flare, no aim assist. */
  dazzle: number;
}

export type SimEvent =
  | { type: 'spawned'; e: Enemy }
  | { type: 'aggro'; e: Enemy; on: boolean }
  | { type: 'telegraph'; e: Enemy; attack: EnemyAttackDef; dur: number }
  /** The guided first fight moved on (see TRAINING_LESSON): `dodged` and `helped` as in TrainingLesson. */
  | { type: 'lesson'; step: TrainingStep; dodged: boolean; helped: boolean }
  | { type: 'strike'; e: Enemy; attack: EnemyAttackDef }
  | { type: 'swing'; kind: 'light' | 'heavy'; combo: number; charge: number }
  | { type: 'whiff'; kind: 'light' | 'heavy' }
  /** A swing came down: where the staff swept (plants are cut there, src/systems/forage). */
  | { type: 'arc'; kind: 'light' | 'heavy'; x: number; z: number; yaw: number; reach: number; arcDeg: number }
  | { type: 'hit'; e: Enemy; damage: number; heavy: boolean; finisher: boolean; weak: boolean; armored: boolean; gebannt: boolean; dirX: number; dirZ: number }
  | { type: 'immune'; e: Enemy }
  /** A blow on a boss during its reveal or phase roar: it cannot be hurt for that moment (not the Bannlicht's business). */
  | { type: 'bossGuard'; e: Enemy; why: 'intro' | 'roar' }
  | { type: 'bossOpening'; e: Enemy; seconds: number; extended: boolean }
  | { type: 'bossLesson'; e: Enemy; announce: boolean }
  /** Three swings went through an untouchable thing: say how (and lend a Bannlicht if both are spent). */
  | { type: 'immuneHint'; refilled: boolean }
  /** A plain Hieb scattered a Mahnbrief / Nebelling; it pulls itself together once (`reforms`). */
  | { type: 'reform'; e: Enemy }
  /** An elite fresh into the fight shrugs the Bannlicht off. */
  | { type: 'resist'; e: Enemy }
  | { type: 'killed'; e: Enemy; by: KillBy; fixedDefeat?: true }
  | { type: 'cleared'; group: string; kind: string }
  | { type: 'playerHit'; damage: number; by: string; x: number; z: number; pushX: number; pushZ: number; heavy: boolean; src?: string; attack?: string }
  /** The player stands inside a big body (a boss, a Steinfresser): push them out (m/s). */
  | { type: 'bump'; vx: number; vz: number }
  | { type: 'evade'; by: string; src?: string; attack?: string }
  | { type: 'died'; by: string }
  | { type: 'dodge'; vx: number; vz: number; perfect: boolean; stumble: boolean; dur: number }
  /** The light Hieb steps in towards its target (m/s, a decaying push over `dur` s). */
  | { type: 'step'; vx: number; vz: number; dur: number }
  | { type: 'bann'; x: number; z: number; yaw: number; range: number; angle: number; hits: number }
  | { type: 'stun'; e: Enemy; seconds: number }
  | { type: 'phase'; e: Enemy; phase: number }
  | { type: 'summon'; e: Enemy; kind: string; n: number }
  | { type: 'shot'; p: Projectile }
  | { type: 'impact'; p: Projectile; hitPlayer: boolean }
  | { type: 'balk'; e: Enemy }
  | { type: 'block'; e: Enemy; x: number; y: number; z: number }
  | { type: 'leave'; e: Enemy }
  | { type: 'burst'; e: Enemy }
  | { type: 'blink'; e: Enemy; fromX: number; fromZ: number }
  | { type: 'tired' }
  | { type: 'noBann' }
  | { type: 'charge'; on: boolean }
  | { type: 'chargeFull' }
  | { type: 'combat'; on: boolean }
  | { type: 'heal'; amount: number; by: string }
  | { type: 'resetGroup'; group: string }
  /** A boss is met for the first time: the reveal (camera, title card, sting). */
  | { type: 'intro'; e: Enemy; dur: number }
  /** An elite is low: a Wuchthieb will finish it. */
  | { type: 'finishable'; e: Enemy }
  /** The Gnadenstoß: a low elite undone by a Wuchthieb. */
  | { type: 'finisher'; e: Enemy }
  /** An elite at half strength turns furious. */
  | { type: 'enrage'; e: Enemy }
  /** A pack noticed the player together (one call for all). */
  | { type: 'packAlert'; e: Enemy; n: number }
  /** An escort drifts off once its group is undone. */
  | { type: 'foliantLesson'; e: Enemy }
  | { type: 'drift'; e: Enemy }
  // ---- combat variety pass ----
  /** A light blow bounced off a guard (front). */
  | { type: 'blocked'; e: Enemy; skill: SkillId | null }
  /** A heavy blow knocked a guard open. */
  | { type: 'guardBreak'; e: Enemy }
  /** A Wuchthieb knocked the slabs off a Steinfresser's chest (`CRUST_BROKEN` s). */
  | { type: 'crustBreak'; e: Enemy }
  /** A blow to the flank / back of a guard. */
  | { type: 'flank'; e: Enemy }
  /** A Nebelweber veils its pack. */
  | { type: 'ward'; e: Enemy; targets: Enemy[] }
  /** The Bannlicht tears a veil. */
  | { type: 'wardBreak'; e: Enemy }
  /** A blow glanced off a veil. */
  | { type: 'warded'; e: Enemy }
  /** The Bannlicht came back off mirror glass. */
  | { type: 'reflect'; e: Enemy; seconds: number }
  /** A heavy blow cracked the mirror glass. */
  | { type: 'crack'; e: Enemy }
  /** A Rufer called (n came out of the fog). */
  | { type: 'call'; e: Enemy; n: number; kind: string }
  /** A call (or a veil) broken off by a blow or the flare. */
  | { type: 'callBroken'; e: Enemy }
  /** The second wave is coming (from x/z). */
  | { type: 'waveIncoming'; group: string; x: number; z: number; n: number }
  /** Something rises out of the fog (wave, call). */
  | { type: 'emerge'; e: Enemy }
  /** A hazard begins (rings fill; embers or a stone come down). */
  | { type: 'hazard'; kind: 'fire' | 'stone'; x: number; z: number; r: number; dur: number }
  /** A hazard lands: who was inside. */
  | { type: 'hazardHit'; kind: 'fire' | 'stone'; x: number; z: number; r: number; player: boolean; enemies: number }
  /** An ability starts (the Ausfall carries the push). */
  | { type: 'skill'; id: SkillId; yaw: number; vx: number; vz: number; dur: number }
  /** An ability's blow lands (the Erdstoß ring, each turn of the Wirbel). */
  | { type: 'skillImpact'; id: SkillId; x: number; z: number; r: number; hits: number }
  /** An ability could not start. */
  | { type: 'skillDenied'; id: SkillId; why: 'cooldown' | 'tired' | 'locked' | 'busy' }
  /** A bolt knocked out of the air by the Wirbel. */
  | { type: 'deflect'; p: Projectile }
  /** Dazzled: the flare does not come. */
  | { type: 'dazzled' };

/** Who dealt a blow to the player (fight metrics, `fightlog.ts`): enemy id (or 'hazard') and attack id. */
export interface HurtSource {
  id: string;
  attack: string;
}

export interface SimWorld {
  /** Whether a falling stone’s landing marker is readable in the current camera view. */
  stoneInView?(x: number, z: number): boolean;
  hidesGroup?(group: EnemyGroupState): boolean;
  /** Ground under x/z; `yHint` (feet height) picks the storey inside a walkable building. */
  heightAt(x: number, z: number, yHint?: number): number;
  /** Running / standing water (the Pikeur balks at it). */
  isWater?(x: number, z: number): boolean;
  /** Can a walking enemy stand here (buildings, steep rock: no)? */
  walkable?(x: number, z: number): boolean;
  /** Metres inside open water (> 0 in a lake), for the shore clamp; optional. */
  waterDepth?(x: number, z: number): number;
  /**
   * A wall of the building the player is in stands here at body height above `feetY` (playtest
   * round 22: inside the palace every enemy walked and spawned through walls). Flyers obey it too.
   */
  wallAt?(x: number, z: number, feetY: number): boolean;
  /** Floor height of a palace room by its catalogue id (a group's `room`), null when unknown. */
  roomFloor?(room: string): number | null;
}

/**
 * Where member `index` of a group stands when it steps out (before any wall pulls it in): on a
 * ring round the group's centre, seeded by the group id.
 */
export function memberSpot(g: Pick<EnemyGroupState, 'group' | 'x' | 'z' | 'count' | 'radius'>, index: number): { x: number; z: number } {
  const count = Math.max(1, g.count);
  const r = g.count > 1 ? (g.radius ?? 3 + count * 0.8) : 0;
  const a = (index / count) * Math.PI * 2 + hashStr(g.group) * 6.283;
  const rr = r * (0.55 + 0.45 * hash01(index + hashStr(g.group) * 97));
  return { x: g.x + Math.cos(a) * rr, z: g.z + Math.sin(a) * rr };
}

/** Where escort `index` of `total` stands: behind the group as seen from its spawn, casters further back. */
export function escortSpot(g: Pick<EnemyGroupState, 'group' | 'x' | 'z' | 'radius'>, kind: string, index: number, total: number): { x: number; z: number } {
  const back = KITERS.has(kind) ? 5.5 : 2.4;
  const a = hashStr(g.group) * 6.283 + Math.PI + ((index + 0.5) / Math.max(1, total) - 0.5) * 2.2;
  const r = (g.radius ?? 3) + back;
  return { x: g.x + Math.cos(a) * r, z: g.z + Math.sin(a) * r };
}

/**
 * Pull a spawn spot towards the group's centre until no wall stands in it (round 22: Glutlinge
 * stepped out inside the Prunktreppe's wall and on the far side of it). The centre itself is
 * content's to get right (tests/combat-interior-fights.test.ts).
 */
export function clearSpot(world: Pick<SimWorld, 'wallAt'>, centre: { x: number; z: number }, spot: { x: number; z: number }, feetY: number): { x: number; z: number } {
  if (!world.wallAt) return spot;
  for (const k of [1, 0.75, 0.5, 0.25, 0]) {
    const x = centre.x + (spot.x - centre.x) * k;
    const z = centre.z + (spot.z - centre.z) * k;
    // a body's width of air on the way from the centre, so nobody stands beyond a thin wall
    let free = !world.wallAt(x, z, feetY);
    for (let t = 0.2; free && t < 1; t += 0.2) free = !world.wallAt(centre.x + (x - centre.x) * t, centre.z + (z - centre.z) * t, feetY);
    if (free) return { x, z };
  }
  return { x: centre.x, z: centre.z };
}

/** Closest a (non-boss) body settles to the player's feet (m, plus half its radius). */
export const STANDOFF_M = 1.45;

/** Closest any (non-boss) body settles to the player after the opening lessons (m, plus half its radius). */
export const CLOSE_M = 0.95;

/** Enemies stay within this distance of the shore (m): every one of them is reachable. */
export const SHORE_REACH_M = 1.2;

export interface SimInput {
  x: number;
  /** Feet height. */
  y: number;
  z: number;
  yaw: number;
  /** Move wish in world space (0,0 = none). */
  moveX: number;
  moveZ: number;
  attackDown: boolean;
  attackPressed: boolean;
  /** Focus loss dropped a held attack without a normal release. */
  attackCancelled?: boolean;
  bannPressed: boolean;
  dodgePressed: boolean;
  /** Sprinting and moving (Atem drain in combat). */
  running: boolean;
  /** The pack is on your heels (hunt chasing): running costs Atem out of a fight too (less). */
  hunted?: boolean;
  /** Attacks / dodge / Bannlicht are ignored (measuring, modal, flying, spirit view, input off, interact target). */
  /** Let ordinary enemies take position during the story, and hold the next wind-up. */
  briefing?: boolean;
  blocked: boolean;
  /** Dodge only (Space) is ignored (e.g. flying). */
  noDodge?: boolean;
  /** An ability key went down this step. */
  skill?: SkillId | null;
  safe: SafeReason;
  era: string;
  time: TimeOfDay;
}

export interface SimOptions {
  holdIntro?: (enemy: Enemy) => boolean;
  gentle: boolean;
  reducedMotion: boolean;
  stats: DerivedStats;
  /** Laubs Lot: the Wuchthieb sweeps all round. */
  sweep: boolean;
  /** Talents that change rules (not just numbers). */
  konter: boolean;
  waerme: boolean;
  dritter: boolean;
  /** Abilities learnt (by level). */
  skills?: readonly SkillId[];
}

/** Body radius and hover per kind. */
const BODY: Record<string, { r: number; hover: number; aggro: number; turn: number }> = {
  nebelling: { r: 0.55, hover: 0, aggro: 15, turn: 5 },
  irrlicht: { r: 0.4, hover: 1.7, aggro: 18, turn: 6 },
  streuner: { r: 0.55, hover: 0, aggro: 22, turn: 7 },
  mahnbrief: { r: 0.4, hover: 1.35, aggro: 16, turn: 8 },
  raffschatten: { r: 0.55, hover: 0, aggro: 14, turn: 5 },
  glutling: { r: 0.4, hover: 0, aggro: 16, turn: 7 },
  grusling: { r: 0.42, hover: 0, aggro: 14, turn: 8 },
  steinfresser: { r: 0.95, hover: 0, aggro: 14, turn: 2.2 },
  nebelweber: { r: 0.5, hover: 0.35, aggro: 20, turn: 6 },
  foliant: { r: 0.7, hover: 0, aggro: 16, turn: GUARD.turn },
  scherbling: { r: 0.45, hover: 1.3, aggro: 18, turn: 5 },
  rufer: { r: 0.5, hover: 0, aggro: 22, turn: 5 },
  schuldbuch: { r: 2.0, hover: 0.6, aggro: 26, turn: BOSS_TURN['schuldbuch']! },
  // big bosses keep a stand-off that matches their size (the camera stays outside the smoke horse,
  // the straw arms, the blocks; playtest round 2); the staff's reach grows with it (inCone + radius)
  pikeur: { r: 2.2, hover: 0, aggro: 30, turn: BOSS_TURN['pikeur']! },
  strohmann: { r: 2.8, hover: 0, aggro: 26, turn: BOSS_TURN['strohmann']! },
  steinbrecher: { r: 3.2, hover: 0, aggro: 26, turn: BOSS_TURN['steinbrecher']! },
};
const bodyOf = (kind: string) => BODY[kind] ?? { r: 0.6, hover: 0, aggro: AI.aggro, turn: 5 };

/** How near (m) the player has to come before one of this kind notices. */
export function noticeRadius(kind: string): number {
  return bodyOf(kind).aggro;
}

/** Seconds of a boss's reveal (it turns, rises and roars; it neither attacks nor takes harm). */
export const BOSS_INTRO = 2.6;
/** Kinds that strike and fall back a few metres before they come again (hit and run). */
const HIT_AND_RUN = new Set(['streuner', 'mahnbrief', 'raffschatten', 'nebelling']);
/** Kinds that keep their distance and throw (they never take a surround slot). */
const KITERS = new Set(['nebelweber', 'irrlicht', 'rufer']);
/** The stand-off ring of a big standing boss (radius ≥ 2.5 m: the Strohmann, the Steinbrecher): its radius plus this (m). */
export const BOSS_STANDOFF = 1.4;

/** Kinds that drift towards the player's back while closing in (flankers). */
const FLANKERS = new Set(['streuner', 'raffschatten', 'grusling']);
/** Gap between two pack wind-ups (s): attacks come in a rhythm, not all at once. */
/** Share of the fight's running cost while the pack chases you (playtest round 4: Atem stayed full for a 90 s par force). */
const HUNTED_RUN = 0.5;
/** …down to this much Atem (one dodge and a half). */
const HUNTED_FLOOR = 30;
/** Swings through an untouchable thing before the hint (and a lent Bannlicht). */
const IMMUNE_HINT_AFTER = 3;
/**
 * Real-GPU playtest round 9 ("Lichter am Weiher" lost three times): a light the flare pressed to
 * the ground lies low, so the staff lunges a little further for it (`PINNED_REACH` m), and the
 * flare catches lights in a wider fan than other enemies (`LIGHT_FLARE`: +range m, +angle °).
 */
export const PINNED_REACH = 1.2;
export const LIGHT_FLARE = { range: 3, angle: 40 } as const;
/**
 * Burst cap: within any `win` s, ordinary enemies take at most `frac` of the maximum Lebenskraft
 * (bosses and story threats are not capped). Playtest round 9: 70 of 124 HP in under a second
 * from three Irrlichter's sparks, 112 HP in a few seconds at the Nebelinge pit.
 */
export const BURST = { win: 1.2, frac: 0.3 } as const;

/** Can the staff touch it now? (a light needs the flare first; a veil turns blows.) */
export function touchable(e: { def: { needsBann?: boolean }; stun: number; veil?: boolean }): boolean {
  return !((e.def.needsBann && e.stun <= 0) || e.veil);
}
/** Elites ignore the Bannlicht for their first seconds in a fight. */
const ELITE_BANN_GRACE = 3;
/** A scattered Mahnbrief / Nebelling comes back with this share of its strength, after a stagger. */
export const REFORM_HP = 0.4;
const REFORM_STAGGER = 1.1;
export const REFORMERS: ReadonlySet<string> = new Set(['mahnbrief', 'nebelling']);

/**
 * Can this enemy still pull itself together (playtest round 10, F-22 / F-34: one rule, shown on
 * its bar as „formt sich neu“)? Every Nebelling and Mahnbrief of tier ≥ 1 — pack, escort, wave —
 * that has not done it yet. Not bosses, not elites, not a boss's summons, not the prologue's
 * tutorial ones (tier 0).
 */
export function canReform(e: Pick<Enemy, 'kind' | 'reformed' | 'boss' | 'elite' | 'add' | 'escort' | 'tier'>): boolean {
  return REFORMERS.has(e.kind) && !e.reformed && !e.boss && !e.elite && !(e.add && !e.escort) && e.tier >= 1;
}

/**
 * Does the blow that empties it scatter instead of undo? Only a lone Hieb — the first of a chain
 * (`combo` 0). A follow-up Hieb (2nd or 3rd of the chain), a Wuchthieb, an ability, or any blow on
 * one the Bannlicht has touched (`banned`: held now or flared before in this life) undoes it for
 * good. Follow-up 2026-11-20: the 2nd Hieb and the Bannlicht's lasting mark are new, so a pack with
 * Nebelling escorts (K1 Karlslust) keeps its pace.
 */
export function reforms(e: Pick<Enemy, 'kind' | 'reformed' | 'boss' | 'elite' | 'add' | 'escort' | 'tier'>, blow: { kind: 'light' | 'heavy'; combo: number; skill?: boolean; banned?: boolean }): boolean {
  return canReform(e) && blow.kind === 'light' && blow.combo === 0 && !blow.skill && !blow.banned;
}

/** Share of the life bar no blow goes below while `CombatSim.training` is set. */
export const TRAINING_HP_FLOOR = 0.3;

/**
 * The tour's guided first fight as a lesson (round twenty-one): `attack` until the player lands a
 * blow (no enemy attacks, nobody is undone), then `dodge`: one enemy winds up one long, clear
 * lunge and the others wait; a roll during it that is not hit counts. Then `free`: the fight as
 * usual (still under the life floor). A player who does nothing is moved on: the attack step ends
 * after `attackWait` s with enemies on them, the dodge step after `tries` lesson blows.
 */
export const TRAINING_LESSON = {
  /** Seconds of the attack step (with an enemy engaged) before the lesson blow comes anyway. */
  attackWait: 12,
  /** Seconds from the step change to the lesson blow (the dodge prompt is up first). */
  lead: 0.9,
  /** Wind-up of the lesson blow; a Nebelling's own lunge winds up in 0.75 s. */
  telegraph: 1.6,
  /** Lesson blows that may go by without a roll before the fight goes on. */
  tries: 2,
  /** Seconds between a lesson blow without a roll and the next one. */
  again: 2.2,
  /** How far (beyond its reach) the enemy picked for the lesson blow may stand. */
  reach: 1.5,
  /** Share of its life a blow leaves an enemy while the lesson holds. */
  keep: 0.5,
} as const;

export type TrainingStep = 'attack' | 'dodge' | 'free';

export interface TrainingLesson {
  step: TrainingStep;
  /** Seconds in the attack step with an enemy engaged. */
  t: number;
  /** Seconds until the next lesson blow may start (dodge step). */
  wait: number;
  /** The enemy winding up (or landing) the lesson blow, and what the player did during it. */
  by: string | null;
  rolled: boolean;
  hit: boolean;
  /** Lesson blows that went by without a dodge. */
  misses: number;
  /** The player rolled out of a lesson blow. */
  dodged: boolean;
  /** The attack step ran out: the player had not struck. */
  helped: boolean;
}

export function freshLesson(): TrainingLesson {
  return { step: 'attack', t: 0, wait: 0, by: null, rolled: false, hit: false, misses: 0, dodged: false, helped: false };
}
/** Seconds an idle enemy's look for a wall between it and the player holds. */
const SIGHT_EVERY = 0.2;
/** Seconds a Steinfresser needs after a blow (the crust stands `cracked`, rules.ts `crustState`). */
export const STONE_RECOVER = 2.2;
const ATTACK_GAP = { min: 0.5, spread: 0.3, gentle: 0.9, land: 1.0, gentleLand: 1.4, stoneLand: 2.4 } as const;
/**
 * The save's first Foliant teaches the Wuchthieb (round 24b): it walks in slower, waits before its
 * first blow, winds up longer and pulls its blows until a Wuchthieb or a flank hit has landed on it.
 */
export const FOLIANT_LESSON = { speedMul: 0.65, firstBlowAfter: 4.5, windup: 1.4, damageMul: 0.5, flag: 'combat.foliantLesson' } as const;
const BLEICHE_PAPERS = 'q.k1.kleider.zettel';

/** Distance an enemy wants to keep while closing in for `a`. */
function wantDist(a: EnemyAttackDef): number {
  switch (a.kind) {
    case 'melee':
      return Math.max(1.2, a.range * 0.8);
    case 'lunge':
      return Math.max(1.5, a.range * 0.75);
    case 'area':
      return Math.max(1.4, a.range * 0.55);
    case 'ranged':
      return Math.min(a.range * 0.75, 11);
    case 'charge':
      return a.range * 0.6;
    case 'summon':
      return 99;
  }
}

function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

export class CombatSim {
  readonly enemies: Enemy[] = [];
  readonly projectiles: Projectile[] = [];
  readonly rings: Ring[] = [];
  readonly tokens: AttackTokens;
  readonly p: PlayerCombat;
  /** Local hit-stop (s): the whole simulation holds still. */
  freeze = 0;
  /** Perfect-dodge slow motion (s). */
  slowmo = 0;
  time = 0;
  /** Seconds since start (unscaled); groups cleared at (for respawn). */
  /**
   * The save's first Foliant while it teaches the Wuchthieb: it stays (gently) until a Wuchthieb or
   * a blow from the side has landed on it, then it is `taughtFoliant` and may leave with its group.
   */
  private lessonFoliant: Enemy | null = null;
  private taughtFoliant: Enemy | null = null;
  private readonly clearedAt = new Map<string, number>();
  private readonly seq = new Map<string, number>();
  private readonly out: SimEvent[] = [];
  private idSeq = 0;
  private tick = 0;
  /** Consecutive staff hits that went through an untouchable enemy. */
  private immuneStreak = 0;
  private readonly bossBounces = new Map<string, number>();
  /** Last player position seen (for adds and projectiles). */
  private px = 0;
  private py = 0;
  private pz = 0;
  private safe: SafeReason = null;
  /** Groups whose escorts are out (rebuilt with the group). */
  private readonly escorted = new Set<string>();
  /** Fixed company and wave slots. Their defeats use existing save flags. */
  private readonly reinforcementSlots = new WeakMap<Enemy, string>();
  /** No pack wind-up starts before this time (staggered attacks). */
  private nextAttackAt = 0;
  /** When the last pack blow lands (s): the next lands at least ATTACK_GAP.land later — one roll each. */
  private lastLand = -9;
  /** Player's view yaw (the flankers' "back"). */
  private pyaw = 0;
  /** Local to the encounter. A retry or Continue before the first kill gives the warning again. */
  private baumagazinWaveAt: number | null = null;
  private readonly pairedPackBreaks = new Map<string, { killed: number; until: number }>();
  /** Last look for a wall between an idle enemy and the player, by enemy id (`inSight`). */
  private readonly sight = new Map<string, { at: number; ok: boolean }>();
  /**
   * Wounds a pack carried out of a knockout, by group (playtest round 22): its survivors stand up
   * again as they were left, for this session. `by` is the body that wears the wound now.
   */
  private readonly wounds = new Map<string, { frac: number; elite: boolean; by?: string }[]>();
  /** Packs (root groups) the player has struck while their bodies stand: 1796 stones fall for them. */
  private readonly struckPacks = new Set<string>();
  /** Second waves: per group, seconds of fight, kills when it began, when the wave steps out. */
  private readonly waveState = new Map<string, { t: number; killed0: number; due: number; x: number; z: number }>();
  private readonly waveDone = new Set<string>();
  /** Hazards on the ground (rings filling up). */
  readonly hazards: EraHazard[] = [];
  private hazardT = 0;
  private hazardNext: number = HAZARD.every;

  constructor(
    readonly world: SimWorld,
    /** Persisted groups (the combat slice's `groups`). */
    public groups: Record<string, EnemyGroupState>,
    public opt: SimOptions = { gentle: false, reducedMotion: false, stats: { ...BASE_STATS }, sweep: false, konter: false, waerme: false, dritter: false },
    private flags: Record<string, FlagValue> = {},
  ) {
    this.tokens = new AttackTokens(attackTokens(opt.gentle));
    const s = opt.stats;
    this.p = {
      hp: s.maxHp,
      max: s.maxHp,
      st: { stamina: s.maxStamina, max: s.maxStamina, exhausted: false, idle: 9 },
      bann: s.bannCharges,
      bannMax: s.bannCharges,
      bannT: 0,
      calm: 99,
      inCombat: false,
      swing: null,
      lastCombo: -1,
      sinceSwing: 99,
      hold: -1,
      queued: false,
      bufAtk: 0,
      bufDodge: 0,
      stumbleCd: 0,
      charging: false,
      chargeFull: false,
      dodge: null,
      counter: false,
      drink: 0,
      flare: 0,
      dead: false,
      god: false,
      skill: null,
      cds: { ausfall: 0, erdstoss: 0, wirbel: 0 },
      dazzle: 0,
    };
  }

  /**
   * Take the saved resources after the stats have set the caps. A missing or non-numeric value (a
   * sparse or hand-edited save) starts full instead of turning into NaN.
   */
  loadResources(saved: Partial<Pick<CombatSlice, 'hp' | 'stamina' | 'bann'>>): void {
    const p = this.p;
    const read = (v: unknown, cap: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(cap, v)) : cap);
    const hp = read(saved.hp, p.max);
    p.hp = hp > 0 ? hp : p.max;
    p.st.stamina = read(saved.stamina, p.st.max);
    p.bann = read(saved.bann, p.bannMax);
    // The recharge timer is not saved: a loaded charge count starts a fresh recharge.
    p.bannT = 0;
  }

  // ---- options -------------------------------------------------------------------------------

  setStats(stats: DerivedStats): void {
    this.opt.stats = stats;
    const p = this.p;
    const fracHp = p.max > 0 ? p.hp / p.max : 1;
    p.max = Math.max(1, Math.round(stats.maxHp));
    p.hp = Math.min(p.max, Math.max(p.dead ? 0 : 1, Math.round(fracHp * p.max)));
    p.st.max = stats.maxStamina;
    p.st.stamina = Math.min(p.st.max, p.st.stamina);
    p.bannMax = Math.max(1, Math.round(stats.bannCharges));
    p.bann = Math.min(p.bannMax, p.bann);
  }

  setGentle(on: boolean): void {
    this.opt.gentle = on;
    this.tokens.max = attackTokens(on || this.novice);
  }

  /**
   * The tour's guided first fight (story flag `combat.training`, round twenty R20-14): a hit hurts
   * and pushes as usual but leaves at least TRAINING_HP_FLOOR of the life bar, so it cannot be lost.
   * Switching it on starts the lesson (TRAINING_LESSON) from its first step.
   */
  get training(): boolean {
    return this.trainingOn;
  }
  set training(on: boolean) {
    if (on && !this.trainingOn) this.lessonState = freshLesson();
    this.trainingOn = on;
  }
  private trainingOn = false;
  private lessonState: TrainingLesson = freshLesson();
  /** The guided fight's lesson (read-only view; meaningful while `training` is set). */
  get lesson(): Readonly<TrainingLesson> {
    return this.lessonState;
  }
  /** The lesson holds the enemies' own attacks and keeps every enemy from being undone. */
  private get lessonHolds(): boolean {
    return this.trainingOn && this.lessonState.step !== 'free';
  }

  /** Level 1–2: one attacker at a time, as in the Sanfter Modus (the opening lessons). */
  private novice = false;
  setNovice(on: boolean): void {
    this.novice = on;
    this.tokens.max = attackTokens(this.opt.gentle || on);
  }

  /** Movement multiplier for the player (charging a Wuchthieb, drinking). */
  get moveScale(): number {
    const sk = this.p.skill;
    if (sk?.id === 'wirbel') return SKILLS.wirbel.moveScale;
    if (sk?.id === 'erdstoss') return 0.25;
    if (this.p.charging) return HEAVY.moveScale;
    if (this.p.drink > 0) return 0.6;
    return 1;
  }

  get canSprint(): boolean {
    return !this.p.st.exhausted;
  }

  /** Live (not dissolving) enemies. */
  live(): Enemy[] {
    return this.enemies.filter((e) => e.state !== 'dissolve');
  }

  /**
   * Keep every boss in the fight from starting an attack for `seconds` (each attack's cooldown is
   * at least that): its approach, circling and a wind-up already under way go on. Called each
   * step while an award needs the notice band (round-twelve retest F-A2).
   */
  holdBossAttacks(seconds: number): void {
    for (const e of this.enemies) {
      if (!e.boss || !e.aggro || e.state === 'dissolve') continue;
      for (const a of e.def.attacks) e.cd[a.id] = Math.max(e.cd[a.id] ?? 0, seconds);
    }
  }

  // ---- groups ------------------------------------------------------------------------------

  /** Remove a group without a fight ('*' = all). */
  despawn(group: string): void {
    const all = group === '*';
    this.dematerialise(all ? undefined : group);
    if (all) {
      for (const k of Object.keys(this.groups)) delete this.groups[k];
      this.clearedAt.clear();
      this.wounds.clear();
      for (const flag of Object.keys(this.flags)) {
        if (flag.startsWith(REINFORCEMENT_FLAG) || flag.startsWith(PIKEUR_DEPARTURE_FLAG)) delete this.flags[flag];
      }
    } else {
      delete this.groups[group];
      this.clearedAt.delete(group);
      this.wounds.delete(group);
      delete this.flags[REINFORCEMENT_FLAG + group];
      delete this.flags[PIKEUR_DEPARTURE_FLAG + group];
    }
  }

  /** A swing, roll or lunge belongs to the era in which it started. */
  clearPlayerActions(): void {
    const p = this.p;
    this.endCharge();
    p.swing = null;
    p.skill = null;
    p.dodge = null;
    p.queued = false;
    p.bufAtk = 0;
    p.bufDodge = 0;
    p.lastCombo = -1;
    p.counter = false;
    p.drink = 0;
    p.flare = 0;
    this.freeze = 0;
    this.slowmo = 0;
  }

  /** Use the loaded group's progress and its reinforcement flags. */
  loadGroups(groups: Record<string, EnemyGroupState>, flags: Record<string, FlagValue> = {}): void {
    this.bossBounces.clear();
    this.dematerialise();
    this.clearPlayerActions();
    // Only the incoming checkpoint owns combat resources and rewards after a load.
    this.out.length = 0;
    this.recentHurt.length = 0;
    this.p.inCombat = false;
    this.p.st.exhausted = false;
    this.p.st.idle = STAMINA.delay;
    this.p.dazzle = 0;
    this.p.stumbleCd = 0;
    for (const id of SKILL_IDS) this.p.cds[id] = 0;
    this.groups = groups;
    this.clearedAt.clear();
    this.wounds.clear();
    this.flags = flags;
  }

  private defeatedSlots(group: string): string[] {
    const saved = this.flags[REINFORCEMENT_FLAG + group];
    return typeof saved === 'string' ? saved.split(',') : [];
  }

  /**
   * The player went down. The bodies go as on any other exit, but a pack of two or more that was
   * being fought keeps what it lost: a retry does not start from zero. Bosses have their phases.
   */
  knockOut(): void {
    this.dematerialise(undefined, true);
  }

  private rememberPackWounds(g: EnemyGroupState): void {
    if (g.boss || g.count < 2) return;
    const left = this.enemies.filter((e) => e.group === g.group && !e.add && !e.boss && e.state !== 'dissolve' && e.state !== 'leave');
    if (!left.length) return;
    if (left.some((e) => e.hp < e.maxHp)) this.wounds.set(g.group, left.map((e) => ({ frac: e.hp / e.maxHp, elite: e.elite })));
    else this.wounds.delete(g.group);
  }

  /** A member stepping out again takes up a wound its pack carried out of the last fight. */
  private takeWound(e: Enemy): void {
    const wound = this.wounds.get(e.group)?.find((w) => w.by === undefined && w.elite === e.elite);
    if (!wound) return;
    wound.by = e.id;
    e.hp = Math.max(1, Math.round(e.maxHp * wound.frac));
    if (e.elite) {
      e.enraged = e.hp <= e.maxHp * 0.5;
      e.finishable = e.hp <= e.maxHp * 0.25;
    }
  }

  /** Drop runtime bodies without undoing kills (distance, era change or knockout). */
  dematerialise(group?: string, knockout = false): void {
    const groups = group ? [this.groups[group]] : Object.values(this.groups);
    for (const g of groups) {
      if (g && (knockout || (g.kind === 'steinfresser' && keepsWounds({ boss: !!g.boss, quest: g.quest, tier: g.tier ?? 1 }))))
        this.rememberPackWounds(g);
    }
    if (!group || group === BAUMAGAZIN_WAVE) this.baumagazinWaveAt = null;
    if (group) this.pairedPackBreaks.delete(group);
    else this.pairedPackBreaks.clear();
    for (const [id, list] of this.wounds) if (!group || id === group) for (const wound of list) delete wound.by;
    if (group) this.struckPacks.delete(group);
    else this.struckPacks.clear();
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (group === undefined || e.group === group || e.group === `${group}+adds` || e.group === `${group}+escort`) this.removeEnemy(i);
    }
    if (group === undefined) {
      this.projectiles.length = 0;
      this.rings.length = 0;
      this.hazards.length = 0;
      this.tokens.clear();
      this.escorted.clear();
      this.waveState.clear();
      this.waveDone.clear();
    } else {
      this.clearHazards(group);
      this.escorted.delete(group);
      this.waveState.delete(group);
      this.waveDone.delete(group);
    }
  }

  private removeEnemy(i: number): void {
    const e = this.enemies[i];
    this.tokens.release(e.id);
    this.dropRings(e);
    this.dropProjectiles(e);
    this.enemies.splice(i, 1);
  }

  private dropProjectiles(e: Enemy): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (this.projectiles[i]!.owner === e.id) this.projectiles.splice(i, 1);
    }
  }

  private dropRings(e: Enemy): void {
    for (const id of e.rings) {
      const k = this.rings.findIndex((r) => r.id === id);
      if (k >= 0) this.rings.splice(k, 1);
    }
    e.rings = [];
    // every ring it owns (a charge lane, a lob's landing), not only the listed ones (playtest
    // round 9: the Pikeur's disc stayed 1–2.5 s after he blew „verloren“ and rode off)
    for (let i = this.rings.length - 1; i >= 0; i--) if (this.rings[i]!.owner === e.id) this.rings.splice(i, 1);
  }

  private interruptAttack(e: Enemy): void {
    this.tokens.release(e.id);
    this.dropRings(e);
    e.dash = null;
    // Phase changes and stuns can interrupt a thrown block. Cancel its impact along with its ring.
    if (e.boss) this.dropProjectiles(e);
  }

  /** Materialise groups near the player in their era / time; respawn; reinforcements under the cap. */
  sync(era: string, time: TimeOfDay, px: number, pz: number): void {
    for (const g of Object.values(this.groups)) {
      const active = groupActive(g, era, time) && !this.world.hidesGroup?.(g) && trenchPackReady(g.group, this.groups);
      const d = Math.hypot(px - g.x, pz - g.z);
      if (!active || d > AI.materialiseOff) {
        if (this.enemies.some((e) => this.rootOf(e) === g.group)) this.dematerialise(g.group);
        continue;
      }
      if (isCleared(g)) {
        if (shouldRespawn(g, this.clearedAt.get(g.group), this.time)) {
          g.killed = 0;
          this.dematerialise(g.group);
          this.clearedAt.delete(g.group);
          this.wounds.delete(g.group);
          delete this.flags[REINFORCEMENT_FLAG + g.group];
        } else continue;
      }
      const live = this.enemies.filter((e) => e.group === g.group && e.state !== 'dissolve');
      if (d > AI.materialise && !live.length) continue;
      const opening = openingPackSize(g.group, g.count);
      let available = g.killed < opening ? opening - g.killed : remaining(g);
      if (g.group === BAUMAGAZIN_WAVE) {
        available = Math.min(remaining(g), 2 - g.killed % 2);
        if (g.killed === 0) {
          if (this.baumagazinWaveAt === null) {
            this.baumagazinWaveAt = this.time + 6;
            this.out.push({ type: 'waveIncoming', group: g.group, x: g.x, z: g.z, n: available });
          }
          if (this.time < this.baumagazinWaveAt) continue;
        }
      }
      if (isPairedPack(g.group)) {
        const pair = g.killed % 2;
        available = Math.min(available, 2 - pair);
        if (!pair && g.killed > 0) {
          let rest = this.pairedPackBreaks.get(g.group);
          if (rest?.killed !== g.killed) {
            rest = { killed: g.killed, until: this.time + 4 };
            this.pairedPackBreaks.set(g.group, rest);
          }
          if (this.time < rest.until) continue;
        }
      }
      let need = available - live.length;
      while (need > 0 && this.live().length < AI.maxActive) {
        if (!this.makeMember(g, px, pz)) break;
        need--;
      }
      // mixed packs: the escorts step out with the group (once per materialisation)
      const escortDue = g.group !== KUECHENHOF_LETTERS || g.killed >= opening;
      if (escortDue && !this.escorted.has(g.group) && g.count >= 2 && this.enemies.some((e) => e.group === g.group && e.state !== 'dissolve')) {
        this.escorted.add(g.group);
        this.makeEscorts(g);
      }
    }
  }

  private makeEscorts(g: EnemyGroupState): void {
    const list = escortsOf(g);
    const defeated = this.defeatedSlots(g.group);
    let i = 0;
    const total = list.reduce((n, x) => n + x.n, 0);
    for (const x of list) {
      const def = enemyDef(x.kind);
      if (!def) continue;
      for (let k = 0; k < x.n; k++, i++) {
        const slot = `escort:${i}:${x.kind}`;
        if (defeated.includes(slot)) continue;
        if (this.live().length >= AI.maxActive) return;
        // casters stand back, behind the group as seen from its spawn; melee escorts mingle
        const floor = this.floorOf(g);
        const at = clearSpot(this.world, g, escortSpot(g, x.kind, i, total), floor ?? this.world.heightAt(g.x, g.z));
        const es = this.makeEnemy(def, `${g.group}+escort#${this.idSeq++}`, `${g.group}+escort`, at.x, at.z, { boss: false, tier: g.tier ?? 1, leash: g.leash ?? AI.leash, home: { x: g.x, z: g.z }, add: true, escort: true, floor });
        this.reinforcementSlots.set(es, slot);
        if (g.aggro) this.rouse(es);
      }
    }
  }

  private makeMember(g: EnemyGroupState, px: number, pz: number): Enemy | null {
    const def = enemyDef(g.kind);
    if (!def) return null;
    const n = this.seq.get(g.group) ?? 0;
    const idx = g.killed + this.enemies.filter((e) => e.group === g.group && e.state !== 'dissolve').length;
    const floor = this.floorOf(g);
    let at = clearSpot(this.world, g, memberSpot(g, idx), floor ?? this.world.heightAt(g.x, g.z));
    if (g.group === 'k2.kisten' && Math.hypot(at.x - px, at.z - pz) < 8) {
      // The visitor may end the first wave at the hounds' home. Bring the next hound in
      // along a visible lane instead of appearing beside them.
      const forward = forwardOf(this.pyaw + (idx % 2 ? 0.3 : -0.3));
      const entry = this.fogPoint(Math.atan2(forward.z, forward.x), 10, 0.5);
      if (!entry || Math.hypot(entry.x - px, entry.z - pz) < 8) return null;
      at = entry;
    }
    this.seq.set(g.group, n + 1);
    const elite = idx === eliteIndex(g);
    const e = this.makeEnemy(def, `${g.group}#${n}`, g.group, at.x, at.z, { boss: g.boss === true || def.boss === true, tier: g.tier ?? 1, leash: g.leash ?? AI.leash, home: { x: g.x, z: g.z }, quest: g.quest, objective: g.objective, elite, floor });
    if (e.boss) this.resetBossPhase(e);
    else this.takeWound(e);
    if (e.kind === 'pikeur' && this.flags[PIKEUR_DEPARTURE_FLAG + g.group] === true) {
      e.hp = applyDamage(e.kind, e.hp, e.maxHp, e.maxHp);
      this.setState(e, 'leave');
      // Finish the committed defeat on the next tick without replaying the horn or the fight.
      e.t = PIKEUR_DEPARTURE_SECONDS;
    }
    if (g.veiled && !e.boss) {
      e.veil = true;
      e.ward = 1e4;
    }
    if (g.aggro && e.state !== 'leave') this.rouse(e);
    return e;
  }

  /** Floor of the palace room a group is declared in (its `room`), undefined outdoors. */
  private floorOf(g: Pick<EnemyGroupState, 'room'>): number | undefined {
    return (g.room ? this.world.roomFloor?.(g.room) : null) ?? undefined;
  }

  /** Can this body be at x/z: ground it may stand on, and no wall of the player's building in it. */
  private free(e: Enemy, x: number, z: number): boolean {
    if (e.hover <= 0.5 && this.world.walkable && !this.world.walkable(x, z)) return false;
    return !this.world.wallAt?.(x, z, e.y - e.hover);
  }

  private resetBossPhase(e: Enemy): void {
    const phase = this.groups[e.group]?.bossPhase ?? 1;
    const threshold = e.def.phases?.[phase - 2];
    e.phase = threshold === undefined ? 1 : phase;
    e.hp = Math.max(1, Math.round(e.maxHp * (threshold ?? 1)));
    e.sealOpen = 0;
    e.exposed = 0;
    e.openingDodged = false;
    e.lastBossAttack = null;
    e.openingsThisPhase = 0;
    e.knotClosed = false;
  }

  /** An ambush: it comes out already aware of the player and closes in after a short notice. */
  private rouse(e: Enemy): void {
    if (e.aggro || e.boss) return;
    e.aggro = true;
    this.setState(e, 'notice');
    e.t = -0.2 - e.seed * 0.3;
    this.out.push({ type: 'aggro', e, on: true });
  }

  private makeEnemy(base: EnemyDef, id: string, group: string, x: number, z: number, o: { boss: boolean; tier: number; leash: number; home: { x: number; z: number }; add?: boolean; escort?: boolean; quest?: string; objective?: string; elite?: boolean; floor?: number }): Enemy {
    const b = bodyOf(base.id);
    const el = o.elite ? ELITES[base.id] : undefined;
    // an elite is its kind, stronger, with one move of its own (and three times the XP)
    const def: EnemyDef = el ? { ...base, hp: base.hp * el.hpMul, xp: base.xp * 3, attacks: [...base.attacks, el.extra] } : base;
    const size = el ? el.size : 1;
    const hp = enemyHp(def, o.tier, this.opt.gentle);
    const seed = hashStr(id);
    const e: Enemy = {
      id,
      group,
      kind: def.id,
      def,
      boss: o.boss,
      tier: o.tier,
      add: o.add === true,
      x,
      y: this.world.heightAt(x, z, o.floor) + b.hover,
      z,
      hover: b.hover,
      heading: seed * Math.PI * 2,
      vx: 0,
      vz: 0,
      radius: b.r * (el ? Math.min(1.35, size) : 1),
      hp,
      maxHp: hp,
      state: 'idle',
      t: 0,
      home: { ...o.home },
      leash: o.leash,
      attack: null,
      windup: 0,
      aim: { x, z },
      dash: null,
      cd: {},
      stun: 0,
      stagger: 0,
      phase: 1,
      phaseAdds: 0,
      sealOpen: 0,
      exposed: 0,
      openingDodged: false,
      lastBossAttack: null,
      openingsThisPhase: 0,
      knotClosed: false,
      armorBroken: 0,
      poise: 0,
      orbit: seed * Math.PI * 2,
      orbitDir: seed > 0.5 ? 1 : -1,
      flash: 0,
      aggro: false,
      fled: 0,
      blinkT: 2 + seed * 3,
      tryT: 0,
      seed,
      by: 'light',
      rings: [],
      engaged: false,
      elite: !!el,
      escort: o.escort === true,
      dmgMul: el ? el.dmgMul : 1,
      size,
      slot: Math.atan2(z - this.pz, x - this.px),
      enraged: false,
      finishable: false,
      slipCd: 0,
      orphan: 0,
      hitX: 0,
      hitZ: 0,
      reformed: false,
      leashT: 0,
      aggroT: 0,
      guardBroken: 0,
      ward: 0,
      veil: false,
      cracked: false,
      called: false,
      wave: false,
      lastBann: -99,
      bannBonus: false,
      rise: 0,
    };
    if (el) e.title = el.name_de;
    if (o.quest) e.quest = o.quest;
    if (o.objective) e.objective = o.objective;
    // stagger the first attacks a little so a group doesn't strike in unison
    for (const a of def.attacks) e.cd[a.id] = a.kind === 'summon' ? a.cooldown * 0.5 : 0.4 + seed * 1.2;
    this.enemies.push(e);
    this.out.push({ type: 'spawned', e });
    return e;
  }

  /** Debug / tests: an enemy right here, in its own ad-hoc group. */
  spawnAt(kind: string, x: number, z: number, o: { group?: string; boss?: boolean; tier?: number; era: string; count?: number } = { era: 'today' }): EnemyGroupState | null {
    const def = enemyDef(kind);
    if (!def) return null;
    const group = o.group ?? `debug.${kind}.${this.idSeq++}`;
    this.groups[group] = { group, kind, era: o.era as EnemyGroupState['era'], x, z, count: o.count ?? 1, killed: 0, boss: o.boss ?? def.boss === true, tier: o.tier ?? 1, radius: 3 };
    return this.groups[group];
  }

  // ---- the step ------------------------------------------------------------------------------

  step(dt: number, inp: SimInput): SimEvent[] {
    this.tick++;
    this.time += dt;
    this.px = inp.x;
    this.py = inp.y;
    this.pz = inp.z;
    this.safe = inp.safe;
    this.pyaw = inp.yaw;
    const p = this.p;
    if (!p.dead) this.playerResources(dt, inp);
    // the input buffer: a press is kept a moment, also through hit-stop (playtest round 10, F-23)
    p.bufAtk = Math.max(0, p.bufAtk - dt);
    p.bufDodge = Math.max(0, p.bufDodge - dt);
    p.stumbleCd = Math.max(0, p.stumbleCd - dt);
    if (inp.attackCancelled) {
      this.endCharge();
      p.bufAtk = 0;
      p.queued = false;
    }
    if (inp.blocked) {
      if (p.hold >= 0) this.endCharge();
      p.bufAtk = 0;
      p.bufDodge = 0;
      p.queued = false;
    } else {
      if (inp.attackPressed) p.bufAtk = INPUT_BUFFER;
      if (inp.dodgePressed && !inp.noDodge) p.bufDodge = INPUT_BUFFER;
    }
    if (this.freeze > 0) {
      this.freeze = Math.max(0, this.freeze - dt);
      return this.flush();
    }
    let edt = dt;
    if (this.slowmo > 0) {
      this.slowmo = Math.max(0, this.slowmo - dt);
      edt = dt * DODGE.slowScale;
    }
    if (!p.dead) this.playerMoves(dt, inp);
    this.sync(inp.era, inp.time, inp.x, inp.z);
    this.waveStep(edt, inp);
    this.hazardStep(edt, inp);
    this.assignSlots(inp, edt);
    for (const e of [...this.enemies]) this.think(e, edt, inp);
    if (this.trainingOn) this.lessonStep(edt, inp);
    this.separate();
    if (!p.dead && !p.dodge) this.bumpPlayer(inp);
    this.updateProjectiles(edt);
    for (const r of this.rings) r.t += edt;
    // combat state
    const inCombat = !p.dead && this.enemies.some((e) => e.aggro && e.state !== 'dissolve' && e.state !== 'return' && Math.hypot(e.x - inp.x, e.z - inp.z) < 45);
    if (inCombat !== p.inCombat) {
      p.inCombat = inCombat;
      this.out.push({ type: 'combat', on: inCombat });
    }
    return this.flush();
  }

  private flush(): SimEvent[] {
    const r = this.out.slice();
    this.out.length = 0;
    return r;
  }

  // ---- the player --------------------------------------------------------------------------------

  private playerResources(dt: number, inp: SimInput): void {
    const p = this.p;
    const s = this.opt.stats;
    // hunted: the run eats the Atem a dodge needs, down to a floor — it never stops you running,
    // not even when a fight brushes the chase (a K2 Irrlicht on the escape route left a bot exhausted)
    const hunted = inp.hunted === true;
    const runCost = (hunted ? p.st.stamina > HUNTED_FLOOR : p.inCombat) && inp.running && !inp.blocked;
    if (runCost) spend(p.st, COST.runPerS * (hunted ? HUNTED_RUN : 1) * s.staminaCost * dt);
    else regenStamina(p.st, dt);
    if (p.st.exhausted && runCost) {
      /* stays exhausted */
    }
    // Lebenskraft: out of combat after 6 s
    p.calm += dt;
    if (!p.inCombat && p.calm >= HP_REGEN.delay && p.hp < p.max) p.hp = Math.min(p.max, p.hp + HP_REGEN.perS * dt);
    // Bannlicht charges
    if (p.bann < p.bannMax) {
      p.bannT += dt;
      if (p.bannT >= s.bannRecharge) {
        p.bannT = 0;
        p.bann++;
      }
    } else p.bannT = 0;
    if (p.flare > 0) p.flare = Math.max(0, p.flare - dt);
    if (p.drink > 0) p.drink = Math.max(0, p.drink - dt);
    if (p.dazzle > 0) p.dazzle = Math.max(0, p.dazzle - dt);
    for (const k in p.cds) {
      const id = k as SkillId;
      if (p.cds[id] > 0) p.cds[id] = Math.max(0, p.cds[id] - dt);
    }
  }

  private playerMoves(dt: number, inp: SimInput): void {
    const p = this.p;
    if (p.skill) this.skillStep(dt, inp);
    if (p.dodge) {
      p.dodge.t += dt;
      if (p.dodge.t >= DODGE.dur) p.dodge = null;
    }
    const attackPressed = p.bufAtk > 0;
    const dodgePressed = p.bufDodge > 0 && !inp.noDodge;
    // the swing runs on (hit-stop holds it: we only get here when not frozen)
    if (p.swing) {
      const w = p.swing;
      w.t += dt;
      if (!w.resolved && w.t >= w.impact) this.resolveSwing(w, inp);
      if (w.t >= w.dur) {
        p.swing = null;
        p.lastCombo = w.kind === 'light' ? w.combo : -1;
        p.sinceSwing = 0;
        if (p.queued) {
          p.queued = false;
          // a press still held after a Wuchthieb becomes the next charge, not a stray Hieb
          if (w.kind === 'heavy' && inp.attackDown) p.hold = 0;
          else this.startLight(inp);
        }
      }
    } else p.sinceSwing += dt;
    if (inp.blocked) return;
    if (inp.skill) this.trySkill(inp.skill, inp);
    // an ability in progress owns the hands (no swing, no roll, no flare until it ends; presses
    // made during it are dropped, not buffered)
    if (p.skill) {
      p.queued = false;
      p.bufAtk = 0;
      p.bufDodge = 0;
      if (p.hold >= 0) this.endCharge();
      return;
    }
    // a buffered roll waits for the one in progress to end
    if (dodgePressed && !p.dodge) {
      p.bufDodge = 0;
      this.tryDodge(inp);
    }
    if (inp.bannPressed) this.tryBann(inp);
    // A press during recovery queues the next Hieb. Earlier presses stay buffered through impact and hit-stop.
    if (attackPressed) {
      if (p.swing) {
        const { kind, t, dur } = p.swing;
        const queue = kind === 'heavy' ? inp.attackPressed && dur - t > INPUT_BUFFER : dur - t <= COMBO.buffer + 0.15;
        if (queue) {
          p.queued = true;
          p.bufAtk = 0;
        }
      } else {
        p.bufAtk = 0;
        if (!inp.attackDown) this.startLight(inp);
        else p.hold = 0;
      }
    }
    if (p.hold >= 0 && !p.swing) {
      if (inp.attackDown) {
        p.hold += dt;
        if (p.hold >= HEAVY.tap && !p.charging) {
          if (canAct(p.st, COST.heavy)) {
            p.charging = true;
            this.out.push({ type: 'charge', on: true });
          }
        }
        if (p.charging && !p.chargeFull && p.hold >= HEAVY.full) {
          p.chargeFull = true;
          this.out.push({ type: 'chargeFull' });
        }
      } else {
        const held = p.hold;
        const charge = heavyCharge(held);
        const wasCharging = p.charging;
        this.endCharge();
        if (charge !== null && wasCharging) this.startHeavy(inp, charge);
        else this.startLight(inp);
      }
    } else if (p.hold >= 0 && p.swing && !inp.attackDown) p.hold = -1;
  }

  private endCharge(): void {
    const p = this.p;
    p.hold = -1;
    if (p.charging) this.out.push({ type: 'charge', on: false });
    p.charging = false;
    p.chargeFull = false;
  }

  private aimYaw(inp: SimInput, reach: number): number {
    if (this.p.dazzle > 0) return inp.yaw;
    const deg = this.opt.gentle ? COMBO.gentleAssistDeg : COMBO.assistDeg;
    const targets = this.enemies.filter((e) => e.state !== 'dissolve' && e.state !== 'leave');
    // a pressed-down light first (playtest round 9: the snap went to the one the staff passes through)
    const open = targets.filter((e) => touchable(e));
    if (open.length && open.length < targets.length) {
      const y = assistYaw(inp.x, inp.z, inp.yaw, open, reach + PINNED_REACH, deg);
      if (y !== inp.yaw) return y;
    }
    return assistYaw(inp.x, inp.z, inp.yaw, targets, reach, deg);
  }

  private startLight(inp: SimInput): void {
    const p = this.p;
    if (!canAct(p.st, COST.light)) {
      this.out.push({ type: 'tired' });
      return;
    }
    // where fighting is off (the tour: the staff only cuts plants) a swing costs no Atem
    if (this.safe !== 'disabled') spend(p.st, COST.light * this.opt.stats.staminaCost);
    const combo = nextCombo(p.lastCombo, p.sinceSwing);
    const yaw = this.aimYaw(inp, COMBO.reach);
    const target = this.swingTarget(inp, yaw);
    p.swing = { kind: 'light', combo, t: 0, dur: COMBO.swing, impact: COMBO.impact, yaw, charge: 0, resolved: false, hits: 0, target: target?.id };
    p.drink = 0;
    this.out.push({ type: 'swing', kind: 'light', combo, charge: 0 });
    // the step-in: its body just out of reach → up to a metre towards it, done before the impact
    if (target) {
      const d = Math.hypot(target.x - inp.x, target.z - inp.z) || 1;
      const edge = d - target.radius;
      if (edge > COMBO.reach) {
        const step = Math.min(STEP_IN.max, edge - COMBO.reach + 0.3);
        const v = dodgeSpeed(step, STEP_IN.dur);
        this.out.push({ type: 'step', vx: ((target.x - inp.x) / d) * v, vz: ((target.z - inp.z) / d) * v, dur: STEP_IN.dur });
      }
    }
  }

  /**
   * The enemy a light swing goes for: the nearest one near the swing's line (touchable first),
   * whose body is within reach plus the step-in and the tolerance (playtest round 10, F-06 / F-37).
   */
  private swingTarget(inp: SimInput, yaw: number): Enemy | null {
    if (this.p.dazzle > 0) return null;
    const deg = this.opt.gentle ? COMBO.gentleAssistDeg : COMBO.assistDeg;
    let best: Enemy | null = null;
    let bestKey = Infinity;
    for (const e of this.enemies) {
      // (a light pressed down by the flare already has its own longer reach, PINNED_REACH)
      if (e.def.needsBann || e.state === 'dissolve' || e.state === 'leave' || e.state === 'intro' || e.y - inp.y > 3.2) continue;
      const dx = e.x - inp.x;
      const dz = e.z - inp.z;
      const d = Math.hypot(dx, dz);
      if (d - e.radius > COMBO.reach + STEP_IN.max + STEP_IN.tol) continue;
      const slack = Math.atan2(e.radius, Math.max(d, 0.01));
      if (d > 0.35 && Math.abs(wrapAngle(headingOf(dx, dz) - yaw)) > (deg * Math.PI) / 180 + slack) continue;
      const key = d + (touchable(e) ? 0 : 100);
      if (key < bestKey) {
        bestKey = key;
        best = e;
      }
    }
    return best;
  }

  private startHeavy(inp: SimInput, charge: number): void {
    const p = this.p;
    if (!canAct(p.st, COST.heavy)) {
      this.out.push({ type: 'tired' });
      return;
    }
    if (this.safe !== 'disabled') spend(p.st, COST.heavy * this.opt.stats.staminaCost);
    p.swing = { kind: 'heavy', combo: 0, t: 0, dur: HEAVY.swing, impact: HEAVY.impact, yaw: this.aimYaw(inp, HEAVY.reach), charge, resolved: false, hits: 0 };
    p.lastCombo = -1;
    p.drink = 0;
    this.out.push({ type: 'swing', kind: 'heavy', combo: 0, charge });
  }

  private resolveSwing(w: Swing, inp: SimInput): void {
    w.resolved = true;
    const heavy = w.kind === 'heavy';
    const sweep = heavy && this.opt.sweep;
    const reach = heavy ? (sweep ? HEAVY.sweepReach : HEAVY.reach) : COMBO.reach;
    const arc = sweep ? 360 : heavy ? HEAVY.arcDeg : COMBO.arcDeg;
    // re-aim at impact (the target moved during the anticipation)
    const yaw = this.aimYaw({ ...inp, yaw: w.yaw }, reach);
    let hits = 0;
    let killed = false;
    // the nearest target in the arc takes the full hit, the next ones less (CLEAVE)
    // (a light pinned by the flare is reached a little further; the ones the staff can touch go
    // first, and an untouchable one only takes the blow when nothing touchable is in the arc)
    let inArc = this.enemies
      .filter((e) => e.state !== 'dissolve' && e.state !== 'leave' && e.y - inp.y <= 3.2 && inCone(inp.x, inp.z, yaw, reach + (e.def.needsBann && e.stun > 0 ? PINNED_REACH : 0) + (w.target === e.id ? STEP_IN.tol : 0), arc, e.x, e.z, e.radius))
      .sort((a, b) => Number(touchable(b)) - Number(touchable(a)) || Math.hypot(a.x - inp.x, a.z - inp.z) - Math.hypot(b.x - inp.x, b.z - inp.z));
    if (inArc.some((e) => touchable(e))) inArc = inArc.filter((e) => touchable(e));
    inArc = inArc.slice(0, sweep ? CLEAVE.sweep : heavy ? CLEAVE.heavy : CLEAVE.light);
    for (const e of inArc) {
      // flying things are reachable (the staff is 2 m long); only very high ones are out of reach
      if (this.hitEnemy(e, { kind: w.kind, combo: w.combo, charge: w.charge, mul: 1, breaks: heavy, final: false, skill: null }, inp, hits === 0 ? 1 : CLEAVE.falloff)) killed = true;
      hits++;
    }
    w.hits = hits;
    this.out.push({ type: 'arc', kind: w.kind, x: inp.x, z: inp.z, yaw, reach, arcDeg: arc });
    if (!hits) this.out.push({ type: 'whiff', kind: w.kind });
    else {
      const rm = this.opt.reducedMotion ? 0.5 : 1;
      this.freeze = Math.max(this.freeze, (heavy || killed ? HITSTOP.heavy : HITSTOP.light) * rm);
    }
  }

  /** Apply one blow (a swing, an ability). Returns true if it undid the enemy. */
  private hitEnemy(e: Enemy, w: Blow, inp: SimInput, cleave = 1): boolean {
    const p = this.p;
    const dx = e.x - inp.x;
    const dz = e.z - inp.z;
    const d = Math.hypot(dx, dz) || 1;
    const dirX = dx / d;
    const dirZ = dz / d;
    if (this.safe) {
      this.out.push({ type: 'immune', e });
      return false;
    }
    if ((e.def.needsBann && e.stun <= 0) || e.veil) {
      this.out.push({ type: 'immune', e });
      this.wake(e);
      // playtest round 4: 80 swings through two Irrlichter and no idea why
      if (++this.immuneStreak >= IMMUNE_HINT_AFTER) {
        this.immuneStreak = 0;
        const refilled = p.bann < 1;
        if (refilled) p.bann = 1;
        this.out.push({ type: 'immuneHint', refilled });
      }
      return false;
    }
    this.immuneStreak = 0;
    if (e.boss) this.wake(e);
    else {
      e.engaged = true;
      this.struckPacks.add(this.rootOf(e));
    }
    const heavy = w.kind === 'heavy';
    const finisher = !heavy && !w.skill && w.combo >= COMBO.hits - 1;
    const from = { x: inp.x, z: inp.z };
    let mul = w.mul;
    let weak = false;
    let armored = false;
    let armor = 1;
    if (e.boss) {
      const b = bossHitMul(this.bossView(e), from, w.breaks ? 'heavy' : w.kind);
      mul *= b.mul;
      weak = b.weak;
      armored = b.armored;
    } else {
      armor = armorFactor(e.def, w.breaks ? 'heavy' : w.kind, e, from, e.armorBroken > 0);
      armored = armor < 1;
      if (w.breaks && e.def.armor && e.def.armorFrontal) {
        if (e.armorBroken <= 0) this.out.push({ type: 'crustBreak', e });
        e.armorBroken = CRUST_BROKEN;
      }
    }
    // a boss rising into its next phase (roar) or revealing itself cannot be hurt
    if (e.boss && (e.state === 'roar' || e.state === 'intro')) {
      this.out.push({ type: 'bossGuard', e, why: e.state });
      return false;
    }
    e.hitX = dirX;
    e.hitZ = dirZ;
    if (this.wake(e) === 'intro') return false;
    // a blow into a call (or a veil being woven) breaks it off
    if (!e.boss && e.state === 'windup' && e.attack?.kind === 'summon') {
      this.out.push({ type: 'callBroken', e });
      this.staggerEnemy(e, 0.8);
    }
    // the guard (Foliant): light blows from the front bounce off; a heavy one knocks it open
    if (!e.boss && e.def.guard) {
      const open = e.guardBroken > 0 || e.state === 'windup' || e.state === 'strike' || e.state === 'recover' || e.state === 'stagger' || e.state === 'gebannt';
      if (guardBlocks(e.def, w.breaks ? 'heavy' : 'light', e, from, open)) {
        e.flash = 0.5;
        if (!w.skill) {
          spend(p.st, GUARD.blockStamina * this.opt.stats.staminaCost);
          p.queued = false;
          p.bufAtk = 0;
        }
        this.freeze = Math.max(this.freeze, HITSTOP.light * (this.opt.reducedMotion ? 0.5 : 1));
        this.out.push({ type: 'blocked', e, skill: w.skill });
        return false;
      }
      if (w.breaks && e.guardBroken <= 0 && isFrontal(e, from)) {
        e.guardBroken = GUARD.breakFor;
        this.out.push({ type: 'guardBreak', e });
      } else if (e.guardBroken > 0) mul *= GUARD.brokenMul;
      else if (!isFrontal(e, from)) {
        mul *= GUARD.flankMul;
        weak = true;
        this.out.push({ type: 'flank', e });
      }
      // the lesson is learnt once a Wuchthieb lands or a blow gets round the covers
      if (e === this.lessonFoliant && (w.breaks || !isFrontal(e, from))) {
        this.flags[FOLIANT_LESSON.flag] = true;
        this.lessonFoliant = null;
        this.taughtFoliant = e;
      }
    }
    // mirror glass gives under light blows; a heavy one cracks it
    if (!e.boss && e.def.reflectsBann) {
      if (!e.cracked && w.breaks) {
        e.cracked = true;
        this.out.push({ type: 'crack', e });
      } else if (!e.cracked) {
        mul *= REFLECT.glassMul;
        armored = true;
      }
      else mul *= REFLECT.crackedMul;
    }
    // a veil: the staff glances off (the Bannlicht tears it)
    if (e.ward > 0) {
      mul *= WARD.mul;
      armored = true;
      this.out.push({ type: 'warded', e });
    }
    // the Gnadenstoß: a low elite and a Wuchthieb
    if (e.elite && e.finishable && (heavy || w.breaks) && e.state !== 'dissolve') {
      const dmg = Math.ceil(e.hp);
      e.hp = 0;
      e.flash = 1;
      e.by = w.skill ? 'skill' : 'heavy';
      p.counter = false;
      this.freeze = Math.max(this.freeze, HITSTOP.heavy * 1.8 * (this.opt.reducedMotion ? 0.5 : 1));
      if (!this.opt.reducedMotion) this.slowmo = Math.max(this.slowmo, 0.4);
      this.out.push({ type: 'hit', e, damage: dmg, heavy: true, finisher: true, weak: true, armored: false, gebannt: e.stun > 0, dirX, dirZ });
      this.out.push({ type: 'finisher', e });
      this.kill(e, e.by);
      return true;
    }
    const counter = p.counter;
    p.counter = false;
    // touched by the Bannlicht (held now, or flared before): paper and mist then cannot pull together
    const banned = (e.stun > 0 || e.lastBann > -99) && !e.boss;
    // the flare's bonus: one blow per flare, and that blow wakes it (an Irrlicht stays down)
    const gebannt = e.stun > 0 && !e.boss && e.bannBonus;
    let dmg = hitDamage(this.opt.stats, { kind: w.kind, combo: w.combo, charge: w.charge, gebannt, armor, counter, mul: mul * cleave, jitter: hash01(this.tick * 13 + e.seed * 1000) });
    if (e.stun > 0 && !e.boss) {
      e.bannBonus = false;
      if (!e.def.needsBann) {
        e.stun = 0;
        if (e.state === 'gebannt') this.setState(e, 'stagger');
        e.stagger = Math.max(e.stagger, 0.25);
      }
    }
    // A single opening cannot end the Strohmann's first lesson. Once half the phase is spent the
    // knot shows closed (marker and boss band) and further blows glance off with the usual bounce
    // cue, so a hit never lands silently for nothing. The recovery itself keeps its length.
    if (e.kind === 'strohmann' && e.phase === 1 && e.openingsThisPhase < 2) {
      const halfway = Math.ceil(e.maxHp * (1 + e.def.phases![0]!) / 2);
      const room = Math.max(0, e.hp - halfway);
      if (dmg >= room) {
        dmg = room;
        e.knotClosed = true;
        if (room <= 0) {
          armored = true;
          weak = false;
        }
      }
    }
    e.hp = applyDamage(e.kind, e.hp, e.maxHp, dmg);
    // the guided fight's lesson: nobody is worn down before the dodge has been shown (the fight
    // after it is still a fight), and the first blow that lands moves the lesson on
    if (this.lessonHolds) {
      e.hp = Math.max(Math.ceil(e.maxHp * TRAINING_LESSON.keep), e.hp);
      if (this.lessonState.step === 'attack') this.lessonTo('dodge');
    }
    // one hit crosses at most one phase line (playtest: the Steinbrecher's phase 3 lasted 0 s)
    if (e.boss && e.hp > 0) e.hp = Math.max(e.hp, bossPhaseFloor(e.phase, e.maxHp, e.def.phases ?? []));
    else if (e.boss && e.def.phases?.length && e.phase <= e.def.phases.length) e.hp = Math.max(1, bossPhaseFloor(e.phase, e.maxHp, e.def.phases));
    e.flash = 1;
    e.by = w.skill ? 'skill' : heavy ? 'heavy' : 'light';
    // knockback (bosses barely move) and stagger
    const kb = (w.knock ?? (heavy ? KNOCK.heavy : finisher ? KNOCK.finisher : KNOCK.light)) * (e.boss ? 0.12 : e.kind === 'steinfresser' ? 0.35 : e.elite && w.knock ? 0.6 : 1);
    e.vx += dirX * kb * 8;
    e.vz += dirZ * kb * 8;
    if (!e.boss && e.guardBroken >= GUARD.breakFor - 0.01) this.staggerEnemy(e, GUARD.breakStagger);
    else if (!e.boss && w.stagger) this.staggerEnemy(e, e.elite ? w.stagger * 0.55 : w.stagger);
    else if (!e.boss && (heavy || (finisher && this.opt.dritter) || (finisher && e.def.hp <= 25 && !e.elite))) this.staggerEnemy(e, heavy ? (e.elite ? 0.45 : 0.6) : 0.4);
    if (e.boss) {
      e.poise += dmg * this.opt.stats.stagger;
      if (e.poise > e.maxHp * 0.16 && e.state !== 'windup' && e.state !== 'strike' && e.exposed <= 0) {
        e.poise = 0;
        this.staggerEnemy(e, 0.9);
      }
    }
    this.out.push({ type: 'hit', e, damage: dmg, heavy: heavy || w.skill !== null, finisher, weak, armored, gebannt, dirX, dirZ });
    if (e.boss) this.teachBossOpening(e, weak && (e.exposed > 0 || e.sealOpen > 0), armored);
    if (e.elite && e.hp > 0) {
      if (!e.enraged && e.hp <= e.maxHp * 0.5) {
        e.enraged = true;
        this.out.push({ type: 'enrage', e });
      }
      if (!e.finishable && e.hp <= e.maxHp * 0.25) {
        e.finishable = true;
        this.out.push({ type: 'finishable', e });
      }
    }
    if (e.kind === 'steinbrecher' && (weak || heavy) && dmg >= 10) this.out.push({ type: 'block', e, x: e.x, y: e.y + 2.2, z: e.z });
    if (e.boss) this.checkPhase(e);
    if (e.kind === 'pikeur' && pikeurLeaves(e.hp, e.maxHp) && e.state !== 'leave') {
      this.beginPikeurDeparture(e);
      return false;
    }
    if (e.hp <= 0 && !w.final && reforms(e, { kind: w.kind, combo: w.combo, skill: w.skill !== null, banned })) {
      // paper and mist scatter under a lone Hieb and pull themselves together once
      e.reformed = true;
      e.hp = Math.ceil(e.maxHp * REFORM_HP);
      e.stun = 0;
      this.staggerEnemy(e, REFORM_STAGGER);
      this.out.push({ type: 'reform', e });
      return false;
    }
    if (e.hp <= 0) {
      this.kill(e, e.by);
      return true;
    }
    return false;
  }

  /**
   * A thrown chestnut (src/systems/forage) struck this enemy: a sting, not a blow. Small bodies
   * take `PELT.damage`, flinch, and lose their footing at most once every `PELT.staggerEvery` s;
   * armoured ones, elites and bosses only notice it; mist, lights and veils let it through. It
   * never ends an enemy (the last blow is the staff's) and it wakes what it hits, so one can be
   * pulled out of a pack.
   */
  pelt(e: Enemy, fromX: number, fromZ: number): 'through' | 'glance' | 'hit' {
    if (this.safe || e.state === 'dissolve' || e.state === 'leave' || e.state === 'intro' || e.state === 'roar') return 'through';
    if ((e.def.needsBann && e.stun <= 0) || e.veil || e.ward > 0) return 'through';
    const dx = e.x - fromX;
    const dz = e.z - fromZ;
    const d = Math.hypot(dx, dz) || 1;
    const dirX = dx / d;
    const dirZ = dz / d;
    const hard = e.boss || e.elite || !!e.def.armor || !!e.def.guard || e.kind === 'pikeur';
    const dmg = Math.min(hard ? PELT.glance : PELT.damage, Math.max(0, Math.ceil(e.hp) - 1));
    e.hitX = dirX;
    e.hitZ = dirZ;
    if (this.wake(e) === 'intro') return 'glance';
    e.hp -= dmg;
    e.flash = hard ? 0.4 : 0.8;
    if (!hard) {
      e.vx += dirX * PELT.knock * 8;
      e.vz += dirZ * PELT.knock * 8;
      if (e.def.hp <= PELT.staggerHp && this.time - (e.peltAt ?? -99) >= PELT.staggerEvery) {
        e.peltAt = this.time;
        this.staggerEnemy(e, PELT.stagger);
      }
    }
    this.out.push({ type: 'hit', e, damage: dmg, heavy: false, finisher: false, weak: false, armored: hard, gebannt: false, dirX, dirZ });
    return hard ? 'glance' : 'hit';
  }

  private staggerEnemy(e: Enemy, s: number): void {
    if (e.state === 'dissolve' || e.state === 'leave' || e.state === 'roar' || e.exposed > 0) return;
    // the lesson blow is shown whole: blows on it do not break it off
    if (this.lessonHolds && this.lessonState.by === e.id && (e.state === 'windup' || e.state === 'strike')) return;
    this.interruptAttack(e);
    e.stagger = s;
    this.setState(e, 'stagger');
  }

  /** What a roll pressed now would be: a full roll, a stumble (out of Atem), or nothing. */
  dodgeKind(): 'roll' | 'stumble' | null {
    const p = this.p;
    if (p.dodge || p.skill || p.dead) return null;
    if (canAct(p.st, COST.dodge)) return 'roll';
    return p.stumbleCd <= 0 ? 'stumble' : null;
  }

  private tryDodge(inp: SimInput): void {
    const p = this.p;
    if (p.dodge) return;
    // out of Atem the roll still comes out, as a short stumble (playtest round 10, F-12)
    const kind = this.dodgeKind();
    if (!kind) {
      this.out.push({ type: 'tired' });
      return;
    }
    const stumble = kind === 'stumble';
    if (stumble) p.stumbleCd = STUMBLE.cd;
    else spend(p.st, COST.dodge * this.opt.stats.staminaCost);
    let dx = inp.moveX;
    let dz = inp.moveZ;
    const l = Math.hypot(dx, dz);
    if (l < 0.01) {
      const f = forwardOf(inp.yaw);
      dx = -f.x;
      dz = -f.z;
    } else {
      dx /= l;
      dz /= l;
    }
    const perfect = !stumble && this.incomingWithin(inp);
    p.dodge = { t: 0, perfect, stumble };
    p.drink = 0;
    if (p.hold >= 0) this.endCharge();
    const v = dodgeSpeed(stumble ? STUMBLE.dist : DODGE.dist);
    if (perfect) {
      // timing pays: the breath comes back (combat variety pass — a pack's rhythm is dodgeable)
      p.st.stamina = Math.min(p.st.max, p.st.stamina + DODGE.perfectRefund);
      this.slowmo = this.opt.reducedMotion ? 0 : DODGE.slowmo;
      if (this.opt.konter) p.counter = true;
    }
    this.out.push({ type: 'dodge', vx: dx * v, vz: dz * v, perfect, stumble, dur: DODGE.dur });
    const L = this.lessonState;
    if (this.lessonHolds && L.by) {
      const by = this.enemies.find((e) => e.id === L.by);
      if (by && (by.state === 'windup' || by.state === 'strike')) L.rolled = true;
    }
  }

  /** Check the perfect dodge and associate nearby threats with the boss that committed to them. */
  private incomingWithin(inp: SimInput): boolean {
    let perfect = false;
    const note = (left: number, boss?: Enemy, lead: number = BOSS_OPENING.dodgeLead) => {
      if (isPerfectDodge(left)) perfect = true;
      if (boss?.boss && left >= 0 && left <= lead) boss.openingDodged = true;
    };
    for (const e of this.enemies) {
      if (e.state !== 'windup' || !e.attack) continue;
      const left = e.windup - e.t;
      const a = e.attack;
      const d = Math.hypot(e.x - inp.x, e.z - inp.z);
      if (!e.boss) {
        const reach = a.kind === 'area' ? a.range + 0.5 : a.kind === 'ranged' || a.kind === 'summon' ? -1 : a.range + 1.5;
        if (reach > 0 && d <= reach) note(left);
      }
      if (a.kind === 'area') {
        for (const id of e.rings) {
          const r = this.rings.find((x) => x.id === id);
          if (r && Math.hypot(r.x - inp.x, r.z - inp.z) <= r.r + 0.5) note(left, e);
        }
      } else if (e.boss && a.kind === 'melee' && inCone(e.x, e.z, e.heading, a.range + 0.5, e.kind === 'strohmann' ? 170 : 110, inp.x, inp.z, 0.5)) {
        note(left, e, a.id === 'garbe' ? 0.4 : BOSS_OPENING.dodgeLead);
      } else if (e.boss && a.kind === 'charge' && inCone(e.x, e.z, e.heading, a.range, 45, inp.x, inp.z, 0.5)) {
        note(left + Math.max(0, d - e.radius - 0.9) / 16, e);
      }
    }
    for (const e of this.enemies) {
      const dash = e.dash;
      if (!dash || dash.hit) continue;
      if (e.boss) note(this.timeToPass(inp, e, dash.vx, dash.vz, dash.t, e.radius + 0.9), e);
      else if (Math.hypot(e.x - inp.x, e.z - inp.z) < Math.hypot(dash.vx, dash.vz) * DODGE.perfect + 1.5) perfect = true;
    }
    for (const pr of this.projectiles) {
      if (pr.damage <= 0) continue;
      const left = pr.life - pr.t;
      const owner = this.enemies.find((e) => e.id === pr.owner);
      if (pr.lob) {
        if (Math.hypot(pr.tx - inp.x, pr.tz - inp.z) < pr.r + 0.5) note(left, owner);
      } else if (owner?.boss) {
        note(this.timeToPass(inp, pr, pr.vx, pr.vz, left, pr.r + 0.2), owner);
      } else {
        note(Math.hypot(pr.x - inp.x, pr.z - inp.z) / (Math.hypot(pr.vx, pr.vz) || 1));
      }
    }
    return perfect;
  }

  private timeToPass(inp: SimInput, from: { x: number; z: number }, vx: number, vz: number, travel: number, radius: number): number {
    const speed = Math.hypot(vx, vz) || 1;
    const dx = inp.x - from.x;
    const dz = inp.z - from.z;
    const along = (dx * vx + dz * vz) / speed;
    const across = Math.abs(dx * vz - dz * vx) / speed;
    if (across > radius || along < 0) return Infinity;
    const left = Math.max(0, along - Math.sqrt(radius * radius - across * across)) / speed;
    return left <= travel ? left : Infinity;
  }

  private tryBann(inp: SimInput): void {
    const p = this.p;
    const s = this.opt.stats;
    if (p.dazzle > 0) {
      this.out.push({ type: 'dazzled' });
      return;
    }
    if (p.bann < 1) {
      this.out.push({ type: 'noBann' });
      return;
    }
    p.bann--;
    p.flare = BANN.flare;
    let hits = 0;
    let reflected: Enemy | null = null;
    for (const e of this.enemies) {
      if (e.state === 'dissolve' || e.state === 'leave' || (e.boss && (e.state === 'intro' || e.state === 'roar'))) continue;
      const light = e.def.needsBann === true;
      if (!inCone(inp.x, inp.z, inp.yaw, s.bannRange + (light ? LIGHT_FLARE.range : 0), Math.min(180, s.bannAngle + (light ? LIGHT_FLARE.angle : 0)), e.x, e.z, e.radius)) continue;
      if (e.y - inp.y > 4) continue;
      if (e.boss && this.wake(e) === 'intro') continue;
      hits++;
      // the flare tears a veil, whatever else it does
      if (e.veil) e.veil = false;
      if (e.ward > 0) {
        e.ward = 0;
        this.out.push({ type: 'wardBreak', e });
      }
      // mirror glass throws it back into your eyes (it stays up)
      if (e.def.reflectsBann && !e.cracked && !e.boss) {
        this.wake(e);
        if (!reflected || Math.hypot(e.x - inp.x, e.z - inp.z) < Math.hypot(reflected.x - inp.x, reflected.z - inp.z)) reflected = e;
        continue;
      }
      // a named elite fresh into the fight shrugs the flare off (the opening flare killed it)
      if (e.elite && !e.boss && (!e.aggro || e.aggroT < ELITE_BANN_GRACE)) {
        this.wake(e);
        this.out.push({ type: 'resist', e });
        continue;
      }
      this.wake(e);
      if (!e.boss && e.state === 'windup' && e.attack?.kind === 'summon') this.out.push({ type: 'callBroken', e });
      if (e.kind === 'schuldbuch') {
        const wasOpen = e.sealOpen > 0 || e.exposed > 0;
        e.sealOpen = BANN.sealOpen;
        e.stun = 1.2;
        this.staggerEnemy(e, 1.2);
        this.out.push({ type: 'stun', e, seconds: BANN.sealOpen });
        if (!wasOpen) this.out.push({ type: 'bossOpening', e, seconds: BANN.sealOpen, extended: false });
        continue;
      }
      if (e.def.bannStun <= 0) continue;
      // flared again soon after: held half as long (the flare is a tool, not a cage)
      const again = this.time - e.lastBann < BANN.repeat;
      const sec = e.def.bannStun * s.bannStun * (e.boss ? 0.6 : 1) * (again && !e.def.needsBann ? BANN.repeatMul : 1);
      e.lastBann = this.time;
      e.bannBonus = true;
      e.stun = sec;
      if (e.exposed <= 0) {
        this.interruptAttack(e);
        this.setState(e, 'gebannt');
      }
      this.out.push({ type: 'stun', e, seconds: sec });
      if (this.opt.waerme) {
        const amt = Math.min(p.max - p.hp, 4);
        if (amt > 0) {
          p.hp += amt;
          this.out.push({ type: 'heal', amount: amt, by: 'laternenwaerme' });
        }
      }
    }
    this.out.push({ type: 'bann', x: inp.x, z: inp.z, yaw: inp.yaw, range: s.bannRange, angle: s.bannAngle, hits });
    if (reflected) {
      p.dazzle = REFLECT.dazzle;
      this.out.push({ type: 'reflect', e: reflected, seconds: REFLECT.dazzle });
      this.hurtPlayer(REFLECT.damage, reflected.kind, reflected, reflected.tier, false, { id: reflected.id, attack: 'reflect' });
    }
  }

  /** Quick-use animation lock (progression consumed the item). */
  drink(): void {
    this.p.drink = 0.6;
    if (this.p.hold >= 0) this.endCharge();
  }

  heal(amount: number, by: string): number {
    const p = this.p;
    if (p.dead) return 0;
    const a = Math.max(0, Math.min(p.max - p.hp, amount));
    p.hp += a;
    if (a > 0) this.out.push({ type: 'heal', amount: a, by });
    return a;
  }

  /** Full heal (home base, anchors, wake). */
  restore(): void {
    const p = this.p;
    p.hp = p.max;
    p.st.stamina = p.st.max;
    p.st.exhausted = false;
    p.bann = p.bannMax;
    p.dead = false;
  }

  /** Kalkstaub: stun spectral enemies within r around the player. */
  burst(r: number): number {
    let n = 0;
    for (const e of this.enemies) {
      if (e.state === 'dissolve' || e.state === 'leave' || e.def.bannStun <= 0 || (e.boss && (e.state === 'intro' || e.state === 'roar'))) continue;
      if (Math.hypot(e.x - this.px, e.z - this.pz) > r + e.radius) continue;
      if (e.boss && this.wake(e) === 'intro') continue;
      e.stun = Math.max(e.stun, e.def.bannStun * (e.boss ? 0.5 : 1));
      if (e.exposed <= 0) {
        this.interruptAttack(e);
        this.setState(e, 'gebannt');
      }
      this.out.push({ type: 'stun', e, seconds: e.stun });
      n++;
    }
    return n;
  }

  /**
   * Damage the player. Returns the damage dealt (0: evaded, god mode, safe, dead).
   */
  /** Kind of the last enemy that hurt the player (the curtain names the family). */
  lastHitBy = '';
  /** Damage taken in the burst window (BURST). */
  private recentHurt: { t: number; a: number }[] = [];

  get dodgeInvulnerable(): boolean {
    const dodge = this.p.dodge;
    return dodge !== null && dodgeInvulnerable(dodge.t, dodge.stumble);
  }

  hurtPlayer(raw: number, by: string, from: { x: number; z: number }, tier = 1, heavy = false, src?: HurtSource): number {
    const p = this.p;
    if (p.dead || this.safe) return 0;
    const attacker = src && this.enemies.find((e) => e.boss && e.id === src.id && e.attack?.id === src.attack);
    const dodged = this.dodgeInvulnerable || (src?.attack === 'garbe' && attacker?.openingDodged === true);
    const lessonBlow = this.lessonHolds && !!src && src.id === this.lessonState.by;
    if (dodged || this.skillInvulnerable()) {
      if (lessonBlow) this.lessonState.rolled = true;
      if (attacker && dodged && !p.dodge?.stumble) attacker.openingDodged = true;
      this.out.push({ type: 'evade', by, src: src?.id, attack: src?.attack });
      return 0;
    }
    if (lessonBlow) this.lessonState.hit = true;
    let amount = enemyDamage(raw, tier, this.opt.stats.damageTaken);
    if (amount <= 0) return 0;
    if (attacker) attacker.openingDodged = false;
    // the burst cap (enemies only, not bosses): no ordinary pack takes most of the bar in one breath
    const def = enemyDef(by);
    if (def && def.boss !== true) {
      while (this.recentHurt.length && this.time - this.recentHurt[0]!.t > BURST.win) this.recentHurt.shift();
      let sum = 0;
      for (const r of this.recentHurt) sum += r.a;
      amount = Math.max(0, Math.min(amount, p.max * BURST.frac - sum));
      if (amount <= 0) return 0;
      this.recentHurt.push({ t: this.time, a: amount });
    }
    this.lastHitBy = by;
    let dx = this.px - from.x;
    let dz = this.pz - from.z;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const push = (2 * 1.2) / 0.25;
    p.calm = 0;
    p.drink = 0;
    if (p.hold >= 0) this.endCharge();
    // The first guided fight (`combat.training`): a blow never takes the player below the floor.
    const floor = this.training ? Math.min(p.hp, Math.ceil(p.max * TRAINING_HP_FLOOR)) : 0;
    if (!p.god) p.hp = Math.max(floor, p.hp - amount);
    const rm = this.opt.reducedMotion ? 0.5 : 1;
    this.freeze = Math.max(this.freeze, HITSTOP.player * rm);
    this.out.push({ type: 'playerHit', damage: amount, by, x: from.x, z: from.z, pushX: dx * push, pushZ: dz * push, heavy, src: src?.id, attack: src?.attack });
    if (p.hp <= 0) {
      p.dead = true;
      p.swing = null;
      p.skill = null;
      p.dodge = null;
      p.queued = false;
      this.out.push({ type: 'died', by });
    }
    return amount;
  }

  // ---- enemies -------------------------------------------------------------------------------

  private setState(e: Enemy, s: EnemyState): void {
    if (s !== 'recover') e.exposed = 0;
    e.state = s;
    e.t = 0;
  }

  /** Being hit / flared wakes an enemy up (aggro). */
  private wake(e: Enemy, noticed = false): EnemyState {
    if (e.aggro || e.state === 'dissolve' || e.state === 'leave') return e.state;
    e.aggro = true;
    if (e.boss) e.engaged = true;
    const reveal = `combat.bossReveal.${e.group}`;
    if (e.boss && (e.state === 'idle' || e.state === 'return') && e.phase === 1 && this.flags[reveal] !== true) {
      this.flags[reveal] = true;
      this.setState(e, 'intro');
      this.out.push({ type: 'intro', e, dur: BOSS_INTRO });
    } else if (noticed || e.state === 'idle' || e.state === 'return') {
      this.setState(e, noticed ? 'notice' : 'approach');
    }
    this.out.push({ type: 'aggro', e, on: true });
    return e.state;
  }

  private bossView(e: Enemy): BossView {
    const adds = this.enemies.filter((x) => x.add && x.group === `${e.group}+adds` && x.state !== 'dissolve').length;
    return {
      kind: e.kind, x: e.x, z: e.z, heading: e.heading, phase: e.phase, sealOpen: e.sealOpen,
      exposed: e.exposed, stun: e.stun, lastAttack: e.lastBossAttack, cd: e.cd, attacks: e.def.attacks, adds,
      summonSlots: e.kind === 'pikeur' ? pikeurSummonSlots(e.phase, e.hp / e.maxHp, adds, e.phaseAdds) : undefined,
    };
  }

  private teachBossOpening(e: Enemy, weak: boolean, armored: boolean): void {
    const flag = `combat.bossOpeningLesson.${e.group}`;
    if (this.flags[flag] === true || (!weak && !armored)) return;
    if (!weak) {
      const bounces = (this.bossBounces.get(e.group) ?? 0) + 1;
      if (bounces < BOSS_BOUNCE_AFTER) {
        this.bossBounces.set(e.group, bounces);
        return;
      }
    }
    this.bossBounces.delete(e.group);
    this.flags[flag] = true;
    if (!weak) this.flags[BOSS_OPENING_TAUGHT] = true;
    this.out.push({ type: 'bossLesson', e, announce: !weak });
  }

  private exposeBoss(e: Enemy, minimum = 0): void {
    const seconds = Math.max(minimum, bossOpeningTime(e.phase, e.openingDodged));
    e.openingsThisPhase++;
    e.knotClosed = false;
    this.setState(e, 'recover');
    e.exposed = seconds;
    this.out.push({ type: 'bossOpening', e, seconds, extended: e.openingDodged });
    // The first opening of the first boss the player meets states the rule once, even for a player
    // whose first blow lands in the opening by luck (round-ten playtest F-Y5). Later bosses teach
    // only after glancing hits; the save's flags remember it across Continue.
    if (this.flags[BOSS_OPENING_TAUGHT] !== true) {
      this.flags[BOSS_OPENING_TAUGHT] = true;
      this.flags[`combat.bossOpeningLesson.${e.group}`] = true;
      this.bossBounces.delete(e.group);
      this.out.push({ type: 'bossLesson', e, announce: true });
    }
  }

  private checkPhase(e: Enemy): void {
    const ph = bossPhase(e.hp / e.maxHp, e.def.phases ?? []);
    if (ph <= e.phase) return;
    e.phase = ph;
    e.phaseAdds = 0;
    // a checkpoint per phase: undone and back, the boss starts where you left it (playtest round 5)
    const g = this.groups[e.group];
    if (g && e.boss) g.bossPhase = Math.max(g.bossPhase ?? 1, ph);
    this.out.push({ type: 'phase', e, phase: ph });
    if (e.state !== 'leave' && e.hp > 0) {
      this.interruptAttack(e);
      this.setState(e, 'roar');
    }
  }

  private beginPikeurDeparture(e: Enemy): void {
    this.setState(e, 'leave');
    this.interruptAttack(e);
    this.flags[PIKEUR_DEPARTURE_FLAG + e.group] = true;
    this.out.push({ type: 'leave', e });
  }

  private kill(e: Enemy, by: KillBy): void {
    if (e.state === 'dissolve') return;
    this.interruptAttack(e);
    if (!e.boss) this.dropProjectiles(e);
    // the Pikeur is never undone: he keeps his last strength and rides off
    if (e.kind !== 'pikeur') e.hp = 0;
    else delete this.flags[PIKEUR_DEPARTURE_FLAG + e.group];
    e.aggro = false;
    this.setState(e, 'dissolve');
    const slot = this.reinforcementSlots.get(e);
    const fixedDefeat = !!slot && by !== 'env';
    if (fixedDefeat) {
      const root = this.rootOf(e);
      this.flags[REINFORCEMENT_FLAG + root] = [...this.defeatedSlots(root), slot].join(',');
    }
    this.out.push({ type: 'killed', e, by, ...(fixedDefeat ? { fixedDefeat } : {}) });
    if (!e.add) {
      const g = this.groups[e.group];
      const carried = this.wounds.get(e.group);
      if (carried) {
        const rest = carried.filter((w) => w.by !== e.id);
        if (rest.length) this.wounds.set(e.group, rest);
        else this.wounds.delete(e.group);
      }
      if (g) {
        if (e.elite) g.eliteDown = true;
        g.killed = Math.min(g.count, g.killed + 1);
        if (isCleared(g)) {
          if (g.quest) {
            // Quest escorts depart when the last counted opponent falls.
            for (const escort of this.enemies) {
              if (escort.group !== g.group + '+escort' || escort.state === 'dissolve') continue;
              // the teaching Foliant waits for its Wuchthieb (it leaves once that has landed); the
              // Bleiche one folds away with its pages before Liese calls the player back
              if (escort === this.lessonFoliant) {
                if (g.group !== BLEICHE_PAPERS) continue;
                this.lessonFoliant = null;
                this.taughtFoliant = escort;
              }
              this.out.push({ type: 'drift', e: escort });
              this.kill(escort, 'env');
            }
          }
          this.clearedAt.set(g.group, this.time);
          this.out.push({ type: 'cleared', group: g.group, kind: g.kind });
        }
      }
    }
    if (e.boss) {
      // the boss's adds come apart with it
      for (const a of this.enemies) if (a.add && a.group === `${e.group}+adds` && a.state !== 'dissolve') this.kill(a, 'env');
    }
  }

  /** Debug: undo an enemy (or every member of a group). */
  killNow(target?: string): number {
    let n = 0;
    for (const e of [...this.enemies]) {
      if (e.state === 'dissolve') continue;
      if (target && e.id !== target && e.group !== target && e.kind !== target && e.group !== `${target}+escort`) continue;
      if (e.kind === 'pikeur') {
        e.hp = Math.ceil(e.maxHp * 0.12);
        this.beginPikeurDeparture(e);
      } else this.kill(e, 'light');
      n++;
    }
    return n;
  }

  private canAggro(e: Enemy, d: number): boolean {
    if (this.safe || this.p.dead) return false;
    return d < bodyOf(e.kind).aggro && this.inSight(e);
  }

  /**
   * No wall between an enemy and the player (round 22: Glutlinge noticed the player through the
   * stair hall's wall and spat through it). Asked only for an idle enemy within its notice radius,
   * and answered from the last look for `SIGHT_EVERY` s.
   */
  private inSight(e: Enemy): boolean {
    const wallAt = this.world.wallAt;
    if (!wallAt) return true;
    const last = this.sight.get(e.id);
    if (last && this.time - last.at < SIGHT_EVERY) return last.ok;
    const feet = e.y - e.hover;
    const dx = this.px - e.x;
    const dz = this.pz - e.z;
    const n = Math.ceil(Math.hypot(dx, dz) / 0.5);
    let ok = true;
    for (let i = 1; ok && i < n; i++) ok = !wallAt.call(this.world, e.x + (dx * i) / n, e.z + (dz * i) / n, feet);
    if (this.sight.size > 64) this.sight.clear();
    this.sight.set(e.id, { at: this.time, ok });
    return ok;
  }

  private turnTo(e: Enemy, h: number, rate: number, dt: number): void {
    const diff = wrapAngle(h - e.heading);
    const m = rate * dt;
    e.heading = wrapAngle(e.heading + Math.max(-m, Math.min(m, diff)));
  }

  private moveBy(e: Enemy, mx: number, mz: number): void {
    const nx = e.x + mx;
    const nz = e.z + mz;
    if (!this.free(e, nx, nz)) {
      if (this.free(e, nx, e.z)) e.x = nx;
      else if (this.free(e, e.x, nz)) e.z = nz;
      return;
    }
    e.x = nx;
    e.z = nz;
  }

  private moveToward(e: Enemy, tx: number, tz: number, speed: number, dt: number, arrive = 0.2): number {
    const dx = tx - e.x;
    const dz = tz - e.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.05) this.turnTo(e, headingOf(dx, dz), bodyOf(e.kind).turn, dt);
    if (d <= arrive) return d;
    const step = Math.min(d - arrive, speed * dt);
    this.moveBy(e, (dx / d) * step, (dz / d) * step);
    return d - step;
  }

  /**
   * No enemy out over the open water (playtest: Irrlichter kiting over the Karlsbergweiher, out of
   * staff reach, draining the player with sparks): ease it back along the shore-distance gradient.
   */
  private keepAshore(e: Enemy, dt: number): void {
    const wd = this.world.waterDepth;
    if (!wd) return;
    const d0 = wd.call(this.world, e.x, e.z);
    if (!(d0 > SHORE_REACH_M)) return;
    const gx = wd.call(this.world, e.x + 1, e.z) - wd.call(this.world, e.x - 1, e.z);
    const gz = wd.call(this.world, e.x, e.z + 1) - wd.call(this.world, e.x, e.z - 1);
    const g = Math.hypot(gx, gz);
    if (g < 1e-4) return;
    const over = d0 - SHORE_REACH_M;
    const step = over > 3 ? over : Math.min(over, Math.max(0.5, over * 6 * dt) + 4 * dt);
    e.x -= (gx / g) * step;
    e.z -= (gz / g) * step;
  }

  /**
   * Personal space: a body never settles under the camera (playtest: Nebelinge lunged in and sat
   * below the view, behind the lantern, hitting while unseen). Inside `STANDOFF_M` it eases out
   * along the line to the player; bosses keep their own size-based stand-off.
   */
  private keepStandoff(e: Enemy, dt: number, inp: SimInput, min = STANDOFF_M + e.radius * 0.5): void {
    if (e.boss || e.state === 'dissolve' || e.state === 'leave') return;
    const dx = e.x - inp.x;
    const dz = e.z - inp.z;
    const d = Math.hypot(dx, dz);
    if (d >= min || d < 1e-3) return;
    const push = Math.min(min - d, dt * 5);
    this.moveBy(e, (dx / d) * push, (dz / d) * push);
  }

  private think(e: Enemy, dt: number, inp: SimInput): void {
    this.keepAshore(e, dt);
    // (the opening lessons only: later fights are tuned around bodies that crowd in)
    if (this.novice && !e.dash) this.keepStandoff(e, dt, inp);
    // (later fights: never inside the character either — over the shoulder a puff in the body is
    // unreadable; mist and light bodies are not bumped, so they get a short stand-off)
    else if (!e.dash && (e.def.family === 'mist' || e.def.family === 'light')) this.keepStandoff(e, dt, inp, CLOSE_M + e.radius * 0.5);
    e.t += dt;
    e.flash = Math.max(0, e.flash - dt * 5);
    for (const k in e.cd) if (e.cd[k] > 0) e.cd[k] = Math.max(0, e.cd[k] - dt);
    if (e.sealOpen > 0) e.sealOpen = Math.max(0, e.sealOpen - dt);
    if (e.armorBroken > 0) e.armorBroken = Math.max(0, e.armorBroken - dt);
    if (e.slipCd > 0) e.slipCd = Math.max(0, e.slipCd - dt);
    if (e.guardBroken > 0) e.guardBroken = Math.max(0, e.guardBroken - dt);
    if (e.ward > 0) e.ward = Math.max(0, e.ward - dt);
    if (e.rise > 0) e.rise = Math.max(0, e.rise - dt * 1.4);
    // an escort whose group is undone (or gone) drifts off into the fog — unless it is in the
    // thick of it with you (combat variety pass: the caller, the shield and the wave fight on)
    if (e.escort && e.state !== 'dissolve') {
      const host = this.groups[escortHost(e.group) ?? ''];
      const hostLive = this.enemies.some((x) => x.group === host?.group && x.state !== 'dissolve');
      // the teaching Foliant stays for its lesson; once taught it leaves with its cleared group
      const engaged = e === this.lessonFoliant || (e !== this.taughtFoliant && e.aggro && Math.hypot(e.x - inp.x, e.z - inp.z) < 14);
      if (!host || (isCleared(host) && !hostLive && !engaged)) {
        e.orphan += dt;
        if (e.orphan > 1.1) {
          this.out.push({ type: 'drift', e });
          this.kill(e, 'env');
          return;
        }
      } else e.orphan = 0;
    }
    // knockback velocity
    if (Math.abs(e.vx) + Math.abs(e.vz) > 0.01) {
      this.moveBy(e, e.vx * dt, e.vz * dt);
      const k = Math.exp(-8 * dt);
      e.vx *= k;
      e.vz *= k;
    }
    if (e.state === 'dissolve') {
      if (e.t > 1.6) {
        const i = this.enemies.indexOf(e);
        if (i >= 0) this.enemies.splice(i, 1);
      }
      return;
    }
    const px = inp.x;
    const pz = inp.z;
    const dx = px - e.x;
    const dz = pz - e.z;
    const d = Math.hypot(dx, dz);
    const toP = headingOf(dx, dz);
    const sp = e.def.speed;
    // its own storey: the floor under it that is at most a step above its feet
    const ground = this.world.heightAt(e.x, e.z, e.y - e.hover);
    let hover = e.hover;
    // gebannt light / paper lies on the ground
    if (e.stun > 0 && (e.kind === 'irrlicht' || e.kind === 'mahnbrief')) hover = 0.25;
    e.y += (ground + hover - e.y) * Math.min(1, dt * (e.stun > 0 ? 6 : 4));
    if (e.aggro) {
      // the lesson counts as done (save flag) only once it has landed: a Foliant that left untaught
      // (the Bleiche one folds away with its pages, or the player walked off) hands it to the next
      if (e.kind === 'foliant' && this.flags[FOLIANT_LESSON.flag] !== true && !this.lessonFoliant && e !== this.taughtFoliant) {
        this.lessonFoliant = e;
        this.out.push({ type: 'foliantLesson', e });
      }
      e.aggroT += dt;
    }
    if (e.stun > 0) {
      e.stun = Math.max(0, e.stun - dt);
      if (e.stun <= 0 && e.state === 'gebannt') this.setState(e, e.aggro ? 'approach' : 'idle');
    }
    // leash: too far from home, or the player walked away / into safety — for RESET.grace s in a
    // row (playtest round 10, F-05: one roll towards the field station ended the fight)
    const broken = e.aggro && e.state !== 'leave' && e.state !== 'gebannt' && (leashBroken(e.home, e, inp, e.leash) || !!this.safe);
    e.leashT = broken ? e.leashT + dt : 0;
    if (broken && e.leashT >= RESET.grace) {
      e.leashT = 0;
      e.aggro = false;
      this.interruptAttack(e);
      this.out.push({ type: 'aggro', e, on: false });
      this.setState(e, 'return');
      // a player who walks off ends the lesson: the Foliant no longer waits in an empty yard
      if (e === this.lessonFoliant) {
        this.lessonFoliant = null;
        this.taughtFoliant = e;
      }
    }
    switch (e.state) {
      case 'idle': {
        // back home and left alone for a while: it heals slowly (quest, escort, wave and prologue ones keep their wounds)
        if (!e.boss && e.t >= RESET.regenDelay && e.hp < e.maxHp && !keepsWounds(e)) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * RESET.regenPerS * dt);
        // drift about the spawn
        const wx = e.home.x + Math.cos(e.orbit + this.time * 0.15) * 1.5;
        const wz = e.home.z + Math.sin(e.orbit + this.time * 0.15) * 1.5;
        this.moveToward(e, wx, wz, sp * 0.25, dt, 0.3);
        if (this.canAggro(e, d) && !leashBroken(e.home, e, inp, e.leash)) {
          this.wake(e, true);
          if (!e.boss) this.alertPack(e);
        }
        break;
      }
      case 'notice':
        this.turnTo(e, toP, bodyOf(e.kind).turn, dt);
        if (e.t >= AI.notice) this.setState(e, e.kind === 'raffschatten' && e.fled === 0 ? 'flee' : 'approach');
        break;
      case 'intro':
        // the reveal: it turns to you and rises; nothing hurts it, it hurts nothing. The Pikeur
        // shows himself broadside first (horse and rider read from the side, not head-on)
        this.turnTo(e, e.kind === 'pikeur' && e.t < BOSS_INTRO * 0.7 ? toP + Math.PI / 2 : toP, 2.2, dt);
        if (e.t >= BOSS_INTRO && !this.opt.holdIntro?.(e)) this.setState(e, 'approach');
        break;
      case 'retreat': {
        // hit and run: fall back a few metres, then come again
        const l = d || 1;
        this.moveToward(e, e.x - (dx / l) * 3, e.z - (dz / l) * 3, sp * 0.85, dt, 0);
        this.turnTo(e, toP, bodyOf(e.kind).turn, dt);
        if (e.t > 0.55 + e.seed * 0.4 || d > 7) this.setState(e, 'approach');
        break;
      }
      case 'return': {
        // no healing on the way home (it used to be 50 %/s: back to full in 1.5 s)
        const left = this.moveToward(e, e.home.x, e.home.z, sp * 1.2, dt, 1);
        if (left <= 1.05 || e.t > 12) {
          if (e.boss) this.resetBossPhase(e);
          this.setState(e, 'idle');
        }
        break;
      }
      case 'flee': {
        // Raffschatten: runs off with what it grabbed; fights when cornered
        const away = { x: e.x - dx, z: e.z - dz };
        this.moveToward(e, away.x, away.z, sp * 1.15, dt, 0);
        const fromHome = Math.hypot(e.x - e.home.x, e.z - e.home.z);
        const blocked = !this.free(e, e.x - (dx / (d || 1)) * 1.2, e.z - (dz / (d || 1)) * 1.2);
        // one short dash away (playtest round 2: a long chase across the field was a chore)
        if (e.t > 1.4 || d < 2.2 || blocked || fromHome > e.leash * 0.6) {
          e.fled++;
          this.setState(e, 'approach');
        }
        break;
      }
      case 'approach':
      case 'circle':
        this.approach(e, dt, inp, d, toP);
        break;
      case 'windup':
        this.windupStep(e, dt, inp, d, toP);
        break;
      case 'strike':
        this.strikeStep(e, dt, inp);
        break;
      case 'recover': {
        if (e.exposed > 0) {
          e.exposed = Math.max(0, e.exposed - dt);
          if (e.exposed > 0) break;
        }
        // the Steinfresser pulls its fist out of the ground: long enough to charge a Wuchthieb (round 22)
        const rec = e.boss ? 0.95 : e.kind === 'streuner' ? 0.85 : e.kind === 'grusling' ? 0.4 : e.kind === 'steinfresser' ? STONE_RECOVER : AI.recover;
        if (e.t >= rec) {
          this.tokens.release(e.id);
          // hit and run: some fall back after a blow and come again from another side
          const run = HIT_AND_RUN.has(e.kind) && hash01(this.tick * 7 + e.seed * 131) > 0.4;
          this.setState(e, run ? 'retreat' : 'approach');
          if (run) e.slot += e.orbitDir * 0.9;
          // the Raffschatten runs only once (a second chase across the field was a chore, playtest round 2)
        }
        break;
      }
      case 'gebannt':
        // stays put, a little drift; the stun timer above ends it
        if (e.stun <= 0) this.setState(e, 'approach');
        break;
      case 'stagger':
        e.stagger -= dt;
        if (e.stagger <= 0) this.setState(e, e.aggro ? 'approach' : 'idle');
        break;
      case 'roar':
        // phase change: rises, calls, summons (invulnerable to nothing — but doesn't attack)
        this.turnTo(e, toP, 1.5, dt);
        if (e.t > 1.3) {
          const s = summonOf(e.kind, e.phase);
          this.summon(e, s.kind, Math.max(1, s.n - 1));
          this.setState(e, 'approach');
        }
        break;
      case 'leave': {
        // Pikeur: "verloren" — rides off into the fog
        const away = headingOf(-dx, -dz);
        this.turnTo(e, away, 3, dt);
        const f = forwardOf(e.heading);
        e.x += f.x * 9 * dt;
        e.z += f.z * 9 * dt;
        if (e.t > PIKEUR_DEPARTURE_SECONDS) this.kill(e, e.by);
        break;
      }
      default:
        break;
    }
  }

  private pickAttack(e: Enemy, d: number): EnemyAttackDef | null {
    if (e.boss) return chooseBossAttack(this.bossView(e), d);
    let best: EnemyAttackDef | null = null;
    for (const a of e.def.attacks) {
      if ((e.cd[a.id] ?? 0) > 0) continue;
      if (a.kind === 'summon') {
        // the support moves come first when they can do something: a veil over the pack, a call
        if (e.aggro && a.id === 'schleier' && this.wardTargets(e).length > 0) return a;
        if (e.aggro && a.id === 'ruf' && d < a.range && this.calledBy(e) < CALL.max && this.live().length < AI.maxActive - 1) return a;
        continue;
      }
      // the caller stays back: it only strikes what comes right up to it
      if (e.kind === 'rufer' && a.kind === 'melee' && d > 3.2) continue;
      // prefer the attack whose range fits the distance best
      if (!best || Math.abs(wantDist(a) - d) < Math.abs(wantDist(best) - d)) best = a;
    }
    return best;
  }

  /**
   * Surround (fun pass): the melee enemies near the player spread round them — each works towards
   * a bearing of its own, pushed apart from its neighbours; flankers lean towards the player's back.
   * Casters keep their own distance and take no slot.
   */
  private assignSlots(inp: SimInput, dt: number): void {
    const L = this.enemies.filter((e) => e.aggro && !e.boss && !KITERS.has(e.kind) && e.state !== 'dissolve' && e.state !== 'leave' && Math.hypot(e.x - inp.x, e.z - inp.z) < 18);
    const n = L.length;
    if (!n) return;
    const sep = Math.max(0.75, Math.min(2.0, ((Math.PI * 2) / n) * 0.9));
    // the player's back as a bearing (forward = (−sin yaw, −cos yaw))
    const back = Math.atan2(Math.cos(this.pyaw), Math.sin(this.pyaw));
    for (let i = 0; i < n; i++) {
      const e = L[i]!;
      const bear = Math.atan2(e.z - inp.z, e.x - inp.x);
      let want = e.slot;
      let push = 0;
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const d = wrapAngle(L[j]!.slot - want);
        const ad = Math.abs(d);
        if (ad < sep) push -= (d === 0 ? (e.seed > L[j]!.seed ? -1 : 1) : Math.sign(d)) * (sep - ad) * 0.5;
      }
      want += push;
      if (n >= 2 && (FLANKERS.has(e.kind) || e.elite)) want += wrapAngle(back - want) * 0.25;
      // a slot never runs far from where the body is (it walks round, it does not teleport)
      want = bear + Math.max(-1.6, Math.min(1.6, wrapAngle(want - bear)));
      e.slot = wrapAngle(e.slot + wrapAngle(want - e.slot) * Math.min(1, dt * 3));
    }
  }

  /** One of a pack noticed the player: the others (and the escorts) come too. */
  private alertPack(e: Enemy): void {
    const root = escortHost(e.group) ?? e.group;
    let n = 0;
    for (const o of this.enemies) {
      if (o === e || o.aggro || o.state !== 'idle') continue;
      if (o.group !== root && o.group !== `${root}+escort`) continue;
      if (Math.hypot(o.x - e.x, o.z - e.z) > 26) continue;
      o.aggro = true;
      this.setState(o, 'notice');
      o.t = -0.15 - o.seed * 0.35;
      this.out.push({ type: 'aggro', e: o, on: true });
      n++;
    }
    if (n) this.out.push({ type: 'packAlert', e, n });
  }

  private approach(e: Enemy, dt: number, inp: SimInput, d: number, toP: number): void {
    if (!e.aggro) {
      this.setState(e, 'idle');
      return;
    }
    const teachingFoliant = e === this.lessonFoliant;
    const sp = e.def.speed * (teachingFoliant ? FOLIANT_LESSON.speedMul : e.enraged ? 1.25 : 1);
    const a = this.pickAttack(e, d);
    // casters and callers with nothing ready keep their distance instead of walking in
    let want = a ? (a.kind === 'summon' ? Math.max(6, Math.min(d, 12)) : wantDist(a)) : KITERS.has(e.kind) ? 10 : 3.5;
    // a boss keeps a stand-off that matches its size (the camera never sits inside it)
    if (e.boss) want = Math.max(want, e.radius + 1.5);
    e.tryT += dt;
    // Irrlicht: blinks sideways now and then
    if (e.kind === 'irrlicht') {
      e.blinkT -= dt;
      if (e.blinkT <= 0) {
        e.blinkT = 3 + hash01(this.tick + e.seed * 50) * 2.5;
        const fx = e.x;
        const fz = e.z;
        const side = hash01(this.tick * 3 + e.seed) > 0.5 ? 1 : -1;
        const r = Math.cos(toP) * side * 4;
        const q = -Math.sin(toP) * side * 4;
        // not through a wall of the room it is in
        if (!this.free(e, e.x + r, e.z + q) || !this.free(e, e.x + r * 0.5, e.z + q * 0.5)) return;
        e.x += r;
        e.z += q;
        this.out.push({ type: 'blink', e, fromX: fx, fromZ: fz });
      }
    }
    // Nebelweber: come close and it slips back into the fog (retreat and return)
    if (e.kind === 'nebelweber' && d < 4.2 && e.slipCd <= 0) {
      const fx = e.x;
      const fz = e.z;
      // away from the player, a little to its side
      const b = Math.atan2(e.z - inp.z, e.x - inp.x) + e.orbitDir * 0.5;
      let nx = inp.x + Math.cos(b) * 8.5;
      let nz = inp.z + Math.sin(b) * 8.5;
      if (!this.free(e, nx, nz)) {
        const l = d || 1;
        nx = e.x + ((e.x - inp.x) / l) * 4;
        nz = e.z + ((e.z - inp.z) / l) * 4;
      }
      // a room has no fog to slip into: it stays where it is when walls stand all round
      if (this.world.wallAt && (!this.free(e, nx, nz) || !this.free(e, (e.x + nx) / 2, (e.z + nz) / 2))) {
        e.slipCd = 2;
        return;
      }
      e.x = nx;
      e.z = nz;
      e.slipCd = 6 + e.seed * 2;
      this.out.push({ type: 'blink', e, fromX: fx, fromZ: fz });
      return;
    }
    const inRange = a ? (a.kind === 'summon' ? true : d <= want + (a.kind === 'ranged' ? 3 : 0.4) && (a.kind !== 'ranged' || d > 3)) : false;
    // attacks come in a rhythm: one pack wind-up at a time starts, the next a moment later
    const windup = a ? Math.max(teachingFoliant ? FOLIANT_LESSON.windup : 0, telegraphTime(a, this.opt.gentle)) : 0;
    const land = a ? this.time + windup + (a.kind === 'ranged' ? Math.min(1.1, d / 15) : 0) : 0;
    const openingFight = this.rootOf(e) === KUECHENHOF_LETTERS;
    // Steinfresser take turns (playtest round 22): two fists and a stomp inside two seconds left no
    // moment to charge the Wuchthieb that breaks them
    const base = this.opt.gentle ? ATTACK_GAP.gentleLand : ATTACK_GAP.land;
    const landGap = openingFight ? 2.8 : e.kind === 'steinfresser' ? Math.max(base, ATTACK_GAP.stoneLand) : base;
    const gapOk = e.boss || a?.kind === 'summon' || (this.time >= this.nextAttackAt && land >= this.lastLand + landGap);
    const ready = e.aggroT >= (teachingFoliant ? FOLIANT_LESSON.firstBlowAfter : openingFight ? 2.5 : 0);
    if (a && inRange && ready && e.tryT > 0.25 && gapOk && (!inp.briefing || e.boss) && !(this.lessonHolds && !e.boss)) {
      e.tryT = 0;
      const token = e.boss || a.kind === 'summon' || this.tokens.request(e.id);
      if (token) {
        this.beginWindup(e, a, inp, windup);
        if (!e.boss) {
          this.nextAttackAt = this.time + (this.opt.gentle ? ATTACK_GAP.gentle : ATTACK_GAP.min + hash01(this.tick + e.seed * 7) * ATTACK_GAP.spread);
          this.lastLand = Math.max(this.lastLand, land);
        }
        return;
      }
    }
    const kiter = KITERS.has(e.kind);
    // close in, or wait round the player at its slot while somebody else attacks
    const holding = a && !e.boss && !kiter && this.tokens.count >= this.tokens.max && !this.tokens.has(e.id);
    if (holding || (e.state === 'circle' && d < 7)) {
      if (e.state !== 'circle') this.setState(e, 'circle');
      const r = Math.max(want + 1.4, 3.6);
      const b = Math.atan2(e.z - inp.z, e.x - inp.x);
      const nb = b + Math.max(-0.5, Math.min(0.5, wrapAngle(e.slot - b)));
      this.moveToward(e, inp.x + Math.cos(nb) * r, inp.z + Math.sin(nb) * r, sp * 0.7, dt, 0.3);
      this.turnTo(e, toP, bodyOf(e.kind).turn, dt);
      if (!holding && e.t > 0.5) this.setState(e, 'approach');
      return;
    }
    if (e.state === 'circle') this.setState(e, 'approach');
    if (a && a.kind === 'ranged' && d < want - 2) {
      // too close for a ranged attacker: back off a little
      this.moveToward(e, e.x - (inp.x - e.x), e.z - (inp.z - e.z), sp * 0.6, dt, 0);
      this.turnTo(e, toP, bodyOf(e.kind).turn * 2, dt);
      return;
    }
    let tx = inp.x;
    let tz = inp.z;
    let arrive = want * 0.9;
    if (!e.boss && !kiter && d > want + 0.6) {
      // walk round towards its slot while closing in (the pack surrounds; flankers come from behind)
      const b = Math.atan2(e.z - inp.z, e.x - inp.x);
      const nb = b + Math.max(-0.55, Math.min(0.55, wrapAngle(e.slot - b)));
      const rr = Math.max(want * 0.85, d - 2.2);
      tx = inp.x + Math.cos(nb) * rr;
      tz = inp.z + Math.sin(nb) * rr;
      arrive = 0.1;
    }
    const swarm = e.kind === 'grusling' || e.kind === 'mahnbrief';
    if (swarm) {
      tx += Math.cos(e.orbit + this.time * 1.7) * 1.1;
      tz += Math.sin(e.orbit + this.time * 1.7) * 1.1;
    }
    if (d > want) {
      this.moveToward(e, tx, tz, sp, dt, arrive);
      if (arrive < 0.2) this.turnTo(e, toP, bodyOf(e.kind).turn * 0.5, dt);
    } else {
      this.turnTo(e, toP, bodyOf(e.kind).turn, dt);
      // a boss right on top of the player steps back to its stand-off
      if (e.boss && d < e.radius + 0.9) this.moveToward(e, e.x - (inp.x - e.x), e.z - (inp.z - e.z), sp * 0.5, dt, 0);
    }
  }

  /** Move the guided fight's lesson to its next step (once each). */
  private lessonTo(step: TrainingStep, helped = false): void {
    const L = this.lessonState;
    if (L.step === step) return;
    L.step = step;
    L.by = null;
    L.wait = TRAINING_LESSON.lead;
    if (helped) L.helped = true;
    this.out.push({ type: 'lesson', step, dodged: L.dodged, helped: L.helped });
  }

  /** The guided fight's lesson, after the enemies have thought (see TRAINING_LESSON). */
  private lessonStep(dt: number, inp: SimInput): void {
    const L = this.lessonState;
    if (L.step === 'free') return;
    const engaged = this.enemies.filter((e) => !e.boss && e.aggro && e.state !== 'dissolve' && e.state !== 'leave' && e.state !== 'return');
    if (L.step === 'attack') {
      if (engaged.length) L.t += dt;
      if (L.t >= TRAINING_LESSON.attackWait) this.lessonTo('dodge', true);
      return;
    }
    if (L.by) {
      const by = this.enemies.find((e) => e.id === L.by);
      if (by && (by.state === 'windup' || by.state === 'strike')) return;
      // the lesson blow is over
      L.by = null;
      if (L.rolled && !L.hit) {
        L.dodged = true;
        this.lessonTo('free');
        return;
      }
      L.misses++;
      if (L.misses >= TRAINING_LESSON.tries) {
        this.lessonTo('free', true);
        return;
      }
      L.wait = TRAINING_LESSON.again;
      return;
    }
    L.wait -= dt;
    if (L.wait > 0) return;
    // the nearest one within reach that is free to move, one in front of the view first
    let pick: Enemy | null = null;
    let best = Infinity;
    for (const e of engaged) {
      if (e.state !== 'approach' && e.state !== 'circle' && e.state !== 'recover' && e.state !== 'idle') continue;
      const a = e.def.attacks.find((x) => x.damage > 0 && (x.kind === 'lunge' || x.kind === 'melee'));
      if (!a) continue;
      const d = Math.hypot(e.x - inp.x, e.z - inp.z);
      if (d > a.range + TRAINING_LESSON.reach) continue;
      const off = Math.abs(wrapAngle(headingOf(e.x - inp.x, e.z - inp.z) - inp.yaw));
      const score = d + (off > 1 ? 3 : 0);
      if (score < best) {
        best = score;
        pick = e;
      }
    }
    if (!pick) return;
    const a = pick.def.attacks.find((x) => x.damage > 0 && (x.kind === 'lunge' || x.kind === 'melee'))!;
    pick.heading = headingOf(inp.x - pick.x, inp.z - pick.z);
    L.by = pick.id;
    L.rolled = false;
    L.hit = false;
    this.beginWindup(pick, a, inp, TRAINING_LESSON.telegraph);
  }

  private beginWindup(e: Enemy, a: EnemyAttackDef, inp: SimInput, length?: number): void {
    const dur = length ?? telegraphTime(a, this.opt.gentle);
    e.attack = a;
    e.openingDodged = false;
    e.windup = dur;
    e.aim = { x: inp.x, z: inp.z };
    this.setState(e, 'windup');
    // area attacks draw a ground ring that fills up
    if (a.kind === 'area') {
      if (e.kind === 'strohmann') {
        for (const s of sparkRain(inp.x, inp.z, e.phase, hash01(this.tick + e.seed))) this.addRing(e, s.x, s.z, 2.4, dur, 'rain');
      } else this.addRing(e, e.x, e.z, a.range, dur, 'area');
    }
    // a boss's swing draws its reach on the ground too: up close its body may fill the view
    if (e.boss && (a.kind === 'melee' || a.kind === 'lunge')) this.addRing(e, e.x, e.z, a.range + 0.4, dur, 'landing');
    this.out.push({ type: 'telegraph', e, attack: a, dur });
  }

  private addRing(e: Enemy, x: number, z: number, r: number, dur: number, kind: Ring['kind']): number {
    const id = ++this.idSeq;
    this.rings.push({ id, x, z, r, t: 0, dur, owner: e.id, kind });
    e.rings.push(id);
    return id;
  }

  private windupStep(e: Enemy, dt: number, inp: SimInput, d: number, toP: number): void {
    const a = e.attack;
    if (!a) {
      this.setState(e, 'approach');
      return;
    }
    // track the player until 70 % of the wind-up, then commit (the dodge window)
    if (e.t < e.windup * 0.7) {
      this.turnTo(e, toP, bodyOf(e.kind).turn * 1.5, dt);
      e.aim = { x: inp.x, z: inp.z };
    }
    // area rings follow their owner (self-centred slams)
    if ((a.kind === 'area' && e.kind !== 'strohmann') || (e.boss && (a.kind === 'melee' || a.kind === 'lunge'))) for (const id of e.rings) {
      const r = this.rings.find((x) => x.id === id);
      if (r && r.kind !== 'rain') {
        r.x = e.x;
        r.z = e.z;
      }
    }
    void d;
    if (e.t >= e.windup) this.strike(e, a, inp);
  }

  /** Damage factor of an enemy's blows: the teaching Foliant pulls its blows. */
  private pulled(e: Enemy): number {
    return e === this.lessonFoliant ? FOLIANT_LESSON.damageMul : 1;
  }

  private strike(e: Enemy, a: EnemyAttackDef, inp: SimInput): void {
    this.setState(e, 'strike');
    if (e.boss && a.damage > 0) e.lastBossAttack = a.id;
    this.out.push({ type: 'strike', e, attack: a });
    e.cd[a.id] = e.boss ? bossCooldown(a.cooldown, e.phase) : a.cooldown * (e.enraged ? 0.7 : 1);
    const by = e.kind;
    // the teaching Foliant pulls its blows (round 23: its surprise cost 45 % of the player's life)
    const dmg = a.damage * e.dmgMul * this.pulled(e);
    const d = Math.hypot(inp.x - e.x, inp.z - e.z);
    switch (a.kind) {
      case 'melee': {
        const arc = e.kind === 'strohmann' ? 170 : 110;
        if (inCone(e.x, e.z, e.heading, a.range + 0.4, arc, inp.x, inp.z, 0.35)) this.hurtPlayer(dmg, by, e, e.tier, e.boss, { id: e.id, attack: a.id });
        if (e.boss) this.dropRings(e);
        break;
      }
      case 'area': {
        for (const id of e.rings) {
          const r = this.rings.find((x) => x.id === id);
          if (r && Math.hypot(inp.x - r.x, inp.z - r.z) <= r.r + 0.3) {
            this.hurtPlayer(dmg, by, r, e.tier, true, { id: e.id, attack: a.id });
            break;
          }
        }
        this.dropRings(e);
        if (e.kind === 'glutling') {
          // An untouched Glutling bursts without paying kill XP.
          this.out.push({ type: 'burst', e });
          this.kill(e, e.hp < e.maxHp ? e.by : 'env');
        }
        break;
      }
      case 'lunge': {
        const dist = Math.max(1.5, Math.min(a.range + 1, d + 0.8));
        const T = 0.22;
        const f = forwardOf(e.heading);
        e.dash = { vx: (f.x * dist) / T, vz: (f.z * dist) / T, t: T, hit: false };
        break;
      }
      case 'charge': {
        const dist = Math.max(8, Math.min(a.range, d + 6));
        const v = 16;
        const f = forwardOf(headingOf(e.aim.x - e.x, e.aim.z - e.z));
        e.heading = headingOf(f.x, f.z);
        e.dash = { vx: f.x * v, vz: f.z * v, t: dist / v, hit: false };
        break;
      }
      case 'ranged':
        this.shoot(e, a, inp);
        break;
      case 'summon': {
        if (a.id === 'schleier') this.veil(e);
        else if (a.id === 'ruf') this.call(e, inp);
        else {
          const s = summonOf(e.kind, e.phase);
          this.summon(e, s.kind, s.n);
        }
        break;
      }
    }
  }

  private shoot(e: Enemy, a: EnemyAttackDef, inp: SimInput): void {
    if (e.kind === 'steinbrecher' || a.id === 'frostkugel' || a.id === 'brocken') {
      // a block / a ball of frost lobbed at where you stand, with a landing ring: move!
      const life = e.kind === 'steinbrecher' ? 1.15 : 1.05;
      const r = a.id === 'frostkugel' ? 1.9 : 1.8;
      // A late roll slips the point the Steinbrecher committed to during the throw.
      const aim = e.kind === 'steinbrecher' ? e.aim : inp;
      const pr = this.addProjectile(e, a, e.x, e.y + (e.kind === 'steinbrecher' ? 3.2 : 1.4), e.z, (aim.x - e.x) / life, 4.5, (aim.z - e.z) / life, life, true, aim.x, aim.z, r);
      pr.damage *= e.dmgMul;
      pr.ring = this.addRing(e, aim.x, aim.z, r, life, 'landing');
      e.rings = e.rings.filter((id) => id !== pr.ring);
      return;
    }
    const n = e.kind === 'schuldbuch' ? sealBolts(e.phase) : a.id === 'funkenfaecher' ? 3 : 1;
    const speed = e.kind === 'irrlicht' ? 13 : a.id === 'eisnadel' ? 18 : 15;
    const sy = e.y + (e.boss ? 1.6 : 0.2);
    const base = headingOf((e.boss ? e.aim.x : inp.x) - e.x, (e.boss ? e.aim.z : inp.z) - e.z);
    for (let i = 0; i < n; i++) {
      const h = base + (n > 1 ? (i / (n - 1) - 0.5) * 0.9 : 0);
      const f = forwardOf(h);
      const d = Math.hypot(inp.x - e.x, inp.z - e.z);
      const life = Math.min(2.2, (a.range + 4) / speed);
      const vy = (inp.y + 1.3 - sy) / Math.max(0.3, d / speed);
      const pr = this.addProjectile(e, a, e.x + f.x * e.radius, sy, e.z + f.z * e.radius, f.x * speed, vy, f.z * speed, life, false, 0, 0, 0.75);
      pr.damage *= e.dmgMul;
    }
  }

  private addProjectile(e: Enemy, a: EnemyAttackDef, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, lob: boolean, tx: number, tz: number, r: number): Projectile {
    const p: Projectile = { id: ++this.idSeq, kind: `${e.kind}.${a.id}`, owner: e.id, x, y, z, vx, vy, vz, t: 0, life, damage: a.damage, tier: e.tier, lob, tx, tz, r, ring: -1 };
    this.projectiles.push(p);
    this.out.push({ type: 'shot', p });
    return p;
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      const flight = pr.lob ? dt : Math.min(dt, pr.life - pr.t);
      const { x, y, z } = pr;
      pr.t += dt;
      pr.x += pr.vx * flight;
      pr.z += pr.vz * flight;
      if (pr.lob) {
        pr.vy -= 9.81 * flight * 0.8;
        pr.y += pr.vy * flight;
        if (pr.t >= pr.life) {
          const hit = Math.hypot(this.px - pr.tx, this.pz - pr.tz) <= pr.r + 0.3;
          const dealt = hit ? this.hurtPlayer(pr.damage, pr.kind.split('.')[0], { x: pr.tx, z: pr.tz }, pr.tier, true, { id: pr.owner, attack: pr.kind.split('.')[1] ?? '' }) : 0;
          this.out.push({ type: 'impact', p: pr, hitPlayer: dealt > 0 });
          const k = this.rings.findIndex((r) => r.id === pr.ring);
          if (k >= 0) this.rings.splice(k, 1);
          this.projectiles.splice(i, 1);
        }
        continue;
      }
      pr.y += pr.vy * flight;
      // a bolt ends at a wall of the building the player is in
      if (this.world.wallAt?.(pr.x, pr.z, this.py)) {
        this.out.push({ type: 'impact', p: pr, hitPlayer: false });
        this.projectiles.splice(i, 1);
        continue;
      }
      const g = this.world.heightAt(pr.x, pr.z);
      if (pr.y < g + 0.6) {
        pr.y = g + 0.6;
        pr.vy = 0;
      }
      const contact = segmentCylinderEntry(x, y, z, pr.x, pr.y, pr.z, this.px, this.pz, pr.r, this.py - 0.2, this.py + 2.6);
      if (contact !== null || pr.t >= pr.life) {
        if (contact !== null) {
          pr.x = x + (pr.x - x) * contact;
          pr.y = y + (pr.y - y) * contact;
          pr.z = z + (pr.z - z) * contact;
        }
        let dealt = 0;
        if (contact !== null && pr.damage > 0) {
          // A seal fan covers a wider angle in each phase. Overlapping bolts count as one hit.
          if (pr.kind === 'schuldbuch.siegel') {
            for (const other of this.projectiles) if (other !== pr && other.owner === pr.owner && other.kind === pr.kind) other.damage = 0;
          }
          dealt = this.hurtPlayer(pr.damage, pr.kind.split('.')[0], { x: pr.x - pr.vx * 0.1, z: pr.z - pr.vz * 0.1 }, pr.tier, false, { id: pr.owner, attack: pr.kind.split('.')[1] ?? '' });
        }
        this.out.push({ type: 'impact', p: pr, hitPlayer: dealt > 0 });
        this.projectiles.splice(i, 1);
      }
    }
  }

  private strikeStep(e: Enemy, dt: number, inp: SimInput): void {
    const a = e.attack;
    if (e.dash) {
      const D = e.dash;
      const step = Math.min(dt, D.t);
      const { x, z } = e;
      const nx = x + D.vx * step;
      const nz = z + D.vz * step;
      // the Pikeur cannot cross running water: his charge balks at the overflow
      if (e.kind === 'pikeur' && this.world.isWater) {
        const f = Math.hypot(D.vx, D.vz) || 1;
        if (this.world.isWater(nx + (D.vx / f) * 1.6, nz + (D.vz / f) * 1.6)) {
          e.dash = null;
          this.out.push({ type: 'balk', e });
          e.stun = 3;
          this.exposeBoss(e, 3);
          return;
        }
      }
      this.moveBy(e, nx - x, nz - z);
      D.t -= step;
      const radius = e.radius + (a?.kind === 'charge' ? 0.9 : 0.6);
      if (!D.hit && segmentDistance(x, z, e.x, e.z, inp.x, inp.z).d < radius) {
        D.hit = true;
        this.hurtPlayer((a?.damage ?? 8) * e.dmgMul * this.pulled(e), e.kind, { x: e.x - D.vx * 0.05, z: e.z - D.vz * 0.05 }, e.tier, a?.kind === 'charge', { id: e.id, attack: a?.id ?? 'dash' });
      }
      if (D.t <= 0) e.dash = null;
      return;
    }
    if (e.t < AI.strike) return;
    if (e.boss && a && a.damage > 0) {
      if (this.projectiles.some((p) => p.owner === e.id)) return;
      this.exposeBoss(e);
    } else this.setState(e, 'recover');
  }

  // ---- combat variety pass: veil, call, second wave, hazards ------------------------------------

  /** The pack root of an enemy's group (`g+escort` → `g`). */
  private rootOf(e: Enemy): string {
    const g = e.group.endsWith('+adds') ? e.group.slice(0, -5) : e.group;
    return escortHost(g) ?? g;
  }

  /** Who a Nebelweber would veil: up to WARD.max of its pack near it, nearest the player first. */
  private wardTargets(e: Enemy): Enemy[] {
    const root = this.rootOf(e);
    return this.enemies
      .filter((o) => o !== e && !o.boss && o.aggro && o.ward <= 0.5 && o.state !== 'dissolve' && o.state !== 'leave' && this.rootOf(o) === root && Math.hypot(o.x - e.x, o.z - e.z) <= WARD.radius && o.hp > o.maxHp * 0.15)
      .sort((a, b) => Math.hypot(a.x - this.px, a.z - this.pz) - Math.hypot(b.x - this.px, b.z - this.pz))
      .slice(0, WARD.max);
  }

  /** Called ones still about (a Rufer's). */
  private calledBy(e: Enemy): number {
    const root = this.rootOf(e);
    return this.enemies.filter((o) => o.called && o.state !== 'dissolve' && this.rootOf(o) === root).length;
  }

  private veil(e: Enemy): void {
    const T = this.wardTargets(e);
    for (const o of T) o.ward = WARD.dur;
    if (T.length) this.out.push({ type: 'ward', e, targets: T });
  }

  /** A walkable point `dist` m from the player near `bearing` (rad, atan2 z/x), or null. */
  private fogPoint(bearing: number, dist: number, seed: number): { x: number; z: number } | null {
    for (let k = 0; k < 9; k++) {
      const off = (k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.38) + (seed - 0.5) * 0.3;
      const x = this.px + Math.cos(bearing + off) * dist;
      const z = this.pz + Math.sin(bearing + off) * dist;
      if (this.world.walkable && !this.world.walkable(x, z)) continue;
      // inside the palace: on the player's floor, with no wall on the way from the player
      if (this.world.wallAt) {
        let free = true;
        for (let t = 0.2; free && t <= 1; t += 0.2) free = !this.world.wallAt(this.px + (x - this.px) * t, this.pz + (z - this.pz) * t, this.py);
        if (!free) continue;
      }
      return { x, z };
    }
    return null;
  }

  /** Something steps out of the fog and goes straight for the player (wave, call). */
  private fromFog(kind: string, x: number, z: number, host: EnemyGroupState | undefined, root: string, o: { called?: boolean; wave?: boolean; tier: number }): Enemy | null {
    const def = enemyDef(kind);
    if (!def || this.live().length >= AI.maxActive) return null;
    const e = this.makeEnemy(def, `${root}+escort#${this.idSeq++}`, `${root}+escort`, x, z, { boss: false, tier: o.tier, leash: host?.leash ?? AI.leash, home: { x: host?.x ?? x, z: host?.z ?? z }, add: true, escort: true, floor: this.world.wallAt ? this.py : undefined });
    e.called = o.called === true;
    e.wave = o.wave === true;
    e.aggro = true;
    e.rise = 1;
    e.heading = headingOf(this.px - x, this.pz - z);
    this.setState(e, 'notice');
    e.t = -0.35;
    this.out.push({ type: 'emerge', e });
    return e;
  }

  /** The Rufer calls: CALL.n of its pack come out of the fog behind the player's shoulder. */
  private call(e: Enemy, inp: SimInput): void {
    const root = this.rootOf(e);
    const host = this.groups[root];
    const kind = callOf(host?.kind, inp.era);
    const room = Math.min(CALL.n, CALL.max - this.calledBy(e));
    // from the side away from the caller: the player is caught between them
    const away = Math.atan2(inp.z - e.z, inp.x - e.x);
    let n = 0;
    for (let i = 0; i < room; i++) {
      const pt = this.fogPoint(away + (i - (room - 1) / 2) * 0.9, CALL.dist, hash01(this.tick + i * 17 + e.seed * 31));
      if (pt && this.fromFog(kind, pt.x, pt.z, host, root, { called: true, tier: e.tier })) n++;
    }
    if (n) this.out.push({ type: 'call', e, n, kind });
  }

  /**
   * The second wave: once a pack is in the fight (WAVE.after s, or the first of it falls) its
   * stragglers come out of the fog WAVE.delay s later, from the side away from the pack.
   */
  private waveStep(dt: number, inp: SimInput): void {
    for (const g of Object.values(this.groups)) {
      if (g.boss || isCleared(g) || this.waveDone.has(g.group) || !waveOf(g).length) continue;
      const members = this.enemies.filter((e) => e.group === g.group && e.state !== 'dissolve');
      let st = this.waveState.get(g.group);
      const fighting = members.some((e) => e.aggro && Math.hypot(e.x - inp.x, e.z - inp.z) < 30);
      if (!st) {
        if (!fighting) continue;
        st = { t: 0, killed0: g.killed, due: -1, x: 0, z: 0 };
        this.waveState.set(g.group, st);
      }
      if (!fighting && st.due < 0) continue;
      st.t += dt;
      if (st.due < 0 && (st.t >= WAVE.after || g.killed > st.killed0)) {
        const n = this.waveReinforcements(g).length;
        if (n === 0) {
          this.waveDone.add(g.group);
          continue;
        }
        // from the side away from where the pack stands
        let sx = 0;
        let sz = 0;
        for (const e of this.enemies) if ((e.group === g.group || e.group === `${g.group}+escort`) && e.state !== 'dissolve') {
          sx += e.x - inp.x;
          sz += e.z - inp.z;
        }
        const away = Math.atan2(-sz, -sx) + (hashStr(g.group) - 0.5) * 1.2;
        const pt = this.fogPoint(sx || sz ? away : inp.yaw, WAVE.dist, hashStr(g.group + 'w'));
        if (!pt) {
          this.waveDone.add(g.group);
          continue;
        }
        st.due = this.time + WAVE.delay;
        st.x = pt.x;
        st.z = pt.z;
        this.out.push({ type: 'waveIncoming', group: g.group, x: pt.x, z: pt.z, n });
      }
      if (st.due >= 0 && this.time >= st.due) {
        this.waveDone.add(g.group);
        for (const { kind, index, slot } of this.waveReinforcements(g)) {
          const a = (index * 2.4 + hashStr(g.group)) % (Math.PI * 2);
          const r = 0.8 + index * 0.45;
          const e = this.fromFog(kind, st.x + Math.cos(a) * r, st.z + Math.sin(a) * r, g, g.group, { wave: true, tier: g.tier ?? 1 });
          if (e) this.reinforcementSlots.set(e, slot);
        }
      }
    }
  }

  private waveReinforcements(g: EnemyGroupState): { kind: string; index: number; slot: string }[] {
    const defeated = this.defeatedSlots(g.group);
    const wave = [];
    let index = 0;
    for (const { kind, n } of waveOf(g)) {
      for (let k = 0; k < n; k++, index++) {
        const slot = `wave:${index}:${kind}`;
        if (!defeated.includes(slot)) wave.push({ kind, index, slot });
      }
    }
    return wave;
  }

  /** The first eligible pack fighting the player. Boss fights suppress era hazards. */
  private fightingPack(inp: SimInput, kind: EraHazard['kind']): string | undefined {
    let group: string | undefined;
    for (const e of this.enemies) {
      if (e.state === 'dissolve' || !e.aggro) continue;
      if (e.boss) return undefined;
      if (kind === 'stone' && !e.engaged && !this.struckPacks.has(this.rootOf(e))) continue;
      if (group !== undefined || Math.hypot(e.x - inp.x, e.z - inp.z) > 25) continue;
      const g = this.groups[this.rootOf(e)];
      if (g && packWorthy(g)) group = g.group;
    }
    return group;
  }

  private clearHazards(group?: string): void {
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const hazard = this.hazards[i]!;
      if (group !== undefined && hazard.group !== group) continue;
      this.hazards.splice(i, 1);
      const ring = this.rings.findIndex((r) => r.id === hazard.ring);
      if (ring >= 0) this.rings.splice(ring, 1);
      const projectile = this.projectiles.findIndex((p) => p.id === hazard.projectile);
      if (projectile >= 0) this.projectiles.splice(projectile, 1);
    }
  }

  /**
   * Hazards of the era in a pack fight: embers come down in rings in the burning July of 1793,
   * stones fall from the robbed walls in 1796. Each fills up like a telegraph; who stands in it
   * when it lands is hurt — the pack too (lure them in).
   */
  private hazardStep(dt: number, inp: SimInput): void {
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i]!;
      h.t += dt;
      if (h.kind === 'stone') {
        h.visibleFor = (this.world.stoneInView?.(h.x, h.z) ?? true) ? (h.visibleFor ?? 0) + dt : 0;
      }
      if (h.t < h.dur) continue;
      this.hazards.splice(i, 1);
      const k = this.rings.findIndex((r) => r.id === h.ring);
      if (k >= 0) this.rings.splice(k, 1);
      const def = HAZARD[h.kind];
      const warned = h.kind !== 'stone' || (h.visibleFor ?? 0) >= 1;
      const hitP = warned && !this.p.dead && Math.hypot(inp.x - h.x, inp.z - h.z) <= h.r + 0.3 && this.hurtPlayer(def.damage, h.kind === 'fire' ? 'funkenflug' : 'steinschlag', { x: h.x, z: h.z }, 1, true, { id: 'hazard', attack: h.kind }) > 0;
      let n = 0;
      for (const e of [...this.enemies]) {
        if (e.boss || e.state === 'dissolve' || e.state === 'leave' || e.hover > 1) continue;
        if (h.kind === 'stone' && (!e.aggro || this.rootOf(e) !== h.group)) continue;
        if (Math.hypot(e.x - h.x, e.z - h.z) > h.r + e.radius * 0.5) continue;
        n++;
        const dmg = Math.round(e.maxHp * def.enemyFrac * (e.elite ? 0.5 : 1));
        const dx = e.x - h.x;
        const dz = e.z - h.z;
        const l = Math.hypot(dx, dz) || 1;
        e.hp = Math.max(0, e.hp - dmg);
        e.flash = 1;
        e.hitX = dx / l;
        e.hitZ = dz / l;
        this.out.push({ type: 'hit', e, damage: dmg, heavy: true, finisher: false, weak: true, armored: false, gebannt: false, dirX: dx / l, dirZ: dz / l });
        if (e.hp <= 0) this.kill(e, 'hazard');
        else this.staggerEnemy(e, 0.9);
      }
      this.out.push({ type: 'hazardHit', kind: h.kind, x: h.x, z: h.z, r: h.r, player: hitP, enemies: n });
    }
    const kind = hazardOf(inp.era);
    const group = kind && !this.p.dead && this.p.inCombat && !this.safe ? this.fightingPack(inp, kind) : undefined;
    if (!kind || group === undefined) {
      this.hazardT = 0;
      return;
    }
    this.hazardT += dt;
    if (this.hazardT < this.hazardNext) return;
    this.hazardT = 0;
    this.hazardNext = HAZARD.every + hash01(this.tick * 3.1) * HAZARD.spread;
    const def = HAZARD[kind];
    const spots: { x: number; z: number }[] = [];
    // one where you stand (a step or two off), one by an enemy of the pack (lure it in)
    const a = hash01(this.tick * 1.7) * Math.PI * 2;
    const off = 0.6 + hash01(this.tick * 2.3) * 0.9;
    spots.push({ x: inp.x + Math.cos(a) * off + inp.moveX * 1.2, z: inp.z + Math.sin(a) * off + inp.moveZ * 1.2 });
    if (def.n > 1) {
      const near = this.enemies.filter((e) => {
        if (!e.aggro || e.boss || e.state === 'dissolve' || this.rootOf(e) !== group) return false;
        const distance = Math.hypot(e.x - inp.x, e.z - inp.z);
        return distance > def.r * 1.6 && distance < 12;
      });
      const t = near[Math.floor(hash01(this.tick * 5.3) * near.length)];
      if (t) spots.push({ x: t.x, z: t.z });
    }
    for (const sp of spots) {
      const id = ++this.idSeq;
      const dur = def.tele * (this.opt.gentle ? AI.gentleTelegraph : 1);
      this.rings.push({ id, x: sp.x, z: sp.z, r: def.r, t: 0, dur, owner: 'hazard', kind: kind === 'fire' ? 'rain' : 'landing' });
      const hazard: EraHazard = { group, kind, x: sp.x, z: sp.z, r: def.r, t: 0, dur, ring: id };
      this.hazards.push(hazard);
      if (kind === 'stone') {
        // a block comes down from the robbed wall (drawn; the hazard does the harm)
        const gy = this.world.heightAt(sp.x, sp.z);
        const h = 0.5 * 9.81 * 0.8 * dur * dur;
        hazard.projectile = ++this.idSeq;
        this.projectiles.push({ id: hazard.projectile, kind: 'hazard.stein', owner: 'hazard', x: sp.x + 1.2, y: gy + h, z: sp.z - 0.8, vx: -1.2 / dur, vy: 0, vz: 0.8 / dur, t: 0, life: dur, damage: 0, tier: 1, lob: true, tx: sp.x, tz: sp.z, r: def.r, ring: -1 });
      }
      this.out.push({ type: 'hazard', kind, x: sp.x, z: sp.z, r: def.r, dur });
    }
  }

  // ---- abilities ---------------------------------------------------------------------------------

  /** Seconds of i-frames: the Ausfall all the way, the Erdstoß around its blow. */
  private skillInvulnerable(): boolean {
    const k = this.p.skill;
    if (!k) return false;
    if (k.id === 'ausfall') return true;
    if (k.id === 'erdstoss') return k.t >= SKILLS.erdstoss.impact - 0.12 && k.t <= SKILLS.erdstoss.impact + 0.15;
    return false;
  }

  /** Can an ability start now (why not)? */
  skillReady(id: SkillId): 'ok' | 'cooldown' | 'tired' | 'locked' | 'busy' {
    const p = this.p;
    if (!(this.opt.skills ?? []).includes(id)) return 'locked';
    if (p.cds[id] > 0) return 'cooldown';
    if (p.skill || p.dodge || p.drink > 0 || p.dead) return 'busy';
    if (!canAct(p.st, SKILLS[id].cost)) return 'tired';
    return 'ok';
  }

  private trySkill(id: SkillId, inp: SimInput): void {
    const p = this.p;
    const why = p.swing && !p.swing.resolved ? 'busy' : this.skillReady(id);
    if (why !== 'ok') {
      this.out.push({ type: 'skillDenied', id, why });
      return;
    }
    // An ability can replace a swing's recovery once it has been accepted.
    p.swing = null;
    const def = SKILLS[id];
    spend(p.st, def.cost * this.opt.stats.staminaCost);
    p.cds[id] = skillCooldown(id, this.opt.gentle);
    if (p.hold >= 0) this.endCharge();
    p.queued = false;
    p.drink = 0;
    let yaw = inp.yaw;
    let vx = 0;
    let vz = 0;
    if (id === 'ausfall') {
      const A = SKILLS.ausfall;
      // aimed at the nearest enemy near the view, and on past it (through the pack)
      const targets = this.enemies.filter((e) => e.state !== 'dissolve' && e.state !== 'leave');
      yaw = p.dazzle > 0 ? inp.yaw : assistYaw(inp.x, inp.z, inp.yaw, targets, A.dist + 1.5, 35);
      let dist: number = A.dist;
      const t = targets.find((e) => Math.abs(wrapAngle(headingOf(e.x - inp.x, e.z - inp.z) - yaw)) < 0.05 && Math.hypot(e.x - inp.x, e.z - inp.z) < A.dist + 2.5);
      if (t) dist = Math.max(3.5, Math.min(A.dist, Math.hypot(t.x - inp.x, t.z - inp.z) + t.radius + 1.6));
      const f = forwardOf(yaw);
      const v = (2 * dist) / A.dur;
      vx = f.x * v;
      vz = f.z * v;
    }
    p.skill = { id, t: 0, dur: def.dur, yaw, lx: inp.x, lz: inp.z, hit: [], done: 0 };
    this.out.push({ type: 'skill', id, yaw, vx, vz, dur: def.dur });
  }

  private skillStep(dt: number, inp: SimInput): void {
    const p = this.p;
    const k = p.skill!;
    k.t += dt;
    const live = () => this.enemies.filter((e) => e.state !== 'dissolve' && e.state !== 'leave' && e.y - inp.y <= 3.2);
    if (k.id === 'ausfall') {
      const S = SKILLS.ausfall;
      let hits = 0;
      for (const e of live()) {
        if (k.hit.includes(e.id)) continue;
        const sd = segmentDistance(k.lx, k.lz, inp.x, inp.z, e.x, e.z);
        // and the staff's point ahead of you at the end
        const f = forwardOf(k.yaw);
        const tip = k.t >= k.dur ? Math.hypot(e.x - (inp.x + f.x * 1.4), e.z - (inp.z + f.z * 1.4)) <= 1.2 + e.radius : false;
        if (sd.d > S.width + e.radius && !tip) continue;
        k.hit.push(e.id);
        this.hitEnemy(e, { kind: 'light', combo: 0, charge: 0, mul: S.mul, breaks: false, final: true, skill: 'ausfall', knock: 1.2, stagger: k.hit.length === 1 ? S.stagger : undefined }, { ...inp, x: k.lx, z: k.lz });
        hits++;
      }
      if (hits) this.freeze = Math.max(this.freeze, HITSTOP.light * (this.opt.reducedMotion ? 0.5 : 1));
      k.lx = inp.x;
      k.lz = inp.z;
      if (hits) this.out.push({ type: 'skillImpact', id: 'ausfall', x: inp.x, z: inp.z, r: S.width, hits });
    } else if (k.id === 'erdstoss') {
      const S = SKILLS.erdstoss;
      if (k.done === 0 && k.t >= S.impact) {
        k.done = 1;
        let hits = 0;
        for (const e of live()) {
          const d = Math.hypot(e.x - inp.x, e.z - inp.z);
          if (d > S.radius + e.radius) continue;
          // the ring loses a little on the way out
          const fall = 1 - 0.25 * Math.min(1, d / S.radius);
          this.hitEnemy(e, { kind: 'light', combo: 0, charge: 0, mul: S.mul * fall, breaks: true, final: true, skill: 'erdstoss', knock: S.knock, stagger: S.stagger }, inp);
          hits++;
        }
        this.freeze = Math.max(this.freeze, HITSTOP.heavy * 1.2 * (this.opt.reducedMotion ? 0.5 : 1));
        this.out.push({ type: 'skillImpact', id: 'erdstoss', x: inp.x, z: inp.z, r: S.radius, hits });
      }
    } else {
      const S = SKILLS.wirbel;
      // bolts that come at you while it spins are knocked out of the air
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const pr = this.projectiles[i]!;
        if (pr.lob || pr.owner === 'hazard') continue;
        if (Math.hypot(pr.x - inp.x, pr.z - inp.z) > 2.6) continue;
        this.projectiles.splice(i, 1);
        this.out.push({ type: 'deflect', p: pr });
      }
      while (k.done < S.hits.length && k.t >= S.hits[k.done]!) {
        k.done++;
        let hits = 0;
        for (const e of live()) {
          const d = Math.hypot(e.x - inp.x, e.z - inp.z);
          if (d > S.radius + e.radius) continue;
          this.hitEnemy(e, { kind: 'light', combo: 0, charge: 0, mul: S.mul, breaks: false, final: k.done === S.hits.length, skill: 'wirbel', knock: 0.7 }, inp);
          hits++;
        }
        if (hits) this.freeze = Math.max(this.freeze, HITSTOP.light * 0.6 * (this.opt.reducedMotion ? 0.5 : 1));
        this.out.push({ type: 'skillImpact', id: 'wirbel', x: inp.x, z: inp.z, r: S.radius, hits });
      }
    }
    if (k.t >= k.dur) p.skill = null;
  }

  private summon(e: Enemy, kind: string, n: number): void {
    const def = enemyDef(kind);
    if (!def) return;
    if (e.kind === 'pikeur') n = Math.min(n, this.bossView(e).summonSlots ?? 0);
    let made = 0;
    for (let i = 0; i < n; i++) {
      if (this.live().length >= AI.maxActive) break;
      const a = e.heading + Math.PI + (i - (n - 1) / 2) * 0.8;
      const r = e.radius + 2.2;
      const x = e.x - Math.sin(a) * r;
      const z = e.z - Math.cos(a) * r;
      const add = this.makeEnemy(def, `${e.group}+adds#${this.idSeq++}`, `${e.group}+adds`, x, z, { boss: false, tier: e.tier, leash: e.leash, home: { ...e.home }, add: true });
      add.aggro = true;
      add.state = 'approach';
      made++;
    }
    if (e.kind === 'pikeur') e.phaseAdds += made;
    if (made) this.out.push({ type: 'summon', e, kind, n: made });
  }

  /** The player cannot walk into a body: the camera would sit inside it (playtest: Steinbrecher). */
  private bumpPlayer(inp: SimInput): void {
    let vx = 0;
    let vz = 0;
    for (const e of this.enemies) {
      if (e.state === 'dissolve' || e.state === 'leave' || ((e.def.family === 'mist' || e.def.family === 'light') && !e.boss)) continue;
      if (Math.abs(e.y - inp.y) > 2.5) continue;
      const dx = inp.x - e.x;
      const dz = inp.z - e.z;
      const d = Math.hypot(dx, dz);
      // a big boss holds you off at its own size plus a step (playtest round 5: a masher walked in
      // between the Steinbrecher's legs, the screen all blocks, and never saw a wind-up)
      const min = e.radius + (e.boss ? (e.radius >= 2.5 ? BOSS_STANDOFF : 0.6) : 0.45);
      if (d >= min || d < 1e-4) continue;
      const k = ((min - d) / min) * (e.boss ? (e.radius >= 2.5 ? 16 : 9) : e.radius > 0.9 ? 9 : 4);
      vx += (dx / d) * k;
      vz += (dz / d) * k;
    }
    if (vx || vz) this.out.push({ type: 'bump', vx, vz });
  }

  /** Keep bodies apart (O(n²), n ≤ 12). */
  private separate(): void {
    const L = this.enemies;
    for (let i = 0; i < L.length; i++)
      for (let j = i + 1; j < L.length; j++) {
        const a = L[i];
        const b = L[j];
        if (a.state === 'dissolve' || b.state === 'dissolve') continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        // a little air between bodies, so a pack reads as several and one swing does not find all
        const min = (a.radius + b.radius) * 1.05 + (a.boss || b.boss ? 0 : 0.3);
        if (d >= min || d < 1e-4) continue;
        const push = (min - d) * 0.5;
        const wa = a.boss ? 0.1 : 1;
        const wb = b.boss ? 0.1 : 1;
        this.moveBy(a, -(dx / d) * push * wa, -(dz / d) * push * wa);
        this.moveBy(b, (dx / d) * push * wb, (dz / d) * push * wb);
      }
  }

  /** The boss can notice the player at this range, plus its drift around home. */
  bossApproachRange(e: Enemy): number {
    return bodyOf(e.kind).aggro + 3;
  }

  bossFightActive(): boolean {
    return this.enemies.some((e) => e.boss && e.aggro && e.hp > 0 && e.state !== 'leave' && e.state !== 'dissolve');
  }

  /** Boss currently fought (engaged, nearest) for the boss bar. */
  boss(): Enemy | null {
    let best: Enemy | null = null;
    let bd = Infinity;
    for (const e of this.enemies) {
      if (!e.boss || !e.engaged) continue;
      // undone or riding off: the bar goes at once (playtest round 4: „Phase 2 von 3“ at 0 HP)
      if (e.state === 'dissolve' || e.state === 'leave' || e.hp <= 0) continue;
      const d = Math.hypot(e.x - this.px, e.z - this.pz);
      if (d < bd && d < 70) {
        bd = d;
        best = e;
      }
    }
    return best;
  }
}

/** Every roster id (for debug hooks). */
export const KINDS: readonly string[] = ENEMIES.map((e) => e.id);
