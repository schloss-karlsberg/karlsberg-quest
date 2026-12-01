import type { MeshStandardMaterial } from 'three';
import { LENS_FADE } from '../npc/look';

/** Shared opacity steps for authored bodies, with eight fades between 20% and fully solid. */
export const LENS_BANDS = 8;
export function lensBand(alpha: number): number {
  return Math.round((alpha - LENS_FADE.ghost) * LENS_BANDS / (1 - LENS_FADE.ghost));
}

export function lensOpacity(band: number): number {
  return LENS_FADE.ghost + (1 - LENS_FADE.ghost) * band / LENS_BANDS;
}

/** Patch a people material once at creation. Its ordinary draw owns the hash; the sun keeps the solid silhouette. */
export function patchPeopleLens(material: MeshStandardMaterial): void {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <alphahash_fragment>',
      'if (uShadowPass < 0.5) {\n#include <alphahash_fragment>\n}',
    );
  };
  material.customProgramCacheKey = () => `${key()}|people-lens`;
}

export function setPeopleOpacity(material: MeshStandardMaterial, alpha: number): void {
  material.opacity = alpha;
  const hashed = alpha < 1;
  if (material.alphaHash !== hashed) {
    material.alphaHash = hashed;
    material.needsUpdate = true;
  }
}
