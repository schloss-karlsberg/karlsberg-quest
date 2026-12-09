import { PerspectiveCamera, Scene } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KqHooks } from '../src/debug/hooks';
import type { GameContext } from '../src/core/context';
import { EventBus } from '../src/core/events';
import { MemoryStorage, SaveManager } from '../src/core/save';
import { GameStateStore, createInitialState } from '../src/core/state';
import { itemDef } from '../src/rpg/items';
import { ProgressionCore, createProgressionSlice } from '../src/systems/progression/logic';
import quests, { createQuestSlice, SCRIPTED_ROUTE_STEPS } from '../src/systems/quests';
import { Feed, RewardNotice, Tracker } from '../src/systems/quests/hud';
import { createStorySlice } from '../src/systems/story/engine';
import { loadBundledStories } from '../src/systems/story/stories';
import { h } from '../src/ui/dom';
import { bearingTo, distanceText, objectiveTarget } from '../src/systems/quests/wayfinding';
import { loadBundledQuests } from '../src/systems/quests/data';
import { anchorInRange, shiftAnchor } from '../src/systems/story/shiftAnchor';
import { need, spawnGroup } from '../src/systems/quests/logic';
import type { EncounterTarget } from '../src/systems/quests/wayfinding';
import { setObjectiveStateSource } from '../src/ui/actionLabel';
import { CardDirector } from '../src/ui/cards';
import * as routeLead from '../src/systems/quests/routeLead';

// Only the DOM nodes are stubbed. Quest, reward queue, events and saves use the real code.
vi.mock('../src/ui/dom', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/ui/dom')>(),
  h: () => ({
    classList: { add() {}, remove() {}, toggle() {} },
    dataset: {}, style: { setProperty() {} }, append() {}, remove() {}, replaceChildren() {}, querySelector: () => null,
  }),
  svg: () => ({}),
}));

const JAGUAR = 'q.k3.jaguar';
const OIL = 'item.lampenoel';

function setup(stranded = false) {
  const state = new GameStateStore(createInitialState());
  const events = new EventBus();
  const save = new SaveManager(state, new MemoryStorage(), events);
  const reasons = new Set([stranded ? 'title' : 'modal']);
  state.mutable.systems.menagerie = { animals: [], calmed: ['k3.jaguar'] };
  state.mutable.codex.facts.push('cx.12');
  const dialogue: string[] = [];
  // Story registers before quests and clears its presenter on start and on an in-game load.
  events.on('game:start', () => { dialogue.length = 0; });
  events.on('save:loaded', () => { dialogue.length = 0; });
  events.on('dialogue:say', ({ speaker }) => dialogue.push(speaker));
  const progression = new ProgressionCore(() => state.slice('progression', createProgressionSlice), {
    emit: (name, payload) => events.emit(name, payload),
    item: itemDef,
    setMembers: () => [],
    statOptions: () => ({}),
    setLevelFlag: () => {},
  });
  events.on('xp:grant', ({ amount, reason, receipt }) => {
    const gained = progression.grantXp(amount, reason);
    if (receipt) receipt.amount = gained;
  });
  events.on('item:grant', ({ item, count, receipt }) => {
    const gained = progression.grantItem(item, count);
    if (receipt) receipt.amount = gained;
  });
  events.on('codex:unlocked', ({ factId }) => progression.codex(factId));
  if (stranded) {
    state.slice('quests', createQuestSlice).quests[JAGUAR] = { state: 'active', counts: { jaguar: 0 }, t: 0 };
    save.save();
    save.load();
  }
  const pushReward = vi.spyOn(RewardNotice.prototype, 'push');
  const era = { current: '1789' };
  const position = { x: 1250, y: 0, z: -1200 };
  const bannerVisible = vi.fn();
  const cinematic = { cameraOwner: null as string | null };
  const scene = new Scene();
  const modals = { count: 0 };
  const hud = {
    inAction: false, showToast() {}, closeToast() {}, holdToast() {},
    stack() {}, dock() {}, setMarker: vi.fn(), acting: () => false,
    waymark: { set: vi.fn(), frame() {}, el: {} }, noticeDock: h('div'),
    questBannerDock: h('div'), questBannerVisible: bannerVisible,
  };
  const toast = vi.fn();
  const cards = new CardDirector(hud, modals);
  const world: Pick<GameContext['world'], 'heightAt'> & Partial<GameContext['world']> = { heightAt: () => 0 };
  let dialogueOpen = false;
  let enemies: readonly EncounterTarget[] = [];
  cards.dialogueOpen = () => dialogueOpen;
  quests.init({
    events, state, save,
    era, cinematic, combatTargets: () => enemies,
    params: new URLSearchParams(),
    pause: { reasons, get paused() { return reasons.size > 0; } },
    scene,
    world,
    player: { position },
    input: { touchMode: false },
    camera: new PerspectiveCamera(),
    settings: { state: { reducedMotion: true } },
    audio: { ctx: null },
    content: { speakers: new Map([['hanne', { name_de: 'Hanne' }]]), clues: new Map() },
    ui: {
      hud, cards, modals, toast,
      layer: () => ({ classList: { add() {}, remove() {} }, style: {} }),
    },
  } as unknown as GameContext);

  const payout = () => ({ xp: progression.slice().xp, oil: progression.count(OIL) });
  const start = (resumed: boolean) => {
    reasons.delete('title');
    events.emit('game:start', { resumed });
  };
  return {
    events, state, save, dialogue, pushReward, payout, toast, start, era, cinematic, scene, hud, position, world, cards, bannerVisible, progression,
    setCombat: (on: boolean) => { hud.inAction = on; },
    setEnemies: (targets: readonly EncounterTarget[]) => { enemies = targets; },
    setDialogue: (open: boolean) => { dialogueOpen = open; },
    unpause: () => reasons.clear(),
  };
}

it('keeps the active Mannheim step ahead of the campaign lead while working in the loading yard', () => {
  const { events, state, era, position, progression } = setup();
  const kq = {} as KqHooks;
  const tracker = vi.spyOn(Tracker.prototype, 'render');
  vi.stubGlobal('document', { querySelector: () => null });
  vi.stubGlobal('window', { kq });
  const id = 'q.k2.kisten';
  const def = loadBundledQuests().flatMap(({ data }) => data.quests).find((quest) => quest.id === id)!;
  const [dogs, crates] = def.objectives;
  const objective = { id: 'k2.wachhaus', text: 'Zum Wachhaus', x: 1182, z: -1122 };
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_4', objective };
  era.current = '1793-02';
  Object.assign(position, dogs!.where);
  events.on('loot:place', (pickup) => { progression.place(pickup); });
  quests.attachDebug(kq);
  events.emit('quest:command', { op: 'start', id });
  quests.frame(0.11);
  expect(kq.quests?.lead()).toMatchObject({ quest: id, objective: dogs!.id });
  expect(tracker.mock.lastCall?.[0][0]?.objectives).toEqual([
    expect.objectContaining({ id: dogs!.id, count: 0, need: 4, lead: true }),
  ]);

  for (let i = 0; i < need(dogs!); i++) {
    events.emit('enemy:killed', { id: `hounds-${i}`, kind: 'streuner', era: '1793-02', x: position.x, z: position.z, boss: false, by: 'light', group: dogs!.group!, quest: id, objective: dogs!.id });
  }
  quests.frame(0.11);
  expect(kq.quests?.lead()).toMatchObject({ quest: id, objective: crates!.id });
  expect(tracker.mock.lastCall?.[0][0]?.objectives).toContainEqual(
    expect.objectContaining({ id: crates!.id, count: 0, need: 4, lead: true }),
  );

  Object.assign(position, { x: 1260, z: -945 });
  quests.frame(0.11);
  expect(kq.quests?.lead()).toMatchObject({ x: objective.x, z: objective.z });
  expect(tracker.mock.lastCall?.[0]).toContainEqual(expect.objectContaining({ id }));
});

