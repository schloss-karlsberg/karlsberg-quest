import { readFileSync } from 'node:fs';
import { Group, type Vector3 } from 'three';
import { afterEach, beforeAll, expect, vi } from 'vitest';
import k1Story from '../content/story/01-kapitel-1.story.json';
import k1Pack from '../content/packs/kapitel-1.pack.json';
import k2Pack from '../content/packs/kapitel-2.pack.json';
import k3Pack from '../content/packs/kapitel-3.pack.json';
import k4Pack from '../content/packs/kapitel-4.pack.json';
import type { Clue } from '../src/content/types';
import type { Era } from '../src/core/era';
import { ERA_INFO } from '../src/core/era';
import { createInitialState } from '../src/core/state';
import { EventBus } from '../src/core/events';
import type { Input } from '../src/player/input';
import { PLAYER_RADIUS, Player } from '../src/player/player';
import type { Beat } from '../src/systems/story/types';
import { HOME } from '../src/systems/story/hub/home';
import { INSPECT_R } from '../src/systems/court/logic';
import { EHRENHOF_COURTYARD } from '../src/systems/court/zones';
import type { QuestDef, QuestObjective } from '../src/rpg/types';
import interiors from '../src/systems/interiors';
import { buildPlan, roomFloorAt } from '../src/systems/interiors/layout';
import { extractOpenings, palaceMesh } from '../src/systems/interiors/shell';
import type { IRoom } from '../src/systems/interiors/types';
import { QuestRoute, questNavigation, WAYPOINT_RADIUS } from '../src/systems/quests/routeLead';
import { lineFree } from '../src/world/route';
import { KENNEL_GATE_NEAR, KENNEL_YARD, gateFrame, kennelPromptAt } from '../src/systems/hunt/kennelGate';
import { TALK_R } from '../src/systems/npc';
import { PICKUP_REACH } from '../src/systems/progression';
import { objectiveTarget, storyMarkerRadius, type WayPoint } from '../src/systems/quests/wayfinding';
import { SetBuilder } from '../src/systems/scenery/builder';
import { passageCollision, passageFloor } from '../src/systems/scenery/passage';
import { GATE_CENTER, SETS } from '../src/systems/scenery/sets';
import { FootprintCollider, pointInRing } from '../src/world/collision';
import { WORLD_SETS } from '../src/systems/scenery/worldsets';
import { OPEN_GROUND, OPEN_SOLIDS, Palace, RUIN_KEEP } from '../src/world/palace';
import { loadPalaceData, loadPalaceFootprints } from './interiors-fixture';
import { interiorGame } from './interiors-runtime-fixture';
import { loadWorldData } from './world-data';

// Each file uses one real palace shell, terrain and catalogue. Reuse their derived data while
// every grounds() call still gets a fresh collider overlay, PlanQuery, player and systems state.
const sharedShell = vi.hoisted(() => ({ openings: null as readonly unknown[] | null }));
vi.mock('../src/systems/interiors/shell', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/systems/interiors/shell')>();
  const cache = new WeakMap<Parameters<typeof real.extractOpenings>[0], ReturnType<typeof real.extractOpenings>>();
  return { ...real, extractOpenings: ((geometry, buildings) => {
    const existing = cache.get(geometry);
    if (existing) return existing;
    const value = real.extractOpenings(geometry, buildings);
    cache.set(geometry, value);
    return value;
  }) satisfies typeof real.extractOpenings };
});

vi.mock('../src/systems/interiors/layout', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/systems/interiors/layout')>();
  const plans = new Map<string, ReturnType<typeof real.buildPlan>>();
  return { ...real, buildPlan: ((input) => {
    // Only the runtime plan of the shared shell uses this cache. All of these worlds have the
    // same catalogue and fixed terrain for each mode, including the intact passage floor.
    if (!sharedShell.openings || input.openings !== sharedShell.openings) return real.buildPlan(input);
    let plan = plans.get(input.mode);
    if (!plan) plans.set(input.mode, plan = real.buildPlan(input));
    return plan;
  }) satisfies typeof real.buildPlan };
});

