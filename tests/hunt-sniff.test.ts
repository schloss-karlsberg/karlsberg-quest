import { describe, expect, it } from 'vitest';
import { growlHintText, huntMeterView, MeterMemory } from '../src/systems/hunt/alertMeter';
import { DEFAULT_BINDINGS } from '../src/player/input';
import { makeMode } from '../src/systems/hunt/modes';
import type { PlayerSense } from '../src/systems/hunt/perception';
import { PackSim } from '../src/systems/hunt/sim';
import { PATROL_SNIFF } from '../src/systems/hunt/sniff';
import '../src/systems/hunt/strings';
import { lineFree } from '../src/world/route';
import { FootprintCollider } from '../src/world/collision';

const dt = 1 / 60;

function patrol(gentle = false) {
  let wall = false;
  const world = {
    heightAt: () => 0,
    coverAt: () => 0,
    surfaceAt: () => 'meadow',
    obstacleAt: (x: number) => wall && Math.abs(x - 5) < 0.6 ? 4 : 0,
  };
  const p: PlayerSense = { x: 10, y: 0, z: 0, stance: 'crouch', noise: 0, visibility: 0, lanternLit: false, speed: 0, flying: false };
  const sim = new PackSim(world, null, {
    x: 0, z: 0, radius: 40, seed: 24, hounds: 3, pikeur: false, intensity: 0.35,
    gentle, rauhnacht: false, sight: 24, beacon: 40, nose: { hound: 0 },
  }, p, null, makeMode);
  sim.frozen = true;
  sim.place(0, 0, 0, 0);
  sim.place(1, -30, -10, 0);
  sim.place(2, -30, 10, 0);
  const step = (s: number, first = false, hold = false) =>
    Array.from({ length: Math.round(s / dt) }, () => sim.update(dt, p, first, false, hold)).flat();
  return { sim, p, step, wall: (b: boolean) => { wall = b; } };
}

