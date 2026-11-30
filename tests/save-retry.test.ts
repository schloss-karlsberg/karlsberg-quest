import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/core/events';
import { defaultStorage, MemoryStorage, SAVE_KEY, SaveManager, SettingsStore } from '../src/core/save';
import * as gameState from '../src/core/state';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('save checkpoints', () => {
  it('keeps the last successful timestamp and permits retry after a rejected write', () => {
    let now = 0;
    const state = new gameState.GameStateStore(gameState.createInitialState());
    const storage = new MemoryStorage();
    const events = new EventBus();
    const saves = new SaveManager(state, storage, events, () => now, () => now);
    const written = vi.fn();
    events.on('save:written', written);
    expect(saves.autosave('start')).toBe(true);
    expect(saves.peek()?.meta.savedAt).toBe(new Date(now).toISOString());
    const original = storage.getItem(SAVE_KEY('auto'));

    now = saves.minIntervalMs;
    state.mutable.era = '1789';
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(storage, 'setItem').mockImplementationOnce(() => { throw new Error('quota'); });
    expect(saves.autosave('era')).toBe(false);
    expect(storage.getItem(SAVE_KEY('auto'))).toBe(original);
    expect(written).toHaveBeenCalledTimes(1);
    expect.soft(state.state.meta.savedAt).toBe(new Date(0).toISOString());

    expect(saves.autosave('retry')).toBe(true);
    expect(saves.peek()?.era).toBe('1789');
    expect(saves.peek()?.meta.savedAt).toBe(new Date(now).toISOString());
    expect(state.state.meta.savedAt).toBe(new Date(now).toISOString());
    expect(written).toHaveBeenLastCalledWith({ slot: 'auto', reason: 'retry' });
    expect(saves.autosave('same step')).toBe(false);
  });

  it('backs off after two consecutive failures and resets after storage recovers', () => {
    let now = 0;
    const state = new gameState.GameStateStore(gameState.createInitialState());
    const storage = new MemoryStorage();
    const saves = new SaveManager(state, storage, undefined, () => now, () => now);
    const serialize = vi.spyOn(gameState, 'serializeState');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const write = vi.spyOn(storage, 'setItem');
    const fail = () => { throw new Error('quota'); };
    write.mockImplementation(fail);

    for (let i = 0; i < 6; i++) {
      expect(saves.autosave('chestnut', i % 2 === 1)).toBe(false);
    }
    expect.soft(serialize).toHaveBeenCalledTimes(2);
    expect.soft(write).toHaveBeenCalledTimes(2);
    expect.soft(warn).toHaveBeenCalledTimes(2);

    now = 999;
    expect(saves.autosave('before backoff ends')).toBe(false);
    expect(write).toHaveBeenCalledTimes(2);

    now = 1000;
    expect(saves.autosave('storage still unavailable')).toBe(false);
    expect(write).toHaveBeenCalledTimes(3);
    expect(saves.autosave('renewed backoff', true)).toBe(false);
    expect(write).toHaveBeenCalledTimes(3);

    write.mockRestore();
    now = 2000;
    expect(saves.autosave('storage recovered')).toBe(true);

    now += saves.minIntervalMs;
    vi.spyOn(storage, 'setItem').mockImplementationOnce(fail);
    expect(saves.autosave('new failure')).toBe(false);
    expect(saves.autosave('immediate retry after recovery')).toBe(true);
  });

  it('uses elapsed time for backoff and throttling after the wall clock moves backwards', () => {
    let elapsed = 0;
    const wallClock = vi.spyOn(Date, 'now').mockReturnValue(3_600_000);
    vi.spyOn(performance, 'now').mockImplementation(() => elapsed);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const state = new gameState.GameStateStore(gameState.createInitialState());
    const storage = new MemoryStorage();
    const saves = new SaveManager(state, storage);
    const fail = () => { throw new Error('quota'); };
    const write = vi.spyOn(storage, 'setItem').mockImplementationOnce(fail).mockImplementationOnce(fail);

    expect(saves.autosave('start', true)).toBe(false);
    expect(saves.autosave('retry', true)).toBe(false);
    wallClock.mockReturnValue(0);
    elapsed = 999;
    expect(saves.autosave('before recovery', true)).toBe(false);
    expect(write).toHaveBeenCalledTimes(2);
    elapsed = 1000;
    expect(saves.autosave('era', true)).toBe(true);
    expect(saves.peek()?.meta.savedAt).toBe(new Date(0).toISOString());
    wallClock.mockReturnValue(7_200_000);
    expect(saves.autosave('same step')).toBe(false);
    elapsed += saves.minIntervalMs;
    expect(saves.autosave('interval')).toBe(true);
    expect(saves.peek()?.meta.savedAt).toBe(new Date(7_200_000).toISOString());
  });

  it('retries a forced checkpoint when backoff expires after a cinematic', () => {
    let elapsed = 0;
    const state = new gameState.GameStateStore(gameState.createInitialState());
    const storage = new MemoryStorage();
    const events = new EventBus();
    const saves = new SaveManager(state, storage, events, () => 0, () => elapsed);
    const written = vi.fn();
    events.on('save:written', written);
    expect(saves.autosave('start', true)).toBe(true);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fail = () => { throw new Error('quota'); };
    const write = vi.spyOn(storage, 'setItem').mockImplementationOnce(fail).mockImplementationOnce(fail);
    saves.autosave('first failure', true);
    saves.autosave('second failure', true);

    saves.hold('cinematic', true);
    state.mutable.era = '1789';
    expect(saves.autosave('era', true)).toBe(false);
    saves.hold('cinematic', false);
    expect(saves.peek()?.era).toBe('today');
    elapsed = 999;
    saves.retryAutosave();
    expect(write).toHaveBeenCalledTimes(2);

    elapsed = 1000;
    state.mutable.player.x = 42;
    saves.retryAutosave();
    expect(saves.peek()).toMatchObject({ era: '1789', player: { x: 42 } });
    expect(written).toHaveBeenLastCalledWith({ slot: 'auto', reason: 'era' });
    saves.retryAutosave();
    expect(write).toHaveBeenCalledTimes(3);
  });

  it.each(['hidden', 'pagehide', 'title'])('gives %s one immediate attempt during storage backoff', (reason) => {
    const state = new gameState.GameStateStore(gameState.createInitialState());
    const storage = new MemoryStorage();
    const saves = new SaveManager(state, storage, undefined, () => 0, () => 0);
    expect(saves.autosave('start', true)).toBe(true);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fail = () => { throw new Error('quota'); };
    const write = vi.spyOn(storage, 'setItem').mockImplementationOnce(fail).mockImplementationOnce(fail);
    saves.autosave('first failure', true);
    saves.autosave('second failure', true);

    saves.hold('cinematic', true);
    state.mutable.era = '1789';
    expect(saves.flushAutosave(reason)).toBe(false);
    expect(write).toHaveBeenCalledTimes(2);
    saves.hold('cinematic', false);
    expect(saves.peek()?.era).toBe('today');
    expect(saves.autosave('ending', true)).toBe(false);

    write.mockImplementationOnce(fail);
    expect(saves.flushAutosave(reason)).toBe(false);
    expect(write).toHaveBeenCalledTimes(3);
    saves.retryAutosave();
    expect(write).toHaveBeenCalledTimes(3);
    expect(saves.peek()?.era).toBe('today');

    expect(saves.flushAutosave(reason)).toBe(true);
    expect(write).toHaveBeenCalledTimes(4);
    expect(saves.peek()?.era).toBe('1789');
  });

  it.each(['load', 'delete'])('discards pending autosaves on %s before the next session', (transition) => {
    let elapsed = 0;
    const state = new gameState.GameStateStore(gameState.createInitialState());
    const storage = new MemoryStorage();
    const saves = new SaveManager(state, storage, undefined, () => 0, () => elapsed);
    expect(saves.autosave('start', true)).toBe(true);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fail = () => { throw new Error('quota'); };
    const write = vi.spyOn(storage, 'setItem').mockImplementationOnce(fail).mockImplementationOnce(fail);
    saves.autosave('first failure', true);
    saves.autosave('second failure', true);
    saves.hold('cinematic', true);
    saves.autosave('ending', true);

    if (transition === 'load') expect(saves.load()).toBe(true);
    else saves.delete();
    elapsed = 1000;
    saves.hold('cinematic', false);
    saves.retryAutosave();
    expect(write).toHaveBeenCalledTimes(2);
  });
});

