import hof from '../content/story/01-kapitel-1.story.json';
import flucht from '../content/story/02-kapitel-2.story.json';
import nachmittag from '../content/story/03-kapitel-3.story.json';
import steinbruch from '../content/story/04-kapitel-4.story.json';
import type { StoryFile } from '../src/systems/story/types';
import { PerspectiveCamera } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SAVE_KEY } from '../src/core/save';
import { serializeState } from '../src/core/state';
import { CardDirector } from '../src/ui/cards';
import { Hud } from '../src/ui/hud';
import { createProgressionSlice } from '../src/systems/progression/logic';
import { createStorySlice } from '../src/systems/story/engine';
import { CameraTakeover, HANDBACK_S, OverrideSlot } from '../src/systems/cinematic/takeover';
import travel from '../src/systems/travel';
import { TRAVEL_DE } from '../src/systems/travel/strings';
import { loadWorldData } from './world-data';
import { disposeTravel, setupTravel } from './travel-fixture';

afterEach(disposeTravel);

it('uses the shared walking leg on the full map when the saved story coordinates differ', () => {
  const { hooks, state, ui } = setupTravel();
  const objective = { text: 'Zur Orangerie', x: 1275, z: -960 };
  state.mutable.systems.story = { ...createStorySlice(), objective };
  const hud = Object.create(Hud.prototype) as Hud;
  hud.storyTarget = objective;
  Object.defineProperty(ui.hud, 'objectiveTarget', { get: () => hud.objectiveTarget });
  const target = { x: 1678, z: -405 };
  hud.questLead = { target, destination: { x: 1680, z: -400 }, label: 'Zum Parkzaun, dort Q', tracker: false, shift: true };
  expect(hooks.state().goal).toEqual(target);

  hud.questLead = { ...hud.questLead, target: null, destination: null };
  expect(hooks.state().goal).toBeNull();
});

it.each([
  { chapter: 'k2', beat: 'k2_0', x: 1680, z: -400, point: 'Carlsluster Torhaus' },
  { chapter: 'k3', beat: 'k3_0', x: 1210, z: -1114, point: 'Ehrenhof' },
  { chapter: 'k4', beat: 'k4_1', x: 497, z: -900, point: 'Taleingang' },
])('announces the $beat shortcut exactly once after the opening lines', ({ chapter, beat, x, z, point }) => {
  const { ctx, state, events, step, player } = setupTravel();
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter, beat };
  ctx.ui.hud.questLead = { target: { x, z }, destination: { x, z }, label: point, tracker: false, shift: false };
  player.teleport(1059, -833);
  const speech = { active: true, holdsBarks: true };
  ctx.storySpeech = speech;
  const heard = vi.fn();
  events.on('dialogue:say', ({ id, text }) => { if (id === 'laub.travel.map') heard(text); });
  step(0.3);
  expect(heard).not.toHaveBeenCalled();
  speech.active = false;
  speech.holdsBarks = false;
  for (let i = 0; i < 50; i++) step(0.1);
  expect(heard).not.toHaveBeenCalled();
  for (let i = 0; i < 30; i++) step(0.1);
  expect(heard).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(point));
});

it.each([
  { chapter: 'k2', beat: 'k2_0', x: 1680, z: -400, point: 'Carlsluster Torhaus' },
  { chapter: 'k4', beat: 'k4_1', x: 497, z: -900, point: 'Taleingang' },
])('still offers the $beat shortcut to a visitor who walks straight towards the far goal', ({ chapter, beat, x, z, point }) => {
  const { ctx, state, events, step, player } = setupTravel();
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter, beat };
  ctx.ui.hud.questLead = { target: { x, z }, destination: { x, z }, label: point, tracker: false, shift: false };
  player.teleport(1059, -833);
  ctx.storySpeech = { active: false, holdsBarks: false };
  let elapsed = 0;
  const heard: number[] = [];
  events.on('dialogue:say', ({ id }) => { if (id === 'laub.travel.map') heard.push(elapsed); });
  for (; elapsed < 20; elapsed += 0.1) {
    // obeys the lead: walks towards it the whole time, never idle and never away from it
    const d = Math.hypot(x - player.position.x, z - player.position.z);
    player.position.x += ((x - player.position.x) / d) * 0.4;
    player.position.z += ((z - player.position.z) / d) * 0.4;
    player.stats.speed = 4;
    step(0.1);
  }
  expect(heard).toHaveLength(1);
  expect(heard[0]!).toBeGreaterThan(5);
});

