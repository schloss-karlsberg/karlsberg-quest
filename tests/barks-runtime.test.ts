import { afterEach, expect, it, vi } from 'vitest';
import voices from '../content/packs/voices.pack.json';
import { ContentDB } from '../src/content/db';
import { matchTrigger } from '../src/content/triggers';
import type { DialogueLine } from '../src/content/types';
import type { GameContext } from '../src/core/context';
import type { Era } from '../src/core/era';
import { EventBus } from '../src/core/events';
import { MemoryStorage, SaveManager } from '../src/core/save';
import { createInitialState, GameStateStore } from '../src/core/state';
import barks, { type BarksHooks } from '../src/systems/barks';
import { seededRng } from '../src/systems/barks/rules';
import { createStorySlice } from '../src/systems/story/engine';

function setupBarks() {
  const kq: { barks?: BarksHooks } = {};
  const window = Object.assign(new EventTarget(), { kq });
  vi.stubGlobal('window', window);
  vi.spyOn(Math, 'random').mockImplementation(seededRng(54));
  const events = new EventBus();
  const said = vi.fn();
  events.on('dialogue:say', said);
  const idle = vi.fn();
  events.on('bark:idle', idle);
  const state = new GameStateStore(createInitialState());
  const save = new SaveManager(state, new MemoryStorage(), events, () => 0);
  const content = new ContentDB([]);
  const line = (id: string, event: string, speaker = 'laub') => {
    const entry: DialogueLine = { id, speaker, text_de: 'Hier entlang.', trigger: { event } };
    content.dialogue.set(id, entry);
  };
  const era: { current: Era } = { current: 'today' };
  const modals = { count: 0 };
  const subtitle = vi.fn();
  const acting = vi.fn(() => false);
  const cards = { climax: false };
  const ctx = { events, state, content, era, params: new URLSearchParams(), systems: new Map(),
    player: { position: { x: 0, z: 0 }, yaw: 0, pitch: 0, stats: { lanternLit: false } }, ui: { modals, cards, hud: { subtitle, acting } } } as unknown as GameContext;
  barks.init(ctx);
  barks.frame();
  return { content, ctx, window, era, events, state, save, line, modals, subtitle, acting, cards, idle, said, hooks: kq.barks!, step: (dt: number) => barks.update(dt) };
}

afterEach(() => {
  barks.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('waits for quiet, drops requests after eight seconds, and respects Laub silence', () => {
  const { events, line, step, modals, subtitle, said, state, hooks } = setupBarks();
  line('laub.bark.scan.1', 'scan:mode');
  line('marlene.bark.fly.1', 'player:fly', 'marlene');
  events.emit('game:start', { resumed: false });
  events.emit('scan:mode', { mode: 1 });
  expect(hooks.state().pending).toEqual([]);
  step(12);

  modals.count = 1;
  events.emit('scan:mode', { mode: 1 });
  step(8);
  expect(hooks.state()).toMatchObject({ pending: ['scan:mode'], quiet: 'modal' });
  expect(said).not.toHaveBeenCalled();
  step(0.01);
  expect(hooks.state().pending).toEqual([]);
  modals.count = 0;

  state.mutable.flags['laub.silent'] = true;
  events.emit('scan:mode', { mode: 2 });
  expect(hooks.state().pending).toEqual([]);
  events.emit('player:fly', { flying: true });
  events.emit('player:fly', { flying: false });
  expect(hooks.state().pending).toEqual(['player:fly']);
  step(0.1);
  expect(said).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'marlene.bark.fly.1' }));
  expect(subtitle).toHaveBeenCalledExactlyOnceWith('marlene', 'Hier entlang.', expect.any(Number), true);
});

it.each(['dark', 'extinguished', 'lit'] as const)('checks the lantern when giving the hound warning (%s)', (sample) => {
  const { ctx, events, line, step, modals, said } = setupBarks();
  const id = 'laub.bark.hounds_near.02';
  line(id, 'hunt:alert');
  ctx.player.stats.lanternLit = sample !== 'dark';
  modals.count = 1;
  events.emit('hunt:alert', { state: 'suspicious', level: 0.3 });
  if (sample === 'extinguished') ctx.player.stats.lanternLit = false;
  modals.count = 0;
  step(0.1);
  if (sample !== 'lit') expect(said).not.toHaveBeenCalled();
  else expect(said).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id, until: { lantern: false } }));
});

