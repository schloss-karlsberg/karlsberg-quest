import { contentEncounters } from './combat-encounters';
import type { StoryFile } from '../src/systems/story/types';
import february from '../content/story/02-kapitel-2.story.json';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameContext } from '../src/core/context';
import { EventBus } from '../src/core/events';
import { MemoryStorage, SaveManager, defaultSettings } from '../src/core/save';
import { GameStateStore, createInitialState } from '../src/core/state';
import type { KqHooks } from '../src/debug/hooks';
import { DEFAULT_BINDINGS } from '../src/player/input';
import { itemDef } from '../src/rpg/items';
import { LEVEL_XP } from '../src/rpg/stats';
import combatSystem, { AWARD_HOLD_MAX, BRIEFING_AFTER, BRIEFING_MAX } from '../src/systems/combat';
import { ProgressionCore, createProgressionSlice } from '../src/systems/progression/logic';
import { loadBundledQuests, questsInPlay } from '../src/systems/quests/data';
import { QuestBook, createQuestSlice, seededRng } from '../src/systems/quests/logic';

const { bossBar, caption, hideTitle, title } = vi.hoisted(() => ({ bossBar: vi.fn(), caption: vi.fn(), hideTitle: vi.fn(), title: vi.fn() }));
vi.mock('../src/systems/combat/hud', () => ({ CombatHud: class {
  caption = caption;
  title = title;
  setBoss = bossBar;
  clearWorld() {}
  clearBossTell() {}
  hideTitle = hideTitle;
  hurt() {}
  setVitals() {}
  setSkills() {}
  frame() {}
} }));
vi.mock('../src/systems/combat/targeting', () => ({ Targeting: class {
  update() {}
  frame() {}
  aimYaw() { return null; }
  dispose() {}
} }));

const resetView = vi.fn();

