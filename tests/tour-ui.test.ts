import { Group, PerspectiveCamera, Scene } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameContext } from '../src/core/context';
import { EventBus } from '../src/core/events';
import { MemoryStorage, SaveManager, SettingsStore } from '../src/core/save';
import { GameStateStore, createInitialState } from '../src/core/state';
import forage from '../src/systems/forage';
import { createProgressionSlice } from '../src/systems/progression/logic';
import quests, { ANIMAL_MARK_LIFT } from '../src/systems/quests';
import { ObjectiveView } from '../src/systems/story/objectives';
import { createStorySlice, type ObjectiveState } from '../src/systems/story/engine';
import { ENDING_SLOT, endingTitleActions } from '../src/systems/story/title/actions';
import walk from '../src/systems/walk';
import { Hud } from '../src/ui/hud';
import { TitleScreen, titleHooks } from '../src/ui/title';
import { TouchControls, type TouchDeps } from '../src/ui/touch';
import { Waymark } from '../src/ui/waymark';
import { FootprintCollider } from '../src/world/collision';

class ElementStub {
  className = '';
  readonly style = Object.assign({} as Record<string, string>, { setProperty: () => {} });
  readonly dataset: Record<string, string> = {};
  readonly children: ElementStub[] = [];
  readonly attributes = new Map<string, string>();
  readonly clientWidth = 540;
  readonly classList = {
    contains: (name: string) => this.className.split(' ').includes(name),
    toggle: (name: string, on: boolean) => {
      const classes = new Set(this.className.split(' ').filter(Boolean));
      if (on) classes.add(name);
      else classes.delete(name);
      this.className = [...classes].join(' ');
    },
    add: (name: string) => this.classList.toggle(name, true),
    remove: (name: string) => this.classList.toggle(name, false),
  };

  get disabled(): boolean { return this.attributes.has('disabled'); }
  set disabled(on: boolean) { this.toggleAttribute('disabled', on); }

  setAttribute(name: string, value: string): void { this.attributes.set(name, value); }
  toggleAttribute(name: string, on: boolean): void {
    if (on) this.attributes.set(name, '');
    else this.attributes.delete(name);
  }
  append(...children: ElementStub[]): void { this.children.push(...children); }
  appendChild(child: ElementStub): void { this.append(child); }
  replaceChildren(...children: ElementStub[]): void { this.children.splice(0, this.children.length, ...children); }
  querySelector(_selector?: string): ElementStub | null { return null; }
  querySelectorAll(): ElementStub[] { return []; }
  remove(): void {}
  addEventListener(): void {}
  focus(): void {}

  find(test: (el: ElementStub) => boolean): ElementStub | undefined {
    if (test(this)) return this;
    for (const child of this.children) {
      const match = child.find(test);
      if (match) return match;
    }
  }
}

