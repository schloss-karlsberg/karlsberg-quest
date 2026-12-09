/**
 * Fun pass 2026-11-16 (docs/ACTION-RPG.md §5.5): mixed packs with an elite, the caster, the
 * surround, the rhythm of the pack's blows, the short Raffschatten dash, the boss reveal and the
 * Gnadenstoß.
 */
import { InstancedBufferGeometry, Mesh, PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import k4 from '../content/quests/04-kapitel-4.quests.json';
import { ELITES, ENEMIES, enemyDef } from '../src/rpg/enemies';
import { deriveStats } from '../src/rpg/stats';
import type { EnemyGroupState, QuestFile } from '../src/rpg/types';
import { eliteIndex, escortsOf, packWorthy } from '../src/systems/combat/packs';
import { assertGpu } from '../src/render/assertGpu';
import { CombatVisuals } from '../src/systems/combat/visuals';
import { telegraphTime, upsertGroup } from '../src/systems/combat/rules';
import { BOSS_INTRO, CombatSim, type SimEvent, type SimInput, reforms } from '../src/systems/combat/sim';

const flat = { heightAt: () => 0 };

function sim(level = 6) {
  const groups: Record<string, EnemyGroupState> = {};
  const stats = deriveStats({ level, talents: {}, equipped: { weapon: 'item.stab.eisen', charms: [] } });
  const s = new CombatSim(flat, groups, { gentle: false, reducedMotion: false, stats, sweep: false, konter: false, waerme: false, dritter: false });
  return { s, groups };
}

function input(o: Partial<SimInput> = {}): SimInput {
  return { x: 0, y: 0, z: 0, yaw: 0, moveX: 0, moveZ: 0, attackDown: false, attackPressed: false, bannPressed: false, dodgePressed: false, running: false, blocked: false, safe: null, era: '1793-02', time: 'night', ...o };
}

function run(s: CombatSim, sec: number, o: Partial<SimInput> = {}): SimEvent[] {
  const out: SimEvent[] = [];
  for (let t = 0; t < sec; t += 1 / 60) out.push(...s.step(1 / 60, input(o)));
  return out;
}

describe('packs: elites and escorts', () => {
  it('a pack of three or more in the past has one elite and escorts; the present and bosses have none', () => {
    expect(packWorthy({ count: 4, era: '1789' })).toBe(true);
    expect(packWorthy({ count: 2, era: '1789' })).toBe(false);
    expect(packWorthy({ count: 4, era: 'today' })).toBe(false);
    expect(packWorthy({ count: 3, era: '1796', boss: true })).toBe(false);
    expect(eliteIndex({ count: 4, era: '1789' })).toBe(3);
    expect(eliteIndex({ count: 4, era: '1789', eliteDown: true })).toBe(-1);
    for (const k of ['nebelling', 'irrlicht', 'streuner', 'raffschatten', 'glutling', 'grusling', 'steinfresser']) {
      const esc = escortsOf({ kind: k, count: 5, era: '1789' });
      expect(esc.length, k).toBeGreaterThan(0);
      for (const x of esc) {
        expect(x.kind).not.toBe(k);
        expect(enemyDef(x.kind), x.kind).toBeTruthy();
      }
    }
  });

  it('every elite has a name, a readable extra move and a known kind', () => {
    for (const el of Object.values(ELITES)) {
      expect(enemyDef(el.kind), el.kind).toBeTruthy();
      expect(el.name_de.length).toBeGreaterThan(3);
      expect(el.extra.telegraph).toBeGreaterThanOrEqual(0.5);
      expect(el.hpMul).toBeGreaterThan(1.5);
    }
    // the caster is in the roster, ranged plus the veil it lays on its pack, labelled fiction
    const w = ENEMIES.find((e) => e.id === 'nebelweber')!;
    expect(w.attacks.every((a) => a.kind === 'ranged' || (a.kind === 'summon' && a.damage === 0))).toBe(true);
    expect(w.attacks.some((a) => a.id === 'schleier')).toBe(true);
    expect(w.note_de).toContain('(Fiktion)');
  });

  it('the Streuner pack company changes with the era (no three identical packs in a row)', () => {
    const kinds = (era: string) => escortsOf({ kind: 'streuner', count: 3, boss: false, era: era as never, tier: 2 }).map((e) => e.kind).join(',');
    const all = ['1789', '1793-02', '1793-07', '1796'].map(kinds);
    expect(new Set(all).size).toBe(4);
  });

  it('a Streuner pack comes with its Leithund and the company of its era; escorts never count for the group', () => {
    const { s, groups } = sim();
    upsertGroup(groups, { group: 'p', kind: 'streuner', era: '1793-02', x: 0, z: -30, count: 4, tier: 2 });
    run(s, 0.1);
    const live = s.live();
    const elites = live.filter((e) => e.elite);
    expect(elites).toHaveLength(1);
    expect(elites[0]!.title).toBe('Leithund');
    expect(elites[0]!.maxHp).toBeGreaterThan(live.find((e) => e.kind === 'streuner' && !e.elite)!.maxHp * 1.8);
    expect(elites[0]!.def.attacks.some((a) => a.id === 'hetzjagd')).toBe(true);
    const esc = live.filter((e) => e.escort);
    // 1793-02: frost mist at its heels, a letter, and a Rufer that calls more out of the fog
    expect(esc.map((e) => e.kind).sort()).toEqual(['mahnbrief', 'nebelling', 'rufer']);
    expect(esc[0]!.group).toBe('p+escort');
    // the escort undone: the group's count does not move
    s.killNow(esc[0]!.id);
    expect(groups['p']!.killed).toBe(0);
  });

  it('the group undone, its escorts drift off into the fog; a fallen elite stays fallen', () => {
    const { s, groups } = sim();
    upsertGroup(groups, { group: 'p', kind: 'nebelling', era: '1789', x: 0, z: -40, count: 3, tier: 1 });
    run(s, 0.1, { era: '1789' });
    expect(s.live().some((e) => e.escort)).toBe(true);
    for (const e of s.live().filter((x) => x.group === 'p')) s.killNow(e.id);
    expect(groups['p']!.eliteDown).toBe(true);
    const evs = run(s, 2, { era: '1789' });
    expect(evs.some((v) => v.type === 'drift')).toBe(true);
    expect(s.live().filter((e) => e.escort)).toHaveLength(0);
    // content re-declares the group (a reload): the elite does not come back
    upsertGroup(groups, { group: 'p', kind: 'nebelling', era: '1789', x: 0, z: -40, count: 3, tier: 1 });
    expect(groups['p']!.eliteDown).toBe(true);
  });

  it('the Gnadenstoß: a low elite falls to one Wuchthieb', () => {
    const { s, groups } = sim(8);
    upsertGroup(groups, { group: 'p', kind: 'raffschatten', era: '1793-07', x: 0, z: -40, count: 3, tier: 3 });
    run(s, 0.1, { era: '1793-07' });
    const el = s.live().find((e) => e.elite)!;
    el.x = 0;
    el.z = -1.6;
    el.hp = el.maxHp * 0.24;
    el.finishable = true;
    el.state = 'stagger';
    el.stagger = 5;
    const evs: SimEvent[] = [];
    evs.push(...s.step(1 / 60, input({ era: '1793-07', attackPressed: true, attackDown: true })));
    for (let t = 0; t < 0.6; t += 1 / 60) {
      el.x = 0;
      el.z = -1.6;
      evs.push(...s.step(1 / 60, input({ era: '1793-07', attackDown: true })));
    }
    for (let t = 0; t < 0.8; t += 1 / 60) evs.push(...s.step(1 / 60, input({ era: '1793-07' })));
    expect(evs.some((v) => v.type === 'finisher')).toBe(true);
    expect(el.state).toBe('dissolve');
  });
});

describe('the pack fights together', () => {
  it('releases five trench Gruslinge in pairs with a break after a pair falls', () => {
    const { s, groups } = sim();
    const group = 'q.k4.graeben.west';
    upsertGroup(groups, { group, kind: 'grusling', era: '1796', x: 1232, z: -1188, count: 5, tier: 4 });
    const advance = (dt: number) => run(s, dt, { x: 1232, z: -1188, era: '1796' });
    s.sync('1796', 'day', 1232, -1188);
    expect(s.live()).toHaveLength(2);
    expect(s.killNow(group)).toBe(2);
    advance(0.25);
    expect(s.live()).toHaveLength(0);
    advance(4);
    expect(s.live()).toHaveLength(2);
    expect(s.killNow(group)).toBe(2);
    advance(0.25);
    expect(s.live()).toHaveLength(0);
    advance(4);
    expect(s.live()).toHaveLength(1);
    expect(s.killNow(group)).toBe(1);
    expect(groups[group]?.killed).toBe(5);
  });

  it('keeps later trench packs dormant on older saves with all three groups already spawned', () => {
    const { s, groups } = sim();
    const q = (k4 as QuestFile).quests.find((q) => q.id === 'q.k4.graeben')!;
    for (const o of q.objectives) {
      if (!o.spawn) continue;
      const group = `${q.id}.${o.id}`;
      upsertGroup(groups, { ...o.spawn[0]!, group, tier: 4 });
      if (o.id === 'nord') groups[group]!.killed = 2;
    }
    const roots = () => [...new Set(s.live().map((e) => e.group.split('+')[0]))];
    const step = (seconds: number) => run(s, seconds, { x: 1232, z: -1188, era: '1796' });
    step(0.1);
    expect(roots()).toEqual(['q.k4.graeben.west']);
    for (const n of [2, 2, 1]) {
      expect(s.killNow('q.k4.graeben.west')).toBe(n);
      step(4.1);
    }
    expect(roots()).toEqual(['q.k4.graeben.nord']);
    for (const n of [2, 1]) {
      expect(s.killNow('q.k4.graeben.nord')).toBe(n);
      step(4.1);
    }
    expect(roots()).toEqual(['q.k4.graeben.sued']);
  });

  it.each([0, 1, 2])('rebuilds the frost detour after a knockout with %i saved kills and no extra hounds', (kills) => {
    const { s, groups } = sim(5);
    upsertGroup(groups, { group: 'k2.spur', kind: 'streuner', era: '1793-02', x: 0, z: -10, count: 3, tier: 2, leash: 22, escorts: [], wave: [] });
    const rebuilt = () => run(s, 0.1);
    rebuilt();
    for (const e of s.live().slice(0, kills)) s.killNow(e.id);
    rebuilt();
    s.p.dead = true;
    s.dematerialise();
    s.sync('today', 'day', 0, 0);
    s.restore();
    rebuilt();
    expect(groups['k2.spur']!.killed).toBe(kills);
    expect(s.live()).toHaveLength(kills === 0 ? 2 : 1);
    expect(s.live().every((e) => e.elite === (kills === 2))).toBe(true);
  });

  it('surrounds: four Nebelinge round a still player come from at least three sides', () => {
    const { s, groups } = sim();
    upsertGroup(groups, { group: 'n', kind: 'nebelling', era: 'today', x: 0, z: -9, count: 4, radius: 1.5, tier: 1 });
    s.p.god = true;
    const sides = new Set<number>();
    for (let t = 0; t < 12; t += 1 / 60) {
      s.step(1 / 60, input({ era: 'today' }));
      for (const e of s.live()) if (Math.hypot(e.x, e.z) < 4.5) sides.add(Math.round(((Math.atan2(e.z, e.x) + Math.PI) / (Math.PI * 2)) * 4) % 4);
    }
    expect(sides.size).toBeGreaterThanOrEqual(3);
  });

  it('blows come in a rhythm: two pack blows never land within half a second of each other', () => {
    const { s, groups } = sim();
    upsertGroup(groups, { group: 'n', kind: 'streuner', era: '1793-02', x: 0, z: -6, count: 5, radius: 1.5, tier: 2 });
    s.p.god = true;
    const lands: number[] = [];
    let time = 0;
    for (; time < 25; time += 1 / 60) for (const ev of s.step(1 / 60, input())) if (ev.type === 'telegraph' && !ev.e.boss && ev.attack.kind !== 'summon') lands.push(time + ev.dur + (ev.attack.kind === 'ranged' ? 0 : 0));
    lands.sort((a, b) => a - b);
    expect(lands.length).toBeGreaterThan(8);
    let tight = 0;
    for (let i = 1; i < lands.length; i++) if (lands[i]! - lands[i - 1]! < 0.5) tight++;
    expect(tight).toBe(0);
  });

  it('the Nebelweber keeps its distance and slips away when you close in', () => {
    const { s, groups } = sim();
    upsertGroup(groups, { group: 'w', kind: 'nebelweber', era: '1789', x: 0, z: -12, count: 1, tier: 1 });
    s.p.god = true;
    const evs = run(s, 4, { era: '1789' });
    expect(evs.some((v) => v.type === 'shot')).toBe(true);
    const w = s.live()[0]!;
    expect(Math.hypot(w.x, w.z)).toBeGreaterThan(6);
    w.x = 0;
    w.z = -2.5;
    w.state = 'approach';
    const b = run(s, 0.3, { era: '1789' });
    expect(b.some((v) => v.type === 'blink')).toBe(true);
    expect(Math.hypot(w.x, w.z)).toBeGreaterThan(6);
    // its frost lands where you stood: a landing ring
    expect(telegraphTime(enemyDef('nebelweber')!.attacks[0]!)).toBeGreaterThanOrEqual(0.9);
  });

  it('a Raffschatten runs once, and only a short way', () => {
    const { s, groups } = sim(8);
    upsertGroup(groups, { group: 'r', kind: 'raffschatten', era: '1793-07', x: 0, z: -8, count: 1, tier: 3 });
    s.p.god = true;
    let fleeing = 0;
    let flees = 0;
    let was = false;
    for (let t = 0; t < 15; t += 1 / 60) {
      s.step(1 / 60, input({ era: '1793-07' }));
      const f = s.live()[0]?.state === 'flee';
      if (f) fleeing += 1 / 60;
      if (f && !was) flees++;
      was = f;
    }
    expect(flees).toBe(1);
    expect(fleeing).toBeLessThan(1.6);
  });

  it('a boss reveals itself first: no harm either way during the intro, then it fights', () => {
    const { s, groups } = sim(6);
    upsertGroup(groups, { group: 'b', kind: 'pikeur', era: '1793-02', x: 0, z: -9, count: 1, boss: true });
    const evs = run(s, 0.2);
    expect(evs.some((v) => v.type === 'intro')).toBe(true);
    const b = s.live()[0]!;
    expect(b.state).toBe('intro');
    const hp = s.p.hp;
    run(s, BOSS_INTRO - 0.4);
    expect(s.p.hp).toBe(hp);
    run(s, 3);
    expect(['approach', 'windup', 'strike', 'recover', 'circle']).toContain(b.state);
    // the reveal plays once per session: a reset boss comes straight at you
    s.dematerialise();
    const again = run(s, 1);
    expect(again.some((v) => v.type === 'intro')).toBe(false);
  });
});

describe('playtest round 4: fights that ask something', () => {
  it('paper and mist scatter under a lone Hieb once; a follow-up Hieb, a Wuchthieb, an ability or the Bannlicht end them (round 10 rule)', () => {
    const base = { kind: 'mahnbrief', reformed: false, boss: false, elite: false, add: false, escort: false, tier: 1 };
    const plain = { kind: 'light' as const, combo: 0 };
    expect(reforms(base, plain)).toBe(true);
    expect(reforms({ ...base, kind: 'nebelling' }, plain)).toBe(true);
    expect(reforms(base, { kind: 'light', combo: 1 })).toBe(false);
    expect(reforms(base, { kind: 'light', combo: 2 })).toBe(false);
    expect(reforms(base, { kind: 'heavy', combo: 0 })).toBe(false);
    expect(reforms(base, { ...plain, skill: true })).toBe(false);
    expect(reforms(base, { ...plain, banned: true })).toBe(false);
    expect(reforms({ ...base, reformed: true }, plain)).toBe(false);
    expect(reforms({ ...base, kind: 'streuner' }, plain)).toBe(false);
    expect(reforms({ ...base, tier: 0 }, plain)).toBe(false);
    expect(reforms({ ...base, elite: true }, plain)).toBe(false);
    // escorts follow the same rule as their pack (F-22: escort Nebellinge died, quest ones reformed)
    expect(reforms({ ...base, add: true, escort: true }, plain)).toBe(true);
    // a boss's summons do not
    expect(reforms({ ...base, add: true, escort: false }, plain)).toBe(false);
  });

  it('three swings through an Irrlicht bring the Bannlicht hint', () => {
    const { s, groups } = sim();
    upsertGroup(groups, { group: 'i', kind: 'irrlicht', era: '1793-02', x: 0, z: -2, count: 1 });
    s.step(1 / 60, input());
    const e = s.live()[0]!;
    e.blinkT = 99;
    const evs: SimEvent[] = [];
    for (let i = 0; i < 4; i++) {
      e.x = 0;
      e.z = -2;
      evs.push(...s.step(1 / 60, input({ attackPressed: true })));
      evs.push(...run(s, 0.45));
    }
    expect(evs.filter((e) => e.type === 'immune').length).toBeGreaterThanOrEqual(3);
    expect(evs.some((e) => e.type === 'immuneHint')).toBe(true);
  });
});

it('keeps Streuner smoke and ember inputs finite through Hetzjagd', () => {
  const { s, groups } = sim();
  upsertGroup(groups, { group: 'charge', kind: 'streuner', era: '1793-02', x: 0, z: -13, count: 4, tier: 2 });
  const player = input();
  const dt = 1 / 60;
  s.step(dt, player);
  const elite = s.live().find((enemy) => enemy.elite)!;
  // Select Hetzjagd; the authored attack and movement are still run by CombatSim.
  const attack = elite.def.attacks.find((a) => a.id === 'hetzjagd')!;
  Object.assign(elite, { attack, windup: attack.telegraph, aim: player, state: 'windup', t: 0 });
  const visuals = new CombatVisuals();
  const camera = new PerspectiveCamera();
  camera.position.set(6, 2, 2);
  camera.lookAt(0, 0, -8);
  let chargeFrames = 0;
  let sprites = 0;
  try {
    for (let tick = 0; tick < 120; tick += 2) {
      s.step(dt, player);
      s.step(dt, player);
      if (elite.attack === attack && elite.dash) chargeFrames++;
      for (const frameDt of [2 * dt, 0]) {
        visuals.frame({ enemies: [elite], rings: s.rings, projectiles: s.projectiles, camera,
          viewportH: 360, time: tick * dt, dt: frameDt, frozen: frameDt === 0,
          heightAt: flat.heightAt, reducedFlash: false, bann: null });
        visuals.object.updateMatrixWorld(true);
        visuals.object.traverseVisible((object) => {
          assertGpu('Streuner draw matrix', object.matrixWorld.elements);
          if (!(object instanceof Mesh) || !(object.geometry instanceof InstancedBufferGeometry)) return;
          const geo = object.geometry;
          for (const [name, attr] of Object.entries(geo.attributes)) {
            if (!name.startsWith('i')) continue;
            const values = attr.array.subarray(0, geo.instanceCount * attr.itemSize);
            assertGpu(name, values, ['iAlb', 'iCol', 'iEm'].includes(name) ? 0 : -Infinity);
          }
          if (geo.hasAttribute('iAlb')) sprites += geo.instanceCount;
        });
      }
    }
    expect(chargeFrames).toBeGreaterThan(0);
    expect(sprites).toBeGreaterThan(0);
  } finally {
    visuals.dispose();
  }
});