it('retires queued barks when leaving their era and accepts fresh requests there', () => {
  const { era, events, line, step, modals, said } = setupBarks();
  line('laub.bark.fire.1', 'bark:enter-fire');
  line('laub.bark.scan.1', 'scan:mode');
  era.current = '1793-07';
  modals.count = 1;
  events.emit('bark:enter-fire', {});
  era.current = 'today';
  events.emit('era:change', { from: '1793-07', to: 'today' });
  modals.count = 0;
  step(1);
  expect(said).not.toHaveBeenCalled();
  events.emit('scan:mode', { mode: 1 });
  step(1);
  expect(said).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'laub.bark.scan.1' }));
});

it('counts idle game time once until input and excludes time in a modal', () => {
  const { window, step, modals, idle } = setupBarks();
  step(59);
  expect(idle).not.toHaveBeenCalled();
  modals.count = 1;
  step(10);
  expect(idle).not.toHaveBeenCalled();
  modals.count = 0;
  step(1);
  step(60);
  expect(idle).toHaveBeenCalledTimes(1);
  window.dispatchEvent(new Event('keydown'));
  step(59);
  expect(idle).toHaveBeenCalledTimes(1);
  step(1);
  expect(idle).toHaveBeenCalledTimes(2);
});

it.each([
  { reason: 'load', elapsed: 59 },
  { reason: 'load', elapsed: 60 },
  { reason: 'new', elapsed: 59 },
  { reason: 'new', elapsed: 60 },
])('restarts idle detection on $reason after $elapsed seconds idle', ({ reason, elapsed }) => {
  const { events, state, save, line, step, idle, said } = setupBarks();
  const id = 'laub.bark.idle.1';
  line(id, 'bark:idle');
  expect(save.save('same-pose')).toBe(true);
  step(elapsed);
  expect(idle).toHaveBeenCalledTimes(elapsed === 60 ? 1 : 0);
  idle.mockClear();
  said.mockClear();

  if (reason === 'load') expect(save.load('same-pose')).toBe(true);
  else {
    state.replace(createInitialState(), 'new');
    events.emit('game:start', { resumed: false });
  }
  step(1);
  expect(idle).not.toHaveBeenCalled();
  step(58);
  expect(said).not.toHaveBeenCalled();
  expect(idle).not.toHaveBeenCalled();
  step(1);
  expect(idle).toHaveBeenCalledOnce();
  expect(said).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id }));
});

it('discards the previous slot’s waiting barks and dialogue deadline while preserving loaded cooldowns', () => {
  const { events, line, step, modals, said, save, hooks } = setupBarks();
  line('laub.bark.scan.1', 'scan:mode');
  line('marlene.bark.fly.1', 'player:fly', 'marlene');
  line('marlene.bark.move.1', 'player:teleport', 'marlene');
  events.emit('scan:mode', { mode: 1 });
  step(1);
  expect(save.save('earlier')).toBe(true);
  step(100);
  modals.count = 1;
  events.emit('player:fly', { flying: true });
  events.emit('dialogue:say', { speaker: 'laub', text: 'Wir warten.', ms: 9000 });
  said.mockClear();

  expect(save.load('earlier')).toBe(true);
  modals.count = 0;
  expect(hooks.state()).toMatchObject({ t: 1, last: 1, pending: [], quiet: null });
  events.emit('player:teleport', { x: 0, z: 0 });
  step(1);
  expect(said).not.toHaveBeenCalled();
  step(43);
  events.emit('player:teleport', { x: 0, z: 0 });
  step(1);
  expect(said).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'marlene.bark.move.1' }));
});