it('keeps both slots byte-for-byte if the first new-game save is rejected', () => {
  const events = new EventBus();
  const storage = new MemoryStorage();
  const state = new gameState.GameStateStore(gameState.createInitialState());
  const save = new SaveManager(state, storage, events);
  state.mutable.era = '1796';
  expect(save.save('ending')).toBe(true);
  expect(save.autosave('before-new-game', true)).toBe(true);
  const before = new Map(storage.map);
  const unavailable = vi.fn();
  events.on('save:unavailable', unavailable);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(storage, 'setItem').mockImplementationOnce(() => { throw new DOMException('full', 'QuotaExceededError'); });
  save.clearPendingAutosaves();
  state.replace(gameState.createInitialState(), 'new');

  expect(save.autosave('start', true)).toBe(false);
  expect(storage.map).toEqual(before);
  expect(save.storageUnavailable).toBe(true);
  expect(unavailable).toHaveBeenCalledOnce();
  save.retryAutosave();
  expect(save.storageUnavailable).toBe(false);
  expect(save.peek()?.era).toBe('today');
  expect(storage.getItem(SAVE_KEY('ending'))).toBe(before.get(SAVE_KEY('ending')));
});

it('reads the previous save even if storage is full and makes no persistent writes in read-only mode', () => {
  const storage = new MemoryStorage();
  const state = new gameState.GameStateStore(gameState.createInitialState());
  const save = new SaveManager(state, storage);
  expect(save.save()).toBe(true);
  const write = vi.spyOn(storage, 'setItem').mockImplementation(() => { throw new Error('full'); });
  const remove = vi.spyOn(storage, 'removeItem');
  vi.stubGlobal('localStorage', storage);
  const readOnly = new SaveManager(state, defaultStorage());
  readOnly.enabled = false;
  const settings = new SettingsStore(defaultStorage(), false);
  settings.update((s) => { s.reducedMotion = true; });
  expect(readOnly.load()).toBe(true);
  expect(readOnly.save('ending')).toBe(false);
  expect(readOnly.flushAutosave('pagehide')).toBe(false);
  readOnly.delete();
  expect(write).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
});

