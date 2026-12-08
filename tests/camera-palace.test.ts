import { PerspectiveCamera } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { CameraRig, PHOTO_AHEAD, type CameraWorld } from '../src/player/camera';
import { FootprintCollider } from '../src/world/collision';
import { GUARDHOUSE_EAVES, RUIN_KEEP } from '../src/world/palace';
import { PlanQuery } from '../src/systems/interiors/collide';
import { type FullPlan, buildPlan } from '../src/systems/interiors/layout';
import { loadPalaceData } from './interiors-fixture';

/**
 * Playtest round 10, F-35 / F-31: the third-person camera against the real 1789 palace plan —
 * the Küchenhof by the Nordflügel's Durchfahrt stoop, and the Registratur.
 */
const d = loadPalaceData();
const t89 = (x: number, z: number) => d.h1789.heightAt(x, z);
let plan: FullPlan;
let q: PlanQuery;

beforeAll(() => {
  plan = buildPlan({ rooms: d.rooms, footprints: d.footprints, mode: 'intact', terrain: t89 });
  q = new PlanQuery(plan);
});

/** The camera world the game wires in boot.ts, on the plan alone (walls, spaces, ceilings, floors). */
function world(feet: () => number, query = q): CameraWorld {
  return {
    heightAt: (x, z, y) => query.floorAt(x, z, y ?? feet(), t89(x, z)) ?? t89(x, z),
    blocked: (x, z, r) => query.hits(x, z, r, feet() + 0.45, feet() + 3.4),
    ceiling: (x, z, y) => {
      const ri = query.roomAt(x, z, y);
      return ri < 0 ? null : plan.rooms[ri]!.ceiling;
    },
    space: (x, z, y) => query.spaceAt(x, z, y),
    walkSpace: (x, z, y) => query.cameraSpaceAt(x, z, y),
    doorCeiling: (x, z, y) => query.doorCeilingAt(x, z, y),
  };
}

