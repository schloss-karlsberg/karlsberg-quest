import { Scene, Vector3 } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { loadBundledContent } from '../src/content/db';
import type { GameContext } from '../src/core/context';
import { createInitialState } from '../src/core/state';
import chronik from '../src/systems/chronik';
import { createStorySlice } from '../src/systems/story/engine';
import { explorationSession } from './exploration-fixture';
import { inputSurface } from './player-fixture';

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
    input: { wasPressed: pressed, consumePress: () => true, isDown: held, wasCancelled: () => false },
    camera: { fov: 55 }, renderer: { domElement: { height: 360 } },
    pause: { paused: false }, settings: { state: { reducedMotion: true } },
    world: { heightAt: () => 0 }, systems: new Map(),
    post: { uniforms: { uDesaturate: { value: 0 } } },
    audio: { createSource3D: () => null, bus: () => null, noise: () => null },
    ui: { layer: element, modals: { count: 0 }, cards: { modal() {} }, hud: { prompt, subtitle() {} } },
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

// Keep this table exhaustive over campaign echo and lantern clues. A newly authored gate must
// demonstrate the prompt the player gets at its actual position before it can enter the campaign.
const listeningSteps = [
  ['k1_1', 'clue.k1.wache', 'admission', null],
  ['k1_3', 'clue.k1.mannlich', 'hold', 'chronik.prompt.listen'],
  ['k1_3', 'clue.k1.mannlich_lohn', 'hold', 'chronik.prompt.listen'],
  ['k1_9', 'echo.k1.mannlich_menagerie', 'hold', 'chronik.prompt.listen'],
  ['k1_12', 'clue.k1.feuerwerk', 'lantern off', 'chronik.prompt.light'],
  ['k1_13', 'clue.k1.seite', 'lantern on', 'chronik.prompt.dark'],
  ['k2_1', 'clue.k2.zaun', 'lantern on', 'chronik.prompt.dark'],
  ['k2_3', 'clue.k2.orangerie', 'hold', 'chronik.prompt.listen'],
  ['k2_4', 'clue.k2.wache', 'hold', 'chronik.prompt.listen'],
  ['k2_5', 'clue.k2.warnung', 'hold', 'chronik.prompt.listen'],
  ['k2_6', 'clue.k2.abschied', 'hold', 'chronik.prompt.listen'],
  ['k2_8', 'clue.k2.fackeln', 'hold', 'chronik.prompt.listen'],
  ['k2_11', 'clue.k2.landremont', 'hold', 'chronik.prompt.listen'],
  ['k3_1', 'clue.k3.stroh', 'hold', 'chronik.prompt.listen'],
  ['k3_1', 'clue.k3.kuechenhof', 'hold', 'chronik.prompt.listen'],
  ['k3_1', 'clue.k3.koenig', 'hold', 'chronik.prompt.listen'],
  ['k3_1', 'clue.k3.galerie', 'hold', 'chronik.prompt.listen'],
  ['k3_2', 'clue.k3.fackel', 'hold', 'chronik.prompt.listen'],
  ['k4_2', 'clue.k4.karren', 'hold', 'chronik.prompt.listen'],
  ['k4_3', 'echo.k4.rueckwaerts', 'hold', 'chronik.prompt.listen'],
  ['k4_8', 'clue.k4.laub_1840', 'hold', 'chronik.prompt.listen'],
] as const;

it('covers every tour and campaign echo or lantern gate in the interaction table', () => {
  const clues = [...loadBundledContent().clues.values()].filter((c) =>
    /^(tour|k[1-4])$/.test(c.chapter ?? '') && (c.kind === 'echo' || c.needsLantern || c.requires?.lantern !== undefined));
  expect(listeningSteps.map(([, id]) => id).sort()).toEqual(clues.map((c) => c.id).sort());
});

