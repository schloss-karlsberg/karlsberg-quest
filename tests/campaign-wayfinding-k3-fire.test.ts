import { afterEach, expect, it, vi } from 'vitest';
import chapter from '../content/story/03-kapitel-3.story.json';
import { loadBundledContent } from '../src/content/db';
import type { Era } from '../src/core/era';
import { ERA_LOOKS } from '../src/world/eraPresets';
import { t } from '../src/i18n';
import { FireController, fireConfig } from '../src/systems/fx/fire/fire';
import type { Quality } from '../src/systems/fx/quality';
import type { FxUI } from '../src/systems/fx/ui';
import '../src/systems/fx/strings';
import interiors, { type InteriorHooks } from '../src/systems/interiors';
import { instantShift } from '../src/systems/fx/shift/instant';
import story from '../src/systems/story';
import { createStorySlice } from '../src/systems/story/engine';
import type { StoryHooks } from '../src/systems/story';
import { follow, grounds, type Spot } from './campaign-wayfinding-fixture';
import { stubSetPieceDom } from './set-piece-dom';

const DT = 1 / 60;
const HALL = 'B01.2.og-festsaal';
const GRAND = 'B01.1.eg-prunktreppe';
const SOUTH = 'B01.1.eg-dienertreppe-sued';
const GALLERY = 'B06.1.bildergalerie';
const escape = chapter.beats.find((beat) => beat.id === 'k3_5')!;
const retry = escape.on!.find((reaction) => reaction.id === 'flucht-wiederholen')!.do[0] as Spot;
const exit = { x: 1233, z: -1103, room: null };
const forecourt = { x: 1213, z: -1111 };
const choices = ['tuergriff', 'dukat', 'uhr', 'nichts'] as const;
const delays = [0, 15, 45, 90, 150, 240];
type Waits = [number, number, number, number, number];

interface Scenario {
  label: string;
  waits: Waits;
  crouch: boolean;
  choice: typeof choices[number];
  escapeRoom?: string;
  reload?: boolean;
  clockBefore?: string;
  /** Start this long after the room's scheduled collapse: a slot written on main, route already rubble there. */
  clockPast?: [string, number];
}

afterEach(() => {
  story.dispose();
  vi.unstubAllGlobals();
});

