import { expect, it } from 'vitest';
import quests from '../content/quests/04-kapitel-4.quests.json';
import { escortsOf } from '../src/systems/combat/packs';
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
    const detour = follow(w, { x: near.x, z: near.z, r: 2 }, { x: poi.x, z: poi.z, r: 2.5 });
    expect(detour.reached, `${poi.id} from the route: ${detour.trace}`).toBe(true);
  }
  console.log(report.join('\n'));
});
