import { PerspectiveCamera, Scene } from 'three';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import k2 from '../content/story/02-kapitel-2.story.json';
import type { GameContext } from '../src/core/context';
import { MemoryStorage, SaveManager } from '../src/core/save';
import { createInitialState, GameStateStore } from '../src/core/state';
import { createProgressionSlice } from '../src/systems/progression/logic';
import { EventBus } from '../src/core/events';
import { sortByDeps, type GameSystem } from '../src/core/systems';
import { t } from '../src/i18n';
import { CameraRig, cameraHints } from '../src/player/camera';
import { Input, type Action } from '../src/player/input';
import type { Player } from '../src/player/player';
import { phonePose } from '../src/player/pose';
import { touchPromptName } from '../src/player/touchMap';
import forageSystem, { type ForageHooks } from '../src/systems/forage';
import { NUT, THROW } from '../src/systems/forage/logic';
import { SYSTEM_LOADERS } from '../src/systems';
import { CLOSE_S, OPEN_S } from '../src/systems/photo/raise';
import { ShotVisibility } from '../src/systems/photo/visibility';
import photoSystem, { showViewfinder, type PhotoHooks } from '../src/systems/photo';
import quelleSystem, { FLAG_CALL } from '../src/systems/quelle';
import { toWorld, touchLocal, yawToWater } from '../src/systems/quelle/layout';
import { DialoguePresenter } from '../src/systems/story/dialogue/presenter';
import { speakerMeta } from '../src/systems/story/dialogue/speakers';
import { StoryOverlays } from '../src/systems/story/overlays';
import type { StoryFile } from '../src/systems/story/types';
import { MeasureTool } from '../src/systems/tools/measure';
import type { Picker } from '../src/systems/tools/picker';
import type { ModalManager } from '../src/ui/modal';

class TestElement extends EventTarget {
  className = '';
  inert = false;
  classList = { add: vi.fn(), remove: vi.fn(), toggle: vi.fn() };
  dataset = {};
  style = {};
  content = { firstElementChild: null };
  append = vi.fn();
  appendChild = vi.fn();
  remove = vi.fn();
  replaceChildren = vi.fn();
  removeAttribute = vi.fn();
  setAttribute = vi.fn();
  toggleAttribute = vi.fn();
  querySelector = () => null;
  getContext = () => null;
}

let fixedSystems: GameSystem[];
beforeAll(async () => {
  const modules = await Promise.all(SYSTEM_LOADERS.map((load) => load()));
  fixedSystems = sortByDeps(modules.map(({ default: sys }) => ({ sys })))
    .map(({ sys }) => sys)
    .filter((s) => s.id === 'photo' || s.id === 'forage' || s.id === 'quelle');
});

/** `player`: extra player fields (reducedMotion, flying, …). */
function phoneHarness({ cameraMode = 'third', ...player }: Partial<Pick<Player, 'cameraMode' | 'reducedMotion' | 'flying'>> = {}, era: 'today' | '1789' = 'today', atSpring = false, saveEnabled = true, params = new URLSearchParams()) {
  const root = new TestElement();
  const win = Object.assign(new EventTarget(), { kq: {} as { photo: PhotoHooks; forage: ForageHooks }, setTimeout: vi.fn(), clearTimeout: vi.fn() });
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', Object.assign(new EventTarget(), {
    body: new TestElement(),
    documentElement: root,
    createElement: () => new TestElement(),
    createTextNode: () => new TestElement(),
  }));
  vi.stubGlobal('Node', TestElement);
  vi.stubGlobal('requestAnimationFrame', vi.fn());
  const events = new EventBus();
  const rig = new CameraRig();
  rig.mode = cameraMode;
  const input = new Input(new TestElement() as unknown as HTMLElement);
  const modals = { count: 0 } as ModalManager;
  const camera = new PerspectiveCamera();
  const world = { heightAt: () => 0, heightfield: { heightAt: () => 0 }, blocked: () => false, ceiling: (): number | null => null, surfaceAt: () => 'meadow', collider: { enabled: false }, forest: { trunksNear: vi.fn() }, nature: {} };
  const pl = { rig, get cameraMode() { return rig.mode; }, position: { x: 0, y: 0, z: 0 }, stance: 'stand', yaw: 0, frozen: false, reducedMotion: false, flying: false, ...player };
  const uiRoot = new TestElement();
  const state = new GameStateStore(createInitialState());
  state.slice('progression', createProgressionSlice).inventory[NUT] = 1;
  const save = new SaveManager(state, new MemoryStorage(), events);
  save.enabled = saveEnabled && !params.has('nosave');
  const ctx = {
    params,
    events,
    t,
    audio: { bus: () => null },
    tourCrowd: {},
    era: { current: era },
    player: pl,
    input,
    pause: { paused: false },
    ui: { root: uiRoot, modals, cards: { hold: vi.fn() }, toast: vi.fn(), hud: { dock: vi.fn(), prompt: vi.fn(), blockPrompts: vi.fn() } },
    world,
    state, save,
    quality: { level: 'high', listeners: [] },
    settings: { state: {} },
    loop: { time: 0 },
    scene: new Scene(),
    camera,
  } as unknown as GameContext;
  photoSystem.init(ctx);
  /** One game tick with these actions pressed, using the production system order. */
  const tick = (...actions: Action[]) => {
    for (const a of actions) input.press(a, true);
    for (const system of fixedSystems) {
      if (system.id !== 'quelle' || atSpring) system.update!(1 / 60, ctx);
    }
    for (const a of actions) input.press(a, false);
    input.endStep();
  };
  /** Frames of wall-clock time. */
  const frames = (seconds: number) => {
    for (let t = 0; t < seconds - 1e-9; t += 1 / 60) {
      photoSystem.beforeCamera!(1 / 60);
      rig.update(camera, { x: 0, y: 0, z: 0, eye: 1.7, yaw: 0, pitch: 0, dt: 1 / 60, reducedMotion: pl.reducedMotion, flying: pl.flying }, world);
      photoSystem.frame!(1 / 60);
    }
  };
  const finder = uiRoot.append.mock.calls[0]!.find((el: TestElement) => el.className.startsWith('kq-photo ')) as TestElement;
  const zoomBar = uiRoot.append.mock.calls[0]!.find((el: TestElement) => el.className.includes('kq-photo-zoom')) as TestElement;
  return { photo: win.kq.photo, events, rig, root, modals, tick, frames, pl, input, ctx, win, zoomBar, world, finder };
}

