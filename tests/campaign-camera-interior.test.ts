import { PerspectiveCamera } from 'three';
import { expect, it } from 'vitest';
import { CameraRig, cameraHints, type CameraWorld } from '../src/player/camera';
import { frameXZ, stairHeightAt } from '../src/systems/interiors/stairs';
import { grounds } from './campaign-wayfinding-fixture';

function cameraAt(w: ReturnType<typeof grounds>) {
  const world: CameraWorld = {
    heightAt: (x, z, y) => w.heightAt(x, z, y),
    blocked: (x, z, r, y) => w.collider.cameraHits(x, z, r, y),
    ceiling: (x, z, y) => w.ceilingAt?.(x, z, y) ?? null,
    space: (x, z, y) => w.spaceAt!(x, z, y),
    walkSpace: (x, z, y) => w.cameraSpaceAt!(x, z, y),
    doorCeiling: (x, z, y) => w.doorCeilingAt!(x, z, y),
  };
  return (x: number, y: number, z: number, yaw: number, pitch = -0.15, reducedMotion = true) => {
    w.interiorContext.player.position.set(x, y, z);
    const rig = new CameraRig();
    const camera = new PerspectiveCamera(70, 16 / 9, 0.2, 1000);
    for (let i = 0; i < 70; i++) rig.update(camera, {
      x, y, z, eye: 1.65, yaw, pitch, dt: 1 / 60, reducedMotion, flying: false,
    }, world);
    return { position: camera.position, distance: rig.debug.distance, pitch: camera.rotation.x, head: rig.debug.head };
  };
}

// Settle the camera at every shipped Festsaal and stair sightline.
it('keeps the third-person lens in the Festsaal doorway and Prunktreppe sightlines', { timeout: 12_000 }, () => {
  const w = grounds('1793-07', false);
  const plan = w.walkingPlan!;
  const stair = plan.rooms.find((room) => room.roomId === 'B01.1.eg-prunktreppe')!;
  const hall = plan.rooms.find((room) => room.roomId === 'B01.2.og-festsaal')!;
  const door = plan.doors.find((door) => door.a === stair.index && door.b === hall.index)!;
  const measure = cameraAt(w);
  const x = door.cx + door.nx * door.depth / 2;
  const z = door.cz + door.nz * door.depth / 2;
  w.interiorContext.player.position.set(x, door.floor, z);
  expect(w.collider.cameraHits(x, z, 0.22, door.top + 0.05)).toBe(true);
  expect(w.collider.cameraHits(x, z, 0.22, door.floor + 1.2)).toBe(false);
  const lens = measure(x, door.floor, z, Math.atan2(door.nx, door.nz));
  expect(lens.distance).toBeGreaterThan(1.3);
  expect(lens.position.y).toBeLessThan(door.top);

  const ramp = stair.stair!;
  const divider = ramp.dividers[0]!;
  const u = (divider.u0 + divider.u1) / 2;
  const [railX, railZ] = frameXZ(stair.frame, u, divider.v0);
  const [feetX, feetZ] = frameXZ(stair.frame, u, divider.v0 - 0.65);
  const y = stairHeightAt(ramp, stair.frame, feetX, feetZ)!;
  w.interiorContext.player.position.set(feetX, y, feetZ);
  expect(w.collider.hits(railX, railZ, 0.22, y)).toBe(true);
  expect(w.collider.cameraHits(railX, railZ, 0.22, y + 0.4)).toBe(true);
  expect(w.collider.cameraHits(railX, railZ, 0.22, y + 1.5)).toBe(false);
  const railLens = measure(feetX, y, feetZ, Math.atan2(stair.frame.vx, stair.frame.vz));
  expect(railLens.distance).toBeGreaterThan(1.5);
  expect(railLens.pitch).toBeGreaterThan(-0.5);
  for (let i = 1; i <= 10; i++) {
    const t = i / 10;
    const px = feetX + (railLens.position.x - feetX) * t;
    const pz = feetZ + (railLens.position.z - feetZ) * t;
    const py = y + 1.65 + (railLens.position.y - y - 1.65) * t;
    expect(w.collider.cameraHits(px, pz, 0.22, py - 0.22)).toBe(false);
  }

  const middle = ramp.zones.find((zone) => zone.k > 0)!;
  const [midX, midZ] = frameXZ(stair.frame, (middle.u0 + middle.u1) / 2, (middle.v0 + middle.v1) / 2);
  const midY = stairHeightAt(ramp, stair.frame, midX, midZ)!;
  const climbing = measure(midX, midY, midZ, Math.atan2(-stair.frame.ux, -stair.frame.uz));
  expect(climbing.position.y).toBeGreaterThan(stairHeightAt(ramp, stair.frame, climbing.position.x, climbing.position.z)! + 0.3);
  expect(climbing.pitch).toBeGreaterThan(-0.5);
});

it('keeps the settled Registratur camera on the room side of the door reveal', () => {
  const w = grounds('1789', false);
  const room = w.walkingPlan!.rooms.find((candidate) => candidate.roomId === 'B03.1.eg-registratur')!;
  const [x, z] = frameXZ(room.frame, room.frame.L * 0.2, room.frame.W * 0.5);
  const lens = cameraAt(w)(x, room.floor, z, Math.atan2(-room.frame.ux, -room.frame.uz), -5 * Math.PI / 180, false);
  expect(w.cameraSpaceAt!(lens.position.x, lens.position.z, room.floor)).toBe(room.index);
  expect(lens.head).toBeGreaterThan(0.9);
});

