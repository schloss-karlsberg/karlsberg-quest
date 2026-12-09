import { describe, expect, it } from 'vitest';
import type { FlagValue } from '../src/rpg/types';
import { BOSS_OPENING, BOSS_OPENING_TAUGHT, bossHitMul, bossOpeningTime, bossOpeningVisible } from '../src/systems/combat/bosses';
import { headingOf } from '../src/systems/combat/rules';
import { CombatSim, type SimEvent, type SimInput } from '../src/systems/combat/sim';

const DT = 1 / 60;
const input: SimInput = {
  x: 0, y: 0, z: 0, yaw: 0, moveX: 0, moveZ: 0, attackDown: false, attackPressed: false,
  bannPressed: false, dodgePressed: false, running: false, blocked: false, safe: null, era: '1793-07', time: 'day',
};

function setup(kind: string, distance: number, attack?: string, phase = 1) {
  const flags: Record<string, FlagValue> = { 'combat.bossReveal.boss': true };
  const sim = new CombatSim({ heightAt: () => 0 }, {}, undefined, flags);
  sim.p.god = true;
  const group = sim.spawnAt(kind, 0, -distance, { group: 'boss', era: input.era })!;
  group.bossPhase = phase;
  sim.sync(input.era, input.time, 0, 0);
  const boss = sim.live()[0]!;
  boss.heading = Math.PI;
  boss.aggro = true;
  boss.engaged = true;
  boss.state = attack ? 'approach' : 'stagger';
  boss.stagger = 30;
  for (const a of boss.def.attacks) boss.cd[a.id] = a.id === attack ? 0 : 60;
  return { sim, boss, flags };
}

function steps(sim: CombatSim, count: number, at = input): SimEvent[] {
  return Array.from({ length: count }, () => sim.step(DT, at)).flat();
}

function waitFor<T extends SimEvent['type']>(sim: CombatSim, type: T, at = input): Extract<SimEvent, { type: T }> {
  for (let i = 0; i < 600; i++) {
    const event = sim.step(DT, at).find((ev) => ev.type === type);
    if (event) return event as Extract<SimEvent, { type: T }>;
  }
  throw new Error(`No ${type} event`);
}

function tap(sim: CombatSim, at = input): SimEvent[] {
  return [...sim.step(DT, { ...at, attackPressed: true }), ...steps(sim, 29, at)];
}

