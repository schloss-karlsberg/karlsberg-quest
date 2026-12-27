import { PerspectiveCamera, Vector3, Vector4 } from 'three';
import { describe, expect, it } from 'vitest';
import { BOOM_MIN, CameraRig, type CameraHints, type CameraWorld, CRANE_MAX, FIGHT_PIN_FAR, INDOOR_BOOM, ZOOM_MAX, ZOOM_MIN, frameTilt, twoShot } from '../src/player/camera';
import { CharacterFade, FADE_BOUNDS_DEFAULT, FADE_BOUNDS_RANGE, FADE_FIGHT_FLOOR, FADE_INSIDE_EDGE, FADE_NEAR_MIN, FADE_TARGET, SEE_CONE, SEE_HALF, SEE_HALF_FIGHT, applySeeThrough, characterFadeWant, plausibleFadeBounds, seeAmount } from '../src/player/seeThrough';
import { FootprintCollider } from '../src/world/collision';
import { clamp01, dirXZ, finite3, finiteOr, loop01, ribbonStep, safeDt, turnToward, usablePos } from '../src/player/guards';
import { lensVis } from '../src/systems/combat/visuals';
import { DEFAULT_BINDINGS, REBINDABLE } from '../src/player/input';
import { pickTarget, type TargetCandidate } from '../src/systems/combat/targeting';

const flat: CameraWorld = { heightAt: () => 0, blocked: () => false };
const noHints = (): CameraHints => ({ fight: [], focus: null, boss: 0 });
const input = (o: Partial<Parameters<CameraRig['update']>[1]> = {}) => ({ x: 0, y: 0, z: 0, eye: 1.65, yaw: 0, pitch: 0, dt: 1 / 60, reducedMotion: false, flying: false, ...o });

function settle(rig: CameraRig, cam: PerspectiveCamera, w: CameraWorld, o = input(), h = noHints(), n = 240): void {
  for (let i = 0; i < n; i++) rig.update(cam, o, w, h);
}

