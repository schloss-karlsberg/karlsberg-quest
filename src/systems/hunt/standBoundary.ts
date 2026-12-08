/**
 * The amber ground outline of the K1 stand („Die Enge“): the same rectangle the pack's bite rule
 * uses (`STAND.ahead` / `behind` / `side` round the centre, along `out`). Round 24b found the first
 * outline 0.2 m wide, heights sampled at too few points and hidden by grass at q=low, so it is a
 * ribbon draped over the terrain every half metre along each edge, wide enough to read from 10 m,
 * and its material is pulled a little towards the camera so grass blades do not hide it (hills and
 * bodies still do). It stays steady: no pulse.
 */
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial } from 'three';

export interface StandRect {
  center: { x: number; z: number };
  /** Unit vector from the pack's side towards the way out. */
  out: { x: number; z: number };
  ahead: number;
  behind: number;
  side: number;
}

export const STAND_BOUNDARY = {
  /** Ribbon width (m), centred on the rule's edge. */
  width: 0.7,
  /** Height above the higher of the ground under its two rims (m). */
  lift: 0.15,
  /**
   * A low upright band on the rule's edge (m): seen from 10 m at 640×360 a flat ribbon is under a
   * pixel tall and breaks into dashes; the curb stands up into view.
   */
  curb: 0.3,
  /** Longest step between draped samples along an edge (m). */
  step: 0.5,
  /** View-space pull towards the camera (m): beats a grass blade, not a hound or a hill. */
  pull: 1.5,
  color: 0xffb347,
  opacity: 0.9,
} as const;

/** The rectangle's corners in order (world x/z). */
export function standCorners(r: StandRect): { x: number; z: number }[] {
  const right = { x: -r.out.z, z: r.out.x };
  const at = (along: number, lat: number) => ({
    x: r.center.x + along * r.out.x + lat * right.x,
    z: r.center.z + along * r.out.z + lat * right.z,
  });
  return [at(r.ahead, -r.side), at(r.ahead, r.side), at(-r.behind, r.side), at(-r.behind, -r.side)];
}

/**
 * Ribbon vertices (x, y, z per vertex; pairs of inner / outer rim) and triangle indices draped over
 * `heightAt` along every edge of the rectangle.
 */
export function standBoundaryGeometry(r: StandRect, heightAt: (x: number, z: number) => number, o: { width?: number; lift?: number; step?: number } = {}): { positions: Float32Array; indices: Uint32Array } {
  const width = o.width ?? STAND_BOUNDARY.width;
  const lift = o.lift ?? STAND_BOUNDARY.lift;
  const step = o.step ?? STAND_BOUNDARY.step;
  const corners = standCorners(r);
  const cx = r.center.x;
  const cz = r.center.z;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let e = 0; e < 4; e++) {
    const a = corners[e]!;
    const b = corners[(e + 1) % 4]!;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.ceil(len / step));
    // the edge's outward normal (away from the centre)
    let nx = -(b.z - a.z) / len;
    let nz = (b.x - a.x) / len;
    const mx = (a.x + b.x) / 2 - cx;
    const mz = (a.z + b.z) / 2 - cz;
    if (nx * mx + nz * mz < 0) {
      nx = -nx;
      nz = -nz;
    }
    // extend each edge by half the width so the corners close
    const ux = (b.x - a.x) / len;
    const uz = (b.z - a.z) / len;
    const base = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const s = -width / 2 + t * (len + width);
      const x = a.x + ux * s;
      const z = a.z + uz * s;
      const ix = x - nx * (width / 2);
      const iz = z - nz * (width / 2);
      const ox = x + nx * (width / 2);
      const oz = z + nz * (width / 2);
      const y = Math.max(heightAt(ix, iz), heightAt(ox, oz), heightAt(x, z)) + lift;
      pos.push(ix, y, iz, ox, y, oz);
      if (i > 0) {
        const p = base + (i - 1) * 2;
        idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2);
      }
    }
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

/**
 * The upright curb on the rule's edge: pairs of foot / top vertices, the foot draped like the
 * ribbon, the top `curb` m above it.
 */
export function standCurbGeometry(r: StandRect, heightAt: (x: number, z: number) => number, o: { curb?: number; lift?: number; step?: number } = {}): { positions: Float32Array; indices: Uint32Array } {
  const curb = o.curb ?? STAND_BOUNDARY.curb;
  const lift = o.lift ?? STAND_BOUNDARY.lift;
  const step = o.step ?? STAND_BOUNDARY.step;
  const corners = standCorners(r);
  const pos: number[] = [];
  const idx: number[] = [];
  for (let e = 0; e < 4; e++) {
    const a = corners[e]!;
    const b = corners[(e + 1) % 4]!;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step));
    const base = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const x = a.x + (b.x - a.x) * (i / n);
      const z = a.z + (b.z - a.z) * (i / n);
      const y = heightAt(x, z) + lift * 0.5;
      pos.push(x, y, z, x, y + curb, z);
      if (i > 0) {
        const p = base + (i - 1) * 2;
        idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2);
      }
    }
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

/** The outline mesh: a steady amber ribbon and curb that grass does not hide. */
export function makeStandBoundary(r: StandRect, heightAt: (x: number, z: number) => number): Mesh<BufferGeometry, MeshBasicMaterial> {
  const ribbon = standBoundaryGeometry(r, heightAt);
  const curb = standCurbGeometry(r, heightAt);
  const offset = ribbon.positions.length / 3;
  const positions = new Float32Array(ribbon.positions.length + curb.positions.length);
  positions.set(ribbon.positions);
  positions.set(curb.positions, ribbon.positions.length);
  const indices = new Uint32Array(ribbon.indices.length + curb.indices.length);
  indices.set(ribbon.indices);
  indices.set(curb.indices.map((i) => i + offset), ribbon.indices.length);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();
  const material = new MeshBasicMaterial({ color: STAND_BOUNDARY.color, transparent: true, opacity: STAND_BOUNDARY.opacity, depthWrite: false, side: DoubleSide, fog: false });
  material.onBeforeCompile = (shader) => {
    // same pixel, nearer depth: slide the vertex along its view ray towards the camera
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      mvPosition.xyz *= max(0.0, 1.0 - ${STAND_BOUNDARY.pull.toFixed(2)} / max(length(mvPosition.xyz), 1.0));
      gl_Position = projectionMatrix * mvPosition;`);
  };
  const mesh = new Mesh(geometry, material);
  mesh.name = 'hunt-stand-boundary';
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  return mesh;
}