describe('the guided tour locks journeys (round twenty, R20-4)', () => {
  it('refuses the map trip, names the reason, and announces no shortcut', () => {
    const { ctx, state, events, step, player, hooks } = setupTravel();
    state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'tour', beat: 't12' };
    // The tour's goal lies at the Karlsbergquelle, 240 m ahead at the dam.
    const quelle = { x: 1059.3, z: -833.1 };
    ctx.ui.hud.questLead = { target: quelle, destination: quelle, label: 'Karlsbergquelle', tracker: false, shift: false };
    player.teleport(829.5, -838.7);
    const heard = vi.fn();
    events.on('dialogue:say', ({ id }) => { if (id === 'laub.travel.map') heard(); });
    for (let i = 0; i < 60; i++) step(0.1);
    expect(heard).not.toHaveBeenCalled();
    expect(hooks.state().announced).toEqual([]);
    expect(hooks.state().block).toBe(TRAVEL_DE.block.tour);
    expect(hooks.mapBlock()).toBe(TRAVEL_DE.block.tour);
    expect(hooks.go('karlsbergquelle')).toBe(false);
    expect(player.position.x).toBeCloseTo(829.5, 1);
  });

  it('counts a point found on the tour, holds its banner, and frees the map afterwards', () => {
    const { state, step, hooks, ui } = setupTravel();
    state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'tour', beat: 't15' };
    hooks.activate('karlsbergquelle');
    for (let i = 0; i < 5; i++) step();
    expect(hooks.state().activated).toEqual(['karlsbergquelle']);
    expect(ui.add).not.toHaveBeenCalled();
    state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0b' };
    expect(hooks.state().block).toBeNull();
    expect(hooks.points().find((p) => p.id === 'karlsbergquelle')).toMatchObject({ known: true, activated: true });
  });
});

const returnPlaces = [hof, flucht, nachmittag, steinbruch].flatMap((data) => {
  const file = data as StoryFile;
  return [
    { chapter: file.chapter, beat: file.start, wake: file.wake ?? file.checkpoint!, caught: false },
    ...file.beats.filter((beat) => beat.wake).map((beat) => ({ chapter: file.chapter, beat: beat.id, wake: beat.wake!, caught: true })),
  ];
});

it.each(returnPlaces)('holds other travel instructions for five seconds at $chapter/$beat', ({ chapter, beat, wake, caught }) => {
  const { ctx, state, events, step, player, shift, hooks, ui } = setupTravel();
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter, beat };
  const target = wake.x < 1350 ? { x: 1831, z: 79 } : { x: 496, z: -900 };
  ctx.ui.hud.questLead = { target, destination: target, label: 'Zum Rückkehrpunkt gehen', tracker: true, shift: true };
  const tips: string[] = [];
  events.on('dialogue:say', ({ id }) => { if (id === 'laub.travel.map') tips.push(id); });
  shift('1789');
  if (caught) events.emit('player:caught', { by: 'combat' });
  else events.emit('shift:begin', { from: '1789', to: 'today' });
  shift('today');
  player.teleport(wake.x, wake.z);
  hooks.activate('karlsbergquelle');
  if (!caught) events.emit('shift:done', { from: '1789', to: 'today', reason: 'home' });
  for (let frame = 0; frame < 50; frame++) step(0.1);
  expect(tips).toEqual([]);
  expect(ui.add).not.toHaveBeenCalled();
});

