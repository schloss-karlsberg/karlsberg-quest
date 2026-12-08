import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import k2Quests from '../content/quests/02-kapitel-2.quests.json';
import { loadBundledContent } from '../src/content/db';
import type { GameContext } from '../src/core/context';
import type { Era } from '../src/core/era';
import { EventBus } from '../src/core/events';
import { MemoryStorage, SaveManager } from '../src/core/save';
import { createInitialState, deserializeState, GameStateStore, serializeState } from '../src/core/state';
import type { KqHooks } from '../src/debug/hooks';
import storySystem from '../src/systems/story';
import { createStorySlice } from '../src/systems/story/engine';

const night = '1793-02';
const noop = () => {};

class TestElement extends EventTarget {
  readonly dataset = {};
  readonly style = {};
  readonly classList = { add: noop, remove: noop, toggle: noop };
  get content() { return { firstElementChild: new TestElement() }; }
  appendChild() {}
  append() {}
  prepend() {}
  replaceChildren() {}
  setAttribute() {}
  removeAttribute() {}
  querySelector() { return null; }
  remove() {}
}

let hooks: Pick<KqHooks, 'story'>;

beforeEach(() => {
  vi.useFakeTimers();
  hooks = {};
  vi.stubGlobal('Node', TestElement);
  vi.stubGlobal('document', {
    body: new TestElement(),
    createElement: () => new TestElement(),
    createTextNode: () => new TestElement(),
  });
  vi.stubGlobal('window', Object.assign(new EventTarget(), { kq: hooks, setInterval, clearInterval, setTimeout, clearTimeout }));
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => run());
  vi.stubGlobal('fetch', undefined);
});

afterEach(() => {
  storySystem.dispose();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Real story actions and the save lifecycle, with a stand-in pack and player. */
async function setup(chapter = 'k2', beat = 'k2_10', initialEra: Era = night, storage = new MemoryStorage()) {
  const state = new GameStateStore(createInitialState());
  const initial = state.mutable;
  initial.era = initialEra;
  initial.systems.story = { ...createStorySlice(), active: true, chapter, beat, said: ['marlene.k2.morgen'] };
  initial.systems.hunt = { pack: null } as unknown as NonNullable<typeof initial.systems.hunt>;
  const events = new EventBus();
  let clock = 0;
  const save = new SaveManager(state, storage, events, () => 1_700_000_000_000 + clock, () => clock);
  const loaded = save.load();
  const packSpawned = vi.fn();
  events.on('threat:configure', (config) => {
    if (config.kind !== 'pack' || !config.active) return;
    state.mutable.systems.hunt!.pack = { era: state.state.era, opts: { mode: config.mode } };
    packSpawned(state.state.era);
  });
  const { x, y, z } = state.state.player;
  const position = loaded ? { x, y, z } : { x: 1222, y: 0, z: -1118 };
  save.capturePlayer = (pose) => Object.assign(pose, position);
  const teleport = vi.fn((x: number, z: number) => Object.assign(position, { x, z }));
  const shiftHeld = vi.fn(() => false);
  const ctx = {
    state, save, events, content: loadBundledContent(), params: new URLSearchParams(),
    era: {
      get current() { return state.state.era; },
      set(to: Era) {
        const from = state.state.era;
        state.mutable.era = to;
        events.emit('era:change', { from, to });
      },
    },
    player: { position, teleport, writeState: noop, stance: 'stand', stats: { lanternLit: true, speed: 0 } },
    settings: { state: { reducedMotion: true } },
    audio: { ctx: null, bus: () => null, bindVoiceEmitter: () => noop, createSource3D: () => null },
    world: { applyLook: noop, mapMix: 0, scanMode: 0, forest: { invalidate: noop } },
    assets: { licences: async () => null },
    systems: { get: () => undefined },
    input: { enabled: true, touchMode: false, wasPressed: () => false, wasCancelled: () => false, isDown: shiftHeld },
    pause: { paused: false, reasons: new Set<string>() },
    loop: { manual: true },
    ui: {
      toast: noop, layer: () => new TestElement(), modals: { count: 0 },
      hud: { stack: noop, acting: () => false, setEraLabel: noop, setMarker: noop, subtitle: noop, prompt: noop, busy: noop },
      cards: { hold: noop, soft: noop },
    },
  } as unknown as GameContext;
  await storySystem.init(ctx);
  storySystem.attachDebug(hooks as KqHooks);
  const story = hooks.story!;
  const start = () => events.emit('game:start', { resumed: true });
  start();
  const step = (seconds = 1 / 60) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      clock += 1000 / 60;
      storySystem.update(1 / 60);
    }
  };
  const changeEra = (to: Era) => {
    const from = state.state.era;
    events.emit('shift:begin', { from, to });
    state.mutable.era = to;
    events.emit('era:change', { from, to });
    events.emit('shift:done', { from, to });
  };
  return { ctx, state, save, events, story, start, step, changeEra, packSpawned, position, teleport, shiftHeld };
}

