import { expect, it } from 'vitest';
import { EventBus } from '../src/core/events';
import type { Input } from '../src/player/input';
import { Player } from '../src/player/player';
import { deriveStats } from '../src/rpg/stats';
import type { EnemyGroupState } from '../src/rpg/types';
import { HEAVY, forwardOf, headingOf, upsertGroup } from '../src/systems/combat/rules';
import { CombatSim } from '../src/systems/combat/sim';
import { contentEncounters } from './combat-encounters';
import { MARKER_BOTS, markerRow, markerRun, markerTable } from './combat-marker-bots';

const { enc } = contentEncounters().find(({ id }) => id === 'q.k1.registratur.briefe')!;
const spec = { name: 'Küchenhof', enc, level: 4, weapon: 'item.stab.esche', balsam: 0 };

it('reports marker-route fight measurements', () => {
  const rows = MARKER_BOTS.map((bot) => markerRow(spec, bot));
  if (process.env.BALANCE_REPORT) console.log(markerTable(rows));
  expect(rows[0]!.wins).toBe(10);
});

function standingInput(x: number, z: number, yaw = 0) {
  return {
    x, y: 0, z, yaw, moveX: 0, moveZ: 0, attackPressed: false, attackDown: false,
    bannPressed: false, dodgePressed: false, running: false, blocked: false,
    safe: null, era: '1789' as const, time: 'day' as const,
  };
}

/** Clear the six counted Mahnbriefe at once; returns the run, the opening events and the Foliant. */
function clearCountedLetters() {
  const run = markerRun(spec);
  const { sim, groups } = run;
  const { x, z } = enc.field!;
  const input = standingInput(x, z);
  sim.step(1 / 60, input);
  for (const enemy of sim.live()) sim.killNow(enemy.id);
  const opening = sim.step(1 / 60, input);
  const foliant = sim.live().find((enemy) => enemy.kind === 'foliant');
  for (const enemy of sim.live().filter((enemy) => !enemy.escort)) sim.killNow(enemy.id);
  return { sim, host: groups[enc.group!]!, opening, foliant, input };
}

it('introduces the escort and keeps the first Foliant until its lesson has landed', () => {
  const { sim, host, opening, foliant, input } = clearCountedLetters();
  expect(foliant).toBeDefined();
  expect(host.killed).toBe(6);
  expect(opening).toContainEqual(expect.objectContaining({ type: 'foliantLesson' }));
  // the counted papers are gone, the teaching Foliant is not (round 24b: it left unseen at 11 m)
  const hits: number[] = [];
  for (let t = 0; t < 12; t += 1 / 60) {
    for (const event of sim.step(1 / 60, input)) {
      if (event.type === 'drift') throw new Error('the teaching Foliant drifted off before its lesson');
      if (event.type === 'playerHit') hits.push(event.damage);
    }
  }
  expect(sim.live().map((enemy) => enemy.id)).toEqual([foliant!.id]);
  // it closes in and strikes, but pulls its blows (14 → 7)
  expect(Math.hypot(foliant!.x - input.x, foliant!.z - input.z)).toBeLessThan(4);
  expect(hits.length).toBeGreaterThan(0);
  const strongest = Math.max(...foliant!.def.attacks.map((a) => a.damage)) * foliant!.dmgMul;
  expect(Math.max(...hits)).toBeLessThanOrEqual(Math.ceil(strongest / 2));
});