afterEach(() => {
  combatSystem.dispose();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function startCombat(state: GameStateStore, events: EventBus, save: SaveManager, position = new Vector3(), startEra: GameContext['era']['current'] = '1789') {
  const debug: Pick<KqHooks, 'combat'> = {};
  vi.stubGlobal('window', { kq: debug });
  const era = { current: startEra, info: { night: false } };
  const actionAward = vi.fn();
  const ctx = {
    state, events, save, scene: new Scene(), camera: new PerspectiveCamera(), audio: { unlocked: false, noise: () => null },
    settings: { state: { ...defaultSettings(), damageNumbers: false, soundIndicators: false } }, quality: { level: 'low', listeners: [] },
    player: { position, renderPos: position, yaw: 0, stats: { speed: 0 }, impulse() {}, resetView },
    input: { enabled: true, isDown: () => false, wasPressed: () => false, wasCancelled: () => false },
    era, loop: { tick: 0, time: 0 },
    pause: { reasons: new Set() },
    world: {
      heightAt: () => 0, surfaceAt: () => 'grass',
      bounds: () => ({ x0: -2000, x1: 2000, z0: -2000, z1: 2000 }),
      collider: { enabled: false, footprintAt: () => -1, hits: () => false },
      heightfield: { slopeDeg: () => 0 }, look: { sky: { stars: 0 }, sun: { elevation: 30 } },
    },
    ui: { actionAward, layer: () => null, hud: { busy() {} }, modals: { count: 0 }, cards: { source() {} } },
    renderer: { domElement: { addEventListener() {} } },
  } as unknown as GameContext;
  combatSystem.init(ctx);
  const step = (frames = 1) => { for (let i = 0; i < frames; i++) combatSystem.update(1 / 60); };
  step();
  const combat = debug.combat!;
  return { combat, sim: combat.sim()!, era, step, ctx, actionAward };
}

it('clears unfinished moves, cooldowns and unsent rewards on a same-era Continue', () => {
  const state = new GameStateStore(createInitialState());
  const events = new EventBus();
  const save = new SaveManager(state, new MemoryStorage(), events);
  state.mutable.era = '1789';
  const { combat, sim, ctx, step } = startCombat(state, events, save);
  const xp = vi.fn();
  const kills = vi.fn();
  events.on('xp:grant', xp);
  events.on('enemy:killed', kills);
  expect(save.save('manual')).toBe(true);

  sim.opt.skills = ['ausfall'];
  vi.spyOn(ctx.input, 'wasPressed').mockImplementation((action) => action === 'skill1');
  step();
  expect(sim.p.skill?.id).toBe('ausfall');
  const group = combat.spawn('streuner', { x: 0, z: -6 });
  expect(combat.kill(group)).toBe(1);
  sim.freeze = 0.1;
  expect(save.load('manual')).toBe(true);
  expect(sim.p.skill).toBeNull();
  expect(sim.p.cds.ausfall).toBe(0);
  expect(sim.freeze).toBe(0);
  step();
  expect(xp).not.toHaveBeenCalled();
  expect(kills).not.toHaveBeenCalled();
});

it('clears boss-defeat slow motion on a same-era Continue', () => {
  const state = new GameStateStore(createInitialState());
  state.mutable.era = '1789';
  const events = new EventBus();
  const save = new SaveManager(state, new MemoryStorage(), events);
  const { combat, sim, step } = startCombat(state, events, save);
  expect(save.save('manual')).toBe(true);
  const boss = combat.spawn('schuldbuch', { x: 0, z: -6 });
  expect(combat.kill(boss)).toBe(1);
  step();
  const timeBeforeSlowStep = sim.time;
  step();
  expect(sim.time - timeBeforeSlowStep).toBeCloseTo(0.3 / 60, 6);

  expect(save.load('manual')).toBe(true);
  const timeAfterLoad = sim.time;
  step();
  expect(sim.time - timeAfterLoad).toBeCloseTo(1 / 60, 6);
});

it('cancels a lunge at an era crossing while keeping its cooldown', () => {
  const state = new GameStateStore(createInitialState());
  const events = new EventBus();
  const save = new SaveManager(state, new MemoryStorage(), events);
  const { sim, era, ctx, step } = startCombat(state, events, save);
  sim.opt.skills = ['ausfall'];
  vi.spyOn(ctx.input, 'wasPressed').mockImplementation((action) => action === 'skill1');
  step();
  expect(sim.p.skill?.id).toBe('ausfall');
  const remaining = sim.p.cds.ausfall;
  expect(remaining).toBeGreaterThan(0);
  era.current = 'today';
  events.emit('era:change', { from: '1789', to: 'today' });
  expect(sim.p.skill).toBeNull();
  expect(sim.p.cds.ausfall).toBe(remaining);
});

it('writes updated HP, stamina and Bannlicht in the autosave from a level-up kill', () => {
  const state = new GameStateStore(createInitialState());
  const events = new EventBus();
  const write = vi.fn((_key: string, _value: string) => {});
  const save = new SaveManager(state, { getItem: () => null, setItem: write, removeItem: () => {} }, events, () => 10_000, () => 10_000);
  const hold = vi.spyOn(save, 'hold');
  const progression = new ProgressionCore(() => state.slice('progression', createProgressionSlice), {
    emit: (name, payload) => events.emit(name, payload), item: itemDef, setMembers: () => [],
    statOptions: () => ({}), setLevelFlag: (level) => { state.mutable.flags['rpg.level'] = level; },
  });
  progression.slice().xp = LEVEL_XP[1]! - 1;
  events.on('enemy:killed', () => { save.autosave('progression-loot'); });
  events.on('xp:grant', ({ amount, reason }) => {
    progression.grantXp(amount, reason);
    save.autosave('progression-xp');
  });
  const { combat, sim, step } = startCombat(state, events, save);
  const group = combat.spawn('streuner', { x: 0, z: -6 });
  expect(sim.p.hp).toBe(sim.p.max);
  sim.p.st.stamina = 60;
  sim.p.bann = 1;
  expect(combat.kill(group)).toBe(1);
  step();

  expect(write).toHaveBeenCalledTimes(1);
  const snapshot = JSON.parse(write.mock.calls[0]![1]);
  expect(snapshot.systems.progression.level).toBe(2);
  expect(snapshot.systems.combat).toMatchObject({ hp: 112, stamina: 60, bann: 1 });
  expect(snapshot.systems.combat.groups[group].killed).toBe(1);
  expect(hold.mock.calls.every(([reason]) => reason === 'combat:step')).toBe(true);
});

it('takes Wegstein health into the checkpoint before the next combat step', () => {
  const state = new GameStateStore(createInitialState());
  const events = new EventBus();
  const save = new SaveManager(state, new MemoryStorage(), events);
  const { combat, sim, step } = startCombat(state, events, save);
  sim.p.hp = 20;
  step();
  expect(state.state.systems.combat?.hp).toBeLessThan(sim.p.max);
  save.hold('travel:shrine', true);
  combat.heal();
  events.emit('travel:poi', { id: 'test-shrine', kind: 'shrine' });
  save.autosave('travel-shrine', true);
  save.hold('travel:shrine', false);
  expect(save.peek()?.systems.combat?.hp).toBe(sim.p.max);
});

it('warns and holds the second Baumagazin wave, stages pairs, and delays turn-in until the yard is clear', () => {
  const state = new GameStateStore(createInitialState());
  state.mutable.era = '1796';
  const events = new EventBus();
  const save = new SaveManager(state, new MemoryStorage(), events);
  const id = 'q.k4.baumagazin';
  const { quests } = questsInPlay(loadBundledQuests(), false);
  const book = new QuestBook(quests, state.slice('quests', createQuestSlice), {
    flags: state.mutable.flags, codex: [], emit: (name, event) => events.emit(name, event), now: () => 0, rng: seededRng(1),
  });
  const { combat, sim, ctx, step } = startCombat(state, events, save, new Vector3(478, 0, -852), '1796');
  const subtitle = vi.fn();
  ctx.ui.hud.subtitle = subtitle;
  events.on('enemy:killed', (event) => book.handle('enemy:killed', event));
  book.accept(id);
  book.progress(id, 'pacht');
  book.progress(id, 'stein');
  step();
  const group = id + '.fresser';
  expect(combat.kill(group)).toBeGreaterThanOrEqual(2);
  step();
  expect(combat.kill(group)).toBe(1);
  step(120);
  expect(book.count(id, 'fresser')).toBe(3);
  expect(book.state(id)).toBe('active');
  expect(book.openObjectives(book.def(id)!).map((o) => o.id)).toEqual(['krumen']);
  expect(subtitle).toHaveBeenCalledExactlyOnceWith(null, '[Am Steinhaufen regt sich noch etwas.]', 4200);
  expect(sim.live()).toHaveLength(0);

  step(300);
  for (let killed = 0; killed < 6; killed += 2) {
    expect(sim.live().map((enemy) => enemy.kind)).toEqual(['grusling', 'grusling']);
    expect(combat.kill(id + '.krumen')).toBe(2);
    step();
    expect(book.count(id, 'krumen')).toBe(killed + 2);
    expect(book.state(id)).toBe(killed === 4 ? 'ready' : 'active');
  }
  expect(sim.live()).toHaveLength(0);
});

it('preserves a legacy Baumagazin hand-in and removes the old optional ambush', () => {
  const events = new EventBus();
  const id = 'q.k4.baumagazin';
  const state = new GameStateStore(createInitialState());
  const slice = state.slice('quests', createQuestSlice);
  slice.quests[id] = { state: 'ready', counts: { pacht: 1, stein: 1, fresser: 3, krumen: 2 }, t: 0 };
  const emit = vi.fn((name, event) => events.emit(name, event));
  const { quests } = questsInPlay(loadBundledQuests(), false);
  const book = new QuestBook(quests, slice, { flags: state.mutable.flags, codex: [], emit, now: () => 0, rng: seededRng(1) });
  book.reassert();
  expect(emit).toHaveBeenCalledWith('enemy:despawn', { group: id + '.krumen' });
  expect(emit).not.toHaveBeenCalledWith('enemy:spawn', expect.anything());
  expect(book.complete(id)).not.toBeNull();
});

it('ends the Bleiche escort’s attack before awarding the last paper kill', () => {
  const state = new GameStateStore(createInitialState());
  const events = new EventBus();
  const save = new SaveManager(state, new MemoryStorage(), events);
  const { quests } = questsInPlay(loadBundledQuests(), false);
  const book = new QuestBook(quests, state.slice('quests', createQuestSlice), {
    flags: state.mutable.flags, codex: [], emit: (name, event) => events.emit(name, event), now: () => 0, rng: seededRng(1),
  });
  const { combat, sim, step } = startCombat(state, events, save, new Vector3(998, 0, -890));
  events.on('enemy:killed', (event) => book.handle('enemy:killed', event));
  const engagedAtClear = vi.fn(() => sim.live().some((e) => e.escort && e.aggro));
  events.on('quest:objective', ({ objective }) => { if (objective === 'zettel') engagedAtClear(); });
  book.accept('q.k1.kleider');
  book.progress('q.k1.kleider', 'bitte');
  step();
  const guard = sim.live().find((enemy) => enemy.kind === 'foliant')!;
  guard.aggro = true;
  for (const paper of sim.live().filter((enemy) => enemy.kind === 'mahnbrief')) combat.kill(paper.id);
  step();
  expect(engagedAtClear).toHaveReturnedWith(false);
  expect(sim.live()).toHaveLength(0);
});

it('keeps the Wachhaus escort down through the combat knockout, wake, shift and Continue', () => {
  const state = new GameStateStore(createInitialState());
  state.mutable.era = '1793-02';
  const events = new EventBus();
  const save = new SaveManager(state, new MemoryStorage(), events);
  const id = 'q.k2.wachbuch';
  const { quests } = questsInPlay(loadBundledQuests(), false);
  const book = new QuestBook(quests, state.slice('quests', createQuestSlice), {
    flags: state.mutable.flags, codex: [], emit: (name, event) => events.emit(name, event), now: () => 0, rng: seededRng(1),
  });
  const at = new Vector3(1182, 0, -1122);
  const position = at.clone();
  const { combat, sim, era, step } = startCombat(state, events, save, position, '1793-02');
  events.on('enemy:killed', (event) => book.handle('enemy:killed', event));
  events.on('save:loaded', () => {
    book.slice = state.slice('quests', createQuestSlice);
    book.reassert(state.state.systems.combat);
  });
  book.accept(id);
  book.progress(id, 'wachhaus');
  step();
  const kinds = () => sim.live().map((e) => e.kind).sort();
  expect(kinds()).toEqual(['irrlicht', 'irrlicht', 'nebelling']);
  expect(combat.kill(sim.live().find((e) => e.escort)!.id)).toBe(1);
  step();
  expect(save.has()).toBe(true);
  expect(book.count(id, 'lichter')).toBe(0);

  const shift = (to: typeof era.current) => {
    const from = era.current;
    era.current = state.mutable.era = to;
    events.emit('era:change', { from, to });
  };
  const wake = vi.fn(() => {
    shift('today');
    position.set(1222, 0, -1118);
    events.emit('player:teleport', { x: position.x, z: position.z });
    book.reassert(state.state.systems.combat);
  });
  events.on('player:caught', wake);
  sim.p.hp = 1;
  sim.hurtPlayer(10_000, 'irrlicht', at);
  step(60);
  expect(wake).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ by: 'combat' }));
  expect(sim.p.hp).toBe(sim.p.max);
  // the wake opens on a level view at the player's own zoom (round thirteen R13-9)
  expect(resetView).toHaveBeenCalled();
  expect(kinds()).toEqual([]);
  shift('1793-02');
  position.copy(at);
  step();
  expect(kinds()).toEqual(['irrlicht', 'irrlicht']);

  expect(save.load()).toBe(true);
  events.emit('game:start', { resumed: true });
  step();
  expect(kinds()).toEqual(['irrlicht', 'irrlicht']);
  for (const enemy of sim.live()) combat.kill(enemy.id);
  step();
  for (const enemy of sim.live()) combat.kill(enemy.id);
  step();
  expect(book.count(id, 'lichter')).toBe(4);
  expect(book.openObjectives(book.def(id)!).map((objective) => objective.id)).toContain('feuer');
});


