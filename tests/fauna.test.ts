/**
 * Fauna contract v0 (src/systems/fauna, docs/ARCHITECTURE.md "fauna"): the pure gait / pose / clip
 * logic, the spec table and its paint, the unknown-spec fallback, the registry and its LOD,
 * contract conformance of the stand-in (type level and at run time, with the real CC0 wolf and
 * deer loaded in node): sizes, measured strides, the clip map and its fallbacks, the poses checked
 * against the ground, bounds, look-at, eye glints and disposal. These node tests stand in for the
 * visual check of the stand-ins.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Group, type Mesh, type MeshStandardMaterial, type SkinnedMesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import type { LoadedModel } from '../src/assets/loader';
import { assertGpu } from '../src/render/assertGpu';
import { createDeer, startleDeer, stepDeerHerd } from '../src/systems/animals/deer';
import { CENTRE_FRAC } from '../src/systems/animals/runtime';
import { ANIMAL_HEAD, carriageFor, gaitsFor, kneePoint, resolveAnimalClip, shotEnvelope } from '../src/systems/fauna/locomotion';
import { type AnimalFactoryArgs, type AnimalRuntime, FaunaRegistry } from '../src/systems/fauna/registry';
import { FAUNA_SPECS, FAUNA_SPEC_IDS, GENERIC_DOG, type PaintVertex, paintColour, paintWeight, patchNoise, resolveFaunaSpec } from '../src/systems/fauna/specs';
import { HEAD_DOWN, POSES, RUN_STRIDE_PER_LENGTH, STANDIN_CLIPS, STANDIN_SOURCE, type StandInLoader, StandInAnimal, planClip, standinSupported } from '../src/systems/fauna/standin';
import {
  ANIMAL_CLIPS,
  type Animal,
  type AnimalClip,
  CLIP_FALLBACK,
  FAUNA_BUDGET,
  FAUNA_LOD,
  type FaunaApi,
  ONE_SHOTS,
} from '../src/systems/fauna/types';
import { HUMAN_GAITS, locoWeights } from '../src/systems/people/locomotion';
import { PEOPLE_LOD } from '../src/systems/people/types';

const PI = Math.PI;
const TICK = { rate: 'full' as const, hidden: false, reducedMotion: false };

// ---- pure logic --------------------------------------------------------------------------------

describe('gaits and the people helpers', () => {
  it('gait thresholds follow the spec speeds; weights sum to 1 and are monotonic', () => {
    const diane = gaitsFor({ walk: 1.4, run: 7 });
    expect(diane.runFrom).toBeCloseTo(2.1);
    expect(diane.runFrom + diane.runSpan).toBeCloseTo(3.5);
    expect(locoWeights(1.4, diane).walk).toBeGreaterThan(0.99);
    expect(locoWeights(3.6, diane).run).toBeGreaterThan(0.99);
    const bijou = gaitsFor({ walk: 1.2, run: 5 });
    expect(bijou.runFrom + bijou.runSpan).toBeCloseTo(2.75);
    let prev = locoWeights(0, bijou);
    for (let s = 0.05; s <= 9; s += 0.05) {
      const w = locoWeights(s, bijou);
      expect(w.idle + w.walk + w.run).toBeCloseTo(1, 9);
      expect(w.idle).toBeLessThanOrEqual(prev.idle + 1e-12);
      expect(w.run).toBeGreaterThanOrEqual(prev.run - 1e-12);
      prev = w;
    }
    // nonsense speeds fall back to something sane
    const bad = gaitsFor({ walk: Number.NaN, run: -1 });
    expect(bad.runFrom).toBeGreaterThan(bad.walkFrom);
    // the people's defaults are unchanged by the generalisation
    expect(HUMAN_GAITS).toEqual({ walkFrom: 0.08, walkSpan: 0.55, runFrom: 2.4, runSpan: 1.5 });
    expect(locoWeights(4.5)).toEqual(locoWeights(4.5, HUMAN_GAITS));
  });

  it('an animal turns its head further than a person', () => {
    expect(ANIMAL_HEAD.yaw).toBeGreaterThan(1.05);
    expect(ANIMAL_HEAD.pitchDown).toBeGreaterThan(0.3);
  });
});

describe('pose solver helpers', () => {
  it('kneePoint keeps the segment lengths, bends toward the pole, clamps out-of-reach targets', () => {
    const root = { x: 0, y: 2, z: 0 };
    const t = { x: 0, y: 0.5, z: 0.6 };
    for (const pole of [
      { x: 0, y: 0, z: 1 },
      { x: 0, y: 0, z: -1 },
    ]) {
      const { knee, end } = kneePoint(root, t, 1, 1.2, pole);
      const d = (a: typeof root, b: typeof root) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      expect(d(root, knee)).toBeCloseTo(1, 6);
      expect(d(knee, end)).toBeCloseTo(1.2, 6);
      expect(d(end, t)).toBeLessThan(1e-6);
      // the knee lies on the pole's side of the root → target line
      const side = (knee.z - root.z) * (t.y - root.y) - (knee.y - root.y) * (t.z - root.z);
      const want = pole.z * (t.y - root.y) - pole.y * (t.z - root.z);
      expect(Math.sign(side)).toBe(Math.sign(want));
    }
    // too far: the limb straightens toward the target; too close: it folds fully
    const far = kneePoint(root, { x: 0, y: -5, z: 0 }, 1, 1.2, { x: 0, y: 0, z: 1 });
    expect(far.end.y).toBeCloseTo(2 - 2.2, 4);
    const near = kneePoint(root, { x: 0, y: 1.99, z: 0 }, 1, 1.2, { x: 0, y: 0, z: 1 });
    expect(Math.hypot(near.end.x, near.end.y - 2, near.end.z)).toBeCloseTo(0.2, 4);
    // degenerate pole (along the line) still gives a finite knee
    const deg = kneePoint(root, { x: 0, y: 0.5, z: 0 }, 1, 1, { x: 0, y: -1, z: 0 });
    expect(Number.isFinite(deg.knee.y) && Number.isFinite(deg.knee.z)).toBe(true);
  });

  it('carriageFor lifts the eyes to the target height (and clamps)', () => {
    const base = { y: 1, z: 0 };
    const eye = { y: 1.5, z: 0.866 }; // 1 m from the base, 30° up
    const up = carriageFor(base, eye, 1 + Math.sin(PI / 4));
    expect(up).toBeCloseTo(PI / 4 - PI / 6, 4);
    expect(carriageFor(base, eye, 1.5)).toBeCloseTo(0, 4);
    expect(carriageFor(base, eye, 99)).toBeLessThanOrEqual(0.6);
    expect(carriageFor(base, eye, -99)).toBeGreaterThanOrEqual(-0.3);
    expect(carriageFor(base, base, 2)).toBe(0);
  });

  it('shotEnvelope rises, decays and ends', () => {
    expect(shotEnvelope(0, 1)).toBe(0);
    expect(shotEnvelope(0.06, 1)).toBeCloseTo(1);
    expect(shotEnvelope(0.5, 1)).toBeGreaterThan(0);
    expect(shotEnvelope(0.5, 1)).toBeLessThan(1);
    expect(shotEnvelope(1, 1)).toBe(0);
    expect(shotEnvelope(Number.NaN, 1)).toBe(0);
  });
});

describe('clips and fallbacks', () => {
  it('the chain ends in idle (no cycles); graze → sniff, sleep → lie, bark → alert', () => {
    for (const c of ANIMAL_CLIPS) {
      let k: AnimalClip | null = c;
      for (let i = 0; i < 12 && k; i++) k = CLIP_FALLBACK[k];
      expect(k).toBeNull();
      expect(resolveAnimalClip(c, ANIMAL_CLIPS)).toBe(c);
      expect(resolveAnimalClip(c, ['idle'])).toBe('idle');
    }
    expect(resolveAnimalClip('graze', ['idle', 'sniff'])).toBe('sniff');
    expect(resolveAnimalClip('sleep', ['idle', 'lie'])).toBe('lie');
    expect(resolveAnimalClip('bark', ['idle', 'alert'])).toBe('alert');
    expect(resolveAnimalClip('run', ['idle', 'walk'])).toBe('walk');
    expect(resolveAnimalClip('shake', [])).toBe('idle');
    expect([...ONE_SHOTS].sort()).toEqual(['bark', 'shake']);
  });

  it('the stand-in clip map: what each species really has, and what plays for the rest', () => {
    expect(standinSupported('dog')).toEqual(['idle', 'walk', 'run', 'sniff', 'alert', 'sit', 'lie', 'sleep']);
    expect(standinSupported('deer')).toEqual(['idle', 'walk', 'run', 'graze', 'sniff', 'alert', 'lie', 'sleep']);
    // a dog's graze is its sniff (the contract's rule); bark / shake are stand-in looks of their own
    expect(planClip('dog', 'graze')).toBe('sniff');
    expect(planClip('dog', 'bark')).toBe('bark');
    expect(STANDIN_CLIPS.dog.bark!.native).toBe(false);
    expect(STANDIN_CLIPS.dog.shake!.native).toBe(false);
    // a deer has no sit / bark / shake: idle / alert / idle
    expect(planClip('deer', 'sit')).toBe('idle');
    expect(planClip('deer', 'bark')).toBe('alert');
    expect(planClip('deer', 'shake')).toBe('idle');
    for (const sp of ['dog', 'deer'] as const)
      for (const c of ANIMAL_CLIPS) {
        const p = STANDIN_CLIPS[sp][planClip(sp, c)];
        expect(p).toBeTruthy();
        expect(p!.kind).toBe(ONE_SHOTS.has(planClip(sp, c)) ? 'shot' : 'loop');
        if (p!.pose) expect(POSES[sp][p!.pose]).toBeTruthy();
      }
  });
});

// ---- the contract's numbers and the spec table -------------------------------------------------

describe('spec table v0', () => {
  it('LOD and budget numbers match the contract (slow band shared with people)', () => {
    expect(FAUNA_LOD).toMatchObject({ fullRate: 15, slowRate: 40, slowHz: 10, drawLimit: 60, lod1: 15, lod1Ratio: 0.5 });
    // fauna's full-rate band stays 15 m; the people band is 25 m (trailing tour camera), so only slowRate is shared
    expect(FAUNA_LOD.slowRate).toBe(PEOPLE_LOD.slowRate);
    expect(FAUNA_BUDGET).toEqual({ featured: { tris: 8000, drawCalls: 2 } });
  });

  it('has exactly the provisional ids with the contract numbers', () => {
    expect([...FAUNA_SPEC_IDS]).toEqual(['reh.ricke', 'reh.kitz', 'dog.diane', 'dog.bijou']);
    const by = (id: string) => resolveFaunaSpec(id).spec;
    expect(by('reh.ricke')).toMatchObject({ species: 'deer', height: 0.75, length: 1.06, radius: 0.35, headHeight: 0.95, speeds: { walk: 1.2, run: 8 } });
    expect(by('reh.kitz')).toMatchObject({ species: 'deer', height: 0.6, length: 0.8, radius: 0.28, headHeight: 0.76, speeds: { walk: 1.2, run: 8 } });
    expect(by('dog.diane')).toMatchObject({ species: 'dog', height: 0.58, length: 0.95, radius: 0.3, headHeight: 0.62, speeds: { walk: 1.4, run: 7 } });
    expect(by('dog.bijou')).toMatchObject({ species: 'dog', height: 0.32, length: 0.55, radius: 0.2, headHeight: 0.36, speeds: { walk: 1.2, run: 5 } });
    // both roe wear the CC0 deer (TASK-080: no longer the scaled horse)
    expect(by('reh.ricke').model).toBe('characters.creature.deer');
    expect(by('reh.kitz').model).toBe('characters.creature.deer');
    expect(by('dog.bijou').model).toBe('characters.creature.wolf');
    for (const s of FAUNA_SPECS) expect(s.speeds.run).toBeGreaterThan(s.speeds.walk);
    expect(resolveFaunaSpec('fox.1')).toEqual({ spec: GENERIC_DOG, known: false });
  });

  it('paint: the roe has a white rump and NO spots (both), Diane a liver head and patches', () => {
    const v = (o: Partial<PaintVertex>): PaintVertex => ({ slot: 'Main', bone: 'Torso', fy: 0.8, fz: 0.5, ax: 1, px: 0.3, py: 0.8, pz: 0, ...o });
    for (const id of ['reh.ricke', 'reh.kitz']) {
      const s = resolveFaunaSpec(id).spec;
      expect(s.paint!.some((r) => r.patches !== undefined)).toBe(false); // no spots on the fawn either
      expect(paintColour(s, v({ fz: 0.02, fy: 0.8 }))).toBe(0xece6da); // rump patch
      expect(paintColour(s, v({ fz: 0.05, fy: 0.9, slot: 'Main_Light' }))).toBe(0xece6da);
      for (const bone of ['Tail1', 'Tail2', 'Tail3']) expect(paintColour(s, v({ bone, fz: 0.3 }))).toBe(0xece6da);
      const rump = s.paint!.find((rule) => rule.rump)!;
      const weights = [0.08, 0.12, 0.14, 0.16].map((fz) => paintWeight(rump, v({ fz, fy: 0.82 }), s.seed));
      expect(weights[0]).toBe(1);
      expect(weights[1]).toBeGreaterThan(0.9); // broadside core stays bright
      expect(weights[2]).toBeGreaterThan(0.2);
      expect(weights[2]).toBeLessThan(weights[1]!);
      expect(weights[3]).toBe(0);
      const blended = paintColour(s, v({ fz: 0.14, fy: 0.82 }))!;
      expect(blended).toBeGreaterThan(s.palette.Main!);
      expect(blended).toBeLessThan(0xece6da);
      expect(paintWeight(rump, v({ fz: 0.12, fy: 0.62 }), s.seed)).toBe(0);
      expect(paintColour(s, v({ fz: 0.16, fy: 0.8 }))).toBe(s.palette.Main);
      expect(paintColour(s, v({ fz: 0.05, fy: 0.5 }))).toBe(s.palette.Main);
      expect(paintColour(s, v({}))).toBe(s.palette.Main); // grey flank
      // the belly keeps the slot's pale grey; the throat is a shade paler than the coat, the chin white
      expect(paintColour(s, v({ slot: 'Main_Light', fy: 0.5 }))).toBe(s.palette.Main_Light);
      expect(paintColour(s, v({ slot: 'Main_Light', bone: 'Neck2', fy: 1.1, fz: 0.8 }))).toBe(0x8f8171);
      expect(paintColour(s, v({ slot: 'Main_Light', bone: 'Head', fy: 1.2, fz: 0.95 }))).toBe(0xdcd6ca);
      // every slot of the deer model has its colour (no slot keeps the model's summer brown)
      for (const slot of ['Main', 'Main_Light', 'Main_Dark', 'Hooves', 'Eye_Lighter', 'Eye_Black', 'Eye_White']) expect(s.palette[slot]).toBeTypeOf('number');
      expect(s.hideSlots).toBeUndefined(); // the deer has no mane to hide
    }
    const d = resolveFaunaSpec('dog.diane').spec;
    expect(paintColour(d, v({ bone: 'Head', fy: 1.0 }))).toBe(0x5b3322);
    const flank = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => paintColour(d, v({ fy: 0.7, px: 0.3, py: 0.7, pz: i * 0.13 - 0.6 })));
    expect(new Set(flank).size).toBe(2); // white and liver along the flank
    expect(paintColour(d, v({ slot: 'Nose' }))).toBe(d.palette.Nose);
    for (let i = 0; i < 200; i++) {
      const n = patchNoise(i * 0.37, i * 0.11, -i * 0.23, 7);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(1);
    }
    expect(patchNoise(1.3, 2.1, 0.4, 5)).toBe(patchNoise(1.3, 2.1, 0.4, 5));
  });
});

// ---- the registry (fake bodies) ----------------------------------------------------------------

class FakeAnimal implements AnimalRuntime {
  readonly root = new Group();
  readonly info: Animal['info'];
  readonly ready = Promise.resolve(true);
  readonly name: string;
  readonly keepAlive: boolean;
  readonly specId: string;
  readonly id: string;
  ticks: { rate: string; hidden: boolean }[] = [];
  disposed = false;
  constructor(private readonly a: AnimalFactoryArgs) {
    this.id = a.id;
    this.specId = a.specId;
    this.name = a.opts.name ?? a.specId;
    this.keepAlive = a.opts.keepAlive === true;
    const s = a.spec;
    this.info = { specId: a.specId, length: s.length, height: s.height, radius: s.radius, headHeight: s.headHeight, speeds: s.speeds, clips: ['idle'] };
    this.root.position.set(a.opts.x, a.opts.y, a.opts.z);
  }
  setSpeed(): void {}
  play(): void {}
  face(): void {}
  lookAt(): void {}
  headWorld(out: { x: number; y: number; z: number }): void {
    out.x = this.root.position.x;
    out.y = this.root.position.y + this.info.headHeight;
    out.z = this.root.position.z;
  }
  setEyeShine(): void {}
  setVisible(v: boolean): void {
    this.root.visible = v;
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.a.onDispose(this);
  }
  tick(f: { rate: string; hidden: boolean }): void {
    this.ticks.push({ rate: f.rate, hidden: f.hidden });
    this.root.visible = !f.hidden;
  }
  drawStats() {
    return this.root.visible ? { tris: 2000, calls: 4 } : { tris: 0, calls: 0 };
  }
}

function fakeRegistry() {
  const warn = vi.fn();
  const reg = new FaunaRegistry<FakeAnimal>((a) => new FakeAnimal(a), (x, z) => 100 + x * 0.01 + z * 0.001, warn);
  return { reg, warn };
}

describe('registry', () => {
  it('an unknown spec id is a generic dog with one warning per id', () => {
    const { reg, warn } = fakeRegistry();
    const a = reg.spawn('fox.red', { x: 1, z: 2 });
    const b = reg.spawn('fox.red', { x: 3, z: 4 });
    reg.spawn('boar', { x: 0, z: 0 });
    expect(warn).toHaveBeenCalledTimes(2);
    expect(String(warn.mock.calls[0]![0])).toContain('fox.red');
    expect(a.specId).toBe('fox.red');
    expect(a.info.height).toBe(GENERIC_DOG.height);
    expect(a.info.radius).toBe(GENERIC_DOG.radius);
    expect(a.id).not.toBe(b.id);
    reg.spawn('dog.diane', { x: 0, z: 0 });
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('grounds spawns without y, keeps a given y, guards non-finite x/z, unique ids', () => {
    const { reg, warn } = fakeRegistry();
    const a = reg.spawn('reh.ricke', { x: 100, z: 200 });
    expect(a.root.position.y).toBeCloseTo(100 + 1 + 0.2);
    const b = reg.spawn('reh.ricke', { x: 100, z: 200, y: 7 });
    expect(b.root.position.y).toBe(7);
    const c = reg.spawn('reh.kitz', { x: Number.NaN, z: 3 });
    expect(c.root.position.x).toBe(0);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(new Set([a.id, b.id, c.id]).size).toBe(3);
    expect(reg.specs()).toBe(FAUNA_SPEC_IDS);
  });

  it('get / list / dispose / clear', () => {
    const { reg } = fakeRegistry();
    const a = reg.spawn('dog.diane', { x: 0, z: 0 });
    const b = reg.spawn('dog.bijou', { x: 0, z: 0 });
    expect(reg.get(a.id)).toBe(a);
    expect(reg.list()).toEqual([a, b]);
    a.dispose();
    expect(reg.get(a.id)).toBeUndefined();
    reg.clear();
    expect(b.disposed).toBe(true);
    expect(reg.list()).toEqual([]);
  });

  it('tick runs the distance LOD from the camera; keepAlive ignores it; stats count what is drawn', () => {
    const { reg } = fakeRegistry();
    const near = reg.spawn('dog.diane', { x: 5, z: 0, y: 0 });
    const mid = reg.spawn('dog.bijou', { x: 30, z: 0, y: 0 });
    const far = reg.spawn('reh.ricke', { x: 50, z: 0, y: 0 });
    const gone = reg.spawn('reh.kitz', { x: 80, z: 0, y: 0 });
    const star = reg.spawn('reh.ricke', { x: 100, z: 0, y: 0, keepAlive: true });
    reg.tick(1 / 60, { x: 0, y: 0, z: 0 }, { reducedMotion: false });
    expect(near.ticks[0]).toEqual({ rate: 'full', hidden: false });
    expect(mid.ticks[0]).toEqual({ rate: 'slow', hidden: false });
    expect(far.ticks[0]).toEqual({ rate: 'frozen', hidden: false });
    expect(gone.ticks[0]).toEqual({ rate: 'frozen', hidden: true });
    expect(star.ticks[0]).toEqual({ rate: 'full', hidden: false });
    expect(reg.stats()).toEqual({ count: 5, visible: 4, tris: 8000, drawCalls: 16, lod: { full: 2, slow: 1, frozen: 1, hidden: 1 } });
  });
});

// ---- contract conformance ----------------------------------------------------------------------

describe('contract conformance', () => {
  it('type level: the stand-in is an Animal, the registry a FaunaApi', () => {
    expectTypeOf<StandInAnimal>().toExtend<Animal>();
    expectTypeOf<StandInAnimal>().toExtend<AnimalRuntime>();
    expectTypeOf<FaunaRegistry<StandInAnimal>>().toExtend<FaunaApi>();
    expectTypeOf<FaunaApi['spawn']>().returns.toEqualTypeOf<Animal>();
    expectTypeOf<Animal['info']['clips']>().toEqualTypeOf<readonly AnimalClip[]>();
    expectTypeOf<Parameters<FaunaApi['spawn']>[0]>().toExtend<string>();
    expectTypeOf<'reh.ricke'>().toExtend<Parameters<FaunaApi['spawn']>[0]>();
  });

  it('the handle is usable before the mesh is in; a failed load is a capsule and ready → false', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let fail: (e: unknown) => void = () => {};
    const loader: StandInLoader = { model: () => new Promise((_, rej) => (fail = rej)), peek: () => null };
    const reg = new FaunaRegistry<StandInAnimal>((a) => new StandInAnimal(a.id, a.specId, a.spec, a.opts, loader, a.onDispose), () => 0);
    const a = reg.spawn('reh.ricke', { x: 1, z: 2, yaw: 0.5, name: 'Ricke' });
    expect(a.root.visible).toBe(false);
    expect(a.root.position.toArray()).toEqual([1, 0, 2]);
    expect(a.root.rotation.y).toBeCloseTo(0.5);
    expect(a.info).toMatchObject({ specId: 'reh.ricke', height: 0.75, length: 1.06, radius: 0.35, headHeight: 0.95, speeds: { walk: 1.2, run: 8 } });
    expect(Object.isFrozen(a.info)).toBe(true);
    // headWorld before the body: the root plus the eye height, a little forward
    const h = { x: 0, y: 0, z: 0 };
    a.headWorld(h);
    expect(h.y).toBeCloseTo(0.95);
    // every call works before ready
    a.setSpeed(1.2);
    a.play('graze');
    a.play('bark');
    a.face(-PI / 2);
    a.lookAt({ x: 0, y: 1, z: 0 });
    a.lookAt(null);
    a.setEyeShine(1);
    a.setVisible(true);
    reg.tick(1 / 60, { x: 0, y: 0, z: 0 }, TICK);
    fail(new Error('offline'));
    expect(await a.ready).toBe(false);
    expect(a.state().fallback).toBe(true);
    expect(a.root.visible).toBe(true);
    expect(a.drawStats().calls).toBe(1);
    for (let i = 0; i < 90; i++) reg.tick(1 / 60, { x: 0, y: 0, z: 0 }, TICK);
    expect(a.root.rotation.y).toBeCloseTo(-PI / 2, 2);
    a.dispose();
    expect(reg.list()).toEqual([]);
    expect(a.root.parent).toBeNull();
    warn.mockRestore();
  });

  it('disposed before the model arrives: ready → false, nothing built', async () => {
    let ok: (m: LoadedModel) => void = () => {};
    const loader: StandInLoader = { model: () => new Promise((res) => (ok = res)), peek: () => null };
    const reg = new FaunaRegistry<StandInAnimal>((a) => new StandInAnimal(a.id, a.specId, a.spec, a.opts, loader, a.onDispose), () => 0);
    const a = reg.spawn('dog.diane', { x: 0, z: 0 });
    a.dispose();
    ok(await loadModel('wolf.glb'));
    expect(await a.ready).toBe(false);
    expect(a.bodyRoot).toBeNull();
  });
});

// ---- the stand-in on the real CC0 models (node, no GPU) ----------------------------------------

const models = new Map<string, Promise<LoadedModel>>();
function loadModel(file: string): Promise<LoadedModel> {
  let p = models.get(file);
  if (!p) {
    p = (async () => {
      await MeshoptDecoder.ready;
      const buf = readFileSync(resolve(import.meta.dirname, '../public/assets/models/characters', file));
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);
      const g = await loader.parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, '');
      return { scene: g.scene, animations: g.animations };
    })();
    models.set(file, p);
  }
  return p;
}

async function realRegistry() {
  const loaded = new Map<string, LoadedModel>([
    ['characters.creature.wolf', await loadModel('wolf.glb')],
    ['characters.creature.deer', await loadModel('deer.glb')],
  ]);
  const loader: StandInLoader = { model: async (id) => loaded.get(id)!, peek: (id) => loaded.get(id) ?? null };
  return new FaunaRegistry<StandInAnimal>((a) => new StandInAnimal(a.id, a.specId, a.spec, a.opts, loader, a.onDispose), () => 0);
}

const run = (reg: FaunaRegistry<StandInAnimal>, s: number, cam = { x: 0, y: 1.6, z: 4 }) => {
  for (let i = 0; i < Math.round(s * 60); i++) reg.tick(1 / 60, cam, TICK);
};

it('dithers tour dogs at the third-person lens and draws them whole in other views', async () => {
  const reg = await realRegistry();
  const dog = reg.spawn('dog.diane', { x: 1.25, z: 0, keepAlive: true });
  const fawn = reg.spawn('reh.kitz', { x: 0, z: 0, keepAlive: true });
  await Promise.all([dog.ready, fawn.ready]);
  const lens = { x: 0, y: 0.3, z: 0 };
  const env = { reducedMotion: true, thirdPersonChest: { x: 0, y: 0.8, z: -5 } };
  const materials: MeshStandardMaterial[] = [];
  dog.root.traverse((object) => {
    const mesh = object as SkinnedMesh;
    if (mesh.isSkinnedMesh && mesh.visible && !Array.isArray(mesh.material)) materials.push(mesh.material as MeshStandardMaterial);
  });
  expect(materials.length).toBeGreaterThan(0);
  run(reg, 0.5, lens);
  reg.tick(0, lens, env);
  expect(materials[0]!.opacity).toBeCloseTo(0.5);
  expect(dog.root.visible).toBe(true);

  dog.root.position.set(0, 0, -2);
  reg.tick(0, lens, env);
  expect(dog.root.visible).toBe(false);
  expect(fawn.root.visible).toBe(true);

  reg.tick(0, lens, TICK);
  expect(dog.root.visible).toBe(true);
  expect(materials[0]!.opacity).toBe(1);

  dog.root.position.set(1.6, 0, 0);
  reg.tick(0, lens, env);
  expect(materials[0]!.opacity).toBe(1);
  reg.clear();
});

/** Skinned vertices of the drawn parts in the animal's root frame, with their dominant bone. */
function verts(a: Animal): { v: Vector3; bone: string }[] {
  a.root.updateMatrixWorld(true);
  const inv = a.root.matrixWorld.clone().invert();
  const out: { v: Vector3; bone: string }[] = [];
  a.root.traverse((o) => {
    const m = o as SkinnedMesh;
    if (!m.isSkinnedMesh || !m.visible) return;
    const pos = m.geometry.getAttribute('position');
    const si = m.geometry.getAttribute('skinIndex');
    const sw = m.geometry.getAttribute('skinWeight');
    for (let i = 0; i < pos.count; i++) {
      const v = m.getVertexPosition(i, new Vector3()).applyMatrix4(m.matrixWorld).applyMatrix4(inv);
      let best = -1;
      let j = 0;
      for (let k = 0; k < 4; k++)
        if (sw.getComponent(i, k) > best) {
          best = sw.getComponent(i, k);
          j = si.getComponent(i, k);
        }
      out.push({ v, bone: m.skeleton.bones[j]!.name });
    }
  });
  return out;
}

