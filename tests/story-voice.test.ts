import { afterEach, expect, it, vi } from 'vitest';
import { AudioManager } from '../src/audio/audio';
import { ContentDB } from '../src/content/db';
import type { GameContext } from '../src/core/context';
import type { Era } from '../src/core/era';
import { EventBus } from '../src/core/events';
import { MemoryStorage, SaveManager } from '../src/core/save';
import { createInitialState, GameStateStore } from '../src/core/state';
import { seededRng } from '../src/systems/barks/rules';
import story, { type StoryHooks } from '../src/systems/story';
import { VoiceClips } from '../src/systems/story/dialogue/voiceClips';
import { Context, duckGain } from './audio-fixture';

class Element extends EventTarget {
  children: Element[] = [];
  className = '';
  textContent = '';
  style = {};
  dataset = {};
  content = { firstElementChild: this };
  readonly classList = {
    contains: (name: string) => this.className.split(' ').includes(name),
    add: (...names: string[]) => { this.className = [...new Set([...this.className.split(' '), ...names])].join(' '); },
    remove: (...names: string[]) => { this.className = this.className.split(' ').filter((name) => !names.includes(name)).join(' '); },
    toggle: (name: string, on: boolean) => { if (on) this.classList.add(name); else this.classList.remove(name); },
  };
  append(...nodes: Element[]) { this.children.push(...nodes); }
  prepend(...nodes: Element[]) { this.children.unshift(...nodes); }
  appendChild(node: Element) { this.append(node); }
  replaceChildren(...nodes: (Element | string)[]) {
    this.children = nodes.map((node) => typeof node === 'string' ? Object.assign(new Element(), { textContent: node }) : node);
  }
  setAttribute() {}
  contains(node: unknown): boolean { return node === this || this.children.some((child) => child.contains(node)); }
  querySelector(selector: string): Element | null {
    const name = selector.slice(1);
    for (const child of this.children) {
      if (child.classList.contains(name)) return child;
      const found = child.querySelector(selector);
      if (found) return found;
    }
    return null;
  }
}

const recording = { id: 'test.recorded', entry: { files: { legacy: 'line.mp3' }, textHash: '' }, buffer: { duration: 4 } as AudioBuffer, seconds: 4 };

async function setupStoryVoice() {
  const kq: { story?: StoryHooks } = {};
  vi.useFakeTimers();
  vi.stubGlobal('window', Object.assign(new EventTarget(), { kq, AudioContext: Context, setInterval: vi.fn(), setTimeout, clearTimeout }));
  vi.stubGlobal('Node', Element);
  const createElement = () => new Element();
  vi.stubGlobal('document', { createElement, createTextNode: createElement, body: createElement(), querySelector: () => null });
  vi.setSystemTime(new Date('2026-11-26T00:00:00Z'));
  vi.spyOn(Math, 'random').mockImplementation(seededRng(54));
  vi.spyOn(VoiceClips.prototype, 'init').mockImplementation(() => {});
  const preload = vi.spyOn(VoiceClips.prototype, 'preload').mockImplementation(() => {});
  const take = vi.spyOn(VoiceClips.prototype, 'take').mockImplementation((id) => id === recording.id ? recording : null);
  const events = new EventBus();
  const state = new GameStateStore(createInitialState());
  const save = new SaveManager(state, new MemoryStorage(), events, () => 0);
  const audio = new AudioManager();
  audio.unlock();
  const layer = createElement();
  const era: { current: Era } = { current: 'today' };
  const pause = { paused: false, reasons: new Set<string>() };
  const settings = { state: { reducedMotion: false, subtitles: false } };
  const input = { wasPressed: () => false, isDown: () => false, touchMode: false };
  const content = new ContentDB([]);
  const position = { x: 0, z: 0 };
  const player = { position, frozen: false, yaw: 0, stats: {},
    teleport: vi.fn((x: number, z: number) => Object.assign(position, { x, z })) };
  const busy = vi.fn();
  const ctx = { events, state, save, audio, settings, pause, era, input, params: new URLSearchParams(),
    systems: new Map(), content, assets: { licences: async () => null }, loop: { manual: false },
    world: { applyLook: vi.fn(), forest: { invalidate: vi.fn() } }, player,
    ui: { layer: () => layer, toast: vi.fn(), modals: { count: 0 }, cards: { hold: vi.fn(), soft: vi.fn() },
      hud: { el: createElement(), busy, stack: vi.fn(), setMarker: vi.fn(), acting: () => false } } } as unknown as GameContext;
  // Boot restores the player's pose on save:loaded before the story resumes.
  events.on('save:loaded', () => Object.assign(position, { x: state.state.player.x, z: state.state.player.z }));
  await story.init(ctx);
  story.attachDebug(window.kq!);
  const frame = () => story.frame(0);
  frame();
  events.emit('game:start', { resumed: false });
  return { ctx, events, audio, era, pause, settings, input, save, frame, take, preload, state, content, player, busy,
    ac: audio.ctx as unknown as Context, hooks: kq.story!, dialogue: layer.querySelector('.kqs-dlg')!,
    curtain: layer.querySelector('.kqs-curtain')!,
    step: (dt: number) => story.update(dt) };
}