it.each(listeningSteps)('%s %s gives the %s instruction at the clue', (beat, id, condition, hint) => {
  const { ctx, state, events, prompt } = setup();
  const clue = ctx.content.clues.get(id)!;
  const era = Array.isArray(clue.where.era) ? clue.where.era[0]! : clue.where.era;
  ctx.era.set(era);
  ctx.player.position.set(clue.where.x, 0, clue.where.z);
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: clue.chapter!, beat };
  state.mutable.inventory.clues = [...ctx.content.clues.keys()].filter((key) => key !== id);
  for (const flag of clue.requires?.flags ?? []) state.mutable.flags[flag] = condition !== 'admission';
  const lit = condition === 'lantern off';
  ctx.player.stats.lanternLit = lit;
  const start = vi.fn();
  events.on('echo:start', start);
  chronik.frame(0.2, ctx);
  expect(start).not.toHaveBeenCalled();

  if (condition === 'admission') {
    expect(prompt).not.toHaveBeenCalled();
    state.mutable.flags['court.admitted'] = true;
    chronik.frame(0.2, ctx);
    expect(start).toHaveBeenCalledWith({ id });
  } else if (condition === 'hold') {
    expect(prompt).toHaveBeenLastCalledWith('E', hint, 'chronik');
  } else {
    expect(prompt).toHaveBeenLastCalledWith('L', hint, 'chronik');
    Object.defineProperty(ctx.input, 'touchMode', { value: true });
    chronik.frame(0.2, ctx);
    expect(prompt).toHaveBeenLastCalledWith('Laterne', hint, 'chronik');
    ctx.player.stats.lanternLit = !lit;
    events.emit('lantern:toggle', { lit: !lit });
    chronik.frame(0.2, ctx);
    expect(prompt).toHaveBeenLastCalledWith('Aktion', lit ? 'chronik.prompt.listen' : 'chronik.prompt.examine', 'chronik');
  }
});

it.each([
  ['clue.k3.lehnstuhl', 'chronik.prompt.examine'],
  ['clue.k3.galerie', 'chronik.prompt.listen'],
])('the active %s interaction wins over Peter and over nearby ambient clues', (id, hint) => {
  const { ctx, events, state, pressed, prompt } = setup();
  const clue = ctx.content.clues.get(id)!;
  ctx.era.set('1793-07');
  ctx.player.position.set(clue.where.x, 0, clue.where.z);
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_1' };
  state.mutable.flags['npc.near'] = 'peter';
  ctx.questClueActive = (candidate) => candidate === id;
  const started = vi.fn();
  events.on('echo:start', started);
  chronik.frame(0.2, ctx);
  expect(prompt).toHaveBeenLastCalledWith('E', hint, 'chronik', { objective: true });
  expect(ctx.chronikClaimsListen?.()).toBe(true);
  pressed.mockReturnValueOnce(true);
  chronik.update(1 / 60, ctx);
  if (clue.kind === 'echo') {
    expect(started).not.toHaveBeenCalled();
    chronik.update(1, ctx);
    expect(started).toHaveBeenCalledExactlyOnceWith({ id });
  } else {
    expect(started).not.toHaveBeenCalled();
    expect(state.state.inventory.clues).toContain(id);
  }
});

it('times Laub’s Rondell reminder only while nearby and removes the lantern hint on leaving or shifting', () => {
  const { ctx, events, state, prompt, pressed } = setup();
  ctx.era.set('1789');
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_12' };
  const voice = vi.fn();
  const start = vi.fn();
  events.on('dialogue:say', voice);
  events.on('echo:start', start);
  const lit = (on: boolean) => {
    ctx.player.stats.lanternLit = on;
    events.emit('lantern:toggle', { lit: on });
    chronik.frame(0.2, ctx);
  };
  const move = (x: number, z: number) => {
    ctx.player.position.set(x, 0, z);
    chronik.frame(0.2, ctx);
  };
  move(1815, 348);
  lit(true);
  pressed.mockReturnValueOnce(true);
  chronik.update(1.5, ctx);
  expect(start).not.toHaveBeenCalled();
  expect(voice).not.toHaveBeenCalled();
  move(1800, 300);
  chronik.update(1, ctx);
  expect(prompt).toHaveBeenLastCalledWith(null, undefined, 'chronik');
  move(1815, 348);
  chronik.update(2.5, ctx);
  expect(voice).not.toHaveBeenCalled();
  chronik.update(0.5, ctx);
  expect(voice).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'laub.k1.rondell-licht' }));
  lit(false);
  pressed.mockReturnValueOnce(true);
  chronik.update(1, ctx);
  expect(start).toHaveBeenCalledExactlyOnceWith({ id: 'clue.k1.feuerwerk' });

  events.emit('player:caught', { by: 'pack' });
  state.mutable.inventory.clues.push('clue.k1.feuerwerk');
  move(1811, 363);
  expect(prompt).toHaveBeenLastCalledWith('L', 'chronik.prompt.dark', 'chronik');
  ctx.era.set('today');
  expect(prompt).toHaveBeenLastCalledWith(null, undefined, 'chronik');
});


