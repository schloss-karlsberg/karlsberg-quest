/** WP-16 tour walk: the walk runtime with fake bodies. */
import { describe, expect, it, vi } from 'vitest';
import tourPack from '../content/packs/tour.pack.json';
import route from '../content/routes/p-fuehrung.json';
import tour from '../content/story/00-tour.story.json';
import { ContentDB } from '../src/content/db';
import type { ContentPack } from '../src/content/types';
import type { GameContext } from '../src/core/context';
import { EventBus, type EventName, type GameEvents } from '../src/core/events';
import { GameStateStore, createInitialState } from '../src/core/state';
import barks from '../src/systems/barks';
import { createStorySlice } from '../src/systems/story/engine';
import { PEOPLE_MISSING, walkBodies, type PeopleApiLike } from '../src/systems/walk/bodies';
import { POSE, WalkRuntime, memberLooks, specFor, type Body, type BodyFactory, type BodySpawn, type Point3, type WalkBus } from '../src/systems/walk/runtime';
import type { TrunksNear } from '../src/systems/walk/group';
import { buildRoute } from '../src/systems/walk/route';
import { stopClearings } from '../src/systems/walk/index';
import type { Route, WalkRequest, WalkSlice } from '../src/systems/walk/types';

const ROUTE = route as Route;
const DT = 1 / 60;
const MEMBERS_14 = ['double.herzog', 'double.mannlich', 'double.hanne', 'double.peter', 'double.jost', 'double.soll', 'double.liese', 'extra.mats', 'extra.mutter', 'extra.paar_a', 'extra.paar_b', 'extra.wanderin_a', 'extra.wanderin_b', 'extra.student'];
const MEMBERS = ['double.herzog', 'double.mannlich', 'double.hanne', 'extra.mats', 'extra.mutter', 'extra.student'];

class RecordingBus extends EventBus {
  readonly log: { name: EventName; payload: unknown }[] = [];
  constructor() {
    super();
    this.onAny((name, payload) => this.log.push({ name, payload }));
  }
  of<K extends EventName>(name: K): GameEvents[K][] {
    return this.log.filter((e) => e.name === name).map((e) => e.payload as GameEvents[K]);
  }
}

interface FakeBody extends Body {
  spawn: BodySpawn;
  pos: [number, number, number];
  yaw: number;
  visible: boolean;
  disposed: boolean;
  clips: string[];
  /** Every head look, in order (null: ahead again). */
  looks: (Point3 | null)[];
}

function setup(slice: WalkSlice = { walkers: [], groups: [] }, factory?: BodyFactory, trunksNear?: TrunksNear) {
  const bus = new RecordingBus();
  const player = { x: 524, z: -765 };
  const world = { era: 'today', reducedMotion: false };
  const heightAt = vi.fn((_x: number, _z: number) => 300);
  const bodies: FakeBody[] = [];
  const rt = new WalkRuntime({
    bus: bus as unknown as WalkBus,
    routes: new Map([[ROUTE.id, ROUTE]]),
    slice: () => slice,
    log: () => {},
    world: {
      heightAt,
      player: () => player,
      era: () => world.era,
      reducedMotion: () => world.reducedMotion,
      // one trunk right on the route, 30 m in
      trunksNear: trunksNear ?? ((x, z, r, fn) => {
        if (Math.hypot(x - 512, z - -740) < r + 1) fn(512, -740, 0.5, 20);
      }),
    },
    bodies: factory ?? ((o) => {
      const b: FakeBody = {
        spawn: o,
        pos: [o.x, o.y, o.z],
        yaw: o.yaw,
        visible: true,
        disposed: false,
        clips: [],
        looks: [],
        setPos(x, y, z) {
          b.pos = [x, y, z];
        },
        face(y) {
          b.yaw = y;
        },
        setSpeed() {},
        play(c) {
          b.clips.push(c);
        },
        look(p) {
          b.looks.push(p && { x: p.x, y: p.y, z: p.z });
        },
        setVisible(on) {
          b.visible = on;
        },
        dispose() {
          b.disposed = true;
        },
      };
      bodies.push(b);
      return b;
    }),
  });
  const step = (seconds: number, follow?: (w: { x: number; z: number }) => void, afterTick?: () => void) => {
    const n = Math.round(seconds / DT);
    for (let i = 0; i < n; i++) {
      if (follow) {
        const L = rt.npcs.get('imhoff');
        if (L) follow(L);
      }
      rt.update(DT);
      rt.sync();
      afterTick?.();
    }
    rt.sync();
  };
  const req = (r: WalkRequest) => bus.emit('npc:walk', r);
  return { bus, player, world, bodies, heightAt, rt, step, req, slice };
}

function demo(s: ReturnType<typeof setup>, to = 'abzweig', wait = true) {
  s.req({ op: 'group', group: 'fuehrung', leader: 'imhoff', members: MEMBERS });
  s.req({ op: 'follow', group: 'fuehrung', leader: 'imhoff' });
  s.req({ op: 'walk', npc: 'imhoff', route: 'p-fuehrung', to, ...(wait ? { wait: { for: 'player', r: 25, bark: 'imhoff.bark.wait' } } : {}) });
}

