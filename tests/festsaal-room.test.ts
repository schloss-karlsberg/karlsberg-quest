/**
 * The Festsaal as a room (round 22, R22-2), on the shipped palace plan, the dressed set and the
 * real camera rig: where the four things are, what the E prompt offers from every place a player
 * can stand on, and what the third-person camera sees on the way in and at each thing.
 */
import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/events';
import { CameraRig, type CameraWorld } from '../src/player/camera';
import type { Input } from '../src/player/input';
import { PLAYER_RADIUS, Player } from '../src/player/player';
import { type CameraSource, worldCamera } from '../src/player/worldCamera';
import { FADE_NEAR } from '../src/player/seeThrough';
import { buildInterior, lookOf } from '../src/systems/interiors/builder';
import { EXIT_AFTER, ITEM_REACH, type FestsaalKey, type FestsaalSpot, festsaalOffer, festsaalSpots } from '../src/systems/interiors/festsaal';
import { pointInPoly } from '../src/systems/interiors/geom';
import { PERSON_CLEAR } from '../src/systems/npc';
import { LENS_FADE, lensDistance } from '../src/systems/npc/look';
import { SetBuilder } from '../src/systems/scenery/builder';
import { FESTSAAL_ROOM, WORLD_SETS, festsaalSpots as dressedSpots } from '../src/systems/scenery/worldsets';
import { grounds } from './campaign-wayfinding-fixture';

const THINGS: FestsaalKey[] = ['tuergriff', 'dukat', 'uhr'];
/** The walking camera's lens indoors: 2.5 m above the floor at the full boom. */
const LENS_UP = 2.5;

function hall() {
  const w = grounds('1793-07', false, 'k3-festsaal');
  const plan = w.walkingPlan!;
  const room = plan.rooms.find((r) => r.roomId === FESTSAAL_ROOM)!;
  const doors = plan.doors.filter((d) => d.a === room.index || d.b === room.index);
  const stair = plan.rooms.find((r) => r.roomId === 'B01.1.eg-prunktreppe')!;
  const entry = doors.find((d) => d.a === stair.index || d.b === stair.index)!;
  const spots = festsaalSpots(room, plan.doors, plan.windows, dressedSpots());
  const spot = (key: FestsaalKey) => spots.find((s) => s.key === key)!;
  const hanne = dressedSpots().hanne;
  /** Can the player's body stand here: in the hall, clear of walls and furniture and of Hanne? */
  const standable = (x: number, z: number) =>
    w.spaceAt!(x, z, room.floor) === room.index && !w.collider.hits(x, z, PLAYER_RADIUS, room.floor) &&
    Math.hypot(x - hanne[0], z - hanne[1]) >= PERSON_CLEAR;
  // the camera's world exactly as the game wires it (src/boot.ts uses the same function)
  const world: CameraWorld = worldCamera(w as unknown as CameraSource);
  /** Into the hall along the entry door's normal (the door's normal points out of its room a). */
  const inward = entry.a === room.index ? -1 : 1;
  const into = { x: entry.nx * inward, z: entry.nz * inward };
  return { w, plan, room, doors, entry, spots, spot, hanne, standable, world, into };
}

