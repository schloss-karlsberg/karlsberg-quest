import { describe, expect, it } from 'vitest';
import { STAND } from '../src/systems/hunt/modes';
import { STAND_BOUNDARY, standBoundaryGeometry, standCorners, standCurbGeometry } from '../src/systems/hunt/standBoundary';

// Die Enge as the K1 story sets it up: target (1810, 274), the pack coming from (1812, 300)
const center = { x: 1810, z: 274 };
const d = Math.hypot(1810 - 1812, 274 - 300);
const out = { x: (1810 - 1812) / d, z: (274 - 300) / d };
const rect = { center, out, ahead: STAND.ahead, behind: STAND.behind, side: STAND.side };
// a slope with ripples, steeper than the real hillside
const ground = (x: number, z: number) => 0.18 * (z - 274) + 0.6 * Math.sin(x * 0.9) + 0.4 * Math.cos(z * 1.3);

describe('Die Enge outline', () => {
  const { positions, indices } = standBoundaryGeometry(rect, ground);
  const vertex = (i: number) => ({ x: positions[i * 3]!, y: positions[i * 3 + 1]!, z: positions[i * 3 + 2]! });

  it('follows the ground along every segment within a small tolerance', () => {
    let worst = 0;
    let lowest = Infinity;
    for (let t = 0; t < indices.length; t += 3) {
      const tri = [vertex(indices[t]!), vertex(indices[t + 1]!), vertex(indices[t + 2]!)];
      // sample inside each triangle (edges and centre)
      for (const [u, v] of [[1 / 3, 1 / 3], [0.5, 0], [0, 0.5], [0.5, 0.5], [0.1, 0.1]] as const) {
        const w = 1 - u - v;
        const x = tri[0]!.x * w + tri[1]!.x * u + tri[2]!.x * v;
        const y = tri[0]!.y * w + tri[1]!.y * u + tri[2]!.y * v;
        const z = tri[0]!.z * w + tri[1]!.z * u + tri[2]!.z * v;
        const gap = y - ground(x, z);
        worst = Math.max(worst, gap);
        lowest = Math.min(lowest, gap);
      }
    }
    // never under the turf (it would vanish on the slope), never floating
    expect(lowest).toBeGreaterThan(-0.08);
    expect(worst).toBeLessThan(STAND_BOUNDARY.lift + 0.4);
  });

  it('is a wide ribbon centred on the bite rule’s own rectangle and closed at the corners', () => {
    expect(STAND_BOUNDARY.width).toBeGreaterThanOrEqual(0.4);
    const corners = standCorners(rect);
    const right = { x: -out.z, z: out.x };
    for (const c of corners) {
      const along = (c.x - center.x) * out.x + (c.z - center.z) * out.z;
      const lat = (c.x - center.x) * right.x + (c.z - center.z) * right.z;
      expect([STAND.ahead, -STAND.behind]).toContainEqual(expect.closeTo(along, 6));
      expect(Math.abs(lat)).toBeCloseTo(STAND.side, 6);
      // some ribbon vertex lies within half a width of each corner on both sides
      let near = Infinity;
      for (let i = 0; i < positions.length / 3; i++) near = Math.min(near, Math.hypot(vertex(i).x - c.x, vertex(i).z - c.z));
      expect(near).toBeLessThanOrEqual(STAND_BOUNDARY.width * 0.75);
    }
    // samples every half metre: the 22 m and 15 m edges have many points, not just their corners
    expect(positions.length / 3).toBeGreaterThan(2 * (2 * 22 + 2 * 15) / STAND_BOUNDARY.step);
  });
});

describe('Die Enge curb', () => {
  it('stands upright on the rule’s edge with its foot on the ground', () => {
    const { positions } = standCurbGeometry(rect, ground);
    expect(positions.length / 3).toBeGreaterThan(2 * (2 * 22 + 2 * 15) / STAND_BOUNDARY.step);
    for (let i = 0; i < positions.length / 3; i += 2) {
      const foot = { x: positions[i * 3]!, y: positions[i * 3 + 1]!, z: positions[i * 3 + 2]! };
      const top = { x: positions[i * 3 + 3]!, y: positions[i * 3 + 4]!, z: positions[i * 3 + 5]! };
      expect(Math.abs(foot.y - ground(foot.x, foot.z))).toBeLessThan(0.1);
      expect(top.y - foot.y).toBeCloseTo(STAND_BOUNDARY.curb, 6);
      expect(Math.hypot(top.x - foot.x, top.z - foot.z)).toBeLessThan(1e-6);
    }
  });
});