it('warns once before the February hunt and groups the two missed past-era quests at July', () => {
  const { events, state, toast } = setup();
  const ids = ['q.k2.bodenbrett', 'q.k2.lichter'];
  events.emit('story:chapter', { id: 'k2' });
  for (const id of ids) events.emit('quest:command', { op: 'start', id });
  const warning = () => events.emit('story:cue', { id: 'quest:deadline-warning', data: { chapter: 'k2' } });
  warning();
  warning();
  expect(toast).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('Offene Aufgaben in diesem Kapitel: 2'), 6500, undefined, 'receipt');
  expect(ids.map((id) => state.state.systems.quests?.quests[id]?.state)).toEqual(['active', 'active']);

  events.emit('story:chapter', { id: 'k3' });
  expect(ids.map((id) => state.state.systems.quests?.quests[id]?.state)).toEqual(['failed', 'failed']);
  expect(toast).toHaveBeenCalledTimes(2);
  expect(toast).toHaveBeenLastCalledWith('2 Aufgaben sind mit dem Kapitelwechsel verfallen.', 5000, undefined, 'receipt');
});

it('keeps the active waymark out of the picture until the camera slot is free', () => {
  const { events, cinematic, hud } = setup();
  events.emit('camera:override', { active: true });
  expect(hud.waymark.el).toMatchObject({ hidden: false }); // debug camera
  events.emit('camera:override', { active: false });
  cinematic.cameraOwner = 'cinematic';
  events.emit('camera:override', { active: true });
  expect(hud.waymark.el).toMatchObject({ hidden: true });
  cinematic.cameraOwner = null;
  events.emit('cinematic:end', { id: 'reh', skipped: true });
  expect(hud.waymark.el).toMatchObject({ hidden: true });
  events.emit('camera:override', { active: false });
  expect(hud.waymark.el).toMatchObject({ hidden: false });
});

it('hides world beacons throughout the deer shot and camera hand-back', () => {
  const { events, cinematic, scene } = setup();
  const beacons = scene.getObjectByName('quest-beacons')!;
  expect(beacons.visible).toBe(true);
  events.emit('camera:override', { active: true });
  expect(beacons.visible).toBe(true); // debug camera

  events.emit('photo:open', {});
  expect(beacons.visible).toBe(false);
  cinematic.cameraOwner = 'cinematic';
  events.emit('camera:override', { active: true });
  events.emit('photo:close', {});
  expect(beacons.visible).toBe(false);
  cinematic.cameraOwner = null;
  events.emit('cinematic:end', { id: 'reh', skipped: true });
  expect(beacons.visible).toBe(false);

  events.emit('world:quiet', { on: true, reason: 'party' });
  events.emit('camera:override', { active: false });
  expect(beacons.visible).toBe(false);
  events.emit('world:quiet', { on: false, reason: 'party' });
  expect(beacons.visible).toBe(true);
});

it('records the real July overflow and Jost’s stowed charm in their payouts', () => {
  const { events, progression, pushReward } = setup();
  progression.grantItem('item.balsam', 9);
  progression.grantItem('item.charm.rechenpfennig');
  events.on('item:grant', ({ item, count, receipt }) => {
    if (!receipt) return;
    if (item === 'item.balsam' && (count ?? 1) > receipt.amount) Object.assign(receipt, { bag: 'full' });
    if (item === 'item.charm.hundemarke' && !progression.slice().equipped.charms.includes(item)) {
      Object.assign(receipt, { bag: 'stowed' });
    }
  });
  events.emit('quest:command', { op: 'complete', id: 'q.k3.nachmittag' });
  expect(pushReward).toHaveBeenLastCalledWith(expect.objectContaining({
    items: [],
    itemNotes: ['Kräuterbalsam: Beutel voll'],
  }));
  events.emit('quest:command', { op: 'complete', id: 'q.k1.zwinger' });
  expect(pushReward).toHaveBeenLastCalledWith(expect.objectContaining({
    items: [{ name: 'Josts Hundemarke', count: 1 }],
    itemNotes: ['Josts Hundemarke: Im Beutel · Ausrüstung (I)'],
  }));
  expect(progression.slice().equipped.charms).toEqual(['item.charm.rechenpfennig']);
});

it('puts a partly fitting Strohmann reward in one receipt row', () => {
  const { events, progression, pushReward } = setup();
  progression.grantItem('item.balsam', 8);
  events.on('item:grant', ({ item, count, receipt }) => {
    if (item === 'item.balsam' && receipt && (count ?? 1) > receipt.amount) receipt.bag = 'full';
  });
  events.emit('quest:command', { op: 'complete', id: 'q.k3.strohmann' });
  expect(pushReward).toHaveBeenLastCalledWith(expect.objectContaining({
    items: [{ name: 'Lampenöl', count: 1 }],
    itemNotes: ['Kräuterbalsam ×1 · Rest: Beutel voll'],
  }));
});

it('checkpoints the whole quest payout before saving progression from its rewards', () => {
  const { events, save, state } = setup();
  const id = 'q.k3.festsaal';
  events.emit('quest:command', { op: 'start', id });
  save.minIntervalMs = 0;
  const checkpoints: ReturnType<typeof save.peek>[] = [];
  events.on('save:written', () => checkpoints.push(save.peek()));
  // Progression can autosave from either reward while a player turns in a quest.
  events.on('xp:grant', () => save.autosave('progression-xp'));
  events.on('item:grant', () => save.autosave('progression-item'));

  events.emit('quest:command', { op: 'complete', id });
  expect(checkpoints).toHaveLength(1);
  expect(checkpoints[0]?.systems.quests?.quests[id]?.state).toBe('done');
  expect(checkpoints[0]?.systems.progression).toMatchObject({ xp: 520, inventory: { 'item.balsam': 2 } });
  expect(save.load()).toBe(true);
  events.emit('quest:command', { op: 'complete', id });
  expect(state.state.systems.progression?.xp).toBe(520);
  expect(state.state.systems.progression?.inventory['item.balsam']).toBe(2);
});