it('keeps the map quiet at the Ehrenhof era return after a trench knockout', () => {
  const { ctx, state, events, step, player, shift } = setupTravel();
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_8' };
  const anchor = { x: 1216, z: -1114 };
  Object.assign(state.mutable.flags, {
    'shift.allowed': true, 'shift.target': '1796', 'shift.x': anchor.x, 'shift.z': anchor.z, 'shift.r': 60,
  });
  const stale = { x: 200, z: -905 };
  ctx.ui.hud.questLead = { target: stale, destination: stale, label: 'Westblick', tracker: true, shift: false };
  const heard = vi.fn();
  events.on('dialogue:say', ({ id }) => { if (id === 'laub.travel.map') heard(); });
  shift('1796');
  events.emit('player:caught', { by: 'combat' });
  shift('today');
  player.teleport(anchor.x, anchor.z);
  events.emit('player:teleport', anchor);
  step(0.1); // Travel can see the outgoing lead until the quest frame refreshes it.
  expect(heard).not.toHaveBeenCalled();
  expect(ctx.ui.toast).not.toHaveBeenCalled();
});

it('clears a wading warning still in the queue when a fight knocks the visitor out', () => {
  const { water } = loadWorldData();
  const z = 212; // east bank of the upper Karlslust pond
  const x = Array.from({ length: 40 }, (_, i) => 1860 + i)
    .find((x) => !water(x, z) && water(x - 1, z));
  expect(x).toBeDefined();
  const { ctx, events, player, step, keys } = setupTravel((x, z) => water(x, z) ? 1 : -Infinity);
  player.teleport(x! + 1, z, Math.PI / 2);
  keys.add('forward');
  const shown = vi.fn();
  const hud = { inAction: true, showToast: shown, holdToast() {}, closeToast() {} };
  const cards = new CardDirector(hud, ctx.ui.modals);
  Object.assign(ctx.ui, { cards, toast: cards.enqueueToast.bind(cards) });
  for (let frame = 0; frame < 60 && !player.stats.deepWater; frame++) player.update(1 / 60);
  expect(player.stats.deepWater).toBe(true);
  keys.delete('forward');
  step(11);
  events.emit('player:caught', { by: 'combat' });
  player.teleport(1227, -1123);
  // Release the fight hold without routing through another era, as a present-day wake does.
  hud.inAction = false;
  cards.tick(0.1);
  expect(cards.storyIdle).toBe(true);
  expect(cards.idle).toBe(true);
  expect(shown).not.toHaveBeenCalled();
});

it('keeps the shortcut hint quiet while Q is the next wake-up step outside its activation circle', () => {
  const { ctx, state, events, step, player, shift, hooks } = setupTravel();
  state.mutable.systems.story = {
    ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_3',
    objective: { id: 'k1.zurueck-a', text: 'Zurück in den Sommer 1789: Q am Ehrenhof', x: 1222, z: -1119 },
  };
  Object.assign(state.mutable.flags, {
    'shift.allowed': true, 'shift.target': '1789', 'shift.x': 1222, 'shift.z': -1119, 'shift.r': 16,
  });
  hooks.activate('ehrenhof');
  ctx.ui.hud.questLead = { target: { x: 1222, z: -1119 }, destination: { x: 1222, z: -1119 }, label: 'Q am Ehrenhof', shift: true, tracker: true };
  shift('1789');
  events.emit('player:caught', { by: 'combat' });
  shift('today');
  player.teleport(1059, -833);
  for (let frame = 0; frame < 20; frame++) step(0.1);
  expect(ctx.ui.toast).not.toHaveBeenCalledWith(expect.stringContaining('Ehrenhof'), 6500);
});