it('restores the balm shortfall on a Strohmann knockout and preserves picked-up extras', () => {
  const state = new GameStateStore(createInitialState());
  state.mutable.era = '1793-07';
  const events = new EventBus();
  const save = new SaveManager(state, new MemoryStorage(), events);
  const inventory = state.slice('progression', createProgressionSlice).inventory;
  const balms = 'item.balsam';
  inventory[balms] = 4;
  const grant = vi.fn(({ item, count }) => { inventory[item] = (inventory[item] ?? 0) + count; });
  events.on('item:grant', grant);
  const position = new Vector3(1222, 0, -1122);
  // Boot's restore listener runs before combat's save:loaded listener.
  events.on('save:loaded', () => {
    events.emit('era:change', { from: 'today', to: state.state.era, restoring: true });
    events.emit('player:teleport', { x: 1213, z: -1111 });
  });
  const { sim, combat, step, era, ctx } = startCombat(state, events, save, position, '1793-07');
  const group = combat.spawn('strohmann', { x: 1222, z: -1114 });
  events.on('player:caught', () => {
    const from = era.current;
    era.current = state.mutable.era = 'today';
    events.emit('era:change', { from, to: 'today' });
    events.emit('player:teleport', { x: 1213, z: -1111 });
    expect(save.flushAutosave('wake')).toBe(true);
    expect(save.peek()?.systems.combat).toMatchObject({ hp: sim.p.max, stamina: sim.p.st.max, bann: sim.p.bannMax });
  });
  step();
  expect(ctx.combatBossActive?.()).toBe(true);
  expect(sim.live().find((e) => e.group === group)?.aggro).toBe(true);
  inventory[balms] = 0;
  sim.hurtPlayer(10_000, 'strohmann', position);
  step(60);
  expect(ctx.combatBossActive?.()).toBe(false);
  expect(grant).toHaveBeenCalledExactlyOnceWith({ item: balms, count: 4, quiet: true, reason: 'combat:wake' });
  expect(inventory[balms]).toBe(4);

  era.current = state.mutable.era = '1793-07';
  events.emit('era:change', { from: 'today', to: '1793-07' });
  step();
  inventory[balms] = 5;
  sim.hurtPlayer(10_000, 'glutling', position);
  step(60);
  expect(grant).toHaveBeenCalledTimes(1);
  expect(inventory[balms]).toBe(5);

  state.mutable.systems.combat!.hp = 29;
  expect(save.save('ending')).toBe(true);
  // A load under the outgoing curtain preserves the incoming slot's HP.
  events.emit('player:caught', { by: 'pack' });
  expect(save.load('ending')).toBe(true);
  expect(sim.p.hp).toBe(29);
});


