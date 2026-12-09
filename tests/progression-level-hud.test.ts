import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import type { GameContext } from '../src/core/context';
import chapter from '../content/story/03-kapitel-3.story.json';
import { LEVEL_XP } from '../src/rpg/stats';
import type { StoryFile } from '../src/systems/story/types';
import progression from '../src/systems/progression';
import { installProgressionPages } from '../src/systems/progression/pages';
import { explorationSession } from './exploration-fixture';

const setXp = vi.fn();
const feed = vi.fn();
const prompt = vi.fn();
const talentPoints = vi.fn();
vi.mock('../src/systems/progression/hud', () => ({
  ProgressionHud: class {
    clearFloats() {}
    setXp(...args: unknown[]) { setXp(...args); }
    setQuick() {}
    tickTalentReminder() {}
    setTalentPoints(...args: unknown[]) { talentPoints(...args); }
    quickPulse() {}
    line(...args: unknown[]) { feed(...args); }
    gain() {}
    frame() {}
  },
}));
vi.mock('../src/systems/progression/levelup-card', () => ({
  LevelCards: class {
    clear() {}
    frame() {}
    push() {}
  },
}));
vi.mock('../src/systems/progression/pages', () => ({ installProgressionPages: vi.fn(() => ({ refresh() {} })) }));

