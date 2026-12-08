/**
 * Runtime queries on a Plan (pure): height-aware 2D wall collision, floor height (rooms, stair
 * ramps, door passages, outdoor steps), which room the player stands in. A spatial hash keeps
 * every query to the walls of a few 4 m cells. Collapsed rooms (fire) block their doors.
 */
import type { DoorView } from '../../player/camera';
import { PLAYER_RADIUS } from '../../world/crowd';
import { closestOnSeg, pointInPoly } from './geom';
import { roomFloorAt } from './layout';
import { stairHeightAt } from './stairs';
import type { Door, Plan, Wall } from './types';

/** Body above the feet that walls block: knee to head (low rubble and sills under 0.45 m are stepped over). */
const BODY_LOW = 0.45;
const BODY_HIGH = 1.7;
/** Highest step up the floor choice accepts. */
const STEP_UP = 0.75;

/** A wall spanning some height in [lo, hi] within `radius` of (x, z) (no allocation). */
function wallTouches(w: Wall, x: number, z: number, radius: number, lo: number, hi: number, camera = false): boolean {
  if (w.y1 <= lo || w.y0 >= hi) return false;
  const dx = w.bx - w.ax;
  const dz = w.bz - w.az;
  const L2 = dx * dx + dz * dz;
  const t = L2 > 0 ? Math.max(0, Math.min(1, ((x - w.ax) * dx + (z - w.az) * dz) / L2)) : 0;
  const ex = w.ax + t * dx - x;
  const ez = w.az + t * dz - z;
  if (ex * ex + ez * ez >= radius * radius) return false;
  if (!camera || !w.rail) return true;
  const { stair, frame } = w.rail;
  const d = 0.1 / (Math.sqrt(L2) || 1);
  const a = stairHeightAt(stair, frame, x + ex + dz * d, z + ez - dx * d) ?? -Infinity;
  const b = stairHeightAt(stair, frame, x + ex - dz * d, z + ez + dx * d) ?? -Infinity;
  return lo < Math.max(a, b) + 1;
}

/** How far (m) beyond an open double door of a state room the third-person lens may stay (`doorViewAt`). */
export const DOOR_VIEW = 2.8;
const DOOR_VIEW_MIN_WIDTH = 1.8;

export class PlanQuery {
  routeRevision = 0;
  private readonly cells = new Map<number, Wall[]>();
  private readonly cell = 4;
  private dynamic: Wall[] = [];
  private readonly blockedRooms = new Set<number>();
  private readonly blockedDoors = new Set<number>();
  /** Prop outlines of the built buildings (tables, crates, tubs …), by building. */
  private readonly solids = new Map<string, Wall[]>();
  private solidList: Wall[] = [];
  private readonly doorLanes = new Map<number, number | null>();

  /** Bounds of the ground rects (door passages, steps) for a cheap rejection. */
  private readonly groundBox: Float64Array;

  constructor(readonly plan: Plan) {
    for (const w of plan.walls) this.insert(w);
    this.groundBox = new Float64Array(plan.ground.length * 4);
    plan.ground.forEach((g, i) => {
      const xs = g.poly.map((p) => p[0]);
      const zs = g.poly.map((p) => p[1]);
      this.groundBox.set([Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], i * 4);
    });
  }

  private key(cx: number, cz: number): number {
    return (cx + 4096) * 8192 + (cz + 4096);
  }

  private insert(w: Wall): void {
    const s = this.cell;
    const x0 = Math.floor(Math.min(w.ax, w.bx) / s);
    const x1 = Math.floor(Math.max(w.ax, w.bx) / s);
    const z0 = Math.floor(Math.min(w.az, w.bz) / s);
    const z1 = Math.floor(Math.max(w.az, w.bz) / s);
    for (let cz = z0; cz <= z1; cz++)
      for (let cx = x0; cx <= x1; cx++) {
        const k = this.key(cx, cz);
        let l = this.cells.get(k);
        if (!l) this.cells.set(k, (l = []));
        l.push(w);
      }
  }

  /** True if x/z lies within any building's bounds (cheap pre-check). */
  inBounds(x: number, z: number): boolean {
    for (const b of this.plan.buildings) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return true;
    return false;
  }

