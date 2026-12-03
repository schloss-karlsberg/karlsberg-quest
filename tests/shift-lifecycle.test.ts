import { Color, Group, Line, Mesh, PerspectiveCamera, Points, Scene, Vector3, type WebGLRenderer, WebGLRenderTarget } from 'three';
import { WebGLAttributes } from 'three/src/renderers/webgl/WebGLAttributes.js';
import { WebGLBindingStates } from 'three/src/renderers/webgl/WebGLBindingStates.js';
import { WebGLGeometries } from 'three/src/renderers/webgl/WebGLGeometries.js';
import { WebGLInfo } from 'three/src/renderers/webgl/WebGLInfo.js';
import { WebGLObjects } from 'three/src/renderers/webgl/WebGLObjects.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import tour from '../content/story/00-tour.story.json';
import { MemoryStorage, SaveManager } from '../src/core/save';
import { createInitialState, deserializeState, GameStateStore } from '../src/core/state';
import type { GameContext } from '../src/core/context';
import type { Era } from '../src/core/era';
import { EventBus } from '../src/core/events';
import { FreezeGuard } from '../src/core/freeze-guard';
import { SystemRegistry } from '../src/core/systems';
import { SunShadows } from '../src/render/shadows';
import { CameraTakeover, OverrideSlot } from '../src/systems/cinematic/takeover';
import { Quality } from '../src/systems/fx/quality';
import { instantShift } from '../src/systems/fx/shift/instant';
import { ShiftEffect } from '../src/systems/fx/shift/shift';
import { SHIFT_DURATION, SHIFT_DURATION_REDUCED, SHIFT_MID, SHIFT_MID_REDUCED } from '../src/systems/fx/shift/timeline';
import { ShiftWarmer } from '../src/systems/fx/shift/warm';
import type { FxUI } from '../src/systems/fx/ui';
import quelle from '../src/systems/quelle';
import { ARRIVAL_PITCH, arrivalSpot } from '../src/systems/quelle/layout';
import { createStorySlice, runsOnResume, StoryEngine } from '../src/systems/story/engine';
import { HOME } from '../src/systems/story/hub/home';
import type { StoryFile } from '../src/systems/story/types';
import { bindShiftNotices, CardDirector } from '../src/ui/cards';
import { Heightfield } from '../src/world/heightfield';
import { disposalCounts } from './disposal-counts';

function setup(frozen = false) {
  const events = new EventBus();
  const player = { position: new Vector3(), frozen };
  const state = new GameStateStore(createInitialState());
  const meta = state.mutable.meta;
  meta.shifts = 7;
  state.mutable.era = '1789';
  const save = new SaveManager(state, new MemoryStorage(), events);
  const era = { current: '1789' as Era, set(to: Era) { era.current = state.mutable.era = to; } };
  const scene = new Scene();
  const flat = new Heightfield({ cols: 4, rows: 4, cell: 8, x0: -12, z0: -12 }, new Float32Array(16));
  const ctx = {
    events, player, era, scene, audio: {}, state, save,
    camera: new PerspectiveCamera(), renderer: { domElement: { height: 360 } }, settings: { state: { reducedFlash: true } },
    world: {
      palace: { object: new Group(), triangles: 1, setMode: vi.fn(), uniforms: { uRuin: { value: 0 } } },
      forest: { object: new Group() }, heightfields: { '1789': flat, '2025': flat },
    },
    post: { uniforms: { uShift: { value: 0 }, uFlash: { value: new Color() }, uDesaturate: { value: 0 } } },
  };
  const ui = { caption: vi.fn(), setCompass: vi.fn() };
  const effect = new ShiftEffect(ctx as unknown as GameContext, ui as unknown as FxUI, new Quality('low'));
  return { ctx, effect, events, era, player, meta, scene };
}

afterEach(() => vi.restoreAllMocks());