describe('where the four things are', () => {
  // Build the shipped hall before checking all four placements.
  it('keeps the way out on the threshold of the stair door and every thing far from it and from each other', { timeout: 12_000 }, () => {
    const { spots, spot, entry, doors } = hall();
    expect(spots.map((s) => s.key).sort()).toEqual(['dukat', 'nichts', 'tuergriff', 'uhr']);
    const exit = spot('nichts');
    // the way out is the door the player came up by: within its opening, a step inside the face
    expect(Math.hypot(exit.x - entry.cx, exit.z - entry.cz)).toBeLessThan(0.3);
    expect(exit.out).toBeDefined();
    // Round 22: the clock stood 0.54 m from the way out, both in the stair door.
    for (const key of THINGS) {
      const s = spot(key);
      expect(Math.hypot(s.x - exit.x, s.z - exit.z), `${key} from the way out`).toBeGreaterThan(5);
      // more than two reaches apart: no place where two things could be offered
      for (const other of THINGS) if (other !== key) expect(Math.hypot(s.x - spot(other).x, s.z - spot(other).z), `${key}–${other}`).toBeGreaterThan(2 * ITEM_REACH);
      // no thing, and no console under it, stands in a door opening or on the way through one
      for (const d of doors) {
        const along = Math.abs((s.x - d.cx) * d.tx + (s.z - d.cz) * d.tz);
        const off = Math.abs((s.x - d.cx) * d.nx + (s.z - d.cz) * d.nz);
        expect(along > d.width / 2 + 0.6 || off > 1.5, `${key} at door ${d.index}`).toBe(true);
      }
    }
  });

  it('shows all three through the stair door: the camera on the landing sees each past the jambs', () => {
    const { spot, entry, into } = hall();
    // The lens 2.3 m behind a player on the door's axis, half a metre to the right (the shoulder),
    // from the first step into the hall (the beat starts there) to two metres in; after that the
    // lens is in the hall itself. 70° vertical field of view is ±51° across at 16:9 and ±43° at 4:3.
    const right = { x: -into.z, z: into.x };
    for (const stepIn of [0.4, 0.8, 1.2, 1.6, 2]) {
      const lens = { x: entry.cx + into.x * (stepIn - 2.3) + right.x * 0.5, z: entry.cz + into.z * (stepIn - 2.3) + right.z * 0.5 };
      for (const key of THINGS) {
        const s = spot(key);
        const dx = s.x - lens.x;
        const dz = s.z - lens.z;
        const forward = dx * into.x + dz * into.z;
        const angle = (Math.atan2(dx * right.x + dz * right.z, forward) * 180) / Math.PI;
        expect(Math.abs(angle), `${key} from ${stepIn} m in`).toBeLessThan(40);
        // where the sight line crosses the door's plane: inside the opening, clear of the jambs
        const toPlane = ((entry.cx - lens.x) * into.x + (entry.cz - lens.z) * into.z) / forward;
        const crossX = lens.x + dx * toPlane;
        const crossZ = lens.z + dz * toPlane;
        const lateral = Math.abs((crossX - entry.cx) * entry.tx + (crossZ - entry.cz) * entry.tz);
        expect(lateral, `${key} from ${stepIn} m in: through the opening`).toBeLessThan(entry.width / 2 - 0.05);
      }
    }
  });
});

