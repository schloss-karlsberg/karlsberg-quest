import { PLAYER_RADIUS, SLOPE_LIMIT_DEG, WADE_LIMIT_M } from '../../player/player';
import { findRoute, lineFree } from '../../world/route';
import type { World } from '../../world/world';

interface Point { x: number; z: number }
type Leg = [number, number];
type Blocked = (x: number, z: number) => boolean;

const CLEARANCE = PLAYER_RADIUS + 0.06;

/** Use the walking collider, including its height-aware interior overlay and scenery solids. */
export function questGroundBlocked(world: World, feet?: number, stairFloor?: (x: number, z: number) => number | null): Blocked {
  const heightAt = questRouteHeight(world, feet);
  return (x, z) => {
    const routedY = stairFloor?.(x, z);
    if (routedY === null) return true;
    const y = routedY ?? heightAt(x, z);
    return world.collider.hits(x, z, CLEARANCE, y) ||
      (world.water.depthInside(x, z) > WADE_LIMIT_M && !world.surfaceOverride?.(x, z));
  };
}

export function questRouteHeight(world: World, feet?: number, stairFloor?: (x: number, z: number) => number | null) {
  return (x: number, z: number) => stairFloor?.(x, z) ?? world.heightAt(x, z, feet ?? world.heightfield.heightAt(x, z) + 0.6);
}

export function visibleLeg(from: Point, to: Point, blocked: Blocked, edgeFree?: Edge): boolean {
  return !blocked(to.x, to.z) && lineFree(from.x, from.z, to.x, to.z, blocked, 0.22) && (edgeFree?.(from.x, from.z, to.x, to.z) ?? true);
}

type Edge = (ax: number, az: number, bx: number, bz: number) => boolean;

/** Match the player's forward 0.6 m slope probe along each walking leg. */
export function questGrade(heightAt: (x: number, z: number) => number): Edge {
  const riseLimit = 0.6 * Math.tan(SLOPE_LIMIT_DEG * Math.PI / 180);
  return (ax, az, bx, bz) => {
    const dist = Math.hypot(bx - ax, bz - az);
    const samples = Math.ceil(dist / 0.3);
    for (let i = 0; i < samples; i++) {
      const t0 = i / samples;
      const t1 = t0 + 0.6 / dist;
      const h0 = heightAt(ax + t0 * (bx - ax), az + t0 * (bz - az));
      const h1 = heightAt(ax + t1 * (bx - ax), az + t1 * (bz - az));
      if (h1 - h0 > riseLimit) return false;
    }
    return true;
  };
}

/** Retain a route between marker refreshes. Revalidate its next leg against live doors and props. */
export class QuestRoute {
  private key = '';
  private path: Leg[] = [];
  private start: Point | null = null;
  private retry = 0;
  private checked: { key: string; x: number; z: number; result: Point; direct: boolean; reuse: number } | null = null;

  next(from: Point, goal: Point, scope: string, blocked: Blocked, edgeFree?: Edge, canSearch = () => true): Point | null {
    const key = `${scope}/${goal.x}/${goal.z}`;
    const checked = this.checked;
    if (checked?.key === key && checked.x === from.x && checked.z === from.z && checked.reuse-- > 0) {
      return checked.direct ? goal : checked.result;
    }
    this.checked = null;
    const remember = (result: Point) => {
      this.checked = { key, x: from.x, z: from.z, result, direct: result === goal, reuse: 4 };
      return result;
    };
    if (visibleLeg(from, goal, blocked, edgeFree)) {
      this.path = [];
      this.start = null;
      return remember(goal);
    }
    if (this.key === key) {
      // Later path points are shortcuts only when the whole segment remains walkable.
      for (let i = this.path.length - 1; i >= 0; i--) {
        const [x, z] = this.path[i]!;
        const point = { x, z };
        if (!visibleLeg(from, point, blocked, edgeFree)) continue;
        const d = Math.hypot(x - from.x, z - from.z);
        // Keep the current bend until a later leg is clear, even inside its arrival radius.
        // At an exhausted partial route, search again instead of pointing at the player's feet.
        if (i === this.path.length - 1 && d < 0.2) break;
        this.path.splice(0, i);
        return remember(point);
      }
      if (this.start && Math.hypot(from.x - this.start.x, from.z - this.start.z) < 0.6 && !this.path.length && this.retry-- > 0) return null;
    }
    if (!canSearch()) return null;
    // A player's actual position can be up against a wall. The first edge still checks clearance.
    const near = Math.hypot(goal.x - from.x, goal.z - from.z) < 180;
    const result = findRoute(from.x, from.z, goal.x, goal.z, blocked, {
      cell: Math.hypot(goal.x - from.x, goal.z - from.z) < 18 ? 0.4 : near ? 0.75 : 2,
      margin: near ? 55 : 45,
      maxExpand: near ? 50000 : 35000,
      edgeFree,
      sampleStep: 0.22,
      startBlocked: (x, z) => (x !== from.x || z !== from.z) && blocked(x, z),
    });
    this.key = key;
    this.start = { x: from.x, z: from.z };
    this.retry = 9;
    this.path = result.points.slice(1);
    const first = this.path[0];
    if (!first || !visibleLeg(from, { x: first[0], z: first[1] }, blocked, edgeFree)) {
      this.path = [];
      return null;
    }
    return remember({ x: first[0], z: first[1] });
  }
}