describe('third-person camera rig', () => {
  it('first person puts the camera at the eye', () => {
    const rig = new CameraRig();
    rig.mode = 'first';
    const cam = new PerspectiveCamera();
    expect(rig.update(cam, input({ x: 3, z: 4 }), flat, noHints())).toBe(false);
    expect(cam.position.toArray()).toEqual([3, 1.65, 4]);
    expect(rig.thirdPerson).toBe(false);
  });

  it('the spirit view is always first person', () => {
    const rig = new CameraRig();
    const cam = new PerspectiveCamera();
    expect(rig.update(cam, input({ flying: true }), flat, noHints())).toBe(false);
  });

  it('over the shoulder: behind the view, right of the head, at the zoom distance', () => {
    const rig = new CameraRig();
    const cam = new PerspectiveCamera();
    settle(rig, cam, flat);
    // yaw 0 looks to −z: behind is +z, the right shoulder is +x
    expect(cam.position.z).toBeGreaterThan(3);
    expect(cam.position.x).toBeGreaterThan(0.4);
    expect(cam.position.y).toBeGreaterThan(1.6);
    expect(rig.distance).toBeCloseTo(rig.zoom, 1);
  });

  it('a wall behind pulls the camera in, never through it', () => {
    const rig = new CameraRig();
    const cam = new PerspectiveCamera();
    const wall: CameraWorld = { heightAt: () => 0, blocked: (_x, z, r) => z + r > 1.5 };
    settle(rig, cam, wall);
    expect(cam.position.z).toBeLessThan(1.5);
    expect(rig.distance).toBeLessThan(2);
    expect(rig.distance).toBeGreaterThanOrEqual(BOOM_MIN);
  });

  it('passes over a low prop behind the character and stops at a tall one (round sixteen, the Quelle trough)', () => {
    // a boulder a metre behind the character: 0.5 m tall, then as tall as a person
    const solid = (top: number): CameraWorld => ({
      heightAt: () => 0,
      blocked: (x, z, r, y) => Math.hypot(x, z - 1) < 0.4 + r && !(y !== undefined && top <= y),
    });
    const rest = input({ pitch: -0.21 });
    const low = new CameraRig();
    const cam = new PerspectiveCamera();
    settle(low, cam, solid(0.5), rest);
    expect(low.distance).toBeCloseTo(low.zoom, 1);
    // the lens is behind the boulder and well above it
    expect(cam.position.z).toBeGreaterThan(3);
    expect(cam.position.y).toBeGreaterThan(0.5 + 0.28);
    const tall = new CameraRig();
    settle(tall, cam, solid(1.9), rest);
    expect(tall.distance).toBeLessThan(1);
    expect(cam.position.z).toBeLessThan(1);
    // looking up lowers the boom into the boulder: it blocks again, the lens never ends inside it
    const up = new CameraRig();
    settle(up, cam, solid(1.2), input({ pitch: 0.5 }));
    expect(up.distance).toBeLessThan(1);
    // a world that takes no height (older callers) blocks as before
    const flatWall = new CameraRig();
    settle(flatWall, cam, { heightAt: () => 0, blocked: (x, z, r) => Math.hypot(x, z - 1) < 0.4 + r }, rest);
    expect(flatWall.distance).toBeLessThan(1);
  });

  it('shortens the boom in a single frame and eases it back out when the obstruction clears', () => {
    const rig = new CameraRig();
    const cam = new PerspectiveCamera();
    const wall: CameraWorld = { ...flat, blocked: (_x, z, r) => z + r > 1.5 };
    rig.update(cam, input(), flat, noHints());
    expect(rig.distance).toBeCloseTo(rig.zoom);
    rig.update(cam, input(), wall, noHints());
    expect(cam.position.z).toBeLessThan(1.5);
    const compressed = rig.distance;
    expect(compressed).toBeLessThan(1.5);
    rig.update(cam, input(), flat, noHints());
    expect(rig.distance).toBeGreaterThan(compressed);
    expect(rig.distance).toBeLessThan(rig.zoom);
    settle(rig, cam, flat);
    expect(rig.distance).toBeCloseTo(rig.zoom);
  });

  it('clears a wall beside the shoulder on the first frame and eases outward when it opens', () => {
    const rig = new CameraRig();
    const cam = new PerspectiveCamera();
    const wall: CameraWorld = { ...flat, blocked: (x, _z, radius) => x + radius > 0.4 };
    rig.update(cam, input(), flat, noHints());
    const openX = cam.position.x;
    expect(openX).toBeGreaterThan(0.4);

    rig.update(cam, input(), wall, noHints());
    const squeezedX = cam.position.x;
    expect(wall.blocked(squeezedX, cam.position.z, 0)).toBe(false);
    expect(rig.distance).toBeCloseTo(rig.zoom);

    rig.update(cam, input(), flat, noHints());
    expect(cam.position.x).toBeGreaterThan(squeezedX);
    expect(cam.position.x).toBeLessThan(openX);
    settle(rig, cam, flat);
    expect(cam.position.x).toBeCloseTo(openX);
  });

  it('keeps the shoulder on the pivot side of a thin wall when leaving combat', () => {
    const rig = new CameraRig();
    const cam = new PerspectiveCamera();
    const wall: CameraWorld = { ...flat, blocked: (x, _z, radius) => x + radius >= 0.72 && x - radius <= 0.84 };
    const fight = { ...noHints(), fight: [{ x: 0, z: -4, r: 0.5, top: 1.8 }] };
    settle(rig, cam, flat, input(), fight);
    expect(cam.position.x).toBeCloseTo(1.1);
    expect(wall.blocked(cam.position.x, cam.position.z, 0.224)).toBe(false);

    rig.update(cam, input(), wall, noHints());
    const squeezedX = cam.position.x;
    expect.soft(squeezedX).toBeLessThan(0.72);
    expect.soft(wall.blocked(squeezedX, cam.position.z, 0.224)).toBe(false);
    expect(rig.distance).toBeGreaterThanOrEqual(rig.zoom);

    settle(rig, cam, wall, input(), fight);
    expect(cam.position.x).toBeLessThan(0.72);
    expect(wall.blocked(cam.position.x, cam.position.z, 0.224)).toBe(false);
    expect(rig.distance).toBeGreaterThan(rig.zoom);
  });

  it('smooths a small height change and snaps the pivot when placed at another location', () => {
    const rig = new CameraRig();
    const cam = new PerspectiveCamera();
    rig.update(cam, input(), flat, noHints());
    const initialY = cam.position.y;
    rig.update(cam, input({ y: 1 }), flat, noHints());
    expect(cam.position.y).toBeGreaterThan(initialY);
    expect(cam.position.y).toBeLessThan(initialY + 1);
    rig.reset();
    rig.update(cam, input({ x: 10, y: 1 }), flat, noHints());
    expect(cam.position.x).toBeGreaterThan(10);
    expect(cam.position.y).toBeCloseTo(initialY + 1);
  });

  it('restores the boom in one frame after an obstruction clears with reduced motion', () => {
    const wall: CameraWorld = { heightAt: () => 0, blocked: (_x, z, r) => z + r > 1.5 };
    const rig = new CameraRig();
    const cam = new PerspectiveCamera();
    rig.update(cam, input(), wall, noHints());
    rig.update(cam, input(), flat, noHints());
    expect(rig.distance).toBeLessThan(rig.zoom);
    rig.update(cam, input({ reducedMotion: true }), flat, noHints());
    expect(rig.distance).toBeCloseTo(rig.zoom);
  });

  it('holds the shortened boom across stationary frames beside a wall corner in reduced motion', () => {
    const corner: CameraWorld = { heightAt: () => 0, blocked: (x, z, r) => x + r > 0.775 && z + r > 0.99 };
    const rig = new CameraRig();
    const cam = new PerspectiveCamera();
    const stationary = input({ reducedMotion: true });
    rig.update(cam, stationary, corner, noHints());
    const shortened = rig.distance;
    expect(shortened).toBeCloseTo(0.76);
    for (let i = 0; i < 60; i++) {
      rig.update(cam, stationary, corner, noHints());
      expect(rig.distance).toBe(shortened);
      expect(corner.blocked(cam.position.x, cam.position.z, 0.224)).toBe(false);
    }
    rig.update(cam, stationary, flat, noHints());
    expect(rig.distance).toBe(rig.zoom);
  });

  it('a thin trunk on the boom does not pull the camera into the head (it dithers instead, round 10)', () => {
    const rig = new CameraRig();
    const cam = new PerspectiveCamera();
    const w: CameraWorld = { heightAt: () => 0, blocked: () => false, trunks: (_x, _z, _r, fn) => fn(0.55, 2.5, 0.35, 12) };
    settle(rig, cam, w);
    expect(rig.distance).toBeCloseTo(rig.zoom, 1);
    expect(cam.position.z).toBeGreaterThan(3);
  });

  it('rising ground behind lifts the camera above it', () => {
    const rig = new CameraRig();
    const cam = new PerspectiveCamera();
    const slope: CameraWorld = { heightAt: (_x, z) => Math.max(0, z) * 0.6, blocked: () => false };
    settle(rig, cam, slope, input({ pitch: 0.3 }));
    expect(cam.position.y).toBeGreaterThan(slope.heightAt(cam.position.x, cam.position.z) + 0.3);
  });

  it('pulls the framed lens in immediately at a diagonal ridge and eases back out when it clears', () => {
    const rig = new CameraRig();
    const cam = new PerspectiveCamera();
    const ridge: CameraWorld = {
      heightAt: (x, z) => x < 0.208 && z > 1.18 && z < 1.21 ? 4 : 0,
      blocked: () => false,
    };
    settle(rig, cam, flat);
    expect(cam.position.z).toBeGreaterThan(3);
    rig.update(cam, input(), ridge, noHints());
    expect(cam.position.z).toBeLessThan(0.9);
    expect(cam.position.y).toBeGreaterThan(1.65);

    const pulledIn = cam.position.clone();
    rig.update(cam, input({ yaw: 0.003 }), ridge, noHints());
    expect(cam.position.z).toBeGreaterThan(pulledIn.z);
    expect(cam.position.distanceTo(pulledIn)).toBeLessThan(0.3);
    settle(rig, cam, ridge, input({ yaw: 0.003 }));
    expect(cam.position.z).toBeCloseTo(rig.zoom, 1);
  });

  it('takes an open side of a steep outdoor ridge before shortening to the head', () => {
    const rig = new CameraRig();
    const cam = new PerspectiveCamera();
    const rock: CameraWorld = {
      ...flat,
      heightAt: (x, z) => x > 0.45 && z > 0.8 ? 5 : 0,
    };
    settle(rig, cam, rock, input({ reducedMotion: true }));
    expect(rig.distance).toBeCloseTo(rig.zoom);
    expect(cam.position.x).toBeLessThan(0.45);
    expect(cam.position.y).toBeGreaterThan(rock.heightAt(cam.position.x, cam.position.z));
  });

  it('indoors the camera stays under the ceiling', () => {
    const rig = new CameraRig();
    const cam = new PerspectiveCamera();
    const room: CameraWorld = { heightAt: () => 0, blocked: () => false, ceiling: () => 3 };
    settle(rig, cam, room, input({ pitch: -1.2 }));
    expect(cam.position.y).toBeLessThan(3);
  });

  it('a fight pulls the camera back and up so the enemies fit', () => {
    const cam = new PerspectiveCamera();
    const calm = new CameraRig();
    settle(calm, cam, flat);
    const d0 = calm.distance;
    const fight = new CameraRig();
    const h: CameraHints = { fight: [{ x: 6, z: -4, r: 0.6, top: 2 }, { x: -5, z: 2, r: 0.5, top: 1.5 }], focus: null, boss: 0 };
    settle(fight, cam, flat, input(), h);
    expect(fight.distance).toBeGreaterThan(d0 + 0.8);
  });

  it('a fight with a wall right behind keeps the whole character in frame (Quelle headwall, demo rehearsal)', () => {
    const wall: CameraWorld = { heightAt: () => 0, blocked: (_x, z, r) => z + r > 1.1 };
    const h: CameraHints = { fight: [{ x: 3, z: -5, r: 0.5, top: 1.5 }, { x: -2, z: -4, r: 0.5, top: 1.5 }], focus: null, boss: 0 };
    for (const reducedMotion of [false, true]) {
      const cam = new PerspectiveCamera(70, 1.6);
      const rig = new CameraRig();
      settle(rig, cam, wall, input({ reducedMotion }), h);
      expect(rig.distance).toBeLessThan(FIGHT_PIN_FAR);
      cam.updateMatrixWorld(true);
      cam.updateProjectionMatrix();
      for (const y of [0, 1.75]) {
        const p = new Vector3(0, y, 0).project(cam);
        expect(p.y, `y=${y}`).toBeGreaterThan(-0.95);
        expect(p.y, `y=${y}`).toBeLessThan(0.95);
      }
    }
  });

  it('the fight pin eases in and out: no lens jump at fight start, end or a conversation mid-fight', () => {
    const wall: CameraWorld = { heightAt: () => 0, blocked: (_x, z, r) => z + r > 1.1 };
    const fight: CameraHints = { fight: [{ x: 3, z: -5, r: 0.5, top: 1.5 }, { x: -2, z: -4, r: 0.5, top: 1.5 }], focus: null, boss: 0 };
    const talk: CameraHints = { ...fight, focus: { x: 0, y: 1.6, z: -3 } };
    for (const fps of [60, 20]) {
      const dt = 1 / fps;
      const cam = new PerspectiveCamera(70, 1.6);
      const rig = new CameraRig();
      const o = input({ dt });
      settle(rig, cam, wall, o, noHints(), fps * 2);
      // fight start, a conversation mid-fight, back to the fight, fight end
      const phases: [CameraHints, number][] = [[fight, 3], [talk, 3], [fight, 3], [noHints(), 3]];
      let maxStep = 0;
      let last = cam.position.clone();
      let maxY = last.y;
      for (const [h, seconds] of phases) {
        for (let i = 0; i < seconds * fps; i++) {
          rig.update(cam, o, wall, h);
          maxStep = Math.max(maxStep, cam.position.distanceTo(last));
          maxY = Math.max(maxY, cam.position.y);
          last = cam.position.clone();
        }
      }
      // the pin lifts the lens about 1.1 m; it must arrive over many frames, not in one
      expect(maxY).toBeGreaterThan(1.9);
      expect(maxStep, `${fps} fps`).toBeLessThan(fps === 60 ? 0.12 : 0.3);
    }
  });

  it('a conversation turns the view onto the speaker', () => {
    const rig = new CameraRig();
    const cam = new PerspectiveCamera();
    const h: CameraHints = { fight: [], focus: { x: 4, y: 1.6, z: -2 }, boss: 0 };
    settle(rig, cam, flat, input(), h);
    const fwd = cam.getWorldDirection(cam.position.clone());
    const to = { x: 4 - cam.position.x, z: -2 - cam.position.z };
    const l = Math.hypot(to.x, to.z);
    expect((fwd.x * to.x + fwd.z * to.z) / (Math.hypot(fwd.x, fwd.z) * l)).toBeGreaterThan(0.98);
  });

  it('keeps an unobstructed forward view with an outdoor wall right behind', () => {
    const rig = new CameraRig();
    const cam = new PerspectiveCamera(70, 16 / 9, 0.2, 1000);
    const wall: CameraWorld = { heightAt: () => 0, blocked: (_x, z, r) => z + r > 0.75 };
    settle(rig, cam, wall, input({ pitch: -0.21 }));
    expect(rig.distance).toBeLessThan(1);
    expect(wall.blocked(cam.position.x, cam.position.z, 0.22)).toBe(false);
    expect(cam.position.y).toBeLessThan(1.65 + 0.4);
    expect(cam.rotation.x).toBeGreaterThanOrEqual(-0.6);
  });

  it('rising ground behind (the hohe Stufe): the boom cranes up instead of shortening into the head (F-07)', () => {
    const rig = new CameraRig();
    const cam = new PerspectiveCamera(70, 16 / 9, 0.2, 1000);
    // 40° rising behind the player (+z), flat in front
    const step: CameraWorld = { heightAt: (_x, z) => Math.max(0, z - 0.5) * 0.84, blocked: () => false };
    settle(rig, cam, step, input({ pitch: -0.21 }));
    expect(rig.distance).toBeGreaterThan(2.5);
    expect(rig.debug.crane).toBeGreaterThan(0.3);
    expect(rig.debug.crane).toBeLessThanOrEqual(CRANE_MAX + 1e-6);
    expect(cam.position.y).toBeGreaterThan(step.heightAt(cam.position.x, cam.position.z) + 0.3);
    // the straight line from the lens to the head clears the ground
    for (let t = 0.1; t < 1; t += 0.1) {
      const x = cam.position.x * (1 - t);
      const z = cam.position.z * (1 - t);
      const y = cam.position.y + (1.65 - cam.position.y) * t;
      expect(y).toBeGreaterThan(step.heightAt(x, z));
    }
    cam.updateMatrixWorld();
    const head = new Vector3(0, 1.6, 0).project(cam);
    expect(Math.abs(head.y)).toBeLessThan(0.9);
    expect(Math.abs(head.x)).toBeLessThan(0.9);
  });

  it("the boom never leaves the character's space: no lens through a door into a building (F-35)", () => {
    const rig = new CameraRig();
    const cam = new PerspectiveCamera();
    // outdoors (−1); a walkable building (room 4) from z = 1.6 on, its walls passable for the player
    const w: CameraWorld = { heightAt: () => 0, blocked: () => false, space: (_x, z) => (z > 1.6 ? 4 : -1) };
    settle(rig, cam, w);
    expect(cam.position.z).toBeLessThan(1.6);
    expect(rig.debug.lensSpace).toBe(-1);
    // and from inside the room the boom stays in the room
    const inside = new CameraRig();
    const w2: CameraWorld = { heightAt: () => 0, blocked: () => false, space: (_x, z) => (z > 2 ? -1 : 3) };
    settle(inside, cam, w2);
    expect(cam.position.z).toBeLessThan(2);
    expect(inside.debug.lensSpace).toBe(3);
  });

  it('standing in a door reveal (space −2), the side behind the character counts', () => {
    const rig = new CameraRig();
    const cam = new PerspectiveCamera();
    const w: CameraWorld = { heightAt: () => 0, blocked: () => false, space: (_x, z) => (z < -0.3 ? 2 : z < 0.3 ? -2 : z < 1.8 ? -1 : 7) };
    settle(rig, cam, w);
    expect(rig.debug.space).toBe(-1);
    expect(cam.position.z).toBeLessThan(1.8);
  });

  it('indoors: a closer, higher boom (F-31)', () => {
    const cam = new PerspectiveCamera(70, 16 / 9, 0.2, 1000);
    const room: CameraWorld = { heightAt: () => 0, blocked: () => false, ceiling: () => 4.2 };
    const ind = new CameraRig();
    settle(ind, cam, room, input({ pitch: -0.21 }));
    expect(ind.distance).toBeLessThanOrEqual(INDOOR_BOOM + 1e-6);
    expect(ind.debug.indoor).toBeCloseTo(1, 2);
    // higher over the head relative to the boom: the head sits lower on screen, not in the middle
    cam.updateMatrixWorld();
    const head = new Vector3(0, 1.65, 0).project(cam);
    expect(head.y).toBeLessThan(-0.15);
    expect(head.y).toBeGreaterThan(-0.8);
    expect(ind.debug.head).toBeGreaterThan(1.6);
    expect(cam.position.y).toBeLessThan(4.2);
  });

  it('an enemy passing the lens lifts the camera over it (F-08)', () => {
    const cam = new PerspectiveCamera();
    const calm = new CameraRig();
    const far = { x: 6, z: -6, r: 0.5, top: 1 };
    settle(calm, cam, flat, input({ pitch: 0.3 }), { fight: [far], focus: null, boss: 0 });
    const y0 = cam.position.y;
    const c0 = { x: cam.position.x, z: cam.position.z };
    const rig = new CameraRig();
    settle(rig, cam, flat, input({ pitch: 0.3 }), { fight: [far, { x: c0.x, z: c0.z - 0.3, r: 0.5, top: 1.4 }], focus: null, boss: 0 });
    expect(rig.debug.enemyLift).toBeGreaterThan(0.2);
    expect(cam.position.y).toBeGreaterThan(y0 + 0.2);
  });

  it('a conversation frames a two-shot: character left, speaker right, both heads above the dialogue box (F-31)', () => {
    const rig = new CameraRig();
    const cam = new PerspectiveCamera(70, 16 / 9, 0.2, 1000);
    const focus = { x: 0.6, y: 1.7, z: -2 };
    settle(rig, cam, flat, input({ yaw: 0.4 }), { fight: [], focus, boss: 0 });
    cam.updateMatrixWorld();
    const me = new Vector3(0, 1.65, 0).project(cam);
    const sp = new Vector3(focus.x, focus.y, focus.z).project(cam);
    expect(me.z).toBeLessThan(1);
    expect(sp.z).toBeLessThan(1);
    expect(me.x).toBeLessThan(sp.x - 0.2);
    expect(Math.abs(me.x)).toBeLessThan(0.85);
    expect(Math.abs(sp.x)).toBeLessThan(0.85);
    expect(me.y).toBeGreaterThan(-0.15);
    expect(sp.y).toBeGreaterThan(-0.15);
    expect(me.y).toBeLessThan(0.8);
    expect(rig.debug.head).toBeGreaterThan(1.5);
  });

  it('the two-shot takes the side with room (a wall on the right)', () => {
    const rig = new CameraRig();
    const cam = new PerspectiveCamera(70, 16 / 9, 0.2, 1000);
    // speaker straight ahead (−z); the right of that line is +x: a wall at x = 0.6
    const w: CameraWorld = { heightAt: () => 0, blocked: (x, _z, r) => x + r > 0.6 };
    settle(rig, cam, w, input(), { fight: [], focus: { x: 0, y: 1.7, z: -2 }, boss: 0 });
    expect(cam.position.x).toBeLessThan(0);
    cam.updateMatrixWorld();
    const me = new Vector3(0, 1.65, 0).project(cam);
    const sp = new Vector3(0, 1.7, -2).project(cam);
    expect(Math.abs(me.x - sp.x)).toBeGreaterThan(0.2);
  });

  it('the wheel zooms within limits', () => {
    const rig = new CameraRig();
    rig.addZoom(-100);
    expect(rig.zoom).toBe(ZOOM_MIN);
    rig.addZoom(100);
    expect(rig.zoom).toBe(ZOOM_MAX);
  });
});

