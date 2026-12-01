import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import type { GameContext } from '../src/core/context';
import { EventBus } from '../src/core/events';
import { MemoryStorage, SaveManager, defaultSettings } from '../src/core/save';
import { GameStateStore, createInitialState } from '../src/core/state';
import type { KqHooks } from '../src/debug/hooks';
import combatSystem from '../src/systems/combat';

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

function fight(touchMode: boolean, subtitles: boolean) {
  const state = new GameStateStore(createInitialState());
  const events = new EventBus();
  const save = new SaveManager(state, new MemoryStorage(), events, () => 0, () => 0);
  const debug: Pick<KqHooks, 'combat'> = {};
  vi.stubGlobal('window', { kq: debug });
  let attack = false;
  const position = new Vector3();
  const loop = { tick: 0, time: 0 };
  const ctx = {
    state, events, save, scene: new Scene(), camera: new PerspectiveCamera(), audio: { unlocked: false, noise: () => null },
    settings: { state: { ...defaultSettings(), damageNumbers: false, soundIndicators: false, subtitles } }, quality: { level: 'low', listeners: [] },
    player: { position, renderPos: position, yaw: 0, stats: { speed: 0 }, stance: 'stand', impulse() {} },
    input: { enabled: true, touchMode, isDown: () => false, wasPressed: (a: string) => a === 'attack' && attack, wasCancelled: () => false, binding: () => 'KeyG', bindings: {} },
    era: { current: '1793-02', info: { night: true } }, loop,
    pause: { reasons: new Set() },
    world: {
      heightAt: () => 0, surfaceAt: () => 'grass',
      bounds: () => ({ x0: -2000, x1: 2000, z0: -2000, z1: 2000 }),
      collider: { enabled: false, footprintAt: () => -1, hits: () => false },
      heightfield: { slopeDeg: () => 0 }, look: { sky: { stars: 0 }, sun: { elevation: 30 } },
    },
    ui: { actionAward: vi.fn(), layer: () => null, hud: { busy() {} }, modals: { count: 0 }, cards: { source() {} } },
    renderer: { domElement: { addEventListener() {} } },
  } as unknown as GameContext;
  combatSystem.init(ctx);
  const step = (frames = 1) => { for (let i = 0; i < frames; i++) { loop.tick++; loop.time += 1 / 60; combatSystem.update(1 / 60); } };
  step();
  const combat = debug.combat!;
  combat.spawn('irrlicht', { dist: 1.6 });
  const cues: string[] = [];
  events.on('touch:cue', ({ button }) => cues.push(button));
  const swing = () => {
    const e = combat.sim()!.live()[0]!;
    e.x = 0; e.z = -1.6; e.blinkT = 99;
    attack = true;
    step();
    attack = false;
    step(30);
  };
  return { swing, cues, hints: () => caption.mock.calls.filter((c) => /Ungreifbar/.test(String(c[0]))) };
}

it('shows the Bannlicht rule pinned at the first bounced hit, also with subtitles off (R13-10)', () => {
  const { swing, hints } = fight(false, false);
  swing();
  expect(hints().length).toBe(1);
  expect(hints()[0]![0]).toMatch(/Bannlicht \(RMB \/ /);
  expect(hints()[0]![3]).toBe(true);
  // and again while the player keeps hitting in vain
  for (let i = 0; i < 3; i++) swing();
  expect(hints().length).toBe(2);
});

it('on touch it names the button and lights it up', () => {
  const { swing, hints, cues } = fight(true, true);
  swing();
  expect(hints()[0]![0]).toMatch(/leuchtende Knopf/);
  expect(cues).toEqual(['bannlicht']);
});