vi.mock('../src/systems/interiors/builder', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/systems/interiors/builder')>();
  const buildings = new WeakMap<Parameters<typeof real.buildInterior>[0], Map<string, ReturnType<typeof real.buildInterior>>>();
  return { ...real, buildInterior: ((plan, id, look, terrain) => {
    let cache = buildings.get(plan);
    if (!cache) buildings.set(plan, cache = new Map());
    const key = JSON.stringify([id, look]);
    let data = cache.get(key);
    if (!data) cache.set(key, data = real.buildInterior(plan, id, look, terrain));
    // The builder data supplies collision and rendering inputs. Geometry, fire and materials
    // are still created afresh by interiors for each world.
    return data;
  }) satisfies typeof real.buildInterior };
});

vi.mock('../src/systems/interiors/lightmap', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/systems/interiors/lightmap')>();
  const grids = new WeakMap<Parameters<typeof real.bakeLight>[0], Map<string, ReturnType<typeof real.bakeLight>>>();
  return { ...real, bakeLight: ((plan, id, sun, cell) => {
    let cache = grids.get(plan);
    if (!cache) grids.set(plan, cache = new Map());
    const key = JSON.stringify([id, sun.x, sun.y, sun.z, cell]);
    let grid = cache.get(key);
    if (!grid) cache.set(key, grid = real.bakeLight(plan, id, sun, cell));
    return grid;
  }) satisfies typeof real.bakeLight };
});

export type Spot = { x: number; z: number; y?: number; room?: string | null };
export type Arrival = (player: Vector3, world: ReturnType<typeof grounds>) => boolean;
export const inRange = (point: Spot, radius: number): Arrival =>
  (player) => Math.hypot(player.x - point.x, player.z - point.z) <= radius;

export const talkRange = (npc: Spot): Arrival => (player, world) =>
  inRange(npc, TALK_R)(player, world) &&
  (!npc.room || lineFree(player.x, player.z, npc.x, npc.z, (x, z) => world.collider.hits(x, z, 0.08, player.y), 0.2));