afterEach(() => {
  story.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('paces the subtitle to a recording and pauses the same clip across a menu and era change', async () => {
  const { events, pause, era, audio, ac, dialogue, step, frame, hooks, preload, take } = await setupStoryVoice();
  const text = 'Willkommen an der Quelle.';
  hooks.say('imhoff', text, recording.id);
  expect(preload).toHaveBeenCalledWith([{ id: recording.id, text: [text, text], speaker: 'imhoff' }]);
  expect(take).toHaveBeenCalledWith(recording.id, [text, text], 'imhoff');
  expect(dialogue.classList.contains('kqs-show')).toBe(true);
  expect(hooks.voice.stats()).toMatchObject({ lastClip: recording.id, playing: true, murmured: 0 });
  step(1);
  expect(dialogue.querySelector('.kqs-typed')?.textContent).toBe(text.slice(0, Math.floor(text.length / 4)));
  const shift = { from: 'today', to: '1789' } as const;
  events.emit('shift:begin', shift);
  era.current = shift.to;
  events.emit('era:change', shift);
  events.emit('shift:done', shift);
  expect(dialogue.querySelector('.kqs-typed')?.textContent).toBe(text.slice(0, Math.floor(text.length / 4)));
  expect(hooks.voice.stats().playing).toBe(true);
  expect(ac.sources).toHaveLength(1);

  ac.currentTime = 2;
  pause.paused = true;
  frame();
  expect(ac.sources[0]?.stop).toHaveBeenLastCalledWith(2);
  expect(hooks.voice.stats().playing).toBe(false);
  expect(duckGain(audio, 'music')).toBe(1);
  ac.currentTime = 8;
  pause.paused = false;
  frame();
  expect(ac.sources[1]?.start).toHaveBeenCalledWith(8, 1);
  expect(duckGain(audio, 'music')).toBe(0.5);
  ac.sources[1]?.end();
  step(0.1);
  expect(dialogue.querySelector('.kqs-typed')?.textContent).toBe(text);
  expect(duckGain(audio, 'music')).toBe(1);
});

it.each([1, 3])('restarts a yield before two thirds; a mostly heard required take returns whole and silent (%s s heard)', async (seconds) => {
  const { ctx, ac, hooks, step, take, dialogue } = await setupStoryVoice();
  let payout = false;
  ctx.questRewardPending = () => payout;
  Object.assign(ctx.ui.cards, { rewardScreenHeld: false });
  const text = 'Willkommen an der Quelle.';
  hooks.say('imhoff', text, recording.id);
  const started = ac.currentTime;
  ac.currentTime = started + seconds;
  step(seconds);
  payout = true;
  step(1 / 60);
  if (seconds === 1) {
    // The payout waits until the first reading window has elapsed.
    expect(hooks.voice.stats().playing).toBe(true);
    ac.currentTime += 0.6;
    step(0.6);
    step(1 / 60);
  }
  expect(hooks.voice.stats().playing).toBe(false);
  payout = false;
  ac.currentTime += 1;
  step(1 / 60);
  expect(hooks.state().dialogue?.text).toBe(text);
  if (seconds === 1) {
    // Less than two thirds heard: the line and its recording restart.
    expect(ac.sources.at(-1)?.start).toHaveBeenLastCalledWith(ac.currentTime, 0);
    expect(take).toHaveBeenCalledTimes(2);
  } else {
    // three quarters heard: no second take and no pickup mid-sentence, the words stand whole
    expect(ac.sources).toHaveLength(1);
    expect(take).toHaveBeenCalledTimes(1);
    expect(hooks.voice.stats().playing).toBe(false);
    expect(dialogue.querySelector('.kqs-typed')?.textContent).toBe(text);
  }
});

it('can replay a recording immediately on an explicit voice audition', async () => {
  const { hooks, take, dialogue } = await setupStoryVoice();
  const text = 'Willkommen an der Quelle.';
  hooks.say('imhoff', text, recording.id);
  hooks.finishTyping();
  dialogue.dispatchEvent(new Event('mousedown'));
  hooks.say('imhoff', text, recording.id);
  expect(take).toHaveBeenCalledTimes(2);
  expect(hooks.voice.stats().playing).toBe(true);
});

it('uses fresh dialogue timing after advancing a debug fixture', async () => {
  const { events, hooks, dialogue, step } = await setupStoryVoice();
  const interruption = { speaker: 'laub', interrupt: true, text: 'Und schau dir die Siegel an.' };
  const show = () => {
    hooks.say('laub', 'Hier hat er gesessen.');
    events.emit('dialogue:say', interruption);
    expect(hooks.state().dialogue?.text).toBe('Hier hat er gesessen.');
    step(1.6);
  };
  show();
  expect(hooks.state().dialogue?.text).toBe(interruption.text);
  for (let i = 0; i < 2; i++) {
    hooks.finishTyping();
    dialogue.dispatchEvent(new Event('mousedown'));
  }
  expect(hooks.state().dialogue).toBeNull();

  hooks.flush();
  show();
  expect(hooks.state().dialogue?.text).toBe(interruption.text);
});

it('shows missing-clip dialogue with a murmur even with sound captions disabled', async () => {
  const { hooks, input, audio, ac, dialogue, step, take } = await setupStoryVoice();
  input.touchMode = true;
  hooks.say('imhoff', 'Hallo!', 'test.missing');
  step(0.12);
  expect(take).toHaveBeenCalledWith('test.missing', ['Hallo!', 'Hallo!'], 'imhoff');
  expect(hooks.voice.stats()).toMatchObject({ clips: 0, murmured: 1, playing: false });
  expect(dialogue.classList.contains('kqs-show')).toBe(true);
  expect(dialogue.querySelector('.kqs-typed')?.textContent).toBe('Hallo');
  expect(dialogue.querySelector('.kqs-rest')?.textContent).toBe('!');
  expect(dialogue.querySelector('.kqs-skip')?.children[0]?.textContent).toBe('Tippen: weiter');
  expect(ac.sources).toHaveLength(1);
  expect(duckGain(audio, 'ambience')).toBe(0.38);
  dialogue.dispatchEvent(new Event('mousedown'));
  expect(dialogue.querySelector('.kqs-typed')?.textContent).toBe('Hallo!');
  ac.sources[0]?.end();
  expect(duckGain(audio, 'ambience')).toBe(1);
});

it('shows the complete subtitle immediately in reduced motion and keeps it up until the recording ends', async () => {
  const { settings, events, audio, hooks, dialogue, ac, step } = await setupStoryVoice();
  settings.state.reducedMotion = true;
  events.emit('dialogue:say', { speaker: 'imhoff', id: recording.id, text: 'Willkommen!', ms: 0 });
  expect(dialogue.querySelector('.kqs-typed')?.textContent).toBe('Willkommen!');
  step(0.5);
  expect(hooks.state().dialogue?.id).toBe(recording.id);
  expect(duckGain(audio, 'ambience')).toBe(0.38);
  ac.sources[0]?.end();
  step(0.1);
  expect(hooks.state().dialogue).toBeNull();
  expect(duckGain(audio, 'ambience')).toBe(1);
});

it.each([false, true])('keeps an ended recording from replaying after a shout (reduced motion: %s)', async (reducedMotion) => {
  const { settings, events, hooks, dialogue, ac, step } = await setupStoryVoice();
  settings.state.reducedMotion = reducedMotion;
  const text = 'Willkommen an der Quelle.';
  events.emit('dialogue:say', { speaker: 'imhoff', id: recording.id, text, ms: 9000 });
  ac.sources[0]?.end();
  step(0.1);
  expect(dialogue.querySelector('.kqs-typed')?.textContent).toBe(text);
  expect(hooks.state().dialogue?.id).toBe(recording.id);
  events.emit('photo:open', {});
  events.emit('dialogue:say', { speaker: 'laub', id: 'test.shout', text: 'Halt!', interrupt: true });
  events.emit('photo:close', {});
  expect(hooks.state().dialogue?.id).toBe(recording.id);
  step(3);
  expect(hooks.state().dialogue?.id).toBe('test.shout');

  for (let i = 0; i < 600; i++) step(1 / 60);
  expect(hooks.state().dialogue?.id).toBe(recording.id);
  for (let i = 0; i < 120; i++) step(1 / 60);
  expect(hooks.state().dialogue).toBeNull();
  expect(hooks.shown()).toEqual([recording.id, 'test.shout']);
  expect(hooks.voice.stats().clips).toBe(1);
});

it('stops a recorded line and removes both active and queued subtitles when loading an inactive story', async () => {
  const { save, hooks, audio, ac, dialogue, step } = await setupStoryVoice();
  expect(save.save('inactive')).toBe(true);
  hooks.say('imhoff', 'Willkommen!', recording.id);
  hooks.say('imhoff', 'Hier entlang.', 'test.queued');
  expect(hooks.state()).toMatchObject({ dialogue: { id: recording.id }, pendingLines: 1 });
  expect(duckGain(audio, 'ambience')).toBe(0.38);
  ac.currentTime = 2;

  expect(save.load('inactive')).toBe(true);
  expect(hooks.state()).toMatchObject({ dialogue: null, pendingLines: 0 });
  expect(dialogue.classList.contains('kqs-show')).toBe(false);
  expect(ac.sources[0]?.stop).toHaveBeenLastCalledWith(2.04);
  expect(duckGain(audio, 'ambience')).toBe(1);
  step(5);
  expect(hooks.shown()).toEqual([recording.id]);
});

it.each(['load', 'new'] as const)('discards capture dialogue and wake when replacing the state with %s', async (reason) => {
  const { events, save, state, content, player, busy, curtain, hooks, step } = await setupStoryVoice();
  const restored = { x: 42, z: -77 };
  Object.assign(state.mutable.player, restored);
  expect(save.save('inactive')).toBe(true);
  const line = { id: 'test.capture', speaker: 'laub', text_de: 'Alles gut.', trigger: { event: 'player:caught' } };
  content.dialogue.set(line.id, line);
  const said = vi.fn();
  events.on('dialogue:say', said);
  const atLoad = vi.fn(() => ({ frozen: player.frozen, down: curtain.classList.contains('kqs-down') }));
  events.on('save:loaded', atLoad);

  hooks.caught();
  expect(player.frozen).toBe(true);
  expect(curtain.classList.contains('kqs-down')).toBe(true);
  expect(said).not.toHaveBeenCalled();
  step(1);

  if (reason === 'load') expect(save.load('inactive')).toBe(true);
  else {
    const fresh = createInitialState();
    Object.assign(fresh.player, restored);
    state.replace(fresh, 'new');
    events.emit('save:loaded', { slot: 'new' });
    events.emit('game:start', { resumed: false });
  }
  expect(atLoad).toHaveReturnedWith({ frozen: false, down: false });
  expect(busy).toHaveBeenLastCalledWith('caught', false, 0);
  step(4);
  expect(player.position).toEqual(restored);
  expect(player.teleport).not.toHaveBeenCalled();
  expect(said).not.toHaveBeenCalled();
  expect(hooks.shown()).toEqual([]);
});

it('clears a waking curtain on load without letting its old timer hide the next capture', async () => {
  const { events, save, content, player, curtain, hooks, step } = await setupStoryVoice();
  expect(save.save('inactive')).toBe(true);
  const line = { id: 'test.capture', speaker: 'laub', text_de: 'Alles gut.', trigger: { event: 'player:caught' } };
  content.dialogue.set(line.id, line);
  const said = vi.fn();
  events.on('dialogue:say', said);
  hooks.caught();
  step(3);
  expect(player.teleport).toHaveBeenCalledOnce();
  expect(said).toHaveBeenCalledExactlyOnceWith({ id: line.id, speaker: line.speaker, text: line.text_de });
  expect(curtain.classList.contains('kqs-up')).toBe(true);

  expect(save.load('inactive')).toBe(true);
  expect(curtain.classList.contains('kqs-down')).toBe(false);
  hooks.caught();
  vi.advanceTimersByTime(2600);
  expect(curtain.classList.contains('kqs-down')).toBe(true);
  expect(curtain.classList.contains('kqs-up')).toBe(false);
  expect(player.frozen).toBe(true);
});

it('drops a queued recorded warning after leaving its era', async () => {
  const { hooks, events, era, take, content, step } = await setupStoryVoice();
  const text = 'Das Öl wird knapp.';
  content.dialogue.set(recording.id, {
    id: recording.id, speaker: 'laub', text_de: text, trigger: { event: 'lantern:oil' },
  });
  era.current = '1789';
  hooks.say('imhoff', 'Wartet bitte hier.', 'test.blocking');
  hooks.say('laub', text, recording.id);
  expect(hooks.state()).toMatchObject({ dialogue: { id: 'test.blocking' }, pendingLines: 1 });

  const shift = { from: '1789', to: 'today' } as const;
  events.emit('shift:begin', shift);
  era.current = shift.to;
  events.emit('era:change', shift);
  events.emit('shift:done', shift);
  step(0.25);
  expect(hooks.state().pendingLines).toBe(0);
  expect(hooks.shown()).not.toContain(recording.id);
  expect(take.mock.calls.map(([id]) => id)).not.toContain(recording.id);
});

it('cuts a playing era-bound recording when its warning stops applying', async () => {
  const { hooks, events, era, content, ac, audio, dialogue } = await setupStoryVoice();
  const text = 'Das Öl wird knapp.';
  content.dialogue.set(recording.id, {
    id: recording.id, speaker: 'laub', text_de: text, trigger: { event: 'lantern:oil' },
  });
  era.current = '1789';
  hooks.say('laub', text, recording.id);
  expect(hooks.voice.stats().playing).toBe(true);
  expect(duckGain(audio, 'music')).toBe(0.5);
  ac.currentTime = 2;
  const shift = { from: '1789', to: 'today' } as const;
  events.emit('shift:begin', shift);
  era.current = shift.to;
  events.emit('era:change', shift);
  expect(ac.sources[0]?.stop).toHaveBeenLastCalledWith(2.04);
  expect(duckGain(audio, 'music')).toBe(1);
  expect(dialogue.classList.contains('kqs-show')).toBe(false);
  expect(hooks.voice.stats().playing).toBe(false);
});
it('keeps the fallback murmur cadence with a static reduced-motion subtitle', async () => {
  const { hooks, settings, ac, dialogue, step } = await setupStoryVoice();
  const text = 'Viele Eichen und alte Mauern.';
  settings.state.reducedMotion = true;
  hooks.say('imhoff', text, 'test.fallback');
  const typed = dialogue.querySelector('.kqs-typed')!;
  expect(typed.textContent).toBe(text);
  expect(ac.sources).toHaveLength(0);
  ac.currentTime = 1.1;
  step(0.1);
  expect(ac.sources).toHaveLength(1);
  ac.currentTime = 1.13;
  step(0.02);
  expect(ac.sources).toHaveLength(1);
  ac.currentTime = 1.3;
  step(0.18);
  expect(ac.sources).toHaveLength(2);
  expect(typed.textContent).toBe(text);
  expect(dialogue.querySelector('.kqs-m')).toBeNull();
  window.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { code: 'Enter' }));
  expect(hooks.state().dialogue).toBeNull();
});

