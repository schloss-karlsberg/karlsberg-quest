import { afterEach, describe, expect, it } from 'vitest';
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
import type { QuestDef } from '../src/rpg/types';
import interiors from '../src/systems/interiors';
import { QuestRoute, questGrade, questGroundBlocked, questRouteHeight, visibleLeg } from '../src/systems/quests/routeLead';
import { objectiveTarget, type WayDeps, type WayPoint } from '../src/systems/quests/wayfinding';
import { SetBuilder } from '../src/systems/scenery/builder';
import { passageCollision, passageFloor } from '../src/systems/scenery/passage';
import { GATE_CENTER, SETS } from '../src/systems/scenery/sets';
import { FootprintCollider } from '../src/world/collision';
import { OPEN_GROUND, OPEN_SOLIDS, RUIN_KEEP } from '../src/world/palace';
import { interiorGame } from './interiors-runtime-fixture';
import { loadWorldData } from './world-data';

type Spot = { x: number; z: number; room?: string };
const spring = { x: 1062.3, z: -833.6 };
const clues = new Map(([k1Pack, k2Pack, k3Pack, k4Pack].flatMap((p) => p.clues as Clue[])).map((c) => [c.id, c]));

type Placement = { do?: string; npc?: string; x?: number; z?: number; room?: string; era?: string; [key: string]: unknown };
function placements(node: unknown): Placement[] {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(placements);
  const p = node as Placement;
  return p.do === 'npc' && p.npc && p.era && (p.x !== undefined || p.room) ? [p] : Object.values(p).flatMap(placements);
}

function grounds(era: Era, gateOpen: boolean) {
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
  for (const set of SETS.filter((s) => s.eras.includes(era))) {
    const builder = new SetBuilder((x, z) => w.heightfield.heightAt(x, z));
    set.build(builder, { era, gateOpen: Number(gateOpen) });
    w.collider.setSolids(set.id, builder.build(set.id).solids);
  }
  interiors.frame(0, g.ctx);
  return w;
}

afterEach(() => interiors.dispose());

function follow(w: ReturnType<typeof grounds>, from: Spot, goal: Spot, max = 40) {
  const route = new QuestRoute();
  let p = from;
  let y = from.room ? w.roomAnchor!(from.room)!.y : w.heightAt(p.x, p.z, w.heightfield.heightAt(p.x, p.z) + 0.6);
  const legs = [from];
  for (let i = 0; i < max; i++) {
    const room = w.spaceAt?.(p.x, p.z, y) ?? -1;
    const door = w.routeTo?.(goal.x, goal.z, p.x, p.z, y, goal.room);
    const hintY = room !== -1 ? y : undefined;
    const blocked = questGroundBlocked(w, hintY, door?.stairFloor);
    const height = questRouteHeight(w, hintY, door?.stairFloor);
    const grade = questGrade(height);
    const next = route.next(p, door ?? goal, String(room), blocked, grade);
    if (!next || (next.x === p.x && next.z === p.z)) break;
    expect(visibleLeg(p, next, blocked, grade), JSON.stringify({ from: p, next, goal, room })).toBe(true);
    const d = Math.hypot(next.x - p.x, next.z - p.z);
    for (let n = 1; n <= Math.ceil(d * 4); n++) {
      const t = n / Math.ceil(d * 4);
      y = w.heightAt(p.x + (next.x - p.x) * t, p.z + (next.z - p.z) * t, y);
    }
    p = next;
    legs.push(p);
    if (next === goal) break;
  }
  return { legs, end: p, y };
}

describe('quest route updates', () => {
  it('checks the final approach with the same 0.6 m lookahead as the player', () => {
    const grade = questGrade((x) => x >= 1 ? 1 : 0);
    expect(grade(0, 0, 0.8, 0)).toBe(false);
    expect(grade(0, 0, 0.4, 0)).toBe(true);
  });

  it('keeps a necessary bend visible when the player stops short, then advances and accepts a skip ahead', () => {
    const blocked = (x: number, z: number) => x >= 1 && x <= 3 && Math.abs(z) < 1;
    const route = new QuestRoute();
    const from = { x: 0, z: 0 };
    const goal = { x: 4, z: 0 };
    const first = route.next(from, goal, '1789/-1', blocked)!;
    const d = Math.hypot(first.x, first.z);
    const short = { x: first.x * (1 - 0.14 / d), z: first.z * (1 - 0.14 / d) };
    const grade = (ax: number, az: number, bx: number) => ax !== short.x || az !== short.z || bx <= first.x + 0.01;
    expect(route.next(short, goal, '1789/-1', blocked, grade)).toEqual(first);
    const second = route.next(first, goal, '1789/-1', blocked)!;
    expect(second.x).toBeGreaterThan(first.x);
    expect(route.next(second, goal, '1789/-1', blocked)).toBe(goal);
    expect(route.next({ x: 3.8, z: 0 }, goal, 'today/-1', () => false)).toBe(goal);
  });

  it('reuses an idle lead, then rechecks collision and defers a new search when the frame budget is spent', () => {
    const route = new QuestRoute();
    const from = { x: 0, z: 0 };
    const goal = { x: 4, z: 0 };
    let probes = 0;
    let closed = false;
    const blocked = (x: number, z: number) => {
      probes++;
      return closed && x >= 1 && x <= 3 && Math.abs(z) < 1;
    };
    expect(route.next(from, goal, '1789/-1', blocked)).toBe(goal);
    probes = 0;
    for (let i = 0; i < 4; i++) expect(route.next(from, { ...goal }, '1789/-1', blocked)).toEqual(goal);
    expect(probes).toBe(0);

    closed = true;
    expect(route.next(from, goal, '1789/-1', blocked, undefined, () => false)).toBeNull();
    expect(route.next(from, goal, '1789/-1', blocked)).not.toEqual(goal);
    expect(route.next(from, goal, 'today/-1', () => false)).toBe(goal);
  });

});

