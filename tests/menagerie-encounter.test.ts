import { Mesh, PerspectiveCamera, Scene, ShaderMaterial } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameContext } from '../src/core/context';
import { EventBus } from '../src/core/events';
import { createInitialState, deserializeState, GameStateStore } from '../src/core/state';
import { assertGpu } from '../src/render/assertGpu';
import menagerie from '../src/systems/menagerie';

afterEach(() => { menagerie.dispose(); vi.unstubAllGlobals(); });

function pen(slope = 50) {
  vi.stubGlobal('document', { createElement: () => ({ style: {}, remove() {} }) });
  vi.stubGlobal('window', { kq: {} });
  const events = new EventBus();
  const state = new GameStateStore(createInitialState());
  const era = { current: '1789' };
  const position = { x: 0, y: 0, z: 0 };
  const interact = vi.fn(() => false);
  const ctx = {
    state, events, era, scene: new Scene(), camera: new PerspectiveCamera(), loop: { tick: 0, time: 0 }, audio: { unlocked: false },
    settings: { state: { subtitles: false, gentleMode: false } }, t: (key: string) => key,
    ui: { layer: () => ({ append() {} }), hud: { prompt() {} } },
    player: { position, frozen: false, stats: { lanternLit: false, speed: 0 }, stance: 'stand' }, input: { wasPressed: interact, consumePress: interact },
    world: { heightAt: () => 0, surfaceAt: () => 'meadow', collider: { enabled: false, solidAt: () => false }, heightfield: { slopeDeg: () => slope } },
  };
  menagerie.init(ctx as unknown as GameContext);
  const step = () => { ctx.loop.tick++; ctx.loop.time += 1 / 60; menagerie.update(1 / 60); };
  step();
  const hooks = window.kq!.menagerie!;
  const calmed = vi.fn();
  events.on('menagerie:calmed', calmed);
  const flare = (yaw = 0, range = 12) => events.emit('combat:bann', { x: 0, z: 0, yaw, range, angle: 60 });
  const miss = () => { hooks.setState('bird', 'charge'); step(); };
  const load = (snapshot: string) => {
    state.replace(deserializeState(snapshot));
    events.emit('save:loaded', { slot: 'manual' });
  };
  return { scene: ctx.scene, events, state, era, position, calmed, flare, hooks, step, miss, interact, load };
}