describe('walk system', () => {
  it('turns stopped visitors toward the guide and the guide toward the player during the active line', () => {
    const s = setup();
    s.req({ op: 'walk', npc: 'imhoff', route: ROUTE.id, to: 'parkplatz' });
    s.req({ op: 'group', group: 'fuehrung', leader: 'imhoff', members: MEMBERS });
    const guide = s.rt.npcs.get('imhoff')!;
    const member = s.rt.npcs.get(MEMBERS[0]!)!;
    const initial = 0.4;
    member.yaw = initial;
    const bearing = Math.atan2(member.x - guide.x, member.z - guide.z);
    s.bus.emit('dialogue:active', { speaker: 'imhoff' });
    s.step(DT);
    expect(member.yaw).not.toBe(initial);
    expect(Math.cos(member.yaw - bearing)).toBeLessThan(0.999);
    s.world.reducedMotion = true;
    s.step(DT);
    expect(Math.cos(member.yaw - bearing)).toBeCloseTo(1, 10);
    expect(Math.cos(guide.yaw - Math.atan2(guide.x - s.player.x, guide.z - s.player.z))).toBeCloseTo(1, 10);
    const parked = s.rt.walkers.get('imhoff')!;
    s.bus.emit('dialogue:active', { speaker: null });
    s.step(DT);
    expect(Math.cos(guide.yaw - parked.yaw)).toBeCloseTo(1, 10);
    expect(s.rt.tourVisitors()).toHaveLength(1 + MEMBERS.length);
    s.world.era = '1789';
    expect(s.rt.tourVisitors()).toHaveLength(0);
  });

  it('uses the trail slots for the Felsenpfad gathering before and after a save', () => {
    const s = setup();
    s.req({ op: 'walk', npc: 'imhoff', route: ROUTE.id, to: 'felsen' });
    s.req({ op: 'group', group: 'fuehrung', leader: 'imhoff', members: MEMBERS_14 });
    expect(s.rt.snap('fuehrung', 'felsen')).toBe(true);
    s.req({ op: 'gather', group: 'fuehrung', around: 'imhoff' });
    s.step(10);
    const slots = ROUTE.stops.find((stop) => stop.id === 'felsen')!.slots!;
    const check = () => {
      for (const [x, z] of slots) {
        expect(MEMBERS_14.some((m) => {
          const n = s.rt.npcs.get(m)!;
          return Math.hypot(x - n.x, z - n.z) < 0.051;
        })).toBe(true);
      }
    };
    check();
    s.rt.writeSlice();
    s.rt.restore();
    check();
  });

  it('shares visitor circles and samples only the visitor that changed position', () => {
    const s = setup();
    s.req({ op: 'group', group: 'fuehrung', leader: 'imhoff', members: MEMBERS_14 });
    s.heightAt.mockClear();
    const playerCircles = s.rt.tourVisitors();
    expect(playerCircles).toHaveLength(15);
    expect(s.heightAt).toHaveBeenCalledTimes(15);
    expect(s.rt.tourVisitors()).toBe(playerCircles);
    expect(s.heightAt).toHaveBeenCalledTimes(15);

    const leader = s.rt.npcs.get('imhoff')!;
    const leaderCircle = playerCircles[0];
    leader.x += 2;
    s.heightAt.mockReturnValueOnce(302);
    const dogCircles = s.rt.tourVisitors();
    expect(dogCircles).toBe(playerCircles);
    expect(dogCircles[0]).toBe(leaderCircle);
    expect(dogCircles[0]).toMatchObject({ x: leader.x, y: 302, z: leader.z });
    expect(s.heightAt).toHaveBeenCalledTimes(16);
    expect(s.heightAt).toHaveBeenLastCalledWith(leader.x, leader.z);

    s.req({ op: 'despawn', group: 'fuehrung' });
    expect(s.rt.tourVisitors()).toHaveLength(0);
  });

  it('maps npc ids to people specs', () => {
    expect(specFor('imhoff')).toBe('guide');
    expect(specFor('double.herzog')).toBe('double.herzog');
    expect(specFor('extra.3')).toBe('extra.3');
    expect(specFor('extra.mats')).toMatch(/^extra\.[1-7]$/);
    expect(specFor('extra.mats')).toBe(specFor('extra.mats'));
  });

  it('member looks: spec ids pass through, other ids take the free extras in order, then wrap with a new seed', () => {
    const members = ['double.hanne', 'extra.2', 'extra.mats', 'extra.mutter', 'child.compass', 'extra.paar_a', 'extra.paar_b', 'extra.wanderin_a', 'extra.wanderin_b', 'extra.student', 'extra.x'];
    const looks = memberLooks(members, undefined, 'imhoff');
    expect(looks.map((l) => l.spec)).toEqual(['double.hanne', 'extra.2', 'extra.1', 'extra.3', 'child.compass', 'extra.4', 'extra.5', 'extra.6', 'extra.7', 'extra.1', 'extra.2']);
    // no two members share spec and seed
    expect(new Set(looks.map((l) => `${l.spec}|${l.seed}`)).size).toBe(members.length);
    // the wrapped ones differ in seed from the first holder of their spec
    expect(looks[9]!.seed).not.toBe(looks[2]!.seed);
    expect(looks[10]!.seed).not.toBe(looks[1]!.seed);
    // deterministic per group
    expect(memberLooks(members, undefined, 'imhoff')).toEqual(looks);
    // the contract's 14 tour members: 14 different looks, the 7 named extras on extra.1…7
    const tour = memberLooks(MEMBERS_14, undefined, 'imhoff');
    expect(new Set(tour.map((l) => l.spec)).size).toBe(14);
    // the runtime spawns with them, and a restore gives the same looks
    const s = setup();
    s.req({ op: 'group', group: 'fuehrung', leader: 'imhoff', members: MEMBERS_14 });
    const specs = MEMBERS_14.map((m) => s.bodies.find((b) => b.spawn.npc === m)!.spawn.spec);
    expect(specs).toEqual(tour.map((l) => l.spec));
    s.rt.writeSlice();
    const b = setup(JSON.parse(JSON.stringify(s.slice)));
    b.rt.restore();
    expect(MEMBERS_14.map((m) => b.bodies.find((x) => x.spawn.npc === m)!.spawn.spec)).toEqual(specs);
  });

  it('group: a body for the leader (guide, speaker imhoff) and each member in a ring', () => {
    const s = setup();
    s.req({ op: 'group', group: 'fuehrung', leader: 'imhoff', members: MEMBERS });
    expect(s.bodies).toHaveLength(MEMBERS.length + 1);
    const guide = s.bodies.find((b) => b.spawn.npc === 'imhoff')!;
    expect(guide.spawn.spec).toBe('guide');
    expect(guide.spawn.speaker).toBe('imhoff');
    expect(guide.spawn.tier).toBe('hero');
    expect(s.bodies.find((b) => b.spawn.npc === 'double.hanne')!.spawn.tier).toBe('featured');
    expect(s.bodies.find((b) => b.spawn.npc === 'extra.mats')!.spawn.tier).toBe('extra');
    const L = s.rt.npcs.get('imhoff')!;
    for (const m of MEMBERS) {
      const n = s.rt.npcs.get(m)!;
      const d = Math.hypot(n.x - L.x, n.z - L.z);
      expect(d).toBeGreaterThanOrEqual(1.1);
      expect(d).toBeLessThanOrEqual(4.1);
    }
    expect(s.rt.groupList()).toEqual([{ group: 'fuehrung', leader: 'imhoff', at: '', waiting: false }]);
  });

  it('walk + follow: the guide reaches the stop once, the group follows behind him', () => {
    const s = setup();
    demo(s);
    // the player keeps pace beside the guide
    s.step(60, (L) => {
      s.player.x = L.x + 5;
      s.player.z = L.z;
    });
    expect(s.bus.of('npc:arrived')).toEqual([{ npc: 'imhoff', at: 'abzweig', route: 'p-fuehrung', skipped: false }]);
    const L = s.rt.npcs.get('imhoff')!;
    expect(Math.hypot(L.x - 515.2, L.z - -729.9)).toBeLessThan(0.5);
    s.step(5);
    for (const m of MEMBERS) {
      const n = s.rt.npcs.get(m)!;
      expect(Math.hypot(n.x - L.x, n.z - L.z)).toBeLessThan(7);
      // never inside the trunk
      expect(Math.hypot(n.x - 512, n.z - -740)).toBeGreaterThanOrEqual(0.79);
    }
    // bodies stand on the ground and are visible
    const b = s.bodies.find((x) => x.spawn.npc === 'double.peter' || x.spawn.npc === 'double.herzog')!;
    expect(b.pos[1]).toBe(300);
    expect(b.visible).toBe(true);
    expect(b.clips).toContain('walk');
    expect(s.rt.groupList()[0]!.at).toBe('abzweig');
  });

  it('keeps an open centre lane while the tour visitors walk', () => {
    const s = setup();
    demo(s, 'einstieg', false);
    const w = s.rt.walkers.get('imhoff')!;
    s.step(16, (leader) => Object.assign(s.player, leader));
    expect(w.moving).toBe(true);
    for (const id of MEMBERS) {
      const visitor = s.rt.npcs.get(id)!;
      expect(w.line.project(visitor.x, visitor.z).dist).toBeGreaterThan(0.65);
    }
  });

  it('the group keeps up with a fast leader (1.9 m/s pace, catch-up with the player close behind)', () => {
    const s = setup();
    s.req({ op: 'group', group: 'fuehrung', leader: 'imhoff', members: MEMBERS });
    s.req({ op: 'follow', group: 'fuehrung', leader: 'imhoff' });
    s.req({ op: 'walk', npc: 'imhoff', route: 'p-fuehrung', to: 'abzweig', speed: 1.9, wait: { for: 'player', r: 25 } });
    let worst = 0;
    for (let i = 0; i < 60 * 40 && !s.bus.of('npc:arrived').length; i++) {
      // the player 4 m behind the guide: he hurries (2.85 m/s)
      const w = s.rt.walkers.get('imhoff')!;
      s.player.x = w.x + Math.sin(w.yaw) * 4;
      s.player.z = w.z + Math.cos(w.yaw) * 4;
      s.rt.update(DT);
      if (i > 60 * 3) for (const m of MEMBERS) worst = Math.max(worst, Math.hypot(s.rt.npcs.get(m)!.x - w.x, s.rt.npcs.get(m)!.z - w.z));
    }
    expect(s.bus.of('npc:arrived')).toHaveLength(1);
    expect(worst).toBeLessThan(8);
  });

  it('leash: waiting + bark when the player stays behind, resumed when close; no bark in a conversation', () => {
    const s = setup();
    demo(s, 'einstieg');
    s.step(40);
    const waiting = s.bus.of('group:waiting');
    expect(waiting).toHaveLength(1);
    expect(waiting[0]).toMatchObject({ group: 'fuehrung', leader: 'imhoff' });
    expect(waiting[0]!.dist).toBeGreaterThanOrEqual(25);
    expect(s.bus.of('walk:bark')).toEqual([{ npc: 'imhoff', id: 'imhoff.bark.wait' }]);
    expect(s.rt.groupList()[0]!.waiting).toBe(true);
    // a conversation is open: the 20 s re-bark stays silent
    s.bus.emit('npc:conversation', { npc: 'hanne', open: true });
    s.step(25);
    expect(s.bus.of('walk:bark')).toHaveLength(1);
    s.bus.emit('npc:conversation', { npc: 'hanne', open: false });
    const L = s.rt.npcs.get('imhoff')!;
    s.player.x = L.x + 3;
    s.player.z = L.z;
    s.step(0.2);
    expect(s.bus.of('group:resumed')).toEqual([{ group: 'fuehrung', leader: 'imhoff' }]);
  });

  it('measures the nearest visitor and waits for the two files to settle before calling', () => {
    const s = setup();
    demo(s, 'einstieg');
    const leader = s.rt.walkers.get('imhoff')!;
    const distance = (n: { x: number; z: number }) => Math.hypot(n.x - s.player.x, n.z - s.player.z);
    for (let i = 0; i < 30 * 60 && distance(leader) <= 25; i++) s.step(DT);
    expect(distance(leader)).toBeGreaterThan(25);
    expect(leader.waiting).toBe(false);
    expect(Math.min(...MEMBERS.map((id) => distance(s.rt.npcs.get(id)!)))).toBeLessThan(25);
    for (let i = 0; i < 10 * 60 && !leader.waiting; i++) s.step(DT);
    expect(leader.waiting).toBe(true);
    expect(s.bus.of('walk:bark')).toEqual([]);
    const stoppedAt = leader.s;
    for (let i = 0; i < 10 * 60 && !s.bus.of('walk:bark').length; i++) s.step(DT);
    expect(s.bus.of('walk:bark')).toHaveLength(1);
    expect(leader.s).toBe(stoppedAt);
    for (const id of MEMBERS) expect(s.rt.npcs.get(id)!.speed).toBeLessThanOrEqual(0.05);
    const tail = s.rt.npcs.get(MEMBERS.reduce((a, b) => distance(s.rt.npcs.get(a)!) < distance(s.rt.npcs.get(b)!) ? a : b))!;
    const ratio = 11.9 / distance(tail);
    s.player.x = tail.x + (s.player.x - tail.x) * ratio;
    s.player.z = tail.z + (s.player.z - tail.z) * ratio;
    expect(distance(leader)).toBeGreaterThan(12);
    s.step(DT);
    expect(leader.waiting).toBe(false);
    expect(leader.s).toBeGreaterThan(stoppedAt);
  });

  it('lets the group stop and call even when a trunk occupies a wait slot', () => {
    let trunk: { x: number; z: number } | undefined;
    const s = setup(undefined, undefined, (x, z, r, visit) => {
      if (trunk && Math.hypot(x - trunk.x, z - trunk.z) < r + 1) visit(trunk.x, trunk.z, 1, 20);
    });
    demo(s, 'einstieg');
    const w = s.rt.walkers.get('imhoff')!;
    for (let i = 0; i < 40 * 60 && !w.waiting; i++) s.step(DT);
    expect(w.waiting).toBe(true);
    const group = s.rt.groups.get('fuehrung')!;
    trunk = { ...group.slots[group.assign[0]!]! };
    s.step(4);
    expect(s.bus.of('walk:bark')).toEqual([{ npc: 'imhoff', id: 'imhoff.bark.wait' }]);
    const positions = () => MEMBERS.map((id) => {
      const n = s.rt.npcs.get(id)!;
      return [n.x, n.z, n.speed];
    });
    const stopped = positions();
    expect(stopped.every((pose) => pose[2] === 0)).toBe(true);
    s.step(1);
    expect(positions()).toEqual(stopped);
  });

  it.each([
    ['t3', 'parkplatz', 'abzweig'], ['t5', 'einstieg', 'felsen'], ['t7', 'felsen', 'wind'],
    ['t9', 'wind', 'reh'], ['t12', 'damm', 'weiher'], ['t14', 'weiher', 'quelle'],
  ])('%s delivers each authored remark once on a normal walk', (beat, from, to) => {
    const r = buildRoute(ROUTE);
    const start = r.stops.find((stop) => stop.id === from)!;
    const end = r.stops.find((stop) => stop.id === to)!;
    const s = setup({ walkers: [{ npc: 'imhoff', route: r.id, to, s: start.s, waiting: false, speed: 1.9 }], groups: [] });
    s.rt.restore();
    const marks = end.remarks ?? [];
    expect(marks.length).toBeGreaterThan(0);
    const distances = [start.s, ...marks.map((mark) => mark.at), end.s];
    for (let i = 1; i < distances.length; i++) {
      // At walking pace, the longest unbroken interval is 20 seconds (including both ends).
      expect((distances[i]! - distances[i - 1]!) / 1.9).toBeLessThanOrEqual(20);
    }
    for (const { line } of marks) {
      expect(tourPack.dialogue.find((entry) => entry.id === line)).toMatchObject({
        trigger: { event: 'walk:remark', id: line, chapter: 'tour', beat }, once: true,
      });
    }
    s.step(120, (leader) => Object.assign(s.player, leader));
    expect(s.bus.of('walk:remark')).toEqual(marks.map(({ line }) => ({ npc: 'imhoff', id: line })));
    expect(s.bus.of('npc:arrived')).toEqual([{ npc: 'imhoff', at: to, route: r.id, skipped: false }]);
  });

  it('delivers remarks to a player who keeps up with the tail of the group, not only the guide', () => {
    const s = setup();
    s.req({ op: 'group', group: 'fuehrung', leader: 'imhoff', members: MEMBERS_14 });
    s.req({ op: 'follow', group: 'fuehrung', leader: 'imhoff' });
    s.req({ op: 'walk', npc: 'imhoff', route: 'p-fuehrung', to: 'felsen', wait: { for: 'player', r: 25, bark: 'imhoff.bark.wait' } });
    s.req({ op: 'warp', group: 'fuehrung', to: 'einstieg', route: 'p-fuehrung' });
    const w = s.rt.walkers.get('imhoff')!;
    const start = w.rt!.stops.find((stop) => stop.id === 'einstieg')!;
    Object.assign(s.player, w.line.pointAt(start.s - 4));
    s.bus.emit('player:teleport', { x: s.player.x, z: s.player.z });
    s.step(DT);
    const distance = (n: { x: number; z: number }) => Math.hypot(n.x - s.player.x, n.z - s.player.z);
    let farFromGuide = false;
    // Trail 20 m behind the nearest visitor at walking pace, wherever the guide is.
    s.step(75, () => {
      const tail = MEMBERS_14.map((id) => s.rt.npcs.get(id)!).reduce((a, b) => (distance(a) < distance(b) ? a : b));
      const d = distance(tail);
      if (d > 20) {
        const k = Math.min(1.9 * DT, d - 20) / d;
        s.player.x += (tail.x - s.player.x) * k;
        s.player.z += (tail.z - s.player.z) * k;
      }
      if (distance(w) > 25) farFromGuide = true;
    });
    expect(farFromGuide).toBe(true);
    expect(s.bus.of('group:waiting')).toEqual([]);
    expect(s.bus.of('walk:remark').map(({ id }) => id)).toEqual(start.s < 349 ? [
      'imhoff.t.walk.felsen-weg', 'solld.t.walk.felsen-steigung', 'imhoff.t.walk.felsen-talseite', 'imhoff.t.walk.felsen-voraus',
    ] : []);
  });

  it('skips remarks during other conversations, out of earshot or when snapping ahead', () => {
    const r = buildRoute(ROUTE);
    const s = setup({ walkers: [{ npc: 'imhoff', route: r.id, to: 'reh', s: 531, waiting: false, speed: 1.9 }], groups: [] });
    s.rt.restore();
    const follow = (leader: { x: number; z: number }) => Object.assign(s.player, leader);
    s.bus.emit('npc:conversation', { npc: 'marlene', open: true });
    s.step(2, follow);
    s.bus.emit('npc:conversation', { npc: 'marlene', open: false });
    expect(s.bus.of('walk:remark')).toEqual([]);
    const w = s.rt.walkers.get('imhoff')!;
    // Keep a steady 26 m to the side as the walker crosses the next mark.
    s.step(19, (leader) => { s.player.x = leader.x - 26; s.player.z = leader.z; });
    expect(w.s).toBeGreaterThan(562);
    expect(w.s).toBeLessThan(593);
    // A leap to the next stop finishes the walk without replaying the skipped remarks.
    Object.assign(s.player, r.line.pointAt(w.targetS));
    s.bus.emit('player:teleport', { x: s.player.x, z: s.player.z });
    s.step(DT);
    expect(s.bus.of('walk:remark')).toEqual([]);
    expect(s.bus.of('npc:arrived')).toEqual([{ npc: 'imhoff', at: 'reh', route: r.id, skipped: true }]);
  });

  it('lets the next timed slot play a missed remark without playing two at once', () => {
    const route = buildRoute(ROUTE);
    const marks = route.stops.find((stop) => stop.id === 'reh')!.remarks!;
    const first = marks[0]!;
    const s = setup({ walkers: [{ npc: 'imhoff', route: route.id, to: 'reh', s: first.at - 1, waiting: false, speed: 1.9 }], groups: [] });
    s.rt.restore();
    const follow = (leader: { x: number; z: number }) => Object.assign(s.player, leader);
    s.bus.emit('npc:conversation', { npc: 'marlene', open: true });
    s.step(2, follow);
    s.bus.emit('npc:conversation', { npc: 'marlene', open: false });
    s.step(2, follow);
    expect(s.bus.of('walk:remark')).toEqual([]);
    s.step(15, follow);
    expect(s.bus.of('walk:remark')).toEqual([{ npc: 'imhoff', id: first.line }]);
  });

  it('delivers a tour wait line through the bark system after the player falls behind', () => {
    const s = setup();
    const state = new GameStateStore(createInitialState());
    state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'tour', beat: 't14' };
    const ctx = {
      state,
      events: s.bus,
      content: new ContentDB([{ file: 'content/packs/tour.pack.json', pack: tourPack as ContentPack }]),
      params: new URLSearchParams(),
      era: { current: 'today' },
      player: { position: s.player, yaw: 0, pitch: 0 },
      ui: { modals: { count: 0 } },
      systems: { get: () => ({ id: 'story' }) },
    } as unknown as GameContext;
    vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} });
    try {
      barks.init(ctx);
      demo(s, 'einstieg');
      const tickBarks = () => barks.update(DT);
      s.step(1, undefined, tickBarks);
      expect(s.bus.of('dialogue:say')).toEqual([]);
      s.step(35, undefined, tickBarks);
      expect(s.rt.groupList()[0]!.waiting).toBe(true);
      expect(s.bus.of('dialogue:say')).toEqual([
        expect.objectContaining({ speaker: 'imhoff', id: expect.stringMatching(/^imhoff\.bark\.wait\./) }),
      ]);
    } finally {
      barks.dispose();
      vi.unstubAllGlobals();
    }
  });

  it('pauses while the player talks to the guide', () => {
    const s = setup();
    demo(s, 'einstieg', false);
    s.step(3);
    const before = s.rt.walkers.get('imhoff')!.s;
    s.bus.emit('npc:conversation', { npc: 'imhoff', open: true });
    // hands off the guide's body while the npc system turns it to the player
    const gb = s.bodies.find((b) => b.spawn.npc === 'imhoff')!;
    gb.yaw = 42;
    s.step(5);
    expect(gb.yaw).toBe(42);
    expect(s.rt.walkers.get('imhoff')!.s).toBeCloseTo(before, 6);
    expect(s.rt.npcs.get('double.hanne')!.speed).toBe(0);
    s.bus.emit('npc:conversation', { npc: 'imhoff', open: false });
    s.step(2);
    expect(s.rt.walkers.get('imhoff')!.s).toBeGreaterThan(before + 2);
  });

  it('story:cue {id: walk} is bridged to the request handler', () => {
    const s = setup();
    s.bus.emit('story:cue', { id: 'walk', data: { op: 'walk', npc: 'imhoff', route: 'p-fuehrung', to: 'abzweig' } });
    s.bus.emit('story:cue', { id: 'other', data: { op: 'walk', npc: 'x', route: 'p-fuehrung' } });
    expect([...s.rt.walkers.keys()]).toEqual(['imhoff']);
    expect(s.rt.npcs.get('imhoff')!.spec).toBe('guide');
  });

  it('gather: a half circle in front of the guide, facing him; hold freezes; release follows again', () => {
    const s = setup();
    demo(s, 'abzweig', false);
    s.step(50);
    s.req({ op: 'gather', group: 'fuehrung', around: 'imhoff', face: 'imhoff', r: [3, 6] });
    s.step(15);
    const L = s.rt.npcs.get('imhoff')!;
    for (const m of MEMBERS) {
      const n = s.rt.npcs.get(m)!;
      const d = Math.hypot(n.x - L.x, n.z - L.z);
      expect(d).toBeGreaterThan(2.4);
      expect(d).toBeLessThan(7.5);
      // facing the guide (heading convention: atan2(-dx, -dz))
      const want = Math.atan2(-(L.x - n.x), -(L.z - n.z));
      expect(Math.abs(Math.atan2(Math.sin(n.yaw - want), Math.cos(n.yaw - want)))).toBeLessThan(0.35);
    }
    s.req({ op: 'hold', group: 'fuehrung' });
    const held = MEMBERS.map((m) => ({ ...s.rt.npcs.get(m)! }));
    s.req({ op: 'walk', npc: 'imhoff', route: 'p-fuehrung', to: 'einstieg' });
    s.step(5);
    MEMBERS.forEach((m, i) => expect(s.rt.npcs.get(m)!.x).toBeCloseTo(held[i]!.x, 6));
    s.req({ op: 'release', group: 'fuehrung' });
    s.step(1);
    expect(MEMBERS.some((m) => s.rt.npcs.get(m)!.speed > 0)).toBe(true);
  });

  it('gather facing the player (the group photo): the group forms up beyond the guide, and he turns round too', () => {
    const s = setup();
    s.req({ op: 'walk', npc: 'imhoff', route: ROUTE.id, to: 'parkplatz' });
    s.req({ op: 'group', group: 'fuehrung', leader: 'imhoff', members: MEMBERS });
    s.step(20);
    const L = s.rt.npcs.get('imhoff')!;
    // the visitor stands behind the guide, who looks up the hill (round 21: his back was in the photo)
    const back = s.rt.walkers.get('imhoff')!.yaw;
    s.player.x = L.x + Math.sin(back) * 6;
    s.player.z = L.z + Math.cos(back) * 6;
    s.req({ op: 'gather', group: 'fuehrung', around: 'imhoff', face: 'player' });
    s.step(15);
    const toPlayer = (n: { x: number; z: number }) => Math.atan2(-(s.player.x - n.x), -(s.player.z - n.z));
    const off = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    expect(off(L.yaw, toPlayer(L))).toBeLessThan(0.2);
    const guideDist = Math.hypot(L.x - s.player.x, L.z - s.player.z);
    for (const m of MEMBERS) {
      const n = s.rt.npcs.get(m)!;
      expect(Math.hypot(n.x - s.player.x, n.z - s.player.z)).toBeGreaterThan(guideDist);
      expect(off(n.yaw, toPlayer(n))).toBeLessThan(0.35);
    }
    // the arc stays put while the visitor walks round to frame it
    const before = MEMBERS.map((m) => ({ ...s.rt.npcs.get(m)! }));
    s.player.x += 4;
    s.step(3);
    MEMBERS.forEach((m, i) => expect(Math.hypot(s.rt.npcs.get(m)!.x - before[i]!.x, s.rt.npcs.get(m)!.z - before[i]!.z)).toBeLessThan(0.3));
    // walking on, the guide faces his way again
    s.req({ op: 'release', group: 'fuehrung' });
    s.req({ op: 'walk', npc: 'imhoff', route: 'p-fuehrung', to: 'abzweig' });
    s.step(2);
    expect(L.speed).toBeGreaterThan(0);
  });

  it('despawn disposes the whole group', () => {
    const s = setup();
    demo(s);
    s.req({ op: 'despawn', group: 'fuehrung' });
    expect(s.bodies.every((b) => b.disposed)).toBe(true);
    expect(s.rt.groupList()).toEqual([]);
    expect(s.rt.stats().bodies).toBe(0);
  });

  it('exists only in era today: hidden and paused elsewhere', () => {
    const s = setup();
    demo(s, 'abzweig', false);
    s.step(2);
    const at = s.rt.walkers.get('imhoff')!.s;
    s.world.era = '1789';
    s.step(5);
    expect(s.bodies.every((b) => !b.visible)).toBe(true);
    expect(s.rt.walkers.get('imhoff')!.s).toBe(at);
    s.world.era = 'today';
    s.step(1);
    expect(s.bodies.every((b) => b.visible)).toBe(true);
    expect(s.rt.walkers.get('imhoff')!.s).toBeGreaterThan(at);
  });

  it('teleport > 60 m ahead: the leader snaps to the stop ahead nearest the player (skipped)', () => {
    const s = setup();
    demo(s, 'damm', false);
    s.step(1);
    // the player jumps next to 'felsen' (s ≈ 456)
    s.player.x = 683;
    s.player.z = -598;
    s.bus.emit('player:teleport', { x: 683, z: -598 });
    s.step(DT);
    expect(s.bus.of('npc:arrived')).toEqual([{ npc: 'imhoff', at: 'felsen', route: 'p-fuehrung', skipped: true }]);
    const L = s.rt.npcs.get('imhoff')!;
    expect(Math.hypot(L.x - 682.9, L.z - -596.1)).toBeLessThan(1);
    // the members landed around him, no long run
    for (const m of MEMBERS) expect(Math.hypot(s.rt.npcs.get(m)!.x - L.x, s.rt.npcs.get(m)!.z - L.z)).toBeLessThan(6);
    // the walk goes on to its target
    expect(s.rt.walkers.get('imhoff')!.arrived).toBe(false);
    // a jump without the event (a > 20 m move in one step) works as well
    s.player.x = 837;
    s.player.z = -839;
    s.step(DT);
    expect(s.bus.of('npc:arrived').at(-1)).toEqual({ npc: 'imhoff', at: 'damm', route: 'p-fuehrung', skipped: true });
    expect(s.rt.walkers.get('imhoff')!.arrived).toBe(true);
  });

  it('warp: arrives skipped once, members land in their slots, never backward, may pass the target', () => {
    const s = setup();
    demo(s, 'abzweig', false);
    s.step(60, (L) => {
      s.player.x = L.x + 5;
      s.player.z = L.z;
    });
    expect(s.rt.walkers.get('imhoff')!.arrived).toBe(true);
    s.bus.log.length = 0;
    // beyond the arrived target
    s.req({ op: 'warp', group: 'fuehrung', to: 'einstieg' });
    expect(s.bus.of('npc:arrived')).toEqual([{ npc: 'imhoff', at: 'einstieg', route: 'p-fuehrung', skipped: true }]);
    const w = s.rt.walkers.get('imhoff')!;
    expect(w.to).toBe('einstieg');
    expect(w.arrived).toBe(true);
    const L = s.rt.npcs.get('imhoff')!;
    expect(Math.hypot(L.x - 623.4, L.z - -485.9)).toBeLessThan(1);
    for (const m of MEMBERS) {
      const n = s.rt.npcs.get(m)!;
      expect(Math.hypot(n.x - L.x, n.z - L.z)).toBeLessThan(6);
      expect(n.speed).toBe(0);
      expect(s.bodies.find((b) => b.spawn.npc === m)).toMatchObject({ pos: [n.x, 300, n.z], yaw: n.yaw });
    }
    // no catch-up run after the fade
    s.step(0.5);
    expect(MEMBERS.every((m) => s.rt.npcs.get(m)!.speed < 2)).toBe(true);
    // backward: refused, nothing emitted
    s.bus.log.length = 0;
    s.req({ op: 'warp', group: 'fuehrung', to: 'abzweig' });
    expect(s.bus.of('npc:arrived')).toEqual([]);
    expect(Math.hypot(L.x - 623.4, L.z - -485.9)).toBeLessThan(1);
    // short of a live target: the walk continues from the stop
    s.req({ op: 'walk', npc: 'imhoff', route: 'p-fuehrung', to: 'damm' });
    s.req({ op: 'warp', group: 'fuehrung', to: 'felsen' });
    const w2 = s.rt.walkers.get('imhoff')!;
    expect(w2.to).toBe('damm');
    expect(w2.arrived).toBe(false);
    expect(s.bus.of('npc:arrived')).toEqual([{ npc: 'imhoff', at: 'felsen', route: 'p-fuehrung', skipped: true }]);
  });

  it('warp without a live walker uses the given route', () => {
    const s = setup();
    s.req({ op: 'group', group: 'g', leader: 'imhoff', members: ['extra.1'] });
    s.req({ op: 'warp', group: 'g', to: 'quelle', route: 'p-fuehrung' });
    expect(s.bus.of('npc:arrived')).toEqual([{ npc: 'imhoff', at: 'quelle', route: 'p-fuehrung', skipped: true }]);
    expect(s.rt.walkers.get('imhoff')!.arrived).toBe(true);
  });

  it('save slice round trip: walkers, groups and poses come back, no events, no instant bark', () => {
    const a = setup();
    demo(a, 'einstieg');
    a.req({ op: 'gather', group: 'fuehrung', around: 'imhoff', r: [3, 6] });
    // walk 10 s with the player close, then stay behind until the guide waits
    a.step(10, (L) => {
      a.player.x = L.x + 4;
      a.player.z = L.z;
    });
    a.step(30);
    expect(a.rt.walkers.get('imhoff')!.waiting).toBe(true);
    a.rt.writeSlice();
    const saved: WalkSlice = JSON.parse(JSON.stringify(a.slice));
    expect(saved.walkers).toHaveLength(1);
    expect(saved.walkers[0]).toMatchObject({ npc: 'imhoff', route: 'p-fuehrung', to: 'einstieg', waiting: true, wait: { r: 25 } });
    expect(saved.groups[0]).toMatchObject({ group: 'fuehrung', leader: 'imhoff', members: MEMBERS, mode: 'gather', around: 'imhoff', r: [3, 6], route: 'p-fuehrung' });

    const b = setup(saved);
    b.player.x = a.player.x;
    b.player.z = a.player.z;
    b.rt.restore();
    expect(b.bus.log).toEqual([]);
    expect(b.rt.walkers.get('imhoff')!.s).toBeCloseTo(a.rt.walkers.get('imhoff')!.s, 2);
    expect(b.rt.walkers.get('imhoff')!.waiting).toBe(true);
    expect(b.bodies.filter((x) => !x.disposed)).toHaveLength(MEMBERS.length + 1);
    const L = b.rt.npcs.get('imhoff')!;
    for (const m of MEMBERS) expect(Math.hypot(b.rt.npcs.get(m)!.x - L.x, b.rt.npcs.get(m)!.z - L.z)).toBeLessThan(8);
    // still waiting: no instant bark, no waiting event again
    b.step(5);
    expect(b.bus.of('walk:bark')).toEqual([]);
    expect(b.bus.of('group:waiting')).toEqual([]);
    b.step(20);
    expect(b.bus.of('walk:bark')).toHaveLength(1);
    // the slice the restored runtime writes equals the saved one (modulo float rounding of poses)
    b.rt.writeSlice();
    expect(b.slice.walkers).toEqual(saved.walkers);
    expect(b.slice.groups.map((g) => ({ ...g, at: undefined }))).toEqual(saved.groups.map((g) => ({ ...g, at: undefined })));
  });

  it('no people API: no bodies, one loud error, the walk still arrives', () => {
    const report = vi.fn();
    const s = setup(undefined, walkBodies(() => null, report));
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(PEOPLE_MISSING);
    expect(PEOPLE_MISSING).toBe('[walk] people API missing: walk bodies disabled');
    demo(s, 'abzweig', false);
    s.step(60, (L) => {
      s.player.x = L.x + 5;
      s.player.z = L.z;
    });
    expect(s.bus.of('npc:arrived')).toEqual([{ npc: 'imhoff', at: 'abzweig', route: 'p-fuehrung', skipped: false }]);
    expect(s.rt.npcs.size).toBe(MEMBERS.length + 1);
    expect([...s.rt.npcs.values()].every((n) => n.body === null)).toBe(true);
    expect(s.rt.stats().bodies).toBe(0);
    // the save slice keeps working, a restore stays bodiless and silent
    s.rt.writeSlice();
    expect(s.slice.walkers[0]).toMatchObject({ npc: 'imhoff', to: 'abzweig' });
    s.rt.restore();
    expect(s.rt.stats().bodies).toBe(0);
    expect(report).toHaveBeenCalledTimes(1);
  });

  it('the default report is console.error', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const f = walkBodies(() => null);
      f({ npc: 'imhoff', spec: 'guide', x: 0, y: 0, z: 0, yaw: 0, tier: 'hero', seed: 1 });
      expect(err).toHaveBeenCalledTimes(1);
      expect(err).toHaveBeenCalledWith(PEOPLE_MISSING);
    } finally {
      err.mockRestore();
    }
  });

  it('with a people API: a person per npc, moved, turned and disposed through it', () => {
    const spawned: { spec: string; opts: any; pos: number[]; face: number[]; disposed: boolean }[] = [];
    const api = {
      specs: () => ['guide', 'double.hanne', 'extra.1', 'extra.2', 'extra.3'],
      spawn: (spec: string, opts: any) => {
        const rec = { spec, opts, pos: [] as number[], face: [] as number[], disposed: false };
        spawned.push(rec);
        return {
          root: { position: { set: (x: number, y: number, z: number) => (rec.pos = [x, y, z]) } },
          face: (v: number) => rec.face.push(v),
          setSpeed: () => {},
          setVisible: () => {},
          dispose: () => (rec.disposed = true),
        };
      },
    } as unknown as PeopleApiLike;
    const report = vi.fn();
    const s = setup(undefined, walkBodies(() => api, report));
    demo(s, 'abzweig', false);
    expect(report).not.toHaveBeenCalled();
    expect(spawned).toHaveLength(MEMBERS.length + 1);
    const guide = spawned.find((p) => p.opts.name === 'imhoff')!;
    expect(guide.spec).toBe('guide');
    expect(guide.opts).toMatchObject({ speaker: 'imhoff', tier: 'hero', look: 'solid' });
    expect(s.rt.stats().bodies).toBe(MEMBERS.length + 1);
    s.step(3);
    expect(guide.pos[1]).toBe(300);
    expect(guide.face.length).toBeGreaterThan(0);
    s.req({ op: 'despawn', group: 'fuehrung' });
    expect(spawned.every((p) => p.disposed)).toBe(true);
  });
});