it('uses the loaded clock for a new line emitted by a save-loaded listener', () => {
  const { events, line, step, said, save, hooks } = setupBarks();
  line('laub.bark.scan.1', 'scan:mode');
  expect(save.save('earlier')).toBe(true);
  step(100);
  events.emit('game:start', { resumed: false });
  events.emit('player:caught', { by: 'pack' });
  events.on('save:loaded', () => events.emit('dialogue:say', { speaker: 'laub', text: 'Hallo.', ms: 1000 }));

  expect(save.load('earlier')).toBe(true);
  said.mockClear();
  expect(hooks.state().quiet).toBe('dialogue');
  events.emit('scan:mode', { mode: 1 });
  expect(hooks.state().pending).toEqual(['scan:mode']);
  step(2);
  expect(said).toHaveBeenCalledOnce();
});

it('restarts the bark deadlines when a new game replaces the state', () => {
  const { events, step, state, hooks } = setupBarks();
  step(100);
  events.emit('dialogue:say', { speaker: 'laub', text: 'Hallo.' });
  expect(hooks.state().quiet).toBe('dialogue');
  state.replace(createInitialState(), 'new');
  events.emit('game:start', { resumed: false });
  expect(hooks.state()).toMatchObject({ t: 0, quiet: null });
});

it('holds a bark during an authored pause between lines', () => {
  const { ctx, events, line, step, said, hooks } = setupBarks();
  line('laub.bark.scan.1', 'scan:mode');
  let pendingLine = true;
  ctx.storySpeech = { active: false, get holdsBarks() { return pendingLine; } };
  events.emit('scan:mode', { mode: 1 });
  step(3);
  expect(hooks.state()).toMatchObject({ pending: ['scan:mode'], quiet: 'dialogue' });
  expect(said).not.toHaveBeenCalled();
  pendingLine = false;
  step(1);
  expect(said).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'laub.bark.scan.1' }));
});

it.each(['ending choice', 'burn stage', 'cinematic', 'world quiet'] as const)(
  'drops bark requests and idle time during %s', (scene) => {
    const { ctx, state, events, line, step, idle, said, hooks } = setupBarks();
    line('laub.bark.return.03', 'hub:enter');
    line('imhoff.bark.hier.01', 'walk:bark', 'imhoff');
    const story = createStorySlice();
    state.mutable.systems.story = story;
    events.emit('hub:enter', {});
    if (scene === 'ending choice') Object.assign(story, { chapter: 'enden', active: true, beat: 'e1' });
    if (scene === 'burn stage') Object.assign(story, { chapter: 'enden', active: true, beat: 'e2', ending: 'burn' });
    if (scene === 'cinematic') state.mutable.systems.cinematic = { playing: 'intro' };
    if (scene === 'world quiet') events.emit('world:quiet', { on: true, reason: 'party' });

    step(0.1);
    expect(said).not.toHaveBeenCalled();
    events.emit('hub:enter', {});
    events.emit('walk:bark', { npc: 'imhoff', id: 'imhoff.bark.hier' });
    expect(hooks.state().pending).toEqual([]);
    step(60);
    expect(idle).not.toHaveBeenCalled();
    expect(said).not.toHaveBeenCalled();

    story.finished = true;
    state.mutable.systems.cinematic = { playing: null };
    ctx.player.frozen = false;
    events.emit('world:quiet', { on: false, reason: 'party' });
    step(1);
    expect(said).not.toHaveBeenCalled();
    expect(idle).not.toHaveBeenCalled();
  },
);

it.each(['museum', 'burn', 'keep'] as const)('applies Laub’s farewell in free roam after %s', (ending) => {
  const { state, events, line, step, said, hooks } = setupBarks();
  const id = 'laub.bark.return.03';
  line(id, 'hub:enter');
  line('marlene.bark.radio.01', 'hub:enter', 'marlene');
  state.mutable.systems.story = { ...createStorySlice(), chapter: 'enden', ending, finished: true };
  state.mutable.flags['story.credits'] = true;
  events.emit('hub:enter', {});
  step(1);
  expect(said).toHaveBeenCalledOnce();
  events.emit('hub:enter', {});
  step(1);
  hooks.advance(45);
  events.emit('hub:enter', {});
  step(1);
  const spoken = hooks.state().spoken.map((entry) => entry.id);
  expect(spoken).toContain('marlene.bark.radio.01');
  expect(spoken.includes(id)).toBe(ending === 'keep');
});