  private nearby(x: number, z: number, r: number): Wall[] {
    const out: Wall[] = [];
    const seen = new Set<Wall>();
    const s = this.cell;
    for (let cz = Math.floor((z - r) / s); cz <= Math.floor((z + r) / s); cz++)
      for (let cx = Math.floor((x - r) / s); cx <= Math.floor((x + r) / s); cx++) {
        const l = this.cells.get(this.key(cx, cz));
        if (l)
          for (const w of l)
            if (!seen.has(w)) {
              seen.add(w);
              out.push(w);
            }
      }
    for (const w of this.dynamic) if (!seen.has(w)) out.push(w);
    for (const w of this.solidList) {
      if (Math.max(w.ax, w.bx) < x - r || Math.min(w.ax, w.bx) > x + r || Math.max(w.az, w.bz) < z - r || Math.min(w.az, w.bz) > z + r) continue;
      out.push(w);
    }
    return out;
  }

  /** Push a circle at feet height `y` out of every wall its body overlaps. */
  resolve(x: number, z: number, radius: number, y: number): { x: number; z: number; hit: boolean } {
    let hit = false;
    const lo = y + BODY_LOW;
    const hi = y + BODY_HIGH;
    for (let iter = 0; iter < 4; iter++) {
      let moved = false;
      for (const w of this.nearby(x, z, radius + 0.5)) {
        if (w.y1 <= lo || w.y0 >= hi) continue;
        const [qx, qz] = closestOnSeg(x, z, w.ax, w.az, w.bx, w.bz);
        const dx = x - qx;
        const dz = z - qz;
        const d = Math.hypot(dx, dz);
        if (d < radius) {
          if (d > 1e-6) {
            x = qx + (dx / d) * radius;
            z = qz + (dz / d) * radius;
          } else {
            // exactly on the wall: push along its normal
            const L = Math.hypot(w.bx - w.ax, w.bz - w.az) || 1;
            x = qx + ((w.az - w.bz) / L) * radius;
            z = qz + ((w.bx - w.ax) / L) * radius;
          }
          hit = moved = true;
        }
      }
      if (!moved) break;
    }
    return { x, z, hit };
  }

  /**
   * Does a circle touch a wall that spans any height in [lo, hi]? Allocation-free (the
   * third-person camera probes this a few dozen times per frame).
   */
  hits(x: number, z: number, radius: number, lo: number, hi: number, camera = false): boolean {
    const s = this.cell;
    const r = radius + 0.01;
    for (let cz = Math.floor((z - r) / s); cz <= Math.floor((z + r) / s); cz++)
      for (let cx = Math.floor((x - r) / s); cx <= Math.floor((x + r) / s); cx++) {
        const l = this.cells.get(this.key(cx, cz));
        if (l) for (const w of l) if (wallTouches(w, x, z, radius, lo, hi, camera)) return true;
      }
    for (const w of this.dynamic) if (wallTouches(w, x, z, radius, lo, hi, camera)) return true;
    for (const w of this.solidList) if (wallTouches(w, x, z, radius, lo, hi, camera)) return true;
    return false;
  }

  /** Check the same body cylinder as resolve without computing a push-out. */
  walkHits(x: number, z: number, radius: number, feetY: number): boolean {
    return this.hits(x, z, radius, feetY + BODY_LOW, feetY + BODY_HIGH);
  }

  /**
   * The walkable space at x/z for someone at about height y (third-person camera, round 10): the
   * room (index) whose floor there is nearest y (within 2 m), −2 inside a building's ring but in no
   * room (wall mass, a door's reveal), −1 outside every building.
   */
  spaceAt(x: number, z: number, y: number): number {
    if (!this.inBounds(x, z)) return -1;
    let found = -1;
    let bestDy = 2;
    let inside = false;
    for (const b of this.plan.buildings) {
      if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
      if (!inside && pointInPoly(x, z, b.ring)) inside = true;
      for (const ri of b.rooms) {
        const r = this.plan.rooms[ri]!;
        if (!pointInPoly(x, z, r.poly)) continue;
        const h = roomFloorAt(r, x, z);
        if (h === null) continue;
        const dy = Math.abs(y - h);
        if (dy < bestDy) {
          bestDy = dy;
          found = ri;
        }
      }
    }
    return found >= 0 ? found : inside ? -2 : -1;
  }

  /** The carriage passage shares the courtyard's camera space at its open archways. */
  cameraSpaceAt(x: number, z: number, y: number): number {
    const space = this.spaceAt(x, z, y);
    if (this.plan.rooms[space]?.kind === 'passage') return -1;
    if (space !== -2) return space;
    // The upper return flight looks into the same open stair hall over the lower flight.
    // Keep this a camera space only so location triggers still use the real walking storey.
    for (const room of this.plan.rooms) {
      if (!room.stair || y > room.ceiling || !pointInPoly(x, z, room.poly)) continue;
      const floor = roomFloorAt(room, x, z);
      if (floor !== null && floor <= y) return room.index;
    }
    if (this.plan.doors.some((d) => {
      if (d.b !== -1 || this.plan.rooms[d.a]?.kind !== 'passage' ||
        this.blockedDoors.has(d.index) || Math.abs(y - d.floor) > 1.2) return false;
      const dx = x - d.cx, dz = z - d.cz;
      const depth = dx * d.nx + dz * d.nz;
      return depth >= -0.15 && depth <= d.depth + 0.15 && Math.abs(dx * d.tx + dz * d.tz) < d.width / 2;
    })) return -1;
    return space;
  }

