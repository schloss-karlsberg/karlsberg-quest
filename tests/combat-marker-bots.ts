/**
 * Marker-route fight measurements (playtest round 22, docs/BALANCE.md). Three players walk into a
 * content encounter as the game builds it: the real `Player` moves on the bot's key presses, the
 * real `CombatSim` materialises the group from the quest or cache spawn (elite, escorts, second
 * wave, era hazards) and a knockout goes through the same `knockOut` the game calls, so a retry
 * meets what a player would meet. Not a test file itself: `combat-steinfresser.test.ts` and
 * `combat-interior-fights.test.ts` use it.
 *
 *  - **good** fights well, as a person does: faces the nearest enemy, answers an intact crust
 *    with a Wuchthieb most of the time, sees 85 % of the wind-ups and rings, rolls away 0.3 s after
 *    a wind-up starts and waits for the blow to pass before stepping back in, flares when charged,
 *    heals below 45 %;
 *  - **hesitant** stands for four seconds after contact, swings half as often, tries the Wuchthieb
 *    on one crust in four, sees half of the wind-ups and a third of the rings, rolls half a second
 *    late and walks straight back in, freezes for 0.8 s whenever a blow lands, heals late (below
 *    30 %, after 1.5 s);
 *  - **idle** does nothing at all;
 *  - **playtest** is the round-22 tester's bot, kept to check the harness against that sitting: it
 *    rolls the moment anything within 5 m winds up, walks straight back in, swings every 0.38 s
 *    and has no eye for rings on the ground.
 *
 * The level comes from the XP the campaign has paid by that point on the marker route alone
 * (`markerXp`): the tour's grant, every earlier main quest's reward and counted kills. Side
 * quests, caches, codex cards and uncounted escorts are left out, so this is the floor.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EventBus } from '../src/core/events';
import type { Input } from '../src/player/input';
import { Player } from '../src/player/player';
import { ELITES, enemyDef } from '../src/rpg/enemies';
import { itemDef } from '../src/rpg/items';
import { deriveStats, levelForXp } from '../src/rpg/stats';
import type { EnemyGroupState, QuestFile } from '../src/rpg/types';
import { HEAVY, forwardOf, headingOf, isFrontal, upsertGroup } from '../src/systems/combat/rules';
import { CombatSim, type Enemy, type SimInput, type SimWorld } from '../src/systems/combat/sim';
import type { Encounter } from './combat-bots';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

export interface MarkerBot {
  name: 'good' | 'hesitant' | 'idle' | 'playtest' | 'dodge and punish';
  punish?: boolean;
  /** Seconds after contact before the first key press (Infinity = never). */
  think: number;
  /** Lets go of the keys this many seconds after contact (a player who gives up). */
  until?: number;
  /** Seconds between light swings. */
  swingEvery: number;
  /** Chance to answer an intact crust with a Wuchthieb, rolled per swing. */
  heavy: number;
  /** Chance to see a wind-up in time, rolled once per wind-up. */
  reads: number;
  /** Chance to see a ring on the ground and walk out of it, rolled once per ring. */
  rings: number;
  /** Seconds into a wind-up it has seen when the roll comes. */
  react: number;
  /** Rolls at anything winding up within this many metres (0 = only blows that reach). */
  rollWithin: number;
  /** Stays out of reach until a blow it has seen has landed. */
  waits: boolean;
  /** Seconds without a key press after a blow has landed on it. */
  flinch: number;
  /** Seconds between flares (Infinity = never). */
  flareEvery: number;
  /** Heals below this fraction, `balmDelay` seconds after crossing it. */
  balmAt: number;
  balmDelay: number;
}

export const GOOD: MarkerBot = { name: 'good', think: 0, swingEvery: 0.38, heavy: 0.7, reads: 0.85, rings: 0.85, react: 0.3, rollWithin: 0, waits: true, flinch: 0.2, flareEvery: 3, balmAt: 0.45, balmDelay: 0.3 };
export const HESITANT: MarkerBot = { name: 'hesitant', think: 4, swingEvery: 0.76, heavy: 0.25, reads: 0.5, rings: 0.35, react: 0.5, rollWithin: 0, waits: false, flinch: 0.8, flareEvery: 8, balmAt: 0.3, balmDelay: 1.5 };
export const IDLE: MarkerBot = { name: 'idle', think: Infinity, swingEvery: Infinity, heavy: 0, reads: 0, rings: 0, react: 0, rollWithin: 0, waits: false, flinch: 0, flareEvery: Infinity, balmAt: 0, balmDelay: 0 };
export const PLAYTEST: MarkerBot = { name: 'playtest', think: 0, swingEvery: 0.38, heavy: 0.25, reads: 1, rings: 0, react: 0, rollWithin: 5, waits: false, flinch: 0, flareEvery: 3, balmAt: 0.45, balmDelay: 0.3 };
export const DODGE_PUNISH: MarkerBot = { ...GOOD, name: 'dodge and punish', reads: 1, react: 0.35, punish: true };
export const MARKER_BOTS = [GOOD, HESITANT, IDLE] as const;

