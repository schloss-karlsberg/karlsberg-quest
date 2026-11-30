import { Color, Scene } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameContext } from '../src/core/context';
import type { Era } from '../src/core/era';
import { EventBus, type EventName } from '../src/core/events';
import { MemoryStorage, SaveManager } from '../src/core/save';
import { createInitialState, GameStateStore } from '../src/core/state';
import type { Input } from '../src/player/input';
import { Player } from '../src/player/player';
import court from '../src/systems/court';
import { EJECT_FADE, yawGap } from '../src/systems/court/logic';
import { COURT_K1_DE } from '../src/systems/court-k1';
import { Quality } from '../src/systems/fx/quality';
import { ShiftEffect } from '../src/systems/fx/shift/shift';
import { SHIFT_DURATION_REDUCED, SHIFT_MID_REDUCED } from '../src/systems/fx/shift/timeline';
import type { FxUI } from '../src/systems/fx/ui';
import type { NpcSlice } from '../src/systems/npc';
import { createStorySlice } from '../src/systems/story/engine';
import { stubSetPieceDom } from './set-piece-dom';

const INSPECTOR = 'gardist-tor';
const IN_COURT = { x: 1212, z: -1116 };
const GATE = { x: 1194.6, z: -1114.6 };
const EXIT = { x: 1180, z: -1112 };

function setup() {
  const dom = stubSetPieceDom();
  const events = new EventBus();
  const log: [EventName, unknown][] = [];
  events.onAny((name, payload) => log.push([name, payload]));
  const initial = createInitialState();
  initial.era = '1789';
  initial.flags['disguise.coat'] = true;
  const state = new GameStateStore(initial);
  const save = new SaveManager(state, new MemoryStorage(), events, () => 100_000);
  const era = {
    current: '1789' as Era,
    set(to: Era) {
      const from = this.current;
      if (to === from) return;
      this.current = state.mutable.era = to;
      events.emit('era:change', { from, to });
    },
  };
  const keys = new Set<string>();
  const input = { isDown: (key: string) => keys.has(key), wasPressed: () => false };
  const world = {
    heightAt: () => 0, surfaceAt: () => 'meadow', coverAt: () => 0,
    collide: (x: number, z: number) => ({ x, z, hit: false }),
    bounds: () => ({ x0: 0, x1: 2000, z0: -2000, z1: 0 }),
    canFly: () => false,
    palace: { setMode: vi.fn() },
  };
  const player = new Player(world, input as unknown as Input, events);
  player.teleport(IN_COURT.x, IN_COURT.z);
  vi.spyOn(player, 'teleport');
  events.on('save:loaded', () => {
    const { x, z } = state.state.player;
    player.teleport(x, z);
  });
  const cards = { modal: vi.fn() };
  const hud = { el: dom.body, dock: vi.fn(), prompt: vi.fn(), subtitle: vi.fn() };
  const loop = { time: 0 };
  const pause = { paused: false };
  const cinematic = { cameraOwner: null as string | null };
  const ctx = {
    pause, cinematic, events, state, save, era, player, scene: new Scene(), loop, input, world, audio: {},
    data: { footprints: { buildings: [] } },
    post: { uniforms: { uShift: { value: 0 }, uFlash: { value: new Color() }, uDesaturate: { value: 0 } } },
    ui: { hud, cards, modals: { count: 0 }, toast: vi.fn(), layer: () => dom.body },
  } as unknown as GameContext;
  const step = (dt = 1 / 60) => {
    loop.time += dt;
    court.update(dt);
  };
  const setNpc = (id: string, x: number, z: number, inspector = false) => {
    const slice = state.slice('npc', () => ({ placed: {} }) as NpcSlice);
    slice.placed[id] = {
      npc: id, x, z, era: '1789', yaw: 270,
      watch: { fov: 70, range: 14, set: 'test', inspector },
    };
  };
  const activate = () => events.emit('story:cue', { id: 'court:on', data: { set: 'test' } });
  const startEjection = () => {
    setNpc('gardist', 1222, IN_COURT.z);
    activate();
    events.emit('court:take', {});
    step();
  };
  const named = (name: EventName) => log.filter(([n]) => n === name).map(([, payload]) => payload);
  court.init(ctx);
  step();
  return { ctx, state, save, era, events, player, pause, cinematic, dom, step, setNpc, activate, startEjection, keys, cards, hud, named, hooks: dom.window.kq.court! };
}

