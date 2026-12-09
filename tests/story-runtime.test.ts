import { readFileSync, writeFileSync } from 'node:fs';
import { Group, PerspectiveCamera, Scene } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import codexPack from '../content/packs/codex.pack.json';
import k1Pack from '../content/packs/kapitel-1.pack.json';
import k2Pack from '../content/packs/kapitel-2.pack.json';
import k3Pack from '../content/packs/kapitel-3.pack.json';
import k4Pack from '../content/packs/kapitel-4.pack.json';
import endingPack from '../content/packs/enden.pack.json';
import quarryStory from '../content/story/04-kapitel-4.story.json';
import tourPack from '../content/packs/tour.pack.json';
import { ContentDB } from '../src/content/db';
import type { ContentPack } from '../src/content/types';
import type { GameContext } from '../src/core/context';
import type { KqHooks } from '../src/debug/hooks';
import { ERA_INFO, type Era } from '../src/core/era';
import { EventBus } from '../src/core/events';
import { MemoryStorage, SAVE_KEY, SaveManager } from '../src/core/save';
import { createInitialState, deserializeState, GameStateStore, type GameState } from '../src/core/state';
import { Player } from '../src/player/player';
import { STANCES } from '../src/player/stance';
import { createDeer, stepDeerHerd, type Deer } from '../src/systems/animals/deer';
import { toRequest } from '../src/systems/animals/types';
import barks from '../src/systems/barks';
import { COAT_REACH, LIESE, toWorld } from '../src/systems/bleiche/layout';
import chronik from '../src/systems/chronik';
import court from '../src/systems/court';
import type { QuestProgress } from '../src/rpg/types';
import progressionSystem from '../src/systems/progression';
import { createProgressionSlice, ProgressionCore } from '../src/systems/progression/logic';
import { SHIFT_DURATION, SHIFT_DURATION_REDUCED, SHIFT_MID, SHIFT_MID_REDUCED } from '../src/systems/fx/shift/timeline';
import { arrivalSpot } from '../src/systems/quelle/layout';
import { answer, availableTopics, talkLines } from '../src/systems/npc/logic';
import quests from '../src/systems/quests';
import forage, { cutHintText } from '../src/systems/forage';
import { itemDef } from '../src/rpg/items';
import { loadBundledQuests } from '../src/systems/quests/data';
import { loadBundledStories } from '../src/systems/story/stories';
import { createQuestSlice, need, turninOf } from '../src/systems/quests/logic';
import story from '../src/systems/story';
import { ENDING_SLOT } from '../src/systems/story/title/actions';
import { createStorySlice, staysAtHandover } from '../src/systems/story/engine';
import { newMeter } from '../src/systems/story/meters';
import { HOME } from '../src/systems/story/hub/home';
import { ObjectiveView } from '../src/systems/story/objectives';
import { CardDirector } from '../src/ui/cards';
import { Waymark } from '../src/ui/waymark';
import { pauseHooks } from '../src/ui/menus';
import { pausePages } from '../src/ui/pause-pages';
import walk from '../src/systems/walk';
import { CAMPAIGN_WALKS } from '../src/systems/walk/campaign';
import { t, tInput } from '../src/i18n';
import { PlanQuery } from '../src/systems/interiors/collide';
import { cataloguePlan } from './interiors-runtime-fixture';
import { runMarkedCampaign } from './marked-campaign';

const noop = () => {};

class Element {
  readonly isConnected = true;
  private parent: Element | null = null;
  readonly children: Element[] = [];
  readonly attributes = new Map<string, string>();
  readonly listeners = new Map<string, () => unknown>();
  private readonly classes = new Set<string>();
  readonly classList = {
    add: (...tokens: string[]) => tokens.forEach((token) => this.classes.add(token)),
    remove: (...tokens: string[]) => tokens.forEach((token) => this.classes.delete(token)),
    contains: (token: string) => this.classes.has(token),
    toggle: (token: string, force = !this.classes.has(token)) => {
      if (force) this.classes.add(token);
      else this.classes.delete(token);
      return force;
    },
  };
  readonly style = { setProperty: noop };
  readonly dataset = {};
  readonly content = { firstElementChild: this };
  text = '';
  getContext() { return null; }
  get childElementCount(): number { return this.children.length; }
  get firstElementChild(): Element | null { return this.children[0] ?? null; }
  get textContent(): string { return this.text + this.children.map((child) => child.textContent).join(''); }
  set textContent(value: string) { this.text = value; }

  byTestId(id: string): Element | undefined {
    if (this.attributes.get('data-testid') === id) return this;
    for (const child of this.children) {
      const match = child instanceof Element ? child.byTestId(id) : undefined;
      if (match) return match;
    }
  }

  addEventListener(event: string, listener: () => unknown): void { this.listeners.set(event, listener); }
  setAttribute(name: string, value: string): void { this.attributes.set(name, value); }
  removeAttribute(name: string): void { this.attributes.delete(name); }
  append(...children: Element[]): void {
    for (const child of children) {
      child.remove();
      child.parent = this;
      this.children.push(child);
    }
  }
  appendChild(child: Element): void { this.append(child); }
  prepend(child: Element): void { this.children.unshift(child); }
  replaceChildren(...children: Element[]): void { this.children.splice(0, this.children.length, ...children); }
  querySelector(selector?: string): Element | null {
    return selector === '.kqs-b-needle' ? this.needle : null;
  }
  private get needle() {
    let needle = this.children.find((child) => child instanceof Element && child.attributes.has('data-needle'));
    if (!needle) {
      needle = new Element();
      needle.setAttribute('data-needle', '');
      this.children.push(needle);
    }
    return needle;
  }
  remove(): void {
    const siblings = this.parent?.children;
    const i = siblings?.indexOf(this) ?? -1;
    if (i >= 0) siblings!.splice(i, 1);
    this.parent = null;
  }
}

// A boot always creates fresh game state. ContentDB is a read-only index of the fixture packs.
const contentByOptions = new Map<string, ContentDB>();

function storyContent(campaign: boolean, withChronik: boolean, withK3: boolean): ContentDB {
  const key = campaign ? 'campaign' : `${withChronik}/${withK3}`;
  const existing = contentByOptions.get(key);
  if (existing) return existing;
  const content = campaign ? new ContentDB(Object.entries(import.meta.glob<ContentPack>('/content/packs/*.pack.json', { eager: true, import: 'default' }))
    .map(([file, pack]) => ({ file, pack }))) : new ContentDB([
    { file: 'tour.pack.json', pack: tourPack as ContentPack },
    { file: 'codex.pack.json', pack: codexPack as ContentPack },
    { file: 'kapitel-2.pack.json', pack: k2Pack as ContentPack },
    { file: 'kapitel-4.pack.json', pack: k4Pack as ContentPack },
    ...(withChronik ? [{ file: 'kapitel-1.pack.json', pack: k1Pack as ContentPack }] : []),
    ...(withK3 ? [{ file: 'kapitel-3.pack.json', pack: k3Pack as ContentPack }] : []),
  ]);
  contentByOptions.set(key, content);
  return content;
}

async function boot(initial: GameState, { withFx = false, reducedMotion = false, withChronik = false, withCourt = false, campaign = false, measureLevels = false, withK3 = false, storage = new MemoryStorage() } = {}) {
  vi.stubGlobal('Node', Element);
  vi.stubGlobal('document', { createElement: () => new Element(), createTextNode: (text: string) => Object.assign(new Element(), { text }), querySelector: () => null, querySelectorAll: () => [], addEventListener: noop, removeEventListener: noop, body: new Element(), documentElement: { hasAttribute: () => true } });
  vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 720, addEventListener: noop, removeEventListener: noop, setInterval: noop, setTimeout: noop, clearTimeout: noop, clearInterval: noop });
  vi.stubGlobal('requestAnimationFrame', noop);
  vi.stubGlobal('fetch', undefined);
  vi.stubGlobal('CSS', { escape: (text: string) => text });
  const events = new EventBus();
  const state = new GameStateStore(initial);
  const save = new SaveManager(state, storage, events, () => 0);
  const loaded = campaign && save.load();
  const era = {
    current: state.state.era,
    get info() { return ERA_INFO[this.current]; },
    set(to: Era) {
      const from = this.current;
      if (from === to) return;
      this.current = state.mutable.era = to;
      events.emit('era:change', { from, to });
    },
  };
  const player = {
    position: loaded ? { x: state.state.player.x, y: state.state.player.y, z: state.state.player.z } : { x: 1300, y: 0, z: -1490 },
    yaw: loaded ? state.state.player.yaw : 0,
    frozen: false,
    stance: loaded ? state.state.player.stance : 'stand' as string,
    setStance(stance: string) { this.stance = stance; },
    stats: { lanternLit: false, speed: 0 },
    teleport(x: number, z: number) { Object.assign(this.position, { x, z }); },
    writeState(target: GameState['player']) { Object.assign(target, this.position, { yaw: this.yaw, stance: this.stance }); },
  };
  if (campaign) save.capturePlayer = (pose) => player.writeState(pose);
  let shiftPressed = false;
  let shiftHeld = false;
  let interactPressed = false;
  let listenHeld = false;
  const storyLayer = new Element();
  const questBannerDock = new Element();
  const modalLayer = new Element();
  let modal: Element | null = null;
  const prompt = vi.fn();
  const confirm = vi.fn(async () => true);
  const pauseReasons = new Set<string>();
  const loop = { manual: true, time: 0 };
  const ctx = {
    events, state, save, era, player, scene: new Scene(), t,
    assets: { licences: async () => null },
    params: new URLSearchParams(campaign ? 'nofind&faststep' : ''),
    content: storyContent(campaign, withChronik, withK3),
    camera: new PerspectiveCamera(55),
    post: { uniforms: { uDesaturate: { value: 0 } } },
    renderer: { domElement: { height: 360 } },
    world: { scanMode: 0, setScanMode(mode: number) { this.scanMode = mode; }, collider: { enabled: false }, applyLook: noop, heightAt: () => 0, heightfield: { slopeDeg: () => 0 }, surfaceAt: () => 'meadow', coverAt: () => 0, forest: { invalidate: noop, addClearing: noop, trunksNear: noop }, nature: { props: { addClearing: noop } } },
    people: { spawn: () => ({ root: new Group(), face: noop, setSpeed: noop, setVisible: noop, dispose: noop }) },
    tourCrowd: {},
    cinematic: { start: () => false, cameraOwner: null },
    data: { footprints: { buildings: [] } },
    audio: { ctx: null, bindVoiceEmitter: () => noop, createSource3D: () => null, bus: () => null, noise: () => null },
    ui: {
      layer: (id: string) => id === 'story' ? storyLayer : new Element(),
      hud: { el: new Element(), questBannerDock, questBannerVisible: noop, stack: vi.fn(), dock: noop, waymark: new Waymark(), acting: () => false,
        prompt, promptShown: () => {
          const last = prompt.mock.calls.findLast(([, , owner]) => owner === 'return-deadline');
          return last?.[0] ? { owner: last[2], key: last[0], text: last[1] } : null;
        }, promptVisible: (owner: string) => ctx.ui.hud.promptShown()?.owner === owner,
        show: noop, setEraLabel: noop, setMarker: campaign ? vi.fn() : noop, subtitle: noop, busy: noop },
      toast: noop, feedback: vi.fn(),
      modals: {
        get count() { return Number(!!modal); }, confirm, closeAll: () => { modal = null; modalLayer.replaceChildren(); },
        open: () => {
          const el = new Element();
          modalLayer.replaceChildren(el);
          modal = el;
          return { el, get open() { return modal === el; }, get closed() { return modal !== el; }, setBody: (children: Element[]) => el.replaceChildren(...children),
            close: () => { if (modal === el) { modal = null; modalLayer.replaceChildren(); } } };
        },
      },
      // The quest payout card has no DOM in this fixture: it never gets the slot (it counts game time).
      cards: { soft: noop, hold: noop, modal: noop, claim: (token: string) => token !== 'reward' && !campaign, release: noop, held: false },
    },
    input: {
      releaseLock: noop, wasCancelled: () => false, bindings: { crouch: ['KeyC'] },
      consumePress: () => { const edge = interactPressed; interactPressed = false; return edge; },
      wasPressed: (key: string) => key === 'shift' ? shiftPressed : key === 'listen' && interactPressed,
      isDown: (key: string) => key === 'shift' ? shiftHeld : key === 'listen' && listenHeld,
    },
    settings: { state: { reducedMotion } },
    loop,
    pause: { paused: false, reasons: pauseReasons },
    systems: { get: (id: string) => (id === 'fx' && withFx) || (id === 'chronik' && withChronik) },
  } as unknown as GameContext;
  const progressionLayer = new Element();
  const levels: { level: string; seconds: number; held: boolean }[] = [];
  if (measureLevels) {
    Object.assign(ctx.ui.hud, { noticeDock: new Element(), promptOwner: () => null, promptFree: () => true, inAction: false, showToast: noop, holdToast: noop, closeToast: noop });
    const cards = new CardDirector(ctx.ui.hud, ctx.ui.modals);
    cards.extraHold = () => !!storyLayer.byTestId('story-card');
    const layer = ctx.ui.layer.bind(ctx.ui);
    Object.assign(ctx.ui, {
      cards, layer: (id: string) => id === 'progression' ? progressionLayer : layer(id),
      toast: cards.enqueueToast.bind(cards),
    });
    progressionSystem.init(ctx);
  }
  // Stand in for the NPC renderer while keeping the authored placement events and real quest offers.
  events.on('npc:spawn', (placement) => {
    const npc = state.slice('npc', () => ({ placed: {}, said: [] }));
    npc.placed[placement.npc] = { ...placement, era: placement.era ?? era.current };
  });
  if (withChronik) await chronik.init(ctx);
  await story.init(ctx);
  if (withCourt) court.init(ctx);
  return {
    prompt, ctx, events, state, save, levels, measureLevels, storage, era, player, confirm, storyLayer, questBannerDock, pauseReasons, modalLayer,
    initQuests() {
      quests.init(ctx);
      if (window.kq) quests.attachDebug(window.kq);
    },
    dialogue() {
      window.kq = {} as KqHooks;
      story.attachDebug(window.kq);
      quests.attachDebug(window.kq);
      if (measureLevels) progressionSystem.attachDebug(window.kq);
      return window.kq.story!;
    },
    start: () => events.emit('game:start', { resumed: false }),
    tick(dt = 1 / 60) {
      if (campaign) walk.update(dt);
      if (withChronik) chronik.update(dt, ctx);
      story.update(dt);
      quests.update(dt);
      if (withCourt) court.update(dt);
      if (measureLevels) {
        loop.time += dt;
        progressionSystem.update(dt);
        ctx.ui.cards.tick(dt);
        const card = progressionLayer.byTestId('level-card');
        const level = card?.attributes.get('aria-label');
        if (card && level && levels.at(-1)?.level !== level) {
          levels.push({ level, seconds: ctx.loop.time, held: card.classList.contains('kqp-held') });
        }
      }
      if (withChronik) chronik.frame(dt, ctx);
      interactPressed = shiftPressed = false;
    },
    pressInteract() { interactPressed = true; },
    holdListen(held: boolean) { listenHeld = held; },
    pressShift() { shiftPressed = true; },
    holdShift(held: boolean) { shiftHeld = held; },
  };
}

export type CampaignGame = Awaited<ReturnType<typeof boot>>;

function installVisitor(game: CampaignGame): Player {
  const player = new Player({
    heightAt: () => 0, collide: (px, pz) => ({ x: px, z: pz, hit: false }), waterDepth: () => -Infinity,
    bounds: () => ({ x0: 0, x1: 2000, z0: -2000, z1: 2000 }),
    coverAt: () => 0, surfaceAt: () => 'meadow', canFly: () => false,
  }, game.ctx.input, game.events);
  Object.assign(game.ctx, { player });
  return player;
}

it('plays an approaching tour remark only once and only in its authored beat', async () => {
  const game = await boot(createInitialState());
  const seen: string[] = [];
  game.events.on('dialogue:say', ({ id }) => { if (id?.includes('.t.walk.')) seen.push(id); });
  const debug = game.dialogue();
  debug.goto('tour', 't9');
  const remark = { npc: 'imhoff', id: 'solld.t.walk.hang-kastanien' };
  const spring = { npc: 'imhoff', id: 'solld.t.walk.quelle-fund' };
  game.events.emit('walk:remark', spring);
  game.events.emit('walk:remark', remark);
  game.events.emit('walk:remark', remark);
  expect(seen).toEqual([remark.id]);
  expect(game.state.state.systems.story!.said).toContain(remark.id);
  debug.goto('tour', 't14');
  game.events.emit('walk:remark', spring);
  expect(seen).toEqual([remark.id, spring.id]);
});

it('links the Weiher look-back, the brook and the arrival to the real tour places', async () => {
  const game = await boot(createInitialState(), { withChronik: true });
  const player = installVisitor(game);
  const radio = game.dialogue();
  const unlocked = vi.fn();
  const toast = vi.fn();
  Object.assign(game.ctx.ui, { toast });
  game.events.on('codex:unlocked', unlocked);
  radio.goto('tour', 't14');
  player.teleport(944, -850);
  player.yaw = -Math.PI / 2;
  game.events.emit('walk:remark', { npc: 'imhoff', id: 'imhoff.t.walk.quelle-weiher' });
  game.tick(0.1);
  expect(unlocked).not.toHaveBeenCalled();
  player.yaw = Math.PI / 2;
  game.tick(0.1);
  expect(unlocked.mock.calls).toEqual([[{ factId: 'rm.08', noXp: true }]]);
  expect(radio.state().beat).toBe('t14');

  player.teleport(1013.9, -867.5);
  player.yaw = Math.PI;
  game.events.emit('walk:remark', { npc: 'imhoff', id: 'mats.t.walk.quelle-wasser' });
  game.tick(0.1);
  expect(toast.mock.calls.map(([text]) => text)).not.toContain('Hier fließt der Karlsbergbach zum Weiher hinab.');
  player.yaw = Math.atan2(1013.9 - 1039, -867.5 + 849);
  game.tick(0.1);
  expect(toast.mock.calls.map(([text]) => text)).toContain('Hier fließt der Karlsbergbach zum Weiher hinab.');

  game.events.emit('npc:arrived', { npc: 'imhoff', route: 'p-fuehrung', at: 'quelle', skipped: false });
  game.tick(0.1);
  radio.flush();
  expect(radio.state().beat).toBe('t15');
  expect(unlocked.mock.calls).toEqual([[{ factId: 'rm.08', noXp: true }], [{ factId: 'cx.41', noXp: true }]]);
});

it('finishes the Abschied card before speaking the actual automatic quest turn-in', async () => {
  const clue = 'clue.k2.abschied';
  const quest = 'q.k2.warnung';
  const initial = createInitialState();
  initial.era = '1793-02';
  initial.inventory.clues = ['clue.k2.warnung'];
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_6' };
  initial.systems.quests = { ...createQuestSlice(), tracked: [quest], quests: {
    [quest]: { state: 'active', counts: { hof: 1, tuer: 1, abschied: 0 }, t: 0 },
  } };
  const game = await boot(initial, { withChronik: true });
  const cards = new CardDirector(game.ctx.ui.hud, game.ctx.ui.modals);
  Object.assign(game.ctx.ui, { cards });
  game.initQuests();
  const dbg = game.dialogue();
  chronik.frame(0, game.ctx);
  const eventOrder: string[] = [];
  game.events.on('clue:found', ({ id }) => { if (id === clue) eventOrder.push('found'); });
  game.events.on('dialogue:say', ({ text }) => { if (text.startsWith('Ein kleines Jagdmesser')) eventOrder.push('turn-in'); });
  const openModal = game.ctx.ui.modals.open.bind(game.ctx.ui.modals);
  const open = vi.spyOn(game.ctx.ui.modals, 'open').mockImplementation((opts) => {
    eventOrder.push('card');
    return openModal(opts);
  });
  cards.hold('door-fade', true);
  expect(window.kq!.chronik!.examine(clue)).toBe(true);
  window.kq!.chronik!.skipEcho();
  game.tick();
  expect(eventOrder).toEqual(['found', 'turn-in']);
  expect(cards.pending).toBe(1);
  expect(dbg.state().dialogue?.text ?? '').not.toContain('Ein kleines Jagdmesser');

  cards.hold('door-fade', false);
  cards.tick(0.35);
  expect(eventOrder).toEqual(['found', 'turn-in', 'card']);
  expect(dbg.state().dialogue?.text ?? '').not.toContain('Ein kleines Jagdmesser');
  open.mock.results[0]!.value.close();
  for (let i = 0; i < 80 && !dbg.state().dialogue?.text.startsWith('Ein kleines Jagdmesser'); i++) {
    dbg.finishTyping();
    game.tick(0.25);
  }
  expect(dbg.state().dialogue?.text).toContain('Ein kleines Jagdmesser');
});

it('keeps the Abschied turn-in thanks whole after the page while a backlog may drop the history line', async () => {
  // Train 25: #209 holds a clue's turn-in until its page closes; #210 lets optional lines yield to a
  // backlog. The quest giver's thanks is required, so it waits out the page and plays whole.
  const clue = 'clue.k2.abschied';
  const quest = 'q.k2.warnung';
  const thanks = 'Ein kleines Jagdmesser. Mehr hat er nicht selbst mitgenommen. Die Galerie lässt er einem Maler.';
  const history = 'Der Herzog hielt die Nachricht zuerst';
  const initial = createInitialState();
  initial.era = '1793-02';
  initial.inventory.clues = ['clue.k2.warnung'];
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_6' };
  initial.systems.quests = { ...createQuestSlice(), tracked: [quest], quests: {
    [quest]: { state: 'active', counts: { hof: 1, tuer: 1, abschied: 0 }, t: 0 },
  } };
  const game = await boot(initial, { withChronik: true });
  const cards = new CardDirector(game.ctx.ui.hud, game.ctx.ui.modals);
  Object.assign(game.ctx.ui, { cards });
  game.initQuests();
  const dbg = game.dialogue();
  chronik.frame(0, game.ctx);
  const said: { text: string; history?: boolean }[] = [];
  game.events.on('dialogue:say', (p) => said.push(p));
  const openModal = game.ctx.ui.modals.open.bind(game.ctx.ui.modals);
  const open = vi.spyOn(game.ctx.ui.modals, 'open').mockImplementation((opts) => openModal(opts));
  cards.hold('door-fade', true);
  expect(window.kq!.chronik!.examine(clue)).toBe(true);
  window.kq!.chronik!.skipEcho();
  game.tick();
  expect(said.find((p) => p.text === thanks)?.history).toBeUndefined();
  expect(said.find((p) => p.text.startsWith(history))?.history).toBe(true);
  // Talk backs up under the page: three optional remarks queue behind the turn-in.
  for (const text of ['Erste Randbemerkung.', 'Zweite Randbemerkung.', 'Dritte Randbemerkung.']) {
    game.events.emit('dialogue:say', { speaker: 'marlene', text, ms: 1500, priority: 'low' });
  }
  game.tick();
  cards.hold('door-fade', false);
  cards.tick(0.35);
  expect(open).toHaveBeenCalledTimes(1);
  for (let i = 0; i < 8; i++) game.tick(0.25);
  expect(dbg.state().dialogue?.text ?? '').not.toBe(thanks);
  open.mock.results[0]!.value.close();
  const presented: string[] = [];
  for (let i = 0; i < 80 && dbg.state().dialogue?.text !== thanks; i++) {
    const text = dbg.state().dialogue?.text;
    if (text && presented.at(-1) !== text) presented.push(text);
    dbg.finishTyping();
    game.tick(0.25);
  }
  expect(dbg.state().dialogue?.text).toBe(thanks);
  expect(presented.some((text) => text.startsWith(history))).toBe(false);
  dbg.finishTyping();
  game.tick(0.5);
  expect(dbg.state().dialogue?.text).toBe(thanks);
});

it.each([false, true])('teaches the Karlslust sneak when the final Irrlicht falls (touch %s)', async (touchMode) => {
  const initial = createInitialState();
  initial.era = '1789';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_10' };
  const quest = 'q.k1.karlslust';
  initial.systems.quests = { ...createQuestSlice(), tracked: [quest], quests: {
    [quest]: { state: 'active', counts: { terrasse: 1, rund: 1, baeren: 0, lichter: 4 }, t: 0 },
  } };
  const game = await boot(initial, { withChronik: true, reducedMotion: true });
  Object.assign(game.ctx.input, { touchMode });
  const hud = { inAction: true, receiptBlocked: false, showToast: vi.fn(), holdToast: vi.fn(), closeToast: vi.fn() };
  const cards = new CardDirector(hud, game.ctx.ui.modals);
  Object.assign(game.ctx.ui, { cards, toast: cards.enqueueToast.bind(cards) });
  const threat = vi.fn();
  game.events.on('threat:configure', (p) => { if (p.kind === 'pack' && p.active) threat(); });
  game.initQuests();
  const dialogue = game.dialogue();
  game.events.emit('game:start', { resumed: true });
  game.events.emit('clue:grant', { id: 'clue.k1.baerenkaesten' });
  game.tick();
  expect(dialogue.state().beat).toBe('k1_11');
  cards.tick(0.1);
  expect(hud.showToast).not.toHaveBeenCalled();
  game.player.teleport(1852, 248);
  game.events.emit('enemy:killed', {
    id: 'last-light', group: 'q.k1.karlslust.lichter', quest, objective: 'lichter', kind: 'irrlicht',
    by: 'light', era: '1789', boss: false, x: 1852, z: 248,
  });
  game.tick();
  expect(game.state.state.systems.quests?.quests[quest]?.counts.lichter).toBe(5);
  cards.dialogueOpen = () => dialogue.state().dialogue !== null;
  for (let i = 0; i < 36; i++) {
    game.tick(0.1);
    cards.tick(0.1);
  }
  expect(threat).not.toHaveBeenCalled();
  expect(hud.showToast).toHaveBeenCalledWith(touchMode
    ? 'Ducken antippen, Hinlegen antippen, Laterne ausschalten. Wasser verwischt die Spur.'
    : 'Schleichen (C), hinlegen (X), Laterne löschen (L). Wasser verwischt die Spur.', 'receipt');
});

it.each([
  ['q.k1.kleider', 'k1_0b', {}, COAT_REACH.x, COAT_REACH.z],
  ['q.k1.brief', 'k1_0b', { papier: 1 }, 1230, -930],
  ['q.k1.ankunft', 'k1_1', { wechsel: 1, wache: 1 }, 1218, -1100],
  ['q.k1.registratur', 'k1_2', { rechenbrett: 1, kaufbrief: 1, heft: 1, briefe: 6 }, 1225, -1130],
] as const)('presents the chapter-one payout at the first free slot and spaces its next banner (%s)', async (id, step, counts, x, z) => {
  const initial = createInitialState();
  initial.era = '1789';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: step };
  initial.systems.quests = { ...createQuestSlice(), tracked: [id], quests: {
    [id]: { state: id === 'q.k1.registratur' ? 'ready' : 'active', counts: { ...counts }, t: 0 },
  } };
  const game = await boot(initial, { withChronik: true, reducedMotion: true });
  const dialogue = game.dialogue();
  const hud = { inAction: false, showToast: noop, holdToast: noop, closeToast: noop };
  const cards = new CardDirector(hud, game.ctx.ui.modals);
  cards.dialogueOpen = () => dialogue.state().dialogue !== null;
  Object.assign(game.ctx.ui, { cards });
  const dock = new Element();
  Object.assign(game.ctx.ui.hud, { noticeDock: dock });
  const player = installVisitor(game);  player.teleport(x, z);
  game.initQuests();
  game.events.emit('game:start', { resumed: true });
  for (let frame = 0; frame < 250; frame++) {
    // Let any entry lines or cards drain before the player finishes this objective.
    game.tick(0.1);
    cards.tick(0.1);
  }
  expect(game.state.state.systems.quests?.quests[id]?.state).not.toBe('done');
  const takeClue = (clue: string) => {
    game.state.mutable.inventory.clues.push(clue);
    game.events.emit('clue:found', { id: clue, kind: 'text' });
  };
  const completions = {
    'q.k1.kleider': () => takeClue('clue.k1.rock'),
    'q.k1.brief': () => takeClue('clue.k1.brief'),
    'q.k1.ankunft': () => takeClue('clue.k1.fluegel'),
    'q.k1.registratur': () => game.events.emit('quest:turnin', { id: 'q.k1.registratur', npc: 'soll' }),
  };
  cards.enqueueToast('Laufschritt', 2600);
  cards.tick(0.1);
  cards.enqueueToast('Durchfahrt', 2600);
  completions[id]();
  let shown = -1;
  let next = -1;
  let visibleFor = 0;
  let accepted = false;
  const offered = id === 'q.k1.ankunft' ? ['q.k1.registratur', 'soll'] as const
    : id === 'q.k1.registratur' ? ['q.k1.lohn', 'hanne'] as const : null;
  for (let frame = 0; frame < 350; frame++) {
    const clock = frame * 0.1;
    player.update(0.1);
    game.tick(0.1);
    cards.tick(0.1);
    if (offered && !accepted && game.state.state.systems.quests?.quests[offered[0]]?.state === 'offered') {
      game.events.emit('quest:accept', { id: offered[0], npc: offered[1] });
      accepted = true;
    }
    const notice = dock.byTestId('quest-reward');
    if (cards.showing === 'reward' && notice && !(notice as unknown as HTMLElement).hidden) {
      if (shown < 0) shown = clock;
      visibleFor += 0.1;
      // Leaving the pickup or conversation behind must leave the notice readable.
      if (visibleFor >= 1.3 && visibleFor < 1.4) player.teleport(x + 5, z);
    }
    if (shown >= 0 && next < 0 && cards.showing === 'quest-banner') next = clock;
  }
  expect(game.state.state.systems.quests?.quests[id]?.state).toBe('done');
  const result = JSON.stringify({ shown, visibleFor, next, reason: cards.holdReasons() });
  expect(shown, result).toBeGreaterThanOrEqual(0);
  expect(shown, result).toBeLessThanOrEqual(3.2);
  expect(visibleFor, result).toBeGreaterThanOrEqual(5);
  // A fast visitor completes the next first step before its queued banner can show.
  if (id === 'q.k1.kleider' || id === 'q.k1.ankunft') expect(next, result).toBe(-1);
  else if (id !== 'q.k1.brief') expect(next - shown, result).toBeGreaterThanOrEqual(5);
});

it('names the west door on the quest marker for Soll', async () => {
  const initial = createInitialState();
  initial.era = '1789';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_2' };
  const id = 'q.k1.registratur';
  initial.systems.quests = { ...createQuestSlice(), quests: { [id]: { state: 'offered', counts: {}, t: 0 } } };
  const game = await boot(initial, { withChronik: true, reducedMotion: true });
  const radio = game.dialogue();
  game.initQuests();
  game.events.emit('game:start', { resumed: true });
  game.player.teleport(1212, -1166);
  game.tick(0.25);
  quests.frame(0.25);
  expect(game.ctx.ui.hud.questLead?.label).toBe(radio.state().objective?.text);
  expect(game.ctx.ui.hud.questLead?.label).toContain('Westtür');
});

it('drops the pending Zu Fuß banner when the quest completes before it can show', async () => {
  const initial = createInitialState();
  initial.era = '1789';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0c' };
  const game = await boot(initial, { withChronik: true, reducedMotion: true });
  const hud = { inAction: false, showToast: noop, holdToast: noop, closeToast: noop };
  const cards = new CardDirector(hud, game.ctx.ui.modals);
  const dock = new Element();
  Object.assign(game.ctx.ui, { cards });
  Object.assign(game.ctx.ui.hud, { noticeDock: dock });
  game.initQuests();
  cards.hold('test', true);
  const id = 'q.k1.ankunft';
  game.events.emit('quest:command', { op: 'start', id });
  game.events.emit('court:admitted', { watcher: 'gardist-tor' });
  game.events.emit('echo:end', { id: 'clue.k1.wache' });
  game.events.emit('clue:found', { id: 'clue.k1.fluegel', kind: 'text' });
  expect(game.state.state.systems.quests?.quests[id]?.state).toBe('done');
  cards.hold('test', false);
  const seen: string[] = [];
  for (let frame = 0; frame < 500; frame++) {
    game.tick(0.1);
    cards.tick(0.1);
    const banner = game.questBannerDock.byTestId('quest-banner');
    if (banner && !seen.includes(banner.textContent)) seen.push(banner.textContent);
  }
  expect(seen, JSON.stringify({ reasons: cards.holdReasons(), slot: cards.showing, reward: dock.textContent,
    radio: game.dialogue().state().dialogue })).toEqual([]);
});

it('gives the trough approach a turn before its proximity handover', async () => {
  const game = await boot(createInitialState(), { reducedMotion: true });
  const radio = game.dialogue();
  radio.goto('tour', 't16');
  game.player.teleport(1059.6, -833.8);
  const objectives: { text: string | null; tick: number }[] = [];
  let tick = 0;
  let finding = false;
  game.events.on('objective:set', ({ text }) => objectives.push({ text, tick }));
  for (tick = 0; tick < 240; tick++) {
    game.tick(0.1);
    if (!finding && game.state.state.flags['quelle.find'] === true) {
      finding = true;
      game.events.emit('quelle:find', { era: 'today' });
    }
  }
  const approach = objectives.find(({ text }) => text?.startsWith('Vorn an den Trog'));
  const handover = objectives.find(({ text }) => text === 'Laub zuhören');
  expect(approach).toBeDefined();
  expect(handover!.tick - approach!.tick).toBeGreaterThanOrEqual(6);
});