it('suspends the trail through a photo shot and its camera hand-back', () => {
  const { ctx, events, hooks, player } = setupTravel();
  ctx.camera = new PerspectiveCamera();
  Object.assign(ctx.era, { info: { palace: 'complete' } });
  Object.assign(ctx.world, { water: { depthInside: () => 0 }, pathAt: () => 0 });
  Object.assign(ctx.world.collider, { resolve: () => ({ hit: false }) });
  Object.defineProperty(ctx.ui.hud, 'objectiveTarget', { value: { x: player.position.x + 30, z: player.position.z } });
  hooks.trail(true);
  travel.frame(1 / 60);
  const trail = ctx.scene.getObjectByName('travel-trail')!;
  expect(trail.visible).toBe(true);

  let now = 0;
  const slot = new OverrideSlot((active) => events.emit('camera:override', { active }));
  const takeover = new CameraTakeover({ slot, player, events, now: () => now, reducedMotion: () => false });
  ctx.cinematic = takeover;
  slot.set(() => {});
  expect(trail.visible).toBe(true);
  slot.set(null);
  expect(takeover.takeCamera('photo', (cam) => cam.position.set(1, 2, 3))).toBe(true);
  expect(trail.visible).toBe(false);
  slot.fn!(ctx.camera);
  takeover.releaseCamera('photo');
  now = HANDBACK_S * 500;
  slot.fn!(ctx.camera);
  travel.frame(1 / 60);
  expect(trail.visible).toBe(false);
  expect(hooks.trail().visible).toBe(false);

  now = HANDBACK_S * 1000;
  slot.fn!(ctx.camera);
  travel.frame(1 / 60);
  expect(trail.visible).toBe(true);
});