describe('menagerie encounters', () => {
  it('only in-era, in-range flares facing the jaguar count; a calmed jaguar stays gone on replay and load', () => {
    const { events, state, era, calmed, hooks, flare } = pen();
    events.emit('menagerie:spawn', { animal: 'jaguar', id: 'cat', x: 0, z: -10 });
    expect(hooks.state()).toMatchObject([{ id: 'cat', state: 'lurk' }]);
    flare(Math.PI);
    flare(0, 1);
    expect(hooks.state()[0]?.state).toBe('lurk');
    era.current = 'today';
    events.emit('era:change', { from: '1789', to: 'today' });
    expect(hooks.state()).toEqual([]);
    flare();
    era.current = '1789';
    events.emit('era:change', { from: 'today', to: '1789' });
    flare(); flare();
    expect(hooks.state()[0]?.state).toBe('retreat');
    expect(calmed).not.toHaveBeenCalled();
    flare();
    expect(calmed.mock.calls).toEqual([[{ animal: 'jaguar', id: 'cat' }]]);
    expect(state.state.systems.menagerie?.calmed).toEqual(['cat']);
    state.replace(JSON.parse(state.toJSON()));
    events.emit('save:loaded', { slot: 'auto' });
    events.emit('menagerie:spawn', { animal: 'jaguar', id: 'cat', x: 0, z: -10 });
    expect(hooks.state()).toEqual([]);
    flare();
    expect(calmed).toHaveBeenCalledTimes(1);
  });

  it('does not carry flares from the discarded timeline into a save made before the encounter', () => {
    const { events, state, calmed, flare, load } = pen();
    events.emit('menagerie:spawn', { animal: 'jaguar', id: 'cat', x: 0, z: -8 });
    const before = state.toJSON();
    flare(); flare();
    load(before);
    flare();
    expect(calmed).not.toHaveBeenCalled();
    flare(); flare();
    expect(calmed.mock.calls).toEqual([[{ animal: 'jaguar', id: 'cat' }]]);
  });

  it('only leads the cassowary home nearby, after three misses in this timeline', () => {
    const { events, state, position, calmed, miss, step, interact, load } = pen();
    events.emit('menagerie:spawn', { animal: 'cassowary', id: 'bird', x: 0, z: -3 });
    const before = state.toJSON();
    miss(); miss();
    load(before);
    miss();
    interact.mockReturnValue(true);
    step();
    expect(calmed).not.toHaveBeenCalled();
    position.z = 15;
    miss(); miss(); step();
    expect(calmed).not.toHaveBeenCalled();
    position.z = 0;
    interact.mockReturnValue(false);
    step();
    expect(calmed).not.toHaveBeenCalled();
    interact.mockReturnValue(true);
    step(); step();
    expect(calmed.mock.calls).toEqual([[{ animal: 'cassowary', id: 'bird' }]]);
    expect(state.state.systems.menagerie?.calmed).toEqual(['bird']);
  });

  it('restores two saved flares even after the jaguar was calmed in discarded play', () => {
    const { events, state, calmed, flare, hooks, load } = pen();
    events.emit('menagerie:spawn', { animal: 'jaguar', id: 'cat', x: 0, z: -8 });
    flare(); flare();
    expect(calmed).not.toHaveBeenCalled();
    const afterTwo = state.toJSON();
    flare();
    expect(hooks.state()).toEqual([]);

    load(afterTwo);
    expect(hooks.state().map((a) => a.id)).toEqual(['cat']);
    flare();
    expect(calmed).toHaveBeenCalledTimes(2);
    expect(calmed).toHaveBeenLastCalledWith({ animal: 'jaguar', id: 'cat' });
    expect(hooks.state()).toEqual([]);
  });

  it('restores partial misses and an earned lead-home action from separate snapshots', () => {
    const { events, state, calmed, miss, step, interact, load } = pen();
    events.emit('menagerie:spawn', { animal: 'cassowary', id: 'bird', x: 0, z: -3 });
    miss(); miss();
    const afterTwo = state.toJSON();
    miss();
    const afterThree = state.toJSON();

    load(afterTwo);
    interact.mockReturnValue(true);
    step();
    expect(calmed).not.toHaveBeenCalled();
    miss(); step();
    expect(calmed).toHaveBeenCalledExactlyOnceWith({ animal: 'cassowary', id: 'bird' });

    load(afterThree);
    step(); step();
    expect(calmed).toHaveBeenCalledTimes(2);
    expect(calmed).toHaveBeenLastCalledWith({ animal: 'cassowary', id: 'bird' });
  });
});

it('keeps the Kasuar rig finite while the charge moves it', () => {
  const { events, hooks, scene, step } = pen(0);
  events.emit('menagerie:spawn', { animal: 'cassowary', id: 'bird', x: 0, z: -13, heading: 0 });
  hooks.setState('bird', 'charge');
  const start = hooks.state()[0]!;
  let movingFrames = 0;
  for (let frame = 0; frame < 16; frame++) {
    step();
    step();
    const bird = hooks.state()[0]!;
    if (bird.state === 'charge' && Math.hypot(bird.x - start.x, bird.z - start.z) > 0.1) movingFrames++;
    for (const dt of [2 / 60, 0]) {
      menagerie.frame(dt);
      scene.updateMatrixWorld(true);
      scene.traverseVisible((object) => {
        assertGpu('Kasuar draw matrix', object.matrixWorld.elements);
        assertGpu('Kasuar scale', object.scale.toArray(), 0.001, 10);
        if (!(object instanceof Mesh) || !(object.material instanceof ShaderMaterial)) return;
        assertGpu('Kasuar alpha', [object.material.opacity, object.material.uniforms.uFade!.value], 0, 1);
      });
    }
  }
  expect(movingFrames).toBeGreaterThan(0);
});