let root: ElementStub;
beforeEach(() => {
  root = new ElementStub();
  vi.stubGlobal('Node', ElementStub);
  vi.stubGlobal('document', {
    addEventListener() {},
    querySelector: () => null,
    querySelectorAll: () => [],
    documentElement: root,
    body: root,
    activeElement: root,
    createElement: (tag: string) => tag === 'template' ? { content: { firstElementChild: new ElementStub() } } : new ElementStub(),
    createTextNode: () => new ElementStub(),
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('tour compass', () => {
  it('refreshes the tracked story waypoint on the first frame after the Weiher handoff', () => {
    const hud = new Hud();
    const state = new GameStateStore(createInitialState());
    const events = new EventBus();
    const weiher = { text: 'Der Gruppe folgen: zum Karlsbergweiher', x: 900, z: -850 };
    const quelle = { text: 'Der Gruppe folgen: hinauf zur Karlsbergquelle', x: 1059.3, z: -833.1 };
    const story = Object.assign(createStorySlice(), { active: true, chapter: 'tour', beat: 't13', objective: weiher });
    state.mutable.systems.story = story;
    const hooks: { quests?: NonNullable<typeof window.kq>['quests'] } = {};
    vi.stubGlobal('window', { kq: hooks, innerWidth: 1280, innerHeight: 720 });
    const ctx = {
      state, events, params: new URLSearchParams(), scene: new Scene(), camera: new PerspectiveCamera(),
      input: { touchMode: false }, era: { current: 'today' }, player: { position: { x: 890, z: -830 } },
      world: { heightAt: () => 0, collider: { enabled: false } },
      settings: { state: { reducedMotion: false } },
      ui: { hud, layer: () => new ElementStub(), modals: { count: 0 } },
    } as unknown as GameContext;
    quests.init(ctx);
    if (window.kq) quests.attachDebug(window.kq);
    try {
      quests.frame(1 / 60);
      expect(hooks.quests?.lead()?.label).toBe(weiher.text);
      const oldBearing = hooks.quests?.markers().find(({ id }) => id === 'kqq:obj')?.bearing;
      expect(oldBearing).toBeDefined();

      story.beat = 't14';
      story.objective = quelle;
      events.emit('objective:set', { ...quelle, id: 'tour' });
      quests.frame(1 / 60);

      expect(hooks.quests?.lead()).toMatchObject({ label: quelle.text, x: quelle.x, z: quelle.z });
      expect(hud.waymark.target).toMatchObject({ x: quelle.x, z: quelle.z });
      const bearing = hooks.quests?.markers().find(({ id }) => id === 'kqq:obj')?.bearing;
      expect(bearing).toBeCloseTo(89, 0);
    } finally {
      quests.dispose();
    }
  });

  it('moves the compass, world marker, beam and stall hint to the same clear leg', () => {
    const hud = new Hud();
    const state = new GameStateStore(createInitialState());
    const events = new EventBus();
    const goal = { id: 'k1.registratur', text: 'Zur Registratur', x: 6, z: 0 };
    state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_2', objective: goal };
    const player = { position: { x: -6, y: 0, z: 0 } };
    const collider = new FootprintCollider([[[-1, -3], [1, -3], [1, 3], [-1, 3]]]);
    const hooks: { quests?: NonNullable<typeof window.kq>['quests'] } = {};
    vi.stubGlobal('window', { kq: hooks, innerWidth: 1280, innerHeight: 720 });
    const heightAt = () => 0;
    const ctx = {
      state, events, player, input: { touchMode: false }, params: new URLSearchParams(), scene: new Scene(), camera: new PerspectiveCamera(),
      era: { current: '1789' },
      world: { heightAt, heightfield: { heightAt }, collider, water: { depthInside: () => -Infinity } },
      settings: { state: { reducedMotion: false } },
      ui: { hud, layer: () => new ElementStub(), modals: { count: 0 }, toast: vi.fn() },
    } as unknown as GameContext;
    quests.init(ctx);
    if (window.kq) quests.attachDebug(window.kq);
    try {
      quests.frame(0.1);
      const mark = hud.waymark.target!;
      expect(Math.abs(mark.z)).toBeGreaterThan(3);
      expect(hooks.quests?.lead()).toMatchObject({ x: mark.x, z: mark.z });
      expect(hud.questLead?.target).toMatchObject({ x: mark.x, z: mark.z });
      expect(hooks.quests?.markers()).toContainEqual(expect.objectContaining({ id: 'kqq:obj', bearing: expect.any(Number) }));
      expect(hooks.quests?.markers().find(({ id }) => id === 'kqq:obj')?.bearing).not.toBe(90);
      expect(hooks.quests?.beacons()).toContainEqual(expect.objectContaining({ id: 'kqq:lead', lead: true }));
      expect(hooks.quests?.stall(61)).toContain('zum nächsten Wegpunkt');
      for (let i = 0; i < 4 && player.position.x !== goal.x; i++) {
        const next = hud.waymark.target!;
        Object.assign(player.position, { x: next.x, z: next.z });
        quests.frame(0.1);
      }
      expect(hud.waymark.target).toMatchObject({ x: goal.x, z: goal.z });
    } finally {
      quests.dispose();
    }
  });

  it('updates an existing story hint and its queued toast when touch takes over', () => {
    const hud = new Hud();
    const state = new GameStateStore(createInitialState());
    const events = new EventBus();
    const start = { text: 'Q halten: zurück ins Heute', x: 900, z: -850 };
    const story = Object.assign(createStorySlice(), { active: true, chapter: 'tour', beat: 't13', objective: start });
    state.mutable.systems.story = story;
    const hooks: { quests?: NonNullable<typeof window.kq>['quests'] } = {};
    vi.stubGlobal('window', { kq: hooks, innerWidth: 1280, innerHeight: 720 });
    const input = { touchMode: false };
    const toast = vi.fn<(...args: Parameters<GameContext['ui']['toast']>) => void>();
    const ctx = {
      state, events, params: new URLSearchParams(), scene: new Scene(), camera: new PerspectiveCamera(),
      input, era: { current: 'today' }, player: { position: { x: 890, z: -830 } },
      world: { heightAt: () => 0, collider: { enabled: false } },
      settings: { state: { reducedMotion: false } },
      ui: { hud, toast, layer: () => new ElementStub(), modals: { count: 0 } },
    } as unknown as GameContext;
    quests.init(ctx);
    if (window.kq) quests.attachDebug(window.kq);
    try {
      quests.frame(0.2);
      expect(hooks.quests?.stall(61)).toContain('Q halten');
      const show = toast.mock.calls[0]?.[2];
      input.touchMode = true;
      quests.frame(0.2);
      expect(hooks.quests?.hint()).toContain('Epoche halten');
      expect(show?.()).toContain('Epoche halten');
      expect(toast).toHaveBeenCalledOnce();
      story.objective = { text: 'Zum Weiher', x: 960, z: -850 };
      events.emit('objective:set', { ...story.objective, id: 'tour' });
      quests.frame(0.2);
      expect(show?.()).toBeNull();
    } finally {
      quests.dispose();
    }
  });

  it('updates the quest waymark and objective distance as Walk moves the tour group', () => {
    const hud = new Hud();
    const state = new GameStateStore(createInitialState());
    const events = new EventBus();
    const goal = { id: 'tour', text: 'Der Gruppe folgen', x: 682.9, z: -596.1 };
    state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'tour', beat: 't4', objective: goal };
    const player = { position: { x: 524, z: -770 } };
    vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 720 });
    const ctx = {
      state, events, player, input: { touchMode: false }, tourCrowd: {}, params: new URLSearchParams('nofind'),
      scene: new Scene(), camera: new PerspectiveCamera(), era: { current: 'today' },
      people: { spawn: () => ({ root: new Group(), face() {}, setSpeed() {}, setVisible() {}, dispose() {} }) },
      world: { heightAt: () => 0, collider: { enabled: false }, nature: { props: { addClearing() {} } }, forest: { addClearing() {}, trunksNear() {} } },
      settings: { state: { reducedMotion: false } },
      ui: { hud, layer: () => new ElementStub(), modals: { count: 0 } },
    } as unknown as GameContext;
    walk.init(ctx);
    quests.init(ctx);
    if (window.kq) quests.attachDebug(window.kq);
    try {
      events.emit('npc:walk', { op: 'walk', npc: 'imhoff', route: 'p-fuehrung', to: 'felsen', speed: 2 });
      events.emit('npc:walk', { op: 'group', group: 'fuehrung', leader: 'imhoff', members: [] });
      events.emit('npc:walk', { op: 'follow', group: 'fuehrung', leader: 'imhoff' });
      const view = new ObjectiveView(root as unknown as HTMLElement, hud);
      view.set(goal);
      const frame = () => {
        quests.frame(0.1);
        view.frame(1 / 60, player.position.x, player.position.z, 0, { compass: false, visible: true, reducedMotion: false });
      };
      frame();
      expect(hud.questLead).toMatchObject({ movingGroup: true });
      expect(hud.waymark.target).toMatchObject(player.position);
      expect(view.line).toBe(goal.text);
      for (let i = 0; i < 120; i++) walk.update(1 / 60);
      frame();
      const mark = hud.waymark.target!;
      expect(hud.questLead?.target).toMatchObject({ x: mark.x, z: mark.z });
      expect(mark.x).toBeLessThan(player.position.x);
      expect(Math.hypot(mark.x - player.position.x, mark.z - player.position.z)).toBeCloseTo(6);
      expect(view.line).toBe('Der Gruppe folgen · 6 m');
    } finally {
      quests.dispose();
      walk.dispose();
    }
    expect(ctx.tourCrowd.lead).toBeUndefined();
  });

  it('shows the moving group waypoint distance in the objective line', () => {
    const hud = new Hud();
    const goal = { id: 'tour', text: 'Der Gruppe folgen', x: 40, z: 0 };
    const view = new ObjectiveView(root as unknown as HTMLElement, hud);
    view.set(goal);
    const group = { x: 3, z: 4, y: 0, r: 3, kind: 'zone', main: true, label: goal.text } as const;
    hud.waymark.set(group);
    hud.questLead = { target: group, story: goal, label: goal.text, tracker: false, shift: false, movingGroup: true };
    view.frame(1 / 60, 0, 0, 0, { compass: false, visible: true, reducedMotion: false });
    expect(view.line).toBe('Der Gruppe folgen · 5 m');

    const closer = { ...group, x: 0, z: 1 };
    hud.waymark.set(closer);
    hud.questLead = { target: closer, story: goal, label: goal.text, tracker: false, shift: false, movingGroup: true };
    view.frame(1 / 60, 0, 0, 0, { compass: false, visible: true, reducedMotion: false });
    expect(view.line).toBe('Der Gruppe folgen');
  });

  it('points the Bussole at the foot of the steps on a story-led door route', () => {
    const needle = new ElementStub();
    vi.spyOn(ElementStub.prototype, 'querySelector').mockImplementation((selector?: string) =>
      selector === '.kqs-b-needle' ? needle : null);
    const hud = new Hud();
    const goal = { id: 'registratur', text: 'In die Registratur', x: 0, z: -20 };
    const view = new ObjectiveView(root as unknown as HTMLElement, hud);
    view.set(goal);
    hud.questLead = { target: { x: 13.4, z: 0 }, story: goal, label: goal.text, tracker: false, shift: false };
    hud.waymark.set({ x: 13.4, y: 2, z: 0, r: 0, kind: 'zone', main: true, label: goal.text });

    view.frame(1 / 60, 0, 0, 0, { compass: true, visible: true, reducedMotion: true });

    expect(needle.attributes.get('transform')).toBe('rotate(90.00 50 50)');
    expect(view.line).toBe('In die Registratur · 13 m');
    expect(hud.objectiveTarget).toEqual({ x: 13.4, z: 0 });

    const markers = vi.spyOn(hud, 'setMarker');
    hud.questLead = { target: null, story: goal, label: goal.text, tracker: false, shift: false };
    view.frame(1 / 60, 0, 0, 0, { compass: true, visible: true, reducedMotion: true });
    expect(hud.objectiveTarget).toBeNull();
    expect(view.line).toBe('In die Registratur');
    expect(markers).toHaveBeenLastCalledWith('objective', null);
  });

  it('lifts the waymark of an animal objective clear of the animal; other marks stay (TASK-080)', () => {
    const hud = new Hud();
    const state = new GameStateStore(createInitialState());
    const events = new EventBus();
    const deer: ObjectiveState = { text: 'Ricke und Kitz fotografieren: geduckt anschleichen', x: 698, z: -773, id: 'tour', animal: 'ricke' };
    const story = Object.assign(createStorySlice(), { active: true, chapter: 'tour', beat: 't10', objective: deer });
    state.mutable.systems.story = story;
    vi.stubGlobal('window', { kq: {}, innerWidth: 1280, innerHeight: 720 });
    const ctx = {
      state, events, params: new URLSearchParams(), scene: new Scene(), camera: new PerspectiveCamera(),
      input: { touchMode: false }, era: { current: 'today' }, player: { position: { x: 727.4, z: -751.5 } },
      world: { heightAt: () => 0, collider: { enabled: false } },
      settings: { state: { reducedMotion: false } },
      ui: { hud, layer: () => new ElementStub(), modals: { count: 0 } },
    } as unknown as GameContext;
    quests.init(ctx);
    if (window.kq) quests.attachDebug(window.kq);
    try {
      quests.frame(1 / 60);
      expect(hud.waymark.target).toMatchObject({ x: 698, z: -773, lift: ANIMAL_MARK_LIFT });
      const { animal: _a, ...plain } = deer;
      story.objective = plain;
      events.emit('objective:set', { ...plain });
      quests.frame(1 / 60);
      expect(hud.waymark.target?.lift).toBeUndefined();
    } finally {
      quests.dispose();
    }
    // on screen: the lifted mark sits higher (smaller y) than the plain one over the same spot
    const cam = new PerspectiveCamera(80, 1280 / 720, 0.1, 1000);
    cam.position.set(0, 1.6, 36);
    cam.lookAt(0, 0.5, 0);
    cam.updateMatrixWorld();
    const y = (lift?: number) => {
      const w = new Waymark();
      w.set({ x: 0, y: 0, z: 0, r: 6, label: 'Reh', kind: 'zone', main: true, ...(lift ? { lift } : {}) });
      w.frame(1 / 60, cam, 0, 36, 1280, 720);
      return Number(/translate\([\d.-]+px, ([\d.-]+)px\)/.exec(w.el.style.transform)![1]);
    };
    expect(y(ANIMAL_MARK_LIFT)).toBeLessThan(y() - 10);
  });

  it('measures the HUD panels for the waymark four times a second, not every frame', () => {
    vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 720 });
    vi.stubGlobal('getComputedStyle', () => ({ zoom: '1' }));
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const query = vi.fn(() => []);
    (document as unknown as { querySelectorAll: typeof query }).querySelectorAll = query;
    const cam = new PerspectiveCamera(80, 1280 / 720, 0.1, 1000);
    cam.position.set(0, 1.6, 36);
    cam.lookAt(0, 0.5, 0);
    cam.updateMatrixWorld();
    const w = new Waymark();
    const rect = { left: 600, top: 300, right: 640, bottom: 330, x: 600, y: 300, width: 40, height: 30 };
    const parts = { getBoundingClientRect: vi.fn(() => rect) };
    Object.assign(w.el, { getBoundingClientRect: () => rect, closest: () => null });
    for (const child of (w.el as unknown as ElementStub).children) Object.assign(child, parts);
    w.set({ x: 20, y: 0, z: 0, r: 6, label: 'Reh', kind: 'zone', main: true });
    for (let i = 0; i < 10; i++) w.frame(1 / 60, cam, 0, 36, 1280, 720);
    // the tracker rects (twice a second), the chips and the dock panels: one query each
    expect(query).toHaveBeenCalledTimes(3);
    expect(parts.getBoundingClientRect).toHaveBeenCalledTimes(4);
    now += 300;
    w.frame(1 / 60, cam, 0, 36, 1280, 720);
    expect(query).toHaveBeenCalledTimes(5);
  });

  it('keeps the guide on the second row when looking ahead or when both markers clamp to the same edge', () => {
    const hud = new Hud();
    hud.setMarker('objective', 25, undefined, { kind: 'obj', edge: true, dist: 120 });
    hud.setMarker('guide', 25, undefined, { kind: 'obj', edge: true, labelRow: 2, label: 'Gruppe', dist: 45 });
    const el = hud.el as unknown as ElementStub;
    const guide = el.find((node) => node.dataset.marker === 'guide')!;
    const objective = el.find((node) => node.dataset.marker === 'objective')!;
    hud.setHeading(25);
    expect([guide.dataset.side, objective.dataset.side]).toEqual([undefined, undefined]);
    expect(guide.style.left).toBe(objective.style.left);
    expect(guide.className).toBe('kq-compass-marker kqq-cm kqq-cm-obj kq-compass-label-second');
    expect(objective.classList.contains('kq-compass-label-second')).toBe(false);
    hud.setHeading(135);
    expect([guide.dataset.side, objective.dataset.side]).toEqual(['l', 'l']);
    expect(guide.style.left).toBe(objective.style.left);
    expect(guide.classList.contains('kq-compass-label-second')).toBe(true);
  });

  it('keeps the tracked target visible near the edge of a wide compass', () => {
    const hud = new Hud();
    hud.setHeading(0);
    hud.setMarker('objective', 74, undefined, { kind: 'obj', edge: true, dist: 36 });
    hud.setMarker('side', 74, undefined, { kind: 'obj', dist: 36 });
    const el = hud.el as unknown as ElementStub;
    const objective = el.find((node) => node.dataset.marker === 'objective')!;
    const side = el.find((node) => node.dataset.marker === 'side')!;
    expect(objective.style.display).toBe('');
    expect(objective.dataset.side).toBeUndefined();
    expect(side.style.display).toBe('none');
    hud.setHeading(355);
    expect(objective.style.display).toBe('');
    expect(objective.dataset.side).toBe('r');
  });

  it('writes the marker classes only when its kind or row changes', () => {
    const hud = new Hud();
    hud.setMarker('guide', 25, undefined, { kind: 'obj', edge: true, labelRow: 2 });
    const guide = (hud.el as unknown as ElementStub).find((el) => el.dataset.marker === 'guide')!;
    let classes = guide.className;
    const writeClasses = vi.fn((value: string) => { classes = value; });
    Object.defineProperty(guide, 'className', { get: () => classes, set: writeClasses });
    hud.setMarker('guide', 25, undefined, { kind: 'obj', edge: true, labelRow: 2 });
    hud.setMarker('guide', 35, undefined, { kind: 'obj', edge: true, labelRow: 2 });
    expect(writeClasses).not.toHaveBeenCalled();
    hud.setMarker('guide', 35, undefined, { kind: 'ready', edge: true, labelRow: 2 });
    hud.setMarker('guide', 35, undefined, { kind: 'ready', edge: true });
    expect(writeClasses.mock.calls).toEqual([
      ['kq-compass-marker kqq-cm kqq-cm-ready kq-compass-label-second'],
      ['kq-compass-marker kqq-cm kqq-cm-ready'],
    ]);
  });
});