describe('travel discoveries', () => {
  it.each(['photo', 'another card'])('shows the first map tip once after it was blocked by %s', (blocker) => {
    const { hooks, events, step, save, cards, ui, shift, paint } = setupTravel();
    const present = (text: string) => {
      const banner = vi.mocked(ui.add).mock.lastCall![0];
      const children = vi.mocked(banner.append).mock.calls.map(([el]) => (el as HTMLElement).textContent);
      expect(children).toContain(text);
      expect(banner.classList.toggle).toHaveBeenLastCalledWith('kqt-aside', false);
    };
    if (blocker === 'photo') events.emit('photo:open', {});
    else cards.claim.mockReturnValue(false);
    hooks.activate('ehrenhof');
    step();
    step();
    paint();
    paint();
    expect(hooks.state()).toMatchObject({ activated: ['ehrenhof'], tips: [], mapTipPoint: 'ehrenhof' });
    expect(save.save('pending')).toBe(true);
    if (blocker === 'photo') expect(ui.add).not.toHaveBeenCalled();
    else {
      const banner = vi.mocked(ui.add).mock.lastCall![0];
      expect(banner.classList.toggle).toHaveBeenLastCalledWith('kqt-aside', true);
    }

    shift('1789');
    events.emit('photo:close', {});
    cards.claim.mockReturnValue(true);
    vi.mocked(ui.add).mockClear();
    step();
    expect(ui.add).not.toHaveBeenCalled();
    shift('today');
    if (blocker === 'photo') expect(save.load('pending')).toBe(true);
    step();
    step();
    present('Mit M öffnest du die Karte. Zu entdeckten Reisepunkten kannst du direkt reisen.');
    paint();
    expect(hooks.state().tips).toEqual([]);
    paint();
    expect(hooks.state().tips).toEqual(['map']);
    expect(hooks.state().mapTipPoint).toBeUndefined();

    shift('1789');
    shift('today');
    hooks.activate('taleingang');
    step();
    present(TRAVEL_DE.activatedSub);
    expect(hooks.state().tips).toEqual(['map']);
  });

  it.each(['dismissal', 'era change'])('keeps the first map tip pending after a same-batch %s', (interrupt) => {
    const { hooks, step, save, cards, ui, shift, input, paint } = setupTravel();
    cards.claim.mockReturnValue(false);
    hooks.activate('ehrenhof');
    step();
    const held = vi.mocked(ui.add).mock.lastCall![0];
    cards.claim.mockReturnValue(true);

    if (interrupt === 'dismissal') {
      input.wasPressed.mockImplementation((key) => key === 'listen');
      step();
      input.wasPressed.mockReturnValue(false);
    } else {
      step();
      shift('1789');
    }
    expect(held.remove).toHaveBeenCalledOnce();
    expect(hooks.state()).toMatchObject({ tips: [], mapTipPoint: 'ehrenhof' });
    expect(save.autosave).not.toHaveBeenCalledWith('travel-map-tip', true);
    if (interrupt === 'era change') shift('today');
    step();
    paint();
    expect(hooks.state().tips).toEqual([]);
    paint();
    expect(hooks.state().tips).toEqual(['map']);
    expect(save.autosave).toHaveBeenCalledWith('travel-map-tip', true);
  });

  it('drops held discovery banners when the player fast-travels (round thirteen R13-11)', () => {
    const { hooks, step, ui, cards } = setupTravel();
    cards.claim.mockReturnValue(false);
    hooks.activate('ehrenhof');
    step();
    expect(hooks.state()).toMatchObject({ mapTipPoint: 'ehrenhof' });
    vi.mocked(ui.add).mockClear();
    expect(hooks.go('ehrenhof', true)).toBe(true);
    cards.claim.mockReturnValue(true);
    for (let i = 0; i < 5; i++) step();
    // the traveller knows the map, and nothing names the place left behind
    expect(hooks.state().tips).toContain('map');
    expect(hooks.state().mapTipPoint).toBeUndefined();
    const titles = vi.mocked(ui.add).mock.calls.map(([el]) => vi.mocked(el.append).mock.calls.map(([c]) => (c as HTMLElement).textContent).join(' '));
    expect(titles.join(' ')).not.toMatch(/Reisepunkt entdeckt/);
  });

  it.each([[true, 'Karte'], [false, 'K']])('names the active map control on a restored tip (touch: %s)', (touch, label) => {
    const { hooks, step, save, ui, input, events, cards } = setupTravel();
    events.emit('photo:open', {});
    hooks.activate('ehrenhof');
    expect(save.save('pending')).toBe(true);
    expect(save.load('pending')).toBe(true);
    cards.claim.mockReturnValue(false);
    events.emit('photo:close', {});
    step();
    input.touchMode = touch;
    input.bindings.map = ['KeyK'];
    cards.claim.mockReturnValue(true);
    step();
    const banner = vi.mocked(ui.add).mock.lastCall![0];
    const text = vi.mocked(banner.append).mock.calls.map(([el]) => (el as HTMLElement).textContent);
    expect(text).toContain(`Mit ${label} öffnest du die Karte. Zu entdeckten Reisepunkten kannst du direkt reisen.`);
  });

  it('grants lore XP once on foot per slot and restores an uncollected find from an older slot', () => {
    const { hooks, events, player, state, step, save } = setupTravel();
    const lore = hooks.pois().find(p => p.chapter === 'prolog' && p.era === 'today' && p.kind === 'lore')!;
    const xp = vi.fn();
    events.on('xp:grant', xp);
    expect(hooks.state().seen).not.toContain(lore.id);
    player.position.set(lore.x, 0, lore.z);
    player.writeState(state.mutable.player);
    expect(save.save('1')).toBe(true);
    player.flying = true;
    step();
    expect(hooks.state().seen).toContain(lore.id);
    expect(xp).not.toHaveBeenCalled();
    player.flying = false;
    step();
    expect(xp).toHaveBeenCalledExactlyOnceWith({ reason: 'lore', amount: 15, x: lore.x, z: lore.z });
    expect(save.autosave).toHaveBeenCalledWith('lore');
    expect(state.state.systems.travel?.done).toContain(lore.id);
    expect(save.load('1')).toBe(true);
    expect(hooks.pois().find(p => p.id === lore.id)?.state).toBe('hidden');
    step();
    expect(xp).toHaveBeenCalledTimes(2);
    expect(state.state.systems.travel?.done).toContain(lore.id);
    expect(hooks.pois().find(p => p.id === lore.id)).toMatchObject({ state: 'done', built: false });
    step();
    expect(xp).toHaveBeenCalledTimes(2);
  });

  it('moves the pending supplies from an opened frost cache on Continue without granting loot twice', () => {
    const { hooks, events, save, state } = setupTravel();
    const cache = hooks.pois().find((p) => p.id === 'poi.k2-allee.1')!;
    const pickup = { id: `${cache.id}.0`, item: 'item.balsam', count: 1, x: 1590.8, z: -456, era: '1793-02' as const };
    state.mutable.systems.travel!.done = [cache.id];
    state.mutable.systems.progression = { ...createProgressionSlice(), taken: [`${cache.id}.1`], placed: { [pickup.id]: pickup } };
    const loot = vi.fn();
    const xp = vi.fn();
    events.on('loot:place', (p) => {
      state.mutable.systems.progression!.placed![p.id] = p;
      loot(p);
    });
    events.on('xp:grant', xp);
    expect(save.save('frost')).toBe(true);
    expect(save.load('frost')).toBe(true);
    events.emit('game:start', { resumed: true });
    expect(loot).toHaveBeenCalledExactlyOnceWith({
      ...pickup, x: cache.x + Math.cos(0.6) * 1.3, z: cache.z + Math.sin(0.6) * 1.3,
    });
    expect(state.state.systems.progression?.taken).toEqual([`${cache.id}.1`]);
    expect(xp).not.toHaveBeenCalled();
  });

  it('opens a relocated frost cache when an older save recorded the last guard before paying out', () => {
    const { hooks, events, player, save, state, shift, step } = setupTravel();
    const cache = hooks.pois().find((p) => p.id === 'poi.k2-allee.4')!;
    shift('1793-02');
    state.mutable.systems.story = { ...createStorySlice(), chapter: 'k2' };
    state.mutable.systems.progression = { ...createProgressionSlice(), equipped: { weapon: 'item.stab.esche', charms: [] } };
    state.mutable.systems.combat = { hp: 100, stamina: 100, bann: 100, deaths: 0, groups: {
      [cache.id]: { group: cache.id, kind: 'nebelling', x: 1459.5, z: -801.2, era: '1793-02', count: 3, killed: 3 },
    } };
    const xp = vi.fn();
    events.on('xp:grant', xp);
    expect(save.save('cleared')).toBe(true);
    expect(save.load('cleared')).toBe(true);
    step();
    expect(xp).not.toHaveBeenCalled();
    player.teleport(cache.x, cache.z);
    step();
    step();
    expect(xp).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ reason: 'poi', x: cache.x, z: cache.z }));
    expect(hooks.pois().find((p) => p.id === cache.id)?.state).toBe('done');
  });

  it('uses saved play seconds for a shrine cooldown, including a first heal at time zero', () => {
    const { hooks, events, player, step, state, heal, save, storage } = setupTravel();
    const shrine = hooks.pois().find(p => p.chapter === 'prolog' && p.era === 'today' && p.kind === 'shrine')!;
    const refill = vi.fn();
    events.on('lantern:request', refill);
    events.emit('combat:state', { inCombat: true });
    player.position.set(shrine.x, 0, shrine.z);
    step();
    expect(heal).not.toHaveBeenCalled();
    events.emit('combat:state', { inCombat: false });
    step();
    expect(state.state.systems.travel?.shrineT[shrine.id]).toBe(0);
    expect(refill).toHaveBeenCalledExactlyOnceWith({ lit: false, refill: true });
    const saved = structuredClone(state.state);
    player.writeState(saved.player);
    saved.systems.travel!.shrineT[shrine.id] = 42;
    saved.meta.playSeconds = 161.99;
    storage.setItem(SAVE_KEY('1'), serializeState(saved));

    expect(save.load('1')).toBe(true);
    step();
    expect(heal).toHaveBeenCalledTimes(1);
    state.mutable.meta.playSeconds = 162;
    step();
    expect(heal).toHaveBeenCalledTimes(2);
    expect(state.state.systems.travel?.shrineT[shrine.id]).toBe(162);
  });

  it('uses the shrine charge for oil alone and leaves it available when both resources are full', () => {
    const { hooks, events, player, step, state, heal, vitals, ui, save } = setupTravel();
    const shrine = hooks.pois().find(p => p.chapter === 'prolog' && p.era === 'today' && p.kind === 'shrine')!;
    const oil = { lit: false, oil: 1, seconds: 420 };
    state.mutable.systems.hunt = { lantern: oil };
    vitals.hp = vitals.max;
    const refill = vi.fn(() => { oil.oil = 1; });
    events.on('lantern:request', refill);
    player.position.set(shrine.x, 0, shrine.z);
    step();
    expect(refill).not.toHaveBeenCalled();
    expect(state.state.systems.travel?.shrineT[shrine.id]).toBeUndefined();

    oil.oil = 0.5;
    step();
    expect(refill).toHaveBeenCalledExactlyOnceWith({ lit: false, refill: true });
    expect(heal).not.toHaveBeenCalled();
    expect(ui.toast).toHaveBeenLastCalledWith(TRAVEL_DE.shrineOil, 2600);
    expect(state.state.systems.travel?.shrineT[shrine.id]).toBe(0);
    expect(save.peek()?.systems.travel?.shrineT[shrine.id]).toBe(0);
    expect(save.peek()?.systems.hunt?.lantern?.oil).toBe(1);
    expect(save.load()).toBe(true);
    state.mutable.systems.hunt!.lantern!.oil = 0.75;
    step();
    expect(refill).toHaveBeenCalledOnce();
  });
});