it('drops the delayed Registratur banner once its first step is complete', async () => {
  const initial = createInitialState();
  initial.era = '1789';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_2' };
  const game = await boot(initial, { withChronik: true, reducedMotion: true });
  let free = false;
  Object.assign(game.ctx.ui.cards, { claim: (slot: string) => slot === 'quest-banner' && free });
  game.initQuests();
  game.events.emit('game:start', { resumed: true });
  game.events.emit('quest:accept', { id: 'q.k1.registratur', npc: 'soll' });
  game.state.mutable.inventory.clues.push('clue.k1.rechenbrett');
  game.events.emit('clue:found', { id: 'clue.k1.rechenbrett', kind: 'text' });
  game.tick(0.1);
  free = true;
  game.tick(0.1);
  const dock = game.ctx.ui.hud.questBannerDock as unknown as Element;
  expect(dock.textContent).not.toContain('Der Kanzlist zählt');
  expect(dock.textContent).not.toContain('Das Rechenbrett lesen');
});

it('retires the deer objective as soon as the real photo event succeeds', async () => {
  const game = await boot(createInitialState(), { reducedMotion: true });
  const radio = game.dialogue();
  radio.goto('tour', 't10');
  for (let frame = 0; frame < 60; frame++) game.tick(0.1);
  expect(radio.state().objective?.id).toBe('tour.reh');
  game.events.emit('photo:good', { id: 'reh.ricke', stars: 2, state: 'graze' });
  game.tick(0.1);
  expect(radio.state().beat).toBe('t10');
  expect(radio.state().objective).toBeNull();
});

it('retires the tour arrival objective while the welcome is still playing', async () => {
  const game = await boot(createInitialState(), { reducedMotion: true });
  game.dialogue().goto('tour', 't1');
  game.player.teleport(540, -770);
  for (let frame = 0; frame < 70; frame++) game.tick(0.1);
  expect(game.dialogue().state().objective?.text).toBe('Zur Gruppe am Wanderparkplatz');
  game.player.teleport(524, -770);
  game.tick(0.1);
  expect(game.dialogue().state().beat).toBe('t1');
  expect(game.dialogue().state().objective).toBeNull();
});

// One scenario for every shipped quest definition. The tour has no quest payout of its own.
const completionBeat: Record<string, string> = {
  'q.k1.ankunft': 'k1_1', 'q.k1.kleider': 'k1_0b', 'q.k1.brief': 'k1_0b',
  'q.k1.registratur': 'k1_2', 'q.k1.lohn': 'k1_3', 'q.k1.zwinger': 'k1_5',
  'q.k1.karlslust': 'k1_16', 'q.k1.kasuar': 'k1_12', 'q.k1.festplaene': 'k1_5',
  'q.k1.hundenamen': 'k1_5',
  'q.k2.spur': 'k2_3', 'q.k2.wachbuch': 'k2_4', 'q.k2.warnung': 'k2_6',
  'q.k2.parforce': 'k2_12', 'q.k2.bodenbrett': 'k2_4', 'q.k2.lichter': 'k2_4', 'q.k2.kisten': 'k2_3',
  'q.k3.nachmittag': 'k3_1', 'q.k3.buch': 'k3_2', 'q.k3.strohmann': 'k3_2',
  'q.k3.festsaal': 'k3_6', 'q.k3.hunde': 'k3_8', 'q.k3.jaguar': 'k3_7',
  'q.k3.kabinett': 'k3_2', 'q.k3.lehnstuhl': 'k3_3',
  'q.k4.zettel': 'k4_1', 'q.k4.karren': 'k4_3', 'q.k4.baumagazin': 'k4_4',
  'q.k4.steinplatz': 'k4_7', 'q.k4.standpunkt': 'k4_10', 'q.k4.stellen': 'k4_13',
  'q.k4.zeichen': 'k4_8', 'q.k4.graeben': 'k4_8', 'q.k4.pacht': 'k4_8',
};
/**
 * Turn-ins that land in a climax beat. Not the Strohmann's (it ends k3_2) nor the Lehnstuhl's (in
 * k3_3): the way up the stair is no climax, so their payout and level card show within seconds,
 * before the Festsaal (train 31: they waited through the whole palace).
 */
const HELD_BY_CLIMAX = new Set(['q.k4.standpunkt', 'q.k4.stellen']);
const campaignQuests = loadBundledQuests().filter(({ data }) => !data.test)
  .flatMap(({ data }) => data.quests.map((quest) => ({ quest, chapter: data.chapter })));

it.each(campaignQuests.map((row) => ({ id: row.quest.id, ...row })))(
  'shows the shipped $id payout in its first free slot',
  async ({ id, quest, chapter }) => {
    const ti = turninOf(quest);
    const npc = ti !== 'auto' && 'npc' in ti ? ti.npc : null;
    const final = quest.objectives.filter((o) => !o.optional).at(-1)!;
    const initial = createInitialState();
    initial.era = final.where?.era ?? quest.era ?? 'today';
    initial.systems.story = { ...createStorySlice(), active: true, chapter, beat: completionBeat[id]! };
    initial.systems.quests = { ...createQuestSlice(), tracked: [id], quests: {
      [id]: {
        state: npc ? 'ready' : 'active',
        counts: Object.fromEntries(quest.objectives
          .filter((o) => !o.optional && (npc || o !== final))
          .map((o) => [o.id, need(o)])),
        t: 0,
      },
    } };
    expect(loadBundledStories().find(({ story }) => story.chapter === chapter)?.story.beats.some((b) => b.id === completionBeat[id])).toBe(true);
    // Keep already inspected objects in the journal so the same reaction is not fired twice.
    initial.inventory.clues = quest.objectives.filter((o) => o !== final && !o.optional && o.clue).map((o) => o.clue!);
    const game = await boot(initial, { withChronik: true, withK3: true, reducedMotion: true });
    const debug = game.dialogue();
    const hud = { inAction: false, showToast: noop, holdToast: noop, closeToast: noop };
    const cards = new CardDirector(hud, game.ctx.ui.modals);
    cards.dialogueOpen = () => debug.state().dialogue !== null;
    // A turn-in inside a climax beat (round 22) is held until the story leaves the beat: the story
    // still sets the mark each tick, and the test ends the climax once it has seen the hold.
    let storyClimax = false;
    let climaxOver = false;
    Object.defineProperty(cards, 'climax', { get: () => storyClimax && !climaxOver, set: (on: boolean) => { storyClimax = on; } });
    const dock = new Element();
    Object.assign(game.ctx.ui, { cards });
    Object.assign(game.ctx.ui.hud, { noticeDock: dock });
    const clue = final.clue ? game.ctx.content.clues.get(final.clue) : undefined;
    const place = final.where ?? final.place?.[0] ?? clue?.where;
    if (place) game.player.teleport(place.x, place.z);
    const complete = vi.fn();
    game.events.on('quest:completed', ({ id: finished }) => { if (finished === id) complete(); });
    game.initQuests();
    game.events.emit('game:start', { resumed: true });
    // Drive the real beat and its entry actions before the completion event. For NPC quests the
    // input boundary is the already-ready hand-in accepted by the NPC panel.
    chronik.frame(0, game.ctx);
    const tick = () => { game.tick(0.1); cards.tick(0.1); };
    if (final.type !== 'reach' || npc) for (let i = 0; i < 10 && !complete.mock.calls.length; i++) tick();
    if (npc) {
      cards.hold('talk', true);
      game.events.emit('quest:turnin', { id, npc });
      tick();
      expect(dock.byTestId('quest-reward')?.textContent ?? '').not.toContain(quest.title_de);
      cards.hold('talk', false);
    } else {
      switch (final.type) {
        case 'reach': tick(); break;
        case 'examine':
        case 'echo':
          game.state.mutable.inventory.clues.push(final.clue!);
          game.events.emit('clue:found', { id: final.clue!, kind: clue?.kind ?? 'text' });
          if (final.type === 'echo') game.events.emit('echo:end', { id: final.clue! });
          break;
        case 'collect':
          game.events.emit('item:pickup', { item: final.item!, count: need(final), total: need(final), id: `${id}.${final.id}.0` });
          break;
        case 'kill':
          for (let i = 0; i < need(final); i++) game.events.emit('enemy:killed', {
            id: `quest-final-enemy.${i}`, group: `${id}.${final.id}`, quest: id, objective: final.id,
            kind: final.spawn![0]!.kind, x: place!.x, z: place!.z, era: initial.era, boss: false, by: 'light',
          });
          break;
        case 'calm':
          game.events.emit('menagerie:calmed', { id: final.animal!, animal: 'jaguar' });
          break;
        case 'manual':
          expect(id).toBe('q.k1.kleider');
          game.state.mutable.inventory.clues.push('clue.k1.rock');
          game.events.emit('clue:found', { id: 'clue.k1.rock', kind: 'text' });
          tick();
          break;
        case 'event':
          if (final.event === 'era:change') {
            game.era.set('today');
          } else {
            expect(final.event).toBe('hunt:goal');
            game.events.emit('hunt:goal', { mode: 'drive', x: game.player.position.x, z: game.player.position.z });
          }
          break;
        default: throw new Error(`Unhandled completion ${final.type}`);
      }
    }
    let lastBlocker = 0;
    let first = -1;
    let visible = 0;
    let newBanner = Infinity;
    let heldInClimax = 0;
    for (let frame = 0; frame < 500; frame++) {
      const current = debug.state().dialogue;
      if (first < 0 && ((cards.climax && id !== 'q.k4.stellen') || (cards.rewardScreenHeld ?? cards.screenHeld) || cards.showing === 'quest-banner' || cards.showing === 'reward' || (id === 'q.k2.warnung' && current?.text === quest.turnin_lines?.[0]?.text))) lastBlocker = frame;
      // three seconds of the climax hold are enough to see it: then the beat is over
      if (cards.climax && ++heldInClimax >= 30) climaxOver = true;
      tick();
      const reward = dock.byTestId('quest-reward');
      if (reward?.textContent.includes(quest.title_de) && !(reward as unknown as HTMLElement).hidden) {
        if (id !== 'q.k4.stellen') expect(cards.climax, `${id}: no payout while its climax beat runs`).toBe(false);
        if (first < 0) first = frame;
        visible++;
      }
      if (first >= 0 && cards.showing === 'quest-banner') newBanner = Math.min(newBanner, frame);
      // A test-driven open clue page is read and closed by the player.
      if (cards.showing?.startsWith('clue:')) game.ctx.ui.modals.closeAll();
    }
    const delay = first < 0 ? Infinity : (first - lastBlocker + 1) / 10;
    if (process.env.KQ_PAYOUT_REPORT) console.log(`PAYOUT ${id} ${delay.toFixed(1)}`);
    expect(complete, JSON.stringify(debug.state())).toHaveBeenCalledTimes(1);
    // handed in where a climax beat runs or begins: held first, then shown whole
    expect(heldInClimax > 0, `${id}: held by a climax beat`).toBe(HELD_BY_CLIMAX.has(id));
    expect(delay).toBeLessThanOrEqual(3);
    expect(visible / 10).toBeGreaterThanOrEqual(5);
    expect((newBanner - first) / 10).toBeGreaterThanOrEqual(5);
  },
);

it.each([
  ['q.k1.lohn', { soll: 1, zeichen: 1 }, 'k1', 'k1_3', '1789', 1300, -1254, false, 'Schuldbuch bezwingen · Bannlicht (J) · oder nach seinem Hieb'],
  ['q.k1.karlslust', { terrasse: 1, rund: 1, baeren: 1 }, 'k1', 'k1_11', '1789', 1852, 248, true, 'Irrlichter bannen · erst Bannlicht antippen'],
  ['q.k2.parforce', { kalk: 1 }, 'k2', 'k2_11', '1793-02', 819, -875, false, 'Bannlicht (J)'],
  ['q.k3.strohmann', { hof: 1 }, 'k3', 'k3_5', '1793-07', 1222, -1114, false, 'Von hinten treffen'],
  ['q.k4.steinplatz', { anschlag: 1 }, 'k4', 'k4_5', '1796', 1224, -1116, true, 'Die Gelenke von der Seite'],
  // three Irrlicht rows of one quest differ only by their place: each keeps its own words
  ['q.k2.lichter', {}, 'k2', 'k2_4', '1793-02', 1138, -931, false, 'Das erste Licht am Hang: die Irrlichter bannen · erst Bannlicht (J)'],
  ['q.k2.lichter', { licht1: 2 }, 'k2', 'k2_4', '1793-02', 1040, -902, true, 'Das zweite Licht am Hang: die Irrlichter bannen · erst Bannlicht antippen'],
] as const)('shows the combat prerequisite in the live tracker for %s', async (id, counts, chapter, step, era, x, z, touchMode, hint) => {
  const initial = createInitialState();
  initial.era = era;
  initial.systems.story = { ...createStorySlice(), active: true, chapter, beat: step };
  initial.systems.quests = { ...createQuestSlice(), tracked: [id], quests: {
    [id]: { state: 'active', counts: { ...counts }, t: 0 },
  } };
  const game = await boot(initial, { withChronik: true, withK3: true, reducedMotion: true });
  Object.assign(game.ctx.input, { touchMode, bindings: { bannlicht: ['Mouse2', 'KeyJ'] } });
  const player = installVisitor(game);  game.initQuests();
  game.events.emit('game:start', { resumed: true });
  player.teleport(x, z);
  for (let frame = 0; frame < 10; frame++) {
    player.update(1 / 60);
    game.tick();
    quests.frame(1 / 60);
  }
  const tracker = vi.mocked(game.ctx.ui.hud.stack).mock.calls.find(([el]) => el.className === 'kqq-tracker')![0];
  expect(tracker.textContent).toContain(hint);
});

it('keeps the February side quest and its map destination reachable under the return hold', async () => {
  const initial = createInitialState();
  initial.era = '1793-02';
  initial.inventory.clues = ['clue.k2.landremont', 'clue.k2.laterne'];
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_11' };
  const id = 'q.k2.lichter';
  initial.systems.quests = { ...createQuestSlice(), tracked: ['q.k2.parforce', id], quests: {
    'q.k2.parforce': { state: 'active', counts: { kalk: 1, pikeur: 1 }, t: 0 },
    [id]: { state: 'active', counts: {}, t: 0 },
  } };
  const game = await boot(initial, { withChronik: true });
  game.player.teleport(819, -875);
  game.initQuests();
  game.events.emit('game:start', { resumed: true });
  game.tick(0.1);
  quests.frame(0.1);
  expect(game.ctx.ui.hud.questLead).toMatchObject({ shift: true, label: expect.stringContaining('Q halten') });
  const tracker = vi.mocked(game.ctx.ui.hud.stack).mock.calls.find(([el]) => el.className === 'kqq-tracker')![0];
  expect(tracker.textContent).toContain('Lichter im Wald');
  expect(tracker.textContent).toContain('die Irrlichter bannen');
  expect(game.ctx.ui.hud.questSideGoals).toContainEqual({ x: 1138, z: -931, text: 'Lichter im Wald' });
});

it.each([
  { chapter: 'k1', beat: 'k1_15', era: '1789', open: ['q.k1.kasuar'] },
  { chapter: 'k2', beat: 'k2_11', era: '1793-02', open: ['q.k2.lichter', 'q.k2.bodenbrett'] },
  { chapter: 'k3', beat: 'k3_8b', era: '1793-07', open: ['q.k3.kabinett'] },
] as const)('warns and asks for a fresh return hold before leaving $chapter quests behind', async ({ chapter, beat, era, open }) => {
  const initial = createInitialState();
  initial.era = era;
  initial.inventory.clues = ['clue.k2.landremont', 'clue.k2.laterne'];
  initial.systems.story = { ...createStorySlice(), active: true, chapter, beat };
  initial.systems.quests = { ...createQuestSlice(), tracked: [...open], quests: Object.fromEntries(
    open.map((id) => [id, { state: 'active', counts: {}, t: 0 }]),
  ) };
  if (chapter === 'k2') initial.systems.quests.quests['q.k2.parforce'] = { state: 'active', counts: { kalk: 1, pikeur: 1 }, t: 0 };
  const game = await boot(initial);
  game.initQuests();
  game.events.emit('game:start', { resumed: true });
  const shifted = vi.fn();
  game.events.on('shift:request', shifted);
  const step = (seconds: number) => { for (let i = 0; i < seconds * 60; i++) game.tick(); };
  step(4);
  const names = { k1: 'Der Kasuar', k2: 'Das Bodenbrett, Lichter im Wald', k3: 'Abbestellt' };
  expect(game.prompt).toHaveBeenCalledWith('Q', expect.stringContaining(`Verfallen: ${names[chapter]}`), 'return-deadline', { low: true });
  Object.assign(window, { innerWidth: 640 });
  step(0.1);
  expect(game.ctx.ui.hud.promptShown()?.text).toContain(open.length === 1 ? '1 offene Aufgabe verfällt' : '2 offene Aufgaben verfallen');
  Object.assign(window, { innerWidth: 1280 });
  step(0.1);
  game.holdShift(true);
  step(1.25);
  expect(shifted).not.toHaveBeenCalled();
  expect(game.prompt).toHaveBeenCalledWith('Q', expect.stringContaining('Erneut halten'), 'return-deadline', { low: true });
  game.holdShift(false);
  step(0.1);
  game.holdShift(true);
  step(2);
  expect(shifted).not.toHaveBeenCalled();
  game.holdShift(false);
  step(0.5);
  game.holdShift(true);
  step(2);
  expect(shifted).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ to: 'today', reason: 'return' }));
});

it('waits for the Pikeur’s departure caption before arming the compact February return', async () => {
  const initial = createInitialState();
  initial.era = '1793-02';
  initial.inventory.clues = ['clue.k2.landremont', 'clue.k2.laterne'];
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_11' };
  initial.systems.quests = { ...createQuestSlice(), tracked: ['q.k2.lichter'], quests: {
    'q.k2.parforce': { state: 'active', counts: { kalk: 1, pikeur: 1 }, t: 0 },
    'q.k2.lichter': { state: 'active', counts: {}, t: 0 },
  } };
  const game = await boot(initial);
  game.initQuests();
  game.events.emit('game:start', { resumed: true });
  Object.assign(window, { innerWidth: 568 });
  Object.assign(game.ctx.input, { touchMode: true });
  let departure = true;
  game.ctx.combatDepartureCaption = () => departure;
  const shifted = vi.fn();
  game.events.on('shift:request', shifted);
  const step = (frames: number) => { for (let i = 0; i < frames; i++) game.tick(); };

  game.holdShift(true);
  step(120);
  expect(game.ctx.ui.hud.promptShown()).toBeNull();
  departure = false;
  step(120);
  expect(game.ctx.ui.hud.promptShown()?.text).toBe('Epoche halten: zur Quelle. 1 offene Aufgabe verfällt.');
  expect(shifted).not.toHaveBeenCalled();
  game.holdShift(false);
  step(60);
  game.holdShift(true);
  step(120);
  expect(game.ctx.ui.hud.promptShown()?.text).toBe('Erneut halten: Epoche. 1 offene Aufgabe verfällt.');
  expect(shifted).not.toHaveBeenCalled();
});

it('asks before the February return while the defeated Pikeur is still riding off', async () => {
  // Train 35 play check: his kill counts only when he is gone (about 3.4 s after the defeat).
  // A hold in that ride used to return at once and close the chapter over open side quests.
  const initial = createInitialState();
  initial.era = '1793-02';
  initial.inventory.clues = ['clue.k2.landremont', 'clue.k2.laterne'];
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_11' };
  initial.systems.quests = { ...createQuestSlice(), tracked: ['q.k2.lichter'], quests: {
    'q.k2.parforce': { state: 'active', counts: { kalk: 1 }, t: 0 },
    'q.k2.lichter': { state: 'active', counts: {}, t: 0 },
  } };
  const game = await boot(initial);
  game.initQuests();
  game.events.emit('game:start', { resumed: true });
  Object.assign(window, { innerWidth: 1280 });
  let leaving = true;
  game.ctx.combatBossLeaving = () => leaving;
  const shifted = vi.fn();
  game.events.on('shift:request', shifted);
  const step = (frames: number) => { for (let i = 0; i < frames; i++) game.tick(); };

  game.holdShift(true);
  step(120);
  expect(shifted).not.toHaveBeenCalled();
  expect(game.ctx.ui.hud.promptShown()?.text).toContain('Erneut halten');
  leaving = false;
  step(30);
  expect(shifted).not.toHaveBeenCalled();
  expect(game.ctx.ui.hud.promptShown()).toBeNull();
});

it('clears the February return confirmation when continuing the same checkpoint', async () => {
  const initial = createInitialState();
  initial.era = '1793-02';
  initial.inventory.clues = ['clue.k2.landremont', 'clue.k2.laterne'];
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_11' };
  initial.systems.quests = { ...createQuestSlice(), tracked: ['q.k2.lichter'], quests: {
    'q.k2.parforce': { state: 'active', counts: { kalk: 1, pikeur: 1 }, t: 0 },
    'q.k2.lichter': { state: 'active', counts: {}, t: 0 },
  } };
  const game = await boot(initial);
  game.initQuests();
  game.events.emit('game:start', { resumed: true });
  const shifted = vi.fn();
  game.events.on('shift:request', shifted);
  game.tick();
  expect(game.save.save('before-confirmation')).toBe(true);
  const hold = () => {
    game.holdShift(true);
    for (let frame = 0; frame < 100; frame++) game.tick();
    game.holdShift(false);
    game.tick();
  };
  hold();
  expect(game.save.load('before-confirmation')).toBe(true);
  hold();
  expect(shifted).not.toHaveBeenCalled();
  for (let frame = 0; frame < 24; frame++) game.tick();
  hold();
  expect(shifted).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ to: 'today', reason: 'return' }));
});

it('arms the return confirmation when the held key matures on the kennel hand-in tick', async () => {
  const initial = createInitialState();
  initial.era = '1793-07';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_8' };
  initial.systems.quests = { ...createQuestSlice(), tracked: ['q.k3.hunde', 'q.k3.kabinett'], quests: {
    'q.k3.hunde': { state: 'ready', counts: { streuner: 3, zwinger: 1, jost: 1 }, t: 0 },
    'q.k3.kabinett': { state: 'active', counts: {}, t: 0 },
  } };
  const game = await boot(initial);
  game.initQuests();
  game.events.emit('game:start', { resumed: true });
  const shifted = vi.fn();
  game.events.on('shift:request', shifted);
  game.holdShift(true);
  for (let frame = 0; frame < 70; frame++) game.tick();
  game.events.emit('quest:turnin', { id: 'q.k3.hunde', npc: 'jost' });
  expect(game.state.state.systems.quests?.quests['q.k3.hunde']?.state).toBe('done');
  game.tick(0.1);
  expect(game.state.state.systems.story?.beat).toBe('k3_8b');
  expect(shifted).not.toHaveBeenCalled();
  expect(game.ctx.ui.hud.promptShown()?.text).toContain('Erneut halten');
});

it('can leave the kennel beat immediately with one hold when there is no unfinished side quest', async () => {
  const initial = createInitialState();
  initial.era = '1793-07';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_8b' };
  const game = await boot(initial);
  game.initQuests();
  game.events.emit('game:start', { resumed: true });
  const shifted = vi.fn();
  game.events.on('shift:request', shifted);
  expect(game.state.state.systems.story?.objective?.id).toBe('k3.heim');
  game.holdShift(true);
  for (let frame = 0; frame < 100; frame++) game.tick();
  expect(shifted).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ to: 'today', reason: 'return' }));
  expect(game.prompt.mock.calls.some(([, , owner]) => owner === 'return-deadline')).toBe(false);
});

it.each([true, false])('shows the tour’s first Codex card and XP by two minutes (group photo taken: %s)', async (takePhoto) => {
  const game = await boot(createInitialState(), { withChronik: true, reducedMotion: true });
  const dialogue = game.dialogue();
  const hud = { inAction: false, showToast: vi.fn(), holdToast: noop, closeToast: noop };
  const cards = new CardDirector(hud, game.ctx.ui.modals);
  cards.dialogueOpen = () => dialogue.state().dialogue !== null;
  Object.assign(game.ctx.ui, { cards, toast: cards.enqueueToast.bind(cards) });
  const unlocked = vi.fn();
  game.events.on('codex:unlocked', unlocked);
  const player = installVisitor(game);
  game.initQuests();
  game.ctx.params.set('story', '');
  game.start();
  let elapsed = 0;
  let greeted = false;
  let tookPhoto = false;
  let rewardAt = Infinity;
  const xp: { at: number; amount: number }[] = [];
  game.events.on('xp:grant', ({ amount }) => xp.push({ at: elapsed, amount }));
  for (; elapsed < 120; elapsed += 0.1) {
    if (elapsed < 20 && dialogue.state().beat === 't1') player.teleport(524, -770);
    if (!greeted && game.state.state.flags['tour.station1.ready']) {
      greeted = true;
      game.events.emit('npc:conversation', { npc: 'imhoff', open: true });
      game.events.emit('npc:conversation', { npc: 'imhoff', open: false });
    }
    if (takePhoto && !tookPhoto && dialogue.state().beat === 't2b' && dialogue.shown().includes('imhoff.t.foto')) {
      tookPhoto = true;
      game.events.emit('photo:good', { id: 'tour.gruppe', stars: 2 });
    }
    player.update(0.1);
    game.tick(0.1);
    cards.tick(0.1);
    if (hud.showToast.mock.calls.some(([line]) => String(line).includes('Neu im Codex: Der Karlsberg heute'))) {
      rewardAt = elapsed;
      break;
    }
  }
  expect(tookPhoto).toBe(takePhoto);
  expect(dialogue.state().beat).toBe('t3');
  expect(unlocked).toHaveBeenCalledExactlyOnceWith({ factId: 'cx.39', noXp: true });
  expect(rewardAt).toBeLessThan(120);
  expect(xp).toEqual([{ at: expect.any(Number), amount: 10 }]);
  expect(xp[0]!.at).toBeLessThan(120);
  if (process.env.KQ_R23_REPORT) console.log({ takePhoto, firstXpAt: xp[0]!.at, rewardAt });
  dialogue.goto('tour', 't20');
  for (let i = 0; i < 80; i++) game.tick(0.1);
  expect(xp.reduce((sum, grant) => sum + grant.amount, 0)).toBe(549);
});

it('ages the tour dog caption, guide barks and sprint hint while the visitor walks', async () => {
  const initial = createInitialState();
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'tour', beat: 't2' };
  const game = await boot(initial, { reducedMotion: true });
  const radio = game.dialogue();
  const player = installVisitor(game);
  Object.assign(game.ctx.input, { isDown: (action: string) => action === 'forward' });
  game.events.emit('game:start', { resumed: true });
  const step = () => { player.update(0.1); game.tick(0.1); };
  const visibleFor = (id: string) => {
    for (let i = 0; i < 250 && radio.state().dialogue?.id !== id; i++) step();
    expect(radio.state().dialogue?.id).toBe(id);
    let ticks = 0;
    while (ticks < 250 && radio.state().dialogue?.id === id) { step(); ticks++; }
    return ticks / 10;
  };
  const dog = visibleFor('jostd.t.01');
  expect(dog).toBeLessThan(9);
  // These are the shipped lines selected by walk:bark and passed to the dialogue presenter.
  const waits = tourPack.dialogue.filter((line) => /^imhoff\.bark\.wait\.0[12]$/.test(line.id));
  expect(waits).toHaveLength(2);
  const durations = waits.map((line) => {
    game.events.emit('dialogue:say', { id: line.id, speaker: line.speaker, text: line.text_de });
    const duration = visibleFor(line.id);
    expect(duration).toBeLessThan(8);
    return duration;
  });

  radio.goto('tour', 't5');
  for (let i = 0; i < 50; i++) step();
  const sprint = () => game.prompt.mock.calls.filter(([, , src]) => src === 'story').at(-1)?.[1];
  expect(sprint()).toContain('Zum Rennen halten');
  for (let i = 0; i < 72; i++) step();
  expect(sprint()).toBeUndefined();
  if (process.env.KQ_R22_REPORT) console.log({ dog, barks: durations, sprintGoneBy: 12.2 });
});

it('restarts the Karlslust patrol from the Schwanenweiher after a catch', async () => {
  const initial = createInitialState();
  initial.era = '1789';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_11' };
  const id = 'q.k1.karlslust';
  initial.systems.quests = { ...createQuestSlice(), tracked: [id], quests: {
    [id]: { state: 'active', counts: { terrasse: 1, rund: 1, baeren: 1, lichter: 5 }, t: 0 },
  } };
  // with the Chronik's packs loaded, the quest's own Rondell step has a place to point at
  const game = await boot(initial, { reducedMotion: true, withChronik: true });
  const pack = vi.fn();
  game.events.on('threat:configure', (p) => { if (p.kind === 'pack' && p.active) pack(p); });
  game.initQuests();
  game.dialogue();
  game.player.teleport(1852, 248);
  game.events.emit('game:start', { resumed: true });
  for (let i = 0; i < 90; i++) game.tick(0.25);
  expect(game.state.state.systems.story?.objective, JSON.stringify([game.era.current, game.state.state.flags])).toMatchObject({ id: 'k1.rondell' });

  expect(pack).toHaveBeenCalledOnce();
  game.events.emit('player:caught', { by: 'pack' });
  for (let i = 0; i < 24; i++) game.tick(0.25);
  expect(game.era.current).toBe('today');
  pack.mockClear();
  game.era.set('1789');
  for (let i = 0; i < 90; i++) game.tick(0.25);
  expect(game.state.state.systems.story?.objective).toMatchObject({ id: 'k1.karlslust-retry', x: 1852, z: 248 });
  // the marker and the tracker say the same (hand play: they led straight to the Rondell, where
  // the beat cannot complete without the pond)
  quests.frame(0.1);
  expect(window.kq!.quests!.lead()).toMatchObject({ quest: id, x: 1852, z: 248, label: expect.stringContaining('Schwanenweiher') });
  const tracker = vi.mocked(game.ctx.ui.hud.stack).mock.calls.find(([el]) => el.className === 'kqq-tracker')![0];
  expect(tracker.textContent).toContain('Zurück zum Schwanenweiher');
  expect(tracker.textContent).not.toContain('Am Rondell');
  expect(pack).not.toHaveBeenCalled();
  game.player.teleport(1852, 248);
  for (let i = 0; i < 90; i++) game.tick(0.25);
  expect(pack).toHaveBeenCalledOnce();
  expect(game.state.state.systems.story?.objective?.id).toBe('k1.rondell');
});

it('retires the Taleingang stall hint as soon as the player starts listening', async () => {
  const initial = createInitialState();
  initial.era = '1796';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_2' };
  const game = await boot(initial, { withChronik: true, reducedMotion: true });
  const hud = { inAction: false, showToast: vi.fn(), holdToast: vi.fn(), closeToast: vi.fn() };
  const cards = new CardDirector(hud, game.ctx.ui.modals);
  Object.assign(game.ctx.ui, { cards, toast: cards.enqueueToast.bind(cards) });
  game.initQuests();
  game.dialogue();
  game.events.emit('game:start', { resumed: true });
  game.player.teleport(497, -900);
  game.tick(1.1);
  quests.frame(0.1);
  expect(window.kq!.quests!.lead()).toMatchObject({ objective: 'karren' });
  cards.hold('caption', true);
  window.kq!.quests!.stall(61);
  expect(window.kq!.quests!.hint()).toContain('zum Lauschen');
  expect(window.kq!.chronik!.listen('clue.k4.karren')).toBe(true);
  expect(window.kq!.quests!.hint()).toBeNull();
  cards.hold('caption', false);
  cards.hold('echo', false);
  cards.tick(2.4);
  expect(hud.showToast).not.toHaveBeenCalledWith(expect.stringContaining('zum Lauschen'));
});

it.each([false, true])('shows the real Rund count receipt during the count and Mahnbrief fight (short touch %s)', async (short) => {
  const initial = createInitialState();
  initial.era = '1789';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_9' };
  const game = await boot(initial, { withChronik: true, reducedMotion: true });
  const hud = { inAction: false, receiptBlocked: false, showToast: vi.fn(), holdToast: vi.fn(), closeToast: vi.fn() };
  const cards = new CardDirector(hud, game.ctx.ui.modals);
  const dialogue = game.dialogue();
  cards.dialogueOpen = () => dialogue.state().dialogue !== null;
  let time = 0;
  // Compact touch: the count and fight captions fill the subtitle band for 30 s, longer than a
  // receipt's 20 s shelf life. The receipt must neither cover them nor be dropped.
  const captionsUntil = 30;
  if (short) cards.toastHold = () => time < captionsUntil;
  Object.assign(game.ctx.ui, { cards });
  game.ctx.ui.toast = (...args) => cards.enqueueToast(...args);
  const countLines: string[] = [];
  let countAt = -1;
  game.events.on('dialogue:say', ({ id }) => { if (id?.startsWith('laub.k1.zaehl.')) countLines.push(id); });
  game.events.on('clue:found', ({ id }) => { if (id === 'clue.k1.amphitheater') countAt = time; });
  game.events.on('enemy:spawn', ({ group }) => { if (group === 'k1.rund') hud.inAction = true; });
  game.initQuests();
  game.events.emit('game:start', { resumed: true });
  game.player.teleport(1899, 87);
  const shown = () => hud.showToast.mock.calls.some(([text]) => text === 'Gezählt: 19 Häuschen im Rund');
  for (; time < 45; time += 0.1) {
    game.tick(0.1);
    cards.tick(0.1);
    if (short && time < captionsUntil - 0.05) expect(shown(), `covered at ${time.toFixed(1)} s`).toBe(false);
    if (shown()) break;
  }
  expect(countAt).toBeGreaterThan(0);
  expect(countLines).toHaveLength(4);
  expect(hud.inAction).toBe(true);
  if (short) expect(time).toBeLessThanOrEqual(captionsUntil + 0.15);
  else expect(time - countAt).toBeLessThanOrEqual(3.1);
  expect(hud.showToast).toHaveBeenCalledWith('Gezählt: 19 Häuschen im Rund', 'receipt');
  // The fight goes on while the receipt keeps its full reading time.
  for (let i = 0; i < 34; i++) cards.tick(0.1);
  expect(hud.holdToast).toHaveBeenLastCalledWith(false);
  expect(hud.closeToast).not.toHaveBeenCalled();
  cards.tick(0.2);
  expect(hud.closeToast).toHaveBeenCalledOnce();
});

