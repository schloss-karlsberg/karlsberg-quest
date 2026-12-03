// Interplay of two round-17 fixes (train 24): barks hold while a staged control such as an era shift
// freezes the player and drop during endings (#208); the freeze guard ends a shift that stalled
// without its effect and releases a freeze a disabled system left behind (#207).
import { afterEach, expect, it, vi } from 'vitest';
import { ContentDB } from '../src/content/db';
import type { DialogueLine } from '../src/content/types';
import type { GameContext } from '../src/core/context';
import type { Era } from '../src/core/era';
import { EventBus } from '../src/core/events';
import { FreezeGuard, SHIFT_STALL_SECONDS } from '../src/core/freeze-guard';
import { createInitialState, GameStateStore } from '../src/core/state';
import { SystemRegistry } from '../src/core/systems';
import barks, { type BarksHooks } from '../src/systems/barks';
import { seededRng } from '../src/systems/barks/rules';
import { createStorySlice } from '../src/systems/story/engine';

function setup() {
  const kq: { barks?: BarksHooks } = {};
  vi.stubGlobal('window', Object.assign(new EventTarget(), { kq }));
  vi.spyOn(Math, 'random').mockImplementation(seededRng(54));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const events = new EventBus();
  const said = vi.fn();
  events.on('dialogue:say', said);
  const state = new GameStateStore(createInitialState());
  const content = new ContentDB([]);
  const line = (id: string, event: string) => {
    const entry: DialogueLine = { id, speaker: 'laub', text_de: 'Hier entlang.', trigger: { event } };
    content.dialogue.set(id, entry);
  };
  const era = {
    current: 'today' as Era,
    set(to: Era) {
      const from = era.current;
      era.current = to;
      events.emit('era:change', { from, to });
    },
  };
  const player = { position: { x: 0, z: 0 }, yaw: 0, pitch: 0, stats: { lanternLit: false }, frozen: false, lookLocked: false };
  const save = { hold: vi.fn() };
  const ctx = { events, state, content, era, player, save, params: new URLSearchParams(), systems: new Map(),
    ui: { modals: { count: 0 }, hud: { subtitle: vi.fn() } } } as unknown as GameContext;
  barks.init(ctx);
  barks.frame();

  // fx owns the crossing and breaks mid-shift; story holds the freeze while an ending is staged
  let fxBroken = false;
  let shifting = false;
  let endingStaged = false;
  const registry = new SystemRegistry();
  registry.registerSystem({
    id: 'fx',
    update() {
      if (fxBroken) throw new Error('fire update broke');
    },
    holdsFreeze: () => shifting,
  });
  registry.registerSystem({ id: 'story', holdsFreeze: () => endingStaged });
  const guard = new FreezeGuard(ctx, registry);
  const step = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      registry.update(1 / 60, ctx);
      guard.tick(1 / 60);
      barks.update(1 / 60);
    }
  };
  // what the effect does up to its midpoint: freeze, then announce the crossing
  const beginShift = (to: Era) => {
    shifting = true;
    player.frozen = true;
    events.emit('shift:begin', { from: era.current, to, reason: 'key' });
  };
  return {
    ctx, state, events, era, player, said, line, guard, registry, step, beginShift, hooks: kq.barks!,
    breakFx: () => (fxBroken = true),
    stageEnding: (on: boolean) => (endingStaged = on),
  };
}

afterEach(() => {
  barks.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('lets barks speak again after the freeze guard settled a stalled era shift', () => {
  const { ctx, era, said, line, guard, registry, step, beginShift, breakFx, hooks } = setup();
  line('laub.bark.enter_1789.01', 'era:change');
  line('laub.bark.scan.1', 'scan:mode');
  ctx.state.mutable.systems.story = { ...createStorySlice(), chapter: 'k1', active: true, beat: 'k1_2' };
  step(12);

  beginShift('1789');
  step(0.5);
  breakFx();
  step(0.1);
  expect(registry.isLive('fx')).toBe(false);
  // a bark asked for during the crossing is held (stage), not dropped
  ctx.events.emit('scan:mode', { mode: 1 });
  expect(hooks.state()).toMatchObject({ pending: ['scan:mode'], quiet: 'stage' });
  step(SHIFT_STALL_SECONDS - 0.7);
  expect(guard.shifting).toBe(true);
  expect(ctx.player.frozen).toBe(true);
  expect(said).not.toHaveBeenCalled();

  step(0.3);
  expect(guard.shifting).toBe(false);
  expect(era.current).toBe('1789');
  expect(ctx.player.frozen).toBe(false);
  // no hold is left: the arrival bark of the settled shift plays, and a new request is heard
  step(1);
  expect(hooks.state().quiet).not.toBe('stage');
  expect(said).toHaveBeenCalledWith(expect.objectContaining({ id: 'laub.bark.enter_1789.01' }));
  expect(ctx.canBark?.('laub')).toBe(true);
  said.mockClear();
  hooks.advance(60);
  ctx.events.emit('scan:mode', { mode: 2 });
  step(1);
  expect(said).toHaveBeenCalledWith(expect.objectContaining({ id: 'laub.bark.scan.1' }));
});

it('keeps the player frozen and barks dropped while an ending holds the freeze', () => {
  const { ctx, state, said, line, guard, step, beginShift, breakFx, stageEnding, hooks } = setup();
  line('laub.bark.scan.1', 'scan:mode');
  const story = { ...createStorySlice(), chapter: 'enden', active: true, beat: 'e1' };
  state.mutable.systems.story = story;
  step(12);
  stageEnding(true);
  ctx.player.frozen = true;

  // a crossing that stalls under the ending: settled, but the ending's freeze stays
  beginShift('today');
  breakFx();
  step(SHIFT_STALL_SECONDS + 0.2);
  expect(guard.shifting).toBe(false);
  expect(ctx.player.frozen).toBe(true);

  ctx.events.emit('scan:mode', { mode: 1 });
  expect(hooks.state().pending).toEqual([]);
  expect(ctx.canBark?.('laub')).toBe(false);
  step(5);
  expect(said).not.toHaveBeenCalled();
  expect(ctx.player.frozen).toBe(true);
});
