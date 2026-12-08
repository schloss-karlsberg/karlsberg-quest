import { afterEach, describe, expect, it, vi } from 'vitest';
import { restoreAtBoot, startPlay } from '../src/boot';
import { EventBus } from '../src/core/events';
import { SystemRegistry } from '../src/core/systems';
import type { GameContext } from '../src/core/context';
import { createInitialState, GameStateStore } from '../src/core/state';
import type { KqHooks } from '../src/debug/hooks';
import { HOME } from '../src/systems/story/hub/home';
import { ARRIVAL_PITCH, arrivalSpot } from '../src/systems/quelle/layout';
import { itemDef } from '../src/rpg/items';
import { createProgressionSlice, ProgressionCore } from '../src/systems/progression/logic';
import { MemoryStorage, SAVE_KEY, SaveManager, type SettingsStore } from '../src/core/save';
import { kapitelJump, partyDevVariant, skipsTourRoute, startAtChapter } from '../src/systems/story/devstart';
import { runNewGameFlow } from '../src/systems/story/title/flow';
import type { ModalManager } from '../src/ui/modal';
import { PageNode, installPageDom } from './ui-fixture';
import { DEFAULT_VISITOR_NAME } from '../src/systems/story/engine';
import '../src/systems/story/strings';

// the route card's schematic map: a stand-in node instead of parsed SVG markup
vi.mock('../src/ui/dom', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/ui/dom')>(),
  svg: () => document.createElement('svg' as 'div'),
}));

/** Testing-aid flags that replace the start of a new game (TASK-086). */
describe('dev start flags', () => {
  const p = (q: string) => new URLSearchParams(q);

  it('maps displayed chapters 2–5 to the internal K1–K4 indices', () => {
    expect([2, 3, 4, 5].map((n) => kapitelJump(p(`kapitel=${n}`)))).toEqual([1, 2, 3, 4]);
    expect(kapitelJump(p('kapitel=1'))).toBeNull();
    expect(kapitelJump(p('kapitel=6'))).toBeNull();
    expect(kapitelJump(p('kapitel=2.5'))).toBeNull();
    expect(kapitelJump(p(''))).toBeNull();
  });

  it('starts Chapter 2 from the spring in 1789 with the tour equipment and chestnuts', () => {
    const state = new GameStateStore(createInitialState());
    const progression = state.slice('progression', createProgressionSlice);
    const core = new ProgressionCore(() => progression, {
      emit: vi.fn(), item: itemDef, statOptions: () => ({}), setMembers: () => [], setLevelFlag: vi.fn(),
    });
    const goto = vi.fn();
    const set = vi.fn();
    const player = { teleport: vi.fn(), pitch: 0 };
    const hooks = {
      ctx: { state, era: { set }, player },
      story: { goto },
      skills: { grant: vi.fn() },
      progression: { grant: (item, count, quiet) => core.grantItem(item, count, { quiet }), level: vi.fn() },
      quests: { ids: () => [] },
    } satisfies {
      ctx: Pick<KqHooks['ctx'], 'state'> & { era: Pick<KqHooks['ctx']['era'], 'set'>; player: Pick<KqHooks['ctx']['player'], 'teleport' | 'pitch'> };
      story: Pick<NonNullable<KqHooks['story']>, 'goto'>;
      skills: Pick<NonNullable<KqHooks['skills']>, 'grant'>;
      progression: Pick<NonNullable<KqHooks['progression']>, 'grant' | 'level'>;
      quests: Pick<NonNullable<KqHooks['quests']>, 'ids'>;
    };
    startAtChapter(hooks as unknown as KqHooks, kapitelJump(p('kapitel=2'))!);
    expect(goto).toHaveBeenCalledExactlyOnceWith('k1', 'k1_0');
    const { x, z, yaw } = arrivalSpot(HOME.spawn.x, HOME.spawn.z);
    expect(set).toHaveBeenCalledExactlyOnceWith('1789');
    expect(player.teleport).toHaveBeenCalledExactlyOnceWith(x, z, yaw);
    expect(player.pitch).toBe(ARRIVAL_PITCH);
    expect(state.state.flags['story.compass']).toBe(true);
    expect(state.state.inventory.items).toEqual(['item.bussole']);
    expect(progression.equipped.weapon).toBe('item.stab.esche');
    expect(progression.inventory).toMatchObject({ 'item.stab.esche': 1, 'item.p.seite': 1, 'item.balsam': 4, 'item.lampenoel': 1, 'item.kastanie': 3 });
  });

  it('seeds the February shortcut with consumables and sets the level quietly', () => {
    const grant = vi.fn();
    const level = vi.fn();
    const goto = vi.fn();
    const hooks = { story: { goto }, skills: { grant: vi.fn() }, progression: { grant, level }, quests: { ids: () => [] } };
    startAtChapter(hooks as unknown as KqHooks, kapitelJump(p('kapitel=3'))!);
    expect(grant.mock.calls).toEqual([['item.balsam', 2, true], ['item.kastanie', 3, true]]);
    expect(level).toHaveBeenCalledExactlyOnceWith(5, true);
    expect(goto).toHaveBeenCalledExactlyOnceWith('k2', 'k2_0');
  });

  it('stocks the Der Steinbruch shortcut with the late July quest payouts', () => {
    const grant = vi.fn();
    const goto = vi.fn();
    const hooks = { story: { goto }, skills: { grant: vi.fn() }, progression: { grant, level: vi.fn() }, quests: { ids: () => [] } };
    startAtChapter(hooks as unknown as KqHooks, kapitelJump(p('kapitel=5'))!);
    expect(grant).toHaveBeenCalledExactlyOnceWith('item.balsam', 4, true);
    expect(goto).toHaveBeenCalledExactlyOnceWith('k4', 'k4_0');
  });

  it('writes the chapter shortcut pose in the first save and leaves Continue at its saved chapter', async () => {
    const registry = new SystemRegistry();
    const order: string[] = [];
    const state = new GameStateStore(createInitialState());
    const events = new EventBus();
    const save = new SaveManager(state, new MemoryStorage(), events);
    const writes = vi.fn();
    const story = { goto: vi.fn(() => {
      order.push('jump');
      state.mutable.era = '1789';
      save.autosave('era', true);
    }) };
    registry.registerSystem({
      id: 'chapter',
      async init() { order.push('init'); },
      attachDebug(kq) { kq.story = story as unknown as KqHooks['story']; },
      frame() { order.push('frame'); },
    });
    events.on('game:start', ({ resumed }) => {
      order.push(resumed ? 'resume' : 'new');
      if (!resumed) save.autosave('prologue', true);
    });
    events.on('save:written', () => { order.push('save'); writes(save.peek()); });
    const ctx = {
      state, events, save, ui: { modals: { count: 0 } }, input: { requestLock: () => order.push('lock') },
      player: { writeState: (pose: { x: number; z: number }) => Object.assign(pose, { x: 1050, z: -822 }) },
    } as unknown as GameContext;
    await registry.initAll(ctx);
    const hooks = { ctx } as KqHooks;
    registry.attachDebug(hooks);
    const jump = () => hooks.story!.goto('k1', 'k1_0');
    startPlay(ctx, false, jump);
    startPlay(ctx, true, jump);
    expect(order).toEqual(['init', 'new', 'jump', 'save', 'lock', 'resume', 'lock']);
    expect(writes).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      era: '1789', player: expect.objectContaining({ x: 1050, z: -822 }),
    }));
    expect(story.goto).toHaveBeenCalledExactlyOnceWith('k1', 'k1_0');
  });

  it('resumes an older save with no timestamp when a chapter shortcut is in the URL', () => {
    const state = new GameStateStore(createInitialState());
    const storage = new MemoryStorage();
    storage.setItem(SAVE_KEY('auto'), JSON.stringify({ era: '1796', player: { x: 497, z: -900 } }));
    const events = new EventBus();
    const save = new SaveManager(state, storage, events);
    const restore = vi.fn();
    const jump = vi.fn();
    const start = vi.fn();
    events.on('game:start', start);
    const ctx = { state, save, events, ui: { modals: { count: 0 } }, input: { requestLock() {} } } as unknown as GameContext;
    const resumed = restoreAtBoot(save, p('notitle&kapitel=2'), restore);
    startPlay(ctx, resumed, jump);
    expect(state.state.meta.savedAt).toBeNull();
    expect(state.state).toMatchObject({ era: '1796', player: { x: 497, z: -900 } });
    expect(restore).not.toHaveBeenCalled();
    expect(jump).not.toHaveBeenCalled();
    expect(start).toHaveBeenCalledExactlyOnceWith({ resumed: true });
  });

  it('reads ?party=museum|burn|keep only', () => {
    expect(partyDevVariant(p('party=burn'))).toBe('burn');
    expect(partyDevVariant(p('party=disco'))).toBeNull();
    expect(partyDevVariant(p(''))).toBeNull();
  });

  it('skips the tour route card for a chapter jump or the party', () => {
    expect(skipsTourRoute(p('kapitel=2&nosave'))).toBe(true);
    expect(skipsTourRoute(p('party=museum&nosave&fresh'))).toBe(true);
    expect(skipsTourRoute(p('nosave&fresh'))).toBe(false);
    expect(skipsTourRoute(p('party=disco'))).toBe(false);
  });
});

