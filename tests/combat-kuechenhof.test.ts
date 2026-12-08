import { expect, it } from 'vitest';
import { EventBus } from '../src/core/events';
import type { Input } from '../src/player/input';
import { Player } from '../src/player/player';
import { deriveStats } from '../src/rpg/stats';
import type { EnemyGroupState } from '../src/rpg/types';
import { forwardOf, headingOf, upsertGroup } from '../src/systems/combat/rules';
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

it('introduces the escort and clears it with the counted Mahnbriefe', () => {
  const { groups, sim } = markerRun(spec);
  const { x, z } = enc.field!;
  const input = {
    x, y: 0, z, yaw: 0, moveX: 0, moveZ: 0, attackPressed: false, attackDown: false,
    bannPressed: false, dodgePressed: false, running: false, blocked: false,
    safe: null, era: '1789' as const, time: 'day' as const,
  };
  const host = groups[enc.group!]!;
  sim.step(1 / 60, input);
  for (const enemy of sim.live()) sim.killNow(enemy.id);
  const opening = sim.step(1 / 60, input);
  expect(sim.live().some((enemy) => enemy.kind === 'foliant')).toBe(true);
  for (const enemy of sim.live().filter((enemy) => !enemy.escort)) sim.killNow(enemy.id);
  expect(host.killed).toBe(6);
  expect(sim.live()).toHaveLength(0);
  expect(opening).toContainEqual(expect.objectContaining({ type: 'foliantLesson' }));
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
