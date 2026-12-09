/**
 * The burn ending's first picture (playtest round 26: "the match close-up is dark, no flame is
 * visible"): the last page of the Chronik held before you in the dim morning, a match that flares
 * up at the right, comes to the page's lower corner and sets it alight. The flame is the only
 * light: it falls warm on the paper and, through the world's lantern light (`atmosphere.uLantern*`,
 * a point light with a radius), on the trough and the ground close by; everything else stays dark.
 *
 * Built from what the engine has: one page quad with the Chronik's burn shader (lit by the flame),
 * a stick, two flame quads and a few glowing points (fx/stage `GlowPoints`). No asset files. The
 * same on every graphics tier. Reduced motion / reduced flashing: a steady flame that already
 * stands at the corner (no flare, no flicker, no travel); the paper still catches.
 */
import {
  AdditiveBlending,
  BoxGeometry,
  DoubleSide,
  Group,
  Mesh,
  type Object3D,
  type PerspectiveCamera,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import { atmosphere } from '../../../world/atmosphere';
import { GlowPoints } from '../../fx/stage/common';

/** Seconds: the flame flares up, reaches the paper, the paper catches, the match is taken away. */
export const MATCH = { strike: 0.45, reach: 1.55, catch: 1.75, away: 2.45, out: 2.9 } as const;
/** The same picture as a still (reduced motion): the paper catches at once. */
export const MATCH_STILL = { catch: 0.7 } as const;

const smooth = (v: number) => {
  const c = Math.max(0, Math.min(1, v));
  return c * c * (3 - 2 * c);
};

/**
 * The flame at time t (pure, tests): `level` 0..1.3 how bright it burns (the flare overshoots),
 * `travel` 0..1 from where it was struck to the page's corner, `burn` 0..1 how far the page has
 * burnt. `steady`: reduced motion or reduced flashing.
 */
export function matchAt(t: number, steady: boolean): { level: number; travel: number; burn: number; lit: boolean } {
  if (steady) {
    const level = smooth(t / 0.5) * (1 - smooth((t - MATCH.away) / 0.5));
    return { level, travel: 1, burn: smooth((t - MATCH_STILL.catch) / 3.4), lit: level > 0.02 };
  }
  const up = smooth((t - MATCH.strike) / 0.12);
  // the flare: bright for a quarter second, then the flame settles
  const flare = 0.3 * Math.max(0, 1 - Math.abs(t - (MATCH.strike + 0.14)) / 0.22);
  const out = 1 - smooth((t - MATCH.away) / (MATCH.out - MATCH.away));
  const level = (up + flare * up) * out;
  return { level, travel: smooth((t - 0.8) / (MATCH.reach - 0.8)), burn: smooth((t - MATCH.catch) / 2.6), lit: level > 0.02 };
}

const PAGE_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWp;
uniform float uBurn;
void main() {
  vUv = uv;
  vec3 p = position;
  // a page held by its upper edge: it bows a little, and curls where it burns
  float corner = 1.0 - clamp(length((uv - vec2(1.0, 0.0)) * vec2(0.8, 1.0)), 0.0, 1.0);
  p.z += sin(uv.x * 3.14159) * 0.012 + corner * corner * 0.05 * uBurn;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWp = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
const PAGE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying vec3 vWp;
uniform float uBurn;
uniform float uLevel;
uniform vec3 uFlame;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  // the fire eats in from the lower right corner, where the match touched it, ragged
  float n = noise(vUv * 7.0 + 3.1) * 0.55 + noise(vUv * 19.0 - 1.7) * 0.25;
  float dc = length((vUv - vec2(1.0, 0.0)) * vec2(0.8, 1.0));
  float front = uBurn * 1.75 - dc - n * 0.32 + 0.12 * step(0.001, uBurn);
  if (front > 0.16) discard;
  float edge = smoothstep(0.0, 0.07, front) - smoothstep(0.07, 0.16, front);
  // paper with lines of writing in iron-gall ink
  vec3 paper = vec3(0.86, 0.8, 0.66);
  float row = fract(vUv.y * 15.0);
  float ink = step(0.55, row) * step(row, 0.82) * step(0.1, vUv.x) * step(vUv.x, 0.92) * step(vUv.y, 0.9)
    * step(0.3, noise(vec2(vUv.x * 34.0, floor(vUv.y * 15.0) * 3.7)));
  paper = mix(paper, vec3(0.2, 0.15, 0.12), ink * 0.72);
  float char = smoothstep(-0.3, 0.0, front);
  vec3 albedo = mix(paper, vec3(0.07, 0.045, 0.03), char);
  // the dim morning, then the flame: warm, close, falling off with the distance
  float d = distance(vWp, uFlame);
  float fall = 1.0 / (1.0 + (d * d) / 0.012);
  vec3 light = vec3(0.13, 0.14, 0.17) + vec3(1.55, 0.92, 0.42) * uLevel * fall;
  // and its own fire once it burns
  light += vec3(1.3, 0.6, 0.2) * smoothstep(-0.5, 0.0, front) * step(0.001, uBurn) * 0.55;
  vec3 col = albedo * light + vec3(2.6, 0.95, 0.2) * edge * 1.25;
  gl_FragColor = vec4(col, 1.0);
}
`;
const FLAME_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uLevel;
uniform float uTime;
uniform float uCore;
void main() {
  // a teardrop: round at the bottom, drawn out to a tip; it leans and breathes a little
  vec2 p = vUv * 2.0 - 1.0;
  p.x += sin(uTime * 9.0 + p.y * 2.5) * 0.07 * (p.y + 1.0);
  float w = mix(0.62, 0.05, smoothstep(-0.55, 1.0, p.y));
  float body = 1.0 - smoothstep(w * 0.55, w, abs(p.x));
  body *= smoothstep(-1.0, -0.72, p.y) * (1.0 - smoothstep(0.82, 1.0, p.y));
  vec3 outer = mix(vec3(1.0, 0.3, 0.04), vec3(1.0, 0.62, 0.14), smoothstep(-0.9, 0.1, -p.y));
  vec3 col = mix(outer, vec3(1.0, 0.9, 0.6), uCore);
  // the blue foot of a match flame
  col = mix(col, vec3(0.3, 0.45, 1.0), (1.0 - uCore) * smoothstep(-0.6, -0.95, p.y) * 0.6);
  float a = body * uLevel;
  gl_FragColor = vec4(col * a * (1.15 + 0.45 * uCore), a);
}
`;
const FLAT_VERT = /* glsl */ `
varying vec2 vUv;
varying float vLx;
void main() {
  vUv = uv;
  vLx = position.x;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const STICK_FRAG = /* glsl */ `
precision highp float;
varying float vLx;
uniform float uLevel;
uniform vec3 uColor;
uniform float uLen;
void main() {
  // lit from its own head: bright near the flame, dark towards the fingers
  float near = clamp(0.5 - vLx / uLen, 0.0, 1.0);
  float k = 0.1 + uLevel * (0.22 + 0.9 * near * near);
  gl_FragColor = vec4(uColor * k, 1.0);
}
`;

/** Size of the page in the picture (m). */
const PAGE_W = 0.26;
const PAGE_H = 0.34;
const STICK = 0.085;
/** The flame: a little larger than life, so it reads in a 640 × 360 picture. */
const FLAME_W = 0.044;
const FLAME_H = 0.088;

export class MatchPicture {
  readonly group = new Group();
  private readonly page: Mesh;
  private readonly stick: Mesh;
  private readonly head: Mesh;
  private readonly flame: Mesh;
  private readonly core: Mesh;
  private readonly glow = new GlowPoints(14, { additive: true, renderOrder: 72 });
  private readonly match = new Group();
  private readonly from = new Vector3(0.2, -0.07, -0.42);
  private readonly corner = new Vector3();
  private readonly world = new Vector3();
  private readonly sparks: { p: Vector3; v: Vector3; age: number; life: number }[] = [];
  private placed = false;
  private seed = 11;
  private rnd = () => ((this.seed = (this.seed * 16807) % 2147483647) / 2147483647);
  /** The flame's brightness now (0: no light), and where it is in the world. */
  level = 0;
  readonly at = new Vector3();

  constructor() {
    this.group.name = 'ending-match';
    this.group.matrixAutoUpdate = false;
    this.page = new Mesh(
      new PlaneGeometry(PAGE_W, PAGE_H, 10, 14),
      new ShaderMaterial({ vertexShader: PAGE_VERT, fragmentShader: PAGE_FRAG, uniforms: { uBurn: { value: 0 }, uLevel: { value: 0 }, uFlame: { value: new Vector3() } }, side: DoubleSide }),
    );
    // held a forearm's length before the eyes, leaning away at the top, a little to the left
    this.page.position.set(-0.05, 0.035, -0.52);
    this.page.rotation.set(-0.5, 0.16, -0.06, 'YXZ');
    this.page.frustumCulled = false;
    this.page.updateMatrix();
    this.corner.set(PAGE_W / 2 - 0.012, -PAGE_H / 2 + 0.012, 0.004).applyMatrix4(this.page.matrix);
    const flat = (frag: string, uniforms: Record<string, { value: unknown }>, additive = false) =>
      new ShaderMaterial({ vertexShader: FLAT_VERT, fragmentShader: frag, uniforms, ...(additive ? { transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending, side: DoubleSide } : {}) });
    this.stick = new Mesh(new BoxGeometry(STICK, 0.0045, 0.0045), flat(STICK_FRAG, { uLevel: { value: 0 }, uColor: { value: new Vector3(0.86, 0.72, 0.5) }, uLen: { value: STICK } }));
    this.stick.position.set(STICK / 2, 0, 0);
    this.head = new Mesh(new BoxGeometry(0.011, 0.0075, 0.0075), flat(STICK_FRAG, { uLevel: { value: 0 }, uColor: { value: new Vector3(0.3, 0.08, 0.05) }, uLen: { value: STICK } }));
    const flame = (w: number, h: number, core: number, order: number) => {
      const m = new Mesh(new PlaneGeometry(w, h), flat(FLAME_FRAG, { uLevel: { value: 0 }, uTime: { value: 0 }, uCore: { value: core } }, true));
      m.position.set(0, h * 0.42, 0);
      m.renderOrder = order;
      m.frustumCulled = false;
      return m;
    };
    this.flame = flame(FLAME_W, FLAME_H, 0, 73);
    this.core = flame(FLAME_W * 0.42, FLAME_H * 0.5, 1, 74);
    // the stick lies in the hand's line: the head (the group's origin) up and to the left, towards
    // the page, the other end down and to the right, where the fingers are
    this.match.add(this.stick, this.head);
    this.group.add(this.page, this.match, this.flame, this.core);
    for (const o of [this.stick, this.head]) o.frustumCulled = false;
    this.glow.points.renderOrder = 72;
  }

  /** Add the picture to a scene (the glow points live beside the group: they are in world space). */
  addTo(scene: Object3D): void {
    scene.add(this.group, this.glow.points);
  }

  /**
   * Per drawn frame. The picture is set up once in front of `camera` (the close-up's pose) and then
   * stays where it is in the world: when the camera lifts for the flying pages, the burning page
   * is left below, in your hands.
   */
  frame(t: number, dt: number, steady: boolean, camera: PerspectiveCamera, pxScale: number): void {
    if (!this.placed) {
      this.placed = true;
      camera.updateMatrixWorld();
      this.group.matrix.copy(camera.matrixWorld);
      this.group.matrixWorld.copy(camera.matrixWorld);
      this.group.updateMatrixWorld(true);
    }
    this.glow.points.visible = true;
    const m = matchAt(t, steady);
    this.level = m.level;
    // the match: from the lower right to the page's corner; taken away downwards when it has done its work
    const away = steady ? 0 : smooth((t - MATCH.away) / 0.5);
    const p = this.match.position.copy(this.from).lerp(this.corner, m.travel);
    p.x += away * 0.1;
    p.y -= away * 0.16;
    p.z += 0.012;
    this.match.rotation.set(0, 0, -0.62 + 0.2 * m.travel);
    this.match.visible = t >= (steady ? 0 : MATCH.strike - 0.1) && away < 1;
    // the flame stands upright over the head, whatever the stick's angle
    this.flame.position.set(p.x, p.y + FLAME_H * 0.42, p.z + 0.002);
    this.core.position.set(p.x, p.y + FLAME_H * 0.5 * 0.42 + 0.005, p.z + 0.003);
    const flick = steady ? 1 : 0.9 + 0.1 * Math.sin(t * 23) * Math.sin(t * 7.3 + 1);
    for (const f of [this.flame, this.core]) {
      const u = (f.material as ShaderMaterial).uniforms;
      u.uLevel!.value = Math.min(1, m.level) * flick;
      u.uTime!.value = steady ? 0 : t;
      f.visible = m.lit;
      f.scale.setScalar(0.75 + 0.35 * Math.min(1.3, m.level));
    }
    for (const s of [this.stick, this.head]) (s.material as ShaderMaterial).uniforms.uLevel!.value = Math.min(1, m.level);
    this.at.copy(this.flame.position).applyMatrix4(this.group.matrixWorld);
    const pu = (this.page.material as ShaderMaterial).uniforms;
    pu.uBurn!.value = m.burn;
    pu.uLevel!.value = m.level * flick;
    (pu.uFlame!.value as Vector3).copy(this.at);
    // the glow round the flame (a hot point, a halo, a wide warm veil) and sparks from the corner
    const g = this.glow;
    g.col.fill(0);
    const a = Math.min(1.2, m.level) * flick;
    g.pos.set([this.at.x, this.at.y, this.at.z, this.at.x, this.at.y, this.at.z, this.at.x, this.at.y, this.at.z], 0);
    g.col.set([2.6, 1.5, 0.5, a * 0.7, 2.4, 0.95, 0.22, a * 0.55, 1.6, 0.55, 0.12, a * 0.3], 0);
    g.size[0] = 0.05;
    g.size[1] = 0.16;
    g.size[2] = 0.4;
    const burning = m.burn > 0.02 && m.burn < 0.98;
    if (burning && !steady && this.sparks.length < 11 && this.rnd() < dt * 9) {
      const from = this.world.copy(this.corner).applyMatrix4(this.group.matrixWorld);
      this.sparks.push({ p: from.clone(), v: new Vector3((this.rnd() - 0.5) * 0.12, 0.16 + this.rnd() * 0.2, (this.rnd() - 0.5) * 0.12), age: 0, life: 0.7 + this.rnd() * 0.8 });
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i]!;
      s.age += dt;
      if (s.age >= s.life) {
        this.sparks.splice(i, 1);
        continue;
      }
      s.p.addScaledVector(s.v, dt);
    }
    this.sparks.forEach((s, i) => {
      const j = 3 + i;
      g.pos.set([s.p.x, s.p.y, s.p.z], j * 3);
      g.col.set([3.2, 1.3 * (1 - s.age / s.life), 0.3, 1 - s.age / s.life], j * 4);
      g.size[j] = 0.014;
    });
    g.commit(pxScale);
  }

  /** Out of the picture (a memory plays, the page has burnt): no light either. */
  hide(): void {
    this.level = 0;
    this.group.visible = false;
    this.glow.points.visible = false;
  }

  /** The flame as the world's lantern light: a small warm pool with a hard radius (call after the look is applied). */
  light(): void {
    if (this.level <= 0.01) return;
    atmosphere.uLantern.value.set(1, 0.58, 0.24).multiplyScalar(2.2 * Math.min(1.25, this.level));
    atmosphere.uLanternRadius.value = 3.2;
    atmosphere.uLanternPos.value.copy(this.at);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.glow.dispose();
    for (const m of [this.page, this.stick, this.head, this.flame, this.core]) {
      m.geometry.dispose();
      (m.material as ShaderMaterial).dispose();
    }
  }
}
