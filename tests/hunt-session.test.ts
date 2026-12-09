import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import chapter1 from '../content/story/01-kapitel-1.story.json';
import chapter2 from '../content/story/02-kapitel-2.story.json';
import chapter4 from '../content/story/04-kapitel-4.story.json';
import type { GameContext } from '../src/core/context';
import { MemoryStorage } from '../src/core/save';
import { SystemRegistry } from '../src/core/systems';
import hunt from '../src/systems/hunt';
import { PackSim } from '../src/systems/hunt/sim';
import story from '../src/systems/story';
import { DEFAULT_BINDINGS } from '../src/player/input';
import { CardDirector } from '../src/ui/cards';
import { createQuestSlice } from '../src/systems/quests/logic';
import { createStorySlice } from '../src/systems/story/engine';
import type { StoryFile } from '../src/systems/story/types';
import { explorationSession } from './exploration-fixture';
import { initStory } from './story-session-fixture';

// A two-beat campaign with a checkpoint, no portraits and no rendered objective (story-session-fixture).
vi.mock('../src/systems/story/stories', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/systems/story/stories')>(),
  loadBundledStories: () => [{
    file: 'session.story.json',
    story: {
      chapter: 'session', order: 0, title_de: 'Test', start: 'gate',
      checkpoint: { x: 300, z: 500, yaw: 0 },
      beats: [
        { id: 'gate', enter: [{ do: 'objective', text: 'Zum Tor' }], complete: { manual: true } },
        { id: 'yard', enter: [{ do: 'objective', text: 'Zum Hof' }], complete: { manual: true } },
      ],
    } satisfies StoryFile,
  }, {
    file: '01-kapitel-1.story.json',
    story: {
      ...chapter1 as StoryFile,
      // Keep the authored chapter reactions and isolate them from quest choreography.
      beats: ['k1_3', 'k1_7'].map((id) => ({ id, complete: { manual: true } })),
    } satisfies StoryFile,
  }, {
    file: '02-kapitel-2.story.json',
    story: chapter2 as StoryFile,
  }, {
    file: '04-kapitel-4.story.json',
    story: chapter4 as StoryFile,
  }],
}));
vi.mock('../src/systems/story/dialogue/portraits', () => ({ ensurePortraitDefs: vi.fn() }));
vi.mock('../src/systems/story/objectives', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/systems/story/objectives')>(),
  ObjectiveView: class { set() {} frame() {} },
}));

function setup(storage?: MemoryStorage) {
  const { events, state, save, era, element } = explorationSession(storage);
  const modals = { count: 0 };
  const player = {
    frozen: false, pushed: false, lookLocked: false, position: new Vector3(), stance: 'stand', yaw: 0, flying: false,
    stats: { speed: 0, noise: 0, visibility: 1, lanternLit: false },
    teleport: vi.fn((x: number, z: number) => player.position.set(x, 0, z)),
    writeState: vi.fn(),
  };
  const ceilingAt = vi.fn<() => number | null>(() => null);
  const loop = { time: 0, tick: 0 };
  const ctx = {
    state, events, save, era, loop, player, pause: { reasons: new Set<string>() }, scene: new Scene(), camera: new PerspectiveCamera(),
    audio: { bus: () => null, noise: () => null },
    systems: { get: vi.fn() }, post: { uniforms: { uDesaturate: { value: 0 } } },
    data: { paths: { nodes: [], edges: [], kinds: [] } },
    ui: { layer: element, modals, toast: vi.fn(), feedback: vi.fn(), hud: { busy: vi.fn(), setThreat: vi.fn(), setLantern: vi.fn(), dock: vi.fn() }, cards: { soft: vi.fn() } },
    world: {
      heightAt: () => 0, ceilingAt, surfaceAt: () => 'meadow', coverAt: () => 0,
      bounds: () => ({ x0: -500, x1: 500, z0: -500, z1: 500 }),
      collider: { enabled: false, resolve: (x: number, z: number) => ({ x, z, hit: false }) },
      heightfield: { normalAt: () => new Vector3(0, 1, 0), slopeDeg: () => 0 },
      look: { snow: 0 },
    },
    t: (key: string) => key, input: { wasPressed: () => false, touchMode: false, bindings: DEFAULT_BINDINGS },
    settings: { state: { gentleMode: false, subtitles: false, soundIndicators: false } },
  } as unknown as GameContext;
  events.on('save:loaded', () => player.teleport(state.state.player.x, state.state.player.z));
  if (storage) save.load();
  hunt.init(ctx);
  const step = (dt: number) => { loop.time += dt; loop.tick++; hunt.update(dt); hunt.lateUpdate(dt); };
  step(0);
  return { ctx, element, events, state, save, era, modals, player, ceilingAt, step, pack: window.kq!.hunt!, lamp: window.kq!.lantern! };
}