it('holds an era shift\'s arrival and return barks while the shift freezes the player', () => {
  const { ctx, era, events, line, step, idle, said, hooks } = setupBarks();
  line('laub.bark.enter_1789.01', 'era:change');
  line('laub.bark.return.01', 'hub:enter');
  ctx.state.mutable.systems.story = { ...createStorySlice(), chapter: 'k1', active: true, beat: 'k1_2' };
  step(12);
  // the shift freezes the player before its midpoint fires era:change (fx/shift/shift.ts)
  ctx.player.frozen = true;
  era.current = '1789';
  events.emit('era:change', { from: 'today', to: '1789' });
  expect(hooks.state().pending).toEqual(['era:change']);
  step(2);
  expect(said).not.toHaveBeenCalled();
  ctx.player.frozen = false;
  step(0.1);
  expect(said).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'laub.bark.enter_1789.01' }));

  // holding Q home: hub:enter fires at the midpoint, still frozen
  hooks.advance(60);
  ctx.player.frozen = true;
  era.current = 'today';
  events.emit('era:change', { from: '1789', to: 'today' });
  events.emit('hub:enter', {});
  step(1.5);
  expect(said).toHaveBeenCalledTimes(1);
  ctx.player.frozen = false;
  step(0.1);
  expect(said).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'laub.bark.return.01' }));
  // frozen time is not idle time
  ctx.player.frozen = true;
  step(70);
  expect(idle).not.toHaveBeenCalled();
});

it('resets the idle clock while the February carriage choice is open', () => {
  const { events, state, step, idle } = setupBarks();
  state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_8' };
  step(58);
  events.emit('story:inline-choice', { open: true });
  step(34);
  expect(idle).not.toHaveBeenCalled();
  events.emit('story:inline-choice', { open: false });
  step(2);
  expect(idle).not.toHaveBeenCalled();
});

it('discards Hanne’s real near-bark when she leaves before it can speak', () => {
  const { ctx, content, events, step, modals, said, hooks } = setupBarks();
  for (const bark of voices.dialogue) {
    if (bark.id === 'hanne.bark.03') content.dialogue.set(bark.id, bark as DialogueLine);
  }
  let present = true;
  ctx.npcIdleSpeaker = (speaker) => speaker === 'hanne' && present;
  modals.count = 1;
  events.emit('bark:npc-near', { npc: 'hanne', era: '1793-07' });
  expect(hooks.state().pending).toContain('bark:npc-near');
  present = false;
  modals.count = 0;
  step(1);
  expect(said).not.toHaveBeenCalled();
});

it.each(['climax', 'choice', 'combat', 'hunt', 'fire', 'smoke'] as const)('holds idle chatter during %s', (busy) => {
  const { acting, cards, events, line, step, said } = setupBarks();
  line('laub.bark.idle.1', 'bark:idle');
  if (busy === 'climax') cards.climax = true;
  if (busy === 'choice') events.emit('story:inline-choice', { open: true });
  if (busy === 'combat' || busy === 'hunt') acting.mockReturnValue(true);
  if (busy === 'fire') events.emit('threat:configure', { kind: 'fire', active: true });
  if (busy === 'smoke') {
    events.emit('room:enter', { roomId: 'stair', id: 'stair', building: 'palace', name: 'Stair' });
    events.emit('fire:room', { roomId: 'stair', state: 'smoke' });
  }
  step(61);
  expect(said).not.toHaveBeenCalled();
});

it('keeps the shipped wrong-way fire bark off the marked south escape', () => {
  const warning = voices.dialogue.find((entry) => entry.id === 'laub.bark.enter_fire.02')!;
  const context = { era: '1793-07', chapter: 'k3', beat: 'k3_5', flags: {}, clues: [] } as const;
  const heard = (roomId: string, beat = 'k3_5') =>
    matchTrigger(warning as DialogueLine, 'bark:enter-fire', { roomId }, { ...context, beat });
  expect(heard('B01.2.og-kabinett')).toBe(true);
  expect(heard('B01.1.eg-dienertreppe-sued')).toBe(false);
  expect(heard('B02.1.eg-durchfahrt')).toBe(false);
  expect(heard('B01.1.eg-prunktreppe', 'k3_3')).toBe(false);
});
