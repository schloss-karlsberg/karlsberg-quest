import { expect, it } from 'vitest';
import k1 from '../content/quests/01-kapitel-1.quests.json';
import k2 from '../content/quests/02-kapitel-2.quests.json';
import k3 from '../content/quests/03-kapitel-3.quests.json';
import quests from '../content/quests/04-kapitel-4.quests.json';
import type { Era } from '../src/core/era';
import { escortsOf, waveOf } from '../src/systems/combat/packs';
import { noticeRadius } from '../src/systems/combat/sim';
import { cacheGuardSpawn, generatePois, isMovedCache } from '../src/systems/travel/pois';
import { follow, grounds, questMarker } from './campaign-wayfinding-fixture';

/**
 * Playtest round 22: a Steinfresser pair guarding a cache stood 2 m from the marker's line uphill
 * and met every player on the way to the Steinbrecher. The walk below is the marker's own (the
 * quest route over the walk graph and the real 1796 ground), from each main objective of the
 * chapter to the next, and no cache guard may notice a player who stays on it.
 */
it('keeps every 1796 cache guard out of notice range of the chapter 4 marker route', { timeout: 120_000 }, () => {
  const w = grounds('1796', false);
  const at = (quest: string, objective: string) => questMarker(quests, quest, objective);
  const soll = { x: 496, z: -842, r: 3 };
  const legs = [
    [at('q.k4.karren', 'fresser'), at('q.k4.karren', 'kuppe')],
    [at('q.k4.karren', 'kuppe'), soll],
    [soll, at('q.k4.steinplatz', 'hof')],
    [at('q.k4.steinplatz', 'hof'), at('q.k4.steinplatz', 'graben')],
    [at('q.k4.steinplatz', 'graben'), at('q.k4.standpunkt', 'brunnen')],
  ] as const;
  const trace: { x: number; z: number }[] = [];
  for (const [from, goal] of legs) {
    const walk = follow(w, from, goal, undefined, (player) => { trace.push({ x: player.position.x, z: player.position.z }); });
    expect(walk.reached, `${from.x}/${from.z} → ${goal.x}/${goal.z}: ${walk.trace}`).toBe(true);
  }
  const caches = generatePois().filter((poi) => poi.era === '1796' && poi.kind === 'cache');
  expect(caches.map((poi) => poi.id)).toEqual(['poi.k4-west.1', 'poi.k4-hinauf.2', 'poi.k4-hinauf.4', 'poi.k4-standpunkt.1']);
  const report: string[] = [];
  for (const poi of caches) {
    const spawn = cacheGuardSpawn(poi);
    // the guards spread over `radius` round the cache, casters among the escorts stand 5.5 m further out
    const escorts = escortsOf({ ...spawn, count: spawn.count! }).map(({ kind }) => noticeRadius(kind) + spawn.radius! + 5.5);
    const notice = Math.max(noticeRadius(spawn.kind) + spawn.radius!, ...escorts);
    const off = trace.reduce((least, p) => Math.min(least, Math.hypot(p.x - poi.x, p.z - poi.z)), Infinity);
    report.push(`${poi.id} ${spawn.count} × ${spawn.kind}: route ${off.toFixed(1)} m, notice ${notice.toFixed(1)} m`);
    expect(off, report.at(-1)).toBeGreaterThan(notice + 2);
    if (!isMovedCache(poi)) continue;
    // the live game drops a cache from built-over, steep or wet ground: the new spots hold
    expect(w.collider.footprintAt(poi.x, poi.z), poi.id).toBeLessThan(0);
    expect(w.heightfield.slopeDeg(poi.x, poi.z), poi.id).toBeLessThan(15);
    expect(w.water.depthInside(poi.x, poi.z), poi.id).toBe(-Infinity);
    // and a player who leaves the route for it gets there on foot (no fence, wall or water between)
    const near = trace.reduce((best, p) => (Math.hypot(p.x - poi.x, p.z - poi.z) < Math.hypot(best.x - poi.x, best.z - poi.z) ? p : best));
    const detour = follow(w, { x: near.x, z: near.z }, { x: poi.x, z: poi.z, r: 2.5 });
    expect(detour.reached, `${poi.id} from the route: ${detour.trace}`).toBe(true);
  }
  console.log(report.join('\n'));
});

const markedApproaches = [
  {
    era: '1789', chapter: 'k1',
    points: [
      questMarker(k1, 'q.k1.lohn', 'buch'),
      { x: 1262, z: -1218.5, r: 4 },
      questMarker(k1, 'q.k1.zwinger', 'bringen'),
      questMarker(k1, 'q.k1.zwinger', 'streuner'),
    ],
  },
  {
    era: '1793-02', chapter: 'k2',
    points: ['zaun', 'allee', 'orangerie'].map((step) => questMarker(k2, 'q.k2.spur', step)),
  },
  {
    era: '1793-07', chapter: 'k3',
    points: [
      questMarker(k3, 'q.k3.festsaal', 'pforte'),
      ...['streuner', 'zwinger', 'tueren'].map((step) => questMarker(k3, 'q.k3.hunde', step)),
    ],
  },
] as const satisfies readonly { era: Era; chapter: string; points: readonly { x: number; z: number; r: number }[] }[];

it.each(markedApproaches)('keeps large cache fights off the $chapter outdoor approaches', { timeout: 120_000 }, ({ era, chapter, points }) => {
  const w = grounds(era, false);
  const trace: { x: number; z: number }[] = [];
  let from: { x: number; z: number } = points[0]!;
  for (const goal of points.slice(1)) {
    const walk = follow(w, from, goal, undefined, ({ position }) => {
      trace.push({ x: position.x, z: position.z });
    });
    expect(walk.reached, walk.trace).toBe(true);
    from = walk.end;
  }
  for (const poi of generatePois().filter((poi) => poi.era === era && poi.chapter === chapter && poi.kind === 'cache')) {
    const request = cacheGuardSpawn(poi);
    const group = { ...request, count: request.count! };
    const escort = escortsOf(group);
    const extras = [...escort, ...waveOf(group)].reduce((sum, enemy) => sum + enemy.n, 0);
    if (group.count + extras <= 3) continue;
    const notice = group.radius! + Math.max(noticeRadius(group.kind), ...escort.map(({ kind }) => noticeRadius(kind) + 5.5));
    const off = trace.reduce((least, p) => Math.min(least, Math.hypot(p.x - poi.x, p.z - poi.z)), Infinity);
    expect(off, `${poi.id} (${group.count + extras} enemies), ${off.toFixed(1)} m from route`).toBeGreaterThan(notice + 2);
  }
});
