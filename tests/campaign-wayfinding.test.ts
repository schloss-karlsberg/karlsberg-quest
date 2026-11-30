import { readFileSync } from 'node:fs';
import { Group, PerspectiveCamera, type Vector3 } from 'three';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import k1 from '../content/quests/01-kapitel-1.quests.json';
import k2 from '../content/quests/02-kapitel-2.quests.json';
import k3 from '../content/quests/03-kapitel-3.quests.json';
import k4 from '../content/quests/04-kapitel-4.quests.json';
import tourStory from '../content/story/00-tour.story.json';
import k1Story from '../content/story/01-kapitel-1.story.json';
import k2Story from '../content/story/02-kapitel-2.story.json';
import k3Story from '../content/story/03-kapitel-3.story.json';
import k4Story from '../content/story/04-kapitel-4.story.json';
import k1Pack from '../content/packs/kapitel-1.pack.json';
import k2Pack from '../content/packs/kapitel-2.pack.json';
import k3Pack from '../content/packs/kapitel-3.pack.json';
import k4Pack from '../content/packs/kapitel-4.pack.json';
import type { Clue } from '../src/content/types';
import type { Era } from '../src/core/era';
import { ERA_INFO } from '../src/core/era';
import { MemoryStorage, SaveManager } from '../src/core/save';
import { createInitialState } from '../src/core/state';
import { EventBus } from '../src/core/events';
import { GROUND, GROUND_NAMES } from '../src/data/types';
import { t } from '../src/i18n';
import { DEFAULT_BINDINGS, type Input } from '../src/player/input';
import { PLAYER_RADIUS, Player } from '../src/player/player';
import { StoryEngine, createStorySlice, evaluate, type StoryEnv } from '../src/systems/story/engine';
import type { Action, Beat, StoryFile } from '../src/systems/story/types';
import chronik from '../src/systems/chronik';
import { canFind } from '../src/systems/quelle/layout';
import { HOME } from '../src/systems/story/hub/home';
import { INSPECT_R } from '../src/systems/court/logic';
import { EHRENHOF_COURTYARD } from '../src/systems/court/zones';
import { QuestBook, createQuestSlice, turninOf } from '../src/systems/quests/logic';
import type { EnemyGroupState, QuestDef, QuestObjective } from '../src/rpg/types';
import interiors from '../src/systems/interiors';
import { PlanQuery } from '../src/systems/interiors/collide';
import { nextRoomRoute } from '../src/systems/interiors/routing';
import { buildPlan, roomFloorAt } from '../src/systems/interiors/layout';
import { extractOpenings, palaceMesh } from '../src/systems/interiors/shell';
import type { IRoom } from '../src/systems/interiors/types';
import { QuestRoute, questGrade, questGroundBlocked, questNavigation, visibleLeg, WAYPOINT_RADIUS } from '../src/systems/quests/routeLead';
import { lineFree } from '../src/world/route';
import hunt from '../src/systems/hunt';
import quests from '../src/systems/quests';
import { KENNEL_GATE_NEAR, KENNEL_YARD, gateFrame, kennelPromptAt } from '../src/systems/hunt/kennelGate';
import { TALK_R } from '../src/systems/npc';
import { PICKUP_REACH } from '../src/systems/progression';
import { objectiveTarget, storyMarkerRadius, type WayDeps, type WayPoint } from '../src/systems/quests/wayfinding';
import { SetBuilder } from '../src/systems/scenery/builder';
import { passageCollision, passageFloor } from '../src/systems/scenery/passage';
import { GATE_CENTER, SETS } from '../src/systems/scenery/sets';
import { FootprintCollider, pointInRing } from '../src/world/collision';
import { CombatSim } from '../src/systems/combat/sim';
import { escortsOf, openingPackSize, waveOf } from '../src/systems/combat/packs';
import { upsertGroup } from '../src/systems/combat/rules';
import { deriveStats } from '../src/rpg/stats';
import { cacheGuardSpawn, generatePois } from '../src/systems/travel/pois';
import { WORLD_SETS } from '../src/systems/scenery/worldsets';
import { OPEN_GROUND, OPEN_SOLIDS, Palace, RUIN_KEEP } from '../src/world/palace';
import { loadPalaceData, loadPalaceFootprints } from './interiors-fixture';
import { cataloguePlan, interiorGame } from './interiors-runtime-fixture';
import { loadWorldData } from './world-data';
import { classAt } from '../src/world/heightfield';
import { chronikSession } from './chronik-fixture';
import { explorationSession } from './exploration-fixture';

type Spot = { x: number; z: number; y?: number; room?: string | null };
type Arrival = (player: Vector3, world: ReturnType<typeof grounds>) => boolean;
const inRange = (point: Spot, radius: number): Arrival =>
  (player) => Math.hypot(player.x - point.x, player.z - point.z) <= radius;

const talkRange = (npc: Spot): Arrival => (player, world) =>
  inRange(npc, TALK_R)(player, world) &&
  (!npc.room || lineFree(player.x, player.z, npc.x, npc.z, (x, z) => world.collider.hits(x, z, 0.08, player.y), 0.2));

function objectiveArrival(q: QuestDef, o: QuestObjective, target: WayPoint): Arrival | undefined {
  if (o.type === 'talk') return talkRange(target);
  if (o.type === 'collect' && target.kind === 'pickup') return inRange(target, PICKUP_REACH);
  if (o.type === 'event' && o.event === 'court:admitted') {
    const inspector = placements(k1Story).find((p) => p.npc === 'gardist-tor')!;
    return (player, world) => inRange({ x: inspector.x!, z: inspector.z! }, INSPECT_R)(player, world) &&
      !pointInRing(player.x, player.z, EHRENHOF_COURTYARD);
  }
  if (q.id === 'q.k3.hunde' && o.id === 'tueren') {
    const yard = loadPalaceFootprints().find((b) => b.id === KENNEL_YARD)!;
    const gate = gateFrame(yard.ring, KENNEL_GATE_NEAR)!;
    return (player) => kennelPromptAt(gate, player);
  }
  const clue = clues.get(o.clue ?? (q.id === 'q.k1.kleider' && o.id === 'rock' ? 'clue.k1.rock' : ''));
  return clue ? inRange(clue.where, clue.where.radius) : undefined;
}
const spring = HOME.spawn;
const clues = new Map(([k1Pack, k2Pack, k3Pack, k4Pack].flatMap((p) => p.clues as Clue[])).map((c) => [c.id, c]));

type Placement = { do?: string; npc?: string; x?: number; z?: number; room?: string; era?: string; [key: string]: unknown };
function placements(node: unknown): Placement[] {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(placements);
  const p = node as Placement;
  return p.do === 'npc' && p.npc && p.era && (p.x !== undefined || p.room) ? [p] : Object.values(p).flatMap(placements);
}

const palace = new Palace();
let shippedPlan: ReturnType<typeof buildPlan>;
let ruinPlan: ReturnType<typeof buildPlan>;
beforeAll(async () => {
  // Run the same GLB merge and door extraction as the browser once, for all route starts.
  vi.stubGlobal('ProgressEvent', class extends Event {});
  const glb = readFileSync(new URL('../public/data/palace/buildings.glb', import.meta.url));
  await palace.load(`data:application/octet-stream;base64,${glb.toString('base64')}`, loadPalaceFootprints());
  const { rooms, footprints, h1789 } = loadPalaceData();
  const detailed = new Set(footprints.filter((f) => f.interior === 'detailed').map((f) => f.id));
  const byIndex = new Map(palace.buildings.filter((b) => detailed.has(b.id)).map((b) => [b.index, b.id]));
  const openings = extractOpenings(palaceMesh(palace.object)!.geometry, byIndex);
  const inputs = { rooms, footprints, terrain: (x: number, z: number) => h1789.heightAt(x, z), openings };
  shippedPlan = buildPlan({ ...inputs, mode: 'intact' });
  ruinPlan = buildPlan({ ...inputs, mode: 'ruin' });
});