const TORSO = /^(Torso\d?|Back)$/;
const PAW = /^(IK|FF)/;
const top = (vs: { v: Vector3; bone: string }[], re: RegExp) => Math.max(...vs.filter((x) => re.test(x.bone)).map((x) => x.v.y));
const low = (vs: { v: Vector3; bone: string }[], re: RegExp) => Math.min(...vs.filter((x) => re.test(x.bone)).map((x) => x.v.y));


it('keeps the real doe rig and bone matrices finite through a two-tick flight', async () => {
  const reg = await realRegistry();
  const deer = createDeer({ op: 'spawn', kind: 'reh', id: 'ricke', x: 0, z: 0, yaw: 0 });
  const doe = reg.spawn('reh.ricke', { x: 0, z: 0, keepAlive: true });
  const player = { x: 0, z: 7, speed: 0, stance: 'stand' as const };
  expect(await doe.ready).toBe(true);
  startleDeer(deer, player);
  try {
    for (let frame = 0; frame < 48; frame++) {
      stepDeerHerd([deer], 1 / 60, { player });
      stepDeerHerd([deer], 1 / 60, { player });
      doe.root.position.set(deer.x, 0, deer.z);
      doe.face(deer.motion.yaw);
      doe.setSpeed(deer.motion.speed);
      for (const dt of [2 / 60, 0]) {
        doe.tick({ ...TICK, dt });
        doe.root.updateMatrixWorld(true);
        doe.root.traverseVisible((object) => {
          assertGpu('deer draw matrix', object.matrixWorld.elements);
          // The imported FBX conversion carries compensating 100×/0.01× local scales.
          assertGpu('deer scale', object.scale.toArray(), 0.001, 200);
          const skin = object as SkinnedMesh;
          if (!skin.isSkinnedMesh) return;
          skin.skeleton.update();
          assertGpu('deer skin matrices', skin.skeleton.boneMatrices!);
          for (const material of Array.isArray(skin.material) ? skin.material : [skin.material]) {
            assertGpu('deer opacity', [material.opacity], 0, 1);
          }
        });
      }
    }
    expect(deer.motion.clip).toBe('run');
    expect(doe.state().weights.run).toBeGreaterThan(0.9);
  } finally {
    reg.clear();
  }
});