it.each([false, true])('does not write a half-crossed era (reduced motion %s)', async (reduced) => {
  const { effect, ctx, events, era, player, meta } = setup();
  const state = new GameStateStore(createInitialState());
  state.mutable.era = '1789';
  state.mutable.meta.shifts = meta.shifts;
  const storage = new MemoryStorage();
  const save = new SaveManager(state, storage, events);
  save.capturePlayer = (p) => Object.assign(p, { x: player.position.x, z: player.position.z });
  Object.assign(ctx, { save, state });
  era.set = (to) => {
    era.current = state.mutable.era = to;
    save.autosave('era', true);
  };
  events.on('shift:done', () => { player.position.set(100, 10, 200); });
  expect(save.autosave('before-shift', true)).toBe(true);
  const before = save.readRaw();
  const done = effect.start('today', { reduced, reason: 'return' });
  expect(save.flushAutosave('hidden')).toBe(false);
  effect.setTime(reduced ? SHIFT_MID_REDUCED : SHIFT_MID);
  expect(era.current).toBe('today');
  expect(save.flushAutosave('pagehide')).toBe(false);
  expect(save.readRaw()).toBe(before);
  const restored = new GameStateStore(createInitialState());
  expect(new SaveManager(restored, storage).load()).toBe(true);
  expect(restored.state.era).toBe('1789');

  effect.setTime(reduced ? SHIFT_DURATION_REDUCED : SHIFT_DURATION);
  await done;
  expect(save.peek()).toMatchObject({ era: 'today', meta: { shifts: 8 }, player: { x: 100, z: 200 } });
  effect.dispose();
});

it.each([false, true])('discards an outgoing shift on load (already switched: %s)', async (switched) => {
  const { ctx, effect, events, era, player } = setup();
  ctx.state.mutable.era = '1796';
  expect(ctx.save.save('elsewhere')).toBe(true);
  era.set('1789');
  events.on('save:loaded', () => era.set(ctx.state.state.era)); // Boot restores the saved world.
  const done = vi.fn();
  events.on('shift:done', done);
  const crossing = effect.start('today', { reduced: true, reason: 'return' });
  if (switched) effect.setTime(SHIFT_MID_REDUCED);

  expect(ctx.save.load('elsewhere')).toBe(true);
  effect.advance(SHIFT_DURATION_REDUCED);
  expect(era.current).toBe('1796');
  expect(ctx.state.state.meta.shifts).toBe(7);
  expect(player.frozen).toBe(false);
  expect(effect.active).toBe(false);
  expect(ctx.save.held).toBe(false);
  expect(done).not.toHaveBeenCalled();
  await crossing;
  effect.dispose();
});

it('keeps checkpoints held and the second promise pending across chained crossings', async () => {
  const { effect, ctx, events, era } = setup();
  const state = new GameStateStore(createInitialState());
  state.mutable.era = '1789';
  const save = new SaveManager(state, new MemoryStorage(), events);
  Object.assign(ctx, { save, state });
  era.set = (to) => {
    era.current = state.mutable.era = to;
    save.autosave('era', true);
  };
  save.autosave('before-shift', true);
  const secondFinished = vi.fn();
  events.once('shift:done', () => {
    void effect.start('1796', { reduced: true }).then(secondFinished);
  });

  const first = effect.start('today', { reduced: true });
  effect.finish();
  await first;
  expect(secondFinished).not.toHaveBeenCalled();
  expect(save.flushAutosave('pagehide')).toBe(false);
  expect(save.peek()?.era).toBe('1789');
  effect.finish();
  await Promise.resolve();
  expect(secondFinished).toHaveBeenCalledOnce();
  expect(save.peek()?.era).toBe('1796');
  effect.dispose();
});

