/**
 * Playtest round 22 (R22-11): the Glutlinge of the Prunktreppe stood in the stair hall's wall and
 * beyond it, at the wrong height, their bars hanging on the vestibule's window wall. Inside the
 * palace nothing held an enemy: `walkable` let everything through once the player was in a room.
 * This walks every fight the campaign content places (quest spawns, story spawns, route caches)
 * on the real ground and plans of its era.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Era } from '../src/core/era';
import type { EnemyGroupState, QuestFile } from '../src/rpg/types';
import { barSightFree } from '../src/systems/combat';
import { escortsOf } from '../src/systems/combat/packs';
import { upsertGroup } from '../src/systems/combat/rules';
import { CombatSim, clearSpot, escortSpot, memberSpot, type SimInput } from '../src/systems/combat/sim';
import { deriveStats } from '../src/rpg/stats';
import { spawnGroup } from '../src/systems/quests/logic';
import { lineFree } from '../src/world/route';
import { grounds } from './campaign-wayfinding-fixture';
import { contentEncounters } from './combat-encounters';
import { GOOD, HESITANT, markerLevel, markerRow, markerRun, markerTable, type MarkerSpec } from './combat-marker-bots';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const WALL_R = 0.3;
const STEP = 0.75;

/** The palace room a quest declares for a spawn's objective, by group id. */
function declaredRooms(): Map<string, string> {
  const out = new Map<string, string>();
  for (const f of readdirSync(join(ROOT, 'content/quests')).filter((x) => /^0[1-4]-.*\.quests\.json$/.test(x))) {
    const file = JSON.parse(readFileSync(join(ROOT, 'content/quests', f), 'utf8')) as QuestFile;
    for (const q of file.quests) for (const o of q.objectives) (o.spawn ?? []).forEach((s, i) => { if (o.where?.room) out.set(spawnGroup(q, o, s, i), o.where.room); });
  }
  return out;
}

// The interiors system is one per process: the ground of the era built last is the live one.
let built: { era: Era; w: ReturnType<typeof grounds> } | null = null;
const world = (era: Era) => {
  if (built?.era !== era) built = { era, w: grounds(era, era === '1789') };
  return built.w;
};