afterEach(() => {
  progression.dispose();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

// `?kapitel=4` jumps to level 9 through kq.progression.level, which grants no XP event: the XP
// widget showed „Stufe 1 · 0 / 150 EP“ until the first XP came in (TASK-086).
function boot() {
  const { state, save, events, era, element } = explorationSession();
  const player = { position: new Vector3(), frozen: false };
  const pause = { reasons: new Set(), paused: false };
  const speech = { active: false, holdsBarks: false };
  const cinematic = { cameraOwner: null as string | null };
  const modals = { count: 0 };
  const ctx = {
    state, save, events, era, loop: { time: 0 }, params: new URLSearchParams(), scene: new Scene(),
    camera: new PerspectiveCamera(), renderer: { domElement: { clientHeight: 720 } },
    world: { heightAt: () => 0 }, player, cinematic, storySpeech: speech,
    settings: { state: {} }, input: { wasPressed: () => false }, pause,
    ui: { modals, layer: element, toast: vi.fn(), hud: { promptOwner: () => null, promptFree: () => true, prompt }, cards: { release: vi.fn() } },
    audio: {},
  } as unknown as GameContext;
  progression.init(ctx);
  progression.attachDebug(window.kq!);
  return { state, events, player, pause, speech, cinematic, modals, toast: ctx.ui.toast, hooks: window.kq!.progression! };
}

it('shows only the running total for a single chestnut picked up on the tour', () => {
  const { hooks } = boot();
  hooks.grant('item.kastanie', 1);
  hooks.grant('item.kastanie', 1);
  expect(feed).toHaveBeenLastCalledWith('item', '+ Kastanie', expect.anything(), '(2)');
});

it.each(['tuergriff', 'dukat', 'uhr'].flatMap((thing) => [false, true].map((full) => ({ thing, full }))))(
  'reports where the real Festsaal $thing goes (full slot $full)', ({ thing, full }) => {
    const { events, hooks, toast } = boot();
    if (full) hooks.grant('item.charm.rechenpfennig');
    const reaction = (chapter as StoryFile).beats.find((beat) => beat.id === 'k3_4')?.on?.find((r) => r.id === `took_${thing}`);
    const kinds = reaction?.do.map((act) => act.do) ?? [];
    // The ducat and the watch keep their own words first; the handle's receipt stands alone
    // (its long line covered Hanne's last words at 640×360).
    if (thing !== 'tuergriff') expect(kinds.indexOf('toast')).toBeLessThan(kinds.indexOf('item'));
    const action = reaction?.do.find((act) => act.do === 'item');
    expect(action?.receipt).toBe(true);
    events.emit('item:grant', { item: action!.item, reason: 'story:k3', announce: true });
    const name = { tuergriff: 'Der Türgriff', dukat: 'Der Dukat', uhr: 'Die Uhr' }[thing];
    expect(toast).toHaveBeenLastCalledWith(expect.stringMatching(full ? new RegExp(`^${name} · im Beutel · Ausrüstung`) : new RegExp(`^${name} · angelegt$`)), 4200, undefined, 'receipt');
  });

it('a debug level jump shows the new level and XP in the XP widget at once', () => {
  const { hooks } = boot();
  setXp.mockClear();
  hooks.level(9);
  // no frame in between: the bar is current straight after the jump
  expect(setXp).toHaveBeenLastCalledWith(9, 0, LEVEL_XP[9]! - LEVEL_XP[8]!, LEVEL_XP[8], false);
  hooks.level(3);
  expect(setXp).toHaveBeenLastCalledWith(3, 0, LEVEL_XP[3]! - LEVEL_XP[2]!, LEVEL_XP[2], false);
});

it('leaves the balm in the bag during a modal (dialogue), Pause, a cinematic or knockout', () => {
  const { state, events, player, pause, cinematic, modals, hooks } = boot();
  const used = vi.fn();
  events.on('item:use', used);
  const balm = 'item.balsam';
  state.mutable.systems.progression!.inventory[balm] = 2;

  modals.count = 1;
  expect(hooks.use()).toBe(false);
  modals.count = 0;
  pause.paused = true;
  expect(hooks.use()).toBe(false);
  pause.paused = false;
  cinematic.cameraOwner = 'cinematic';
  expect(hooks.use()).toBe(false);
  cinematic.cameraOwner = null;
  player.frozen = true;
  expect(hooks.use()).toBe(false);
  player.frozen = false;
  state.mutable.systems.combat = { hp: 0, stamina: 0, bann: 0, groups: {}, deaths: 1 };
  expect(hooks.use()).toBe(false);
  expect(hooks.state().inventory[balm]).toBe(2);
  expect(used).not.toHaveBeenCalled();

  state.mutable.systems.combat.hp = 75;
  expect(hooks.use()).toBe(true);
  expect(hooks.state().inventory[balm]).toBe(1);
  expect(used).toHaveBeenCalledExactlyOnceWith({ item: balm });
});

// Laub's short radio lines play during fights (boss lessons, goals): a heal must not wait for them.
it('uses a consumable from the quick slot and the gear page while a radio line plays', () => {
  const { state, speech, hooks } = boot();
  const balm = 'item.balsam';
  state.mutable.systems.progression!.inventory[balm] = 3;
  state.mutable.systems.combat = { hp: 40, stamina: 0, bann: 0, groups: {}, deaths: 0 };
  speech.active = true;
  const gearUse = vi.mocked(installProgressionPages).mock.lastCall![0].use;

  expect(hooks.use()).toBe(true);
  expect(gearUse(balm)).toBe(true);
  expect(hooks.state().inventory[balm]).toBe(1);
});

it('still uses a consumable explicitly from the gear page during Pause', () => {
  const { state, pause, modals, hooks } = boot();
  const balm = 'item.balsam';
  state.mutable.systems.progression!.inventory[balm] = 2;
  pause.paused = true;
  modals.count = 1;
  const gearUse = vi.mocked(installProgressionPages).mock.lastCall![0].use;

  expect(hooks.use()).toBe(false);
  expect(gearUse(balm)).toBe(true);
  expect(hooks.state().inventory[balm]).toBe(1);
});

it('leaves room for an interaction prompt when palace oil and smelling salts are full', () => {
  const { state, hooks } = boot();
  for (const [index, [item, cap]] of Object.entries([['item.lampenoel', 5], ['item.riechsalz', 5]] as const)) {
    state.mutable.systems.progression!.inventory[item] = cap;
    hooks.place(`palace-${index}`, item, 0.1, 0, 'today');
  }
  progression.update(1 / 60);
  expect(prompt).not.toHaveBeenCalled();
});

it('passes unspent points and the bound inventory key to the standing talent chip', () => {
  const { hooks } = boot();
  hooks.level(3);
  progression.update(1 / 60);
  expect(talentPoints).toHaveBeenLastCalledWith(2, 'I');
  hooks.learn('feldbuch.atem');
  progression.update(1 / 60);
  expect(talentPoints).toHaveBeenLastCalledWith(1, 'I');
});

it('reports full story rewards and stows a new charm when the only slot is occupied', () => {
  const { events, hooks } = boot();
  hooks.grant('item.balsam', 9, true);
  hooks.grant('item.charm.rechenpfennig', 1, true);
  const balsam = { amount: 0 };
  const handle = { amount: 0 };
  events.emit('item:grant', { item: 'item.balsam', count: 2, reason: 'quest:q.k3.nachmittag', receipt: balsam });
  events.emit('item:grant', { item: 'item.charm.tuergriff', reason: 'story:k3', receipt: handle });
  expect(balsam).toEqual({ amount: 0, bag: 'full' });
  expect(handle).toEqual({ amount: 1, bag: 'stowed' });
  expect(hooks.state().inventory).toMatchObject({ 'item.balsam': 9, 'item.charm.tuergriff': 1 });
  expect(hooks.state().equipped.charms).toEqual(['item.charm.rechenpfennig']);
});