afterEach(() => {
  court.dispose();
  vi.unstubAllGlobals();
});

describe('court runtime', () => {
  it('hides sight fans as soon as the phone opens and keeps them hidden until the rig releases the lens', () => {
    const s = setup();
    s.setNpc('gardist', 1222, IN_COURT.z);
    s.activate();
    s.player.teleport(1100, IN_COURT.z);
    const fans = s.ctx.scene.getObjectByName('court-sight-fans')!;
    court.frame(0.1);
    expect(fans.visible).toBe(true);
    s.player.rig.setPhoto(true);
    s.events.emit('photo:open', {});
    expect(fans.visible).toBe(false);
    court.frame(0.1);
    expect(fans.visible).toBe(false);
    s.events.emit('photo:close', {});
    court.frame(0.1);
    expect(fans.visible).toBe(false);
    s.player.rig.setPhoto(false);
    court.frame(0.1);
    expect(fans.visible).toBe(true);
  });

  it('keeps the post inactive and the inspection prompt hidden until its body is drawable', () => {
    const s = setup();
    let drawn = false;
    s.ctx.npcWatcherBody = () => drawn ? { x: GATE.x - 10, z: GATE.z, y: 0, floor: 0, height: 1.7, bound: true } : null;
    s.setNpc(INSPECTOR, GATE.x, GATE.z, true);
    s.player.position.set(GATE.x - 10, 0, GATE.z);
    s.activate();
    s.step();
    expect(s.hooks.watchers()).toEqual([]);
    expect(s.hud.prompt).not.toHaveBeenCalled();

    drawn = true;
    s.step();
    expect(s.hooks.watchers()).toEqual([expect.objectContaining({ npc: INSPECTOR, x: GATE.x - 10, z: GATE.z })]);
    expect(s.hud.prompt).toHaveBeenLastCalledWith('E', expect.stringContaining('Brief vorzeigen'), 'court', { objective: true });

    s.state.mutable.flags['disguise.letter'] = true;
    expect(s.hooks.inspect()).toBe('ring');
    drawn = false;
    s.step();
    expect(s.hooks.state().ring).toBeNull();
    expect(s.hooks.state().ejecting).toBe(false);
    expect(s.state.state.flags['court.admitted']).toBeUndefined();
  });

  it('redirects fast travel outside the Ehrenhof while the assigned post is off screen', () => {
    const s = setup();
    s.ctx.npcWatcherBody = () => null;
    s.setNpc(INSPECTOR, GATE.x, GATE.z, true);
    s.activate();
    expect(s.hooks.watchers()).toEqual([]);
    s.events.emit('travel:arrived', { id: 'ehrenhof', from: { x: 1000, z: -800 } });
    expect(s.player.position).toMatchObject(EXIT);

    s.state.mutable.flags['court.admitted'] = true;
    s.player.teleport(IN_COURT.x, IN_COURT.z);
    s.events.emit('travel:arrived', { id: 'ehrenhof', from: EXIT });
    expect(s.player.position).toMatchObject(IN_COURT);
  });

  it('turns a visitor back from the service approach before admission, even with the post out of view', () => {
    const s = setup();
    s.ctx.npcWatcherBody = () => null;
    s.state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0c' };
    s.state.mutable.flags['disguise.letter'] = true;
    const outsideWing = { x: 1235, z: -1080 };
    const serviceExit = { x: 1232, z: -1102 };
    s.player.position.set(outsideWing.x, 0, outsideWing.z);
    s.step();
    expect(s.player.position).toMatchObject(outsideWing);
    s.player.position.set(serviceExit.x, 0, serviceExit.z);
    s.step();
    expect(s.player.position).toMatchObject(EXIT);
    expect(s.ctx.ui.toast).toHaveBeenCalledWith(expect.stringContaining('Brief vorzeigen'), 4200);
    expect(s.named('court:admitted')).toEqual([]);
    s.step();
    expect(s.player.teleport).toHaveBeenCalledOnce();

    s.state.mutable.flags['court.admitted'] = true;
    s.player.position.set(serviceExit.x, 0, serviceExit.z);
    s.step();
    expect(s.player.position).toMatchObject(serviceExit);
  });

  it('defers a courtyard turnback until the player can move freely', () => {
    const s = setup();
    s.state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0b' };
    const stillInside = () => {
      s.step();
      expect(s.player.position).toMatchObject(IN_COURT);
    };

    s.events.emit('npc:conversation', { open: true, npc: 'gardist' });
    stillInside();
    s.events.emit('npc:conversation', { open: false, npc: 'gardist' });
    s.events.emit('dialogue:active', { speaker: 'laub' });
    stillInside();
    s.events.emit('dialogue:active', { speaker: null });
    s.cinematic.cameraOwner = 'test-shot';
    stillInside();
    s.cinematic.cameraOwner = null;
    s.events.emit('combat:state', { inCombat: true });
    stillInside();
    s.events.emit('combat:state', { inCombat: false });
    s.player.frozen = true;
    stillInside();
    s.player.frozen = false;
    s.pause.paused = true;
    stillInside();
    s.pause.paused = false;
    s.events.emit('shift:begin', { from: '1789', to: 'today' });
    stillInside();
    s.era.set('today');
    s.events.emit('shift:done', { from: '1789', to: 'today' });
    stillInside();
    s.era.set('1789');
    s.state.mutable.systems.story.chapter = 'tour';
    stillInside();
    s.state.mutable.systems.story.chapter = 'k1';
    s.state.mutable.systems.story.beat = 'k1_2';
    stillInside();

    s.state.mutable.systems.story.beat = 'k1_0b';
    s.step();
    expect(s.player.position).toMatchObject(EXIT);
    expect(s.player.teleport).toHaveBeenCalledOnce();
  });

  it('offers the inspection to the player, requires a continuous hold and opens the gate once', () => {
    const s = setup();
    s.setNpc(INSPECTOR, GATE.x, GATE.z, true);
    s.player.position.set(GATE.x - 3, 0, GATE.z);
    s.step();
    expect(s.hooks.watchers()).toEqual([]);
    expect(s.hud.prompt).not.toHaveBeenCalled();
    s.activate();
    s.activate();
    s.step();
    expect(s.hooks.state()).toMatchObject({ sets: ['test'], inspector: INSPECTOR, admitted: false });
    expect(s.state.state.flags['npc.hush']).toBe(INSPECTOR);
    s.keys.add('listen');
    s.step(0.75);
    s.keys.delete('listen');
    s.step();
    expect(s.hooks.state()).toMatchObject({ hold: 0, inspector: INSPECTOR });
    expect(s.hud.prompt).toHaveBeenLastCalledWith('E', expect.any(String), 'court', { objective: true });
    s.keys.add('listen');
    s.step(0.5);
    expect(s.hooks.state().hold).toBeCloseTo(0.5);
    expect(s.named('court:refused')).toEqual([]);
    s.step(0.5);
    expect(s.named('court:refused')).toEqual([{ reason: 'letter', watcher: INSPECTOR }]);
    expect(s.player.frozen).toBe(false);
    expect(s.hud.subtitle).toHaveBeenLastCalledWith('Wache', COURT_K1_DE['court.refused.letter.1'], 3600);
    s.state.mutable.flags['disguise.letter'] = true;
    s.step(1);
    s.keys.delete('listen');
    expect(s.hooks.state().ring).toBe(0);
    s.step(2.49);
    expect(s.named('court:admitted')).toEqual([]);
    s.step(0.02);
    s.step();
    expect(s.named('court:admitted')).toEqual([{ watcher: INSPECTOR }]);
    expect(s.named('story:cue')).toContainEqual({ id: 'scenery:gate', data: { open: true } });
    expect(s.hooks.state()).toMatchObject({ admitted: true, ring: null, inspector: null });
    expect(s.state.state.flags['npc.hush']).toBeUndefined();
    expect(s.hud.prompt).toHaveBeenLastCalledWith(null, undefined, 'court');
  });

  it('checkpoints a paused escort outdoors when returning to title', () => {
    const s = setup();
    s.save.capturePlayer = (pose) => s.player.writeState(pose);
    s.startEjection();
    s.cinematic.cameraOwner = 'cinematic';
    s.step(2);
    expect(s.player.position).toMatchObject(IN_COURT);
    // The cinematic listener releases the camera before the court handles game:title.
    s.cinematic.cameraOwner = null;
    s.events.emit('game:title', {});
    expect(s.save.flushAutosave('title')).toBe(true);
    expect(s.save.load()).toBe(true);
    s.events.emit('game:start', { resumed: true });
    s.step(2);
    expect(s.player.position).toMatchObject(EXIT);
    expect(s.player.frozen).toBe(false);
    expect(s.named('court:ejected')).toHaveLength(1);
    expect(s.hooks.state().ejecting).toBe(false);
  });

  it('escorts a witnessed pickup once, wraps the chapter line and keeps the player’s progress', () => {
    const s = setup();
    s.state.mutable.flags['court.ejected'] = 8;
    s.state.mutable.inventory.items.push('item.k1.rock');
    const inventory = structuredClone(s.state.state.inventory);
    s.startEjection();
    expect(s.hooks.state().ejecting).toBe(true);
    expect(s.player.frozen).toBe(true);
    s.step(EJECT_FADE - 0.1);
    expect(s.player.teleport).not.toHaveBeenCalled();
    s.step(0.11);
    expect(s.player.position.toArray()).toEqual([EXIT.x, 0, EXIT.z]);
    expect(s.named('court:ejected')).toEqual([{ zone: 'court.ehrenhof', n: 9, tell: 'take' }]);
    expect(s.hud.subtitle).toHaveBeenLastCalledWith('Wache', COURT_K1_DE['court.eject.court.ehrenhof.1'], 4200);
    expect(s.cards.modal).toHaveBeenCalledOnce();
    s.step(0.6);
    expect(s.hooks.state()).toMatchObject({ ejecting: false, max: 0, hinted: true, ejected: 9 });
    expect(s.player.frozen).toBe(false);
    s.player.position.set(IN_COURT.x, 0, IN_COURT.z);
    s.startEjection();
    s.step(1.2);
    expect(s.named('court:ejected').at(-1)).toEqual({ zone: 'court.ehrenhof', n: 10, tell: 'take' });
    expect(s.cards.modal).toHaveBeenCalledOnce();
    expect(s.state.state.inventory).toEqual(inventory);
    expect(s.state.state.era).toBe('1789');
  });

  it.each(['ring', 'hold'] as const)('restores court flags and watcher sets and clears the active inspection %s on reload', (timer) => {
    const s = setup();
    s.setNpc(INSPECTOR, GATE.x, GATE.z, true);
    s.activate();
    s.state.mutable.flags['disguise.letter'] = true;
    s.state.mutable.flags['court.ejected'] = 4;
    s.state.mutable.systems.court!.hinted = true;
    s.player.position.set(GATE.x - 3, 0, GATE.z);
    if (timer === 'ring') {
      expect(s.hooks.inspect()).toBe('ring');
      s.step(0.7);
    } else {
      s.keys.add('listen');
      s.step(0.7);
    }
    s.save.save('during-inspection');
    s.state.mutable.systems.court!.sets = [];
    delete s.state.mutable.flags['disguise.letter'];
    expect(s.hooks.state()[timer]).toBeGreaterThan(0);
    expect(s.save.load('during-inspection')).toBe(true);
    expect(s.hooks.state()).toMatchObject({
      sets: ['test'], ring: null, hold: 0, max: 0,
      letter: true, coat: true, admitted: false, ejected: 4, hinted: true, costume: 'court',
    });
    s.keys.delete('listen');
    s.step(3);
    expect(s.named('court:admitted')).toEqual([]);
    expect(s.named('court:ejected')).toEqual([]);
  });

  it('hands movement from the escort to a reduced-motion return and lets the player walk when it finishes', async () => {
    const s = setup();
    const ui = { caption: vi.fn(), setCompass: vi.fn() } as unknown as FxUI;
    const shift = new ShiftEffect(s.ctx, ui, new Quality('low'));
    s.startEjection();
    expect(s.hooks.state().ejecting).toBe(true);
    expect(s.player.frozen).toBe(true);

    const end = shift.start('today', { reduced: true, reason: 'return' });
    expect(s.player.frozen).toBe(true);
    s.keys.add('forward');
    const start = s.player.position.clone();
    s.player.update(1 / 60);
    expect(s.player.position.equals(start)).toBe(true);
    // A new tell in the outgoing era cannot restart the escort under the shift.
    s.events.emit('court:take', {});
    s.step(EJECT_FADE + 0.01);
    expect.soft(s.hooks.state().ejecting).toBe(false);
    expect(s.era.current).toBe('1789');
    shift.advance(SHIFT_MID_REDUCED);
    expect(s.player.frozen).toBe(true);
    shift.advance(SHIFT_DURATION_REDUCED);
    await end;
    shift.dispose();

    expect(s.named('shift:done')).toEqual([{ from: '1789', to: 'today', reason: 'return' }]);
    expect.soft(s.player.frozen).toBe(false);
    s.player.update(1 / 60);
    expect.soft(s.player.stats.speed).toBeGreaterThan(0);
    expect(s.named('court:ejected')).toEqual([]);
    expect(s.player.teleport).not.toHaveBeenCalled();
  });

  it.each(['load', 'era change', 'dispose'] as const)('releases an interrupted escort on %s', (reason) => {
    const s = setup();
    s.state.mutable.player.x = 900;
    s.state.mutable.player.z = -800;
    s.save.save('before-escort');
    s.startEjection();
    s.step(EJECT_FADE / 2);
    expect(s.player.frozen).toBe(true);
    if (reason === 'load') {
      expect(s.save.load('before-escort')).toBe(true);
    } else if (reason === 'era change') {
      s.era.set('today');
    } else {
      court.dispose();
    }
    expect.soft(s.player.frozen).toBe(false);
    expect.soft(s.hooks.state().ejecting).toBe(false);
    s.step(1.2);
    const position = reason === 'load' ? [900, 0, -800] : [IN_COURT.x, 0, IN_COURT.z];
    expect(s.player.position.toArray()).toEqual(position);
    expect(s.named('court:ejected')).toEqual([]);
    expect(s.state.state.flags['court.ejected']).toBeUndefined();
    expect(s.cards.modal).not.toHaveBeenCalled();
  });

  it('suspends the escort while a cinematic owns the view and finishes it once afterwards', () => {
    const s = setup();
    s.startEjection();
    s.step(EJECT_FADE / 2);
    expect(s.player.frozen).toBe(true);
    s.cinematic.cameraOwner = 'scene';
    s.step(EJECT_FADE + 1);
    court.frame(0);
    const fade = [...s.dom.body.children].find((el) => el.attributes.get('data-testid') === 'court-fade');
    expect(fade?.style.opacity).toBe('0.000');
    expect(s.player.position.toArray()).toEqual([IN_COURT.x, 0, IN_COURT.z]);
    expect(s.hooks.state().ejecting).toBe(true);
    expect(s.cards.modal).not.toHaveBeenCalled();

    s.cinematic.cameraOwner = null;
    s.step(EJECT_FADE + 1);
    expect(s.named('court:ejected')).toHaveLength(1);
    expect(s.cards.modal).toHaveBeenCalledOnce();
    expect(s.hooks.state().ejecting).toBe(false);
    expect(s.player.frozen).toBe(false);
  });
});