describe('fights inside the palace', () => {
  // the fixture takes its ground down after every test
  beforeEach(() => { built = null; });
  const rooms = declaredRooms();
  const fights = contentEncounters().filter((c) => c.chapter !== 'tour' && c.enc.era !== 'today' && c.enc.field && !c.enc.field.at);

  it('places every indoor fight in its room: on the floor, clear of walls, in sight of a door', { timeout: 180_000 }, () => {
    const indoor: string[] = [];
    for (const { id, enc } of fights) {
      const w = world(enc.era as Era);
      const plan = w.walkingPlan;
      const { x, z } = enc.field!;
      const room = rooms.get(enc.group!);
      const floor = room ? w.roomAnchor?.(room)?.y : undefined;
      const space = w.spaceAt?.(x, z, floor ?? w.heightAt(x, z)) ?? -1;
      if (space === -1 && !room) continue;
      indoor.push(id);
      // inside a building: the quest names the room, and the centre is in it
      expect(room, `${id}: a fight inside a building names its room in the objective's where`).toBeTruthy();
      expect(floor, `${id}: room ${room}`).toBeTypeOf('number');
      expect(plan!.rooms[space]?.roomId, `${id}: centre ${x}/${z}`).toBe(room);
      const wallAt = (px: number, pz: number, feetY: number) => w.collider.hits(px, pz, WALL_R, feetY);
      const g = { group: enc.group!, x, z, count: enc.count, radius: enc.extra?.radius, kind: enc.kind, era: enc.era as Era, tier: enc.tier, ...enc.extra };
      const spots = Array.from({ length: enc.count }, (_, i) => memberSpot(g, i));
      const escorts = escortsOf(g).flatMap((e) => Array.from({ length: e.n }, () => e.kind));
      escorts.forEach((kind, i) => spots.push(escortSpot(g, kind, i, escorts.length)));
      // a door of the room on the fight's own floor: where the player comes in
      const doors = plan!.doors.filter((d) => (d.a === space || d.b === space) && Math.abs(d.floor - floor!) <= STEP);
      expect(doors.length, `${id}: a door on the fight's floor`).toBeGreaterThan(0);
      for (const [i, spot] of spots.entries()) {
        const label = `${id} member ${i} at ${spot.x.toFixed(1)}/${spot.z.toFixed(1)}`;
        // as authored: no wall has to pull it in
        expect(clearSpot({ wallAt }, g, spot, floor!), label).toEqual(spot);
        expect(w.spaceAt!(spot.x, spot.z, floor!), label).toBe(space);
        const y = w.heightAt(spot.x, spot.z, floor!);
        expect(y - floor!, `${label}: floor ${y.toFixed(2)} against the room's ${floor!.toFixed(2)}`).toBeGreaterThanOrEqual(-0.05);
        expect(y - floor!, `${label}: no more than a step above the room's floor`).toBeLessThanOrEqual(STEP);
        const seen = doors.some((d) => lineFree(d.cx - d.nx * 0.6, d.cz - d.nz * 0.6, spot.x, spot.z, (px, pz) => w.collider.hits(px, pz, 0.08, floor!), 0.2)
          || lineFree(d.cx + d.nx * 0.6, d.cz + d.nz * 0.6, spot.x, spot.z, (px, pz) => w.collider.hits(px, pz, 0.08, floor!), 0.2));
        expect(seen, `${label}: in sight of a door of ${room}`).toBe(true);
      }
    }
    // the campaign's one fight inside a building today; the list grows with content
    expect(indoor).toEqual(['q.k3.festsaal.glut']);
  });

  it('keeps an enemy on the player’s side of a wall, on its own storey', () => {
    const w = world('1793-07');
    const enc = fights.find((c) => c.id === 'q.k3.festsaal.glut')!.enc;
    const room = rooms.get(enc.group!)!;
    const floor = w.roomAnchor!(room)!.y;
    const groups: Record<string, EnemyGroupState> = {};
    upsertGroup(groups, { ...enc.extra, room, group: enc.group!, kind: enc.kind, count: enc.count, tier: enc.tier, era: enc.era as never, x: enc.field!.x, z: enc.field!.z });
    const stats = deriveStats({ level: 8, talents: {}, equipped: { weapon: 'item.stab.silber', charms: [] } }, {});
    // the adapter of src/systems/combat/index.ts over the real plan
    const sim = new CombatSim({
      heightAt: (x, z, y) => w.heightAt(x, z, y),
      wallAt: (x, z, feetY) => w.collider.hits(x, z, WALL_R, feetY),
      roomFloor: (id) => w.roomAnchor?.(id)?.y ?? null,
    }, groups, { stats, gentle: false, reducedMotion: true, sweep: false, konter: false, waerme: false, dritter: false });
    sim.p.god = true;
    // the player stands in the vestibule below the stair hall's door and never moves
    const space = w.spaceAt!(enc.field!.x, enc.field!.z, floor);
    const door = w.walkingPlan!.doors.find((d) => (d.a === space || d.b === space) && Math.abs(d.floor - floor) <= STEP)!;
    const out = w.spaceAt!(door.cx + door.nx * 2.5, door.cz + door.nz * 2.5, floor) === space ? -1 : 1;
    const px = door.cx + door.nx * 2.5 * out;
    const pz = door.cz + door.nz * 2.5 * out;
    const py = w.heightAt(px, pz, floor);
    const inp: SimInput = { x: px, y: py, z: pz, yaw: 0, moveX: 0, moveZ: 0, attackDown: false, attackPressed: false, bannPressed: false, dodgePressed: false, running: false, blocked: false, safe: null, era: enc.era, time: 'day' };
    let seen = 0;
    for (let i = 0; i < 60 * 25; i++) {
      sim.step(1 / 60, inp);
      for (const e of sim.live()) {
        seen++;
        const feet = e.y - e.hover;
        expect(w.collider.hits(e.x, e.z, WALL_R * 0.5, feet), `${e.id} in a wall at ${e.x.toFixed(2)}/${e.z.toFixed(2)}`).toBe(false);
        expect(w.spaceAt!(e.x, e.z, feet), `${e.id} outside the building at ${e.x.toFixed(2)}/${e.z.toFixed(2)}`).not.toBe(-1);
        // on a floor of the plan, not hanging in the stair's mass
        expect(Math.abs(w.heightAt(e.x, e.z, feet) - feet), `${e.id} height`).toBeLessThanOrEqual(STEP);
      }
    }
    expect(seen).toBeGreaterThan(600);
  });

  it('lets nothing notice or shoot the player through a wall', () => {
    const w = world('1793-07');
    const enc = fights.find((c) => c.id === 'q.k3.festsaal.glut')!.enc;
    const room = rooms.get(enc.group!)!;
    const floor = w.roomAnchor!(room)!.y;
    const groups: Record<string, EnemyGroupState> = {};
    upsertGroup(groups, { ...enc.extra, room, group: enc.group!, kind: enc.kind, count: enc.count, tier: enc.tier, era: enc.era as never, x: enc.field!.x, z: enc.field!.z });
    const stats = deriveStats({ level: 8, talents: {}, equipped: { weapon: 'item.stab.silber', charms: [] } }, {});
    const sim = new CombatSim({
      heightAt: (x, z, y) => w.heightAt(x, z, y),
      wallAt: (x, z, feetY) => w.collider.hits(x, z, WALL_R, feetY),
      roomFloor: (id) => w.roomAnchor?.(id)?.y ?? null,
    }, groups, { stats, gentle: false, reducedMotion: true, sweep: false, konter: false, waerme: false, dritter: false });
    sim.p.god = true;
    const at = (x: number, z: number): SimInput => ({ x, y: w.heightAt(x, z, floor), z, yaw: 0, moveX: 0, moveZ: 0, attackDown: false, attackPressed: false, bannPressed: false, dodgePressed: false, running: false, blocked: false, safe: null, era: enc.era, time: 'day' });
    const count = (inp: SimInput, seconds: number) => {
      const seen = { aggro: 0, shots: 0 };
      for (let i = 0; i < 60 * seconds; i++) {
        for (const event of sim.step(1 / 60, inp)) if (event.type === 'aggro' && event.on) seen.aggro++;
        seen.shots = Math.max(seen.shots, sim.projectiles.length);
      }
      return seen;
    };
    // in the vestibule beside the door, eight metres from the Glutlinge with the stair hall's wall between
    const hidden = at(1257, -1125.5);
    expect(Math.hypot(hidden.x - enc.field!.x, hidden.z - enc.field!.z)).toBeLessThan(10);
    expect(count(hidden, 12)).toEqual({ aggro: 0, shots: 0 });
    // in the doorway they see the player and come
    expect(count(at(1262.2, -1128.6), 6).aggro).toBeGreaterThan(0);
  });

  it('draws no bar through a wall', () => {
    const w = world('1793-07');
    const floor = w.roomAnchor!('B01.1.eg-prunktreppe')!.y;
    const blocked = (x: number, z: number) => w.collider.hits(x, z, 0.08, floor);
    // from the vestibule through the stair hall's north wall (where the round-22 bars hung): hidden
    expect(barSightFree({ x: 1257, z: -1125.5 }, { x: 1257.2, z: -1133.5 }, blocked)).toBe(false);
    // through the open door, up the central flight: shown
    expect(barSightFree({ x: 1262.3, z: -1127 }, { x: 1261.5, z: -1133.4 }, blocked)).toBe(true);
    // at arm's length a bar always shows
    expect(barSightFree({ x: 0, z: 0 }, { x: 1.5, z: 0 }, () => true)).toBe(true);
  });

  it('keeps every bar outdoors, where the probe also answers for fences, carts and trunks', () => {
    // a fence post on the line from the lens to a hound in the Zwinger: the bar stays
    const fence = (x: number) => Math.abs(x - 5) < 0.15;
    expect(barSightFree({ x: 0, z: 0 }, { x: 10, z: 0 }, fence, false)).toBe(true);
    expect(barSightFree({ x: 0, z: 0 }, { x: 10, z: 0 }, fence, true)).toBe(false);
  });

  it('lets the hesitant player win the Prunktreppe crouched in the smoke', { timeout: 60_000 }, () => {
    const enc = fights.find((c) => c.id === 'q.k3.festsaal.glut')!.enc;
    expect(enc.extra).toMatchObject({ escorts: [], wave: [] });
    const spec: MarkerSpec = { name: 'k3_3 Prunktreppe (crouched)', enc, level: markerLevel('q.k3.festsaal', 'glut'), weapon: 'item.stab.silber', balsam: 1, crouched: true };
    expect(spec.level).toBe(8);
    const { sim } = markerRun(spec);
    const field = enc.field!;
    sim.sync(enc.era, field.time, field.x, field.z);
    const pack = sim.live().filter((enemy) => enemy.group === enc.group);
    expect(pack).toHaveLength(4);
    expect(pack.filter((enemy) => enemy.elite)).toMatchObject([{ title: 'Glutkern', maxHp: 125 }]);
    const rows = [GOOD, HESITANT].map((bot) => markerRow(spec, bot));
    console.log(markerTable(rows));
    expect(rows[0]).toMatchObject({ wins: 10, knockouts: 0 });
    expect(rows[1]).toMatchObject({ wins: 10, knockouts: 0 });
    expect(rows[1]!.damage).toBeLessThanOrEqual(110);
  });
});