describe('reduced-motion shift lifecycle', () => {
  it('keeps the outgoing checkpoint until the midpoint and the return arrival have both settled', async () => {
    const { ctx, effect, events } = setup();
    ctx.save.autosave('initial');
    ctx.save.hold('cinematic', true);
    const end = effect.start('today', { reduced: true, reason: 'return' });
    events.on('shift:done', () => { ctx.state.mutable.flags['arrived'] = true; });
    effect.setTime(SHIFT_MID_REDUCED);
    ctx.save.autosave('midpoint');
    ctx.save.hold('cinematic', false);
    expect(ctx.save.peek()?.era).toBe('1789');
    effect.finish();
    await end;
    expect(ctx.save.peek()).toMatchObject({ era: 'today', flags: { arrived: true } });
    expect(ctx.save.held).toBe(false);
    effect.dispose();
  });

  it('switches once at the midpoint and restores movement before announcing completion', async () => {
    const { effect, events, era, player, meta } = setup();
    const phases: unknown[] = [];
    events.onAny((name, payload) => phases.push([name, era.current, player.frozen, meta.shifts, payload]));
    const end = effect.start('today', { reduced: true, reason: 'return' });
    const journey = { from: '1789', to: 'today' };
    expect(phases).toEqual([['shift:begin', '1789', false, 7, { ...journey, reason: 'return' }]]);
    expect(player.frozen).toBe(true);
    effect.advance(SHIFT_MID_REDUCED - 0.01);
    effect.frozen = true;
    effect.advance(SHIFT_DURATION_REDUCED);
    expect(era.current).toBe('1789');
    expect(effect.t).toBeCloseTo(SHIFT_MID_REDUCED - 0.01);
    effect.frozen = false;
    effect.setTime(SHIFT_MID_REDUCED);
    expect(phases[1]).toEqual(['shift:midpoint', 'today', true, 7, { ...journey, reason: 'return' }]);
    expect(effect.holdRadius).toBe(0);
    effect.setTime(0);
    effect.setTime(SHIFT_MID_REDUCED);
    effect.advance(SHIFT_DURATION_REDUCED);
    await end;
    effect.finish();
    expect(phases.slice(2)).toEqual([['shift:done', 'today', false, 8, { ...journey, reason: 'return' }]]);
    expect(effect.active).toBe(false);
    effect.dispose();
  });

  it('finishes an early capture return without counting a player shift or unlocking story movement', async () => {
    const { effect, events, era, player, meta } = setup(true);
    const done = vi.fn();
    events.on('shift:done', done);
    const end = effect.start('today', { reduced: true, reason: 'caught' });
    effect.finish();
    await end;
    expect(done).toHaveBeenCalledExactlyOnceWith({ from: '1789', to: 'today', reason: 'caught' });
    expect(era.current).toBe('today');
    expect(player.frozen).toBe(true);
    expect(meta.shifts).toBe(7);
    effect.dispose();
  });
});

describe('stalled crossings', () => {
  it('does not restore a camera freeze after an interrupted shot gives back control', async () => {
    const { effect, events, era, player } = setup();
    Object.assign(player, { lookLocked: false, yaw: 0, pitch: 0 });
    const takeover = new CameraTakeover({
      slot: new OverrideSlot(() => {}),
      player: player as typeof player & { lookLocked: boolean; yaw: number; pitch: number },
      events, reducedMotion: () => true,
    });
    era.set = (to) => {
      const from = era.current;
      era.current = to;
      events.emit('era:change', { from, to });
    };
    expect(takeover.takeCamera('shot', () => {})).toBe(true);
    const crossing = effect.start('today', { reduced: true });
    effect.finish();
    await crossing;
    expect(player.frozen).toBe(false);
    effect.dispose();
  });

  it('ignores a scrub received after the previous crossing already finished', async () => {
    const { effect, player } = setup();
    effect.frozen = true; // A late debug scrub used to freeze even an idle effect.
    effect.setTime(4);
    const crossing = effect.start('today', { reduced: true });
    effect.advance(SHIFT_DURATION_REDUCED);
    expect(player.frozen).toBe(false);
    await crossing;
    effect.dispose();
  });

  it.each([false, true])('settles after four game seconds without progress (past midpoint: %s)', async (pastMidpoint) => {
    const { ctx, effect, events, era, player, meta } = setup();
    const midpoint = vi.fn();
    const done = vi.fn();
    events.on('shift:midpoint', midpoint);
    events.on('shift:done', done);
    const crossing = effect.start('today', { reduced: true, reason: 'return' });
    effect.tick(3);
    if (pastMidpoint) {
      effect.advance(SHIFT_MID_REDUCED);
      effect.tick(3); // New progress resets the elapsed time.
    }
    expect(player.frozen).toBe(true);
    expect(ctx.save.held).toBe(true);
    effect.tick(1);
    expect(effect.active).toBe(false);
    expect(player.frozen).toBe(false);
    expect(ctx.save.held).toBe(false);
    expect(era.current).toBe('today');
    expect(meta.shifts).toBe(8);
    expect(midpoint).toHaveBeenCalledOnce();
    expect(done).toHaveBeenCalledOnce();
    await crossing;
    effect.dispose();
  });
});

