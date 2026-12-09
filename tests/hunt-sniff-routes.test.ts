import { PerspectiveCamera } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import k3 from '../content/quests/03-kapitel-3.quests.json';
import k3Story from '../content/story/03-kapitel-3.story.json';
import k1Story from '../content/story/01-kapitel-1.story.json';
import k2Story from '../content/story/02-kapitel-2.story.json';
import voices from '../content/packs/voices.pack.json';
import { matchTrigger } from '../src/content/triggers';
import type { DialogueLine } from '../src/content/types';
import type { Era } from '../src/core/era';
import { EventBus } from '../src/core/events';
import { createInitialState, GameStateStore } from '../src/core/state';
import { MemoryStorage, SaveManager } from '../src/core/save';
import { GROUND, GROUND_NAMES } from '../src/data/types';
import { t } from '../src/i18n';
import { segmentDistance } from '../src/systems/combat/rules';
import { huntMeterView, MeterMemory } from '../src/systems/hunt/alertMeter';
import { PATROL_SNIFF } from '../src/systems/hunt/sniff';
import { Rng, hashSeed } from '../src/systems/hunt/rng';
import { DEFAULT_BINDINGS } from '../src/player/input';
import { STANCES } from '../src/player/stance';
import hunt from '../src/systems/hunt';
import quests from '../src/systems/quests';
import { createQuestSlice } from '../src/systems/quests/logic';
import { createStorySlice } from '../src/systems/story/engine';
import type { Beat, StoryFile } from '../src/systems/story/types';
import { classAt } from '../src/world/heightfield';
import { authoredMarker, follow, grounds, questMarker, type Spot, within } from './campaign-wayfinding-fixture';
import { explorationSession } from './exploration-fixture';
import { loadWorldData } from './world-data';

// The seeds share static terrain and collision geometry. Each crossing gets a new event bus and game state.
let terrainFixture: ReturnType<typeof grounds> | null = null;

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
  const w = terrainFixture ??= grounds(era, false, extraSet, withInteriors);
  const ctx = w.interiorContext;
  const terrain = loadWorldData();
  const ground = (x: number, z: number) => classAt(terrain.grid, terrain.ground, x, z);
  Object.assign(w, {
    bounds: () => w.heightfield.bounds,
    look: { snow: era === '1793-02' ? 1 : 0 },
    coverAt: (x: number, z: number) => ground(x, z) === GROUND.forest ? 1 : 0,
    surfaceAt: (x: number, z: number) => era === 'today' && terrain.pathAt(x, z) > 0.3
      ? 'gravel' : GROUND_NAMES[ground(x, z)] ?? 'meadow',
  });
  const initial = createInitialState();
  initial.era = era;
  const state = new GameStateStore(initial);
  const events = new EventBus();
  const loop = { tick: 0, time: 0 };
  Object.assign(ctx, {
    t, state, events, save: new SaveManager(state, new MemoryStorage(), events), loop, camera: new PerspectiveCamera(), pause: { paused: false, reasons: new Set() },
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
    busy() {}, subtitle() {}, acting: () => false, questBannerVisible() {},
  });
  Object.assign(ctx.ui.cards, { claim: () => false, release() {}, soft() {} });
  hunt.init(ctx);
  hunt.update(0);
  let catchAt: Spot | null = null;
  ctx.events.on('hunt:catch-start', () => { catchAt = { x: ctx.player.position.x, z: ctx.player.position.z }; });
  const step = () => {
    loop.time += 1 / 60;
    loop.tick++;
    hunt.update(1 / 60);
  };
  return { w, ctx, step, marker: () => marker, caught: () => catchAt, sim: () => window.kq!.hunt!.sim() };
}

function authoredPack(beat: Beat) {
  const pack = beat.on?.flatMap((r) => r.do).find((a) => a.do === 'threat' && a.kind === 'pack' && a.active);
  if (pack?.do !== 'threat') throw new Error(`Missing pack in ${beat.id}`);
  return pack;
}