  /**
   * Is (x, z) in the view through an open double door of the state room `space`: inside the
   * opening's width, from the passage to `DOOR_VIEW` m beyond it? The third-person lens may stay
   * there while the character walks in or out (round 22: three steps into the Festsaal the boom
   * was still pressed into the door behind, 0.55 m long, and the character dithered over the
   * middle of the frame). Only the double doors of a `festsaal` room (the Prunktreppe's door into
   * the hall): every other door keeps the lens in the character's own room.
   */
  doorViewAt(x: number, z: number, y: number, space: number, view?: DoorView): boolean {
    if (space < 0) return false;
    for (const d of this.plan.doors) {
      if (d.kind !== 'inner' || d.width < DOOR_VIEW_MIN_WIDTH || (d.a !== space && d.b !== space) || d.b < 0) continue;
      if (this.plan.rooms[d.a]!.kind !== 'festsaal' && this.plan.rooms[d.b]!.kind !== 'festsaal') continue;
      if (this.blockedDoors.has(d.index) || Math.abs(y - d.floor) > 1.2) continue;
      const dx = x - d.cx;
      const dz = z - d.cz;
      // depth out of `space`: the door's normal points out of room a, and its passage runs 0 … depth
      const along = dx * d.nx + dz * d.nz;
      const out = d.a === space ? along : d.depth - along;
      const lateral = Math.abs(dx * d.tx + dz * d.tz);
      if (view) {
        const hallOnB = this.plan.rooms[d.b]!.kind === 'festsaal';
        const into = hallOnB ? 1 : -1;
        if (lateral >= d.width / 2 - 0.1 || Math.abs(along) > DOOR_VIEW + d.depth) continue;
        view.x = d.cx + (hallOnB ? d.nx * d.depth : 0);
        view.z = d.cz + (hallOnB ? d.nz * d.depth : 0);
        view.nx = d.nx * into;
        view.nz = d.nz * into;
        view.width = d.width;
      } else if (out < -0.2 || out > d.depth + DOOR_VIEW || lateral >= d.width / 2 - 0.1) continue;
      return true;
    }
    return false;
  }

  /** Lintel height inside an open door passage on the current storey. */
  doorCeilingAt(x: number, z: number, feetY: number): number | null {
    let top: number | null = null;
    let nearest = STEP_UP;
    for (const door of this.plan.doors) {
      const dy = Math.abs(feetY - door.floor);
      if (dy >= nearest || this.blockedDoors.has(door.index)) continue;
      const dx = x - door.cx;
      const dz = z - door.cz;
      const depth = dx * door.nx + dz * door.nz;
      if (depth < 0 || depth > door.depth || Math.abs(dx * door.tx + dz * door.tz) >= door.width / 2) continue;
      top = door.top;
      nearest = dy;
    }
    return top;
  }