it('checkpoints the reached Strohmann phase in the automatic Continue slot', () => {
  const state = new GameStateStore(createInitialState());
  state.mutable.era = '1793-07';
  const events = new EventBus();
  const save = new SaveManager(state, new MemoryStorage(), events);
  const { combat, sim, step } = startCombat(state, events, save, new Vector3(), '1793-07');
  const group = combat.spawn('strohmann', { x: 0, z: -2.5 });
  step();
  const boss = sim.live().find((e) => e.group === group)!;
  const phase = boss.def.phases![0]!;
  boss.hp = Math.floor(boss.maxHp * phase) + 1;
  boss.openingsThisPhase = 2;
  boss.state = 'stagger';
  boss.stagger = 10;
  const stepSim = sim.step.bind(sim);
  const attack = vi.spyOn(sim, 'step');
  attack.mockImplementationOnce((dt, input) => stepSim(dt, { ...input, attackPressed: true }));
  step(30);
  expect(boss.phase).toBe(2);
  expect(save.load()).toBe(true);
  expect(state.state.systems.combat?.groups[group]?.bossPhase).toBe(2);
  title.mockClear();
  step();
  expect(sim.live().find((e) => e.group === group)).toMatchObject({ phase: 2, hp: Math.round(boss.maxHp * phase) });
  combatSystem.frame(1 / 60);
  expect(title).not.toHaveBeenCalled();
  expect(bossBar).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 2, sub: expect.stringMatching(/^Phase 2 von /) }));
});

it('saves the opening lesson before a phase change so Continue does not replay Laub or the reveal', () => {
  const state = new GameStateStore(createInitialState());
  state.mutable.era = '1793-07';
  state.mutable.flags['story.laub'] = true;
  const events = new EventBus();
  const say = vi.fn();
  events.on('dialogue:say', say);
  const save = new SaveManager(state, new MemoryStorage(), events);
  const { combat, sim, step, ctx } = startCombat(state, events, save, new Vector3(), '1793-07');
  const group = combat.spawn('strohmann', { x: 0, z: -4 });
  step();
  const doGlancingHits = () => {
    const boss = sim.live().find((e) => e.group === group)!;
    boss.heading = Math.PI;
    boss.state = 'stagger';
    boss.stagger = 10;
    const stepSim = sim.step.bind(sim);
    const attack = vi.spyOn(sim, 'step');
    for (let i = 0; i < 2; i++) {
      attack.mockImplementationOnce((dt, input) => stepSim(dt, { ...input, attackPressed: true }));
      step(30);
    }
    attack.mockRestore();
    expect(boss.phase).toBe(1);
  };
  doGlancingHits();
  expect(say).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ speaker: 'laub', text: expect.stringContaining('Raute') }));
  // Laub's line is shown whole (the story card presents it, then clears)
  events.emit('dialogue:active', { speaker: 'laub' });
  (ctx.loop as { time: number }).time += 4.5;
  events.emit('dialogue:active', { speaker: null });
  expect(save.load()).toBe(true);
  expect(state.state.flags[`combat.bossOpeningLesson.${group}`]).toBe(true);
  title.mockClear();
  step();
  doGlancingHits();
  expect(say).toHaveBeenCalledTimes(1);
  expect(title).not.toHaveBeenCalled();
});

it('never cuts into a line Laub is speaking: the opening lesson waits for the next opening', () => {
  // Round-eleven retest F-Z2: the lesson interrupted „Da. Hundert Wagen Stroh …“, which then
  // played again from the start.
  const state = new GameStateStore(createInitialState());
  state.mutable.era = '1793-07';
  state.mutable.flags['story.laub'] = true;
  const events = new EventBus();
  const say = vi.fn();
  events.on('dialogue:say', say);
  const save = new SaveManager(state, new MemoryStorage(), events);
  const { combat, sim, step } = startCombat(state, events, save, new Vector3(), '1793-07');
  const group = combat.spawn('strohmann', { x: 0, z: -4 });
  step();
  events.emit('dialogue:active', { speaker: 'laub' });
  const boss = sim.live().find((e) => e.group === group)!;
  const expose = (sim as unknown as { exposeBoss(e: typeof boss): void }).exposeBoss.bind(sim);
  expose(boss);
  step();
  // not given, so not marked as taught (a wipe or Continue from this checkpoint still teaches it)
  expect(state.state.flags[`combat.bossOpeningLesson.${group}`]).toBeUndefined();
  expect(state.state.flags['combat.bossOpeningTaught']).toBeUndefined();
  expect(say).not.toHaveBeenCalled();
  expose(boss); // the next opening, still talking
  step();
  expect(say).not.toHaveBeenCalled();
  events.emit('dialogue:active', { speaker: null });
  expose(boss);
  step();
  expect(say).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ speaker: 'laub', text: expect.stringContaining('Raute'), priority: 'now' }));
  expect(say.mock.calls[0]![0]).not.toHaveProperty('interrupt');
  expect(say.mock.calls[0]![0].text).not.toMatch(/Bullet-Time/);
  expose(boss);
  step();
  expect(say).toHaveBeenCalledTimes(1);
});