describe('what the E prompt offers', () => {
  const HEADINGS = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4);

  it('offers each thing within 1.5 m from every side a player can stand on, whichever way they look', () => {
    const { spot, standable } = hall();
    const { spots } = hall();
    expect(ITEM_REACH).toBe(1.5);
    for (const key of THINGS) {
      const s = spot(key);
      let stood = 0;
      const sectors = new Set<number>();
      for (let a = 0; a < 32; a++) for (const r of [0.5, 0.8, 1.1, 1.45]) {
        const angle = (a / 32) * Math.PI * 2;
        const x = s.x + Math.cos(angle) * r;
        const z = s.z + Math.sin(angle) * r;
        if (!standable(x, z)) continue;
        stood++;
        sectors.add(Math.floor(a / 4));
        for (const yaw of HEADINGS) {
          expect(festsaalOffer(spots, x, z, -Math.sin(yaw), -Math.cos(yaw), true), `${key} from ${x.toFixed(2)}, ${z.toFixed(2)} heading ${yaw.toFixed(2)}`).toBe(key);
        }
      }
      // a thing at a wall can be reached from the room's half, the handle from all round Hanne
      expect(stood, `${key}: places to stand`).toBeGreaterThanOrEqual(40);
      expect(sectors.size, `${key}: sides`).toBeGreaterThanOrEqual(key === 'tuergriff' ? 8 : 4);
      // just outside the reach: not offered (no prompt from across the room)
      let outside = 0;
      for (let a = 0; a < 32; a++) {
        const angle = (a / 32) * Math.PI * 2;
        const x = s.x + Math.cos(angle) * (ITEM_REACH + 0.15);
        const z = s.z + Math.sin(angle) * (ITEM_REACH + 0.15);
        if (!standable(x, z)) continue;
        outside++;
        // (a neighbouring thing may be in reach there, never this one)
        expect(festsaalOffer(spots, x, z, 0, -1, true)).not.toBe(key);
      }
      expect(outside).toBeGreaterThan(4);
    }
  });

  it('answers the old failure: on the spots themselves nobody can stand, and the pushed-out player is offered the thing', () => {
    // Round 22: „standing on the Türgriff and Dukat spots, facing them, gave no prompt“. The
    // handle is inside Hanne's body and the ducat inside the ledge at the wall.
    const { spot, standable, hanne, w, room, spots } = hall();
    expect(standable(spot('tuergriff').x, spot('tuergriff').z)).toBe(false);
    expect(standable(spot('dukat').x, spot('dukat').z)).toBe(false);
    // Hanne pushes the player out along the line from her centre; the wall pushes them into the room.
    const g = spot('tuergriff');
    for (let a = 0; a < 16; a++) {
      const angle = (a / 16) * Math.PI * 2;
      const x = hanne[0] + Math.cos(angle) * (PERSON_CLEAR + 0.05);
      const z = hanne[1] + Math.sin(angle) * (PERSON_CLEAR + 0.05);
      if (!standable(x, z)) continue;
      // looking away from her and from the handle
      expect(festsaalOffer(spots, x, z, Math.cos(angle), Math.sin(angle), false), `beside Hanne at ${a}`).toBe('tuergriff');
      expect(Math.hypot(x - g.x, z - g.z)).toBeLessThan(ITEM_REACH);
    }
    const d = spot('dukat');
    const out = w.collider.resolve(d.x, d.z, PLAYER_RADIUS, room.floor);
    expect(Math.hypot(out.x - d.x, out.z - d.z)).toBeLessThan(1);
    for (const yaw of HEADINGS) expect(festsaalOffer(spots, out.x, out.z, -Math.sin(yaw), -Math.cos(yaw), false)).toBe('dukat');
  });

  it('never offers the way out on the way in, and offers it to a player who comes back to the door to leave', () => {
    const { spots, spot, entry, into, standable } = hall();
    const exit = spot('nichts');
    // walking in along the door's axis and half a metre either side of it, looking into the room
    // or up to 60° to either side: no prompt at all for the first metres
    for (const side of [-0.6, 0, 0.6]) for (let s = -0.5; s <= 4; s += 0.1) {
      const x = entry.cx + into.x * s + entry.tx * side;
      const z = entry.cz + into.z * s + entry.tz * side;
      const beenIn = Math.hypot(x - exit.x, z - exit.z) > EXIT_AFTER;
      for (const turn of [-60, -30, 0, 30, 60]) {
        const a = (turn * Math.PI) / 180;
        const fx = into.x * Math.cos(a) - into.z * Math.sin(a);
        const fz = into.x * Math.sin(a) + into.z * Math.cos(a);
        // `beenIn` true is the worst case: the rule must hold by the facing alone as well
        expect(festsaalOffer(spots, x, z, fx, fz, beenIn), `in at ${s.toFixed(1)}, ${side}, ${turn}°`).toBeNull();
        expect(festsaalOffer(spots, x, z, fx, fz, true), `in at ${s.toFixed(1)}, ${side}, ${turn}° (been in)`).toBeNull();
      }
    }
    // a player who never left the doorway and turns round is not offered it either
    const at = { x: entry.cx + into.x * 0.8, z: entry.cz + into.z * 0.8 };
    expect(standable(at.x, at.z)).toBe(true);
    expect(festsaalOffer(spots, at.x, at.z, -into.x, -into.z, false)).toBeNull();
    // back at the door after a look round the room, turned to leave: the way out, from the whole
    // width of the door; turned back to the room: nothing
    for (const side of [-0.7, 0, 0.7]) for (const s of [0.3, 0.8, 1.3]) {
      const x = entry.cx + into.x * s + entry.tx * side;
      const z = entry.cz + into.z * s + entry.tz * side;
      expect(festsaalOffer(spots, x, z, -into.x, -into.z, true), `out at ${s}, ${side}`).toBe('nichts');
      expect(festsaalOffer(spots, x, z, into.x, into.z, true)).toBeNull();
    }
    // and never beside a thing: at each thing the thing wins, whatever the facing
    for (const key of THINGS) {
      const s = spot(key);
      expect(festsaalOffer(spots, s.x, s.z, -into.x, -into.z, true)).toBe(key);
    }
  });
});