  /**
   * Floor height at x/z for someone at height `yHint`: the highest floor reachable from there
   * (stacked storeys), or null outside every room / passage / step. `prefer` (room indices)
   * wins when the hint is outside the building (clue markers on an upper floor).
   */
  floorAt(x: number, z: number, yHint: number, terrain: number, prefer?: ReadonlySet<number>): number | null {
    if (!this.inBounds(x, z)) return null;
    let best: number | null = null;
    let lowest: number | null = null;
    let preferred: number | null = null;
    const reachable = yHint + STEP_UP;
    for (const b of this.plan.buildings) {
      if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
      for (const ri of b.rooms) {
        const r = this.plan.rooms[ri]!;
        if (!pointInPoly(x, z, r.poly)) continue;
        const h = roomFloorAt(r, x, z);
        if (h === null) continue;
        if (lowest === null || h < lowest) lowest = h;
        if (h <= reachable && (best === null || h > best)) best = h;
        if (prefer?.has(ri)) preferred = h;
      }
    }
    const gb = this.groundBox;
    for (let i = 0; i < this.plan.ground.length; i++) {
      if (x < gb[i * 4]! || z < gb[i * 4 + 1]! || x > gb[i * 4 + 2]! || z > gb[i * 4 + 3]!) continue;
      const g = this.plan.ground[i]!;
      if (!pointInPoly(x, z, g.poly)) continue;
      let h = g.h0;
      if (g.stoop) {
        const t = Math.min(1, Math.max(0, ((x - g.ox) * g.dx + (z - g.oz) * g.dz) / g.k));
        // Use the same fixed toe height as the drawn steps. Sampling the ground under every
        // tread lets a dip in the terrain beneath the stairs turn into an invisible steep lip.
        const toe = this.plan.doors[g.door]?.stoop?.ground ?? terrain;
        h += (toe - g.h0) * t;
      }
      if (lowest === null || h < lowest) lowest = h;
      if (h <= reachable && (best === null || h > best)) best = h;
    }
    if (preferred !== null && yHint < (lowest ?? Infinity) - 0.6) return preferred;
    if (best === null && lowest === null) {
      // in the wall mass (a breach in the ruin, the reveal of a door): the building's ground floor
      for (const b of this.plan.buildings) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && pointInPoly(x, z, b.ring)) return b.floor;
    }
    return best ?? lowest;
  }

  /** Room (index) whose floor zone holds the point at about height y, or −1. */
  roomAt(x: number, z: number, y: number): number {
    if (!this.inBounds(x, z)) return -1;
    let found = -1;
    let bestDy = Infinity;
    for (const b of this.plan.buildings) {
      if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
      for (const ri of b.rooms) {
        const r = this.plan.rooms[ri]!;
        if (!pointInPoly(x, z, r.poly)) continue;
        const h = roomFloorAt(r, x, z);
        if (h === null) continue;
        const dy = Math.abs(y - h);
        if (dy < 1.2 && dy < bestDy) {
          bestDy = dy;
          found = ri;
        }
      }
    }
    return found;
  }

  /**
   * A graph edge needs room for the walking body all the way through its reveal. A stair
   * landing, furniture or a wall from an adjacent shell can cover a nominal opening.
   */
  walkingLane(door: Door): number | null {
    const known = this.doorLanes.get(door.index);
    if (known !== undefined) return known;
    const radius = PLAYER_RADIUS + 0.06;
    const width = Math.max(0, door.width / 2 - radius);
    const steps = Math.ceil((door.depth + 0.3) / 0.12);
    for (const offset of [0, -width * 0.5, width * 0.5, -width, width]) {
      let clear = true;
      for (let step = 0; step <= steps; step++) {
        const n = -0.15 + step * (door.depth + 0.3) / steps;
        const x = door.cx + n * door.nx + offset * door.tx;
        const z = door.cz + n * door.nz + offset * door.tz;
        if (!this.walkHits(x, z, radius, door.floor)) continue;
        clear = false;
        break;
      }
      if (clear) {
        this.doorLanes.set(door.index, offset);
        return offset;
      }
    }
    this.doorLanes.set(door.index, null);
    return null;
  }

  /** Block (or reopen) every door of a room, e.g. when it collapses in the fire. */
  setRoomBlocked(room: number, blocked: boolean): void {
    if (blocked) this.blockedRooms.add(room);
    else this.blockedRooms.delete(room);
    this.rebuildDynamic();
  }

  setSolids(building: string, walls: Wall[]): void {
    if (walls.length) this.solids.set(building, walls);
    else this.solids.delete(building);
    this.solidList = [...this.solids.values()].flat();
    this.doorLanes.clear();
    this.routeRevision++;
  }

  clearSolids(): void {
    this.solids.clear();
    this.solidList = [];
    this.doorLanes.clear();
    this.routeRevision++;
  }

  clearBlocks(): void {
    this.blockedRooms.clear();
    this.rebuildDynamic();
  }

  get blocked(): ReadonlySet<number> {
    return this.blockedDoors;
  }

  private rebuildDynamic(): void {
    this.dynamic = [];
    this.blockedDoors.clear();
    this.doorLanes.clear();
    this.routeRevision++;
    for (const d of this.plan.doors) {
      if (!this.blockedRooms.has(d.a) && !this.blockedRooms.has(d.b)) continue;
      this.blockedDoors.add(d.index);
      for (const off of [0.05, d.depth - 0.05]) {
        const mx = d.cx + d.nx * off;
        const mz = d.cz + d.nz * off;
        this.dynamic.push({
          ax: mx - d.tx * (d.width / 2 + 0.05),
          az: mz - d.tz * (d.width / 2 + 0.05),
          bx: mx + d.tx * (d.width / 2 + 0.05),
          bz: mz + d.tz * (d.width / 2 + 0.05),
          y0: d.floor - 1,
          y1: d.top + 5,
          kind: 'block',
          building: d.building,
        });
      }
    }
  }
}
