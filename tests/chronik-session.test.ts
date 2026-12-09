import { afterEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadBundledContent } from '../src/content/db';
import { createInitialState } from '../src/core/state';
import chronik from '../src/systems/chronik';
import { buildContent, clueStatus, requiredScan, type ClueEnv } from '../src/systems/chronik/logic';
import { toggle } from '../src/systems/hunt/lanternLogic';
import { stageEcho } from '../src/systems/chronik/staging';
import { createStorySlice } from '../src/systems/story/engine';
import survey from '../src/systems/survey';
import { chronikSession as setup } from './chronik-fixture';
import { inputSurface } from './player-fixture';

afterEach(() => {
  chronik.dispose();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each(['load', 'new', 'title'] as const)('discards an unfinished echo when leaving the game (%s)', (reason) => {
  const { events, state, save, scene } = setup();
  const start = vi.fn();
  const end = vi.fn();
  events.on('echo:start', start);
  events.on('echo:end', end);
  events.emit('echo:play', { id: 'clue.k2.landremont' });
  expect(start).toHaveBeenCalledExactlyOnceWith({ id: 'clue.k2.landremont' });
  expect(scene.getObjectByName('chronik-echo')).toBeDefined();

  if (reason === 'load') expect(save.load('earlier')).toBe(true);
  else if (reason === 'title') events.emit('game:title', {});
  else state.replace(createInitialState(), 'new');

  expect(end).toHaveBeenCalledExactlyOnceWith({ id: 'clue.k2.landremont', aborted: true });
  expect(scene.getObjectByName('chronik-echo')).toBeUndefined();
  expect(state.state.inventory.clues).toEqual([]);
});

it.each([
  ['clue.k1.feuerwerk', 'esebeck', 'Bleiben Sie ferne', 390],
  ['clue.k3.fackel', 'mannlich', 'Dann setzte es der Kommissär', 461],
] as const)('attributes the sourced speech in %s without a fiction tag', (id, speaker, opening, page) => {
  const { ctx, events } = setup();
  const clue = ctx.content.clues.get(id)!;
  const subtitle = vi.spyOn(ctx.ui.hud, 'subtitle');
  ctx.era.set([clue.where.era].flat()[0]!);
  ctx.player.position.set(clue.where.x, 0, clue.where.z);
  events.emit('echo:play', { id });
  for (let i = 0; i < 80; i++) chronik.update(0.5, ctx);
  const caption = subtitle.mock.calls.find(([, text]) => text.includes(opening));
  expect(caption?.[0]).toBe(ctx.content.speakers.get(speaker)?.name_de);
  expect(caption?.[1]).toContain(`„${opening}`);
  expect(caption?.[1]).toContain(`Mannlich, 1910, S. ${page}`);
  expect(caption?.[3]).toBe(false);
  expect(subtitle.mock.calls.some(([, , , fiction]) => fiction)).toBe(true);
});

it.each([false, true])('uses actual earlier echo credit for the short Orangerie memory (%s)', (earlier) => {
  const { ctx, state, events } = setup();
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_2' };
  const id = 'clue.k2.orangerie';
  const clue = ctx.content.clues.get(id)!;
  ctx.era.set('1793-02');
  ctx.player.position.set(clue.where.x, 0, clue.where.z);
  if (earlier) state.mutable.inventory.clues.push('clue.k1.feuerwerk');
  const noted = vi.fn();
  events.on('chronik:noted', noted);
  events.emit('echo:play', { id });
  for (let frame = 0; frame < 60 * 25; frame++) chronik.update(1 / 60, ctx);
  expect(state.state.inventory.clues).toContain(id);
  expect(noted).toHaveBeenCalledTimes(earlier ? 1 : 0);
});

it('leaves the Zwingerhaus clue unprompted while the visitor must lie down', () => {
  const { ctx, state, pressed, prompt } = setup();
  const id = 'clue.k4.zwingerhaus';
  const clue = ctx.content.clues.get(id)!;
  ctx.era.set('today');
  ctx.player.position.set(clue.where.x, 0, clue.where.z);
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_12' };
  const reveals = vi.fn();
  ctx.events.on('clue:found', reveals);
  chronik.frame(0.25, ctx);
  expect(prompt).not.toHaveBeenCalledWith('E', expect.any(String), 'chronik');
  pressed.mockReturnValueOnce(true);
  chronik.update(1 / 60, ctx);
  expect(reveals).not.toHaveBeenCalled();
  state.mutable.systems.story.beat = 'k4_13';
  chronik.frame(0.25, ctx);
  expect(prompt).toHaveBeenLastCalledWith('E', expect.any(String), 'chronik');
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
  expect(prompt).toHaveBeenLastCalledWith('E', 'chronik.prompt.longer', 'chronik');
  expect(start).not.toHaveBeenCalled();

  held.mockReturnValue(true);
  pressed.mockReturnValueOnce(true);
  chronik.update(0.6, ctx);
  expect(start).not.toHaveBeenCalled();
  chronik.update(0.35, ctx);
  expect(start).toHaveBeenCalledExactlyOnceWith({ id: 'clue.k4.karren' });
});

it('holds the card slot while E is held to listen, so a waiting page cannot take the hold', () => {
  const { ctx, state, pressed, held } = setup();
  ctx.era.set('1796');
  ctx.player.position.set(497, 0, -900);
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_2' };
  const hold = vi.mocked(ctx.ui.cards.hold);
  chronik.frame(0.2, ctx);
  held.mockReturnValue(true);
  pressed.mockReturnValueOnce(true);
  chronik.update(1 / 60, ctx);
  // the hold meter replaces the prompt, so the slot itself must stay taken
  expect(hold).toHaveBeenLastCalledWith('chronik-listen', true);
  held.mockReturnValue(false);
  chronik.update(1 / 60, ctx);
  expect(hold).toHaveBeenLastCalledWith('chronik-listen', false);
});

const campaignClues = [...buildContent(loadBundledContent().packs).clues.values()].filter((clue) =>
  /^(tour|k[1-4])$/.test(clue.chapter ?? ''));
const clueCases = campaignClues.flatMap((clue) => [clue.where.era].flat().map((era) => ({ clue, id: clue.id, era })));

it.each(clueCases)('$id in $era prompts for its live prerequisite and accepts the matching gesture', ({ clue, id, era }) => {
  const { ctx, state, events, pressed, held, prompt } = setup();
  ctx.era.set(era);
  ctx.player.position.set(clue.where.x, 0, clue.where.z);
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: clue.chapter!, beat: '' };
  state.mutable.inventory.clues = [...ctx.content.clues.keys()].filter((key) => key !== id);
  for (const flag of clue.requires?.flags ?? []) state.mutable.flags[flag] = true;
  if (clue.requires?.skill) {
    const [skill, level] = clue.requires.skill.split(':');
    state.mutable.skills[skill!] = Number(level ?? 1);
  }
  const environment = (): ClueEnv => ({
    found: state.state.inventory.clues, flags: state.state.flags, skills: state.state.skills,
    scanMode: ctx.world.scanMode, lanternLit: ctx.player.stats.lanternLit,
  });
  const start = vi.fn();
  events.on('echo:start', start);
  const step = () => { chronik.update(1 / 60, ctx); chronik.frame(1 / 60, ctx); };
  const listen = () => pressed.mockImplementationOnce((action) => action === 'listen');
  const clear = () => expect(state.state.inventory.clues).not.toContain(id);

  // Progression gates keep the clue out of the interaction pool until the previous step is earned.
  for (const flag of clue.requires?.flags ?? []) {
    delete state.mutable.flags[flag];
    listen();
    step();
    expect(prompt).not.toHaveBeenCalled();
    clear();
    state.mutable.flags[flag] = true;
  }
  for (const pre of clue.requires?.clues ?? []) {
    const found = state.mutable.inventory.clues;
    found.splice(found.indexOf(pre), 1);
    chronik.frame(1 / 60, ctx);
    expect(window.kq!.chronik!.target()).not.toBe(id);
    listen();
    step();
    clear();
    if (!found.includes(pre)) found.push(pre);
    held.mockReturnValue(false);
    step();
    held.mockReturnValue(true);
  }
  Object.assign(ctx.world, { scanMode: requiredScan(clue) });
  if (clue.requires?.skill === 'kartograf:3') {
    listen();
    step();
    expect(prompt).not.toHaveBeenCalled();
    clear();
    return;
  }

  // Probe both lantern states and every lower scan mode. The runtime status determines which
  // player-controlled prerequisite must replace the interaction.
  for (const lanternLit of [false, true]) {
    ctx.player.stats.lanternLit = lanternLit;
    const status = clueStatus(clue, environment());
    if (status !== 'needs-lantern' && status !== 'needs-dark') continue;
    listen();
    step();
    const hint = status === 'needs-dark' ? 'chronik.prompt.light' : 'chronik.prompt.dark';
    expect(prompt).toHaveBeenLastCalledWith('L', hint, 'chronik');
    expect(start).not.toHaveBeenCalled();
    clear();
    Object.assign(ctx.input, { touchMode: true });
    step();
    expect(prompt).toHaveBeenLastCalledWith('Laterne', hint, 'chronik');
    Object.assign(ctx.input, { touchMode: false });
    const lantern = { lit: lanternLit, oil: 1, seconds: 100 };
    const result = toggle(lantern);
    expect(result).toBe(!lanternLit);
    ctx.player.stats.lanternLit = result!;
    events.emit('lantern:toggle', { lit: result! });
    expect(clueStatus(clue, environment())).toBe('available');
  }

  ctx.player.stats.lanternLit = (clue.requires?.lantern ?? clue.needsLantern) === true;
  if (requiredScan(clue) > 0) {
    Object.assign(ctx.world, { scanMode: 0, setScanMode: (mode: typeof ctx.world.scanMode) => { Object.assign(ctx.world, { scanMode: mode }); } });
    Object.assign(ctx.input, { wasPressedWithShift: () => false });
    delete state.mutable.skills.relief;
    step();
    expect(window.kq!.chronik!.target()).not.toBe(id);
    state.mutable.skills.relief = requiredScan(clue);
  }
  for (let scan = 0; scan < requiredScan(clue); scan++) {
    Object.assign(ctx.world, { scanMode: scan });
    expect(clueStatus(clue, environment())).toBe('needs-scan');
    listen();
    step();
    expect(prompt).toHaveBeenLastCalledWith('2', `chronik.prompt.scan.${requiredScan(clue)}`, 'chronik');
    expect(start).not.toHaveBeenCalled();
    clear();
    pressed.mockImplementation((action) => action === 'scan');
    survey.update(1 / 60, ctx);
    pressed.mockReset();
    expect(ctx.world.scanMode).toBe(scan + 1);
  }
  Object.assign(ctx.world, { scanMode: requiredScan(clue) });
  expect(clueStatus(clue, environment())).toBe('available');
  step();
  if (clue.kind === 'echo' && clue.auto) {
    expect(start).toHaveBeenCalledExactlyOnceWith({ id });
    return;
  }

  const instruction = clue.kind === 'echo' ? 'chronik.prompt.listen' : clue.prompt_de ?? 'chronik.prompt.examine';
  expect(prompt).toHaveBeenLastCalledWith('E', instruction, 'chronik');
  listen();
  if (clue.kind === 'echo') {
    chronik.update(0.45, ctx);
    expect(start).not.toHaveBeenCalled();
    held.mockReturnValue(false);
    step();
    expect(start).not.toHaveBeenCalled();
    held.mockReturnValue(true);
    listen();
    chronik.update(0.95, ctx);
    expect(start).toHaveBeenCalledExactlyOnceWith({ id });
  } else {
    held.mockReturnValue(false);
    step();
    expect(state.state.inventory.clues).toContain(id);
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
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: echo.chapter!, beat: '' };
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
  if (firstEra !== nextEra || id === 'clue.k2.wache' || (sharesPlace && next.requires?.clues?.includes(id))) {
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
  const { ctx, state, events, prompt } = setup();
  ctx.input = input;
  input.touchMode = source === 'touch';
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
  if (source === 'touch') expect(prompt).toHaveBeenLastCalledWith('Aktion', 'chronik.prompt.listen', 'chronik');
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

it('keeps the gallery memory in the room and files it on crossing the threshold', () => {
  const { ctx, state, events } = setup();
  const id = 'clue.k3.galerie';
  const room = 'B06.1.bildergalerie';
  const clue = ctx.content.clues.get(id)!;
  const { x, z } = clue.where;
  ctx.era.set('1793-07');
  stageEcho(id, { roomBound: true });
  ctx.world.roomAnchor = () => ({ x, y: 0, z, roomId: room, building: 'KB-B06' });
  ctx.world.spaceAt = (px) => px <= x + 40 ? 5 : 6;
  ctx.player.position.set(x, 0, z);
  const end = vi.fn();
  events.on('echo:end', end);
  events.emit('echo:play', { id });
  for (const distance of [14, 38]) {
    ctx.player.position.x = x + distance;
    chronik.update(1 / 60, ctx);
    expect(end).not.toHaveBeenCalled();
  }
  expect(clue.where.anchor).toBe(room);
  ctx.player.position.x = x + 41;
  chronik.update(1 / 60, ctx);
  expect(end).toHaveBeenCalledExactlyOnceWith({ id });
  expect(state.state.inventory.clues).toContain(id);
});

it.each(echoSuccessors)('never credits a cut-short memory during danger (%s)', (id, nextId) => {
  const { ctx, events, state } = setup();
  const echo = ctx.content.clues.get(id)!;
  const { x, z, anchor } = echo.where;
  state.mutable.inventory.clues = [...ctx.content.clues.keys()].filter((clueId) => clueId !== id && clueId !== nextId);
  if (anchor) {
    ctx.world.roomAnchor = () => ({ x, y: 0, z, roomId: anchor, building: '' });
    ctx.world.spaceAt = (px) => px < x + 50 ? 1 : 2;
  }
  ctx.era.set([echo.where.era].flat()[0]!);
  Object.assign(ctx.ui.hud, { acting: (reason: string) => reason === 'combat' });
  ctx.player.position.set(echo.where.x, 0, echo.where.z);
  const end = vi.fn();
  events.on('echo:end', end);
  events.emit('echo:play', { id });
  ctx.player.position.set(echo.where.x + 100, 0, echo.where.z);
  chronik.update(0.1, ctx);
  expect(end).toHaveBeenCalledExactlyOnceWith({ id, aborted: true });
  expect(state.state.inventory.clues).not.toContain(id);

  ctx.player.position.set(echo.where.x, 0, echo.where.z);
  events.emit('echo:play', { id });
  for (let i = 0; i < 240 && end.mock.calls.length < 2; i++) chronik.update(0.5, ctx);
  expect(end).toHaveBeenLastCalledWith({ id });
  expect(state.state.inventory.clues).toContain(id);
  expect(state.state.inventory.clues).not.toContain(nextId);
});

it('keeps Landremont’s hunt memory playing outside its radius but beside the Laterne clue', () => {
  // Playtest of PR #210: the story started the memory at the rim of its trigger zone, 13 m from the
  // clue, where the Laterne clue (which requires it) already counts. The shortcut aborted it at 0 s.
  const { ctx, events, state } = setup();
  ctx.era.set('1793-02');
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_10' };
  state.mutable.inventory.clues.push('clue.k2.fackeln');
  ctx.player.position.set(1272, 0, -973);
  const end = vi.fn();
  events.on('echo:end', end);
  events.emit('echo:play', { id: 'clue.k2.landremont' });
  expect(ctx.chronikFullEcho?.()).toBe(true);
  for (let i = 0; i < 60; i++) chronik.update(1 / 60, ctx);
  expect(end).not.toHaveBeenCalled();
  expect(ctx.chronikFullEcho?.()).toBe(true);
});

it('starts Landremont’s hunt memory only inside the clue’s own radius', () => {
  const k2 = JSON.parse(readFileSync(new URL('../content/story/02-kapitel-2.story.json', import.meta.url), 'utf8')) as {
    beats: { id: string; on?: { id: string; when: unknown; do: { do: string; id?: string }[] }[] }[];
  };
  const clue = loadBundledContent().clues.get('clue.k2.landremont')!;
  const rule = k2.beats.find((b) => b.id === 'k2_10')!.on!.find((r) => r.do.some((a) => a.do === 'echo' && a.id === clue.id))!;
  const zone = JSON.stringify(rule.when).match(/"enter":\{"x":([-\d.]+),"z":([-\d.]+),"r":([\d.]+)/)!.slice(1).map(Number);
  const [x, z, r] = zone as [number, number, number];
  expect(Math.hypot(x - clue.where.x, z - clue.where.z) + r).toBeLessThanOrEqual(clue.where.radius ?? 0);
});

it.each([
  { id: 'clue.k2.wache', touch: false },
  { id: 'clue.k3.galerie', touch: false },
  { id: 'clue.k3.galerie', touch: true },
  { id: 'clue.k4.karren', touch: false },
])('credits a long echo without restoring its prompt ($id, touch $touch)', ({ id, touch }) => {
  const { ctx, state, events, pressed, held, prompt } = setup();
  ctx.input.touchMode = touch;
  const clue = ctx.content.clues.get(id)!;
  const { x, z, era } = clue.where;
  ctx.era.set([era].flat()[0]!);
  ctx.player.position.set(x, 0, z);
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: clue.chapter!, beat: id === 'clue.k2.wache' ? 'k2_4' : '' };
  state.mutable.inventory.clues = [...ctx.content.clues.keys()].filter((key) => key !== id);
  for (const flag of clue.requires?.flags ?? []) state.mutable.flags[flag] = true;
  ctx.player.stats.lanternLit = (clue.requires?.lantern ?? clue.needsLantern) === true;
  const notes = vi.fn();
  const lines = vi.fn();
  const ends = vi.fn();
  events.on('chronik:noted', notes);
  events.on('echo:line', lines);
  events.on('echo:end', ends);
  const overs = vi.fn();
  events.on('echo:over', overs);
  chronik.frame(0.2, ctx);
  const tick = (s: number) => { for (let i = 0; i < Math.round(s * 60); i++) chronik.update(1 / 60, ctx); };
  pressed.mockReturnValueOnce(true);
  tick(13);
  expect(state.state.inventory.clues).not.toContain(id);
  const before = lines.mock.calls.length;
  held.mockReturnValue(false);
  tick(0.1);
  expect(state.state.inventory.clues).toContain(id);
  expect(notes).toHaveBeenCalledExactlyOnceWith({ id });
  // Credited, but the captions play on: the scene's holds wait for echo:over.
  expect(ends).toHaveBeenCalledExactlyOnceWith({ id, continues: true });
  expect(overs).not.toHaveBeenCalled();
  expect(window.kq!.chronik!.echo().id).toBe(id);
  expect(prompt).toHaveBeenLastCalledWith(null, undefined, 'chronik');
  pressed.mockReturnValueOnce(true);
  tick(0.1);
  expect(prompt).toHaveBeenLastCalledWith(null, undefined, 'chronik');
  ctx.player.position.x += 2;
  tick(60);
  expect(lines.mock.calls.length).toBeGreaterThan(before);
  expect(ends).toHaveBeenCalledTimes(1);
  expect(overs).toHaveBeenCalledExactlyOnceWith({ id });
});

it('ends an early-credited memory once the player leaves earshot', () => {
  const { ctx, state, events, pressed, held } = setup();
  const id = 'clue.k3.galerie';
  const clue = ctx.content.clues.get(id)!;
  const { x, z, era } = clue.where;
  ctx.era.set([era].flat()[0]!);
  ctx.player.position.set(x, 0, z);
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: clue.chapter!, beat: '' };
  state.mutable.inventory.clues = [...ctx.content.clues.keys()].filter((key) => key !== id);
  for (const flag of clue.requires?.flags ?? []) state.mutable.flags[flag] = true;
  ctx.player.stats.lanternLit = (clue.requires?.lantern ?? clue.needsLantern) === true;
  const overs = vi.fn();
  events.on('echo:over', overs);
  chronik.frame(0.2, ctx);
  const tick = (s: number) => { for (let i = 0; i < Math.round(s * 60); i++) chronik.update(1 / 60, ctx); };
  pressed.mockReturnValueOnce(true);
  tick(13);
  held.mockReturnValue(false);
  tick(0.1);
  expect(state.state.inventory.clues).toContain(id);
  expect(overs).not.toHaveBeenCalled();
  // Earshot is the memory's leash (at least 16 m, or its radius plus 10 m) round its centre.
  const leash = Math.max(16, (clue.where.radius ?? 0) + 10);
  ctx.player.position.x += leash - 2;
  tick(0.1);
  expect(overs).not.toHaveBeenCalled();
  ctx.player.position.x += 4;
  tick(0.1);
  expect(overs).toHaveBeenCalledExactlyOnceWith({ id });
  expect(window.kq!.chronik!.echo().id).toBeNull();
});

it('offers the Wachbuch key as soon as the February memory is credited', () => {
  const { ctx, state, pressed, held, prompt } = setup();
  const echo = 'clue.k2.wache';
  const id = 'clue.k2.wachbuch';
  const p = ctx.content.clues.get(id)!.where;
  ctx.player.position.set(p.x, 0, p.z);
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_4' };
  state.mutable.inventory.clues = [...ctx.content.clues.keys()].filter((key) => key !== id && key !== echo);
  state.mutable.flags['k2.wache_frei'] = true;
  ctx.questClueActive = (key) => key === (state.state.inventory.clues.includes(echo) ? id : echo);
  chronik.frame(0.2, ctx);
  pressed.mockReturnValueOnce(true);
  const tick = (s: number) => { for (let i = 0; i < Math.round(s * 60); i++) chronik.update(1 / 60, ctx); };
  tick(13);
  expect(prompt.mock.lastCall?.[1]).not.toBe('Wachbuch lesen');
  held.mockReturnValue(false);
  tick(0.1);
  expect(prompt).toHaveBeenLastCalledWith('E', 'Wachbuch lesen', 'chronik', { objective: true });
  pressed.mockReturnValueOnce(true);
  tick(0.1);
  expect(state.state.inventory.clues).toContain(id);
});

it('measures the authored runtime durations of long echoes in chapters 1–4', () => {
  const { ctx, events } = setup();
  chronik.frame(0, ctx);
  const hooks = window.kq!.chronik!;
  const durations: Record<string, number> = {};
  for (const clue of ctx.content.clues.values()) {
    if (!/^k[1-4]$/.test(clue.chapter ?? '') || clue.kind !== 'echo') continue;
    ctx.era.set([clue.where.era].flat()[0]!);
    ctx.player.position.set(clue.where.x, 0, clue.where.z);
    events.emit('echo:play', { id: clue.id });
    const echo = hooks.echo();
    expect(echo.id).toBe(clue.id);
    if (echo.total > 20) durations[clue.id] = Math.round(echo.total * 10) / 10;
  }
  expect(Object.keys(durations)).toEqual(expect.arrayContaining(['clue.k2.wache', 'clue.k3.galerie', 'clue.k4.karren']));
  if (process.env.KQ_R22_REPORT) console.log(durations);
});

it('listens to the König inside the Naturalienkabinett while the Küchenhof echo is also in range', () => {
  const { ctx, state, pressed, events } = setup();
  const id = 'clue.k3.koenig';
  const clue = ctx.content.clues.get(id)!;
  const room = clue.where.anchor!;
  ctx.era.set('1793-07');
  state.mutable.flags['interior.room'] = room;
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_1' };
  const court = ctx.content.clues.get('clue.k3.kuechenhof')!;
  const x = court.where.x - court.where.radius + 0.3;
  ctx.player.position.set(x, 0, clue.where.z);
  expect(ctx.content.cluesAt(x, clue.where.z, '1793-07').map((c) => c.id)).toEqual(expect.arrayContaining([id, court.id]));
  // The competing echo is an active quest step. The room still owns E.
  ctx.questClueActive = (candidate) => candidate === court.id;
  const started = vi.fn();
  events.on('echo:start', started);
  pressed.mockReturnValueOnce(true);
  chronik.update(1, ctx);
  expect(started).toHaveBeenCalledExactlyOnceWith({ id });
});

it('still hears the Warnung through the Schreibkabinett door from the vestibule', () => {
  const { ctx, state, pressed, events } = setup();
  const id = 'clue.k2.warnung';
  const clue = ctx.content.clues.get(id)!;
  ctx.era.set('1793-02');
  state.mutable.flags['interior.room'] = 'B01.1.eg-vestibuel';
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_5' };
  state.mutable.inventory.clues = [...ctx.content.clues.keys()].filter((clueId) => clueId !== id);
  ctx.player.position.set(clue.where.x, 0, clue.where.z);
  const started = vi.fn();
  events.on('echo:start', started);
  pressed.mockReturnValueOnce(true);
  chronik.update(1, ctx);
  expect(started).toHaveBeenCalledExactlyOnceWith({ id });
});

it('opens the Bodenbrett candle page after an explicit examine even with earlier Chronik finds', () => {
  const { ctx, state, pressed, prompt } = setup();
  const id = 'clue.k2.soll';
  const clue = ctx.content.clues.get(id)!;
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_11' };
  state.mutable.flags['k2.galerie_frei'] = true;
  state.mutable.inventory.clues.push('clue.k2.wachbuch');
  ctx.questClueActive = (target) => target === id;
  ctx.player.position.set(clue.where.x, 0, clue.where.z);
  ctx.ui.hud.prompt('Q', 'Rückkehr zur Quelle', 'return-deadline', { low: true });
  chronik.update(1 / 60, ctx);
  expect(state.state.inventory.clues).not.toContain(id);
  expect(prompt).toHaveBeenLastCalledWith('E', 'Nach der Kerze schauen', 'chronik', { objective: true });
  pressed.mockImplementationOnce((action) => action === 'listen');
  chronik.update(1 / 60, ctx);
  expect(state.state.inventory.clues).toContain(id);
  expect(ctx.ui.cards.modal).toHaveBeenCalledExactlyOnceWith(`clue:${id}`, expect.any(Function), expect.any(Function));
});

it('answers one blocked press at the Fuhrleute with the lantern instruction while facing away', () => {
  const { ctx, state, pressed, prompt } = setup();
  const clue = ctx.content.clues.get('clue.k4.karren')!;
  const feedback = vi.fn();
  ctx.ui.feedback = feedback;
  ctx.era.set('1796');
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_2' };
  ctx.player.position.set(clue.where.x, 0, clue.where.z - 1);
  ctx.player.yaw = 0;
  ctx.player.stats.lanternLit = true;
  chronik.update(1 / 60, ctx);
  expect(prompt).toHaveBeenLastCalledWith('L', 'chronik.prompt.light', 'chronik');
  pressed.mockImplementationOnce((action) => action === 'listen');
  for (let frame = 0; frame < 60; frame++) chronik.update(1 / 60, ctx);
  expect(feedback).toHaveBeenCalledExactlyOnceWith('chronik.prompt.light');
  expect(state.state.inventory.clues).not.toContain(clue.id);
});
