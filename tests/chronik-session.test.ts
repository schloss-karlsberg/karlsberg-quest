import { Scene, Vector3 } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { loadBundledContent } from '../src/content/db';
import type { GameContext } from '../src/core/context';
import { createInitialState } from '../src/core/state';
import chronik from '../src/systems/chronik';
import { createStorySlice } from '../src/systems/story/engine';
import { explorationSession } from './exploration-fixture';

afterEach(() => {
  chronik.dispose();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function setup() {
  const { events, state, save, era, element } = explorationSession();
  const pressed = vi.fn(() => false);
  const held = vi.fn(() => true);
  const prompt = vi.fn();
  era.set('1793-02');
  save.save('earlier');
  const ring = Object.assign(element(), { querySelector: () => null });
  const template = { content: { firstElementChild: ring } };
  const createElement = document.createElement;
  Object.assign(document, { createElement: (tag: string) => tag === 'template' ? template : createElement(tag) });
  const scene = new Scene();
  const ctx = {
    state, events, save, era, scene, content: loadBundledContent(), params: new URLSearchParams(),
    player: { position: new Vector3(1275, 0, -960), yaw: 0, stats: { lanternLit: false } },
    input: { wasPressed: pressed, isDown: held, wasCancelled: () => false },
    camera: { fov: 55 }, renderer: { domElement: { height: 360 } },
    pause: { paused: false }, settings: { state: { reducedMotion: true } },
    world: { heightAt: () => 0 }, systems: new Map(),
    post: { uniforms: { uDesaturate: { value: 0 } } },
    audio: { createSource3D: () => null, bus: () => null, noise: () => null },
    ui: { layer: element, modals: { count: 0 }, hud: { prompt, subtitle() {} } },
    t: (key: string) => key,
  } as unknown as GameContext;
  chronik.init(ctx);
  return { ctx, events, state, save, scene, pressed, held, prompt };
}

it.each(['load', 'new'] as const)('discards an unfinished echo when replacing the game (%s)', (reason) => {
  const { events, state, save, scene } = setup();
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

it('offers hold to listen at the dam beat after a blocked auto-start without the departure clue', () => {
  const { ctx, events, state, pressed } = setup();
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_10' };
  const start = vi.fn();
  events.on('echo:start', start);
  const listen = () => {
    pressed.mockImplementationOnce(() => true);
    for (let i = 0; i < 120; i++) chronik.update(1 / 60, ctx);
  };
  listen();
  expect(start).toHaveBeenCalledExactlyOnceWith({ id: 'clue.k2.orangerie' });

  // An earlier echo can consume the one automatic attempt on entering the Parterre.
  state.mutable.systems.story.beat = 'k2_11';
  events.emit('echo:play', { id: 'clue.k2.landremont' });
  expect(start).toHaveBeenCalledOnce();
  events.emit('player:caught', { by: 'pack' });
  events.emit('clue:grant', { id: 'clue.k2.orangerie' });

  start.mockClear();
  listen();
  expect(start).toHaveBeenCalledExactlyOnceWith({ id: 'clue.k2.landremont' });
  expect(state.state.inventory.clues).not.toContain('clue.k2.fackeln');
});


it('restores the Taleingang listen prompt after an early release and starts only a full retry', () => {
  const { ctx, events, state, pressed, held, prompt } = setup();
  ctx.era.set('1796');
  ctx.player.position.set(497, 0, -900);
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_2' };
  const start = vi.fn();
  events.on('echo:start', start);
  chronik.frame(0.2, ctx);
  expect(prompt).toHaveBeenLastCalledWith('E', 'chronik.prompt.listen', 'chronik');

  pressed.mockReturnValueOnce(true);
  chronik.update(0.5, ctx);
  chronik.frame(0.01, ctx);
  expect(prompt).toHaveBeenLastCalledWith(null, undefined, 'chronik');
  held.mockReturnValue(false);
  chronik.update(1 / 60, ctx);
  chronik.frame(1 / 60, ctx);
  expect(prompt).toHaveBeenLastCalledWith('E', 'chronik.prompt.listen', 'chronik');
  expect(start).not.toHaveBeenCalled();

  held.mockReturnValue(true);
  pressed.mockReturnValueOnce(true);
  chronik.update(0.6, ctx);
  expect(start).not.toHaveBeenCalled();
  chronik.update(0.35, ctx);
  expect(start).toHaveBeenCalledExactlyOnceWith({ id: 'clue.k4.karren' });
});