export interface MarkerSpec {
  name: string;
  enc: Encounter;
  level: number;
  weapon: string;
  /** Kräuterbalsam in the bag at the fight. */
  balsam: number;
  /** The fight is in smoke: the player stays crouched, which also means no roll. */
  crouched?: boolean;
}

export interface MarkerAttempt {
  won: boolean;
  dead: boolean;
  /** Seconds from the first enemy noticing the player to the end. */
  seconds: number;
  damage: number;
  phaseDamage: [number, number, number];
  phaseSeconds: [number, number, number];
  phaseStrikes: [number, number, number];
  hpLeft: number;
  kills: number;
  balsamUsed: number;
  /** Lebenskraft of the group's survivors when the attempt ended, as fractions. */
  survivors: number[];
  /** Lebenskraft of the group's members as they stood up for this attempt. */
  startedAt: number[];
  openings: number;
  punished: number;
}

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** XP the marker route has paid before `quest`'s objective `objective` opens (the floor, see above). */
export function markerXp(quest: string, objective: string): number {
  const story = JSON.parse(readFileSync(join(ROOT, 'content/story/00-tour.story.json'), 'utf8')) as unknown;
  let xp = 0;
  const walk = (x: unknown): void => {
    if (Array.isArray(x)) for (const v of x) walk(v);
    else if (x && typeof x === 'object') {
      const a = x as Record<string, unknown>;
      if (a.do === 'xp' && typeof a.amount === 'number') xp += a.amount;
      for (const v of Object.values(a)) walk(v);
    }
  };
  walk(story);
  const kills = (spawns: { kind: string; count?: number; boss?: boolean }[] = []) => spawns.reduce((sum, s) => {
    const def = enemyDef(s.kind)!;
    const n = s.count ?? 1;
    // a pack of three or more has one elite worth three of its kind
    return sum + def.xp * n + (n >= 3 && !def.boss && ELITES[s.kind] ? def.xp * 2 : 0);
  }, 0);
  for (const f of readdirSync(join(ROOT, 'content/quests')).filter((x) => /^0[1-4]-.*\.quests\.json$/.test(x)).sort()) {
    const file = JSON.parse(readFileSync(join(ROOT, 'content/quests', f), 'utf8')) as QuestFile;
    for (const q of file.quests.filter((x) => x.kind === 'main')) {
      for (const o of q.objectives) {
        if (q.id === quest && o.id === objective) return xp;
        if (!o.optional) xp += kills(o.spawn);
      }
      xp += q.rewards?.xp ?? 0;
    }
  }
  throw new Error(`No main-quest objective ${quest}.${objective}`);
}

export function markerLevel(quest: string, objective: string): number {
  return levelForXp(markerXp(quest, objective));
}

export interface MarkerRun {
  sim: CombatSim;
  groups: Record<string, EnemyGroupState>;
  balsam: number;
}

/** One sim and one bag for a fight and its retries, as one play session has them. */
export function markerRun(spec: MarkerSpec, stoneInView?: SimWorld['stoneInView']): MarkerRun {
  const { enc } = spec;
  const field = enc.field!;
  const groups: Record<string, EnemyGroupState> = {};
  upsertGroup(groups, { ...enc.extra, group: enc.group!, kind: enc.kind, count: enc.count, tier: enc.tier, era: enc.era as never, x: field.x, z: field.z });
  const stats = deriveStats({ level: spec.level, talents: {}, equipped: { weapon: spec.weapon, charms: [] } }, {});
  const sim = new CombatSim({ heightAt: () => 0, stoneInView }, groups, { stats, gentle: false, reducedMotion: true, sweep: false, konter: false, waerme: false, dritter: false });
  return { sim, groups, balsam: spec.balsam };
}

