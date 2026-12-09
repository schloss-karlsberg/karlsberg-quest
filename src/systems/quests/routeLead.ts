import { PLAYER_RADIUS, SLOPE_LIMIT_DEG, WADE_LIMIT_M } from '../../player/player';
import { findRouteSteps, lineFree, type RouteSearch } from '../../world/route';
import type { DoorTraversal, RoomRoute, World } from '../../world/world';

interface Point { x: number; z: number }
type Blocked = (x: number, z: number) => boolean;

export const WAYPOINT_RADIUS = 1.6;
const OFF_ROUTE = WAYPOINT_RADIUS * 2;
const OFF_FINAL_LEG = OFF_ROUTE + WAYPOINT_RADIUS;
const RETRY_SECONDS = 0.8;
export const ROUTE_NODES_PER_FRAME = 1024;
export const ROUTE_NODES_PER_SECOND = 4096;
const START_CELL = 0.4;
/** A patrolling enemy may move this far while a ground route is worked out. */
const LIVE_GOAL_DRIFT = 4;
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

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

function projection(a: Point, b: Point, p: Point): { progress: number; deviation: number } {
  const dx = b.x - a.x, dz = b.z - a.z;
  const length = Math.hypot(dx, dz);
  if (!length) return { progress: 0, deviation: distance(a, p) };
  const progress = ((p.x - a.x) * dx + (p.z - a.z) * dz) / length;
  const t = Math.max(0, Math.min(1, progress / length));
  return { progress, deviation: Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t) };
}

/** Shared by the main lead, compass and beacons. Time is paused with the game. */
export class RouteSearchBudget {
  private recent: { at: number; nodes: number }[] = [];
  private frameNodes = 0;

  beginFrame(now: number): void {
    this.frameNodes = 0;
    while (this.recent[0] && now - this.recent[0].at >= 1) this.recent.shift();
  }

  get remaining(): number {
    return Math.min(ROUTE_NODES_PER_FRAME - this.frameNodes,
      ROUTE_NODES_PER_SECOND - this.recent.reduce((sum, use) => sum + use.nodes, 0));
  }

  spend(at: number, nodes: number): void {
    if (!nodes) return;
    this.frameNodes += nodes;
    this.recent.push({ at, nodes });
  }
}

/** A route's cursor moves forward until the player leaves its corridor or the route ends. */
export class QuestRoute {
  private key = '';
  private groundGoal = '';
  private groundWaypoint = false;
  private roomGoal = '';
  private movingGoal: { scope: string; point: Point } | null = null;
  private doorTraversal: DoorTraversal | undefined;
  private indoorApproach: RoomRoute | undefined;
  private path: Point[] = [];
  private cursor = 1;
  private checkedAt: Point | null = null;
  private retryAt = 0;
  private failedSearch = '';
  private failedRetryAt = 0;
  private pending: {
    origin: Point;
    hint: Point | null;
    limit: number;
    blockingState: string;
    search: RouteSearch;
    spent: number;
    alternate?: () => RouteSearch;
  } | null = null;
  private approach: Point | null = null;
  private usingPassage = false;
  private progress: (Point & { at: number }) | null = null;

  transition(world: World, from: Point & { y: number }, goal: Point & { room?: string | null }, era: string) {
    const key = `${era}/${goal.x}/${goal.z}/${goal.room}`;
    if (key !== this.roomGoal) {
      this.roomGoal = key;
      this.doorTraversal = undefined;
      this.indoorApproach = undefined;
    }
    const approach = this.indoorApproach;
    const onApproach = approach && (this.onGroundRoute(from, approach, era) ||
      (this.pending && this.key === `${era}/${approach.x}/${approach.z}` && distance(from, this.pending.origin) < 8));
    const entry = onApproach ? approach.traversal?.index : undefined;
    const door = world.routeTo?.(goal.x, goal.z, from.x, from.z, from.y, goal.room, this.doorTraversal, entry);
    this.doorTraversal = door?.outdoorApproach ? undefined : door?.traversal;
    this.indoorApproach = door?.outdoorApproach ? door : undefined;
    return door;
  }