afterEach(() => {
  hunt.dispose();
  story.dispose();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('answers a lantern toggle through immediate input feedback rather than a queued toast', () => {
  const { ctx, era, lamp, step } = setup();
  era.set('1789');
  lamp.toggle(true);
  vi.spyOn(ctx.input, 'wasPressed').mockImplementation((action) => action === 'lantern');
  step(1 / 60);
  expect(ctx.ui.feedback).toHaveBeenCalledExactlyOnceWith('lantern.off', 1400);
  expect(ctx.ui.toast).not.toHaveBeenCalledWith('lantern.off', expect.anything());
});

it('holds cards from the start of the Karlslust chase, even before the pack is alert', () => {
  const { ctx, era, pack, step } = setup();
  era.set('1789');
  pack.configure({
    active: true, mode: 'parforce', from: { x: 0, z: 150 }, target: { x: 0, z: -150 }, headStart: 6,
  });
  expect(pack.state()!.alert).toBeLessThan(0.5);
  expect(ctx.ui.hud.busy).toHaveBeenLastCalledWith('hunt', true, 3);
  step(1 / 60);
  expect(ctx.ui.hud.busy).toHaveBeenLastCalledWith('hunt', true, 3);

  era.set('today');
  step(1 / 60);
  expect(ctx.ui.hud.busy).toHaveBeenLastCalledWith('hunt', false, 3);
});

it('lets the pack use the combat dodge window, even while another impulse moves the player', () => {
  const { ctx, era, player, step, pack } = setup();
  const update = vi.spyOn(PackSim.prototype, 'update');
  const dodgeWindow = vi.fn(() => false);
  ctx.combatDodgeInvulnerable = dodgeWindow;
  era.set('1789');
  pack.configure({ active: true, mode: 'parforce', from: { x: 0, z: 150 }, target: { x: 0, z: -150 } });

  player.pushed = true;
  vi.spyOn(ctx.input, 'wasPressed').mockImplementation((action) => action === 'dodge');
  step(1 / 60);
  expect(update.mock.lastCall?.[1].dodging).toBe(false);

  vi.mocked(ctx.input.wasPressed).mockReturnValue(false);
  dodgeWindow.mockReturnValue(true);
  step(1 / 60);
  expect(update.mock.lastCall?.[1].dodging).toBe(true);

  dodgeWindow.mockReturnValue(false);
  step(1 / 60);
  expect(update.mock.lastCall?.[1].dodging).toBe(false);
});

describe('the lantern during exploration', () => {
  it.each(['t18', 'k1_0', 'k1_0b', 'k1_0c'])('keeps the lantern, touch control and oil gauge off during the daylight approach (%s)', (beat) => {
    const { ctx, element, events, era, state, step, lamp } = setup();
    Object.assign(document, { body: element() });
    const availability = vi.fn();
    events.on('lantern:availability', availability);
    era.set('1789');
    lamp.setOil(0.5);
    events.emit('lantern:request', { lit: true });
    state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: beat === 't18' ? 'tour' : 'k1', beat };
    step(1);
    expect(lamp.state()).toMatchObject({ lit: false, oil: 0.5 });
    vi.spyOn(ctx.input, 'wasPressed').mockImplementation((action) => action === 'lantern');
    events.emit('lantern:request', { lit: true }); // Bannlicht's lighting request
    step(1);
    hunt.frame(1 / 60);
    expect(lamp.state()).toMatchObject({ lit: false, oil: 0.5 });
    expect(ctx.ui.hud.setLantern).toHaveBeenLastCalledWith(null, false);
    expect(availability).toHaveBeenLastCalledWith({ available: false });

    vi.mocked(ctx.input.wasPressed).mockReturnValue(false);
    state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_7' };
    state.mutable.flags['k1.b'] = true;
    events.emit('lantern:request', { lit: true });
    step(1);
    hunt.frame(1 / 60);
    expect(lamp.state().oil).toBeLessThan(0.5);
    expect(ctx.ui.hud.setLantern).toHaveBeenLastCalledWith(lamp.state().oil, true);
    expect(availability).toHaveBeenLastCalledWith({ available: true });
  });

  it('burns only on active time in the past, at half speed indoors', () => {
    const { events, era, modals, ceilingAt, step, lamp } = setup();
    lamp.setSeconds(100);
    events.emit('lantern:request', { lit: true });
    step(10);
    expect(lamp.state().oil).toBe(1);
    era.set('1789');
    step(10);
    expect(lamp.state().oil).toBeCloseTo(0.9);
    events.emit('npc:conversation', { npc: 'test', open: true });
    step(25);
    expect(lamp.state().oil).toBeCloseTo(0.9);
    events.emit('npc:conversation', { npc: 'test', open: false });
    modals.count = 1;
    step(25);
    expect(lamp.state().oil).toBeCloseTo(0.9);
    modals.count = 0;
    ceilingAt.mockReturnValue(3);
    step(10);
    expect(lamp.state().oil).toBeCloseTo(0.85);
  });

  it('keeps low oil and its warnings suspended throughout an active boss fight', () => {
    const { ctx, events, era, step, lamp } = setup();
    const empty = vi.fn();
    events.on('lantern:empty', empty);
    era.set('1793-07');
    lamp.setSeconds(420);
    lamp.setOil(0.04);
    events.emit('lantern:request', { lit: true });
    let fighting = true;
    ctx.combatBossActive = () => fighting;
    events.emit('enemy:aggro', { id: 'strohmann', kind: 'strohmann', on: true });
    for (let i = 0; i < 240; i++) step(1);
    expect(lamp.state()).toMatchObject({ lit: true, oil: 0.04 });
    expect(ctx.ui.toast).not.toHaveBeenCalled();
    expect(empty).not.toHaveBeenCalled();

    fighting = false;
    step(1);
    expect(ctx.ui.toast).toHaveBeenCalledWith('lantern.low');
    expect(lamp.state().oil).toBeLessThan(0.04);
    step(20);
    expect(empty).toHaveBeenCalledExactlyOnceWith({});
  });

  it('emits one exhaustion and restores both the flame and its visibility flag on load', () => {
    const { events, state, save, era, player, step, lamp } = setup();
    const empty = vi.fn();
    const toggle = vi.fn();
    events.on('lantern:empty', empty);
    events.on('lantern:toggle', toggle);
    era.set('1789');
    lamp.setSeconds(10);
    events.emit('lantern:request', { lit: true });
    step(5);
    save.save('1');
    step(5);
    step(5);
    expect(empty).toHaveBeenCalledTimes(1);
    expect(toggle.mock.calls.map(([e]) => e.lit)).toEqual([true, false]);
    expect(player.stats.lanternLit).toBe(false);
    expect(state.state.flags.lanternLit).toBe(false);
    save.load('1');
    expect(lamp.state()).toMatchObject({ lit: true, oil: 0.5, seconds: 10 });
    expect(player.stats.lanternLit).toBe(true);
    expect(state.state.flags.lanternLit).toBe(true);
  });
});

describe('the Chapter 2 lantern on Continue', () => {
  it.each([false, true])('only an old daytime meter is removed before the lantern empties (night: %s)', async (night) => {
    const { ctx, element, era, events, save, state, step, lamp } = setup();
    await initStory(ctx, element);
    era.set('1789');
    state.mutable.systems.story = {
      ...createStorySlice(), active: true, chapter: 'k1', beat: night ? 'k1_7' : 'k1_3',
      meters: { oil: { id: 'oil', value: 0.999, done: false, seconds: 10, full: 'return' } },
    };
    if (night) state.mutable.flags['k1.b'] = true;
    lamp.setSeconds(10);
    lamp.setOil(0.001);
    events.emit('lantern:request', { lit: true });
    save.save('1');
    expect(save.load('1')).toBe(true);
    expect(lamp.state()).toMatchObject({ lit: true, oil: 0.001 });
    const empty = vi.fn();
    const expired = vi.fn();
    events.on('lantern:empty', empty);
    events.on('story:meter-full', expired);
    // Hunt runs ahead of Story on the first tick.
    step(1 / 60);
    expect(empty).toHaveBeenCalledOnce();
    if (night) expect(expired).toHaveBeenCalledExactlyOnceWith({ id: 'oil' });
    else {
      expect(expired).not.toHaveBeenCalled();
      expect(state.state.systems.story?.meters.oil).toBeUndefined();
      expect(era.current).toBe('1789');
    }
  });

  it('keeps the saved night meter on a cold Continue and starts a fresh one on the next visit', async () => {
    const { ctx, element, era, events, save, state, step, lamp } = setup();
    await initStory(ctx, element);
    era.set('1789');
    state.mutable.flags['k1.b'] = true;
    state.mutable.systems.story = {
      ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_7',
      meters: { oil: { id: 'oil', value: 0.4, done: false, seconds: 420, full: 'return', era: '1789' } },
    };
    lamp.setSeconds(420);
    lamp.setOil(0.6);
    events.emit('lantern:request', { lit: true });
    expect(save.save('night')).toBe(true);
    era.set('today');

    expect(save.load('night')).toBe(true);
    events.emit('game:start', { resumed: true });
    const dt = 1 / 60;
    step(dt);
    story.update(dt);
    expect(lamp.state().oil).toBeCloseTo(0.6 - dt / 420, 8);
    expect(state.state.systems.story?.meters.oil).toMatchObject({ value: 0.4, done: false, seconds: 420 });
    step(5);
    story.update(dt);
    expect(state.state.systems.story?.meters.oil?.value).toBeCloseTo(0.4 + (dt + 5) / 420, 8);

    era.set('today');
    story.update(dt);
    expect(state.state.systems.story?.meters.oil).toBeUndefined();
    era.set('1789');
    story.update(dt);
    expect(state.state.systems.story?.meters.oil).toMatchObject({ value: 0, seconds: 420 });
    expect(lamp.state().oil).toBe(1);
  });

  it.each([false, true])('retries the delayed and queued lantern tip on Continue (touch: %s)', async (touch) => {
    const { ctx, element, era, events, save, state } = setup();
    ctx.input.touchMode = touch;
    const hud = { inAction: false, showToast: vi.fn(), holdToast: vi.fn(), closeToast: vi.fn() };
    const cards = new CardDirector(hud, ctx.ui.modals);
    vi.mocked(ctx.ui.toast).mockImplementation((...args) => cards.enqueueToast(...args));
    events.on('save:loaded', () => cards.clearToasts());
    await initStory(ctx, element);
    era.set('1789');
    state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_7' };
    Object.assign(state.mutable.flags, { 'k1.b': true });
    events.emit('game:start', { resumed: true });
    story.update(0);
    story.update(4);
    const flag = 'k1.tut.return.shown';
    expect(state.state.flags[flag]).toBeUndefined();
    save.save('delay');
    expect(save.load('delay')).toBe(true);
    story.update(0);
    cards.hold('other-card', true);
    story.update(9);
    cards.tick(1);
    expect(ctx.ui.toast).toHaveBeenCalledWith(expect.stringContaining('Die Laterne'), 6500, expect.any(Function), 'instruction', expect.any(Function));
    expect(hud.showToast).not.toHaveBeenCalled();
    expect(state.state.flags[flag]).toBeUndefined();

    // An older save could already have recorded both the reaction and its marker.
    state.mutable.flags['k1.tut.return'] = true;
    state.mutable.systems.story!.fired.push('c:lauf-zurueck');
    save.save('queued');
    expect(save.load('queued')).toBe(true);
    cards.hold('other-card', false);
    story.update(0);
    story.update(9);
    cards.tick(1);
    expect(hud.showToast).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(touch ? 'Halte Epoche gedrückt,' : 'Halte Q,'));
    expect(state.state.flags[flag]).toBe(true);
    save.save('shown');
    expect(save.load('shown')).toBe(true);
    story.update(0);
    story.update(9);
    cards.tick(1);
    expect(hud.showToast).toHaveBeenCalledTimes(1);
  });
});