it('shows the Westblick receipt as soon as the rewind clears; the echo without speech opens no page', async () => {
  const quest = 'q.k4.karren';
  const initial = createInitialState();
  initial.era = '1796';
  initial.inventory.clues = ['clue.k4.karren', 'clue.k4.hohenburg'];
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_3' };
  initial.systems.quests = { ...createQuestSlice(), tracked: [quest], quests: {
    [quest]: { state: 'active', counts: { karren: 1, fresser: 3, kuppe: 1, hohenburg: 1 }, t: 0 },
  } };
  const game = await boot(initial, { withChronik: true });
  const hud = { inAction: false, showToast: vi.fn(), holdToast: vi.fn(), closeToast: vi.fn() };
  const cards = new CardDirector(hud, game.ctx.ui.modals);
  Object.assign(game.ctx.ui, { cards, toast: cards.enqueueToast.bind(cards) });
  game.initQuests();
  game.dialogue();
  chronik.frame(0, game.ctx);
  const open = vi.spyOn(game.ctx.ui.modals, 'open');
  const clue = 'echo.k4.rueckwaerts';
  const position = game.ctx.content.clues.get(clue)!.where;
  game.player.teleport(position.x, position.z);
  expect(window.kq!.chronik!.examine(clue)).toBe(true);
  window.kq!.chronik!.skipEcho();
  // Round 22 (R22-5): its page held one sound caption, „[Die Bussole tickt rückwärts]“. No page now.
  expect(cards.showing).toBeNull();
  expect(cards.pending).toBe(0);
  expect(open).not.toHaveBeenCalled();
  expect(window.kq!.quests!.state().quests[quest]!.state).toBe('done');
  // The same update ends the beat and starts the rewind: nothing comes up for a moment before it.
  game.tick();
  expect(game.state.state.systems.story!.beat).toBe('k4_4');
  expect(game.state.state.flags['k4.westblick.pending']).toBe(true);
  expect(cards.holdReasons()).toContain('westblick');
  cards.tick(1 / 60);
  cards.hold('shift', true);
  cards.tick(SHIFT_DURATION);
  expect(hud.showToast).not.toHaveBeenCalled();
  // Back in 1796: the flag is cleared with the second crossing, and the receipts get the slot.
  game.state.mutable.flags['k4.westblick.pending'] = false;
  game.tick();
  cards.hold('shift', false);
  expect(cards.holdReasons()).not.toContain('westblick');
  for (let i = 0; i < 400 && !hud.showToast.mock.calls.length; i++) cards.tick(1 / 60);
  expect(hud.showToast).toHaveBeenCalledOnce();
  expect(hud.showToast).toHaveBeenCalledWith(expect.stringContaining('Wandernde Steine 1/4'), 'receipt');
  // No second receipt for the same find: the stone's count is its note (review of PR 222).
  for (let i = 0; i < 400; i++) cards.tick(1 / 30);
  expect(hud.showToast).toHaveBeenCalledOnce();
});

it('counts collected stones in discovery order and suppresses a lower toast after loading', async () => {
  const initial = createInitialState();
  initial.inventory.clues = ['clue.k1.zeichen'];
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_4' };
  const game = await boot(initial, { reducedMotion: true });
  const toast = vi.spyOn(game.ctx.ui, 'toast');
  const discover = (id: string) => {
    game.state.mutable.inventory.clues.push(id);
    game.events.emit('clue:found', { id, kind: 'object' });
    return toast.mock.lastCall?.[2];
  };
  expect(game.save.save('before-stones')).toBe(true);
  // Westblick comes first on the main path, ahead of the stone on Peter's cart.
  const second = discover('echo.k4.rueckwaerts');
  const third = discover('clue.k4.stein_karren');
  expect(second?.()).toContain('Wandernde Steine 2/4');
  expect(third?.()).toContain('Wandernde Steine 3/4');
  expect(game.save.load('before-stones')).toBe(true);
  expect(discover('clue.k4.stein_karren')?.()).toBeNull();
  expect(discover('echo.k4.rueckwaerts')?.()).toBeNull();
  expect(discover('clue.k4.foto')?.()).toContain('Wandernde Steine 4/4');
});

it('hands an empty player one Kräuterbalsam at the Taleingang and keeps the receipt on retry and Continue', async () => {
  const initial = createInitialState();
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_1' };
  const game = await boot(initial, { reducedMotion: true });
  const granted = vi.fn();
  game.events.on('item:grant', (event) => { if (event.item === 'item.balsam') granted(event); });
  game.events.emit('game:start', { resumed: true });
  game.player.teleport(600, -900);
  game.tick();
  expect(granted).not.toHaveBeenCalled();
  game.player.teleport(510, -886);
  game.tick();
  expect(granted).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ count: 1 }));
  expect(game.state.state.flags['k4.taleingang_balsam']).toBe(true);
  expect(game.save.save('approach')).toBe(true);

  game.era.set('1796');
  game.events.emit('player:caught', { by: 'combat' });
  for (let i = 0; i < 20; i++) game.tick(0.25);
  game.player.teleport(510, -886);
  game.tick();
  expect(granted).toHaveBeenCalledTimes(1);

  expect(game.save.load('approach')).toBe(true);
  game.events.emit('game:start', { resumed: true });
  game.player.teleport(510, -886);
  game.tick();
  expect(game.state.state.flags['k4.taleingang_balsam']).toBe(true);
  expect(granted).toHaveBeenCalledTimes(1);
});

it('keeps Laub’s line about the won Prunktreppe fight until nothing strikes any more (round 22)', async () => {
  const initial = createInitialState();
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_3' };
  initial.era = '1793-07';
  const game = await boot(initial, { reducedMotion: true });
  const heard: string[] = [];
  game.events.on('dialogue:say', ({ text }) => heard.push(text));
  game.events.emit('game:start', { resumed: true });
  game.tick(0.1);
  // the fourth Glutling falls while something still has the player
  game.events.emit('combat:state', { inCombat: true });
  game.state.mutable.flags['quest.q.k3.festsaal.glut'] = 4;
  for (let i = 0; i < 40; i++) game.tick(0.25);
  expect(heard.filter((line) => line.startsWith('Gelöscht.'))).toHaveLength(0);
  game.events.emit('combat:state', { inCombat: false });
  for (let i = 0; i < 12; i++) game.tick(0.25);
  expect(heard.filter((line) => line.startsWith('Gelöscht.'))).toHaveLength(1);
});

it('hands out one Kräuterbalsam at Soll’s table before the Baumagazin fight, once (round 22)', async () => {
  const initial = createInitialState();
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_4' };
  initial.flags['k4.taleingang_balsam'] = true;
  const game = await boot(initial, { reducedMotion: true });
  window.kq = {} as KqHooks;
  game.initQuests();
  const granted = vi.fn();
  game.events.on('item:grant', (event) => { if (event.item === 'item.balsam') granted(event); });
  game.events.emit('game:start', { resumed: true });
  game.events.emit('quest:command', { op: 'start', id: 'q.k4.karren' });
  game.events.emit('quest:command', { op: 'complete', id: 'q.k4.karren' });
  game.era.set('1796');
  // on the road past the yard: nothing yet
  game.player.teleport(497, -900);
  game.tick();
  expect(granted).not.toHaveBeenCalled();
  game.player.teleport(495, -846);
  game.tick();
  expect(granted).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ count: 1 }));
  expect(game.state.state.flags['k4.baumagazin_balsam']).toBe(true);
  // a knockout and the walk back do not pay again
  game.events.emit('player:caught', { by: 'combat' });
  for (let i = 0; i < 20; i++) game.tick(0.25);
  game.era.set('1796');
  game.player.teleport(495, -846);
  game.tick();
  expect(granted).toHaveBeenCalledTimes(1);
});

it.each((['keep', 'burn', 'museum'] as const).flatMap((ending) => [false, true].map((touchMode) => ({ ending, touchMode }))))(
  'follows the campaign lead to the $ending credits with Continues (touch $touchMode)', { timeout: 90000 }, async ({ ending, touchMode }) => {
    const storage = new MemoryStorage();
    const launch = async () => {
      const game = await boot(createInitialState(), { campaign: true, reducedMotion: true, withChronik: true, storage });
      game.ctx.input.touchMode = touchMode;
      return game;
    };
    const { hudLoadouts: loadouts } = await runMarkedCampaign(launch, () => {
      chronik.dispose();
      quests.dispose();
      walk.dispose();
      story.dispose();
    }, ending, ending === 'keep' && !touchMode ? 'campaign' : false);
    if (ending === 'keep' && !touchMode) {
      const fixture = new URL('../e2e/helpers/campaign-hud-loadouts.json', import.meta.url);
      const entries = Object.entries(loadouts).map(([beat, loadout]) => `  ${JSON.stringify(beat)}: ${JSON.stringify(loadout)}`);
      const json = `{\n${entries.join(',\n')}\n}\n`;
      if (process.env.UPDATE_CAMPAIGN_HUD === '1') writeFileSync(fixture, json);
      else expect(loadouts).toEqual(JSON.parse(readFileSync(fixture, 'utf8')));
    }
  },
);

it('announces every level earned along the uninterrupted marked campaign', { timeout: 90000 }, async () => {
  const game = await boot(createInitialState(), { campaign: true, withChronik: true, reducedMotion: true, measureLevels: true });
  const earned: { level: number; seconds: number; climax: boolean }[] = [];
  const holds: { start: number; end: number }[] = [];
  let activeHold: number | null = null;
  game.events.on('level:up', ({ level }) => earned.push({ level, seconds: game.ctx.loop.time, climax: game.ctx.ui.cards.climax }));
  await runMarkedCampaign(() => Promise.resolve(game), () => {
    chronik.dispose();
    quests.dispose();
    walk.dispose();
    story.dispose();
    progressionSystem.dispose();
  }, 'keep', false, () => {
    const { loop, ui } = game.ctx;
    if (ui.cards.climax || ui.cards.holdReasons().includes('westblick')) activeHold ??= loop.time;
    else if (activeHold !== null) {
      holds.push({ start: activeHold, end: loop.time });
      activeHold = null;
    }
  });
  const shown = game.levels.map(({ level, seconds, held }) => ({ level: Number(level.match(/\d+/)?.[0]), seconds, held }));
  const progress = game.state.state.systems.progression!;
  expect(progress.level).toBe(11);
  expect(earned.map(({ level }) => level)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  console.info(`Marked campaign finished with ${progress.xp} EP at level ${progress.level}`);
  // Levels earned in the same grant (one payout) share one receipt naming the last of them; every
  // later level has its own. On this route the first payout of chapter 1 gives levels 2 and 3 at once.
  const moments = earned.filter((grant, index) => earned[index + 1]?.seconds !== grant.seconds);
  expect(moments.length).toBeLessThan(earned.length);
  expect(shown.map(({ level }) => level), JSON.stringify({ earned, shown })).toEqual(moments.map(({ level }) => level));
  for (const [index, grant] of moments.entries()) {
    const announcement = shown[index]!;
    const afterHold = holds.find(({ start, end }) => grant.seconds >= start - 1 && grant.seconds < end)?.end ?? grant.seconds;
    expect(announcement.held, String(grant.level)).toBe(false);
    expect(announcement.seconds - afterHold, String(grant.level)).toBeLessThanOrEqual(10);
  }
});

it('measures dialogue lag on an uninterrupted marker walk through the tour and Der Hof', { timeout: 90000 }, async () => {
  const { radioLines: lines } = await runMarkedCampaign(
    () => boot(createInitialState(), { campaign: true, withChronik: true }),
    () => { chronik.dispose(); quests.dispose(); walk.dispose(); story.dispose(); },
    'keep', 'first-hour',
  );
  const started = lines.flatMap(({ start, emit, id, optional }) => start === undefined ? [] : [{ id, optional, lag: start - emit }])
    .sort((a, b) => b.lag - a.lag);
  const requiredLagLimit = new Map([
    ['imhoff.t.station1b', 14],
    ['imhoff.t.foto', 20],
    // The Quader now precedes Soll. These lines arrive in a different speech window;
    // keep the measured waits bounded while the dialogue-timing package revisits them.
    ['soll.k1.06', 13],
  ]);
  const schuldbuch = started.find(({ id }) => id === 'laub.k1.schuldbuch');
  console.info('Longest radio waits (game seconds)', started.slice(0, 10), { schuldbuch });
  expect(schuldbuch?.lag).toBeLessThanOrEqual(6.25);
  expect(started.map(({ id }) => id)).not.toContain('laub.k1.umgang');
  expect(started.filter(({ optional, lag, id }) => lag > (optional ? 6 : requiredLagLimit.get(id) ?? 12))).toEqual([]);
  const flashes = lines.flatMap(({ id, views }) => views.filter(({ start, end, action }) =>
    end !== undefined && end - start < 1.5 && !action).map((view) => ({ id, ...view })));
  expect(flashes).toEqual([]);
});

it.each(['v0.6.0', 'v0.7.0', 'v0.8.0', 'v0.9.0', 'e8c26a4c'])(
  'Continues the first autosave captured from %s', async (release) => {
    const storage = new MemoryStorage();
    const bytes = readFileSync(new URL(`./fixtures/saves/opening/${release}.json`, import.meta.url), 'utf8');
    storage.setItem(SAVE_KEY('auto'), bytes);
    const game = await boot(createInitialState(), { campaign: true, withChronik: true, storage });
    expect(game.save.readRaw()).toBe(bytes);
    const saved = game.save.peek()!;
    expect(saved.systems.story).toMatchObject(release === 'v0.6.0'
      ? { chapter: 'k1', beat: 'k1_0' }
      : { chapter: 'tour', beat: 't1' });
    game.initQuests();
    game.events.emit('game:start', { resumed: true });
    expect(game.save.flushAutosave('pagehide')).toBe(true);
    expect(game.save.peek()?.systems.story).toMatchObject({
      active: true, name: 'Mara', chapter: saved.systems.story?.chapter, beat: saved.systems.story?.beat,
    });
    expect(game.save.peek()?.inventory).toEqual(saved.inventory);
  },
);

it.each([
  ['v0.9.0', '1789', 'k1', 'k1_0'],
  ['train-5c', 'today', 'tour', 't11'],
  ['train-5c-stones', 'today', 'k4', 'k4_15'],
  ['train-6', '1789', 'k1', 'k1_0c'],
  ['train-7', '1793-02', 'k2', 'k2_10'],
  ['train-8', '1793-02', 'k2', 'k2_4'],
  ['train-9', '1793-07', 'k3', 'k3_2'],
  ['train-10', '1793-07', 'k3', 'k3_2'],
  ['train-11', '1793-07', 'k3', 'k3_2'],
] as const)('loads and re-saves %s with its earned state', async (fixture, era, chapter, beat) => {
  const storage = new MemoryStorage();
  const bytes = readFileSync(new URL(`./fixtures/saves/${fixture}.json`, import.meta.url), 'utf8');
  const original = JSON.parse(bytes) as GameState;
  storage.setItem(SAVE_KEY('auto'), bytes);
  const game = await boot(createInitialState(), { campaign: true, withChronik: true, storage });
  const restored = game.save.peek()!;
  expect(restored).toMatchObject({ era, systems: { story: { chapter, beat } } });
  expect(restored.inventory).toEqual(original.inventory);
  expect(restored.codex).toEqual(original.codex);
  expect(restored.systems.progression).toEqual(original.systems.progression);
  expect(restored.systems.combat).toEqual(original.systems.combat);
  expect(deserializeState(JSON.stringify(restored))).toEqual(restored);
  expect(game.save.readRaw()).toBe(bytes);

  const dialogue = game.dialogue();
  game.initQuests();
  game.events.emit('game:start', { resumed: true });
  expect(game.save.flushAutosave('hidden')).toBe(true);
  expect(game.save.peek()?.systems.story?.name).toBe('Mara');
  expect(dialogue.state().active).toBe(true);
  if (fixture === 'v0.9.0') expect(game.storyLayer.byTestId('story-card')).toBeUndefined();
  if (fixture === 'train-5c') expect(restored.flags['tour.weiher.arrived']).toBe(true);
  if (fixture === 'train-5c-stones') {
    expect(restored.systems.story?.said).toContain('laub.k4.nur_steine');
    expect(dialogue.shown()).not.toContain('laub.k4.nur_steine');
  }
  if (fixture === 'train-6') expect(restored.systems.quests?.quests['q.k1.ankunft']).toMatchObject({ state: 'active', counts: { quelle: 1 } });
  if (fixture === 'train-7') expect(restored.flags['k2.jagd_laeuft']).toBeUndefined();
  if (fixture === 'train-11') expect(restored.flags['combat.bossSupply.q.k3.strohmann.strohmann']).toBe(true);
});

it('keeps waiting cards back for a line that is about due (round-twelve retest F-A1)', async () => {
  const initial = createInitialState();
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'tour', beat: 't1' };
  const game = await boot(initial);
  const due = new Map<string, boolean>();
  Object.assign(game.ctx.ui.cards, { soft: (reason: string, on: boolean) => due.set(reason, on) });
  let clock = 0;
  let firstLine = -1;
  game.events.on('dialogue:say', ({ priority }) => { if (firstLine < 0 && priority !== 'low') firstLine = clock; });
  const held: [number, boolean][] = [];
  game.events.emit('game:start', { resumed: true });
  for (let i = 0; i < 80 && firstLine < 0; i++) {
    game.tick(0.05);
    held.push([clock, due.get('line-due') === true]);
    clock += 0.05;
  }
  // Gerold's greeting is scheduled 1.8 s into the beat: the cards wait for it from 1.5 s before.
  expect(firstLine).toBeGreaterThan(1.5);
  const before = held.filter(([at]) => at >= firstLine - 1.4 && at < firstLine);
  expect(before.length).toBeGreaterThan(20);
  expect(before.every(([, on]) => on)).toBe(true);
});

it('pays for „Sich stellen“ as soon as Jost closes while the climax still holds level cards', async () => {
  const quest = 'q.k4.stellen';
  const initial = createInitialState();
  initial.era = 'today';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_12' };
  initial.systems.quests = { ...createQuestSlice(), tracked: [quest], quests: {
    [quest]: { state: 'active', counts: { zwinger: 1 }, t: 0 },
  } };
  const game = await boot(initial, { reducedMotion: true });
  const cards = new CardDirector(game.ctx.ui.hud, game.ctx.ui.modals);
  Object.assign(game.ctx.ui, { cards });
  Object.assign(game.ctx.ui.hud, { noticeDock: new Element() });
  game.initQuests();
  const dialogue = game.dialogue();
  const beatNow = () => game.state.state.systems.story!.beat;
  game.events.emit('game:start', { resumed: true });
  game.tick();

  // „Sich stellen“: the level card earned on the way in („Stufe XI“ in round 22) asks and waits.
  expect(beatNow()).toBe('k4_12');
  expect(cards.climax).toBe(true);
  // Nothing else holds the slot at this moment: the climax alone keeps the cards back.
  expect(cards.holdReasons()).toEqual(['climax']);
  for (const token of ['level', 'skill', 'reward']) expect(cards.claim(token), token).toBe(false);
  // Pause: no clock moves, and nothing is dropped. The cards still wait when play goes on.
  for (let i = 0; i < 120; i++) cards.tick(1 / 60, true);
  expect(cards.claim('level')).toBe(false);

  game.events.emit('hunt:finale', { outcome: 'calmed' });
  game.tick();
  game.events.emit('hunt:finale', { outcome: 'faded' });
  game.tick();
  game.tick();
  expect(beatNow()).toBe('k4_13');
  expect(cards.climax).toBe(true);

  // Jost: the conversation holds the slot; the hand-over pays out, and the payout card waits.
  game.events.emit('npc:talk', { npc: 'pikeur', chapter: 'k4', topic: 'greet' });
  game.tick();
  expect(window.kq!.quests!.state().quests[quest]!.state).toBe('ready');
  cards.hold('talk', true);
  game.events.emit('quest:turnin', { id: quest, npc: 'pikeur' });
  expect(window.kq!.quests!.state().quests[quest]!.state).toBe('done');
  expect(window.kq!.quests!.rewardPending()).toBe(1);
  expect(cards.holdReasons()).toContain('climax');

  for (let i = 0; i < 400 && beatNow() !== 'k4_13b'; i++) game.tick(1 / 60);
  expect(beatNow()).toBe('k4_13b');
  expect(cards.climax).toBe(true);
  expect(window.kq!.quests!.reward()).toBe(false);
  cards.hold('talk', false);
  for (let i = 0; i < 48 && !window.kq!.quests!.reward(); i++) {
    game.tick(0.25);
    cards.tick(0.25);
  }
  expect(beatNow()).toBe('k4_13b');
  expect(window.kq!.quests!.rewardPending(), JSON.stringify({ dialogue: dialogue.state().dialogue, reasons: cards.holdReasons(), payoutReady: game.ctx.storySpeech?.payoutReady })).toBe(0);
  expect(window.kq!.quests!.reward()).toBe(true);
  expect(cards.claim('level')).toBe(false);
  for (let i = 0; i < 24; i++) {
    game.tick(0.25);
    cards.tick(0.25);
  }
  expect(window.kq!.quests!.reward()).toBe(false);
  expect(dialogue.state().beat).toBe('k4_13b');

});

it('marks the climax beats of the campaign and nothing in the tour', () => {
  const marked = (file: string) => (JSON.parse(readFileSync(new URL(`../content/story/${file}`, import.meta.url), 'utf8')) as { beats: { id: string; climax?: boolean }[] })
    .beats.filter((entry) => entry.climax).map((entry) => entry.id);
  expect(marked('00-tour.story.json')).toEqual([]);
  expect(marked('01-kapitel-1.story.json')).toEqual(['k1_13', 'k1_14', 'k1_14b', 'k1_14c']);
  expect(marked('02-kapitel-2.story.json')).toEqual(['k2_8', 'k2_10', 'k2_11']);
  // Not k3_2 (review of PR 222): the Strohmann's beat is open ground with side quests in it (the
  // Kabinett, after the grey book). Not k3_3 either (train 31): the Strohmann's payout and level
  // card come on the way up the stair, within seconds of the fight, not after the whole palace.
  expect(marked('03-kapitel-3.story.json')).toEqual(['k3_4', 'k3_5', 'k3_8']);
  expect(marked('04-kapitel-4.story.json')).toEqual(['k4_6', 'k4_9', 'k4_10', 'k4_11', 'k4_12', 'k4_13', 'k4_13b']);
  expect(marked('05-enden.story.json')).toEqual(['e1', 'e2', 'e3']);
});

it('introduces Nikel Pfeiffer before Marlene mentions the street named after him', async () => {
  const initial = createInitialState();
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_0' };
  const game = await boot(initial, { reducedMotion: true });
  game.events.emit('game:start', { resumed: true });
  game.events.emit('dialogue:say', { speaker: 'laub', text: 'Februar.', ms: 3000 });
  game.events.emit('clue:found', { id: 'clue.k2.marlene', kind: 'story' });
  for (let step = 0; step < 160; step++) game.tick(0.25);
  expect(game.dialogue().shown().filter(id => id.startsWith('marlene.k2.') && !id.endsWith('.morgen')))
    .toEqual(['marlene.k2.pfeiffer', 'marlene.k2.rohrbach']);
});

it('shows the shipped lantern and return instruction once when a receipt arrives during it', async () => {
  const initial = createInitialState();
  initial.era = '1789';
  initial.flags['k1.b'] = true;
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_3' };
  const game = await boot(initial, { withChronik: true, reducedMotion: true });
  const hud = { inAction: false, holdToast: noop, closeToast: noop, showToast: vi.fn<(text: string, kind?: string) => void>() };
  const cards = new CardDirector(hud, game.ctx.ui.modals);
  const lampTips = () => hud.showToast.mock.calls.filter(([text]) => String(text).startsWith('Die Laterne brennt nicht ewig'));
  Object.assign(game.ctx.ui, { cards, toast: cards.enqueueToast.bind(cards) });
  game.events.emit('game:start', { resumed: true });
  for (let frame = 0; frame < 500 && !lampTips().length; frame++) {
    game.tick(0.1);
    cards.tick(0.1);
  }
  expect(lampTips()).toHaveLength(1);
  cards.enqueueToast('Gezählt: 19 Häuschen', 2600, undefined, 'receipt');
  for (let frame = 0; frame < 140; frame++) {
    game.tick(0.1);
    cards.tick(0.1);
  }
  expect(lampTips()).toHaveLength(1);
  expect(hud.showToast).toHaveBeenCalledWith('Gezählt: 19 Häuschen', 'receipt');
});

it('shows the crouch prompt only at the deer objective, before a standing player can flush the shipped doe', async () => {
  const game = await boot(createInitialState(), { reducedMotion: true });
  const dialogue = game.dialogue();
  const herd: Deer[] = [];
  game.events.on('animal:request', (action) => {
    const req = toRequest(action);
    if (req?.op === 'spawn' && req.kind === 'reh' && req.id === 'ricke') herd.push(createDeer(req));
  });
  const player = new Player({
    heightAt: () => 0, collide: (x, z) => ({ x, z, hit: false }), waterDepth: () => -Infinity,
    bounds: () => ({ x0: 0, x1: 2000, z0: -2000, z1: 2000 }),
    coverAt: () => 0, surfaceAt: () => 'meadow', canFly: () => false,
  }, game.ctx.input, game.events);
  Object.assign(game.ctx, { player });
  Object.assign(game.ctx.input, { isDown: (action: string) => action === 'forward' });
  dialogue.goto('tour', 't9');
  for (let frame = 0; frame < 100 && !herd.length; frame++) game.tick(0.1);
  expect(herd).toHaveLength(1);
  const doe = herd[0]!;
  player.teleport(doe.x, doe.z + 75, 0);
  let promptedAt = -1;
  let flightAt = -1;
  for (let frame = 0; frame < 1500 && flightAt < 0; frame++) {
    player.update(1 / 60);
    game.tick();
    if (promptedAt < 0 && game.prompt.mock.calls.some(([, text]) => typeof text === 'string' && text.startsWith('Geduckt heran'))) {
      expect(dialogue.state().beat).toBe('t10');
      expect(game.state.state.systems.story?.objective).toMatchObject({ id: 'tour.reh' });
      promptedAt = frame;
    }
    const events = stepDeerHerd(herd, 1 / 60, {
      player: { x: player.position.x, z: player.position.z, speed: player.stats.speed, stance: player.stance },
    });
    if (events.some((event) => event.type === 'animal:fled')) flightAt = frame;
  }
  expect(flightAt).toBeGreaterThan(0);
  expect(promptedAt).toBeGreaterThanOrEqual(0);
  expect(promptedAt).toBeLessThan(flightAt);
});

it('lets the Imhoff lines finish before showing queued chestnut and staff tips at the Weiher', async () => {
  const initial = createInitialState();
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'tour', beat: 't12' };
  const game = await boot(initial);
  const dialogue = game.dialogue();
  const hud = {
    inAction: false, holdToast: noop, closeToast: noop,
    showToast: vi.fn((text: string) => {
      if (/Sammle fünf|Stab/.test(text)) expect(dialogue.state().dialogue).toBeNull();
    }),
  };
  const cards = new CardDirector(hud, game.ctx.ui.modals);
  cards.dialogueOpen = () => game.storyLayer.byTestId('dialogue')?.classList.contains('kqs-show') === true;
  Object.assign(game.ctx.ui, { cards, toast: cards.enqueueToast.bind(cards) });
  const player = installVisitor(game);
  player.teleport(895.5, -843.5);
  Object.assign(game.ctx.input, { enabled: true, muted: new Set() });
  Object.assign(game.ctx, { quality: { level: 'high', listeners: [] } });
  const pack = game.state.slice('progression', createProgressionSlice);
  const items = new ProgressionCore(() => pack, {
    emit: (name, payload) => game.events.emit(name, payload), item: itemDef,
    setMembers: () => [], statOptions: () => ({}), setLevelFlag: noop,
  });
  game.events.on('item:grant', ({ item, count, reason, quiet }) => items.grantItem(item, count, { reason, quiet }));
  forage.init(game.ctx);
  try {
    game.events.emit('game:start', { resumed: true });
    items.grantItem('item.kastanie', 1, { reason: 'pickup' });
    game.events.emit('npc:arrived', { npc: 'imhoff', at: 'weiher', route: 'p-fuehrung', skipped: false });
    for (let frame = 0; frame < 550; frame++) {
      player.update(0.1);
      game.tick(0.1);
      forage.update(0.1);
      cards.tick(0.1);
    }
  } finally {
    forage.dispose();
  }
  expect(dialogue.shown()).toContain('imhoff.t.station3c');
  expect(hud.showToast).toHaveBeenCalledWith(expect.stringContaining('Sammle fünf'));
  expect(hud.showToast).toHaveBeenCalledWith(cutHintText(game.ctx.input));
});

it.each(['leuchten', 'dunkel'] as const)('starts the spring greeting before the %s lantern callback', async (choice) => {
  const initial = createInitialState();
  initial.flags['flag.k2_tor'] = choice;
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_12' };
  const game = await boot(initial, { reducedMotion: true });
  const dialogue = game.dialogue();
  game.events.emit('game:start', { resumed: true });
  for (let frame = 0; frame < 250; frame++) game.tick(0.1);
  const callback = choice === 'leuchten' ? 'laub.k2.tor_licht' : 'laub.k2.tor_dunkel';
  expect(dialogue.shown().filter((id) => id === 'marlene.k2.abend' || id === callback))
    .toEqual(['marlene.k2.abend', callback]);
});

it('offers the shipped Matthes question only once Hanne’s quest is accepted', async () => {
  const initial = createInitialState();
  initial.era = '1789';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_3' };
  const game = await boot(initial, { withChronik: true });
  game.initQuests();
  const lines = talkLines(game.ctx.content.dialogue.values(), 'soll', 'k1');
  const topics = () => availableTopics(lines, 'soll', 'k1', {
    era: '1789', chapter: 'k1', beat: 'k1_3', flags: game.state.state.flags,
  });
  game.events.emit('quest:command', { op: 'offer', id: 'q.k1.lohn' });
  expect(topics()).not.toContain('matthes');
  game.events.emit('quest:accept', { id: 'q.k1.lohn', npc: 'hanne' });
  expect(topics()).toContain('matthes');
  game.events.emit('npc:talk', { chapter: 'k1', npc: 'soll', topic: 'matthes' });
  expect(game.state.state.systems.quests?.quests['q.k1.lohn']?.counts.soll).toBe(1);
});

it('holds Laub’s Küchenhof directions before the next speaker on Continue', async () => {
  const initial = createInitialState();
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_0' };
  const game = await boot(initial, { campaign: true, reducedMotion: true });
  game.initQuests();
  const radio = game.dialogue();
  game.events.emit('game:start', { resumed: true });
  const opening = 'Juli dreiundneunzig. Gehen Sie in den Ehrenhof';
  let first = -1;
  let next = -1;
  for (let step = 0; step < 240; step++) {
    game.tick(0.1);
    const line = radio.state().dialogue;
    if (first < 0 && line?.text.startsWith(opening)) first = step;
    if (first >= 0 && step - first < 20) expect(line?.text.startsWith(opening)).toBe(true);
    if (first >= 0 && line?.speaker === 'marlene') { next = step; break; }
  }
  expect(first).toBeGreaterThanOrEqual(0);
  expect((next - first) / 10).toBeGreaterThanOrEqual(2);
});

it('continues the wind stop without restarting the dogs’ one-time run', async () => {
  const initial = createInitialState();
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'tour', beat: 't8' };
  const game = await boot(initial);
  const animal = vi.fn();
  game.events.on('animal:request', animal);
  game.events.emit('game:start', { resumed: true });
  for (let i = 0; i < 12; i++) game.tick(0.25);
  expect(animal.mock.calls.filter(([req]) => req.op === 'run')).toEqual([]);
  for (let i = 0; i < 120; i++) game.tick(0.25);
  expect(game.state.state.systems.story?.beat).toBe('t9');
});

it('keeps the preceding save through the fall and writes the completed wake', async () => {
  const initial = createInitialState();
  initial.era = '1789';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_1' };
  const game = await boot(initial);
  game.save.capturePlayer = (pose) => game.player.writeState(pose);
  game.events.emit('game:start', { resumed: true });
  expect(game.save.autosave('before-fall', true)).toBe(true);
  const prior = game.save.readRaw();
  game.events.emit('player:died', { by: 'streuner' });
  expect(game.save.flushAutosave('hidden')).toBe(false);
  game.events.emit('player:caught', { by: 'combat' });
  expect(game.save.flushAutosave('pagehide')).toBe(false);
  expect(game.save.readRaw()).toBe(prior);
  for (let i = 0; i < 16; i++) game.tick(0.25);
  expect(game.save.held).toBe(false);
  expect(game.save.peek()).toMatchObject({ era: 'today', player: game.player.position });
});

it.each(['k2', 'k3'])('Continue at the start of %s grants Marlene’s pending clue once', async (chapter) => {
  const initial = createInitialState();
  const line = `marlene.${chapter}.morgen`;
  const clue = `clue.${chapter}.marlene`;
  initial.systems.story = { ...createStorySlice(), active: true, chapter, beat: `${chapter}_0`, said: [line] };
  const game = await boot(initial, { withChronik: true });
  const dialogue = game.dialogue();
  expect(game.save.save()).toBe(true);
  for (let attempt = 0; attempt < 2; attempt++) {
    expect(game.save.load()).toBe(true);
    game.events.emit('game:start', { resumed: true });
    for (let i = 0; i < 60; i++) game.tick(0.25);
    expect(game.state.state.inventory.clues.filter((id) => id === clue)).toEqual([clue]);
    expect(dialogue.shown()).not.toContain(line);
    expect(game.save.save()).toBe(true);
  }
});