describe('court runtime: a thrown chestnut (TASK-095)', () => {
  const POST = { x: 1222, z: IN_COURT.z };
  /** Seven metres north of the Gardist: in earshot, out of his fan (he looks west). */
  const NOISE = { x: POST.x, z: POST.z - 7, loud: 0.7, by: 'kastanie' };

  function scene(inspector = false) {
    const s = setup();
    Object.assign(s.ctx.world, { collider: { enabled: false, resolve: (x: number, z: number) => ({ x, z, hit: false }) }, heightfield: { slopeDeg: () => 0 } });
    s.setNpc('gardist', POST.x, POST.z, inspector);
    s.activate();
    // the player in the hi-vis vest, eight metres in front of him: seen at once
    delete s.state.mutable.flags['disguise.coat'];
    s.player.position.set(POST.x - 8, 0, POST.z);
    const watcher = () => s.hooks.watchers()[0]!;
    const captions = () => (s.hud.subtitle as ReturnType<typeof vi.fn>).mock.calls.map((c) => String(c[1]));
    const run = (seconds: number) => {
      for (let t = 0; t < seconds; t += 1 / 60) s.step();
    };
    return { ...s, watcher, captions, run };
  }

  it('draws the watcher off its post: its fan turns to the noise and the player crosses unseen', () => {
    const s = scene();
    s.step();
    expect(s.watcher().sees).toBe(true);
    // out of sight first (behind him), then the chestnut lands
    s.player.position.set(POST.x + 9, 0, POST.z);
    s.hooks.set(0);
    s.step();
    s.events.emit('world:noise', NOISE);
    s.step();
    expect(s.watcher()).toMatchObject({ distract: 'turn', postX: POST.x, postZ: POST.z });
    expect(yawGap(s.watcher().yaw, 0)).toBeLessThan(0.01);
    expect(s.captions().some((c) => c.includes('horcht auf und geht nachsehen'))).toBe(false);
    expect(s.named('court:distracted')).toEqual([{ watcher: 'gardist', phase: 'turn' }]);
    // he walks: the npc system is told where he stands, the placement stays his post
    s.run(3);
    const w = s.watcher();
    expect(w.distract).toBe('walk');
    expect(s.captions().filter((c) => c.includes('horcht auf und geht nachsehen'))).toHaveLength(1);
    expect(w.z).toBeLessThan(POST.z - 3);
    expect(s.named('npc:offset').at(-1)).toMatchObject({ npc: 'gardist', dz: expect.closeTo(w.z - POST.z, 6) });
    expect((s.state.state.systems.npc as NpcSlice).placed.gardist).toMatchObject({ x: POST.x, z: POST.z });
    // where his fan was a moment ago, in the vest: nothing
    s.player.position.set(POST.x - 8, 0, POST.z);
    s.run(1);
    expect(s.watcher()).toMatchObject({ sees: false, level: 0 });
    expect(s.hooks.state().ejecting).toBe(false);
    // he looks around, walks back and stands at his post again
    s.player.position.set(POST.x + 9, 0, POST.z);
    s.run(12);
    expect(s.watcher()).toMatchObject({ distract: 'post', x: POST.x, z: POST.z });
    expect(s.named('npc:offset').at(-1)).toEqual({ npc: 'gardist', dx: 0, dz: 0 });
    expect(s.named('npc:yaw').at(-1)).toEqual({ npc: 'gardist', yaw: null });
    expect(s.named('court:distracted').map((e) => (e as { phase: string }).phase)).toEqual(['turn', 'walk', 'look', 'back', 'post']);
    expect(s.captions().some((c) => c.includes('geht zurück auf den Posten'))).toBe(true);
    // the same trick right away only turns his head
    s.events.emit('world:noise', NOISE);
    s.step();
    expect(s.watcher().distract).toBe('glance');
    expect(s.captions().some((c) => c.includes('dreht nur kurz den Kopf'))).toBe(true);
    s.run(3);
    expect(s.watcher()).toMatchObject({ distract: 'post', x: POST.x, z: POST.z });
  });

  it('describes a landing at the post as a glance and keeps the watcher’s feet still', () => {
    const s = scene();
    s.player.position.set(POST.x + 9, 0, POST.z);
    const near = { ...NOISE, by: 'kastanie', z: POST.z - 1.8 };
    s.events.emit('world:noise', near);
    s.step();
    expect(s.watcher().distract).toBe('glance');
    s.run(4);
    expect(s.named('npc:offset')).toEqual([]);
    expect(s.captions().filter((c) => c.includes('dreht nur kurz den Kopf'))).toHaveLength(1);
    expect(s.captions().some((c) => c.includes('geht nachsehen'))).toBe(false);
    expect(s.ctx.ui.toast).toHaveBeenCalledOnce();
    expect(s.ctx.ui.toast).toHaveBeenCalledWith(expect.stringContaining('ein paar Schritte weiter weg'), 7000);
    expect(s.save.save('manual')).toBe(true);
    expect(s.save.load('manual')).toBe(true);
    expect(s.state.state.systems.forage?.hints).toContain('watcher-near');
    s.events.emit('world:noise', near);
    s.step();
    expect(s.watcher().distract).toBe('glance');
    expect(s.ctx.ui.toast).toHaveBeenCalledOnce();
    expect(s.captions().filter((c) => c.includes('dreht nur kurz den Kopf'))).toHaveLength(2);
  });

  it('out of earshot nothing happens; the gate’s inspector keeps the gate', () => {
    const far = scene();
    far.player.position.set(POST.x + 9, 0, POST.z);
    far.events.emit('world:noise', { ...NOISE, z: POST.z - 14 });
    far.step();
    expect(far.watcher().distract).toBe('post');
    expect(far.named('court:distracted')).toEqual([]);
    court.dispose();

    const gate = scene(true);
    gate.player.position.set(POST.x + 9, 0, POST.z);
    gate.events.emit('world:noise', NOISE);
    gate.run(4);
    expect(gate.named('court:distracted').map((e) => (e as { phase: string }).phase)).toEqual(['glance', 'post']);
    expect(gate.named('npc:offset')).toEqual([]);
  });

  it.each([0.8, 0.45])('skips noise feedback when suspicion is or reaches Misstrauen (starting at %s)', (level) => {
    const s = scene(true);
    s.hooks.set(level);
    if (level < 0.8) {
      s.events.emit('forage:throw', { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, left: 3 });
    }
    s.events.emit('world:noise', NOISE);
    s.step();
    expect(s.watcher()).toMatchObject({ stage: 'misstrauen', distract: 'post' });
    expect(s.named('court:distracted')).toEqual([]);
    expect(s.captions().some((c) => c.includes('dreht nur kurz den Kopf'))).toBe(false);
  });

  it('a chestnut that strikes the watcher alerts it: it turns to the thrower; a second one makes it suspicious, not more', () => {
    const s = scene();
    // in the coat, behind him: he has no reason to look
    s.state.mutable.flags['disguise.coat'] = true;
    s.player.position.set(POST.x + 9, 0, POST.z);
    s.step();
    s.events.emit('forage:impact', { x: POST.x, y: 1.2, z: POST.z, on: 'body', npc: 'gardist' });
    s.events.emit('world:noise', { x: POST.x, z: POST.z, loud: 0.35, by: 'kastanie' });
    s.step();
    const w = s.watcher();
    expect(w.distract).toBe('alert');
    expect(w.tell).toBe('throw');
    expect(w.level).toBeGreaterThan(0.5);
    expect(w.stage).toBe('blick');
    expect(s.captions().some((c) => c.includes('Getroffen!'))).toBe(true);
    expect(s.captions().some((c) => c.includes('du wirfst mit Kastanien'))).toBe(true);
    expect(s.hooks.state().ejecting).toBe(false);
    // he faces east now, where the chestnut came from
    s.step();
    expect(yawGap(s.watcher().yaw, 90)).toBeLessThan(1);
    s.events.emit('forage:impact', { x: POST.x, y: 1.2, z: POST.z, on: 'body', npc: 'gardist' });
    s.step();
    expect(s.watcher().stage).toBe('misstrauen');
    expect(s.hooks.state().ejecting).toBe(false);
  });

  it('ignores a witnessed landing even after the hold but follows an unseen projectile', () => {
    const s = scene();
    const launch = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, left: 3 };
    s.events.emit('forage:throw', { ...launch, throwId: 1 });
    s.step();
    s.player.position.set(POST.x + 9, 0, POST.z);
    s.events.emit('forage:throw', { ...launch, throwId: 2 });
    s.step();
    s.run(4);
    s.events.emit('world:noise', { ...NOISE, throwId: 1 });
    s.step();
    expect(s.watcher().distract).toBe('post');
    s.events.emit('world:noise', { ...NOISE, throwId: 2 });
    s.step();
    expect(s.watcher().distract).toBe('turn');
  });

  it.each([false, true])('responds to an unseen projectile during the earlier throw’s hold only if the player is hidden (visible: %s)', (visible) => {
    const s = scene();
    const launch = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, left: 3 };
    s.events.emit('forage:throw', { ...launch, throwId: 1 });
    s.step();
    const level = s.watcher().level;
    expect(s.watcher()).toMatchObject({ sees: true, tell: 'throw', stage: 'blick' });

    // A bank blocks the sight line while the player stays inside the fan.
    let behindCover = true;
    s.ctx.world.heightAt = (x) => behindCover && x > POST.x - 5 && x < POST.x - 3 ? 2 : 0;
    s.events.emit('forage:throw', { ...launch, throwId: 2 });
    s.step();
    expect(s.watcher()).toMatchObject({ sees: false, level });
    s.events.emit('world:noise', { ...NOISE, throwId: 1 });
    s.step();
    expect(s.watcher()).toMatchObject({ distract: 'post', level });

    behindCover = !visible;
    s.events.emit('world:noise', { ...NOISE, throwId: 2 });
    s.step();
    expect(s.watcher()).toMatchObject({ sees: visible, distract: visible ? 'post' : 'turn' });
    if (!visible) expect(s.watcher().level).toBe(level);
    expect(yawGap(s.watcher().yaw, visible ? 270 : 0)).toBeLessThan(0.01);
  });

  it('throwing where a watcher sees it is a tell; a throw from behind is not', () => {
    const seen = scene();
    seen.state.mutable.flags['disguise.coat'] = true;
    seen.hooks.set(0);
    seen.step();
    expect(seen.watcher()).toMatchObject({ sees: true, level: 0 });
    seen.events.emit('forage:throw', { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, left: 3, throwId: 1 });
    seen.step();
    expect(seen.watcher()).toMatchObject({ tell: 'throw', stage: 'blick' });
    const level = seen.watcher().level;
    expect(seen.captions().some((c) => c.includes('behält dich im Blick'))).toBe(true);
    seen.events.emit('world:noise', { ...NOISE, throwId: 1 });
    seen.run(2.5);
    expect(seen.watcher()).toMatchObject({ distract: 'post', level, yaw: 270 });
    expect(seen.named('npc:offset')).toEqual([]);
    seen.run(1);
    expect(seen.watcher().level).toBeGreaterThan(0);
    expect(seen.watcher().level).toBeLessThan(level);
    court.dispose();

    const unseen = scene();
    unseen.state.mutable.flags['disguise.coat'] = true;
    unseen.player.position.set(POST.x + 9, 0, POST.z);
    unseen.step();
    unseen.events.emit('forage:throw', { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, left: 3 });
    unseen.step();
    expect(unseen.watcher().level).toBe(0);
  });
});
