import { createStorySlice } from '../src/systems/story/engine';
import { readFileSync } from 'node:fs';
import { Scene, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { GameContext } from '../src/core/context';
import { EventBus } from '../src/core/events';
import { createInitialState, deserializeState, GameStateStore, serializeState } from '../src/core/state';
import { t } from '../src/i18n';
import { FireController, fireConfig } from '../src/systems/fx/fire/fire';
import type { Quality } from '../src/systems/fx/quality';
import { FxUI } from '../src/systems/fx/ui';
import { stubSetPieceDom } from './set-piece-dom';
import '../src/systems/fx/strings';
import type { Footprint, Room } from '../src/data/types';
import { FLAME_STRIDE, SRC_STRIDE, WIN_STRIDE, buildEmitters } from '../src/systems/fx/fire/emitters';
import { FireMap, rasterizeUnits } from '../src/systems/fx/fire/firemap';
import {
  FIRE_BASE_SECONDS,
  type FireUnit,
  burnIntensity,
  buildFireGraph,
  createFireSchedule,
  smokeDensity,
  sootAt,
  unitStateAt,
} from '../src/systems/fx/fire/schedule';
import { PALACE_ROUTE_ROOMS } from '../src/systems/fx/fire/palace-route';
import { FireSim, SMOKE_FIRST_EASE, SMOKE_RATES } from '../src/systems/fx/fire/sim';
import { distToOutline } from '../src/systems/fx/geom';

const rooms = (JSON.parse(readFileSync('public/data/palace/rooms.json', 'utf8')) as { rooms: Room[] }).rooms;
const footprints = (JSON.parse(readFileSync('public/data/palace/footprints.json', 'utf8')) as { buildings: Footprint[] }).buildings;
const units = createFireSchedule(rooms, footprints);

const ofBuilding = (b: string, storey?: number) => units.filter((u) => u.building === b && (storey === undefined || u.storey === storey));
const igniteRange = (list: FireUnit[]) => [Math.min(...list.map((u) => u.ignite)), Math.max(...list.map((u) => u.ignite))];

describe('fire schedule (bible 04-kapitel-3 §9 "Teil B")', () => {
  it('builds rooms of the burning palace plus small buildings, deterministically', () => {
    expect(units.length).toBeGreaterThan(60);
    expect(units.some((u) => u.kind === 'room')).toBe(true);
    expect(units.every((u) => Number.isFinite(u.ignite) && u.ignite >= 0 && u.ignite <= FIRE_BASE_SECONDS)).toBe(true);
    // no cellars: vaults hold
    expect(units.every((u) => u.kind === 'building' || u.storey >= 1)).toBe(true);
    const again = createFireSchedule(rooms, footprints);
    expect(again.map((u) => [u.id, u.ignite, u.collapse])).toEqual(units.map((u) => [u.id, u.ignite, u.collapse]));
  });

  it('starts in the ground floor of the Corps de logis and the north wing at 0 s', () => {
    const first = units.filter((u) => u.ignite === 0);
    expect(first.length).toBeGreaterThan(0);
    expect(new Set(first.map((u) => u.building))).toEqual(new Set(['KB-B01', 'KB-B03']));
    expect(first.every((u) => u.storey === 1)).toBe(true);
  });

  it('follows the timeline: EG by 30 s, upper floors from 90 s, wings and gallery late', () => {
    for (const b of ['KB-B01', 'KB-B03']) {
      const eg = ofBuilding(b, 1).filter((u) => !u.slow);
      if (eg.length) expect(igniteRange(eg)[1]).toBeLessThanOrEqual(30);
      const og = ofBuilding(b, 2).filter((u) => !u.slow);
      if (og.length) expect(igniteRange(og)[0]).toBeGreaterThanOrEqual(90);
    }
    const b04 = ofBuilding('KB-B04').filter((u) => !u.slow);
    if (b04.length) expect(igniteRange(b04)[0]).toBeGreaterThanOrEqual(180);
    const b06 = ofBuilding('KB-B06').filter((u) => !u.slow);
    if (b06.length) {
      const [lo, hi] = igniteRange(b06);
      expect(lo).toBeGreaterThanOrEqual(240);
      expect(hi).toBeLessThanOrEqual(265);
    }
    const b05 = ofBuilding('KB-B05').filter((u) => !u.slow);
    if (b05.length) expect(igniteRange(b05)[0]).toBeGreaterThanOrEqual(285);
  });

  it('roofs (top storeys) collapse after they ignite; lower storeys stay standing', () => {
    for (const u of units) {
      if (u.collapse !== null) expect(u.collapse).toBeGreaterThan(u.ignite);
      if (!u.top && !u.slow) expect(u.collapse).toBeNull();
    }
    expect(units.some((u) => u.top && u.collapse !== null)).toBe(true);
  });

  it('graph links are symmetric with positive costs', () => {
    const adj = buildFireGraph(units);
    adj.forEach((list, i) => {
      for (const [j, c] of list) {
        expect(c).toBeGreaterThan(0);
        expect(adj[j]!.some(([k]) => k === i)).toBe(true);
      }
    });
  });

  it('unit state, burn, smoke and soot run in order and scale with the duration', () => {
    const u = units.find((x) => x.collapse !== null && x.ignite > 20)!;
    expect(unitStateAt(u, 0)).toBe('none');
    expect(unitStateAt(u, u.ignite - u.smokeLead + 0.01)).toBe('smoke');
    expect(unitStateAt(u, u.ignite + 0.01)).toBe('burning');
    expect(unitStateAt(u, u.collapse! + 0.01)).toBe('collapsed');
    // gentle mode: the same fire 1.5× slower
    expect(unitStateAt(u, (u.ignite + 0.01) * 1.5, FIRE_BASE_SECONDS * 1.5)).toBe('burning');
    expect(unitStateAt(u, u.ignite + 0.01, FIRE_BASE_SECONDS * 1.5)).not.toBe('burning');
    expect(burnIntensity(u, u.ignite - 1)).toBe(0);
    expect(burnIntensity(u, u.ignite + 30)).toBe(1);
    expect(burnIntensity(u, u.collapse! + 200)).toBeLessThan(0.5);
    expect(smokeDensity(u, u.ignite)).toBeGreaterThan(0.3);
    expect(sootAt(u, u.ignite)).toBe(0);
    expect(sootAt(u, u.ignite + 45)).toBe(1);
  });
});

describe('FireSim ("Rauch statt Öl")', () => {
  const burning = units.findIndex((u) => u.ignite === 0 && u.kind === 'room');
  const u = units[burning]!;
  const inside = (sim: FireSim) => sim.exposure(u.cx, u.floor + 0.1, u.cz);

  it('reports every state change once, in order, even across a big jump', () => {
    const sim = new FireSim(units, FIRE_BASE_SECONDS);
    const all = sim.setClock(FIRE_BASE_SECONDS + 200);
    const mine = all.filter((c) => c.index === burning).map((c) => c.state);
    // the seed room skips nothing: smoke → burning (→ collapsed for a top storey)
    expect(mine.slice(0, 2)).toEqual(['smoke', 'burning']);
    expect(new Set(mine).size).toBe(mine.length);
    expect(sim.advance(1)).toEqual([]);
    expect(sim.states.every((s) => s !== 'none')).toBe(true);
  });

  it('holds only the marked collapses and delivers overdue ones when the escape ends', () => {
    const sim = new FireSim(units, FIRE_BASE_SECONDS);
    const stair = units.findIndex((unit) => unit.id.endsWith('/B01.1.eg-prunktreppe'));
    const south = units.findIndex((unit) => unit.id.endsWith('/B01.1.eg-dienertreppe-sued'));
    sim.protectedRooms = PALACE_ROUTE_ROOMS;
    const changes = sim.setClock(600);
    expect(sim.states[stair]).toBe('burning');
    expect(sim.states[south]).toBe('burning');
    expect(sim.intensity(stair)).toBe(1);
    expect(sim.states).toEqual(units.map((unit) => {
      const expected = unitStateAt(unit, 600);
      return expected === 'collapsed' && PALACE_ROUTE_ROOMS.has(unit.id) ? 'burning' : expected;
    }));
    expect(changes.some(({ state }) => state === 'collapsed')).toBe(true);
    sim.protectedRooms = undefined;
    const overdue = sim.advance(0);
    expect(overdue.map(({ index }) => index)).toContain(stair);
    expect(overdue.map(({ index }) => index)).toContain(south);
    expect(sim.states).toEqual(units.map((unit) => unitStateAt(unit, 600)));
    expect(sim.advance(0)).toEqual([]);
  });

  it('fills the smoke meter in a burning room in ~15 s on a first attempt; crouching halves, gentle slows', () => {
    const run = (low: boolean, gentle: boolean) => {
      const sim = new FireSim(units, FIRE_BASE_SECONDS);
      sim.setClock(5);
      const e = inside(sim);
      expect(e.inside).toBeGreaterThanOrEqual(0);
      expect(e.state).toBe('burning');
      let t = 0;
      while (!sim.breathe(1 / 60, e, low, gentle) && t < 200) t += 1 / 60;
      return t;
    };
    const stand = run(false, false);
    expect(stand).toBeCloseTo(SMOKE_FIRST_EASE / SMOKE_RATES.burning, 0);
    expect(stand).toBeCloseTo(15, 0);
    expect(run(true, false)).toBeCloseTo(stand * 2, 0);
    expect(run(false, true)).toBeCloseTo(stand * 1.5, 0);
  });

  it('recovers in fresh air, a collapse knocks the breath out, hold stops the clock', () => {
    const sim = new FireSim(units, FIRE_BASE_SECONDS);
    sim.smoke = 0.5;
    sim.breathe(1, sim.exposure(0, 0, 0), false, false);
    expect(sim.smoke).toBeCloseTo(0.5 - SMOKE_RATES.recover);
    sim.hit();
    expect(sim.smoke).toBeCloseTo(0.5 - SMOKE_RATES.recover + SMOKE_RATES.collapseHit);
    sim.hold = true;
    sim.advance(10);
    expect(sim.clock).toBe(0);
  });
});

describe('smoke teaching and retries', () => {
  function attempt(saved = createInitialState(), touchMode = false, crouched = false, building = 'KB-B01', atRoom?: string) {
    const unit = units.find((u) => atRoom ? u.id.includes(atRoom) : u.building === building && u.ignite === 0)!;
    const state = new GameStateStore(saved);
    const events = new EventBus();
    const hint = vi.fn();
    const caught = vi.fn();
    const prompt = vi.fn();
    const gauge = vi.fn();
    const caption = vi.fn();
    events.on('player:caught', caught);
    const ctx = {
      state, events, t, scene: new Scene(), systems: new Map([['story', {}]]),
      input: { touchMode, bindings: { crouch: ['KeyV'] } },
      ui: { hud: { prompt } },
      player: { position: new Vector3(unit.cx, unit.floor + 0.1, unit.cz), stance: crouched ? 'crouch' : 'stand' },
      settings: { state: { gentleMode: false } },
    } as unknown as GameContext;
    const fire = new FireController(ctx, { setSmokeHint: hint, setGauge: gauge, caption } as unknown as FxUI, {} as Quality);
    fire.units = [unit];
    fire.sim = new FireSim(fire.units, FIRE_BASE_SECONDS);
    fire.sim.setClock(5);
    return { state, events, ctx, hint, caught, fire, prompt, gauge, caption };
  }

  it.each([false, true])('warns upright visitors at the Prunktreppe and grants at least eight seconds (touch %s)', (touch) => {
    const { fire, ctx, caught, prompt, gauge } = attempt(createInitialState(), touch, false, 'KB-B01', 'eg-prunktreppe');
    const unit = fire.units[0]!;
    expect(unit.collapse).not.toBeNull();
    fire.setClock(unit.collapse! + 1);
    fire.update(1 / 60);
    expect(prompt).toHaveBeenLastCalledWith(touch ? 'Ducken' : 'V', 'Ducken', 'smoke-crouch', { low: true });
    expect(gauge).toHaveBeenLastCalledWith('smoke', expect.any(Number));
    expect(fire.sim!.smoke).toBeLessThan(1 / 3);
    for (let tick = 1; tick < 479; tick++) fire.update(1 / 60);
    expect(caught).not.toHaveBeenCalled();
    ctx.player.stance = 'crouch';
    fire.update(1 / 60);
    expect(prompt).toHaveBeenLastCalledWith(null, undefined, 'smoke-crouch');
    fire.update(1 / 60);
    expect(caught).toHaveBeenCalledExactlyOnceWith({ by: 'fire' });
  });

  it('warns during the last eight seconds of a still crouched escape before a catch', () => {
    const { fire, ctx, caught, state, caption } = attempt(createInitialState(), false, true, 'KB-B01', 'eg-dienertreppe-sued');
    state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_5' };
    state.mutable.flags['interior.building'] = 'KB-B01';
    fire.update(1 / 60);
    for (let tick = 0; tick < 51.9 * 60; tick++) fire.update(1 / 60);
    expect(caption).not.toHaveBeenCalledWith('fx.smoke.warning', expect.anything(), expect.anything());
    for (let tick = 0; tick < 2.1 * 60; tick++) fire.update(1 / 60);
    // The crouched visitor gets a truthful cue (no „Ducken“): the existing warning, once.
    expect(caption).toHaveBeenCalledExactlyOnceWith('fx.smoke.warning', 0, 8000);
    expect(caught).not.toHaveBeenCalled();
    expect(fire.sim!.smoke).toBeCloseTo(0.25);
    ctx.player.position.x += 0.1;
    fire.update(1 / 60);
    expect(fire.sim!.smoke).toBeLessThan(0.25);
    // A frozen visitor (a story hold) and a fight do not count as standing about.
    Object.assign(ctx.player, { frozen: true });
    for (let tick = 0; tick < 90 * 60; tick++) fire.update(1 / 60);
    Object.assign(ctx.player, { frozen: false });
    Object.assign(ctx, { combatTargets: () => [{ x: ctx.player.position.x + 1, y: ctx.player.position.y, z: ctx.player.position.z }] });
    for (let tick = 0; tick < 90 * 60; tick++) fire.update(1 / 60);
    Object.assign(ctx, { combatTargets: () => [] });
    for (let tick = 0; tick < 59 * 60; tick++) fire.update(1 / 60);
    expect(caught).not.toHaveBeenCalled();
    for (let tick = 0; tick < 61; tick++) fire.update(1 / 60);
    expect(caught).toHaveBeenCalledExactlyOnceWith({ by: 'fire' });
    expect(caption).toHaveBeenCalledTimes(2);
  });

  it('lets the overdue route collapses follow one by one after the escape', () => {
    const { fire, state } = attempt(createInitialState(), false, true, 'KB-B01', 'eg-dienertreppe-sued');
    fire.units = units;
    fire.sim = new FireSim(units, FIRE_BASE_SECONDS);
    state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_5' };
    fire.setClock(600);
    const held = units.filter((unit) => PALACE_ROUTE_ROOMS.has(unit.id) && unit.collapse !== null && unit.collapse <= 600);
    expect(held.length).toBeGreaterThan(1);
    expect(held.every((unit) => fire.sim!.states[units.indexOf(unit)] === 'burning')).toBe(true);
    const fallen: string[] = [];
    const events = (fire as unknown as { ctx: GameContext }).ctx.events;
    events.on('fire:room', ({ roomId, state: room }) => {
      if (room === 'collapsed') fallen.push(roomId);
    });
    state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_6' };
    fire.update(1 / 60);
    expect(fallen).toHaveLength(1);
    for (let tick = 0; tick < 60; tick++) fire.update(1 / 60);
    expect(fallen).toHaveLength(1);
    for (let tick = 0; tick < 1.3 * 60 * held.length; tick++) fire.update(1 / 60);
    expect(new Set(fallen)).toEqual(new Set(held.map((unit) => unit.id)));
    expect(fire.sim!.protectedRooms).toBeUndefined();
    expect(fire.sim!.states).toEqual(units.map((unit) => unitStateAt(unit, fire.sim!.clock)));
  });

  it('uses the fire catch promptly if a collapsed detour has no route out', () => {
    const { fire, ctx, caught, state } = attempt(createInitialState(), false, true, 'KB-B01', 'og-gardesaal');
    state.mutable.systems.story = {
      ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_5',
      objective: { id: 'k3.hinaus', x: 1233, z: -1103, text: 'Südliche Dienertreppe, dann Durchfahrt' },
    };
    state.mutable.flags['interior.building'] = 'KB-B01';
    state.mutable.flags['interior.room'] = 'B01.2.og-gardesaal';
    Object.assign(ctx, { world: { spaceAt: () => 1, routeTo: () => null } });
    fire.setClock(fire.units[0]!.collapse! + 1);
    expect(fire.sim!.states[0]).toBe('collapsed');
    for (let tick = 0; tick < 60 && caught.mock.calls.length === 0; tick++) fire.update(1 / 60);
    expect(caught).toHaveBeenCalledExactlyOnceWith({ by: 'fire' });
  });

  it('keeps the restored fire clock when a July beat re-arms the smoke on Continue', () => {
    // fx loads before story: Continue first restores the saved fire (resume), then k3_3–k3_5 re-run
    // their smoke meter with onResume. That second start must not light a fresh fire.
    const { fire } = attempt();
    const saved = fireConfig({ seconds: 300 }, false);
    (fire as unknown as { cfg: unknown }).cfg = { seconds: saved.seconds, center: { ...saved.center }, radius: saved.radius };
    fire.setClock(137);
    fire.start(fireConfig({ seconds: 300 }, false));
    expect(fire.sim!.clock).toBe(137);
  });

  it('shows rising smoke on a fresh Prunktreppe climb and gives an upright visitor twenty seconds', () => {
    const { state, fire, caught, prompt } = attempt(createInitialState(), false, false, 'KB-B01', 'eg-prunktreppe');
    state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_3' };
    state.mutable.flags['interior.room'] = 'B01.1.eg-prunktreppe';
    fire.setClock(0);
    for (let tick = 0; tick < 60 * 11; tick++) fire.update(1 / 60);
    expect(prompt).toHaveBeenLastCalledWith('V', 'Ducken', 'smoke-crouch', { low: true });
    expect(fire.sim!.smoke).toBeGreaterThan(0.1);
    expect(caught).not.toHaveBeenCalled();
    for (let tick = 11 * 60; tick < 20 * 60 - 1; tick++) fire.update(1 / 60);
    expect(caught).not.toHaveBeenCalled();
    for (let tick = 0; tick < 60 * 30 && !caught.mock.calls.length; tick++) fire.update(1 / 60);
    expect(caught).toHaveBeenCalledExactlyOnceWith({ by: 'fire' });
  });

  it('shelters the choice in the Festsaal but exposes a player who steps back onto the stair', () => {
    const { state, fire, ctx } = attempt(createInitialState(), false, false, 'KB-B01', 'eg-prunktreppe');
    state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_4' };
    state.mutable.flags['interior.room'] = 'B01.1.eg-prunktreppe';
    fire.setClock(45);
    fire.setHold(true);
    fire.update(1);
    expect(fire.sim!.clock).toBe(45);
    expect(fire.sim!.smoke).toBeGreaterThan(0);
    state.mutable.flags['interior.room'] = 'B01.2.og-festsaal';
    fire.update(3);
    expect(fire.sim!.smoke).toBe(0);
    expect(fire.sim!.clock).toBe(45);
    expect(ctx.player.stance).toBe('stand');
  });

  it.each(['eg-prunktreppe', 'eg-dienertreppe-sued', 'B02.1.eg-durchfahrt'])('makes crouching safe on escape through %s', (room) => {
    const { state, fire, ctx, caught } = attempt(createInitialState(), false, true, 'KB-B01', room);
    state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_5' };
    fire.setClock(135);
    fire.sim!.smoke = 0.9;
    for (let frame = 0; frame < 60 * 45; frame++) fire.update(1 / 60);
    expect(caught).not.toHaveBeenCalled();
    expect(fire.sim!.smoke).toBe(0);
    ctx.player.stance = 'stand';
    for (let frame = 0; frame < 480; frame++) fire.update(1 / 60);
    expect(fire.sim!.smoke).toBeGreaterThan(0.35);
  });

  it('lets the combat fall finish when smoke reaches its limit during the fall', () => {
    const { state, events, ctx, caught, fire } = attempt();
    Object.assign(ctx, { combatKnockedOut: () => true });
    events.emit('player:died', { by: 'scherbling' });
    fire.sim!.smoke = 0.999;
    expect(fire.update(0.2)).toBe(false);
    events.emit('player:caught', { by: 'combat' });
    expect(caught.mock.calls).toEqual([[{ by: 'combat' }]]);
    expect(state.state.flags['fire.smokeRetry.KB-B01']).toBeUndefined();
  });

  it.each([[false, 'V'], [true, 'Ducken']])('teaches Rauch only on first exposure (touch %s)', (touch, control) => {
    const { state, hint, fire } = attempt(createInitialState(), touch);
    fire.update(1 / 60);
    expect(hint).toHaveBeenCalledOnce();
    expect(hint).toHaveBeenCalledWith(expect.stringContaining(control));
    expect(hint.mock.lastCall?.[0]).toContain('Rauch');
    fire.update(7);
    expect(hint).toHaveBeenLastCalledWith(null);
    const again = attempt(deserializeState(serializeState(state.state)), touch);
    again.fire.update(1 / 60);
    expect(again.hint).not.toHaveBeenCalled();
  });

  it('shows a persistent evacuation warning above two thirds even with reduced motion', () => {
    const { root } = stubSetPieceDom();
    const elements = vi.spyOn(document, 'createElement');
    try {
      const ui = new FxUI({ ui: { layer: () => root }, t, settings: { state: { reducedMotion: true } } } as unknown as GameContext);
      const smoke = elements.mock.results.map((entry) => entry.value as HTMLElement)
        .find((el) => el.className === 'kq-fx-gauge smoke off')!;
      ui.setGauge('smoke', 0.66);
      const label = [...(smoke as unknown as { children: Set<HTMLElement> }).children].at(-1)!;
      expect(label.textContent).toBe('Rauch');
      ui.setGauge('smoke', 0.67);
      expect(label.textContent).toBe('Rauch: Raus an die Luft!');
      ui.setGauge('smoke', 0.55);
      expect(label.textContent).toBe('Rauch');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  // Round-17 review: at 640×360 the bubble above the gauges covered the minimap, and on a phone
  // it covered the skill buttons. There the lesson is a caption line instead.
  it.each([
    ['a tall keyboard screen', false, 900, false],
    ['a short keyboard screen', false, 360, true],
    ['a touch screen', true, 900, true],
  ])('shows the smoke hint where the layout has room (%s)', (_name, touchMode, height, caption) => {
    const { root } = stubSetPieceDom();
    vi.stubGlobal('window', { innerHeight: height });
    const elements = vi.spyOn(document, 'createElement');
    try {
      const clear = vi.fn();
      const subtitle = vi.fn(() => clear);
      const ui = new FxUI({
        ui: { layer: () => root, hud: { subtitle } }, t, input: { touchMode }, settings: { state: { reducedMotion: false } },
      } as unknown as GameContext);
      const bubble = elements.mock.results.map((entry) => entry.value as HTMLElement)
        .find((el) => el.className === 'kq-fx-smoke-hint')!;
      ui.setSmokeHint('„Rauch“ steigt hier an.');
      expect(bubble.hidden).toBe(caption);
      expect(subtitle).toHaveBeenCalledTimes(caption ? 1 : 0);
      if (caption) expect(subtitle).toHaveBeenCalledWith(null, '„Rauch“ steigt hier an.', expect.any(Number));
      ui.setSmokeHint(null);
      expect(bubble.hidden).toBe(true);
      expect(clear).toHaveBeenCalledTimes(caption ? 1 : 0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('buys air while a fight is within a few metres; lingering keeps the 15 s first-run limit', () => {
    // Playtest of main: six Glutlinge at the K3 stair foot; a fighting player was knocked out by
    // smoke at full health after 14.4 s (17.4 s on the retry).
    const a = attempt();
    const ctx = (a.fire as unknown as { ctx: GameContext }).ctx;
    const p = ctx.player.position;
    let enemies = [{ x: p.x + 3, y: p.y, z: p.z }];
    Object.assign(ctx, { combatTargets: () => enemies });
    for (let tick = 0; tick < 30 * 60; tick++) a.fire.update(1 / 60);
    expect(a.caught).not.toHaveBeenCalled();
    // The fight is won: the danger returns at the normal rate.
    enemies = [];
    for (let tick = 0; tick < 15 * 60; tick++) a.fire.update(1 / 60);
    expect(a.caught).toHaveBeenCalledOnce();
    // An enemy beyond the range or on another floor buys nothing.
    const far = attempt();
    const farCtx = (far.fire as unknown as { ctx: GameContext }).ctx;
    const q = farCtx.player.position;
    Object.assign(farCtx, { combatTargets: () => [{ x: q.x + 9, y: q.y, z: q.z }, { x: q.x, y: q.y + 4, z: q.z }] });
    for (let tick = 0; tick < 15.2 * 60; tick++) far.fire.update(1 / 60);
    expect(far.caught).toHaveBeenCalledOnce();
  });

  it.each([[false, 15, 18], [true, 30, 36]])('gives a stable saved retry allowance per building (crouch %s)', (crouched, first, retry) => {
    const fill = (a: ReturnType<typeof attempt>, seconds: number) => {
      for (let tick = 0; tick < (seconds - 0.1) * 60; tick++) a.fire.update(1 / 60);
      expect(a.caught).not.toHaveBeenCalled();
      for (let tick = 0; tick < 12; tick++) a.fire.update(1 / 60);
      expect(a.caught).toHaveBeenCalledExactlyOnceWith({ by: 'fire' });
    };
    const again = (a: ReturnType<typeof attempt>, building?: string) =>
      attempt(deserializeState(serializeState(a.state.state)), false, crouched, building);
    const opening = attempt(createInitialState(), false, crouched);
    fill(opening, first);
    const retrying = again(opening);
    fill(retrying, retry);
    fill(again(retrying), retry);
    fill(again(retrying, 'KB-B03'), first);
  });
});

describe('fire emitters', () => {
  const em = buildEmitters(units, footprints);
  const fp = new Map(footprints.map((f) => [f.id, f]));

  it('has windows, flames and smoke sources with consistent strides', () => {
    expect(em.counts.windows).toBeGreaterThan(100);
    expect(em.counts.flames).toBeGreaterThan(100);
    expect(em.counts.sources).toBeGreaterThan(5);
    expect(em.windows.length).toBe(em.counts.windows * WIN_STRIDE);
    expect(em.flames.length).toBe(em.counts.flames * FLAME_STRIDE);
    expect(em.sources.length).toBe(em.counts.sources * SRC_STRIDE);
    for (let i = 0; i < em.counts.sources; i++) expect(em.sources[i * SRC_STRIDE + 4]!).toBeLessThan(units.length);
  });

  it('puts the windows of rooms on the facade (building outline)', () => {
    let far = 0;
    for (let i = 0; i < em.counts.windows; i++) {
      const o = i * WIN_STRIDE;
      const u = units[em.windows[o + 7]!]!;
      if (u.kind !== 'room') continue;
      const ring = fp.get(u.building)!.ring;
      if (distToOutline(em.windows[o]!, em.windows[o + 2]!, ring) > 0.6) far++;
      // normals are unit length
      expect(Math.hypot(em.windows[o + 3]!, em.windows[o + 4]!)).toBeCloseTo(1, 4);
    }
    expect(far / em.counts.windows).toBeLessThan(0.05);
  });
});

describe('fire map (palace window glow)', () => {
  const sq = (x0: number, z0: number, s: number): [number, number][] => [
    [x0, z0],
    [x0 + s, z0],
    [x0 + s, z0 + s],
    [x0, z0 + s],
  ];
  const unit = (id: string, storey: number, floor: number): FireUnit => ({
    id,
    kind: 'room',
    building: 'B',
    storey,
    polygon: sq(0, 0, 10),
    cx: 5,
    cz: 5,
    floor,
    ceiling: floor + 4,
    eaves: 108,
    ridge: 112,
    top: storey === 2,
    slow: false,
    ignite: 0,
    collapse: null,
    smokeLead: 10,
  });

  it('rasterises ground and upper floors with the split at the upper floor, grown over the walls', () => {
    const r = rasterizeUnits([unit('eg', 1, 100), unit('og', 2, 104)], 1, 2);
    const at = (x: number, z: number) => Math.floor((z - r.z0) / r.cell) * r.w + Math.floor((x - r.x0) / r.cell);
    expect(r.lower[at(5, 5)]).toBe(0);
    expect(r.upper[at(5, 5)]).toBe(1);
    expect(r.split[at(5, 5)]).toBe(104);
    // one cell outside the room (the wall) is still covered, far away is not
    expect(r.lower[at(10.5, 5)]).toBe(0);
    expect(r.lower[at(-2.5, 5)]).toBe(-1);
  });

  it('fills burn, split and soot as bytes', () => {
    const map = new FireMap(rasterizeUnits([unit('eg', 1, 100), unit('og', 2, 104)], 1, 1));
    const r = map.r;
    expect(map.fill((i) => (i === 0 ? 1 : 0.5), () => 0.25)).toBe(true);
    const c = Math.floor((5 - r.z0) / r.cell) * r.w + Math.floor((5 - r.x0) / r.cell);
    expect(map.data[c * 4]).toBe(255);
    expect(map.data[c * 4 + 1]).toBe(128);
    expect(r.y0 + (map.data[c * 4 + 2]! / 255) * r.yRange).toBeCloseTo(104, 0);
    expect(map.data[c * 4 + 3]).toBe(64);
    const [x0, z0, w, d] = map.box();
    expect(x0).toBe(r.x0);
    expect(z0).toBe(r.z0);
    expect(w).toBe(r.w * r.cell);
    expect(d).toBe(r.h * r.cell);
  });

  it('skips an unchanged upload, resolves each unit once and clears previous glow', () => {
    const map = new FireMap(rasterizeUnits([unit('eg', 1, 100), unit('og', 2, 104)], 1, 1));
    expect(map.fill(() => 0, () => 0)).toBe(false);
    const sampled: number[] = [];
    expect(map.fill((i) => {
      sampled.push(i);
      return 0.8;
    }, (i) => i === 1 ? 0.8 : 0.4)).toBe(true);
    expect(sampled).toEqual([0, 1]);
    const before = map.data.slice();
    expect(map.fill(() => 0.8001, (i) => i === 1 ? 0.8001 : 0.4001)).toBe(false);
    expect(map.data).toEqual(before);
    expect(map.fill(() => 0, () => 0)).toBe(true);
    expect(map.data.every((v, i) => i % 4 === 2 ? v === before[i] : v === 0)).toBe(true);
  });

  it('rewrites the facade during the advancing benchmark interval', () => {
    const sim = new FireSim(units, 300);
    const map = new FireMap(rasterizeUnits(units));
    const fill = () => map.fill((i) => sim.intensity(i), (i) => sootAt(units[i]!, sim.clock, sim.seconds));
    sim.setClock(120);
    expect(fill()).toBe(true);
    expect(fill()).toBe(false);
    let rewrites = 0;
    for (let frame = 1; frame <= 240; frame++) {
      sim.setClock(120 + frame / 60);
      if (fill()) rewrites++;
    }
    expect(rewrites).toBeGreaterThan(0);
  });
});
