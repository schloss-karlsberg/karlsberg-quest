import { createStorySlice } from '../src/systems/story/engine';
import tour from '../content/story/00-tour.story.json';
import { AnimalsRuntime, type AnimalsBus } from '../src/systems/animals/runtime';
import { toRequest } from '../src/systems/animals/types';
import chapter from '../content/story/01-kapitel-1.story.json';
import { loadPalaceData } from './interiors-fixture';
import { Group, type Mesh, type MeshBasicMaterial, PerspectiveCamera, type RingGeometry, Scene, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LoadedModel } from '../src/assets/loader';
import type { GameContext } from '../src/core/context';
import { EventBus, type GameEvents } from '../src/core/events';
import { createInitialState, GameStateStore } from '../src/core/state';
import forage from '../src/systems/forage';
import { NUT, THROW } from '../src/systems/forage/logic';
import type { StoryFile } from '../src/systems/story/types';
import npc from '../src/systems/npc';
import people from '../src/systems/people';
import { createProgressionSlice } from '../src/systems/progression/logic';
import { FootprintCollider } from '../src/world/collision';
import { inputSurface, PLAYER_DT } from './player-fixture';
import { stubSetPieceDom } from './set-piece-dom';

vi.mock('../src/systems/npc/ui', () => ({ ConversationView: class { close() {} tick() {} } }));

function setup(collider = new FootprintCollider([]), trunkZ?: number) {
  const { input } = inputSurface();
  const dom = stubSetPieceDom();
  const events = new EventBus();
  const state = new GameStateStore(createInitialState());
  const pack = state.slice('progression', createProgressionSlice).inventory;
  pack[NUT] = 3;
  events.on('item:take', ({ item, count = 1, receipt }) => {
    if (item !== NUT || !receipt || pack[NUT]! < count) return;
    pack[NUT]! -= count;
    receipt.amount = count;
  });
  const stopCombatAim = events.on('combat:aim', ({ receipt }) => Object.assign(receipt, { found: true, x: THROW.handRight, y: 1, z: -5 }));
  const impacts: GameEvents['forage:impact'][] = [];
  const dock = vi.fn();
  events.on('forage:impact', (hit) => impacts.push(hit));
  const ctx = {
    events, state, input, params: new URLSearchParams(),
    content: { clues: new Set() },
    player: { position: new Vector3(), yaw: 0, stance: 'stand' },
    scene: new Scene(), camera: new PerspectiveCamera(), renderer: { domElement: { height: 360 } },
    assets: { peek: () => ({ scene: new Group(), animations: [] }) },
    loop: { requestRender() {} },
    era: { current: '1789' },
    audio: { bus: () => null },
    quality: { level: 'high', listeners: [] },
    settings: { state: { reducedMotion: true } },
    save: { autosave: vi.fn() },
    world: {
      heightAt: () => 0, surfaceAt: () => 'meadow', collider, nature: {},
      forest: {
        trunksNear: (_x: number, _z: number, _r: number, visit: (x: number, z: number, r: number, top: number) => void) => {
          if (trunkZ !== undefined) visit(THROW.handRight, trunkZ, 0.3, 3);
        },
      },
    },
    ui: { layer: () => dom.body, modals: { count: 0 }, hud: { dock } },
  } as unknown as GameContext;
  forage.init(ctx);
  forage.frame();
  const step = (frames = 1) => {
    for (let i = 0; i < frames; i++) {
      forage.update(PLAYER_DT);
      input.endStep();
    }
  };
  return { ctx, events, input, impacts, dock, step, stopCombatAim, hooks: window.kq!.forage! };
}

afterEach(() => {
  forage.dispose();
  npc.dispose();
  people.dispose();
  vi.unstubAllGlobals();
});

it.each(['fire', 'fight', 'chase'] as const)('waits with the staff tutorial during %s', (hazard) => {
  const { ctx, events, step } = setup();
  const toast = vi.fn();
  ctx.ui.toast = toast;
  const story = createStorySlice();
  ctx.state.mutable.systems.story = story;
  let action = hazard !== 'fire';
  Object.defineProperty(ctx.ui.hud, 'inAction', { get: () => action });
  if (hazard === 'fire') {
    Object.assign(ctx.era, { current: '1793-07' });
    story.threats.fire = { kind: 'fire', active: true };
  }
  events.emit('equip:change', { slot: 'weapon', item: 'item.stab.silber' });
  step(1200);
  expect(toast).not.toHaveBeenCalled();
  delete story.threats.fire;
  action = false;
  step(1200);
  expect(toast).toHaveBeenCalledOnce();
});