async function session() {
  const w = grounds('1793-07', false, 'k3-festsaal');
  const ctx = w.interiorContext;
  const rooms = (window.kq as { interiors: InteriorHooks }).interiors;
  const { root, window: browser } = stubSetPieceDom();
  Object.assign(browser, { setTimeout, clearTimeout, setInterval, clearInterval });
  vi.stubGlobal('fetch', undefined);
  vi.stubGlobal('CSS', { escape: (value: string) => value });
  vi.stubGlobal('requestAnimationFrame', () => 0);
  const el = () => document.createElement('div');
  Object.assign(ctx, {
    t, content: loadBundledContent(), systems: new Map([['story', story]]),
    assets: { ...ctx.assets, licences: async () => null },
    loop: { manual: true }, pause: { paused: false, reasons: new Set<string>() },
    audio: { onUnlock() {}, bindVoiceEmitter: () => () => {} },
  });
  Object.assign(ctx.ui, { layer: () => root, cards: { hold() {}, soft() {}, release() {}, claim: () => false, held: false } });
  Object.assign(ctx.ui.hud, {
    questBannerDock: el(), el: el(), stack() {}, dock() {}, busy() {}, setMarker() {}, setEraLabel() {},
    waymark: { target: null, el: el(), set() {}, frame() {} }, acting: () => false,
  });
  Object.assign(w, { look: structuredClone(ERA_LOOKS['1793-07']), applyLook() {} });
  const makeFire = () => new FireController(ctx, { setSmokeHint() {}, setGauge() {}, caption() {} } as unknown as FxUI, { high: false } as Quality);
  let fire = makeFire();
  let qPressed = false;
  Object.assign(ctx.input, { wasPressed: (action: string) => action === 'shift' && qPressed });
  const updateFire = (dt: number) => {
    fire.setHold(ctx.state.state.flags['fire.hold'] === true);
    fire.update(dt);
    ctx.state.mutable.systems.fx = { fire: fire.slice(), oblivion: null };
  };
  ctx.save.capturePlayer = (pose) => ctx.player.writeState(pose);
  const setEra = (to: Era) => {
    const from = ctx.era.current;
    Object.assign(ctx.era, { current: to });
    ctx.state.mutable.era = to;
    if (from !== to) ctx.events.emit('era:change', { from, to });
  };
  Object.assign(ctx.era, { set: setEra });
  ctx.events.on('shift:request', ({ to, reason }) => instantShift(ctx, to, reason));
  ctx.events.on('era:change', ({ to }) => {
    if (to !== '1793-07') fire.stop();
    else if (ctx.state.state.systems.story?.threats.fire?.active) fire.start(fireConfig({}, false));
  });
  ctx.events.on('threat:configure', (config) => {
    if (config.kind !== 'fire') return;
    if (!config.active) fire.stop();
    else if (ctx.era.current === '1793-07') fire.start(fireConfig(config, false));
  });
  ctx.events.on('save:loaded', () => {
    const saved = ctx.state.state.systems.fx?.fire;
    ctx.player.readState(ctx.state.state.player);
    fire.restore(saved);
  });
  const collapsed = new Set<string>();
  ctx.events.on('fire:room', ({ roomId, state }) => {
    if (state === 'collapsed') collapsed.add(roomId);
  });
  ctx.events.on('fire:reset', () => collapsed.clear());
  let catches = 0;
  let catchAt = '';
  ctx.events.on('player:caught', ({ by }) => {
    if (by !== 'fire') return;
    catches++;
    catchAt = `${ctx.state.state.systems.story?.beat} ${String(ctx.state.state.flags['interior.room'])} at ${fire.sim?.clock.toFixed(1)} s (smoke ${fire.sim?.smoke.toFixed(2)})`;
  });
  ctx.state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_3' };
  await story.init(ctx);
  const hooks: { story?: StoryHooks } = {};
  story.attachDebug(hooks as NonNullable<Window['kq']>);
  ctx.events.emit('game:start', { resumed: true });
  const state = () => ctx.state.state.systems.story!;
  const flags = () => ctx.state.state.flags;
  const room = () => flags()['interior.room'];
  const position = () => {
    const { x, y, z } = ctx.player.position;
    return { x, y, z };
  };
  const place = (p: Spot) => {
    if (p.y !== undefined) ctx.player.position.set(p.x, p.y, p.z);
    ctx.player.teleport(p.x, p.z);
    interiors.update(0, ctx);
  };
  const step = (dt: number) => {
    updateFire(dt);
    story.update(dt);
  };
  const saveAndLoad = () => {
    const clock = fire.sim!.clock;
    const before = position();
    expect(ctx.save.flushAutosave('manual')).toBe(true);
    // Advance the outgoing simulation before loading the older clock in the same era.
    fire.setClock(clock + 8);
    expect(ctx.save.load()).toBe(true);
    expect(fire.sim!.clock).toBeCloseTo(clock);
    expect(position().y).toBeCloseTo(before.y);
    interiors.update(0, ctx);
    step(DT);
  };
  const walk = (goal: Spot, crouch: boolean, until: () => boolean, onStep?: () => void) =>
    follow(w, { ...position(), room: typeof room() === 'string' ? String(room()) : undefined }, goal,
      undefined, () => { step(DT); onStep?.(); }, undefined, { crouch, interrupted: until });

  function run(scenario: Scenario) {
    const { waits, crouch, choice, escapeRoom, reload } = scenario;
    let badTime = 0;
    let longestBad = 0;
    let afterDelay = 0;
    let pathMissing = false;
    const routeTo = w.routeTo!;
    w.routeTo = (...args) => {
      const result = routeTo(...args);
      const traversal = result?.traversal;
      const door = traversal && w.walkingPlan!.doors[traversal.index];
      const destination = door && w.walkingPlan!.rooms[door.a === traversal.from ? door.b : door.a];
      pathMissing = !!destination && collapsed.has(destination.id);
      if (!result && args[5] === HALL && room() !== HALL) pathMissing = true;
      if (!result && args[5] === null && typeof room() === 'string' && !String(room()).endsWith('-durchfahrt') &&
          (w.spaceAt?.(args[2], args[3], args[4]) ?? -1) >= 0) pathMissing = true;
      return result;
    };
    const station = (index: number) => {
      const ticksToWait = waits[index]! * 60 + (index === 2 && waits[index] === 90 ? 1 : 0);
      for (let ticks = 0; ticks < ticksToWait && catches === 0 && (index !== 2 || state().beat === 'k3_4'); ticks += 6) {
        step(6 * DT);
        {
          const p = position();
          const objective = state().objective;
          if (objective?.id === 'k3.festsaal') w.routeTo!(objective.x!, objective.z!, p.x, p.z, p.y, HALL);
          if (objective?.id === 'k3.hinaus') w.routeTo!(exit.x, exit.z, p.x, p.z, p.y, null);
        }
        badTime = pathMissing ? badTime + 6 * DT : 0;
        longestBad = Math.max(longestBad, badTime);
      }
      afterDelay = 0;
      if (reload && catches === 0) saveAndLoad();
    };
    const advanced = () => state().beat === 'k3_6';
    const interrupted = () => catches > 0;
    const watch = () => {
      afterDelay += DT;
      badTime = pathMissing ? badTime + DT : 0;
      longestBad = Math.max(longestBad, badTime);
    };

    setEra('1793-07');
    ctx.events.emit('threat:configure', { kind: 'fire', active: false });
    fire.dispose();
    fire = makeFire();
    collapsed.clear();
    catches = 0;
    for (const key of Object.keys(flags())) {
      if (key.startsWith('fire.smokeRetry.')) delete ctx.state.mutable.flags[key];
    }
    delete ctx.state.mutable.flags['festsaal.took'];
    delete ctx.state.mutable.flags['festsaal.erklaert'];
    delete ctx.state.mutable.flags['choice.k3.objekt'];
    delete ctx.state.mutable.flags['flag.k3_objekt'];
    delete ctx.state.mutable.flags['k3.hinaus_retry'];
    ctx.state.mutable.flags['quest.q.k3.strohmann'] = 'done';
    hooks.story!.goto('k3', escapeRoom ? 'k3_5' : 'k3_3');
    if (ctx.era.current !== '1793-07') instantShift(ctx, '1793-07', 'key');
    place(escapeRoom ? w.roomAnchor!(escapeRoom)! : forecourt);
    rooms.build();
    if (escapeRoom === GALLERY) {
      const start = position();
      place(w.roomAnchor!('B04.1.eg-treppe-sued')!);
      rooms.build();
      place(start);
    }
    ctx.player.setStance(crouch ? 'crouch' : 'stand');
    if (escapeRoom) ctx.state.mutable.flags['choice.k3.objekt'] = choice;
    const approachCollapse = (roomId: string) => {
      const roomUnit = fire.units.find((candidate) => candidate.id.endsWith(roomId));
      expect(roomUnit?.collapse).toEqual(expect.any(Number));
      fire.setClock(roomUnit!.collapse! - 0.5);
      updateFire(0);
    };
    if (scenario.clockBefore && scenario.clockBefore !== SOUTH) approachCollapse(scenario.clockBefore);
    if (scenario.clockPast) {
      const [roomId, after] = scenario.clockPast;
      const roomUnit = fire.units.find((candidate) => candidate.id.endsWith(roomId))!;
      fire.setClock(roomUnit.collapse! + after);
      updateFire(0);
    }
    step(DT);

    let detail = '';
    if (!escapeRoom) {
      station(0);
      let waited = false;
      const target = { x: state().objective!.x!, z: state().objective!.z!, room: HALL };
      const climb = walk(target, crouch, () => state().beat === 'k3_4' || interrupted() || afterDelay >= 150, () => {
        if (!waited && room() === GRAND) {
          waited = true;
          station(1);
        }
        watch();
      });
      if (state().beat !== 'k3_4' && !interrupted()) detail = climb.trace;
      if (!detail && !interrupted()) {
        for (let i = 0; i < 500 && !state().meters['k3.wahl']; i++) step(0.1);
        expect(state().meters['k3.wahl']).toBeDefined();
        station(2);
        // Crossing the fuse picks Nichts. Otherwise use the real interaction from its prop.
        if (state().beat === 'k3_4') {
          const spot = rooms.festsaal().spots.find((s) => s.key === choice)!;
          expect(spot, `missing Festsaal prop ${choice}`).toBeDefined();
          place(spot);
          expect(rooms.festsaalTake(choice)).toBe(true);
          step(DT);
        }
        expect(flags()['choice.k3.objekt']).toBe(waits[2] >= 90 ? 'nichts' : choice);
      }
    }

    if (!detail && !interrupted()) {
      if (scenario.clockBefore === SOUTH) approachCollapse(SOUTH);
      station(3);
      let waited = false;
      const gone = walk(exit, crouch, () => advanced() || interrupted() || afterDelay >= 150, () => {
        if (!waited && (room() === SOUTH || room() === 'B04.1.eg-treppe-nord')) {
          waited = true;
          station(4);
        }
        const building = flags()['interior.building'];
        if (!interrupted() && state().beat === 'k3_5' && room()) {
          const north = building === 'KB-B03' || building === 'KB-B04' || building === 'KB-B06';
          const expected = north ? 'Geduckt zur nördlichen Durchfahrt' : 'Südliche Dienertreppe, dann Durchfahrt';
          if (state().objective?.text !== expected) throw new Error(`Escape directions: ${state().objective?.text} in ${room()}`);
        }
        watch();
      });
      if (!advanced() && !interrupted()) detail = gone.trace;
    }

    let outcome = detail || longestBad > 2 || afterDelay > 150 ? 'STUCK' : 'out';
    if (interrupted()) {
      const wasEscaping = state().beat === 'k3_5';
      const savedChoice = flags()['choice.k3.objekt'];
      for (let i = 0; i < 180 && ctx.era.current !== 'today'; i++) step(DT);
      expect(ctx.era.current).toBe('today');
      const includesText = (node: typeof root, text: string): boolean =>
        node.textContent === text || [...node.children].some((child) => includesText(child, text));
      if (wasEscaping) expect(includesText(root, escape.wake!.text!)).toBe(true);
      step(DT);
      expect(state().objective?.text).toContain('Q');
      qPressed = true;
      step(DT);
      qPressed = false;
      step(DT);
      expect(ctx.era.current).toBe('1793-07');
      if (wasEscaping) {
        expect(Math.hypot(ctx.player.position.x - retry.x, ctx.player.position.y - retry.y!, ctx.player.position.z - retry.z)).toBeLessThan(0.1);
        expect(fire.sim!.clock).toBeLessThan(1);
        expect(flags()['choice.k3.objekt']).toBe(savedChoice);
        const again = walk(exit, true, advanced);
        expect(advanced(), again.trace).toBe(true);
        expect(catches).toBe(1);
      } else {
        expect(state().beat).toBe('k3_3');
        expect(fire.sim!.clock).toBeLessThan(1);
        const goal = state().objective!;
        const again = walk({ x: goal.x!, z: goal.z!, room: HALL }, true, () => state().beat === 'k3_4');
        expect(state().beat, again.trace).toBe('k3_4');
        expect(catches).toBe(1);
      }
      if (outcome !== 'STUCK') outcome = 'caught-and-retried';
    }
    w.routeTo = routeTo;
    return { outcome, longestBad: longestBad.toFixed(2), detail, catchAt: interrupted() ? catchAt : '' };
  }
  return { run };
}

