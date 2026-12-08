/**
 * The tour's first look (cue 'tour-shimmer', round twenty R20-2): when the visitor turns to where
 * the palace stood, its outline stands above the treeline for about three seconds and is gone.
 * Nobody in the group notices. FIKTION: a foreshadowing of the time shift, not a reconstruction.
 *
 * Round twenty-one: the outline is the palace's own silhouette, drawn from the footprint data the
 * 1789 palace is built on (public/data/palace/footprints.json: rings, base, eaves and ridge
 * heights of the buildings round the Ehrenhof), seen from the visitor's side: walls, hipped roofs,
 * a storey line. It used to be a hand-drawn front of three blocks that read as „three white boxes
 * over the trunks“. One pale plane far out on the bearing to the palace, lifted over the crowns,
 * drawn over the trees (no depth test: the distant tree cards would hide it), facing the visitor;
 * a soft glow and a faint fill (SHIMMER_FILL) under pale lines. It fades in and out softly;
 * reduced motion: no flicker; reduced flash caps its brightness.
 */
import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import type { GameContext } from '../../../core/context';
import type { Footprint } from '../../../data/types';
import { type Piece, clamp01, smooth } from './common';

/** Seconds: fade in, hold, fade out. */
export const SHIMMER = { rise: 0.9, hold: 1.4, fall: 1.0 } as const;
/** Opacity of the silhouette's fill under its lines. */
export const SHIMMER_FILL = 0.14;
const DIST = 260;
const WIDTH = 240;
/** Degrees above the horizon: over the crowns at the car park. */
const LIFT_DEG = 15;
/** Buildings whose centre lies within this many metres of the cue point make up the palace (the corps de logis, its wings and the Ehrenhof pavilions; not the gardens' round pavilions). */
export const PALACE_R = 90;
/** The silhouette is seen from this far out on the visitor's bearing, a little below the palace's floor. */
const EYE_D = 700;
const EYE_BELOW = 5;
/** Ridge ring: the eaves ring shrunk towards its centre by this factor (a hipped roof). */
const RIDGE_K = 0.5;

type UV = [number, number];
export interface Silhouette {
  /** Filled faces (walls and roofs), in [0, 1]² with v up. */
  faces: UV[][];
  /** Lines on the walls that face the visitor: eaves, a storey line, the corners. */
  lines: [UV, UV][];
  /** Width / height of the bounds. */
  aspect: number;
}

/**
 * The palace as seen from `from` (x, z; the visitor), projected onto a plane: every footprint
 * centred within PALACE_R of `centre` (no garden walls), walls from base to eaves, a hipped roof to the
 * ridge. Pure (exported for the unit test).
 */