describe('loading a configured hunt', () => {
  it.each([false, true])('cancels capture on load (handed to Story: %s)', async (handedOff) => {
    const { ctx, element, era, events, save, state, player, step, pack } = setup();
    vi.mocked(ctx.systems.get).mockReturnValue(story);
    const { layer } = await initStory(ctx, element);
    era.set('1789');
    state.mutable.player.x = 30;
    state.mutable.player.z = 50;
    state.mutable.systems.story = {
      ...createStorySlice(), meters: { oil: { id: 'oil', value: 0.6, done: true, seconds: 20, full: 'none' } },
    };
    save.save('safe');
    const caught = vi.fn();
    const shift = vi.fn();
    const refill = vi.fn();
    events.on('player:caught', caught);
    events.on('shift:request', shift);
    events.on('lantern:request', refill);
    pack.start({ seed: 17 });
    pack.catch();
    if (handedOff) {
      step(2.2);
      step(0); // Hunt releases its side of the handoff.
    }
    expect(caught).toHaveBeenCalledTimes(handedOff ? 1 : 0);
    if (!handedOff) expect(player.frozen).toBe(true);
    save.load('safe');
    step(3);
    story.update(3);
    expect(caught).toHaveBeenCalledTimes(handedOff ? 1 : 0);
    expect(shift).not.toHaveBeenCalled();
    expect(refill).not.toHaveBeenCalled();
    expect(player.teleport).toHaveBeenCalledExactlyOnceWith(30, 50);
    expect(state.state.systems.story?.meters.oil).toMatchObject({ value: 0.6, done: true });
    expect(player.frozen).toBe(false);
    expect(player.lookLocked).toBe(false);
    expect(pack.sim()).toBeNull();
    if (handedOff) {
      expect(ctx.ui.hud.busy).toHaveBeenCalledWith('caught', false, 0);
      const curtain = vi.mocked(layer.append).mock.lastCall?.[0] as HTMLElement;
      expect(curtain.classList.contains('kqs-down')).toBe(false);
    }
  });

  it.each(['resting', 'fading'])('clears %s hounds before the incoming slot replays its cues', (kind) => {
    const { ctx, events, save, pack } = setup();
    save.save('peaceful');
    pack.start({ seed: 17 });
    events.emit('story:cue', { id: 'hunt:tableau', data: { kind: 'rest', from: 'pack' } });
    expect(pack.sim()).toBeNull();
    expect(pack.tableau()?.kind).toBe('rest');
    if (kind === 'fading') events.emit('story:cue', { id: 'hunt:tableau', data: { kind: 'off' } });
    hunt.frame(0);
    const hounds = ctx.scene.getObjectByName('hunt-pack')!;
    expect(hounds.visible).toBe(true);
    events.on('save:loaded', () => {
      expect(pack.tableau()).toBeNull();
      expect(hounds.visible).toBe(false);
    });
    save.load('peaceful');
    hunt.frame(0);
    expect(pack.tableau()).toBeNull();
    expect(hounds.visible).toBe(false);
  });

  it.each(['same', 'different'])('restores the saved pack over a live pack in the %s era', (where) => {
    const { era, events, save, step, pack } = setup();
    era.set('1789');
    events.emit('threat:configure', { kind: 'pack', active: true, hounds: 3, seed: 123 });
    expect(pack.sim()?.opt.seed).toBe(123);
    save.save('1');
    if (where === 'different') era.set('today');
    events.emit('threat:configure', { kind: 'pack', active: true, hounds: 5, seed: 456 });
    expect(pack.sim()?.opt.seed).toBe(456);
    save.load('1');
    step(1 / 60);
    expect(era.current).toBe('1789');
    expect(pack.sim()?.opt).toMatchObject({ seed: 123, hounds: 3 });
    expect(pack.saved()?.opts.seed).toBe(123);
    era.set('1796');
    expect(pack.sim()).toBeNull();
    expect(pack.saved()).toBeNull();
  });
});

