import { lineFree } from '../../world/route';
import type { DoorTraversal, RoomRoute } from '../../world/world';
import type { PlanQuery } from './collide';
import { pointInPoly } from './geom';
import { stairHeightAt } from './stairs';
import type { Door, Plan } from './types';

interface RoomGraph {
  adjacent: Door[][];
  entrances: Door[];
  passages: Set<string>;
}

const graphs = new WeakMap<Plan, RoomGraph>();

function graphOf(plan: Plan): RoomGraph {
  const known = graphs.get(plan);
  if (known) return known;
  const adjacent: Door[][] = plan.rooms.map(() => []);
  const entrances: Door[] = [];
  for (const door of plan.doors) {
    if (door.b < 0) {
      entrances.push(door);
      continue;
    }
    adjacent[door.a]!.push(door);
    adjacent[door.b]!.push(door);
  }
  const passages = new Set(plan.rooms.filter((room) => room.kind === 'passage').map((room) => room.building));
  const graph = { adjacent, entrances, passages };
  graphs.set(plan, graph);
  return graph;
}

function searchRooms(query: PlanQuery, adjacent: Door[][], start: number, avoid?: ReadonlySet<number>) {
  const { rooms } = query.plan;
  const prev = new Map<number, { door: number; room: number }>();
  const hops = new Map<number, number>([[start, 0]]);
  const queue = [start];
  for (const room of queue) {
    for (const door of adjacent[room]!) {
      const other = door.a === room ? door.b : door.a;
      if (hops.has(other) || avoid?.has(other) || query.blocked.has(door.index) || query.walkingLane(door) === null) continue;
      const a = rooms[room]!, b = rooms[other]!;
      if (a.storey !== b.storey && !a.stair && !b.stair) continue;
      hops.set(other, hops.get(room)! + 1);
      prev.set(other, { door: door.index, room });
      queue.push(other);
    }
  }
  return { prev, hops };
}

function outside(door: Door) {
  const out = door.depth + (door.stoop?.length ?? 0) + 1.2;
  return { x: door.cx + door.nx * out, z: door.cz + door.nz * out };
}

function choose(doors: readonly Door[], cost: (door: Door) => number): Door | undefined {
  let best: Door | undefined;
  let bestCost = Infinity;
  for (const door of doors) {
    const next = cost(door);
    if (next >= bestCost) continue;
    best = door;
    bestCost = next;
  }
  return best;
}

export function findRoomIndex(plan: Plan, id: string): number {
  const exact = plan.rooms.findIndex((room) => room.roomId === id || room.id === id);
  return exact >= 0 ? exact : plan.rooms.findIndex((room) => room.id.endsWith(id));
}

