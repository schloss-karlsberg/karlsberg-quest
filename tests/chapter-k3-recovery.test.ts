import { Scene, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadBundledContent } from '../src/content/db';
import type { GameContext } from '../src/core/context';
import { ERA_INFO, type Era } from '../src/core/era';
import { EventBus } from '../src/core/events';
import { createInitialState, deserializeState, GameStateStore, serializeState } from '../src/core/state';
import type { QuestTopic } from '../src/rpg/types';
import quests from '../src/systems/quests';
import { createQuestSlice } from '../src/systems/quests/logic';
import story from '../src/systems/story';
import { createStorySlice } from '../src/systems/story/engine';
import type { KqHooks } from '../src/debug/hooks';

class Element {
  classList = { add() {}, remove() {}, toggle() {} };
  style = {};
  dataset = {};
  content = { firstElementChild: null };
  append() {}
  appendChild() {}
  prepend() {}
  replaceChildren() {}
  remove() {}
  setAttribute() {}
  addEventListener() {}
  querySelector() { return null; }
}

const DT = 1 / 60;
const FESTSAAL = 'q.k3.festsaal';
const JAGUAR = 'q.k3.jaguar';

async function game(beat: string, withStory = false) {
  const initial = createInitialState();
  initial.era = '1793-07';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat };
  initial.systems.quests = createQuestSlice();
  const state = new GameStateStore(initial);
  const events = new EventBus();
  const position = new Vector3(1265, 351.4, -1126);
  const hooks: Partial<KqHooks> = {};
  vi.stubGlobal('window', {
    kq: hooks, setInterval, clearInterval, setTimeout, clearTimeout,
    addEventListener() {}, removeEventListener() {},
  });
  const era = {
    current: initial.era as Era,
    get info() { return ERA_INFO[this.current]; },
    set(to: Era) {
      const from = this.current;
      this.current = to;
      events.emit('era:change', { from, to });
    },
  };
  const ctx = {
    state, events, era, scene: new Scene(), params: new URLSearchParams(),
    content: loadBundledContent(),
    systems: new Map(),
    assets: { licences: async () => null },
    save: { autosave() {}, hold() {} },
    settings: { state: { reducedMotion: true } },
    loop: { manual: true },
    pause: { paused: false, reasons: new Set<string>() },
    input: { wasPressed: () => false, isDown: () => false },
    player: {
      position, stats: { lanternLit: false, speed: 0 }, stance: 'stand',
      teleport: (x: number, z: number) => position.set(x, position.y, z),
      writeState() {},
    },
    world: { forest: { invalidate() {} }, heightAt: () => 0, applyLook() {} },
    audio: { bindVoiceEmitter: () => () => {}, createSource3D: () => null, bus: () => null },
    ui: {
      layer: () => new Element(),
      modals: { count: 0 },
      // The payout card is not part of this fixture: it never gets the slot.
      cards: { hold() {}, soft() {}, release() {}, claim: () => false, held: false },
      hud: {
        questBannerDock: new Element(),
        stack() {}, dock() {}, prompt() {}, busy() {}, setMarker() {}, setEraLabel() {}, subtitle() {}, acting: () => false,
      },
      toast() {},
    },
  } as unknown as GameContext;
  if (withStory) {
    await story.init(ctx);
    story.attachDebug(window.kq!);
  }
  quests.init(ctx);
  quests.attachDebug(window.kq!);
  function step(seconds: number) {
    for (let tick = 0; tick < Math.round(seconds / DT); tick++) {
      story.update(DT);
      quests.update(DT);
    }
  }
  return { state, events, position, era, hooks, step };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('Node', Element);
  vi.stubGlobal('document', { body: new Element(), createElement: () => new Element(), createTextNode: () => new Element() });
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('CSS', { escape: (s: string) => s });
  vi.stubGlobal('fetch', undefined);
});

