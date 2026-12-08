import { PerspectiveCamera } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import k3 from '../content/quests/03-kapitel-3.quests.json';
import k3Story from '../content/story/03-kapitel-3.story.json';
import k4 from '../content/quests/04-kapitel-4.quests.json';
import k1Story from '../content/story/01-kapitel-1.story.json';
import k2Story from '../content/story/02-kapitel-2.story.json';
import k4Story from '../content/story/04-kapitel-4.story.json';
import type { Era } from '../src/core/era';
import { MemoryStorage, SaveManager } from '../src/core/save';
import { GROUND, GROUND_NAMES } from '../src/data/types';
import { PackSim } from '../src/systems/hunt/sim';
import { t } from '../src/i18n';
import { DEFAULT_BINDINGS } from '../src/player/input';
import hunt from '../src/systems/hunt';
import { coatApproach, COAT_REACH, toLocal, toWorld } from '../src/systems/bleiche/layout';
import quests from '../src/systems/quests';
import { createQuestSlice } from '../src/systems/quests/logic';
import { createStorySlice } from '../src/systems/story/engine';
import type { Beat, StoryFile } from '../src/systems/story/types';
import { classAt } from '../src/world/heightfield';
import { authoredMarker, follow as walkMarker, grounds, questMarker, type Spot, within } from './campaign-wayfinding-fixture';

/**
 * A crouched walker reads the patrol chip: while „Schnüffelt · still“ shows (a nose announces or
 * runs its sniff), it keeps still, as the nose asks. Its own planned stops apply otherwise.
 */
const follow: typeof walkMarker = (w, from, goal, arrival, onStep, avoid, options = {}) => {
  if (!options.crouch) return walkMarker(w, from, goal, arrival, onStep, avoid, options);
  const planned = options.stop;
  const sniffing = () => (window.kq?.hunt?.sim()?.sniffLeft ?? 0) > 0;
  const stop = {
    get at() { return sniffing() ? 0 : planned?.at ?? Infinity; },
    get seconds() { return sniffing() ? Infinity : planned?.seconds ?? 0; },
  };
  return walkMarker(w, from, goal, arrival, onStep, avoid, { ...options, stop });
};
import { explorationSession } from './exploration-fixture';
import { loadWorldData } from './world-data';

function activeHunt(era: Era, extraSet?: string, withInteriors = true) {
  const { element } = explorationSession();
  // Only the HUD presentation is stubbed. Hunt and quest events, lead selection and movement are live.
  vi.stubGlobal('document', {
    ...document,
    body: element(),
    createElement: (tag: string) => Object.assign(element(), { querySelector: () => null }, tag === 'template' ? { content: { firstElementChild: element() } } : tag === 'canvas' ? { getContext: () => null } : {}),
    querySelectorAll: () => [],
  });
  vi.stubGlobal('CSS', { escape: (s: string) => s });
  const w = grounds(era, false, extraSet, withInteriors);
  const ctx = w.interiorContext;
  const terrain = loadWorldData();
  const ground = (x: number, z: number) => classAt(terrain.grid, terrain.ground, x, z);
  Object.assign(w, {
    bounds: () => w.heightfield.bounds,
    look: { snow: 0 },
    coverAt: (x: number, z: number) => ground(x, z) === GROUND.forest ? 1 : 0,
    surfaceAt: (x: number, z: number) => era === 'today' && terrain.pathAt(x, z) > 0.3
      ? 'gravel' : GROUND_NAMES[ground(x, z)] ?? 'meadow',
  });
  const loop = { tick: 0, time: 0 };
  Object.assign(ctx, {
    t, save: new SaveManager(ctx.state, new MemoryStorage(), ctx.events), loop, camera: new PerspectiveCamera(), pause: { paused: false, reasons: new Set() },
    systems: { get: (id: string) => id === 'story' }, audio: { bus: () => null, noise: () => null },
  });
  Object.assign(ctx.data, { paths: terrain.graph });
  Object.assign(ctx.settings.state, { subtitles: false, soundIndicators: false });
  Object.assign(ctx.post.uniforms, { uDesaturate: { value: 0 } });
  Object.assign(ctx.input, { bindings: DEFAULT_BINDINGS, touchMode: false });
  Object.assign(ctx.content, { speakers: new Map() });
  Object.assign(ctx.ui, { layer: element, modals: { count: 0 }, feedback: vi.fn() });
  const hud = ctx.ui.hud;
  let marker: (Spot & { label: string }) | null = null;
  Object.assign(hud, {
    waymark: { el: element(), set: (spec: typeof marker) => { marker = spec; }, frame() {} },
    noticeDock: element(), questBannerDock: element(), stack() {}, dock() {}, setMarker() {},
    busy() {}, acting: () => false, questBannerVisible() {},
  });
  Object.assign(ctx.ui.cards, { claim: () => false, release() {}, soft() {} });
  hunt.init(ctx);
  hunt.update(0);
  let catchAt: Spot | null = null;
  const goalEvent = vi.fn();
  ctx.events.on('hunt:catch-start', () => { catchAt = { x: ctx.player.position.x, z: ctx.player.position.z }; });
  ctx.events.on('hunt:goal', goalEvent);
  const step = () => {
    loop.time += 1 / 60;
    loop.tick++;
    hunt.update(1 / 60);
  };
  return { w, ctx, step, marker: () => marker, caught: () => catchAt, goalEvent };
}