it('marks the opening lesson taught only once Laub has said it whole (save and load mid-line)', () => {
  const state = new GameStateStore(createInitialState());
  state.mutable.era = '1793-07';
  state.mutable.flags['story.laub'] = true;
  const events = new EventBus();
  const say = vi.fn();
  events.on('dialogue:say', say);
  const save = new SaveManager(state, new MemoryStorage(), events);
  const { combat, sim, step, ctx } = startCombat(state, events, save, new Vector3(), '1793-07');
  const time = ctx.loop as { time: number };
  const group = combat.spawn('strohmann', { x: 0, z: -4 });
  step();
  const expose = (sim as unknown as { exposeBoss(e: ReturnType<typeof sim.live>[number]): void }).exposeBoss.bind(sim);
  expose(sim.live().find((e) => e.group === group)!);
  step();
  expect(say).toHaveBeenCalledTimes(1);
  // Laub starts the line: not taught yet, in the state or in the checkpoint
  events.emit('dialogue:active', { speaker: 'laub' });
  expect(state.state.flags['combat.bossOpeningTaught']).toBeUndefined();
  save.autosave('test-mid-line', true);
  // the next opening while she speaks does not start it again
  expose(sim.live().find((e) => e.group === group)!);
  step();
  expect(say).toHaveBeenCalledTimes(1);
  // the game is saved and loaded in the middle of the line: the lesson comes again
  expect(save.load()).toBe(true);
  expect(state.state.flags['combat.bossOpeningTaught']).toBeUndefined();
  events.emit('dialogue:active', { speaker: null });
  step();
  expose(sim.live().find((e) => e.group === group)!);
  step();
  expect(say).toHaveBeenCalledTimes(2);
  // cut off after a second (a knockout, another speaker): not taught, the next opening gives it again
  events.emit('dialogue:active', { speaker: 'laub' });
  time.time += 1;
  events.emit('dialogue:active', { speaker: null });
  expect(state.state.flags['combat.bossOpeningTaught']).toBeUndefined();
  step();
  expose(sim.live().find((e) => e.group === group)!);
  step();
  expect(say).toHaveBeenCalledTimes(3);
  // this time it is shown whole: taught, checkpointed, never again after Continue
  events.emit('dialogue:active', { speaker: 'laub' });
  time.time += 4.5;
  events.emit('dialogue:active', { speaker: null });
  expect(state.state.flags['combat.bossOpeningTaught']).toBe(true);
  expect(state.state.flags[`combat.bossOpeningLesson.${group}`]).toBe(true);
  expect(save.load()).toBe(true);
  expect(state.state.flags['combat.bossOpeningTaught']).toBe(true);
  step();
  expose(sim.live().find((e) => e.group === group)!);
  step();
  expect(say).toHaveBeenCalledTimes(3);
});


it('still gives a deferred opening lesson after Continue from the lesson checkpoint', () => {
  const state = new GameStateStore(createInitialState());
  state.mutable.era = '1793-07';
  state.mutable.flags['story.laub'] = true;
  const events = new EventBus();
  const say = vi.fn();
  events.on('dialogue:say', say);
  const save = new SaveManager(state, new MemoryStorage(), events);
  const { combat, sim, step } = startCombat(state, events, save, new Vector3(), '1793-07');
  const group = combat.spawn('strohmann', { x: 0, z: -4 });
  step();
  events.emit('dialogue:active', { speaker: 'laub' });
  const expose = (sim as unknown as { exposeBoss(e: ReturnType<typeof sim.live>[number]): void }).exposeBoss.bind(sim);
  expose(sim.live().find((e) => e.group === group)!);
  step();
  expect(say).not.toHaveBeenCalled();
  // the player wipes before the next opening and continues from the checkpoint saved at the lesson
  expect(save.load()).toBe(true);
  expect(state.state.flags['combat.bossOpeningTaught']).toBeUndefined();
  events.emit('dialogue:active', { speaker: null });
  step();
  expose(sim.live().find((e) => e.group === group)!);
  step();
  expect(say).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ speaker: 'laub', text: expect.stringContaining('Raute') }));
});

it('keeps the live character in place and Continues from outside a campaign boss arena', () => {
  const state = new GameStateStore(createInitialState());
  state.mutable.era = '1793-07';
  const events = new EventBus();
  const save = new SaveManager(state, new MemoryStorage(), events);
  const position = new Vector3(1214, 0, -1110);
  const { ctx, sim, step } = startCombat(state, events, save, position, '1793-07');
  save.capturePlayer = (pose) => {
    Object.assign(pose, position);
    ctx.combatSavePose?.(pose);
  };
  const group = 'q.k3.strohmann.strohmann';
  const home = { x: 1222, z: -1114 };
  events.emit('enemy:spawn', { ...home, group, kind: 'strohmann', era: '1793-07', count: 1, boss: true });
  step();
  expect(sim.bossFightActive()).toBe(true);
  state.mutable.systems.combat!.groups[group]!.bossPhase = 2;
  expect(save.flushAutosave('pagehide')).toBe(true);
  const checkpoint = save.peek()!;
  expect(Math.hypot(checkpoint.player.x - home.x, checkpoint.player.z - home.z)).toBeCloseTo(29);
  expect(checkpoint.systems.combat?.groups[group]?.bossPhase).toBe(2);
  expect(checkpoint.era).toBe('1793-07');
  expect(position.toArray()).toEqual([1214, 0, -1110]);
  expect(save.load()).toBe(true);
  position.set(checkpoint.player.x, checkpoint.player.y, checkpoint.player.z);
  step();
  expect(sim.bossFightActive()).toBe(false);
  expect(sim.live().find((e) => e.group === group)?.phase).toBe(2);
});

it('fades the boss title on game time, so the supply notice also shows under ?manual stepping', () => {
  // Round-ten playtest F-X1: the title counted rendered frames, which ?manual stepping does not
  // advance; the supply notice waits for the title and never came.
  const state = new GameStateStore(createInitialState());
  state.mutable.era = '1796';
  const events = new EventBus();
  const save = new SaveManager(state, new MemoryStorage(), events);
  const { sim, step } = startCombat(state, events, save, new Vector3(), '1796');
  events.emit('enemy:spawn', { group: 'q.k4.steinplatz.brecher', kind: 'steinbrecher', era: '1796', x: 0, z: -6, count: 1, boss: true });
  step();
  expect(sim.live()[0]?.state).toBe('intro');
  expect(title).toHaveBeenCalledTimes(1);
  hideTitle.mockClear();
  step(60 * 8); // updates only, no frame()
  expect(hideTitle).toHaveBeenCalled();
});