describe('stand-in on the rigged Quaternius wolf and deer', () => {
  it('every spec builds at its shoulder height and length, ready → true, measured strides, eyes at the spec height', async () => {
    const reg = await realRegistry();
    for (const id of FAUNA_SPEC_IDS) {
      const a = reg.spawn(id, { x: 0, z: 0 });
      expect(await a.ready).toBe(true);
      run(reg, 1);
      const st = a.state();
      const spec = resolveFaunaSpec(id).spec;
      expect(st.fallback).toBe(false);
      expect(a.info.clips).toEqual(standinSupported(spec.species));
      const vs = verts(a);
      // shoulder: the torso top; feet on the ground; nose to rump along −z (the root faces −z)
      expect(top(vs, TORSO) / spec.height).toBeGreaterThan(0.95);
      expect(top(vs, TORSO) / spec.height).toBeLessThan(1.05);
      expect(Math.abs(low(vs, PAW))).toBeLessThan(0.03 * spec.height);
      const body = vs.filter((x) => !/^(Tail|Ear)/.test(x.bone));
      const nose = Math.min(...body.map((x) => x.v.z));
      const rump = Math.max(...body.map((x) => x.v.z));
      expect((rump - nose) / spec.length).toBeGreaterThan(0.9);
      expect((rump - nose) / spec.length).toBeLessThan(1.12);
      expect(nose).toBeLessThan(0); // the head is forward (−z)
      // the eyes at the spec's eye height (the head carriage), and headWorld agrees
      expect(Math.abs(st.eye.y - spec.headHeight) / spec.headHeight).toBeLessThan(0.07);
      // strides measured from the paws (walk exact; run floored at two body lengths)
      expect(st.stride.measured).toBe(true);
      expect(st.stride.raw.walk).toBeGreaterThan(0.6 * spec.height);
      expect(st.stride.raw.run).toBeGreaterThan(st.stride.raw.walk);
      expect(st.stride.walk).toBe(st.stride.raw.walk);
      expect(st.stride.run).toBeCloseTo(Math.max(st.stride.raw.run, RUN_STRIDE_PER_LENGTH * spec.length), 2);
      // stand-in cost (reported, not budgeted): one draw call per drawn slot
      expect(st.drawCalls).toBe(spec.species === 'dog' ? 4 : 7);
      expect(st.tris).toBeGreaterThan(1500);
    }
    expect(reg.stats().visible).toBe(FAUNA_SPEC_IDS.length);
    reg.clear();
    expect(reg.stats().count).toBe(0);
  });

  it('speed blends idle → walk → run, the paws move, walking overrides the action loops', async () => {
    const reg = await realRegistry();
    const a = reg.spawn('dog.diane', { x: 2, z: 0 });
    await a.ready;
    run(reg, 0.3);
    expect(a.state().weights.idle).toBeGreaterThan(0.95);
    a.setSpeed(1.4);
    run(reg, 0.6);
    expect(a.state().weights.walk).toBeGreaterThan(0.95);
    const paw = a.bodyRoot!.getObjectByName('IKFrontLegL')!;
    const at = () => {
      a.root.updateMatrixWorld(true);
      return a.root.worldToLocal(paw.getWorldPosition(new Vector3()));
    };
    const p0 = at();
    run(reg, 0.2);
    const p1 = at();
    expect(p1.distanceTo(p0)).toBeGreaterThan(0.05);
    a.setSpeed(7);
    run(reg, 0.6);
    expect(a.state().weights.run).toBeGreaterThan(0.95);
    // sitting while running: no pose until it stops
    a.play('sit');
    run(reg, 0.5);
    expect(a.state().weights.pose).toBeLessThan(0.01);
    a.setSpeed(0);
    run(reg, 2);
    expect(a.state().pose).toBe('sit');
    expect(a.state().weights.pose).toBeGreaterThan(0.95);
    a.setSpeed(1.4);
    run(reg, 1.5);
    expect(a.state().weights.pose).toBeLessThan(0.05);
    expect(a.state().clip).toBe('sit');
    // play('walk') ends a looping action and leaves the legs to setSpeed
    a.setSpeed(0);
    a.play('walk');
    run(reg, 1);
    expect(a.state().base).toBe('walk');
    expect(a.state().weights.idle).toBeGreaterThan(0.95);
    // a loop played once ends in idle
    a.play('alert', { loop: false });
    run(reg, 3.5);
    expect(a.state().base).toBe('idle');
    reg.clear();
  });

  it('dog poses against the ground: sit (rump down, front up), lie (belly down), sleep (head down), sniff (nose down ahead of the paws)', async () => {
    const reg = await realRegistry();
    for (const id of ['dog.diane', 'dog.bijou']) {
      const S = resolveFaunaSpec(id).spec.height;
      const a = reg.spawn(id, { x: 0, z: 0 });
      await a.ready;
      run(reg, 0.5);
      const stand = verts(a);
      const standTorso = low(stand, TORSO);
      const check = (clip: AnimalClip) => {
        a.play(clip);
        run(reg, 3);
        expect(a.state().playing).toBe(clip === 'graze' ? 'sniff' : clip);
        const vs = verts(a);
        // nothing sinks into the ground; the paws stay on it
        const lowest = vs.reduce((m, x) => (x.v.y < m.v.y ? x : m));
        expect(lowest.v.y, `${id} ${clip}: ${lowest.bone}`).toBeGreaterThan(-0.06 * S);
        expect(Math.abs(low(vs, PAW))).toBeLessThan(0.05 * S);
        return vs;
      };
      const sit = check('sit');
      const hipsRear = sit.filter((x) => /^(Back|Tail1|BackLeg[LR])$/.test(x.bone));
      expect(Math.min(...hipsRear.map((x) => x.v.y))).toBeLessThan(0.16 * S); // rump on the ground
      expect(top(sit, /^Torso3$/)).toBeGreaterThan(0.9 * S); // chest up
      expect(a.state().eye.y).toBeGreaterThan(0.95 * a.info.headHeight); // looking forward, head up
      const lie = check('lie');
      expect(low(lie, TORSO)).toBeLessThan(0.16 * S);
      expect(low(lie, TORSO)).toBeLessThan(standTorso - 0.3 * S);
      expect(a.state().eye.y).toBeGreaterThan(0.45 * a.info.headHeight); // head up
      check('sleep');
      expect(a.state().eye.y).toBeLessThan(0.4 * a.info.headHeight);
      const sniff = check('sniff');
      const head = sniff.filter((x) => x.bone === 'Head');
      const paws = sniff.filter((x) => /^(IKFrontLeg|FF)[LR]$/.test(x.bone));
      expect(Math.min(...head.map((x) => x.v.y))).toBeLessThan(0.15 * S);
      // the root faces −z: ahead of the forefeet = smaller z
      expect(Math.min(...head.map((x) => x.v.z))).toBeLessThan(Math.min(...paws.map((x) => x.v.z)));
      check('graze'); // a dog's graze is its sniff
      reg.clear();
    }
  });

  it('deer: graze puts the muzzle in the grass ahead of the forefeet; lie folds the legs; alert lifts the head', async () => {
    const reg = await realRegistry();
    for (const id of ['reh.ricke', 'reh.kitz']) {
      const S = resolveFaunaSpec(id).spec.height;
      // This pose depends on animation phase. Give it a seed independent of earlier spawns.
      const a = reg.spawn(id, { x: 0, z: 0, seed: 0 });
      await a.ready;
      run(reg, 1);
      const idleEye = a.state().eye.y;
      a.play('alert');
      run(reg, 1.5);
      expect(a.state().eye.y).toBeGreaterThan(idleEye);
      expect(a.state().head.mode).toBe('alert');
      a.play('graze');
      run(reg, 3);
      let vs = verts(a);
      const head = vs.filter((x) => x.bone === 'Head');
      const fore = vs.filter((x) => /^(IKFrontLeg|FF)[LR]$/.test(x.bone));
      expect(Math.min(...head.map((x) => x.v.y))).toBeLessThan(0.2 * S);
      expect(Math.min(...head.map((x) => x.v.z))).toBeLessThan(Math.min(...fore.map((x) => x.v.z)));
      expect(Math.min(...vs.map((x) => x.v.y))).toBeGreaterThan(-0.06 * S);
      a.play('lie');
      run(reg, 3);
      vs = verts(a);
      expect(low(vs, TORSO)).toBeLessThan(0.16 * S);
      expect(Math.min(...vs.map((x) => x.v.y))).toBeGreaterThan(-0.08 * S);
      // folded legs stay under the body: no hoof sticks out far in front or behind
      const body = vs.filter((x) => TORSO.test(x.bone));
      const legs = vs.filter((x) => /Leg/.test(x.bone));
      expect(Math.min(...legs.map((x) => x.v.z))).toBeGreaterThan(Math.min(...body.map((x) => x.v.z)) - 0.45 * S);
      expect(Math.max(...legs.map((x) => x.v.z))).toBeLessThan(Math.max(...body.map((x) => x.v.z)) + 0.35 * S);
      a.play('sleep');
      run(reg, 3);
      expect(a.state().eye.y).toBeLessThan(0.35 * a.info.headHeight);
      // no sit / bark for a deer: idle / an alert head
      a.play('sit');
      expect(a.state().playing).toBe('idle');
      a.play('bark');
      expect(a.state().playing).toBe('alert');
      reg.clear();
    }
  });

  it('the deer model carries what the roe specs name: the source clips, every palette slot, every shaped bone', async () => {
    const deer = await loadModel('deer.glb');
    const clips = deer.animations.map((a) => a.name);
    for (const names of Object.values(STANDIN_SOURCE)) expect(names.some((n) => clips.includes(n)), names.join('/')).toBe(true);
    const slots = new Set<string>();
    const bones = new Set<string>();
    deer.scene.traverse((o) => {
      const m = o as SkinnedMesh;
      if (m.isSkinnedMesh) slots.add((m.material as { name: string }).name);
      if ((o as { isBone?: boolean }).isBone) bones.add(o.name);
    });
    for (const id of ['reh.ricke', 'reh.kitz']) {
      const s = resolveFaunaSpec(id).spec;
      expect(Object.keys(s.palette).sort()).toEqual([...slots].sort());
      for (const r of s.paint ?? []) {
        for (const slot of r.slots ?? []) expect(slots.has(slot), slot).toBe(true);
        for (const b of r.bones ?? []) expect(bones.has(b), b).toBe(true);
      }
      for (const b of Object.keys(s.shape ?? {})) expect(bones.has(b), b).toBe(true);
    }
    // the bones the overlays and the leg solver look up
    for (const b of ['Body', 'Torso3', 'Neck1', 'Neck2', 'Neck3', 'Head', 'Ear1L', 'Ear1R', 'Tail1', 'FrontUpperLegL', 'FrontLowerLegL', 'BackLegL', 'BackUpperLegL', 'BackLowerLegL', 'IKFrontLegL', 'IKBackLegL']) expect(bones.has(b), b).toBe(true);
  });

  it('roe silhouette (TASK-080): long legs, an upright neck, large ears, no tail to speak of; the fawn smaller with a child’s head', async () => {
    const reg = await realRegistry();
    const measure = async (id: string) => {
      const a = reg.spawn(id, { x: 0, z: 0, seed: 0 });
      await a.ready;
      a.play('alert');
      run(reg, 2);
      const vs = verts(a);
      const S = a.info.height;
      const of = (re: RegExp) => vs.filter((x) => re.test(x.bone));
      const span = (ps: { v: Vector3 }[], k: 'x' | 'y' | 'z') => Math.max(...ps.map((x) => x.v[k])) - Math.min(...ps.map((x) => x.v[k]));
      const head = of(/^Head$/);
      const ears = of(/^Ear/);
      const tail = of(/^Tail/);
      const rest = vs.filter((x) => !/^Tail/.test(x.bone));
      const out = {
        S,
        // the belly's clearance, the poll (top of the skull) and the ear tips, in shoulder heights
        belly: low(vs, TORSO) / S,
        poll: Math.max(...head.map((x) => x.v.y)) / S,
        earTip: Math.max(...ears.map((x) => x.v.y)) / S,
        // the head from the poll to the nose and across the skull, ear length, and how far the tail sticks out behind the body (m)
        headLen: Math.hypot(span(head, 'y'), span(head, 'z')),
        headWide: span(head, 'x'),
        earLen: Math.hypot(span(ears, 'y'), span(ears, 'z')),
        tailOut: Math.max(...tail.map((x) => x.v.z)) - Math.max(...rest.map((x) => x.v.z)),
        // the legs' thickness seen from the side: the cannon bones' depth
        cannon: span(of(/^FrontLowerLeg[LR]$/), 'z'),
      };
      reg.clear();
      return out;
    };
    const doe = await measure('reh.ricke');
    const fawn = await measure('reh.kitz');
    for (const m of [doe, fawn]) {
      expect(m.belly).toBeGreaterThan(0.5); // more leg than body under the back
      expect(m.poll).toBeGreaterThan(1.25); // the head carried well above the withers
      expect(m.earTip).toBeGreaterThan(m.poll + 0.05);
      expect(m.earLen / m.headLen).toBeGreaterThan(0.45); // large ears
      expect(m.tailOut).toBeLessThan(0); // the stump stays inside the outline
      expect(m.cannon / m.S).toBeLessThan(0.12); // slender legs
    }
    // the doe's neck is the longer one; the fawn is smaller with a larger head for its body and a shorter face
    expect(doe.poll).toBeGreaterThan(fawn.poll);
    expect(fawn.S / doe.S).toBeCloseTo(0.8, 2);
    expect(fawn.headLen).toBeLessThan(doe.headLen);
    expect(fawn.headWide / fawn.S).toBeGreaterThan((doe.headWide / doe.S) * 1.08);
    expect(fawn.headLen / fawn.headWide).toBeLessThan(doe.headLen / doe.headWide);
  });

  it('shape: a bone scale per axis shortens the face; the head keeps its size under the longer neck', async () => {
    const reg = await realRegistry();
    const doe = reg.spawn('reh.ricke', { x: 0, z: 0 });
    const fawn = reg.spawn('reh.kitz', { x: 2, z: 0 });
    await Promise.all([doe.ready, fawn.ready]);
    const scale = (a: StandInAnimal, bone: string) => a.bodyRoot!.getObjectByName(bone)!.scale.toArray();
    const neck = scale(doe, 'Neck1')[0]!;
    expect(neck).toBeGreaterThan(1.1);
    expect(scale(doe, 'Neck1')).toEqual([neck, neck, neck]);
    // y runs along the head: the face is a tenth shorter, the skull as wide and deep as the model's
    const head = scale(doe, 'Head');
    expect(head[0]! * neck).toBeCloseTo(1, 6);
    expect(head[1]! * neck).toBeCloseTo(0.9, 6);
    expect(head[2]! * neck).toBeCloseTo(1, 6);
    expect(scale(doe, 'Tail1')[0]).toBeLessThan(0.5);
    const kid = scale(fawn, 'Head');
    expect(kid[0]).toBeGreaterThan(1.05);
    expect(kid[1]! / kid[0]!).toBeLessThan(0.9);
    expect(scale(fawn, 'Neck1')).toEqual([1, 1, 1]);
    reg.clear();
  });

  it('deer graze on straight legs from a level back: no body pose, the withers stay up, the neck swings past a right angle', async () => {
    expect(STANDIN_CLIPS.deer.graze!.pose).toBeUndefined();
    expect(STANDIN_CLIPS.deer.sniff!.pose).toBeUndefined();
    expect(POSES.deer.nose).toBeUndefined();
    // the head turns back against the neck (the face over the grass, not under the chest); the dog's split is as it was
    expect(HEAD_DOWN.deer.split[3]).toBeLessThan(0);
    expect(HEAD_DOWN.deer.split.slice(0, 3).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
    expect(HEAD_DOWN.dog).toEqual({ split: [0.5, 0.25, 0.15, 0.1], start: 1.1, max: 2.0 });
    const reg = await realRegistry();
    for (const id of ['reh.ricke', 'reh.kitz']) {
      const a = reg.spawn(id, { x: 0, z: 0, seed: 0 });
      await a.ready;
      run(reg, 1);
      const S = a.info.height;
      const stand = verts(a);
      const withers = top(stand, TORSO);
      const knee = (vs: { v: Vector3; bone: string }[]) => Math.max(...vs.filter((x) => /^FrontLowerLeg[LR]$/.test(x.bone)).map((x) => x.v.y));
      a.play('graze');
      run(reg, 3);
      const st = a.state();
      expect(st.pose).toBeNull();
      expect(st.weights.pose).toBe(0);
      expect(st.head.down).toBeGreaterThan(Math.PI / 2);
      expect(st.head.down).toBeLessThanOrEqual(HEAD_DOWN.deer.max);
      const vs = verts(a);
      expect(Math.abs(top(vs, TORSO) - withers)).toBeLessThan(0.05 * S);
      expect(Math.abs(knee(vs) - knee(stand))).toBeLessThan(0.03 * S);
      // the muzzle at the grass, the eyes a third of the way up at most
      expect(Math.min(...vs.filter((x) => x.bone === 'Head').map((x) => x.v.y))).toBeLessThan(0.16 * S);
      expect(st.eye.y).toBeLessThan(0.4 * S);
      reg.clear();
    }
  });

  it('deer walk without sliding: a planted hoof drifts less than a tenth of the shoulder height per step', async () => {
    const reg = await realRegistry();
    for (const id of ['reh.ricke', 'reh.kitz']) {
      const a = reg.spawn(id, { x: 0, z: 0, seed: 0 });
      await a.ready;
      const v = a.info.speeds.walk;
      a.setSpeed(v);
      const hooves = ['IKFrontLegL', 'IKFrontLegR', 'IKBackLegL', 'IKBackLegR'].map((n) => a.bodyRoot!.getObjectByName(n)!);
      const dt = 1 / 120;
      const tracks: { y: number; z: number }[][] = hooves.map(() => []);
      const w = new Vector3();
      for (let i = 0; i < 120 * 5; i++) {
        // the caller moves the root (the fauna contract): straight ahead, −z
        a.root.position.z -= v * dt;
        reg.tick(dt, { x: 0, y: 1.6, z: a.root.position.z + 4 }, TICK);
        if (i < 120) continue; // blended in
        a.root.updateMatrixWorld(true);
        hooves.forEach((h, j) => {
          h.getWorldPosition(w);
          tracks[j]!.push({ y: w.y, z: w.z });
        });
      }
      for (const t of tracks) {
        const lo = Math.min(...t.map((p) => p.y));
        const hi = Math.max(...t.map((p) => p.y));
        expect(hi - lo).toBeGreaterThan(0.05 * a.info.height); // it does step
        // planted: within the lowest twentieth of its lift
        const lim = lo + 0.05 * (hi - lo);
        let from: number | null = null;
        let steps = 0;
        let drift = 0;
        for (const p of t) {
          if (p.y <= lim) from ??= p.z;
          else if (from !== null) {
            drift += Math.abs(p.z - from);
            steps++;
            from = null;
          }
        }
        expect(steps).toBeGreaterThan(3);
        expect(drift / steps).toBeLessThan(0.1 * a.info.height);
      }
      reg.clear();
    }
  });

  it('photo framing: the target spheres of content/photo/targets.json hold the standing doe and fawn', async () => {
    const targets = (JSON.parse(readFileSync(resolve(import.meta.dirname, '../content/photo/targets.json'), 'utf8')) as { targets: { id: string; r: number }[] }).targets;
    const reg = await realRegistry();
    for (const id of ['reh.ricke', 'reh.kitz']) {
      const r = targets.find((t) => t.id === id)!.r;
      const a = reg.spawn(id, { x: 0, z: 0, seed: 0 });
      await a.ready;
      let need = 0;
      for (const clip of ['idle', 'alert', 'graze'] as const) {
        a.play(clip);
        run(reg, 3);
        // the photo anchor (animals runtime `centreOf`): the middle of the body, CENTRE_FRAC of the shoulder height up
        for (const x of verts(a)) need = Math.max(need, Math.hypot(x.v.x, x.v.y - CENTRE_FRAC * a.info.height, x.v.z));
      }
      // the sphere is the frame share the photo is judged by: it holds the animal (a nose tip or an ear
      // tip may poke out a few centimetres) and is not much larger than it
      expect(need).toBeLessThan(r * 1.05);
      expect(need).toBeGreaterThan(r * 0.85);
      reg.clear();
    }
  });

  it('one-shots: bark (a stand-in head jerk) and shake play out and hand back to the loop', async () => {
    const reg = await realRegistry();
    const a = reg.spawn('dog.bijou', { x: 0, z: 0 });
    await a.ready;
    a.play('sit');
    run(reg, 2);
    a.play('bark');
    run(reg, 0.1);
    expect(a.state().shot).toBe('bark');
    expect(a.state().substitute).toBe(true);
    expect(a.state().weights.jerk).toBeGreaterThan(0.3);
    run(reg, 0.6);
    expect(a.state().shot).toBeNull();
    expect(a.state().base).toBe('sit');
    expect(a.state().weights.pose).toBeGreaterThan(0.95);
    a.play('shake');
    run(reg, 0.3);
    expect(a.state().shot).toBe('shake');
    run(reg, 1);
    expect(a.state().shot).toBeNull();
    expect(a.state().playing).toBe('sit');
    // a looping one-shot repeats until another clip is asked for
    a.play('bark', { loop: true });
    run(reg, 1.5);
    expect(a.state().shot).toBe('bark');
    a.play('idle');
    expect(a.state().shot).toBeNull();
    reg.clear();
  });

  it('frustum culling stays on: each part has a bound that holds its skinned vertices in every pose', async () => {
    const reg = await realRegistry();
    const v = new Vector3();
    for (const id of FAUNA_SPEC_IDS) {
      const a = reg.spawn(id, { x: 120, z: -40, y: 5, yaw: 1.1 });
      await a.ready;
      const check = () => {
        a.root.updateMatrixWorld(true);
        let parts = 0;
        a.root.traverse((o) => {
          const m = o as SkinnedMesh;
          if (!m.isSkinnedMesh || !m.visible) return;
          parts++;
          expect(m.frustumCulled).toBe(true);
          const sphere = m.boundingSphere!;
          const n = m.geometry.getAttribute('position').count;
          for (let i = 0; i < n; i += 3) {
            m.getVertexPosition(i, v);
            expect(sphere.containsPoint(v)).toBe(true);
          }
        });
        expect(parts).toBeGreaterThan(3);
      };
      const cam = { x: 120, y: 6, z: -36 };
      a.setSpeed(a.info.speeds.run);
      run(reg, 0.7, cam);
      check();
      a.setSpeed(0);
      for (const c of ['alert', 'graze', 'sit', 'lie', 'sleep'] as const) {
        a.play(c);
        run(reg, 2.5, cam);
        check();
      }
      reg.clear();
    }
  });

  it('lookAt turns the head within limits; null = forward; headWorld follows the head', async () => {
    const reg = await realRegistry();
    const a = reg.spawn('reh.ricke', { x: 0, z: 0, yaw: 0 });
    await a.ready;
    run(reg, 0.5);
    const h0 = { x: 0, y: 0, z: 0 };
    a.headWorld(h0);
    expect(h0.z).toBeLessThan(-0.2); // the head is forward (−z)
    // faces −z; a point to the east (+x) is to its right: negative head yaw
    a.lookAt({ x: 3, y: 1, z: -1 });
    run(reg, 1.5);
    expect(a.state().head.yaw).toBeLessThan(-0.4);
    expect(Math.abs(a.state().head.yaw)).toBeLessThanOrEqual(ANIMAL_HEAD.yaw + 1e-6);
    const h1 = { x: 0, y: 0, z: 0 };
    a.headWorld(h1);
    expect(h1.x).toBeGreaterThan(h0.x + 0.03);
    // behind: no owl neck
    a.lookAt({ x: 0, y: 1, z: 5 });
    run(reg, 2);
    expect(Math.abs(a.state().head.yaw)).toBeLessThan(0.05);
    a.lookAt(null);
    run(reg, 1);
    expect(Math.abs(a.state().head.yaw)).toBeLessThan(0.05);
    // the root moves: headWorld moves with it at once
    a.root.position.x += 10;
    const h2 = { x: 0, y: 0, z: 0 };
    a.headWorld(h2);
    expect(h2.x - h0.x).toBeCloseTo(10, 1);
    reg.clear();
  });

  it('distance LOD hides and freezes, keepAlive does not; eye glints; disposal frees what it owns', async () => {
    const reg = await realRegistry();
    const a = reg.spawn('dog.diane', { x: 0, z: -10 });
    const star = reg.spawn('reh.kitz', { x: 0, z: -100, keepAlive: true });
    await Promise.all([a.ready, star.ready]);
    run(reg, 0.2);
    // eye glints: nothing drawn at 0; one extra draw call when on
    const off = a.drawStats();
    a.setEyeShine(1);
    expect(a.drawStats().calls).toBe(off.calls + 1);
    const glint = a.root.getObjectByName('eye-shine') as Mesh;
    expect(glint.visible).toBe(true);
    expect(glint.parent?.name).toBe('Head');
    a.setEyeShine(0);
    expect(glint.visible).toBe(false);
    expect(a.drawStats()).toEqual(off);
    // 70 m: hidden, frozen; the keepAlive kitz 100 m away stays drawn at full rate
    run(reg, 0.1, { x: 0, y: 1.6, z: 60 });
    expect(a.root.visible).toBe(false);
    expect(a.state().lod).toBe('frozen');
    expect(star.root.visible).toBe(true);
    expect(star.state().lod).toBe('full');
    star.setVisible(false);
    run(reg, 0.1);
    expect(star.root.visible).toBe(false);
    star.setVisible(true);
    run(reg, 0.1);
    expect(a.root.visible).toBe(true);
    // disposal: own materials (slot clones, the glint) disposed, the asset's untouched; the painted
    // geometry is shared per spec (kept), the glint's geometry is the animal's (disposed)
    type Disp = { dispose(): void; addEventListener(t: string, f: () => void): void };
    const own = new Set<Disp>();
    const geoOwn = new Set<Disp>();
    a.root.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      own.add(m.material as unknown as Disp);
      if (m.name === 'eye-shine') geoOwn.add(m.geometry as unknown as Disp);
    });
    const wolf = await loadModel('wolf.glb');
    const shared = new Set<Disp>();
    wolf.scene.traverse((o) => {
      const m = o as Mesh;
      if (m.isMesh) shared.add(m.material as unknown as Disp);
    });
    const disposed = new Set<unknown>();
    for (const m of [...own, ...shared, ...geoOwn]) m.addEventListener('dispose', () => disposed.add(m));
    a.dispose();
    for (const m of own) expect(disposed.has(m)).toBe(true);
    for (const m of shared) expect(disposed.has(m)).toBe(false);
    for (const g of geoOwn) expect(disposed.has(g)).toBe(true);
    expect(reg.get(a.id)).toBeUndefined();
    expect(a.bodyRoot).toBeNull();
    a.dispose(); // twice is harmless
    // a second Diane still builds from the shared caches
    const b = reg.spawn('dog.diane', { x: 0, z: 0 });
    expect(await b.ready).toBe(true);
    reg.clear();
  });
});
