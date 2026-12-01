import { Scene, Vector3 } from 'three';
import { vi } from 'vitest';
import { loadBundledContent } from '../src/content/db';
import type { GameContext } from '../src/core/context';
import type { Input } from '../src/player/input';
import chronik from '../src/systems/chronik';
import { explorationSession } from './exploration-fixture';

export function chronikSession() {
  const { events, state, save, era, element } = explorationSession();
  const pressed = vi.fn<Input['wasPressed']>(() => false);
  const held = vi.fn(() => true);
  const prompt = vi.fn();
  const modals = { count: 0 };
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
    input: { wasPressed: pressed, consumePress: () => true, isDown: held, wasCancelled: () => false },
    camera: { fov: 55 }, renderer: { domElement: { height: 360 } },
    pause: { paused: false }, settings: { state: { reducedMotion: true } },
    world: { heightAt: () => 0, scanMode: 0 }, systems: new Map(),
    post: { uniforms: { uDesaturate: { value: 0 } } },
    audio: { createSource3D: () => null, bus: () => null, noise: () => null },
    ui: { layer: element, toast: vi.fn(), cards: { modal: vi.fn(), hold: vi.fn() }, modals, hud: { prompt, subtitle() { return () => {}; } } },
    t: (key: string) => key,
  } as unknown as GameContext;
  chronik.init(ctx);
  return { ctx, events, state, save, scene, pressed, held, prompt, modals };
}