describe('camera maths (round 10)', () => {
  it('frameTilt: tilts down only as far as needed to keep a point in frame', () => {
    // camera 1 m above and 0.5 m behind the head, looking level: tilt down
    const t = frameTilt(0, 2.65, 0.5, 0, 1.65, 0, 0, 0, 70);
    expect(t).toBeLessThan(-0.5);
    const cam = new PerspectiveCamera(70, 16 / 9, 0.2, 100);
    cam.position.set(0, 2.65, 0.5);
    cam.rotation.set(t, 0, 0, 'YXZ');
    cam.updateMatrixWorld();
    const p = new Vector3(0, 1.65, 0).project(cam);
    expect(p.y).toBeCloseTo(-0.62, 1);
    // a point already in frame: no tilt
    expect(frameTilt(0, 1.8, 3.6, 0, 1.65, 0, 0, -0.1, 70)).toBe(0);
    // the view tilted far up past it: back down
    expect(frameTilt(0, 3.4, 0.6, 0, 1.65, 0, 0, 0.6, 70)).toBeLessThan(0);
  });

  it('twoShot: both heads in the frame, the character on the side the shot asks for', () => {
    const o = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
    for (const D of [1.2, 2, 3.5]) {
      for (const side of [1, -1]) {
        twoShot(0, 1.65, 0, D, 1.7, 0, side, 70, o);
        const cam = new PerspectiveCamera(70, 16 / 9, 0.2, 100);
        cam.position.set(o.x, o.y, o.z);
        cam.rotation.set(o.pitch, o.yaw, 0, 'YXZ');
        cam.updateMatrixWorld();
        const a = new Vector3(0, 1.65, 0).project(cam);
        const b = new Vector3(D, 1.7, 0).project(cam);
        expect(Math.abs(a.x)).toBeLessThan(0.8);
        expect(Math.abs(b.x)).toBeLessThan(0.8);
        expect(side * (b.x - a.x)).toBeGreaterThan(0.2);
        expect(a.y).toBeGreaterThan(0);
        expect(Math.hypot(o.x, o.z)).toBeGreaterThan(1.3);
      }
    }
  });
});

