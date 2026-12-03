/**
 * The credits over the party (bible 06 §8.2 step 4): the lines, how long the strip runs, and the
 * camera's way round the party that holds each shot long enough to read its caption. Pure (no three.js, no DOM).
 *
 * The camera: the cinematic system's `orbit` spec circles at a constant rate and cannot stop on a
 * person, so the way round is written as cinematic `keys` on the same circle (r 14 m around the
 * centre, about one turn in 40 s): travel along the arc (a key every ≤ 0.45 rad, so it bends
 * instead of cutting chords) to the next double, then a reading hold close on that double (lower,
 * narrower lens) while `party:spotlight` goes out. The doubles are visited in order of their angle
 * round the centre, so the camera always turns the same way.
 */
import type { CinematicKey } from '../cinematic/types';
import type { XZ } from './placements';

export const ORBIT = {
  r: 14,
  /** Seconds per full turn (nominal; the dwells slow it down). */
  period: 40,
  /** Eye height over the ground while travelling / dwelling (m). */
  y: 3.2,
  dwellY: 2.1,
  fov: 50,
  dwellFov: 34,
  /** Typing time plus 2.4 s of reading, with extra time for the host’s recorded line. */
  dwell: 4,
  minDwell: 3.75,
  hostDwell: 5.1,
  /** Seconds of the opening move and the closing rise. */
  intro: 3,
  outro: 3.5,
  /** The eye stands this far round from the double's own angle (rad): a three-quarter view. */
  lead: 0.32,
  /** Max arc between two keys (rad). */
  step: 0.45,
} as const;

/** Seconds the strip needs per line of the horizontal crawl. */
export const STRIP_SECONDS_PER_LINE = 4;
/** The credits run at least this long. */
export const MIN_SECONDS = 20;

export interface Spot {
  who: string;
  i: number;
  /** Seconds from the start of the credits when the dwell begins (the event goes out). */
  t: number;
}

export interface CreditsPlan {
  keys: CinematicKey[];
  /** Additional scenic passes after the spotlight shots. */
  encore: CinematicKey[][];
  spots: Spot[];
  /** Length of the camera way (s). */
  camSeconds: number;
  /** Length of the whole credits (max of the camera and the strip). */
  seconds: number;
}

const TAU = Math.PI * 2;
/** Angle round the centre (rad, sin → x, cos → z). */
const angleOf = (c: XZ, p: XZ): number => Math.atan2(p.x - c.x, p.z - c.z);
const round = (v: number, d = 3) => Math.round(v * 10 ** d) / 10 ** d;

/** The cinematic keys' limit is 60 s: the camera way stays under this (travel speeds up, dwells stay). */
export const CAM_MAX = 59.9;
/** The credits outlast the camera way by this (s). */
export const CAM_TAIL = 0.6;

type Who = { who: string; x: number; z: number };

/**
 * The camera way and the spotlight times: the `circle` people in angle order round `centre`, then
 * `last` (the host's closing shot, further on in the same direction). Fits under `CAM_MAX`: the
 * travel speeds up first, then the holds shorten (not below `minDwell`).
 */
export function creditsPlan(centre: XZ, circle: readonly Who[], lineCount: number, last?: Who): CreditsPlan {
  let dwell: number = ORBIT.dwell;
  let plan: CreditsPlan;
  for (; ; dwell = Math.max(ORBIT.minDwell, dwell - 0.2)) {
    let speed = TAU / ORBIT.period; // rad/s while travelling
    plan = buildPlan(centre, circle, last, lineCount, speed, dwell);
    for (let i = 0; i < 12 && plan.camSeconds > CAM_MAX; i++) {
      speed *= (plan.camSeconds / CAM_MAX) * 1.08;
      plan = buildPlan(centre, circle, last, lineCount, speed, dwell);
    }
    // a hold over 2.4 s is worth a slightly slower way round: travel faster than one turn per 22 s looks rushed
    if ((plan.camSeconds <= CAM_MAX && speed <= TAU / 22) || dwell <= ORBIT.minDwell) break;
  }
  const final = plan.keys.at(-1)!;
  const travel = plan.seconds - plan.camSeconds - CAM_TAIL;
  if (travel >= 0.5) plan.encore = scenicPasses(centre, final, travel);
  return plan;
}

