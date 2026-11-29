import { Scene, Vector3 } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { loadBundledContent } from '../src/content/db';
import type { GameContext } from '../src/core/context';
import { createInitialState } from '../src/core/state';
import chronik from '../src/systems/chronik';
import { explorationSession } from './exploration-fixture';

afterEach(() => {
  chronik.dispose();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each(['load', 'new'] as const)('discards an unfinished echo when replacing the game (%s)', (reason) => {
  const { events, state, save, era, element } = explorationSession();
  era.set('1793-02');
  save.save('earlier');
  const template = { content: { firstElementChild: element() } };
  const createElement = document.createElement;
  Object.assign(document, { createElement: (tag: string) => tag === 'template' ? template : createElement(tag) });
  const scene = new Scene();
  const ctx = {
    state, events, era, scene, content: loadBundledContent(), params: new URLSearchParams(),
    player: { position: new Vector3(1275, 0, -960), yaw: 0 },
    world: { heightAt: () => 0 }, systems: new Map(),
    post: { uniforms: { uDesaturate: { value: 0 } } },
    audio: { createSource3D: () => null, bus: () => null, noise: () => null },
    ui: { layer: element, hud: { prompt() {}, subtitle() {} } },
    t: (key: string) => key,
  } as unknown as GameContext;
  chronik.init(ctx);
  const start = vi.fn();
  const end = vi.fn();
  events.on('echo:start', start);
  events.on('echo:end', end);
  events.emit('echo:play', { id: 'clue.k2.landremont' });
  expect(start).toHaveBeenCalledExactlyOnceWith({ id: 'clue.k2.landremont' });
  expect(scene.getObjectByName('chronik-echo')).toBeDefined();

  if (reason === 'load') expect(save.load('earlier')).toBe(true);
  else state.replace(createInitialState(), 'new');

  expect(end).toHaveBeenCalledExactlyOnceWith({ id: 'clue.k2.landremont', aborted: true });
  expect(scene.getObjectByName('chronik-echo')).toBeUndefined();
  expect(state.state.inventory.clues).toEqual([]);
});