it.each(['B01.2.og-festsaal', 'KB-B01/B01.2.og-festsaal'])(
  'credits the Festsaal when the player was already in %s before the quest opened', (room) => {
    const { events, state, save, era } = setup();
    const id = 'q.k3.festsaal';
    state.mutable.flags['interior.room'] = room;
    events.emit('room:enter', { id: 'KB-B01/B01.2.og-festsaal', roomId: 'B01.2.og-festsaal', building: 'KB-B01', name: 'Festsaal' });
    events.emit('quest:command', { op: 'start', id });
    quests.update(1 / 60);
    expect(state.state.systems.quests?.quests[id].counts.saal).toBeUndefined();
    state.mutable.era = era.current = '1793-07';
    expect(save.flushAutosave('hidden')).toBe(true);
    expect(save.load()).toBe(true);
    quests.update(1 / 60);
    expect(state.state.systems.quests?.quests[id].counts.saal).toBe(1);
  },
);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('CSS', { escape: (value: string) => value });
});
afterEach(() => {
  quests.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('resolves the Rondell controls in the objective completion feed', () => {
  const { events, start } = setup();
  const push = vi.spyOn(Feed.prototype, 'push');
  start(false);
  events.emit('quest:objective', { id: 'q.k1.karlslust', objective: 'rondell', optional: false });
  expect(push).toHaveBeenCalledWith(expect.stringMatching(/Laterne löschen \(L\).*\(E halten\)/), 'done');
});

describe('jaguar quest runtime', () => {
  it('writes the completed quest and its payout in the acceptance autosave while paused', () => {
    const { events, save, payout } = setup();
    const acceptanceSaves: ReturnType<typeof save.peek>[] = [];
    events.on('save:written', ({ reason }) => {
      if (reason === 'quest-accept') acceptanceSaves.push(save.peek());
    });

    events.emit('quest:accept', { id: JAGUAR, npc: 'hanne' });

    expect(acceptanceSaves).toHaveLength(1);
    expect(acceptanceSaves[0]?.systems.quests?.quests[JAGUAR]).toMatchObject({ state: 'done', counts: { jaguar: 1 } });
    expect(acceptanceSaves[0]?.systems.progression).toMatchObject({ xp: 200, inventory: { [OIL]: 2 } });
    expect(payout()).toEqual({ xp: 200, oil: 2 });
  });

  it('recovers exactly one payout on boot and presents it on Continue', () => {
    const { dialogue, pushReward, payout, save, start } = setup(true);

    expect(payout()).toEqual({ xp: 200, oil: 2 });
    expect(save.peek()?.systems.quests?.quests[JAGUAR]).toMatchObject({ state: 'done', counts: { jaguar: 1 } });
    expect(dialogue).toEqual([]);
    expect(pushReward).not.toHaveBeenCalled();

    // „Weiter“ reloads the slot (title.ts) before the game starts
    save.load();
    expect(pushReward).not.toHaveBeenCalled();
    start(true);
    expect(dialogue).toEqual(['laub', 'laub']);
    expect(pushReward).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title: 'Der Jaguar', xp: 200, codex: 0 }));
    expect(payout()).toEqual({ xp: 200, oil: 2 });

    save.load();
    expect(payout()).toEqual({ xp: 200, oil: 2 });
    expect(dialogue).toEqual([]);
    expect(pushReward).toHaveBeenCalledTimes(1);
  });

  it('discards a recovered payout presentation when starting a new game', () => {
    const { events, state, dialogue, pushReward, payout, save, start } = setup(true);
    save.delete();
    state.replace(createInitialState(), 'new');
    events.emit('save:loaded', { slot: 'new' });
    start(false);

    expect(state.state.systems.quests?.quests[JAGUAR]).toBeUndefined();
    expect(payout()).toEqual({ xp: 0, oil: 0 });
    expect(dialogue).toEqual([]);
    expect(pushReward).not.toHaveBeenCalled();
  });
});