function grounds(era: Era, gateOpen: boolean, extraSet?: string) {
  const initial = createInitialState();
  initial.era = era;
  const g = interiorGame(initial, true, palace);
  const w = g.ctx.world;
  const footprints = g.ctx.data.footprints.buildings;
  const index = (id: string) => footprints.findIndex((f) => f.id === id);
  const mode = ERA_INFO[era].palace;
  const overlay = w.collider.overlay;
  Object.assign(w, { collider: new FootprintCollider(footprints.map((f) => OPEN_GROUND.includes(f.id) ? [] : f.ring)) });
  w.collider.overlay = overlay;
  w.collider.enabled = mode === 'intact';
  w.collider.keep = mode === 'ruin' ? new Set(RUIN_KEEP.map(index)) : new Set();
  const terrain = loadWorldData();
  Object.assign(w, { water: { depthInside: (x: number, z: number) => era !== '1793-02' && terrain.water(x, z) ? 1 : -Infinity } });
  if (mode === 'intact') {
    const pass = passageCollision(index('KB-B07'));
    w.collider.setSolids('open', [...OPEN_SOLIDS, ...pass.solids]);
    w.collider.setPassZones('open', gateOpen ? [...pass.zones, { poly: index('KB-B39'), x: GATE_CENTER[0], z: GATE_CENTER[1], r: 1.75 }] : pass.zones);
    Object.assign(w, { floorPatch: passageFloor });
  }
  const heightAt = w.heightAt.bind(w);
  w.heightAt = (x, z, y) => w.floorPatch?.(x, z, w.heightfield.heightAt(x, z)) ?? heightAt(x, z, y);
  const sets = [...SETS, ...WORLD_SETS.filter((set) => set.id === extraSet)];
  for (const set of sets.filter((s) => s.eras.includes(era))) {
    const builder = new SetBuilder((x, z) => w.heightfield.heightAt(x, z));
    set.build(builder, { era, gateOpen: Number(gateOpen) });
    w.collider.setSolids(set.id, builder.build(set.id).solids);
  }
  interiors.frame(0, g.ctx);
  if (mode !== 'hidden') {
    // Warm the palace interiors so the follower also meets their streamed furniture colliders.
    Object.assign(g.ctx, { assets: { model: async () => ({ scene: new Group(), animations: [] }) } });
    const original = g.player.position.clone();
    for (const [x, z] of [[1221, -1140], [1200, -1185], [1245, -960], [1300, -1220]] as const) {
      g.player.position.set(x, w.heightfield.heightAt(x, z), z);
      g.hooks.build();
    }
    g.player.position.copy(original);
  }
  return Object.assign(w, { interiorContext: g.ctx, walkingPlan: mode === 'intact' ? shippedPlan : mode === 'ruin' ? ruinPlan : null });
}

afterEach(() => interiors.dispose());

interface FollowOptions {
  sprint?: boolean;
  crouch?: boolean;
  stop?: { at: number; seconds: number };
  begin?: () => void;
  lead?: () => { point: Spot; kind: string };
  interrupted?: () => boolean;
  segment?: () => number;
}

function follow(w: ReturnType<typeof grounds>, from: Spot, goal: Spot & { r?: number }, arrival?: Arrival, onStep?: (player: Player) => void, avoid?: (x: number, z: number) => boolean, options: FollowOptions = {}) {
  const route = new QuestRoute();
  const waterDepth = (x: number, z: number) => w.surfaceOverride?.(x, z) ? -Infinity : w.water.depthInside(x, z);
  let stopped = false;
  const player = new Player({
    heightAt: (x, z) => w.heightAt(x, z),
    collide: (x, z, r) => w.collider.resolve(x, z, r),
    waterDepth, bounds: () => w.heightfield.bounds, coverAt: (x, z) => w.coverAt?.(x, z) ?? 0,
    surfaceAt: (x, z) => w.surfaceAt?.(x, z) ?? 'gravel', canFly: () => false,
  }, { isDown: (key: string) => !stopped && (key === 'forward' || (options.sprint && key === 'sprint')), wasPressed: () => false } as unknown as Input, new EventBus());
  const startY = from.y ?? (from.room ? w.roomAnchor!(from.room)!.y : w.heightfield.heightAt(from.x, from.z) + 0.6);
  w.interiorContext.player = player;
  player.position.set(from.x, startY, from.z);
  player.teleport(from.x, from.z);
  interiors.update(0, w.interiorContext);
  if (options.crouch) player.setStance('crouch');
  options.begin?.();
  const p = player.position;
  // Intact buildings require the correct storey. Ruin objectives use their authored reach
  // and clue ranges, which can overlap the remains of several rooms.
  const effectiveRoom = w.walkingPlan === ruinPlan && !goal.room ? undefined : roomForGoal(w, goal);
  const room = effectiveRoom ? w.roomAnchor!(effectiveRoom.roomId) : null;
  const buildings = new Set<string>();
  const goalSpace = effectiveRoom?.index;
  const distance = () => Math.hypot(p.x - goal.x, p.z - goal.z);
  // The carriage arches connect outdoor courtyards and are open ground.
  const isOutside = () => (w.cameraSpaceAt?.(p.x, p.z, p.y) ?? -1) < 0;
  const startsOutside = isOutside();
  let outdoors = startsOutside;
  const outdoorEntries = new Set<string>();
  const outsideGoal = goal.room === null && w.walkingPlan === shippedPlan;
  const close = () => distance() <= (goal.r ?? 1.6) &&
    (!arrival || arrival(p, w)) &&
    (!outsideGoal || isOutside()) &&
    (!room || w.spaceAt?.(p.x, p.z, p.y) === goalSpace);
  const leads: string[] = [];
  const legs: Spot[] = [from];
  const entranceLegs: Spot[] = [];
  let checkpoint = { x: p.x, z: p.z };

  let near = 0;
  let longestNear = 0;
  let reversals = 0;
  let loop = false;
  const recent: { point: Spot; at: Spot }[] = [];
  let kindReversals = 0;
  let lastKind = '';
  let beforeKind = '';
  const nextLead = (now: number) => options.lead?.() ?? questNavigation(route, w, p, goal, 'test', now, undefined, avoid);
  let lead = nextLead(0);
  // Refresh at the HUD's 10 Hz and move on the real player's 60 Hz physics tick.
  let ticks = 0;
  let segment = options.segment?.();
  for (let i = 0; i < 40000 && !close(); i++) {
    ticks++;
    if (i % 6 === 0) {
      lead = nextLead(i / 60);
      const nextSegment = options.segment?.();
      if (segment !== nextSegment) {
        recent.length = 0;
        lastKind = beforeKind = '';
        kindReversals = 0;
        segment = nextSegment;
      }
      if (outsideGoal && outdoors && lead.kind === 'entrance') outdoorEntries.add('entrance lead');
      const building = w.interiorContext.state.state.flags['interior.building'];
      if (typeof building === 'string' && building) buildings.add(building);
      const tag = `${lead.kind} ${lead.point.x.toFixed(2)},${lead.point.z.toFixed(2)}`;
      if (leads.at(-1) !== tag) {
        if (leads.at(-2) === tag) reversals++;
        const earlier = recent.at(-2);
        const last = recent.at(-1);
        if (earlier && last && within(earlier.at, p, 2.5) && within(earlier.at, last.at, 2.5) &&
            within(earlier.point, lead.point, 0.15) && !within(last.point, lead.point, 0.15)) loop = true;
        recent.push({ at: { x: p.x, z: p.z }, point: lead.point });
        if (recent.length > 2) recent.shift();
        leads.push(tag);
        legs.push({ x: p.x, z: p.z });
        if (lead.kind === 'entrance') entranceLegs.push(lead.point);
      }
      // A marker fades inside 70% of its target radius. If the interaction still
      // can't be reached there, following the indicator alone has run out of guidance.
      if (arrival && lead.kind === 'goal' && distance() <= 0.7 * (goal.r ?? 1.6)) break;
      if (lead.kind !== lastKind) {
        if (lead.kind === beforeKind) kindReversals++;
        beforeKind = lastKind;
        lastKind = lead.kind;
      }
      if (loop || kindReversals > 5) break;
      const d = Math.hypot(lead.point.x - p.x, lead.point.z - p.z);
      near = d < WAYPOINT_RADIUS && Math.hypot(p.x - goal.x, p.z - goal.z) > Math.max(goal.r ?? 0, 3)
        ? near + 1 : 0;
      longestNear = Math.max(longestNear, near);
    }
    const { x, z } = p;
    player.yaw = Math.atan2(x - lead.point.x, z - lead.point.z);
    stopped = !!options.stop && i >= options.stop.at * 60 && i < (options.stop.at + options.stop.seconds) * 60;
    player.update(1 / 60);
    interiors.update(1 / 60, w.interiorContext);
    if (outsideGoal) {
      const inside = !isOutside();
      if (outdoors && inside) outdoorEntries.add(String(w.interiorContext.state.state.flags['interior.room']));
      if (!inside && w.spaceAt?.(p.x, p.z, p.y) === -1) outdoors = true;
    }
    onStep?.(player);
    if (options.interrupted?.()) break;
    if (i % 180 === 179) {
      if (!stopped && Math.hypot(p.x - checkpoint.x, p.z - checkpoint.z) < 0.4) break;
      checkpoint = { x: p.x, z: p.z };
    }
  }
  const end = { x: p.x, z: p.z, y: p.y };
  const trace = JSON.stringify({ from, goal, end, y: p.y, leads: leads.slice(-10), legs: legs.slice(-10), room: w.spaceAt?.(p.x, p.z, p.y), outdoorEntries: [...outdoorEntries], loop, reversals, kindReversals, longestNear });
  return { reached: close(), seconds: ticks / 60, buildings, legs, entranceLegs, end, y: p.y, trace, kindReversals,
    valid: !loop && longestNear <= 5 && reversals <= 2 && kindReversals <= 5 && outdoorEntries.size === 0 };
}