describe('freeze guard beside the system runner', () => {
  // The round 17 lock: fx throws in update mid-crossing, the runner disables it, and the effect's
  // own stall watchdog (fx update) stops with it. The guard is not part of fx.
  function rig(settleListener: boolean) {
    const t = setup();
    const { ctx, effect, events } = t;
    Object.assign(t.player, { lookLocked: false });
    let boom = false;
    const registry = new SystemRegistry();
    registry.registerSystem({
      id: 'fx',
      update(dt) {
        if (boom) throw new Error('fire update broke');
        effect.tick(dt);
        effect.advance(dt);
      },
      holdsFreeze: () => effect.active,
    });
    if (settleListener) events.on('shift:settle', () => effect.active && effect.finish());
    const guard = new FreezeGuard(ctx as unknown as GameContext, registry);
    const step = (seconds: number) => {
      for (let i = 0; i < Math.round(seconds * 60); i++) {
        registry.update(1 / 60, ctx as unknown as GameContext);
        guard.tick(1 / 60);
      }
    };
    return { ...t, registry, guard, step, breakFx: () => (boom = true) };
  }

  it.each([true, false])('ends the crossing and frees the player when fx is disabled mid-shift (fx settle handler: %s)', async (settleListener) => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { ctx, effect, events, era, player, meta, registry, guard, step, breakFx } = rig(settleListener);
    const midpoint = vi.fn();
    const done = vi.fn();
    events.on('shift:midpoint', midpoint);
    events.on('shift:done', done);
    void effect.start('today', { reduced: false, reason: 'key' });
    step(0.5);
    breakFx();
    step(0.1);
    expect(registry.isLive('fx')).toBe(false);
    expect(err).toHaveBeenCalledWith(expect.stringContaining("'fx' threw in update and is disabled"), expect.any(Error));
    expect(player.frozen).toBe(true);
    step(3.3); // 3.9 s since the crossing began: not yet
    expect(player.frozen).toBe(true);
    expect(guard.shifting).toBe(true);
    step(0.2);
    expect(guard.shifting).toBe(false);
    expect(player.frozen).toBe(false);
    expect(era.current).toBe('today');
    expect(ctx.save.held).toBe(false);
    expect(ctx.post.uniforms.uShift.value).toBe(0);
    expect(ctx.world.palace.setMode).toHaveBeenLastCalledWith('hidden');
    expect(meta.shifts).toBe(8);
    expect(midpoint).toHaveBeenCalledOnce();
    expect(done).toHaveBeenCalledOnce();
    expect(effect.active).toBe(!settleListener);
    step(5);
    expect(done).toHaveBeenCalledOnce();
    guard.dispose();
    effect.dispose();
  });

  it.each([false, true])('uses live freeze owners when the effect settles (scene starts mid-shift: %s)', (startsDuringShift) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { ctx, effect, player, registry, guard, step, breakFx } = rig(true);
    Object.assign(ctx, { systems: registry });
    let staged = !startsDuringShift;
    player.frozen = staged;
    registry.registerSystem({ id: 'story', holdsFreeze: () => staged });
    void effect.start('today', { reduced: true });
    step(0.1);
    breakFx();
    staged = startsDuringShift;
    player.frozen = staged;
    step(4);
    expect(guard.shifting).toBe(false);
    expect(player.frozen).toBe(staged);
    guard.dispose();
    effect.dispose();
  });

  it('clears the look lock when its owner fails during a crossing', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { ctx, effect, player, registry, guard, step } = rig(true);
    Object.assign(ctx, { systems: registry });
    const pl = Object.assign(player, { frozen: true, lookLocked: true });
    registry.registerSystem({
      id: 'menagerie',
      update() { throw new Error('knockdown update failed'); },
      holdsFreeze: () => true,
    });

    void effect.start('today', { reduced: true });
    step(0.1);
    expect(pl.frozen).toBe(true);
    effect.finish();
    expect(pl).toMatchObject({ frozen: false, lookLocked: false });
    guard.dispose();
    effect.dispose();
  });

  it('leaves a stalled crossing to the running fx watchdog (one shift:done)', () => {
    const { effect, events, player, step, guard } = rig(true);
    const done = vi.fn();
    events.on('shift:done', done);
    void effect.start('today', { reduced: true, reason: 'key' });
    effect.frozen = true; // the effect clock stops, fx keeps running
    step(3.9);
    expect(player.frozen).toBe(true);
    step(0.2);
    expect(player.frozen).toBe(false);
    expect(done).toHaveBeenCalledOnce();
    expect(guard.shifting).toBe(false);
    guard.dispose();
    effect.dispose();
  });

  it.each([
    ['the disabled system held it', { held: true }, false],
    ['the disabled system did not hold it', { held: false }, true],
    ['another live system still holds it', { held: true, other: true }, true],
    ['a cinematic still holds the camera', { held: true, camera: 'k2-cut' }, true],
  ] as const)('releases a freeze only when %s', (_label, o, stillFrozen) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { ctx, effect, player } = setup();
    const pl = Object.assign(player, { lookLocked: false });
    const registry = new SystemRegistry();
    registry.registerSystem({
      id: 'menagerie',
      update() {
        pl.frozen = pl.lookLocked = true;
        throw new Error('knockdown broke');
      },
      holdsFreeze: () => o.held,
    });
    registry.registerSystem({ id: 'hunt', holdsFreeze: () => 'other' in o });
    const guard = new FreezeGuard({ ...ctx, cinematic: { holdsFreeze: 'camera' in o, releaseCamera: vi.fn() } } as unknown as GameContext, registry);
    registry.update(1 / 60, ctx as unknown as GameContext);
    expect(registry.isLive('menagerie')).toBe(false);
    expect(pl.frozen).toBe(stillFrozen);
    expect(pl.lookLocked).toBe(stillFrozen);
    guard.dispose();
    effect.dispose();
  });
});