it('names the Ehrenhof on waking after the July fire reaches its limit', async () => {
  const initial = createInitialState();
  initial.era = '1793-07';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_3' };
  const game = await boot(initial, { reducedMotion: true });
  game.events.emit('game:start', { resumed: true });
  game.events.emit('player:caught', { by: 'fire' });
  for (let i = 0; i < 150; i++) game.tick();
  expect(game.era.current).toBe('today');
  expect(game.player.position).toMatchObject({ x: 1213, z: -1111 });
  expect(game.storyLayer.byTestId('story-curtain')?.textContent).toContain('am Ehrenhof');
});

it.each([false, true])('shows and clears the Ehrenhof return prompt at the actual Q anchor (touch: %s)', async (touch) => {
  const initial = createInitialState();
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_2' };
  const { ctx, events, player, prompt, pressShift, tick } = await boot(initial);
  Object.defineProperty(ctx.input, 'touchMode', { value: touch });
  events.emit('game:start', { resumed: true });
  const anchor = { x: 1210, z: -1114 };
  player.teleport(anchor.x + 36, anchor.z);
  tick();
  story.frame(0.1);
  expect(prompt).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), 'shift-anchor');

  player.teleport(anchor.x, anchor.z);
  story.frame(0.1);
  expect(prompt).toHaveBeenLastCalledWith(touch ? 'Epoche' : 'Q', 'Zurück in die Vergangenheit', 'shift-anchor', { objective: true });
  pressShift();
  tick();
  expect(ctx.era.current).toBe('1793-07');
  story.frame(0.1);
  expect(prompt).toHaveBeenLastCalledWith(null, undefined, 'shift-anchor');
});

it('does not send the player home when the Q that crossed at the anchor is still held (F-Z3)', async () => {
  const initial = createInitialState();
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_2' };
  const game = await boot(initial);
  game.events.emit('game:start', { resumed: true });
  const requests = vi.fn();
  game.events.on('shift:request', requests);
  game.player.teleport(1210, -1114);
  game.tick();
  game.pressShift();
  game.holdShift(true);
  game.tick();
  expect(game.era.current).toBe('1793-07');
  for (let i = 0; i < 180; i++) game.tick();
  expect(requests).toHaveBeenCalledTimes(1);
  // a fresh hold after a release still brings the player home
  game.holdShift(false);
  game.tick();
  game.holdShift(true);
  for (let i = 0; i < 80; i++) game.tick();
  expect(requests).toHaveBeenLastCalledWith(expect.objectContaining({ to: 'today', reason: 'return' }));
});

it('continues a Q hold through the court escort freeze', async () => {
  const initial = createInitialState();
  initial.era = '1789';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_1' };
  const game = await boot(initial);
  game.events.emit('game:start', { resumed: true });
  const requests = vi.fn();
  game.events.on('shift:request', requests);
  game.holdShift(true);
  for (let i = 0; i < 60; i++) game.tick();
  expect(requests).not.toHaveBeenCalled();
  game.player.frozen = true;
  for (let i = 0; i < 24; i++) game.tick();
  expect(requests).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ to: 'today', reason: 'return' }));
});

it.each([false, true])('keeps the Brunnen return reachable on Continue (touch: %s)', async (touchMode) => {
  const initial = createInitialState();
  initial.era = '1796';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_9' };
  const game = await boot(initial, { reducedMotion: touchMode });
  game.ctx.input.touchMode = touchMode;
  game.initQuests();
  game.player.teleport(1465, -1450);
  game.events.emit('game:start', { resumed: true });
  for (let i = 0; i < 8; i++) game.tick(0.25);
  quests.frame(0.1);
  expect(game.ctx.ui.hud.questLead).toMatchObject({ shift: true, target: { x: 1386, z: -1477 } });
  game.pressShift();
  game.tick();
  expect(game.ctx.ui.feedback).toHaveBeenLastCalledWith('Hier ist kein Ankerpunkt. Geh zur Markierung.');
  expect(game.era.current).toBe('1796');
  game.player.teleport(1386, -1477);
  story.frame(0.1);
  expect(game.prompt).toHaveBeenLastCalledWith(touchMode ? 'Epoche' : 'Q', 'Ins Heute wechseln', 'shift-anchor', { objective: true });
  game.pressShift();
  game.tick();
  expect(game.era.current).toBe('today');
  expect(game.player.position).toMatchObject({ x: 1386, z: -1477 });
});

it('holds the oil for dialogue but lets it burn through a low-oil bark', async () => {
  const { ctx, events, tick } = await boot(createInitialState());
  events.emit('dialogue:say', { id: 'laub.bark.lantern_low.01', speaker: 'laub', text: 'Ihr Öl geht zur Neige.' });
  tick(0.1);
  expect(ctx.storySpeech?.active).toBe(false);
  events.emit('dialogue:say', { id: 'laub.story.oil.low', speaker: 'laub', text: 'Das Öl wird knapp.', priority: 'now' });
  expect(ctx.storySpeech?.active).toBe(false);
  for (let i = 0; i < 16; i++) tick(0.25);
  expect(ctx.storySpeech?.active).toBe(true);
});

describe('the frost patrol on Continue', () => {
  function frostSave() {
    const initial = createInitialState();
    initial.era = '1793-02';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_2' };
    return initial;
  }

  it('restores the hedge and an interrupted patrol spawn, then keeps the Orangerie lead through a knockout', async () => {
    const initial = frostSave();
    initial.flags['k2.augen'] = true;
    initial.flags['hunt.cones'] = true;
    initial.systems.story!.objective = { id: 'k2.leise', text: 'Laterne aus', x: 1478, z: -584 };
    const game = await boot(initial, { reducedMotion: true });
    const packs = vi.fn();
    game.events.on('threat:configure', packs);
    game.player.teleport(1495, -564);
    game.events.emit('game:start', { resumed: true });
    expect(packs).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: 'pack', active: true, mode: 'patrol' }));
    game.tick();
    expect(game.state.state.systems.story?.objective).toMatchObject({ id: 'k2.reagieren', x: 1500, z: -542 });

    game.events.emit('hunt:alert', { level: 1, state: 'chasing' });
    game.tick();
    expect(game.state.state.systems.story?.objective?.id).toBe('k2.lauf');
    game.player.teleport(1478, -584);
    game.tick();
    expect(game.state.state.systems.story?.objective?.id).toBe('k2.orangerie');
    expect(game.state.state.flags['hunt.cones']).toBeUndefined();

    packs.mockClear();
    game.events.emit('player:caught', { by: 'combat' });
    for (let i = 0; i < 240; i++) game.tick();
    expect(game.era.current).toBe('today');
    expect(game.state.state.systems.story?.objective?.id).toBe('k2.heim');
    game.era.set('1793-02');
    game.player.teleport(1500, -542);
    for (let i = 0; i < 420; i++) game.tick();
    expect(game.state.state.systems.story?.objective?.id).toBe('k2.orangerie');
    expect(packs).not.toHaveBeenCalledWith(expect.objectContaining({ kind: 'pack', active: true }));
  });

  it('does not spawn the patrol behind the player when they reach the hedge during the warning', async () => {
    const game = await boot(frostSave());
    const packs = vi.fn();
    game.events.on('threat:configure', packs);
    game.player.teleport(1500, -542);
    game.events.emit('game:start', { resumed: true });
    game.tick();
    expect(game.state.state.systems.story?.objective?.id).toBe('k2.reagieren');
    game.player.setStance('crouch');
    game.tick();
    expect(game.state.state.systems.story?.objective?.id).toBe('k2.leise');
    game.player.teleport(1478, -584);
    game.tick();
    for (let i = 0; i < 420; i++) game.tick();
    expect(game.state.state.systems.story?.objective?.id).toBe('k2.orangerie');
    expect(packs).not.toHaveBeenCalledWith(expect.objectContaining({ kind: 'pack', active: true }));
  });

  it('explains a committed catch and lets Q retry the patrol from the marked Parkzaun', async () => {
    const game = await boot(frostSave(), { reducedMotion: true });
    Object.assign(game.state.mutable.flags, {
      'shift.allowed': true, 'shift.target': '1793-02', 'shift.x': 1680, 'shift.z': -400, 'shift.r': 30,
    });
    const radio = game.dialogue();
    const warning = vi.fn();
    game.events.on('dialogue:say', ({ id }) => { if (id === 'laub.k2.augen' || id === 'laub.k2.augen.dunkel') warning(); });
    game.player.teleport(1500, -542);
    game.events.emit('game:start', { resumed: true });
    game.tick();
    for (let i = 0; i < 13; i++) game.tick(0.25);
    expect(warning).toHaveBeenCalledTimes(1);
    game.events.emit('hunt:alert', { state: 'chasing', level: 1 });
    game.tick();
    expect(game.state.state.systems.story?.objective).toMatchObject({ id: 'k2.lauf', x: 1478, z: -584 });
    game.events.emit('hunt:catch-start', { mode: 'patrol' });
    game.player.teleport(1478, -584);
    game.tick();
    expect(game.state.state.flags['k2.patrol_clear']).toBeUndefined();
    game.events.emit('player:caught', { by: 'pack' });
    expect(game.storyLayer.byTestId('story-curtain')?.textContent).toContain('Die Hunde haben dich gestellt.');
    for (let i = 0; i < 240; i++) game.tick();
    expect(game.era.current).toBe('today');
    expect(radio.shown()).toContain('laub.k2.patrouille-gestellt');
    expect(radio.state().dialogue?.id).toBe('laub.k2.patrouille-gestellt');
    expect(game.state.state.systems.story?.objective).toMatchObject({ id: 'k2.heim', x: 1680, z: -400 });
    game.player.teleport(1680, -400);
    game.pressShift();
    game.tick();
    expect(game.era.current).toBe('1793-02');
    expect(radio.state().dialogue?.id).not.toBe('laub.k2.patrouille-gestellt');
    expect(game.state.state.systems.story?.objective).toMatchObject({ id: 'k2.allee' });
    game.player.teleport(1500, -542);
    for (let i = 0; i < 24; i++) game.tick(0.25);
    expect(warning).toHaveBeenCalledTimes(2);
  });

  it('retains a legacy clear on Continue even if a visit to the present replaced its marker', async () => {
    const initial = frostSave();
    initial.era = 'today';
    initial.systems.story!.fired = ['b:k2_2-augen', 'b:k2_2-sicher'];
    initial.systems.story!.objective = { id: 'k2.heim', text: 'Zum Parkzaun', x: 1680, z: -400 };
    const game = await boot(initial);
    const packs = vi.fn();
    game.events.on('threat:configure', packs);
    expect(game.save.save('patrol')).toBe(true);
    game.pauseReasons.add('title');
    expect(game.save.load('patrol')).toBe(true);
    game.pauseReasons.delete('title');
    game.events.emit('game:start', { resumed: true });
    game.tick();
    expect(game.state.state.systems.story?.objective?.id).toBe('k2.heim');
    game.era.set('1793-02');
    game.player.teleport(1500, -542);
    for (let i = 0; i < 420; i++) game.tick();
    expect(game.state.state.systems.story?.objective?.id).toBe('k2.orangerie');
    expect(packs).not.toHaveBeenCalledWith(expect.objectContaining({ kind: 'pack', active: true }));
  });

  it('omits the Parkzaun direction when an early Orangerie clue has moved the return anchor', async () => {
    const initial = frostSave();
    initial.inventory.clues.push('clue.k2.orangerie');
    const game = await boot(initial, { reducedMotion: true });
    const radio = vi.fn();
    game.events.on('dialogue:say', radio);
    game.events.emit('game:start', { resumed: true });
    game.player.teleport(1500, -542);
    game.tick();
    expect(game.state.state.flags['k2.anker_b']).toBe(true);

    game.events.emit('player:caught', { by: 'pack' });
    for (let i = 0; i < 240; i++) game.tick();
    expect(game.era.current).toBe('today');
    expect(game.state.state.systems.story?.objective).toMatchObject({ id: 'k2.heim', x: 1222, z: -1118 });
    expect(radio).toHaveBeenCalledWith(expect.objectContaining({ text: 'Die Hunde haben Sie gestellt. Folgen Sie der Nadel zurück in die Nacht.' }));
    expect(radio).not.toHaveBeenCalledWith(expect.objectContaining({ id: 'laub.k2.patrouille-gestellt' }));
  });
});

it('lets the player release the real k2_4 listen hold and read the Wachbuch at once', async () => {
  const initial = createInitialState();
  initial.era = '1793-02';
  initial.inventory.clues = ['clue.k2.orangerie'];
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_4' };
  const id = 'q.k2.wachbuch';
  initial.systems.quests = { ...createQuestSlice(), tracked: [id], quests: {
    'q.k2.spur': { state: 'done', counts: {}, t: 0 },
    [id]: { state: 'active', counts: { lichter: 4 }, t: 0 },
  } };
  const game = await boot(initial, { withChronik: true });
  const radio = game.dialogue();
  game.initQuests();
  const book = game.ctx.content.clues.get('clue.k2.wachbuch')!;
  game.player.teleport(book.where.x, book.where.z);
  game.events.emit('game:start', { resumed: true });
  const tick = (s: number) => { for (let i = 0; i < Math.round(s * 10); i++) game.tick(0.1); };
  tick(1);
  expect(window.kq!.chronik!.echo().id).toBeNull();
  game.pressInteract();
  game.holdListen(true);
  tick(12.1);
  expect(window.kq!.chronik!.echo().id).toBe('clue.k2.wache');
  expect(game.state.state.inventory.clues).not.toContain('clue.k2.wache');
  expect(game.prompt.mock.calls.filter(([, , src]) => src === 'chronik').at(-1)?.[1]).not.toBe('Wachbuch lesen');
  game.holdListen(false);
  tick(0.1);
  expect(game.prompt).toHaveBeenLastCalledWith('E', 'Wachbuch lesen', 'chronik', { objective: true });
  game.pressInteract();
  tick(0.2);
  expect(game.state.state.systems.quests?.quests[id]?.state).toBe('done');
  expect(radio.state().beat).toBe('k2_5');
});

it('briefs the Wachhaus fight once on the final approach', async () => {
  const initial = createInitialState();
  initial.era = '1793-02';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_4' };
  const game = await boot(initial, { reducedMotion: true });
  const radio = game.dialogue();
  game.initQuests();
  const heard = vi.fn();
  game.events.on('dialogue:say', heard);
  game.player.teleport(1212, -1100);
  game.events.emit('game:start', { resumed: true });
  for (let i = 0; i < 40; i++) game.tick(0.25);
  game.player.teleport(1200, -1109);
  for (let i = 0; i < 8; i++) game.tick(0.25);
  expect(radio.state().dialogue?.id).toBe('laub.k2.irrlichter');
  expect(heard.mock.calls.map(([line]) => line.text).filter((line: string) => /Wachhaus|Spur auf|Funke|Irrlichter/.test(line)))
    .toEqual([expect.stringContaining('was kein Funke ist')]);
});

it('leads the July escapee from the south-west exit round to the garden patrol before the Pforte', async () => {
  // The escape now ends outside the south-west door (k3.hinaus at 1233,-1103). A straight lead from
  // there to the Pforte passes 30 m west of the garden sentries, so the patrol would never be met.
  const initial = createInitialState();
  initial.era = '1793-07';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_6' };
  initial.systems.quests = { ...createQuestSlice(), tracked: ['q.k3.festsaal'], quests: {
    'q.k3.festsaal': { state: 'active', counts: { saal: 1, wahl: 1, hinaus: 1 }, t: 0 },
  } };
  const game = await boot(initial, { reducedMotion: true });
  game.initQuests();
  game.events.emit('game:start', { resumed: true });
  game.player.teleport(1233, -1103);
  game.tick(0.25);
  quests.frame(0.25);
  expect(game.state.state.systems.story?.objective).toMatchObject({ id: 'k3.garten', x: 1300, z: -1170 });
  expect(game.ctx.ui.hud.questLead?.target).toMatchObject({ x: 1300, z: -1170 });
  game.player.teleport(1298, -1172);
  game.tick(0.25);
  quests.frame(0.25);
  expect(game.state.state.systems.story?.objective?.id).not.toBe('k3.garten');
  expect(game.ctx.ui.hud.questLead?.target).toMatchObject({ x: 1270, z: -1293 });
});

it('leads straight from the vestibule to the actual Schreibkabinett listening position', async () => {
  const initial = createInitialState();
  initial.era = '1793-02';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_5' };
  const game = await boot(initial);
  const radio = game.dialogue();
  game.events.emit('game:start', { resumed: true });
  game.player.teleport(1262, -1126);
  radio.room('B01.1.eg-vestibuel');
  game.tick();
  expect(game.state.state.systems.story?.objective).toMatchObject({ id: 'k2.kabinett', x: 1268.3, z: -1113.5 });
});

it.each([false, true])('prompts a prone player to stand before talking to the Pikeur (touch: %s)', async (touch) => {
  const initial = createInitialState();
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_12' };
  const game = await boot(initial);
  Object.assign(game.ctx.input, { touchMode: touch });
  game.events.emit('game:start', { resumed: true });
  game.player.setStance('prone');
  game.events.emit('hunt:finale', { outcome: 'faded' });
  game.tick();
  expect(game.prompt).toHaveBeenCalledWith(touch ? 'Hinlegen' : 'X', touch ? 'Zum Aufstehen den Knopf Hinlegen noch einmal antippen.' : 'Aufstehen', 'finale-stand', { objective: true });
  game.player.setStance('stand');
  game.tick();
  expect(game.prompt).toHaveBeenLastCalledWith(null, undefined, 'finale-stand');
});

it('keeps the live Parforce leg on Continue and when doubling back past the terrace', async () => {
  const initial = createInitialState();
  initial.era = '1793-02';
  initial.flags['k2.jagd_laeuft'] = true;
  initial.flags['k2.w4'] = true;
  initial.inventory.clues.push('clue.k2.landremont');
  initial.systems.hunt = { pack: { era: initial.era, opts: { mode: 'parforce' } } };
  const objective = { id: 'k2.hang', text: 'Weiter um die Orangerie-Mauer', x: 1320, z: -940 };
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_10', objective };
  const game = await boot(initial);
  const echo = vi.fn();
  game.events.on('echo:play', echo);
  game.player.teleport(1302, -975);
  game.pauseReasons.add('title');
  expect(game.save.save()).toBe(true);
  expect(game.save.load()).toBe(true);
  game.pauseReasons.delete('title');
  game.events.emit('game:start', { resumed: true });
  game.tick();
  expect(game.state.state.systems.story?.objective).toEqual(objective);

  for (const [x, z] of [[1290, -1018], [1237, -1066]] as const) {
    game.player.teleport(x, z);
    game.tick();
    expect(game.state.state.systems.story?.objective).toEqual(objective);
  }
  expect(echo).not.toHaveBeenCalled();
  game.player.teleport(1320, -940);
  game.tick();
  expect(game.state.state.systems.story?.objective).toMatchObject({ x: 1250, z: -915 });
  game.player.teleport(1250, -915);
  game.tick();
  expect(game.state.state.systems.story?.objective).toMatchObject({ id: 'k2.damm', x: 819, z: -875 });
});

it('shows the resolved walking leg in the touch dialogue footer during a tracked quest', async () => {
  const game = await boot(createInitialState(), { reducedMotion: true });
  Object.defineProperty(game.ctx.input, 'touchMode', { value: true });
  game.ctx.ui.hud.questLead = { target: { x: 1250, z: -915 }, tracker: true, shift: false,
    label: 'Am Nordende der Orangerie nach Westen den Hang hinab' };
  game.events.emit('dialogue:say', { speaker: 'laub', text: 'Weiter.' });
  game.tick();
  story.frame(0.1);
  expect(game.storyLayer.byTestId('dialogue-goal')?.textContent)
    .toBe('◆ Am Nordende der Orangerie nach Westen den Hang hinab');
});

it('keeps the resolved objective when the story republishes the objective', async () => {
  const game = await boot(createInitialState());
  const hud = game.ctx.ui.hud;
  const view = new ObjectiveView(game.storyLayer as unknown as HTMLElement, hud);
  const objective = { id: 'test.detour', text: 'Zum Tor', x: 1200, z: -1112 };
  view.set(objective);
  hud.questLead = { target: { x: 1200, z: -1116 }, tracker: false, shift: false, story: objective, label: 'Zum Tor' };
  view.frame(0.1, 1200, -1116, 0, { compass: false, visible: true, reducedMotion: true });
  expect(view.line).toBe('Zum Tor');
  view.set({ ...objective, text: 'Am Tor weiter' });
  view.frame(0.1, 1200, -1116, 0, { compass: false, visible: true, reducedMotion: true });
  expect(view.line).toBe('Zum Tor');
});

it.each(['required', 'routine', 'phone', 'idle'])('handles the real thrown-seal warning during %s without queuing it', async (during) => {
  const game = await boot(createInitialState(), { reducedMotion: true });
  const radio = game.dialogue();
  if (during === 'phone') game.events.emit('photo:open', {});
  if (during === 'required') game.events.emit('dialogue:say', {
    id: 'laub.tut.foliant', speaker: 'laub', text: t('combat.foliant.laub'),
  });
  if (during === 'routine') {
    game.events.emit('dialogue:say', { id: 'test.remark', speaker: 'laub', text: 'Am Hof.', priority: 'low' });
    game.tick(0.25);
    expect(radio.state().dialogue?.id).toBe('test.remark');
  }
  game.events.emit('dialogue:say', {
    id: 'laub.tut.dodge', speaker: 'laub',
    text: tInput('combat.tut.dodge.ranged', false, { key: 'Leertaste' }),
    priority: 'now', windup: true, interrupt: true, ms: 2600,
  });
  const plays = during === 'routine' || during === 'idle';
  expect(radio.shown().includes('laub.tut.dodge')).toBe(plays);
  if (during === 'phone') game.events.emit('photo:close', {});
  for (let i = 0; i < 56; i++) game.tick(0.25);
  expect(radio.shown().filter((id) => id === 'laub.tut.dodge')).toHaveLength(plays ? 1 : 0);
});

it('delivers the shipped gate instructions on a continuous approach and retires its running bark', async () => {
  const initial = createInitialState();
  initial.era = '1789';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0b' };
  const game = await boot(initial, { withCourt: true, withChronik: true, reducedMotion: true });
  const radio = game.dialogue();
  game.player.teleport(1001, -881);
  radio.goto('k1', 'k1_0');
  game.era.set('1789');
  radio.flush();
  radio.goto('k1', 'k1_0b');
  game.era.set('1789');
  radio.flush();
  game.events.emit('game:start', { resumed: true });
  let time = 0;
  let admitted = Infinity;
  const toasts: { text: string; time: number }[] = [];
  const cards = new CardDirector({ inAction: false, showToast: (text) => toasts.push({ text, time }), holdToast: noop, closeToast: noop }, game.ctx.ui.modals);
  cards.dialogueOpen = () => radio.state().dialogue !== null;
  Object.assign(game.ctx.ui, { cards, toast: cards.enqueueToast.bind(cards) });
  type Showing = { start: number; end?: number; endedBy?: string };
  const lines: { id: string; emit: number; start?: number; end?: number; endedBy?: string; showings: Showing[] }[] = [];
  game.events.on('dialogue:say', ({ id, text }) => { lines.push({ id: id ?? text, emit: time, showings: [] }); });
  game.events.on('court:admitted', () => { admitted = time; });
  let current: typeof lines[number] | undefined;
  const tick = () => {
    time += 0.1;
    Object.assign(game.ctx.loop, { time });
    game.tick(0.1);
    cards.tick(0.1);
    const dialogue = radio.state().dialogue;
    const id = dialogue?.id ?? dialogue?.text;
    if (id === current?.id) return;
    if (current) {
      Object.assign(current, { end: time, endedBy: id ?? 'cleared' });
      Object.assign(current.showings.at(-1)!, { end: time, endedBy: id ?? 'cleared' });
    }
    current = lines.findLast((line) => line.id === id);
    // Keep the first start: a line cut and resumed later must not look punctual.
    if (current) {
      current.start ??= time;
      current.showings.push({ start: time });
    }
  };
  game.state.mutable.flags['disguise.coat'] = true;
  game.state.mutable.flags['disguise.letter'] = true;
  const table = game.ctx.content.clues.get('clue.k1.brief')!.where;
  game.player.teleport(table.x, table.z);
  tick();
  expect(radio.state().objective?.id).toBe('k1.brief.zuhoeren');
  for (let frame = 0; frame < 300 && radio.state().objective?.id !== 'k1.musterung'; frame++) tick();
  expect(radio.state().objective?.id).toBe('k1.musterung');
  const departure = time;
  // Follow the outside approach around the Orangerie and onto the forecourt.
  for (const [gx, gz] of [[1215, -1003], [1200, -1005], [1195, -1010], [1190, -1030],
    [1185, -1050], [1172, -1085], [1170, -1112], [1191.5, -1112.5]]) {
    while (Math.hypot(game.player.position.x - gx!, game.player.position.z - gz!) > 0.1) {
      const { x, z } = game.player.position;
      const distance = Math.hypot(x - gx!, z - gz!);
      const gateDistance = Math.hypot(x - 1191.5, z + 1112.5);
      const speed = gateDistance < 14 && gateDistance > 12 ? 5 : 3.2;
      game.player.stats.speed = speed;
      const fraction = Math.min(1, speed * 0.1 / distance);
      game.player.teleport(x + (gx! - x) * fraction, z + (gz! - z) * fraction);
      tick();
    }
  }
  game.player.stats.speed = 0;
  const arrived = time;
  game.holdListen(true);
  for (let i = 0; i < 250; i++) tick();
  expect(admitted, JSON.stringify({ lines, court: window.kq?.court?.state() })).toBeLessThan(time);
  for (const id of ['laub.k1.brief', 'laub.k1.erlaubnis']) {
    const line = lines.find((entry) => entry.id === id);
    expect(line?.end, JSON.stringify(lines)).toBeLessThanOrEqual(departure);
  }
  expect(lines.map(({ id }) => id)).not.toContain('laub.k1.umgang');
  const instruction = lines.find(({ id }) => id === 'laub.k1.musterung');
  expect(instruction?.start, JSON.stringify(lines)).toBeLessThan(admitted);
  expect(instruction!.start! - instruction!.emit).toBeLessThanOrEqual(6);
  // The held-letter instruction is read on the approach, not only once the visitor stands at the gate.
  expect(arrived - instruction!.start!, JSON.stringify({ lines, arrived })).toBeGreaterThanOrEqual(5);
  expect(instruction?.showings.map(({ endedBy }) => endedBy)).not.toContain('wache.k1.rennen');
  const bark = lines.find((entry) => entry.id === 'wache.k1.rennen');
  expect(bark).toBeDefined();
  expect(bark?.start === undefined || bark.start - bark.emit <= 0.4, JSON.stringify(lines)).toBe(true);
  console.info('Walking gate', JSON.stringify({ lines, departure, admitted, toasts }));
  const receipt = toasts.find(({ text }) => text === 'Eingelassen.');
  expect(receipt && receipt.time - admitted, JSON.stringify({ lines, toasts, admitted })).toBeLessThanOrEqual(2);
});

it('keeps the deer approach instruction while a new croucher stops and briefly stands', async () => {
  const game = await boot(createInitialState(), { reducedMotion: true });
  const player = installVisitor(game);
  game.dialogue().goto('tour', 't10');
  player.teleport(727.4, -751.5, Math.atan2(727.4 - 698, -751.5 + 773));
  for (let frame = 0; frame < 60; frame++) game.tick(0.1);
  player.setStance('crouch');
  game.tick(0.1);
  const approach = game.prompt.mock.calls.findLast(([, , owner]) => owner === 'story');
  expect(approach?.[1]).toContain('Langsam heran');
  player.setStance('stand');
  for (let frame = 0; frame < 60; frame++) game.tick(0.1);
  expect(game.prompt.mock.calls.findLast(([, , owner]) => owner === 'story')).toEqual(approach);
  player.setStance('crouch');
  player.teleport(716, -761);
  for (let frame = 0; frame < 100; frame++) game.tick(0.1);
  expect(game.prompt.mock.calls.findLast(([, , owner]) => owner === 'story')?.[1]).toContain('Fotomodus');
});

it('clears the deer approach marker while keeping the photo objective ahead of the visitor', async () => {
  const game = await boot(createInitialState(), { reducedMotion: true });
  const radio = game.dialogue();
  game.player.teleport(727.4, -751.5);
  radio.goto('tour', 't10');
  for (let frame = 0; frame < 60; frame++) game.tick(0.1);
  const goal = game.state.state.systems.story?.objective;
  expect(goal).toMatchObject({ id: 'tour.reh', x: 716, z: -761 });
  game.player.teleport(715, -762);
  game.tick();
  expect(game.state.state.systems.story?.objective).toEqual({ id: 'tour.reh', text: goal?.text });
});

it('offers the shipped Knigge aside only if the visitor stays at the writing table after the letter', async () => {
  const initial = createInitialState();
  initial.era = '1789';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0c' };
  const game = await boot(initial, { reducedMotion: true, withChronik: true });
  const radio = game.dialogue();
  const table = game.ctx.content.clues.get('clue.k1.brief')!.where;
  game.player.teleport(table.x, table.z);
  game.events.emit('game:start', { resumed: true });
  for (let frame = 0; frame < 100 && radio.state().objective?.id !== 'k1.musterung'; frame++) game.tick(0.25);
  expect(radio.state().objective?.id).toBe('k1.musterung');
  expect(radio.shown()).not.toContain('laub.k1.umgang');
  for (let frame = 0; frame < 30; frame++) game.tick(0.25);
  expect(radio.shown()).toContain('laub.k1.umgang');
});

it('drops queued inspection advice as soon as the guard admits the player', async () => {
  const initial = createInitialState();
  initial.era = '1789';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0c' };
  const game = await boot(initial);
  game.events.emit('game:start', { resumed: true });
  game.events.emit('dialogue:say', { speaker: 'laub', text: 'Der Brief.', id: 'test.blocking-line', ms: 4000 });
  game.player.teleport(1191, -1113);
  game.tick();
  game.state.mutable.flags['court.admitted'] = true;
  game.player.teleport(1202, -1150);
  for (let i = 0; i < 720; i++) game.tick();
  expect(game.state.state.systems.story?.beat).toBe('k1_1');
  expect(game.dialogue().shown()).not.toContain('laub.k1.musterung');
});

it('drops queued coat directions when Liese gives the favour', async () => {
  const initial = createInitialState();
  initial.era = '1789';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0b' };
  const game = await boot(initial);
  game.events.emit('game:start', { resumed: true });
  game.events.emit('dialogue:say', { speaker: 'laub', text: 'Ein Rock.', id: 'test.blocking-line', ms: 3000 });
  game.player.teleport(1004.85, -870.3);
  game.tick();
  expect(game.state.state.systems.story?.said).toContain('laub.k1.bleiche');
  game.state.mutable.flags['quest.q.k1.kleider.bitte'] = 1;
  for (let i = 0; i < 600; i++) game.tick();
  expect(game.dialogue().shown()).not.toContain('laub.k1.bleiche');
});

/** Seconds from now until the tour leaves the deer stop (t10), at most `limit`. */
function untilDeerStopEnds(game: { tick(dt?: number): void; state: GameStateStore }, limit = 120): number {
  let t = 0;
  for (; t < limit && game.state.state.systems.story?.beat === 't10'; t += 0.25) game.tick(0.25);
  return t;
}

it.each([true, false])('moves on within 25 s of a flight, also on a Continue saved after it (title: %s)', async (title) => {
  const initial = createInitialState();
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'tour', beat: 't10' };
  const game = await boot(initial, { reducedMotion: true });
  game.events.emit('game:start', { resumed: true });
  game.events.emit('animal:fled', { id: 'ricke', by: 'hit', dist: 14 });
  for (let i = 0; i < 20; i++) game.tick(0.25);
  expect(game.state.state.flags['tour.reh.weg']).toBe(true);
  expect(game.state.state.flags['tour.reh.aus']).toBeUndefined();
  expect(game.save.save('manual')).toBe(true);
  if (title) game.pauseReasons.add('title');
  expect(game.save.load('manual')).toBe(true);
  if (title) {
    game.pauseReasons.delete('title');
    game.events.emit('game:start', { resumed: true });
  }
  // The resumed group still gives the visitor time to regroup after the flight.
  const left = untilDeerStopEnds(game);
  expect(left).toBeGreaterThanOrEqual(3);
  expect(left).toBeLessThanOrEqual(25);
  expect(game.state.state.systems.story?.beat).toBe('t11');
  expect(game.dialogue().shown()).not.toContain('imhoff.t.reh.flucht.tipp');
});

it.each(['player', 'hit'] as const)('moves on within 25 s of a %s flight, early or late in the stop', async (by) => {
  for (const before of [0, 11]) {
    const initial = createInitialState();
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'tour', beat: 't10', said: ['imhoff.t.reh1', 'imhoff.t.reh2'] };
    const game = await boot(initial, { reducedMotion: true });
    const hooks = game.dialogue();
    game.events.emit('game:start', { resumed: true });
    for (let t = 0; t < before; t += 0.25) game.tick(0.25);
    game.events.emit('animal:fled', { id: 'ricke', by, dist: 14 });
    game.tick(0.25);
    expect(game.state.state.systems.story?.objective?.text).toBe('Bei der Gruppe bleiben');
    const left = untilDeerStopEnds(game);
    const shown = hooks.shown();
    expect(shown).toEqual(expect.arrayContaining(['player.photo.weg', 'imhoff.t.reh.flucht']));
    expect(shown.includes('imhoff.t.reh.flucht.tipp')).toBe(by === 'player');
    expect(shown.includes('imhoff.t.reh.schnell')).toBe(by === 'player');
    expect(shown).not.toContain('imhoff.t.reh.tipp');
    expect(left).toBeGreaterThan(5);
    expect(left).toBeLessThanOrEqual(25);
    expect(game.state.state.systems.story?.beat).toBe('t11');
  }
});