function within(a: Spot, b: Spot, distance: number) {
  return Math.hypot(a.x - b.x, a.z - b.z) <= distance;
}

function roomForGoal(w: ReturnType<typeof grounds>, goal: Spot) {
  const plan = w.walkingPlan;
  if (goal.room !== undefined) return plan?.rooms.find((r) => r.roomId === goal.room);
  return plan?.rooms.find((r) => r.storey <= 1 && pointInRing(goal.x, goal.z, r.poly));
}

function roomStart(w: ReturnType<typeof grounds>, room: IRoom): Spot | undefined {
  const f = room.frame;
  // Furniture or a stair divider can occupy the centre. Find a legal start on this floor.
  const samples = [0.5, 0.25, 0.75, 0.15, 0.85];
  for (const u of samples) for (const v of samples) {
    const x = f.ox + f.ux * f.L * u + f.vx * f.W * v;
    const z = f.oz + f.uz * f.L * u + f.vz * f.W * v;
    const y = roomFloorAt(room, x, z);
    if (y === null || w.spaceAt!(x, z, y) !== room.index || w.collider.hits(x, z, PLAYER_RADIUS + 0.45, y)) continue;
    return { x, z, y, room: room.roomId };
  }
}

function checkInteriorStarts(w: ReturnType<typeof grounds>, goal: Spot & { r?: number }, buildingIds: Set<string>, arrival?: Arrival) {
  const plan = w.walkingPlan;
  const target = roomForGoal(w, goal);
  if (!plan || !target) return [];
  const failures: string[] = [];
  buildingIds.add(target.building);
  function walk(label: string, start: Spot) {
    const result = follow(w, start, goal, arrival);
    for (const building of result.buildings) buildingIds.add(building);
    if (!result.reached || !result.valid) failures.push(`${label}: ${result.trace}`);
  }
  for (const door of plan.doors) {
    if (door.b >= 0 || door.building !== target.building) continue;
    const out = door.depth + (door.stoop?.length ?? 0) + 1.2;
    walk(`outside ${plan.rooms[door.a]!.roomId} door ${door.index}`, {
      x: door.cx + door.nx * out, z: door.cz + door.nz * out,
    });
  }
  for (const building of buildingIds) {
    for (const room of plan.rooms.filter((r) => r.building === building)) {
      const p = roomStart(w, room);
      if (!p) {
        failures.push(`no standing position found in ${room.roomId}`);
        continue;
      }
      const outside = { x: 1300, z: -1070 };
      const entrance = w.routeTo!(p.x, p.z, outside.x, outside.z, w.heightAt(outside.x, outside.z), room.roomId);
      // The two isolated upper shells have neither stairs nor an exterior door.
      if (['B01.2.og-wintergarten', 'B01.2.og-durchgang-nord'].includes(room.roomId) && !entrance) continue;
      walk(room.roomId, p);
    }
  }
  return failures;
}

function expectWalk(w: ReturnType<typeof grounds>, from: Spot, goal: Spot & { r?: number }, arrival?: Arrival) {
  const result = follow(w, from, goal, arrival);
  expect(result.reached && result.valid, result.trace).toBe(true);
  return result;
}

function authoredMarker(beat: Beat, id: string, chapter?: string): Spot & { r: number } {
  const a = [...beat.enter ?? [], ...(beat.on ?? []).flatMap((r) => r.do)]
    .find((a) => a.do === 'objective' && a.id === id && a.x !== undefined && a.z !== undefined);
  if (a?.do !== 'objective' || a.x === undefined || a.z === undefined) throw new Error(`Missing marker ${id} in ${beat.id}`);
  return { x: a.x, z: a.z, r: storyMarkerRadius(chapter, beat.id, false) };
}

function questMarker(file: { quests: unknown[] }, quest: string, objective: string): WayPoint {
  const q = (file.quests as QuestDef[]).find((q) => q.id === quest)!;
  return objectiveTarget(q, q.objectives.find((o) => o.id === objective)!, {
    era: q.era!, player: spring, clue: () => null, npc: () => null, pickups: () => [],
  })!;
}

function activeHunt(era: Era, extraSet?: string) {
  const { element } = explorationSession();
  // Only the HUD presentation is stubbed. Hunt and quest events, lead selection and movement are live.
  vi.stubGlobal('document', {
    ...document,
    body: element(),
    createElement: (tag: string) => Object.assign(element(), { querySelector: () => null }, tag === 'template' ? { content: { firstElementChild: element() } } : tag === 'canvas' ? { getContext: () => null } : {}),
    querySelectorAll: () => [],
  });
  vi.stubGlobal('CSS', { escape: (s: string) => s });
  const w = grounds(era, false, extraSet);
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
    { sprint: false, crouch: true },
    { sprint: true, crouch: false },
  ])('guides around the live frost patrol (sprint $sprint)', ({ sprint, crouch }) => {
    const { w, ctx, step, caught, marker } = activeHunt('1793-02', 'apfelallee');
    const beat = (k2Story as StoryFile).beats.find((b) => b.id === 'k2_2')!;
    const goal = { ...authoredMarker(beat, 'k2.leise', 'k2'), r: 7 };
    ctx.state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: beat.id,
      objective: { id: crouch ? 'k2.leise' : 'k2.lauf', text: 'Zur Hecke', x: goal.x, z: goal.z } };
    quests.init(ctx);
    const result = follow(w, { x: 1500, z: -542 }, goal, undefined, step, undefined, {
      sprint, crouch, stop: sprint ? undefined : { at: 27, seconds: 20 },
      begin: () => ctx.events.emit('threat:configure', authoredPack(beat)),
      interrupted: () => !!caught(),
      lead: () => {
        quests.frame(0.1);
        const point = marker()!;
        return { point, kind: within(point, goal, 0.01) ? 'goal' : 'waypoint' };
      },
    });
    expect(caught(), result.trace).toBeNull();
    expect(result.reached && result.valid, result.trace).toBe(true);
  });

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
    const walk = follow(w, from, goal, dieEnge ? undefined : () => goalEvent.mock.calls.length > 0, step, undefined, {
      sprint,
      stop: sprint ? undefined : { at: 4, seconds: 20 },
      begin: () => ctx.events.emit('threat:configure', pack),
      lead: () => {
        const p = ctx.player.position;
        const at = goals[leg]!;
        if (leg < goals.length - 1 && within(p, at, at.r)) {
          leg++;
          if (leg === 3) ctx.events.emit('story:cue', { id: 'hunt:hold', data: { seconds: 8 } });
        }
        slice.objective = goals[leg]!;
        quests.frame(0.1);
        const point = ctx.ui.hud.questLead!.target!;
        return { point, kind: within(point, goal, 0.01) ? 'goal' : 'waypoint' };
      },
      segment: () => leg,
      interrupted: () => !!caught() || goalEvent.mock.calls.length > 0,
    });
    expect(caught(), walk.trace).toBeNull();
    expect(walk.valid, walk.trace).toBe(true);
    expect(leg).toBe(goals.length - 1);
    if (dieEnge) {
      expect(walk.reached, walk.trace).toBe(true);
      expect(goalEvent).not.toHaveBeenCalled();
    } else expect(goalEvent).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ mode: 'parforce' }));
  });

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
  });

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
  });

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
  });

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
  });
});