describe('forage projectile collision', () => {
  it('lands a direct throw short of the doe during the actual tour stop', () => {
    const s = setup();
    s.stopCombatAim();
    Object.assign(s.ctx.era, { current: 'today' });
    Object.assign(s.ctx, { tourCrowd: {} });
    const chapter = tour as StoryFile;
    const stop = chapter.beats.find((beat) => beat.id === 't10')!;
    const approach = chapter.beats.find((beat) => beat.id === 't9')!;
    const visitors = new AnimalsRuntime({
      bus: s.events as unknown as AnimalsBus,
      fauna: () => undefined,
      world: {
        era: () => s.ctx.era.current,
        heightAt: () => 0,
        protectTourDeer: () => stop.id === 't10',
        player: () => ({ ...s.ctx.player.position, speed: 0, stance: 'crouch' }),
      },
      load: () => null,
      save: () => {},
    });
    for (const action of approach.enter ?? []) {
      if (action.do !== 'animal' || action.op !== 'spawn') continue;
      const request = toRequest(action);
      if (request) visitors.request(request);
    }
    const doe = visitors.deer.find((deer) => deer.id === 'ricke')!;
    const fled = vi.fn();
    const heard = vi.fn();
    s.events.on('animal:fled', fled);
    s.events.on('animal:heard', heard);
    s.ctx.player.stance = 'crouch';
    s.ctx.player.position.set(doe.x, 0, doe.z + 9);
    s.ctx.camera.position.set(doe.x, 1.1, doe.z + 9);
    s.ctx.camera.lookAt(doe.x, 0.65, doe.z);
    s.ctx.camera.updateMatrixWorld();
    expect(s.hooks.throw()).toBe(true);
    for (let frame = 0; frame < 120; frame++) {
      s.step();
      visitors.update(PLAYER_DT);
    }
    expect(s.impacts).toEqual([expect.objectContaining({ on: 'ground' })]);
    expect(Math.hypot(s.impacts[0]!.x - doe.x, s.impacts[0]!.z - doe.z)).toBeGreaterThan(0.9);
    expect(heard).toHaveBeenCalledWith(expect.objectContaining({ id: 'ricke' }));
    expect(fled).not.toHaveBeenCalled();
  });

  it.each([
    [5, 0, 1.0, true],
    [10, 0, 1.3, true],
    [10, 0.7, 0.3, false],
    [5, 0.7, 1.3, false],
    [8, 0, 2.1, false],
  ] as const)('aims at a watcher %s m away with offset %s m and height %s m (hit: %s)', (distance, offset, height, hit) => {
    const s = setup();
    s.stopCombatAim();
    npc.init(s.ctx);
    s.events.emit('npc:spawn', { npc: 'gardist', x: 0, z: -distance, watch: { fov: 70, range: 14 } });
    // Aim down a real camera ray, with the hand to its right as in game.
    s.ctx.camera.position.set(0, 1.65, 0);
    s.ctx.camera.lookAt(offset, height, -distance);
    s.ctx.camera.updateMatrixWorld();
    npc.frame(0.1);
    expect(s.hooks.throw()).toBe(true);
    s.step(120);
    expect(s.impacts).toHaveLength(1);
    expect(s.impacts[0]).toMatchObject(hit ? { on: 'body', npc: 'gardist' } : { on: 'ground' });
  });

  it('aims past a loading watcher and only blocks a chestnut once its body is drawn', async () => {
    const s = setup();
    let resolveModel!: (loaded: LoadedModel) => void;
    const model = new Promise<LoadedModel>((resolve) => { resolveModel = resolve; });
    s.ctx.assets.peek = () => null;
    s.ctx.assets.model = () => model;
    npc.init(s.ctx);
    const x = THROW.handRight;
    s.ctx.camera.position.set(x, 1.2, 0);
    s.ctx.camera.lookAt(x, 1, -5);
    s.ctx.camera.updateMatrixWorld();
    s.events.emit('npc:spawn', { npc: 'gardist', x, z: -4, watch: { fov: 70, range: 14 } });
    npc.frame(0.1);

    expect.soft(s.hooks.aim().to).toEqual({ x, y: 1, z: -5 });
    expect(s.hooks.throw()).toBe(true);
    s.step(120);
    expect.soft(s.impacts).toEqual([expect.objectContaining({ on: 'ground' })]);

    resolveModel({ scene: new Group(), animations: [] });
    await model;
    npc.frame(0.1);
    expect(s.hooks.aim().to.z).toBeCloseTo(-3.64);
    expect(s.hooks.throw()).toBe(true);
    s.step(120);
    expect(s.impacts[1]).toMatchObject({ on: 'body', npc: 'gardist' });
  });

  it('uses the live bound body for aim and flight as it is shown and hidden', () => {
    const s = setup();
    const x = THROW.handRight;
    people.init(s.ctx);
    const person = s.ctx.people!.spawn('extra.1', { x, z: -4, speaker: 'gardist' });
    npc.init(s.ctx);
    s.events.emit('npc:spawn', { npc: 'gardist', x: x + 8, z: -4, watch: { fov: 70, range: 14 } });
    npc.frame(0.1);
    s.ctx.camera.position.set(x, 1.2, 0);
    s.ctx.camera.lookAt(x, 1, -5);
    s.ctx.camera.updateMatrixWorld();

    expect(s.hooks.aim().to.z).toBeCloseTo(-3.64);
    expect(s.hooks.throw()).toBe(true);
    s.step(120);
    expect(s.impacts[0]).toMatchObject({ on: 'body', npc: 'gardist' });

    person.setVisible(false);
    expect.soft(s.hooks.aim().to).toEqual({ x, y: 1, z: -5 });
    expect(s.hooks.throw()).toBe(true);
    s.step(120);
    expect.soft(s.impacts[1]).toMatchObject({ on: 'ground' });
  });

  it('uses a static amber diamond for a watcher and a round ground marker in reduced motion', () => {
    const s = setup();
    s.stopCombatAim();
    npc.init(s.ctx);
    s.events.emit('npc:spawn', { npc: 'gardist', x: 0, z: -10, watch: { fov: 70, range: 14 } });
    const cam = s.ctx.camera;
    cam.position.set(0, 1.65, 0);
    const marker = s.ctx.scene.getObjectByName('chestnut-landing-marker') as Mesh<RingGeometry, MeshBasicMaterial>;
    s.input.simulate('KeyF', true);
    s.step();
    cam.lookAt(0, 1.2, -10);
    cam.updateMatrixWorld();
    npc.frame(0.1);
    forage.frame();
    expect(marker.visible).toBe(true);
    expect(marker.geometry.parameters.thetaSegments).toBe(4);
    expect(marker.position.y).toBeGreaterThan(1);
    expect(marker.scale.x).toBe(1);
    const amber = marker.material.color.clone();
    cam.lookAt(2, 0, -10);
    cam.updateMatrixWorld();
    forage.frame();
    expect(marker.geometry.parameters.thetaSegments).toBe(28);
    expect(marker.material.color.equals(amber)).toBe(false);
    expect(marker.position.y).toBeCloseTo(THROW.radius + 0.06);
  });

  it('hits Liese at her placed body on the real Bleiche terrain', () => {
    const s = setup();
    const { h1789 } = loadPalaceData();
    s.ctx.world.heightAt = (x, z) => h1789.heightAt(x, z);
    s.stopCombatAim();
    npc.init(s.ctx);
    const placement = (chapter as StoryFile).beats.find((b) => b.id === 'k1_0b')!.enter!.find((a) => 'npc' in a && a.npc === 'liese' && a.do === 'npc')!;
    if (placement.do !== 'npc' || placement.op !== 'spawn' || placement.x === undefined || placement.z === undefined) throw new Error('Expected the Bleiche placement');
    const { x, z } = placement;
    s.events.emit('npc:spawn', { ...placement, npc: 'liese', x, z });
    const px = 996.8;
    const pz = -865.4;
    const floor = s.ctx.world.heightAt(x, z);
    s.ctx.player.position.set(px, s.ctx.world.heightAt(px, pz), pz);
    s.ctx.player.stance = 'crouch';
    s.ctx.player.yaw = Math.atan2(px - x!, pz - z!);
    s.ctx.camera.position.copy(s.ctx.player.position);
    s.ctx.camera.position.y += 0.9;
    s.ctx.camera.lookAt(x!, floor + 1, z!);
    s.ctx.camera.updateMatrixWorld();
    npc.frame(0.1);
    // A nearby combat target in the same direction cannot steal a crosshair hit.
    s.events.on('combat:aim', ({ receipt }) => Object.assign(receipt, {
      found: true, x: x + 2, y: floor + 1, z: z - 2,
    }));
    expect(s.hooks.aim().to).toMatchObject({ x: expect.closeTo(x - 0.31, 1), y: expect.closeTo(floor + 1, 0) });
    expect(s.hooks.throw()).toBe(true);
    s.step(120);
    expect(s.impacts).toEqual([expect.objectContaining({ on: 'body', npc: 'liese' })]);
  });

  it.each([false, true])('lets a nut leave a wall edge in either polygon winding (%s reversed)', (reverse) => {
    const at = -THROW.handFwd;
    const ring: [number, number][] = [[-1, at], [1, at], [1, at + 1], [-1, at + 1]];
    if (reverse) ring.reverse();
    const collider = new FootprintCollider([ring]);
    const s = setup(collider);
    expect(collider.footprintEntry(0, at, 0, at + 0.3)).toBe(0);
    expect(s.hooks.throw()).toBe(true);
    s.step(120);
    expect(s.impacts).toEqual([expect.objectContaining({ on: 'ground' })]);
  });

  it.each([
    { wallZ: -0.46, trunkZ: undefined, on: 'wall', z: -0.46 },
    { wallZ: undefined, trunkZ: -0.83, on: 'wood', z: -0.46 },
    { wallZ: -0.51, trunkZ: undefined, on: 'body', z: -0.49 },
  ])('hits $on first when the same flight step also reaches another collider', ({ wallZ, trunkZ, on, z }) => {
    const collider = new FootprintCollider(wallZ === undefined ? [] : [[[-1, wallZ], [1, wallZ], [1, wallZ - 1], [-1, wallZ - 1]]]);
    const s = setup(collider, trunkZ);
    npc.init(s.ctx);
    s.events.emit('npc:spawn', { npc: 'gardist', x: THROW.handRight, z: -0.92, watch: { fov: 70, range: 14 } });
    npc.frame(0.1);

    expect(s.hooks.throw()).toBe(true);
    s.step(1);
    expect(s.impacts).toHaveLength(1);
    expect(s.impacts[0]).toMatchObject({ on, z: expect.closeTo(z, 5) });
    expect(s.impacts[0]?.npc).toBe(on === 'body' ? 'gardist' : undefined);
    s.step(90);
    expect(s.impacts).toHaveLength(1);
  });
});