afterEach(() => {
  story.dispose();
  quests.dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Chapter 3 quest recovery', () => {
  it('restages the unreleased kennel pack when returning from the present', async () => {
    const { state, events, era, step, position } = await game('k3_8', true);
    const configured = vi.fn();
    const release = vi.fn();
    events.on('threat:configure', (config) => {
      if (config.active && config.mode === 'kennel') configured(era.current);
    });
    events.on('story:cue', ({ id }) => { if (id === 'hunt:release') release(); });
    era.set('today');
    events.emit('game:start', { resumed: true });
    step(80);
    expect(state.state.systems.story?.objective).toMatchObject({ id: 'k3.pforte-anker', x: 1272, z: -1300 });
    expect(configured).not.toHaveBeenCalled();

    era.set('1793-07');
    position.set(1258, 0, -1566);
    step(5);
    expect(configured).toHaveBeenCalledExactlyOnceWith('1793-07');
    expect(release).not.toHaveBeenCalled();
    events.emit('hunt:release', { x: 1258, z: -1566, by: 'player' });
    step(DT);
    expect(state.state.inventory.clues).toContain('clue.k3.jost');
  });

  it('lets Jost open the gate only after enough time near the kennel in July', async () => {
    const { events, position, step } = await game('k3_8', true);
    const release = vi.fn();
    events.on('story:cue', ({ id }) => { if (id === 'hunt:release') release(); });
    events.emit('game:start', { resumed: true });
    step(80);
    position.set(1258, 0, -1566);
    step(30);
    position.set(1265, 0, -1126);
    step(80);
    position.set(1258, 0, -1566);
    step(44);
    expect(release).not.toHaveBeenCalled();
    step(10);
    expect(release).toHaveBeenCalledOnce();
  });

  it('continues the July kennel clock with only the saved in-range seconds', async () => {
    const { state, events, position, step } = await game('k3_8', true);
    const release = vi.fn();
    events.on('story:cue', ({ id }) => { if (id === 'hunt:release') release(); });
    events.emit('game:start', { resumed: true });
    position.set(1258, 0, -1566);
    step(60);
    position.set(1265, 0, -1126);
    step(30);
    state.replace(deserializeState(serializeState(state.mutable)), 'load');
    events.emit('game:start', { resumed: true });
    step(30);
    position.set(1258, 0, -1566);
    step(14);
    expect(release).not.toHaveBeenCalled();
    step(6);
    expect(release).toHaveBeenCalledOnce();
  });

  it('gives a closed kennel a fresh local clock on Continue from an older save', async () => {
    const { state, events, position, step } = await game('k3_8', true);
    // Before the in-range timer, a save could record a long wait anywhere on this beat.
    state.mutable.systems.story!.beatTime = 120;
    state.replace(deserializeState(serializeState(state.mutable)), 'load');
    const release = vi.fn();
    events.on('story:cue', ({ id }) => { if (id === 'hunt:release') release(); });
    events.emit('game:start', { resumed: true });
    step(80);
    position.set(1258, 0, -1566);
    step(5);
    expect(release).not.toHaveBeenCalled();

    events.emit('hunt:release', { x: position.x, z: position.z, by: 'player' });
    step(80);
    expect(state.state.inventory.clues).toContain('clue.k3.jost');
    expect(release).not.toHaveBeenCalled();
  });

  it('recovers kennel release credit from the already opened gate on Continue', async () => {
    const { state, events, step } = await game('k3_8', true);
    state.mutable.systems.hunt = {
      lantern: { lit: false, oil: 1, seconds: 900 }, alert: 0, caught: 0, kennelOpen: true,
    };
    events.emit('quest:command', { op: 'start', id: 'q.k3.hunde' });
    events.emit('quest:command', { op: 'progress', id: 'q.k3.hunde', objective: 'zwinger' });
    const configured = vi.fn();
    events.on('threat:configure', (config) => { if (config.active && config.mode === 'kennel') configured(); });
    events.emit('game:start', { resumed: true });
    step(DT);
    expect(state.state.systems.quests?.quests['q.k3.hunde']?.counts.tueren).toBe(1);
    expect(configured).not.toHaveBeenCalled();
  });

  it.each(['examination', 'Peter’s quest topic'])('credits the chair objective from %s', async (action) => {
    const { state, events, step } = await game('k3_1', true);
    const id = 'q.k3.nachmittag';
    const chair = 'clue.k3.lehnstuhl';
    events.on('clue:grant', ({ id }) => {
      if (id === chair) {
        state.mutable.inventory.clues.push(id);
        events.emit('clue:found', { id, kind: 'object' });
      }
    });
    events.emit('quest:command', { op: 'start', id });
    events.emit('quest:command', { op: 'progress', id, objective: 'ehrenhof' });
    expect(state.state.systems.quests?.quests[id]?.counts.stuhl ?? 0).toBe(0);
    if (action === 'examination') events.emit('clue:grant', { id: chair });
    else events.emit('npc:talk', { npc: 'peter', chapter: 'k3', topic: 'q:q.k3.lehnstuhl' });
    step(DT);
    expect(state.state.inventory.clues).toContain(chair);
    expect(state.state.systems.quests?.quests[id]?.counts.stuhl).toBe(1);
  });

  it.each(['live', 'old save'] as const)('keeps Peter’s escort and rewards after the Strohmann (%s)', async (path) => {
    const { state, events, era, position, step } = await game(path === 'live' ? 'k3_2' : 'k3_3', true);
    const chair = 'q.k3.lehnstuhl';
    const placements = () => state.slice('npc', () => ({ placed: {}, said: [] })).placed;
    events.on('npc:spawn', (npc) => { placements()[npc.npc] = { ...npc, era: npc.era ?? era.current }; });
    events.on('npc:despawn', ({ npc }) => { delete placements()[npc]; });
    if (path === 'live') {
      events.emit('npc:spawn', { npc: 'peter', chapter: 'k3', x: 1202, z: -1104, era: '1793-07' });
    }
    events.on('quest:command', ({ id, op }) => {
      if (id === chair) expect(op).not.toBe('fail');
    });
    const payout = vi.fn();
    events.on('quest:completed', ({ id }) => { if (id === chair) payout(); });
    events.emit('quest:accept', { id: chair, npc: 'peter' });
    events.emit('quest:command', { op: 'progress', id: chair, objective: 'schatten', n: 3 });

    if (path === 'old save') {
      const progress = state.mutable.systems.quests!.quests[chair]!;
      progress.state = 'failed';
      progress.reason = 'story';
      state.mutable.flags['k3.fackel_gesehen'] = true;
      state.replace(deserializeState(serializeState(state.mutable)), 'load');
      events.emit('save:loaded', { slot: 'auto' });
    } else {
      events.emit('quest:command', { op: 'complete', id: 'q.k3.strohmann' });
      step(DT);
      expect(state.state.systems.story?.beat).toBe('k3_3');
    }

    const current = placements();
    if (path === 'old save') expect(current.peter).toBeUndefined();
    events.emit('game:start', { resumed: true });
    step(DT);
    expect(current.peter).toMatchObject({ x: 1202, z: -1104, era: '1793-07' });
    expect(state.state.systems.quests?.quests[chair]).toMatchObject({ state: 'active', counts: { schatten: 3 } });

    position.set(1196, 0, -1112.7);
    era.set('today');
    step(DT);
    expect(state.state.systems.quests?.quests[chair]?.state).toBe('active');
    era.set('1793-07');
    step(DT);
    expect(state.state.systems.quests?.quests[chair]?.state).toBe('active');
    Object.assign(current.peter!, { x: 1198, z: -1112.7 });
    step(DT);
    expect(state.state.systems.quests?.quests[chair]?.state).toBe('ready');
    events.emit('quest:turnin', { id: chair, npc: 'peter' });
    expect(state.state.systems.quests?.quests[chair]?.state).toBe('done');
    expect(payout).toHaveBeenCalledOnce();
  });

  it('wakes beside the Ehrenhof anchor for another Strohmann attempt', async () => {
    const { state, events, era, step, position } = await game('k3_2', true);
    events.emit('game:start', { resumed: true });
    step(3);
    events.emit('player:caught', { by: 'combat', boss: true });
    step(4);
    expect(era.current).toBe('today');
    expect(position).toMatchObject({ x: 1213, z: -1111 });
    expect(state.state.systems.story?.objective).toMatchObject({ id: 'k3.ehrenhof2', x: 1210, z: -1114 });
    era.set('1793-07');
    step(DT);
    expect(state.state.systems.quests?.quests['q.k3.strohmann']?.state).toBe('active');
    expect(state.state.systems.story?.objective?.id).not.toBe('k3.ehrenhof2');
  });

  it('a knockout in the Küchenhof wakes at the Ehrenhof with the beat and the kills kept (R14-19)', async () => {
    const { state, events, era, step, position } = await game('k3_1', true);
    const said: string[] = [];
    events.on('dialogue:say', ({ id }) => { if (id) said.push(id); });
    events.emit('game:start', { resumed: true });
    step(3);
    events.emit('quest:command', { op: 'progress', id: 'q.k3.nachmittag', objective: 'schatten', n: 2 });
    const kills = state.state.systems.quests?.quests['q.k3.nachmittag']?.counts['schatten'];
    said.length = 0;
    events.emit('player:caught', { by: 'combat' });
    step(4);
    expect(era.current).toBe('today');
    expect(position).toMatchObject({ x: 1213, z: -1111 });
    expect(state.state.systems.story).toMatchObject({ chapter: 'k3', beat: 'k3_1' });
    expect(state.state.systems.quests?.quests['q.k3.nachmittag']?.counts['schatten']).toBe(kills);
    // the chapter's opening does not play again
    expect(said).not.toContain('marlene.k3.morgen');
    expect(said).not.toContain('laub.k3.start');
    expect(state.state.systems.story?.objective).toMatchObject({ id: 'k3.ehrenhof-anker' });
  });

  it('an ordinary knockout wakes at the way-back anchor, not at a surveyed point beyond it (R14-11)', async () => {
    const { state, events, era, step, position } = await game('k3_6', true);
    events.emit('game:start', { resumed: true });
    step(DT);
    const anchor = { x: state.state.flags['shift.x'] as number, z: state.state.flags['shift.z'] as number };
    expect(anchor).toEqual({ x: 1292, z: -1175 });
    state.mutable.systems.travel = { ...(state.state.systems.travel ?? {}), activated: ['zwinger'], announced: [] } as never;
    position.set(1165, 351.4, -1552);
    events.emit('player:caught', { by: 'combat' });
    step(4);
    expect(era.current).toBe('today');
    expect(Math.hypot(position.x - anchor.x, position.z - anchor.z)).toBeLessThan(8);
  });

  it('hands one Kräuterbalsam over at the Küchenhof before its first fight (R14-19)', async () => {
    const { events, step, position } = await game('k3_1', true);
    const grants: { item: string; count?: number }[] = [];
    events.on('item:grant', (g) => grants.push(g));
    events.emit('game:start', { resumed: true });
    step(DT);
    position.set(1211, 0, -1160);
    step(DT);
    step(DT);
    expect(grants.filter((g) => g.item === 'item.balsam')).toHaveLength(1);
  });

  it('hands the Küchenhof balsam over once, not again after a knockout or a Continue (R14-19)', async () => {
    const { events, step, position, era } = await game('k3_1', true);
    const grants: { item: string; count?: number }[] = [];
    events.on('item:grant', (g) => grants.push(g));
    events.emit('game:start', { resumed: true });
    step(DT);
    position.set(1211, 0, -1160);
    step(DT * 2);
    expect(grants.filter((g) => g.item === 'item.balsam')).toHaveLength(1);
    // knocked out: the beat restarts at its checkpoint in today; the player walks back in
    events.emit('player:caught', { by: 'combat' });
    step(4);
    expect(era.current).toBe('today');
    era.set('1793-07');
    position.set(1211, 0, -1160);
    step(1);
    // Continue: the beat is entered again from the save
    events.emit('game:start', { resumed: true });
    step(DT);
    position.set(1211, 0, -1160);
    step(1);
    expect(grants.filter((g) => g.item === 'item.balsam')).toHaveLength(1);
  });

  it('points to Soll even when his one-time introduction has already played', async () => {
    const { state, events, era, step } = await game('k3_1', true);
    state.mutable.systems.story!.said.push('laub.k3.x.zu_soll');
    events.emit('quest:command', { op: 'complete', id: 'q.k3.nachmittag' });
    events.emit('game:start', { resumed: true });
    step(DT);
    expect(state.state.systems.story?.objective).toMatchObject({ id: 'k3.soll', x: 1198.8, z: -1152.6 });
    era.set('today');
    step(DT);
    expect(state.state.systems.story?.objective).toMatchObject({ id: 'k3.ehrenhof-anker', x: 1210, z: -1114 });
    era.set('1793-07');
    step(DT);
    expect(state.state.systems.story?.objective).toMatchObject({ id: 'k3.soll' });
  });

  it('guides players back to the Festsaal and cancels delayed choice instructions on shift', async () => {
    const { state, events, era, hooks, step } = await game('k3_4', true);
    const choiceLines = vi.fn();
    events.on('dialogue:say', ({ id }) => {
      if (id === 'laub.k3.festsaal' || id === 'hanne.k3.05' || id === 'laub.k3.festsaal_wahl') choiceLines(id);
    });

    const enterFestsaal = () => {
      state.mutable.flags['interior.room'] = 'B01.2.og-festsaal';
      hooks.story!.room('B01.2.og-festsaal');
    };
    events.emit('game:start', { resumed: true });
    enterFestsaal();
    step(2);
    expect(state.state.systems.story?.objective).toMatchObject({ id: 'k3.wahl' });

    events.emit('shift:begin', { from: '1793-07', to: 'today' });
    delete state.mutable.flags['interior.room'];
    expect(choiceLines.mock.calls.flat()).toEqual(['laub.k3.festsaal']);
    choiceLines.mockClear();
    era.set('today');
    step(22);
    expect(choiceLines).not.toHaveBeenCalled();
    expect(state.state.systems.story?.objective).toMatchObject({ id: 'k3.ehrenhof-anker' });

    era.set('1793-07');
    step(8);
    expect(choiceLines).not.toHaveBeenCalled();
    expect(state.state.systems.story?.objective).toMatchObject({ id: 'k3.festsaal' });

    enterFestsaal();
    step(35);
    expect(choiceLines.mock.calls.flat()).toEqual(['laub.k3.festsaal', 'hanne.k3.05', 'laub.k3.festsaal_wahl']);
    expect(state.state.systems.story?.objective).toMatchObject({ id: 'k3.wahl' });
  });

  it('offers Hanne’s turn-in after retrying the escape with the saved clock choice', async () => {
    const { state, events, position, era, hooks, step } = await game('k3_3', true);
    let hanne: QuestTopic[] = [];
    const gardenHanne = vi.fn();
    events.on('npc:topics', ({ npc, topics }) => { if (npc === 'hanne') hanne = topics; });
    events.on('npc:spawn', (npc) => { if (npc.npc === 'hanne' && npc.chapter === 'k3g') gardenHanne(npc); });
    events.emit('quest:command', { op: 'complete', id: 'q.k3.strohmann' });
    events.emit('quest:command', { op: 'start', id: FESTSAAL });
    hooks.story!.goto('k3', 'k3_4');
    state.mutable.flags['festsaal.took'] = 'uhr';
    step(DT);
    expect(state.state.flags['choice.k3.objekt']).toBe('uhr');
    expect(state.state.systems.story?.beat).toBe('k3_5');

    events.emit('player:caught', { by: 'fire' });
    step(2.5);
    era.set('1793-07');
    position.set(1265, 351.4, -1126);
    state.mutable.flags['interior.building'] = 'KB-B01';
    step(0.3);
    expect(state.state.systems.story?.beat).toBe('k3_5');
    expect(state.state.flags['npc.hush']).toBeUndefined();

    delete state.mutable.flags['interior.building'];
    position.set(1284, 345, -1229);
    step(DT);
    position.set(1270, 345, -1293);
    step(12);
    expect(gardenHanne).toHaveBeenCalledOnce();
    expect(state.state.flags['npc.hush']).toBeUndefined();
    expect(hanne).toContainEqual(expect.objectContaining({ kind: 'turnin', quest: FESTSAAL }));
    events.emit('quest:turnin', { id: FESTSAAL, npc: 'hanne' });
    step(DT);
    expect(state.state.systems.quests?.quests[FESTSAAL]?.state).toBe('done');
    expect(state.state.systems.story?.beat).toBe('k3_7');
  });

  it.each(['acceptance', 'load'])('pays once on %s when the specific jaguar was already calmed', async (when) => {
    const { state, events, step } = await game('k3_6');
    const paid = vi.fn();
    events.on('quest:completed', ({ id }) => { if (id === JAGUAR) paid(); });
    state.mutable.systems.menagerie = { animals: [], calmed: [when === 'acceptance' ? 'k3.jaguar' : 'other.jaguar'] };
    events.emit('quest:accept', { id: JAGUAR, npc: 'hanne' });
    step(DT);
    if (when === 'load') {
      expect(state.state.systems.quests?.quests[JAGUAR]).toMatchObject({ state: 'active', counts: {} });
      state.mutable.systems.menagerie.calmed!.push('k3.jaguar');
      state.replace(deserializeState(serializeState(state.mutable)), 'load');
      events.emit('save:loaded', { slot: 'auto' });
    }
    expect(state.state.systems.quests?.quests[JAGUAR]).toMatchObject({ state: 'done', counts: { jaguar: 1 } });
    expect(paid).toHaveBeenCalledOnce();
    events.emit('save:loaded', { slot: 'auto' });
    step(DT);
    expect(paid).toHaveBeenCalledOnce();
  });
});