export function palaceSilhouette(buildings: readonly Footprint[], centre: { x: number; z: number }, from: { x: number; z: number }): Silhouette | null {
  const centreOf = (b: Footprint) => ({ x: b.ring.reduce((n, p) => n + p[0], 0) / b.ring.length, z: b.ring.reduce((n, p) => n + p[1], 0) / b.ring.length });
  const parts = buildings.filter((b) => b.cls !== 'WALL' && b.cls !== 'GARD' && b.ring.length >= 3 && b.base_h !== null && b.eaves_h !== null &&
    Math.hypot(centreOf(b).x - centre.x, centreOf(b).z - centre.z) <= PALACE_R);
  if (!parts.length) return null;
  let fx = centre.x - from.x;
  let fz = centre.z - from.z;
  const fl = Math.hypot(fx, fz) || 1;
  fx /= fl;
  fz /= fl;
  const floor = Math.min(...parts.map((b) => b.base_h!));
  const eye = { x: centre.x - fx * EYE_D, y: floor - EYE_BELOW, z: centre.z - fz * EYE_D };
  // right of the view: forward (fx, fz) turned clockwise seen from above
  const rx = -fz;
  const rz = fx;
  const proj = (x: number, y: number, z: number): UV => {
    const dx = x - eye.x;
    const dz = z - eye.z;
    const depth = Math.max(1, dx * fx + dz * fz);
    return [(dx * rx + dz * rz) / depth, (y - eye.y) / depth];
  };
  const faces: UV[][] = [];
  const lines: [UV, UV][] = [];
  for (const b of parts) {
    const base = b.base_h!;
    const eaves = b.eaves_h!;
    const ridge = Math.max(eaves, b.ridge_h ?? eaves);
    const cx = b.ring.reduce((n, p) => n + p[0], 0) / b.ring.length;
    const cz = b.ring.reduce((n, p) => n + p[1], 0) / b.ring.length;
    const n = b.ring.length;
    const at = (i: number, y: number, k = 1): UV => {
      const [x, z] = b.ring[i % n]!;
      return proj(cx + (x - cx) * k, y, cz + (z - cz) * k);
    };
    const mid = base + (eaves - base) * 0.5;
    // outward normals need the ring's turn (shoelace on x / z)
    let area = 0;
    for (let i = 0; i < n; i++) {
      const [ax, az] = b.ring[i]!;
      const [bx, bz] = b.ring[(i + 1) % n]!;
      area += ax * bz - bx * az;
    }
    const turn = area >= 0 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      faces.push([at(i, base), at(i + 1, base), at(i + 1, eaves), at(i, eaves)]);
      faces.push([at(i, eaves), at(i + 1, eaves), at(i + 1, ridge, RIDGE_K), at(i, ridge, RIDGE_K)]);
      // lines only on the walls that face the visitor: eaves, a storey line, the corners
      const [ax, az] = b.ring[i]!;
      const [bx, bz] = b.ring[(i + 1) % n]!;
      const nx = (bz - az) * turn;
      const nz = -(bx - ax) * turn;
      if (nx * (eye.x - (ax + bx) / 2) + nz * (eye.z - (az + bz) / 2) <= 0) continue;
      lines.push([at(i, eaves), at(i + 1, eaves)], [at(i, mid), at(i + 1, mid)]);
      if (n <= 8) lines.push([at(i, base), at(i, eaves)], [at(i + 1, base), at(i + 1, eaves)]);
    }
    faces.push(Array.from({ length: n }, (_, i) => at(i, ridge, RIDGE_K)));
  }
  let u0 = Infinity;
  let u1 = -Infinity;
  let v0 = Infinity;
  let v1 = -Infinity;
  for (const f of faces) for (const [u, v] of f) {
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  const w = u1 - u0 || 1;
  const h = v1 - v0 || 1;
  const norm = ([u, v]: UV): UV => [(u - u0) / w, (v - v0) / h];
  return { faces: faces.map((f) => f.map(norm)), lines: lines.map(([a, b]) => [norm(a), norm(b)] as [UV, UV]), aspect: w / h };
}

/** Opacity over time (0 … 1), without the flicker. Exported for the unit test. */
export function shimmerLevel(t: number): number {
  if (t <= 0) return 0;
  if (t < SHIMMER.rise) return smooth(t / SHIMMER.rise);
  if (t < SHIMMER.rise + SHIMMER.hold) return 1;
  return 1 - smooth((t - SHIMMER.rise - SHIMMER.hold) / SHIMMER.fall);
}

export const SHIMMER_SECONDS = SHIMMER.rise + SHIMMER.hold + SHIMMER.fall;