afterEach(() => {
  photoSystem.dispose();
  forageSystem.dispose();
  cameraHints.boss = 0;
  vi.unstubAllGlobals();
});

it('switches the shared HUD-hidden state and both phone controls on entry and exit', () => {
  const root = { toggleAttribute: vi.fn() };
  const frame = { classList: { toggle: vi.fn() } as unknown as DOMTokenList };
  const zoom = { classList: { toggle: vi.fn() } as unknown as DOMTokenList };

  showViewfinder(true, root, frame, zoom);
  showViewfinder(false, root, frame, zoom);

  expect(root.toggleAttribute.mock.calls).toEqual([['data-kq-photo', true], ['data-kq-photo', false]]);
  for (const el of [frame, zoom]) {
    expect(el.classList.toggle).toHaveBeenNthCalledWith(1, 'kq-hidden', false);
    expect(el.classList.toggle).toHaveBeenNthCalledWith(2, 'kq-hidden', true);
  }
});

it('keeps the gallery open to read-only players without opening IndexedDB', () => {
  const open = vi.fn();
  vi.stubGlobal('indexedDB', { open });
  const { photo } = phoneHarness({}, 'today', false, false);
  expect(photo.open()).toBe(true);
  expect(open).not.toHaveBeenCalled();
});

it('lowers the phone for the lantern choice and blocks reopening through the fuse or an answer', () => {
  const { photo, events, rig, modals } = phoneHarness();
  const overlays = new StoryOverlays(new TestElement() as unknown as HTMLElement, modals, (open) => events.emit('story:inline-choice', { open }));
  const choice = (k2 as StoryFile).beats.find((beat) => beat.id === 'k2_8')?.on
    ?.flatMap((reaction) => reaction.do).find((action) => action.do === 'choice' && action.id === 'k2.tor');
  if (!choice || choice.do !== 'choice') throw new Error('Missing k2.tor choice');
  const apply = vi.fn();

  expect(photo.open()).toBe(true);
  photo.zoom(2);
  overlays.openChoice(choice, apply);
  expect(overlays.choiceId).toBe('k2.tor');
  expect(photo.state().open).toBe(false);
  expect(rig.fovWanted).toBe(1);
  expect(photo.open()).toBe(false);
  overlays.tickChoice(choice.seconds! - 1);
  expect(apply).not.toHaveBeenCalled();
  expect(photo.open()).toBe(false);
  overlays.tickChoice(1);
  expect(apply).toHaveBeenCalledWith(choice.fallback);
  expect(photo.open()).toBe(true);

  overlays.openChoice(choice, apply);
  expect(photo.open()).toBe(false);
  expect(overlays.pickChoice(0)).toBe(true);
  expect(photo.open()).toBe(true);

  overlays.openChoice(choice, apply);
  overlays.closeChoice();
  expect(photo.open()).toBe(true);
});

it('lowers the phone for required dialogue and blocks reopening until it finishes', () => {
  const { photo, events, root } = phoneHarness();
  const closed = vi.fn();
  events.on('photo:close', closed);
  expect(photo.open()).toBe(true);
  events.emit('story:phone-block', { active: true });
  expect(photo.state().open).toBe(false);
  expect(root.toggleAttribute).toHaveBeenLastCalledWith('data-kq-photo', false);
  expect(closed).toHaveBeenCalledOnce();
  expect(photo.open()).toBe(false);
  events.emit('story:phone-block', { active: false });
  expect(photo.open()).toBe(true);
});

