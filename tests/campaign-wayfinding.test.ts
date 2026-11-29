import { Group } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import k1 from '../content/quests/01-kapitel-1.quests.json';
import k2 from '../content/quests/02-kapitel-2.quests.json';
import k3 from '../content/quests/03-kapitel-3.quests.json';
import k4 from '../content/quests/04-kapitel-4.quests.json';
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
import { createInitialState } from '../src/core/state';
import { EventBus } from '../src/core/events';
import type { Input } from '../src/player/input';
import { Player } from '../src/player/player';
import { HOME } from '../src/systems/story/hub/home';
import { turninOf } from '../src/systems/quests/logic';
import type { QuestDef } from '../src/rpg/types';
import interiors from '../src/systems/interiors';
import { QuestRoute, questGrade, questGroundBlocked, questNavigation, visibleLeg, WAYPOINT_RADIUS } from '../src/systems/quests/routeLead';
import { objectiveTarget, type WayDeps, type WayPoint } from '../src/systems/quests/wayfinding';
import { CombatSim } from '../src/systems/combat/sim';
import { escortsOf, openingPackSize, waveOf } from '../src/systems/combat/packs';
import { upsertGroup } from '../src/systems/combat/rules';
import { deriveStats } from '../src/rpg/stats';
import type { EnemyGroupState } from '../src/rpg/types';
import { cacheGuardSpawn, generatePois } from '../src/systems/travel/pois';
import { SetBuilder } from '../src/systems/scenery/builder';
import { passageCollision, passageFloor } from '../src/systems/scenery/passage';
import { GATE_CENTER, SETS } from '../src/systems/scenery/sets';
import { WORLD_SETS } from '../src/systems/scenery/worldsets';
import { FootprintCollider } from '../src/world/collision';
import { OPEN_GROUND, OPEN_SOLIDS, RUIN_KEEP } from '../src/world/palace';
import { interiorGame } from './interiors-runtime-fixture';
import { loadWorldData } from './world-data';

type Spot = { x: number; z: number; room?: string };
const spring = HOME.spawn;
const clues = new Map(([k1Pack, k2Pack, k3Pack, k4Pack].flatMap((p) => p.clues as Clue[])).map((c) => [c.id, c]));

type Placement = { do?: string; npc?: string; x?: number; z?: number; room?: string; era?: string; [key: string]: unknown };
function placements(node: unknown): Placement[] {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(placements);
  const p = node as Placement;
  return p.do === 'npc' && p.npc && p.era && (p.x !== undefined || p.room) ? [p] : Object.values(p).flatMap(placements);
}

function grounds(era: Era, gateOpen: boolean, extraSet?: string) {
  const initial = createInitialState();
  initial.era = era;
  const g = interiorGame(initial);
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
  if (mode === 'intact') {
    // Warm the palace interiors so the follower also meets their streamed furniture colliders.
    Object.assign(g.ctx, { assets: { model: async () => ({ scene: new Group(), animations: [] }) } });
    const original = g.player.position.clone();
    for (const [x, z] of [[1221, -1140], [1200, -1185], [1245, -960], [1300, -1220]] as const) {
      g.player.position.set(x, w.heightfield.heightAt(x, z), z);
      g.hooks.build();
    }
    g.player.position.copy(original);
  }
  return w;
}

afterEach(() => interiors.dispose());

function follow(w: ReturnType<typeof grounds>, from: Spot, goal: Spot & { r?: number }, onStep?: (player: Player) => void) {
  const route = new QuestRoute();
  const waterDepth = (x: number, z: number) => w.surfaceOverride?.(x, z) ? -Infinity : w.water.depthInside(x, z);
  const player = new Player({
    heightAt: (x, z): number => w.heightAt(x, z, player.position.y),
    collide: (x, z, r) => w.collider.resolve(x, z, r, player.position.y),
    waterDepth, bounds: () => w.heightfield.bounds, coverAt: () => 0,
    surfaceAt: () => 'gravel', canFly: () => false,
  }, { isDown: (key: string) => key === 'forward', wasPressed: () => false } as unknown as Input, new EventBus());
  const startY = from.room ? w.roomAnchor!(from.room)!.y : w.heightfield.heightAt(from.x, from.z) + 0.6;
  player.position.set(from.x, startY, from.z);
  player.teleport(from.x, from.z);
  const p = player.position;
  const room = goal.room ? w.roomAnchor!(goal.room) : null;
  const goalSpace = room ? w.spaceAt?.(goal.x, goal.z, room.y) : undefined;
  const close = () => Math.hypot(p.x - goal.x, p.z - goal.z) <= (goal.r ?? 1.6) &&
    (!room || (Math.abs(p.y - room.y) < 1.2 && w.spaceAt?.(p.x, p.z, p.y) === goalSpace));
  const leads: string[] = [];
  const legs: Spot[] = [from];
  let checkpoint = { x: p.x, z: p.z };

  let near = 0;
  let longestNear = 0;
  let reversals = 0;
  let kindReversals = 0;
  let lastKind = '';
  let beforeKind = '';
  let lead = questNavigation(route, w, p, goal, 'test', 0);
  // Refresh at the HUD's 10 Hz and move on the real player's 60 Hz physics tick.
  for (let i = 0; i < 40000 && !close(); i++) {
    if (i % 6 === 0) {
      lead = questNavigation(route, w, p, goal, 'test', i / 60);
      expect(lead.point).toBeDefined();
      const tag = `${lead.kind} ${lead.point.x.toFixed(2)},${lead.point.z.toFixed(2)}`;
      if (leads.at(-1) !== tag) {
        if (leads.at(-2) === tag) reversals++;
        leads.push(tag);
        legs.push({ x: p.x, z: p.z });
      }
      if (lead.kind !== lastKind) {
        if (lead.kind === beforeKind) kindReversals++;
        beforeKind = lastKind;
        lastKind = lead.kind;
      }
      const d = Math.hypot(lead.point.x - p.x, lead.point.z - p.z);
      near = d < WAYPOINT_RADIUS && Math.hypot(p.x - goal.x, p.z - goal.z) > Math.max(goal.r ?? 0, 3)
        ? near + 1 : 0;
      longestNear = Math.max(longestNear, near);
    }
    const { x, z } = p;
    player.yaw = Math.atan2(x - lead.point.x, z - lead.point.z);
    player.update(1 / 60);
    onStep?.(player);
    if (i % 180 === 179) {
      if (Math.hypot(p.x - checkpoint.x, p.z - checkpoint.z) < 0.4) break;
      checkpoint = { x: p.x, z: p.z };
    }
  }
  const end = { x: p.x, z: p.z };
  const trace = JSON.stringify({ from, goal, end, y: p.y, leads: leads.slice(-10), legs: legs.slice(-10), room: w.spaceAt?.(p.x, p.z, p.y), reversals, kindReversals, longestNear });
  return { reached: close(), legs, end, y: p.y, trace, kindReversals, valid: longestNear <= 5 && reversals <= 2 && kindReversals <= 5 };
}