it('releases the interrupted line’s waiting action once after its remaining reading time', async () => {
  const initial = createInitialState();
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'tour', beat: 't3' };
  const game = await boot(initial, { reducedMotion: true });
  const departure = vi.fn();
  game.events.on('npc:walk', (event) => {
    if (event.op === 'walk' && event.npc === 'imhoff' && event.to === 'abzweig') departure();
  });
  game.events.emit('game:start', { resumed: true });
  const dialogue = game.dialogue();
  for (let i = 0; i < 80 && dialogue.state().dialogue?.id !== 'imhoff.t.los'; i++) game.tick(0.25);
  for (let i = 0; i < 10; i++) game.tick(0.25);
  expect(dialogue.state().dialogue?.id).toBe('imhoff.t.los');
  expect(departure).not.toHaveBeenCalled();

  game.events.emit('photo:open', {});
  game.events.emit('dialogue:say', { id: 'test.shout', speaker: 'laub', text: 'Halt!', interrupt: true });
  game.events.emit('photo:close', {});
  game.tick();
  expect(dialogue.state().dialogue?.id).toBe('test.shout');
  expect(departure).not.toHaveBeenCalled();
  for (let i = 0; i < 40; i++) game.tick(0.25);
  expect(departure).toHaveBeenCalledOnce();
  expect(dialogue.shown().filter((id) => id === 'imhoff.t.los')).toHaveLength(1);
});

describe('dialogue around map travel', () => {
  it('drops the map prompt as soon as the map is opened but keeps unrelated speech', async () => {
    const game = await boot(createInitialState(), { reducedMotion: true });
    const radio = game.dialogue();
    game.events.emit('dialogue:say', { id: 'laub.travel.map', speaker: 'laub', text: 'Drücken Sie M.', priority: 'low' });
    game.tick(0.1);
    expect(radio.state().dialogue?.id).toBe('laub.travel.map');
    game.events.emit('travel:map-open', {});
    expect(radio.state().dialogue).toBeNull();

    game.events.emit('dialogue:say', { id: 'test.story', speaker: 'laub', text: 'Einen Moment.' });
    game.events.emit('travel:map-open', {});
    expect(radio.state().dialogue?.id).toBe('test.story');
  });

  it('drops local chatter when travelling out of earshot', async () => {
    const game = await boot(createInitialState(), { reducedMotion: true });
    const radio = game.dialogue();
    game.player.teleport(0, 0);
    game.events.emit('dialogue:say', { id: 'laub.skill.test-local', speaker: 'laub', text: 'Sehen Sie hier.' });
    expect(radio.state().dialogue?.id).toBe('laub.skill.test-local');
    game.player.teleport(100, 0);
    game.events.emit('travel:arrived', { id: 'ehrenhof', from: { x: 0, z: 0 } });
    expect(radio.state().dialogue).toBeNull();
  });
});

describe('beat retirement in the story runtime', () => {
  async function dawn(backlogMs = 5200) {
    const initial = createInitialState();
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_14' };
    const game = await boot(initial, { reducedMotion: true });
    game.player.teleport(1059.3, -833.1);
    game.start();
    const dialogue = game.dialogue();
    game.events.emit('dialogue:say', { id: 'test.long', speaker: 'marlene', text: 'Einen Moment.', ms: backlogMs });
    const find = (id: string) => {
      game.state.mutable.inventory.clues.push(id);
      game.events.emit('clue:found', { id, kind: 'dialogue' });
      game.tick(0.25);
    };
    return { ...game, dialogue, find };
  }

  it('shows the completing clue reaction in order after the retirement grace passes', async () => {
    const game = await dawn();
    game.find('clue.k4.foto');
    game.find('clue.k4.nur_steine');
    expect(game.dialogue.state()).toMatchObject({ beat: 'k4_15', dialogue: { id: 'test.long' } });
    for (let i = 0; i < 64; i++) game.tick(0.25);
    expect(game.dialogue.shown()).toEqual(['test.long', 'laub.k4.nur_steine', 'laub.k4.x.luecken']);
  });

  it.each([8000, 15000])('keeps a completing reaction across the endings handoff (backlog: %s ms)', async (ms) => {
    const game = await dawn(ms);
    game.find('clue.k4.foto');
    game.find('clue.k4.nur_steine');
    for (let i = 0; i < 35; i++) game.tick(0.25);
    expect(game.dialogue.state()).toMatchObject({
      chapter: 'k4', beat: 'k4_15',
      dialogue: { id: ms === 8000 ? 'laub.k4.nur_steine' : 'test.long' },
    });
    game.tick(0.25);
    expect(game.dialogue.state()).toMatchObject({ chapter: 'enden', beat: 'e1' });
    if (ms === 8000) {
      expect(game.dialogue.state().dialogue?.id).toBe('laub.k4.nur_steine');
      game.tick(0.25);
      expect(game.dialogue.state().dialogue?.id).toBe('laub.k4.nur_steine');
    } else expect(game.dialogue.state().pendingLines).toBe(2);
    for (let i = 0; i < 24 && !game.dialogue.shown().includes('laub.k4.nur_steine'); i++) game.tick(0.25);
    expect(game.dialogue.shown().filter((id) => id === 'laub.k4.nur_steine')).toHaveLength(1);
    expect(game.dialogue.shown()).not.toContain('marlene.k4.foto');
  });

  it('keeps the story save format while a completing reaction is waiting', async () => {
    const game = await dawn(15000);
    game.find('clue.k4.foto');
    game.find('clue.k4.nur_steine');
    const saved = rawAuto(game.storage).systems.story;
    expect(saved).toMatchObject({ chapter: 'k4', beat: 'k4_15' });
    expect(saved?.said).not.toContain('laub.k4.nur_steine');
    expect(saved).not.toHaveProperty('pendingCompletingDialogue');
    expect(game.dialogue.shown()).toEqual(['test.long']);
  });

  it.each([['k4', 'k4_15'], ['enden', 'e1']])('resumes an unheard completing line once at %s/%s', async (chapter, beat) => {
    const game = await dawn(15000);
    game.find('clue.k4.foto');
    game.find('clue.k4.nur_steine');
    if (chapter === 'enden') for (let i = 0; i < 36; i++) game.tick(0.25);
    const line = 'laub.k4.nur_steine';
    const saved = rawAuto(game.storage);
    expect(saved.systems.story).toMatchObject({ chapter, beat });
    expect(saved.systems.story?.said).not.toContain(line);

    expect(game.save.load('auto')).toBe(true);
    for (let i = 0; i < 40 && !game.dialogue.shown().includes(line); i++) game.tick(0.25);
    expect(game.dialogue.shown().filter((id) => id === line)).toHaveLength(1);
    expect(game.dialogue.state().said).toContain(line);
    // Continue from the same beat after the line appeared. An old extra field is also ignored.
    const delivered = game.dialogue.state().said;
    const legacy = { ...saved, systems: { ...saved.systems, story: {
      ...saved.systems.story, said: delivered, pendingCompletingDialogue: [line],
    } } };
    game.storage.setItem(SAVE_KEY('auto'), JSON.stringify(legacy));
    expect(game.save.load('auto')).toBe(true);
    game.tick(0.25);
    expect(game.dialogue.shown().filter((id) => id === line)).toHaveLength(1);
    game.save.save('auto');
    expect(rawAuto(game.storage).systems.story).not.toHaveProperty('pendingCompletingDialogue');
  });

  it.each([false, true])('finishes Laub’s reaction before opening the ending choice (reload: %s)', async (reload) => {
    const game = await dawn(15000);
    const reaction = 'laub.k4.nur_steine';
    game.find('clue.k4.nur_steine');
    if (reload) {
      expect(game.save.save('manual')).toBe(true);
      expect(game.save.load('manual')).toBe(true);
    }
    game.find('clue.k4.foto');
    const open = vi.fn(() => ({ el: new Element() as unknown as HTMLElement, closed: false, setBody: noop, close: noop }));
    game.ctx.ui.modals.open = open;
    for (let i = 0; i < 100 && !open.mock.calls.length; i++) {
      if (game.dialogue.state().dialogue?.id === reaction) expect(open).not.toHaveBeenCalled();
      game.tick(0.25);
    }
    expect(open).toHaveBeenCalledOnce();
    expect(game.dialogue.state().dialogue?.id).not.toBe(reaction);
    expect(game.dialogue.shown().filter((id) => id === reaction)).toEqual([reaction]);
    expect(JSON.parse(game.storage.getItem(SAVE_KEY(ENDING_SLOT))!).systems.story.said).toContain(reaction);
  });

  it('still expires the earlier clue reaction when it did not complete the beat', async () => {
    const game = await dawn();
    game.find('clue.k4.foto');
    expect(game.dialogue.state()).toMatchObject({ beat: 'k4_14', pendingLines: 1 });
    game.find('clue.k4.nur_steine');
    for (let i = 0; i < 29; i++) game.tick(0.25);
    expect(game.dialogue.shown()).not.toContain('marlene.k4.foto');
  });
});

afterEach(() => {
  chronik.dispose();
  quests.dispose();
  court.dispose();
  story.dispose();
  vi.unstubAllGlobals();
});

function completedEnding(): GameState {
  const state = createInitialState();
  state.systems.story = { ...createStorySlice(), chapter: 'enden', completed: ['enden'], finished: true, ending: 'museum' };
  return state;
}

const rawAuto = (storage: MemoryStorage) => JSON.parse(storage.getItem(SAVE_KEY('auto'))!) as GameState;

describe('ending runtime saves', () => {
  it('writes an inactive story and the free-roam objective to the auto slot after credits', async () => {
    const state = completedEnding();
    Object.assign(state.systems.story!, { active: true, beat: 'e3', completed: [], finished: false });
    const game = await boot(state);
    game.save.save(ENDING_SLOT);
    game.start();
    game.events.emit('credits:done', { skipped: false });
    // the credits autosave already carries the finished story (TASK-045)
    expect(rawAuto(game.storage).systems.story).toMatchObject({ active: false, finished: true });
    game.tick();
    expect(rawAuto(game.storage).systems.story).toMatchObject({
      active: false,
      objective: { id: 'end.frei', text: expect.stringContaining('Ende noch einmal wählen') },
    });
  });

  it.each([true, false])('restores the authored free-roam hint from a legacy save (ending slot: %s)', async (withSlot) => {
    const game = await boot(completedEnding());
    game.save.save('auto');
    if (withSlot) game.save.save(ENDING_SLOT);
    game.start();
    expect(game.save.load('auto')).toBe(true);
    const objective = game.state.state.systems.story?.objective;
    expect(objective).toMatchObject({ id: 'end.frei', text: expect.stringContaining('Frei erkunden') });
    expect(objective?.text.includes('Ende noch einmal wählen')).toBe(withSlot);
    expect(pauseHooks.extraActions?.().length).toBe(withSlot ? 1 : 0);
  });
});

describe('optional quest windows in the story runtime', () => {
  it('keeps Peter available after selecting a completed K3 and shifting to July 1793', async () => {
    const initial = completedEnding();
    const chair = 'q.k3.lehnstuhl';
    const afternoon = 'q.k3.nachmittag';
    const book = 'q.k3.buch';
    const boss = 'q.k3.strohmann';
    const hall = 'q.k3.festsaal';
    const done: QuestProgress = { state: 'done', counts: { schatten: 5, korb: 1 }, t: 20 };
    initial.systems.story!.unlocked.push('k3');
    initial.systems.story!.completed.push('k3');
    initial.systems.quests = { ...createQuestSlice(), quests: { [afternoon]: done, [book]: done, [boss]: done, [hall]: done } };
    initial.systems.progression = { ...createProgressionSlice(), taken: [`${afternoon}.korb.0`] };
    const game = await boot(initial);
    game.initQuests();
    game.start();
    const page = new Element();
    pausePages().find(({ id }) => id === 'chapters')!.render(page as unknown as HTMLElement);
    const chapter = page.children[0]!.children.flatMap((row) => row.children).find((button) => button.attributes.get('data-testid') === 'chapter-k3')!;
    await chapter.listeners.get('click')!();
    expect(game.confirm).toHaveBeenCalledOnce();
    expect(game.state.state.systems.story).toMatchObject({ chapter: 'k3', beat: 'k3_0' });
    game.tick(7);
    game.tick(1.1);
    game.player.teleport(1210, -1114);
    game.pressShift();
    game.tick();
    expect(game.era.current).toBe('1793-07');
    for (let i = 0; i < 120; i++) game.tick();
    expect(game.state.state.systems.story?.beat).toBe('k3_1');
    expect(game.state.state.systems.npc?.placed['peter']).toBeDefined();
    expect(game.state.state.flags[`quest.${chair}`]).toBe('offered');
    expect(game.state.state.flags[`quest.${afternoon}`]).toBe('active');
    expect(game.state.state.flags[`quest.${hall}`]).toBe('done');
    game.events.emit('quest:accept', { id: chair, npc: 'peter' });
    expect(game.state.state.flags[`quest.${chair}`]).toBe('active');
    expect(game.save.load('auto')).toBe(true);
    game.tick();
    expect(game.state.state.systems.story?.beat).toBe('k3_1');
    expect(game.state.state.flags[`quest.${chair}`]).toBe('active');

    const payout = vi.fn();
    game.events.on('xp:grant', payout);
    game.events.on('item:grant', payout);
    game.events.on('codex:unlocked', payout);
    game.events.on('skill:grant', payout);
    game.events.emit('quest:command', { op: 'progress', id: afternoon, objective: 'schatten', n: 5 });
    game.tick();
    expect(game.state.state.flags[`quest.${afternoon}.korb`]).toBe(1);
    game.events.emit('quest:command', { op: 'complete', id: afternoon });
    expect(game.state.state.systems.quests?.quests[afternoon]).toEqual(done);
    expect(game.state.state.systems.quests?.replay?.quests[afternoon]?.state).toBe('done');
    game.events.emit('quest:command', { op: 'complete', id: book });
    expect(payout).not.toHaveBeenCalled();
    game.tick();
    expect(game.state.state.systems.story?.beat).toBe('k3_2');
    game.tick();
    expect(game.state.state.systems.story?.beat).toBe('k3_2');
  });

  it.each([false, true])('keeps the garden tracker on the turn-in after escaping (Continue: %s)', async (resume) => {
    const initial = createInitialState();
    const stale = { id: 'k3.hinaus', text: 'Hinaus in den Garten!', x: 1285, z: -1150 };
    initial.era = '1793-07';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: resume ? 'k3_6' : 'k3_5', objective: stale };
    const quest = 'q.k3.festsaal';
    initial.systems.quests = { ...createQuestSlice(), tracked: [quest], quests: {
      [quest]: { state: resume ? 'ready' : 'active', counts: { saal: 1, wahl: 1, hinaus: resume ? 1 : 0 }, t: 0 },
    } };
    const game = await boot(initial);
    game.initQuests();
    game.dialogue();
    game.events.emit('game:start', { resumed: true });
    if (!resume) {
      game.player.teleport(1284, -1229);
      game.tick();
    }
    expect(game.state.state.systems.story?.beat).toBe('k3_6');
    for (let i = 0; i < 8; i++) {
      game.player.teleport(1270 + i, -1293);
      game.tick(0.25);
      quests.frame(0.25);
      const state = game.state.state;
      expect(window.kq!.quests!.lead(), JSON.stringify({ i, progress: state.systems.quests?.quests[quest],
        hanne: state.systems.npc?.placed.hanne, era: game.era.current }))
        .toMatchObject({ quest, x: 1270.5, z: -1293, label: expect.stringMatching(/^Zurück zu /) });
      expect(game.state.state.systems.story!.objective?.id).not.toBe('k3.hinaus');
    }
  });

  it('closes Pacht after the authored line, horn and shift, and repairs a stale deadline on reload', async () => {
    const initial = createInitialState();
    const pacht = 'q.k4.pacht';
    initial.era = '1796';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_8' };
    initial.systems.quests = { ...createQuestSlice(), tracked: [pacht], quests: {
      [pacht]: { state: 'active', counts: {}, t: 0 },
      'q.k4.standpunkt': { state: 'active', counts: { brunnen: 1, echo: 1 }, t: 0 },
    } };
    const game = await boot(initial, { withFx: true });
    game.initQuests();
    game.start();
    game.player.teleport(1386, -1477);
    const cues: string[] = [];
    game.events.on('dialogue:say', ({ id }) => { if (id === 'laub.k4.gestaendnis_2') cues.push('line'); });
    game.ctx.ui.hud.subtitle = () => { cues.push('horn'); return noop; };
    game.events.on('shift:request', ({ to }) => {
      cues.push('shift');
      game.events.emit('shift:begin', { from: '1796', to });
    });
    game.events.on('quest:failed', ({ id }) => { if (id === pacht) cues.push(game.era.current); });
    const status = () => game.state.state.systems.quests?.quests[pacht]?.state;
    game.tick();
    expect(game.state.state.systems.story?.beat).toBe('k4_9');
    expect(status()).toBe('active');
    game.save.save('stale');
    for (let i = 0; i < 60; i++) game.tick(0.5);
    expect(cues).toEqual(['line', 'horn', 'shift']);
    expect(status()).toBe('active');
    game.era.set('today');
    game.events.emit('shift:done', { from: '1796', to: 'today', reason: 'oblivion' });
    game.tick();
    expect(cues).toEqual(['line', 'horn', 'shift', 'today']);
    expect(status()).toBe('failed');
    expect(game.save.load('stale')).toBe(true);
    expect(status()).toBe('failed');
    expect(game.state.state.systems.quests?.tracked).not.toContain(pacht);
  });
});

it('answers Q during the present-day drive and restarts a soft catch beside the Brunnen', async () => {
  const initial = createInitialState();
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_9' };
  initial.systems.progression = createProgressionSlice();
  initial.systems.progression.inventory['item.balsam'] = 2;
  initial.systems.hunt = { lantern: { oil: 0.37, lit: false, seconds: 420 } };
  initial.inventory.clues.push('clue.k4.brunnen');
  const game = await boot(initial);
  game.player.teleport(1387, -1479);
  const shift = vi.fn();
  const configure = vi.fn();
  const oil = vi.fn();
  const dialogue = vi.fn();
  game.events.on('shift:request', shift);
  game.events.on('threat:configure', configure);
  game.events.on('lantern:request', oil);
  game.events.on('dialogue:say', dialogue);
  game.start();
  game.tick();
  game.pressShift();
  game.tick();
  expect(game.ctx.ui.feedback).toHaveBeenLastCalledWith('Die Meute ist zu nah. Erst entkommen, dann reisen.');
  expect(shift).not.toHaveBeenCalled();
  expect(configure).toHaveBeenLastCalledWith(expect.objectContaining({ active: true, mode: 'drive' }));

  for (let i = 0; i < 30; i++) game.tick(0.25);
  expect(dialogue.mock.calls.filter(([line]) => line.id === 'laub.k4.erkenntnis')).toHaveLength(1);
  game.player.teleport(1277, -1537);
  game.events.emit('player:caught', { by: 'pack', soft: true });
  expect(game.storyLayer.textContent).toContain('Die Meute hat dich heimgebracht');
  for (let i = 0; i < 20; i++) game.tick(0.25);
  expect(game.player.position).toMatchObject({ x: 1383, z: -1477 });
  expect(game.storyLayer.textContent).toContain('Wieder am Brunnen. Die Meute sperrt die Abkürzung. Folge den Wegpunkten.');
  expect(configure).toHaveBeenLastCalledWith(expect.objectContaining({ active: true, mode: 'drive' }));
  for (let i = 0; i < 30; i++) game.tick(0.25);
  expect(dialogue.mock.calls.filter(([line]) => line.id === 'laub.k4.erkenntnis')).toHaveLength(1);
  expect(game.state.state.inventory.clues).toContain('clue.k4.brunnen');
  expect(game.state.state.systems.progression?.inventory['item.balsam']).toBe(2);
  expect(game.state.state.systems.hunt?.lantern?.oil).toBe(0.37);
  expect(oil).not.toHaveBeenCalled();
});

it('continues at the Brunnen if an older save has already dismissed the caught pack', async () => {
  const initial = createInitialState();
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_9', fired: ['b:treiben'] };
  initial.systems.hunt = { pack: null };
  const game = await boot(initial);
  game.player.teleport(1277, -1537);
  const configure = vi.fn();
  game.events.on('threat:configure', configure);
  game.events.emit('game:start', { resumed: true });
  game.tick();
  expect(game.player.position).toMatchObject({ x: 1383, z: -1477 });
  expect(configure).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ active: true, mode: 'drive' }));
});

