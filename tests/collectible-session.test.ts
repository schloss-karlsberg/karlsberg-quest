import tour from '../content/story/00-tour.story.json';
import type { StoryFile } from '../src/systems/story/types';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import type { GameContext } from '../src/core/context';
import progression from '../src/systems/progression';
import { ProgressionHud } from '../src/systems/progression/hud';
import { explorationSession } from './exploration-fixture';

// Exercise the pickup world, inventory and slot listeners without mounting the pause pages.
vi.mock('../src/systems/progression/hud', () => ({
  ProgressionHud: class {
    clearFloats() {}
    setXp() {}
    setQuick() {}
    setTalentPoints() {}
    tickTalentReminder() {}
    line() {}
    gain() {}
    frame() {}
  },
}));
vi.mock('../src/systems/progression/levelup-card', () => ({
  LevelCards: class {
    clear() {}
    frame() {}
  },
}));
vi.mock('../src/systems/progression/pages', () => ({ installProgressionPages: () => ({ refresh() {} }) }));

function setup() {
  const { state, save, events, era, element } = explorationSession();
  const loop = { time: 0 };
  const ctx = {
    state, save, events, era, loop, params: new URLSearchParams(), scene: new Scene(),
    camera: new PerspectiveCamera(), renderer: { domElement: { clientHeight: 720 } },
    world: { heightAt: () => 0 }, player: { position: new Vector3() },
    settings: { state: {} }, input: { wasPressed: () => false }, pause: { reasons: new Set() },
    ui: { layer: element, hud: { promptOwner: () => null, prompt: vi.fn() }, cards: { release: vi.fn() } },
    audio: {},
  } as unknown as GameContext;
  progression.init(ctx);
  progression.attachDebug(window.kq!);
  const frame = () => { loop.time += 1; progression.frame(1); };
  frame();
  return { state, events, save, era, frame, ctx, hooks: window.kq!.progression! };
}

afterEach(() => {
  progression.dispose();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const pile = { item: 'item.kastanie', id: 'test.pile', count: 5, era: 'today', x: 0, z: 0 } as const;

it('explains that the first tour chestnut is collected by walking over it', () => {
  const { ctx, events, hooks } = setup();
  const nuts = (tour as StoryFile).beats.find(({ id }) => id === 't3')!.enter!
    .filter((a) => a.do === 'loot' && a.item === 'item.kastanie');
  for (const [i, nut] of nuts.slice(0, 2).entries()) {
    if (nut.do !== 'loot' || !nut.item) throw new Error('Tour chestnut missing');
    events.emit('loot:place', { ...nut, id: nut.id!, item: nut.item, x: nut.x!, z: nut.z!, era: 'today' });
    Object.assign(ctx.player.position, { x: nut.x! + 1.8, z: nut.z });
    progression.update(1 / 60);
    if (!i) expect(ctx.ui.hud.prompt).toHaveBeenLastCalledWith(null, 'Kastanie: Lauf einfach drüber.', 'progression');
    Object.assign(ctx.player.position, { x: nut.x, z: nut.z });
    progression.update(1 / 60);
    expect(hooks.state().inventory[nut.item]).toBe(i + 1);
  }
  expect(vi.mocked(ctx.ui.hud.prompt).mock.calls.filter(([, text]) => !!text)).toHaveLength(1);
});

it('leaves the uncollected part of a stack visible when the pack fills', () => {
  const { events, frame, hooks } = setup();
  hooks.grant(pile.item, 97);
  events.emit('loot:place', pile);
  progression.update(1 / 60); // walking over the pile fills the two remaining spaces
  frame();
  expect(hooks.state().inventory[pile.item]).toBe(99);
  expect(hooks.state().taken).not.toContain(pile.id);
  expect(hooks.pickups()).toMatchObject([{ id: pile.id, count: 3, vis: 1 }]);
});

it('preserves the remainder when a partial pickup placement replays after reload', () => {
  const { events, save, hooks } = setup();
  hooks.grant(pile.item, 97);
  events.emit('loot:place', pile);
  expect(hooks.take(pile.id)).toBe(2);
  save.save('partial');
  save.load('partial');
  events.emit('loot:place', pile);
  expect(hooks.pickups()).toMatchObject([{ id: pile.id, count: 3 }]);
  expect(hooks.take(pile.id)).toBe(0);
});

it('filters a placed collectible by era before drawing it or awarding it on contact', () => {
  const { events, state, era, frame, hooks } = setup();
  events.emit('loot:place', { ...pile, era: '1789' });
  frame();
  progression.update(1 / 60);
  expect(hooks.pickups()).toMatchObject([{ id: pile.id, vis: 0 }]);
  expect(state.state.systems.progression?.inventory).toEqual({});
  era.set('1789');
  frame();
  expect(hooks.pickups()).toMatchObject([{ id: pile.id, vis: 1 }]);
  progression.update(1 / 60);
  expect(hooks.state().inventory[pile.item]).toBe(5);
  expect(hooks.pickups()).toEqual([]);
  events.emit('loot:place', { ...pile, era: '1789' });
  expect(hooks.pickups()).toEqual([]);
});

it('remembers the collection card’s XP receipt when a slot is loaded again', () => {
  const { events, save, hooks } = setup();
  events.emit('codex:unlocked', { factId: 'cx.47' });
  const xp = hooks.state().xp;
  expect(xp).toBe(10);
  save.save('card');
  save.load('card');
  events.emit('codex:unlocked', { factId: 'cx.47' });
  expect(hooks.state().xp).toBe(xp);
  expect(hooks.state().codexXp).toEqual(['cx.47']);
});

it('offers no prompt at a pickup the full bag cannot take and says why once (round 25)', () => {
  const line = vi.spyOn(ProgressionHud.prototype, 'line');
  const { ctx, events, frame, hooks } = setup();
  hooks.grant('item.balsam', 9);
  // a while into the session, away from the pickup (refusals are spaced 1.5 s apart)
  Object.assign(ctx.player.position, { x: 50, z: 0 });
  progression.update(2);
  events.emit('loot:place', { id: 'test.balsam', item: 'item.balsam', count: 1, era: 'today', x: 0, z: 0 });
  // within reach of E but not on it: no prompt, one feed line
  Object.assign(ctx.player.position, { x: 2, z: 0 });
  for (let i = 0; i < 3; i++) {
    progression.update(1 / 60);
    frame();
  }
  expect(vi.mocked(ctx.ui.hud.prompt).mock.calls.filter(([, text]) => !!text)).toEqual([]);
  expect(line.mock.calls.filter(([kind]) => kind === 'full')).toEqual([['full', 'Kräuterbalsam: Beutel voll (9)']]);
  // stepping away and back does not repeat it
  Object.assign(ctx.player.position, { x: 20, z: 0 });
  progression.update(1 / 60);
  frame();
  frame();
  Object.assign(ctx.player.position, { x: 1.9, z: 0 });
  progression.update(1 / 60);
  expect(line.mock.calls.filter(([kind]) => kind === 'full')).toHaveLength(1);
  expect(hooks.state().inventory['item.balsam']).toBe(9);
});
