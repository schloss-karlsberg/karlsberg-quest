import { PerspectiveCamera } from 'three';
import { afterEach, vi } from 'vitest';
import type { Era } from '../src/core/era';
import { MemoryStorage, SaveManager } from '../src/core/save';
import { GROUND, GROUND_NAMES } from '../src/data/types';
import { t } from '../src/i18n';
import { DEFAULT_BINDINGS } from '../src/player/input';
import hunt from '../src/systems/hunt';
import quests from '../src/systems/quests';
import type { Beat } from '../src/systems/story/types';
import { classAt } from '../src/world/heightfield';
import { follow as walkMarker, grounds, type Spot } from './campaign-wayfinding-fixture';
import { explorationSession } from './exploration-fixture';
import { loadWorldData } from './world-data';

/**
 * A crouched walker reads the patrol chip: while „Schnüffelt · still“ shows (a nose announces or
 * runs its sniff), it keeps still, as the nose asks. Its own planned stops apply otherwise.
 */
export const follow: typeof walkMarker = (w, from, goal, arrival, onStep, avoid, options = {}) => {
  if (!options.crouch) return walkMarker(w, from, goal, arrival, onStep, avoid, options);
  const planned = options.stop;
  const sniffing = () => (window.kq?.hunt?.sim()?.sniffLeft ?? 0) > 0;
  const stop = {
    get at() { return sniffing() ? 0 : planned?.at ?? Infinity; },
    get seconds() { return sniffing() ? Infinity : planned?.seconds ?? 0; },
  };
  return walkMarker(w, from, goal, arrival, onStep, avoid, { ...options, stop });
};

export function activeHunt(era: Era, extraSet?: string, withInteriors = true) {
  const { element } = explorationSession();
  // Only the HUD presentation is stubbed. Hunt and quest events, lead selection and movement are live.
  vi.stubGlobal('document', {
    ...document,
    body: element(),
    createElement: (tag: string) => Object.assign(element(), { querySelector: () => null }, tag === 'template' ? { content: { firstElementChild: element() } } : tag === 'canvas' ? { getContext: () => null } : {}),
    querySelectorAll: () => [],
  });
  vi.stubGlobal('CSS', { escape: (s: string) => s });
  const w = grounds(era, false, extraSet, withInteriors);
  const ctx = w.interiorContext;
  const terrain = loadWorldData();
  const ground = (x: number, z: number) => classAt(terrain.grid, terrain.ground, x, z);
  Object.assign(w, {
    bounds: () => w.heightfield.bounds,
    look: { snow: 0 },
    coverAt: (x: number, z: number) => ground(x, z) === GROUND.forest ? 1 : 0,
    surfaceAt: (x: number, z: number) => era === 'today' && terrain.pathAt(x, z) > 0.3
      ? 'gravel' : GROUND_NAMES[ground(x, z)] ?? 'meadow',
  });
  const loop = { tick: 0, time: 0 };
  Object.assign(ctx, {
    t, save: new SaveManager(ctx.state, new MemoryStorage(), ctx.events), loop, camera: new PerspectiveCamera(), pause: { paused: false, reasons: new Set() },
    systems: { get: (id: string) => id === 'story' }, audio: { bus: () => null, noise: () => null },
  });
  Object.assign(ctx.data, { paths: terrain.graph });
  Object.assign(ctx.settings.state, { subtitles: false, soundIndicators: false });
  Object.assign(ctx.post.uniforms, { uDesaturate: { value: 0 } });
  Object.assign(ctx.input, { bindings: DEFAULT_BINDINGS, touchMode: false });
  Object.assign(ctx.content, { speakers: new Map() });
  Object.assign(ctx.ui, { layer: element, modals: { count: 0 }, feedback: vi.fn() });
  const hud = ctx.ui.hud;
  let marker: (Spot & { label: string }) | null = null;
  Object.assign(hud, {
    waymark: { el: element(), set: (spec: typeof marker) => { marker = spec; }, frame() {} },
    noticeDock: element(), questBannerDock: element(), stack() {}, dock() {}, setMarker() {},
    busy() {}, acting: () => false, questBannerVisible() {},
  });
  Object.assign(ctx.ui.cards, { claim: () => false, release() {}, soft() {} });
  hunt.init(ctx);
  hunt.update(0);
  let catchAt: Spot | null = null;
  const goalEvent = vi.fn();
  ctx.events.on('hunt:catch-start', () => { catchAt = { x: ctx.player.position.x, z: ctx.player.position.z }; });
  ctx.events.on('hunt:goal', goalEvent);
  const step = () => {
    loop.time += 1 / 60;
    loop.tick++;
    hunt.update(1 / 60);
  };
  return { w, ctx, step, marker: () => marker, caught: () => catchAt, goalEvent };
}

export function authoredPack(beat: Beat) {
  const pack = beat.on?.flatMap((r) => r.do).find((a) => a.do === 'threat' && a.kind === 'pack' && a.active);
  if (pack?.do !== 'threat') throw new Error(`Missing pack in ${beat.id}`);
  return pack;
}

export function cleanUpHuntAfterEach() {
  afterEach(() => {
    hunt.dispose();
    quests.dispose();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
}
