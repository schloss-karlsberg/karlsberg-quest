/**
 * Way-finding over the walkable ground: A* on a 2 m grid around start and goal, with a caller's
 * `blocked(x, z)` (footprints, set-dressing solids, interior walls, water). Used by the travel
 * system's Wegweiser so that a hint walks round a wing or through a door instead of pointing
 * through a wall (playtest round 2). Pure (no three.js); tests/travel.test.ts.
 */

const ROUTE_SAMPLE_STEP = 0.3;
const DIAGONAL_COST = 1.4142;

export interface RouteOptions {
  /** Grid cell (m). */
  cell?: number;
  /** Margin around the start/goal box (m). */
  margin?: number;
  /** Largest box side (m); longer trips route towards the goal and stop at the box edge. */
  maxSide?: number;
  /** Give up after this many expanded cells and keep the best reachable route so far. */
  maxExpand?: number;
  /** Weight on the estimated distance. Values above 1 favour faster, approximate routes. */
  heuristicWeight?: number;
  /** Collision probe at the exact start and on its first search edge (defaults to `blocked`). */
  startBlocked?: (x: number, z: number) => boolean;
  /** Maximum spacing between samples when testing a straight edge. */
  sampleStep?: number;
  /** Additional directed clearance along an edge, such as an uphill grade limit. */
  edgeFree?: (ax: number, az: number, bx: number, bz: number) => boolean;
  /**
   * Cost factor of the ground at x/z (1 = plain ground; below 1 = preferred, e.g. 0.5 on an OSM
   * path, so the route follows the real Waldweg). Must be ≥ `minCost`. Without it every free cell
   * costs its length and the route is the shortest one.
   */
  cost?: (x: number, z: number) => number;
  /**
   * The cheapest `cost` anywhere (default 1). The A* heuristic is scaled by it (admissible, so the
   * preferred ground is really found), at the price of more expanded cells.
   */
  minCost?: number;
}

export interface RouteResult {
  /** Simplified waypoints towards the goal, with only the start if there is no drawable leg. */
  points: [number, number][];
  /** True when the route reaches the requested goal. */
  complete: boolean;
  /** True when no search was needed (straight line is free). */
  straight: boolean;
  /** Cells the search expanded (0 for a straight line). */
  expanded: number;
}

/** Is the segment interior free? Checks the midpoint and samples at most `step` m apart. */
export function lineFree(ax: number, az: number, bx: number, bz: number, blocked: (x: number, z: number) => boolean, step = 1): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  const samples = Math.max(2, Math.ceil(Math.hypot(dx, dz) / step));
  if (blocked(ax + dx * 0.5, az + dz * 0.5)) return false;
  for (let index = 1; index < samples; index++) {
    if (index * 2 === samples) continue;
    const t = index / samples;
    if (blocked(ax + dx * t, az + dz * t)) return false;
  }
  return true;
}

/** A route from (sx, sz) to (gx, gz), completed in one call for the travel trail. */
export function findRoute(sx: number, sz: number, gx: number, gz: number, blocked: (x: number, z: number) => boolean, opts: RouteOptions = {}): RouteResult {
  const search = findRouteSteps(sx, sz, gx, gz, blocked, opts);
  search.next();
  const result = search.next({ nodes: Infinity });
  if (!result.done) throw new Error('Unlimited ground search paused');
  return result.value;
}

export type RouteSearch = Generator<{
  expanded: number;
  approach?: [number, number][];
}, RouteResult, { nodes: number; approach?: boolean }>;