it.each(['retune', 'switch mode'])('saves the effective pack configuration after a same-area %s', change => {
  const { pack, save, events, step } = setup();
  pack.start({ x: 80, z: 20, radius: 60, hounds: 7, pikeur: false, intensity: 0.2, seed: 410 });
  const mode = change === 'retune' ? 'patrol' : 'drive';
  events.emit('threat:configure', { kind: 'pack', active: true, mode, intensity: 0.8, target: mode === 'drive' ? { x: 90, z: 30 } : undefined });
  const expected = { mode, x: 80, z: 20, radius: 60, hounds: 7, pikeur: false, seed: 410, intensity: 0.8 };
  expect(pack.sim()?.opt).toMatchObject(expected);
  save.save('encounter');
  pack.stop();
  save.load('encounter');
  step(1 / 60);
  expect(pack.sim()?.opt).toMatchObject(expected);
});

it('continues the earned kennel calm scene through to Jost without a second award', async () => {
  const { ctx, element, events, player, state, save, step, pack } = setup();
  await initStory(ctx, element);
  const x = 1216;
  const z = -1571;
  player.position.set(x, 0, z);
  Object.assign(state.mutable.player, { x, z });
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_12' };
  const quests = state.slice('quests', createQuestSlice);
  quests.quests['q.k4.stellen'] = { state: 'active', counts: { zwinger: 1 }, t: 0 };
  const outcomes: string[] = [];
  events.on('hunt:finale', ({ outcome }) => {
    outcomes.push(outcome);
    if (outcome === 'calmed') {
      const counts = state.mutable.systems.quests!.quests['q.k4.stellen']!.counts;
      counts.hinlegen = (counts.hinlegen ?? 0) + 1;
    }
  });
  events.emit('game:start', { resumed: true });
  const dt = 1 / 60;
  player.stance = 'prone';
  events.emit('lantern:request', { lit: true });
  for (let tick = 0; tick < 16 / dt; tick++) {
    step(dt);
    story.update(dt);
  }
  expect(outcomes).toEqual(['gathered', 'calmed']);
  expect(pack.sim()?.hounds.some((hound) => hound.lie > 0)).toBe(true);
  expect(save.save('calmed')).toBe(true);
  expect(save.load('calmed')).toBe(true);
  player.stance = 'stand';
  outcomes.length = 0;
  step(dt);
  expect(pack.mode()?.phase).toBe('calm');
  expect(pack.sim()?.hounds.every((hound) => Math.hypot(hound.x - x, hound.z - z) < 7)).toBe(true);
  for (let tick = 0; tick < 25 / dt; tick++) {
    step(dt);
    story.update(dt);
  }
  expect(outcomes).toEqual(['faded']);
  expect(state.state.systems.story?.beat).toBe('k4_13');
  expect(state.state.systems.quests?.quests['q.k4.stellen']?.counts.hinlegen).toBe(1);
});