describe('actionable quest markers', () => {
  it('publishes one tracker, compass and world target for every authored quest objective in the present and its past', () => {
    const { state, events, era, hud, position } = setup();
    const kq: { quests?: import('../src/systems/quests').QuestsHooks } = {};
    vi.stubGlobal('window', { kq });
    vi.stubGlobal('document', { querySelector: () => null });
    quests.attachDebug(kq as KqHooks);
    const tracker = vi.spyOn(Tracker.prototype, 'render');
    const story = createStorySlice();
    state.mutable.systems.story = story;
    const slice = state.slice('quests', createQuestSlice);
    const anchorPoint = { x: 1060, z: -835 };
    for (const { data } of loadBundledQuests().filter(({ data }) => !data.test)) {
      story.chapter = data.chapter;
      for (const q of data.quests) {
        // Pin each objective in isolation so parallel objectives cannot mask its presentation.
        for (const o of q.objectives) {
          slice.quests = { [q.id]: { state: 'active', counts: Object.fromEntries(q.objectives
            .filter((x) => x !== o).map((x) => [x.id, need(x)])), t: 0 } };
          slice.tracked = [q.id];
          const past = q.era && q.era !== 'today' ? q.era : '1796';
          for (const current of ['today', past]) {
            era.current = current;
            state.mutable.flags = { 'shift.allowed': true, 'shift.target': past, 'shift.x': anchorPoint.x,
              'shift.z': anchorPoint.z, 'shift.r': 18 };
            story.objective = current === 'today' ? { id: 'story.back', text: 'Am Ankerpunkt Q', ...anchorPoint } : null;
            events.emit('objective:set', { text: story.objective?.text ?? null });
            quests.frame(0.11);
            const context = `${q.id}.${o.id} in ${current}`;
            const lead = kq.quests?.lead();
            const world = hud.waymark.set.mock.lastCall?.[0];
            const compass = kq.quests?.markers().find((m) => m.id === 'kqq:obj');
            const trackerTarget = (tracker.mock.contexts.at(-1) as Tracker).el.dataset;
            if (lead?.x == null || lead.z == null) {
              expect(world, context).toBeNull();
              expect(compass, context).toBeUndefined();
              expect(trackerTarget.tx, context).toBeUndefined();
              expect(trackerTarget.tz, context).toBeUndefined();
              continue;
            }
            expect(trackerTarget, context).toMatchObject({
              tx: String(Math.round(lead.x * 10) / 10),
              tz: String(Math.round(lead.z * 10) / 10),
            });
            expect(world, context).toMatchObject({ x: lead.x, z: lead.z });
            expect(compass?.bearing, context).toBe(Math.round(bearingTo(position.x, position.z, lead.x, lead.z)));
            const row = tracker.mock.lastCall?.[0].flatMap((entry) => entry.objectives).find((entry) => entry.lead);
            if (row) {
              const d = Math.hypot(lead.x - position.x, lead.z - position.z);
              expect(row.dist, context).toBe(d >= Math.max(8, world.r) ? distanceText(d) : '');
            }
            if (current === 'today') {
              const anchor = shiftAnchor(state.state.flags)!;
              expect({ x: lead.x, z: lead.z }, context).toEqual(anchorPoint);
              expect(anchorInRange(anchor, lead as { x: number; z: number }), context).toBe(true);
            }
          }
        }
      }
    }
  });

  it('routes the story marker to the upper Festsaal even without a running room objective', () => {
    const { state, era, world, events } = setup();
    const kq = {} as KqHooks;
    vi.stubGlobal('window', { kq });
    vi.stubGlobal('document', { querySelector: () => null });
    quests.attachDebug(kq);
    const story = createStorySlice();
    state.mutable.systems.story = story;
    Object.assign(story, { active: true, chapter: 'k3', beat: 'k3_4',
      objective: { text: 'Zum Festsaal', id: 'k3.festsaal', x: 1265.8, z: -1126.8 } });
    era.current = '1793-07';
    Object.assign(world, { water: {} });
    const route = vi.spyOn(routeLead, 'questNavigation').mockReturnValue({
      kind: 'entrance', point: { x: 1254.8, z: -1125 }, y: 346,
    });
    events.emit('objective:set', { text: story.objective!.text });
    quests.frame(0.11);
    expect(route.mock.calls[0]?.[3]).toMatchObject({ room: 'B01.2.og-festsaal' });
    expect(kq.quests?.lead()).toMatchObject({ x: 1254.8, z: -1125 });
  });

  it('keeps the indoor objective text but hides the direct marker when the room route is blocked', () => {
    const { state, era, world, events, hud } = setup();
    const kq = {} as KqHooks;
    vi.stubGlobal('window', { kq });
    vi.stubGlobal('document', { querySelector: () => null });
    quests.attachDebug(kq);
    const story = createStorySlice();
    state.mutable.systems.story = story;
    Object.assign(story, { chapter: 'k3', beat: 'k3_3',
      objective: { text: 'Zum Festsaal', id: 'k3.festsaal', x: 1265.8, z: -1126.8 } });
    era.current = '1793-07';
    Object.assign(world, { water: {}, roomAnchor: () => ({ y: 350 }),
      spaceAt: (_x: number, _z: number, y: number) => y > 349 ? 2 : 1 });
    vi.spyOn(routeLead, 'questNavigation').mockReturnValue({
      kind: 'goal', point: { x: 1265.8, z: -1126.8 }, waypointLabel: false,
    });
    events.emit('objective:set', { text: story.objective!.text });
    quests.frame(0.11);
    expect(hud).toMatchObject({ questLead: { label: 'Zum Festsaal', target: null } });
    expect(hud.waymark.set.mock.lastCall?.[0]).toBeNull();
  });

  it('names a side quest’s last step in another era instead of leaving a blank row', () => {
    const { state, era, events } = setup();
    vi.stubGlobal('window', {});
    vi.stubGlobal('document', { querySelector: () => null });
    const tracker = vi.spyOn(Tracker.prototype, 'render');
    const story = createStorySlice();
    story.chapter = 'k4';
    story.beat = 'k4_8';
    state.mutable.systems.story = story;
    const slice = state.slice('quests', createQuestSlice);
    const id = 'q.k4.zeichen';
    const row = () => tracker.mock.lastCall?.[0].find((quest) => quest.id === id);
    const open = () => row()?.objectives.filter((o) => !o.done).map((o) => o.text) ?? [];
    era.current = '1796';
    slice.tracked = [id];
    slice.quests[id] = { state: 'active', counts: { eins: 1, zwei: 1, krumen: 9 }, t: 0 };
    events.emit('objective:set', { text: null });
    quests.frame(0.11);
    // stone 3 is still open in 1796: the present-day stone waits out of sight
    expect(open()).toEqual([expect.stringContaining('Stein 3')]);
    slice.quests[id]!.counts.drei = 1;
    events.emit('objective:set', { text: null });
    quests.frame(0.11);
    // only the present-day stone is left: the row says so in 1796 too
    expect(open()).toEqual(['Den Karlsberger Hof heute von der Straße aus betrachten']);
  });

  it('keeps already read objectives out of the July leads', () => {
    const { state, era, events, hud } = setup();
    vi.stubGlobal('window', {});
    vi.stubGlobal('document', { querySelector: () => null });
    const tracker = vi.spyOn(Tracker.prototype, 'render');
    const story = createStorySlice();
    state.mutable.systems.story = story;
    const slice = state.slice('quests', createQuestSlice);
    const render = () => {
      events.emit('objective:set', { text: story.objective?.text ?? null });
      quests.frame(0.11);
    };
    const seen = (text: string) => tracker.mock.lastCall?.[0].some((quest) =>
      quest.objectives.some((obj) => obj.text.includes(text)));

    const july = 'q.k3.nachmittag';
    story.chapter = 'k3';
    era.current = '1793-07';
    slice.tracked = [july];
    slice.quests[july] = { state: 'active', counts: { ehrenhof: 1 }, t: 0 };
    story.beat = 'k3_1';
    render();
    expect(hud).toMatchObject({ questLead: { label: expect.stringContaining('Strohkarren') } });
    // The clue is already in the Chronik even if its quest receipt is still catching up.
    state.mutable.inventory.clues.push('clue.k3.stroh');
    for (const beat of ['k3_6', 'k3_8b', 'k3_9']) {
      story.beat = beat;
      render();
      expect(seen('Strohkarren')).toBe(false);
      expect(hud).not.toMatchObject({ questLead: { label: expect.stringContaining('Strohkarren') } });
    }
  });

  it('follows the living objective enemy for each shipped kill objective, then the nearest survivor', () => {
    const { position, state, events, era, hud, setEnemies } = setup();
    const kq = {} as KqHooks;
    vi.stubGlobal('window', { kq });
    vi.stubGlobal('document', { querySelector: () => null });
    quests.attachDebug(kq);
    const story = createStorySlice();
    state.mutable.systems.story = story;
    const slice = state.slice('quests', createQuestSlice);
    const bosses: string[] = [];
    let audited = 0;
    for (const { data } of loadBundledQuests().filter(({ data }) => /^k[1-4]$/.test(data.chapter ?? ''))) {
      story.chapter = data.chapter;
      for (const q of data.quests) for (const o of q.objectives.filter((obj) => obj.type === 'kill')) {
        audited++;
        const id = `${q.id}/${o.id}`;
        const spawn = o.spawn?.[0];
        const group = spawn ? spawnGroup(q, o, spawn, 0) : o.group!;
        const kind = spawn?.kind ?? o.enemy!;
        const boss = spawn?.boss === true || kind === 'pikeur';
        if (boss) bosses.push(kind);
        const x = o.where!.x, z = o.where!.z;
        Object.assign(position, { x, z });
        era.current = q.era!;
        slice.quests = { [q.id]: { state: 'active', counts: Object.fromEntries(q.objectives
          .filter((obj) => obj !== o).map((obj) => [obj.id, need(obj)])), t: 0 } };
        slice.tracked = [q.id];
        const enemy = { group, kind, x: x + 10, y: 4, z, boss, aggro: true };
        const other = { ...enemy, x: x + (boss ? 3 : 18), boss: false };
        const bodies = [other, enemy, { ...enemy, x: x + 1, group: 'unrelated' }, { ...enemy, x: x + 2, escort: true }];
        if (o.optional && q.id !== 'q.k1.kleider') {
          // A bonus still resolves its own live target, while the main marker keeps the required goal.
          expect(objectiveTarget(q, o, { era: q.era!, player: position, enemies: bodies,
            clue: () => null, npc: () => null, pickups: () => [] }), id).toMatchObject({ x: enemy.x, z, liveEnemy: true });
          continue;
        }
        setEnemies(bodies);
        events.emit('objective:set', { text: null });
        quests.frame(0.11);
        expect(kq.quests?.lead(), id).toMatchObject({ quest: q.id, objective: o.id, x: enemy.x, z });
        expect(hud.waymark.set.mock.lastCall?.[0], id).toMatchObject({ x: enemy.x, y: enemy.y, z });
        setEnemies([other]);
        // A departing target can die without crediting the open quest.
        events.emit('enemy:killed', { ...enemy, id: 'departed', group: 'unrelated', era: q.era!, by: 'env' });
        quests.frame(1 / 60);
        expect(kq.quests?.lead(), id).toMatchObject({ x: other.x, z });
        setEnemies([]);
        quests.frame(0.11);
        expect(kq.quests?.lead(), id).toMatchObject({ x, z });
      }
    }
    expect(audited).toBeGreaterThanOrEqual(25);
    expect(bosses.sort()).toEqual(['pikeur', 'schuldbuch', 'steinbrecher', 'strohmann']);
  });

  it('replaces the last Küchenhof enemy with Hanne’s basket on the first frame after the kill', () => {
    const { events, state, era, hud, position, setEnemies, progression } = setup();
    const q = 'q.k3.nachmittag';
    const group = `${q}.schatten`;
    const enemy = { x: 1214, y: 8, z: -1176, group, kind: 'raffschatten', boss: false, aggro: true };
    const kq = {} as KqHooks;
    vi.stubGlobal('window', { kq });
    vi.stubGlobal('document', { querySelector: () => null });
    quests.attachDebug(kq);
    state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_1' };
    const slice = state.slice('quests', createQuestSlice);
    slice.quests = { [q]: { state: 'active', counts: { ehrenhof: 1, stroh: 1, stuhl: 1, schatten: 3 }, t: 0 } };
    slice.tracked = [q];
    era.current = '1793-07';
    Object.assign(position, enemy);
    events.emit('save:loaded', { slot: 'auto' });
    setEnemies([enemy]);
    quests.frame(0);
    expect(kq.quests?.lead()).toMatchObject({ objective: 'schatten', x: enemy.x, z: enemy.z });

    setEnemies([]);
    events.on('loot:place', (pickup) => progression.place(pickup));
    events.emit('enemy:killed', { ...enemy, id: 'last-raffschatten', era: '1793-07', by: 'light', quest: q, objective: 'schatten' });
    hud.waymark.set.mockClear();
    quests.frame(1 / 60);
    expect(kq.quests?.lead()).toMatchObject({ objective: 'korb', x: 1213, z: -1178 });
    expect(hud.waymark.set).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ x: 1213, z: -1178 }));
  });

  it('routes an offered main quest to Hanne even if a saved story line points to the Quader', () => {
    const { events, state, era } = setup();
    const kq: { quests?: import('../src/systems/quests').QuestsHooks } = {};
    vi.stubGlobal('window', { kq });
    vi.stubGlobal('document', { querySelector: () => null });
    const story = { ...createStorySlice(), chapter: 'k1', beat: 'k1_3',
      objective: { id: 'k1.zeichen', text: 'Hannes Hinweis', x: 1262, z: -1218.5 } };
    state.mutable.systems.story = story;
    state.mutable.systems.npc = { said: [], placed: {
      hanne: { npc: 'hanne', x: 1287, z: -1228, era: '1789' },
      soll: { npc: 'soll', x: 1202, z: -1150, era: '1789' },
    } };
    const id = 'q.k1.lohn';
    const sollSteps = vi.fn();
    events.on('npc:topics', ({ npc, objectives }) => { if (npc === 'soll') sollSteps(objectives); });
    events.emit('quest:command', { op: 'offer', id });
    quests.attachDebug(kq as KqHooks);
    quests.frame(0.11);
    expect(kq.quests?.lead()).toMatchObject({ quest: id, objective: null, x: 1287, z: -1228, label: 'Bei Hanne annehmen' });
    expect(kq.quests?.beacons().some((b) => b.id === `${id}.buch`)).toBe(false);
    expect(sollSteps).not.toHaveBeenCalledWith([{ chapter: 'k1', topic: 'matthes' }]);
    era.current = 'today';
    story.objective = { id: 'k1.zurueck-a', text: 'Q am Ehrenhof', x: 1222, z: -1119 };
    quests.frame(0.11);
    expect(kq.quests?.lead()).toMatchObject({ quest: null, x: 1222, z: -1119 });
    era.current = '1789';
    story.objective = { id: 'k1.bauplatz', text: 'Hanne', x: 1287, z: -1228 };
    events.emit('quest:accept', { id, npc: 'hanne' });
    quests.frame(0.11);
    expect(kq.quests?.lead()).toMatchObject({ quest: id, objective: 'soll', x: 1202, z: -1150 });
    expect(kq.quests?.beacons().some((b) => b.id === `${id}.buch`)).toBe(false);
    expect(sollSteps).toHaveBeenLastCalledWith([{ chapter: 'k1', topic: 'matthes' }]);
    events.emit('npc:talk', { npc: 'soll', chapter: 'k1', topic: 'matthes' });
    expect(sollSteps).toHaveBeenLastCalledWith([]);
  });

  it('names the Ehrenhofgitter while leading out from the Südflügel window', () => {
    const { events, state, position, world } = setup();
    const kq = {} as KqHooks;
    vi.stubGlobal('window', { kq });
    vi.stubGlobal('document', { querySelector: () => null });
    Object.assign(position, { x: 1237, z: -1100 });
    state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0c' };
    const exit = { x: 1236, z: -1096, door: true, exiting: true };
    Object.assign(world, {
      routeTo: () => exit,
      heightfield: { heightAt: () => 0 },
      water: { depthInside: () => 0 },
      collider: { hits: () => false },
    });
    events.emit('quest:command', { op: 'start', id: 'q.k1.ankunft' });
    quests.attachDebug(kq);
    quests.frame(0.11);
    expect(kq.quests?.lead()).toMatchObject({
      objective: 'wechsel', x: exit.x, z: exit.z, label: 'Um die Schlossmauern zum Ehrenhofgitter',
    });
  });

  it('keeps the Raureif objective stable through a walking detour', () => {
    const { events, state, era, world, hud } = setup();
    const kq = {} as KqHooks;
    const tracker = vi.spyOn(Tracker.prototype, 'render');
    vi.stubGlobal('document', { querySelector: () => null });
    vi.stubGlobal('window', { kq });
    era.current = '1793-02';
    const id = 'q.k2.spur';
    const text = 'Der Spur im Raureif folgen, die Apfelallee hinauf';
    const objective = { id: 'k2.allee', text, x: 1500, z: -542 };
    state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_2', objective };
    Object.assign(world, { water: {} });
    events.emit('quest:command', { op: 'start', id });
    quests.attachDebug(kq);
    const nav = vi.spyOn(routeLead, 'questNavigation');
    nav.mockReturnValueOnce({ kind: 'waypoint', point: { x: 1522, z: -542 }, y: 0 });
    quests.frame(0.11);
    expect(hud.waymark.set.mock.lastCall?.[0]).toMatchObject({ label: expect.stringContaining('Wegpunkt'), x: 1522 });
    expect(kq.quests?.lead()).toMatchObject({ label: text, x: 1522 });
    expect(tracker.mock.lastCall?.[0].flatMap((q) => q.objectives)).toContainEqual(expect.objectContaining({ text, lead: true }));
    nav.mockReturnValueOnce({ kind: 'goal', point: objective, waypointLabel: false });
    quests.frame(0.11);
    expect(kq.quests?.lead()).toMatchObject({ label: text, x: 1500 });
  });

  it('keeps the Baumagazin objective and offer row stable as Soll’s placement loads', () => {
    const { events, state, era } = setup();
    const kq = {} as KqHooks;
    const tracker = vi.spyOn(Tracker.prototype, 'render');
    vi.stubGlobal('document', { querySelector: () => null });
    vi.stubGlobal('window', { kq });
    era.current = '1796';
    const id = 'q.k4.baumagazin';
    const text = 'Im Baumagazin mit Soll sprechen';
    const objective = { id: 'k4.baumagazin', text, x: 496, z: -842 };
    state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_4', objective };
    events.emit('quest:command', { op: 'offer', id });
    quests.attachDebug(kq);
    for (const ready of [false, true, false]) {
      state.mutable.systems.npc = { said: [], placed: ready ? { soll: { npc: 'soll', era: '1796', x: 496, z: -842 } } : {} };
      quests.frame(0.11);
      expect(kq.quests?.lead()).toMatchObject({ quest: id, label: text, x: 496, z: -842 });
      expect(tracker.mock.lastCall?.[0].find((q) => q.id === id)?.objectives)
        .toEqual([expect.objectContaining({ id: 'offer', text, lead: true })]);
    }
  });

  it('keeps the frost patrol instruction ahead of the later Orangerie goal', () => {
    const { events, state, era } = setup();
    const kq: { quests?: import('../src/systems/quests').QuestsHooks } = {};
    vi.stubGlobal('window', { kq });
    vi.stubGlobal('document', { querySelector: () => null });
    era.current = '1793-02';
    const id = 'q.k2.spur';
    const story = createStorySlice();
    Object.assign(story, { chapter: 'k2', beat: 'k2_2' });
    state.mutable.systems.story = story;
    events.emit('quest:command', { op: 'offer', id });
    for (const objective of ['zaun', 'fetzen', 'allee']) events.emit('quest:command', { op: 'progress', id, objective });
    const render = vi.spyOn(Tracker.prototype, 'render');
    story.objective = { id: 'k2.leise', text: 'Licht aus, bis zur Hecke', x: 1478, z: -584 };
    quests.attachDebug(kq as KqHooks);
    quests.frame(0.11);
    expect(kq.quests?.lead()).toMatchObject({ quest: id, x: 1478, z: -584, label: 'Licht aus, bis zur Hecke' });
    expect(render.mock.lastCall![0][0]?.objectives.find((o) => o.lead)?.text).toBe('Licht aus, bis zur Hecke');
    story.objective = { id: 'k2.lauf', text: 'Lauf! Bis zur Mauer der Orangerie', x: 1275, z: -960 };
    quests.frame(0.11);
    expect(render.mock.lastCall![0][0]?.objectives.find((o) => o.lead)?.text).toBe('Lauf! Bis zur Mauer der Orangerie');
    story.objective = { id: 'k2.orangerie', text: 'Bis zur Orangerie', x: 1275, z: -960 };
    quests.frame(0.11);
    expect(kq.quests?.lead()).toMatchObject({ quest: id, objective: 'orangerie', x: 1275, z: -960 });
  });
});