describe('boss openings', () => {
  it.each([
    ['schuldbuch', 'seitenschlag', 3.6],
    ['schuldbuch', 'siegel', 9],
    ['pikeur', 'peitsche', 3.7],
    ['pikeur', 'anreiten', 9],
    ['strohmann', 'garbe', 4.6],
    ['strohmann', 'funkenregen', 4.6],
    ['steinbrecher', 'quaderwurf', 9],
    ['steinbrecher', 'beben', 4.8],
  ])('%s opens after %s resolves and holds its heading', (kind, attack, distance) => {
    const { sim, boss } = setup(kind, distance, attack);
    expect(waitFor(sim, 'telegraph').attack.id).toBe(attack);
    expect(boss.exposed).toBe(0);
    waitFor(sim, 'strike');
    expect(boss.exposed).toBe(0);
    const opened = waitFor(sim, 'bossOpening');
    expect(opened).toMatchObject({ e: boss, seconds: 3.2, extended: false });
    expect(sim.projectiles.filter((p) => p.owner === boss.id)).toHaveLength(0);
    expect(sim.rings.filter((r) => r.owner === boss.id)).toHaveLength(0);
    const heading = boss.heading;
    steps(sim, 45, { ...input, x: boss.x + 5, z: boss.z });
    expect(boss).toMatchObject({ state: 'recover', heading });
    steps(sim, 150);
    expect(boss.exposed).toBe(0);
  });

  it.each([0.1, 0.24])('a roll against the ring with %s seconds left extends the opening', (left) => {
    const { sim, boss } = setup('strohmann', 4.6, 'funkenregen');
    waitFor(sim, 'telegraph');
    boss.t = boss.windup - left;
    const ev = sim.step(DT, { ...input, dodgePressed: true }).find((e) => e.type === 'dodge');
    expect(ev).toMatchObject({ perfect: left === 0.1, stumble: false });
    const opened = waitFor(sim, 'bossOpening');
    expect(opened).toMatchObject({ extended: true, seconds: 4.4 });
  });

  it.each([2.9, 4, 5.2])('clears the Garbe from %sm with a dodge late in the tell', (range) => {
    const { sim, boss } = setup('strohmann', range, 'garbe');
    waitFor(sim, 'telegraph');
    boss.x = 0;
    boss.z = -range;
    boss.t = boss.windup - 0.39;
    steps(sim, 1, { ...input, dodgePressed: true, moveX: 1 });
    const events = steps(sim, 30);
    expect(events).toContainEqual(expect.objectContaining({ type: 'evade', attack: 'garbe' }));
    expect(events.some((event) => event.type === 'playerHit')).toBe(false);
  });

  it('closes the Strohmann’s first opening at half the phase and bounces later blows visibly', () => {
    const { sim, boss } = setup('strohmann', 2.2, 'funkenregen');
    expect(waitFor(sim, 'bossOpening')).toBeTruthy();
    expect(boss.openingsThisPhase).toBe(1);
    // a long window, so only the cap can close it
    boss.exposed = 30;
    const halfway = Math.ceil(boss.maxHp * (1 + boss.def.phases![0]!) / 2);
    const front = { ...input, yaw: headingOf(boss.x, boss.z) };
    type Hit = Extract<SimEvent, { type: 'hit' }>;
    const isHit = (e: SimEvent): e is Hit => e.type === 'hit';
    const hits: Hit[] = [];
    for (let i = 0; i < 16 && boss.hp > halfway; i++) hits.push(...tap(sim, front).filter(isHit));
    expect(boss.hp).toBe(halfway);
    expect(hits.every((hit) => hit.damage > 0)).toBe(true);
    // the blow that reached the cap closed the knot at once (marker and boss band), while the
    // recovery keeps its length
    expect(bossOpeningVisible(boss)).toBe(false);
    expect(boss.exposed).toBeGreaterThan(0);
    // no silent zero: a capped blow reads as a bounce, never as a weak-point hit, in the window …
    const inWindow = tap(sim, front).filter(isHit);
    expect(inWindow.length).toBeGreaterThan(0);
    for (const hit of inWindow) expect(hit).toMatchObject({ damage: 0, armored: true, weak: false });
    // … and at the soft back after it
    boss.exposed = 0;
    boss.state = 'stagger';
    boss.stagger = 20;
    const back = { ...input, x: boss.x, z: boss.z - 2.2, yaw: headingOf(0, 2.2) };
    const after = [...tap(sim, back), ...tap(sim, back)].filter(isHit);
    expect(after.length).toBeGreaterThan(0);
    for (const hit of after) expect(hit).toMatchObject({ damage: 0, armored: true, weak: false });
    expect(boss.hp).toBe(halfway);
    // the second opening is a full one again
    boss.openingsThisPhase = 1;
    boss.state = 'approach';
    boss.cd.funkenregen = 0;
    expect(waitFor(sim, 'bossOpening')).toBeTruthy();
    expect(bossOpeningVisible(boss)).toBe(true);
  });

  it('commits the Quaderwurf before the final sidestep and keeps that impact point through flight', () => {
    const { sim, boss } = setup('steinbrecher', 9, 'quaderwurf');
    waitFor(sim, 'telegraph');
    steps(sim, Math.ceil(boss.windup * 0.7 / DT) + 1);
    steps(sim, 1, { ...input, dodgePressed: true, moveX: 1 });
    const side = { ...input, x: 4.5 };
    const shot = waitFor(sim, 'shot', side);
    expect(shot.p.tx).toBeCloseTo(0);
    expect(waitFor(sim, 'impact', side).hitPlayer).toBe(false);
  });

  it('buffers a light click immediately after releasing a Wuchthieb', () => {
    const { sim } = setup('strohmann', 5);
    steps(sim, 1, { ...input, attackPressed: true, attackDown: true });
    steps(sim, 34, { ...input, attackDown: true });
    expect(steps(sim, 1)).toContainEqual(expect.objectContaining({ type: 'swing', kind: 'heavy' }));
    const events = [...steps(sim, 1, { ...input, attackPressed: true }), ...steps(sim, 40)];
    expect(events).toContainEqual(expect.objectContaining({ type: 'swing', kind: 'light', combo: 0 }));
  });

  it('queues one Hieb for clicks spammed through a Wuchthieb and charges a press still held', () => {
    const { sim } = setup('strohmann', 5);
    const heavy = () => {
      steps(sim, 1, { ...input, attackPressed: true, attackDown: true });
      steps(sim, 34, { ...input, attackDown: true });
      expect(steps(sim, 1)).toContainEqual(expect.objectContaining({ type: 'swing', kind: 'heavy' }));
    };
    heavy();
    // five clicks during the swing: one Hieb follows, and only one
    const spam = Array.from({ length: 5 }, () => [...steps(sim, 1, { ...input, attackPressed: true }), ...steps(sim, 3)]).flat();
    const after = [...spam, ...steps(sim, 120)];
    expect(after.filter((e) => e.type === 'swing')).toEqual([expect.objectContaining({ kind: 'light', combo: 0 })]);
    // a press held through the end of the next Wuchthieb starts a charge instead of a stray Hieb
    heavy();
    steps(sim, 1, { ...input, attackPressed: true, attackDown: true });
    const held = steps(sim, 70, { ...input, attackDown: true });
    expect(held.filter((e) => e.type === 'swing')).toEqual([]);
    expect(held).toContainEqual(expect.objectContaining({ type: 'charge', on: true }));
    expect(steps(sim, 1)).toContainEqual(expect.objectContaining({ type: 'swing', kind: 'heavy' }));
  });

  it('an unrelated dodge outside every ring does not extend the opening', () => {
    const { sim, boss } = setup('strohmann', 4.6, 'funkenregen');
    waitFor(sim, 'telegraph');
    boss.t = boss.windup - 0.12;
    const far = { ...input, x: -8 };
    steps(sim, 1, { ...far, dodgePressed: true });
    expect(waitFor(sim, 'bossOpening', far)).toMatchObject({ extended: false, seconds: 3.2 });
  });

  it('the later phases shorten recovery and rotate in additional attacks', () => {
    expect([1, 2, 3].map((phase) => bossOpeningTime(phase, false))).toEqual([3.2, 2.7, 2.2]);
    const { sim, boss } = setup('strohmann', 4.6, 'garbe', 2);
    boss.cd.funkenregen = 0;
    expect(waitFor(sim, 'telegraph').attack.id).toBe('garbe');
    expect(waitFor(sim, 'bossOpening').seconds).toBe(BOSS_OPENING.seconds[1]);
    expect(waitFor(sim, 'telegraph').attack.id).toBe('funkenregen');
    expect(boss.rings).toHaveLength(3);
  });

  it('overlapping phase-three seal bolts hit the player only once per cast', () => {
    const { sim } = setup('schuldbuch', 3.3, 'siegel', 3);
    waitFor(sim, 'strike');
    expect(sim.projectiles).toHaveLength(5);
    const hits = steps(sim, 120).filter((ev) => ev.type === 'playerHit' && ev.attack === 'siegel');
    expect(hits).toHaveLength(1);
  });

  it('a phase change clears a thrown block and its landing ring together', () => {
    const { sim, boss } = setup('steinbrecher', 9, 'quaderwurf');
    waitFor(sim, 'strike');
    expect(sim.projectiles).toHaveLength(1);
    expect(sim.rings).toHaveLength(1);
    boss.hp = Math.ceil(boss.maxHp * boss.def.phases![0]!) + 1;
    const events = tap(sim, { ...input, x: boss.x, z: boss.z - 4, yaw: Math.PI });
    expect(events.some((e) => e.type === 'phase' && e.phase === 2)).toBe(true);
    expect(sim.projectiles).toHaveLength(0);
    expect(sim.rings).toHaveLength(0);
  });

  it.each(['schuldbuch', 'pikeur', 'strohmann', 'steinbrecher'])('%s takes a weak-point hit from every direction while open', (kind) => {
    const { boss } = setup(kind, 4);
    const closed = { ...boss, attacks: boss.def.attacks, adds: 0, lastAttack: null };
    const front = { x: boss.x, z: boss.z + 3 };
    expect(bossHitMul(closed, front, 'light')).toMatchObject({ weak: false, armored: true });
    const open = { ...closed, exposed: 3 };
    for (const pos of [front, { x: boss.x + 3, z: boss.z }, { x: boss.x, z: boss.z - 3 }]) {
      expect(bossHitMul(open, pos, 'light')).toMatchObject({ weak: true, armored: false });
    }
  });

  it('an early Bannlicht starts the reveal before it can open the seal', () => {
    const { sim, boss, flags } = setup('schuldbuch', 4);
    delete flags['combat.bossReveal.boss'];
    boss.aggro = false;
    boss.state = 'idle';
    const first = steps(sim, 1, { ...input, bannPressed: true });
    expect(first.map((e) => e.type)).toContain('intro');
    expect(first.map((e) => e.type)).not.toContain('bossOpening');
    expect(boss).toMatchObject({ state: 'intro', sealOpen: 0 });
    steps(sim, 160);
    sim.p.bann = 1;
    const flare = steps(sim, 1, { ...input, bannPressed: true });
    expect(flare.find((e) => e.type === 'bossOpening')).toMatchObject({ seconds: 5.5, extended: false });
    expect(boss.sealOpen).toBeGreaterThan(5);
  });

  it('an accidental hit from behind a closed boss leaves the opening lesson available', () => {
    const { sim, boss } = setup('strohmann', 4);
    const back = { ...input, z: -8, yaw: Math.PI };
    expect(tap(sim, back).find((e) => e.type === 'hit')).toMatchObject({ weak: true, armored: false });
    expect(boss.exposed).toBe(0);
    expect([...tap(sim), ...tap(sim)].find((e) => e.type === 'bossLesson')).toMatchObject({ announce: true });
  });

  it('teaches after two glancing hits and uses the existing flags on retry', () => {
    const { sim, flags } = setup('strohmann', 4);
    expect(tap(sim).find((e) => e.type === 'hit')).toMatchObject({ armored: true });
    expect(tap(sim).filter((e) => e.type === 'bossLesson')).toHaveLength(1);
    expect(tap(sim).filter((e) => e.type === 'bossLesson')).toHaveLength(0);
    sim.loadGroups(sim.groups, flags);
    sim.sync(input.era, input.time, 0, 0);
    const boss = sim.live()[0]!;
    boss.heading = Math.PI;
    boss.state = 'stagger';
    boss.stagger = 20;
    expect([...tap(sim), ...tap(sim)].filter((e) => e.type === 'bossLesson')).toHaveLength(0);
  });

  it('the first opening of the first boss states the rule once, even before any hit (F-Y5)', () => {
    const { sim, flags } = setup('strohmann', 4.5, 'funkenregen');
    const opening: SimEvent[] = [];
    for (let i = 0; i < 600 && !opening.some((e) => e.type === 'bossOpening'); i++) opening.push(...sim.step(DT, input));
    expect(opening.find((e) => e.type === 'bossLesson')).toMatchObject({ announce: true });
    expect(flags[BOSS_OPENING_TAUGHT]).toBe(true);
    // Continue: the same flags, the next opening says nothing
    sim.loadGroups(sim.groups, flags);
    sim.sync(input.era, input.time, 0, 0);
    expect(steps(sim, 900).filter((e) => e.type === 'bossLesson')).toHaveLength(0);
  });

  it('a later boss stays quiet on a weak-point strike once the rule was said', () => {
    const { sim, boss, flags } = setup('strohmann', 4.5, 'funkenregen');
    flags[BOSS_OPENING_TAUGHT] = true;
    expect(waitFor(sim, 'bossOpening')).toBeTruthy();
    const at = { ...input, yaw: headingOf(boss.x, boss.z) };
    expect(tap(sim, at).find((e) => e.type === 'hit')).toMatchObject({ weak: true, armored: false });
    boss.state = 'stagger';
    boss.exposed = 0;
    boss.stagger = 20;
    const closed = [...tap(sim, at), ...tap(sim, at)];
    expect(closed.find((e) => e.type === 'hit')).toMatchObject({ weak: false, armored: true });
    expect(closed.filter((e) => e.type === 'bossLesson')).toHaveLength(0);
  });

  it('a regular Steinfresser reports an armoured hit from the front', () => {
    const { sim } = setup('steinfresser', 2.5);
    expect(tap(sim).find((e) => e.type === 'hit')).toMatchObject({ armored: true, weak: false });
  });
});