describe('patrol nose', () => {
  it('announces the first sniff, then reacts to movement with an ordinary three-second growl', () => {
    const { sim, p, step } = patrol();
    p.speed = 1.6;
    const event = step(0.65, true).find((event) => event.type === 'sniff');
    expect(event).toMatchObject({ teach: true, duration: PATROL_SNIFF.firstWarning + PATROL_SNIFF.duration, idx: 0 });
    expect(sim.agents[0]!.noseUp).toBe(true);
    expect(sim.sniffActive).toBe(false);
    expect(sim.state).toBe('calm');
    const events = step(PATROL_SNIFF.firstWarning + PATROL_SNIFF.moveNeeded + 0.1);
    expect(events).toContainEqual({ type: 'bay', kind: 'growl', idx: 0 });
    expect(sim.state).toBe('suspicious');
    expect(sim.warningLeft).toBeGreaterThan(0.75);
    expect(sim.caught).toBeNull();
    p.speed = 0;
    step(3);
    expect(sim.state).toBe('calm');
    expect(sim.settleLeft).toBeGreaterThan(0.75);
    expect(sim.caught).toBeNull();
  });

  it.each(['still', 'wall', 'prone', 'out of range'])('lets a %s player pass through the active sniff', (caseName) => {
    const { sim, p, step, wall } = patrol();
    step(0.65);
    expect(sim.sniffLeft).toBeGreaterThan(0);
    if (caseName !== 'still') p.speed = 1.6;
    if (caseName === 'wall') wall(true);
    if (caseName === 'prone') p.stance = 'prone';
    if (caseName === 'out of range') p.x = PATROL_SNIFF.range + 0.1;
    step(4);
    expect(sim.state).toBe('calm');
    expect(sim.caught).toBeNull();
    expect(sim.agents[0]!.noseUp).toBe(false);
  });

  it('chases a crouched, dark player who keeps moving through the nose growl', () => {
    const { sim, p, step } = patrol();
    p.speed = 1.6;
    step(0.65 + PATROL_SNIFF.warning + PATROL_SNIFF.moveNeeded + 0.1);
    expect(sim.state).toBe('suspicious');
    expect(sim.warningLeft).toBeGreaterThan(0.8);
    step(PATROL_SNIFF.duration + 1);
    expect(sim.state).toBe('chasing');
  });

  it.each(['stops', 'lies down', 'leaves the range'])('lets a player who %s in the window go after a nose growl', (how) => {
    const { sim, p, step } = patrol();
    p.speed = 1.6;
    step(0.65 + PATROL_SNIFF.warning + PATROL_SNIFF.moveNeeded + 0.1);
    expect(sim.state).toBe('suspicious');
    if (how === 'stops') p.speed = 0;
    if (how === 'lies down') p.stance = 'prone';
    if (how === 'leaves the range') p.x = PATROL_SNIFF.range + 1;
    step(3.5);
    expect(sim.state).toBe('calm');
    expect(sim.caught).toBeNull();
  });

  it('forgives a stop 0.6 s into the active sniff', () => {
    const { sim, p, step } = patrol();
    p.speed = 1.6;
    const announced = step(0.65).some((event) => event.type === 'sniff');
    expect(announced).toBe(true);
    // the announcement started at most 0.6 s in: walk on 0.6 s into the active sniff
    for (let i = 0; i < 300 && !sim.sniffActive; i++) step(dt);
    expect(sim.sniffActive).toBe(true);
    step(0.6);
    p.speed = 0;
    step(PATROL_SNIFF.duration);
    expect(sim.state).toBe('calm');
  });

  it('holds the taught first sniff while a story line is on screen', () => {
    const { sim, step } = patrol();
    expect(step(4, true, true).some((event) => event.type === 'sniff')).toBe(false);
    expect(sim.sniffLeft).toBe(0);
    expect(step(1, true).some((event) => event.type === 'sniff')).toBe(true);
  });

  it('uses a shorter active sniff and a longer quiet interval on gentle mode', () => {
    const { sim, step } = patrol(true);
    expect(step(0.65)).toContainEqual({
      type: 'sniff', idx: 0, duration: PATROL_SNIFF.warning + PATROL_SNIFF.gentleDuration, teach: false,
    });
    step(3);
    expect(sim.sniffLeft).toBe(0);
    expect(step(PATROL_SNIFF.gentleGap - 2).some((event) => event.type === 'sniff')).toBe(false);
    expect(step(6).some((event) => event.type === 'sniff')).toBe(true);
  });

  it('hears a fight at 18 m without a sniff, warns once per fight and starts the window when it ends', () => {
    const { sim, p, step } = patrol();
    p.x = 18;
    p.speed = 2;
    sim.fightNoise(p.x, p.z, p);
    expect(step(dt)).toContainEqual({ type: 'bay', idx: 0, kind: 'growl' });
    expect(sim.warningLeft).toBeGreaterThan(0.95);
    // nobody stands still while a Streuner swings: the window waits for the fight
    for (let i = 0; i < 12; i++) {
      sim.fightNoise(p.x, p.z, p);
      expect(step(1).some((event) => event.type === 'bay' && event.kind === 'growl')).toBe(false);
      expect(sim.state).toBe('suspicious');
      expect(sim.warningLeft).toBeGreaterThan(0.95);
    }
    p.speed = 0;
    step(PATROL_SNIFF.fightQuiet + 3.2);
    expect(sim.state).toBe('calm');
    expect(sim.caught).toBeNull();
    step(10);
    sim.fightNoise(p.x, p.z, p);
    expect(step(dt)).toContainEqual({ type: 'bay', idx: 0, kind: 'growl' });
  });

  it('chases a player who walks on after the fight that drew the growl', () => {
    const { sim, p, step } = patrol();
    p.x = 18;
    p.speed = 1.6;
    sim.fightNoise(p.x, p.z, p);
    step(PATROL_SNIFF.fightQuiet + 2.9);
    expect(sim.state).toBe('suspicious');
    const events = step(0.2);
    expect(events).toContainEqual({ type: 'state', from: 'suspicious', to: 'chasing' });
  });

  it('keeps combat noise on the required Streuner ground out of the patrol warning', () => {
    const { sim, p, step } = patrol();
    p.x = 18;
    sim.opt.nose!.quietFight = { x: 24, z: 0, radius: 8 };
    sim.fightNoise(p.x, p.z, p);
    expect(step(dt).some((event) => event.type === 'bay')).toBe(false);
    expect(sim.state).toBe('calm');
  });

  it('teaches an already crouched player to stop, on keyboard and touch', () => {
    for (const touchMode of [false, true]) {
      expect(growlHintText({ touchMode, bindings: DEFAULT_BINDINGS }, false, true))
        .toBe('[Knurren] Still stehen. Warten, bis das Auge zu ist.');
    }
  });

  it('uses a non-pulsing nose cue even with motion and flash enabled', () => {
    const { sim, step } = patrol();
    step(0.65);
    expect(huntMeterView(sim, new MeterMemory(), { reducedMotion: false, reducedFlash: false }))
      .toMatchObject({ cue: 'sniff', label: 'Schnüffelt · still', pulse: false });
  });

  it('smells through a fence but not through a house wall', () => {
    // a 4 m house between x 4 and 8, and a fence box across the open line at z 10
    const collider = new FootprintCollider([[[4, -2], [8, -2], [8, 2], [4, 2]]]);
    collider.setSolids('fence', [{ kind: 'box', x: 6, z: 10, ux: 0, uz: 1, hu: 3, hv: 0.12 }]);
    const scent = (az: number) => lineFree(0, az, 12, az, (x, z) => collider.wallHits(x, z, 0.18, 0), 0.25);
    expect(scent(0)).toBe(false);
    expect(scent(10)).toBe(true);
    // the movement collider still stops the player at the fence
    expect(collider.hits(6, 10, 0.18, 0)).toBe(true);
  });
});