it('delays the court task banner through combat and radio, and pauses it when combat resumes', () => {
  vi.stubGlobal('document', { querySelector: () => null });
  vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600 });
  const { events, cards, bannerVisible, setCombat, setDialogue, unpause } = setup();
  const line = vi.fn();
  events.on('dialogue:say', line);
  unpause();
  setCombat(true);
  events.emit('quest:command', { op: 'start', id: 'q.k1.ankunft' });
  quests.update(0.1);
  // The letter briefing already handed the player over to this quest.
  expect(line).not.toHaveBeenCalled();
  expect(cards.showing).toBeNull();
  expect(bannerVisible).not.toHaveBeenCalled();

  setCombat(false);
  setDialogue(true);
  quests.update(0.1);
  expect(cards.showing).toBeNull();
  setDialogue(false);
  quests.update(0.1);
  expect(cards.showing).toBe('quest-banner');
  expect(bannerVisible).toHaveBeenLastCalledWith(true);

  setCombat(true);
  for (let i = 0; i < 50; i++) quests.update(0.1);
  expect(bannerVisible).toHaveBeenLastCalledWith(false);
  setCombat(false);
  quests.update(0.1);
  expect(bannerVisible).toHaveBeenLastCalledWith(true);
  for (let i = 0; i < 50; i++) quests.update(0.1);
  expect(cards.showing).toBeNull();
  expect(bannerVisible).toHaveBeenLastCalledWith(false);
});