it.each([
  ['q.k1.lohn.buch', 'schuldbuch', '1789', 0, 4],
  ['k2.pikeur', 'pikeur', '1793-02', 1, 3],
  ['q.k3.strohmann.strohmann', 'strohmann', '1793-07', 0, 2],
  ['q.k4.steinplatz.brecher', 'steinbrecher', '1796', 1, 4],
] as const)('supplies %s once before attacks and preserves the receipt on Continue', (group, kind, era, before, minimum) => {
  const state = new GameStateStore(createInitialState());
  state.mutable.era = era;
  const events = new EventBus();
  const save = new SaveManager(state, new MemoryStorage(), events);
  const inventory = () => state.slice('progression', createProgressionSlice).inventory;
  const balm = 'item.balsam';
  inventory()[balm] = before;
  const receipt = `combat.bossSupply.${group}`;
  const grant = vi.fn(({ item, count, reason }) => {
    if (reason !== 'combat:boss-supply') return;
    inventory()[item] = (inventory()[item] ?? 0) + count;
    expect(state.state.flags[receipt]).toBe(true);
    save.save('supply');
  });
  events.on('item:grant', grant);
  const { sim, step, actionAward } = startCombat(state, events, save, new Vector3(), era);
  events.emit('enemy:spawn', { group, kind, era, x: 0, z: -6, count: 1, boss: true });
  expect(inventory()[balm]).toBe(before);
  step();
  expect(sim.live().find((e) => e.group === group)?.state).toBe('intro');
  expect(inventory()[balm]).toBe(minimum);
  expect(grant).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ item: balm, count: minimum - before }));
  expect(actionAward).toHaveBeenCalledExactlyOnceWith(`Wegvorrat eingepackt (+${minimum - before} Kräuterbalsam).`, 4200);

  expect(save.load('supply')).toBe(true);
  inventory()[balm] = 0; // Re-approaching cannot restock supplies.
  step(2);
  expect(sim.live().find((e) => e.group === group)).toMatchObject({ phase: 1, state: 'notice' });
  expect(inventory()[balm]).toBe(0);
  expect(grant).toHaveBeenCalledTimes(1);
  expect(actionAward).toHaveBeenCalledTimes(1);
});

it.each([
  ['schuldbuch', '1789'],
  ['pikeur', '1793-02'],
  ['strohmann', '1793-07'],
  ['steinbrecher', '1796'],
] as const)('rebuilds %s at each reached phase and keeps it defeated after a fresh load', (kind, era) => {
  const storage = new MemoryStorage();
  const launch = () => {
    const state = new GameStateStore(createInitialState());
    state.mutable.era = era;
    const events = new EventBus();
    const save = new SaveManager(state, storage, events);
    save.load();
    return { save, ...startCombat(state, events, save, new Vector3(), era) };
  };
  let g = launch();
  const group = g.combat.spawn(kind, { x: 0, z: -2.5 });
  g.step();
  expect(g.save.peek()?.systems.combat?.groups[group]).toMatchObject({ killed: 0 });
  for (let phase = 1; phase <= 3; phase++) {
    combatSystem.dispose();
    title.mockClear();
    g = launch();
    const boss = g.sim.live().find((e) => e.group === group)!;
    expect(boss.phase).toBe(phase);
    expect(title).not.toHaveBeenCalled();
    if (phase >= 3) break;
    boss.hp = Math.floor(boss.maxHp * boss.def.phases![phase - 1]!) + 1;
    boss.state = 'stagger';
    boss.stagger = 10;
    boss.sealOpen = 10;
    boss.openingsThisPhase = 2;
    const step = g.sim.step.bind(g.sim);
    const swing = vi.spyOn(g.sim, 'step').mockImplementationOnce((dt, input) => step(dt, { ...input, attackPressed: true }));
    g.step(30);
    swing.mockRestore();
    expect(boss.phase).toBe(phase + 1);
    expect(g.save.peek()?.systems.combat?.groups[group]?.bossPhase).toBe(phase + 1);
  }
  expect(g.combat.kill(group)).toBe(1);
  g.step();
  if (kind === 'pikeur') {
    // Close while the horse is still riding off. Continue settles the kill once, without a horn.
    expect(g.save.peek()?.flags[`combat.pikeurLeaving.${group}`]).toBe(true);
  }
  expect(g.save.flushAutosave('pagehide')).toBe(true);
  combatSystem.dispose();
  g = launch();
  expect(g.sim.live().some((e) => e.group === group)).toBe(false);
  expect(g.sim.groups[group]?.killed).toBe(1);
  if (kind === 'pikeur') {
    expect(g.save.peek()?.systems.combat?.groups[group]?.killed).toBe(1);
    expect(g.save.peek()?.flags[`combat.pikeurLeaving.${group}`]).toBeUndefined();
  }
});

it('keeps the boss from starting an attack and holds pinned captions while an award needs the band (F-A2)', () => {
  const state = new GameStateStore(createInitialState());
  state.mutable.era = '1793-07';
  const events = new EventBus();
  const save = new SaveManager(state, new MemoryStorage(), events);
  const { sim, step, ctx, actionAward } = startCombat(state, events, save, new Vector3(), '1793-07');
  const notices = { awardPending: true };
  Object.assign(ctx.ui, { actionNotices: notices });
  const group = 'q.k3.strohmann.strohmann';
  events.emit('enemy:spawn', { group, kind: 'strohmann', era: '1793-07', x: 0, z: -4, count: 1, boss: true });
  const boss = () => sim.live().find((e) => e.group === group)!;
  const states = new Set<string>();
  // within the hold's bound (the supply award is due: no balms in the bag)
  for (let i = 0; i < 60 * (AWARD_HOLD_MAX - 1.5); i++) {
    step();
    states.add(boss().state);
  }
  expect(boss().aggro).toBe(true);
  expect(actionAward).toHaveBeenCalledTimes(1);
  expect(states.has('windup')).toBe(false);
  caption.mockClear();
  events.emit('photo:combat-blocked', { text: 'Erst den Kampf beenden.' });
  step();
  expect(caption).not.toHaveBeenCalled();

  notices.awardPending = false;
  step();
  // the held lesson follows with its full time, pinned
  expect(caption).toHaveBeenCalledWith('Erst den Kampf beenden.', 'info', 2200, true);
  let wound = false;
  for (let i = 0; i < 60 * 8 && !wound; i++) {
    step();
    wound = boss().state === 'windup';
  }
  expect(wound).toBe(true);
});

it('bounds the award hold: a band that never comes free stops neither the boss nor its captions', () => {
  const state = new GameStateStore(createInitialState());
  state.mutable.era = '1793-07';
  const events = new EventBus();
  const save = new SaveManager(state, new MemoryStorage(), events);
  const { sim, step, ctx, actionAward } = startCombat(state, events, save, new Vector3(), '1793-07');
  // the award never gets the band (a card or caption stays up)
  Object.assign(ctx.ui, { actionNotices: { awardPending: true } });
  const group = 'q.k3.strohmann.strohmann';
  events.emit('enemy:spawn', { group, kind: 'strohmann', era: '1793-07', x: 0, z: -4, count: 1, boss: true });
  const boss = () => sim.live().find((e) => e.group === group)!;
  step();
  expect(actionAward).toHaveBeenCalledTimes(1);
  let woundAt = -1;
  for (let i = 0; i < 60 * 20 && woundAt < 0; i++) {
    step();
    if (boss().state === 'windup') woundAt = i / 60;
  }
  expect(woundAt).toBeGreaterThan(AWARD_HOLD_MAX - 1.5);
  expect(woundAt).toBeLessThan(AWARD_HOLD_MAX + 8);
  caption.mockClear();
  events.emit('photo:combat-blocked', { text: 'Erst den Kampf beenden.' });
  expect(caption).toHaveBeenCalledWith('Erst den Kampf beenden.', 'info', 2200, true);
});