class FlowNode extends PageNode {
  select(): void {}
  querySelectorAll(): FlowNode[] { return []; }
}

describe('new-game flow and the route card', () => {
  afterEach(() => vi.unstubAllGlobals());

  async function flow(skipRoute: boolean) {
    installPageDom();
    vi.stubGlobal('document', {
      createElement: (tag: string) => new FlowNode(tag),
      createTextNode: (text: string) => new FlowNode('#text', text),
    });
    const host = new FlowNode('div');
    const onName = vi.fn();
    const settings = { state: { gentleMode: false }, update: vi.fn() } as unknown as SettingsStore;
    let result: false | (() => void) | undefined;
    void runNewGameFlow(host.element, { settings, modals: {} as ModalManager, onName, skipRoute }).then((r) => (result = r));
    host.byId('warning-accept').click();
    host.byId('name-confirm').click();
    await Promise.resolve();
    await Promise.resolve();
    return { host, onName, result: () => result };
  }

  it('starts the game from the name screen, without the route card', async () => {
    const { host, onName, result } = await flow(true);
    expect(host.all((n) => n.dataset.testid === 'tour-map')).toHaveLength(0);
    const start = result();
    expect(typeof start).toBe('function');
    (start as () => void)();
    expect(onName).toHaveBeenCalledWith(DEFAULT_VISITOR_NAME);
  });

  it('shows the route card on a normal new game', async () => {
    const { host, onName, result } = await flow(false);
    expect(result()).toBeUndefined();
    expect(host.byId('tour-map')).toBeTruthy();
    host.byId('start-tour').click();
    await Promise.resolve();
    (result() as () => void)();
    expect(onName).toHaveBeenCalledWith(DEFAULT_VISITOR_NAME);
  });
});