describe('the first time travel in the story runtime (TASK-089)', () => {
  type Game = Awaited<ReturnType<typeof boot>>;
  const beat = (game: Game) => `${game.state.state.systems.story?.chapter}/${game.state.state.systems.story?.beat}`;
  // Round twenty: Laub introduces himself here (R20-7), then the mist rises for the guided fight.
  const arrivalLines = ['player.q.wo', 'laub.t.1789', 'laub.t.intro.b'];
  const fightLine = 'laub.t.probe';
  /**
   * The guided first fight (tour/t19, R20-14) is won on the tick it starts: this harness has no
   * combat system, and these tests are about the arrival and the hand-over around it.
   */
  const winFirstFight = (game: Game): void => {
    const tick = game.tick.bind(game);
    let won = false;
    game.tick = ((dt?: number) => {
      tick(dt);
      if (!won && beat(game) === 'tour/t19') {
        won = true;
        game.events.emit('enemy:cleared', { group: 'tour.probe', kind: 'nebelling' });
      }
    }) as Game['tick'];
  };
  const placed = (game: Game) => game.state.slice('npc', () => ({ placed: {}, said: [] })).placed as Record<string, { x: number; z: number; y?: number; room?: string }>;

  it.each([['tour', 't20'], ['k1', 'k1_0']])(
    'gives a walking player the Bleiche bearing during %s/%s arrival dialogue',
    async (chapter, beat) => {
      const initial = createInitialState();
      initial.era = '1789';
      initial.systems.story = {
        ...createStorySlice(), active: true, chapter, beat, unlocked: ['tour', 'k1'],
        objective: { id: 'k1.ankunft', text: 'Laub zuhören' },
      };
      const game = await boot(initial, { withChronik: true, reducedMotion: true });
      game.initQuests();
      game.dialogue();
      game.player.teleport(HOME.spawn.x, HOME.spawn.z);
      game.events.emit('game:start', { resumed: true });
      game.tick();
      quests.frame(0.1);

      expect(game.player.frozen).toBe(false);
      expect(game.state.state.systems.story?.objective).toEqual({ id: 'k1.ankunft', text: 'Zur Bleiche gehen', x: COAT_REACH.x, z: COAT_REACH.z });
      expect(game.ctx.ui.hud.questLead?.destination).toMatchObject({ x: COAT_REACH.x, z: COAT_REACH.z });
      expect(window.kq!.chronik!.status('clue.k1.rock')).toBe('hidden');
      expect(game.state.state.systems.quests?.quests['q.k1.kleider']?.state ?? 'hidden').toBe('hidden');
    },
  );

  it('touches the water once, keeps the player where they walked and opens „Der Hof“ in 1789', async () => {
    const initial = createInitialState();
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'tour', beat: 't17', unlocked: ['tour'], objective: { id: 'tour', text: 'Am Trog das Wasser berühren' } };
    initial.flags = { 'quelle.call': true, 'quelle.guide': true, 'story.laub': true, 'story.compass': true, 'combat.disabled': true };
    const game = await boot(initial, { withChronik: true });
    winFirstFight(game);
    game.dialogue();
    game.initQuests();
    Object.assign(game.player.position, { x: HOME.spawn.x, z: HOME.spawn.z });
    const eras: string[] = [];
    const teleports: number[][] = [];
    game.events.on('era:change', ({ to }) => eras.push(to));
    const teleport = game.player.teleport.bind(game.player);
    game.player.teleport = (x: number, z: number) => {
      teleports.push([x, z]);
      teleport(x, z);
    };
    game.events.emit('game:start', { resumed: true });
    game.tick();
    expect(beat(game)).toBe('tour/t17');
    game.events.emit('quelle:touch', { era: 'today' });
    game.tick();
    expect(beat(game)).toBe('tour/t18');
    expect(game.era.current).toBe('1789');
    game.tick(); // the first free frame updates the lead after the shift
    // Laub has the word until the mist rises; the Bleiche bearing follows the fight (tour/t20)
    expect(game.state.state.systems.story?.objective).toEqual({ id: 'k1.ankunft', text: 'Laub zuhören' });
    expect(window.kq!.chronik!.status('clue.k1.rock')).toBe('hidden');
    // free to walk on during Laub's lines: 80 m down the brook
    Object.assign(game.player.position, { x: HOME.spawn.x - 70, z: HOME.spawn.z - 40 });
    game.holdShift(true);
    for (let i = 0; i < 4; i++) game.tick(0.5);
    game.holdShift(false);
    expect(game.era.current).toBe('1789');
    expect(beat(game)).toBe('tour/t18');
    for (let i = 0; i < 160 && game.state.state.systems.story?.chapter === 'tour'; i++) game.tick(0.5);
    expect(game.state.state.systems.story).toMatchObject({ chapter: 'k1', completed: ['tour'] });
    // the people of the chapter stand while the card is still up, the prelude's too
    game.tick(0.5);
    expect(beat(game)).toBe('k1/k1_0');
    expect(game.state.state.systems.story?.objective).toEqual({ id: 'k1.ankunft', text: 'Zur Bleiche gehen', x: COAT_REACH.x, z: COAT_REACH.z });
    expect(window.kq!.chronik!.status('clue.k1.rock')).toBe('hidden');
    expect(Object.keys(placed(game)).sort()).toEqual(['diener', 'gaertner', 'gardist', 'gardist-tor', 'hanne', 'hofgaertner', 'jost', 'lakai', 'liese', 'soll']);
    // nothing is offered on the card: the quests wait for Laub's arrival lines
    expect(game.state.state.systems.quests?.quests['q.k1.kleider']?.state ?? 'hidden').toBe('hidden');
    for (let i = 0; i < 200 && beat(game) !== 'k1/k1_0b'; i++) game.tick(0.5);
    expect(beat(game)).toBe('k1/k1_0b');
    expect(game.state.state.systems.story?.said).toEqual(expect.arrayContaining(['laub.k1.brunnenstube', 'laub.k1.fremde']));
    // one journey: never back to the present, never moved back to the spring
    expect(eras).toEqual(['1789']);
    expect(teleports).toEqual([]);
    expect(game.player.position).toMatchObject({ x: HOME.spawn.x - 70, z: HOME.spawn.z - 40 });
    expect(game.state.state.flags['quelle.call']).toBeUndefined();
    expect(game.state.state.flags['combat.disabled']).toBeUndefined();
    // the people of the chapter stand where they belong, nobody on the arriving player
    const npcs = placed(game);
    expect(Object.keys(npcs).sort()).toEqual(['diener', 'gaertner', 'gardist', 'gardist-tor', 'hanne', 'hofgaertner', 'jost', 'lakai', 'liese', 'soll']);
    for (const [id, p] of Object.entries(npcs)) expect(Math.hypot(p.x - HOME.spawn.x, p.z - HOME.spawn.z), id).toBeGreaterThan(40);
    expect(npcs.diener).toMatchObject({ x: 1260, z: -972 });
    expect(npcs.diener!.room).toBeUndefined();
    expect(npcs.diener!.y).toBeUndefined();
    // Laub's arrival lines, then both opening quests and the coat as the first objective
    for (let i = 0; i < 120; i++) game.tick(0.5);
    const book = game.state.state.systems.quests!.quests;
    expect(book['q.k1.kleider']?.state).toBe('active');
    // one new task at a time (R20-3): the way in is offered at the Musterung, with the letter done
    expect(book['q.k1.ankunft']?.state ?? 'hidden').toBe('hidden');
    expect(game.state.state.systems.story?.objective).toMatchObject({ id: 'k1.rock' });
    expect(game.state.state.systems.story?.said).toEqual(expect.arrayContaining(['laub.k1.brunnenstube', 'laub.k1.fremde', 'laub.k1.bleiche']));

    // The ordinary hold-to-return and spring anchor are available in Der Hof.
    game.holdShift(true);
    for (let i = 0; i < 4; i++) game.tick(0.5);
    game.holdShift(false);
    expect(game.era.current).toBe('today');
    expect(game.player.position).toMatchObject({ x: HOME.spawn.x, z: HOME.spawn.z });
    game.tick();
    game.pressShift();
    game.tick();
    expect(game.era.current).toBe('1789');
    expect(beat(game)).toBe('k1/k1_0b');
  });

  it.each([false, true])('plays the tour arrival before opening Der Hof and gates the coat while moving (reduced motion: %s)', async (reducedMotion) => {
    const initial = createInitialState();
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'tour', beat: 't17', unlocked: ['tour'] };
    if (reducedMotion) {
      initial.systems.progression = createProgressionSlice();
      initial.systems.progression.inventory['item.kastanie'] = 3;
    }
    const game = await boot(initial, { withFx: true, reducedMotion, withChronik: true });
    winFirstFight(game);
    game.initQuests();
    Object.assign(game.player.position, { x: HOME.spawn.x, z: HOME.spawn.z });
    game.events.on('shift:request', ({ to }) => game.events.emit('shift:begin', { to, from: 'today' }));
    game.events.emit('game:start', { resumed: true });
    const dialogue = game.dialogue();
    game.tick();
    game.events.emit('quelle:touch', { era: 'today' });
    game.tick();
    expect(beat(game)).toBe('tour/t18');
    const midpoint = reducedMotion ? SHIFT_MID_REDUCED : SHIFT_MID;
    const duration = reducedMotion ? SHIFT_DURATION_REDUCED : SHIFT_DURATION;
    let elapsed = 0;
    let atCard: { lines: (string | undefined)[]; elapsed: number } | undefined;
    game.events.on('story:chapter', ({ id }) => {
      if (id === 'k1') atCard = { lines: dialogue.shown(), elapsed };
    });
    const tickFor = (seconds: number) => {
      elapsed += seconds;
      for (let i = 0; i < Math.round(seconds * 60); i++) game.tick();
    };
    tickFor(midpoint);
    game.era.set('1789');
    Object.assign(game.player.position, arrivalSpot(HOME.spawn.x, HOME.spawn.z));
    tickFor(duration - midpoint);
    if (!reducedMotion) {
      // Rendering can lag the story clock. Keep the first arrival line behind the shift.
      tickFor(0.25);
      expect(dialogue.shown()).not.toContain(arrivalLines[0]);
    }
    game.events.emit('shift:done', { from: 'today', to: '1789', reason: 'quelle' });
    game.events.emit('dialogue:say', { id: 'laub.bark.enter_1789.01', speaker: 'laub', text: '1789. Atmen Sie ein. Es riecht nach Kalk und Geld.' });

    // Follow the trail down the brook and round the right end of line B at standing sprint speed.
    const p = game.player.position;
    const runTo = (x: number, z: number) => {
      const start = { x: p.x, z: p.z };
      const duration = Math.hypot(x - start.x, z - start.z) / STANCES.stand.sprint;
      elapsed += duration;
      const steps = Math.ceil(duration * 60);
      for (let i = 1; i <= steps; i++) {
        p.x = start.x + (x - start.x) * i / steps;
        p.z = start.z + (z - start.z) * i / steps;
        game.tick(duration / steps);
      }
    };
    const trail = [
      [1055.6, -838.1], [1047, -845], [1035.7, -855.1], [1018, -866],
      [1013.9, -867.5], [1010.5, -879], [1008.6, -882.8],
    ] as const;
    for (const [x, z] of trail) runTo(x, z);
    expect(dialogue.shown()).toContain(arrivalLines[0]);
    runTo(1003.9, -883.8);
    runTo(COAT_REACH.x, COAT_REACH.z);
    expect(p).toMatchObject({ x: COAT_REACH.x, z: COAT_REACH.z });

    expect(['tour/t18', 'tour/t19', 'tour/t20']).toContain(beat(game));
    expect(['Laub zuhören', 'Die Nebellinge mit dem Messstab vertreiben', 'Zur Bleiche gehen']).toContain(game.state.state.systems.story?.objective?.text);
    expect(window.kq!.chronik!.target()).not.toBe('clue.k1.rock');
    expect(game.prompt).not.toHaveBeenCalledWith('E', 'Rock nehmen', 'chronik');
    game.pressInteract();
    game.tick();
    expect(game.state.state.inventory.clues).not.toContain('clue.k1.rock');

    // The chapter card follows the three arrival lines, the fight and the completion card.
    while (elapsed < duration + 50 && game.state.state.systems.story?.chapter === 'tour') tickFor(0.25);
    expect(beat(game)).toBe('k1/k1_0');
    expect(atCard?.lines).toEqual([...arrivalLines, fightLine]);
    expect(dialogue.shown()).not.toContain('laub.bark.enter_1789.01');
    expect(atCard!.elapsed).toBeLessThanOrEqual(duration + 50.25);
    while (elapsed < 120 && beat(game) !== 'k1/k1_0b') tickFor(0.25);
    expect(beat(game)).toBe('k1/k1_0b');
    expect(dialogue.shown().filter((id) => id?.startsWith('laub.k1.'))).toEqual([
      'laub.k1.brunnenstube', 'laub.k1.fremde', 'laub.k1.bleiche',
      ...(reducedMotion ? ['laub.k1.kastanie'] : []),
    ]);
    expect(game.state.state.systems.story?.objective).toMatchObject({ id: 'k1.rock', x: COAT_REACH.x, z: COAT_REACH.z });
    expect(p).toMatchObject({ x: COAT_REACH.x, z: COAT_REACH.z });
    expect(window.kq!.chronik!.target()).toBe('clue.k1.rock');
    expect(game.prompt).toHaveBeenLastCalledWith('E', 'Rock nehmen', 'chronik');

    // Liese is watching from the opening tick. The reach spot is behind her circle.
    expect(game.state.state.flags['k1.rock.frei']).toBe(true);
    expect(game.state.state.flags['k1.rock.grace']).toBe(false);
    game.pressInteract();
    game.tick();
    expect(game.state.state.inventory.clues).toContain('clue.k1.rock');
    expect(game.state.state.flags['disguise.coat']).toBe(true);
  });

  it.each([false, true])('advances all three tour lines in order when the player skips (reduced motion: %s)', async (reducedMotion) => {
    const initial = createInitialState();
    initial.era = '1789';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'tour', beat: 't18' };
    const game = await boot(initial, { reducedMotion });
    const dialogue = game.dialogue();
    game.events.emit('game:start', { resumed: true });
    const tap = game.storyLayer.byTestId('dialogue')!.listeners.get('mousedown')! as (event: { stopPropagation(): void }) => void;
    let elapsed = 0;
    while (elapsed < 2 && beat(game) === 'tour/t18') {
      if (dialogue.state().dialogue) tap({ stopPropagation: noop });
      game.tick(0.1);
      elapsed += 0.1;
    }
    // every tap turns a page or a line; the long introduction takes one tap per page
    expect(beat(game)).toBe('tour/t19');
    expect(dialogue.shown().slice(0, 3)).toEqual(arrivalLines);
    winFirstFight(game);
    for (let i = 0; i < 200 && game.state.state.systems.story?.chapter === 'tour'; i++) game.tick(0.1);
    expect(beat(game)).toBe('k1/k1_0');
    expect(dialogue.shown()).toEqual([...arrivalLines, fightLine]);
    expect(game.storyLayer.byTestId('story-card')?.textContent).toContain('Der Hof');
    expect(game.ctx.storySpeech?.holdsBarks).toBe(true);
    for (let i = 0; i < 120; i++) game.tick(0.5);
    expect(game.ctx.storySpeech?.holdsBarks).toBe(false);
  });

  it.each([
    ['tour', 't18', 'today', false, false],
    ['k1', 'k1_0', 'today', false, false],
    ['tour', 't18', '1789', false, true],
    ['k1', 'k1_0', '1789', true, false],
  ] as const)('keeps the arrival brief said on Continue at %s/%s in %s (coat: %s, clue: %s)', async (chapter, beat, era, coat, clue) => {
    const initial = createInitialState();
    const brief = ['laub.k1.brunnenstube', 'laub.k1.fremde', 'laub.k1.bleiche', 'laub.k1.kastanie'];
    initial.era = era;
    initial.flags['disguise.coat'] = coat;
    if (clue) initial.inventory.clues.push('clue.k1.rock');
    initial.systems.story = { ...createStorySlice(), active: true, chapter, beat, said: coat || clue ? brief.slice(0, 1) : [...brief] };
    const game = await boot(initial, { reducedMotion: true });
    const hooks = game.dialogue();
    game.events.emit('game:start', { resumed: true });
    expect(game.state.state.systems.story?.said).toEqual(expect.arrayContaining(brief));
    expect(game.storyLayer.byTestId('story-card')).toBeUndefined();
    for (let i = 0; i < 160; i++) game.tick(0.25);
    expect(hooks.shown().filter((id) => brief.includes(id))).toEqual([]);
  });

  it.each(['tour reply', 'directions', 'chapter card'])('continues the arrival presentation after a save during the %s', async (during) => {
    const brief = ['laub.k1.brunnenstube', 'laub.k1.fremde', 'laub.k1.bleiche', 'laub.k1.kastanie'];
    const initial = createInitialState();
    initial.era = '1789';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'tour', beat: 't18', said: ['test.earlier'] };
    initial.systems.progression = createProgressionSlice();
    initial.systems.progression.inventory['item.kastanie'] = 1;
    const duringCard = during === 'chapter card';
    const first = await boot(initial, { reducedMotion: duringCard });
    winFirstFight(first);
    const before = first.dialogue();
    first.events.emit('game:start', { resumed: true });

    if (duringCard) {
      for (let i = 0; i < 900 && beat(first) !== 'k1/k1_0'; i++) first.tick(0.1);
      expect(first.storyLayer.byTestId('story-card')?.textContent).toContain('Der Hof');
      expect(first.save.peek()?.systems.story).toMatchObject({ chapter: 'k1', beat: 'k1_0', said: ['test.earlier', ...arrivalLines, fightLine] });
    } else if (during === 'tour reply') {
      for (let i = 0; i < 600 && before.state().dialogue?.id !== arrivalLines[1]; i++) first.tick(0.1);
      expect(before.state().dialogue?.id).toBe(arrivalLines[1]);
      expect(first.save.save('manual')).toBe(true);
      expect(first.save.peek('manual')?.systems.story).toMatchObject({ chapter: 'tour', beat: 't18', said: ['test.earlier', arrivalLines[0]] });
    } else {
      for (let i = 0; i < 1400 && before.state().dialogue?.id !== brief[2]; i++) first.tick(0.1);
      expect(before.state().dialogue?.id).toBe(brief[2]);
      expect(first.save.save('manual')).toBe(true);
      expect(first.save.peek('manual')?.systems.story).toMatchObject({ chapter: 'k1', beat: 'k1_0', said: ['test.earlier', ...arrivalLines, fightLine, ...brief.slice(0, 3)] });
    }

    const game = await boot(first.save.peek(duringCard ? 'auto' : 'manual')!, { withChronik: true, reducedMotion: duringCard });
    winFirstFight(game);
    game.initQuests();
    const after = game.dialogue();
    game.events.emit('game:start', { resumed: true });
    if (duringCard) expect(game.storyLayer.byTestId('story-card')).toBeUndefined();
    for (let i = 0; i < 1500 && beat(game) !== 'k1/k1_0b'; i++) {
      expect(game.state.state.flags['k1.rock.frei']).toBeUndefined();
      game.tick(0.1);
    }
    expect(beat(game)).toBe('k1/k1_0b');
    expect(after.shown().filter((id) => arrivalLines.includes(id))).toEqual(during === 'tour reply' ? arrivalLines.slice(1) : []);
    expect(after.shown().filter((id) => brief.includes(id))).toEqual(brief);
    expect(after.state().said).toContain('test.earlier');
    expect(game.state.state.systems.quests?.quests['q.k1.kleider']?.state).toBe('active');
  });

  it('keeps the Raureif marker on the patrol and hedge until the patrol is passed', async () => {
    const initial = createInitialState();
    const id = 'q.k2.spur';
    initial.era = '1793-02';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_2' };
    initial.systems.quests = { ...createQuestSlice(), tracked: [id],
      quests: { [id]: { state: 'active', counts: { zaun: 1, fetzen: 1 }, t: 0 } } };
    const game = await boot(initial);
    game.dialogue();
    game.initQuests();
    game.events.emit('game:start', { resumed: true });

    game.player.teleport(1500, -525);
    game.tick();
    quests.frame(0.1);
    expect(window.kq!.quests!.lead()).toMatchObject({ x: 1500, z: -542 });
    expect(window.kq!.quests!.state().quests[id]?.counts.allee ?? 0).toBe(0);

    game.player.teleport(1500, -527);
    for (let i = 0; i < 10; i++) game.tick(0.25);
    quests.frame(0.1);
    expect(window.kq!.quests!.state().quests[id]?.counts.allee).toBe(1);
    expect(game.state.state.flags['k2.augen']).toBe(true);
    expect(window.kq!.quests!.lead()).toMatchObject({ x: 1500, z: -542 });
    game.player.stats.lanternLit = false;
    game.player.setStance('crouch');
    game.tick(0.2);
    quests.frame(0.2);
    expect(window.kq!.quests!.lead()).toMatchObject({ x: 1478, z: -584 });

    game.player.teleport(1478, -584);
    for (let i = 0; i < 10; i++) game.tick(0.25);
    quests.frame(0.1);
    expect(game.state.state.flags['k2.augen']).toBeUndefined();
    expect(window.kq!.quests!.lead()).toMatchObject({ x: 1275, z: -960 });
  });

  it.each([false, true])('only gives the frost-patrol advice while it is needed (already crouched: %s)', async (crouched) => {
    const initial = createInitialState();
    initial.era = '1793-02';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_2' };
    const game = await boot(initial, { reducedMotion: true });
    const dialogue = game.dialogue();
    const heard = vi.fn();
    game.events.on('dialogue:say', heard);
    game.player.setStance(crouched ? 'crouch' : 'stand');
    game.player.teleport(1500, -542);
    game.events.emit('game:start', { resumed: true });
    for (let i = 0; i < 12; i++) game.tick(0.25);
    expect(game.state.state.flags['k2.augen']).toBe(true);
    const heardIds = () => heard.mock.calls.map(([line]) => line.id);
    const warned = heardIds().some((id) => id === 'laub.k2.augen' || id === 'laub.k2.augen.dunkel');
    expect(warned).toBe(!crouched);

    dialogue.flush();
    game.player.setStance('stand');
    game.player.teleport(1478, -584);
    for (let i = 0; i < 12; i++) game.tick(0.25);
    expect(game.state.state.flags['k2.patrol_clear']).toBe(true);
    expect(heardIds()).not.toContain('laub.k2.aufstehen');
  });

  it.each([true, false])('never tells the player to put out a dark lantern at the frost patrol (lit: %s)', async (lit) => {
    const initial = createInitialState();
    initial.era = '1793-02';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_2' };
    const game = await boot(initial, { reducedMotion: true });
    const heard = vi.fn();
    game.events.on('dialogue:say', heard);
    game.player.stats.lanternLit = lit;
    game.player.setStance('stand');
    game.player.teleport(1500, -542);
    game.events.emit('game:start', { resumed: true });
    for (let i = 0; i < 12; i++) game.tick(0.25);
    expect(game.state.state.flags['k2.augen']).toBe(true);
    const lines = heard.mock.calls.map(([line]) => line as { id?: string; text: string });
    expect(lines.map((line) => line.id)).toContain(lit ? 'laub.k2.augen' : 'laub.k2.augen.dunkel');
    if (!lit) expect(lines.filter((line) => /Licht aus|Laterne aus/.test(line.text))).toEqual([]);
  });

  it('gives one mid-route remark when slipping dark and low around the frost patrol', async () => {
    const initial = createInitialState();
    initial.era = '1793-02';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_2' };
    const game = await boot(initial, { reducedMotion: true });
    const dialogue = game.dialogue();
    const heard = vi.fn();
    const id = 'laub.k2.patrouille.rand';
    game.events.on('dialogue:say', (line) => { if (line.id === id) heard(); });
    game.player.setStance('crouch');
    game.player.teleport(1500, -542);
    game.events.emit('game:start', { resumed: true });
    for (let i = 0; i < 12; i++) game.tick(0.25);
    expect(heard).not.toHaveBeenCalled();
    dialogue.flush();
    game.player.teleport(1456, -559);
    game.tick(0.25);
    expect(heard).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 25; i++) game.tick(0.25);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it.each(['k4_7', 'k4_8'])('wakes near the Ehrenhof after a trench knockout during %s', async (beat) => {
    const initial = createInitialState();
    initial.era = '1796';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat };
    initial.flags = { 'shift.allowed': true, 'shift.target': '1796',
      'shift.x': beat === 'k4_7' ? 1216 : 1386, 'shift.z': beat === 'k4_7' ? -1114 : -1477, 'shift.r': 60 };
    initial.systems.quests = { ...createQuestSlice(), tracked: ['q.k4.graeben'], quests: {
      'q.k4.steinplatz': { state: beat === 'k4_7' ? 'active' : 'done', counts: { brecher: 1 }, t: 0 },
      'q.k4.graeben': { state: 'active', counts: { west: 2 }, t: 0 },
    } };
    const game = await boot(initial, { reducedMotion: true });
    game.player.teleport(1232, -1188);
    game.initQuests();
    game.events.emit('game:start', { resumed: true });
    game.events.emit('player:caught', { by: 'combat' });
    for (let i = 0; i < 16; i++) game.tick(0.25);
    expect(game.era.current).toBe('today');
    expect(game.state.state.systems.story?.beat).toBe(beat);
    expect(Math.hypot(game.player.position.x - 1216, game.player.position.z + 1114)).toBeLessThan(80);
    expect(game.state.state.systems.quests?.quests['q.k4.graeben']).toMatchObject({
      state: 'active', counts: { west: 2 },
    });
    // Round-17 review: after the wake the k4_7 entry objective („Durch die Bresche … zu den
    // Gräben“) came back three seconds later and led into the present, 85 m from any Q.
    for (let i = 0; i < 40; i++) game.tick(0.25);
    expect(game.state.state.systems.story?.objective).toMatchObject({ id: 'k4.hof-anker', x: 1216, z: -1114 });
  });

  it('gets through the three closing lines at the spring within fourteen game seconds', async () => {
    const initial = createInitialState();
    initial.era = 'today';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_12', said: ['marlene.k2.morgen', 'laub.k2.start'] };
    initial.systems.quests = { ...createQuestSlice(), quests: {
      'q.k2.parforce': { state: 'done', counts: {}, t: 0 },
    } };
    const game = await boot(initial, { reducedMotion: true });
    const dialogue = game.dialogue();
    const player = new Player({
      heightAt: () => 0, collide: (x, z) => ({ x, z, hit: false }), waterDepth: () => -Infinity,
      bounds: () => ({ x0: 0, x1: 2000, z0: -2000, z1: 2000 }),
      coverAt: () => 0, surfaceAt: () => 'meadow', canFly: () => false,
    }, game.ctx.input, game.events);
    player.teleport(HOME.spawn.x, HOME.spawn.z);
    Object.assign(game.ctx, { player });
    game.initQuests();
    game.events.emit('game:start', { resumed: true });
    let frames = 0;
    while (frames < 1200 && beat(game) !== 'k2/k2_13b') {
      player.update(0.05);
      game.tick(0.05);
      frames++;
    }
    const result = { seconds: frames * 0.05, step: beat(game), lines: dialogue.shown() };
    expect(result.step, JSON.stringify(result)).toBe('k2/k2_13b');
    expect(result.lines.filter((id) => ['marlene.k2.abend', 'laub.k2.ende', 'laub.k2.ende.b'].includes(id)))
      .toEqual(['marlene.k2.abend', 'laub.k2.ende', 'laub.k2.ende.b']);
    if (process.env.KQ_R21_REPORT) console.log(result);
    expect(result.seconds, JSON.stringify(result)).toBeLessThanOrEqual(14);
  });

  it.each(['tuergriff', 'nichts'])('hands the July table (%s) to the quarry once its two lines are heard', async (objekt) => {
    const initial = createInitialState();
    initial.era = 'today';
    initial.flags['flag.k3_objekt'] = objekt;
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_10' };
    const game = await boot(initial, { reducedMotion: true, withK3: true });
    const dialogue = game.dialogue();
    const player = new Player({
      heightAt: () => 0, collide: (x, z) => ({ x, z, hit: false }), waterDepth: () => -Infinity,
      bounds: () => ({ x0: 0, x1: 2000, z0: -2000, z1: 2000 }),
      coverAt: () => 0, surfaceAt: () => 'meadow', canFly: () => false,
    }, game.ctx.input, game.events);
    player.teleport(HOME.spawn.x, HOME.spawn.z);
    Object.assign(game.ctx, { player });
    game.initQuests();
    game.events.emit('game:start', { resumed: true });
    let frames = 0;
    let endAt = -1;
    while (frames < 1200 && beat(game).startsWith('k3/')) {
      if (endAt < 0 && beat(game) === 'k3/k3_11') endAt = frames * 0.05;
      player.update(0.05);
      game.tick(0.05);
      frames++;
    }
    const result = { objekt, seconds: frames * 0.05, endAt, step: beat(game), lines: dialogue.shown() };
    if (process.env.KQ_R21_REPORT) console.log(JSON.stringify(result));
    expect(result.lines, JSON.stringify(result)).toEqual(expect.arrayContaining([`laub.k3.heute.${objekt}`, 'laub.k3.ende']));
    expect(result.step, JSON.stringify(result)).not.toMatch(/^k3\//);
    // the cold smoke from the Bussole (k3:wisp, 9 s from 1.4 s) finishes before the chapter ends
    expect(result.seconds - endAt, JSON.stringify(result)).toBeGreaterThanOrEqual(10.5);
    // fixed 16 s and 14 s timers made this 30 s whatever was said
    expect(result.seconds, JSON.stringify(result)).toBeLessThanOrEqual(20);
  });

  // The shipped k4_6 exit queues the Steinfraß warning, the Napoleon page with its history line and
  // Marlene's call. The payout goes first, and the required lines continue afterwards.
  it.each([4, 10, 16])('shows the Steinplatz payout before the Brunnen directions behind the real k4_6 backlog (pickup %s s later)', async (after) => {
    const initial = createInitialState();
    initial.era = '1796';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_6' };
    initial.systems.quests = { ...createQuestSlice(), quests: {
      'q.k4.steinplatz': { state: 'active', counts: { hof: 1, anschlag: 1, brecher: 0, graben: 0 }, t: 0 },
    } };
    const game = await boot(initial, { reducedMotion: true });
    const dialogue = game.dialogue();
    const hud = { inAction: false, showToast: noop, holdToast: noop, closeToast: noop };
    const cards = new CardDirector(hud, game.ctx.ui.modals);
    cards.dialogueOpen = () => dialogue.state().dialogue !== null;
    Object.assign(game.ctx.ui, { cards });
    Object.assign(game.ctx.ui.hud, { noticeDock: new Element() });
    game.player.teleport(1232, -1188);
    game.initQuests();
    game.events.emit('game:start', { resumed: true });
    const said: string[] = [];
    game.events.on('dialogue:say', ({ id }) => { if (id) said.push(id); });
    let shownAt = -1;
    let relievedAt = -1;
    let clock = 0;
    const step = (seconds: number) => {
      for (let i = 0; i < Math.round(seconds * 10); i++) {
        game.tick(0.1);
        cards.tick(0.1);
        clock += 0.1;
        if (shownAt < 0 && cards.showing === 'reward') shownAt = clock;
        if (relievedAt < 0 && dialogue.state().dialogue?.id === 'laub.k4.x.relief') relievedAt = clock;
      }
    };
    game.events.emit('quest:command', { op: 'progress', id: 'q.k4.steinplatz', objective: 'brecher' });
    step(0.2);
    expect(beat(game)).toBe('k4/k4_7');
    step(after / 2);
    game.events.emit('quest:command', { op: 'progress', id: 'q.k4.steinplatz', objective: 'graben' });
    step(after / 2);
    expect(dialogue.shown()).not.toContain('laub.k4.x.brecher');
    const pickedAt = clock;
    game.events.emit('item:pickup', { item: 'item.k4.seite', count: 1, total: 1, id: 'q.k4.steinplatz.seite.0' });
    expect(game.state.state.systems.quests?.quests['q.k4.steinplatz']?.state).toBe('done');
    step(40);
    const result = JSON.stringify({ wait: shownAt - pickedAt, relievedAt, shownAt, said, lines: dialogue.shown() });
    expect(beat(game), result).toBe('k4/k4_8');
    expect(shownAt, result).toBeGreaterThan(0);
    expect(shownAt - pickedAt, result).toBeLessThanOrEqual(3);
    if (process.env.KQ_R21_REPORT) console.log(result);
    // the directions to the Brunnen comment on the page: they come after the payout, never before
    expect(said.filter((id) => id === 'laub.k4.x.relief'), result).toHaveLength(1);
    expect(relievedAt, result).toBeGreaterThan(shownAt);
  });

  it.each([false, true])('warns before spawning the real trench pack after the Steinplatz payout (walk away: %s)', async (walkAway) => {
    const id = 'q.k4.steinplatz';
    const initial = createInitialState();
    initial.era = '1796';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_6' };
    initial.systems.quests = { ...createQuestSlice(), quests: {
      [id]: { state: 'active', counts: { hof: 1, anschlag: 1 }, t: 0 },
    } };
    const game = await boot(initial, { withChronik: true, reducedMotion: true });
    const dialogue = game.dialogue();
    const hud = { inAction: false, showToast: noop, holdToast: noop, closeToast: noop };
    const cards = new CardDirector(hud, game.ctx.ui.modals);
    cards.dialogueOpen = () => dialogue.state().dialogue !== null;
    Object.assign(game.ctx.ui, { cards });
    Object.assign(game.ctx.ui.hud, { noticeDock: new Element() });
    game.player.teleport(1235, -1193);
    game.initQuests();
    game.events.emit('game:start', { resumed: true });
    let clock = 0;
    let rewardAt = Infinity;
    let warningAt = Infinity;
    let spawnAt = Infinity;
    game.events.on('enemy:spawn', ({ group }) => {
      if (group === 'q.k4.graeben.west') spawnAt = Math.min(clock, spawnAt);
    });
    const step = (s: number) => {
      for (let i = 0; i < Math.round(s * 10); i++) {
        clock += 0.1;
        game.tick(0.1);
        cards.tick(0.1);
        if (cards.showing === 'reward') rewardAt = Math.min(clock, rewardAt);
        if (dialogue.state().dialogue?.id === 'laub.k4.graben.ambush') warningAt = Math.min(clock, warningAt);
      }
    };
    game.events.emit('quest:command', { op: 'progress', id, objective: 'brecher' });
    step(3);
    game.events.emit('quest:command', { op: 'progress', id, objective: 'graben' });
    game.events.emit('item:pickup', { item: 'item.k4.seite', count: 1, total: 1, id: `${id}.seite.0` });
    step(0.3);
    expect(game.state.state.systems.quests?.quests[id]?.state).toBe('done');
    if (walkAway) game.player.teleport(1230, -1193);
    step(10);
    expect(spawnAt).toBeLessThan(Infinity);
    expect(warningAt).toBeLessThan(spawnAt);
    if (walkAway) expect(warningAt - rewardAt).toBeLessThan(3);
    else expect(warningAt - rewardAt).toBeGreaterThanOrEqual(2.9);
  });

  it('lets the Steinplatz payout through while combat holds the earlier trench page', async () => {
    const id = 'q.k4.steinplatz';
    const initial = createInitialState();
    initial.era = '1796';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_7' };
    initial.systems.quests = { ...createQuestSlice(), quests: {
      [id]: { state: 'active', counts: { hof: 1, anschlag: 1, brecher: 1 }, t: 0 },
    } };
    const game = await boot(initial, { withChronik: true, reducedMotion: true });
    const hud = { inAction: true, receiptBlocked: false, showToast: noop, holdToast: noop, closeToast: noop };
    const cards = new CardDirector(hud, game.ctx.ui.modals);
    const dock = new Element();
    Object.assign(game.ctx.ui, { cards });
    Object.assign(game.ctx.ui.hud, { noticeDock: dock });
    game.player.teleport(1240, -1193);
    const dialogue = game.dialogue();
    game.initQuests();
    game.events.emit('game:start', { resumed: true });
    chronik.frame(0, game.ctx);
    expect(window.kq!.chronik!.examine('clue.k4.graben')).toBe(true);
    expect(cards.pending).toBe(1);
    expect(game.ctx.ui.modals.count).toBe(0);
    game.player.teleport(1235, -1193);
    game.events.emit('item:pickup', { item: 'item.k4.seite', count: 1, total: 1, id: `${id}.seite.0` });
    expect(game.state.state.systems.quests?.quests[id]?.state).toBe('done');
    const tick = () => { game.tick(0.1); cards.tick(0.1); };
    let elapsed = 0;
    while (cards.showing !== 'reward' && elapsed < 30) {
      tick();
      elapsed++;
    }
    expect(cards.showing).toBe('reward');
    expect(game.ctx.ui.modals.count).toBe(0);
    hud.inAction = false;
    for (let frame = 0; frame < 49; frame++) tick();
    expect(cards.showing).toBe('reward');
    expect(game.ctx.ui.modals.count).toBe(0);
    expect(dialogue.state().dialogue?.id).toBe('laub.k4.graben.ambush');
    for (let frame = 0; frame < 10; frame++) tick();
    expect(cards.showing).toBe('clue:clue.k4.graben');
  });

  // Payouts now show during ordinary combat. The fight's urgent calls (the dodge lesson as
  // combat/index.ts emits it, the boss opening) are 'now' lines: they must not wait behind it.
  it('keeps the fight’s urgent dodge call on time while the Steinplatz payout shows in combat', async () => {
    const id = 'q.k4.steinplatz';
    const initial = createInitialState();
    initial.era = '1796';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_7' };
    initial.systems.quests = { ...createQuestSlice(), quests: {
      [id]: { state: 'active', counts: { hof: 1, anschlag: 1, brecher: 1, graben: 1 }, t: 0 },
    } };
    const game = await boot(initial, { reducedMotion: true });
    const hud = { inAction: true, receiptBlocked: false, showToast: noop, holdToast: noop, closeToast: noop };
    const cards = new CardDirector(hud, game.ctx.ui.modals);
    const dialogue = game.dialogue();
    cards.dialogueOpen = () => dialogue.state().dialogue !== null;
    Object.assign(game.ctx.ui, { cards });
    Object.assign(game.ctx.ui.hud, { noticeDock: new Element() });
    game.player.teleport(1235, -1193);
    game.initQuests();
    game.events.emit('game:start', { resumed: true });
    game.events.emit('item:pickup', { item: 'item.k4.seite', count: 1, total: 1, id: `${id}.seite.0` });
    const tick = () => { game.tick(0.1); cards.tick(0.1); };
    for (let i = 0; i < 30 && cards.showing !== 'reward'; i++) tick();
    expect(cards.showing).toBe('reward');
    const lesson = 'Er duckt sich, gleich springt er. Leertaste – zur Seite!';
    game.events.emit('dialogue:say', { speaker: 'laub', text: lesson, id: 'laub.tut.dodge', ms: 2600, priority: 'now' });
    tick();
    expect(dialogue.state().dialogue?.text).toBe(lesson);
    expect(cards.showing).toBe('reward');
    // It stays up through the payout instead of being put aside mid-sentence.
    for (let i = 0; i < 10; i++) tick();
    expect(dialogue.state().dialogue?.text).toBe(lesson);
  });

  // Round 21 hand play: routine notices (run hint, a passage, the staff hint) kept the card slot
  // busy for about 90 s after the payout, so the Brunnen directions came after the player had
  // walked there. They wait for a free slot, but not forever, and are dropped once there.
  it.each([false, true])('gives the Brunnen directions while routine notices keep coming (walk there: %s)', async (walk) => {
    const initial = createInitialState();
    initial.era = '1796';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_7' };
    initial.systems.quests = { ...createQuestSlice(), quests: {
      'q.k4.steinplatz': { state: 'active', counts: { hof: 1, anschlag: 1, brecher: 1, graben: 1 }, t: 0 },
    } };
    const game = await boot(initial, { reducedMotion: true });
    const dialogue = game.dialogue();
    const hud = { inAction: false, showToast: noop, holdToast: noop, closeToast: noop };
    const cards = new CardDirector(hud, game.ctx.ui.modals);
    cards.dialogueOpen = () => dialogue.state().dialogue !== null;
    Object.assign(game.ctx.ui, { cards });
    Object.assign(game.ctx.ui.hud, { noticeDock: new Element() });
    game.player.teleport(1236, -1186);
    game.initQuests();
    game.events.emit('game:start', { resumed: true });
    const said: string[] = [];
    game.events.on('dialogue:say', ({ id }) => { if (id) said.push(id); });
    game.events.emit('item:pickup', { item: 'item.k4.seite', count: 1, total: 1, id: 'q.k4.steinplatz.seite.0' });
    let clock = 0;
    let shownAt = -1;
    let relievedAt = -1;
    for (let i = 0; i < (walk ? 900 : 600); i++) {
      // a routine notice every two seconds, as on the walk out of the trenches (then quiet)
      if (i % 20 === 0 && i < 600) cards.enqueueToast(`Hinweis ${i}`, 2600);
      if (walk && i === 80) game.player.teleport(1386, -1477);
      game.tick(0.1);
      cards.tick(0.1);
      clock += 0.1;
      if (shownAt < 0 && cards.showing === 'reward') shownAt = clock;
      if (relievedAt < 0 && dialogue.state().dialogue?.id === 'laub.k4.x.relief') relievedAt = clock;
    }
    const result = JSON.stringify({ shownAt, relievedAt, said });
    expect(beat(game), result).toBe('k4/k4_8');
    expect(shownAt, result).toBeGreaterThan(0);
    if (walk) {
      // Once the player reaches the Brunnen, the directions are no longer relevant.
      expect(said, result).not.toContain('laub.k4.x.relief');
    } else {
      expect(relievedAt, result).toBeGreaterThan(shownAt);
      expect(relievedAt, result).toBeLessThan(18);
    }
  });

  it('keeps the timed trench hint available after a detour through the present', async () => {
    const initial = createInitialState();
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_7' };
    const game = await boot(initial, { reducedMotion: true });
    const heard = vi.fn();
    game.events.on('dialogue:say', heard);
    game.events.emit('game:start', { resumed: true });
    for (let i = 0; i < 420; i++) game.tick(0.25);
    const trenchHint = expect.objectContaining({ id: 'laub.k4.x.graben' });
    expect(heard).not.toHaveBeenCalledWith(trenchHint);
    game.era.set('1796');
    for (let i = 0; i < 4; i++) game.tick(0.25);
    expect(heard).toHaveBeenCalledWith(trenchHint);
  });

  it('leads the Karlslust chase to Die Enge before pointing down to the water', async () => {
    const initial = createInitialState();
    const id = 'q.k1.karlslust';
    initial.era = '1789';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_14' };
    initial.systems.quests = { ...createQuestSlice(), tracked: [id],
      quests: { [id]: { state: 'active', counts: { terrasse: 1, rund: 1, baeren: 1, lichter: 5, rondell: 1, seite: 1 }, t: 0 } } };
    const game = await boot(initial);
    game.dialogue();
    game.initQuests();
    game.events.emit('game:start', { resumed: true });

    game.player.teleport(1811, 361);
    game.tick();
    quests.frame(0.1);
    expect(window.kq!.quests!.lead()).toMatchObject({ x: 1810, z: 274 });
    expect(beat(game)).toBe('k1/k1_14');

    game.player.teleport(1810, 274);
    game.tick();
    game.tick();
    quests.frame(0.1);
    expect(beat(game)).toBe('k1/k1_14b');
    expect(window.kq!.quests!.lead()).toMatchObject({ x: 1810, z: 274 });

    game.events.emit('enemy:cleared', { group: 'k1.enge.2', kind: 'streuner' });
    game.tick();
    game.tick();
    quests.frame(0.1);
    expect(beat(game)).toBe('k1/k1_14c');
    expect(window.kq!.quests!.lead()).toMatchObject({ x: 1812, z: 203 });
  });

  it('gives Liese the caught moment before showing the coat quest banner', async () => {
    const initial = createInitialState();
    initial.era = '1789';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0b' };
    const game = await boot(initial, { reducedMotion: true });
    const dialogue = game.dialogue();
    game.initQuests();
    game.events.emit('game:start', { resumed: true });
    game.events.emit('dialogue:say', { speaker: 'laub', text: 'Eine Weile Zeit.', id: 'test.ambient', priority: 'low' });
    game.player.teleport(1003.6, -875.7);
    game.tick();
    quests.frame(0.1);
    for (let i = 0; i < 12 && dialogue.state().dialogue?.id !== 'liese.k1.sieht'; i++) game.tick(0.25);
    expect(dialogue.state().dialogue?.id).toBe('liese.k1.sieht');
    expect(game.questBannerDock.byTestId('quest-banner')).toBeUndefined();
    game.tick();
    game.player.teleport(1019, -875.7);
    game.tick();
    game.tick();
    quests.frame(0.1);
    expect(game.state.state.systems.story?.objective?.id).toBe('k1.rock');
    expect(game.state.state.systems.quests?.quests['q.k1.kleider']?.state).toBe('active');
    // the banner counts game time (fixed updates), not rendered frames; it is the only one (R20-3)
    const banners = new Set<string>();
    for (let i = 0; i < 60; i++) {
      game.tick(0.1);
      for (const child of game.questBannerDock.children) {
        const text = child.byTestId('quest-banner')?.textContent;
        if (text) banners.add(text.includes('Kleider machen Leute') ? 'kleider' : text);
      }
    }
    expect([...banners]).toEqual(['kleider']);
  });

  it.each(['genommen', 'geliehen'])('hides Liese’s coat topic after the coat is obtained (%s)', async (route) => {
    const initial = createInitialState();
    initial.era = '1789';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0', unlocked: ['tour', 'k1'] };
    const game = await boot(initial, { withChronik: true });
    const dialogue = game.dialogue();
    game.initQuests();
    game.events.emit('game:start', { resumed: true });
    for (let i = 0; i < 200 && beat(game) !== 'k1/k1_0b'; i++) game.tick(0.25);
    expect(beat(game)).toBe('k1/k1_0b');

    const lines = talkLines(game.ctx.content.dialogue.values(), 'liese', 'k1');
    const topics = () => availableTopics(lines, 'liese', 'k1', {
      era: game.era.current, chapter: 'k1', beat: null,
      flags: game.state.state.flags, clues: game.state.state.inventory.clues,
    });
    expect(topics()).toContain('rock');

    if (route === 'genommen') {
      game.player.teleport(COAT_REACH.x, COAT_REACH.z);
      game.tick(0.25);
      expect(window.kq!.chronik!.target()).toBe('clue.k1.rock');
      game.pressInteract();
    } else {
      const order: string[] = [];
      game.events.on('dialogue:say', ({ id }) => { if (id) order.push(id); });
      game.events.emit('npc:talk', { npc: 'liese', chapter: 'k1', topic: 'rock' });
      game.player.teleport(998, -890);
      quests.frame(0.2);
      expect(window.kq!.quests!.lead()).toMatchObject({ objective: 'zettel', x: 998, z: -890 });
      const kill = (index: number, escort = false) => game.events.emit('enemy:killed', {
        id: `zettel.${index}`, group: escort ? 'q.k1.kleider.zettel+escort' : 'q.k1.kleider.zettel',
        kind: escort ? 'foliant' : 'mahnbrief', escort,
        quest: 'q.k1.kleider', objective: 'zettel', era: '1789', boss: false, by: 'light', x: 998, z: -890,
      });
      kill(1);
      kill(2);
      kill(0, true);
      expect(game.state.state.systems.quests?.quests['q.k1.kleider']?.counts.zettel).toBe(2);
      game.player.writeState(game.state.mutable.player);
      expect(game.save.save('manual')).toBe(true);
      expect(game.save.load('manual')).toBe(true);
      expect(game.state.state.systems.quests?.quests['q.k1.kleider']?.counts.zettel).toBe(2);
      kill(3);
      game.tick();
      expect(game.state.state.flags['disguise.coat']).toBeUndefined();
      quests.frame(0.2);
      expect(window.kq!.quests!.lead()).toMatchObject({ x: 1004.85, z: -870.3 });
      game.player.teleport(1005, -873);
      game.tick();
      expect(dialogue.state().dialogue?.id).toBe('liese.k1.dank');
      for (let i = 0; i < 48; i++) game.tick(0.25);
      expect(order.filter((id) => ['liese.k1.dank', 'laub.k1.rock.geliehen'].includes(id)))
        .toEqual(['liese.k1.dank', 'laub.k1.rock.geliehen']);
    }
    game.tick();

    expect(game.state.state.flags['flag.k1_kleid']).toBe(route);
    expect(game.state.state.systems.quests?.quests['q.k1.kleider']).toMatchObject({ state: 'done', counts: { rock: 1 } });
    expect(topics()).not.toContain('rock');
  });

  it.each(['edge', 'talk'])('hands over Liese’s coat when returning by %s after the Zettel', async (route) => {
    const initial = createInitialState();
    initial.era = '1789';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0b' };
    const game = await boot(initial, { withChronik: true });
    const hud = { inAction: false, showToast: noop, holdToast: noop, closeToast: noop };
    const cards = new CardDirector(hud, game.ctx.ui.modals);
    const dock = new Element();
    Object.assign(game.ctx.ui, { cards });
    Object.assign(game.ctx.ui.hud, { noticeDock: dock });
    game.initQuests();
    const dialogue = game.dialogue();
    game.events.emit('game:start', { resumed: true });
    game.events.emit('quest:command', { op: 'start', id: 'q.k1.kleider' });
    const flags = game.state.mutable.flags;
    const handover = { npc: 'liese', handled: false };
    game.player.teleport(LIESE.x + 5.2, LIESE.z);
    game.events.emit('npc:handover', handover);
    expect(flags['disguise.coat']).toBeUndefined();
    flags['quest.q.k1.kleider.zettel'] = 3;
    game.tick();
    expect(flags['disguise.coat']).toBeUndefined(); // The earlier talk cannot pick it up later.
    if (route === 'edge') {
      game.player.teleport(LIESE.x + 4.7, LIESE.z);
      game.tick();
    } else {
      game.events.emit('npc:handover', handover);
      expect(handover.handled).toBe(true);
    }
    expect(flags['flag.k1_kleid']).toBe('geliehen');
    const tick = () => { game.tick(0.1); cards.tick(0.1); };
    tick();
    expect(dialogue.state().dialogue?.id).toBe('liese.k1.dank');
    expect(cards.showing).not.toBe('reward');
    for (let i = 0; i < 180 && dialogue.state().dialogue?.id === 'liese.k1.dank'; i++) {
      expect(cards.showing).not.toBe('reward');
      tick();
    }
    for (let frame = 0; frame < 30 && cards.showing !== 'reward'; frame++) tick();
    expect(cards.showing).toBe('reward');
  });

  it.each([[false, 'Taste V'], [true, 'Unter „Erkunden“ auf „Geisterblick“ tippen']])(
    'waits for calm after the Karlslust return before giving the Geisterblick instruction (touch: %s)', async (touchMode, instruction) => {
      const initial = createInitialState();
      initial.era = '1789';
      initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_6' };
      const game = await boot(initial, { withChronik: true });
      Object.assign(game.ctx.input, { touchMode, bindings: { fly: ['KeyV'] } });
      const line = vi.fn();
      game.events.on('dialogue:say', ({ id, text }) => { if (id === 'laub.k1.flug') line(text); });
      game.initQuests();
      game.era.set('today');
      game.tick();
      for (let i = 0; i < 20; i++) game.tick(0.25);
      expect(line).not.toHaveBeenCalled();
      quests.frame(0.25);
      expect(game.ctx.ui.hud.questLead?.label).toMatch(touchMode ? /Tschifflik-Terrasse.*Epoche/ : /Tschifflik-Terrasse.*Q/);
      game.events.emit('travel:route-help', {});
      game.tick(0.25);
      expect(line).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(instruction));
    },
  );

  it('keeps gate directions at the approach and the Knigge comment after the gate echo', async () => {
    const initial = createInitialState();
    initial.era = '1789';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0c' };
    const game = await boot(initial, { withChronik: true });
    game.player.teleport(LIESE.x, LIESE.z);
    const heard = vi.fn();
    game.events.on('dialogue:say', heard);
    game.initQuests();
    game.events.emit('game:start', { resumed: true });
    game.events.emit('quest:command', { op: 'start', id: 'q.k1.ankunft' });
    game.tick(1);
    const approach = expect.objectContaining({ id: 'laub.k1.musterung' });
    const knigge = expect.objectContaining({ id: 'laub.k1.wahrhaftig' });
    expect(heard).not.toHaveBeenCalledWith(approach);
    game.player.teleport(1170, -1113);
    game.tick(1);
    expect(heard).toHaveBeenCalledWith(approach);
    game.state.mutable.flags['court.admitted'] = true;
    game.events.emit('court:admitted', { watcher: 'gardist-tor' });
    for (let i = 0; i < 20; i++) game.tick(0.25);
    expect(heard).not.toHaveBeenCalledWith(knigge);
    game.state.mutable.inventory.clues.push('clue.k1.wache');
    game.tick(1);
    expect(heard).toHaveBeenCalledWith(knigge);
  });

  it('shows the gate payout promptly after the first echo page closes', async () => {
    const initial = createInitialState();
    initial.era = '1789';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0c' };
    const game = await boot(initial, { withChronik: true, reducedMotion: true });
    const dialogue = game.dialogue();
    const hud = { inAction: false, showToast: noop, holdToast: noop, closeToast: noop };
    const cards = new CardDirector(hud, game.ctx.ui.modals);
    cards.dialogueOpen = () => dialogue.state().dialogue !== null;
    Object.assign(game.ctx.ui, { cards });
    Object.assign(game.ctx.ui.hud, { noticeDock: new Element() });
    game.initQuests();
    game.events.emit('game:start', { resumed: true });
    dialogue.goto('k1', 'k1_0c');
    game.era.set('1789');
    game.player.teleport(1191.5, -1112.5);
    const tick = () => { game.tick(0.1); cards.tick(0.1); };
    for (let i = 0; i < 250 && dialogue.state().objective?.id !== 'k1.musterung'; i++) tick();
    expect(dialogue.state().objective?.id).toBe('k1.musterung');
    expect(dialogue.state().dialogue?.id).not.toBe('laub.k1.erlaubnis');
    const id = 'q.k1.ankunft';
    game.events.emit('quest:command', { op: 'start', id });
    game.state.mutable.flags['court.admitted'] = true;
    game.events.emit('court:admitted', { watcher: 'gardist-tor' });
    tick();
    const echo = game.ctx.content.clues.get('clue.k1.wache')!;
    game.player.teleport(echo.where.x, echo.where.z);
    for (let i = 0; i < 300 && game.ctx.ui.modals.count === 0; i++) tick();
    expect(cards.showing, JSON.stringify({ echo: window.kq?.chronik?.echo(), story: dialogue.state(), q: game.state.state.systems.quests?.quests[id], holds: cards.holdReasons() })).toBe('clue:clue.k1.wache');
    expect(game.state.state.systems.quests?.quests[id]?.state).toBe('done');
    game.ctx.ui.modals.closeAll();
    let seconds = 0;
    while (seconds < 3 && cards.showing !== 'reward') { tick(); seconds += 0.1; }
    expect(cards.showing).toBe('reward');
    // The first phrase after the page may finish its 1.5 s reading window.
    expect(seconds).toBeLessThan(2);
    if (process.env.KQ_R22_REPORT) console.log({ gateAfterPage: seconds });
  });

  it('updates the visible gate card for rebound keys and touch without reopening the choice', async () => {
    const initial = createInitialState();
    initial.era = '1793-02';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_8' };
    const game = await boot(initial, { reducedMotion: true });
    const dialogue = game.dialogue();
    Object.assign(game.ctx.input, { bindings: { lantern: ['KeyJ'] }, touchMode: false });
    game.events.emit('game:start', { resumed: true });
    game.tick(1);
    game.events.emit('echo:end', { id: 'clue.k2.fackeln' });
    game.tick(0.5);
    const card = game.storyLayer.byTestId('story-choice');
    expect(card?.textContent).toContain('Mit J kannst');
    Object.assign(game.ctx.input, { touchMode: true });
    game.tick();
    expect(game.storyLayer.byTestId('story-choice')).toBe(card);
    expect(card?.textContent).toContain('Mit Laterne');
    expect(dialogue.choice()).toBe('k2.tor');
  });

  it('says the date at Taleingang and the Hohenburg fact at Westblick once each', async () => {
    const initial = createInitialState();
    initial.era = 'today';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_1' };
    const game = await boot(initial);
    const heard: string[] = [];
    game.events.on('dialogue:say', ({ text }) => heard.push(text));
    game.initQuests();
    game.events.emit('game:start', { resumed: true });
    game.player.teleport(497, -900);
    game.tick(0.1);
    game.events.emit('quest:command', { op: 'complete', id: 'q.k4.zettel' });
    game.tick(0.1);
    expect(heard.filter((line) => /Siebzehnhundertsechsundneunzig/.test(line))).toHaveLength(0);
    game.era.set('1796');
    game.tick(0.1);
    expect(heard.filter((line) => /Siebzehnhundertsechsundneunzig/.test(line))).toHaveLength(1);
    game.dialogue().goto('k4', 'k4_3');
    game.events.emit('quest:command', { op: 'start', id: 'q.k4.karren' });
    game.events.emit('clue:found', { id: 'clue.k4.hohenburg', kind: 'place' });
    game.events.emit('quest:command', { op: 'complete', id: 'q.k4.karren' });
    game.tick(0.1);
    expect(heard.filter((line) => /1714/.test(line))).toHaveLength(1);
  });

  it.each(['flight', 'travel'])('holds walk remarks during %s and resumes walking on the leg', async (mode) => {
    const initial = createInitialState();
    initial.era = 'today';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_7' };
    const game = await boot(initial, { withChronik: true });
    const leg = CAMPAIGN_WALKS.find((walk) => walk.id === 'k1-karlslust')!;
    const place = (s: number) => {
      Object.assign(game.player.position, leg.path.pointAt(s));
      game.tick();
    };
    const [first, second, third] = leg.remarks;
    const player = game.ctx.player;
    const dialogue = game.dialogue();
    const remarks = vi.fn();
    game.events.on('walk:remark', remarks);
    place(first!.at - 1);
    place(first!.at + 1);
    game.tick(0.1);
    expect(remarks).toHaveBeenCalledWith({ npc: 'laub', id: first!.line });
    expect(dialogue.state().dialogue?.id).toBe(first!.line);

    if (mode === 'travel') game.pauseReasons.add('travel');
    else player.flying = true;
    game.tick(0.1);
    expect(dialogue.state().dialogue?.id).not.toBe(first!.line);
    for (let s = first!.at + 2; s < second!.at + 2; s += 1) place(s);
    expect(remarks).toHaveBeenCalledTimes(1);

    if (mode === 'travel') {
      game.events.emit('travel:arrived', { id: 'travel-target', from: { x: 0, z: 0 } });
      game.pauseReasons.delete('travel');
    } else player.flying = false;
    place(second!.at + 2);
    expect(dialogue.state().dialogue?.id).toBe(first!.line);
    dialogue.finishTyping();
    game.tick(10); // The walk up to the next remark gives the resumed one its reading time.
    for (let s = second!.at + 3; s < third!.at + 2; s += 1) place(s);
    expect(remarks.mock.calls.flat().map((r) => r.id)).toEqual([first!.line, third!.line]);
  });

  it('requires the coat for both the Hofgärtner’s paper topic and the clue grant', async () => {
    const initial = createInitialState();
    initial.era = '1789';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0b' };
    const game = await boot(initial, { withChronik: true });
    game.initQuests();
    game.events.emit('game:start', { resumed: true });

    const lines = talkLines(game.ctx.content.dialogue.values(), 'hofgaertner', 'k1');
    const topics = () => availableTopics(lines, 'hofgaertner', 'k1', {
      era: game.era.current, chapter: 'k1', beat: null,
      flags: game.state.state.flags, clues: game.state.state.inventory.clues,
    });
    const greeting = () => answer(lines, 'hofgaertner', 'k1', 'greet', {
      era: '1789', chapter: 'k1', beat: null, flags: game.state.state.flags,
    }, new Set(['hofgaertner.k1.01'])).map((line) => line.id);
    expect(greeting()).toEqual(['hofgaertner.k1.02']);
    expect.soft(topics()).not.toContain('papier');
    // An earlier save can already have recorded the conversation.
    game.state.mutable.flags['talked.k1.hofgaertner.papier'] = true;
    game.tick();
    expect.soft(game.state.state.inventory.clues).not.toContain('clue.k1.papier');

    game.state.mutable.flags['disguise.coat'] = true;
    expect(topics()).toContain('papier');
    expect(greeting()).toEqual(['hofgaertner.k1.01']);
    game.tick();
    expect(game.state.state.inventory.clues).toContain('clue.k1.papier');
  });

  it.each(['stand', 'crouch'])('gives a player already inside Liese’s circle time to react (%s)', async (stance) => {
    const initial = createInitialState();
    initial.era = '1789';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0', unlocked: ['tour', 'k1'] };
    const game = await boot(initial);
    game.initQuests();
    game.player.teleport(...toWorld(0.3, 2.2));
    game.player.setStance(stance);
    const warning = vi.fn();
    game.events.on('dialogue:say', ({ id }) => { if (id === 'liese.k1.sieht') warning(); });
    game.events.emit('game:start', { resumed: true });

    for (let i = 0; i < 200 && beat(game) !== 'k1/k1_0b'; i++) {
      expect(game.state.state.flags['k1.rock.frei']).toBeUndefined();
      game.tick(0.25);
    }
    expect(beat(game)).toBe('k1/k1_0b');
    expect(warning).not.toHaveBeenCalled();
    game.tick();
    expect(warning).not.toHaveBeenCalled();
    expect(game.state.state.flags['k1.rock.frei']).toBe(true);
    game.tick(1.9);
    expect(warning).not.toHaveBeenCalled();
    game.tick(0.2);
    expect(warning).toHaveBeenCalledTimes(stance === 'stand' ? 1 : 0);
    expect(game.state.state.flags['k1.rock.frei']).toBe(stance === 'stand' ? false : true);
  });

  async function startBleiche() {
    const initial = createInitialState();
    initial.era = '1789';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0b' };
    const game = await boot(initial, { withChronik: true, withCourt: true });
    game.initQuests();
    game.player.teleport(LIESE.x - 5, LIESE.z - 5);
    game.events.emit('game:start', { resumed: true });
    game.dialogue();
    game.tick();
    return { game, liese: () => window.kq!.court!.watchers().find((w) => w.npc === 'liese')! };
  }

  it('lets an unseen chestnut lead Liese out, around and back', async () => {
    const { game, liese } = await startBleiche();
    const noise = { x: LIESE.x, z: LIESE.z - 6, loud: 0.7, by: 'kastanie' };
    const phases: string[] = [];
    game.events.on('court:distracted', ({ watcher, phase }) => { if (watcher === 'liese') phases.push(phase); });
    game.events.emit('world:noise', noise);
    game.tick();
    expect(liese().distract).toBe('turn');
    for (let i = 0; i < 700 && liese().distract !== 'post'; i++) game.tick();
    expect(phases).toEqual(['turn', 'walk', 'look', 'back', 'post']);
    expect(liese()).toMatchObject({ x: 1004.85, z: -870.3, yaw: 120 });
    game.events.emit('world:noise', noise);
    game.tick();
    expect(liese().distract).toBe('glance');
  });

  it('lets the player cross the watch circle upright and take the coat behind distracted Liese', async () => {
    const { game, liese } = await startBleiche();
    const covers: boolean[] = [];
    game.events.on('court:bleiche-cover', ({ unseen }) => covers.push(unseen));
    game.events.emit('world:noise', { x: LIESE.x, z: LIESE.z + 6, loud: 0.7, by: 'kastanie' });
    for (let i = 0; i < 80; i++) game.tick();
    expect(liese().distract).toBe('walk');
    game.player.teleport(...toWorld(0.3, 2.2));
    expect(game.ctx.courtBleicheUnseen?.()).toBe(true);
    game.tick();
    game.tick();
    expect(game.state.state.flags['k1.rock.frei']).toBe(true);
    game.player.teleport(COAT_REACH.x, COAT_REACH.z);
    game.tick(0.25);
    expect(game.prompt).toHaveBeenCalledWith('E', 'Rock nehmen', 'chronik');
    const received = vi.fn();
    const cards = new CardDirector({ inAction: false, showToast: received, holdToast: noop, closeToast: noop }, game.ctx.ui.modals);
    cards.dialogueOpen = () => game.dialogue().state().dialogue !== null;
    Object.assign(game.ctx.ui, { cards, toast: cards.enqueueToast.bind(cards) });
    Object.assign(game.ctx.ui.hud, { noticeDock: new Element() });
    game.initQuests();
    game.events.emit('quest:command', { op: 'start', id: 'q.k1.kleider' });
    game.pressInteract();
    for (let frame = 0; frame < 20; frame++) {
      game.tick(0.1);
      cards.tick(0.1);
    }
    expect(game.state.state.flags['disguise.coat']).toBe(true);
    expect(received).toHaveBeenCalledWith('Genommen.', 'receipt');
    // A notice on change only: into cover once, never once per evaluation.
    expect(covers[0]).toBe(true);
    expect(covers.length).toBeLessThanOrEqual(2);
    expect(covers.every((unseen, i) => i === 0 || unseen !== covers[i - 1])).toBe(true);
  });

  it.each(['witnessed', 'hit'])('counts a %s throw against the player at the Bleiche', async (kind) => {
    const { game, liese } = await startBleiche();
    if (kind === 'hit') {
      game.events.emit('forage:impact', { x: LIESE.x, z: LIESE.z, y: 1, on: 'body', npc: 'liese' });
    } else {
      game.player.teleport(LIESE.x + 6, LIESE.z + 3);
      game.events.emit('forage:throw', { x: LIESE.x + 6, z: LIESE.z + 3, y: 1, tx: LIESE.x, tz: LIESE.z - 6, ty: 0, left: 2 });
    }
    game.tick();
    expect(liese()).toMatchObject({ stage: 'blick', tell: 'throw', distract: kind === 'hit' ? 'alert' : 'post' });
    game.events.emit('world:noise', { x: LIESE.x, z: LIESE.z - 6, loud: 0.7, by: 'kastanie' });
    game.tick();
    expect(liese().distract).toBe(kind === 'hit' ? 'alert' : 'post');
    expect(game.ctx.courtBleicheUnseen?.()).toBe(false);
  });

  it.each(['fresh', 'legacy save', 'caught flag', 'caught objective ID'])('shows and clears Liese’s warning in the quest tracker (%s)', async (mode) => {
    const initial = createInitialState();
    initial.era = '1789';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0b' };
    if (mode !== 'fresh') {
      initial.systems.story.objective = {
        id: mode === 'legacy save' ? 'k1.rock' : 'k1.rock.caught',
        text: mode === 'legacy save'
          ? 'Liese hat dich gesehen. Erst weg von der Bleiche, dann geduckt oder außen herum hinter die zweite Leine. Oder frag sie'
          : 'Verlass die Bleiche.',
      };
      if (mode === 'caught flag') {
        initial.systems.story.objective.id = 'k1.rock';
        initial.flags['k1.rock.frei'] = false;
      }
    }
    const game = await boot(initial, { withChronik: true });
    game.initQuests();
    const tracker = vi.mocked(game.ctx.ui.hud.stack).mock.calls.find(([el]) => el.className === 'kqq-tracker')![0];
    game.player.teleport(1059.3, -833.1);
    if (mode !== 'fresh') game.player.teleport(...toWorld(0.3, 2.2));
    game.events.emit('game:start', { resumed: true });
    if (mode === 'fresh') {
      game.tick();
      game.player.teleport(...toWorld(0.3, 2.2));
    }

    const frame = () => {
      game.tick();
      quests.frame(0.1);
    };
    frame();
    expect(tracker.textContent).toContain('Liese hat dich gesehen. Weg von der Bleiche.');
    expect(tracker.textContent).not.toContain('Kaspars Rock an der Bleiche holen');
    game.state.mutable.systems.quests!.tracked = ['q.k1.ankunft', 'q.k1.kleider'];
    frame();
    expect(tracker.textContent).toContain('Liese hat dich gesehen');
    game.player.setStance('crouch');
    frame();
    expect(tracker.textContent).toContain('Liese hat dich gesehen');
    game.player.teleport(1059.3, -833.1);
    frame();
    expect(tracker.textContent).not.toContain('Liese hat dich gesehen');
    expect(tracker.textContent).toContain('Kaspars Rock an der Bleiche holen');
  });

  it('a body hit catches a crouched thrower at the Bleiche', async () => {
    const initial = createInitialState();
    initial.era = '1789';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0b' };
    const game = await boot(initial, { withCourt: true });
    game.player.teleport(996.8, -865.4);
    game.player.setStance('crouch');
    game.events.emit('game:start', { resumed: true });
    game.dialogue();
    game.tick();
    expect(game.state.state.flags['k1.rock.frei']).toBe(true);
    game.events.emit('forage:impact', { x: 1004.85, y: 1, z: -870.3, on: 'body', npc: 'liese' });
    game.tick();
    expect(window.kq!.court!.watchers().find((w) => w.npc === 'liese')).toMatchObject({
      yaw: expect.closeTo(238.7, 0), tell: 'throw',
    });
    game.tick();
    expect(game.state.state.systems.story?.objective?.id).toBe('k1.rock.caught');
    expect(game.state.state.flags['k1.rock.frei']).toBe(false);
  });

  it('waits for Liese’s body before her scripted catch', async () => {
    const initial = createInitialState();
    initial.era = '1789';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0b' };
    const game = await boot(initial, { withCourt: true });
    let drawn = false;
    game.ctx.npcWatcherBody = () => drawn ? { x: LIESE.x, z: LIESE.z, y: null, floor: 0, height: null, bound: false } : null;
    game.events.emit('game:start', { resumed: true });
    game.player.teleport(...toWorld(0.3, 2.2));
    for (let i = 0; i < 12; i++) game.tick(0.25);
    expect(game.state.state.flags['k1.rock.frei']).toBe(true);
    expect(game.state.state.flags).not.toHaveProperty('k1.rock.watcher-pending');

    drawn = true;
    game.tick();
    expect(game.state.state.flags['k1.rock.frei']).toBe(false);
    expect(game.state.state.systems.story?.objective?.id).toBe('k1.rock.caught');
  });

  it.each([
    { touchMode: false, phoneUp: false, shownFor: 1 },
    { touchMode: true, phoneUp: false, shownFor: 1 },
    { touchMode: false, phoneUp: true, shownFor: 1 },
    { touchMode: false, phoneUp: true, shownFor: 8.5 },
    { touchMode: true, phoneUp: true, shownFor: 1 },
    { touchMode: true, phoneUp: true, shownFor: 8.5 },
  ])('plays Liese’s shout after $shownFor s of Laub’s re-brief (touch: $touchMode, phone up: $phoneUp)', async ({ touchMode, phoneUp, shownFor }) => {
    const initial = createInitialState();
    initial.era = '1789';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0b' };
    const game = await boot(initial, { withChronik: true, withCourt: phoneUp, reducedMotion: true });
    game.initQuests();
    Object.defineProperty(game.ctx.input, 'touchMode', { value: touchMode });
    game.player.teleport(1059.3, -833.1);
    game.events.emit('game:start', { resumed: true });
    const hooks = game.dialogue();
    const current = () => hooks.state().dialogue;
    for (let i = 0; i < 80 && current(); i++) game.tick(0.25);
    game.events.emit('dialogue:say', {
      speaker: 'laub', id: 'test.bleiche-briefing',
      text: 'Am Bach beginnt die Bleiche. Die Wäscherin schaut zum Weg. Hinter der zweiten Leine sieht sie Sie nicht.',
      ms: 10_000,
    });
    expect(current()?.id).toBe('test.bleiche-briefing');
    const briefing = current()!;
    expect(game.storyLayer.byTestId('dialogue')?.classList.contains('kqs-speaking')).toBe(false);
    for (let i = 0; i < shownFor * 60; i++) game.tick();
    expect(current()).toBe(briefing);
    if (phoneUp) {
      game.events.emit('photo:open', {});
      game.events.emit('forage:impact', { x: 1004.85, y: 1, z: -870.3, on: 'body', npc: 'liese' });
      game.tick();
      expect(current()).toBe(briefing);
      expect(hooks.shown()).not.toContain('liese.k1.sieht');
      game.events.emit('photo:close', {});
    } else {
      game.player.teleport(...toWorld(0.3, 2.2));
      game.tick();
    }
    for (let i = 0; i < 14 && current()?.id !== 'liese.k1.sieht'; i++) game.tick(0.25);
    expect(current()).toMatchObject({ id: 'liese.k1.sieht', text: expect.stringContaining('Finger von der Wäsche!') });
    for (let i = 0; i < 60 && current()?.id === 'liese.k1.sieht'; i++) game.tick(0.25);
    expect(current()).toBe(briefing);
    for (let i = 0; i < 60; i++) game.tick(0.25);
    expect(current()).not.toBe(briefing);
    expect(hooks.shown().filter((id) => id === briefing.id)).toHaveLength(1);
  });

  it.each([false, true])('starts the coat quest without repeating the arrival advice (favour accepted: %s)', async (accepted) => {
    const initial = createInitialState();
    initial.era = '1789';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0b' };
    const game = await boot(initial, { reducedMotion: true });
    game.initQuests();
    game.player.teleport(1059.3, -833.1);
    game.events.emit('game:start', { resumed: true });
    const hooks = game.dialogue();
    game.events.emit('dialogue:say', { speaker: 'laub', text: 'Wir sind an der Quelle.', ms: 12500, interrupt: true });
    game.events.emit('quest:command', { op: 'start', id: 'q.k1.kleider' });

    if (accepted) {
      game.state.mutable.flags['talked.k1.liese.rock'] = true;
      game.events.emit('npc:talk', { npc: 'liese', chapter: 'k1', topic: 'rock' });
    }
    let heard = false;
    for (let i = 0; i < 120; i++) {
      game.tick(0.25);
      heard ||= hooks.state().dialogue?.text.includes('Ein Rock, der nicht leuchtet.') === true;
    }
    expect(heard).toBe(false);
    expect(game.state.state.systems.quests?.quests['q.k1.kleider']?.counts.bitte ?? 0).toBe(Number(accepted));
  });

  it('shows the caught instruction in the touch dialogue footer ahead of the tracked arrival goal', async () => {
    const initial = createInitialState();
    initial.era = '1789';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0b' };
    const game = await boot(initial, { withChronik: true });
    game.initQuests();
    const tracker = Object.assign(new Element(), {
      querySelector: () => Object.assign(new Element(), { text: 'Ankunft am Hof' }),
    });
    vi.spyOn(document, 'querySelector').mockImplementation((selector) =>
      selector === '.kqq-tracker' ? tracker as unknown as HTMLElement : null);
    Object.defineProperty(game.ctx.input, 'touchMode', { value: true });
    game.events.emit('game:start', { resumed: true });
    game.tick();
    game.player.teleport(...toWorld(0.3, 2.2));
    game.tick();
    game.tick();
    expect(game.state.state.systems.story?.objective?.id).toBe('k1.rock.caught');

    game.state.mutable.systems.quests!.tracked = ['q.k1.ankunft', 'q.k1.kleider'];
    quests.frame(0.1);
    story.frame(0.1);
    expect(game.storyLayer.byTestId('dialogue-goal')?.textContent).toBe('◆ Liese hat dich gesehen. Verlass die Bleiche.');
  });

  it.each([false, true])('loads a branch save with the coat clue already taken (disguise applied: %s)', async (worn) => {
    const initial = createInitialState();
    initial.era = '1789';
    initial.systems.story = {
      ...createStorySlice(), active: true, chapter: 'tour', beat: 't18', unlocked: ['tour'],
      objective: { id: 'k1.rock', text: 'Ein Rock, der nicht leuchtet', ...COAT_REACH },
    };
    initial.inventory.clues.push('clue.k1.rock');
    initial.flags['k1.rock.frei'] = true;
    if (worn) Object.assign(initial.flags, { 'disguise.coat': true, 'flag.k1_kleid': 'genommen' });
    const game = await boot(deserializeState(JSON.stringify(initial)));
    winFirstFight(game);
    game.initQuests();
    game.events.emit('game:start', { resumed: true });
    expect(game.state.state.systems.story?.objective).toEqual({ id: 'k1.ankunft', text: 'Laub zuhören' });
    expect(game.state.state.flags['k1.rock.frei']).toBeUndefined();

    for (let i = 0; i < 300 && beat(game) !== 'k1/k1_0b'; i++) game.tick(0.5);
    game.tick();
    game.tick();
    expect(beat(game)).toBe('k1/k1_0b');
    expect(game.state.state.flags['flag.k1_kleid']).toBe('genommen');
    expect(game.state.state.systems.quests?.quests['q.k1.kleider']).toMatchObject({ state: 'done', counts: { rock: 1 } });
    expect(game.state.state.systems.quests?.quests['q.k1.brief']?.state).toBe('active');
  });

  it('queues Laub’s fallback brief on approach when resuming the coat beat', async () => {
    const initial = createInitialState();
    initial.era = '1789';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0b', unlocked: ['tour', 'k1'] };
    const game = await boot(initial);
    game.events.emit('game:start', { resumed: true });
    game.player.teleport(1038, -854);
    game.tick();
    expect(game.state.state.systems.story?.said).not.toContain('laub.k1.bleiche');

    game.player.teleport(1023, -864);
    game.tick();
    expect(beat(game)).toBe('k1/k1_0b');
    expect(game.state.state.systems.story?.said).toContain('laub.k1.bleiche');
    expect(game.state.state.flags['disguise.coat']).toBeUndefined();
  });

  it('continues a save that waited for the second touch: 1789 at the spring, the prelude, no touch', async () => {
    const old = createInitialState();
    old.era = 'today';
    old.flags = { 'quelle.call': true, 'quelle.guide': true, 'story.laub': true, 'story.compass': true };
    old.systems.story = {
      ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0', completed: ['tour'], unlocked: ['tour', 'k1'], look: 'dawn',
      objective: { id: 'k1.quelle', text: 'An der Quelle: E – das Wasser berühren', x: HOME.spawn.x, z: HOME.spawn.z },
    };
    old.systems.quests = { ...createQuestSlice(), tracked: ['q.k1.ankunft'], quests: { 'q.k1.ankunft': { state: 'active', counts: {}, t: 0 } } };
    const game = await boot(deserializeState(JSON.stringify(old)));
    game.initQuests();
    Object.assign(game.player.position, { x: game.state.state.player.x, z: game.state.state.player.z });
    expect(game.era.current).toBe('1789');
    expect(game.player.position).toMatchObject({ x: HOME.spawn.x, z: HOME.spawn.z });
    game.events.emit('game:start', { resumed: true });
    game.tick();
    expect(beat(game)).toBe('k1/k1_0');
    for (let i = 0; i < 200 && beat(game) !== 'k1/k1_0b'; i++) game.tick(0.5);
    expect(beat(game)).toBe('k1/k1_0b');
    expect(game.era.current).toBe('1789');
    expect(game.state.state.flags['quelle.call']).toBeUndefined();
    expect(game.state.state.systems.story?.look).toBe('day');
    for (let i = 0; i < 120; i++) game.tick(0.5);
    expect(game.state.state.systems.story?.objective).toMatchObject({ id: 'k1.rock' });
    expect(game.state.state.systems.quests!.quests['q.k1.kleider']?.state).toBe('active');
    expect(game.state.state.systems.quests!.quests['q.k1.ankunft']?.state).toBe('active');
  });

  it('decides the hand-over place: only a continuing chapter, only from its predecessor', () => {
    expect(staysAtHandover({ continues: true }, true)).toBe(true);
    // a replay or debug jump starts at the checkpoint, and so does every other chapter
    expect(staysAtHandover({ continues: true }, false)).toBe(false);
    expect(staysAtHandover({}, true)).toBe(false);
    expect(staysAtHandover({ continues: false }, true)).toBe(false);
    // only „Der Hof“ continues: chapters 2 to 4 and the endings begin at the Quelle in the present
    const files = import.meta.glob<{ chapter: string; continues?: boolean }>('../content/story/*.story.json', { eager: true, import: 'default' });
    expect(Object.values(files).filter((f) => f.continues).map((f) => f.chapter)).toEqual(['k1']);
  });
});