describe('see-through (round 10)', () => {
  const U = () => ({ uSeeCam: { value: new Vector4() }, uSeeP: { value: new Vector4() }, uSeeT: { value: new Vector4() }, uSeeK: { value: new Vector4() } });
  const view = (u: ReturnType<typeof U>) => ({ cam: u.uSeeCam.value, p: u.uSeeP.value, t: u.uSeeT.value, k: u.uSeeK.value });

  it('off in first person / cut-scenes; the fight widens the cone; a target or speaker adds one', () => {
    const u = U();
    applySeeThrough({ on: false, cam: { x: 0, y: 2, z: 4 }, chest: { x: 0, y: 1, z: 0 }, fight: false, subject: null }, u);
    expect(u.uSeeCam.value.w).toBe(0);
    applySeeThrough({ on: true, cam: { x: 0, y: 2, z: 4 }, chest: { x: 0, y: 1, z: 0 }, fight: false, subject: null }, u);
    expect(u.uSeeCam.value.w).toBeGreaterThan(4);
    expect(u.uSeeP.value.w).toBe(SEE_HALF);
    expect(u.uSeeT.value.w).toBe(0);
    applySeeThrough({ on: true, cam: { x: 0, y: 2, z: 4 }, chest: { x: 0, y: 1, z: 0 }, fight: true, subject: { x: 0, y: 1, z: -9, w: 0.8 } }, u);
    expect(u.uSeeP.value.w).toBe(SEE_HALF_FIGHT);
    expect(u.uSeeT.value.w).toBeCloseTo(0.8, 6);
    expect(u.uSeeCam.value.w).toBeGreaterThan(13);
  });

  it('clears trunks at the viewfinder lens without fading scenery along a subject cone', () => {
    const u = U();
    applySeeThrough({ on: true, lensOnly: true, cam: { x: 0, y: 1.5, z: 0 }, chest: { x: 0, y: 1, z: 0 },
      fight: false, subject: { x: 0, y: 1, z: -6, w: 0.8 } }, u);
    const v = view(u);
    expect(seeAmount(v, { x: 0, y: 0, z: -1 }, 0.3, 10, { x: 0, y: 1.5, z: -0.7 })).toBe(1);
    expect(seeAmount(v, { x: 0, y: 0, z: -2 }, 0.3, 10, { x: 0, y: 1.5, z: -1.7 })).toBe(0);
  });

  it('a trunk between the lens and the character thins; one beside the view or behind the character does not', () => {
    const u = U();
    applySeeThrough({ on: true, cam: { x: 0, y: 2.1, z: 4 }, chest: { x: 0, y: 1, z: 0 }, fight: false, subject: null }, u);
    const v = view(u);
    const at = (x: number, z: number, y = 1.5) => seeAmount(v, { x, y: 0, z }, 0.3, 20, { x: x + 0.3, y, z });
    expect(at(0.2, 2)).toBeCloseTo(SEE_CONE, 2);
    expect(at(3, 2)).toBe(0);
    expect(at(0, -2)).toBe(0);
    // pressed against the lens: gone entirely
    expect(at(0.2, 4.3)).toBe(1);
    // a step beside the lens, out of every cone (round sixteen: a dithered column over a quarter of
    // the frame): a trunk whose bark is 0.7 m from the lens is gone, at 1.1 m a ghost, from 1.4 m whole
    expect(at(1.0, 4, 6)).toBe(1);
    expect(at(1.4, 4, 6)).toBeGreaterThan(0.2);
    expect(at(1.4, 4, 6)).toBeLessThan(0.7);
    expect(at(1.75, 4, 6)).toBe(0);
    // the crowns overhead stay (the fragment side fades the effect out above uSeeK.w)
    expect(u.uSeeK.value.w).toBeCloseTo(2.1 + 2.2, 6);
  });

  it('a low fern under the sight line to the feet hides nothing; a tall one in front of the character does', () => {
    const u = U();
    applySeeThrough({ on: true, cam: { x: 0, y: 2.6, z: 5 }, chest: { x: 0, y: 1, z: 0 }, fight: true, subject: null }, u);
    const v = view(u);
    expect(seeAmount(v, { x: 0, y: 0.3, z: 3 }, 0.25, 0.3, { x: 0, y: 0.3, z: 3 })).toBe(0);
    expect(seeAmount(v, { x: 0.3, y: 1.1, z: 1 }, 0.25, 1.1, { x: 0.3, y: 1.1, z: 1 })).toBeGreaterThan(0.5);
  });

  it('the fight target gets its own cone', () => {
    const u = U();
    applySeeThrough({ on: true, cam: { x: 0, y: 2.4, z: 5 }, chest: { x: 0, y: 1, z: 0 }, fight: true, subject: { x: 4, y: 0.9, z: -6, w: 0.8 } }, u);
    const v = view(u);
    // on the line lens → target, well clear of the character's cone
    const bx = 4 * 0.45;
    const bz = 5 - 11 * 0.45;
    expect(seeAmount(v, { x: bx, y: 0, z: bz }, 0.3, 20, { x: bx, y: 1.5, z: bz })).toBeGreaterThan(0.5);
    u.uSeeT.value.w = 0;
    expect(seeAmount(v, { x: bx, y: 0, z: bz }, 0.3, 20, { x: bx, y: 1.5, z: bz })).toBeLessThan(0.05);
  });
});

