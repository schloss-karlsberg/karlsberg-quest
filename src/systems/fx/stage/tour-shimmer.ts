/**
 * The tour's first look (cue 'tour-shimmer', round twenty R20-2): when the visitor turns to where
 * the palace stood, its outline stands above the treeline for about three seconds and is gone.
 * Nobody in the group notices. FIKTION: a foreshadowing of the time shift, not a reconstruction;
 * the outline is a plain long front with a raised middle block, drawn by hand on a canvas.
 *
 * One pale plane far out on the bearing to the palace, drawn over the trees (no depth test: the
 * distant tree cards would hide it), facing the visitor. Strokes carry it; the fill stays faint
 * (SHIMMER_FILL), so it reads as an outline seen through the trunks and not as three white boxes
 * over them (review of round twenty, hand play at low quality). Reduced motion: a steady fade in and out without the flicker; reduced flash
 * caps its brightness.
 */
import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import type { GameContext } from '../../../core/context';
import { type Piece, clamp01, smooth } from './common';

/** Seconds: fade in, hold, fade out. */
export const SHIMMER = { rise: 0.7, hold: 1.7, fall: 0.8 } as const;
/** Opacity of the blocks' fill under the strokes. */
export const SHIMMER_FILL = 0.14;
const DIST = 260;
const WIDTH = 210;
const HEIGHT = 42;
/** Degrees above the horizon: over the crowns at the car park. */
const LIFT_DEG = 15;

/** Opacity over time (0 … 1), without the flicker. Exported for the unit test. */
export function shimmerLevel(t: number): number {
  if (t <= 0) return 0;
  if (t < SHIMMER.rise) return smooth(t / SHIMMER.rise);
  if (t < SHIMMER.rise + SHIMMER.hold) return 1;
  return 1 - smooth((t - SHIMMER.rise - SHIMMER.hold) / SHIMMER.fall);
}

export const SHIMMER_SECONDS = SHIMMER.rise + SHIMMER.hold + SHIMMER.fall;

/** A long palace front in pale strokes: wings, a raised middle block, a mansard roof, window rows. */
function drawOutline(c: CanvasRenderingContext2D, w: number, h: number): void {
  c.clearRect(0, 0, w, h);
  c.strokeStyle = 'rgba(255, 248, 226, 1)';
  c.fillStyle = `rgba(255, 244, 214, ${SHIMMER_FILL})`;
  c.shadowColor = 'rgba(255, 236, 190, 1)';
  c.shadowBlur = 14;
  c.lineWidth = 4;
  c.lineJoin = 'round';
  const base = h * 0.9;
  const block = (x0: number, x1: number, wall: number, roof: number): void => {
    const inset = (x1 - x0) * 0.035;
    c.beginPath();
    c.moveTo(x0, base);
    c.lineTo(x0, base - wall);
    c.lineTo(x0 + inset, base - wall - roof);
    c.lineTo(x1 - inset, base - wall - roof);
    c.lineTo(x1, base - wall);
    c.lineTo(x1, base);
    c.closePath();
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(x0, base - wall);
    c.lineTo(x1, base - wall);
    c.stroke();
  };
  block(w * 0.04, w * 0.38, h * 0.36, h * 0.14);
  block(w * 0.62, w * 0.96, h * 0.36, h * 0.14);
  block(w * 0.36, w * 0.64, h * 0.5, h * 0.2);
  // windows: two rows of short strokes
  c.shadowBlur = 5;
  c.lineWidth = 2.6;
  for (const [x0, x1, top] of [[0.05, 0.37, 0.36], [0.63, 0.95, 0.36], [0.37, 0.63, 0.5]] as const) {
    const n = Math.round((x1 - x0) * 46);
    for (let row = 0; row < 2; row++) {
      const y = base - h * top * (row === 0 ? 0.32 : 0.72);
      for (let i = 0; i < n; i++) {
        const x = w * (x0 + ((i + 0.5) / n) * (x1 - x0));
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x, y - h * 0.07);
        c.stroke();
      }
    }
  }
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
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 204;
    const c = canvas.getContext('2d');
    if (c) drawOutline(c, canvas.width, canvas.height);
    this.texture = new CanvasTexture(canvas);
    const mat = new MeshBasicMaterial({ map: this.texture, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false });
    this.mesh = new Mesh(new PlaneGeometry(WIDTH, HEIGHT), mat);
    this.mesh.renderOrder = 900;
    this.mesh.frustumCulled = false;
    const p = ctx.player.position;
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
    const flicker = st.reducedMotion ? 1 : 0.82 + 0.18 * Math.sin(this.t * 23) * Math.sin(this.t * 7.3);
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