describe('shift notice lifecycle', () => {
  function notices() {
    const fixture = setup();
    const { events, era } = fixture;
    era.current = 'today';
    era.set = (to) => {
      const from = era.current;
      era.current = to;
      events.emit('era:change', { from, to });
    };
    const hud = { inAction: false, showToast: vi.fn(), holdToast: vi.fn(), closeToast: vi.fn() };
    const cards = new CardDirector(hud, { count: 0 });
    bindShiftNotices(events, cards);
    return { ...fixture, cards, hud };
  }

  it('shows the Bussole once in 1789 when dialogue clears before the animated midpoint', async () => {
    const { effect, era, cards, hud } = notices();
    let dialogue = true;
    cards.dialogueOpen = () => dialogue;
    const bussole = 'Eine Messing-Bussole';
    hud.showToast.mockImplementation(() => expect(era.current).toBe('1789'));
    cards.enqueueToast(bussole, 4200, undefined, 'pickup');
    cards.tick(0);
    expect(hud.showToast).not.toHaveBeenCalled();

    const end = effect.start('1789', { reduced: false });
    dialogue = false;
    effect.setTime(SHIFT_MID - 0.01);
    cards.tick(0.1);
    expect(hud.showToast).not.toHaveBeenCalled();

    effect.setTime(SHIFT_MID);
    cards.tick(0.1);
    expect(hud.showToast).not.toHaveBeenCalled();

    effect.setTime(SHIFT_DURATION);
    await end;
    cards.tick(0.1);
    cards.tick(5);
    cards.tick(1);
    expect(hud.showToast).toHaveBeenCalledExactlyOnceWith(bussole);
    effect.dispose();
  });

  it('releases the slot when a shift is ended early or cut instantly', async () => {
    const { cards, ctx, effect, hud } = notices();
    const end = effect.start('1789', { reduced: true });
    cards.enqueueToast('After early finish');
    cards.tick(0);
    expect(hud.showToast).not.toHaveBeenCalled();
    effect.finish();
    await end;
    cards.tick(0);
    expect(hud.showToast).toHaveBeenCalledExactlyOnceWith('After early finish');

    cards.clearToasts();
    instantShift(ctx as unknown as GameContext, 'today');
    cards.enqueueToast('After cut');
    cards.tick(1);
    expect(hud.showToast).toHaveBeenLastCalledWith('After cut');
    expect(cards.holdReasons()).not.toContain('shift');
    effect.dispose();
  });

  it('releases the old shift hold on load even if the transition has not completed', () => {
    const { cards, effect, events, hud } = notices();
    void effect.start('1789', { reduced: false });
    cards.enqueueToast('Before load');
    cards.tick(0);
    expect(hud.showToast).not.toHaveBeenCalled();
    cards.clearToasts(); // Boot drops notices from the outgoing game on load.
    events.emit('save:loaded', { slot: 'auto' });
    cards.enqueueToast('After load');
    cards.tick(0);
    expect(hud.showToast).toHaveBeenCalledExactlyOnceWith('After load');
    effect.dispose();
  });
});