describe('story checkpoints reached by the displayed marker', () => {
  const cases: {
    story: unknown; beat: string; from: Spot; era: Era;
    marker: string | WayPoint; room?: string; flags?: StoryEnv['flags'];
  }[] = [
    { story: tourStory, beat: 't1', from: tourStory.checkpoint, era: 'today', marker: 'tour', flags: { 'tour.welcome': true } },
    { story: k1Story, beat: 'k1_8', from: { x: 1822, z: 70 }, era: '1789', marker: 'k1.amphitheater' },
    { story: k1Story, beat: 'k1_11', from: { x: 1852, z: 248 }, era: '1789', marker: 'k1.rondell', flags: { 'quest.q.k1.karlslust.lichter': 5 } },
    { story: k1Story, beat: 'k1_14', from: { x: 1811, z: 363 }, era: '1789', marker: 'k1.flucht' },
    { story: k1Story, beat: 'k1_14c', from: { x: 1810, z: 274 }, era: '1789', marker: 'k1.wasser' },
    { story: k2Story, beat: 'k2_2', from: { x: 1478, z: -584 }, era: '1793-02', marker: 'k2.orangerie', flags: { 'k2.patrol_clear': true } },
    { story: k2Story, beat: 'k2_7', from: { x: 1268.3, z: -1113.5, room: 'B01.1.eg-schlafzimmer' }, era: '1793-02', marker: 'k2.abfahrt' },
    { story: k3Story, beat: 'k3_3', from: { x: 1225, z: -1118 }, era: '1793-07', marker: 'k3.festsaal', room: 'B01.2.og-festsaal' },
    { story: k3Story, beat: 'k3_5', from: { x: 1265.8, z: -1126.8, room: 'B01.2.og-festsaal' }, era: '1793-07', marker: 'k3.hinaus' },
    { story: k3Story, beat: 'k3_7', from: { x: 1270, z: -1293 }, era: '1793-07', marker: questMarker(k3, 'q.k3.hunde', 'zwinger') },
    { story: k3Story, beat: 'k3_9', from: { x: 1072, z: -840 }, era: 'today', marker: 'k3.quelle' },
    { story: k4Story, beat: 'k4_5', from: { x: 496, z: -842 }, era: '1796', marker: questMarker(k4, 'q.k4.steinplatz', 'hof') },
    { story: k4Story, beat: 'k4_9', from: { x: 1386, z: -1477 }, era: 'today', marker: questMarker(k4, 'q.k4.standpunkt', 'treiben') },
    { story: k4Story, beat: 'k4_11', from: { x: 1239, z: -1571 }, era: 'today', marker: questMarker(k4, 'q.k4.stellen', 'zwinger') },
  ];

  it('reaches the front of the Quelle for the Bussole handover and the water prompt', () => {
    const story = tourStory as StoryFile;
    const find = story.beats.find((b) => b.id === 't16')!;
    const touch = story.beats.find((b) => b.id === 't17')!;
    const w = grounds('today', false);
    const inFront: Arrival = (p) => canFind(p.x, p.z, 'today');
    const glint = expectWalk(w, { x: 1048, z: -836 }, authoredMarker(find, 'tour', story.chapter), inFront);
    const water = expectWalk(w, glint.end, authoredMarker(touch, 'tour', story.chapter), inFront);

    const slice = createStorySlice();
    const engine = new StoryEngine([story], () => slice, {
      run() {}, chapterEntered() {}, beatEntered() {}, chapterCompleted() {},
    });
    const tick = (p: Spot) => engine.tick(1 / 60, {
      ...p, era: 'today', flags: {}, inventory: { items: [], nouns: [], clues: [] },
      chronik: {}, scan: 0, map: false, stance: 'stand', lantern: false, caseFacts: () => null,
    });
    engine.goto('tour', find.id);
    tick(glint.end);
    expect(slice.beat).toBe('t16');
    engine.onEvent('quelle:find', { era: 'today' });
    tick(glint.end);
    expect(slice.beat).toBe('t17');
    engine.onEvent('quelle:touch', {});
    tick(water.end);
    expect(slice.beat).toBe('t18');
    expect(slice.doneBeats).toEqual(['tour/t16', 'tour/t17']);
  });

  it.each(cases)('completes $beat and enters its next beat', ({ story: data, beat: id, from, era, marker, room, flags }) => {
    const story = data as StoryFile;
    const index = story.beats.findIndex((b) => b.id === id);
    const beat = story.beats[index]!;
    const goal = { ...(typeof marker === 'string' ? authoredMarker(beat, marker, story.chapter) : marker), room };
    const w = grounds(era, era === '1789' && id !== 'k1_8');
    const floor = room ? w.roomAnchor!(room) : null;
    const goalSpace = floor ? w.spaceAt!(goal.x, goal.z, floor.y) : undefined;
    const env = (p: { x: number; y: number; z: number }): StoryEnv => {
      const space = w.spaceAt?.(p.x, p.z, p.y) ?? -1;
      return {
        x: p.x, z: p.z, era, flags: { ...flags, 'interior.building': space >= 0 ? 'palace' : '' },
        room: room && space === goalSpace ? room : null,
        inventory: { items: [], nouns: [], clues: [] }, chronik: {}, scan: 0, map: false, stance: 'stand',
        lantern: false, caseFacts: () => null,
      };
    };
    const slice = createStorySlice();
    const engine = new StoryEngine([story], () => slice, {
      run() {}, chapterEntered() {}, beatEntered() {}, chapterCompleted() {},
    });
    engine.goto(story.chapter, id);
    const startY = from.room ? w.roomAnchor!(from.room)!.y : w.heightfield.heightAt(from.x, from.z);
    engine.tick(0, env({ ...from, y: startY }));
    expect(slice.beat).toBe(id);
    const walk = expectWalk(w, from, goal, (p) => evaluate(beat.complete, env(p), {}, 'complete', 0));
    engine.tick(1 / 60, env({ ...walk.end, y: walk.y }));
    expect(slice.doneBeats).toEqual([`${story.chapter}/${id}`]);
    expect(slice.beat).toBe(beat.next ?? story.beats[index + 1]?.id);
  }, 15000);
});

describe('authored indoor story markers on the shipped collision data', () => {
  const stories = [
    [tourStory, 'today'], [k1Story, '1789'], [k2Story, '1793-02'], [k3Story, '1793-07'], [k4Story, '1796'],
  ] as const;
  function markers(actions: readonly Action[] = []): Extract<Action, { do: 'objective' }>[] {
    return actions.flatMap((a) => a.do === 'objective' && a.x !== undefined && a.z !== undefined ? [a] :
      a.do === 'choice' ? a.options.flatMap((option) => markers(option.then)) : []);
  }
  const roomObjectives = [k1, k2, k3, k4].flatMap((file) => (file.quests as QuestDef[]).flatMap((q) =>
    q.objectives.filter((o) => o.type === 'room' && o.where)));
  it.each(stories.map(([story, era]) => ({ chapter: story.chapter, story, era })))('checks room directions in $chapter', ({ story: data, era }) => {
    if (ERA_INFO[era].palace === 'hidden') return;
    const story = data as StoryFile;
    const w = grounds(era, era === '1789');
    const verified = new Set<string>();
    const failures: string[] = [];
    let previous: Spot = story.checkpoint ?? spring;
    function check(actions: readonly Action[], from: Spot): Spot {
      let last = from;
      for (const a of markers(actions)) {
        const x = a.x!, z = a.z!;
        const questRoom = roomObjectives.find(({ where }) => where?.x === x && where.z === z);
        const goal = { x, z, room: questRoom?.room ?? questRoom?.where?.room, r: 6 };
        if (roomForGoal(w, goal)) {
          const result = follow(w, last, goal);
          if (!result.reached || !result.valid) failures.push(`${a.id}, preceding marker: ${result.trace}`);
          const key = `${x}/${z}/${goal.room}`;
          if (!verified.has(key)) {
            verified.add(key);
            failures.push(...checkInteriorStarts(w, goal, result.buildings).map((failure) => `${a.id}, ${failure}`));
          }
          last = result.reached ? result.end : goal;
        } else last = goal;
      }
      return last;
    }
    for (const r of story.on ?? []) check(r.do, previous);
    for (const beat of story.beats) {
      previous = check(beat.enter ?? [], previous);
      for (const r of beat.on ?? []) check(r.do, previous);
      previous = check(beat.exit ?? [], previous);
    }
    expect(failures).toEqual([]);
  }, 90000);
});