it('leaves five game seconds between new task banners accepted together', () => {
  vi.stubGlobal('document', { querySelector: () => null });
  vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600 });
  const { events, cards, hud, unpause } = setup();
  const shows = vi.spyOn(hud.questBannerDock, 'append');
  unpause();
  events.emit('quest:command', { op: 'start', id: 'q.k1.ankunft' });
  events.emit('quest:command', { op: 'start', id: 'q.k1.karlslust' });
  let elapsed = 0;
  const starts: number[] = [];
  shows.mockImplementation(() => { starts.push(elapsed); });
  for (let frame = 0; frame < 420; frame++) {
    elapsed = frame / 60;
    quests.update(1 / 60);
    cards.tick(1 / 60);
  }
  expect(starts).toHaveLength(2);
  expect(starts[1]! - starts[0]!).toBeGreaterThanOrEqual(5);
});

it('retires a shown task banner if the quest finishes during a fight', () => {
  vi.stubGlobal('document', { querySelector: () => null, documentElement: { hasAttribute: () => true } });
  vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600 });
  const { events, cards, bannerVisible, setCombat, unpause } = setup();
  const id = 'q.k1.ankunft';
  unpause();
  events.emit('quest:command', { op: 'start', id });
  quests.update(0.1);
  expect(cards.showing).toBe('quest-banner');
  setCombat(true);
  events.emit('quest:command', { op: 'complete', id });
  quests.update(0.1);
  expect(bannerVisible).toHaveBeenLastCalledWith(false);
  expect(cards.showing).toBeNull();
  setCombat(false);
  cards.tick(0.5);
  quests.update(0.1);
  expect(cards.showing).toBe('reward');
});

