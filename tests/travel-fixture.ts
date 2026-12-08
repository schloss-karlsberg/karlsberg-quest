/** Drive the registered travel system on flat ground; no renderer, audio device or frame clock. */
import { Scene } from 'three';
import { vi } from 'vitest';
import type { GameContext } from '../src/core/context';
import type { Era } from '../src/core/era';
import { EventBus } from '../src/core/events';
import { MemoryStorage, SaveManager } from '../src/core/save';
import { createInitialState, GameStateStore } from '../src/core/state';
import { t } from '../src/i18n';
import { DEFAULT_BINDINGS, type Input } from '../src/player/input';
import { Player } from '../src/player/player';
import travel, { type TravelHooks } from '../src/systems/travel';

export function setupTravel(waterDepth?: (x: number, z: number) => number) {
  const events = new EventBus();
  const state = new GameStateStore(createInitialState());
  const keys = new Set<string>();
  const pauseReasons = new Set<string>();
  const ground = { heightAt: () => 0, slopeDeg: () => 0 };
  const input = {
    wasPressed: vi.fn<(key: string) => boolean>(() => false),
    bindings: { ...DEFAULT_BINDINGS },
    isDown: (key: string) => keys.has(key),
    touchMode: false,
  };
  const player = new Player({
    heightAt: ground.heightAt,
    collide: (x, z) => ({ x, z, hit: false }),
    bounds: () => ({ x0: -3000, x1: 3000, z0: -3000, z1: 3000 }),
    surfaceAt: () => 'meadow', coverAt: () => 0, canFly: () => true, waterDepth,
  }, input as unknown as Input, events);
  player.teleport(-2000, -2000);
  player.writeState(state.mutable.player);
  vi.spyOn(player, 'teleport');
  // Match boot's player restore before the feature systems handle the load event.
  events.on('save:loaded', () => player.readState(state.state.player));
  const heal = vi.fn();
  const vitals = { hp: 15, max: 100 };
  const kq: { travel?: TravelHooks; combat: { sim: () => { p: typeof vitals }; heal(): void } } = {
    combat: { sim: () => ({ p: vitals }), heal },
  };
  vi.stubGlobal('window', { kq });
  const createElement = () => {
    const classes = new Set<string>();
    return {
      dataset: {},
      classList: {
        add: vi.fn(), remove: vi.fn(),
        contains: (name: string) => classes.has(name),
        toggle: vi.fn((name: string, on: boolean) => on ? classes.add(name) : classes.delete(name)),
      },
      textContent: '', append: vi.fn(), remove: vi.fn(), setAttribute: vi.fn(),
    };
  };
  const body = { append: vi.fn<(element: ReturnType<typeof createElement>) => void>() };
  vi.stubGlobal('document', { createElement, head: { append: vi.fn() }, body });
  let frameId = 0;
  const frames = new Map<number, FrameRequestCallback>();
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    frames.set(++frameId, cb);
    return frameId;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  const paint = () => {
    for (const id of [...frames.keys()]) {
      const cb = frames.get(id);
      frames.delete(id);
      cb?.(0);
    }
  };
  const storage = new MemoryStorage();
  const save = new SaveManager(state, storage, events);
  save.capturePlayer = (pose) => player.writeState(pose);
  vi.spyOn(save, 'autosave');
  const loop = { manual: true };
  const era = { current: 'today' as Era };
  const shift = (to: Era) => {
    const from = era.current;
    era.current = state.mutable.era = to;
    events.emit('era:change', { from, to });
  };
  const cards = { claim: vi.fn(() => true), release: vi.fn(), discardToast: vi.fn<(text: string) => void>() };
  const ctx = {
    events, state, player, loop, save, scene: new Scene(), era, t,
    settings: { state: { reducedMotion: true } }, params: new URLSearchParams(),
    input,
    pause: {
      reasons: pauseReasons,
      push(reason: string) {
        if (pauseReasons.has(reason)) return;
        pauseReasons.add(reason);
        events.emit('game:pause-reason', { reason, active: true });
      },
      pop(reason: string) {
        if (pauseReasons.delete(reason)) events.emit('game:pause-reason', { reason, active: false });
      },
    },
    ui: { add: vi.fn(), toast: vi.fn(), cards, modals: { count: 0 }, hud: {} },
    audio: { bus: () => null, noise: () => null }, post: { uniforms: { uShift: { value: 0 } } },
    quality: { hold: vi.fn() },
    world: {
      heightfields: { '1789': ground, '2025': ground }, heightAt: ground.heightAt,
      surfaceAt: () => 'meadow', collider: { footprintAt: () => -1 }, forest: { invalidate: vi.fn() },
    },
  } as unknown as GameContext;
  travel.init(ctx);
  const step = (dt = 1 / 60) => travel.update(dt, ctx);
  step();
  return { hooks: kq.travel!, events, player, keys, step, state, pauseReasons, save, storage, loop, heal, vitals, body, input, shift, cards, paint, ui: ctx.ui, ctx };
}

export function disposeTravel(): void {
  travel.dispose();
  vi.unstubAllGlobals();
}