const patrols = [
  { chapter: 'k1', story: k1Story, id: 'k1_11', era: '1789', from: { x: 1852, z: 248 }, objective: 'k1.rondell', reach: 12 },
  { chapter: 'k2', story: k2Story, id: 'k2_2', era: '1793-02', from: { x: 1513, z: -533 }, objective: 'k2.leise', reach: 7 },
  { chapter: 'k3', story: k3Story, id: 'k3_6', era: '1793-07', from: { x: 1300, z: -1170 }, quest: 'q.k3.festsaal', objective: 'pforte', counts: { saal: 1, wahl: 1, hinaus: 1 } },
  { chapter: 'k3', story: k3Story, id: 'k3_7', era: '1793-07', from: { x: 1270, z: -1293 }, quest: 'q.k3.hunde', objective: 'streuner', counts: {} },
] as const;

const ways = ['watch', 'never', 'ignore', 'answer', 'late', 'upright', 'lit', 'random', 'chip'] as const;
type Way = typeof ways[number] | 'free';
const full = process.env.KQ_SNIFF_REPORT === '1';
const gridReport = full || process.env.KQ_SNIFF_GRID === '1';
const routeReport = full || process.env.KQ_SNIFF_ROUTES === '1';

function cross(leg: typeof patrols[number], way: Way, seedOffset: number, enabled: boolean) {
  const { w, ctx, step, marker, caught, sim } = activeHunt(leg.era, leg.chapter === 'k2' ? 'apfelallee' : undefined, leg.chapter !== 'k1');
  const beat = (leg.story as StoryFile).beats.find((beat) => beat.id === leg.id)!;
  const pack = authoredPack(beat);
  const seed = (pack.seed ?? hashSeed(pack.center!.x, pack.center!.z, pack.radius!, pack.hounds!)) + seedOffset;
  const goal = 'quest' in leg
    ? questMarker(k3, leg.quest, leg.objective)
    : { ...authoredMarker(beat, leg.objective, leg.chapter), r: leg.reach };
  ctx.state.mutable.systems.story = {
    ...createStorySlice(), active: true, chapter: leg.chapter, beat: leg.id,
    ...('quest' in leg ? {} : { objective: { id: leg.objective, text: 'Patrouille', x: goal.x, z: goal.z } }),
  };
  if ('quest' in leg) ctx.state.mutable.systems.quests = {
    ...createQuestSlice(), tracked: [leg.quest], quests: { [leg.quest]: { state: 'active', counts: { ...leg.counts }, t: 0 } },
  };
  quests.init(ctx);
  const crouch = way !== 'upright' && way !== 'lit';
  const random = new Rng(seed);
  let moveUntil = random.range(1, 5);
  let idleUntil = 0;
  let ticks = 0;
  let growls = 0;
  let sniffs = 0;
  let wasSniffing = false;
  let lateAt = Infinity;
  let pastState = 'calm';
  let started = false;
  let minNose = Infinity;
  let chased = false;
  const meter = new MeterMemory();
  const windows: { seconds: number; metres: number }[] = [];
  let clear: { at: number; point: Spot } | null = null;
  const stop = { at: Infinity, seconds: 0 };
  const walk = follow(w, leg.from, goal, undefined, (player) => {
    const time = ++ticks / 60;
    player.stats.lanternLit = way === 'lit';
    if (way !== 'free' && !started && (leg.id === 'k3_7' ? !within(player.position, leg.from, 22) : time >= pack.delay!)) {
      started = true;
      ctx.events.emit('threat:configure', { ...pack, seed });
      if (!enabled) sim()!.opt.nose = undefined;
    }
    step();
    const hunt = sim();
    if (!hunt) return;
    if (hunt.opt.nose) {
      const nose = hunt.hounds[hunt.opt.nose.hound]!;
      if (!hunt.calmT) minNose = Math.min(minNose, Math.hypot(nose.x - player.position.x, nose.z - player.position.z));
    }
    if (hunt.warningLeft > 0 && pastState !== 'suspicious') growls++;
    chased ||= hunt.state === 'chasing';
    pastState = hunt.state;
    const sniff = hunt.sniffLeft > 0;
    if (sniff && !wasSniffing) {
      sniffs++;
      lateAt = time + (sniffs === 1 ? PATROL_SNIFF.firstWarning : PATROL_SNIFF.warning) + 0.6;
    }
    wasSniffing = sniff;
    if (time >= moveUntil && time >= idleUntil) {
      idleUntil = time + random.range(0.5, 3.5);
      moveUntil = idleUntil + random.range(2, 8);
    }
    const answer = ['watch', 'answer', 'late', 'upright', 'random'].includes(way) &&
      (way !== 'late' || time >= lateAt || sniffs === 0) && (hunt.warningLeft > 0 || hunt.settleLeft > 0);
    const idle = time < idleUntil && (way === 'random' ||
      (way === 'ignore' && hunt.warningLeft === 0 && hunt.settleLeft === 0));
    const cue = huntMeterView(hunt, meter, { reducedMotion: true, reducedFlash: true }).cue;
    if (cue === 'clear') clear ??= { at: time, point: { x: player.position.x, z: player.position.z } };
    else if (clear) {
      windows.push({ seconds: time - clear.at, metres: Math.hypot(player.position.x - clear.point.x, player.position.z - clear.point.z) });
      clear = null;
    }
    const chipHold = way === 'chip' && cue !== 'hidden' && cue !== 'clear';
    const hold = chipHold || answer || (way === 'watch' && sniff) || (way === 'late' && sniff && time >= lateAt) || idle;
    Object.assign(stop, hold ? { at: (ticks - 0.5) / 60, seconds: Infinity } : { at: Infinity, seconds: 0 });
  }, undefined, {
    crouch, movementEvents: ctx.events, stop,
    interrupted: () => !!caught() || ticks > (full ? 400 : 210) * 60,
    lead: () => {
      quests.frame(0.1);
      const point = marker()!;
      return { point, kind: within(point, goal, 0.01) ? 'goal' : 'waypoint' };
    },
  });
  const result = { reached: walk.reached, caught: !!caught(), growls, sniffs, seconds: walk.seconds, minNose, trace: walk.trace, legs: [...walk.legs, walk.end], state: sim()?.state ?? 'none', chased, windows };
  hunt.dispose();
  quests.dispose();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  return result;
}