describe('quest route updates', () => {
  it('checks the final approach with the same 0.6 m lookahead as the player', () => {
    const grade = questGrade((x) => x >= 1 ? 1 : 0);
    expect(grade(0, 0, 0.8, 0)).toBe(false);
    expect(grade(0, 0, 0.4, 0)).toBe(true);
  });

  it('advances inside the ring even when the next leg is blocked from the arrival point', () => {
    const blocked = (x: number, z: number) => x >= 1 && x <= 3 && Math.abs(z) < 1;
    const route = new QuestRoute();
    const from = { x: 0, z: 0 };
    const goal = { x: 4, z: 0 };
    const first = route.next(from, goal, '1789/-1', blocked)!;
    const d = Math.hypot(first.x, first.z);
    const short = { x: first.x * (1 - 0.14 / d), z: first.z * (1 - 0.14 / d) };
    const grade = (ax: number, az: number, bx: number) => ax !== short.x || az !== short.z || bx <= first.x + 0.01;
    expect(route.next(short, goal, '1789/-1', blocked, grade)).not.toEqual(first);
    const second = route.next(first, goal, '1789/-1', blocked)!;
    expect(second.x).toBeGreaterThan(first.x);
    expect(route.next(second, goal, '1789/-1', blocked)).toBe(goal);
    expect(route.next({ x: 3.8, z: 0 }, goal, 'today/-1', () => false)).toBe(goal);
  });

  it('replans only after leaving the route or being stopped by a new obstruction', () => {
    const route = new QuestRoute();
    const goal = { x: 12, z: 0 };
    const from = { x: 0, z: 0 };
    const wall = (x: number, z: number) => x >= 2 && x <= 3 && Math.abs(z) < 2;
    expect(route.next(from, goal, '1789', () => false)).toEqual(goal);

    const searches = vi.fn(() => true);
    expect(route.next(from, goal, '1789', wall, undefined, searches, 0.3)).toEqual(goal);
    expect(searches).not.toHaveBeenCalled();
    const bend = route.next(from, goal, '1789', wall, undefined, searches, 1);
    expect(bend).not.toEqual(goal);
    expect(searches).toHaveBeenCalledTimes(1);

    route.next({ x: 0, z: 8 }, goal, '1789', wall, undefined, searches, 1.1);
    expect(searches).toHaveBeenCalledTimes(1);
  });

  it('holds the final leg through the waypoint corridor boundary', () => {
    const route = new QuestRoute();
    const goal = { x: 12, z: 0 };
    const blocked = (x: number, z: number) => x > 4 && x < 8 && Math.abs(z) < 2;
    expect(route.next({ x: 0, z: 0 }, goal, 'walk', blocked)).not.toEqual(goal);
    // The player reaches the far bend and the goal becomes visible. Small excursions either
    // side of the old 3.2 m corridor must not take them back to the previous waypoint.
    expect(route.next({ x: 10, z: 0 }, goal, 'walk', blocked, undefined, undefined, 1)).toEqual(goal);
    for (let i = 0; i < 10; i++) {
      expect(route.next({ x: 10 + i * 0.1, z: i % 2 ? 3.3 : 3.1 }, goal, 'walk',
        blocked, () => false, undefined, 1.1 + i * 0.1)).toEqual(goal);
    }
    const search = vi.fn(() => true);
    const replanned = route.next({ x: 2, z: 4.9 }, goal, 'walk', blocked,
      (ax, az, bx, bz) => !(ax === 2 && az === 4.9 && bx === goal.x && bz === goal.z), search, 2.2);
    expect(search).toHaveBeenCalledOnce();
    expect(replanned).not.toEqual(goal);
  });

  it('keeps the waypoint label through an inconclusive refresh near a route change', () => {
    const route = new QuestRoute();
    const goal = { x: 12, z: 0 };
    const blocked = (x: number, z: number) => x > 4 && x < 8 && Math.abs(z) < 2;
    const w = {
      heightAt: () => 0, heightfield: { heightAt: () => 0 },
      collider: { hits: blocked }, water: { depthInside: () => -Infinity },
    } as unknown as ReturnType<typeof grounds>;
    expect(questNavigation(route, w, { x: 0, y: 0, z: 0 }, goal, '1793-07', 0).kind).toBe('waypoint');
    const offRoute = { x: 0, y: 0, z: -4 };
    expect(questNavigation(route, w, offRoute, goal, '1793-07', 0.2, () => false))
      .toEqual({ point: goal, kind: 'goal', waypointLabel: true });
    expect(questNavigation(route, w, { x: 10, y: 0, z: 0 }, goal, '1793-07', 0.3))
      .toEqual({ point: goal, kind: 'goal', waypointLabel: false });
  });

  it('uses the objective marker when the search budget is spent', () => {
    const route = new QuestRoute();
    const goal = { x: 4, z: 0 };
    const w = {
      heightAt: () => 0, heightfield: { heightAt: () => 0 },
      collider: { hits: (x: number) => x > 1 && x < 3 },
      water: { depthInside: () => -Infinity },
    } as unknown as ReturnType<typeof grounds>;
    expect(questNavigation(route, w, { x: 0, y: 0, z: 0 }, goal, '1789', 0, () => false))
      .toEqual({ point: goal, kind: 'goal', waypointLabel: false });
  });

});

