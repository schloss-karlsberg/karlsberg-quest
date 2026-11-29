import fs from 'node:fs';
import path from 'node:path';
import { type NodeIO, getBounds } from '@gltf-transform/core';
import { beforeAll, describe, expect, it } from 'vitest';
import treasures from '../src/assets/manifests/treasures';
import { countTriangles, glbReader } from './glb-fixture';

/**
 * The treasures track's budget (TASK-004, art/treasures/README.md). A small object (the walking
 * stick, a pipe, a box) has at most 3,000 triangles, one material, WebP textures of at most
 * 1024 px and stays under 500 KB. The stove and frame budgets of TASK-004 join with the first
 * such model.
 */
const ROOT = path.resolve(__dirname, '../public/assets');
const models = treasures.filter((e) => e.kind === 'model');
const EPS = 1e-3; // quantized positions

let io: NodeIO;
beforeAll(async () => {
  io = await glbReader();
});

async function load(url: string) {
  const root = (await io.read(path.join(ROOT, url))).getRoot();
  const { min, max } = getBounds(root.getDefaultScene() ?? root.listScenes()[0]!);
  return { root, min, max, size: [0, 1, 2].map((a) => max[a]! - min[a]!) };
}

describe('treasures track: the TASK-004 budget', () => {
  it('has models', () => {
    expect(models.length).toBeGreaterThan(0);
  });

  it.each(models.map((e) => [e.id, e] as const))('%s: triangles, material, textures, size, origin', async (_id, e) => {
    expect(fs.statSync(path.join(ROOT, e.url)).size, 'packed GLB under 500 KB').toBeLessThan(500 * 1024);
    const { root, min, max, size } = await load(e.url);

    // real size in metres, +Y up; the origin inside the footprint, at the base or higher up (a grip)
    expect(Math.max(...size)).toBeGreaterThan(0.02);
    expect(Math.max(...size)).toBeLessThan(3);
    for (let a = 0; a < 3; a++) {
      expect(min[a]).toBeLessThanOrEqual(EPS);
      expect(max[a]).toBeGreaterThanOrEqual(-EPS);
    }
    expect(max[1]).toBeGreaterThan(0);

    const tris = countTriangles(root);
    expect(tris).toBeGreaterThan(0);
    expect(tris).toBeLessThanOrEqual(3000);
    expect(root.listMaterials()).toHaveLength(1);
    for (const t of root.listTextures()) {
      const [w, h] = t.getSize() ?? [0, 0];
      expect(Math.max(w, h), t.getName()).toBeLessThanOrEqual(1024);
      expect(t.getMimeType(), t.getName()).toBe('image/webp');
    }
    expect(root.listAnimations()).toHaveLength(0);
    expect(root.listSkins()).toHaveLength(0);
  });

  it('the walking stick stands along +Y, knob up, the origin in the knob on the shaft axis', async () => {
    const stick = treasures.find((e) => e.id === 'treasures.spazierstock')!;
    const { min, max, size } = await load(stick.url);
    expect(size[1]).toBeCloseTo(0.902, 2); // Schatzkammer no. 1130: 90.2 cm
    expect(size[0]).toBeLessThan(0.04);
    expect(size[2]).toBeLessThan(0.04);
    expect(max[1]).toBeGreaterThan(0.015); // the top of the knob, a little above the hand
    expect(max[1]).toBeLessThan(0.04);
    expect(Math.abs(max[0] + min[0])).toBeLessThan(0.002);
    expect(Math.abs(max[2] + min[2])).toBeLessThan(0.002);
  });
});