describe('campaign markers on the shipped collision data', () => {
  it('walks from the Hofgärtner’s table to the inspection point around the west end', () => {
    const w = grounds('1789', false);
    const from = { x: 1226, z: -1003 };
    const to = { x: 1191, z: -1113 };
    expect(visibleLeg(from, to, questGroundBlocked(w))).toBe(false);
    const { legs, end } = follow(w, from, to);
    expect(legs.some((p) => p.x < 1192 && p.z < -1060)).toBe(true);
    expect(end).toEqual(to);
  });

  it('walks into the Pfeilersaal from the garden without stalling on the stoop grade', () => {
    const w = grounds('1789', true);
    const target = { x: 1245.4, z: -958.5, room: 'B10.1.s-pfeilersaal' };
    expect(follow(w, { x: 1272, z: -988 }, target).end).toEqual(target);
  });

  it('walks from the Ehrenhof into the Registratur through the north passage and back to the kitchens', () => {
    const w = grounds('1789', true);
    const from = { x: 1203, z: -1115 };
    const to = { x: 1202, z: -1153, room: 'B03.1.eg-registratur' };
    expect(visibleLeg(from, to, questGroundBlocked(w))).toBe(false);
    const { legs, end } = follow(w, from, to);
    expect(legs.some((p) => p.x > 1216 && p.z < -1132 && p.z > -1160), JSON.stringify(legs)).toBe(true);
    expect(Math.hypot(end.x - to.x, end.z - to.z)).toBeLessThan(2);
    expect(follow(w, { ...end, room: to.room }, { x: 1212, z: -1180 }).end).toEqual({ x: 1212, z: -1180 });
  });

  it('follows the Prunktreppe to the upper Festsaal while the south exit is available', () => {
    const w = grounds('1793-07', false);
    const target = { x: 1265.8, z: -1126.8, room: 'B01.2.og-festsaal' };
    const { end, y, legs } = follow(w, { x: 1225, z: -1118 }, target);
    expect(end, JSON.stringify(legs)).toEqual(target);
    expect(y).toBeCloseTo(w.roomAnchor!(target.room)!.y);
    const exit = { x: 1225, z: -1118 };
    expect(follow(w, target, exit).end).toEqual(exit);
  });

  const chapters = [[k1, k1Story], [k2, k2Story], [k3, k3Story], [k4, k4Story]] as const;
  for (const [file, story] of chapters) {
    it(`checks each ${story.chapter} quest marker leg from the preceding objective or giver`, () => {
      const authored = placements(story);
      const byEra = new Map<Era, { quest: QuestDef; target: WayPoint; start: Spot; objective: string }[]>();
      for (const q of file.quests as QuestDef[]) {
        let prev: Spot = spring;
        const era = q.era as Era;
        const point = (id: string) => authored.find((n) => n.npc === id && n.era === era);
        const giver = 'npc' in q.giver ? point(q.giver.npc) : undefined;
        if (giver?.x !== undefined && giver?.z !== undefined) prev = { x: giver.x, z: giver.z, room: giver.room };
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
            const targetEra = (target.era ?? era) as Era;
            const legs = byEra.get(targetEra) ?? [];
            legs.push({ quest: q, target, start: prev, objective: o.id });
            byEra.set(targetEra, legs);
            prev = target;
          }
        }
      }
      const stranded: string[] = [];
      for (const [era, legs] of byEra) {
        const w = grounds(era, era === '1789');
        const arrivals = new Map<Spot, Spot>();
        for (const { quest, target, start, objective } of legs) {
          const { legs: path, end } = follow(w, arrivals.get(start) ?? start, target);
          arrivals.set(target, { ...end, room: target.room });
          if (Math.hypot(end.x - target.x, end.z - target.z) > target.r) {
            stranded.push(`${quest.id}.${objective} (${era}): ${JSON.stringify(start)} to ${target.x}/${target.z}, stopped at ${JSON.stringify(path.slice(-4))}`);
          }
        }
        interiors.dispose();
      }
      expect(stranded).toEqual([]);
    }, 20000);
  }
});