/** Yield the number of expanded cells whenever the caller's current allowance is spent. */
export function* findRouteSteps(sx: number, sz: number, gx: number, gz: number, blocked: (x: number, z: number) => boolean,
  opts: RouteOptions = {}): RouteSearch {
  const first = yield { expanded: 0 };
  let allowance = first.nodes;
  let sliceStart = 0;
  const startBlocked = opts.startBlocked ?? blocked;
  if (startBlocked(sx, sz)) return { points: [[sx, sz]], complete: false, straight: false, expanded: 0 };
  const goalFree = !blocked(gx, gz);
  const edge = (ax: number, az: number, bx: number, bz: number, probe = blocked): boolean =>
    lineFree(ax, az, bx, bz, probe, opts.sampleStep ?? ROUTE_SAMPLE_STEP) && (opts.edgeFree?.(ax, az, bx, bz) ?? true);
  // Take a free straight line as is, even with ground costs. Search and path preference apply
  // when there is an obstacle to go around, such as the Weiher.
  if (goalFree && edge(sx, sz, gx, gz)) {
    return { points: [[sx, sz], [gx, gz]], complete: true, straight: true, expanded: 0 };
  }
  const cell = opts.cell ?? 2;
  const margin = opts.margin ?? 40;
  const maxSide = opts.maxSide ?? 420;
  const maxExpand = opts.maxExpand ?? 60000;
  const costAt = opts.cost;
  // a far goal: aim for the point on the line at the box limit
  let tx = gx;
  let tz = gz;
  const D = Math.hypot(gx - sx, gz - sz);
  const reach = maxSide - 2 * margin;
  let partial = false;
  if (D > reach) {
    tx = sx + ((gx - sx) / D) * reach;
    tz = sz + ((gz - sz) / D) * reach;
    partial = true;
  }
  // Anchor the grid at the exact start so the first move is checked from the player's position.
  const startCol = Math.ceil((Math.max(0, sx - tx) + margin) / cell);
  const startRow = Math.ceil((Math.max(0, sz - tz) + margin) / cell);
  const W = startCol + Math.ceil((Math.max(0, tx - sx) + margin) / cell) + 1;
  const H = startRow + Math.ceil((Math.max(0, tz - sz) + margin) / cell) + 1;
  const N = W * H;
  const cx = (i: number) => sx + (i % W - startCol) * cell;
  const cz = (i: number) => sz + (Math.floor(i / W) - startRow) * cell;
  // 0 unknown, 1 free, 2 blocked
  const walk = new Uint8Array(N);
  const isFree = (i: number): boolean => {
    let w = walk[i]!;
    if (w === 0) {
      w = blocked(cx(i), cz(i)) ? 2 : 1;
      walk[i] = w;
    }
    return w === 1;
  };
  const start = startRow * W + startCol;
  let goal = (startRow + Math.round((tz - sz) / cell)) * W + startCol + Math.round((tx - sx) / cell);
  const offGridGoal = !partial && goalFree && (cx(goal) !== gx || cz(goal) !== gz);
  const hScale = (costAt ? Math.min(1, opts.minCost ?? 1) : 1) *
    (offGridGoal ? DIAGONAL_COST / Math.SQRT2 : 1) * (opts.heuristicWeight ?? 1);
  // a goal inside something (a building's centre, a prop): accept the nearest free cell round it
  if (!offGridGoal && !isFree(goal)) {
    let best = -1;
    let bd = Infinity;
    const gi = goal % W;
    const gj = Math.floor(goal / W);
    for (let r = 1; r < 14 && best < 0; r++) {
      for (let j = gj - r; j <= gj + r; j++) {
        for (let i = gi - r; i <= gi + r; i++) {
          if (i < 0 || j < 0 || i >= W || j >= H) continue;
          if (Math.max(Math.abs(i - gi), Math.abs(j - gj)) !== r) continue;
          const k = j * W + i;
          if (!isFree(k)) continue;
          const d = Math.hypot(i - gi, j - gj);
          if (d < bd) {
            bd = d;
            best = k;
          }
        }
      }
    }
    if (best >= 0) goal = best;
  }
  // per-cell ground cost, cached (NaN: not looked up yet)
  const cc = costAt ? new Float32Array(N).fill(Number.NaN) : null;
  const cellCost = (i: number): number => {
    if (!cc) return 1;
    let v = cc[i]!;
    if (Number.isNaN(v)) {
      v = costAt!(cx(i), cz(i));
      cc[i] = v;
    }
    return v;
  };
  const g = new Float32Array(N).fill(Infinity);
  const from = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  // binary heap of [f, i]
  const heapF: number[] = [];
  const heapI: number[] = [];
  const push = (f: number, i: number) => {
    heapF.push(f);
    heapI.push(i);
    let k = heapF.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heapF[p]! <= heapF[k]!) break;
      [heapF[p], heapF[k]] = [heapF[k]!, heapF[p]!];
      [heapI[p], heapI[k]] = [heapI[k]!, heapI[p]!];
      k = p;
    }
  };
  const pop = (): number => {
    const top = heapI[0]!;
    const lf = heapF.pop()!;
    const li = heapI.pop()!;
    if (heapF.length) {
      heapF[0] = lf;
      heapI[0] = li;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1;
        const r = l + 1;
        let m = k;
        if (l < heapF.length && heapF[l]! < heapF[m]!) m = l;
        if (r < heapF.length && heapF[r]! < heapF[m]!) m = r;
        if (m === k) break;
        [heapF[m], heapF[k]] = [heapF[k]!, heapF[m]!];
        [heapI[m], heapI[k]] = [heapI[k]!, heapI[m]!];
        k = m;
      }
    }
    return top;
  };
  const gi = goal % W;
  const gj = Math.floor(goal / W);
  const h = (i: number) => {
    if (offGridGoal) return Math.hypot(gx - cx(i), gz - cz(i));
    const dx = Math.abs((i % W) - gi);
    const dz = Math.abs(Math.floor(i / W) - gj);
    return (Math.max(dx, dz) + 0.4142 * Math.min(dx, dz)) * cell;
  };
  walk[start] = 1;
  g[start] = 0;
  push(h(start) * hScale, start);
  let best = start;
  let bestH = h(start);
  let expanded = 0;
  let goalConnector = -1;
  let goalCost = Infinity;
  const DIRS = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, DIAGONAL_COST],
    [1, -1, DIAGONAL_COST],
    [-1, 1, DIAGONAL_COST],
    [-1, -1, DIAGONAL_COST],
  ] as const;
  const pathTo = (end: number): [number, number][] => {
    const points: [number, number][] = [];
    for (let i = end; i >= 0; i = from[i]!) {
      points.push([cx(i), cz(i)]);
      if (i === start) break;
    }
    return points.reverse();
  };
  let preview = first.approach;
  while (expanded < maxExpand && heapF.length && heapF[0]! < goalCost) {
    if (expanded - sliceStart >= allowance) {
      const next = yield {
        expanded: expanded - sliceStart,
        approach: preview && best !== start ? simplify(pathTo(best), edge, costAt) : undefined,
      };
      allowance = next.nodes;
      preview = next.approach;
      sliceStart = expanded;
    }
    const cur = pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (!offGridGoal && cur === goal) {
      best = cur;
      break;
    }
    const hc = h(cur);
    if (hc < bestH) {
      bestH = hc;
      best = cur;
    }
    const curX = cx(cur);
    const curZ = cz(cur);
    const edgeBlocked = cur === start ? startBlocked : blocked;
    if (offGridGoal && hc <= Math.SQRT2 * cell && edge(curX, curZ, gx, gz, edgeBlocked)) {
      const total = g[cur]! + (costAt ? segmentCost(curX, curZ, gx, gz, costAt) : hc);
      if (total < goalCost) {
        goalCost = total;
        goalConnector = cur;
      }
    }
    expanded++;
    const ci = cur % W;
    const cj = Math.floor(cur / W);
    for (const [di, dj, c] of DIRS) {
      const ni = ci + di;
      const nj = cj + dj;
      if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      const n = nj * W + ni;
      if (closed[n] || !isFree(n)) continue;
      // no corner cutting
      if (di && dj && (!isFree(cj * W + ni) || !isFree(nj * W + ci))) continue;
      const ng = g[cur]! + c * cell * (cc ? (cellCost(cur) + cellCost(n)) * 0.5 : 1);
      if (ng < g[n]! && edge(curX, curZ, cx(n), cz(n), edgeBlocked)) {
        g[n] = ng;
        from[n] = cur;
        push(ng + h(n) * hScale, n);
      }
    }
  }
  const end = goalConnector >= 0 ? goalConnector : best;
  const raw = pathTo(end);
  if (goalConnector >= 0) raw.push([gx, gz]);
  const points = simplify(raw, edge, costAt);
  const [lastX, lastZ] = points[points.length - 1]!;
  return { points, complete: goalFree && lastX === gx && lastZ === gz, straight: false, expanded };
}

