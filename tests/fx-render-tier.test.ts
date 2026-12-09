import { Mesh, ShaderMaterial, Scene, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameContext } from '../src/core/context';
import { EventBus } from '../src/core/events';
import { type GraphicsLevel, MemoryStorage, SettingsStore } from '../src/core/save';
import { createInitialState, GameStateStore } from '../src/core/state';
import { createStorySlice } from '../src/systems/story/engine';
import type { MeterAction, StoryFile } from '../src/systems/story/types';
import july from '../content/story/03-kapitel-3.story.json';
import catalogue from '../public/data/palace/rooms.json';
import fx from '../src/systems/fx';
import { PULSE_RADIUS } from '../src/systems/fx/scan/pulse';
import { eraPrewarm } from '../src/systems/fx/shift/prewarm';

const { caption } = vi.hoisted(() => ({ caption: vi.fn() }));
vi.mock('../src/systems/fx/ui', () => ({ FxUI: class {
  caption = caption;
  setGauge = () => {};
  setSmokeHint = () => {};
  dispose() {}
} }));

function setup(saved: GraphicsLevel | undefined, override: GraphicsLevel | null, params = '', fallback: GraphicsLevel = 'high') {
  const scene = new Scene();
  const events = new EventBus();
  const settings = new SettingsStore(new MemoryStorage());
  settings.update(s => { s.graphics = saved; });
  const quality = { override, get level() { return this.override ?? settings.state.graphics ?? fallback; } };
  const ctx = {
    params: new URLSearchParams(params), events, settings, quality, scene,
    renderer: { getContext: () => ({ getExtension: () => null, getParameter: () => 'software' }) },
    data: { footprints: { buildings: [] }, rooms: catalogue.rooms },
    era: { current: '1793-07' },
    world: {
      heightfield: { heightAt: () => 0 },
      palace: { material: new ShaderMaterial(), uniforms: { uChar: { value: 0 } } },
      look: { glow: { color: 0, intensity: 0 } },
    },
    state: new GameStateStore(createInitialState()),
    audio: { bus: () => null, onUnlock: () => {} }, player: { position: new Vector3() },
  };
  fx.init(ctx as unknown as GameContext);
  function scan() {
    events.emit('scan:mode', { mode: 2 });
    const pulse = scene.children.find((m): m is Mesh => m instanceof Mesh && m.geometry.hasAttribute('aRelief'));
    return pulse?.geometry.getAttribute('position').count;
  }
  return { settings, events, quality, scan, state: ctx.state };
}

afterEach(() => {
  fx.dispose();
  caption.mockClear();
  eraPrewarm.remove('fx.ambient');
});

describe('scan density follows the effective graphics tier', () => {
  const coarseCount = (Math.ceil(PULSE_RADIUS * 2 / 3) + 1) ** 2;
  const fullCount = (PULSE_RADIUS + 1) ** 2;

  it('uses a low session override over saved high and switches back after an explicit graphics choice', () => {
    const { quality, scan, events, settings } = setup('high', 'low');
    expect(scan()).toBe(coarseCount);
    expect(settings.state.graphics).toBe('high');
    quality.override = null;
    settings.update(s => { s.graphics = 'medium'; });
    events.emit('settings:change', { key: 'graphics' });
    expect(scan()).toBe(fullCount);
    settings.update(s => { s.graphics = 'low'; });
    events.emit('settings:change', { key: 'graphics' });
    expect(scan()).toBe(coarseCount);
  });

  it('honours an explicit FX tier at startup', () => {
    expect(setup('low', 'low', 'fxq=high').scan()).toBe(fullCount);
  });

  it('uses the low device fallback when there are no saved settings', () => {
    expect(setup(undefined, null, '', 'low').scan()).toBe(coarseCount);
  });
});

it('starts the palace fire with the shipped smoke beat instead of the July arrival', () => {
  const { events, state } = setup('low', 'low');
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: july.chapter, beat: 'k3_1' };
  const rooms = vi.fn();
  events.on('fire:room', rooms);
  events.emit('era:change', { from: 'today', to: '1793-07' });
  expect(rooms).not.toHaveBeenCalled();
  expect(caption).not.toHaveBeenCalled();

  const smoke = (july as StoryFile).beats.find((beat) => beat.id === 'k3_3')!.enter!
    .find((action): action is MeterAction => action.do === 'meter' && action.id === 'smoke')!;
  events.emit('threat:configure', { kind: 'fire', active: true, seconds: smoke.seconds });
  expect(caption).toHaveBeenCalledWith('fx.cap.fire', 2, 3500);
});
