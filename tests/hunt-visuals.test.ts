import { InstancedBufferGeometry, Mesh, PerspectiveCamera, ShaderMaterial } from 'three';
import { expect, it } from 'vitest';
import { makeMode } from '../src/systems/hunt/modes';
import type { PlayerSense } from '../src/systems/hunt/perception';
import { PackSim, type SimWorld } from '../src/systems/hunt/sim';
import { PackVisuals, type VisualInput } from '../src/systems/hunt/visuals';

const DT = 1 / 60;
const world: SimWorld = {
  heightAt: () => 300,
  surfaceAt: () => 'meadow',
  coverAt: () => 0,
  bounds: () => ({ x0: -3000, z0: -3000, x1: 3000, z1: 3000 }),
  collide: (x, z) => ({ x, z }),
};

function runChase(pikeur: boolean, ticksPerFrame: number, snap: boolean) {
  const player: PlayerSense = {
    x: 1150, y: 300, z: -1040, stance: 'stand', noise: 1, visibility: 1,
    lanternLit: true, speed: 6, flying: false,
  };
  const sim = new PackSim(world, null, {
    x: 1170, z: -1050, radius: 200, intensity: 1, hounds: 6, pikeur, seed: 11,
    mode: 'parforce', from: { x: 1150, z: -1026 }, target: { x: 1150, z: -1200 },
    headStart: 0, sight: 35, beacon: 65, gentle: false, rauhnacht: false,
  }, player, null, makeMode);
  const visuals = new PackVisuals();
  const camera = new PerspectiveCamera(52);
  const input: VisualInput = {
    agents: sim.agents, state: sim.state, dissolve: -1, time: 0, dt: 0, camera, viewportH: 360,
    hornGlow: pikeur ? 0.8 : 0, caught: null, reducedMotion: !snap, mist: 1, heightAt: world.heightAt, snap,
  };
  const meshes = visuals.object.children as Mesh[];
  let breathFrames = 0;
  let runningSpeed = 0;
  let ridingSpeed = 0;

  function frame(dt: number, caught: VisualInput['caught'] = null) {
    camera.position.set(player.x + 7, player.y + 1.3, player.z - 5);
    camera.lookAt(player.x, player.y + 1, player.z + 4);
    visuals.update({ ...input, state: sim.state, time: sim.time, dt, caught });
    visuals.object.updateMatrixWorld(true);
    for (const mesh of meshes) {
      if (!mesh.visible) continue;
      const material = mesh.material as ShaderMaterial;
      expect(mesh.matrixWorld.elements.every(Number.isFinite)).toBe(true);
      expect(mesh.scale.toArray().every((scale) => scale > 0 && scale < 10)).toBe(true);
      expect(material.opacity >= 0 && material.opacity <= 1).toBe(true);
      for (const [name, { value }] of Object.entries(material.uniforms)) {
        if (typeof value === 'number') expect(Number.isFinite(value), name).toBe(true);
        if (value?.isVector3 || value?.isColor) expect(value.toArray().every(Number.isFinite), name).toBe(true);
        if (value?.isColor) expect(value.toArray().every((c: number) => c >= 0), name).toBe(true);
      }
      const geo = mesh.geometry;
      if (!(geo instanceof InstancedBufferGeometry)) continue;
      const extra = geo.getAttribute('iExtra');
      const data = geo.getAttribute('iData');
      let hasBreath = false;
      for (let i = 0; i < geo.instanceCount; i++) {
        const size = data.getX(i);
        const strength = data.getY(i);
        const kind = extra?.getX(i);
        if (!(size > 0 && size < 25 && strength >= 0 && strength <= (extra ? 1 : 5))) {
          throw new Error(`Invalid pack sprite at ${sim.time.toFixed(3)}s: kind=${kind}, size=${size}, strength=${strength}`);
        }
        hasBreath ||= kind === 3;
      }
      for (const name of ['iPos', 'iData', 'iExtra']) {
        const attr = geo.getAttribute(name);
        if (attr && !attr.array.subarray(0, geo.instanceCount * attr.itemSize).every(Number.isFinite)) {
          throw new Error(`Non-finite pack attribute ${name} at ${sim.time.toFixed(3)}s`);
        }
      }
      if (hasBreath) breathFrames++;
    }
  }

  try {
    visuals.prewarm(input);
    for (let tick = 0; tick < 240; tick += ticksPerFrame) {
      for (let step = 0; step < ticksPerFrame; step++) {
        player.z -= player.speed * DT;
        sim.update(DT, player);
        runningSpeed = Math.max(runningSpeed, ...sim.hounds.map((hound) => hound.speed));
        if (pikeur) ridingSpeed = Math.max(ridingSpeed, sim.leader.speed);
      }
      frame(ticksPerFrame * DT);
      if (tick % 12 === 0) frame(0); // present a held pose, including when particles are alive
    }
    expect(runningSpeed).toBeGreaterThan(4);
    if (pikeur) expect(ridingSpeed).toBeGreaterThan(3);
    expect(breathFrames).toBeGreaterThan(0);
    frame(0, { t: 0.1 }); // delayed pairs in the caught effect may not subtract light
  } finally {
    visuals.dispose();
  }
}

it('keeps hound GPU inputs finite through the February chase at fixed steps', () => {
  runChase(false, 1, true);
});

it('keeps hound and Pikeur GPU inputs finite with two ticks between presentations', () => {
  runChase(true, 2, false);
});

it('keeps hound GPU inputs finite in a two-tick manual chase without the Pikeur', () => {
  runChase(false, 2, true);
});