export function objectiveArrival(q: QuestDef, o: QuestObjective, target: WayPoint): Arrival | undefined {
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
export const spring = HOME.spawn;
export const clues = new Map(([k1Pack, k2Pack, k3Pack, k4Pack].flatMap((p) => p.clues as Clue[])).map((c) => [c.id, c]));

type Placement = { do?: string; npc?: string; x?: number; z?: number; room?: string; era?: string; [key: string]: unknown };
export function placements(node: unknown): Placement[] {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(placements);
  const p = node as Placement;
  return p.do === 'npc' && p.npc && p.era && (p.x !== undefined || p.room) ? [p] : Object.values(p).flatMap(placements);
}

const palace = new Palace();
const { rooms, footprints } = loadPalaceData();
const openGroundRings = footprints.map((f) => OPEN_GROUND.includes(f.id) ? [] : f.ring);
const footprintsById = new Map(footprints.map(({ id }, index) => [id, index]));
const dressing = new Map<string, ReturnType<SetBuilder['build']>['solids']>();
export let shippedPlan: ReturnType<typeof buildPlan>;
export let ruinPlan: ReturnType<typeof buildPlan>;
beforeAll(async () => {
  // Run the same GLB merge and door extraction as the browser once, for all route starts.
  vi.stubGlobal('ProgressEvent', class extends Event {});
  const glb = readFileSync(new URL('../public/data/palace/buildings.glb', import.meta.url));
  await palace.load(`data:application/octet-stream;base64,${glb.toString('base64')}`, loadPalaceFootprints());
  const { h1789 } = loadWorldData();
  const detailed = new Set(footprints.filter((f) => f.interior === 'detailed').map((f) => f.id));
  const byIndex = new Map(palace.buildings.filter((b) => detailed.has(b.id)).map((b) => [b.index, b.id]));
  const openings = extractOpenings(palaceMesh(palace.object)!.geometry, byIndex);
  const inputs = { rooms, footprints, terrain: (x: number, z: number) => h1789.heightAt(x, z), openings };
  shippedPlan = buildPlan({ ...inputs, mode: 'intact' });
  ruinPlan = buildPlan({ ...inputs, mode: 'ruin' });
  sharedShell.openings = openings;
});

/** A remote outdoor leg can use the shipped terrain and solid shells without streaming rooms. */
export function grounds(era: Era, gateOpen: boolean, extraSet?: string, withInteriors = true) {
  const initial = createInitialState();
  initial.era = era;
  const g = interiorGame(initial, true, palace, withInteriors);
  const w = g.ctx.world;
  const index = (id: string) => footprintsById.get(id) ?? -1;
  const mode = ERA_INFO[era].palace;
  const overlay = w.collider.overlay;
  Object.assign(w, { collider: new FootprintCollider(openGroundRings) });
  w.collider.overlay = overlay;
  w.collider.enabled = mode === 'intact';
  w.collider.keep = mode === 'ruin' ? new Set(RUIN_KEEP.map(index)) : new Set();
  const terrain = loadWorldData();
  Object.assign(w, { water: { depthInside: (x: number, z: number) => era !== '1793-02' && terrain.water(x, z) ? 1 : -Infinity } });
  if (mode === 'intact') {
    const pass = passageCollision(index('KB-B07'));
    w.collider.setSolids('open', [...OPEN_SOLIDS, ...pass.solids]);
    courtGate(w.collider, footprints, gateOpen);
    Object.assign(w, { floorPatch: passageFloor });
  }
  const heightAt = w.heightAt.bind(w);
  w.heightAt = (x, z, y) => w.floorPatch?.(x, z, w.heightfield.heightAt(x, z)) ?? heightAt(x, z, y);
  const sets = [...SETS, ...WORLD_SETS.filter((set) => set.id === extraSet)];
  for (const set of sets.filter((s) => s.eras.includes(era))) {
    const key = JSON.stringify([set.id, era, gateOpen]);
    let solids = dressing.get(key);
    if (!solids) {
      const builder = new SetBuilder((x, z) => w.heightfield.heightAt(x, z));
      set.build(builder, { era, gateOpen: Number(gateOpen) });
      dressing.set(key, solids = builder.build(set.id).solids);
    }
    w.collider.setSolids(set.id, solids);
  }
  if (withInteriors) interiors.frame(0, g.ctx);
  if (withInteriors && mode !== 'hidden') {
    // Warm the palace interiors so the follower also meets their streamed furniture colliders.
    Object.assign(g.ctx, { assets: { model: async () => ({ scene: new Group(), animations: [] }) } });
    const original = g.player.position.clone();
    for (const [x, z] of [[1221, -1140], [1200, -1185], [1245, -960], [1300, -1220]] as const) {
      g.player.position.set(x, w.heightfield.heightAt(x, z), z);
      g.hooks.build();
    }
    g.player.position.copy(original);
  }
  return Object.assign(w, { interiorContext: g.ctx, walkingPlan: !withInteriors ? null : mode === 'intact' ? shippedPlan : mode === 'ruin' ? ruinPlan : null });
}

function courtGate(collider: FootprintCollider, footprints: { id: string }[], open: boolean): void {
  const index = (id: string) => footprints.findIndex((f) => f.id === id);
  const { zones } = passageCollision(index('KB-B07'));
  collider.setPassZones('open', open ? [...zones, { poly: index('KB-B39'), x: GATE_CENTER[0], z: GATE_CENTER[1], r: 1.75 }] : zones);
}

/** Change only the admitted gate while the same visitor continues through it. */
export function openCourtGate(w: ReturnType<typeof grounds>): void {
  courtGate(w.collider, w.interiorContext.data.footprints.buildings, true);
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
  movementEvents?: EventBus;
}

export function follow(w: ReturnType<typeof grounds>, from: Spot, goal: Spot & { r?: number }, arrival?: Arrival, onStep?: (player: Player) => void, avoid?: (x: number, z: number) => boolean, options: FollowOptions = {}) {
  const route = new QuestRoute();
  const waterDepth = (x: number, z: number) => w.surfaceOverride?.(x, z) ? -Infinity : w.water.depthInside(x, z);
  let stopped = false;
  const player = new Player({
    heightAt: (x, z) => w.heightAt(x, z),
    collide: (x, z, r) => w.collider.resolve(x, z, r),
    waterDepth, bounds: () => w.heightfield.bounds, coverAt: (x, z) => w.coverAt?.(x, z) ?? 0,
    surfaceAt: (x, z) => w.surfaceAt?.(x, z) ?? 'gravel', canFly: () => false,
  }, { isDown: (key: string) => !stopped && (key === 'forward' || (options.sprint && key === 'sprint')), wasPressed: () => false } as unknown as Input, options.movementEvents ?? new EventBus());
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
  let stoppedInWindow = false;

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
    stoppedInWindow ||= stopped;
    if (i % 180 === 179) {
      // A stop that ends inside the three seconds is no dead end: walking resumed only just now.
      if (!stoppedInWindow && Math.hypot(p.x - checkpoint.x, p.z - checkpoint.z) < 0.4) break;
      checkpoint = { x: p.x, z: p.z };
      stoppedInWindow = false;
    }
  }
  const end = { x: p.x, z: p.z, y: p.y };
  const trace = JSON.stringify({ from, goal, end, y: p.y, leads: leads.slice(-10), legs: legs.slice(-10), room: w.spaceAt?.(p.x, p.z, p.y), outdoorEntries: [...outdoorEntries], loop, reversals, kindReversals, longestNear });
  return { reached: close(), seconds: ticks / 60, buildings, legs, entranceLegs, end, y: p.y, trace, kindReversals,
    valid: !loop && longestNear <= 5 && reversals <= 2 && kindReversals <= 5 && outdoorEntries.size === 0 };
}