it('leaves ambient interaction input to a currently facing speaker, even when the saved near flag disagrees', () => {
  const { ctx, state, events, pressed } = setup();
  ctx.era.set('1793-07');
  ctx.player.position.set(1205, 0, -1110);
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_1' };
  const id = 'clue.k3.lehnstuhl';
  state.mutable.inventory.clues = [...ctx.content.clues.keys()].filter((key) => key !== id);
  const found = vi.fn();
  events.on('clue:found', found);

  ctx.npcTalkAvailable = () => true;
  pressed.mockReturnValueOnce(true);
  chronik.update(1 / 60, ctx);
  expect(found).not.toHaveBeenCalled();

  state.mutable.flags['npc.near'] = 'peter';
  ctx.npcTalkAvailable = () => false;
  pressed.mockReturnValueOnce(true);
  chronik.update(1 / 60, ctx);
  expect(found).toHaveBeenCalledExactlyOnceWith({ id, kind: 'object' });
});


it.each(['keyboard', 'touch'] as const)('requires a fresh %s press for an echo after dialogue closes', (source) => {
  const { input } = inputSurface();
  const { ctx, state, events } = setup();
  ctx.input = input;
  ctx.era.set('1796');
  ctx.player.position.set(497, 0, -900);
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_2' };
  const start = vi.fn();
  events.on('echo:start', start);
  const listen = (down: boolean) => {
    if (source === 'keyboard') input.simulate('KeyE', down);
    else input.press('listen', down);
  };

  listen(true);
  input.enabled = false;
  Object.assign(ctx.ui.modals, { count: 1 });
  if (source === 'touch') input.releaseVirtual();
  Object.assign(ctx.ui.modals, { count: 0 });
  input.enabled = true;
  chronik.update(1, ctx);
  expect(input.isDown('listen')).toBe(source === 'keyboard'); // gate reads the held action
  expect(start).not.toHaveBeenCalled();

  listen(false);
  listen(true);
  chronik.update(1 / 60, ctx);
  input.endStep();
  expect(input.isDown('listen')).toBe(true);
  expect(start).not.toHaveBeenCalled();
  chronik.update(1, ctx);
  expect(start).toHaveBeenCalledExactlyOnceWith({ id: 'clue.k4.karren' });
});


it('restores E for the grey book after the trapdoor clue card closes', () => {
  const { ctx, state, pressed, prompt } = setup();
  const trapdoor = 'clue.k3.falltuer';
  const book = 'clue.k3.chronik';
  const { x, z } = ctx.content.clues.get(book)!.where;
  ctx.era.set('1793-07');
  ctx.player.position.set(x, 0, z);
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_1' };
  state.mutable.inventory.clues = [...ctx.content.clues.keys()].filter((key) => key !== trapdoor && key !== book);
  ctx.questClueActive = (id) => id === trapdoor || id === book;
  const press = () => {
    pressed.mockReturnValueOnce(true);
    chronik.update(1 / 60, ctx);
  };

  press();
  expect(state.state.inventory.clues).toContain(trapdoor);
  expect(prompt).toHaveBeenLastCalledWith('E', 'chronik.prompt.examine', 'chronik', { objective: true });
  Object.assign(ctx.ui.modals, { count: 1 });
  press();
  expect(prompt).toHaveBeenLastCalledWith(null, undefined, 'chronik');
  expect(state.state.inventory.clues).not.toContain(book);

  Object.assign(ctx.ui.modals, { count: 0 });
  chronik.update(1 / 60, ctx);
  expect(prompt).toHaveBeenLastCalledWith('E', 'chronik.prompt.examine', 'chronik', { objective: true });
  press();
  expect(state.state.inventory.clues).toContain(book);
});