  onGroundRoute(from: Point, goal: Point, scope: string): boolean {
    if (this.key !== `${scope}/${goal.x}/${goal.z}`) return false;
    const a = this.path[this.cursor - 1];
    const b = this.path[this.cursor];
    return !!a && !!b && projection(a, b, from).deviation <= (distance(b, goal) === 0 ? OFF_FINAL_LEG : OFF_ROUTE);
  }

  /** Keep the label from the committed walking leg while a replacement route is pending. */
  labelAsWaypoint(goal: Point, scope: string, next: Point | null): boolean {
    const key = `${scope}/${goal.x}/${goal.z}`;
    if (key !== this.groundGoal) {
      this.groundGoal = key;
      this.groundWaypoint = false;
    }
    if (next) this.groundWaypoint = next !== goal;
    return this.groundWaypoint;
  }

  next(from: Point, goal: Point, scope: string, blocked: Blocked, edgeFree?: Edge,
    canSearch = () => true, now = 0, prefer?: Blocked, blockingState = '', budget?: RouteSearchBudget, drift = 0, indoors = false): Point | null {
    const liveGoal = goal;
    if (drift > 0) {
      if (this.movingGoal?.scope !== scope || distance(this.movingGoal.point, liveGoal) > drift) {
        this.movingGoal = { scope, point: { x: liveGoal.x, z: liveGoal.z } };
      }
      goal = this.movingGoal.point;
    } else {
      this.movingGoal = null;
    }
    const key = `${scope}/${goal.x}/${goal.z}`;
    if (this.key !== key) {
      this.key = key;
      this.path = [];
      this.pending = null;
      this.checkedAt = null;
      this.retryAt = 0;
      this.usingPassage = false;
      this.approach = null;
      this.progress = null;
    }

    const preferred: Blocked = prefer ? (x, z) => blocked(x, z) || prefer(x, z) : blocked;
    // Apply the same passage preference to shortcuts as to search. Keep the fallback's
    // collision query when a safe ground approach must use a passage.
    const visible = (point: Point) => visibleLeg(from, point, this.usingPassage ? blocked : preferred, edgeFree);
    if (drift > 0 && distance(from, goal) < drift + WAYPOINT_RADIUS) {
      if (visible(liveGoal)) return liveGoal;
      // At the end of the old route, search again if the enemy slipped around a wall.
      if (distance(from, goal) < WAYPOINT_RADIUS && distance(goal, liveGoal) > 0.25) {
        this.movingGoal = null;
        return this.next(from, liveGoal, scope, blocked, edgeFree, canSearch, now, prefer, blockingState, budget, 0, indoors);
      }
    }
    const isGoal = (point: Point) => point.x === goal.x && point.z === goal.z;
    // On the final leg the marker sits on the enemy itself, not on the spot the route was planned to.
    const arrive = () => liveGoal !== goal && visible(liveGoal) ? liveGoal : goal;
    const leadOnPath = (): Point | null => {
      const current = this.path[this.cursor];
      if (!current) return null;
      const before = this.path[this.cursor - 1]!;
      const leg = projection(before, current, from);
      // Keep the final leg through small deviations near a bend or a door threshold.
      // A sustained obstruction still runs the normal stuck/replan check below.
      if (leg.deviation > (isGoal(current) ? OFF_FINAL_LEG : OFF_ROUTE)) return null;
      if (isGoal(current)) return arrive();
      const d = distance(from, current);
      if (!this.checkedAt || distance(this.checkedAt, from) >= 0.28) {
        this.checkedAt = { x: from.x, z: from.z };
        for (let i = this.path.length - 1; i > this.cursor; i--) {
          const point = this.path[i]!;
          if ((isGoal(point) || distance(from, point) > WAYPOINT_RADIUS) && visible(point)) {
            // The shortcut starts here. The old incoming segment can be several metres
            // away, which would invalidate this clear leg on the next marker refresh.
            this.path[i - 1] = { x: from.x, z: from.z };
            this.cursor = i;
            this.approach = null;
            return isGoal(point) ? arrive() : point;
          }
        }
      }
      const ahead = this.path[this.cursor + 1];
      if (indoors && d <= WAYPOINT_RADIUS && ahead && visible(ahead)) {
        this.path[this.cursor++] = { x: from.x, z: from.z };
        this.checkedAt = null;
        this.approach = null;
        return leadOnPath();
      }
      if (d <= 0.18 || (leg.progress >= distance(before, current) && leg.deviation < WAYPOINT_RADIUS)) {
        this.cursor++;
        this.checkedAt = null;
        this.approach = null;
        return leadOnPath();
      }
      if (d > WAYPOINT_RADIUS) return current;
      // A tight turn can be inside the ring before there is room to cut the corner. Keep the
      // bearing down the incoming leg until the next leg opens, with the lead beyond the ring.
      if (ahead && (!this.approach || distance(from, this.approach) <= WAYPOINT_RADIUS)) {
        const length = WAYPOINT_RADIUS * 2 + 0.2;
        const farther = { x: from.x + (current.x - from.x) * length / d, z: from.z + (current.z - from.z) * length / d };
        this.approach = !indoors || visible(farther) ? farther : current;
      }
      return this.approach;
    };
    if (!this.progress || distance(this.progress, from) >= 0.4) {
      this.progress = { x: from.x, z: from.z, at: now };
    }
    if (this.pending && this.pending.blockingState !== blockingState) this.pending = null;
    const retained = leadOnPath();
    const obstructed = retained && now - this.progress.at >= RETRY_SECONDS &&
      distance(from, retained) > WAYPOINT_RADIUS && !visible(retained);
    if (retained && (!obstructed || now < this.retryAt) && !this.pending) return retained;

    if (visible(goal)) {
      this.pending = null;
      this.path = [{ x: from.x, z: from.z }, goal];
      this.cursor = 1;
      return arrive();
    }
    const failureKey = (origin: Point) =>
      `${key}/${Math.floor(origin.x / START_CELL)}/${Math.floor(origin.z / START_CELL)}/${blockingState}`;
    const available = budget?.remaining ?? ROUTE_NODES_PER_FRAME;
    if (this.failedSearch === failureKey(from)) return obstructed ? null : retained;
    if (now < Math.max(this.retryAt, this.failedRetryAt) || available <= 0 || !canSearch()) return retained ?? this.pending?.hint ?? null;
    const d = distance(from, goal);
    if (!this.pending) {
      const near = d < 180;
      // The player's position is mutable. Hold the search's exact origin across frames.
      const origin = { x: from.x, z: from.z };
      const limit = near ? 50000 : 35000;
      const start = (probe: Blocked) => {
        const search = findRouteSteps(origin.x, origin.z, goal.x, goal.z, probe, {
          cell: d < 18 || (obstructed && near) ? 0.4 : near ? 0.75 : 2,
          margin: near ? 55 : 45,
          maxExpand: limit,
          heuristicWeight: prefer && probe === preferred && d >= 18 ? 1.25 : 1,
          edgeFree,
          sampleStep: 0.22,
          startBlocked: (x, z) => (x !== origin.x || z !== origin.z) && probe(x, z),
        });
        search.next();
        return search;
      };
      this.usingPassage = false;
      this.pending = { origin, hint: retained, limit, blockingState, search: start(preferred), spent: 0, alternate: prefer && near ? () => start(blocked) : undefined };
    }
    const pending = this.pending;
    const work = pending.search.next({ nodes: available, approach: !!pending.alternate && !pending.hint });
    if (!work.done) {
      budget?.spend(now, work.value.expanded);
      pending.spent += work.value.expanded;
      if (work.value.approach) {
        this.path = work.value.approach.map(([x, z]) => ({ x, z }));
        this.cursor = 1;
        this.checkedAt = null;
        this.approach = null;
        pending.hint = leadOnPath();
      }
      return retained ?? pending.hint;
    }
    const result = work.value;
    // The total returned on completion includes previous slices. Those slices have already
    // paid for their work, including any previous preferred approach.
    budget?.spend(now, result.expanded - pending.spent);
    if (!result.complete && pending.alternate) {
      this.usingPassage = true;
      pending.search = pending.alternate();
      pending.alternate = undefined;
      pending.spent = 0;
      return retained ?? pending.hint;
    }
    this.pending = null;
    this.failedSearch = result.complete ? '' : failureKey(pending.origin);
    this.failedRetryAt = result.complete ? 0 : now + RETRY_SECONDS;
    // Keep a useful approach from the geometry (a door threshold or a goal outside the search
    // box). A search exhausted at the node limit drops back to the ordinary marker.
    this.path = result.expanded < pending.limit || result.complete
      ? result.points.map(([x, z]) => ({ x, z })) : [];
    this.cursor = 1;
    this.checkedAt = null;
    this.retryAt = now + RETRY_SECONDS;
    this.progress = { x: from.x, z: from.z, at: now };
    this.approach = null;
    if (this.path.length > 1 && distance(from, pending.origin) > 0.18) {
      // The player can walk while the search runs. Join the finished path from here, even
      // when the original first leg is now behind a threshold or around a corner.
      for (let i = this.path.length - 1; i >= 0; i--) {
        const point = this.path[i]!;
        if (!visible(point) || distance(from, point) <= 0.18) continue;
        this.path = [{ x: from.x, z: from.z }, ...this.path.slice(i)];
        break;
      }
    }
    return leadOnPath();
  }
}