it('holds no boss without its own supply award, even while another award waits', () => {
  const state = new GameStateStore(createInitialState());
  state.mutable.era = '1793-07';
  const events = new EventBus();
  const save = new SaveManager(state, new MemoryStorage(), events);
  const { sim, step, ctx, actionAward } = startCombat(state, events, save, new Vector3(), '1793-07');
  Object.assign(ctx.ui, { actionNotices: { awardPending: true } });
  events.emit('enemy:spawn', { group: 'award-boss', kind: 'strohmann', era: '1793-07', x: 0, z: -4, count: 1, boss: true });
  const boss = () => sim.live().find((e) => e.group === 'award-boss')!;
  expect(actionAward).not.toHaveBeenCalled();
  let wound = false;
  for (let i = 0; i < 60 * 8 && !wound; i++) {
    step();
    wound = boss().state === 'windup';
  }
  expect(wound).toBe(true);
});

it.each([
  { era: '1789', kind: 'streuner', attack: 'sprung', touch: false, text: /duckt sich.*V – zur Seite/ },
  { era: '1796', kind: 'steinfresser', attack: 'stampfen', touch: true, text: /Kreis.*Ausweichen/ },
  { era: '1789', kind: 'irrlicht', attack: 'funke', touch: false, text: /Geschoss.*V – zur Seite/ },
  { era: '1789', kind: 'mahnbrief', attack: 'schnitt', touch: false, text: null },
] as const)('teaches the actual $kind $attack telegraph (touch $touch)', ({ era, kind, attack, touch, text }) => {
  const state = new GameStateStore(createInitialState());
  state.mutable.era = era;
  state.mutable.flags['story.laub'] = true;
  const events = new EventBus();
  const save = new SaveManager(state, new MemoryStorage(), events);
  const { ctx, sim, combat, step } = startCombat(state, events, save, new Vector3(), era);
  Object.assign(ctx.input, { touchMode: touch, bindings: { ...DEFAULT_BINDINGS, dodge: ['KeyV'] } });
  const spoken = vi.fn();
  events.on('dialogue:say', spoken);
  const group = combat.spawn(kind, { x: 0, z: -2 });
  const e = sim.live().find((enemy) => enemy.group === group)!;
  const move = e.def.attacks.find((a) => a.id === attack)!;
  vi.spyOn(sim, 'step').mockReturnValueOnce([{ type: 'telegraph', e, attack: move, dur: move.telegraph }]);
  step();
  if (text) expect(spoken).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'laub.tut.dodge', text: expect.stringMatching(text) }));
  else {
    expect(spoken).not.toHaveBeenCalled();
    expect(state.state.flags['tut.dodge']).toBeUndefined();
  }
});

it('uses the lesson and true wind-up captions for the real Küchenhof wave', () => {
  const { enc } = contentEncounters().find(({ id }) => id === 'q.k1.registratur.briefe')!;
  const field = enc.field!;
  const state = new GameStateStore(createInitialState());
  state.mutable.era = '1789';
  state.mutable.flags['story.laub'] = true;
  const events = new EventBus();
  const save = new SaveManager(state, new MemoryStorage(), events);
  const position = new Vector3(field.x, 0, field.z + 5);
  const { sim, step } = startCombat(state, events, save, position);
  const spoken = vi.fn();
  events.on('dialogue:say', spoken);
  events.emit('enemy:spawn', { ...enc.extra, group: enc.group!, kind: enc.kind, count: enc.count,
    era: '1789', x: field.x, z: field.z, tier: enc.tier });
  step();
  for (const enemy of sim.live()) sim.killNow(enemy.id);
  const telegraphs = new Set<string>();
  const realStep = sim.step.bind(sim);
  vi.spyOn(sim, 'step').mockImplementation((dt, input) => {
    const out = realStep(dt, input);
    for (const ev of out) if (ev.type === 'telegraph') telegraphs.add(`${ev.e.kind}.${ev.attack.id}`);
    return out;
  });
  for (let frame = 0; frame < 60 * 15; frame++) {
    // Stay in casting reach of the actual elite, then allow the book to close in.
    const elite = sim.live().find((enemy) => enemy.kind === 'mahnbrief' && enemy.elite);
    if (elite && !telegraphs.has('mahnbrief.siegelwurf')) position.set(elite.x, 0, elite.z + 8);
    else {
      const foliant = sim.live().find((enemy) => enemy.kind === 'foliant');
      if (foliant) position.set(foliant.x, 0, foliant.z + 4);
    }
    step();
  }
  expect(telegraphs).toContain('mahnbrief.siegelwurf');
  expect(telegraphs).toContain('foliant.rammen');
  expect(caption).toHaveBeenCalledWith(expect.stringContaining('er rammt'), '', expect.any(Number));
  expect(spoken.mock.calls.map(([line]) => line.id)).toEqual(['laub.tut.foliant', 'laub.tut.dodge']);
  expect(spoken).toHaveBeenLastCalledWith(expect.objectContaining({ windup: true, interrupt: true }));
});