it('counts the payout card and the task banner on game time: rendered frames do not age them', () => {
  // A frame drawn on request (?manual, frames on request) or a slow software frame used to age
  // the payout: its 5 s depended on how fast the browser painted, not on the game.
  vi.stubGlobal('document', { querySelector: () => null, documentElement: { hasAttribute: () => true } });
  vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600 });
  const { events, cards, unpause } = setup();
  const id = 'q.k1.ankunft';
  unpause();
  events.emit('quest:command', { op: 'start', id });
  events.emit('quest:command', { op: 'complete', id });
  quests.update(1 / 60);
  for (let i = 0; i < 600 && cards.showing !== 'reward'; i++) {
    quests.update(1 / 60);
    cards.tick(1 / 60);
  }
  expect(cards.showing).toBe('reward');
  for (let i = 0; i < 1000; i++) quests.frame(0.1);
  expect(cards.showing).toBe('reward');
  for (let i = 0; i < 5 * 60 - 2; i++) quests.update(1 / 60);
  expect(cards.showing).toBe('reward');
  for (let i = 0; i < 4; i++) quests.update(1 / 60);
  expect(cards.showing).toBeNull();
});

it('marks only the history line of a voiced turn-in as optional; the giver’s thanks always plays', () => {
  // Review of PR #210: every turn-in line was lore, and lore became optional, so a backlog could drop
  // „Merken Sie sich die Wache …“ (an instruction from the quest giver) at the chapter-1 gate.
  vi.stubGlobal('document', { querySelector: () => null });
  vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600 });
  const { events, unpause } = setup();
  const line = vi.fn();
  events.on('dialogue:say', line);
  unpause();
  events.emit('quest:command', { op: 'start', id: 'q.k1.ankunft' });
  quests.update(0.1);
  line.mockClear();
  events.emit('quest:command', { op: 'complete', id: 'q.k1.ankunft' });
  for (let i = 0; i < 20; i++) quests.update(0.1);
  const said = line.mock.calls.map(([p]) => p as { text: string; lore?: boolean; history?: boolean });
  const thanks = said.find((p) => p.text.startsWith('Merken Sie sich die Wache'));
  const history = said.find((p) => p.text.startsWith('Nur der Herzog durfte'));
  expect(thanks).toMatchObject({ lore: true });
  expect(thanks?.history).toBeUndefined();
  expect(history).toMatchObject({ lore: true, history: true });
});

it('keeps the active book step in the tracker as the real July clues are discovered', () => {
  const { events, state, era, start } = setup();
  const kq = {} as KqHooks;
  vi.stubGlobal('window', { kq });
  vi.stubGlobal('document', { querySelector: () => null });
  quests.attachDebug(kq);
  const tracked = vi.spyOn(Tracker.prototype, 'render');
  const id = 'q.k3.buch';
  era.current = '1793-07';
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_1' };
  const book = loadBundledQuests().flatMap(({ data }) => data.quests).find((quest) => quest.id === id)!;
  start(false);
  events.emit('quest:command', { op: 'start', id });
  for (const step of book.objectives.filter((objective) => !objective.optional && objective.id !== 'seite')) {
    quests.frame(0.11);
    const lead = kq.quests!.lead()!;
    const rows = tracked.mock.lastCall?.[0].find((entry) => entry.id === id)?.objectives ?? [];
    expect(rows.filter((row) => !row.done).map((row) => row.id)).not.toContain('koenig');
    expect(rows.find((row) => row.lead)?.text).toBe(lead.label);
    expect(lead.objective).toBe(step.id);
    // The real quest runtime consumes the same objective receipt the story emits for these clues.
    events.emit('quest:command', { op: 'progress', id, objective: step.id, n: step.count ?? 1 });
  }
});

it('uses the same finale instruction for the active row and lead as the lantern changes', () => {
  const { events, state, era, start } = setup();
  const kq = {} as KqHooks;
  vi.stubGlobal('window', { kq });
  vi.stubGlobal('document', { querySelector: () => null });
  quests.attachDebug(kq);
  const tracker = vi.spyOn(Tracker.prototype, 'render');
  const id = 'q.k4.stellen';
  era.current = 'today';
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_12' };
  let lanternLit = false;
  setObjectiveStateSource(() => ({ lanternLit, stance: 'stand' }));
  try {
    start(false);
    events.emit('quest:command', { op: 'start', id });
    events.emit('quest:command', { op: 'progress', id, objective: 'zwinger' });
    for (lanternLit of [false, true, false]) {
      events.emit('lantern:toggle', { lit: lanternLit });
      quests.frame(0.11);
      const lead = kq.quests!.lead()!;
      const row = tracker.mock.lastCall?.[0].find((quest) => quest.id === id)?.objectives.find((step) => step.lead);
      expect(lead.objective).toBe('hinlegen');
      expect(row?.text).toBe(lead.label);
      expect(lead.label.includes('Laterne anzünden (L)')).toBe(!lanternLit);
    }
  } finally {
    setObjectiveStateSource(() => ({}));
  }
});

it('retires the Strohkarren floor beacon as soon as the real clue is in the Chronik', () => {
  const { events, state, era, position } = setup();
  const kq = {} as KqHooks;
  vi.stubGlobal('window', { kq });
  vi.stubGlobal('document', { querySelector: () => null });
  quests.attachDebug(kq);
  era.current = '1793-07';
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_1' };
  const id = 'q.k3.nachmittag';
  const clue = 'clue.k3.stroh';
  const step = loadBundledQuests().flatMap(({ data }) => data.quests).find((quest) => quest.id === id)!
    .objectives.find((objective) => objective.clue === clue)!;
  Object.assign(position, step.where);
  events.emit('quest:command', { op: 'start', id });
  events.emit('quest:command', { op: 'progress', id, objective: 'ehrenhof' });
  quests.frame(0.11);
  const marker = `${id}.${step.id}`;
  expect(kq.quests!.beacons().some((beacon) => beacon.id === marker)).toBe(true);
  state.mutable.inventory.clues.push(clue);
  for (let frame = 0; frame < 60; frame++) quests.frame(0.11);
  expect(kq.quests!.beacons().some((beacon) => beacon.id === marker)).toBe(false);
});