/** One attempt: walk in from the approach side and fight until the group or the player is down. */
export function markerAttempt(spec: MarkerSpec, bot: MarkerBot, seed: number, run: MarkerRun = markerRun(spec), limit = 240): MarkerAttempt {
  const { enc } = spec;
  const { sim, groups } = run;
  const field = enc.field!;
  const group = enc.group!;
  const rng = mulberry(seed * 7919 + 17);
  const keys = { sprint: false, forward: false, back: false, left: false, right: false };
  const input = { isDown: (key: string) => keys[key as keyof typeof keys] === true, wasPressed: () => false } as unknown as Input;
  const player = new Player({
    heightAt: () => 0, collide: (x, z) => ({ x, z, hit: false }), waterDepth: () => -Infinity,
    bounds: () => ({ x0: -4000, x1: 4000, z0: -4000, z1: 4000 }),
    coverAt: () => 0, surfaceAt: () => 'meadow', canFly: () => false,
  }, input, new EventBus());
  // the approach side, a few degrees either way per seed, from where nothing has noticed yet
  const from = field.from ?? { x: field.x, z: field.z + 30 };
  const base = Math.atan2(from.z - field.z, from.x - field.x) + (rng() - 0.5) * 0.5;
  const far = Math.min(40, Math.max(26, Math.hypot(from.x - field.x, from.z - field.z)));
  const sx = field.x + Math.cos(base) * far;
  const sz = field.z + Math.sin(base) * far;
  player.teleport(sx, sz, headingOf(field.x - sx, field.z - sz));
  if (spec.crouched) player.setStance('crouch');

  const heal = itemDef('item.balsam')!.effect!.heal! * sim.opt.stats.healing;
  const hpStart = sim.p.hp;
  const dt = 1 / 60;
  let time = 0;
  let contact: number | undefined;
  let phase = 1;
  const phaseDamage: [number, number, number] = [0, 0, 0];
  const phaseSeconds: [number, number, number] = [0, 0, 0];
  const phaseStrikes: [number, number, number] = [0, 0, 0];
  let nextSwing = 0;
  let nextFlare = 0;
  let hold = -1;
  let lowSince: number | undefined;
  let flinchUntil = 0;
  let healed = 0;
  let used = 0;
  let openings = 0;
  let punished = 0;
  let pending: Enemy | undefined;
  let punishAt = Infinity;
  const startedAt: number[] = [];
  const seen = new Set<string>();
  const rolled = new Set<string>();
  const read = new Map<string, boolean>();
  const reads = (key: string, chance = bot.reads) => {
    if (!read.has(key)) read.set(key, rng() < chance);
    return read.get(key)!;
  };
  const cleared = () => groups[group]!.killed >= enc.count && !sim.live().length;
  for (; time < limit; time += dt) {
    const { x, y, z } = player.position;
    const living = sim.live();
    for (const e of living) {
      if (e.group !== group || seen.has(e.id)) continue;
      seen.add(e.id);
      startedAt.push(Math.round((e.hp / e.maxHp) * 100) / 100);
    }
    const dist = (e: { x: number; z: number }) => Math.hypot(e.x - x, e.z - z);
    const target = (bot.punish && pending && living.includes(pending) ? pending : undefined) ?? [...living].sort((a, b) => dist(a) - dist(b))[0] as Enemy | undefined;
    const acting = contact !== undefined && time - contact >= bot.think && time - contact < (bot.until ?? Infinity) && time >= flinchUntil;
    let wish: { x: number; z: number } | null = null;
    let dodge = false;
    let sprint = false;
    let press = false;
    let down = false;
    let flare = false;
    if (contact === undefined) {
      wish = { x: field.x - x, z: field.z - z };
      player.yaw = headingOf(wish.x, wish.z);
    } else if (acting) {
      if (target) player.yaw = headingOf(target.x - x, target.z - z);
      // a wind-up it has seen: roll once, `react` seconds in, away from a ring or back from a blow
      const reaches = (e: Enemy) => {
        if (e.attack!.kind === 'area') return sim.rings.some((r) => r.owner === e.id && Math.hypot(r.x - x, r.z - z) <= r.r + 0.4);
        return dist(e) < (bot.rollWithin || e.attack!.range + e.radius + 1.2);
      };
      const windups = living.filter((e) => (e.state === 'windup' || e.state === 'strike') && !!e.attack?.damage && e.attack.kind !== 'ranged'
        && reads(`${e.id}:${e.attack.id}:${Math.round((time - e.t) * 10)}`));
      const threat = windups.find((e) => e.state === 'windup' && e.t >= bot.react && reaches(e) && !rolled.has(e.id));
      for (const e of living) if (e.state !== 'windup') rolled.delete(e.id);
      const ring = [...sim.rings, ...sim.hazards].find((r) => Math.hypot(r.x - x, r.z - z) <= r.r + 0.5 && reads(`ring:${'id' in r ? r.id : r.ring}`, bot.rings));
      const holdBack = bot.waits && windups.some((e) => dist(e) < e.attack!.range + e.radius + 2.5);
      if (threat && spec.crouched) {
        // no roll while crouched: back away from it as fast as a crouch goes
        rolled.add(threat.id);
        hold = -1;
        wish = { x: x - threat.x, z: z - threat.z };
      } else if (threat && sim.p.st.stamina >= 20 && !sim.p.st.exhausted && !sim.p.dodge) {
        dodge = true;
        hold = -1;
        rolled.add(threat.id);
        if (bot.punish) {
          pending = threat;
          punishAt = Infinity;
        }
        wish = { x: x - threat.x, z: z - threat.z };
      } else if (bot.punish && pending === target && target && (target.state === 'windup' || target.state === 'strike' || target.state === 'recover')) {
        if (target.state === 'recover' && punishAt === Infinity) {
          openings++;
          punishAt = time + bot.react;
        }
        if (!sim.p.dodge && time >= punishAt) {
          if (hold >= 0) {
            hold += dt;
            down = hold < HEAVY.min + dt;
            if (!down) hold = -1;
          } else if (!sim.p.swing && sim.p.hold < 0) {
            if (dist(target) > HEAVY.reach + target.radius - 0.10) {
              wish = { x: target.x - x, z: target.z - z };
              sprint = true;
            } else {
              hold = 0;
              press = down = true;
            }
          }
        }
      } else if (ring && hold < 0) {
        wish = Math.hypot(x - ring.x, z - ring.z) < 0.05 ? { x: 1, z: 0 } : { x: x - ring.x, z: z - ring.z };
      } else if (target) {
        // people walk up to a body until it is in their face, well inside its reach
        const reach = 1.3 + target.radius;
        if (dist(target) > reach && hold < 0) wish = holdBack ? null : { x: target.x - x, z: target.z - z };
        else if (hold >= 0) {
          hold += dt;
          down = hold < HEAVY.min + 0.12;
          if (!down) {
            hold = -1;
            nextSwing = time + bot.swingEvery;
          }
        } else if (time >= nextSwing && dist(target) <= reach + 0.6) {
          const crust = !!target.def.armor && target.armorBroken <= 0 && (!target.def.armorFrontal || isFrontal(target, { x, z }));
          if (crust && !target.boss && target.state !== 'windup' && rng() < bot.heavy) {
            hold = 0;
            press = down = true;
          } else {
            press = true;
            nextSwing = time + bot.swingEvery;
          }
        }
        if (!press && !down && sim.p.bann >= 1 && time >= nextFlare && dist(target) < 7) {
          flare = true;
          nextFlare = time + bot.flareEvery;
        }
      }
      // Kräuterbalsam, as the quick-use key does it
      if (sim.p.hp < sim.p.max * bot.balmAt) lowSince ??= time;
      else lowSince = undefined;
      if (lowSince !== undefined && time - lowSince >= bot.balmDelay && run.balsam > 0 && !sim.p.dead) {
        run.balsam--;
        used++;
        sim.drink();
        healed += sim.heal(heal, 'item.balsam');
        lowSince = undefined;
      }
    }
    const fwd = forwardOf(player.yaw);
    const right = { x: -fwd.z, z: fwd.x };
    const len = wish ? Math.hypot(wish.x, wish.z) || 1 : 1;
    const along = wish ? (wish.x * fwd.x + wish.z * fwd.z) / len : 0;
    const across = wish ? (wish.x * right.x + wish.z * right.z) / len : 0;
    keys.sprint = sprint;
    keys.forward = along > 0.38;
    keys.back = along < -0.38;
    keys.right = across > 0.38;
    keys.left = across < -0.38;
    const mx = (keys.forward ? fwd.x : keys.back ? -fwd.x : 0) + (keys.right ? right.x : keys.left ? -right.x : 0);
    const mz = (keys.forward ? fwd.z : keys.back ? -fwd.z : 0) + (keys.right ? right.z : keys.left ? -right.z : 0);
    const ml = Math.hypot(mx, mz) || 1;
    const inp: SimInput = {
      x, y, z, yaw: player.yaw, moveX: mx / ml, moveZ: mz / ml,
      attackPressed: press, attackDown: down, bannPressed: flare, dodgePressed: dodge, running: sprint, blocked: false,
      safe: null, era: enc.era, time: field.time, ...(spec.crouched ? { noDodge: true } : {}),
    };
    const open = pending?.state === 'recover';
    for (const event of sim.step(dt, inp)) {
      if (open && bot.punish && event.type === 'hit' && event.heavy && event.e === pending && punishAt < Infinity) {
        punished++;
        pending = undefined;
      }
      if (event.type === 'aggro' && event.on) contact ??= time;
      if (event.type === 'phase' && event.e.group === group) phase = event.phase;
      if (event.type === 'strike' && event.e.group === group) {
        const index = Math.min(2, phase - 1);
        phaseStrikes[index] = (phaseStrikes[index] ?? 0) + 1;
      }
      if (event.type === 'playerHit') {
        const index = Math.min(2, phase - 1);
        phaseDamage[index] = (phaseDamage[index] ?? 0) + event.damage;
        flinchUntil = time + bot.flinch;
        if (bot.flinch > 0.5) hold = -1;
        if (!sim.p.dodge) player.impulse(event.pushX, event.pushZ, 0.25);
      }
      if (event.type === 'step' || event.type === 'dodge') player.impulse(event.vx, event.vz, event.dur);
      if (event.type === 'bump') player.impulse(event.vx, event.vz, 0.12);
    }
    if (contact !== undefined) {
      const index = Math.min(2, phase - 1);
      phaseSeconds[index] = (phaseSeconds[index] ?? 0) + dt;
    }
    player.moveScale = sim.moveScale;
    player.update(dt);
    if (sim.p.dead || (contact !== undefined && cleared())) break;
  }
  const out: MarkerAttempt = {
    won: !sim.p.dead && cleared(), dead: sim.p.dead, seconds: Math.round((time - (contact ?? time)) * 10) / 10,
    damage: Math.round(hpStart + healed - sim.p.hp), hpLeft: Math.round(sim.p.hp), kills: groups[group]!.killed, balsamUsed: used,
    survivors: sim.live().filter((e) => e.group === group).map((e) => Math.round((e.hp / e.maxHp) * 100) / 100),
    startedAt, openings, punished, phaseDamage, phaseSeconds, phaseStrikes,
  };
  return out;
}