function authoredPack(beat: Beat) {
  const pack = beat.on?.flatMap((r) => r.do).find((a) => a.do === 'threat' && a.kind === 'pack' && a.active);
  if (pack?.do !== 'threat') throw new Error(`Missing pack in ${beat.id}`);
  return pack;
}

describe('campaign markers with the active hunt', () => {
  afterEach(() => {
    hunt.dispose();
    quests.dispose();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    ...[0, 3, 54].map((at) => ({ crouch: true, marked: true, at })),
    { crouch: false, marked: true, at: 0 },
    { crouch: false, marked: false, at: 0 },
  ])('runs the live frost patrol (crouch $crouch, marked route $marked, pause at $at s)', ({ crouch, marked, at }) => {
    const { w, ctx, step, caught, marker } = activeHunt('1793-02', 'apfelallee');
    const beat = (k2Story as StoryFile).beats.find((b) => b.id === 'k2_2')!;
    const goal = { ...authoredMarker(beat, 'k2.leise', 'k2'), r: 7 };
    const pack = authoredPack(beat);
    const start = { x: 1513, z: -533 }; // outer edge of the approach reaction, coming from the Parkzaun
    ctx.state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: beat.id,
      objective: { id: 'k2.leise', text: 'Zur Hecke', x: goal.x, z: goal.z } };
    quests.init(ctx);
    const found = vi.fn();
    ctx.events.on('hunt:alert', (event) => {
      if (event.state === 'chasing') found();
    });
    const update = vi.spyOn(PackSim.prototype, 'update');
    let clearance = Infinity;
    let t = 0;
    const result = follow(w, start, goal, undefined, (player) => {
      t++;
      if (t === 60 * pack.delay!) {
        expect(player.stats.lanternLit).toBe(false);
        ctx.events.emit('threat:configure', pack);
      }
      step();
      const sim = update.mock.contexts.at(-1) as PackSim | undefined;
      if (sim && sim.calmT === 0) for (const hound of sim.hounds) {
        // The nose deliberately comes within sniffing distance of the marker.
        if (crouch && hound.idx === sim.opt.nose?.hound) continue;
        const distance = Math.hypot(hound.x - player.position.x, hound.z - player.position.z);
        clearance = Math.min(clearance, distance - sim.opt.sight);
      }
    }, undefined, {
      crouch,
      movementEvents: ctx.events,
      // Allow time to read at the start, or pause near the last turn.
      stop: crouch && at > 0 ? { at, seconds: 8 } : !marked ? { at: 8, seconds: 12 } : undefined,
      interrupted: () => !!caught(),
      lead: () => {
        if (!marked) return { point: goal, kind: 'goal' };
        quests.frame(0.1);
        const point = marker()!;
        return { point, kind: within(point, goal, 0.01) ? 'goal' : 'waypoint' };
      },
    });
    if (marked) {
      expect(caught(), result.trace).toBeNull();
      expect(result.reached && result.valid, result.trace).toBe(true);
      if (crouch) {
        expect(found).not.toHaveBeenCalled();
        // Clear even the full calm sight range before stance and darkness reduce it.
        expect(clearance, result.trace).toBeGreaterThanOrEqual(0);
      }
    } else {
      expect(found).toHaveBeenCalled();
      expect(caught(), result.trace).not.toBeNull();
    }
  }, 15_000);

  it('leads to the coat behind the second Bleiche line without crossing Liese’s watch circle', () => {
    const { w, ctx, marker } = activeHunt('1789', 'bleiche');
    const goal = { ...COAT_REACH, r: 1.4 };
    ctx.state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0b',
      objective: { id: 'k1.rock', text: 'Kaspars Rock holen', x: goal.x, z: goal.z } };
    ctx.state.mutable.systems.quests = { ...createQuestSlice(), tracked: ['q.k1.kleider'], quests: {
      'q.k1.kleider': { state: 'active', counts: {}, t: 0 },
    } };
    quests.init(ctx);
    // Approach the actual waypoint in small stops, as a marker follower might do.
    const behind = coatApproach(...toWorld(6.8, 0))!;
    const [u, w0] = toLocal(behind.x, behind.z);
    for (let short = 2; short >= -1; short -= 0.25) {
      const [standX, standZ] = toWorld(u, w0 + short);
      ctx.player.teleport(standX, standZ);
      ctx.player.update(1 / 60);
      quests.frame(0.1);
      const point = marker()!;
      expect(within(point, goal, 0.01), `stopped ${short} m short at ${JSON.stringify(point)}`).toBe(short <= 1);
    }

    const start = { x: 1035.7, z: -855.1 }; // path from the spring down to the Bleiche
    let clearance = Infinity;
    let passedOutside = false;
    const run = follow(w, start, goal, undefined, ({ position: p }) => {
      clearance = Math.min(clearance, Math.hypot(p.x - 1003.6, p.z + 875.7));
      const [u, w] = toLocal(p.x, p.z);
      if (u > 5.6 && w < -1.7) passedOutside = true;
    }, undefined, {
      lead: () => {
        quests.frame(0.1);
        const point = marker()!;
        return { point, kind: within(point, goal, 0.01) ? 'goal' : 'waypoint' };
      },
    });
    expect(run.reached && run.valid, run.trace).toBe(true);
    expect(clearance, run.trace).toBeGreaterThan(3.6);
    expect(passedOutside, run.trace).toBe(true);
  }, 15_000);

  it.each([
    { crouch: false, x: 1852, z: 248, wait: 10, at: 0 },
    { crouch: true, x: 1852, z: 248, wait: 10, at: 0 },
    { crouch: true, x: 1846, z: 236, wait: 0, at: 0 },
    { crouch: true, x: 1838, z: 240, wait: 0, at: 0 },
    { crouch: true, x: 1858, z: 242, wait: 0, at: 0 },
    { crouch: true, x: 1852, z: 248, wait: 12, at: 0 },
    { crouch: true, x: 1852, z: 248, wait: 8, at: 20 },
    { crouch: true, x: 1852, z: 248, wait: 24, at: 0 },
    { crouch: true, x: 1846, z: 264, wait: 24, at: 0 },
    // a pause after the last Irrlicht at the east shore (review of TASK-240: a hound off its beat)
    { crouch: true, x: 1858, z: 242, wait: 15, at: 0 },
    { crouch: true, x: 1858, z: 242, wait: 40, at: 0 },
    { crouch: false, x: 1852, z: 248, wait: 0, at: 0 },
  ])('follows Karlslust from $x/$z (crouch $crouch, wait $wait s at $at s)', ({ crouch, x, z, wait, at }) => {
    const { w, ctx, step, caught, marker } = activeHunt('1789', undefined, false);
    const beat = (k1Story as StoryFile).beats.find((b) => b.id === 'k1_11')!;
    const goal = { ...authoredMarker(beat, 'k1.rondell', 'k1'), r: 12 };
    const pack = authoredPack(beat);
    const start = { x, z }; // the last will-o'-the-wisps at the Schwanenweiher
    ctx.state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: beat.id,
      objective: { id: 'k1.rondell', text: 'Zum Rondell', x: goal.x, z: goal.z } };
    quests.init(ctx);
    const chasing = vi.fn();
    ctx.events.on('hunt:alert', (event) => {
      if (event.state === 'chasing') chasing();
    });
    let ticks = 0;
    let chasedDuringOpening = false;
    const run = follow(w, start, goal, undefined, (player) => {
      ++ticks;
      player.stats.lanternLit = !crouch;
      if (ticks === 60 * pack.delay!) ctx.events.emit('threat:configure', pack);
      step();
      chasedDuringOpening ||= ticks <= wait * 60 && chasing.mock.calls.length > 0;
    }, undefined, {
      crouch,
      movementEvents: ctx.events,
      stop: wait ? { at, seconds: wait } : undefined,
      interrupted: () => !!caught(),
      lead: () => {
        quests.frame(0.1);
        const point = marker()!;
        return { point, kind: within(point, goal, 0.01) ? 'goal' : 'waypoint' };
      },
    });
    expect(chasedDuringOpening, run.trace).toBe(false);
    if (crouch) {
      expect(caught(), run.trace).toBeNull();
      expect(run.reached && run.valid, run.trace).toBe(true);
    } else {
      expect(chasing, run.trace).toHaveBeenCalled();
      expect(caught(), run.trace).not.toBeNull();
    }
  }, 60_000);

  it.each([false, true])('follows the Rondell story lead with earlier quest steps open (touch %s)', (touchMode) => {
    const { w, ctx, marker } = activeHunt('1789', undefined, false);
    ctx.input.touchMode = touchMode;
    const beat = (k1Story as StoryFile).beats.find((b) => b.id === 'k1_11')!;
    const goal = authoredMarker(beat, 'k1.rondell', 'k1');
    const objective = beat.on!.flatMap((reaction) => reaction.do).find((action) => action.do === 'objective' && action.id === 'k1.rondell');
    if (objective?.do !== 'objective') throw new Error('Missing Rondell objective');
    ctx.state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: beat.id,
      objective: { id: objective.id, text: objective.text!, x: goal.x, z: goal.z } };
    const id = 'q.k1.karlslust';
    ctx.state.mutable.systems.quests = { ...createQuestSlice(), tracked: [id], quests: {
      [id]: { state: 'active', counts: { terrasse: 1, lichter: 5 }, t: 0 },
    } };
    quests.init(ctx);
    const run = follow(w, { x: 1852, z: 248 }, goal, undefined, undefined, undefined, {
      crouch: true,
      lead: () => {
        quests.frame(0.1);
        expect(ctx.ui.hud.questLead?.destination).toMatchObject({ x: goal.x, z: goal.z });
        const point = marker()!;
        return { point, kind: within(point, goal, 0.01) ? 'goal' : 'waypoint' };
      },
    });
    expect(run.reached && run.valid, run.trace).toBe(true);
  }, 60_000);

  it.each([false, true])('lets an upright Karlslust walker freeze at each growl (lantern %s)', (lit) => {
    const { w, ctx, step, caught, marker } = activeHunt('1789');
    const beat = (k1Story as StoryFile).beats.find((b) => b.id === 'k1_11')!;
    const goal = { ...authoredMarker(beat, 'k1.rondell', 'k1'), r: 12 };
    const pack = authoredPack(beat);
    ctx.state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: beat.id,
      objective: { id: 'k1.rondell', text: 'Zum Rondell', x: goal.x, z: goal.z } };
    quests.init(ctx);
    let state = 'calm';
    let eye = 0;
    let growls = 0;
    let chased = false;
    let ticks = 0;
    ctx.events.on('hunt:alert', (event) => {
      eye = event.level;
      if (event.state === state) return;
      state = event.state;
      if (state === 'suspicious') growls++;
      if (state === 'chasing') chased = true;
    });
    // Stop at every growl and walk on once the eye has closed (the hounds have settled and turned away).
    const stop = { at: Infinity, seconds: 0 };
    const run = follow(w, { x: 1852, z: 248 }, goal, undefined, (player) => {
      ++ticks;
      player.stats.lanternLit = lit;
      if (ticks === 60 * pack.delay!) ctx.events.emit('threat:configure', pack);
      step();
      const hold = growls > 0 && (state !== 'calm' || eye > 0);
      if (hold && stop.at === Infinity) Object.assign(stop, { at: ticks / 60, seconds: Infinity });
      if (!hold) Object.assign(stop, { at: Infinity, seconds: 0 });
    }, undefined, {
      movementEvents: ctx.events,
      stop,
      interrupted: () => !!caught(),
      lead: () => {
        quests.frame(0.1);
        const point = marker()!;
        return { point, kind: within(point, goal, 0.01) ? 'goal' : 'waypoint' };
      },
    });
    // The upright walk down the marked route is noticed and warned.
    expect(growls, run.trace).toBeGreaterThan(0);
    if (lit) {
      // A lit lantern is a beacon: standing still does not hide it.
      expect(chased, run.trace).toBe(true);
      expect(caught(), run.trace).not.toBeNull();
    } else {
      expect(chased, run.trace).toBe(false);
      expect(caught(), run.trace).toBeNull();
      expect(run.reached && run.valid, run.trace).toBe(true);
    }
  }, 30_000);

  // July daytime patrols (round 21 review). The real Player follows the live quest marker at 60 Hz
  // and computes its own speed, noise and visibility; the lantern stays out (it is day). Each way
  // of playing reacts to the hunt's own alert events like a player watching the eye.
  const julyWays = {
    'sneaks crouched': { crouch: true, react: 'none' },
    'walks upright and ignores the growl': { crouch: false, react: 'none' },
    'crouches at the growl': { crouch: false, react: 'crouch' },
    'stops at the growl until the eye closes': { crouch: false, react: 'stop' },
  } as const;
  const julyPatrols = [
    { beatId: 'k3_6', from: { x: 1300, z: -1170 }, quest: 'q.k3.festsaal', goalId: 'pforte', counts: { saal: 1, wahl: 1, hinaus: 1 } as Record<string, number> },
    { beatId: 'k3_7', from: { x: 1270, z: -1293 }, quest: 'q.k3.hunde', goalId: 'streuner', counts: {} as Record<string, number> },
  ];
  it.each(julyPatrols.flatMap((leg) => (Object.keys(julyWays) as (keyof typeof julyWays)[]).map((way) => ({ ...leg, way }))))(
    'plays the $beatId patrol on the marked route: $way', ({ beatId, from, quest, goalId, counts, way }) => {
      const beat = (k3Story as StoryFile).beats.find((b) => b.id === beatId)!;
      const pack = authoredPack(beat);
      const goal = questMarker(k3, quest, goalId);
      const { crouch, react } = julyWays[way];
      const results = { runs: 0, reached: 0, warned: 0, chased: 0, caught: 0, stranded: 0, growls: 0 };
      // The full matrix (5 starts × 3 arrival waits) runs with KQ_R21_REPORT=1; the gate runs a subset
      // under the same assertions.
      const full = process.env.KQ_R21_REPORT === '1';
      const runs = full ? [-2, -1, 0, 1, 2].flatMap((dx) => [0, 6, 12].map((wait) => ({ dx, wait }))) : [{ dx: -2, wait: 0 }, { dx: 0, wait: 6 }, { dx: 2, wait: 12 }];
      for (const { dx, wait } of runs) {
        const { w, ctx, step, caught, marker } = activeHunt('1793-07');
        ctx.state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: beatId };
        ctx.state.mutable.systems.quests = { ...createQuestSlice(), tracked: [quest], quests: {
          [quest]: { state: 'active', counts, t: 0 },
        } };
        quests.init(ctx);
        const start = { x: from.x + dx, z: from.z };
        // k3_6 arms the pack two seconds into the beat; k3_7 when the player leaves the gate (22 m)
        const armed = (t: number, at: { x: number; z: number }) => beatId === 'k3_6' ? t >= pack.delay! : !within(at, from, 22);
        let spawned = false;
        let state = 'calm';
        let eye = 0;
        let growls = 0;
        let chased = false;
        let ticks = 0;
        ctx.events.on('hunt:alert', (event) => {
          eye = event.level;
          if (event.state === state) return;
          state = event.state;
          if (state === 'suspicious') growls++;
          if (state === 'chasing') chased = true;
        });
        // the arrival wait: standing at the start (k3_6) or 14 s into the walk (k3_7)
        const arrival = beatId === 'k3_6' ? 0 : 14;
        const stop = { at: wait ? arrival : Infinity, seconds: wait };
        const run = follow(w, start, goal, undefined, (player) => {
          ++ticks;
          player.stats.lanternLit = false;
          if (!spawned && armed(ticks / 60, player.position)) {
            spawned = true;
            ctx.events.emit('threat:configure', pack);
          }
          if (react === 'crouch' && growls > 0 && player.stance !== 'crouch') player.setStance('crouch');
          step();
          if (react === 'stop' && ticks > (arrival + wait) * 60) {
            const hold = growls > 0 && (state !== 'calm' || eye > 0);
            if (hold && stop.at === Infinity) Object.assign(stop, { at: ticks / 60, seconds: Infinity });
            if (!hold) Object.assign(stop, { at: Infinity, seconds: 0 });
          }
        }, undefined, {
          crouch, movementEvents: ctx.events, stop,
          interrupted: () => !!caught() || ticks > 200 * 60,
          lead: () => {
            quests.frame(0.1);
            const point = marker()!;
            return { point, kind: within(point, goal, 0.01) ? 'goal' : 'waypoint' };
          },
        });
        results.runs++;
        results.reached += Number(run.reached && !caught());
        results.warned += Number(growls > 0);
        results.chased += Number(chased);
        results.caught += Number(!!caught());
        results.stranded += Number(!run.reached && !caught());
        results.growls = Math.max(results.growls, growls);
        hunt.dispose();
        quests.dispose();
      }
      if (process.env.KQ_R21_REPORT) console.log({ beatId, way, ...results });
      const detail = JSON.stringify(results);
      // nobody ends between the gate and the hounds: every run arrives or is caught
      expect(results.stranded, detail).toBe(0);
      if (way === 'walks upright and ignores the growl') {
        // noticed most of the time, and whoever walks on after the growl is caught
        expect(results.warned, detail).toBeGreaterThan(results.runs / 2);
        expect(results.caught, detail).toBe(results.warned);
      } else {
        // sneaking, crouching at the growl and freezing until the eye closes all get through
        expect(results.caught, detail).toBe(0);
      }
    }, 300_000,
  );

  it.each(['k3_6', 'k3_7'])('keeps every %s hound on its beat, clear of walls and water', (beatId) => {
    const { w, ctx, step } = activeHunt('1793-07');
    const beat = (k3Story as StoryFile).beats.find((b) => b.id === beatId)!;
    const pack = authoredPack(beat);
    const beats = pack.beats!;
    expect(beats, 'authored sentry beats').toHaveLength(3);
    const update = vi.spyOn(PackSim.prototype, 'update');
    const offBeat = (h: { x: number; z: number }, b: (typeof beats)[number]) => {
      const vx = b.b.x - b.a.x;
      const vz = b.b.z - b.a.z;
      const t = Math.max(0, Math.min(1, ((h.x - b.a.x) * vx + (h.z - b.a.z) * vz) / (vx * vx + vz * vz)));
      return Math.hypot(b.a.x + t * vx - h.x, b.a.z + t * vz - h.z);
    };
    let ticks = 0;
    let worst = 0;
    const turns = [0, 0, 0];
    const lastTarget: (string | undefined)[] = [];
    const ends = beats.flatMap((b) => [b.a, b.b]);
    if (beatId === 'k3_6') {
      // The walk past the rotunda's east side (the k3 e2e line) is a fair crouched way through:
      // no beat end within 10 m of it (crouched sight is about 9.5 m). A near end 6 m off it caught
      // the crouched e2e walker while it waited for the hounds to turn away.
      const line = [{ x: 1290, z: -1180 }, { x: 1293, z: -1226 }, { x: 1291, z: -1238 }];
      for (const end of ends) for (let i = 1; i < line.length; i++) {
        expect(offBeat(end, { a: line[i - 1]!, b: line[i]! }), `beat end ${end.x}/${end.z}`).toBeGreaterThanOrEqual(10);
      }
    }
    if (beatId === 'k3_7') {
      // Hanne's jaguar is calmed with a lit lantern inside its area: no hound may patrol there
      // (the Zwinger beats once ran straight through it and caught every jaguar run).
      const area = k3.quests.find((q) => q.id === 'q.k3.jaguar')!.objectives[0]!.where as { x: number; z: number; r: number };
      for (const end of ends) {
        expect(Math.hypot(end.x - area.x, end.z - area.z), `beat end ${end.x}/${end.z}`).toBeGreaterThan(area.r);
      }
    }
    // the player waits far away (the palace terrace or the gate)
    const away = beatId === 'k3_6' ? { x: 1290, z: -1150 } : { x: 1270, z: -1300 };
    follow(w, away, { x: away.x + 50, z: away.z, r: 1 }, undefined, () => {
      ++ticks;
      if (ticks === 60) ctx.events.emit('threat:configure', pack);
      step();
      const sim = update.mock.contexts.at(-1) as PackSim | undefined;
      if (!sim) return;
      if (ticks === 61) for (const end of ends) {
        expect(sim.isWater(end.x, end.z), `${end.x}/${end.z} water`).toBe(false);
        expect(w.collider.hits(end.x, end.z, 0.6, w.heightAt(end.x, end.z)), `${end.x}/${end.z} wall`).toBe(false);
      }
      if (ticks < 60 * 25) return;
      expect(sim.state).toBe('calm');
      sim.hounds.forEach((h, i) => {
        worst = Math.max(worst, offBeat(h, beats[i % beats.length]!));
        const key = h.target ? `${h.target.x}/${h.target.z}` : undefined;
        if (key && lastTarget[i] !== undefined && key !== lastTarget[i]) turns[i]!++;
        if (key) lastTarget[i] = key;
      });
    }, undefined, { stop: { at: 0, seconds: 240 } });
    expect(worst).toBeLessThan(2);
    // every sentry keeps turning at both ends (a hound pinned against a wall never turns)
    turns.forEach((n, i) => expect(n, `hound ${i}`).toBeGreaterThan(6));
  }, 30_000);

  it('keeps every Karlslust hound on its dry beat while nobody comes near (TASK-240 review)', () => {
    const { w, ctx, step } = activeHunt('1789');
    const beat = (k1Story as StoryFile).beats.find((b) => b.id === 'k1_11')!;
    const pack = authoredPack(beat);
    const beats = pack.beats!;
    const update = vi.spyOn(PackSim.prototype, 'update');
    // A beat end in the water is never reached: the hound slid along the shore toward the marked route.
    const offBeat = (h: { x: number; z: number }, b: (typeof beats)[number]) => {
      const vx = b.b.x - b.a.x;
      const vz = b.b.z - b.a.z;
      const t = Math.max(0, Math.min(1, ((h.x - b.a.x) * vx + (h.z - b.a.z) * vz) / (vx * vx + vz * vz)));
      return Math.hypot(b.a.x + t * vx - h.x, b.a.z + t * vz - h.z);
    };
    let ticks = 0;
    let worst = 0;
    const turns = new Map<number, number>();
    follow(w, { x: 1790, z: 380 }, { x: 1700, z: 450, r: 1 }, undefined, () => {
      ++ticks;
      if (ticks === 60) ctx.events.emit('threat:configure', pack);
      step();
      const sim = update.mock.contexts.at(-1) as PackSim | undefined;
      if (!sim) return;
      if (ticks === 61) for (const b of beats) for (const end of [b.a, b.b]) expect(sim.isWater(end.x, end.z), `${end.x}/${end.z}`).toBe(false);
      // after the walk from the spawn point onto the beats
      if (ticks < 60 * 25) return;
      expect(sim.state).toBe('calm');
      sim.hounds.forEach((h, i) => {
        worst = Math.max(worst, offBeat(h, beats[i % beats.length]!));
        const key = h.target ? Math.round(h.target.x * 1000 + h.target.z) : 0;
        if (turns.get(i * 1e7) !== key) turns.set(i, (turns.get(i) ?? 0) + 1);
        turns.set(i * 1e7, key);
      });
    }, undefined, { stop: { at: 0, seconds: 240 } });
    expect(worst).toBeLessThan(3);
    // every sentry keeps turning at both ends
    for (let i = 0; i < 3; i++) expect(turns.get(i) ?? 0, `hound ${i}`).toBeGreaterThan(6);
  }, 30_000);

  it.each([
    { story: k1Story, beatId: 'k1_14', era: '1789' as const, from: { x: 1811, z: 363 }, markers: ['k1_14.damals'] },
    { story: k1Story, beatId: 'k1_14c', era: '1789' as const, from: { x: 1810, z: 274 }, markers: ['k1_14c.damals'] },
    { story: k2Story, beatId: 'k2_10', era: '1793-02' as const, from: { x: 1222, z: -1118 }, markers: ['k2_10-horn', 'k2_10-terrasse', 'k2_10-ost', 'k2_10-w4', 'k2_10-hang-ost', 'k2_10-hang'] },
  ].flatMap((chase) => [true, false].map((sprint) => ({ ...chase, sprint }))))('follows the chase markers during $beatId (sprint $sprint)', ({ story, beatId, era, from, markers, sprint }) => {
    const { w, ctx, step, caught, goalEvent } = activeHunt(era);
    const beat = (story as StoryFile).beats.find((b) => b.id === beatId)!;
    const pack = authoredPack(beat);
    const dieEnge = beatId === 'k1_14';
    const goal = dieEnge ? { ...authoredMarker(beat, 'k1.flucht', 'k1'), r: 9 } : { ...pack.target!, r: pack.goalRadius! };
    const slice = { ...createStorySlice(), active: true, chapter: story.chapter, beat: beatId };
    ctx.state.mutable.systems.story = slice;
    quests.init(ctx);
    const goals = markers.map((id, i) => {
      const a = beat.on?.find((reaction) => reaction.id === id)?.do.find((action) => action.do === 'objective');
      if (a?.do !== 'objective') throw new Error(`Missing chase marker ${id}`);
      return { x: a.x!, z: a.z!, text: a.text!, id: a.id, r: (beatId === 'k2_10' ? [16, 14, 24, 9, 22, 25][i] : goal.r)! };
    });
    let leg = 0;
    let closest = Infinity;
    const k2 = beatId === 'k2_10';
    const horns: { t: number; signal: string }[] = [];
    const cues: number[] = [];
    const pressure: { at: number; closest: number }[] = [];
    let bites = 0;
    if (k2) {
      ctx.events.on('hunt:horn', ({ signal }) => {
        horns.push({ t: ctx.loop.time, signal });
        cues.push(ctx.loop.time);
      });
      ctx.events.on('hunt:pressure', ({ close }) => {
        cues.push(ctx.loop.time);
        if (close) pressure.push({ at: ctx.loop.time, closest: Infinity });
      });
      ctx.events.on('hunt:bite', () => bites++);
    }
    const walk = follow(w, from, goal, dieEnge ? undefined : () => goalEvent.mock.calls.length > 0, (player) => {
      step();
      if (k2 && ctx.loop.tick % 6 === 0) {
        for (const agent of window.kq?.hunt?.state()?.agents ?? []) {
          if (agent.kind !== 'hound') continue;
          const distance = Math.hypot(agent.x - player.position.x, agent.z - player.position.z);
          closest = Math.min(closest, distance);
          const reaction = pressure.at(-1);
          if (reaction && ctx.loop.time - reaction.at <= 12) reaction.closest = Math.min(reaction.closest, distance);
        }
      }
    }, undefined, {
      sprint,
      stop: sprint || k2 ? undefined : { at: 4, seconds: 20 },
      begin: () => {
        ctx.events.emit('threat:configure', pack);
        if (k2) window.kq?.lantern?.toggle(true);
      },
      lead: () => {
        const p = ctx.player.position;
        const at = goals[leg]!;
        if (leg < goals.length - 1 && within(p, at, at.r)) {
          leg++;
          if (leg === 3 && k2) ctx.events.emit('story:cue', { id: 'hunt:hold', data: { seconds: 8 } });
        }
        slice.objective = goals[leg]!;
        quests.frame(0.1);
        const point = ctx.ui.hud.questLead!.target!;
        return { point, kind: within(point, goal, 0.01) ? 'goal' : 'waypoint' };
      },
      segment: () => leg,
      interrupted: () => !!caught() || goalEvent.mock.calls.length > 0,
    });
    if (k2 && process.env.KQ_R18_REPORT) console.log({ sprint, seconds: walk.seconds, closest, pressure, bites, horns, cues });
    if (k2) {
      expect(horns[0]?.signal).toBe('search');
      expect(horns.at(-1)?.signal).toBe('call-off');
      const warnings = horns.slice(0, -1);
      expect(warnings.every((horn, i) => i === 0 || horn.t - warnings[i - 1]!.t >= 4.9), JSON.stringify(horns)).toBe(true);
      expect(cues.every((time, i) => i === 0 || time - cues[i - 1]! <= 20), JSON.stringify(cues)).toBe(true);
      expect(pressure).toHaveLength(3);
      expect(pressure.filter((pass) => pass.closest < 8)).toHaveLength(sprint ? 2 : 3);
      expect(bites).toBeLessThan(pack.maxBites!);
      expect(closest).toBeLessThan(8);
    }
    expect(caught(), walk.trace).toBeNull();
    expect(walk.valid, walk.trace).toBe(true);
    expect(leg).toBe(goals.length - 1);
    if (dieEnge) {
      expect(walk.reached, walk.trace).toBe(true);
      expect(goalEvent).not.toHaveBeenCalled();
    } else expect(goalEvent).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ mode: 'parforce' }));
  }, 15_000);

  it('still catches when a player stops for longer than the chase gives room', () => {
    const { w, ctx, step, caught } = activeHunt('1789');
    const beat = (k1Story as StoryFile).beats.find((b) => b.id === 'k1_14c')!;
    const pack = authoredPack(beat);
    const goal = { ...pack.target!, r: pack.goalRadius! };
    ctx.state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: beat.id,
      objective: { id: 'k1.wasser', text: 'Zum Wasser', x: goal.x, z: goal.z } };
    quests.init(ctx);
    const walk = follow(w, { x: 1810, z: 274 }, goal, undefined, step, undefined, {
      stop: { at: 4, seconds: 40 },
      begin: () => ctx.events.emit('threat:configure', pack),
      lead: () => {
        quests.frame(0.1);
        return { point: ctx.ui.hud.questLead!.target!, kind: 'waypoint' };
      },
      interrupted: () => !!caught(),
    });
    expect(caught(), walk.trace).not.toBeNull();
    expect(walk.seconds).toBeGreaterThan(24);
  }, 15_000);

  function driveScenario() {
    const { w, ctx, step, marker, caught, goalEvent } = activeHunt('today');
    const goal = questMarker(k4, 'q.k4.standpunkt', 'treiben');
    const pack = authoredPack((k4Story as StoryFile).beats.find((b) => b.id === 'k4_9')!);
    ctx.state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_9' };
    ctx.state.mutable.systems.quests = { ...createQuestSlice(), tracked: ['q.k4.standpunkt'], quests: {
      'q.k4.standpunkt': { state: 'active', counts: { brunnen: 1, echo: 1 }, t: 0 },
    } };
    quests.init(ctx);
    return { w, ctx, step, marker, caught, goalEvent, pack, goal };
  }

  it('explains an attempted shortcut before the soft catch and follows the route after retry', () => {
    const { w, ctx, step, marker, caught, goalEvent, pack, goal } = driveScenario();
    const wake = (k4Story as StoryFile).beats.find((b) => b.id === 'k4_9')!.wake!;
    const homed = vi.fn();
    ctx.events.on('player:caught', homed);
    const shortcut = follow(w, wake, goal, undefined, step, undefined, {
      sprint: true,
      begin: () => ctx.events.emit('threat:configure', pack),
      interrupted: () => !!caught(),
    });
    expect(caught(), shortcut.trace).not.toBeNull();
    expect(ctx.ui.feedback).toHaveBeenCalledExactlyOnceWith(
      'Die Meute sperrt die Abkürzung. Geh zum markierten Wegpunkt.', 3600);
    for (let i = 0; i < 180; i++) step();
    expect(homed).toHaveBeenCalledExactlyOnceWith({ by: 'pack', soft: true });
    expect(ctx.state.state.systems.hunt?.pack).toBeNull();

    const retry = follow(w, wake, goal, undefined, step, undefined, {
      begin: () => ctx.events.emit('threat:configure', pack),
      lead: () => {
        quests.frame(0.1);
        const point = marker()!;
        return { point, kind: within(point, goal, 0.01) ? 'goal' : 'waypoint' };
      },
    });
    expect(retry.reached && retry.valid, retry.trace).toBe(true);
    expect(homed).toHaveBeenCalledTimes(1);
    expect(goalEvent).toHaveBeenCalledTimes(1);
  }, 15_000);

  it.each([
    { savedAt: { x: 1268, z: -1484 }, via: 1 },
    { savedAt: { x: 1203, z: -1546 }, via: null },
  ])('continues a partially completed drive from an unchanged pack snapshot (via $via)', ({ savedAt, via }) => {
    const { w, ctx, step, marker, caught, goalEvent, pack, goal } = driveScenario();
    ctx.events.on('save:loaded', () => ctx.player.readState(ctx.state.state.player));
    const walk = follow(w, savedAt, goal, undefined, step, undefined, {
      begin: () => {
        ctx.events.emit('threat:configure', pack);
        const snapshot = structuredClone(ctx.state.state.systems.hunt?.pack);
        ctx.player.writeState(ctx.state.mutable.player);
        expect(ctx.save.save('mid-drive')).toBe(true);
        ctx.player.teleport(1383, -1477);
        expect(ctx.save.load('mid-drive')).toBe(true);
        step();
        expect(ctx.state.state.systems.hunt?.pack).toEqual(snapshot);
        expect(ctx.player.position).toMatchObject(savedAt);
        if (via === null) expect(ctx.huntDriveWaypoint?.()).toBeNull();
        else expect(ctx.huntDriveWaypoint?.()).toMatchObject(pack.via![via]!);
      },
      lead: () => {
        quests.frame(0.1);
        return { point: marker()!, kind: 'waypoint' };
      },
      interrupted: () => !!caught(),
    });
    expect(caught()).toBeNull();
    expect(walk.reached && walk.valid, walk.trace).toBe(true);
    expect(goalEvent).toHaveBeenCalledTimes(1);
  }, 15_000);

  it.each([false, true])('follows the present-day drive without retreat or a catch (sprint %s)', (sprint) => {
    const { w, ctx, step, marker, caught, goalEvent, pack, goal } = driveScenario();
    const from = { x: 1387, z: -1479 };
    const waypoints = [...pack.via!, goal];
    const heads: Spot[] = [];
    let remaining = Infinity;
    let biggestRetreat = 0;
    const walk = follow(w, from, goal, undefined, (p) => {
      step();
      if (caught()) return;
      const waypoint = ctx.huntDriveWaypoint?.() ?? goal;
      const index = waypoints.findIndex((at) => within(at, waypoint, 0.01));
      const length = Math.hypot(p.position.x - waypoint.x, p.position.z - waypoint.z) +
        waypoints.slice(index + 1).reduce((sum, at, i) => {
          const before = waypoints[index + i]!;
          return sum + Math.hypot(at.x - before.x, at.z - before.z);
        }, 0);
      biggestRetreat = Math.max(biggestRetreat, length - remaining);
      remaining = length;
    }, undefined, {
      sprint,
      stop: sprint ? undefined : { at: 32, seconds: 20 },
      begin: () => ctx.events.emit('threat:configure', pack),
      lead: () => {
        quests.frame(0.1);
        const point = marker()!;
        if (!heads.length || !within(heads.at(-1)!, point, 0.01)) heads.push(point);
        return { point, kind: within(point, goal, 0.01) ? 'goal' : 'waypoint' };
      },
      interrupted: () => !!caught(),
    });
    expect(caught(), walk.trace).toBeNull();
    expect(walk.reached && walk.valid, walk.trace).toBe(true);
    expect(walk.seconds).toBeLessThan(sprint ? 60 : 115);
    expect(biggestRetreat, walk.trace).toBeLessThanOrEqual(0.01);
    expect(heads[0]).toMatchObject({ label: 'Wegpunkt zum Zwinger' });
    expect(waypoints.every((point) => heads.some((head) => within(head, point, 0.01))), walk.trace).toBe(true);
    expect(goalEvent).toHaveBeenCalledExactlyOnceWith({ mode: 'drive', x: goal.x, z: goal.z });
  }, 15_000);
});
