import type { CameraWorld, DoorView } from './camera';

/** What the third-person camera reads from the world (src/world/world.ts and the hooks the interiors system sets on it). */
export interface CameraSource {
  heightAt(x: number, z: number, y?: number): number;
  collider: { cameraHits(x: number, z: number, radius: number, above?: number): boolean };
  forest: { trunksNear?(x: number, z: number, r: number, fn: (tx: number, tz: number, tr: number, top: number) => void): void };
  ceilingAt?: ((x: number, z: number, y: number) => number | null) | null;
  spaceAt?: ((x: number, z: number, y: number) => number) | null;
  cameraSpaceAt?: ((x: number, z: number, y: number) => number) | null;
  doorCeilingAt?: ((x: number, z: number, y: number) => number | null) | null;
  doorViewAt?: ((x: number, z: number, y: number, space: number, view?: DoorView) => boolean) | null;
}

/**
 * The third-person camera's view of the world, as the game wires it (src/boot.ts): footprints,
 * props, interior walls, walkable spaces (rooms / outdoors), room ceilings, door lintels and
 * views, the storey-aware ground; trunks are dithered, not collided. One function, so that the
 * tests run the camera over the same wiring as the game (round 22: `doorView` was set in boot,
 * dropped by the Player's copy of this object, and the unit tests, which built their own, passed).
 */
export function worldCamera(world: CameraSource): CameraWorld {
  return {
    heightAt: (x, z, y) => world.heightAt(x, z, y),
    blocked: (x, z, r, y) => world.collider.cameraHits(x, z, r, y),
    trunks: (x, z, r, fn) => world.forest.trunksNear?.(x, z, r, fn),
    ceiling: (x, z, y) => world.ceilingAt?.(x, z, y) ?? null,
    space: (x, z, y) => world.spaceAt?.(x, z, y) ?? -1,
    walkSpace: (x, z, y) => world.cameraSpaceAt?.(x, z, y) ?? world.spaceAt?.(x, z, y) ?? -1,
    doorCeiling: (x, z, y) => world.doorCeilingAt?.(x, z, y) ?? null,
    doorView: (x, z, y, space, view) => world.doorViewAt?.(x, z, y, space, view) ?? false,
  };
}