it('drops a blocked-camera message that was queued behind the conversation', () => {
  const { ctx, photo, events } = phoneHarness();
  events.emit('story:phone-block', { active: true });
  expect(photo.open()).toBe(false);
  const [text, , , , valid] = vi.mocked(ctx.ui.toast).mock.calls[0]!;
  expect(text).toBe(t('photo.toast.dialog'));
  expect(valid?.()).toBe(true);
  events.emit('story:phone-block', { active: false });
  expect(valid?.()).toBe(false);
});

it('puts a same-era loaded game back into play with the phone down', () => {
  const { photo, rig, input, ctx } = phoneHarness();
  expect(photo.open()).toBe(true);
  expect(ctx.save.flushAutosave('pagehide')).toBe(true);
  expect(ctx.save.load()).toBe(true);
  expect(photo.state().phase).toBe('closed');
  expect(rig.photoMode).toBe(false);
  expect(input.muted.has('attack')).toBe(false);
});

it('keeps the photo gallery in memory in read-only play', () => {
  const open = vi.fn();
  vi.stubGlobal('indexedDB', { open });
  const { photo } = phoneHarness({}, 'today', false, true, new URLSearchParams('nosave'));
  expect(photo.open()).toBe(true);
  expect(open).not.toHaveBeenCalled();
});

it('lowers the phone at shift start and blocks reopening until the crossing ends', () => {
  const { photo, events, rig, input } = phoneHarness();
  expect(photo.open()).toBe(true);
  events.emit('shift:begin', { from: 'today', to: '1789' });
  expect(photo.state()).toMatchObject({ open: false, phase: 'closed', blocked: 'scene' });
  expect(rig.photoMode).toBe(false);
  expect(input.muted.has('attack')).toBe(false);
  expect(photo.open()).toBe(false);
  events.emit('shift:done', { from: 'today', to: '1789' });
  expect(photo.open()).toBe(true);
});

it('lowers the phone immediately when a capture starts', () => {
  const { photo, events, rig } = phoneHarness();
  expect(photo.open()).toBe(true);
  events.emit('player:caught', { by: 'pack' });
  expect(photo.state().open).toBe(false);
  expect(rig.photoMode).toBe(false);
});

it('reports the camera hand-back after a cinematic as scene, then the guide line as dialog', () => {
  // The tour deer cinematic queues the guide's phone-down lines while it still holds the camera.
  // Its 0.4 s hand-back keeps the override slot until a drawn frame frees it (e2e/tour-slice).
  const { photo, events } = phoneHarness();
  events.emit('camera:override', { active: true });
  events.emit('story:phone-block', { active: true });
  expect(photo.state().blocked).toBe('scene');
  expect(photo.open()).toBe(false);
  events.emit('camera:override', { active: false });
  expect(photo.state().blocked).toBe('dialog');
  expect(photo.open()).toBe(false);
  events.emit('story:phone-block', { active: false });
  expect(photo.state().blocked).toBeNull();
  expect(photo.open()).toBe(true);
});

it('freezes a visible caption and keeps incoming captions queued while the phone is up', () => {
  phoneHarness();
  const shown = vi.fn();
  const presenter = new DialoguePresenter({
    layer: document.createElement('div'),
    meta: (speaker) => speakerMeta(speaker),
    voice: null,
    reducedMotion: () => true,
    name: () => 'Alex',
    onShow: shown,
  });
  const first = { id: 'first', speaker: 'imhoff', text: 'Hier entlang.', ms: 2_000 };
  const second = { id: 'second', speaker: 'imhoff', text: 'Dort ist der Weiher.' };
  presenter.enqueue(first);
  presenter.update(0.5);
  presenter.setSuspended(true);
  presenter.enqueue(second);
  presenter.update(60);
  presenter.skip();
  expect(presenter.current).toMatchObject(first);
  expect(shown).toHaveBeenCalledOnce();
  presenter.setSuspended(false);
  presenter.update(1.4);
  expect(presenter.current).toMatchObject(first);
  presenter.update(0.2);
  expect(presenter.current).toMatchObject(second);

  presenter.clear();
  presenter.setSuspended(true);
  presenter.enqueue(first);
  presenter.update(60);
  expect(presenter.current).toBeNull();
  expect(presenter.pending).toBe(1);
  presenter.setSuspended(false);
  presenter.update(0.01);
  expect(presenter.current).toMatchObject(first);
});

it('suspends the measuring scene and ignores picks without clearing the first endpoint', () => {
  phoneHarness();
  const hit = { point: { x: 2, y: 3, z: 4 }, on: 'terrain', distance: 5 };
  const pick = vi.fn(() => hit);
  const measure = new MeasureTool(
    { t: (key: string) => key } as GameContext,
    { centreRay: () => ({}), pick } as unknown as Picker,
    document.createElement('div'),
  );
  try {
    measure.start();
    measure.click();
    expect(measure.group.visible).toBe(true);
    expect(measure.mode).toBe('b');
    expect(measure.a).toBe(hit);

    measure.suspend(true);
    measure.click();
    measure.frame(1);
    expect(measure.group.visible).toBe(false);
    expect(pick).toHaveBeenCalledOnce();
    expect(measure.b).toBeNull();

    measure.suspend(false);
    expect(measure.group.visible).toBe(true);
    expect(measure.mode).toBe('b');
    expect(measure.a).toBe(hit);
  } finally {
    measure.dispose();
  }
});

