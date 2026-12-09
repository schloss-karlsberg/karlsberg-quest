import { describe, expect, it } from 'vitest';
import k1 from '../content/quests/01-kapitel-1.quests.json';
import k2 from '../content/quests/02-kapitel-2.quests.json';
import k3 from '../content/quests/03-kapitel-3.quests.json';
import k4 from '../content/quests/04-kapitel-4.quests.json';
import k2Story from '../content/story/02-kapitel-2.story.json';
import loadouts from '../e2e/helpers/campaign-hud-loadouts.json';
import type { StoryFile } from '../src/systems/story/types';
import type { SimInput } from '../src/systems/combat/sim';
import { contentEncounters } from './combat-encounters';
import { MARKER_BOTS, markerRow, markerRun } from './combat-marker-bots';

const sideIds = new Set([k1, k2, k3, k4].flatMap((file) => file.quests.filter((q) => q.kind === 'side').map((q) => q.id)));
const sideFights = contentEncounters().filter(({ enc }) => enc.extra?.quest && sideIds.has(enc.extra.quest));
const giver = (k2Story as StoryFile).beats.flatMap(({ enter }) => enter ?? [])
  .find((a) => a.do === 'npc' && a.op === 'spawn' && a.npc === 'diener');
if (!giver || giver.do !== 'npc' || giver.op !== 'spawn') throw new Error('Diener placement missing');
const kit = loadouts['k2/k2_4'];
const specs = sideFights.map(({ id, enc, build }) => id === 'q.k2.kisten.hunde'
  ? { name: id, enc: { ...enc, field: { ...enc.field!, from: { x: giver.x!, z: giver.z! } } }, level: kit.level, weapon: build.weapon, balsam: kit.consumables['item.balsam'] }
  : { name: id, enc, level: build.level, weapon: build.weapon, balsam: 1 });

describe('campaign side encounters', () => {
  it('audits each authored encounter over fifteen seeds per play style', () => {
    const rows = specs.flatMap((spec) => MARKER_BOTS.map((bot) => markerRow(spec, bot, 15)));
    if (process.env.KQ_SIDE_QUEST_TABLE) {
      console.table(rows.map(({ fight, level, bot, wins, seconds, damage, knockoutAfter }) =>
        ({ fight, level, bot, wins, seconds, damage, knockoutAfter })));
    }
    const careful = rows.find((row) => row.fight === 'q.k2.kisten.hunde' && row.bot === 'good')!;
    expect(careful.wins).toBeGreaterThanOrEqual(13);
    expect(careful.damage).toBeLessThanOrEqual(66);
  }, 30_000);

  it('stages the reinforcements outside eight metres when the player is already at their home', () => {
    const spec = specs.find(({ name }) => name === 'q.k2.kisten.hunde')!;
    const { sim, groups } = markerRun(spec);
    const group = groups['k2.kisten']!;
    group.killed = 2;
    const input: SimInput = {
      x: group.x, y: 0, z: group.z, yaw: 0, moveX: 0, moveZ: 0, attackDown: false, attackPressed: false,
      bannPressed: false, dodgePressed: false, running: false, blocked: false, safe: null,
      era: '1793-02', time: 'night',
    };
    for (let frame = 0; frame < 244; frame++) sim.step(1 / 60, input);
    expect(sim.live()).toHaveLength(2);
    for (const e of sim.live()) {
      expect(Math.hypot(e.x - group.x, e.z - group.z)).toBeGreaterThanOrEqual(8);
      expect(e.z).toBeLessThan(group.z);
    }
  });

  it('starts the Kisten encounter with two ordinary hounds away from the Diener', () => {
    const spec = specs.find(({ name }) => name === 'q.k2.kisten.hunde')!;
    const { sim } = markerRun(spec);
    const { x, z } = spec.enc.field!.from!;
    sim.sync('1793-02', 'night', x, z);
    const enemies = sim.live();
    expect(enemies.map((e) => e.def.id)).toEqual(['streuner', 'streuner']);
    expect(enemies.every((e) => !e.elite && Math.hypot(e.x - x, e.z - z) >= 8)).toBe(true);
    const input: SimInput = {
      x, y: 0, z, yaw: 0, moveX: 0, moveZ: 0, attackDown: false, attackPressed: false,
      bannPressed: false, dodgePressed: false, running: false, blocked: false, safe: null,
      era: '1793-02', time: 'night',
    };
    expect(sim.killNow('k2.kisten')).toBe(2);
    for (let frame = 0; frame < 60; frame++) sim.step(1 / 60, input);
    expect(sim.live()).toHaveLength(0);
    for (let frame = 0; frame < 240; frame++) sim.step(1 / 60, input);
    expect(sim.live().map((e) => e.def.id)).toEqual(['streuner', 'streuner']);
    expect(sim.live().some((e) => e.elite)).toBe(false);
  });
});