/** The real hunt and story systems at Jost's hand-over (k4_13, the quest handed in): the horn beat. */
async function atHandover(touchMode = false) {
  const game = setup();
  const { ctx, element, events, player, state, step } = game;
  let down = false;
  const prompt = vi.fn();
  Object.assign(ctx.ui.hud, { prompt, promptProgress: vi.fn(), subtitle: vi.fn() });
  Object.assign(ctx.ui.cards, { hold: vi.fn() });
  Object.assign(ctx.input, { touchMode, isDown: (action: string) => action === 'listen' && down, consumePress: () => false });
  await initStory(ctx, element);
  player.position.set(1216, 0, -1571);
  Object.assign(state.mutable.player, { x: 1216, z: -1571 });
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_13' };
  state.mutable.flags['quest.q.k4.stellen'] = 'done';
  const blown: string[] = [];
  events.on('hunt:blow', ({ phase, n }) => blown.push(`${phase}${n}`));
  events.emit('game:start', { resumed: true });
  const run = (seconds: number, held = false) => {
    down = held;
    for (let tick = 0; tick < Math.round(seconds * 60); tick++) {
      step(1 / 60);
      story.update(1 / 60);
    }
    down = false;
  };
  const beat = () => state.state.systems.story?.beat;
  return { ...game, beat, blown, prompt, run };
}