it('keeps the burning palace escapable after slow walks and Continue', { timeout: 100_000 }, async () => {
  const game = await session();
  const scenarios: Scenario[] = [true, false].flatMap((crouch) => Array.from({ length: 5 }, (_, stage) =>
    delays.map((delay, index) => {
      const waits: Waits = [0, 0, 0, 0, 0];
      waits[stage] = delay;
      return { label: `D${stage + 1}=${delay}`, waits, crouch, choice: choices[(stage + index) % choices.length]!, reload: index % 2 === 1 };
    })).flat());
  scenarios.push(
    { label: 'late arrival', waits: [105, 0, 0, 0, 0], crouch: true, choice: 'tuergriff', reload: true },
    { label: 'late after choice', waits: [85, 0, 15, 45, 0], crouch: true, choice: 'dukat' },
    { label: 'grand stair collapse boundary', waits: [0, 0, 0, 0, 0], crouch: true, choice: 'nichts', clockBefore: GRAND, reload: true },
    { label: 'south stair collapse boundary', waits: [0, 0, 0, 0, 0], crouch: true, choice: 'dukat', clockBefore: SOUTH, reload: true },
    { label: 'collapsed palace detour', waits: [0, 0, 0, 0, 0], crouch: true, choice: 'uhr', escapeRoom: 'B01.2.og-gardesaal', clockBefore: 'B01.2.og-gardesaal', reload: true },
    { label: 'gallery collapse boundary', waits: [0, 0, 0, 0, 0], crouch: true, choice: 'tuergriff', escapeRoom: GALLERY, clockBefore: 'B04.1.eg-treppe-sued', reload: true },
    { label: 'gallery at 240', waits: [0, 0, 0, 240, 0], crouch: true, choice: 'uhr', escapeRoom: GALLERY, reload: true },
    { label: 'gallery midway', waits: [0, 0, 0, 15, 150], crouch: true, choice: 'nichts', escapeRoom: GALLERY, reload: true },
    { label: 'gallery upright', waits: [0, 0, 0, 0, 45], crouch: false, choice: 'nichts', escapeRoom: GALLERY },
    { label: 'old slot, south stair fallen', waits: [0, 0, 0, 0, 0], crouch: true, choice: 'dukat', escapeRoom: HALL, clockPast: [SOUTH, 30], reload: true },
    { label: 'old slot, gallery stair fallen', waits: [0, 0, 0, 0, 0], crouch: true, choice: 'uhr', escapeRoom: GALLERY, clockPast: ['B04.1.eg-treppe-sued', 10], reload: true },
  );
  const results = scenarios.map((scenario) => {
    try {
      const result = game.run(scenario);
      return { ...scenario, ...result };
    } catch (error) {
      throw new Error(JSON.stringify(scenario), { cause: error });
    }
  });
  console.table(results.map(({ label, crouch, choice, reload, outcome, longestBad, catchAt }) => ({ label, crouch, choice, reload: !!reload, outcome, longestBad, catchAt })));
  expect(results.filter((result) => result.outcome === 'STUCK')).toEqual([]);
});
