import { describe, expect, it } from 'vitest';
import '../src/systems/hunt/strings';
import { CLEAR_SECONDS, type MeterView, MeterMemory, eyePath, growlHintText, huntMeterView } from '../src/systems/hunt/alertMeter';
import { makeMode } from '../src/systems/hunt/modes';
import type { PlayerSense } from '../src/systems/hunt/perception';
import { type PackOptions, PackSim, type SimWorld } from '../src/systems/hunt/sim';

/**
 * The patrol alert meter (round 21 hand play: the draining eye did not read as "still watching")
 * against the real patrol simulation: the February sentry beats of tests/hunt-k2.test.ts.
 */
const DT = 1 / 60;
const meadow: SimWorld = {
  heightAt: () => 300,
  surfaceAt: () => 'meadow',
  coverAt: () => 0,
  bounds: () => ({ x0: 0, z0: -3000, x1: 3000, z1: 0 }),
  trailBreakAt: () => null,
};
const BEATS = [
  { a: { x: 1501, z: -559 }, b: { x: 1485, z: -550 } },
  { a: { x: 1480, z: -561 }, b: { x: 1496, z: -569 }, speed: 0.8 },
  { a: { x: 1490, z: -580 }, b: { x: 1474, z: -571 } },
];
const walk = { stance: 'stand' as const, speed: 3.2, noise: 0.45, visibility: 1, lanternLit: false };
const still = { speed: 0, noise: 0, visibility: 1, lanternLit: false };

function player(o: Partial<PlayerSense> = {}): PlayerSense {
  return { x: 1500, y: 300, z: -545, stance: 'stand', noise: 0, visibility: 1, lanternLit: false, speed: 0, flying: false, ...o };
}

function patrol(me: PlayerSense, o: Partial<PackOptions> = {}): PackSim {
  const opts: PackOptions = {
    x: 1488, z: -572, radius: 34, intensity: 0.25, hounds: 3, pikeur: false, seed: 11, sight: 24, beacon: 65,
    gentle: false, rauhnacht: false, from: { x: 1500, z: -566 }, beats: BEATS, ...o,
  };
  return new PackSim(meadow, null, opts, me, null, makeMode);
}

const motion = { reducedMotion: false, reducedFlash: false };

/** Step `sim` until `until` holds or `seconds` pass; returns every meter view on the way. */
function run(sim: PackSim, me: PlayerSense, mem: MeterMemory, seconds: number, until?: () => boolean, o = motion): MeterView[] {
  const views: MeterView[] = [];
  for (let i = 0; i < seconds / DT; i++) {
    sim.update(DT, me);
    views.push(huntMeterView(sim, mem, o));
    if (until?.()) break;
  }
  return views;
}

/** Walk upright into the beats until the first growl. */
function toGrowl(o = motion) {
  const me = player({ ...walk });
  const sim = patrol(me);
  const mem = new MeterMemory();
  const before = run(sim, me, mem, 20, () => sim.state === 'suspicious', o);
  return { me, sim, mem, before, growl: before.at(-1)! };
}