describe('the phone comes out of the pocket (TASK-005)', () => {
  const walking = { reducedMotion: false, flying: false };

  it('N plays the move: the hand out of the pocket, the camera glides in, then camera mode', () => {
    const { photo, rig, tick, frames } = phoneHarness(walking);
    tick('photo');
    expect(photo.state().open).toBe(true);
    expect(rig.photoMode).toBe(true);
    expect(rig.photoGlide).toBe(0);
    expect(phonePose.inHand).toBe(false);
    frames(0.45);
    expect(phonePose.inHand).toBe(true);
    expect(rig.photoGlide).toBeGreaterThan(0);
    expect(rig.photoGlide).toBeLessThan(1);
    frames(OPEN_S);
    expect(rig.photoGlide).toBe(1);
    expect(phonePose).toEqual({ raise: 1, inHand: true });
  });

  it.each(['keyboard', 'touch', 'keyboard with view switch'] as const)('%s reverses opening and lowering at the current pose', (control) => {
    const { photo, rig, tick, frames, win } = phoneHarness(walking);
    const toggle = () => {
      if (control === 'touch') {
        tick('photo');
      } else {
        for (const type of ['keydown', 'keyup']) win.dispatchEvent(Object.assign(new Event(type), { code: 'KeyN' }));
        tick();
      }
    };
    toggle();
    frames(0.5);
    const glide = rig.photoGlide;
    expect(glide).toBeGreaterThan(0);
    expect(glide).toBeLessThan(1);
    toggle();
    expect(photo.state()).toMatchObject({ open: false, phase: 'closing' });
    expect(rig.photoGlide).toBe(glide);
    frames(0.05);
    expect(rig.photoGlide).toBeLessThan(glide);

    if (control === 'keyboard with view switch') rig.mode = 'first';
    const lowering = { pose: photo.state().pose, glide: rig.photoGlide };
    toggle();
    expect(photo.state()).toMatchObject({ open: true, phase: 'opening' });
    expect(rig.photoMode).toBe(true);
    if (control === 'keyboard with view switch') {
      expect(rig.photoGlide).toBe(1);
      expect(phonePose.inHand).toBe(false);
    } else {
      expect(photo.state().pose).toEqual(lowering.pose);
      expect(rig.photoGlide).toBe(lowering.glide);
      frames(0.1);
      expect(rig.photoGlide).toBeGreaterThan(lowering.glide);
    }
    frames(OPEN_S);
    expect(photo.state().phase).toBe('open');
  });

  it('keeps the reduced-motion cut while reversing the viewfinder fade', () => {
    const { photo, rig, tick, frames } = phoneHarness({ ...walking, reducedMotion: true });
    tick('photo');
    frames(OPEN_S);
    tick('photo');
    frames(0.05);
    expect(photo.state().phase).toBe('closing');
    expect(rig.photoGlide).toBe(1);
    tick('photo');
    expect(photo.state().phase).toBe('opening');
    expect(rig.photoGlide).toBe(1);
    expect(phonePose).toEqual({ raise: 1, inHand: true });
    frames(0.15);
    expect(photo.state().phase).toBe('open');
  });

  it.each(['keyboard E', 'touch shutter'])('shows the frame at N and takes the picture from %s', (control) => {
    const { photo, tick, frames, finder, win, events, input } = phoneHarness(walking, '1789');
    const shot = vi.fn();
    events.on('photo:shot', shot);
    input.touchMode = control === 'touch shutter';
    tick('photo');
    const opacity = { ...finder.style };
    if (input.touchMode) tick('attack', 'interact');
    else {
      win.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyE' }));
      tick();
      win.dispatchEvent(Object.assign(new Event('keyup'), { code: 'KeyE' }));
    }
    expect(shot).not.toHaveBeenCalled();
    frames(OPEN_S + 1 / 60);
    for (let i = 0; i < 20; i++) tick();
    expect(shot).toHaveBeenCalledOnce();
    expect(photo.state().lastShot?.signal).toBe(false);
    expect(opacity).toMatchObject({ opacity: '' });
  });

  it('names the current keyboard shutter binding when the phone opens', () => {
    const { tick, finder, input } = phoneHarness(walking);
    const body = finder.appendChild.mock.calls[0]![0] as TestElement;
    const hint = body.appendChild.mock.calls.map(([child]) => child as TestElement)
      .find((child) => child.className.includes('kq-photo-keyboard-hint'));
    input.bindings.listen = ['KeyJ'];
    tick('photo');
    expect(hint).toMatchObject({ textContent: expect.stringContaining('J oder Klick: Foto') });
  });

  it('names the touch button that stays visible as the shutter (the Aktion pill hides in photo mode)', () => {
    phoneHarness(walking);
    const shutter = touchPromptName('attack', { photoOpen: true, flying: false });
    expect(t('photo.hint.touch')).toBe(`${shutter}: Foto`);
  });

  it('the shutter during the move skips to camera mode without taking a picture', () => {
    const { photo, rig, tick, frames } = phoneHarness(walking);
    tick('photo');
    frames(0.2);
    tick('attack');
    expect(rig.photoGlide).toBe(1);
    expect(photo.state().lastShot).toBeNull();
  });

  it('does not judge a skipped raise until the rig has placed the phone lens', () => {
    const { photo, rig, tick, frames, events } = phoneHarness(walking, '1789');
    const shot = vi.fn();
    events.on('photo:shot', shot);
    tick('photo');
    frames(0.1);
    tick('attack');
    expect(photo.state().phase).toBe('open');
    for (let i = 0; i < 20; i++) tick();
    tick('attack');
    expect(shot).not.toHaveBeenCalled();
    expect(photo.state().lastShot).toBeNull();
    frames(1 / 60);
    expect(rig.photoLensPlaced).toBe(true);
    tick('attack');
    expect(shot).toHaveBeenCalledOnce();
    expect(photo.state().lastShot?.signal).toBe(false);
  });

  it('measures visibility once per shutter from the placed phone lens', () => {
    const { ctx, photo, rig, tick, frames } = phoneHarness(walking);
    ctx.renderer = { domElement: { width: 0, height: 0 } } as GameContext['renderer'];
    ctx.post = { render: vi.fn() } as unknown as GameContext['post'];
    const cameraPositions: number[][] = [];
    const measure = vi.spyOn(ShotVisibility.prototype, 'measure').mockImplementation((_renderer, _scene, camera) => {
      expect(rig.photoLensPlaced).toBe(true);
      expect(camera).toBe(ctx.camera);
      cameraPositions.push(camera.position.toArray());
      return new Map();
    });

    try {
      frames(1 / 60);
      const shoulder = ctx.camera.position.toArray();
      tick('photo');
      frames(0.1);
      tick('attack'); // skip the raise
      for (let i = 0; i < 20; i++) tick(); // expire the opening cooldown without moving the camera
      tick('attack'); // the camera has not placed the lens yet
      expect(measure).not.toHaveBeenCalled();

      frames(1 / 60);
      expect(rig.photoLensPlaced).toBe(true);
      const lens = ctx.camera.position.toArray();
      expect(lens).not.toEqual(shoulder);
      tick('attack');
      expect(photo.state().lastShot?.signal).toBe(true);
      expect(measure).toHaveBeenCalledOnce();
      expect(cameraPositions).toEqual([lens]);
    } finally {
      measure.mockRestore();
    }
  });

  it('places the lens on the first frame that the natural glide reaches it', () => {
    const { rig, tick, frames } = phoneHarness(walking);
    tick('photo');
    for (let i = 0; i < Math.ceil(OPEN_S * 60) + 2; i++) {
      frames(1 / 60);
      if (rig.photoGlide === 1) {
        expect(rig.photoLensPlaced).toBe(true);
        return;
      }
    }
    expect.fail('the raise did not complete');
  });

  it.each(['combat', 'scene'] as const)('a %s starting during lowering immediately releases the lens', (blocker) => {
    const { photo, rig, tick, frames, pl } = phoneHarness(walking);
    tick('photo');
    frames(OPEN_S + 0.1);
    tick('photo');
    frames(0.15);
    expect(photo.state().phase).toBe('closing');
    if (blocker === 'combat') cameraHints.boss = 1;
    else pl.frozen = true;
    tick();
    expect(photo.state().phase).toBe('closed');
    expect(rig.photoMode).toBe(false);
    expect(phonePose.inHand).toBe(false);
  });

  it.each([false, true])('restores the raised pose on each third-person switch with the lens already open (reduced motion %s)', (reducedMotion) => {
    const { photo, rig, tick, frames } = phoneHarness({ cameraMode: 'first', reducedMotion });
    tick('photo');
    frames(OPEN_S);
    expect(photo.state()).toMatchObject({ phase: 'open', pose: { raise: 0, inHand: false } });
    for (const mode of ['third', 'first', 'third'] as const) {
      rig.mode = mode;
      frames(1 / 60);
      expect(photo.state()).toMatchObject({ phase: 'open', pose: { raise: mode === 'third' ? 1 : 0, inHand: mode === 'third' } });
      expect(rig.photoLensPlaced).toBe(true);
      expect(rig.photoGlide).toBe(1);
    }
  });

  it('cancels a held F aim when the phone opens and does not throw on physical release', () => {
    const { photo, events, input, tick, ctx, win } = phoneHarness(walking);
    forageSystem.init(ctx);
    forageSystem.frame!();
    const take = vi.fn();
    const thrown = vi.fn();
    events.on('item:take', take);
    events.on('forage:throw', thrown);

    input.simulate('KeyF', true);
    tick();
    expect(win.kq.forage.state()).toMatchObject({ holding: true, nuts: 1 });
    tick('photo');
    expect(photo.state().open).toBe(true);
    expect(input.isDown('throw', true)).toBe(true);
    expect(input.isDown('throw')).toBe(false);
    tick();
    expect(win.kq.forage.state().holding).toBe(false);

    photo.close();
    input.simulate('KeyF', false);
    tick();
    expect(take).not.toHaveBeenCalled();
    expect(thrown).not.toHaveBeenCalled();
    expect(win.kq.forage.state()).toMatchObject({ holding: false, nuts: 1, thrown: 0 });
    input.dispose();
  });

  it.each(['buffered touch throw', 'F release'] as const)('gives N priority over a same-tick %s', (gesture) => {
    const { photo, events, input, tick, ctx, win } = phoneHarness(walking);
    const inventory = ctx.state.mutable.systems.progression!.inventory;
    inventory[NUT] = 2;
    events.on('item:take', ({ item, receipt }) => {
      if (item !== NUT || !receipt) return;
      inventory[NUT]!--;
      receipt.amount = 1;
    });
    forageSystem.init(ctx);
    forageSystem.frame!();
    const touchThrow = () => {
      input.press('throw', true);
      input.press('throw', false);
      tick();
    };

    let spent: number;
    if (gesture === 'buffered touch throw') {
      touchThrow();
      // The first throw's cooldown reaches zero on tick 34. Queue another tap on tick 33.
      for (let i = 1; i < Math.floor(THROW.cooldown * 60); i++) tick();
      touchThrow();
      spent = 1;
    } else {
      input.simulate('KeyF', true);
      tick();
      expect(win.kq.forage.state().holding).toBe(true);
      input.simulate('KeyF', false);
      spent = 0;
    }
    expect(win.kq.forage.state()).toMatchObject({ thrown: spent, nuts: 2 - spent });

    input.simulate('KeyN', true);
    tick();
    expect(photo.state().open).toBe(true);
    expect(win.kq.forage.state()).toMatchObject({ thrown: spent, nuts: 2 - spent, holding: false });
  });

  it('throws a ready F release before the spring scene freezes the player', () => {
    const { ctx, pl, events, input, tick } = phoneHarness(walking, 'today', true);
    const [u, w] = touchLocal('today');
    const [x, z] = toWorld(u, w + 1);
    Object.assign(pl.position, { x, z });
    pl.yaw = yawToWater(x, z, 'today');
    ctx.state.mutable.flags[FLAG_CALL] = true;
    forageSystem.init(ctx);
    const frozenAtThrow = vi.fn(() => pl.frozen);
    events.on('item:take', ({ receipt }) => { if (receipt) receipt.amount = 1; });
    events.on('forage:throw', frozenAtThrow);

    try {
      input.simulate('KeyF', true);
      tick();
      input.simulate('KeyF', false);
      tick('listen');

      expect(pl.frozen).toBe(true);
      expect(frozenAtThrow).toHaveBeenCalledTimes(1);
      expect(frozenAtThrow).toHaveReturnedWith(false);
    } finally {
      quelleSystem.dispose!();
    }
  });

  it('keeps a fresh throw muted on the fixed-step phone-close tick', () => {
    const { photo, events, input, tick, ctx } = phoneHarness(walking);
    const thrown = vi.fn();
    forageSystem.init(ctx);
    events.on('item:take', ({ receipt }) => { if (receipt) receipt.amount = 1; });
    events.on('forage:throw', thrown);
    photo.open();
    const tapThrow = () => {
      input.press('throw', true);
      input.press('throw', false);
    };

    tapThrow();
    tick('photo');
    expect(photo.state().phase).toBe('closing');
    expect(thrown).not.toHaveBeenCalled();

    tapThrow();
    tick();
    expect(thrown).toHaveBeenCalledTimes(1);
    expect(photo.state().phase).toBe('closed');
  });

  it('commits a ready F release if N cannot open the phone', () => {
    const { photo, events, input, tick, ctx } = phoneHarness(walking);
    const thrown = vi.fn();
    forageSystem.init(ctx);
    events.on('item:take', ({ receipt }) => { if (receipt) receipt.amount = 1; });
    events.on('forage:throw', thrown);

    input.simulate('KeyF', true);
    tick();
    input.simulate('KeyF', false);
    cameraHints.boss = 1;
    tick('photo');
    expect(photo.state().open).toBe(false);
    expect(thrown).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])('puts away an obstructed phone and restores the HUD (reduced motion %s)', (reducedMotion) => {
    const { photo, rig, tick, frames, root, ctx, world } = phoneHarness({ ...walking, reducedMotion });
    world.ceiling = () => 1.5;
    tick('photo');
    frames(OPEN_S + 0.1);
    expect(photo.state().phase).toBe('closed');
    expect(rig.photoLensPlaced).toBe(false);
    expect(phonePose.inHand).toBe(false);
    expect(root.toggleAttribute).toHaveBeenLastCalledWith('data-kq-photo', false);
    expect(ctx.ui.toast).toHaveBeenCalledWith('Hier ist kein Platz für die Handy-Kamera.');
    expect(photo.shoot()).toBeNull();
  });

  it('frees the phone arm immediately for a throw during lowering', () => {
    const { photo, events, rig, tick, frames } = phoneHarness(walking);
    tick('photo');
    frames(OPEN_S + 0.1);
    tick('photo');
    frames(0.2);
    expect(photo.state().phase).toBe('closing');
    expect(phonePose.inHand).toBe(true);
    events.emit('forage:throw', { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 1, left: 0 });
    expect(photo.state().phase).toBe('closed');
    expect(rig.photoMode).toBe(false);
    expect(phonePose.inHand).toBe(false);
  });

  it('keeps the phone closed when a ready throw finishes lowering on the same tick as N', () => {
    const { photo, events, rig, tick, frames, input, ctx, win } = phoneHarness(walking);
    forageSystem.init(ctx);
    forageSystem.frame!();
    events.on('item:take', ({ receipt }) => {
      if (receipt) {
        receipt.amount = 1;
        ctx.state.mutable.systems.progression!.inventory[NUT] = 0;
      }
    });
    tick('photo');
    frames(OPEN_S + 0.1);
    tick('photo');
    frames(0.2);
    expect(photo.state().phase).toBe('closing');
    expect(phonePose.inHand).toBe(true);

    input.simulate('KeyF', true);
    tick();
    input.simulate('KeyF', false);
    input.simulate('KeyN', true);
    tick();

    expect(win.kq.forage.state()).toMatchObject({ thrown: 1, nuts: 0 });
    expect(photo.state().phase).toBe('closed');
    expect(rig.photoMode).toBe(false);
    expect(phonePose.inHand).toBe(false);

    input.simulate('KeyN', false);
    input.simulate('KeyN', true);
    tick();
    expect(photo.state().phase).toBe('opening');
  });

  it('checks blockers before a button press can finish the raise', () => {
    const { photo, rig, tick, frames, pl } = phoneHarness(walking);
    tick('photo');
    frames(0.5);
    pl.frozen = true;
    tick('photo');
    expect(photo.state().phase).toBe('closed');
    expect(rig.photoMode).toBe(false);
  });

  it('gives one immediate combat notice for keyboard and touch photo attempts, with a cooldown', () => {
    const { photo, tick, events, win, input, ctx } = phoneHarness(walking);
    const notice = vi.fn();
    events.on('photo:combat-blocked', notice);
    events.emit('combat:state', { inCombat: true });
    events.emit('camera:override', { active: true });
    const key = (type: string) => win.dispatchEvent(Object.assign(new Event(type), { code: 'KeyN', repeat: false }));
    key('keydown');
    tick();
    expect(notice).toHaveBeenCalledExactlyOnceWith({ text: 'Nicht im Kampf. Erst die Hände frei.' });
    key('keyup');
    events.emit('camera:override', { active: false });
    input.touchMode = true;
    tick('photo');
    expect(notice).toHaveBeenCalledOnce();
    for (let i = 0; i < 140; i++) tick();
    tick('photo');
    expect(notice).toHaveBeenCalledTimes(2);
    expect(ctx.ui.toast).not.toHaveBeenCalled();
    expect(photo.state().phase).toBe('closed');
    events.emit('combat:state', { inCombat: false });
    tick('photo');
    expect(photo.state().phase).toBe('opening');
  });

  it.each(['opening', 'open', 'closing'] as const)('gives combat the camera from %s and keeps the shutter muted until the phone is away', (phase) => {
    const { ctx, photo, rig, tick, frames, events, input } = phoneHarness(walking);
    tick('photo');
    frames(phase === 'opening' ? 0.45 : 1);
    if (phase === 'closing') {
      tick('photo');
      frames(0.1);
    }
    expect(photo.state().phase).toBe(phase);
    expect(input.muted.has('attack')).toBe(phase !== 'closing');
    events.emit('combat:state', { inCombat: true });
    expect(photo.state()).toMatchObject({ phase: 'closed', pose: { inHand: false } });
    expect(rig.photoMode).toBe(false);
    expect(input.muted.has('attack')).toBe(false);
    expect(ctx.ui.toast).toHaveBeenCalledTimes(phase === 'closing' ? 0 : 1);
    expect(photo.open()).toBe(false);
    events.emit('combat:state', { inCombat: false });
    expect(photo.open()).toBe(true);
  });

  it('keeps the selected zoom across a change of direction', () => {
    const { photo, rig, tick, frames } = phoneHarness(walking);
    tick('photo');
    frames(1);
    photo.zoom(2);
    tick('photo');
    frames(0.1);
    expect(rig.fovWanted).toBe(1);
    tick('photo');
    expect(rig.fovWanted).toBe(2);
  });

  it('routes the wheel back to the boom while the phone lowers', () => {
    const { rig, tick, frames } = phoneHarness(walking);
    const shoulderZoom = rig.zoom;
    tick('photo');
    frames(OPEN_S + 0.1);
    rig.addZoom(-1);
    expect(rig.fovWanted).toBe(2);
    expect(rig.zoom).toBe(shoulderZoom);
    tick('photo');
    expect(rig.photoMode).toBe(true);
    rig.addZoom(-1);
    expect(rig.fovWanted).toBe(1);
    expect(rig.zoom).toBeLessThan(shoulderZoom);
  });

  it('keeps the zoom and gallery bar inert until the viewfinder is ready', () => {
    const { photo, tick, frames, win, zoomBar } = phoneHarness(walking);
    tick('photo');
    expect(zoomBar.inert).toBe(true);
    const gallery = Object.assign(new Event('keydown', { cancelable: true }), { code: 'KeyG', repeat: false });
    win.dispatchEvent(gallery);
    expect(gallery.defaultPrevented).toBe(true);
    expect(photo.state().phase).toBe('opening');

    frames(OPEN_S + 0.1);
    expect(zoomBar.inert).toBe(false);
    tick('photo');
    expect(photo.state().phase).toBe('closing');
    expect(zoomBar.inert).toBe(true);
  });

  it('N in camera mode plays it backwards; the phone is gone and photo mode off at the end', () => {
    const { photo, events, rig, root, tick, frames } = phoneHarness(walking);
    const closed = vi.fn();
    events.on('photo:close', closed);
    tick('photo');
    frames(OPEN_S + 0.05);
    tick('photo');
    expect(photo.state().open).toBe(false);
    expect(closed).toHaveBeenCalledOnce();
    // still gliding out
    expect(rig.photoMode).toBe(true);
    frames(0.3);
    expect(rig.photoGlide).toBeLessThan(1);
    expect(root.toggleAttribute).toHaveBeenLastCalledWith('data-kq-photo', false);
    frames(CLOSE_S);
    expect(rig.photoMode).toBe(false);
    expect(phonePose).toEqual({ raise: 0, inHand: false });
  });

  it('a forced close in the middle of either move snaps shut in the same call', () => {
    for (const mid of ['opening', 'closing'] as const) {
      const { events, rig, root, tick, frames } = phoneHarness(walking);
      tick('photo');
      if (mid === 'closing') {
        frames(OPEN_S + 0.05);
        tick('photo');
      }
      frames(0.3);
      expect(rig.photoMode).toBe(true);
      events.emit('era:change', { from: 'today', to: '1789' });
      expect(rig.photoMode).toBe(false);
      expect(phonePose).toEqual({ raise: 0, inHand: false });
      expect(root.toggleAttribute).toHaveBeenLastCalledWith('data-kq-photo', false);
      photoSystem.dispose();
    }
  });

  it('keeps the cut when switching to first person and back during the raise', () => {
    const { photo, rig, tick, frames } = phoneHarness(walking);
    tick('photo');
    frames(0.5);
    expect(rig.photoGlide).toBeLessThan(1);
    rig.mode = 'first';
    tick();
    rig.mode = 'third';
    frames(1 / 60);
    expect(photo.state().phase).toBe('open');
    expect(rig.photoGlide).toBe(1);
    expect(rig.photoLensPlaced).toBe(true);
    expect(phonePose).toEqual({ raise: 1, inHand: true });
  });

  it.each(['opening', 'closing'] as const)('cuts when reduced motion is enabled during %s', (phase) => {
    const { photo, rig, tick, frames, pl } = phoneHarness(walking);
    tick('photo');
    if (phase === 'closing') {
      frames(OPEN_S + 0.1);
      tick('photo');
    }
    frames(phase === 'opening' ? 0.5 : 0.25);
    expect(photo.state().phase).toBe(phase);
    expect(phonePose.inHand).toBe(true);
    pl.reducedMotion = true;
    frames(1 / 60);
    expect(photo.state().phase).toBe(phase === 'opening' ? 'open' : 'closed');
    expect(rig.photoLensPlaced).toBe(phase === 'opening');
    expect(phonePose.inHand).toBe(phase === 'opening');
  });

  it('reduced motion and first person cut straight to the lens with a static pose in third person', () => {
    for (const player of [{ ...walking, reducedMotion: true, cameraMode: 'third' as const }, { ...walking, cameraMode: 'first' as const }]) {
      const { rig, tick } = phoneHarness(player);
      tick('photo');
      expect(rig.photoMode).toBe(true);
      expect(rig.photoGlide).toBe(1);
      expect(phonePose.inHand).toBe(player.cameraMode === 'third');
      photoSystem.dispose();
    }
  });

  it('the kq.photo.open() hook stays instant for tests', () => {
    const { photo, rig } = phoneHarness(walking);
    expect(photo.open()).toBe(true);
    expect(rig.photoGlide).toBe(1);
  });
});