it('renders the saved ending action disabled on the first title, then enables it in the same menu', () => {
  const store = new GameStateStore(createInitialState());
  const save = new SaveManager(store, new MemoryStorage());
  store.mutable.systems.story = { ...createStorySlice(), chapter: 'enden', beat: 'e1' };
  save.save(ENDING_SLOT);
  save.autosave('ordinary', true);
  expect(endingTitleActions(save)).toEqual([]);
  store.mutable.systems.story.ending = 'museum';
  store.mutable.systems.story.finished = true;
  save.autosave('credits', true);
  const settings = titleHooks.openSettings;
  titleHooks.openSettings = () => {};
  try {
    const title = new TitleScreen({
      save, onStart: () => {}, onLicences: () => {}, confirm: async () => false, extraActions: () => endingTitleActions(save),
    });
    const el = title.el as unknown as ElementStub;
    const extras = el.find((node) => node.classList.contains('kq-title-extras'))!;
    const replay = () => extras.find((node) => node.attributes.get('data-testid') === 'title-ending-again');
    expect(extras.classList.contains('kq-hidden')).toBe(false);
    expect(replay()?.disabled).toBe(true);
    title.setReady();
    expect(extras.classList.contains('kq-hidden')).toBe(false);
    expect(replay()?.disabled).toBe(false);
  } finally {
    titleHooks.openSettings = settings;
  }
  expect(endingTitleActions(save)[0]?.run()).toBe(true);
  expect(store.state.systems.story).toMatchObject({ ending: null, finished: false });
});

