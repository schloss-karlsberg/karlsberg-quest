import type { QuestFile } from '../src/rpg/types';

import { describe, expect, it, vi } from 'vitest';
import k1 from '../content/quests/01-kapitel-1.quests.json';
import k2 from '../content/quests/02-kapitel-2.quests.json';
import k3 from '../content/quests/03-kapitel-3.quests.json';
import k4 from '../content/quests/04-kapitel-4.quests.json';
import tourStory from '../content/story/00-tour.story.json';
import k1Story from '../content/story/01-kapitel-1.story.json';
import k2Story from '../content/story/02-kapitel-2.story.json';
import k3Story from '../content/story/03-kapitel-3.story.json';
import k4Story from '../content/story/04-kapitel-4.story.json';
import type { Era } from '../src/core/era';
import { ERA_INFO } from '../src/core/era';
import type { GameContext } from '../src/core/context';
import { SystemRegistry } from '../src/core/systems';
import { h } from '../src/ui/dom';
import { CardDirector } from '../src/ui/cards';
import quests from '../src/systems/quests';
import { createInitialState } from '../src/core/state';
import { Player } from '../src/player/player';
import { StoryEngine, createStorySlice, evaluate, type StoryEnv } from '../src/systems/story/engine';
import type { StoryFile } from '../src/systems/story/types';
import chronik from '../src/systems/chronik';
import { canFind } from '../src/systems/quelle/layout';
import { AMBIENT_FIRE_SECONDS } from '../src/systems/fx';
import { FireSim } from '../src/systems/fx/fire/sim';
import { createFireSchedule, unitStateAt } from '../src/systems/fx/fire/schedule';
import { EHRENHOF_COURTYARD } from '../src/systems/court/zones';
import { QuestBook, createQuestSlice } from '../src/systems/quests/logic';
import type { EnemyGroupState, QuestDef } from '../src/rpg/types';
import interiors from '../src/systems/interiors';
import { PlanQuery } from '../src/systems/interiors/collide';
import { nextRoomRoute } from '../src/systems/interiors/routing';
import { QuestRoute, questGrade, questGroundBlocked, questNavigation, RouteSearchBudget, ROUTE_NODES_PER_FRAME, ROUTE_NODES_PER_SECOND, visibleLeg } from '../src/systems/quests/routeLead';
import { TALK_R } from '../src/systems/npc';
import { PICKUP_REACH } from '../src/systems/progression';
import { objectiveTarget, type WayPoint } from '../src/systems/quests/wayfinding';
import * as groundSearch from '../src/world/route';
import { pointInRing } from '../src/world/collision';
import { CombatSim } from '../src/systems/combat/sim';
import { escortsOf, openingPackSize, waveOf } from '../src/systems/combat/packs';
import { upsertGroup } from '../src/systems/combat/rules';
import { deriveStats } from '../src/rpg/stats';
import { cacheGuardSpawn, generatePois } from '../src/systems/travel/pois';
import { loadPalaceData } from './interiors-fixture';
import { cataloguePlan } from './interiors-runtime-fixture';
import { loadWorldData } from './world-data';
import { chronikSession } from './chronik-fixture';
import { authoredMarker, checkInteriorStarts, clues, expectWalk, follow, grounds, inRange, objectiveArrival, openCourtGate, placements, questMarker, ruinPlan, shippedPlan, talkRange, type Arrival, type Spot } from './campaign-wayfinding-fixture';

vi.mock('../src/ui/dom', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/ui/dom')>(),
  h: () => ({
    classList: { add() {}, remove() {}, toggle() {} },
    dataset: {}, style: { setProperty() {} }, append() {}, remove() {}, replaceChildren() {}, querySelector: () => null,
  }),
  svg: () => ({ classList: { toggle() {} }, querySelector: () => null }),
}));

