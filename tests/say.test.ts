import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameContext } from '../src/core/context';
import { EventBus } from '../src/core/events';
import { createInitialState, GameStateStore } from '../src/core/state';
import { MemoryStorage, SETTINGS_KEY, SettingsStore } from '../src/core/save';
import { effectiveBindings } from '../src/player/input';
import { SayRuntime } from '../src/systems/say';
import { SAY_LINES } from '../src/systems/say/lines';
import { ShuffleBag, type SayState, sayBlocked } from '../src/systems/say/logic';
import { seededRng } from '../src/systems/barks/rules';
import { parseVoiceManifest, lookupClip } from '../src/systems/story/dialogue/voiceManifest';
import type { ReadyClip } from '../src/systems/story/dialogue/voiceClips';
import { controlKeyRows } from '../src/ui/menus';

afterEach(() => vi.restoreAllMocks());

const read = (path: string) => readFileSync(path, 'utf8');

describe('say lines', () => {
  it('are recorded player lines with the story text', () => {
    const manifest = parseVoiceManifest(JSON.parse(read('public/voice/manifest.json')))!;
    const tour = read('content/story/00-tour.story.json');
    expect(new Set(SAY_LINES.map((l) => l.id)).size).toBe(SAY_LINES.length);
    for (const { id, text } of SAY_LINES) {
      expect(lookupClip(manifest, id, text, 'player').kind, id).toBe('clip');
      expect(manifest.lines[id]!.speaker, id).toBe('player');
      expect(tour, id).toContain(`"id": "${id}", "speaker": "player", "text": "${text}"`);
    }
  });
});

describe('shuffle', () => {
  it('plays every item once per round and never the same one twice in a row', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const bag = new ShuffleBag(['a', 'b', 'c'], seededRng(seed));
      const drawn = Array.from({ length: 60 }, () => bag.next()!);
      for (let i = 0; i < drawn.length; i += 3) expect(drawn.slice(i, i + 3).sort()).toEqual(['a', 'b', 'c']);
      expect(drawn.some((item, i) => item === drawn[i - 1])).toBe(false);
    }
  });

  it('copes with one item or none', () => {
    const one = new ShuffleBag(['a']);
    expect([one.next(), one.next()]).toEqual(['a', 'a']);
    expect(new ShuffleBag([]).next()).toBeUndefined();
  });
});

describe('blocked states', () => {
  const free: SayState = { touch: false, paused: false, menu: false, dialogue: false, voice: false, scene: false, echo: false, conversation: false, photo: false, memorial: false };

  it('lets the key through only when nothing else is going on', () => {
    expect(sayBlocked(free)).toBeNull();
    for (const key of Object.keys(free) as (keyof SayState)[]) expect(sayBlocked({ ...free, [key]: true })).toBe(key);
  });
});

function setup() {
  const events = new EventBus();
  const state = new GameStateStore(createInitialState());
  const clip = { playing: true, done: false, stop: vi.fn() };
  const hide = vi.fn();
  const world = {
    touch: false, paused: false, modals: 0, enabled: true, busy: false, voices: 0,
    camera: null as string | null, canBark: true, pressed: true,
  };
  const subtitle = vi.fn(() => hide);
  const ctx = {
    events, state,
    content: { speakers: new Map() },
    input: { get touchMode() { return world.touch; }, get enabled() { return world.enabled; }, wasPressed: () => world.pressed },
    pause: { get paused() { return world.paused; } },
    ui: { modals: { get count() { return world.modals; } }, hud: { subtitle } },
    storySpeech: { get busy() { return world.busy; } },
    audio: { get voices() { return world.voices; } },
    cinematic: { get cameraOwner() { return world.camera; } },
    canBark: () => world.canBark,
    player: { position: { x: 0, z: 0 } },
    era: { current: 'today' },
  } as unknown as GameContext;
  const ready = (id?: string): ReadyClip | null => ({ id: id!, seconds: 2, buffer: {} as AudioBuffer, entry: {} as ReadyClip['entry'] });
  const clips = { preload: vi.fn(), take: vi.fn(ready) };
  const voice = { playClip: vi.fn(() => { world.voices = 1; return clip as never; }) };
  const say = new SayRuntime(ctx, { clips, voice, random: seededRng(7) });
  return { say, events, world, clips, voice, clip, hide, subtitle, state };
}

describe('say key', () => {
  it('plays one line with a caption and ignores presses while it runs', () => {
    const { say, voice, subtitle, state, clip, world } = setup();
    const before = JSON.stringify(state.state);
    say.update();
    say.update();
    expect(voice.playClip).toHaveBeenCalledTimes(1);
    expect(SAY_LINES.map((l) => l.text)).toContain((subtitle.mock.calls[0] as unknown[])[1]);
    say.frame(1);
    expect(clip.stop).not.toHaveBeenCalled();
    Object.assign(clip, { playing: false, done: true });
    world.voices = 0;
    say.frame(3);
    say.update();
    expect(voice.playClip).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(state.state)).toBe(before);
  });

  it.each([
    ['pause', { paused: true }], ['a menu', { modals: 1 }], ['the title', { enabled: false }],
    ['dialogue', { busy: true }], ['another voice', { voices: 1 }], ['a cinematic', { camera: 'cinematic' }],
    ['a scene', { canBark: false }],
  ])('does nothing during %s', (_name, change) => {
    const { say, world, voice, subtitle } = setup();
    Object.assign(world, change);
    say.update();
    expect(voice.playClip).not.toHaveBeenCalled();
    expect(subtitle).not.toHaveBeenCalled();
  });

  it('is left out in touch mode: no preload, no line, not in the controls list', () => {
    const { say, world, clips, voice } = setup();
    world.touch = true;
    say.update();
    say.press();
    expect(clips.preload).not.toHaveBeenCalled();
    expect(voice.playClip).not.toHaveBeenCalled();
    expect(controlKeyRows({}).find((r) => r.id === 'say')?.keys).toBe('[J]');
    expect(controlKeyRows({}, undefined, true).some((r) => r.id === 'say')).toBe(false);
  });

  it.each(['dialogue:say', 'cinematic:start', 'echo:start', 'photo:open'] as const)('stops at once on %s', (event) => {
    const { say, events, clip, hide } = setup();
    say.update();
    events.emit(event, {} as never);
    expect(clip.stop).toHaveBeenCalled();
    expect(hide).toHaveBeenCalled();
  });

  it('stops when a menu opens or another voice starts', () => {
    for (const change of [{ modals: 1 }, { voices: 2 }, { busy: true }]) {
      const { say, world, clip } = setup();
      say.update();
      Object.assign(world, change);
      say.frame(0.1);
      expect(clip.stop).toHaveBeenCalled();
    }
  });

  it('does nothing without a decoded clip', () => {
    const { say, clips, voice, subtitle } = setup();
    clips.take.mockReturnValue(null);
    say.update();
    expect(voice.playClip).not.toHaveBeenCalled();
    expect(subtitle).not.toHaveBeenCalled();
  });

  it('keeps a saved key that already uses J', () => {
    const storage = new MemoryStorage();
    storage.setItem(SETTINGS_KEY, JSON.stringify({ bindings: { map: ['KeyJ'] }, bindingsVersion: 2 }));
    const bindings = effectiveBindings(new SettingsStore(storage).state.bindings);
    expect(bindings).toMatchObject({ map: ['KeyJ'], say: [] });
  });
});