it('lets the first Foliant leave with its group once a Wuchthieb has landed on it', () => {
  const { sim, foliant } = clearCountedLetters();
  const f = foliant!;
  // stand in front of it, hold the attack for a full Wuchthieb, release
  let drifted = false;
  let broke = false;
  let held = 0;
  for (let t = 0; t < 8 && !drifted; t += 1 / 60) {
    const dir = forwardOf(f.heading);
    const px = f.x + dir.x * 1.6;
    const pz = f.z + dir.z * 1.6;
    const input = standingInput(px, pz, headingOf(f.x - px, f.z - pz));
    const holding = !broke && held < HEAVY.full + 0.1;
    input.attackPressed = held === 0 && !broke;
    input.attackDown = holding;
    if (holding) held += 1 / 60;
    for (const event of sim.step(1 / 60, input)) {
      if (event.type === 'guardBreak' && event.e === f) broke = true;
      if (event.type === 'drift' && event.e === f) drifted = true;
    }
    if (!holding && !broke) held = 0;
  }
  expect(broke).toBe(true);
  expect(drifted).toBe(true);
  expect(sim.live()).toHaveLength(0);
});

function play(thinkFor: number) {
  const field = enc.field!;
  const groups: Record<string, EnemyGroupState> = {};
  upsertGroup(groups, { ...enc.extra, group: enc.group!, kind: enc.kind, count: enc.count, tier: enc.tier, era: '1789', x: field.x, z: field.z });
  const stats = deriveStats({ level: 4, talents: {}, equipped: { weapon: 'item.stab.esche', charms: [] } }, {});
  const sim = new CombatSim({ heightAt: () => 0 }, groups, { stats, gentle: false, reducedMotion: true, sweep: false, konter: false, waerme: false, dritter: false });
  let forward = true;
  let strafe = false;
  const input = {
    isDown: (key: string) => (key === 'forward' && forward) || (key === 'right' && strafe),
    wasPressed: () => false,
  } as unknown as Input;
  const player = new Player({
    heightAt: () => 0, collide: (x, z) => ({ x, z, hit: false }), waterDepth: () => -Infinity,
    bounds: () => ({ x0: -2000, x1: 2000, z0: -2000, z1: 2000 }),
    coverAt: () => 0, surfaceAt: () => 'meadow', canFly: () => false,
  }, input, new EventBus());
  player.teleport(field.from!.x, field.from!.z, headingOf(field.x - field.from!.x, field.z - field.from!.z));

  const dt = 1 / 60;
  let time = 0;
  let contact: number | undefined;
  let firstHit: number | undefined;
  let firstWindup: number | undefined;
  let firstWave = 0;
  let nextSwing = 0;
  let nextFlare = 0;
  const rolled = new Set<string>();
  for (; time < 100; time += dt) {
    const { x, y, z } = player.position;
    const living = sim.live();
    const distance = (e: { x: number; z: number }) => Math.hypot(e.x - x, e.z - z);
    const target = living.sort((a, b) => distance(a) - distance(b))[0];
    const responding = contact !== undefined && time - contact >= thinkFor;
    const danger = responding && living.find((e) => e.state === 'windup' && e.attack?.damage &&
      e.windup - e.t < 0.18 && distance(e) < e.attack.range + 1.5 && !rolled.has(e.id));
    if (responding && target) player.yaw = headingOf(target.x - x, target.z - z);
    forward = contact === undefined || (responding && !!target && distance(target) > 2.4 && !danger);
    strafe = !!danger;
    if (danger) rolled.add(danger.id);
    for (const e of living) if (e.state !== 'windup') rolled.delete(e.id);
    const attack = responding && !!target && distance(target) < 3.2 && time >= nextSwing && !danger;
    const flare = responding && !!target && distance(target) < 5 && time >= nextFlare && sim.p.bann >= 1 && !danger;
    if (attack) nextSwing = time + 0.38;
    if (flare) nextFlare = time + 3;
    const dir = forwardOf(player.yaw);
    const events = sim.step(dt, {
      x, y, z, yaw: player.yaw, moveX: strafe ? -dir.z : forward ? dir.x : 0, moveZ: strafe ? dir.x : forward ? dir.z : 0,
      attackPressed: attack, attackDown: false, bannPressed: flare, dodgePressed: !!danger, running: false, blocked: false,
      safe: null, era: '1789', time: field.time,
    });
    for (const event of events) {
      if (event.type === 'aggro' && event.on && contact === undefined) {
        contact = time;
        firstWave = sim.live().length;
      }
      if (event.type === 'telegraph') firstWindup ??= time;
      if (event.type === 'playerHit') {
        firstHit ??= time;
        if (!sim.p.dodge) player.impulse(event.pushX, event.pushZ, 0.25);
      }
      if (event.type === 'step' || event.type === 'dodge') player.impulse(event.vx, event.vz, event.dur);
    }
    player.moveScale = sim.moveScale;
    player.update(dt);
    if (sim.p.dead || (groups[enc.group!]!.killed >= enc.count && !sim.live().length)) break;
  }
  return {
    ended: time - (contact ?? 0), firstHit: (firstHit ?? time) - (contact ?? 0),
    firstWindup: (firstWindup ?? time) - (contact ?? 0), firstWave,
    kills: groups[enc.group!]!.killed, hp: sim.p.hp,
  };
}