describe('Chapter 2 story runtime: the parforce hunt', () => {
  it.each([true, false])('darkens the first Parkzaun arrival and preserves a %s lantern on the chase retry', async (lit) => {
    const { ctx, story, events, step, changeEra, position } = await setup('k2', 'k2_0', 'today');
    events.on('lantern:request', (request) => { ctx.player.stats.lanternLit = request.lit; });
    events.on('story:cue', ({ id, data }) => {
      if (id === 'lantern:set' && typeof data?.lit === 'boolean') ctx.player.stats.lanternLit = data.lit;
    });
    changeEra(night);
    step(1);
    expect(story.state().beat).toBe('k2_1');
    expect(ctx.player.stats.lanternLit).toBe(false);

    story.goto('k2', 'k2_10');
    Object.assign(position, { x: 1272, z: -968 });
    step(1);
    ctx.player.stats.lanternLit = lit;
    events.emit('player:caught', { by: 'pack' });
    step(6);
    expect(ctx.era.current).toBe('today');
    changeEra(night);
    step(1);
    expect(story.state().beat).toBe('k2_10');
    expect(ctx.player.stats.lanternLit).toBe(lit);
  });

  it('points to the terrace at once and starts the hunt after the four-second lead-in', async () => {
    const { story, step, packSpawned } = await setup();
    step();
    expect(story.state().objective?.text).toMatch(/^Lauf!/);
    step(3);
    expect(packSpawned).not.toHaveBeenCalled();
    step(2);
    expect(packSpawned).toHaveBeenCalledExactlyOnceWith(night);
  });

  it('restarts the horn after title Continue drops its scheduled spawn', async () => {
    const { state, save, story, start, step, events, packSpawned } = await setup();
    step(3);
    expect(state.state.flags['k2.jagd_laeuft']).toBe(true);
    expect(story.state().objective?.text).toMatch(/^Lauf!/);
    expect(packSpawned).not.toHaveBeenCalled();
    const liveState = state.mutable;
    save.autosave('title', true);
    start();
    expect(state.mutable).toBe(liveState);
    expect(state.state.flags['k2.jagd_laeuft']).toBeUndefined();
    step();
    expect(state.state.flags['k2.jagd_laeuft']).toBe(true);
    events.emit('npc:conversation', { npc: 'jost', open: false });
    step(35);
    expect(packSpawned).toHaveBeenCalledOnce();
    expect(state.state.systems.hunt?.pack?.opts.mode).toBe('parforce');
    events.emit('hunt:goal', { mode: 'parforce', x: 819, z: -875 });
    step();
    expect(story.state().beat).toBe('k2_11');
  });

  it('keeps the running pack when continuing from the title', async () => {
    const { state, save, start, step, packSpawned } = await setup();
    step(35);
    expect(packSpawned).toHaveBeenCalledOnce();
    const pack = state.state.systems.hunt?.pack;
    save.autosave('title', true);
    start();
    step(35);
    expect(state.state.flags['k2.jagd_laeuft']).toBe(true);
    expect(state.state.systems.hunt?.pack).toBe(pack);
    expect(packSpawned).toHaveBeenCalledOnce();
  });

  it('does not set the pack loose in the present when the player shifts during Jost’s lead-in', async () => {
    const { state, step, changeEra, packSpawned } = await setup();
    step(3);
    expect(state.state.flags['k2.jagd_laeuft']).toBe(true);
    changeEra('today');
    step(35);
    expect(packSpawned).not.toHaveBeenCalled();

    // A voluntary return keeps the first run’s four-second lead-in.
    changeEra(night);
    step();
    expect(state.state.flags['k2.jagd_laeuft']).toBe(true);
    step(40);
    expect(packSpawned).toHaveBeenCalledExactlyOnceWith(night);
  });
});

