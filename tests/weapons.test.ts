import fs from 'node:fs';
import path from 'node:path';
import { Document, NodeIO, Primitive, type Root, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { beforeAll, describe, expect, it } from 'vitest';
import weapons from '../src/assets/manifests/weapons';

/**
 * The weapons track's budget (TASK-003, art/weapons/README.md): every packed weapon model stays
 * small enough to sit on a wall or in a hand anywhere in the game.
 */
const ROOT = path.resolve(__dirname, '../public/assets');
const models = weapons.filter((e) => e.kind === 'model');

let io: NodeIO;
beforeAll(async () => {
  await MeshoptDecoder.ready;
  io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
});

function countTriangles(root: Root): number {
  let triangles = 0;
  for (const mesh of root.listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      expect(primitive.getMode(), 'weapons use triangle primitives').toBe(Primitive.Mode.TRIANGLES);
      const vertices = primitive.getIndices() ?? primitive.getAttribute('POSITION');
      triangles += (vertices?.getCount() ?? 0) / 3;
    }
  }
  return triangles;
}

describe('weapons track: the TASK-003 budget', () => {
  it('has models', () => {
    expect(models.length).toBeGreaterThan(0);
  });

  it('counts indexed and non-indexed triangles together', () => {
    const doc = new Document();
    const indexed = doc.createPrimitive().setIndices(doc.createAccessor().setArray(new Uint16Array([0, 1, 2])));
    const positions = doc.createAccessor().setType('VEC3').setArray(new Float32Array(4999 * 3 * 3));
    const nonIndexed = doc.createPrimitive().setAttribute('POSITION', positions);
    doc.createMesh().addPrimitive(indexed).addPrimitive(nonIndexed);

    expect(countTriangles(doc.getRoot())).toBe(5000);
  });

  it('rejects non-triangle primitive modes', () => {
    const doc = new Document();
    doc.createMesh().addPrimitive(doc.createPrimitive().setMode(Primitive.Mode.TRIANGLE_STRIP));

    expect(() => countTriangles(doc.getRoot())).toThrow(/triangle primitives/);
  });

  it.each(models.map((e) => [e.id, e] as const))('%s: triangles, materials, textures, size, axes, origin', async (_id, e) => {
    const file = path.join(ROOT, e.url);
    expect(fs.statSync(file).size, 'packed GLB under 500 KB').toBeLessThan(500 * 1024);
    const doc = await io.read(file);
    const root = doc.getRoot();

    const scene = root.getDefaultScene() ?? root.listScenes()[0]!;
    const { min, max } = getBounds(scene);
    const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
    const long = Math.max(...size);
    // real size in metres, the business end along +Z (blade, spear head, muzzle), origin inside
    expect(long).toBeGreaterThan(0.3);
    expect(long).toBeLessThan(2.5);
    expect(size[2]).toBe(long);
    expect(max[2]).toBeGreaterThan(-min[2]);
    for (let a = 0; a < 3; a++) {
      expect(min[a]).toBeLessThan(0);
      expect(max[a]).toBeGreaterThan(0);
    }

    // 3,000 triangles; a long weapon (a spear, a rifle) up to 4,000
    const tris = countTriangles(root);
    expect(tris).toBeGreaterThan(0);
    expect(tris).toBeLessThanOrEqual(long > 1.2 ? 4000 : 3000);

    expect(root.listMaterials().length).toBeLessThanOrEqual(2);
    for (const t of root.listTextures()) {
      const [w, h] = t.getSize() ?? [0, 0];
      expect(Math.max(w, h), t.getName()).toBeLessThanOrEqual(1024);
      expect(t.getMimeType(), t.getName()).toBe('image/webp');
    }
    expect(root.listAnimations()).toHaveLength(0);
    expect(root.listSkins()).toHaveLength(0);
  });
});