it.each([
  ['vestibule', 1258, -1129, true],
  ['outer threshold', 1254.2, -1124.2, false],
] as const)('keeps the walking lens near eye height at the %s over eight headings', (_name, x, z, roofed) => {
  const w = grounds('1793-07', false);
  const y = w.heightAt(x, z, 346.2);
  expect(w.ceilingAt?.(x, z, y) != null).toBe(roofed);
  const measure = cameraAt(w);
  for (const reduced of [false, true]) {
    let shortBooms = 0;
    for (let i = 0; i < 8; i++) {
      const lens = measure(x, y, z, i * Math.PI / 4, -0.21, reduced);
      expect(lens.pitch).toBeGreaterThanOrEqual(-0.6);
      if (lens.distance < 1) {
        shortBooms++;
        expect(lens.position.y - y).toBeLessThan(2.28);
      }
    }
    expect(shortBooms).toBeGreaterThan(0);
  }
});

// Preserve both indoor camera sweeps through the full settling interval.
it('keeps the indoor fight camera behind the player in the vestibule and at the Prunktreppe foot', { timeout: 15_000 }, () => {
  // Round 17: an enemy standing a step up behind the player lifted a short boom against the room's
  // ceiling: the camera looked down from above and the avatar dithered away.
  const w = grounds('1793-07', false);
  const world: CameraWorld = {
    heightAt: (x, z, y) => w.heightAt(x, z, y),
    blocked: (x, z, r, y) => w.collider.cameraHits(x, z, r, y),
    ceiling: (x, z, y) => w.ceilingAt?.(x, z, y) ?? null,
    space: (x, z, y) => w.spaceAt!(x, z, y),
    walkSpace: (x, z, y) => w.cameraSpaceAt!(x, z, y),
    doorCeiling: (x, z, y) => w.doorCeilingAt!(x, z, y),
  };
  const settle = (x: number, y: number, z: number, yaw: number) => {
    const rig = new CameraRig();
    const camera = new PerspectiveCamera(70, 16 / 9, 0.2, 1000);
    for (let i = 0; i < 180; i++) rig.update(camera, { x, y, z, eye: 1.65, yaw, pitch: -0.15, dt: 1 / 60, reducedMotion: false, flying: false }, world);
    return { up: camera.position.y - y, pitch: camera.rotation.x, lift: rig.debug.enemyLift };
  };
  try {
    let lifted = 0;
    for (const [x, z] of [[1257, -1128], [1262.3, -1131.8]] as const) {
      const y = w.heightAt(x, z, 346.5);
      expect(y).toBeCloseTo(346.2, 1);
      w.interiorContext.player.position.set(x, y, z);
      for (let k = 0; k < 8; k++) {
        const yaw = (k / 8) * Math.PI * 2;
        cameraHints.fight = [];
        const walking = settle(x, y, z, yaw);
        cameraHints.fight = [
          { x: x - Math.sin(yaw) * 1.6, z: z - Math.cos(yaw) * 1.6, r: 0.5, top: 1.8 },
          { x: x + Math.sin(yaw) * 1.3, z: z + Math.cos(yaw) * 1.3, r: 0.5, top: 1.8 },
        ];
        const fight = settle(x, y, z, yaw);
        if (fight.lift > 1) lifted++;
        expect(fight.pitch).toBeGreaterThan(-0.5);
        expect(fight.up).toBeLessThan(Math.max(walking.up, 2.6) + 0.5);
      }
    }
    expect(lifted).toBeGreaterThan(0); // the lift over the enemy still runs; it no longer climbs into a top view
  } finally {
    cameraHints.fight = [];
  }
});

// Settle the camera at each facing along the live escape route.
it('keeps the third-person lens out from the Orangerie wall on the February escape route', { timeout: 12_000 }, () => {
  const w = grounds('1793-02', false);
  const measure = cameraAt(w);
  // Samples from the Parforce escape route (ESCAPE in e2e/helpers/k2.ts).
  const route = [
    { x: 1290, z: -1000 }, { x: 1272, z: -990 }, { x: 1278, z: -968 },
    { x: 1290, z: -958 }, { x: 1318, z: -954 }, { x: 1320, z: -940 },
    { x: 1324, z: -926 }, { x: 1290, z: -914 },
  ];
  for (const [i, from] of route.slice(0, -1).entries()) {
    const to = route[i + 1]!;
    const yaw = Math.atan2(from.x - to.x, from.z - to.z);
    for (const fraction of [0, 0.25, 0.5, 0.75]) {
      const x = from.x + (to.x - from.x) * fraction;
      const z = from.z + (to.z - from.z) * fraction;
      const y = w.heightfield.heightAt(x, z);
      const lens = measure(x, y, z, yaw, -0.15, false);
      expect(lens.distance, `${x}, ${z}, heading ${yaw}`).toBeGreaterThan(1.45);
      expect(lens.pitch, `${x}, ${z}, heading ${yaw}`).toBeGreaterThan(-0.5);
    }
  }
});