it.each([false, true])('Continue at tour/t18 faces the palace and releases movement (reduced motion: %s)', (reduced) => {
  vi.spyOn(performance, 'now').mockReturnValue(0);
  const { ctx, events, effect, era, player } = setup();
  const saved = createInitialState();
  Object.assign(saved.player, HOME.spawn);
  saved.systems.story = { ...createStorySlice(), active: true, chapter: 'tour', beat: 't18' };
  const restored = deserializeState(JSON.stringify(saved));
  era.set(restored.era);
  const { x, z } = restored.player;
  player.position.set(x, 0, z);
  const teleport = vi.fn((x: number, z: number) => player.position.set(x, 0, z));
  Object.assign(player, { teleport, pitch: 0, lookLocked: false });
  const clearing = { addClearing: vi.fn() };
  Object.assign(ctx.world.forest, clearing);
  Object.assign(ctx.world, { nature: { props: clearing, cover: clearing } });
  quelle.init(ctx as unknown as GameContext);
  try {
    const dip = vi.fn();
    events.on('quelle:dip', dip);
    const engine = new StoryEngine([tour as StoryFile], () => restored.systems.story!, {
      run: (actions, { resume }) => {
        for (const a of actions) if (a.do === 'shift' && (!resume || runsOnResume(a))) void effect.start(a.to, { reduced, reason: a.reason });
      },
      chapterEntered: () => {},
      beatEntered: () => {},
      chapterCompleted: () => {},
    });

    engine.resume();
    const midpoint = reduced ? SHIFT_MID_REDUCED : SHIFT_MID;
    effect.setTime(midpoint - 0.01);
    expect(era.current).toBe('today');
    expect(player.frozen).toBe(true);
    expect(teleport).not.toHaveBeenCalled();

    effect.setTime(midpoint);
    const arrival = arrivalSpot(x, z);
    expect(era.current).toBe('1789');
    expect(player.frozen).toBe(true);
    expect(teleport).toHaveBeenCalledExactlyOnceWith(arrival.x, arrival.z, arrival.yaw);
    expect(player).toMatchObject({ pitch: ARRIVAL_PITCH });

    effect.setTime(reduced ? SHIFT_DURATION_REDUCED : SHIFT_DURATION);
    expect(dip).not.toHaveBeenCalled();
    expect(player).toMatchObject({ frozen: false, lookLocked: false });
    expect(teleport).toHaveBeenCalledTimes(1);

    // A later ordinary trip into 1789 does not restage the spring arrival.
    era.set('today');
    void effect.start('1789', { reduced, reason: 'key' });
    effect.finish();
    expect(teleport).toHaveBeenCalledTimes(1);
  } finally {
    effect.dispose();
    quelle.dispose();
  }
});

it('retires the point clouds on full shifts and releases reusable passes only at teardown', async () => {
  vi.spyOn(performance, 'now').mockReturnValue(0);
  const { effect, era, scene } = setup();
  const counts = disposalCounts();
  const warm = effect.warmObjects();
  for (const object of warm) counts.watchTree(object);
  const baseline = counts.live();
  expect(warm.length).toBeGreaterThan(scene.children.length);

  for (const to of ['today', '1789', 'today'] as const) {
    const done = effect.start(to, { reduced: false });
    counts.watchTree(scene);
    const beforeMidpoint = counts.live();
    expect(beforeMidpoint).toBeGreaterThan(baseline);
    effect.setTime(SHIFT_MID);
    expect(era.current).toBe(to);
    effect.advance(0);
    counts.watchTree(scene);
    expect(counts.live()).toBeGreaterThan(beforeMidpoint);
    effect.setTime(SHIFT_DURATION);
    await done;
    expect(scene.children).toHaveLength(3);
    expect(counts.live()).toBe(baseline);
    expect(effect.warmObjects()).toEqual(warm);
  }
  effect.dispose();
  expect(scene.children).toHaveLength(0);
  expect(counts.repeated()).toEqual([]);
  expect(counts.live()).toBe(0);
});

