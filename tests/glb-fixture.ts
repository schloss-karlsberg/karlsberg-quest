import { NodeIO, Primitive, type Root } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

/**
 * Reading packed GLBs (meshopt geometry, WebP textures) for the art budget tests
 * (tests/weapons.test.ts, tests/treasures.test.ts).
 */
export async function glbReader(): Promise<NodeIO> {
  await MeshoptDecoder.ready;
  return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
}

/** Triangles in every mesh, indexed or not; any other primitive mode throws. */
export function countTriangles(root: Root): number {
  let triangles = 0;
  for (const mesh of root.listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      if (primitive.getMode() !== Primitive.Mode.TRIANGLES) {
        throw new Error(`${mesh.getName() || 'a mesh'}: the art budget counts triangle primitives only`);
      }
      const vertices = primitive.getIndices() ?? primitive.getAttribute('POSITION');
      triangles += (vertices?.getCount() ?? 0) / 3;
    }
  }
  return triangles;
}
