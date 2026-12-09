/**
 * Playtest round 22 (R22-1): the chapter 4 Steinfresser fights were harder than the boss that
 * follows them. The fights are measured as the marker-following player meets them (real content
 * spawns, real `Player`, real `CombatSim`; bots and levels in `combat-marker-bots.ts`) against the
 * Steinbrecher as the yardstick. The table goes to the log; docs/BALANCE.md keeps both versions.
 */
import { describe, expect, it } from 'vitest';
import quests from '../content/quests/04-kapitel-4.quests.json';
import { deriveStats } from '../src/rpg/stats';
import type { EnemyGroupState, QuestFile } from '../src/rpg/types';
import { CAMPAIGN_BOSS_BALMS, CRUST_BROKEN, HEAVY, crustState, upsertGroup } from '../src/systems/combat/rules';
import { CombatSim, STONE_RECOVER, type SimInput } from '../src/systems/combat/sim';
import { CRUST_LOOK, crustSeamGlow } from '../src/systems/combat/visuals';
import { cacheGuardSpawn, generatePois } from '../src/systems/travel/pois';
import { contentEncounters } from './combat-encounters';
import { DODGE_PUNISH, GOOD, HESITANT, IDLE, PLAYTEST, markerAttempt, markerAttempts, markerLevel, markerRow, markerRun, markerTable, markerXp, type MarkerRow, type MarkerSpec } from './combat-marker-bots';

const encounters = new Map(contentEncounters().map((e) => [e.id, e.enc]));
const pair = cacheGuardSpawn(generatePois().find((p) => p.id === 'poi.k4-hinauf.2')!);
const weapon = 'item.stab.bann';

// One Kräuterbalsam at the Taleingang and one at the Baumagazin are handed out on the way
// (`taleingang-balsam`, `baumagazin-balsam` in the chapter file); the cache is off the route.
const WACHHAEUSER: MarkerSpec = { name: 'k4_2 Wachhäuser', enc: encounters.get('q.k4.karren.fresser')!, level: markerLevel('q.k4.karren', 'fresser'), weapon, balsam: 1 };
const BAUMAGAZIN: MarkerSpec = { name: 'k4_4 Baumagazin', enc: encounters.get('q.k4.baumagazin.fresser')!, level: markerLevel('q.k4.baumagazin', 'fresser'), weapon, balsam: 1 };
const CACHE: MarkerSpec = {
  name: 'k4_5 cache pair', level: markerLevel('q.k4.steinplatz', 'hof'), weapon, balsam: 0,
  enc: { group: pair.group, kind: pair.kind, count: pair.count!, tier: pair.tier!, era: pair.era, extra: { radius: pair.radius, leash: pair.leash }, field: { x: pair.x, z: pair.z, time: 'night', from: { x: 700, z: -930 } } },
};
const BOSS: MarkerSpec = { name: 'k4_6 Steinbrecher', enc: encounters.get('q.k4.steinplatz.brecher')!, level: markerLevel('q.k4.steinplatz', 'brecher'), weapon, balsam: CAMPAIGN_BOSS_BALMS['q.k4.steinplatz.brecher']! };
const REGULAR = [WACHHAEUSER, BAUMAGAZIN, CACHE];