it.each([true, false])('uses the touch HUD on a 667 × 375 viewport with a coarse pointer: %s', (coarse) => {
  vi.stubGlobal('window', { innerWidth: 667, innerHeight: 375, addEventListener() {} });
  vi.stubGlobal('MutationObserver', class { observe(): void {} });
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: coarse && query === '(pointer: coarse)' }));
  const input = { touchMode: false, releaseVirtual() {}, takeMouse() {} };
  const controls = new TouchControls({
    input: input as TouchDeps['input'],
    settings: new SettingsStore(new MemoryStorage()),
    hud: new Hud(),
    events: new EventBus(),
    root: root as unknown as HTMLElement,
    openPause: () => {},
    dismissNoticeAt: () => {},
    canFly: () => false,
    flying: () => false,
    measuring: () => false,
  });
  controls.setPlaying(true);
  expect(input.touchMode).toBe(coarse);
  expect(root.attributes.has('data-kq-touch')).toBe(coarse);
  expect(root.attributes.has('data-kq-rotate')).toBe(false);
});

it.each([false, true])('shows the throw hint on the first pickup during a cut tip and dialogue (touch: %s)', (touchMode) => {
  const events = new EventBus();
  const state = new GameStateStore(createInitialState());
  const progression = state.mutable.systems.progression = createProgressionSlice();
  const autosave = vi.fn();
  const hud = new Hud();
  const toast = vi.fn();
  const muted = new Set<string>();
  const ctx = {
    events, state, save: { autosave }, scene: new Scene(),
    era: { current: 'today' },
    input: {
      enabled: true, muted, touchMode, bindings: { throw: ['KeyF'] },
      wasPressed: () => false, wasCancelled: () => false,
    },
    ui: { hud, toast, modals: { count: 0 } }, player: {},
    quality: { level: 'high', listeners: [] }, world: { nature: {} },
    settings: { state: { reducedMotion: false } },
  } as unknown as GameContext;
  forage.init(ctx);
  try {
    const hint = (hud.el as unknown as ElementStub).find((el) => el.attributes.get('data-testid') === 'first-throw-hint')!;
    const pickup = (total: number) => {
      progression.inventory['item.kastanie'] = total;
      events.emit('item:pickup', { item: 'item.kastanie', count: 1, total, reason: 'loot' });
    };
    events.emit('equip:change', { slot: 'weapon', item: 'item.stab.esche' });
    for (let i = 0; i < 151; i++) forage.update(1 / 60);
    expect(toast).toHaveBeenCalledWith(expect.stringContaining(touchMode ? 'Hieb antippen' : 'Mit dem Stab'), 7000);
    events.emit('dialogue:active', { speaker: 'imhoff' });
    muted.add('throw');
    expect(hint.attributes.has('hidden')).toBe(true);
    pickup(1);
    expect(hint).toMatchObject({
      hidden: false,
      textContent: expect.stringContaining(touchMode ? 'Tippe auf die Kastanie' : 'F drücken'),
    });
    expect(state.state.systems.forage?.hints).toEqual(['cut', 'throw']);
    for (let i = 0; i < 421; i++) forage.update(1 / 60);
    expect(hint).toHaveProperty('hidden', true);
    pickup(2);
    expect(hint).toHaveProperty('hidden', true);
    expect(autosave).toHaveBeenCalledTimes(2);
  } finally {
    forage.dispose();
  }
});