it('deletes every shift buffer uploaded during warm-up when disposed before the first shift', async () => {
  vi.spyOn(performance, 'now').mockReturnValue(0);
  const { ctx, effect } = setup();
  const createBuffer = vi.fn(() => ({}));
  const deleteBuffer = vi.fn<(buffer: WebGLBuffer) => void>();
  const gl = {
    ARRAY_BUFFER: 0x8892, ELEMENT_ARRAY_BUFFER: 0x8893, FLOAT: 0x1406,
    UNSIGNED_SHORT: 0x1403, MAX_VERTEX_ATTRIBS: 0x8869,
    createBuffer, deleteBuffer, getParameter: () => 8, bindBuffer() {}, bufferData() {},
  } as unknown as WebGLRenderingContext;
  const attributes = new WebGLAttributes(gl);
  const info = new WebGLInfo(gl);
  const bindingStates = new WebGLBindingStates(gl, attributes);
  // three.js takes bindingStates as its fourth argument, which its declaration omits.
  const geometries = Reflect.construct(WebGLGeometries, [gl, attributes, info, bindingStates]) as WebGLGeometries;
  const objects = new WebGLObjects(gl, geometries, attributes, bindingStates, info);
  const effectGeometries = effect.warmObjects().map((object) => (object as Mesh).geometry);
  const originalRanges = effectGeometries.map((geometry) => ({ ...geometry.drawRange }));
  const drawCounts: number[] = [];
  Object.assign(ctx.renderer, {
    compileAsync: async () => {},
    getRenderTarget: () => null,
    setRenderTarget() {},
    properties: { get: () => ({}) },
    render(scene: Scene) {
      info.render.frame++;
      scene.traverse((object) => {
        if (!(object instanceof Mesh || object instanceof Points || object instanceof Line)) return;
        const geometry = objects.update(object);
        drawCounts.push(geometry.drawRange.count);
        // Index buffers are uploaded by the renderer's vertex binding step.
        if (geometry.index) attributes.update(geometry.index, gl.ELEMENT_ARRAY_BUFFER);
      });
    },
  });
  const warmer = new ShiftWarmer(ctx as unknown as GameContext, {
    effect: () => effect.warmObjects(),
    extraTextures: () => [], templates: async () => [], registered: () => [],
  });

  for (let frame = 0; frame < 16 && warmer.stats.passes === 0; frame++) {
    warmer.frame(1, effect.active);
    await Promise.resolve();
  }
  expect(warmer.stats.passes).toBe(1);
  expect(warmer.stats.drawn).toBe(effect.warmObjects().length);
  expect(drawCounts).toEqual([1, 1, 1, 2, 3, 3, 3]);
  expect(effectGeometries.map((geometry) => geometry.drawRange)).toEqual(originalRanges);
  expect(createBuffer).toHaveBeenCalled();
  expect(deleteBuffer).not.toHaveBeenCalled();

  effect.dispose();
  expect(deleteBuffer).toHaveBeenCalledTimes(createBuffer.mock.calls.length);
  const deleted = new Set(deleteBuffer.mock.calls.map(([buffer]) => buffer));
  for (const { value } of createBuffer.mock.results) expect(deleted.has(value)).toBe(true);
  expect(info.memory.geometries).toBe(0);
});

it('keeps one shadow render target across repeated map reconfigurations', () => {
  const shadows = new SunShadows();
  const counts = disposalCounts();
  const saved = new WebGLRenderTarget(1, 1);
  const bind = vi.fn<(target: WebGLRenderTarget | null) => void>();
  const renderer = { getRenderTarget: () => saved, setRenderTarget: bind, render() {} } as unknown as WebGLRenderer;
  const scene = new Scene();

  for (const size of [512, 1024, 512, 1024]) {
    shadows.configure(size, 60, 8);
    bind.mockClear();
    shadows.warm(renderer, scene);
    const target = bind.mock.calls[0]![0]!;
    counts.watch(target);
    expect(target.width).toBe(size);
    expect(target.depthTexture).not.toBeNull();
    expect(bind.mock.calls).toEqual([[target], [saved]]);
    expect(counts.live()).toBe(1);

    shadows.configure(size, 50, 4);
    bind.mockClear();
    shadows.warm(renderer, scene);
    expect(bind.mock.calls[0]![0]).toBe(target);
    expect(counts.calls(target)).toBe(0);
  }
  shadows.configure(0, 50, 4);
  bind.mockClear();
  shadows.warm(renderer, scene);
  expect(shadows.enabled).toBe(false);
  expect(bind).not.toHaveBeenCalled();
  expect(counts.live()).toBe(0);
  expect(counts.repeated()).toEqual([]);
  shadows.dispose();
  saved.dispose();
});
