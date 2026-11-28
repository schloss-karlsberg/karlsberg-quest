import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTTextureWebP } from '@gltf-transform/extensions';
import { expect, it } from 'vitest';

const REPO = path.resolve(__dirname, '..');
// An 8×4 synthetic gradient encoded as lossless WebP (no encoder needed to build the GLB).
const webp = Buffer.from('UklGRi4AAABXRUJQVlA4TCEAAAAvB8AAALmM6H/sCh/1739AQdoGTGXPP1fCEYAiJkDgeQMA', 'base64');
const cwebpProbe = spawnSync('cwebp', ['-version']);
const cwebpMissing = (cwebpProbe.error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT';

async function packFixture(maxSize: number, withoutCwebp = false) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kq-pack-test-'));
  try {
    const io = new NodeIO().registerExtensions([EXTTextureWebP]);
    const doc = new Document();
    doc.createExtension(EXTTextureWebP).setRequired(true);
    doc.createBuffer();
    const texture = doc.createTexture().setImage(webp).setMimeType('image/webp');
    const material = doc.createMaterial().setBaseColorTexture(texture);
    const positions = doc.createAccessor().setType('VEC3').setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]));
    const uvs = doc.createAccessor().setType('VEC2').setArray(new Float32Array([0, 0, 1, 0, 0, 1]));
    const primitive = doc.createPrimitive().setAttribute('POSITION', positions).setAttribute('TEXCOORD_0', uvs).setMaterial(material);
    const mesh = doc.createMesh().addPrimitive(primitive);
    doc.createScene().addChild(doc.createNode().setMesh(mesh));

    const input = path.join(tmp, 'in.glb');
    const output = path.join(tmp, 'out.glb');
    await io.write(input, doc);
    execFileSync(process.execPath, [
      '--import', 'tsx', 'scripts/assets/pack-gltf.ts', input, output, '--no-meshopt', '--tex', String(maxSize),
    ], {
      cwd: REPO,
      env: { ...process.env, TMPDIR: tmp, TEMP: tmp, TMP: tmp, PATH: withoutCwebp ? tmp : process.env.PATH },
      stdio: 'pipe',
    });

    const textures = (await io.read(output)).getRoot().listTextures();
    expect(textures).toHaveLength(1);
    expect(textures[0]!.getMimeType()).toBe('image/webp');
    return textures[0]!;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

it('packs a WebP at the size limit byte-for-byte without cwebp', async () => {
  const packed = await packFixture(8, true);
  expect(packed.getSize()).toEqual([8, 4]);
  expect(packed.getImage()).toEqual(new Uint8Array(webp));
});

it.skipIf(cwebpMissing)('resizes an oversized WebP and preserves its aspect ratio (requires cwebp)', async () => {
  const packed = await packFixture(4);
  expect(packed.getSize()).toEqual([4, 2]);
});