describe('the group photo pose (TASK-243)', () => {
  /** The group gathered facing the player at the car park (t2b), the player 6 m behind the guide's walk. */
  function photoGroup(reducedMotion = false) {
    const s = setup();
    s.world.reducedMotion = reducedMotion;
    s.req({ op: 'walk', npc: 'imhoff', route: ROUTE.id, to: 'parkplatz' });
    s.req({ op: 'group', group: 'fuehrung', leader: 'imhoff', members: MEMBERS });
    s.step(20);
    const L = s.rt.npcs.get('imhoff')!;
    const back = s.rt.walkers.get('imhoff')!.yaw;
    s.player.x = L.x + Math.sin(back) * 6;
    s.player.z = L.z + Math.cos(back) * 6;
    s.req({ op: 'gather', group: 'fuehrung', around: 'imhoff', face: 'player' });
    s.step(15);
    return s;
  }
  const waves = (b: FakeBody) => b.clips.filter((c) => c === 'wave').length;
  const lastLook = (b: FakeBody) => b.looks.at(-1);
  // no lens from the world: the player's eye, 1.6 m over the fake ground at 300 m
  const eye = (s: ReturnType<typeof setup>) => ({ x: s.player.x, y: 300 + POSE.eye, z: s.player.z });

  it('looks into the lens while the phone is up and waves on each figure\'s own clock, never all at once', () => {
    const s = photoGroup();
    expect(s.bodies).toHaveLength(MEMBERS.length + 1);
    s.step(5);
    expect(s.bodies.every((b) => waves(b) === 0 && b.looks.length === 0)).toBe(true);
    s.bus.emit('photo:open', {});
    const started = new Map<FakeBody, number[]>(s.bodies.map((b) => [b, []]));
    let t = 0;
    let most = 0;
    s.step(12, undefined, () => {
      t += DT;
      for (const b of s.bodies) {
        const at = started.get(b)!;
        if (waves(b) > at.length) at.push(t);
      }
      // a wave lasts about two seconds
      most = Math.max(most, s.bodies.filter((b) => started.get(b)!.some((at) => t - at < 2)).length);
    });
    for (const b of s.bodies) expect(lastLook(b)).toEqual(eye(s));
    const firsts = s.bodies.map((b) => started.get(b)![0]!);
    for (const f of firsts) {
      expect(f).toBeGreaterThanOrEqual(POSE.first[0]);
      expect(f).toBeLessThanOrEqual(POSE.first[0] + POSE.first[1] + 2 * DT);
    }
    expect(new Set(firsts.map((f) => Math.round(f * 10))).size).toBeGreaterThanOrEqual(5);
    for (const b of s.bodies) {
      const at = started.get(b)!;
      expect(at.length).toBeGreaterThanOrEqual(2);
      for (let i = 1; i < at.length; i++) {
        expect(at[i]! - at[i - 1]!).toBeGreaterThanOrEqual(POSE.every[0] - 2 * DT);
        expect(at[i]! - at[i - 1]!).toBeLessThanOrEqual(POSE.every[0] + POSE.every[1] + 2 * DT);
      }
    }
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThan(s.bodies.length);
  });

  it('ends when the phone goes down; a conversation takes the guide\'s head and gives it back', () => {
    const s = photoGroup();
    s.bus.emit('photo:open', {});
    s.step(6);
    const count = s.bodies.map(waves);
    expect(count.every((c) => c > 0)).toBe(true);
    s.bus.emit('photo:close', {});
    s.step(1);
    expect(s.bodies.every((b) => lastLook(b) === null)).toBe(true);
    s.step(10);
    expect(s.bodies.map(waves)).toEqual(count);
    // phone up again while the visitor talks to Gerold: the npc system turns his head, the walk does not
    s.bus.emit('photo:open', {});
    s.bus.emit('npc:conversation', { npc: 'imhoff', open: true });
    const guide = s.bodies.find((b) => b.spawn.npc === 'imhoff')!;
    const guideLooks = guide.looks.length;
    const guideWaves = waves(guide);
    s.step(8);
    expect(guide.looks.length).toBe(guideLooks);
    expect(waves(guide)).toBe(guideWaves);
    expect(s.bodies.filter((b) => b !== guide).every((b) => lastLook(b) !== null)).toBe(true);
    s.bus.emit('npc:conversation', { npc: 'imhoff', open: false });
    s.step(0.5);
    expect(lastLook(guide)).toEqual(eye(s));
  });

  it('only a gather facing the player poses, and only figures standing still within reach', () => {
    // a stop's ordinary gather faces the guide
    const s = setup();
    s.req({ op: 'walk', npc: 'imhoff', route: ROUTE.id, to: 'parkplatz' });
    s.req({ op: 'group', group: 'fuehrung', leader: 'imhoff', members: MEMBERS });
    s.step(20);
    s.req({ op: 'gather', group: 'fuehrung', around: 'imhoff' });
    s.step(5);
    s.bus.emit('photo:open', {});
    s.step(8);
    expect(s.bodies.every((b) => waves(b) === 0 && b.looks.length === 0)).toBe(true);

    // the photo group from 66 m (walked off a metre a tick: no jump): nobody poses
    const far = photoGroup();
    const L = far.rt.npcs.get('imhoff')!;
    const away = Math.atan2(far.player.x - L.x, far.player.z - L.z);
    const walk = (m: number) => {
      for (let i = 0; i < Math.abs(m); i++) {
        far.player.x += Math.sign(m) * Math.sin(away);
        far.player.z += Math.sign(m) * Math.cos(away);
        far.step(DT);
      }
    };
    walk(60);
    far.bus.emit('photo:open', {});
    far.step(8);
    expect(far.bodies.every((b) => waves(b) === 0 && b.looks.length === 0)).toBe(true);
    // back to about 38 m from Gerold: the near ones pose, the far side of the arc keeps still
    walk(-28);
    far.step(8);
    for (const b of far.bodies) {
      const n = far.rt.npcs.get(b.spawn.npc)!;
      expect(b.looks.length > 0).toBe(Math.hypot(n.x - far.player.x, n.z - far.player.z) < POSE.dist);
    }
    expect(far.bodies.some((b) => b.looks.length > 0)).toBe(true);

    // the group moves off: the pose ends, nobody waves on the way
    const off = photoGroup();
    off.bus.emit('photo:open', {});
    off.step(3);
    off.req({ op: 'release', group: 'fuehrung' });
    off.req({ op: 'walk', npc: 'imhoff', route: 'p-fuehrung', to: 'abzweig' });
    off.step(1);
    const count = off.bodies.map(waves);
    off.step(10);
    expect(off.bodies.map(waves)).toEqual(count);
    expect(off.bodies.every((b) => b.looks.length === 0 || lastLook(b) === null)).toBe(true);
  });

  it('reduced motion: the group looks into the lens without waving', () => {
    const s = photoGroup(true);
    s.bus.emit('photo:open', {});
    s.step(12);
    expect(s.bodies.every((b) => waves(b) === 0)).toBe(true);
    for (const b of s.bodies) expect(lastLook(b)).toEqual(eye(s));
  });

  it('a people body plays the wave and turns its head; the locomotion clips stay with the speed', () => {
    const calls: unknown[][] = [];
    const person = {
      root: { position: { set: () => {} } },
      face: () => {},
      setSpeed: () => {},
      setVisible: () => {},
      dispose: () => {},
      play: (...a: unknown[]) => calls.push(['play', ...a]),
      lookAt: (p: unknown) => calls.push(['lookAt', p]),
    };
    const api = { specs: () => ['guide'], spawn: () => person } as unknown as PeopleApiLike;
    const body = walkBodies(() => api)({ npc: 'imhoff', spec: 'guide', x: 0, y: 0, z: 0, yaw: 0, tier: 'hero', seed: 1 })!;
    body.play('walk');
    body.play('idle');
    body.play('run');
    expect(calls).toEqual([]);
    body.play('wave');
    body.look?.({ x: 1, y: 2, z: 3 });
    body.look?.(null);
    expect(calls).toEqual([['play', 'wave', { fade: 0.3 }], ['lookAt', { x: 1, y: 2, z: 3 }], ['lookAt', null]]);
  });
});