describe('a fight that opens during a story line (round 14, R14-5)', () => {
  const arrive = () => {
    const state = new GameStateStore(createInitialState());
    state.mutable.era = '1793-02';
    const events = new EventBus();
    const save = new SaveManager(state, new MemoryStorage(), events);
    const g = startCombat(state, events, save, new Vector3(), '1793-02');
    const speech = { active: true, reading: true, holdsBarks: true };
    Object.assign(g.ctx, { storySpeech: speech });
    const hits: number[] = [];
    const tells: number[] = [];
    const evs = g.sim.step.bind(g.sim);
    let t = 0;
    const input = { attack: false };
    vi.spyOn(g.sim, 'step').mockImplementation((dt, inp) => {
      t += dt;
      const out = evs(dt, input.attack ? { ...inp, attackPressed: true } : inp);
      for (const e of out) {
        if (e.type === 'playerHit') hits.push(t);
        if (e.type === 'telegraph') tells.push(t);
      }
      return out;
    });
    events.emit('enemy:spawn', { group: 'q.k2.wachbuch.k2.wache', kind: 'irrlicht', era: '1793-02', x: 0, z: -5, count: 4 });
    return { ...g, speech, hits, tells, input, now: () => t };
  };

  it('holds the sparks while Laub speaks and for three seconds after, then the fight goes on', () => {
    const g = arrive();
    g.step(60 * 6);
    expect(g.sim.live().some((e) => e.aggro)).toBe(true);
    expect(g.hits).toEqual([]);
    g.speech.active = false;
    g.speech.reading = false;
    const ended = g.now();
    g.step(60 * 12);
    expect(g.hits.length).toBeGreaterThan(0);
    expect(g.hits[0]!).toBeGreaterThanOrEqual(ended + BRIEFING_AFTER);
  });

  it('lets the sparks attack three seconds after reading even when Laub’s card stays visible', () => {
    const g = arrive();
    g.step(60 * 6);
    g.speech.reading = false;
    const readAt = g.now();
    g.step(60 * BRIEFING_AFTER - 1);
    expect(g.hits).toEqual([]);
    g.step(60 * 8);
    expect(g.speech.active).toBe(true);
    expect(g.hits[0]).toBeGreaterThanOrEqual(readAt + BRIEFING_AFTER);
    expect(g.hits[0]).toBeLessThan(BRIEFING_MAX);
  });

  it('keeps the first attack ready to wind up as soon as the briefing grace expires', () => {
    const g = arrive();
    g.step(60 * 6);
    g.speech.reading = false;
    const readAt = g.now();
    g.step(60 * BRIEFING_AFTER - 1);
    expect(g.tells).toEqual([]);
    g.step(60);
    expect(g.tells[0]).toBeGreaterThanOrEqual(readAt + BRIEFING_AFTER - 1 / 60);
    expect(g.tells[0]).toBeLessThan(readAt + BRIEFING_AFTER + 0.25);
  });

  it('a swing ends the hold, and an endless line cannot hold the fight past its bound', () => {
    const g = arrive();
    g.step(60 * (BRIEFING_MAX + 12));
    expect(g.hits.length).toBeGreaterThan(0);
    expect(g.hits[0]!).toBeGreaterThanOrEqual(BRIEFING_MAX);
    const h = arrive();
    h.step(60);
    h.input.attack = true;
    h.step(2);
    h.input.attack = false;
    h.step(60 * 10);
    expect(h.hits.length).toBeGreaterThan(0);
    expect(h.hits[0]!).toBeLessThan(BRIEFING_MAX);
  });

  it('an ability ends the hold like a swing: no free kills with Ausfall', () => {
    const g = arrive();
    g.step(60);
    g.sim.opt.skills = ['ausfall'];
    const pressed = vi.spyOn(g.ctx.input, 'wasPressed').mockImplementation((action) => action === 'skill1');
    g.step(1);
    pressed.mockRestore();
    g.step(60 * 10);
    expect(g.hits.length).toBeGreaterThan(0);
    expect(g.hits[0]!).toBeLessThan(BRIEFING_MAX);
  });

  it('a chestnut that strikes an enemy ends the hold', () => {
    const state = new GameStateStore(createInitialState());
    state.mutable.era = '1789';
    const events = new EventBus();
    const save = new SaveManager(state, new MemoryStorage(), events);
    const g = startCombat(state, events, save, new Vector3(), '1789');
    Object.assign(g.ctx, { storySpeech: { active: true, holdsBarks: true } });
    let t = 0;
    const hits: number[] = [];
    const evs = g.sim.step.bind(g.sim);
    vi.spyOn(g.sim, 'step').mockImplementation((dt, inp) => {
      t += dt;
      const out = evs(dt, inp);
      for (const e of out) if (e.type === 'playerHit') hits.push(t);
      return out;
    });
    g.combat.spawn('streuner', { x: 0, z: -3 });
    g.step(60 * 2);
    const e = g.sim.live()[0]!;
    const receipt = { hit: false } as { hit: boolean; result?: 'hit' | 'glance' };
    events.emit('combat:pelt', { ax: 0, ay: 1.2, az: 0, bx: e.x, by: 1.0, bz: e.z, receipt });
    expect(receipt.hit).toBe(true);
    g.step(60 * 10);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]!).toBeLessThan(BRIEFING_MAX);
  });
});

it('suspends the real Lichter im Wald group and escort during the parforce, then restores survivors', () => {
  const state = new GameStateStore(createInitialState());
  const events = new EventBus();
  const save = new SaveManager(state, new MemoryStorage(), events);
  const quests = questsInPlay(loadBundledQuests(), false).quests;
  const quest = quests.get('q.k2.lichter')!;
  const spawn = quest.objectives.flatMap((objective) => objective.spawn ?? []).find((spec) => spec.group === 'k2.lichter.2')!;
  const threat = (february as StoryFile).beats.find((beat) => beat.id === 'k2_10')!.on!
    .flatMap((reaction) => reaction.do).find((action) => action.do === 'threat' && action.mode === 'parforce')!;
  const { sim, step } = startCombat(state, events, save, new Vector3(spawn.x, 0, spawn.z), '1793-02');
  events.emit('enemy:spawn', { ...spawn, group: spawn.group!, quest: quest.id });
  step();
  expect(sim.live().map((enemy) => enemy.kind)).toEqual(['irrlicht', 'irrlicht', 'nebelling']);
  expect(sim.killNow(sim.live()[0]!.id)).toBe(1);
  step();
  Object.assign(state.mutable.systems, {
    hunt: { pack: { era: '1793-02', opts: threat }, alert: 0 },
  });
  step();
  expect(sim.live()).toEqual([]);
  expect(sim.groups[spawn.group!]?.killed).toBe(1);

  state.mutable.systems.hunt!.pack = null;
  step();
  expect(sim.live().map((enemy) => enemy.kind)).toEqual(['irrlicht', 'nebelling']);
});