describe('the outdoor sprint boost', () => {
  it.each([
    [false, TRAVEL_DE.sprint],
    [true, TRAVEL_DE.sprintTouch],
  ])('explains the Laufschritt once in the current input mode (touch %s)', (touch, text) => {
    const { keys, step, input, ui } = setupTravel();
    input.touchMode = touch;
    keys.add('forward');
    keys.add('sprint');
    vi.mocked(ui.toast).mockImplementation((_msg, _ms, onShow) => { onShow?.(); });
    step();
    expect(ui.toast).toHaveBeenCalledWith(text, 4200, expect.any(Function));
    for (let i = 0; i < 6 * 60; i++) step();
    const tips = vi.mocked(ui.toast).mock.calls.filter(([msg]) => String(msg).startsWith('Laufschritt'));
    expect(tips).toEqual([[text, 4200, expect.any(Function)]]);
  });

  it('drops blocked advice after the player has already reached Laufschritt and retries on a fresh sprint', () => {
    const { keys, step, ui, state } = setupTravel();
    keys.add('forward');
    keys.add('sprint');
    step();
    const delayed = vi.mocked(ui.toast).mock.lastCall?.[2];
    expect(delayed).toBeTypeOf('function');
    for (let i = 0; i < 180; i++) step();
    expect(delayed?.()).toBeNull();
    expect(state.state.systems.travel?.tips).not.toContain('sprint');

    keys.delete('sprint');
    for (let i = 0; i < 60; i++) step();
    keys.add('sprint');
    step();
    expect(vi.mocked(ui.toast).mock.lastCall?.[2]?.()).toBe(TRAVEL_DE.sprint);
    expect(state.state.systems.travel?.tips).toContain('sprint');
  });

  it.each([false, true])('removes the sprint tip when the deer goal starts (already visible: %s)', (visible) => {
    const { cards, events, state, keys, step, ui } = setupTravel();
    const hud = { inAction: false, showToast: vi.fn(), holdToast: vi.fn(), closeToast: vi.fn() };
    const director = new CardDirector(hud, ui.modals);
    cards.discardToast.mockImplementation((text) => director.discardToast(text));
    vi.mocked(ui.toast).mockImplementation((...args) => director.enqueueToast(...args));
    keys.add('forward');
    keys.add('sprint');
    step();
    if (visible) {
      director.tick(0.1);
      expect(hud.showToast).toHaveBeenCalledOnce();
    }

    const objective = { id: 'tour.reh', text: 'Ricke und Kitz fotografieren: geduckt anschleichen' };
    state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'tour', beat: 't10', objective };
    events.emit('objective:set', objective);
    vi.mocked(ui.toast).mockClear();
    hud.showToast.mockClear();
    for (let i = 0; i < 360; i++) step();
    director.tick(1);
    expect(ui.toast).not.toHaveBeenCalled();
    expect(hud.showToast).not.toHaveBeenCalled();
    expect(hud.closeToast).toHaveBeenCalledTimes(visible ? 1 : 0);

    state.mutable.systems.story.objective = null;
    events.emit('objective:set', { text: null });
    keys.delete('sprint');
    for (let i = 0; i < 60; i++) step();
    keys.add('sprint');
    step();
    director.tick(1);
    expect(hud.showToast).toHaveBeenCalledTimes(visible ? 0 : 1);
  });

  it.each(['liese', 'court'] as const)('suppresses the queued sprint tip during the %s warning and its aftermath', (warning) => {
    const { cards, events, state, keys, step, ui } = setupTravel();
    const hud = { inAction: false, showToast: vi.fn(), holdToast: vi.fn(), closeToast: vi.fn() };
    const director = new CardDirector(hud, ui.modals);
    cards.discardToast.mockImplementation((text) => director.discardToast(text));
    vi.mocked(ui.toast).mockImplementation((...args) => director.enqueueToast(...args));
    keys.add('forward');
    keys.add('sprint');
    for (let i = 0; i < 180; i++) step();
    expect(ui.toast).toHaveBeenCalledWith(TRAVEL_DE.sprint, 4200, expect.any(Function));

    if (warning === 'liese') {
      const objective = { id: 'k1.rock.caught', text: 'Liese hat dich gesehen' };
      state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0b', objective };
      events.emit('objective:set', objective);
    } else events.emit('court:alert', { active: true });
    vi.mocked(ui.toast).mockClear();
    director.tick(0.1);
    for (let i = 0; i < 360; i++) step();
    director.tick(1);
    expect(ui.toast).not.toHaveBeenCalled();
    expect(hud.showToast).not.toHaveBeenCalled();

    if (warning === 'liese') {
      state.mutable.systems.story!.objective = null;
      // A second catch followed by an immediate retreat must still suppress the queued tip.
      events.emit('objective:set', { id: 'k1.rock.caught', text: 'Liese hat dich gesehen' });
    } else events.emit('court:alert', { active: false });
    for (let i = 0; i < 180; i++) step();
    director.tick(1);
    expect(hud.showToast).not.toHaveBeenCalled();
    for (let i = 0; i < 90; i++) step();
    director.tick(1);
    expect(hud.showToast).not.toHaveBeenCalled();
    keys.delete('sprint');
    for (let i = 0; i < 60; i++) step();
    keys.add('sprint');
    step();
    director.tick(1);
    expect(hud.showToast).toHaveBeenCalledOnce();
  });

  it('loses the boost on releasing sprint even after a minute on the trail', () => {
    const { keys, player, step } = setupTravel();
    keys.add('forward');
    keys.add('sprint');
    for (let i = 0; i < 60 * 60; i++) step();
    expect(player.moveScale).toBeCloseTo(1.45);
    keys.delete('sprint');
    for (let i = 0; i < 3 * 60; i++) step();
    expect(player.moveScale).toBe(1);
  });

  it('hands movement back to combat immediately, then requires a fresh outdoor run-up', () => {
    const { keys, events, player, step } = setupTravel();
    keys.add('forward');
    keys.add('sprint');
    for (let i = 0; i < 4 * 60; i++) step();
    expect(player.moveScale).toBeCloseTo(1.45);
    events.emit('combat:state', { inCombat: true });
    player.moveScale = 0.7;
    step();
    expect(player.moveScale).toBe(0.7);
    events.emit('combat:state', { inCombat: false });
    for (let i = 0; i < 59; i++) step();
    expect(player.moveScale).toBe(0.7);
    for (let i = 0; i < 4 * 60; i++) step();
    expect(player.moveScale).toBeCloseTo(0.7 * 1.45);
  });
});

it('silently activates the already announced Carlsluster Torhaus when travelling to it', () => {
  const { state, hooks, events, step } = setupTravel();
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_0' };
  state.mutable.systems.travel!.announced.push('torhaus');
  const discovered = vi.fn();
  events.on('travel:activated', discovered);
  expect(hooks.go('torhaus')).toBe(true);
  for (let frame = 0; frame < 60; frame++) step(0.1);
  expect(hooks.points().find((point) => point.id === 'torhaus')).toMatchObject({ activated: true });
  expect(discovered).not.toHaveBeenCalled();
});