it.each(['laub.k4.x.grammatik', 'marlene.end.morgen'])('speaks the shipped radio words only once in 30 s (%s)', async (id) => {
  const game = await boot(createInitialState(), { reducedMotion: true });
  const radio = game.dialogue();
  const dawn = endingPack.dialogue.find((line) => line.id === id);
  const rewind = quarryStory.beats.find((beat) => beat.id === 'k4_3')!.exit?.find((line) => 'id' in line && line.id === id);
  const text = dawn?.text_de ?? (rewind && 'text' in rewind ? rewind.text : undefined);
  const say = { id, speaker: dawn?.speaker ?? 'laub', text: text!, ms: 2200 };
  game.events.emit('dialogue:say', say);
  for (let i = 0; i < 32; i++) game.tick(0.25);
  game.events.emit('dialogue:say', say);
  for (let i = 0; i < 16; i++) game.tick(0.25);
  expect(radio.shown().filter((shown) => shown === id)).toEqual([id]);
  game.events.emit('dialogue:say', { ...say, repeatable: true });
  expect(radio.shown().filter((shown) => shown === id)).toEqual([id, id]);
});

it('retires the shipped Kuppe listen instruction as soon as the echo is credited', async () => {
  const initial = createInitialState();
  initial.era = '1796';
  initial.inventory.clues = ['clue.k4.hohenburg'];
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_3' };
  const game = await boot(initial, { reducedMotion: true });
  const radio = game.dialogue();
  game.events.emit('game:start', { resumed: true });
  game.player.teleport(202, -904);
  for (let i = 0; i < 80 && radio.state().dialogue?.id !== 'laub.k4.x.rueckwaerts'; i++) game.tick(0.25);
  expect(radio.state().dialogue?.id).toBe('laub.k4.x.rueckwaerts');
  const id = 'echo.k4.rueckwaerts';
  game.events.emit('echo:start', { id });
  game.state.mutable.inventory.clues.push(id);
  game.events.emit('echo:end', { id, continues: true });
  expect(radio.state().dialogue?.id).not.toBe('laub.k4.x.rueckwaerts');
  game.events.emit('echo:over', { id });
  for (let i = 0; i < 80; i++) game.tick(0.25);
  expect(radio.shown().filter((line) => line === 'laub.k4.x.rueckwaerts')).toHaveLength(1);
});