describe('camera probes against footprints (round 10)', () => {
  it('hits() agrees with resolve().hit for a probe moving in from outside, and skips passable footprints', () => {
    const square: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ];
    const c = new FootprintCollider([square]);
    for (let x = -2; x <= 0.2; x += 0.05) expect(c.hits(x, 5, 0.22)).toBe(c.resolve(x, 5, 0.22).hit);
    c.setSolids('crate', [{ kind: 'circle', x: -5, z: -5, r: 0.5 }]);
    expect(c.hits(-5.6, -5, 0.2)).toBe(true);
    expect(c.hits(-6, -5, 0.2)).toBe(false);
    // a solid with a top: passed over by a probe above it, solid for feet and for a probe below
    c.setSolids('trough', [{ kind: 'box', x: -9, z: -5, ux: 1, uz: 0, hu: 1, hv: 0.3, top: 0.9 }, { kind: 'circle', x: -12, z: -5, r: 0.4, top: 0.5 }]);
    expect(c.hits(-9, -5, 0.2)).toBe(true);
    expect(c.cameraHits(-9, -5, 0.2, 0.8)).toBe(true);
    expect(c.cameraHits(-9, -5, 0.2, 0.9)).toBe(false);
    expect(c.cameraHits(-12, -5, 0.2, 0.6)).toBe(false);
    expect(c.cameraHits(-12, -5, 0.2, 0.4)).toBe(true);
    // one without a top blocks at any height, and walking is not asked about heights
    expect(c.cameraHits(-5.6, -5, 0.2, 50)).toBe(true);
    expect(c.resolve(-9, -5, 0.3).hit).toBe(true);
    // train 22: both camera rules at once: a guardhouse eave keeps its margin while a low
    // solid beside it is passed over
    const eaved = new FootprintCollider([square], 16, new Set([0]));
    eaved.setSolids('trough', [{ kind: 'circle', x: -3, z: 5, r: 0.4, top: 0.5 }]);
    expect(eaved.hits(-0.6, 5, 0.2)).toBe(false);
    expect(eaved.cameraHits(-0.6, 5, 0.2)).toBe(true);
    expect(eaved.cameraHits(-0.6, 5, 0.2, 10)).toBe(true);
    expect(eaved.cameraHits(-3, 5, 0.2)).toBe(true);
    expect(eaved.cameraHits(-3, 5, 0.2, 0.6)).toBe(false);
    expect(eaved.hits(-3, 5, 0.2)).toBe(true);
    c.overlay = { passable: new Set([0]), resolve: (x, z) => ({ x, z, hit: false }), hits: () => false };
    expect(c.hits(0, 5, 0.22)).toBe(false);
    c.overlay = { passable: new Set([0]), resolve: (x, z) => ({ x, z, hit: false }), hits: (x) => Math.abs(x - 3) < 0.2 };
    expect(c.hits(3, 5, 0.22)).toBe(true);
    c.overlay = null;
    c.setPassZones('gate', [{ poly: 0, x: 0, z: 5, r: 1.5 }]);
    expect(c.hits(0, 5, 0.22)).toBe(false);
    expect(c.hits(0, 8, 0.22)).toBe(true);
  });
});