/** Cost of the straight segment a→b under a ground cost (sampled every `step` m). */
function segmentCost(ax: number, az: number, bx: number, bz: number, cost: (x: number, z: number) => number, step = 0.5): number {
  const L = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.ceil(L / step));
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    sum += cost(ax + (bx - ax) * t, az + (bz - az) * t);
  }
  return (sum * L) / n;
}

/**
 * Drop waypoints whose neighbours see each other (string pulling). With a ground `cost` a shortcut
 * must also be no dearer than the stretch it replaces, so a route along a path is not pulled
 * straight across the forest beside it. Adjacent legs already passed clearance checks in A*.
 */
function simplify(pts: [number, number][], edge: NonNullable<RouteOptions['edgeFree']>, cost?: (x: number, z: number) => number): [number, number][] {
  if (pts.length <= 2) return pts;
  // cost along the raw polyline up to each point
  const acc = [0];
  if (cost) for (let k = 1; k < pts.length; k++) acc.push(acc[k - 1]! + segmentCost(pts[k - 1]![0], pts[k - 1]![1], pts[k]![0], pts[k]![1], cost));
  const free = (i: number, j: number): boolean => edge(pts[i]![0], pts[i]![1], pts[j]![0], pts[j]![1]);
  const shortcut = (i: number, j: number): boolean => free(i, j)
    && (!cost || segmentCost(pts[i]![0], pts[i]![1], pts[j]![0], pts[j]![1], cost) <= (acc[j]! - acc[i]!) * 1.02 + 0.5);
  const out: [number, number][] = [pts[0]!];
  let i = 0;
  while (i < pts.length - 1) {
    let j = pts.length - 1;
    while (j > i + 1 && !shortcut(i, j)) j--;
    out.push(pts[j]!);
    i = j;
  }
  return out;
}

/** Total length of a polyline. */
export function pathLength(pts: readonly [number, number][]): number {
  let L = 0;
  for (let i = 0; i + 1 < pts.length; i++) L += Math.hypot(pts[i + 1]![0] - pts[i]![0], pts[i + 1]![1] - pts[i]![1]);
  return L;
}

/**
 * Cost factor of a cell on an OSM path, track or road (coverage > 0.3 in World.paths): the
 * Wegweiser's route takes up to 1 / 0.6 ≈ 1.7× the length to stay on the real Waldweg (playtest
 * round 10, F-10: the motes cut across the Weiher's shore instead of following the path).
 * 0.6 is the measured trade-off: 0.5 follows the path as well but expands ~20 % more cells, 0.7
 * leaves the north-shore path near the Damm.
 */
export const PATH_COST = 0.6;

/** The ground cost for `findRoute` from a path-coverage lookup (pass `minCost: PATH_COST`). */
export function pathGroundCost(pathAt: (x: number, z: number) => number): (x: number, z: number) => number {
  return (x, z) => (pathAt(x, z) > 0.3 ? PATH_COST : 1);
}