describe('the patrol alert meter', () => {
  it('is hidden while the pack is calm and far away', () => {
    const me = player({ x: 1500, z: -200, ...walk });
    const sim = patrol(me);
    const views = run(sim, me, new MeterMemory(), 10);
    expect(sim.state).toBe('calm');
    expect(views.every((v) => v.cue === 'hidden' && !v.teach)).toBe(true);
  });

  it('shows a growl with the three-second window running out on the bar and in the word', () => {
    const { me, sim, mem, before, growl } = toGrowl();
    expect(before.slice(0, -1).every((v) => v.cue === 'hidden')).toBe(true);
    expect(growl).toMatchObject({ cue: 'growl', eye: 1, label: 'Knurren · 3' });
    expect(growl.bar).toBeGreaterThan(0.95);
    Object.assign(me, still);
    const views = run(sim, me, mem, 1.5);
    const last = views.at(-1)!;
    expect(last.cue).toBe('growl');
    expect(last.label).toBe('Knurren · 2');
    expect(last.bar).toBeGreaterThan(0.45);
    expect(last.bar).toBeLessThan(0.55);
    // the bar only runs down
    for (let i = 1; i < views.length; i++) expect(views[i]!.bar).toBeLessThanOrEqual(views[i - 1]!.bar);
  });

  it('closes the eye over the settle after a calm answer, shows it shut, then goes', () => {
    const { me, sim, mem } = toGrowl();
    Object.assign(me, still);
    run(sim, me, mem, 6, () => sim.state === 'calm');
    expect(sim.state).toBe('calm');
    const settle = run(sim, me, mem, 10, () => sim.settleLeft === 0);
    expect(settle[0]).toMatchObject({ cue: 'settle', label: 'Wachsam' });
    expect(settle[0]!.eye).toBeGreaterThan(0.95);
    const half = settle[Math.round(3 / DT)]!;
    expect(half.cue).toBe('settle');
    expect(half.eye).toBeGreaterThan(0.4);
    expect(half.eye).toBeLessThan(0.6);
    expect(half.bar).toBeCloseTo(half.eye, 5);
    for (let i = 1; i < settle.length; i++) expect(settle[i]!.eye).toBeLessThanOrEqual(settle[i - 1]!.eye);
    expect(settle.at(-1)).toMatchObject({ cue: 'clear', eye: 0, label: 'Ruhig' });
    // shut („Ruhig“, lashes) for a moment in game time, then nothing (out of sight: a still,
    // upright figure in the open is noticed again once the settle is over)
    me.z = -200;
    const after = run(sim, me, mem, CLEAR_SECONDS + 0.5);
    expect(after[0]!.cue).toBe('clear');
    expect(after.at(-1)!.cue).toBe('hidden');
    expect((after.filter((v) => v.cue === 'clear').length + 1) * DT).toBeCloseTo(CLEAR_SECONDS, 1);
  });

  it('shows the chase when the growl is walked through', () => {
    const { me, sim, mem } = toGrowl();
    const views = run(sim, me, mem, 4, () => sim.state === 'chasing');
    expect(sim.state).toBe('chasing');
    expect(views.at(-1)).toMatchObject({ cue: 'chase', eye: 1, bar: 1, label: 'Hetzt!' });
    expect(views.slice(0, -1).every((v) => v.cue === 'growl')).toBe(true);
  });

  it('walking on with the eye half open: no second warning, the meter goes straight from watching to the chase', () => {
    const { me, sim, mem } = toGrowl();
    Object.assign(me, still);
    run(sim, me, mem, 6, () => sim.state === 'calm');
    run(sim, me, mem, 1);
    Object.assign(me, walk);
    const views = run(sim, me, mem, 8, () => sim.state === 'chasing');
    expect(sim.state).toBe('chasing');
    expect(views.some((v) => v.cue === 'growl')).toBe(false);
    expect(views.some((v) => v.teach)).toBe(false);
  });

  it('teaches the answer once, at the first growl of the session only', () => {
    const me = player({ ...walk });
    const sim = patrol(me);
    const mem = new MeterMemory();
    let growls = 0;
    let teach = 0;
    let last = sim.state;
    let waitFrom = -1;
    for (let i = 0; i < 90 / DT; i++) {
      // stop at every growl and wait until the eye is shut, then walk on (round 21 "patient")
      const waiting = sim.state !== 'calm' || sim.settleLeft > 0 || (waitFrom >= 0 && sim.time - waitFrom < 0.5);
      Object.assign(me, growls > 0 && waiting ? still : walk);
      if (growls > 0 && me.speed > 0) me.x -= 0.4 * DT;
      sim.update(DT, me);
      const v = huntMeterView(sim, mem, motion);
      if (v.teach) teach++;
      if (sim.state !== last) {
        if (sim.state === 'suspicious') growls++;
        if (sim.state === 'calm') waitFrom = sim.time;
        last = sim.state;
      }
    }
    expect(growls).toBeGreaterThan(1);
    expect(teach).toBe(1);
  });

  it('does not pulse with reduced motion or reduced flash, and still changes state', () => {
    expect(toGrowl().growl.pulse).toBe(true);
    for (const o of [{ reducedMotion: true, reducedFlash: false }, { reducedMotion: false, reducedFlash: true }]) {
      const { me, sim, mem, growl } = toGrowl(o);
      expect(growl).toMatchObject({ cue: 'growl', pulse: false });
      const chase = run(sim, me, mem, 4, () => sim.state === 'chasing', o).at(-1)!;
      expect(chase).toMatchObject({ cue: 'chase', pulse: false });
    }
  });

  it('stays hidden for non-patrol packs, a caught player and staged screens', () => {
    const { sim, mem } = toGrowl();
    expect(huntMeterView(sim, mem, { ...motion, staged: true }).cue).toBe('hidden');
    expect(huntMeterView({ ...snapshotOf(sim), caught: { by: 0, t: 0 } }, mem, motion).cue).toBe('hidden');
    expect(huntMeterView({ ...snapshotOf(sim), mode: 'parforce' }, new MeterMemory(), motion).cue).toBe('hidden');
    expect(huntMeterView(null, mem, motion).cue).toBe('hidden');
  });

  it('names the answer with the controls of the device in use', () => {
    const keys = { touchMode: false, bindings: { crouch: ['KeyC'], lantern: ['KeyL'] } as never };
    expect(growlHintText(keys, true)).toBe('[Knurren] Stehen bleiben, ducken (C) oder Laterne löschen (L). Dann warten, bis das Auge zu ist.');
    // with the lantern already out, putting it out is no answer
    expect(growlHintText(keys, false)).toBe('[Knurren] Stehen bleiben oder ducken (C). Dann warten, bis das Auge zu ist.');
    expect(growlHintText({ touchMode: false, bindings: { crouch: ['ControlLeft'], lantern: ['KeyF'] } as never }, true)).toMatch(/ducken \(Strg[^)]*\) oder Laterne löschen \(F\)/);
    expect(growlHintText({ touchMode: true }, true)).toBe('[Knurren] Stehen bleiben, ducken (Ducken) oder Laterne löschen (Laterne). Dann warten, bis das Auge zu ist.');
  });

  it('draws a shut eye as a flat line and an open one round', () => {
    expect(eyePath(0)).toBe('M2 13C9 13.0 37 13.0 44 13C37 13.0 9 13.0 2 13Z');
    expect(eyePath(1)).toBe('M2 13C9 3.0 37 3.0 44 13C37 23.0 9 23.0 2 13Z');
  });
});

function snapshotOf(sim: PackSim) {
  return { mode: sim.mode, state: sim.state, warningLeft: sim.warningLeft, settleLeft: sim.settleLeft, alert: sim.alert, time: sim.time, caught: sim.caught };
}