afterEach(() => {
  terrainFixture = null;
  hunt.dispose();
  quests.dispose();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('sniff on the real campaign marker', () => {
  it('only lets Laub claim the February patrol lost the player after an actual pursuit', () => {
    const leg = patrols[1];
    const { ctx, step, sim } = activeHunt(leg.era, 'apfelallee');
    const pack = authoredPack((leg.story as StoryFile).beats.find((beat) => beat.id === leg.id)!);
    const line = voices.dialogue.find((entry) => entry.id === 'laub.bark.hound_lost.01')! as DialogueLine;
    const heard: boolean[] = [];
    ctx.events.on('hunt:horn', (horn) => {
      if (horn.signal !== 'lost') return;
      heard.push(matchTrigger(line, 'hunt:horn', horn, { era: leg.era, chapter: leg.chapter, beat: leg.id, flags: {} }));
    });
    ctx.events.emit('threat:configure', pack);
    sim()!.horn('lost');
    step();
    sim()!.setState('chasing', true);
    sim()!.setState('searching');
    step();
    expect(heard).toEqual([false, true]);
  });

  it('tells an upright visitor in the Zwinger hound’s sight to crouch and lets the growl settle', () => {
    const leg = patrols[3];
    const { ctx, sim } = activeHunt(leg.era);
    const pack = authoredPack((leg.story as StoryFile).beats.find((beat) => beat.id === leg.id)!);
    ctx.events.emit('threat:configure', pack);
    const patrol = sim()!;
    const hound = patrol.hounds[0]!;
    const x = hound.x + 1.5;
    const z = hound.z;
    const p = { x, z, y: ctx.world.heightAt(x, z), stance: 'stand' as 'stand' | 'crouch',
      speed: 0, noise: 0, visibility: 1, lanternLit: false, flying: false };
    const dt = 1 / 60;
    for (let frame = 0; frame < 60 && !patrol.warningCrouch; frame++) patrol.update(dt, p);
    expect(patrol.warningCrouch).toBe(true);
    p.stance = 'crouch';
    p.visibility = STANCES.crouch.visibility;
    for (let frame = 0; frame < 3.5 * 60; frame++) patrol.update(dt, p);
    expect(patrol.settleLeft).toBeGreaterThan(0.75);
    for (let frame = 0; frame < 5 * 60; frame++) {
      const events = patrol.update(dt, p);
      expect(events.some((event) => event.type === 'bay' && event.kind === 'growl')).toBe(false);
    }
    expect(patrol.caught).toBeNull();
  });

  it.each(patrols)('$id leaves a visitor near a beat after at most two growls when they follow the chip', (leg) => {
    // Round 24: an upright visitor a few metres off a beat was growled at every ten seconds and the
    // chip never said why; once low, the hound came back along its beat and growled again.
    const { ctx, sim } = activeHunt(leg.era, leg.chapter === 'k2' ? 'apfelallee' : undefined, leg.chapter !== 'k1');
    const pack = authoredPack((leg.story as StoryFile).beats.find((beat) => beat.id === leg.id)!);
    const loops: string[] = [];
    for (const [beat, { a, b }] of (pack.beats ?? []).entries()) for (const side of [3, 5, 7, 9, 12]) {
      ctx.events.emit('threat:configure', { ...pack, active: false });
      ctx.events.emit('threat:configure', { ...pack });
      const patrol = sim()!;
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      const x = (a.x + b.x) / 2 - (b.z - a.z) / length * side;
      const z = (a.z + b.z) / 2 + (b.x - a.x) / length * side;
      const p = { x, z, y: ctx.world.heightAt(x, z), stance: 'stand' as 'stand' | 'crouch',
        speed: 0, noise: 0, visibility: 1, lanternLit: false, flying: false };
      let growls = 0;
      let uprightGrowls = 0;
      let previous = patrol.state;
      for (let tick = 0; tick < 90 * 30 && !patrol.caught; tick++) {
        patrol.update(1 / 30, p);
        if (patrol.warningLeft > 0 && previous !== 'suspicious') {
          growls++;
          if (p.stance === 'stand') uprightGrowls++;
        }
        previous = patrol.state;
        // obeying: still on „Knurren“, and down low when the chip says „ducken“
        if (patrol.warningCrouch) Object.assign(p, { stance: 'crouch', visibility: STANCES.crouch.visibility });
      }
      // at most one growl answered by stillness alone, then one that asks for the crouch; never a loop
      if (patrol.caught || growls > 2 || uprightGrowls > 2) loops.push(`beat ${beat} ${side} m: ${growls} growls${patrol.caught ? ', caught' : ''}`);
    }
    expect(loops).toEqual([]);
  }, 300_000);

  it.each(gridReport ? patrols : [patrols[1], patrols[3]])('$id protects a stationary reader near the sentries', (leg) => {
    const route = gridReport ? cross(leg, 'watch', 0, true).legs : [];
    const { ctx, sim } = activeHunt(leg.era, leg.chapter === 'k2' ? 'apfelallee' : undefined, leg.chapter !== 'k1');
    const pack = authoredPack((leg.story as StoryFile).beats.find((beat) => beat.id === leg.id)!);
    const seed = pack.seed ?? hashSeed(pack.center!.x, pack.center!.z, pack.radius!, pack.hounds!);
    const player = ctx.player;
    player.position.set(leg.from.x, ctx.world.heightAt(leg.from.x, leg.from.z), leg.from.z);
    ctx.events.emit('threat:configure', { ...pack, seed });
    const grid = new Map<string, Spot>();
    const add = (x: number, z: number) => grid.set(`${x.toFixed(1)},${z.toFixed(1)}`, { x, z });
    for (const { a, b } of [...(pack.beats ?? []), sim()!.opt.nose!.beat!]) {
      for (const fraction of [0, 0.5, 1]) {
        const x = a.x + fraction * (b.x - a.x);
        const z = a.z + fraction * (b.z - a.z);
        for (const dx of [-4, 0, 4]) for (const dz of [-4, 0, 4]) add(x + dx, z + dz);
      }
    }
    // Sample the approaches and departures as well as standing directly on each sentry beat.
    // Outside the encounter's area, the full marked-route walk above covers the approach.
    for (let i = 1; i < route.length; i++) {
      const from = route[i - 1]!, to = route[i]!;
      const dx = to.x - from.x, dz = to.z - from.z;
      const length = Math.hypot(dx, dz);
      if (length < 0.1) continue;
      for (let along = 0; along <= length; along += 6) {
        const x = from.x + dx * along / length;
        const z = from.z + dz * along / length;
        for (const side of [-12, -6, 0, 6, 12]) {
          const px = x - dz * side / length;
          const pz = z + dx * side / length;
          if (within({ x: px, z: pz }, pack.center!, pack.radius! + 12)) add(px, pz);
        }
      }
    }
    const failures: string[] = [];
    const parked: string[] = [];
    let answered = 0;
    let crosses = 0;
    for (const [spot, { x, z }] of grid) {
      for (let offset = 0; offset < (gridReport ? 15 : 1); offset++) {
        // A fresh patrol for every stop and seed: re-configuring the same area only retunes the
        // running one, which would carry one spot's patrol (or its catch) into the next.
        ctx.events.emit('threat:configure', { ...pack, active: false });
        ctx.events.emit('threat:configure', { ...pack, seed: seed + offset });
        const patrol = sim()!;
        expect(patrol.time).toBe(0);
        const visibility = STANCES.crouch.visibility * (1 - 0.35 * ctx.world.coverAt(x, z));
        const p = { x, z, y: ctx.world.heightAt(x, z), stance: 'crouch' as const, speed: 0, noise: 0, visibility, lanternLit: false, flying: false };
        crosses++;
        let sawSettle = false;
        let houndIndex: number | undefined;
        let settledAt = 0;
        let resumed = false;
        let sawClear = false;
        let bestGap = 0;
        let beatGap = Infinity;
        const meter = new MeterMemory();
        const hz = gridReport ? 30 : 60;
        for (let tick = 0; (tick < 24 * hz || (sawSettle && patrol.time < settledAt + 12)) && !patrol.caught; tick++) {
          const events = patrol.update(1 / hz, p);
          for (const event of events) if (event.type === 'bay' && event.kind === 'growl' && houndIndex === undefined) houndIndex = event.idx;
          if (!sawSettle && patrol.settleLeft > 0) {
            sawSettle = true;
            settledAt = patrol.time;
          }
          if (houndIndex === undefined || !sawSettle || patrol.time > settledAt + 12) continue;
          const hound = patrol.agents[houndIndex]!;
          const beat = pack.beats![hound.idx % pack.beats!.length]!;
          const noseBeat = hound.idx === patrol.opt.nose?.hound ? patrol.opt.nose.beat : undefined;
          const lineDistance = Math.min(
            segmentDistance(beat.a.x, beat.a.z, beat.b.x, beat.b.z, hound.x, hound.z).d,
            noseBeat ? segmentDistance(noseBeat.a.x, noseBeat.a.z, noseBeat.b.x, noseBeat.b.z, hound.x, hound.z).d : Infinity,
          );
          const onBeat = lineDistance <= 1.5;
          if (onBeat) bestGap = Math.max(bestGap, Math.hypot(x - hound.x, z - hound.z));
          if (Math.hypot(x - hound.x, z - hound.z) > 6) beatGap = Math.min(beatGap, lineDistance);
          resumed ||= onBeat && hound.speed > 0 && Math.hypot(x - hound.x, z - hound.z) > 6;
          sawClear ||= huntMeterView(patrol, meter, { reducedMotion: true, reducedFlash: true }).cue === 'clear';
        }
        if (patrol.caught) failures.push(`${spot}/${offset}${sawSettle ? ' after settle' : ''}`);
        if (sawSettle && houndIndex !== undefined) {
          answered++;
          if (!resumed || !sawClear) parked.push(`${spot}/${offset} (hound ${houndIndex}, resumed ${resumed}, clear ${sawClear}, gap ${bestGap.toFixed(1)}, line ${beatGap.toFixed(1)})`);
        }
      }
    }
    console.table([{ patrol: leg.id, stationary: crosses, caught: failures.length, answered, parked: parked.length }]);
    expect(failures.length, failures.slice(0, 5).join(', ')).toBe(0);
    if (parked.length) console.log(parked.slice(0, 25));
    expect(parked.length, parked.slice(0, 5).join(', ')).toBe(0);
  }, 300_000);

  it.each(patrols)('$id gives an attentive walker a safe crossing', (leg) => {
    const rows = { obeyed: 0, neverStops: 0, ignoresGrowls: 0 };
    for (const seed of routeReport ? Array.from({ length: 15 }, (_, i) => i) : [0, 4]) {
      const baseline = cross(leg, 'watch', seed, false);
      const watch = cross(leg, 'watch', seed, true);
      const never = cross(leg, 'never', seed, true);
      const detail = JSON.stringify({ seed, baseline, watch, never });
      rows.obeyed += Number(watch.caught);
      rows.neverStops += Number(never.caught);
      if (routeReport) rows.ignoresGrowls += Number(cross(leg, 'ignore', seed, true).caught);
      expect(watch.reached && !watch.caught, detail).toBe(true);
      expect(watch.growls, detail).toBe(0);
      expect(watch.sniffs, detail).toBeGreaterThanOrEqual(1);
      expect(watch.sniffs, detail).toBeLessThanOrEqual(leg.chapter === 'k3' ? 2 : 1);
      expect(watch.seconds / baseline.seconds, detail).toBeLessThanOrEqual(1.27);
      // walking on through the nose's growl brings the chase (the growl has teeth)
      if (seed === 0) expect(never.growls > 0 && never.chased, detail).toBe(true);
    }
    if (routeReport) {
      console.table([{ patrol: leg.id, ...rows }]);
      expect(rows.neverStops).toBeGreaterThanOrEqual(leg.id === 'k2_2' ? 1 : 8);
    }
  }, 300_000);

  it.each(patrols)('$id obeys the chip for 15 shipped-route crossings', (leg) => {
    const baseline = cross(leg, 'free', 0, false).seconds;
    const runs = Array.from({ length: 15 }, (_, seed) => cross(leg, 'chip', seed, true));
    const windows = runs.flatMap((run) => run.windows);
    const shortest = Math.min(...windows.map((w) => w.seconds));
    const worstRatio = Math.max(...runs.map((run) => run.seconds / baseline));
    const summary = {
      patrol: leg.id, arrived: runs.filter((run) => run.reached).length,
      caught: runs.filter((run) => run.caught).length, baseline,
      crossing: Math.max(...runs.map((run) => run.seconds)), worstRatio, shortest,
      leastMetres: Math.min(...windows.map((w) => w.metres)),
    };
    console.table([summary]);
    expect(summary, JSON.stringify(summary)).toMatchObject({ arrived: 15, caught: 0 });
    expect(worstRatio).toBeLessThanOrEqual(2.05);
    expect(shortest).toBeGreaterThanOrEqual(3 - 1 / 60);
  }, 300_000);

  it.skipIf(!full).each(patrols)('$id reports 15 paired patrol seeds', (leg) => {
    const rows: Array<{
      way: Way; enabled: boolean; caught: number; warned: number; reached: number;
      minSniffs: number; maxSniffs: number; seconds: string; closest: string;
    }> = [];
    for (const way of ways) for (const enabled of [false, true]) {
      const totals = { caught: 0, warned: 0, reached: 0, minSniffs: Infinity, maxSniffs: 0, seconds: 0, closest: Infinity };
      for (let seed = 0; seed < 15; seed++) {
        const run = cross(leg, way, seed, enabled);
        if (!run.reached && !run.caught) console.log('unreached', leg.id, way, enabled, seed, run.seconds.toFixed(0), run.state);
        totals.caught += Number(run.caught);
        totals.warned += Number(run.growls > 0);
        totals.reached += Number(run.reached);
        totals.minSniffs = Math.min(totals.minSniffs, run.sniffs);
        totals.maxSniffs = Math.max(totals.maxSniffs, run.sniffs);
        totals.seconds += run.seconds / 15;
        totals.closest = Math.min(totals.closest, run.minNose);
      }
      rows.push({ way, enabled, ...totals, seconds: totals.seconds.toFixed(1), closest: totals.closest.toFixed(1) });
    }
    console.table(rows);
    const results = (way: Way, enabled: boolean) => rows.find((row) => row.way === way && row.enabled === enabled)!;
    expect(results('watch', true)).toMatchObject({ caught: 0, warned: 0, reached: 15 });
    expect(results('never', true).warned).toBeGreaterThan(7);
    // February's nose sniffs a few metres before the hedge, where the patrol ends: the chase
    // mostly loses that race. Everywhere else, walking on through the growl is caught.
    expect(results('never', true).caught).toBeGreaterThanOrEqual(leg.id === 'k2_2' ? 1 : 8);
    expect(results('answer', true).caught).toBe(0);
    expect(results('late', true)).toMatchObject({ caught: 0, warned: 0 });
    expect(results('random', true).caught).toBe(0);
    for (const way of ['upright', 'lit'] as const) {
      const { caught, warned } = results(way, false);
      expect(results(way, true)).toMatchObject({ caught, warned });
    }
  }, 3_600_000);
});