describe('campaign markers on the shipped collision data', () => {
  it('leads to Peter with the chair outdoors from the Ehrenhof and from the vestibule', () => {
    const w = grounds('1793-07', true);
    const chair = questMarker(k3, 'q.k3.nachmittag', 'stuhl');
    expect(chair.room).toBeNull();
    const peter = placements(k3Story).find((p) => p.npc === 'peter' && p.era === '1793-07')!;
    const withinTalkRange = talkRange({ x: peter.x!, z: peter.z! });
    for (const from of [
      { x: 1212, z: -1116 },
      { x: 1197.6, z: -1086.8, room: 'B02.1.eg-kopfvestibuel' },
    ]) {
      const walk = expectWalk(w, from, chair, withinTalkRange);
      expect(walk.entranceLegs).toHaveLength(0);
    }
  });

  it('takes the optional Küchenhof listen while following the markers to the upstairs crates', { timeout: 20000 }, () => {
    const w = grounds('1793-07', false);
    const { ctx, events, state, pressed, held, prompt } = chronikSession();
    const listened = vi.fn();
    const memory = 'clue.k3.kuechenhof';
    const cupboard = 'clue.k3.kisten';
    state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_1' };
    state.mutable.inventory.clues = [...ctx.content.clues.keys()].filter((id) => ![memory, cupboard, 'clue.k3.waffen'].includes(id));
    events.on('echo:start', listened);
    ctx.era.set('1793-07');
    const interact = (hold: boolean) => {
      held.mockReturnValue(hold);
      pressed.mockReturnValueOnce(true);
      for (let i = 0; i < (hold ? 55 : 1); i++) chronik.update(1 / 60, ctx);
      held.mockReturnValue(false);
    };
    const visit = (position: Spot) => {
      ctx.player.position.set(position.x, position.y ?? w.heightAt(position.x, position.z), position.z);
      chronik.update(1 / 60, ctx);
      chronik.frame(1 / 60, ctx);
      const [key, text] = prompt.mock.lastCall ?? [];
      if (key === 'E' && (text === 'chronik.prompt.listen' || text === 'chronik.prompt.both')) interact(true);
    };
    try {
      const from = { x: 1212, z: -1180 };
      visit(from);
      expect(listened).toHaveBeenCalledExactlyOnceWith({ id: memory });
      const walk = (start: Spot, goal: WayPoint, id: string) => {
        const { where } = ctx.content.clues.get(id)!;
        const result = follow(w, start, goal, inRange(where, where.radius), (p) => visit(p.position));
        expect(result.reached, result.trace).toBe(true);
        visit(result.end);
        interact(false);
        return result;
      };
      const weapons = walk(from, questMarker(k3, 'q.k3.buch', 'waffen'), 'clue.k3.waffen');
      expect(state.state.inventory.clues).toContain('clue.k3.waffen');
      walk(weapons.end, questMarker(k3, 'q.k3.buch', 'kisten'), cupboard);
      expect(state.state.inventory.clues).toContain(cupboard);
    } finally {
      chronik.dispose();
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });

  it('keeps campaign NPC placements clear of the shipped doorways and their approaches', () => {
    const { h1789 } = loadPalaceData();
    const conflicts: string[] = [];
    for (const story of [tourStory, k1Story, k2Story, k3Story, k4Story]) {
      for (const p of placements(story)) {
        if (p.era === 'today') continue;
        const plan = ERA_INFO[p.era as Era].palace === 'ruin' ? ruinPlan : shippedPlan;
        const room = plan.rooms.find((r) => r.roomId === p.room || r.id === p.room);
        const x = p.x ?? room?.cx;
        const z = p.z ?? room?.cz;
        if (x === undefined || z === undefined) continue;
        const y = room?.floor ?? h1789.heightAt(x, z);
        for (const d of plan.doors) {
          if (Math.abs(y - d.floor) > 1.7) continue;
          const dx = x - d.cx;
          const dz = z - d.cz;
          const depth = dx * d.nx + dz * d.nz;
          const lateral = Math.abs(dx * d.tx + dz * d.tz);
          if (depth >= -1.55 && depth <= d.depth + (d.stoop?.length ?? 0) + 1.55 && lateral <= d.width / 2 + 0.35) {
            conflicts.push(`${story.chapter}/${p.npc} at ${x},${z} by ${plan.rooms[d.a]?.roomId}`);
          }
        }
      }
    }
    expect(conflicts).toEqual([]);
  });
  it('fits the July marker route to the Strohmann in one lantern before any refill pickup', { timeout: 30000 }, () => {
    const world = grounds('1793-07', true);
    const [afternoon, book, boss] = ['q.k3.nachmittag', 'q.k3.buch', 'q.k3.strohmann']
      .map((id) => (k3.quests as QuestDef[]).find((q) => q.id === id)!);
    const spawnOf = (name: string) => placements(k3Story).find((p) => p.npc === name)! as Spot;
    const marker = (q: QuestDef, id: string): Spot & { r?: number } => {
      const o = q.objectives.find((objective) => objective.id === id)!;
      return o.where ?? o.place?.[0] ?? o.spawn?.[0] ?? (() => { throw new Error(`Missing point for ${q.id}/${id}`); })();
    };
    const legs = [
      marker(afternoon!, 'ehrenhof'), marker(afternoon!, 'stroh'), marker(afternoon!, 'stuhl'),
      marker(afternoon!, 'schatten'), { ...marker(afternoon!, 'korb'), r: PICKUP_REACH },
      { ...spawnOf('hanne'), r: TALK_R }, { ...spawnOf('soll'), r: TALK_R },
      ...['schatten', 'waffen', 'kisten', 'galerie', 'falltuer', 'buch'].map((id) => marker(book!, id)),
      { ...marker(book!, 'seite'), r: PICKUP_REACH }, marker(boss!, 'hof'), marker(boss!, 'strohmann'),
    ];
    let at: Spot = { x: 1210, z: -1114 };
    let walk = 0;
    for (const goal of legs) {
      const leg = expectWalk(world, at, goal);
      at = leg.end;
      walk += leg.seconds;
    }

    const duration = (beat: 'k3_1' | 'k3_2') => (k3Story as StoryFile).beats.find((b) => b.id === beat)?.enter
      ?.find((a) => a.do === 'meter' && a.id === 'oil');
    const oil = duration('k3_1');
    const refillsBeforeBoss = [afternoon, book].flatMap((q) => q?.rewards?.items ?? [])
      .filter(({ item }) => item === 'item.lampenoel');
    expect(refillsBeforeBoss).toHaveLength(0);
    expect(duration('k3_2')).toMatchObject({ seconds: 720 });
    // Charge every walking second at the outdoor rate. Two three-minute non-boss fights and two
    // minutes of reading, missed turns and positioning leave a conservative marker-only allowance.
    expect(oil).toMatchObject({ seconds: 720 });
    if (oil?.do !== 'meter') throw new Error('No July oil meter');
    expect(walk + 2 * 180 + 120).toBeLessThan(oil.seconds!);
  });

  it('leads around B03 to the Waffensammlung from either end of its passage', { timeout: 30000 }, () => {
    const w = grounds('1793-07', false);
    const target = questMarker(k3, 'q.k3.buch', 'waffen');

    const roomEntries: string[] = [];
    w.interiorContext.events.on('room:enter', ({ roomId }) => roomEntries.push(roomId));
    for (const from of [{ x: 1221.2, z: -1139.8 }, { x: 1218, z: -1163.6 }]) {
      roomEntries.length = 0;
      const walk = expectWalk(w, from, target);
      expect(roomEntries).toContain('B04.1.eg-waffensammlung');
      expect(roomEntries).not.toContain('B03.1.eg-durchfahrt');
      expect(walk.entranceLegs.length).toBeGreaterThan(0);
      expect(walk.entranceLegs.every((point) => point.x < 1202)).toBe(true);
    }
    const clue = clues.get('clue.k3.waffen')!;
    const arrival = inRange(clue.where, clue.where.radius);
    const plan = w.walkingPlan!;
    for (const door of plan.doors.filter((d) => d.b === -1 && ['KB-B03', 'KB-B04'].includes(d.building))) {
      const out = door.depth + (door.stoop?.length ?? 0) + 1.2;
      // Continue can put the player in a reveal with no route or remembered direction.
      for (const n of [out, door.depth / 2, -1.2]) {
        const from = { x: door.cx + door.nx * n, y: door.floor, z: door.cz + door.nz * n };
        expectWalk(w, from, target, arrival);
      }
    }
    expect(checkInteriorStarts(w, target, new Set(['KB-B03']), arrival)).toEqual([]);
  });

  it('chooses another connected exterior door when the closest reveal has no walking lane', () => {
    const target = questMarker(k3, 'q.k3.buch', 'waffen');
    const query = new PlanQuery(shippedPlan);
    const doors = shippedPlan.doors.filter((door) => door.b < 0 && door.building === 'KB-B04');
    const door = doors.find((door) => Math.hypot(door.cx - 1197, door.cz + 1163) < 3)!;
    const out = door.depth + (door.stoop?.length ?? 0) + 1.2;
    const x = door.cx + door.nx * out, z = door.cz + door.nz * out;
    const next = () => nextRoomRoute(query, target.x, target.z, x, z, door.floor, target.room)?.traversal?.index;
    expect(next()).toBe(door.index);
    const t = door.width / 2;
    query.setSolids('test-obstruction', [{
      ax: door.cx - door.tx * t, az: door.cz - door.tz * t,
      bx: door.cx + door.tx * t, bz: door.cz + door.tz * t,
      y0: door.floor, y1: door.top, kind: 'block', building: door.building,
    }]);
    expect(next()).toBe(doors.find((entry) => entry !== door)!.index);
  });

  it('takes the east approach around the courtyard and leads out from the Südflügel window', { timeout: 20000 }, () => {
    const w = grounds('1789', false);
    const goal = { ...questMarker(k1, 'q.k1.ankunft', 'wechsel'), r: 2 };
    const avoid = (x: number, z: number) => pointInRing(x, z, EHRENHOF_COURTYARD);
    const east = follow(w, { x: 1267, z: -1092 }, goal, undefined,
      ({ position }) => expect(avoid(position.x, position.z)).toBe(false), avoid);
    expect(east.reached && east.valid, east.trace).toBe(true);
    const outside = { x: 1191.5, z: -1112.5, room: null };
    const location = { x: 1236, z: -1100 };
    const position = { ...location, y: w.heightAt(location.x, location.z) };
    const locationLead = questNavigation(new QuestRoute(), w, position, outside, '1789', 0, () => false, avoid);
    expect(locationLead.kind).toBe('door');
    expect(locationLead.point).not.toBe(outside);
    const exit = follow(w, location, goal, undefined, undefined, avoid);
    expect(exit.reached && exit.valid, exit.trace).toBe(true);
  });

  it('starts an outdoor objective through the doors of every walkable palace room', () => {
    const w = grounds('1789', true);
    const outside = { x: 1300, z: -1070, room: null };
    const disconnected: string[] = [];
    for (const room of cataloguePlan.rooms) {
      const anchor = w.roomAnchor!(room.roomId)!;
      const p = { ...anchor, y: w.heightAt(anchor.x, anchor.z, anchor.y) };
      if (room.kind === 'passage' || w.spaceAt?.(p.x, p.z, p.y) !== room.index) continue;
      const nav = questNavigation(new QuestRoute(), w, p, outside, '1789', 0, () => false);
      if (nav.kind === 'door') continue;
      disconnected.push(room.roomId);
      // These upper shells have no stair landing. They are inaccessible from the playable palace.
      const enter = w.routeTo!(p.x, p.z, outside.x, outside.z, w.heightAt(outside.x, outside.z), room.roomId);
      expect(enter, room.roomId).toBeNull();
    }
    expect(disconnected).toEqual(['B01.2.og-wintergarten', 'B01.2.og-durchgang-nord']);
  });

  it('follows the west marker into inspection range and visits the arrival beats in order', () => {
    const story = k1Story as StoryFile;
    const save = createInitialState();
    const slice = createStorySlice();
    const id = 'q.k1.ankunft';
    const defs = (k1.quests as QuestDef[]).map((q) => [q.id, { ...q, chapter: 'k1' }] as const);
    const book = new QuestBook(new Map(defs), createQuestSlice(), {
      flags: save.flags, codex: [], now: () => 0, rng: () => 0,
      emit: (event, payload) => engine.onEvent(event, payload),
    });
    const engine = new StoryEngine([story], () => slice, {
      run(actions) {
        for (const a of actions) {
          if (a.do === 'flag') {
            for (const [key, value] of Object.entries(a.set)) {
              if (value === null) delete save.flags[key];
              else save.flags[key] = value;
            }
          }
          if (a.do === 'grant') {
            save.inventory.clues.push(a.clue);
            book.handle('clue:found', { id: a.clue });
          }
          if (a.do === 'quest' && a.op === 'progress' && a.objective) book.progress(a.id, a.objective, a.n, true);
        }
      },
      chapterEntered() {}, beatEntered() {}, chapterCompleted() {},
    });
    const tick = (p: Spot) => engine.tick(1 / 60, {
      ...p, era: '1789', flags: save.flags, inventory: save.inventory, chronik: {}, scan: 0,
      map: false, stance: 'stand', lantern: false, caseFacts: () => null,
    });
    const arrival = book.def(id)!;
    function lead(from: Spot, step: string): { target: WayPoint; reached: Arrival | undefined } {
      const open = book.openObjectives(arrival);
      expect(open.map((o) => o.id)).toEqual([step]);
      const o = open[0]!;
      const target = objectiveTarget(arrival, o, {
        era: '1789', player: from, npc: () => null, pickups: () => [],
        clue: (id) => {
          const c = clues.get(id);
          return c ? { ...c.where, r: c.where.radius, eras: [c.where.era].flat() } : null;
        },
      })!;
      return { target, reached: objectiveArrival(arrival, o, target) };
    }

    book.offer(id);
    engine.goto('k1', 'k1_0c');
    // Even the reported distance-zero position cannot advance the arrival quest.
    const courtyard = { x: 1222, z: -1116 };
    book.tick(1, { ...courtyard, era: '1789' }, () => Infinity);
    tick(courtyard);
    expect(slice.beat).toBe('k1_0c');
    const table = clues.get('clue.k1.brief')!.where;
    const gate = lead(table, 'wechsel');
    const closed = grounds('1789', false);
    expect(visibleLeg(table, gate.target, questGroundBlocked(closed))).toBe(false);
    const walk = expectWalk(closed, table, gate.target, gate.reached);
    expect(walk.legs.some((p) => p.x < 1199 && p.z < -1060), walk.trace).toBe(true);
    expect([...walk.legs, walk.end].every((p) => !pointInRing(p.x, p.z, EHRENHOF_COURTYARD)), walk.trace).toBe(true);
    tick(walk.end);
    expect(slice.beat).toBe('k1_0c');

    // The court runtime emits this only after the hold and the inspection ring.
    save.flags['court.admitted'] = true;
    book.handle('court:admitted', { watcher: 'gardist-tor' });
    tick(walk.end);
    expect(slice.beat).toBe('k1_1');
    interiors.dispose();
    const open = grounds('1789', true);
    const echo = lead(walk.end, 'wache');
    const heard = expectWalk(open, walk.end, echo.target, echo.reached);
    expect(pointInRing(heard.end.x, heard.end.z, EHRENHOF_COURTYARD)).toBe(true);
    save.inventory.clues.push('clue.k1.wache');
    book.handle('echo:end', { id: 'clue.k1.wache' });
    tick(heard.end);
    tick(heard.end);
    expect(book.state(id)).toBe('done');
    expect(book.progressOf(id)?.counts).toMatchObject({ wechsel: 1, wache: 1, fluegel: 1 });
    expect(slice.beat).toBe('k1_2');
    expect(slice.doneBeats).toEqual(['k1/k1_0c', 'k1/k1_1']);
  });

  it('follows the marker back to Liese after the Bleiche fight', () => {
    const w = grounds('1789', false, 'bleiche');
    const goal = { x: 1004.85, z: -870.3, r: 4.5 };
    for (const from of [{ x: 998, z: -890 }, { x: 1006, z: -895 }, { x: 991, z: -897 }]) {
      const result = follow(w, from, goal);
      expect(result.reached, result.trace).toBe(true);
      expect(result.kindReversals, result.trace).toBe(0);
    }
  });

  it('walks the frost trail without aggro from the quest detour or either cache', { timeout: 20000 }, () => {
    const era = '1793-02';
    const w = grounds(era, false, 'apfelallee');
    const terrain = loadWorldData();
    const pois = generatePois(undefined, { blocked: (x, z) =>
      terrain.footprints.footprintAt(x, z) >= 0 || terrain.h1789.slopeDeg(x, z) > 26 || terrain.water(x, z) });
    const caches = pois.filter((p) => p.kind === 'cache' && p.id.startsWith('poi.k2-allee.'));
    expect(caches.map((p) => p.id)).toEqual(['poi.k2-allee.1', 'poi.k2-allee.4']);
    const groups: Record<string, EnemyGroupState> = {};
    const extra = (k2.quests as QuestDef[]).find((q) => q.id === 'q.k2.spur')!.objectives.find((o) => o.id === 'streuner')!;
    expect(extra.optional).toBe(true);
    for (const s of extra.spawn!) upsertGroup(groups, { ...s, group: s.group!, quest: 'q.k2.spur', objective: extra.id, tier: 2 });
    // Stand the guards up before the walk. This includes a save with the guards already present.
    for (const cache of caches) upsertGroup(groups, cacheGuardSpawn(cache));
    const mist = groups['poi.k2-allee.4']!;
    expect(openingPackSize(mist.group, mist.count)).toBe(mist.count);
    expect(escortsOf(mist)).toEqual([{ kind: 'nebelweber', n: 1 }, { kind: 'foliant', n: 1 }]);
    expect(waveOf(mist)).toEqual([{ kind: 'nebelling', n: 2 }]);
    const sim = new CombatSim({ heightAt: (x, z) => w.heightfield.heightAt(x, z) }, groups, {
      gentle: false, reducedMotion: false, sweep: false, konter: false, waerme: false, dritter: false,
      stats: deriveStats({ level: 5, talents: {}, equipped: { weapon: 'item.stab.eisen', charms: [] } }, {}),
    });
    const contacts: string[] = [];
    const seen = new Set<string>();
    const step = ({ position: { x, y, z }, yaw }: Player) => {
      for (const event of sim.step(1 / 60, { x, y, z, yaw, moveX: 0, moveZ: 0, attackDown: false, attackPressed: false, bannPressed: false, dodgePressed: false, running: false, blocked: false, safe: null, era, time: 'night' })) {
        if (event.type === 'spawned') seen.add(event.e.group);
        if (event.type === 'aggro' && event.on) contacts.push(`${event.e.group} at ${x.toFixed(1)}, ${z.toFixed(1)}`);
      }
    };
    const goals = [
      { x: 1500, z: -542, r: 16 },
      { x: 1478, z: -584, r: 7 },
      { x: 1275, z: -960, r: 34 },
    ];
    let from = { x: 1672, z: -408 };
    for (const goal of goals) {
      const result = follow(w, from, goal, undefined, step);
      expect(result.reached, result.trace).toBe(true);
      from = result.end;
    }
    expect([...seen].sort()).toEqual(['k2.spur', 'poi.k2-allee.1']);
    expect(contacts).toEqual([]);
  });

  it('walks through the Parforce terrace and Orangerie marker handoffs', { timeout: 20000 }, () => {
    const w = grounds('1793-02', false);
    const beat = (k2Story as StoryFile).beats.find((b) => b.id === 'k2_10')!;
    let position: Spot = { x: 1222, z: -1118 };
    const steps = ['horn', 'terrasse', 'ost', 'w4', 'hang-ost', 'hang'];
    for (const [index, step] of steps.entries()) {
      const reaction = beat.on!.find((r) => r.id === `k2_10-${step}`)!;
      const goal = reaction.do.find((a) => a.do === 'objective')!;
      const next = beat.on!.find((r) => r.id === `k2_10-${steps[index + 1]}`);
      const area = next && 'all' in next.when ? next.when.all.find((c) => 'enter' in c) : null;
      const reached = area && 'enter' in area ? inRange(area.enter, area.enter.r) : undefined;
      const result = expectWalk(w, position, { x: goal.x!, z: goal.z!, r: 6 }, reached);
      position = result.end;
    }
  });

  it('walks back from the dam to Landremont’s missed memory', { timeout: 20000 }, () => {
    const w = grounds('1793-02', false);
    const beat = (k2Story as StoryFile).beats.find((b) => b.id === 'k2_11')!;
    const recovery = beat.on!.find((r) => r.id === 'k2_11-erinnerung')!.do[0]!;
    expect(recovery.do).toBe('objective');
    if (recovery.do !== 'objective') throw new Error('Missing recovery objective');
    expectWalk(w, { x: 819, z: -875 }, { x: recovery.x!, z: recovery.z!, r: 24 });
  });

  it('walks from the Hofgärtner’s table to the inspection point around the west end', () => {
    const w = grounds('1789', false);
    const from = { x: 1226, z: -1003 };
    const to = { x: 1191, z: -1113 };
    expect(visibleLeg(from, to, questGroundBlocked(w))).toBe(false);
    const { legs } = expectWalk(w, from, to);
    expect(legs.some((p) => p.x < 1199 && p.z < -1060), JSON.stringify(legs)).toBe(true);
  });

  it('walks into the Pfeilersaal from the garden without stalling on the stoop grade', () => {
    const w = grounds('1789', true);
    const target = { x: 1245.4, z: -958.5, room: 'B10.1.s-pfeilersaal' };
    expectWalk(w, { x: 1272, z: -988 }, target);
  });

  it('walks from the Ehrenhof into the Registratur through the north passage and back to the kitchens', () => {
    const w = grounds('1789', true);
    const from = { x: 1203, z: -1115 };
    const to = { x: 1202, z: -1153, room: 'B03.1.eg-registratur' };
    expect(visibleLeg(from, to, questGroundBlocked(w))).toBe(false);
    const { legs, end } = expectWalk(w, from, to);
    expect(legs.some((p) => p.x > 1216 && p.z < -1132 && p.z > -1160), JSON.stringify(legs)).toBe(true);
    expect(Math.hypot(end.x - to.x, end.z - to.z)).toBeLessThan(2);
    expectWalk(w, { ...end, room: to.room }, { x: 1212, z: -1180 });
  });

  it('follows the Prunktreppe to the upper Festsaal while the south exit is available', () => {
    const w = grounds('1793-07', false);
    const target = { x: 1265.8, z: -1126.8, room: 'B01.2.og-festsaal' };
    const { y } = expectWalk(w, { x: 1225, z: -1118 }, target);
    expect(y).toBeCloseTo(w.roomAnchor!(target.room)!.y);
    const exit = { x: 1225, z: -1118 };
    expectWalk(w, target, exit);
  });

  it('recovers from every round-3 stall and follows the Nordflügel passage to Hanne', () => {
    const w = grounds('1789', true);
    const gate = { x: 1191, z: -1113, r: 2 };
    const hanne = { x: 1287, z: -1228, r: 3 };
    for (const from of [{ x: 1197, z: -1072 }, { x: 1190, z: -1079 }]) expectWalk(w, from, gate);
    for (const from of [
      { x: 1202.7, z: -1148.5, room: 'B03.1.eg-registratur' },
      { x: 1221.2, z: -1140.8 },
      { x: 1234.5, z: -1186.3 },
    ]) expectWalk(w, from, hanne);
  }, 15000);

  const chapters = [[k1, k1Story], [k2, k2Story], [k3, k3Story], [k4, k4Story]] as const;
  for (const [file, story] of chapters) {
    it(`checks each ${story.chapter} quest marker leg from the preceding objective or giver`, () => {
      const authored = placements(story);
      let precedingMain: Spot = spring;
      const byEra = new Map<Era, { quest: QuestDef; target: WayPoint; start: Spot; objective: string; arrival?: Arrival }[]>();
      for (const q of file.quests as QuestDef[]) {
        let prev: Spot = q.kind === 'main' ? precedingMain : spring;
        if (q.id === 'q.k1.kleider') prev = spring;
        const era = q.era as Era;
        const point = (id: string) => {
          const placed = authored.filter((n) => n.npc === id && n.era === era && n.x !== undefined && n.z !== undefined);
          // Hanne moves from the Küchenhof to the garden gate after the Festsaal.
          return id === 'hanne' && (q.id === 'q.k3.festsaal' || q.id === 'q.k3.jaguar') ? placed.at(-1) : placed[0];
        };
        const add = (target: WayPoint, objective: string, targetEra: Era, arrival?: Arrival) => {
          const legs = byEra.get(targetEra) ?? [];
          legs.push({ quest: q, target, start: prev, objective, arrival });
          byEra.set(targetEra, legs);
          prev = target;
        };
        const giver = 'npc' in q.giver ? point(q.giver.npc) : undefined;
        if (giver?.x !== undefined && giver.z !== undefined) {
          const target: WayPoint = { x: giver.x, z: giver.z, room: giver.room ?? null, r: 2.5, kind: 'npc' };
          if (q.kind === 'main') add(target, 'quest giver', era, talkRange(target));
          else prev = target;
        }
        for (const o of q.objectives) {
          const deps = (player: Spot, pickup?: Spot): WayDeps => ({
            era, player,
            clue: (id) => {
              const c = clues.get(id);
              if (!c) return null;
              return { ...c.where, r: c.where.radius, eras: Array.isArray(c.where.era) ? c.where.era : [c.where.era] };
            },
            npc: (id) => {
              const n = point(id);
              return n?.x !== undefined && n?.z !== undefined ? { x: n.x, z: n.z, room: n.room, era } : null;
            },
            pickups: () => pickup ? [{ ...pickup, room: pickup.room ?? undefined }] : o.drop ? [{ ...player, room: player.room ?? undefined }] : [],
          });
          const targets = o.type === 'collect' && o.place?.length ? o.place.map((p) => objectiveTarget(q, o, deps(prev, p))) : [objectiveTarget(q, o, deps(prev))];
          for (const target of targets) {
            if (!target) continue;
            const shiftApproach = q.id === 'q.k1.karlslust' && o.id === 'terrasse' ||
              q.id === 'q.k2.spur' && o.id === 'zaun' || q.id === 'q.k3.nachmittag' && o.id === 'ehrenhof';
            const targetEra = shiftApproach ? 'today' : (target.era ?? era) as Era;
            add(target, o.id, targetEra, objectiveArrival(q, o, target));
          }
        }
        const turnin = turninOf(q);
        if (typeof turnin === 'object' && 'npc' in turnin) {
          const npc = point(turnin.npc);
          if (npc?.x !== undefined && npc.z !== undefined) {
            const target: WayPoint = { x: npc.x, z: npc.z, r: 2.5, room: npc.room ?? null, kind: 'npc' };
            add(target, 'turn-in', era, talkRange(target));
          }
        }
        if (q.kind === 'main') precedingMain = prev;
      }
      const stranded: string[] = [];
      const arrivals = new Map<Spot, Spot>();
      for (const [era, legs] of byEra) {
        const w = grounds(era, era === '1789');
        const verified = new Set<string>();
        for (const { quest, target, start, objective, arrival } of legs) {
          const { end, reached, valid, trace, buildings } = follow(w, arrivals.get(start) ?? start, target, arrival);
          if (reached) arrivals.set(target, end);
          const label = `${quest.id}.${objective} (${era})`;
          if (!reached || !valid) stranded.push(`${label}: ${trace}`);
          const key = `${target.x}/${target.z}/${target.room}/${target.r}`;
          if (!verified.has(key)) {
            verified.add(key);
            stranded.push(...checkInteriorStarts(w, target, buildings, arrival).map((failure) => `${label}, ${failure}`));
          }
        }
        interiors.dispose();
      }
      expect(stranded).toEqual([]);
    }, 180000);
  }
});
