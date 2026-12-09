import { PerspectiveCamera, Scene } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import type { GameContext } from '../src/core/context';
import type { Era } from '../src/core/era';
import { EventBus } from '../src/core/events';
import { MemoryStorage, SaveManager, defaultSettings } from '../src/core/save';
import { GameStateStore, createInitialState } from '../src/core/state';
import type { KqHooks } from '../src/debug/hooks';
import combatSystem from '../src/systems/combat';
import { Player } from '../src/player/player';
import { contentEncounters } from './combat-encounters';

const { caption } = vi.hoisted(() => ({ caption: vi.fn() }));
vi.mock('../src/systems/combat/hud', () => ({ CombatHud: class {
  caption = caption;
  title() {}
  setBoss() {}
  clearWorld() {}
  clearBossTell() {}
  hideTitle() {}
  hurt() {}
  setVitals() {}
  setSkills() {}
  frame() {}
  number() {}
} }));
vi.mock('../src/systems/combat/targeting', () => ({ Targeting: class {
  update() {}
  frame() {}
  aimYaw() { return null; }
  press() {}
  dispose() {}
} }));

afterEach(() => {
  combatSystem.dispose();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function fight(touchMode: boolean, subtitles: boolean, enemy: string, reveal = true, awardPending = false, storySpeech?: GameContext['storySpeech']) {
  const state = new GameStateStore(createInitialState());
  if (storySpeech) state.mutable.flags['story.laub'] = true;
  const events = new EventBus();
  const save = new SaveManager(state, new MemoryStorage(), events, () => 0, () => 0);
  const debug: Pick<KqHooks, 'combat'> = {};
  vi.stubGlobal('window', { kq: debug });
  let attack = false;
  const { enc } = contentEncounters().find(({ id }) => id === (enemy === 'schuldbuch'
    ? 'q.k1.lohn.buch' : enemy === 'mahnbrief' ? 'q.k1.registratur.briefe' : enemy === 'steinbrecher' ? 'q.k4.steinplatz.brecher' : 'q.k1.karlslust.lichter'))!;
  const field = enc.field!;
  const input = {
    enabled: true, touchMode, isDown: () => false, wasPressed: (a: string) => a === 'attack' && attack,
    wasCancelled: () => false, binding: () => 'KeyJ', bindings: { bannlicht: ['Mouse2', 'KeyJ'] },
  };
  const bounds = () => ({ x0: -2000, x1: 2000, z0: -2000, z1: 2000 });
  const player = new Player({
    heightAt: () => 0, collide: (x, z) => ({ x, z, hit: false }), waterDepth: () => -Infinity,
    bounds, coverAt: () => 0, surfaceAt: () => 'meadow', canFly: () => false,
  }, input as unknown as GameContext['input'], events);
  player.teleport(field.x, field.z + (enemy === 'steinbrecher' ? 13 : 2.4));
  const loop = { tick: 0, time: 0 };
  const notices = { awardPending };
  const ctx = {
    state, events, save, scene: new Scene(), camera: new PerspectiveCamera(), audio: { unlocked: false, noise: () => null },
    settings: { state: { ...defaultSettings(), damageNumbers: false, soundIndicators: false, reducedMotion: true, subtitles } }, quality: { level: 'low', listeners: [] },
    player, input,
    era: { current: enc.era, info: { night: true } }, loop,
    pause: { reasons: new Set() },
    world: {
      heightAt: () => 0, surfaceAt: () => 'grass',
      bounds,
      collider: { enabled: false, footprintAt: () => -1, hits: () => false },
      heightfield: { slopeDeg: () => 0 }, look: { sky: { stars: 0 }, sun: { elevation: 30 } },
    },
    ui: { actionNotices: notices, actionAward: vi.fn(), layer: () => null, hud: { busy() {} }, modals: { count: 0 }, cards: { source() {} } },
    renderer: { domElement: { addEventListener() {} } },
    storySpeech,
  } as unknown as GameContext;
  combatSystem.init(ctx);
  const step = (frames = 1) => { for (let i = 0; i < frames; i++) { loop.tick++; loop.time += 1 / 60; player.update(1 / 60); combatSystem.update(1 / 60); } };
  step();
  const combat = debug.combat!;
  events.emit('enemy:spawn', {
    group: enc.group!, kind: enemy, era: enc.era as Era, count: enc.count, tier: enc.tier,
    x: field.x, z: field.z, ...enc.extra,
  });
  // Make contact while the real encounter starts, and let the Schuldbuch finish its reveal.
  step();
  if (enemy === 'schuldbuch' && reveal) {
    const boss = combat.sim()!.live().find((e) => e.kind === enemy)!;
    for (let frame = 0; frame < 720 && boss.state === 'intro'; frame++) step();
    expect(boss.state).not.toBe('intro');
    expect(boss.exposed).toBe(0);
  }
  const cues: string[] = [];
  events.on('touch:cue', ({ button }) => cues.push(button));
  const swing = () => {
    const e = combat.sim()!.live().find((e) => e.kind === enemy)!;
    player.teleport(e.x, e.z + (enemy === 'schuldbuch' ? 2.4 : 1.6));
    attack = true;
    step();
    attack = false;
    step(30);
  };
  const pelt = () => {
    const e = combat.sim()!.live().find((e) => e.kind === enemy)!;
    const receipt: { hit: boolean } = { hit: false };
    events.emit('combat:pelt', { ax: e.x, ay: 1, az: e.z + 4, bx: e.x, by: 1, bz: e.z - 4, receipt } as never);
    step(30);
    return receipt;
  };
  return { swing, pelt, cues, step, events, combat, notices, state, hints: () => caption.mock.calls.filter((c) => /Bannlicht.*zuschlagen/.test(String(c[0]))) };
}

it('explains both openings of the real Schuldbuch before a chestnut can damage it', () => {
  const { combat, events, step } = fight(false, true, 'schuldbuch', false);
  const boss = combat.sim()!.live().find((enemy) => enemy.kind === 'schuldbuch')!;
  const throwAtBook = () => {
    events.emit('combat:pelt', { ax: boss.x, ay: 1, az: boss.z + 4, bx: boss.x, by: 1, bz: boss.z - 4,
      receipt: { hit: false } } as never);
  };
  for (let frame = 0; frame < 60 * 4; frame++) {
    throwAtBook();
    step();
  }
  expect(boss.hp).toBe(boss.maxHp);
  expect(caption).toHaveBeenCalledWith(
    'Bannlicht öffnet das Siegel. Oder schlagen Sie nach seinem Hieb zu.', 'boss', expect.any(Number), true);
  expect(boss.state).toBe('intro');
  for (let frame = 0; frame < 360 && boss.state === 'intro'; frame++) step();
  expect(boss.state).not.toBe('intro');
  throwAtBook();
  step();
  expect(boss.hp).toBeLessThan(boss.maxHp);
});

it('counts the Schuldbuch radio briefing once when it outlasts the protected reveal', () => {
  let current: string | undefined;
  const speech = { active: false, holdsBarks: false, get currentId() { return current; } };
  const { combat, events, step, state } = fight(false, true, 'schuldbuch', false, false, speech);
  const boss = combat.sim()!.live().find((enemy) => enemy.kind === 'schuldbuch')!;
  const lessons: string[] = [];
  events.on('dialogue:say', ({ id }) => {
    if (!id?.startsWith('laub.combat.bossOpening.')) return;
    lessons.push(id);
    // A line ahead of it keeps the radio busy: the briefing starts late and is still up
    // when the protected reveal ends.
    if (lessons.length === 1) setTimeout(() => {}, 0);
  });
  for (let frame = 0; frame < 60 * 12 && !lessons.length; frame++) step();
  expect(lessons).toHaveLength(1);
  step(60 * 3);
  current = lessons[0];
  events.emit('dialogue:active', { speaker: 'laub' });
  for (let frame = 0; frame < 60 * 12 && boss.state === 'intro'; frame++) step();
  expect(boss.state).not.toBe('intro');
  expect(current).toBe(lessons[0]);
  step(60);
  current = undefined;
  events.emit('dialogue:active', { speaker: null });
  step();
  expect(state.state.flags[`combat.bossOpeningLesson.${boss.group}`]).toBe(true);
  expect(lessons).toHaveLength(1);
});

it('lets the Schuldbuch fallback briefing finish after the supply notice frees its slot', () => {
  const { combat, events, step, notices } = fight(false, true, 'schuldbuch', false, true);
  const boss = combat.sim()!.live().find((enemy) => enemy.kind === 'schuldbuch')!;
  step(420);
  expect(boss.state).toBe('intro');
  expect(caption).not.toHaveBeenCalled();
  notices.awardPending = false;
  step();
  expect(caption).toHaveBeenCalledWith(
    'Bannlicht öffnet das Siegel. Oder schlagen Sie nach seinem Hieb zu.', 'boss', 3500, true);
  events.emit('combat:pelt', { ax: boss.x, ay: 1, az: boss.z + 4, bx: boss.x, by: 1, bz: boss.z - 4,
    receipt: { hit: false } } as never);
  step();
  expect(boss.hp).toBe(boss.maxHp);
});

it.each(['irrlicht', 'schuldbuch'])('gives one short Bannlicht hint on attacking the shipped %s with subtitles off', (enemy) => {
  const { swing, hints } = fight(false, false, enemy);
  swing();
  expect(hints()).toHaveLength(1);
  expect(hints()[0]![0]).toMatch(/Bannlicht \(J\)/);
  expect(hints()[0]![2]).toBeLessThanOrEqual(2600);
  for (let i = 0; i < 4; i++) swing();
  expect(hints()).toHaveLength(1);
});

it.each(['irrlicht', 'schuldbuch'])('names the touch control and lights it up against %s', (enemy) => {
  const { swing, hints, cues } = fight(true, true, enemy);
  swing();
  expect(hints()[0]![0]).toMatch(/Bannlicht antippen/);
  expect(cues).toEqual(['bannlicht']);
});

it('reminds the player to dodge once, as the first Küchenhof attack is telegraphed', () => {
  const { step } = fight(false, false, 'mahnbrief');
  const reminders = () => caption.mock.calls.filter(([text]) => String(text).includes('Ausweichen'));
  expect(reminders()).toHaveLength(0);
  for (let frame = 0; frame < 600 && reminders().length === 0; frame++) step();
  expect(reminders()).toHaveLength(1);
  expect(reminders()[0]![0]).toMatch(/Mahnbrief duckt sich.*Schnitt.*Ausweichen/);
  expect(caption.mock.calls.filter(([text]) => String(text).includes('Schnitt!'))).toHaveLength(1);
  step(600);
  expect(reminders()).toHaveLength(1);
});

it.each(['irrlicht', 'schuldbuch'])('names the Bannlicht again on the retry after a knockout at the shipped %s', (enemy) => {
  const { swing, hints, events, step } = fight(false, false, enemy);
  swing();
  swing();
  expect(hints()).toHaveLength(1);
  // The combat knockout's curtain: the next attempt is a new encounter for a player who missed the hint.
  events.emit('player:caught', { by: 'combat' });
  step();
  swing();
  expect(hints()).toHaveLength(2);
});

it('keeps the Bannlicht hint for the sealed Schuldbuch when a chestnut glances off its open seal', () => {
  const { pelt, hints, combat, swing } = fight(false, false, 'schuldbuch');
  const boss = combat.sim()!.live().find((e) => e.kind === 'schuldbuch')!;
  boss.sealOpen = 5;
  expect(pelt().hit).toBe(true);
  expect(hints()).toHaveLength(0);
  boss.sealOpen = 0;
  boss.exposed = 0;
  swing();
  expect(hints()).toHaveLength(1);
});

it('names the touch dodge button once in the Küchenhof reminder and lights it up', () => {
  const { step, cues } = fight(true, true, 'mahnbrief');
  const reminders = () => caption.mock.calls.filter(([text]) => String(text).includes('Ausweichen antippen'));
  for (let frame = 0; frame < 600 && reminders().length === 0; frame++) step();
  expect(reminders()).toHaveLength(1);
  expect(String(reminders()[0]![0])).toBe('Mahnbrief duckt sich – Schnitt! Ausweichen antippen');
  expect(cues).toContain('dodge');
});

it.each([false, true])('teaches the Steinbrecher’s first throw once (touch: %s)', (touch) => {
  const { combat, step, cues } = fight(touch, false, 'steinbrecher');
  combat.god(true);
  for (let i = 0; i < 1200; i++) step();
  const dodge = caption.mock.calls.filter(([text]) => String(text).startsWith('Der Steinbrecher wirft!'));
  expect(dodge).toHaveLength(1);
  expect(dodge[0]![0]).toContain(touch ? 'Ausweichen antippen' : 'zur Seite ausweichen');
  expect(cues).toEqual(touch ? ['dodge'] : []);
});