it.each([false, true])('hands the horn to the player: three fresh holds, then the dawn (touch %s)', async (touchMode) => {
  const { beat, blown, ctx, pack, prompt, run, state } = await atHandover(touchMode);
  run(0.5);
  expect(beat()).toBe('k4_13b');
  expect(pack.tableau()).toMatchObject({ kind: 'rest' });
  expect(pack.blow()).toMatchObject({ done: 0, sounding: false, finished: false });
  expect(prompt).toHaveBeenLastCalledWith(touchMode ? 'Aktion' : 'E', 'hunt.blow.prompt', 'hunt-horn', { objective: true });
  expect(state.state.flags['e.owner']).toBe('hunt-horn');

  // a note let go early does not count
  run(1.5, true);
  run(0.2);
  expect(blown).toEqual(['start1', 'broken1']);
  expect(pack.blow()!.done).toBe(0);
  // a centre card never opens into the held key
  expect(ctx.ui.cards.hold).toHaveBeenCalledWith('hunt-horn', true);
  expect(ctx.ui.cards.hold).toHaveBeenLastCalledWith('hunt-horn', false);

  // a held key only counts the first note until the player releases it
  run(3.4, true);
  expect(pack.blow()).toMatchObject({ done: 1, sounding: false });
  for (let note = 1; note < 3; note++) {
    run(0.7);
    run(2.3, true);
  }
  expect(blown).toEqual(['start1', 'broken1', 'start1', 'end1', 'start2', 'end2', 'start3', 'end3', 'done3']);
  expect(pack.blow()).toBeNull();
  expect(prompt).toHaveBeenLastCalledWith(null, undefined, 'hunt-horn');
  expect(state.state.flags['e.owner']).toBeUndefined();
  expect(state.state.systems.story?.objective?.text).toBe('Jost zuhören.');
  // the hounds stay down until the story clears the picture, then the dawn
  expect(pack.tableau()).toMatchObject({ kind: 'rest' });
  run(4);
  expect(state.state.flags['k4.abgeblasen']).toBe(true);
  expect(beat()).toBe('k4_14');
  expect(pack.tableau()).toBeNull();
});

it('blows the horn for a player who does nothing, and waits while Jost still talks', async () => {
  const { beat, blown, events, pack, prompt, run } = await atHandover();
  // the hand-over happens inside the conversation: no prompt, no clock until it closes
  events.emit('npc:conversation', { npc: 'pikeur', open: true });
  run(40);
  expect(beat()).toBe('k4_13b');
  expect(blown).toEqual([]);
  expect(prompt).not.toHaveBeenCalledWith('E', 'hunt.blow.prompt', 'hunt-horn', { objective: true });
  events.emit('npc:conversation', { npc: 'pikeur', open: false });
  run(24.5);
  expect(blown).toEqual([]);
  run(1);
  expect(blown).toEqual(['nudge0']);
  run(11);
  expect(blown).toEqual(['nudge0']);
  run(1.5);
  expect(blown).toEqual(['nudge0', 'auto0', 'start1']);
  expect(prompt).toHaveBeenLastCalledWith('E', 'hunt.blow.prompt.auto', 'hunt-horn', { objective: true });
  run(8);
  expect(blown.at(-1)).toBe('done3');
  expect(pack.blow()).toBeNull();
  run(4);
  expect(beat()).toBe('k4_14');
});

it('asks for the horn again after a reload in the middle of the notes', async () => {
  const { beat, blown, pack, run, save, state } = await atHandover();
  run(0.5);
  run(2.4, true);
  expect(pack.blow()!.done).toBe(1);
  expect(save.save('horn')).toBe(true);
  expect(save.load('horn')).toBe(true);
  run(0.5);
  expect(beat()).toBe('k4_13b');
  // the save keeps the beat, not the notes; the resting hounds are staged again
  expect(pack.blow()).toMatchObject({ done: 0, finished: false });
  expect(pack.tableau()).toMatchObject({ kind: 'rest' });
  expect(state.state.flags['e.owner']).toBe('hunt-horn');
  blown.length = 0;
  for (let note = 0; note < 3; note++) {
    run(2.3, true);
    run(0.7);
  }
  expect(blown.at(-1)).toBe('done3');
  run(4);
  expect(beat()).toBe('k4_14');
});