export function questNavigation(
  route: QuestRoute, world: World, from: Point & { y: number }, goal: Point & { room?: string | null; liveEnemy?: boolean },
  era: string, now: number, canSearch?: () => boolean, avoid?: Blocked, budget?: RouteSearchBudget,
) {
  const transition = route.transition(world, from, goal, era);
  // A ground path can skirt a stoop whose floor overlaps a room polygon. Commit to
  // the walk while the player follows it, instead of leading them back out of that room.
  const space = world.spaceAt?.(from.x, from.z, from.y) ?? -1;
  const scope = goal.room === null ? `${era}/outdoors/${!!avoid}` : era;
  const door = transition?.exiting && route.onGroundRoute(from, goal, scope) ? null : transition;
  const feet = space === -1 || door?.outdoorApproach ? undefined : from.y;
  const height = questRouteHeight(world, feet, door?.stairFloor);
  const solid = questGroundBlocked(world, feet, door?.stairFloor);
  const outsideRoom = door?.withinRoom && ((x: number, z: number) => !door.withinRoom!(x, z));
  const blocked: Blocked = (x, z) => solid(x, z) || (door ? !!outsideRoom?.(x, z) :
    !!avoid?.(x, z) || (goal.room === null && world.ceilingAt?.(x, z, height(x, z)) != null &&
      (world.cameraSpaceAt?.(x, z, height(x, z)) ?? 0) >= 0));
  const avoidPassages = door?.avoidPassages;
  const prefer = avoidPassages && ((x: number, z: number) => avoidPassages(x, z, height(x, z)));
  const blockingState = `${space}/${door?.traversal?.index}/${door?.traversal?.from}/${world.collider.routeRevision}/${world.collider.overlay?.routeRevision}`;
  const legScope = door && !door.outdoorApproach ? `${era}/door/${door.traversal?.index}/${door.traversal?.from}` : door ? era : scope;
  const next = route.next(from, door ?? goal, legScope, blocked, questGrade(height), canSearch, now, prefer, blockingState, budget,
    goal.liveEnemy && !door ? LIVE_GOAL_DRIFT : 0, space >= 0 && !door?.outdoorApproach);
  const point = next ?? door ?? goal;
  const groundLeg = !door || door.outdoorApproach;
  const waypointLabel = groundLeg && route.labelAsWaypoint(goal, scope, next ?? door ?? null);
  if (point === goal) return { point: goal, kind: 'goal', waypointLabel } as const;
  return { point, kind: door && !door.outdoorApproach ? (door.entering ? 'entrance' : 'door') : 'waypoint', y: height(point.x, point.z) } as const;
}
