import { afterEach, expect, it, vi } from 'vitest';
import { loadBundledContent } from '../src/content/db';
import { createInitialState } from '../src/core/state';
import chronik from '../src/systems/chronik';
import { createStorySlice } from '../src/systems/story/engine';
import { chronikSession as setup } from './chronik-fixture';
import { inputSurface } from './player-fixture';

afterEach(() => {
  chronik.dispose();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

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

  // The authored cue can take over from the earlier memory. A catch can still interrupt it.
  state.mutable.systems.story.beat = 'k2_11';
  events.emit('echo:play', { id: 'clue.k2.landremont' });
  expect(start).toHaveBeenCalledTimes(2);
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
    expect(prompt.mock.lastCall?.[1]).toBeUndefined();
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

// Next inspectable clue along the campaign or side-quest route. Some routes have travel,
// fights, spoken grants or a change of era between the two interactions.
const echoSuccessors = [
  ['clue.k1.wache', 'clue.k1.fluegel'],
  ['clue.k1.mannlich', 'clue.k1.mannlich_lohn'],
  ['clue.k1.mannlich_lohn', 'clue.k1.festplan'],
  ['echo.k1.mannlich_menagerie', 'clue.k1.baerenkaesten'],
  ['clue.k1.feuerwerk', 'clue.k1.seite'],
  ['clue.k2.orangerie', 'clue.k2.wache'],
  ['clue.k2.wache', 'clue.k2.wachbuch'],
  ['clue.k2.warnung', 'clue.k2.abschied'],
  ['clue.k2.abschied', 'clue.k2.jagdmesser'],
  ['clue.k2.fackeln', 'clue.k2.esebeck'],
  ['clue.k2.landremont', 'clue.k2.laterne'],
  ['clue.k3.stroh', 'clue.k3.lehnstuhl'],
  ['clue.k3.kuechenhof', 'clue.k3.waffen'],
  ['clue.k3.kuechenhof', 'clue.k3.kisten'],
  ['clue.k3.koenig', 'clue.k3.galerie'],
  ['clue.k3.galerie', 'clue.k3.falltuer'],
  ['clue.k3.fackel', 'clue.k3.festsaal'],
  ['clue.k4.karren', 'clue.k4.hohenburg'],
  ['echo.k4.rueckwaerts', 'clue.k4.pacht'],
  ['clue.k4.laub_1840', 'clue.k4.zwingerhaus'],
] as const;

it('audits a successor for every shipped echo in the tour and the four past chapters', () => {
  const echoes = [...loadBundledContent().clues.values()].filter((c) =>
    /^(tour|k[1-4])$/.test(c.chapter ?? '') && c.kind === 'echo');
  expect([...new Set(echoSuccessors.map(([id]) => id))].sort()).toEqual(echoes.map((c) => c.id).sort());
});

it.each(echoSuccessors)('lets the next clue take E after %s → %s', (id, nextId) => {
  const { ctx, events, state, pressed, held, prompt } = setup();
  const echo = ctx.content.clues.get(id)!;
  const next = ctx.content.clues.get(nextId)!;
  const firstEra = [echo.where.era].flat()[0]!;
  const nextEra = [next.where.era].flat()[0]!;
  ctx.era.set(firstEra);
  const beat = listeningSteps.find(([, key]) => key === id)![0];
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: echo.chapter!, beat };
  state.mutable.inventory.clues = [...ctx.content.clues.keys()].filter((key) => key !== id && key !== nextId);
  for (const flag of [...echo.requires?.flags ?? [], ...next.requires?.flags ?? []]) state.mutable.flags[flag] = true;
  const start = vi.fn();
  const end = vi.fn();
  events.on('echo:start', start);
  events.on('echo:end', end);

  ctx.player.stats.lanternLit = (echo.requires?.lantern ?? echo.needsLantern) === true;
  ctx.player.position.set(echo.where.x, 0, echo.where.z);
  chronik.frame(0.2, ctx);
  if (!start.mock.calls.length) {
    expect(prompt).toHaveBeenLastCalledWith('E', 'chronik.prompt.listen', 'chronik');
    pressed.mockReturnValueOnce(true);
    chronik.update(0.9, ctx);
  }
  expect(start).toHaveBeenCalledExactlyOnceWith({ id });

  const sharesPlace = Math.hypot(next.where.x - echo.where.x, next.where.z - echo.where.z) <= echo.where.radius;
  // For shared-location prerequisites, wait for the memory to finish. Leaving for a distinct
  // clue with no prerequisite lets the player interact immediately, even inside a large leash.
  if (firstEra !== nextEra || (sharesPlace && next.requires?.clues?.includes(id))) {
    for (let i = 0; i < 60 * 90 && !end.mock.calls.length; i++) chronik.update(1 / 60, ctx);
    expect(end).toHaveBeenCalledExactlyOnceWith({ id });
  }
  ctx.era.set(nextEra);
  ctx.player.position.set(next.where.x, 0, next.where.z);
  ctx.player.stats.lanternLit = (next.requires?.lantern ?? next.needsLantern) === true;
  chronik.update(1 / 60, ctx);
  chronik.frame(1 / 60, ctx);
  expect(prompt.mock.lastCall?.[0]).toBe('E');
  pressed.mockReturnValueOnce(true);
  held.mockReturnValue(next.kind === 'echo');
  chronik.update(0.9, ctx);
  if (next.kind === 'echo') expect(start).toHaveBeenLastCalledWith({ id: nextId });
  else expect(state.state.inventory.clues).toContain(nextId);
  expect(state.state.inventory.clues).toContain(id);
});

it('advances in game time without a rendered frame and releases the scene on departure', () => {
  const { ctx, state, events } = setup();
  ctx.era.set('1793-07');
  const id = 'clue.k3.kuechenhof';
  const found = vi.fn();
  events.on('echo:end', found);
  ctx.player.position.set(1212, 0, -1180);
  events.emit('echo:play', { id });
  chronik.frame(0, ctx);
  const hooks = window.kq!.chronik!;
  for (let i = 0; i < 60 * 5; i++) chronik.update(1 / 60, ctx);
  expect(hooks.echo()).toMatchObject({ id, t: expect.any(Number), walking: false });
  expect(hooks.echo().t).toBeCloseTo(5);
  ctx.player.position.set(1100, 0, -1180);
  chronik.update(1 / 60, ctx);
  expect(hooks.echo()).toMatchObject({ id: null, walking: true });
  expect(found).toHaveBeenCalledExactlyOnceWith({ id });
  expect(state.state.inventory.clues).toContain(id);
  expect(ctx.ui.cards.modal).not.toHaveBeenCalled();
});

it('removes the E prompt whenever the visible clue action is blocked', () => {
  const { ctx, events, state, pressed, prompt, modals } = setup();
  const id = 'clue.k3.kisten';
  ctx.era.set('1793-07');
  ctx.player.position.set(1188.6, 0, -1178.2);
  state.mutable.inventory.clues = [...ctx.content.clues.keys()].filter((key) => key !== id);
  const tick = () => { chronik.update(1 / 60, ctx); chronik.frame(1 / 60, ctx); };
  tick();
  expect(prompt).toHaveBeenLastCalledWith('E', 'chronik.prompt.examine', 'chronik');
  for (const flag of ['npc.near', 'e.owner']) {
    state.mutable.flags[flag] = true;
    pressed.mockReturnValueOnce(true);
    tick();
    expect(prompt).toHaveBeenLastCalledWith(null, undefined, 'chronik');
    expect(state.state.inventory.clues).not.toContain(id);
    delete state.mutable.flags[flag];
    tick();
    expect(prompt).toHaveBeenLastCalledWith('E', 'chronik.prompt.examine', 'chronik');
  }
  modals.count = 1;
  pressed.mockReturnValueOnce(true);
  tick();
  expect(prompt).toHaveBeenLastCalledWith(null, undefined, 'chronik');
  expect(state.state.inventory.clues).not.toContain(id);
  modals.count = 0;
  tick();
  expect(prompt).toHaveBeenLastCalledWith('E', 'chronik.prompt.examine', 'chronik');
  events.emit('shift:begin', { from: '1793-07', to: 'today' });
  expect(prompt).toHaveBeenLastCalledWith(null, undefined, 'chronik');
});

it('leaves the gallery measurement to the survey tool instead of offering E', () => {
  const { ctx, state, events, pressed, held, prompt } = setup();
  const id = 'clue.k3.messen';
  const clue = ctx.content.clues.get(id)!;
  const { x, z } = clue.where;
  ctx.era.set('1793-07');
  ctx.player.position.set(x, 0, z);
  state.mutable.skills.kartograf = 3;
  state.mutable.inventory.clues = [...ctx.content.clues.keys()].filter((key) => key !== id);

  chronik.frame(1 / 60, ctx);
  expect(prompt).not.toHaveBeenCalled();
  expect(ctx.chronikTapAvailable?.()).toBe(false);
  held.mockReturnValue(false);
  pressed.mockReturnValueOnce(true);
  chronik.update(1 / 60, ctx);
  expect(state.state.inventory.clues).not.toContain(id);

  const point = { x, y: 0, z };
  events.emit('measure:done', { a: point, b: point, distance: 80, horizontal: 80, rise: 0 });
  chronik.update(1.3, ctx);
  expect(state.state.inventory.clues).toContain(id);
});

it('ignores a delayed story echo after an era shift or after the memory was heard', () => {
  const { ctx, state, events } = setup();
  const id = 'clue.k2.orangerie';
  const start = vi.fn();
  events.on('echo:start', start);
  ctx.era.set('today');
  events.emit('echo:play', { id });
  expect(start).not.toHaveBeenCalled();

  ctx.era.set('1793-02');
  events.emit('shift:begin', { from: '1793-02', to: 'today' });
  events.emit('echo:play', { id });
  expect(start).not.toHaveBeenCalled();
  events.emit('shift:done', { from: 'today', to: '1793-02' });
  events.emit('echo:play', { id });
  expect(start).toHaveBeenCalledExactlyOnceWith({ id });

  ctx.player.position.set(1100, 0, -960);
  chronik.update(1 / 60, ctx);
  expect(state.state.inventory.clues).toContain(id);
  events.emit('echo:play', { id });
  expect(start).toHaveBeenCalledTimes(1);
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