describe('stop clearings (TASK-080)', () => {
  it('every group slot (2 m) and every clear spot; the tour deer stand in the reh stop’s, with room for the fawn', () => {
    const circles = stopClearings(ROUTE);
    const slots = ROUTE.stops.flatMap((stop) => stop.slots ?? []);
    expect(circles.filter(([, , r]) => r === 2)).toHaveLength(slots.length);
    const reh = ROUTE.stops.find((stop) => stop.id === 'reh')!;
    expect(reh.clear?.length).toBeGreaterThan(0);
    // the doe's spawn in t9 lies inside a clear spot, at least the fawn's 2 m plus a body inside its edge
    const spawn = tour.beats.find((b) => b.id === 't9')!.enter!.find((a) => (a as { look?: string }).look === 'ricke') as unknown as { x: number; z: number };
    const inside = circles.filter(([x, z, r]) => Math.hypot(spawn.x - x, spawn.z - z) <= r - 3);
    expect(inside.length).toBeGreaterThan(0);
    expect(stopClearings(undefined)).toEqual([]);
    expect(stopClearings({ id: 'x', points: [], stops: [{ id: 'a', x: 0, z: 0, clear: [[1, 2, 0], [Number.NaN, 0, 3], [4, 5, 6]] }] })).toEqual([[4, 5, 6]]);
  });
});