describe('NaN guards (F-15)', () => {
  const fin = (c: PerspectiveCamera) => finite3(c.position) && Number.isFinite(c.rotation.x + c.rotation.y + c.rotation.z);

  it('the pure helpers: dt, clamps, zero-length directions, angles, loops', () => {
    expect(safeDt(Number.NaN)).toBe(0);
    expect(safeDt(-1)).toBe(0);
    expect(safeDt(0)).toBe(0);
    expect(safeDt(Number.POSITIVE_INFINITY)).toBe(0);
    expect(safeDt(5)).toBe(0.1);
    expect(safeDt(1 / 60)).toBeCloseTo(1 / 60, 9);
    expect(clamp01(Number.NaN)).toBe(0);
    expect(clamp01(Number.POSITIVE_INFINITY)).toBe(1);
    expect(clamp01(Number.NEGATIVE_INFINITY)).toBe(0);
    expect(clamp01(0.3)).toBe(0.3);
    expect(finiteOr(Number.NaN, 2)).toBe(2);
    expect(finiteOr(-3, 2)).toBe(-3);
    const o = { x: 9, z: 9 };
    expect(dirXZ(0, 0, o)).toEqual({ x: 0, z: -1 });
    expect(dirXZ(Number.NaN, 1, o, 1, 0)).toEqual({ x: 1, z: 0 });
    expect(dirXZ(1e-12, 0, o)).toEqual({ x: 0, z: -1 });
    dirXZ(3, 4, o);
    expect(o.x).toBeCloseTo(0.6, 9);
    expect(o.z).toBeCloseTo(0.8, 9);
    // turning: a NaN wish keeps the facing, a NaN facing restarts at the fallback, dt 0 holds
    expect(turnToward(1, Number.NaN, 11, 1 / 60, 0)).toBe(1);
    expect(turnToward(Number.NaN, 1, 11, 1 / 60, 0.5)).toBeGreaterThan(0.5);
    expect(turnToward(1, 2, 11, 0, 0)).toBe(1);
    expect(turnToward(1, 2, 11, Number.NaN, 0)).toBe(1);
    // the short way round, over ±π (not back through 0)
    const t = turnToward(3, -3, 1000, 0.1, 0);
    expect(t).toBeGreaterThan(3);
    expect(Math.cos(t + 3)).toBeCloseTo(1, 6);
    expect(loop01(1.5, 1)).toBeCloseTo(0.5, 9);
    expect(loop01(-0.25, 1)).toBeCloseTo(0.75, 9);
    expect(loop01(3, 0)).toBe(0);
    expect(loop01(Number.NaN, 2)).toBe(0);
    expect(loop01(Number.POSITIVE_INFINITY, 2)).toBe(0);
  });

  it('the camera maths never return NaN', () => {
    // the point exactly at the lens, a NaN point, a NaN fov
    expect(frameTilt(0, 1.65, 0, 0, 1.65, 0, 0, 0, 70)).toBe(0);
    expect(frameTilt(0, 2, 3, Number.NaN, 1.65, 0, 0, 0, 70)).toBe(0);
    expect(frameTilt(0, 2, 3, 0, 1.65, 0, 0, 0, Number.NaN)).toBe(0);
    const o = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
    // the speaker on the character's spot, a NaN speaker
    for (const s of [
      [0, 1.7, 0],
      [Number.NaN, 1.7, -2],
      [0, Number.POSITIVE_INFINITY, -2],
    ] as const) {
      twoShot(0, 1.65, 0, s[0], s[1], s[2], 1, 70, o);
      expect(Number.isFinite(o.x + o.y + o.z + o.yaw + o.pitch)).toBe(true);
      expect(Math.hypot(o.x, o.z)).toBeGreaterThan(1);
    }
    // a NaN side, a NaN fov
    twoShot(0, 1.65, 0, 0, 1.7, -2, Number.NaN, Number.NaN, o);
    expect(Number.isFinite(o.x + o.y + o.z + o.yaw + o.pitch)).toBe(true);
    // a NaN character: nothing to frame, the shot is left as it was
    const before = { ...o };
    twoShot(Number.NaN, 1.65, 0, 0, 1.7, -2, 1, 70, o);
    expect(o).toEqual(before);
  });

  it('the rig with dt 0, a NaN dt and a huge dt stays finite and settled', () => {
    for (const dt of [0, Number.NaN, 30, -1]) {
      const rig = new CameraRig();
      const cam = new PerspectiveCamera(70, 16 / 9, 0.2, 1000);
      settle(rig, cam, flat, input());
      const z0 = cam.position.z;
      for (let i = 0; i < 30; i++) rig.update(cam, input({ dt }), flat, noHints());
      expect(fin(cam)).toBe(true);
      expect(cam.position.z).toBeCloseTo(z0, 3);
    }
  });

  it('a NaN position or look holds the last good camera, and the rig recovers next frame', () => {
    const rig = new CameraRig();
    const cam = new PerspectiveCamera(70, 16 / 9, 0.2, 1000);
    settle(rig, cam, flat, input());
    const p0 = cam.position.clone();
    for (const bad of [{ x: Number.NaN }, { y: Number.POSITIVE_INFINITY }, { yaw: Number.NaN }, { pitch: Number.NaN }, { eye: Number.NaN }]) {
      rig.update(cam, input(bad), flat, noHints());
      expect(fin(cam)).toBe(true);
      expect(cam.position.distanceTo(p0)).toBeLessThan(1e-9);
    }
    settle(rig, cam, flat, input({ x: 5 }), noHints(), 120);
    expect(fin(cam)).toBe(true);
    expect(cam.position.x).toBeGreaterThan(4);
  });

  it('NaN from the world or the hints never reaches the camera', () => {
    const cam = new PerspectiveCamera(70, 16 / 9, 0.2, 1000);
    const worlds: CameraWorld[] = [
      { heightAt: () => Number.NaN, blocked: () => false },
      { heightAt: (_x, z) => (z > 2 ? Number.POSITIVE_INFINITY : 0), blocked: () => false },
      { heightAt: () => 0, blocked: () => false, ceiling: () => Number.NaN },
      { heightAt: () => 0, blocked: () => false, space: () => Number.NaN },
    ];
    for (const w of worlds) {
      const rig = new CameraRig();
      settle(rig, cam, flat, input(), noHints(), 10);
      settle(rig, cam, w, input(), noHints(), 60);
      expect(fin(cam)).toBe(true);
    }
    const nan = Number.NaN;
    const hints: CameraHints[] = [
      { fight: [{ x: nan, z: 1, r: 0.5, top: 1 }], focus: null, boss: 0 },
      { fight: [{ x: 1, z: 1, r: nan, top: nan }], focus: null, boss: nan },
      { fight: [], focus: { x: nan, y: 1.7, z: -2 }, boss: 0 },
      { fight: [], focus: { x: 0, y: 1.7, z: 0 }, boss: 0 },
      { fight: [], focus: null, boss: 0, bodies: [{ x: 0, z: 2, r: nan, top: 3 }] },
    ];
    for (const h of hints) {
      const rig = new CameraRig();
      settle(rig, cam, flat, input(), h, 60);
      expect(fin(cam)).toBe(true);
    }
    // a NaN zoom from outside, and NaN wheel notches
    const rig = new CameraRig();
    rig.addZoom(Number.NaN);
    expect(rig.zoom).toBe(3.6);
    rig.zoom = Number.NaN;
    settle(rig, cam, flat, input(), noHints(), 30);
    expect(fin(cam)).toBe(true);
    expect(rig.zoom).toBe(3.6);
  });

  it('the see-through switches off on a NaN lens, ignores a NaN subject; lensVis keeps a body drawn', () => {
    const u = { uSeeCam: { value: new Vector4() }, uSeeP: { value: new Vector4() }, uSeeT: { value: new Vector4() }, uSeeK: { value: new Vector4() } };
    applySeeThrough({ on: true, cam: { x: Number.NaN, y: 2, z: 4 }, chest: { x: 0, y: 1, z: 0 }, fight: false, subject: null }, u);
    expect(u.uSeeCam.value.w).toBe(0);
    applySeeThrough({ on: true, cam: { x: 0, y: 2, z: 4 }, chest: { x: 0, y: 1, z: 0 }, fight: true, subject: { x: Number.NaN, y: 1, z: -5, w: 0.8 } }, u);
    expect(u.uSeeT.value.w).toBe(0);
    for (const c of [u.uSeeCam.value, u.uSeeP.value, u.uSeeK.value]) expect(Number.isFinite(c.x + c.y + c.z + c.w)).toBe(true);
    const e = { x: 0, y: 0, z: 0, heading: 0, radius: 0.5 };
    const v = { hull: { r: 0.5, f: 0.5 }, t: { top: 1.5 } };
    expect(lensVis(e, v, { x: Number.NaN, y: 1, z: 0 })).toBe(1);
    expect(lensVis({ ...e, x: Number.NaN }, v, { x: 0, y: 1, z: 0 })).toBe(1);
    // the lens at the body's axis (zero distance): hidden, not NaN
    expect(lensVis(e, v, { x: 0, y: 1, z: 0 })).toBe(0);
    expect(lensVis(e, v, { x: 3, y: 1, z: 0 })).toBe(1);
  });
});