describe('camera against the palace plan (round 10)', () => {
  it('spaceAt: the Küchenhof is outdoors, the Registratur a room, the Durchfahrt door reveal neither', () => {
    expect(q.spaceAt(1212, -1166, t89(1212, -1166))).toBe(-1);
    const reg = plan.rooms.find((r) => r.roomId === 'B03.1.eg-registratur')!;
    expect(q.spaceAt(reg.cx, reg.cz, reg.floor)).toBe(reg.index);
    const door = plan.doors.find((x) => x.kind === 'outer' && Math.hypot(x.cx - 1218.15, x.cz + 1159.1) < 1.5)!;
    expect(door).toBeTruthy();
    const mid = { x: door.cx + door.nx * (door.depth / 2), z: door.cz + door.nz * (door.depth / 2) };
    expect([-2, ...plan.rooms.filter((r) => r.building === 'KB-B03').map((r) => r.index)]).toContain(q.spaceAt(mid.x, mid.z, door.floor));
  });

  it.each(['clear', 'wall', 'low lintel', 'closed door'] as const)('checks both phone lens candidates in the 1789 Vestibül reveal (%s)', (condition) => {
    const vestibule = plan.rooms.find((r) => r.roomId === 'B01.1.eg-vestibuel')!;
    const door = plan.doors.find((d) => d.kind === 'outer' && d.a === vestibule.index)!;
    const query = condition === 'low lintel'
      ? new PlanQuery({ ...plan, doors: plan.doors.map((d) => d === door ? { ...d, top: d.floor + 1.8 } : d) })
      : condition === 'closed door' ? new PlanQuery(plan) : q;
    if (condition === 'closed door') query.setRoomBlocked(vestibule.index, true);
    const w = world(() => door.floor, query);
    const side = condition === 'wall' ? door.width / 2 - 0.1 : 0;
    const point = (depth: number) => ({
      x: door.cx + door.nx * depth + door.tx * side,
      z: door.cz + door.nz * depth + door.tz * side,
    });
    const depth = (door.depth - PHOTO_AHEAD) / 2;
    const feet = point(depth);
    const lens = point(depth + PHOTO_AHEAD);
    for (const { x, z } of [feet, lens]) {
      expect(w.space!(x, z, door.floor)).toBe(-2);
      if (condition === 'closed door') expect(w.doorCeiling!(x, z, door.floor)).toBeNull();
      else expect(w.blocked(x, z, 0.224)).toBe(condition === 'wall');
    }
    const rig = new CameraRig();
    const cam = new PerspectiveCamera();
    rig.setPhoto(true);
    rig.update(cam, {
      ...feet, y: door.floor, eye: 1.65, yaw: Math.atan2(-door.nx, -door.nz),
      pitch: 0, dt: 1 / 60, reducedMotion: false, flying: false,
    }, w);

    expect(rig.photoLensPlaced).toBe(condition === 'clear');
    if (condition === 'clear') {
      expect(cam.position.x).toBeCloseTo(lens.x);
      expect(cam.position.z).toBeCloseTo(lens.z);
    }
  });

  it.each([false, true])('keeps the view behind the player entering the open Nordflügel passage (reduced motion: %s)', (reducedMotion) => {
    const rig = new CameraRig();
    const cam = new PerspectiveCamera(70, 16 / 9, 0.2, 1000);
    const x = 1221.2;
    const z = -1140.8;
    const y = q.floorAt(x, z, t89(x, z), t89(x, z)) ?? t89(x, z);
    expect(plan.rooms[q.roomAt(x, z, y)]?.kind).toBe('passage');
    const w = world(() => y);
    for (let i = 0; i < 120; i++) rig.update(cam, { x, y, z, eye: 1.65, yaw: 0, pitch: -0.2, dt: 1 / 60, reducedMotion, flying: false }, w);
    expect(rig.debug.indoor).toBe(0);
    expect(rig.debug.distance).toBeGreaterThan(2);
    expect(cam.rotation.x).toBeGreaterThan(-0.6);
    expect(cam.position.y).toBeLessThan(w.ceiling!(x, z, y)!);
  });

  // Keep the complete sweep of camera positions and yaw angles through settled frames.
  it('F-35: in the Küchenhof by the Nordflügel stairs the lens never ends up inside the wing', { timeout: 15_000 }, () => {
    for (const at of [
      { x: 1213, z: -1161.5 },
      { x: 1216, z: -1162.5 },
      { x: 1210, z: -1160.5 },
      { x: 1218, z: -1163 },
    ]) {
      const feet = t89(at.x, at.z);
      const w = world(() => feet);
      for (let deg = 0; deg < 360; deg += 30) {
        const rig = new CameraRig();
        rig.zoom = 6;
        const cam = new PerspectiveCamera(70, 16 / 9, 0.2, 1000);
        const yaw = (deg * Math.PI) / 180;
        // a fight's pull-back and lift on top
        const fight = { fight: [{ x: at.x - Math.sin(yaw) * 5, z: at.z - Math.cos(yaw) * 5, r: 0.6, top: 1.2 }], focus: null, boss: 0 };
        for (let i = 0; i < 200; i++) rig.update(cam, { x: at.x, y: feet, z: at.z, eye: 1.65, yaw, pitch: -0.25, dt: 1 / 60, reducedMotion: false, flying: false }, w, fight);
        expect(q.spaceAt(cam.position.x, cam.position.z, feet), `lens at yaw ${deg}° from ${at.x}/${at.z}`).toBe(-1);
        expect(cam.position.y).toBeGreaterThan(w.heightAt(cam.position.x, cam.position.z, feet) + 0.25);
      }
    }
  });

  it('F-31: in the Registratur the lens stays in the room, closer and higher', () => {
    const reg = plan.rooms.find((r) => r.roomId === 'B03.1.eg-registratur')!;
    const w = world(() => reg.floor);
    for (let deg = 0; deg < 360; deg += 45) {
      const rig = new CameraRig();
      const cam = new PerspectiveCamera(70, 16 / 9, 0.2, 1000);
      const yaw = (deg * Math.PI) / 180;
      for (let i = 0; i < 200; i++) rig.update(cam, { x: reg.cx, y: reg.floor, z: reg.cz, eye: 1.65, yaw, pitch: -0.21, dt: 1 / 60, reducedMotion: false, flying: false }, w, { fight: [], focus: null, boss: 0 });
      expect(q.spaceAt(cam.position.x, cam.position.z, reg.floor)).toBe(reg.index);
      expect(cam.position.y).toBeLessThan(reg.ceiling);
      expect(rig.debug.indoor).toBeGreaterThan(0.95);
      expect(rig.debug.head).toBeGreaterThan(0.8);
    }
  });
});

it.each([
  { house: 'Wachhaus Nord', x: 1179, z: -1120, yaw: 240, era: '1793-02', roofX: 1176.33, roofZ: -1116.89, enemyX: 1180, enemyZ: -1120 },
  { house: 'Taleingang', x: 498, z: -903, yaw: 180, era: '1796', roofX: 501.61, roofZ: -908.25, enemyX: 508, enemyZ: -900 },
])('keeps the third-person fight lens clear of the $house eaves', ({ house, x, z, yaw, era, roofX, roofZ, enemyX, enemyZ }) => {
  const indices = (ids: readonly string[]) => new Set(d.footprints.flatMap(({ id }, index) => ids.includes(id) ? [index] : []));
  const collider = new FootprintCollider(d.footprints.map(({ ring }) => ring), 16, indices(GUARDHOUSE_EAVES));
  collider.enabled = era !== '1796';
  collider.keep = indices(RUIN_KEEP);
  const rig = new CameraRig();
  const camera = new PerspectiveCamera(70, 16 / 9, 0.2, 1000);
  const blocked = (cx: number, cz: number, radius: number) => collider.cameraHits(cx, cz, radius);
  for (let frame = 0; frame < 5; frame++) rig.update(camera, {
    x, y: t89(x, z), z, eye: 1.65, yaw: yaw * Math.PI / 180, pitch: -0.25, dt: 1 / 60, reducedMotion: true, flying: false,
  }, { heightAt: t89, blocked }, { fight: [{ x: enemyX, z: enemyZ, r: 1, top: 2.5 }], focus: null, boss: 0 });
  expect(house === 'Wachhaus Nord' ? camera.position.x - roofX : camera.position.z - roofZ).toBeGreaterThan(0.2);
});