it('names Hanne on the real afternoon turn-in card', () => {
  const { events, state, era, start } = setup();
  const id = 'q.k3.nachmittag';
  era.current = '1793-07';
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_1' };
  const topics = vi.fn();
  events.on('npc:topics', (payload) => topics(payload));
  start(false);
  events.emit('quest:command', { op: 'start', id });
  const quest = loadBundledQuests().flatMap(({ data }) => data.quests).find((definition) => definition.id === id)!;
  for (const step of quest.objectives.filter((objective) => !objective.optional)) {
    events.emit('quest:command', { op: 'progress', id, objective: step.id, n: step.count ?? 1 });
  }
  expect(topics).toHaveBeenCalledWith(expect.objectContaining({
    npc: 'hanne', topics: expect.arrayContaining([expect.objectContaining({
      quest: id, kind: 'turnin', card: expect.objectContaining({ giver: 'Hanne' }),
    })]),
  }));
});

it.each([...SCRIPTED_ROUTE_STEPS])('uses the lead’s authored text on each scripted step of %s', (id, ids) => {
  const { events, state, era, start } = setup();
  const kq = {} as KqHooks;
  vi.stubGlobal('window', { kq });
  vi.stubGlobal('document', { querySelector: () => null });
  quests.attachDebug(kq);
  const tracker = vi.spyOn(Tracker.prototype, 'render');
  const quest = loadBundledQuests().flatMap(({ data }) => data.quests).find((definition) => definition.id === id)!;
  const { story } = loadBundledStories().find(({ story }) => story.chapter === id.split('.')[1])!;
  era.current = quest.era ?? story.era ?? 'today';
  const active = { ...createStorySlice(), active: true, chapter: story.chapter };
  state.mutable.systems.story = active;
  start(false);
  events.emit('quest:command', { op: 'start', id });

  const tested = new Set<string>();
  for (const beat of story.beats) {
    for (const action of [...(beat.enter ?? []), ...(beat.on ?? []).flatMap((reaction) => reaction.do), ...(beat.exit ?? [])]) {
      if (action.do !== 'objective' || !action.id || !ids.has(action.id) || !action.text) continue;
      if (action.id === 'k2.jagd' && action.text === 'Im Ehrenhof') continue;
      active.beat = beat.id;
      active.objective = { id: action.id, text: action.text, x: action.x, z: action.z };
      events.emit('objective:set', { text: action.text, id: action.id });
      quests.frame(0.11);
      const lead = kq.quests!.lead()!;
      const row = tracker.mock.lastCall?.[0].find((block) => block.id === id)?.objectives.find((step) => step.lead);
      expect(lead.quest, action.id).toBe(id);
      expect(row?.text, action.id).toBe(lead.label);
      tested.add(action.id);
    }
  }
  expect(tested).toEqual(ids);
});

it('keeps the active 1789 dog-tag errand visible on a mid-chapter return to the present', () => {
  vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 720 });
  const { events, state, era, unpause } = setup();
  const id = 'q.k1.hundenamen';
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_6' };
  const tracked = vi.spyOn(Tracker.prototype, 'render');
  unpause();
  events.emit('quest:command', { op: 'start', id });
  quests.frame(0);
  expect(tracked).toHaveBeenLastCalledWith(expect.arrayContaining([expect.objectContaining({ id, title: 'Die Namen der Hunde' })]));
  state.mutable.flags = { 'shift.allowed': true, 'shift.target': '1789', 'shift.x': 1059.3, 'shift.z': -833.1, 'shift.r': 10 };
  era.current = 'today';
  events.emit('era:change', { from: '1789', to: 'today' });
  quests.frame(0.25);
  expect(tracked).toHaveBeenLastCalledWith(expect.arrayContaining([
    expect.objectContaining({ id, title: 'Die Namen der Hunde (1789)', dormant: true, objectives: [] }),
  ]));
  era.current = '1789';
  events.emit('era:change', { from: 'today', to: '1789' });
  quests.frame(0.25);
  expect(tracked).toHaveBeenLastCalledWith(expect.arrayContaining([expect.objectContaining({ id, title: 'Die Namen der Hunde' })]));
});

it('keeps the February gallery objective in the tracker beside the chapter return', () => {
  vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 720 });
  const { events, state, era, unpause, position } = setup();
  position.x = 1215;
  position.z = -1201;
  const id = 'q.k2.bodenbrett';
  era.current = '1793-02';
  const story = loadBundledStories().find(({ story }) => story.chapter === 'k2')!.story;
  const beat = story.beats.find(({ id }) => id === 'k2_11')!;
  const objective = beat.on?.find(({ id }) => id === 'k2_11-weg')?.do.find((action) => action.do === 'objective');
  if (objective?.do !== 'objective' || !objective.text) throw new Error('Missing February return objective');
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: beat.id,
    objective: { id: objective.id, text: objective.text, x: objective.x, z: objective.z } };
  const tracked = vi.spyOn(Tracker.prototype, 'render');
  unpause();
  events.emit('quest:command', { op: 'start', id });
  quests.frame(0.25);
  expect(tracked).toHaveBeenLastCalledWith(expect.arrayContaining([
    expect.objectContaining({ id, objectives: expect.arrayContaining([
      expect.objectContaining({ id: 'lichter', text: 'Die Irrlichter vor den Galeriefenstern bannen' }),
    ]) }),
  ]));
});

it('offers the errand a hand-in unlocks within the hand-in, before the next offer check', () => {
  // Train 35 play check: Jost's Zwinger hand-in closed the conversation because the five marks
  // were offered only by the next once-a-second check, after the npc runtime had looked for them.
  const { events, state } = setup();
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_6' };
  state.mutable.systems.npc = { said: [], placed: { jost: { npc: 'jost', x: 1177, z: -1571, era: '1789' } } };
  events.emit('quest:command', { op: 'start', id: 'q.k1.zwinger' });
  for (const [objective, n] of [['lehre', 1], ['fleisch', 5], ['bringen', 1], ['streuner', 4]] as const) {
    events.emit('quest:command', { op: 'progress', id: 'q.k1.zwinger', objective, n });
  }
  expect(state.state.systems.quests?.quests['q.k1.zwinger']?.state).toBe('ready');
  const offers: string[] = [];
  events.on('npc:topics', ({ npc, topics }) => {
    if (npc === 'jost') offers.push(...topics.filter((topic) => topic.kind === 'offer').map((topic) => topic.quest));
  });
  events.emit('quest:turnin', { id: 'q.k1.zwinger', npc: 'jost' });
  expect(state.state.systems.quests?.quests['q.k1.hundenamen']?.state).toBe('offered');
  expect(offers).toContain('q.k1.hundenamen');
});