it('restores an opened kennel without restarting the saved release', () => {
  const { events, state, save, era, step, pack } = setup();
  era.set('1793-07');
  events.emit('threat:configure', {
    kind: 'pack', active: true, mode: 'kennel', center: { x: 1222, z: -1572 },
    target: { x: 1220, z: -1572 },
  });
  expect(pack.mode()?.mode).toBe('kennel');
  state.mutable.systems.hunt!.kennelOpen = true;
  save.save('open');
  expect(save.load('open')).toBe(true);
  step(1 / 60);
  expect(pack.mode()).toBeNull();
  expect(state.state.systems.hunt).toMatchObject({ kennelOpen: true, pack: null });
});

it.each(['schuldbuch', 'pikeur', 'strohmann', 'steinbrecher'])('holds the last oil through the %s reveal and opening seconds', (kind) => {
  const { ctx, era, events, lamp } = setup();
  era.set('1793-07');
  lamp.setSeconds(1);
  lamp.setOil(0.001);
  events.emit('lantern:request', { lit: true });
  const empty = vi.fn();
  events.on('lantern:empty', empty);
  let staged = true;
  let active = false;
  Object.defineProperty(ctx.ui.hud, 'staged', { get: () => staged });
  ctx.storySpeech = { get active() { return active; }, holdsBarks: false };
  const dt = 1 / 60;
  const systems = new SystemRegistry();
  systems.registerSystem(hunt);
  let opening = false;
  systems.registerSystem({ id: 'encounter', update: () => {
    if (opening) events.emit('enemy:aggro', { id: kind, kind, on: true });
    else events.emit('enemy:spawn', { group: kind, kind, era: '1793-07', x: 0, z: 0, boss: true });
  } });
  // The quest spawns after combat has stepped. It aggros and starts the reveal next tick.
  staged = false;
  systems.update(dt, ctx);
  expect(lamp.state().oil).toBe(0.001);
  opening = staged = true;
  systems.update(dt, ctx);
  hunt.lateUpdate(4);
  expect(lamp.state().oil).toBe(0.001);
  staged = false;
  active = true;
  hunt.lateUpdate(8);
  expect(lamp.state().oil).toBe(0.001);
  active = false;
  hunt.lateUpdate(3);
  expect(empty).not.toHaveBeenCalled();
  hunt.lateUpdate(dt);
  expect(empty).toHaveBeenCalledOnce();
});

it.each(['patrol', 'parforce', 'drive', 'finale'] as const)('restarts a saved %s encounter at the player’s checkpoint', (mode) => {
  const storage = new MemoryStorage();
  const first = setup(storage);
  first.era.set('1796');
  first.pack.start({ mode, x: 10, z: 40, radius: 60, hounds: 4, seed: 23, target: { x: 50, z: 0 } });
  first.step(2);
  first.state.mutable.player.x = 18;
  first.state.mutable.player.z = 31;
  expect(first.save.flushAutosave('hidden')).toBe(true);
  const checkpoint = first.save.peek()?.systems.hunt;
  hunt.dispose();
  const next = setup(storage);
  expect(next.era.current).toBe('1796');
  expect(next.player.position.toArray()).toEqual([18, 0, 31]);
  expect(next.pack.sim()?.mode).toBe(mode);
  expect(next.pack.saved()).toEqual(checkpoint?.pack);
  expect(next.state.state.systems.hunt?.lantern).toEqual(checkpoint?.lantern);
  next.step(0.1);
  expect(next.player.frozen).toBe(false);
});

it('holds the pack and its horn until the complete memory releases it', () => {
  const { ctx, era, pack, step, events } = setup();
  era.set('1793-02');
  let memory = true;
  Object.assign(ctx, { chronikFullEcho: () => memory });
  const horn = vi.fn();
  events.on('hunt:horn', horn);
  pack.start({ mode: 'parforce', headStart: 1 });
  const start = pack.state()!;
  for (let i = 0; i < 180; i++) step(1 / 60);
  expect(pack.state()!.agents).toEqual(start.agents);
  expect(horn).not.toHaveBeenCalled();
  memory = false;
  for (let i = 0; i < 180; i++) step(1 / 60);
  expect(horn).toHaveBeenCalled();
  expect(pack.state()!.agents).not.toEqual(start.agents);
});

describe('the patrol meter’s first-growl hint', () => {
  it('replaces the growl’s own caption and is not a sound caption that later sounds can rotate out', () => {
    const { ctx, era, player, step, pack } = setup();
    const subtitle = vi.fn();
    Object.assign(ctx.ui.hud, { subtitle, staged: false });
    Object.assign(ctx.settings.state, { subtitles: true, reducedMotion: false, reducedFlash: false });
    era.set('1793-02');
    Object.assign(player.stats, { speed: 3.2, noise: 0.45, visibility: 1, lanternLit: false });
    pack.start({
      x: 0, z: 14, radius: 30, intensity: 0.3, hounds: 3, pikeur: false, seed: 11,
      beats: [{ a: { x: -8, z: 10 }, b: { x: 8, z: 12 } }, { a: { x: 8, z: 16 }, b: { x: -8, z: 18 } }, { a: { x: -6, z: 20 }, b: { x: 6, z: 22 } }],
    });
    for (let i = 0; i < 20 * 60 && pack.state()!.state === 'calm'; i++) step(1 / 60);
    expect(pack.state()!.state).toBe('suspicious');
    const lines = subtitle.mock.calls.map(([who, text]) => ({ who, text: String(text) }));
    const hints = lines.filter((l) => l.text.includes('bis das Auge zu ist'));
    expect(hints).toEqual([{ who: '', text: '[Knurren] Stehen bleiben oder ducken (C). Dann warten, bis das Auge zu ist.' }]);
    // the plain growl caption (ctx.t is the key here) does not come up beside it
    expect(lines.filter((l) => l.text === 'hunt.sound.growl')).toEqual([]);
  });
});