function buildPlan(centre: XZ, circle: readonly Who[], last: Who | undefined, lineCount: number, speed: number, dwell: number): CreditsPlan {
  const O = ORBIT;
  const eyeAt = (a: number, y: number) => ({ x: round(centre.x + Math.sin(a) * O.r), z: round(centre.z + Math.cos(a) * O.r), y });
  const centreLook = { x: centre.x, z: centre.z, y: 1.2 };
  const ordered = circle.map((d) => ({ ...d, a: angleOf(centre, d) })).sort((p, q) => p.a - q.a);
  if (last) ordered.push({ ...last, a: angleOf(centre, last) });
  const keys: CinematicKey[] = [];
  const spots: Spot[] = [];
  let t = 0;
  let a = (ordered[0]?.a ?? 0) + O.lead - 0.9;
  let cy = O.y + 0.8;
  keys.push({ t: 0, eye: eyeAt(a, cy), look: centreLook, fov: O.fov });
  const travel = (to: number, y: number, look: CinematicKey['look'], fov: number, minT: number) => {
    const span = to - a;
    const dur = Math.max(minT, span / speed);
    const n = Math.max(1, Math.ceil(Math.abs(span) / O.step));
    for (let k = 1; k <= n; k++) {
      const f = k / n;
      // from the height it is at to the target, rising over the party in between
      const ey = cy + (y - cy) * f + (O.y - Math.min(cy, y)) * Math.sin(Math.PI * f);
      const key: CinematicKey = { t: round(t + dur * f), eye: eyeAt(a + span * f, round(ey)), ease: k === n ? 'smooth' : 'linear' };
      if (k === n) {
        key.look = look;
        key.fov = fov;
      }
      keys.push(key);
    }
    t = round(t + dur);
    a = to;
    cy = y;
  };
  ordered.forEach((d, i) => {
    let to = d.a + O.lead;
    // two people at nearly the same angle (Jost and Soll): a short drift on, never a whole extra turn
    if (to <= a + 0.12 && to > a - 0.8) to = a + 0.12;
    while (to <= a) to += TAU;
    const head = { x: d.x, z: d.z, y: 1.45 };
    travel(to, O.dwellY, head, O.dwellFov, i === 0 ? O.intro : 1.4);
    spots.push({ who: d.who, i, t });
    // the dwell: drift a little further round, the lens stays on the double
    a += 0.05;
    t = round(t + (last && i === ordered.length - 1 ? O.hostDwell : dwell));
    keys.push({ t, eye: eyeAt(a, O.dwellY), look: head, fov: O.dwellFov, ease: 'linear' });
  });
  // the closing rise: a little further round, looking over the whole party
  travel(a + 0.6, O.y + 1.5, centreLook, O.fov, O.outro);
  const camSeconds = t;
  // the camera way ends a moment before the credits, so the cinematic ends on its own (not stopped by us)
  const seconds = Math.max(MIN_SECONDS, camSeconds + CAM_TAIL, lineCount * STRIP_SECONDS_PER_LINE);
  return { keys, encore: [], spots, camSeconds, seconds: Math.ceil(seconds * 100) / 100 };
}

/** Continue from the closing wide shot at a slow pace, dividing the moves at continuous poses. */
function scenicPasses(centre: XZ, final: CinematicKey, seconds: number): CinematicKey[][] {
  const eye = final.eye as { x: number; z: number; y: number };
  const origin = angleOf(centre, eye);
  const count = Math.ceil(seconds / CAM_MAX);
  const duration = round(seconds / count);
  const steps = Math.ceil(duration / 4);
  const pose = (t: number): CinematicKey => {
    const angle = origin + TAU * t / 80;
    return {
      t: 0,
      eye: { x: centre.x + Math.sin(angle) * ORBIT.r, z: centre.z + Math.cos(angle) * ORBIT.r, y: eye.y + 1.2 * (1 - Math.cos(angle - origin)) },
      look: final.look,
      fov: final.fov,
      ease: 'linear',
    };
  };
  return Array.from({ length: count }, (_, pass) => Array.from({ length: steps + 1 }, (_, step) => {
    const t = round(duration * step / steps);
    const key = pose(pass * duration + t);
    return { ...(pass === 0 && step === 0 ? final : key), t };
  }));
}