describe('lock-on targeting', () => {
  const c = (id: string, x: number, z: number, o: Partial<TargetCandidate> = {}): TargetCandidate => ({ id, x, y: 0, z, r: 0.5, top: 1.5, boss: false, windup: false, aggro: true, ...o });
  it('prefers near and in front of the view', () => {
    const list = [c('behind', 0, 3), c('front-far', 0, -9), c('front', 0.5, -4)];
    expect(pickTarget(list, 0, 0, 0, 24, 120)?.id).toBe('front');
  });
  it('respects range, cone and exclusion', () => {
    const list = [c('a', 0, -4), c('b', 2, -5), c('far', 0, -40)];
    expect(pickTarget(list, 0, 0, 0, 24, 120, 'a')?.id).toBe('b');
    expect(pickTarget([c('side', 5, 0)], 0, 0, 0, 24, 60)).toBeNull();
    expect(pickTarget([c('far', 0, -40)], 0, 0, 0, 24, 120)).toBeNull();
  });
  it('lock-on keys: Tab and the middle mouse button, rebindable', () => {
    expect(DEFAULT_BINDINGS.lockOn).toEqual(['Tab', 'Mouse1']);
    // J was the journal's key; only the „Etwas sagen“ extra has it now
    expect(Object.entries(DEFAULT_BINDINGS).filter(([, codes]) => codes.includes('KeyJ')).map(([a]) => a)).toEqual(['say']);
    expect(REBINDABLE).toContain('lockOn');
    expect(REBINDABLE).toContain('cameraMode');
  });
});