function expectWalk(w: ReturnType<typeof grounds>, from: Spot, goal: Spot & { r?: number }) {
  const result = follow(w, from, goal);
  expect(result.reached && result.valid, result.trace).toBe(true);
  return result;
}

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

  it('uses the objective marker when the search budget is spent', () => {
    const route = new QuestRoute();
    const goal = { x: 4, z: 0 };
    const w = {
      heightAt: () => 0, heightfield: { heightAt: () => 0 },
      collider: { hits: (x: number) => x > 1 && x < 3 },
      water: { depthInside: () => -Infinity },
    } as unknown as ReturnType<typeof grounds>;
    expect(questNavigation(route, w, { x: 0, y: 0, z: 0 }, goal, '1789', 0, () => false))
      .toEqual({ point: goal, kind: 'goal' });
  });

});

describe('campaign markers on the shipped collision data', () => {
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
      const result = follow(w, from, goal, step);
      expect(result.reached, result.trace).toBe(true);
      from = result.end;
    }
    expect([...seen].sort()).toEqual(['k2.spur', 'poi.k2-allee.1']);
    expect(contacts).toEqual([]);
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
      const byEra = new Map<Era, { quest: QuestDef; target: WayPoint; start: Spot; objective: string }[]>();
      for (const q of file.quests as QuestDef[]) {
        let prev: Spot = q.kind === 'main' ? precedingMain : spring;
        if (q.id === 'q.k1.kleider') prev = spring;
        const era = q.era as Era;
        const point = (id: string) => {
          const placed = authored.filter((n) => n.npc === id && n.era === era && n.x !== undefined && n.z !== undefined);
          // Hanne moves from the Küchenhof to the garden gate after the Festsaal.
          return id === 'hanne' && (q.id === 'q.k3.festsaal' || q.id === 'q.k3.jaguar') ? placed.at(-1) : placed[0];
        };
        const add = (target: WayPoint, objective: string, targetEra: Era) => {
          const legs = byEra.get(targetEra) ?? [];
          legs.push({ quest: q, target, start: prev, objective });
          byEra.set(targetEra, legs);
          prev = target;
        };
        const giver = 'npc' in q.giver ? point(q.giver.npc) : undefined;
        if (giver?.x !== undefined && giver.z !== undefined) {
          const target: WayPoint = { x: giver.x, z: giver.z, room: giver.room, r: 2.5, kind: 'npc' };
          if (q.kind === 'main') add(target, 'quest giver', era);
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
            pickups: () => pickup ? [pickup] : o.drop ? [player] : [],
          });
          const targets = o.type === 'collect' && o.place?.length ? o.place.map((p) => objectiveTarget(q, o, deps(prev, p))) : [objectiveTarget(q, o, deps(prev))];
          for (const target of targets) {
            if (!target) continue;
            const shiftApproach = q.id === 'q.k1.karlslust' && o.id === 'terrasse' ||
              q.id === 'q.k2.spur' && o.id === 'zaun' || q.id === 'q.k3.nachmittag' && o.id === 'ehrenhof';
            const targetEra = shiftApproach ? 'today' : (target.era ?? era) as Era;
            add(target, o.id, targetEra);
          }
        }
        const turnin = turninOf(q);
        if (typeof turnin === 'object' && 'npc' in turnin) {
          const npc = point(turnin.npc);
          if (npc?.x !== undefined && npc.z !== undefined) {
            add({ x: npc.x, z: npc.z, r: 2.5, room: npc.room, kind: 'npc' }, 'turn-in', era);
          }
        }
        if (q.kind === 'main') precedingMain = prev;
      }
      const stranded: string[] = [];
      const arrivals = new Map<Spot, Spot>();
      for (const [era, legs] of byEra) {
        const w = grounds(era, era === '1789');
        for (const { quest, target, start, objective } of legs) {
          const { end, reached, valid, trace } = follow(w, arrivals.get(start) ?? start, target);
          if (reached) arrivals.set(target, { ...end, room: target.room });
          if (!reached || !valid) stranded.push(`${quest.id}.${objective} (${era}): ${trace}`);
        }
        interiors.dispose();
      }
      expect(stranded).toEqual([]);
    }, 60000);
  }
});