describe('forage throw input', () => {
  it('updates a visible throw hint when auto touch mode activates after pickup', () => {
    const s = setup();
    const hint = s.dock.mock.calls.find(([, , order]) => order === 44)![1] as HTMLElement;
    s.events.emit('item:pickup', { item: NUT, count: 1, total: 3, reason: 'pickup' });
    expect(hint.textContent).toContain('F drücken');
    s.input.touchMode = true;
    forage.frame();
    expect(hint.textContent).toContain('Tippe auf die Kastanie');
    s.input.touchMode = false;
    forage.frame();
    expect(hint.textContent).toContain('F drücken');
  });

  it('cancels a held F aim when another input owner mutes throw', () => {
    const s = setup();
    s.input.simulate('KeyF', true);
    s.step();
    expect(s.hooks.state()).toMatchObject({ holding: true, thrown: 0 });
    s.input.muted.add('throw');
    s.step();
    expect(s.hooks.state()).toMatchObject({ holding: false, thrown: 0, nuts: 3 });
    s.input.muted.delete('throw');
    s.input.simulate('KeyF', false);
    s.step();
    expect(s.hooks.state()).toMatchObject({ holding: false, thrown: 0, nuts: 3 });
  });

  it.each([
    { scenario: 'executes a buffered touch throw when the cooldown ends', muted: false, thrown: 2, nuts: 1 },
    { scenario: 'drops a buffered touch throw after a brief mute', muted: true, thrown: 1, nuts: 2 },
  ])('$scenario', ({ muted, thrown, nuts }) => {
    const s = setup();
    const tap = () => {
      s.input.press('throw', true);
      s.input.press('throw', false);
      s.step();
    };
    tap();
    s.step(20);
    tap();
    expect(s.hooks.state()).toMatchObject({ thrown: 1, nuts: 2 });
    if (muted) s.input.muted.add('throw');
    s.step();
    s.input.muted.delete('throw');
    s.step(30);
    expect(s.hooks.state()).toMatchObject({ thrown, nuts });
  });
});