it('starts the recording on the first unpaused frame when a line became current during a pause', async () => {
  const { hooks, pause, take, frame, step, dialogue } = await setupStoryVoice();
  pause.paused = true;
  frame();
  hooks.say('imhoff', 'Willkommen!', recording.id);
  step(0.1);
  expect(hooks.shown()).toContain(recording.id);
  expect(dialogue.querySelector('.kqs-typed')?.textContent).toBe('Will');
  expect(take).not.toHaveBeenCalled();
  pause.paused = false;
  frame();
  expect(take).toHaveBeenCalledOnce();
  expect(hooks.voice.stats()).toMatchObject({ lastClip: recording.id, playing: true, murmured: 0 });
});

it.each(['expired', 'skipped', 'aged'] as const)('does not start a deferred recording after the line is %s', async (reason) => {
  const { events, state, pause, take, frame, step, dialogue, hooks } = await setupStoryVoice();
  pause.paused = true;
  frame();
  events.emit('dialogue:say', {
    speaker: 'imhoff', text: 'Willkommen bei unserer Führung am Karlsberg!', id: recording.id,
    until: { flag: 'test.moved-on' },
  });
  if (reason === 'expired') state.mutable.flags['test.moved-on'] = true;
  if (reason === 'skipped') dialogue.dispatchEvent(new Event('mousedown'));
  if (reason === 'aged') step(0.75);
  expect(hooks.state().dialogue?.id).toBe(recording.id);
  pause.paused = false;
  frame();
  expect(take).not.toHaveBeenCalled();
  if (reason === 'expired') expect(hooks.state().dialogue).toBeNull();
});