describe('chapter 4 Steinfresser on the marker route', () => {
  it('takes the level from the XP the route has paid by then', () => {
    expect({ k4_2: markerXp('q.k4.karren', 'fresser'), k4_4: markerXp('q.k4.baumagazin', 'fresser'), k4_5: markerXp('q.k4.steinplatz', 'hof') }).toEqual({ k4_2: 5506, k4_4: 5906, k4_5: 6388 });
    expect([WACHHAEUSER, BAUMAGAZIN, CACHE, BOSS].map((spec) => spec.level)).toEqual([9, 9, 10, 10]);
    // the fists the content really fields: tier 1 at the Wachhäuser, tier 2 at the Baumagazin and the cache
    expect([WACHHAEUSER, BAUMAGAZIN, CACHE].map((spec) => [spec.enc.count, spec.enc.tier])).toEqual([[3, 1], [3, 2], [2, 2]]);
  });

  it('measures the hesitant visitor’s damage taken by Steinbrecher phase', () => {
    const attempts = Array.from({ length: 10 }, (_, seed) => markerAttempt(BOSS, HESITANT, seed + 1));
    console.table(attempts.map(({ won, phaseDamage: [first, second, third] }, seed) => ({
      seed: seed + 1, first: Math.round(first), second: Math.round(second), third: Math.round(third), won,
    })));
    for (const attempt of attempts) expect(attempt.phaseDamage.reduce((sum, damage) => sum + damage, 0)).toBeCloseTo(attempt.damage, 0);
  });

  it('keeps every regular fight clearly easier than the Steinbrecher', { timeout: 120_000 }, () => {
    const rows: MarkerRow[] = [];
    for (const spec of [...REGULAR, BOSS]) for (const bot of [GOOD, HESITANT, IDLE, PLAYTEST]) rows.push(markerRow(spec, bot));
    console.log(markerTable(rows));
    const row = (spec: MarkerSpec, bot: string) => rows.find((r) => r.fight === spec.name && r.bot === bot)!;
    for (const spec of REGULAR) {
      // a player who fights well always wins, first try
      expect(row(spec, 'good'), spec.name).toMatchObject({ wins: 10, knockouts: 0 });
      // a hesitant one wins most of the time, and with a second try every time
      expect(row(spec, 'hesitant').wins, spec.name).toBeGreaterThanOrEqual(8);
      expect(row(spec, 'hesitant').winsByRetry, spec.name).toBe(10);
      // the round-22 tester's bot, knocked out at the Baumagazin and the cache in that sitting
      expect(row(spec, 'playtest').knockouts, spec.name).toBe(0);
      for (const bot of ['good', 'hesitant', 'playtest']) {
        const regular = row(spec, bot);
        const boss = row(BOSS, bot);
        expect(regular.damage, `${spec.name} ${bot} damage`).toBeLessThanOrEqual(boss.damage * 0.75);
        expect(regular.seconds!, `${spec.name} ${bot} seconds`).toBeLessThanOrEqual(boss.seconds! * 0.7);
      }
      // standing still is still punished, but no longer in 25 s (the Steinbrecher takes 80 s)
      expect(row(spec, 'idle').knockoutAfter!, spec.name).toBeGreaterThanOrEqual(28);
      expect(row(spec, 'idle').wins, spec.name).toBe(0);
    }
  });

  it('reaches most recovery windows after a backward roll and a human reaction', () => {
    const attempts = REGULAR.flatMap((spec) =>
      Array.from({ length: 10 }, (_, seed) => markerAttempt(spec, DODGE_PUNISH, seed + 1)));
    const openings = attempts.reduce((sum, attempt) => sum + attempt.openings, 0);
    const punished = attempts.reduce((sum, attempt) => sum + attempt.punished, 0);
    console.log(`Dodge and punish: ${punished}/${openings}`);
    expect(openings).toBeGreaterThan(30);
    expect(punished / openings).toBeGreaterThan(0.75);
  });

  it('leaves the Wachhäuser pack and player whole for 60 idle seconds', () => {
    const { sim, groups } = markerRun(WACHHAEUSER);
    const { x, z, time } = WACHHAEUSER.enc.field!;
    const input: SimInput = {
      x, y: 0, z: z + 4, yaw: 0, moveX: 0, moveZ: 0, attackDown: false, attackPressed: false,
      bannPressed: false, dodgePressed: false, running: false, blocked: false, safe: null,
      era: WACHHAEUSER.enc.era, time,
      // Allow the authored pack to notice and approach, but isolate falling stones from its own blows.
      briefing: true,
    };
    const hp = sim.p.hp;
    let stoneHits = 0;
    for (let frame = 0; frame < 60 * 60; frame++) {
      for (const event of sim.step(1 / 60, input)) {
        if (event.type === 'hazardHit' && event.kind === 'stone') {
          stoneHits += event.enemies + Number(event.player);
        }
      }
    }
    expect(sim.p.inCombat).toBe(true);
    expect(stoneHits).toBe(0);
    expect(sim.p.hp).toBe(hp);
    const pack = sim.live().filter((enemy) => enemy.group === WACHHAEUSER.enc.group);
    expect(pack.length).toBeGreaterThan(0);
    expect(groups[WACHHAEUSER.enc.group!]!.killed).toBe(0);
    expect(pack.every((enemy) => enemy.hp === enemy.maxHp)).toBe(true);
  });

  it.each([0, 0.9, 1.1])('requires a full second of visible stone warning (%s s visible)', (shown) => {
    let visible = false;
    const { sim } = markerRun(WACHHAEUSER, () => visible);
    const { x, z, time } = WACHHAEUSER.enc.field!;
    const input: SimInput = {
      x, y: 0, z: z + 4, yaw: 0, moveX: 0, moveZ: 0, attackDown: false, attackPressed: false,
      bannPressed: false, dodgePressed: false, running: false, blocked: false, safe: null,
      era: WACHHAEUSER.enc.era, time, briefing: true,
    };
    const dt = 1 / 60;
    sim.step(dt, input);
    const target = sim.live().find((enemy) => enemy.group === WACHHAEUSER.enc.group)!;
    for (let frame = 0; frame < 60 && !target.engaged; frame++) {
      sim.step(dt, { ...input, x: target.x, z: target.z + 1.7, attackPressed: true });
    }
    expect(target.engaged).toBe(true);
    for (let frame = 0; frame < 60 * 15 && !sim.hazards.length; frame++) sim.step(dt, input);
    const stone = sim.hazards[0]!;
    expect(stone.kind).toBe('stone');
    const before = sim.p.hp;
    let landed = false;
    while (sim.hazards.includes(stone)) {
      visible = stone.dur - stone.t <= shown;
      landed ||= sim.step(dt, { ...input, x: stone.x, z: stone.z })
        .some((event) => event.type === 'hazardHit' && event.player);
    }
    expect(landed).toBe(shown >= 1);
    expect(sim.p.hp < before).toBe(shown >= 1);
  });

  it('keeps the stones falling for a struck pack after the struck member is gone', () => {
    // The player strikes one Steinfresser, fells it and fights the other two, which have not
    // been hit yet: the pack was struck, so the stones keep coming.
    const { sim } = markerRun(WACHHAEUSER);
    const { x, z, time } = WACHHAEUSER.enc.field!;
    const input: SimInput = {
      x, y: 0, z: z + 4, yaw: 0, moveX: 0, moveZ: 0, attackDown: false, attackPressed: false,
      bannPressed: false, dodgePressed: false, running: false, blocked: false, safe: null,
      era: WACHHAEUSER.enc.era, time, briefing: true,
    };
    const dt = 1 / 60;
    sim.step(dt, input);
    const pack = () => sim.live().filter((enemy) => enemy.group === WACHHAEUSER.enc.group);
    const struck = pack()[0]!;
    for (let frame = 0; frame < 60 && !struck.engaged; frame++) {
      sim.step(dt, { ...input, x: struck.x, z: struck.z + 1.7, attackPressed: true });
    }
    expect(struck.engaged).toBe(true);
    struck.state = 'dissolve';
    for (let frame = 0; frame < 60; frame++) sim.step(dt, input);
    expect(pack().length).toBeGreaterThan(0);
    expect(pack().every((enemy) => enemy.aggro && !enemy.engaged)).toBe(true);
    let stones = 0;
    for (let frame = 0; frame < 60 * 15; frame++) {
      stones += sim.step(dt, input).filter((event) => event.type === 'hazard' && event.kind === 'stone').length;
    }
    expect(stones).toBeGreaterThan(0);
  });

  it('lets a pack keep its wounds and its losses through a knockout', () => {
    // a player who fights for 15 s, lets go of the keys, is knocked out and comes back
    const tries = markerAttempts(BAUMAGAZIN, [{ ...GOOD, until: 15 }, GOOD], 1, 2);
    expect(tries).toHaveLength(2);
    const [first, retry] = tries as [typeof tries[0], typeof tries[0]];
    expect(first).toMatchObject({ dead: true, won: false });
    expect(first.kills).toBeGreaterThanOrEqual(1);
    expect(first.survivors.some((left) => left < 1)).toBe(true);
    // the retry meets the survivors as they were left, not the group from zero
    expect(retry.startedAt.slice(0, first.survivors.length)).toEqual(first.survivors);
    expect(retry).toMatchObject({ won: true, kills: 3 });
    expect(retry.seconds).toBeLessThan(first.seconds);
  });

  it('keeps a wounded quest pack member after leaving its leash and materialisation range', () => {
    const run = markerRun(BAUMAGAZIN);
    const { x, z, time } = BAUMAGAZIN.enc.field!;
    const era = BAUMAGAZIN.enc.era;
    run.sim.sync(era, time, x, z);
    const wounded = run.sim.live().find((enemy) => enemy.group === BAUMAGAZIN.enc.group)!;
    wounded.hp = Math.floor(wounded.maxHp / 2);
    const before = wounded.hp;
    run.sim.sync(era, time, x + 250, z);
    expect(run.sim.live()).toHaveLength(0);
    run.sim.sync(era, time, x, z);
    expect(run.sim.live().find((enemy) => enemy.group === wounded.group && enemy.elite === wounded.elite)?.hp).toBe(before);
  });

  it('keeps the wounds for the session only: a load starts the survivors whole', () => {
    const run = markerRun(BAUMAGAZIN);
    const first = markerAttempt(BAUMAGAZIN, { ...GOOD, until: 15 }, 1, run);
    expect(first.dead).toBe(true);
    expect(first.survivors.some((left) => left < 1)).toBe(true);
    run.sim.knockOut();
    run.sim.restore();
    // Continue: the save holds the kills, not the wounds
    run.sim.loadGroups(run.groups, {});
    const loaded = markerAttempt(BAUMAGAZIN, IDLE, 2, run);
    expect(loaded.startedAt.length).toBeGreaterThan(0);
    expect(loaded.startedAt.every((left) => left === 1)).toBe(true);
    expect(loaded.kills).toBe(first.kills);
  });

  it('makes Steinfresser take turns and leaves an opening long enough for a Wuchthieb', () => {
    const run = markerRun(BAUMAGAZIN);
    const field = BAUMAGAZIN.enc.field!;
    const strikes: number[] = [];
    const cracked: number[] = [];
    let time = 0;
    const inp: SimInput = { x: field.x + 4, y: 0, z: field.z, yaw: 0, moveX: 0, moveZ: 0, attackDown: false, attackPressed: false, bannPressed: false, dodgePressed: false, running: false, blocked: false, safe: null, era: BAUMAGAZIN.enc.era, time: field.time };
    run.sim.p.god = true;
    for (; time < 40; time += 1 / 60) {
      for (const event of run.sim.step(1 / 60, inp)) if (event.type === 'strike' && event.e.kind === 'steinfresser' && event.attack.damage > 0) strikes.push(time);
      const open = run.sim.live().filter((e) => crustState(e) === 'cracked').length;
      if (open) cracked.push(time);
    }
    expect(strikes.length).toBeGreaterThanOrEqual(6);
    const gaps = strikes.slice(1).map((at, i) => at - strikes[i]!);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(1.5);
    // after each blow the crust stands cracked for the recovery
    expect(cracked.length / 60).toBeGreaterThanOrEqual(strikes.length * STONE_RECOVER * 0.8);
    expect(STONE_RECOVER).toBeGreaterThanOrEqual(HEAVY.min + HEAVY.impact + 0.5);
  });

  it('shows the crust closed, cracked while it cannot strike and broken after a Wuchthieb', () => {
    const groups: Record<string, EnemyGroupState> = {};
    const enc = BAUMAGAZIN.enc;
    upsertGroup(groups, { ...enc.extra, group: enc.group!, kind: enc.kind, count: enc.count, tier: enc.tier, era: enc.era as never, x: 0, z: -3 });
    const stats = deriveStats({ level: 9, talents: {}, equipped: { weapon, charms: [] } }, {});
    const sim = new CombatSim({ heightAt: () => 0 }, groups, { stats, gentle: false, reducedMotion: true, sweep: false, konter: false, waerme: false, dritter: false });
    const base: SimInput = { x: 0, y: 0, z: 0, yaw: 0, moveX: 0, moveZ: 0, attackDown: false, attackPressed: false, bannPressed: false, dodgePressed: false, running: false, blocked: false, safe: null, era: enc.era, time: 'night' };
    sim.p.god = true;
    sim.step(1 / 60, base);
    const target = () => [...sim.live()].sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0]!;
    expect(crustState(target())).toBe('closed');
    // wait for a blow: the wind-up is not the cracked look, the recovery after it is
    const looks = new Set<string>();
    for (let i = 0; i < 60 * 20 && !looks.has('recover:cracked'); i++) {
      const near = target();
      sim.step(1 / 60, { ...base, yaw: Math.atan2(-near.x, -near.z) });
      for (const e of sim.live()) looks.add(`${e.state}:${crustState(e)}`);
    }
    expect([...looks]).toContain('windup:closed');
    expect([...looks]).toContain('recover:cracked');
    // a held attack breaks it; light hits then land in full until it closes again
    const events: string[] = [];
    const step = (inp: Partial<SimInput>) => {
      const near = target();
      for (const event of sim.step(1 / 60, { ...base, yaw: Math.atan2(-near.x, -near.z), ...inp })) events.push(event.type);
    };
    step({ attackPressed: true, attackDown: true });
    for (let i = 0; i < 40; i++) step({ attackDown: true });
    for (let i = 0; i < 30; i++) step({});
    expect(events).toContain('crustBreak');
    const broken = sim.live().find((e) => e.armorBroken > 0)!;
    expect(crustState(broken)).toBe('broken');
    expect(broken.armorBroken).toBeGreaterThan(CRUST_BROKEN - 1);
    // the three looks differ by more than brightness: seams lit only while cracked, the heart bare only when broken
    for (const steady of [false, true]) {
      expect(crustSeamGlow('cracked', steady)).toBeGreaterThan(crustSeamGlow('closed', steady) * 4);
      expect(crustSeamGlow('broken', steady)).toBe(0);
    }
    expect(CRUST_LOOK.bare).toBeGreaterThan(CRUST_LOOK.hidden * 5);
    expect(crustState({ ...broken, boss: true })).toBe('none');
  });

  it('fields no Steinfresser above tier 2 beside the way to the boss', () => {
    expect(pair).toMatchObject({ kind: 'steinfresser', count: 2, tier: 2 });
    const side = (quests as unknown as QuestFile).quests.find((q) => q.id === 'q.k4.pacht')!;
    const spawns = side.objectives.flatMap((o) => o.spawn ?? []);
    expect(spawns.map((s) => [s.kind, s.tier])).toEqual([['steinfresser', 2], ['steinfresser', 2], ['steinfresser', 2]]);
  });
});