it('preserves an occupied slot when a failed read was mistaken for an empty slot', () => {
  const storage = new MemoryStorage();
  const state = new gameState.GameStateStore(gameState.createInitialState());
  const save = new SaveManager(state, storage);
  expect(save.save()).toBe(true);
  const bytes = save.readRaw();
  vi.spyOn(storage, 'getItem').mockImplementationOnce(() => { throw new Error('read blocked'); });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  expect(save.readRaw()).toBeNull();

  state.replace(gameState.createInitialState(), 'new');
  state.mutable.player.x += 5;
  expect(save.autosave('start', true)).toBe(false);
  expect(storage.getItem(SAVE_KEY('auto'))).toBe(bytes);
  expect(save.load()).toBe(true);
  expect(state.state.player.x).toBe(gameState.DEFAULT_SPAWN.x);
});

it('continues in memory when reading and writing browser storage are blocked', () => {
  const storage = new MemoryStorage();
  vi.spyOn(storage, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  vi.spyOn(storage, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('localStorage', storage);
  const state = new gameState.GameStateStore(gameState.createInitialState());
  const events = new EventBus();
  const warning = vi.fn();
  events.on('save:unavailable', warning);
  const save = new SaveManager(state, defaultStorage(), events);
  expect(save.availability()).toBe('unavailable');
  expect(save.load()).toBe(false);
  expect(save.autosave('start', true)).toBe(false);
  state.mutable.era = '1789';
  expect(save.flushAutosave('hidden')).toBe(false);
  expect(warning).toHaveBeenCalledOnce();
  expect(state.state.era).toBe('1789');
});