it.each([[1222, -1118], [1272, -968], [1040, -902], [843, -883]])(
  're-arms the February parforce at the parterre after a catch at %s/%s', async (x, z) => {
    const { ctx, element, era, events, player, state, step, pack } = setup();
    vi.mocked(ctx.systems.get).mockReturnValue(story);
    await initStory(ctx, element);
    era.set('1793-02');
    player.position.set(1222, 0, -1118);
    state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_10' };
    state.mutable.flags['k2.anker_b'] = true;
    events.on('shift:request', ({ to }) => era.set(to));
    events.emit('game:start', { resumed: true });
    story.update(0.1);
    story.update(4.1);
    expect(pack.mode()?.mode).toBe('parforce');

    player.position.set(x, 0, z);
    pack.catch();
    step(2.2);
    step(0);
    story.update(3);
    expect(era.current).toBe('today');
    story.update(0.1);
    era.set('1793-02');
    for (let frame = 0; frame < 30; frame++) story.update(0.1);
    expect(player.position.distanceTo(new Vector3(1272, 0, -968))).toBeLessThan(8);
    expect(pack.mode()?.mode).toBe('parforce');
    expect(state.state.systems.story?.objective?.id).toBe('k2.parterre');
  },
);

// The empty lantern ends the chase through the story's own curtain (no `player:caught`), and the
// wake line promises the parterre for every catch in the hunt.
it('re-arms the February parforce at the parterre after the lantern runs dry in the chase', async () => {
  const { ctx, element, era, events, player, state, pack } = setup();
  vi.mocked(ctx.systems.get).mockReturnValue(story);
  await initStory(ctx, element);
  era.set('1793-02');
  player.position.set(1222, 0, -1118);
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_10' };
  state.mutable.flags['k2.anker_b'] = true;
  events.on('shift:request', ({ to }) => era.set(to));
  events.emit('game:start', { resumed: true });
  story.update(0.1);
  story.update(4.1);
  expect(pack.mode()?.mode).toBe('parforce');
  expect(state.state.systems.story?.meters.oil).toBeDefined();

  player.position.set(1040, 0, -902);
  events.emit('lantern:empty', {});
  story.update(3);
  expect(era.current).toBe('today');
  story.update(0.1);
  era.set('1793-02');
  for (let frame = 0; frame < 30; frame++) story.update(0.1);
  expect(player.position.distanceTo(new Vector3(1272, 0, -968))).toBeLessThan(8);
  expect(pack.mode()?.mode).toBe('parforce');
});

it('fills the February lantern on crossing the Parkzaun but leaves it for the player to light', async () => {
  const { ctx, element, era, events, player, state, lamp } = setup();
  await initStory(ctx, element);
  player.position.set(1672, 0, -408);
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_0' };
  state.mutable.inventory.clues.push('clue.k2.marlene');
  events.emit('game:start', { resumed: true });
  lamp.setOil(0.25);
  era.set('1793-02');
  story.update(0.1);
  story.update(0.1);
  expect(state.state.systems.story?.beat).toBe('k2_1');
  expect(lamp.state()).toMatchObject({ lit: false, oil: 1 });
});

it('replaces an old trail caption when the patrol horn changes signal', () => {
  const { ctx, era, pack, step } = setup();
  const active = new Set<string>();
  const subtitle = (_speaker: string | null, text: string) => {
    active.add(text);
    return () => { active.delete(text); };
  };
  Object.assign(ctx.ui.hud, { subtitle });
  Object.assign(ctx.settings.state, { subtitles: true });
  era.set('1793-02');
  pack.start({ mode: 'patrol', x: 0, z: 15, radius: 25, hounds: 3, seed: 11 });
  const sim = pack.sim()!;
  sim.emit({ type: 'horn', signal: 'found', x: 0, z: 15 });
  step(1 / 60);
  expect([...active].filter((text) => text.includes('.horn.'))).toHaveLength(1);
  sim.emit({ type: 'horn', signal: 'lost', x: 0, z: 15, pursued: true });
  step(1 / 60);
  expect([...active].filter((text) => text.includes('.horn.'))).toHaveLength(1);
});