describe('what the camera sees', () => {
  function rig(h: ReturnType<typeof hall>, reducedMotion: boolean) {
    const camera = new PerspectiveCamera(70, 16 / 9, 0.2, 1000);
    const r = new CameraRig();
    return {
      camera, debug: r.debug,
      at(x: number, z: number, yaw: number, frames = 1) {
        const y = h.w.heightAt(x, z, h.room.floor);
        h.w.interiorContext.player.position.set(x, y, z);
        for (let i = 0; i < frames; i++) r.update(camera, { x, y, z, eye: 1.65, yaw, pitch: -0.15, dt: 1 / 60, reducedMotion, flying: false }, h.world);
        return y;
      },
    };
  }

  it('fills the centre of the first frame with the hall, clear of the stair jambs', () => {
    const h = hall();
    const { entry, into, w, room } = h;
    const cam = rig(h, false);
    const yaw = Math.atan2(-into.x, -into.z);
    const x = entry.cx + into.x * 0.5;
    const z = entry.cz + into.z * 0.5;
    cam.at(x, z, yaw);
    cam.camera.updateMatrixWorld(true);
    const at = cam.camera.position;
    const depths = [-0.82, 0, 0.82].map((screenX) => {
      const point = new Vector3(screenX, 0, 0.2).unproject(cam.camera);
      const dx = point.x - at.x;
      const dz = point.z - at.z;
      const dy = point.y - at.y;
      // Inspect the door width and the rendered wall at camera height, including the passage depth.
      const hx = entry.cx + into.x * entry.depth;
      const hz = entry.cz + into.z * entry.depth;
      const end = ((hx - at.x) * into.x + (hz - at.z) * into.z) / (dx * into.x + dz * into.z);
      for (let t = 0; t < end; t += 0.06 / Math.hypot(dx, dz)) {
        if (w.collider.cameraHits(at.x + dx * t, at.z + dz * t, 0.02, at.y + dy * t - 0.06)) return false;
      }
      return true;
    });
    for (const height of [0, 1.65]) {
      const avatar = new Vector3(x, room.floor + height, z).project(cam.camera);
      expect(Math.abs(avatar.y), `avatar at ${height} m`).toBeLessThan(0.99);
    }
    for (const key of THINGS) {
      const s = h.spot(key);
      const screen = new Vector3(s.x, s.y, s.z).project(cam.camera);
      expect(Math.abs(screen.x), key).toBeLessThan(0.97);
      expect(Math.abs(screen.y), key).toBeLessThan(0.97);
    }
    expect(depths).toEqual([true, true, true]);
  });

  it.each([[true], [false]])('follows the player through the stair door without pressing into it (reduced motion %s)', (reduced) => {
    const h = hall();
    const { entry, into } = h;
    const yaw = Math.atan2(-into.x, -into.z);
    // walking in at 3.2 m/s on the door's axis and up to half a metre either side of it
    for (const side of [-0.5, -0.25, 0, 0.25, 0.5]) {
      const cam = rig(h, reduced);
      let shortest = Infinity;
      let nearest = Infinity;
      let previous: Vector3 | undefined;
      for (let s = -2; s <= 5; s += 3.2 / 60) {
        cam.at(entry.cx + into.x * s + entry.tx * side, entry.cz + into.z * s + entry.tz * side, yaw);
        if (previous) expect(cam.camera.position.distanceTo(previous), `camera travel at ${s.toFixed(2)} m, side ${side}`).toBeLessThan(reduced ? 0.36 : 0.22);
        previous = cam.camera.position.clone();
        if (s < 0.2) continue;
        shortest = Math.min(shortest, cam.debug.distance);
        nearest = Math.min(nearest, cam.debug.head);
      }
      // Keep space around the body even when the boom stays close to the opening.
      expect(shortest, `boom at ${side}`).toBeGreaterThan(0.75);
      // The lens stays outside the character’s head. Inside the doorway the short boom brings it
      // to 1.07–1.21 m (the character thins to 78–90 % from FADE_NEAR); a longer boom puts the
      // jambs back into the first frame. Hold that line: no closer than 0.25 m inside FADE_NEAR.
      expect(nearest, `lens to head at ${side}`).toBeGreaterThan(FADE_NEAR - 0.25);
    }
  });

  it('does so through the game\'s own Player and wiring, walking in and after a teleport or a load inside the door', () => {
    // Round 22, first hosted run: the rig got the door view in the unit tests, which built their
    // own camera world, and never in the game: the Player copied the world's camera hooks field by
    // field and dropped the new one. The boom at the entry was 0.55 m. This runs the real Player.
    const h = hall();
    const { entry, into, w, room } = h;
    const idle = { isDown: () => false, wasPressed: () => false, consumePress: () => false } as unknown as Input;
    const player = new Player({
      heightAt: (x, z) => w.heightAt(x, z), bounds: () => w.heightfield.bounds,
      collide: (x, z, r) => w.collider.resolve(x, z, r), canFly: () => false,
      surfaceAt: () => 'wood', coverAt: () => 0,
      camera: worldCamera(w as unknown as CameraSource),
    }, idle, new EventBus());
    const camera = new PerspectiveCamera(70, 16 / 9, 0.2, 1000);
    const yaw = Math.atan2(-into.x, -into.z);
    const put = (s: number, side: number) => {
      const x = entry.cx + into.x * s + entry.tx * side;
      const z = entry.cz + into.z * s + entry.tz * side;
      player.position.set(x, w.heightAt(x, z, room.floor), z);
      w.interiorContext.player.position.copy(player.position);
      player.yaw = yaw;
      player.pitch = -0.15;
    };
    for (const reduced of [false, true]) {
      player.reducedMotion = reduced;
      // a teleport, a wake or a Continue a step inside the door, looking into the hall (what the
      // hosted spec does): the first frame already has room around the avatar
      for (const [s, side] of [[0.34, 0], [0.8, 0.3], [1.5, -0.4], [2.2, 0]] as const) {
        put(s, side);
        player.rig.reset();
        player.applyCamera(camera, 1, 1 / 60);
        expect(player.rig.debug.distance, `first frame ${s} m in (reduced motion ${reduced})`).toBeGreaterThan(0.9);
        for (let i = 0; i < 90; i++) player.applyCamera(camera, 1, 1 / 60);
        expect(player.rig.debug.distance, `settled ${s} m in`).toBeGreaterThan(0.9);
        expect(player.rig.debug.head, `settled ${s} m in`).toBeGreaterThan(FADE_NEAR - 0.25);
      }
      // walking in from the landing
      put(-2, 0);
      player.rig.reset();
      let shortest = Infinity;
      for (let s = -2; s <= 5; s += 3.2 / 60) {
        put(s, 0);
        player.applyCamera(camera, 1, 1 / 60);
        if (s > 0.2) shortest = Math.min(shortest, player.rig.debug.distance);
      }
      expect(shortest, `walking in (reduced motion ${reduced})`).toBeGreaterThan(0.9);
    }
    // and without the door view the same Player is pressed into the door, as before
    const { doorViewAt } = w;
    w.doorViewAt = null;
    try {
      put(0.34, 0);
      player.rig.reset();
      player.applyCamera(camera, 1, 1 / 60);
      expect(player.rig.debug.distance).toBeLessThan(0.8);
    } finally {
      w.doorViewAt = doorViewAt;
    }
  });

  it('keeps the old rule at every other door: the lens stays in the room', () => {
    const h = hall();
    const { plan, room, w } = h;
    // the single doors of the hall (Audienzzimmer, Gardesaal) are no view doors
    for (const d of h.doors.filter((door) => door !== h.entry)) {
      const inward = d.a === room.index ? -1 : 1;
      expect(w.doorViewAt!(d.cx - d.nx * inward * 1.2, d.cz - d.nz * inward * 1.2, room.floor, room.index), `door ${d.index}`).toBe(false);
    }
    // nor are the Prunktreppe's other double doors (vestibule, Gardesaal): only a state room's
    const stair = plan.rooms.find((r) => r.roomId === 'B01.1.eg-prunktreppe')!;
    const wide = plan.doors.filter((d) => d.kind === 'inner' && d.width >= 1.8);
    expect(wide.map((d) => [plan.rooms[d.a]!.roomId, plan.rooms[d.b]!.roomId].sort().join(' | ')).sort()).toEqual([
      'B01.1.eg-prunktreppe | B01.1.eg-vestibuel',
      'B01.1.eg-prunktreppe | B01.2.og-festsaal',
      'B01.1.eg-prunktreppe | B01.2.og-gardesaal',
    ]);
    for (const d of wide.filter((door) => door !== h.entry)) {
      const other = d.a === stair.index ? d.b : d.a;
      for (const depth of [-1.2, 1.2]) expect(w.doorViewAt!(d.cx + d.nx * depth, d.cz + d.nz * depth, d.floor, other), `door ${d.index}`).toBe(false);
    }
    // the view ends beside the opening and a few metres behind it
    const e = h.entry;
    expect(w.doorViewAt!(e.cx - h.into.x * 1.5, e.cz - h.into.z * 1.5, room.floor, room.index)).toBe(true);
    expect(w.doorViewAt!(e.cx - h.into.x * 1.5 + e.tx * 1.05, e.cz - h.into.z * 1.5 + e.tz * 1.05, room.floor, room.index)).toBe(false);
    expect(w.doorViewAt!(e.cx - h.into.x * 3.4, e.cz - h.into.z * 3.4, room.floor, room.index)).toBe(false);
  });

  // Settle the camera at every approach and facing for each choice.
  it('shows the player and each thing with nobody and nothing in between', { timeout: 12_000 }, () => {
    const h = hall();
    const { spot, hanne, room, standable } = h;
    const hanneFeet = { x: hanne[0], y: room.floor, z: hanne[1] };
    const views: { name: string; x: number; z: number; yaw: number; target: FestsaalSpot | null }[] = [];
    // on entry: two steps into the room, looking along the door's axis
    views.push({ name: 'entry', x: h.entry.cx + h.into.x * 1.2, z: h.entry.cz + h.into.z * 1.2, yaw: Math.atan2(-h.into.x, -h.into.z), target: null });
    // at each thing, 1.2 m from it: coming from the middle of the room and coming straight from
    // the stair door, looking at it and 25° to either side of it (the lens swings the other way).
    // First hosted run: Hanne stood east of her door, 1.1 m from the lens of a player in front of
    // the ducat, and was dithered away there.
    for (const key of THINGS) {
      const s = spot(key);
      const froms: [string, number, number][] = [['room', room.cx, room.cz], ['door', h.entry.cx + h.into.x, h.entry.cz + h.into.z]];
      for (const [from, fx, fz] of froms) {
        const dx = fx - s.x;
        const dz = fz - s.z;
        const l = Math.hypot(dx, dz);
        const x = s.x + (dx / l) * 1.2;
        const z = s.z + (dz / l) * 1.2;
        expect(standable(x, z), `${key} from the ${from}: a place to stand in front of it`).toBe(true);
        for (const turn of [-25, 0, 25]) {
          views.push({ name: `${key} from the ${from}, ${turn}°`, x, z, yaw: Math.atan2(dx, dz) + (turn * Math.PI) / 180, target: turn === 0 ? s : null });
        }
      }
    }
    // at the door, turned to leave
    views.push({ name: 'nichts', x: h.entry.cx + h.into.x * 1.0, z: h.entry.cz + h.into.z * 1.0, yaw: Math.atan2(h.into.x, h.into.z), target: spot('nichts') });
    for (const reduced of [true, false]) for (const v of views) {
      const cam = rig(h, reduced);
      const y = cam.at(v.x, v.z, v.yaw, 150);
      const lens = cam.camera.position;
      const label = `${v.name} (reduced motion ${reduced})`;
      // the lens stands back from the head: the character is whole, not a dithered shape at the lens
      expect(cam.debug.head, label).toBeGreaterThan(FADE_NEAR);
      // Hanne is not at the lens and not on the line from the lens to the player
      const chest = { x: v.x, y: y + 1.1, z: v.z };
      expect(lensDistance(lens, chest, hanneFeet, 1.7), `${label}: Hanne`).toBeGreaterThan(LENS_FADE.far);
      // the thing is in front of the lens, inside the frame
      if (v.target) {
        camera: {
          const p = cam.camera;
          p.updateMatrixWorld(true);
          p.updateProjectionMatrix();
          const ndc = { x: v.target.x, y: v.target.y, z: v.target.z };
          const projected = new (lens.constructor as typeof import('three').Vector3)(ndc.x, ndc.y, ndc.z).project(p);
          expect(projected.z, `${label}: in front`).toBeLessThan(1);
          expect(Math.abs(projected.x), `${label}: in frame across`).toBeLessThan(0.9);
          expect(Math.abs(projected.y), `${label}: in frame up`).toBeLessThan(0.9);
          break camera;
        }
      }
    }
  });

  it('keeps the set\'s seats out of the foreground of each thing\'s picture', () => {
    // First hosted run: the canapé stood by the south wall beside the ducat's ledge, and in the
    // picture of a player in front of the ducat it was a black block over the bottom right quarter.
    const h = hall();
    const { w, room, spot } = h;
    const set = WORLD_SETS.find((s) => s.id === 'k3-festsaal')!;
    const builder = new SetBuilder((x, z) => w.heightfield.heightAt(x, z));
    set.build(builder, { era: '1793-07', gateOpen: 0 });
    const props = builder.kit.build().getAttribute('position').array;
    const point = new Vector3();
    /** Distance to the nearest wall of the hall (a frame flat on a wall is no seat). */
    const fromWall = (x: number, z: number) => Math.min(...room.poly.map(([ax, az], i) => {
      const [bx, bz] = room.poly[(i + 1) % room.poly.length]!;
      return Math.abs((x - ax) * (bz - az) - (z - az) * (bx - ax)) / Math.hypot(bx - ax, bz - az);
    }));
    for (const key of THINGS) {
      const s = spot(key);
      for (const [from, fx, fz] of [['room', room.cx, room.cz], ['door', h.entry.cx + h.into.x, h.entry.cz + h.into.z]] as const) {
        const dx = fx - s.x;
        const dz = fz - s.z;
        const l = Math.hypot(dx, dz);
        // looking at the thing, and 25° to either side of it (the hosted picture looked to its left)
        for (const turn of [-25, 0, 25]) {
          const cam = rig(h, true);
          cam.at(s.x + (dx / l) * 1.2, s.z + (dz / l) * 1.2, Math.atan2(dx, dz) + (turn * Math.PI) / 180, 150);
          cam.camera.updateMatrixWorld(true);
          cam.camera.updateProjectionMatrix();
          const lens = cam.camera.position;
          let near = 0;
          for (let i = 0; i < props.length; i += 3) {
            const [x, y, z] = [props[i]!, props[i + 1]!, props[i + 2]!];
            // seat height: floor clutter is lower, what hangs on the walls higher; not the thing's own ledge
            if (y < room.floor + 0.45 || y > room.floor + 1.0 || Math.hypot(x - s.x, z - s.z) < 0.9 || fromWall(x, z) < 0.1) continue;
            if (Math.hypot(x - lens.x, y - lens.y, z - lens.z) > 3.4) continue;
            point.set(x, y, z).project(cam.camera);
            if (point.z < 1 && Math.abs(point.x) < 1 && Math.abs(point.y) < 1) near++;
          }
          expect(near, `${key} from the ${from}, ${turn}°: seat vertices within 3.4 m of the lens, in the frame`).toBe(0);
        }
      }
    }
  });

  it('hangs nothing in the lens: no prop of the room or its set between head height and 2.85 m away from the walls', () => {
    const { w, plan, room } = hall();
    const [lo, hi] = [room.floor + 1.3, room.floor + 2.85];
    expect(room.floor + LENS_UP).toBeLessThan(hi);
    /** Inside the hall and more than 0.9 m from every wall (frames, mirrors and curtains are at the walls). */
    const open = (x: number, z: number) => {
      if (!pointInPoly(x, z, room.poly)) return false;
      for (let i = 0; i < room.poly.length; i++) {
        const [ax, az] = room.poly[i]!;
        const [bx, bz] = room.poly[(i + 1) % room.poly.length]!;
        const l = Math.hypot(bx - ax, bz - az);
        if (Math.abs((x - ax) * (bz - az) - (z - az) * (bx - ax)) / l < 0.9) return false;
      }
      return true;
    };
    const inBand = (pos: ArrayLike<number>) => {
      let n = 0;
      for (let i = 0; i < pos.length; i += 3) if (pos[i + 1]! > lo && pos[i + 1]! < hi && open(pos[i]!, pos[i + 2]!)) n++;
      return n;
    };
    // the room's own furniture at the tier the playtest ran (procedural chandelier) …
    const built = buildInterior(plan, 'KB-B01', lookOf('1793-07', 'intact'), (x, z) => w.heightfield.heightAt(x, z));
    expect(built.geo.pos.length).toBeGreaterThan(1000);
    expect(inBand(built.geo.pos)).toBe(0);
    // … and the dressed set (its second chandelier hung with its tip 1.5 m above the floor)
    const set = WORLD_SETS.find((s) => s.id === 'k3-festsaal')!;
    const builder = new SetBuilder((x, z) => w.heightfield.heightAt(x, z));
    set.build(builder, { era: '1793-07', gateOpen: 0 });
    const props = builder.kit.build().getAttribute('position').array;
    expect(props.length).toBeGreaterThan(1000);
    expect(inBand(props)).toBe(0);
    // the chandeliers are still there, above the band
    let above = 0;
    for (let i = 0; i < props.length; i += 3) if (props[i + 1]! >= hi && open(props[i]!, props[i + 2]!)) above++;
    expect(above).toBeGreaterThan(50);
  });
});