export function within(a: Spot, b: Spot, distance: number) {
  return Math.hypot(a.x - b.x, a.z - b.z) <= distance;
}

export function roomForGoal(w: ReturnType<typeof grounds>, goal: Spot) {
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

export function checkInteriorStarts(w: ReturnType<typeof grounds>, goal: Spot & { r?: number }, buildingIds: Set<string>, arrival?: Arrival) {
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

export function expectWalk(w: ReturnType<typeof grounds>, from: Spot, goal: Spot & { r?: number }, arrival?: Arrival) {
  const result = follow(w, from, goal, arrival);
  expect(result.reached && result.valid, result.trace).toBe(true);
  return result;
}

export function authoredMarker(beat: Beat, id: string, chapter?: string): Spot & { r: number } {
  const a = [...beat.enter ?? [], ...(beat.on ?? []).flatMap((r) => r.do)]
    .find((a) => a.do === 'objective' && a.id === id && a.x !== undefined && a.z !== undefined);
  if (a?.do !== 'objective' || a.x === undefined || a.z === undefined) throw new Error(`Missing marker ${id} in ${beat.id}`);
  return { x: a.x, z: a.z, r: storyMarkerRadius(chapter, beat.id, false) };
}

export function questMarker(file: { quests: unknown[] }, quest: string, objective: string): WayPoint {
  const q = (file.quests as QuestDef[]).find((q) => q.id === quest)!;
  return objectiveTarget(q, q.objectives.find((o) => o.id === objective)!, {
    era: q.era!, player: spring, clue: () => null, npc: () => null, pickups: () => [],
  })!;
}