/** The silhouette on a canvas: a soft glow, a faint fill, pale lines (`pad` px round it for the glow). */
function drawSilhouette(c: CanvasRenderingContext2D, sil: Silhouette, w: number, h: number, pad: number): void {
  c.clearRect(0, 0, w, h);
  const iw = w - pad * 2;
  const ih = h - pad * 2;
  const xy = ([u, v]: UV): [number, number] => [pad + u * iw, pad + (1 - v) * ih];
  // the body: one union of all faces, a glow round it and a faint fill inside
  const mask = document.createElement('canvas');
  mask.width = w;
  mask.height = h;
  const m = mask.getContext('2d');
  if (m) {
    m.fillStyle = 'rgba(255, 244, 214, 1)';
    for (const f of sil.faces) {
      m.beginPath();
      f.forEach((p, i) => (i ? m.lineTo(...xy(p)) : m.moveTo(...xy(p))));
      m.closePath();
      m.fill();
    }
    c.save();
    c.shadowColor = 'rgba(255, 236, 190, 0.9)';
    c.shadowBlur = 18;
    c.globalAlpha = SHIMMER_FILL;
    c.drawImage(mask, 0, 0);
    c.restore();
    // the outline of the whole: the body stamped a little out in eight directions, minus itself
    const ring = document.createElement('canvas');
    ring.width = w;
    ring.height = h;
    const r = ring.getContext('2d');
    if (r) {
      for (let k = 0; k < 8; k++) r.drawImage(mask, Math.cos((k * Math.PI) / 4) * 2.5, Math.sin((k * Math.PI) / 4) * 2.5);
      r.globalCompositeOperation = 'destination-out';
      r.drawImage(mask, 0, 0);
      c.save();
      c.shadowColor = 'rgba(255, 236, 190, 1)';
      c.shadowBlur = 10;
      c.globalAlpha = 0.95;
      c.drawImage(ring, 0, 0);
      c.restore();
    }
  }
  c.strokeStyle = 'rgba(255, 248, 226, 0.55)';
  c.shadowColor = 'rgba(255, 236, 190, 1)';
  c.shadowBlur = 6;
  c.lineWidth = 1.6;
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.beginPath();
  for (const [a, b] of sil.lines) {
    c.moveTo(...xy(a));
    c.lineTo(...xy(b));
  }
  c.stroke();
}

export class TourShimmerPiece implements Piece {
  readonly id = 'tour-shimmer';
  done = false;
  private t = 0;
  private readonly mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly texture: CanvasTexture;

  constructor(
    private readonly ctx: GameContext,
    x: number,
    z: number,
  ) {
    const p = ctx.player.position;
    const sil = palaceSilhouette(ctx.data?.footprints?.buildings ?? [], { x, z }, { x: p.x, z: p.z });
    const aspect = sil ? Math.max(2.5, Math.min(10, sil.aspect)) : 5;
    const canvas = document.createElement('canvas');
    const pad = 24;
    canvas.width = 1024;
    canvas.height = Math.round((canvas.width - pad * 2) / aspect) + pad * 2;
    const c = canvas.getContext('2d');
    if (c && sil) drawSilhouette(c, sil, canvas.width, canvas.height, pad);
    this.texture = new CanvasTexture(canvas);
    const mat = new MeshBasicMaterial({ map: this.texture, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false });
    this.mesh = new Mesh(new PlaneGeometry(WIDTH, (WIDTH * canvas.height) / canvas.width), mat);
    this.mesh.renderOrder = 900;
    this.mesh.frustumCulled = false;
    const dx = x - p.x;
    const dz = z - p.z;
    const len = Math.hypot(dx, dz) || 1;
    this.mesh.position.set(p.x + (dx / len) * DIST, p.y + 1.6 + Math.tan((LIFT_DEG * Math.PI) / 180) * DIST, p.z + (dz / len) * DIST);
    // the plane's front (+z) turns to the visitor
    this.mesh.rotation.y = Math.atan2(-dx, -dz);
    ctx.scene.add(this.mesh);
  }

  frame(dt: number): void {
    this.t += dt;
    const st = this.ctx.settings.state;
    const flicker = st.reducedMotion ? 1 : 0.9 + 0.1 * Math.sin(this.t * 17) * Math.sin(this.t * 5.3);
    this.mesh.material.opacity = clamp01(shimmerLevel(this.t) * flicker) * (st.reducedFlash ? 0.6 : 0.92);
    if (this.t >= SHIMMER_SECONDS) this.done = true;
  }

  end(): void {
    this.done = true;
  }

  dispose(): void {
    this.ctx.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.texture.dispose();
  }
}