export function nextRoomRoute(query: PlanQuery, x: number, z: number, fx: number, fz: number, fy: number,
  room?: string | null, traversal?: DoorTraversal, approach?: number, avoid?: ReadonlySet<number>): RoomRoute | null {
  const { plan } = query;
  // Use the authored room, or the lowest overlapping storey. A null room forces an outdoor goal.
  let goal = room ? findRoomIndex(plan, room) : -1;
  if (goal < 0 && room !== null) {
    for (const r of plan.rooms) if (pointInPoly(x, z, r.poly) && (goal < 0 || r.storey < plan.rooms[goal]!.storey)) goal = r.index;
  }
  let from = query.roomAt(fx, fz, fy);
  const inReveal = (d: Door) => {
    if (query.blocked.has(d.index) || Math.abs(d.floor - fy) > 0.9) return false;
    const dx = fx - d.cx, dz = fz - d.cz;
    const depth = dx * d.nx + dz * d.nz;
    return depth >= -0.15 && depth <= d.depth + 0.15 && Math.abs(dx * d.tx + dz * d.tz) < d.width / 2;
  };
  const lastDoor = traversal && plan.doors[traversal.index];
  const crossing = lastDoor && inReveal(lastDoor) && query.walkingLane(lastDoor) !== null ? traversal : undefined;
  if (crossing) from = crossing.from;
  else if (from < 0 && query.spaceAt(fx, fz, fy) === -2) {
    // A player can resume in the reveal without an active lead.
    const reveal = plan.doors.find(inReveal);
    if (reveal) from = reveal.a;
  }
  // An outdoor goal routes across the carriage passage with the same ground search as the
  // courtyards. The room graph still leads to its side doors when entering or leaving a room.
  if (from === goal || (goal < 0 && plan.rooms[from]?.kind === 'passage')) return null;
  // The exterior is a walking leg, not a room connecting every entrance in one hop.
  // Find indoor paths in isolation, then use an exterior door only to join components.
  const { entrances: exteriorDoors, passages, adjacent } = graphOf(plan);
  const entrances = exteriorDoors.filter((d) => !query.blocked.has(d.index) && query.walkingLane(d) !== null);
  const toGoal = goal >= 0 ? searchRooms(query, adjacent, goal, avoid) : null;
  const targetBuilding = plan.rooms[goal]?.building;
  const connected = toGoal ? entrances.filter((d) => toGoal.hops.has(d.a)) : [];
  const local = connected.filter((d) => d.building === targetBuilding);
  const sourceRoom = plan.rooms[from];
  // A carriage passage in another wing carries a ground leg. Its side rooms are not
  // an approach to a destination that has its own connected exterior door.
  // The west passage already connects to the Registratur through the south stair.
  const fromWestPassage = plan.rooms[goal]?.roomId === 'B03.1.eg-registratur' &&
    sourceRoom?.building === 'KB-B04' && (toGoal?.hops.get(from) ?? Infinity) <= 2;
  const passage = !fromWestPassage && sourceRoom?.kind === 'passage' && sourceRoom.building !== targetBuilding;
  // Once the player occupies the target wing, the old outdoor approach has been passed.
  const retainedEntry = fromWestPassage || sourceRoom?.building === targetBuilding ? undefined : connected.find((d) => d.index === approach);
  const indoor = from >= 0 && toGoal?.hops.has(from) && !retainedEntry && !(passage && local.length);
  if (retainedEntry || (passage && !indoor)) from = -1;
  let entry: Door | undefined;
  if (toGoal && !indoor) {
    const entered = crossing?.from === -1 ? connected.find((d) => d.index === crossing.index) : undefined;
    entry = retainedEntry ?? entered ?? choose(local.length ? local : connected, (d) => {
      const p = outside(d);
      return Math.hypot(p.x - fx, p.z - fz) + toGoal.hops.get(d.a)! * 5;
    });
    if (!entry) return null;
  }
  if (from < 0) {
    if (!entry) return null;
    const p = outside(entry);
    const lane = query.walkingLane(entry)!;
    const inside = { x: entry.cx - entry.nx * 1.2 + entry.tx * lane, z: entry.cz - entry.nz * 1.2 + entry.tz * lane };
    const close = Math.hypot(p.x - fx, p.z - fz) <= 3 ||
      Math.hypot(entry.cx - fx, entry.cz - fz) <= entry.depth + (entry.stoop?.length ?? 0) + 1.7;
    // Being close to the entrance centre can still mean standing beside its wall.
    // Keep the outside approach until the line into the reveal is clear.
    const vestibule = plan.rooms[entry.a]?.kind === 'vestibule';
    const facingOpening = close && (!vestibule || lineFree(fx, fz, inside.x, inside.z,
      (px, pz) => {
        const floor = query.floorAt(px, pz, fy, entry.stoop?.ground ?? fy) ?? fy;
        return query.walkHits(px, pz, 0.1, floor);
      }, 0.16));
    if (!crossing && !facingOpening) {
      const startBuilding = query.roomAt(fx, fz, fy) >= 0 ? sourceRoom?.building : undefined;
      const entryBuilding = entry.building;
      const avoidPassages = (px: number, pz: number, py: number) => {
        const building = plan.rooms[query.roomAt(px, pz, py)]?.building;
        if (!building || building === startBuilding || building === entryBuilding) return false;
        return passages.has(building);
      };
      return { ...p, door: true, outdoorApproach: true, avoidPassages, traversal: { index: entry.index, from: -1 } };
    }
    return { ...inside, door: true, entering: true,
      traversal: { index: entry.index, from: -1 } };
  }

  let doorIndex: number;
  const exiting = !indoor;
  if (crossing) {
    doorIndex = crossing.index;
  } else if (indoor) {
    doorIndex = toGoal!.prev.get(from)!.door;
  } else {
    const { prev, hops } = searchRooms(query, adjacent, from, avoid);
    const destination = entry ? outside(entry) : { x, z };
    const exit = choose(entrances, (d) => {
      if (!hops.has(d.a)) return Infinity;
      return hops.get(d.a)! * 5 + Math.hypot(d.cx - destination.x, d.cz - destination.z);
    });
    if (!exit) return null;
    doorIndex = exit.index;
    if (exit.a !== from) {
      let step = prev.get(exit.a)!;
      while (step.room !== from) step = prev.get(step.room)!;
      doorIndex = step.door;
    }
  }
  const d = plan.doors[doorIndex]!;
  const lane = query.walkingLane(d) ?? 0;
  const k = d.a === from ? d.depth + (d.b === -1 ? (d.stoop?.length ?? 0) + 1.2 : 1) : -1;
  const roomFrom = plan.rooms[from];
  const stair = roomFrom?.stair;
  const inOpening = (px: number, pz: number) => {
    const dx = px - d.cx, dz = pz - d.cz;
    const normal = dx * d.nx + dz * d.nz;
    const tangent = dx * d.tx + dz * d.tz;
    return normal >= Math.min(0, k) - 0.1 && normal <= Math.max(d.depth, k) + 0.1 &&
      Math.abs(tangent) < d.width / 2;
  };
  const stairFloor = roomFrom && stair ? (px: number, pz: number) =>
    stairHeightAt(stair, roomFrom.frame, px, pz) ?? (inOpening(px, pz) ? d.floor : null) : undefined;
  // Keep this walking leg in its source room and the selected opening. If a ground shortcut
  // crosses a different doorway first, the room graph can send it back through that doorway.
  const withinRoom = roomFrom && !stair ? (px: number, pz: number) =>
    pointInPoly(px, pz, roomFrom.poly) || inOpening(px, pz) : undefined;
  return { x: d.cx + d.nx * k + d.tx * lane, z: d.cz + d.nz * k + d.tz * lane, door: true, exiting, stairFloor, withinRoom,
    traversal: { index: doorIndex, from } };
}