// Main before round 21 measured 12.9 s for the fighting bot, 20.2 s for the hesitant one and an idle
// knockout at 24.8 s with this same controller. The pacing roughly doubles the active fight.
it('gives a still player forty seconds from contact and keeps an active Küchenhof fight under thirty seconds', () => {
  const fighting = play(0);
  const hesitant = play(8);
  const idle = play(Infinity);
  const results = JSON.stringify({ fighting, hesitant, idle });
  expect(idle.firstWave, results).toBeLessThanOrEqual(3);
  expect(idle.firstWindup, results).toBeGreaterThanOrEqual(2);
  expect(idle.ended, results).toBeGreaterThanOrEqual(40);
  expect(hesitant.kills, results).toBe(6);
  expect(hesitant.hp, results).toBeGreaterThan(0);
  expect(fighting.kills, results).toBe(6);
  expect(fighting.ended, results).toBeGreaterThanOrEqual(10);
  expect(fighting.ended, results).toBeLessThanOrEqual(30);
});

it('lets an untaught Bleiche Foliant fold away with its pages and keeps the lesson for the next one', () => {
  const bleiche = contentEncounters().find(({ id }) => id === 'q.k1.kleider.zettel')!.enc;
  const run = markerRun({ ...spec, name: 'Bleiche', enc: bleiche });
  const flags: Record<string, boolean> = {};
  run.sim.loadGroups(run.groups, flags);
  const { x, z } = bleiche.field!;
  const input = standingInput(x, z);
  const lessons: string[] = [];
  let foliant: string | undefined;
  let drifted = false;
  for (let t = 0; t < 3; t += 1 / 60) {
    for (const event of run.sim.step(1 / 60, input)) if (event.type === 'foliantLesson') lessons.push(event.e.id);
    foliant ??= run.sim.live().find((enemy) => enemy.kind === 'foliant')?.id;
  }
  expect(foliant).toBeDefined();
  expect(lessons).toEqual([foliant]);
  for (const enemy of run.sim.live().filter((enemy) => !enemy.escort)) run.sim.killNow(enemy.id);
  for (let t = 0; t < 2; t += 1 / 60) {
    for (const event of run.sim.step(1 / 60, input)) if (event.type === 'drift' && event.e.id === foliant) drifted = true;
  }
  expect(drifted).toBe(true);
  expect(run.sim.live()).toHaveLength(0);
  expect(flags['combat.foliantLesson']).toBeUndefined();
});

it('spawns the three opening papers at least six metres beyond the Küchenhof entry', () => {
  const { sim } = markerRun(spec);
  // A visitor entering the courtyard from the Nordflügel passage.
  const entrance = { x: 1217, z: -1176 };
  sim.step(1 / 60, standingInput(entrance.x, entrance.z));
  const opening = sim.live();
  expect(opening).toHaveLength(3);
  for (const paper of opening) {
    expect(Math.hypot(paper.x - entrance.x, paper.z - entrance.z)).toBeGreaterThanOrEqual(6);
    expect(paper.z).toBeLessThan(entrance.z);
  }
});