describe('story checkpoints reached by the displayed marker', () => {
  const cases: {
    story: unknown; beat: string; from: Spot; era: Era;
    marker: string | WayPoint; room?: string | null; flags?: StoryEnv['flags'];
  }[] = [
    { story: tourStory, beat: 't1', from: tourStory.checkpoint, era: 'today', marker: 'tour', flags: { 'tour.welcome': true } },
    { story: k1Story, beat: 'k1_8', from: { x: 1822, z: 70 }, era: '1789', marker: 'k1.amphitheater' },
    { story: k1Story, beat: 'k1_11', from: { x: 1852, z: 248 }, era: '1789', marker: 'k1.rondell', flags: { 'quest.q.k1.karlslust.lichter': 5 } },
    { story: k1Story, beat: 'k1_14', from: { x: 1811, z: 363 }, era: '1789', marker: 'k1.flucht' },
    { story: k1Story, beat: 'k1_14c', from: { x: 1810, z: 274 }, era: '1789', marker: 'k1.wasser' },
    { story: k2Story, beat: 'k2_2', from: { x: 1478, z: -584 }, era: '1793-02', marker: 'k2.orangerie', flags: { 'k2.patrol_clear': true } },
    { story: k2Story, beat: 'k2_7', from: { x: 1268.3, z: -1113.5, room: 'B01.1.eg-schlafzimmer' }, era: '1793-02', marker: 'k2.abfahrt' },
    { story: k3Story, beat: 'k3_3', from: { x: 1225, z: -1118 }, era: '1793-07', marker: 'k3.festsaal', room: 'B01.2.og-festsaal' },
    { story: k3Story, beat: 'k3_5', from: { x: 1265.8, z: -1126.8, room: 'B01.2.og-festsaal' }, era: '1793-07', marker: 'k3.hinaus', room: null },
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

  it('advances to the next visible indoor bend without pointing across the corner', () => {
    const route = new QuestRoute();
    const from = { x: 1255, z: -1126 };
    const first = { x: 1256, z: -1126 };
    const next = { x: 1256.4, z: -1126.4 };
    const goal = { x: 1265.8, z: -1126.8 };
    // These are short legs on the approach from the vestibule to the Festsaal. Feed the search
    // result directly so this test isolates arrival tolerance from the shape of the A* route.
    const search = vi.spyOn(groundSearch, 'findRouteSteps').mockImplementation(function* () {
      yield { expanded: 0 };
      return { points: [[from.x, from.z], [first.x, first.z], [next.x, next.z], [goal.x, goal.z]],
        complete: true, straight: false, expanded: 1 };
    });
    let nextVisible = false;
    const edge = (_ax: number, _az: number, bx: number, bz: number) => bx === first.x && bz === first.z ||
      (nextVisible && bx === next.x && bz === next.z);
    const lead = (p: typeof from) => route.next(p, goal, '1793-07/vestibule', () => false, edge,
      undefined, 0, undefined, '', undefined, 0, true);
    try {
      expect(lead(from)).not.toEqual(goal);
      expect(lead(from)).not.toEqual(next);
      nextVisible = true;
      expect(lead(from)).toEqual(next);
    } finally { search.mockRestore(); }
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

  it('falls back after one unreachable search over 60 seconds, and retries changed inputs after back-off', () => {
    const route = new QuestRoute();
    const budget = new RouteSearchBudget();
    const search = vi.spyOn(groundSearch, 'findRouteSteps');
    const spend = vi.spyOn(budget, 'spend');
    const goal = { x: 25, z: 0 };
    const from = { x: 0, z: 0 };
    const wall = (x: number) => x >= 2 && x <= 4;
    const lead = (now: number, x = from.x, revision = 'closed') => {
      budget.beginFrame(now);
      return route.next({ x, z: 0 }, goal, 'walk', wall, undefined, undefined, now, undefined, revision, budget);
    };
    try {
      for (let frame = 0; frame < 600; frame++) expect(lead(frame / 10)).toBeNull();
      expect(search).toHaveBeenCalledOnce();
      expect(spend.mock.calls.reduce((sum, [, count]) => sum + count, 0)).toBeLessThanOrEqual(50000);
      for (let frame = 600; frame < 800; frame++) lead(frame / 10, 0.1, 'new gate state');
      expect(search).toHaveBeenCalledTimes(2);
      lead(80, 1, 'new gate state');
      expect(search).toHaveBeenCalledTimes(3);
    } finally {
      search.mockRestore();
    }
  });

  it('bounds search work for a live enemy target that moves behind an unreachable wall', () => {
    // A kill objective follows its nearest living enemy, so the goal (and the route key) changes on
    // every marker refresh. Round 19 (R19-1): each refresh ran a fresh, failing ground search.
    const route = new QuestRoute();
    const budget = new RouteSearchBudget();
    const spend = vi.spyOn(budget, 'spend');
    const wall = (x: number) => x >= 2 && x <= 4;
    try {
      for (let second = 0; second < 30; second++) {
        let nodes = 0;
        for (let refresh = 0; refresh < 10; refresh++) {
          const now = second + refresh / 10;
          budget.beginFrame(now);
          spend.mockClear();
          const goal = { x: 25 + Math.sin(now) * 0.5, z: Math.cos(now) * 0.5 };
          route.next({ x: 0, z: 0 }, goal, 'walk', wall, undefined, undefined, now, undefined, 'closed', budget);
          const frame = spend.mock.calls.reduce((sum, [, count]) => sum + count, 0);
          expect(frame).toBeLessThanOrEqual(ROUTE_NODES_PER_FRAME);
          nodes += frame;
        }
        expect(nodes).toBeLessThanOrEqual(ROUTE_NODES_PER_SECOND);
      }
    } finally {
      spend.mockRestore();
    }
  });

  it.each([{ x: 1195, z: -1075 }, { x: 1241, z: -1180 }])('finds a walking leg to moving July Glutlinge at $x/$z', (start) => {
    const w = grounds('1793-07', false);
    const spawn = (k3 as QuestFile).quests.find((q) => q.id === 'q.k3.festsaal')!.objectives.find((o) => o.id === 'glut')!.spawn![0]!;
    const from = { ...start, y: w.heightAt(start.x, start.z) };
    const route = new QuestRoute();
    const budget = new RouteSearchBudget();
    const blocked = questGroundBlocked(w);
    const spend = vi.spyOn(budget, 'spend');
    let next = null;
    let charged = 0;
    for (let frame = 0; frame < 60 && !next; frame++) {
      const now = frame / 10;
      budget.beginFrame(now);
      spend.mockClear();
      next = route.next(from, { x: spawn.x + Math.sin(now), z: spawn.z + Math.cos(now) },
        '1793-07', blocked, undefined, undefined, now, undefined, '', budget, 4);
      const expanded = spend.mock.calls.reduce((sum, [, count]) => sum + count, 0);
      expect(expanded).toBeLessThanOrEqual(ROUTE_NODES_PER_FRAME);
      charged += expanded;
    }
    expect(charged).toBeGreaterThan(ROUTE_NODES_PER_FRAME);
    expect(next, `expanded ${charged} nodes`).not.toBeNull();
    expect(next && visibleLeg(from, next, blocked)).toBe(true);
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

  it('keeps the marker on a moving enemy in plain view while the planned route is reused', () => {
    const route = new QuestRoute();
    const w = {
      heightAt: () => 0, heightfield: { heightAt: () => 0 },
      collider: { hits: () => false },
      water: { depthInside: () => -Infinity },
    } as unknown as ReturnType<typeof grounds>;
    const from = { x: 0, y: 0, z: 0 };
    // A Glutling 20 m away wanders inside the four-metre reuse radius.
    for (const [i, at] of [{ x: 20, z: 0 }, { x: 21.5, z: 1 }, { x: 19, z: 2.5 }].entries()) {
      const enemy = { ...at, liveEnemy: true };
      const nav = questNavigation(route, w, from, enemy, '1793-07', i / 10);
      expect(nav.kind).toBe('goal');
      expect(nav.point).toBe(enemy);
    }
  });

});

describe('campaign markers on the shipped collision data', () => {
  it('re-keys the route when a living target changes rooms', () => {
    const w = grounds('1793-07', true);
    const from = w.interiorContext.player.position;
    const plan = w.walkingPlan!;
    const route = new QuestRoute();
    const search = vi.spyOn(route, 'next');
    for (const room of plan.rooms) {
      const start = w.roomAnchor!(room.roomId)!;
      from.set(start.x, start.y, start.z);
      const exits = plan.rooms.flatMap((other) => {
        if (other.roomId === room.roomId || other.building !== room.building) return [];
        const point = w.roomAnchor!(other.roomId)!;
        const goal = { ...point, room: other.roomId, liveEnemy: true };
        const leg = w.routeTo!(goal.x, goal.z, from.x, from.z, from.y, goal.room);
        return leg?.withinRoom ? [{ goal, leg }] : [];
      });
      const before = exits[0];
      const after = exits.find(({ leg }) => leg.traversal?.index !== before?.leg.traversal?.index);
      if (!before || !after) continue;
      questNavigation(route, w, from, before.goal, '1793-07', 0);
      questNavigation(route, w, from, after.goal, '1793-07', 0.1);
      expect(search.mock.calls.at(-2)?.[1]).toMatchObject({ traversal: before.leg.traversal });
      expect(search.mock.calls.at(-1)?.[1]).toMatchObject({ traversal: after.leg.traversal });
      expect(search.mock.calls.slice(-2).map((args) => args.at(-2))).toEqual([0, 0]);
      return;
    }
    throw new Error('Expected shipped geometry with two door legs from one room');
  });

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

  // Both starts walk the full palace passage with live route planning.
  it('leads around B03 to the Waffensammlung from either end of its passage', { timeout: 80_000 }, () => {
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
    openCourtGate(closed);
    const echo = lead(walk.end, 'wache');
    const heard = expectWalk(closed, walk.end, echo.target, echo.reached);
    expect(pointInRing(heard.end.x, heard.end.z, EHRENHOF_COURTYARD)).toBe(true);
    save.inventory.clues.push('clue.k1.wache');
    book.handle('echo:end', { id: 'clue.k1.wache' });
    tick(heard.end);
    tick(heard.end);
    expect(book.state(id)).toBe('done');
    expect(book.progressOf(id)?.counts).toMatchObject({ wechsel: 1, wache: 1, fluegel: 1 });
    expect(slice.beat).toBe('k1_2');
    expect(slice.doneBeats).toEqual(['k1/k1_0c', 'k1/k1_1']);
  }, 60_000);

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

  // The full west approach rebuilds the route around the blocked direct line.
  it('walks from the Hofgärtner’s table to the inspection point around the west end', { timeout: 20_000 }, () => {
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

  it('advances the Registratur lead as the visitor crosses the inner passage door', () => {
    const w = grounds('1789', true);
    const soll = placements(k1Story).find((p) => p.npc === 'soll' && p.room === 'B03.1.eg-registratur')!;
    const goal = { x: soll.x!, z: soll.z!, room: soll.room };
    const plan = w.walkingPlan!;
    const passage = plan.rooms.find((room) => room.roomId === 'B04.1.eg-durchfahrt')!;
    const stairs = plan.rooms.find((room) => room.roomId === 'B04.1.eg-treppe-sued')!;
    const door = plan.doors.find((door) => door.a === stairs.index && door.b === passage.index)!;
    const route = new QuestRoute();
    const at = (normal: number) => ({ x: door.cx + door.nx * normal, z: door.cz + door.nz * normal, y: door.floor });
    const approach = questNavigation(route, w, at(1.35), goal, '1789', 1);
    expect(approach.point.z).toBeGreaterThan(door.cz);
    const crossed = at(-0.45);
    expect(Math.hypot(crossed.x - approach.point.x, crossed.z - approach.point.z)).toBeGreaterThan(0.5);
    const next = questNavigation(route, w, crossed, goal, '1789', 1.2);
    expect(next.point.z).toBeGreaterThan(approach.point.z + 1);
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

  it('leads the shipped Festsaal escape around the burning vestibule', () => {
    const w = grounds('1793-07', false);
    const ctx = w.interiorContext;
    ctx.state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_5' };
    const fire = new FireSim(createFireSchedule(ctx.data.rooms, ctx.data.footprints.buildings), 300);
    const apply = (changes: ReturnType<typeof fire.advance>) => {
      for (const change of changes) ctx.events.emit('fire:room', { roomId: change.unit.id, state: change.state });
    };
    const start = fire.advance(45);
    expect(start).toContainEqual(expect.objectContaining({ unit: expect.objectContaining({ id: 'KB-B01/B01.1.eg-vestibuel' }), state: 'burning' }));
    apply(start);
    const from = { x: 1265.8, z: -1126.8, room: 'B01.2.og-festsaal' };
    const beat = (k3Story as StoryFile).beats.find((beat) => beat.id === 'k3_5')!;
    const goal = { ...authoredMarker(beat, 'k3.hinaus', 'k3'), room: null };
    let vestibule = false;
    let peakSmoke = 0;
    const run = follow(w, from, goal, undefined, ({ position: p }) => {
      vestibule ||= ctx.state.state.flags['interior.room'] === 'B01.1.eg-vestibuel';
      apply(fire.advance(1 / 60));
      fire.breathe(1 / 60, fire.exposure(p.x, p.y, p.z), false, false);
      peakSmoke = Math.max(peakSmoke, fire.smoke);
    }, undefined, { sprint: true });
    expect(run.reached, run.trace).toBe(true);
    expect(vestibule, run.trace).toBe(false);
    expect(peakSmoke, run.trace).toBeLessThan(1);
  });

  // Keep the full set of ground-search updates under the live fire and quest systems.
  it('bounds ground-search work while the player stands in the burning Ehrenhof', { timeout: 20_000 }, async () => {
    const w = grounds('1793-07', false);
    const { data, events } = w.interiorContext;
    const chapter = k3Story as StoryFile;
    const goal = {
      ...authoredMarker(chapter.beats.find((beat) => beat.id === 'k3_3')!, 'k3.festsaal', 'k3'),
      room: 'B01.2.og-festsaal',
    };
    const x = 1213, z = -1111;
    const ctx = w.interiorContext;
    ctx.player.position.set(x, w.heightAt(x, z), z);
    interiors.update(0, ctx);
    ctx.state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_3',
      objective: { ...goal, id: 'k3.festsaal', text: 'Durchs Vestibül und über die Prunktreppe' } };
    Object.assign(ctx, {
      cinematic: { cameraOwner: null },
      pause: { reasons: new Set(), paused: false },
      audio: { ctx: null },
      save: { autosave() {} },
      content: { ...ctx.content, speakers: new Map() },
      ui: {
        ...ctx.ui,
        cards: new CardDirector(ctx.ui.hud, ctx.ui.modals),
        hud: { ...ctx.ui.hud, waymark: { el: {}, set: vi.fn(), frame() {} }, acting: () => false, setMarker() {}, stack() {}, dock() {},
          questBannerDock: h('div'), questBannerVisible() {} },
        layer: () => ({ classList: { add() {}, remove() {} }, style: {} }),
      },
    } satisfies Partial<Record<keyof GameContext, unknown>>);
    const systems = new SystemRegistry();
    systems.registerSystem(quests);
    await systems.initAll(ctx);
    events.emit('quest:command', { op: 'start', id: 'q.k3.festsaal' });
    const fire = new FireSim(createFireSchedule(data.rooms, data.footprints.buildings), 300);
    const expansions = vi.spyOn(RouteSearchBudget.prototype, 'spend');
    const searches = vi.spyOn(groundSearch, 'findRouteSteps');
    const burning = new Set<string>();
    const peaks: number[] = [];
    const searchCounts: number[] = [];
    let maxFrameMs = 0;
    try {
      for (let second = 0; second < 27; second++) {
        searches.mockClear();
        let nodes = 0;
        for (let frame = 0; frame < 60; frame++) {
          const dt = 1 / 60;
          for (const change of fire.advance(dt)) {
            events.emit('fire:room', { roomId: change.unit.id, state: change.state });
            if (change.state === 'burning') burning.add(change.unit.id);
          }
          expansions.mockClear();
          systems.update(dt, ctx);
          systems.frame(dt, ctx);
          const frameNodes = expansions.mock.calls.reduce((sum, [, count]) => sum + count, 0);
          expect(frameNodes).toBeLessThanOrEqual(ROUTE_NODES_PER_FRAME);
          nodes += frameNodes;
          maxFrameMs = Math.max(maxFrameMs, systems.stats()[0]!.frameMs);
        }
        peaks.push(nodes);
        searchCounts.push(searches.mock.calls.length);
      }
      expect([...burning]).toEqual(expect.arrayContaining([
        expect.stringContaining('vestib'), expect.stringContaining('prunktreppe'), expect.stringContaining('treppe-ost'),
      ]));
      expect(systems.isLive('quests')).toBe(true);
      expect(Math.max(...peaks), `expanded per second: ${peaks}; searches per second: ${searchCounts}`).toBeLessThanOrEqual(ROUTE_NODES_PER_SECOND);
      expect(maxFrameMs).toBeLessThan(25);
    } finally {
      systems.disposeAll();
      expansions.mockRestore();
      searches.mockRestore();
    }
  });

  it('routes to the Festsaal after a July crossing starts the scenery fire', () => {
    const w = grounds('1793-07', false);
    const { data, events } = w.interiorContext;
    const target = { x: 1265.8, z: -1126.8, room: 'B01.2.og-festsaal' };
    const seconds = AMBIENT_FIRE_SECONDS;
    const units = createFireSchedule(data.rooms, data.footprints.buildings, { ambient: true });
    for (const unit of units) {
      const state = unitStateAt(unit, seconds * 0.45, seconds);
      if (state !== 'none') events.emit('fire:room', { roomId: unit.id, state });
    }
    const result = expectWalk(w, { x: 1213, z: -1111 }, target);
    expect(result.y).toBeCloseTo(w.roomAnchor!(target.room)!.y);
    expect(result.legs).toEqual(expect.arrayContaining([
      expect.objectContaining({ x: expect.closeTo(1254.8, -1), z: expect.closeTo(-1125, -1) }),
      expect.objectContaining({ x: expect.closeTo(1262, -1), z: expect.closeTo(-1130.3, -1) }),
    ]));
  });

  it('reaches the Festsaal upright on a first run with a three-second stop at the entrance', () => {
    const w = grounds('1793-07', false);
    const from = { x: 1225, z: -1118 };
    const chapter = k3Story as StoryFile;
    const target = { ...authoredMarker(chapter.beats.find((beat) => beat.id === 'k3_3')!, 'k3.festsaal', 'k3'), room: 'B01.2.og-festsaal' };
    const smokeMeter = chapter.beats.find((beat) => beat.id === 'k3_3')!.enter!.find((a) => a.do === 'meter' && a.id === 'smoke');
    if (smokeMeter?.do !== 'meter' || !smokeMeter.seconds) throw new Error('Missing first-run smoke clock');

    // Locate the stop on the route the marker actually gives, at the west vestibule door.
    let ticks = 0;
    let stop: number | undefined;
    const unpaused = follow(w, from, target, undefined, ({ position: p }) => {
      ticks++;
      if (stop === undefined && Math.hypot(p.x - 1254.2, p.z + 1124.2) < 1) stop = ticks / 60;
    });
    expect(unpaused.reached, unpaused.trace).toBe(true);
    if (stop === undefined) throw new Error(`The marked path never reached the west door: ${unpaused.trace}`);
    const pauseAt = stop;

    const { data, events } = w.interiorContext;
    const fire = new FireSim(createFireSchedule(data.rooms, data.footprints.buildings), smokeMeter.seconds);
    let atStop = 0;
    const result = follow(w, from, target, undefined, ({ position: p, stance }) => {
      for (const change of fire.advance(1 / 60)) events.emit('fire:room', { roomId: change.unit.id, state: change.state });
      fire.breathe(1 / 60, fire.exposure(p.x, p.y, p.z), stance !== 'stand', false);
      if (fire.clock >= pauseAt && fire.clock <= pauseAt + 3) atStop = fire.smoke;
    }, undefined, { stop: { at: pauseAt, seconds: 3 } });
    expect(result.reached && result.valid, result.trace).toBe(true);
    expect(result.seconds - unpaused.seconds).toBeCloseTo(3, 0);
    expect(fire.smoke, `smoke at door ${atStop.toFixed(3)}, at Festsaal ${fire.smoke.toFixed(3)}`).toBeLessThan(0.9);
  });

  it('wakes outside the smoke and can cross back at the Ehrenhof without breathing smoke', () => {
    const w = grounds('1793-07', false);
    const { data } = w.interiorContext;
    const wake = (k3Story as StoryFile).beats.find((beat) => beat.id === 'k3_2')!.wake!;
    const sim = new FireSim(createFireSchedule(data.rooms, data.footprints.buildings), 300);
    expect(wake.era).toBe('today');
    for (const clock of [0, 30, 135, 300]) {
      sim.setClock(clock);
      const e = sim.exposure(wake.x, w.heightAt(wake.x, wake.z), wake.z);
      expect(e.inside).toBe(-1);
      expect(e.nearest).toBeGreaterThanOrEqual(6);
    }
  });

  // Retain every original stall location and the full recovery walk from each.
  it('recovers from every round-3 stall and follows the Nordflügel passage to Hanne', { timeout: 45_000 }, () => {
    const w = grounds('1789', true);
    const gate = { x: 1191, z: -1113, r: 2 };
    const hanne = { x: 1287, z: -1228, r: 3 };
    for (const from of [{ x: 1197, z: -1072 }, { x: 1190, z: -1079 }]) expectWalk(w, from, gate);
    for (const from of [
      { x: 1202.7, z: -1148.5, room: 'B03.1.eg-registratur' },
      { x: 1221.2, z: -1140.8 },
      { x: 1234.5, z: -1186.3 },
    ]) expectWalk(w, from, hanne);
  });
});