/** A knockout as the game handles it: the bodies go, the player wakes whole and walks back in. */
export function markerAttempts(spec: MarkerSpec, bot: MarkerBot | MarkerBot[], seed: number, tries: number): MarkerAttempt[] {
  const run = markerRun(spec);
  const out: MarkerAttempt[] = [];
  for (let i = 0; i < tries; i++) {
    const attempt = markerAttempt(spec, Array.isArray(bot) ? bot[Math.min(i, bot.length - 1)]! : bot, seed + i * 101, run);
    out.push(attempt);
    if (!attempt.dead) break;
    run.sim.knockOut();
    run.sim.restore();
  }
  return out;
}

export interface MarkerRow {
  fight: string;
  level: number;
  bot: string;
  wins: number;
  knockouts: number;
  /** Median seconds of the winning runs (null = none won). */
  seconds: number | null;
  /** Median seconds to the knockout in the runs that ended in one (null = none). */
  knockoutAfter: number | null;
  /** Median Lebenskraft lost over all runs (healing counted back in). */
  damage: number;
  /** Runs won on the first or the second attempt. */
  winsByRetry: number;
}

const median = (values: number[]): number => {
  const s = [...values].sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)]! : NaN;
};

/** Ten seeded runs of one fight for one bot. */
export function markerRow(spec: MarkerSpec, bot: MarkerBot, seeds = 10): MarkerRow {
  const first: MarkerAttempt[] = [];
  let winsByRetry = 0;
  for (let seed = 1; seed <= seeds; seed++) {
    const tries = markerAttempts(spec, bot, seed, bot.name === 'idle' ? 1 : 2);
    first.push(tries[0]!);
    if (tries.at(-1)!.won) winsByRetry++;
  }
  const won = first.filter((a) => a.won);
  return {
    fight: spec.name, level: spec.level, bot: bot.name, wins: won.length, knockouts: first.filter((a) => a.dead).length,
    seconds: won.length ? median(won.map((a) => a.seconds)) : null,
    knockoutAfter: first.some((a) => a.dead) ? median(first.filter((a) => a.dead).map((a) => a.seconds)) : null, damage: median(first.map((a) => a.damage)), winsByRetry,
  };
}

export function markerTable(rows: MarkerRow[]): string {
  const head = '| Fight | Lvl | Bot | Wins /10 | Knockouts /10 | Median win (s) | Median knockout (s) | Median damage | Won by 2nd try /10 |\n| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |';
  return [head, ...rows.map((r) => `| ${r.fight} | ${r.level} | ${r.bot} | ${r.wins} | ${r.knockouts} | ${r.seconds ?? '–'} | ${r.knockoutAfter ?? '–'} | ${r.damage} | ${r.winsByRetry} |`)].join('\n');
}