it('drops Westblick’s map offer when a backlog delays it until the visitor reaches Soll', async () => {
  const initial = createInitialState();
  initial.era = '1796';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_3' };
  initial.systems.quests = { ...createQuestSlice(), quests: { 'q.k4.karren': { state: 'done', counts: {}, t: 0 } } };
  const game = await boot(initial, { reducedMotion: true });
  game.initQuests();
  const radio = game.dialogue();
  game.events.emit('game:start', { resumed: true });
  game.player.teleport(202, -904);
  game.events.emit('dialogue:say', { speaker: 'marlene', text: 'Warte kurz, ich habe noch etwas zu erzählen.', ms: 60000 });
  const queued = vi.fn();
  game.events.on('dialogue:say', ({ id }) => { if (id === 'laub.k4.x.rueckweg') queued(); });
  for (let i = 0; i < 140; i++) game.tick(0.25);
  expect(queued).toHaveBeenCalledTimes(1);
  game.player.teleport(496, -842);
  for (let i = 0; i < 160; i++) game.tick(0.25);
  expect(radio.shown()).not.toContain('laub.k4.x.rueckweg');
});

it('does not start K2 memory comments under a card or carry them into the next memory', async () => {
  const initial = createInitialState();
  initial.era = '1793-02';
  initial.systems.story = { ...createStorySlice(), chapter: 'k2', beat: 'k2_5' };
  const game = await boot(initial);
  const dialogue = game.dialogue();
  game.events.emit('clue:found', { id: 'clue.k2.warnung', kind: 'echo' });
  game.ctx.ui.modals.open({});
  game.tick(1);
  expect(dialogue.shown()).not.toContain('laub.k2.schnupfen');
  expect(dialogue.shown()).not.toContain('laub.k2.dukat');

  game.ctx.ui.modals.closeAll();
  game.events.emit('echo:start', { id: 'clue.k2.abschied' });
  game.tick(1);
  game.events.emit('echo:end', { id: 'clue.k2.abschied' });
  game.events.emit('clue:found', { id: 'clue.k2.abschied', kind: 'echo' });
  const card = game.ctx.ui.modals.open({});
  game.tick(1);
  expect(dialogue.shown()).not.toContain('laub.k2.sichern');
  card.close();
  game.tick(1);
  expect(dialogue.shown()).toEqual(['laub.k2.sichern']);
});

it('keeps story speech behind a memory credited early until its captions are over', async () => {
  const initial = createInitialState();
  initial.era = '1793-02';
  initial.systems.story = { ...createStorySlice(), chapter: 'k2', beat: 'k2_5' };
  const game = await boot(initial);
  const dialogue = game.dialogue();
  const holds = new Map<string, boolean>();
  Object.assign(game.ctx.ui.cards, { hold: (reason: string, on: boolean) => holds.set(reason, on) });
  game.events.emit('echo:start', { id: 'clue.k2.abschied' });
  game.tick(1);
  expect(holds.get('echo')).toBe(true);
  // Released after 12 s of listening: credited (echo:end, the clue filed) while the captions play on.
  game.events.emit('echo:end', { id: 'clue.k2.abschied', continues: true });
  game.events.emit('clue:found', { id: 'clue.k2.abschied', kind: 'echo' });
  game.tick(3);
  expect(dialogue.shown()).not.toContain('laub.k2.sichern');
  // The receipt and a payout may show at the credit: a 20 s receipt must not age out behind the captions.
  expect(holds.get('echo')).toBe(false);
  game.events.emit('echo:over', { id: 'clue.k2.abschied' });
  game.tick(1);
  expect(dialogue.shown()).toEqual(['laub.k2.sichern']);
});

it.each(['flight', 'travel'] as const)('resumes a walk remark after a freeze while deferring for %s', async (mode) => {
  const initial = createInitialState();
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_7' };
  const game = await boot(initial);
  const dialogue = game.dialogue();
  const leg = CAMPAIGN_WALKS.find((walk) => walk.id === 'k1-karlslust')!;
  const remark = leg.remarks[0]!;
  Object.assign(game.player.position, leg.path.pointAt(remark.at));
  barks.init(game.ctx);
  try {
    game.events.emit('dialogue:say', { id: remark.line, speaker: 'laub', text: leg.lines[0]!, priority: 'low' });
    game.tick(0.1);
    expect(dialogue.state().dialogue?.id).toBe(remark.line);
    game.ctx.player.frozen = true;
    if (mode === 'travel') game.pauseReasons.add('travel');
    else game.ctx.player.flying = true;
    game.tick(0.1);
    expect(dialogue.state().pendingLines).toBe(1);

    if (mode === 'travel') {
      game.events.emit('travel:arrived', { id: 'target', from: { x: 0, z: 0 } });
      game.pauseReasons.delete('travel');
    } else game.ctx.player.flying = false;
    game.tick(0.1);
    expect(dialogue.state().dialogue).toBeNull();
    game.ctx.player.frozen = false;
    game.tick(0.1);
    expect(dialogue.state().dialogue?.id).toBe(remark.line);
  } finally {
    barks.dispose();
  }
});

it('applies bark quiet to walk and skill remarks delivered directly to story dialogue', async () => {
  const initial = createInitialState();
  initial.systems.story = { ...createStorySlice(), chapter: 'enden', beat: 'e3', ending: 'museum' };
  const game = await boot(initial);
  const dialogue = game.dialogue();
  barks.init(game.ctx);
  try {
    game.events.emit('dialogue:say', { id: 'laub.skill.test', speaker: 'laub', text: 'Ein Hilfsmittel.' });
    game.events.emit('dialogue:say', { id: 'laub.walk.test', speaker: 'laub', text: 'Ein Spaziergang.', priority: 'low' });
    game.events.emit('dialogue:say', { id: 'laub.end.test', speaker: 'laub', text: 'Auf Wiedersehen.' });
    expect(dialogue.shown()).toEqual(['laub.end.test']);
    game.tick(10);
    game.tick(10);
    game.state.mutable.systems.story!.finished = true;
    game.events.emit('dialogue:say', { id: 'laub.skill.test', speaker: 'laub', text: 'Ein Hilfsmittel.' });
    expect(dialogue.shown()).toEqual(['laub.end.test']);
    game.state.mutable.systems.story!.ending = 'keep';
    game.events.emit('dialogue:say', { id: 'laub.skill.test', speaker: 'laub', text: 'Ein Hilfsmittel.' });
    expect(dialogue.shown()).toEqual(['laub.end.test', 'laub.skill.test']);
  } finally {
    barks.dispose();
  }
});


it('finishes Laub’s confession after Marlene’s two Zettel lines and leaving the Quelle', async () => {
  const initial = createInitialState();
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_0' };
  const game = await boot(initial);
  const radio = game.dialogue();
  game.initQuests();
  game.player.teleport(1062.9, -832.5);
  game.start();
  for (let i = 0; i < 80; i++) game.tick(0.1);
  game.state.mutable.inventory.clues.push('clue.k4.marlene');
  game.events.emit('clue:found', { id: 'clue.k4.marlene', kind: 'letter' });
  const confession = 'laub.k4.gestaendnis_1';
  const emitted = vi.fn();
  const leave = vi.fn();
  game.events.on('dialogue:say', ({ id }) => { if (id === confession) emitted(); });
  game.events.on('hub:leave', leave);
  for (let i = 0; i < 26; i++) game.tick(0.1);
  expect(emitted).toHaveBeenCalledOnce();
  expect(radio.state().dialogue?.id).toBe('marlene.k4.zettel');
  game.player.teleport(1080, -832.5);
  let speaking = 0;
  for (let i = 0; i < 500; i++) {
    game.player.teleport(1080 - i * 0.5, -850);
    game.tick(0.1);
    if (radio.state().dialogue?.id === confession) speaking += 0.1;
  }
  expect(leave).toHaveBeenCalledOnce();
  expect(radio.shown()).toContain(confession);
  expect(speaking).toBeGreaterThan(10);
});

it('waits past the ordinary dialogue timeout when a required line is queued before leaving the hub', async () => {
  const initial = createInitialState();
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_1' };
  const game = await boot(initial, { reducedMotion: true });
  const radio = game.dialogue();
  game.player.teleport(HOME.x, HOME.z);
  game.start();
  for (let i = 0; i < 80; i++) game.tick(0.1);
  game.events.emit('dialogue:say', { id: 'test.first', speaker: 'marlene', text: 'Ich bin noch nicht fertig.', ms: 25000 });
  game.events.emit('dialogue:say', { id: 'test.required', speaker: 'laub', text: 'Ein Geständnis.', ms: 4500 });
  const leave = vi.fn();
  game.events.on('hub:leave', leave);
  game.player.teleport(HOME.x + 60, HOME.z);
  let speaking = 0;
  for (let i = 0; i < 320; i++) {
    game.tick(0.1);
    if (radio.state().dialogue?.id === 'test.required') speaking += 0.1;
  }
  expect(leave).toHaveBeenCalledOnce();
  expect(radio.shown().filter((id) => id.startsWith('test.'))).toEqual(['test.first', 'test.required']);
  expect(speaking).toBeGreaterThanOrEqual(4.4);
});

it('retries the Festsaal escape after a fire catch without changing the saved choice', async () => {
  const initial = createInitialState();
  initial.era = '1793-07';
  Object.assign(initial.flags, { 'shift.allowed': true, 'shift.target': initial.era,
    'shift.x': 1210, 'shift.z': -1114, 'shift.r': 25, 'festsaal.took': 'nichts', 'choice.k3.objekt': 'nichts' });
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_5' };
  const game = await boot(initial, { withK3: true, reducedMotion: true });
  game.initQuests();
  game.player.teleport(1266, -1127);
  game.start();
  game.events.emit('room:enter', { id: 'KB-B01/B01.2.og-festsaal', building: 'KB-B01', roomId: 'B01.2.og-festsaal', name: 'Festsaal' });
  game.state.mutable.flags['interior.building'] = 'KB-B01';
  game.events.emit('player:caught', { by: 'fire' });
  game.tick(3);
  expect(game.era.current).toBe('today');
  expect(game.storyLayer.byTestId('story-curtain')?.textContent).toContain('Das Feuer hat dich zurückgeworfen.');
  game.state.mutable.flags['interior.building'] = '';
  game.era.set('1793-07');
  game.tick();
  const floor = 346.2;
  const { x, z } = game.player.position;
  const room = new PlanQuery(cataloguePlan).roomAt(x, z, floor);
  expect(cataloguePlan.rooms[room]?.roomId, JSON.stringify({ x, z })).toBe('B01.1.eg-dienertreppe-sued');
  game.state.mutable.flags['interior.building'] = 'KB-B01';
  for (let frame = 0; frame < 90; frame++) game.tick();
  expect(game.state.state.systems.story?.beat).toBe('k3_5');
  expect(game.player.position.x).toBeCloseTo(1262.52, 0);
  expect(game.state.state.flags['choice.k3.objekt']).toBe('nichts');
  expect(game.state.state.systems.quests?.quests['q.k3.festsaal']?.counts.hinaus ?? 0).toBe(0);
  game.state.mutable.flags['interior.building'] = '';
  game.player.teleport(1284, -1229);
  game.tick();
  expect(game.state.state.systems.story?.beat).toBe('k3_6');
});

it('puts the Festsaal retry at the foot of the south servants’ stair', async () => {
  const initial = createInitialState();
  initial.era = '1793-07';
  Object.assign(initial.flags, { 'shift.allowed': true, 'shift.target': initial.era,
    'shift.x': 1210, 'shift.z': -1114, 'shift.r': 25, 'festsaal.took': 'nichts', 'choice.k3.objekt': 'nichts' });
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_5' };
  const game = await boot(initial, { withK3: true, reducedMotion: true });
  // Like the interiors hook: from afar, without a storey hint, the palace's floor there is the clue
  // room's (351.4); with a hint the floor nearest it (346.2).
  const inPalace = (x: number, z: number) => Math.abs(x - 1264) < 12 && Math.abs(z + 1127) < 28;
  const floor = (x: number, z: number, yHint?: number) => !inPalace(x, z) ? 345 : yHint !== undefined && yHint < 348.8 ? 346.2 : 351.4;
  const player = game.player as unknown as { position: { x: number; y: number; z: number }; teleport(x: number, z: number, yaw?: number, yHint?: number): void };
  player.teleport = (x, z, _yaw, yHint) => Object.assign(player.position, { x, z, y: floor(x, z, yHint) });
  game.initQuests();
  game.player.teleport(1266, -1127);
  game.start();
  game.state.mutable.flags['interior.building'] = 'KB-B01';
  game.events.emit('player:caught', { by: 'fire' });
  game.tick(3);
  expect(game.era.current).toBe('today');
  game.state.mutable.flags['interior.building'] = '';
  game.era.set('1793-07');
  game.tick();
  expect(game.player.position.x).toBeCloseTo(1262.52, 0);
  expect(game.player.position.y).toBeCloseTo(346.2, 1);
});

// An empty lantern returns the player through the story's own curtain, not `player:caught`.
it('retries the Festsaal escape after the lantern runs dry in the burning palace', async () => {
  const initial = createInitialState();
  initial.era = '1793-07';
  Object.assign(initial.flags, { 'shift.allowed': true, 'shift.target': initial.era,
    'shift.x': 1210, 'shift.z': -1114, 'shift.r': 25, 'festsaal.took': 'nichts', 'choice.k3.objekt': 'nichts' });
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_5',
    meters: { oil: newMeter('oil', { seconds: 900, era: '1793-07' }) } };
  const game = await boot(initial, { withK3: true, reducedMotion: true });
  game.initQuests();
  game.player.teleport(1266, -1127);
  game.start();
  game.state.mutable.flags['interior.building'] = 'KB-B01';
  game.events.emit('lantern:empty', {});
  game.tick(3);
  expect(game.era.current).toBe('today');
  game.state.mutable.flags['interior.building'] = '';
  game.era.set('1793-07');
  game.tick();
  // No interiors system here: the stair sets the building flag as soon as the player is in it.
  if (Math.hypot(game.player.position.x - 1262.52, game.player.position.z + 1107.75) < 3) {
    game.state.mutable.flags['interior.building'] = 'KB-B01';
  }
  for (let frame = 0; frame < 30; frame++) game.tick();
  expect(game.state.state.systems.story?.beat).toBe('k3_5');
  expect(game.player.position.x).toBeCloseTo(1262.52, 0);
});

it('keeps the quarry walk open after a knockout lands at its usual arrival anchor', async () => {
  const initial = createInitialState();
  initial.era = '1796';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_5' };
  const game = await boot(initial, { reducedMotion: true });
  game.initQuests();
  game.player.teleport(722, -919);
  const radio = game.dialogue();
  game.events.emit('game:start', { resumed: true });
  for (let i = 0; i < 80; i++) game.tick(0.1);
  game.events.emit('player:caught', { by: 'combat' });
  game.tick(3.3);
  expect(game.era.current).toBe('today');
  expect(Math.hypot(game.player.position.x - 1216, game.player.position.z + 1114)).toBeLessThan(12);
  game.era.set('1796');
  for (let i = 0; i < 80; i++) game.tick(0.1);
  expect(radio.state().beat).toBe('k4_5');
  expect(radio.state().objective?.id).toBe('k4.hof-retry');
  game.player.teleport(1224, -1116);
  game.tick();
  expect(radio.state().beat).toBe('k4_6');
});

it('resolves the visitor’s chosen name in the shipped Marlene dialogue state and screen', async () => {
  const initial = createInitialState();
  initial.era = '1796';
  initial.systems.story = { ...createStorySlice(), name: 'Kim', active: true, chapter: 'k4', beat: 'k4_6' };
  initial.flags['quest.q.k4.steinplatz.brecher'] = 1;
  initial.systems.quests = { ...createQuestSlice(), quests: { 'q.k4.steinplatz': {
    state: 'active', counts: { brecher: 1 }, t: 0,
  } } };
  const game = await boot(initial, { reducedMotion: true });
  const radio = game.dialogue();
  game.start();
  game.initQuests();
  for (let frame = 0; frame < 500 && radio.state().dialogue?.id !== 'marlene.k4.ruf'; frame++) game.tick(0.1);
  expect(radio.state().dialogue).toMatchObject({ id: 'marlene.k4.ruf', text: 'Kim? Kim! Die Suppe wird kalt!' });
  expect(game.storyLayer.byTestId('dialogue')?.textContent).toContain('Kim? Kim! Die Suppe wird kalt!');
});

it('drops „hier ist es sicher“ when the player has left the Quelle before the toast could show (train 30)', async () => {
  const initial = createInitialState();
  initial.era = 'today';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_8' };
  const game = await boot(initial, { reducedMotion: true });
  const hud = { inAction: false, receiptBlocked: false, showToast: vi.fn(), holdToast: vi.fn(), closeToast: vi.fn() };
  const cards = new CardDirector(hud, game.ctx.ui.modals);
  Object.assign(game.ctx.ui, { cards, toast: cards.enqueueToast.bind(cards) });
  game.events.emit('game:start', { resumed: true });
  const tick = (s: number) => { for (let i = 0; i < s * 10; i++) { game.tick(0.1); cards.tick(0.1); } };
  const safe = () => hud.showToast.mock.calls.filter(([text]) => text === 'Quelle – hier ist es sicher.');
  game.player.teleport(1059.3, -833.1);
  tick(1);
  game.player.teleport(1059.3 + 60, -833.1);
  tick(1);
  // a caption holds the toast slot while the player walks back in and straight out again
  let held = true;
  cards.dialogueOpen = () => held;
  game.player.teleport(1059.3, -833.1);
  tick(1);
  game.player.teleport(1216, -1110);
  tick(1);
  held = false;
  tick(5);
  expect(safe()).toEqual([]);
  // the next walk back in still says it
  game.player.teleport(1059.3, -833.1);
  tick(5);
  expect(safe()).toHaveLength(1);
});

it('puts no radio line aside for a payout the climax hold keeps back (round 22 with train 30)', async () => {
  async function heard(beat: string) {
    const initial = createInitialState();
    initial.era = '1793-07';
    initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat };
    const game = await boot(initial, { reducedMotion: true });
    const debug = game.dialogue();
    const hud = { inAction: false, showToast: noop, holdToast: noop, closeToast: noop };
    const cards = new CardDirector(hud, game.ctx.ui.modals);
    Object.assign(game.ctx.ui, { cards });
    // a payout waits to be shown, and nothing else holds the screen
    game.ctx.questRewardPending = () => true;
    game.events.emit('game:start', { resumed: true });
    game.tick(0.1);
    game.events.emit('dialogue:say', { speaker: 'laub', text: 'Hören Sie mich?', id: 'test.radio' });
    for (let i = 0; i < 10; i++) { game.tick(0.1); cards.tick(0.1); }
    return { climax: cards.climax, spoken: debug.shown().includes('test.radio') || debug.state().dialogue?.id === 'test.radio' };
  }
  // in a climax beat the payout cannot show, so the line is not put aside for it
  expect(await heard('k4_13')).toEqual({ climax: true, spoken: true });
  // outside one the line waits for the payout (#221)
  expect(await heard('k4_14')).toEqual({ climax: false, spoken: false });
});

it('drops the Zwinger stance instruction when the player already has the right stance and light', async () => {
  const initial = createInitialState();
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_12' };
  const game = await boot(initial, { reducedMotion: true });
  const radio = game.dialogue();
  game.initQuests();
  game.player.teleport(1216, -1571);
  game.start();
  for (let i = 0; i < 80; i++) game.tick(0.1);
  game.events.emit('hunt:finale', { outcome: 'gathered' });
  game.player.stance = 'prone';
  game.player.stats.lanternLit = true;
  for (let i = 0; i < 100; i++) game.tick(0.1);
  expect(radio.shown()).not.toContain('laub.k4.finale_1');
});

it('gives the February return its own Marlene line and no fire remark before or after July', async () => {
  const initial = createInitialState();
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_0' };
  const game = await boot(initial, { withK3: true, reducedMotion: true });
  const heard: string[] = [];
  game.events.on('dialogue:say', ({ text }) => heard.push(text));
  game.initQuests();
  game.events.emit('game:start', { resumed: true });
  for (let i = 0; i < 160; i++) game.tick(0.1);
  expect(heard.join(' ')).toContain('Steinerne Macht');
  expect(heard.join(' ')).not.toContain('ein Feuer gelöscht');
  // K4 opens at night with Marlene's note: she has gone home and does not speak in person
  game.dialogue().goto('k4', 'k4_0');
  for (let i = 0; i < 160; i++) game.tick(0.1);
  expect(heard.join(' ')).not.toContain('ein Feuer gelöscht');
});

it('introduces the Festsaal before starting the choice clock', async () => {
  const initial = createInitialState();
  initial.era = '1793-07';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_4' };
  const game = await boot(initial, { withK3: true, reducedMotion: true });
  const radio = game.dialogue();
  game.events.emit('game:start', { resumed: true });
  game.state.mutable.flags['interior.room'] = 'B01.2.og-festsaal';
  game.events.emit('room:enter', { id: 'KB-B01/B01.2.og-festsaal', building: 'KB-B01', roomId: 'B01.2.og-festsaal', name: 'Festsaal' });
  game.tick(0.1);
  expect(game.state.state.flags['festsaal.erklaert']).toBeUndefined();
  for (let i = 0; i < 500 && !game.state.state.flags['festsaal.erklaert']; i++) game.tick(0.1);
  expect(game.state.state.flags['festsaal.erklaert']).toBe(true);
  expect(radio.shown()).toEqual(expect.arrayContaining(['laub.k3.festsaal', 'hanne.k3.05', 'laub.k3.festsaal_wahl']));
});

it('opens the Festsaal choice after 45 s in the hall even when the explanation is held up', async () => {
  const initial = createInitialState();
  initial.era = '1793-07';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_4' };
  const game = await boot(initial, { withK3: true, reducedMotion: true });
  game.events.emit('game:start', { resumed: true });
  // a long required line holds the radio for the whole minute
  game.events.emit('dialogue:say', { id: 'marlene.test.backlog', speaker: 'marlene', text: 'Warte.', ms: 120000 });
  game.state.mutable.flags['interior.room'] = 'B01.2.og-festsaal';
  game.events.emit('room:enter', { id: 'KB-B01/B01.2.og-festsaal', building: 'KB-B01', roomId: 'B01.2.og-festsaal', name: 'Festsaal' });
  for (let i = 0; i < 440; i++) game.tick(0.1);
  expect(game.state.state.flags['festsaal.erklaert']).toBeUndefined();
  for (let i = 0; i < 20; i++) game.tick(0.1);
  expect(game.state.state.flags['festsaal.erklaert']).toBe(true);
  // the 90 s gauge runs from the fallback
  expect(game.state.state.systems.story?.meters['k3.wahl']?.value).toBeGreaterThan(0);
});

it('drops an old lost-horn interpretation when the patrol picks up the trail again', async () => {
  const game = await boot(createInitialState(), { campaign: true, reducedMotion: true });
  const radio = game.dialogue();
  game.events.emit('hunt:horn', { signal: 'lost', mode: 'patrol', pursued: true, x: 0, z: 0 });
  expect(radio.shown()).toContain('laub.horn.lost');
  game.events.emit('hunt:horn', { signal: 'found', mode: 'patrol', x: 0, z: 0 });
  expect(radio.state().dialogue?.id).not.toBe('laub.horn.lost');
  game.tick(1);
  expect(radio.shown()).toContain('laub.horn.found');
});

it('settles Jost’s known concealment lesson when his quest is accepted', async () => {
  const initial = createInitialState();
  initial.era = '1789';
  initial.flags['talked.k1.jost.verstecken'] = true;
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_6' };
  const game = await boot(initial, { withChronik: true });
  game.initQuests();
  game.events.emit('game:start', { resumed: true });
  game.events.emit('quest:command', { op: 'start', id: 'q.k1.zwinger' });
  game.tick();
  expect(game.state.state.systems.quests?.quests['q.k1.zwinger']?.counts.lehre).toBe(1);
});

it('pays the Karlslust quest on reaching the Tosbecken before the return hold', async () => {
  const initial = createInitialState();
  initial.era = '1789';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_14c' };
  initial.systems.quests = { ...createQuestSlice(), tracked: ['q.k1.karlslust'], quests: {
    'q.k1.karlslust': { state: 'active', counts: { terrasse: 1, rund: 1, baeren: 1, lichter: 5, rondell: 1, seite: 1 }, t: 0 },
  } };
  const game = await boot(initial, { withChronik: true });
  const granted = vi.fn();
  game.events.on('xp:grant', granted);
  game.initQuests();
  game.events.emit('game:start', { resumed: true });
  game.player.teleport(1812, 203);
  for (let i = 0; i < 10; i++) game.tick(0.1);
  expect(game.era.current).toBe('1789');
  expect(game.state.state.systems.quests?.quests['q.k1.karlslust']?.state).toBe('done');
  expect(granted.mock.calls.filter(([p]) => p.amount === 180)).toHaveLength(1);
});

it('waits out the credited gallery echo before Laub comments on the trapdoor', async () => {
  const initial = createInitialState();
  initial.era = '1793-07';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_1' };
  const game = await boot(initial, { withK3: true, reducedMotion: true });
  const radio = game.dialogue();
  const id = 'clue.k3.galerie';
  game.events.emit('echo:start', { id });
  game.events.emit('echo:end', { id, continues: true });
  game.events.emit('echo:end', { id: 'clue.k3.kuechenhof' });
  game.events.emit('clue:found', { id: 'clue.k3.falltuer', kind: 'object' });
  game.tick(1);
  expect(radio.shown()).not.toContain('laub.k3.falltuer');
  game.events.emit('echo:over', { id });
  game.tick(1);
  expect(radio.shown()).toContain('laub.k3.falltuer');
});

it('drops the real Jaguar briefing once the player calms it behind a busy radio', async () => {
  const initial = createInitialState();
  initial.era = '1793-07';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_7' };
  const game = await boot(initial, { withK3: true, reducedMotion: true });
  const radio = game.dialogue();
  game.events.emit('game:start', { resumed: true });
  game.events.emit('dialogue:say', { id: 'marlene.test.backlog', speaker: 'marlene', text: 'Warte kurz.', ms: 5000 });
  game.events.emit('menagerie:seen', { id: 'k3.jaguar', animal: 'jaguar' });
  game.tick(0.1);
  game.events.emit('menagerie:calmed', { id: 'k3.jaguar', animal: 'jaguar' });
  for (let i = 0; i < 80; i++) game.tick(0.1);
  expect(radio.shown()).toContain('marlene.test.backlog');
  expect(radio.shown()).not.toContain('laub.k3.jaguar');
});

it('announces an accepted February side quest in its first free slot and ages out a blocked one', async () => {
  const initial = createInitialState();
  initial.era = '1793-02';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_5' };
  const game = await boot(initial, { reducedMotion: true });
  let free = false;
  Object.assign(game.ctx.ui.cards, { claim: (slot: string) => slot === 'quest-banner' && free });
  game.initQuests();
  game.events.emit('game:start', { resumed: true });
  game.events.emit('quest:command', { op: 'start', id: 'q.k2.lichter' });
  for (let i = 0; i < 20; i++) game.tick(0.1);
  const dock = game.ctx.ui.hud.questBannerDock as unknown as Element;
  const lights = 'Lichter im Wald';
  expect(dock.textContent).not.toContain(lights);
  free = true;
  game.tick(0.1);
  expect(dock.textContent).toContain(lights);
  for (let i = 0; i < 50; i++) game.tick(0.1);
  free = false;
  game.events.emit('quest:command', { op: 'start', id: 'q.k2.kisten' });
  for (let i = 0; i < 110; i++) game.tick(0.1);
  free = true;
  game.tick(0.1);
  expect(dock.textContent).not.toContain('Nebenaufgabe');
});

it('expires an unshown chapter completion at ten seconds and does not announce a replay', async () => {
  const initial = createInitialState();
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_13b' };
  const game = await boot(initial, { withK3: true, reducedMotion: true });
  const queued = vi.fn();
  game.ctx.ui.toast = queued;
  game.events.emit('game:start', { resumed: true });
  for (let i = 0; i < 80; i++) game.tick(0.1);
  const text = 'Abgeschlossen: Die Flucht';
  const notice = queued.mock.calls.find(([value]) => value === text);
  expect(notice?.[2]?.()).toBe(text);
  for (let i = 0; i < 110; i++) game.tick(0.1);
  expect(notice?.[2]?.()).toBeNull();
  game.dialogue().goto('k2', 'k2_13b');
  for (let i = 0; i < 150; i++) game.tick(0.1);
  expect(queued.mock.calls.filter(([value]) => value === text)).toHaveLength(1);
});

it.each(['k3_3', 'k3_4', 'k3_5'])('arms smoke even when starting directly at %s', async (beat) => {
  const initial = createInitialState();
  initial.era = '1793-07';
  const game = await boot(initial, { withFx: true, withK3: true, reducedMotion: true });
  const threats = vi.fn();
  game.events.on('threat:configure', threats);
  game.dialogue().goto('k3', beat);
  for (let i = 0; i < 32; i++) game.tick(0.25);
  expect(threats).toHaveBeenCalledWith(expect.objectContaining({ kind: 'fire', active: true, seconds: 300 }));
  expect(game.state.state.flags['fire.hold']).toBe(beat === 'k3_4');
});

it('drops the Zwingerhaus caption when the player leaves its location', async () => {
  const initial = createInitialState();
  initial.era = 'today';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_13b' };
  const game = await boot(initial, { withChronik: true, reducedMotion: true });
  const radio = game.dialogue();
  game.events.emit('game:start', { resumed: true });
  const id = 'clue.k4.zwingerhaus';
  const clue = game.ctx.content.clues.get(id)!;
  game.player.teleport(clue.where.x, clue.where.z);
  game.events.emit('clue:found', { id, kind: 'dialogue' });
  for (let i = 0; i < 20 && radio.state().dialogue?.id !== 'laub.k4.zwingerhaus'; i++) game.tick(0.1);
  expect(radio.state().dialogue?.id).toBe('laub.k4.zwingerhaus');
  game.player.teleport(1059.3, -833.1);
  game.tick(0.25);
  expect(radio.state().dialogue?.id).not.toBe('laub.k4.zwingerhaus');
  game.tick(0.25);
  expect(radio.state().pendingLines).toBe(0);
});

it('uses a direction-independent warning for the Steinbrecher while the visitor turns', async () => {
  const initial = createInitialState();
  initial.era = '1796';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_6' };
  const game = await boot(initial, { reducedMotion: true });
  const lines: string[] = [];
  game.events.on('dialogue:say', ({ text }) => lines.push(text));
  game.initQuests();
  game.events.emit('game:start', { resumed: true });
  game.events.emit('quest:command', { op: 'start', id: 'q.k4.steinplatz' });
  game.events.emit('quest:command', { op: 'progress', id: 'q.k4.steinplatz', objective: 'hof', n: 1 });
  game.events.emit('quest:command', { op: 'progress', id: 'q.k4.steinplatz', objective: 'anschlag', n: 1 });
  for (let i = 0; i < 80; i++) game.tick(0.25);
  expect(lines).toContain('Der da ist aus der Hofmauer gemacht. Achten Sie auf die Fugen! Wo der Mörtel leuchtet.');
  expect(lines.some((line) => line.startsWith('Hinter Ihnen'))).toBe(false);
});

it.each([true, false])('credits the stair fight without praising a Glutling that burst by itself (%s)', async (spent) => {
  const initial = createInitialState();
  initial.era = '1793-07';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_3' };
  const game = await boot(initial, { withK3: true, reducedMotion: true });
  const lines: string[] = [];
  game.events.on('dialogue:say', ({ text }) => lines.push(text));
  game.initQuests();
  game.events.emit('game:start', { resumed: true });
  game.player.teleport(1264, -1128);
  game.tick(0.1);
  if (spent) game.events.emit('story:cue', { id: 'combat:stair-glutling-burst' });
  for (let i = 0; i < 4; i++) game.events.emit('enemy:killed', {
    id: `glutling-${i}`, group: 'q.k3.festsaal.glut', kind: 'glutling', x: 1264, z: -1128, era: '1793-07',
    boss: false, by: spent ? 'env' : 'light', quest: 'q.k3.festsaal', objective: 'glut',
  });
  for (let i = 0; i < 60; i++) game.tick(0.5);
  expect(game.state.state.systems.quests?.quests['q.k3.festsaal']?.counts.glut).toBe(4);
  expect(lines.some((line) => line.startsWith('Gelöscht.'))).toBe(!spent);
  if (!spent) {
    const warning = lines.findIndex((line) => line.includes('Löschen Sie es'));
    expect(warning).toBeGreaterThanOrEqual(0);
    expect(warning).toBeLessThan(lines.findIndex((line) => line.startsWith('Gelöscht.')));
  }
});