describe('the character fade (camera side of src/player/avatar.ts)', () => {
  const feet = { x: 0, y: 0, z: 0 };
  /** A camera behind the character (+z), looking at the head. */
  const camAt = (z: number, y = 1.6): PerspectiveCamera => {
    const c = new PerspectiveCamera(70, 16 / 9, 0.2, 1000);
    c.position.set(0, y, z);
    c.lookAt(0, 1.45, 0);
    c.updateMatrixWorld(true);
    return c;
  };

  it('is solid with the lens at a normal distance, thins as the lens nears the head', () => {
    expect(characterFadeWant(camAt(3.6), feet, null, false)).toBe(1);
    const mid = characterFadeWant(camAt(0.9), feet, null, false);
    expect(mid).toBeGreaterThan(FADE_NEAR_MIN);
    expect(mid).toBeLessThan(1);
    expect(characterFadeWant(camAt(0.52), feet, null, false)).toBeCloseTo(FADE_NEAR_MIN, 6);
  });

  it('draws nothing with the lens inside the head, in a fight too (round 18: floating spectacles)', () => {
    // a wall right behind presses the short boom into the head (measured: 0 to 0.28 m)
    for (const fight of [false, true]) {
      expect(characterFadeWant(camAt(0, 1.45), feet, null, fight)).toBe(0);
      expect(characterFadeWant(camAt(0.17, 1.6), feet, null, fight)).toBeLessThan(0.05);
      expect(characterFadeWant(camAt(0.28, 1.45), feet, null, fight)).toBe(0);
    }
    // continuous: a hair inside the edge is close to the usual floor
    expect(characterFadeWant(camAt(FADE_INSIDE_EDGE - 0.01, 1.45), feet, null, true)).toBeGreaterThan(FADE_FIGHT_FLOOR * 0.9);
    const f = new CharacterFade();
    for (let i = 0; i < 120; i++) f.step(camAt(0.1, 1.5), feet, null, true, 1 / 60);
    expect(f.value).toBeLessThan(0.01);
  });

  it('thins when it hides the fight target on screen, never under the floor in a fight (F-07)', () => {
    const cam = camAt(3.6);
    expect(characterFadeWant(cam, feet, { x: 0, z: -4 }, false)).toBe(FADE_TARGET);
    // the target off to the side: not hidden
    expect(characterFadeWant(cam, feet, { x: 4, z: -4 }, false)).toBe(1);
    expect(characterFadeWant(cam, feet, { x: 0, z: -4 }, true)).toBe(FADE_FIGHT_FLOOR);
    expect(characterFadeWant(camAt(0.52), feet, null, true)).toBe(FADE_FIGHT_FLOOR);
  });

  it('reads the avatar bounds: the defaults change nothing, a higher head moves the lens fade with it', () => {
    // the defaults, given or not, are the old literals (head 1.45, half-width 0.45)
    const cams = [camAt(3.6), camAt(1.2), camAt(0.9), camAt(0.6), camAt(0.4), camAt(0.9, 1.2), camAt(3.6, 2.4)];
    for (const c of cams)
      for (const t of [null, { x: 0, z: -4 }, { x: 1, z: -4 }, { x: 4, z: -4 }])
        for (const fight of [false, true]) expect(characterFadeWant(c, feet, t, fight, FADE_BOUNDS_DEFAULT)).toBe(characterFadeWant(c, feet, t, fight));
    const f1 = new CharacterFade();
    const f2 = new CharacterFade();
    for (let i = 0; i < 30; i++) expect(f1.step(camAt(0.7), feet, null, false, 1 / 60)).toBe(f2.step(camAt(0.7), feet, null, false, 1 / 60, FADE_BOUNDS_DEFAULT));
    // the MPFB head (1.553): measured from its own head, so a lens at its head height fades like the
    // default lens at 1.45 does on the default head …
    const tall = { head: 1.553, halfWidth: 0.36 };
    for (const z of [1.25, 1.0, 0.8, 0.6]) expect(characterFadeWant(camAt(z, 1.553), feet, null, false, tall)).toBeCloseTo(characterFadeWant(camAt(z, 1.45), feet, null, false), 12);
    // … and a lens at the default head height (under the taller head) starts fading later (closer in)
    const onset = (b?: typeof tall): number => {
      let z = 2;
      while (z > 0.3 && characterFadeWant(camAt(z, 1.45), feet, null, false, b) === 1) z -= 0.001;
      return z;
    };
    expect(onset(tall)).toBeLessThan(onset() - 0.002);
    for (const z of [1.2, 0.9, 0.6]) expect(characterFadeWant(camAt(z, 1.45), feet, null, false, tall)).toBeGreaterThan(characterFadeWant(camAt(z, 1.45), feet, null, false));
    // a narrower body hides less of the fight's target
    const side = { x: 1.32, z: -4 };
    expect(characterFadeWant(camAt(3.6), feet, side, false)).toBe(FADE_TARGET);
    expect(characterFadeWant(camAt(3.6), feet, side, false, tall)).toBe(1);
  });

  it('clamps measured bounds to a plausible range; a missing or non-finite value gives none (the defaults)', () => {
    // in range: as measured (the MPFB player, the defaults)
    expect(plausibleFadeBounds(1.564, 0.345)).toEqual({ head: 1.564, halfWidth: 0.345 });
    expect(plausibleFadeBounds(FADE_BOUNDS_DEFAULT.head, FADE_BOUNDS_DEFAULT.halfWidth)).toEqual(FADE_BOUNDS_DEFAULT);
    // under the range (an odd head bone, a stick-thin trunk), over it (a tall hat bone, a wide cape)
    expect(plausibleFadeBounds(0.4, 0.05)).toEqual({ head: FADE_BOUNDS_RANGE.head[0], halfWidth: FADE_BOUNDS_RANGE.halfWidth[0] });
    expect(plausibleFadeBounds(3.1, 1.4)).toEqual({ head: FADE_BOUNDS_RANGE.head[1], halfWidth: FADE_BOUNDS_RANGE.halfWidth[1] });
    expect(plausibleFadeBounds(0.4, 1.4)).toEqual({ head: 1.2, halfWidth: 0.6 });
    expect(plausibleFadeBounds(2.5, 0.1)).toEqual({ head: 2.0, halfWidth: 0.25 });
    const bad: [number | null, number | null][] = [
      [Number.NaN, 0.3],
      [1.5, Number.POSITIVE_INFINITY],
      [Number.NEGATIVE_INFINITY, 0.3],
      [null, 0.3],
      [1.5, null],
    ];
    for (const [h, w] of bad) expect(plausibleFadeBounds(h, w)).toBeNull();
  });

  it('eases, snaps to solid above 0.98 and restarts solid on a NaN lens (F-15)', () => {
    const f = new CharacterFade();
    const near = camAt(0.52);
    const o1 = f.step(near, feet, null, false, 1 / 60);
    expect(o1).toBeLessThan(1);
    expect(o1).toBeGreaterThan(0.8);
    for (let i = 0; i < 120; i++) f.step(near, feet, null, false, 1 / 60);
    expect(f.value).toBeCloseTo(FADE_NEAR_MIN, 3);
    // dt 0 (paused) holds
    expect(f.step(camAt(3.6), feet, null, false, 0)).toBeCloseTo(FADE_NEAR_MIN, 3);
    for (let i = 0; i < 120; i++) f.step(camAt(3.6), feet, null, false, 1 / 60);
    expect(f.step(camAt(3.6), feet, null, false, 1 / 60)).toBe(1);
    const bad = camAt(3.6);
    bad.position.x = Number.NaN;
    f.value = Number.NaN;
    expect(f.step(bad, feet, { x: 0, z: -4 }, false, 1 / 60)).toBe(1);
    expect(f.step(camAt(3.6), { x: Number.NaN, y: 0, z: 0 }, null, false, 1 / 60)).toBe(1);
  });

  it('usablePos holds on a NaN position and restarts a NaN last position', () => {
    const last = { x: 1, y: 2, z: 3 };
    expect(usablePos({ x: Number.NaN, y: 0, z: 0 }, last)).toBe(false);
    expect(last).toEqual({ x: 1, y: 2, z: 3 });
    const bad = { x: Number.NaN, y: 0, z: Number.POSITIVE_INFINITY };
    expect(usablePos({ x: 4, y: 5, z: 6 }, bad)).toBe(true);
    expect(bad).toEqual({ x: 4, y: 5, z: 6 });
  });

  it('ribbonStep drops a NaN point and restarts across a teleport', () => {
    const a = { x: 0, y: 1, z: 0 };
    const b = { x: 0, y: 1.5, z: 0 };
    expect(ribbonStep(undefined, a, b)).toBe('add');
    expect(ribbonStep({ x: 0.5, y: 1, z: 0 }, a, b)).toBe('add');
    expect(ribbonStep({ x: 50, y: 1, z: 0 }, a, b)).toBe('restart');
    expect(ribbonStep({ x: Number.NaN, y: 1, z: 0 }, a, b)).toBe('restart');
    expect(ribbonStep({ x: 0, y: 1, z: 0 }, { x: Number.NaN, y: 1, z: 0 }, b)).toBe('drop');
    expect(ribbonStep(undefined, a, { x: 0, y: Number.POSITIVE_INFINITY, z: 0 })).toBe('drop');
  });
});