describe('Campaign transitions', () => {
  it.each([
    ['t4', 't5', 'tour.abkuerzung.arrived', 622.4, -479],
    ['t11', 't12', 'tour.weiher.arrived', 829.5, -838.7],
  ])('finishes the interrupted %s transfer once and preserves the pose after it', async (from, to, flag, x, z) => {
    const { state, story, start, step, position, teleport } = await setup('tour', from, 'today');
    step(1);
    expect(state.state.flags[flag]).toBe(true);
    expect(position).toMatchObject({ x, z });
    expect(teleport).toHaveBeenCalledOnce();
    expect(story.state().beat).toBe(from);

    Object.assign(position, { x: x + 1, z: z - 1 });
    start();
    step(3);
    expect(position).toMatchObject({ x: x + 1, z: z - 1 });
    expect(teleport).toHaveBeenCalledOnce();
    expect(story.state().beat).toBe(to);
  });

  it.each([
    ['t4', 'tour.abkuerzung.arrived', 622.4, -479],
    ['t11', 'tour.weiher.arrived', 829.5, -838.7],
  ])('recognizes a legacy %s save already across the cut', (beat, flag, x, z) => {
    const legacy = createInitialState();
    legacy.systems.story = { ...createStorySlice(), active: true, chapter: 'tour', beat };
    const before = deserializeState(serializeState(legacy));
    expect(before.flags[flag]).toBeUndefined();

    Object.assign(legacy.player, { x: x + 2, z: z - 3, yaw: 1 });
    const after = deserializeState(serializeState(legacy));
    expect(after.flags[flag]).toBe(true);
    expect(after.player).toEqual(legacy.player);
    expect(after.version).toBe(legacy.version);
  });

  it('keeps the Parforce turn-in and the closing lines ahead of the July opening', async () => {
    const { ctx, state, story, events, step } = await setup('k2', 'k2_12', 'today');
    state.mutable.flags['quest.q.k2.parforce'] = 'done';
    state.mutable.flags['flag.k2_tor'] = 'leuchten';
    const quest = k2Quests.quests.find((q) => q.id === 'q.k2.parforce')!;
    const history = quest.history![0]!;
    const spokenAtHandoff = vi.fn();
    events.on('story:chapter', ({ id }) => { if (id === 'k3') spokenAtHandoff([...story.shown()]); });
    const closing = ['test.parforce.return', 'marlene.k2.abend', 'laub.k2.tor_licht', 'laub.k2.ende', 'laub.k2.ende.b'];
    Object.assign(ctx.ui.modals, { count: 1 });
    // As the quest system sends them: both lines are lore, only the history line is optional.
    events.emit('dialogue:say', { id: closing[0], speaker: 'laub', text: quest.turnin_lines![0]!.text, keep: true, lore: true });
    events.emit('dialogue:say', { id: 'test.parforce.history', speaker: 'laub', text: history.text, keep: true, lore: true, history: true });
    step(8);
    expect(story.state().beat).toBe('k2_12');
    expect(story.shown()).not.toContain('marlene.k2.abend');
    Object.assign(ctx.ui.modals, { count: 0 });
    step(55);
    expect(story.state().chapter).toBe('k3');
    expect(spokenAtHandoff).toHaveBeenCalledOnce();
    const spoken = (spokenAtHandoff.mock.calls[0]![0] as string[]).filter((id) => closing.includes(id));
    // Beat lines may go ahead of the turn-in (lore); the cliffhanger comes last, in order.
    expect([...spoken].sort()).toEqual([...closing].sort());
    expect(spoken.slice(-2)).toEqual(closing.slice(-2));
    expect(story.shown()).not.toContain('test.parforce.history');
  });

  it('holds the February completion card in its own beat before July', async () => {
    const { state, story, step } = await setup('k2', 'k2_13', 'today');
    const attrs = vi.spyOn(TestElement.prototype, 'setAttribute');
    state.mutable.flags['k2.closing.heard'] = true;
    step();
    expect(story.state().beat).toBe('k2_13b');
    expect(attrs).toHaveBeenCalledWith('data-testid', 'story-card');
    attrs.mockRestore();
    step(5);
    expect(story.state().beat).toBe('k2_13b');
    step(3);
    expect(story.state().chapter).toBe('k3');
  });

  it('waits for the player to reach the Ehrenhof before the departure starts', async () => {
    const { position, story, step } = await setup('k2', 'k2_7');
    Object.assign(position, { x: 1241, z: -1123 });
    step(2);
    expect(story.state().beat).toBe('k2_7');
    // A catch wakes only a few steps away. The epoch crossing alone cannot start the departure.
    Object.assign(position, { x: 1226, z: -1122 });
    step();
    expect(story.state().beat).toBe('k2_7');
    Object.assign(position, { x: 1215, z: -1117 });
    step();
    expect(story.state().beat).toBe('k2_8');
  });

  it('grants the dam approach balm once before the fight and keeps the receipt on Continue', async () => {
    const { state, events, step, position, changeEra, start } = await setup('k2', 'k2_11');
    const grant = vi.fn();
    events.on('item:grant', grant);
    step(2);
    expect(grant).not.toHaveBeenCalled();
    Object.assign(position, { x: 874, z: -883 });
    step();
    expect(grant).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ item: 'item.balsam', count: 1 }));
    expect(state.state.flags['k2.damm_balsam']).toBe(true);
    changeEra('today');
    changeEra(night);
    start();
    step(2);
    expect(grant).toHaveBeenCalledOnce();
  });

  it('reoffers the missed Landremont echo in February, even without the departure clue', async () => {
    const { state, events, story, step, position, changeEra } = await setup('k2', 'k2_11');
    const echoes = vi.fn();
    events.on('echo:play', echoes);
    step();
    expect(story.state().objective).toMatchObject({ id: 'k2.parterre', x: 1275, z: -960 });
    expect(state.state.inventory.clues).not.toContain('clue.k2.fackeln');
    expect(echoes).not.toHaveBeenCalled();

    changeEra('today');
    Object.assign(position, { x: 1275, z: -960 });
    step();
    expect(echoes).not.toHaveBeenCalled();
    changeEra(night);
    step();
    expect(echoes).toHaveBeenCalledExactlyOnceWith({ id: 'clue.k2.landremont' });

    state.mutable.inventory.clues.push('clue.k2.landremont');
    state.mutable.flags['quest.q.k2.parforce.kalk'] = 1;
    step();
    expect(story.state().objective).toMatchObject({ id: 'k2.pikeur', x: 819, z: -875 });
    expect(echoes).toHaveBeenCalledOnce();
    expect(state.state.inventory.clues).toContain('clue.k2.laterne');
  });

  it.each([
    ['before', 0, '1796', true],
    ['during', 5, '1789', true],
    ['after', 30, '1796', undefined],
  ] as const)('Continues a Westblick checkpoint saved %s the view', async (when, elapsed, era, pending) => {
    const storage = new MemoryStorage();
    const before = await setup('k4', 'k4_3', '1796', storage);
    before.story.skip();
    before.step(elapsed);
    expect(before.save.flushAutosave('hidden')).toBe(true);
    const checkpoint = before.save.peek()!;
    expect(checkpoint.era).toBe(era);
    expect(checkpoint.flags['k4.westblick.pending']).toBe(pending);
    storySystem.dispose();

    const after = await setup('k4', 'k4_3', '1796', storage);
    expect(after.story.state().beat).toBe('k4_4');
    expect(after.state.state.era).toBe('1796');
    expect(after.position).toMatchObject({ x: checkpoint.player.x, z: checkpoint.player.z });
    const shifts = vi.fn();
    after.events.on('shift:request', shifts);
    after.step(5);
    expect(after.state.state.era).toBe(when === 'before' ? '1789' : '1796');
    after.step(45);
    expect(after.state.state.era).toBe('1796');
    expect(after.state.state.flags['k4.westblick.pending']).toBeUndefined();
    expect(after.state.state.flags['barks.quiet']).toBe(false);
    expect(shifts.mock.calls.map(([{ to }]) => to)).toEqual(when === 'before' ? ['1789', '1796'] : []);
    if (when === 'before') expect(after.teleport).toHaveBeenCalledWith(202, -904, expect.any(Number));
    else expect(after.teleport).not.toHaveBeenCalled();
  });

  it('returns a Westblick save to 1796 at the saved pose without replaying the rewind', async () => {
    const { state, story, step, position, teleport } = await setup('k4', 'k4_4', '1789');
    expect(state.state.era).toBe('1796');
    expect(state.state.flags['barks.quiet']).toBe(false);
    expect(teleport).not.toHaveBeenCalled();
    expect(story.state().beat).toBe('k4_4');
    expect(position).toMatchObject({ x: 1222, z: -1118 });
    step(2);
    expect(state.state.flags).toMatchObject({ 'shift.target': '1796', 'shift.x': 470, 'shift.z': -902 });
  });

  it('leaves the Taleingang echo for the player and resets an early release of the return hold', async () => {
    const { events, step, shiftHeld, position } = await setup('k4', 'k4_2', '1796');
    Object.assign(position, { x: 497, z: -900 });
    const echo = vi.fn();
    const shifts = vi.fn();
    events.on('echo:play', echo);
    events.on('shift:request', shifts);
    step(10);
    expect(echo).not.toHaveBeenCalled();
    shiftHeld.mockReturnValue(true);
    step(0.8);
    shiftHeld.mockReturnValue(false);
    step();
    shiftHeld.mockReturnValue(true);
    step(0.8);
    expect(shifts).not.toHaveBeenCalled();
    step(0.5);
    expect(shifts).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ to: 'today', reason: 'return' }));
  });

  it('finishes the Westblick despite held shift input and does not replay it after defeat', async () => {
    const { state, events, story, step, shiftHeld, teleport } = await setup('k4', 'k4_3', '1796');
    const shifts = vi.fn();
    events.on('shift:request', shifts);
    story.skip();
    shiftHeld.mockReturnValue(true);
    step(5);
    expect(state.state.era).toBe('1789');
    expect(shifts.mock.calls.map(([{ to }]) => to)).toEqual(['1789']);

    shiftHeld.mockReturnValue(false);
    step(20);
    expect(state.state.era).toBe('1796');
    expect(shifts.mock.calls.map(([{ to }]) => to)).toEqual(['1789', '1796']);
    expect(teleport).toHaveBeenCalledWith(202, -904, expect.any(Number));

    events.emit('player:caught', { by: 'combat' });
    step(5);
    expect(state.state.era).toBe('today');
    expect(story.state().beat).toBe('k4_4');
    expect(story.state().objective).toMatchObject({ id: 'k4.baumagazin-anker' });
    expect(shifts.mock.calls.map(([{ to }]) => to)).toEqual(['1789', '1796', 'today']);
  });

  it.each([
    ['k3', 'k3_3', 'k3.ehrenhof-anker', 1210, -1114],
    ['k3', 'k3_4', 'k3.ehrenhof-anker', 1210, -1114],
    ['k3', 'k3_5', 'k3.ehrenhof-anker', 1210, -1114],
    ['k4', 'k4_2', 'k4.tal-anker', 497, -900],
    ['k4', 'k4_3', 'k4.tal-anker', 497, -900],
    ['k4', 'k4_4', 'k4.baumagazin-anker', 470, -902],
    ['k4', 'k4_5', 'k4.hof-anker', 1216, -1114],
    ['k4', 'k4_6', 'k4.hof-anker', 1216, -1114],
    ['k4', 'k4_7', 'k4.hof-anker', 1216, -1114],
    ['k4', 'k4_8', 'k4.hof-anker', 1216, -1114],
  ])('shows the way back when continuing %s/%s in the present', async (chapter, beat, id, x, z) => {
    const { story, step } = await setup(chapter, beat, 'today');
    step();
    expect(story.state().objective).toMatchObject({ id, x, z });
  });
});

describe('Chapter 2 gate choice', () => {
  it('names the decision in the tracker and reports the answer as a priority notice', async () => {
    // Playtest of PR #210: the answer waited 50 s behind routine tips; the tracker still said „Warte …“.
    const { ctx, events, story, step } = await setup('k2', 'k2_8');
    const toast = vi.fn();
    Object.assign(ctx.ui, { toast });
    step(1);
    expect(story.state().objective?.text).toMatch(/^Die Wagen fahren ab/);
    events.emit('echo:end', { id: 'clue.k2.fackeln' });
    step(0.5);
    expect(story.choice()).toBe('k2.tor');
    expect(story.state().objective?.text).toBe('Heimleuchten oder im Dunkeln bleiben? Wähle auf der Karte.');
    expect(story.choose(0)).toBe(true);
    step(0.5);
    expect(toast).toHaveBeenCalledWith('Du leuchtest ihnen heim.', undefined, undefined, 'receipt', undefined);
  });
});
