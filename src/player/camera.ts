import { type PerspectiveCamera, Vector3 } from 'three';
import { finiteOr, safeDt } from './guards';

/**
 * Third-person action camera (playtest round 8: first-person melee was unreadable — enemies sat
 * under the camera, behind the lantern or the HUD). An over-the-shoulder spring arm:
 *
 * - **pivot** at the character's head (stance height), the boom offset to the right shoulder so
 *   the character stands left of the crosshair and the view ahead stays open;
 * - **look** is the player's yaw / pitch (mouse, keyboard look) — the crosshair ray stays parallel to
 *   the first-person one, so measuring and examining aim as before;
 * - **collision** (round 10): the boom is swept from the shoulder towards the wanted camera spot
 *   against the footprint walls / props / interior walls (`blocked`) and never leaves the
 *   character's walkable space (`space`: outdoors stays outdoors, a room stays that room — no lens
 *   through a door, the Durchfahrt or a stair block, F-35); the camera stops in front of the first
 *   hit (pulls in at once, lets out slowly). Terrain is not a wall: a slope or the hohe Stufe behind
 *   the character **cranes** the boom up over the ground instead of shortening it into the head
 *   (F-07). A final sweep keeps the framed lens on the player's side of steep terrain and solid
 *   scenery. Tree trunks, ferns and decorative scattered rocks dither away where they
 *   stand between the lens and the character, the target or a speaker, or press against the lens
 *   (`seeThrough.ts`, SEE_GLSL in world/atmosphere.ts; F-03 / F-15 / F-21);
 * - **close walls**: the compressed boom stays near shoulder height. The shoulder offset shrinks
 *   and head framing gives way to the player's view direction. The nearby character fades;
 * - **zoom** (wheel) 1.8–8 m; **fights** pull the boom back and up so every nearby enemy fits
 *   (`hints.fight`, written by combat each frame), and an enemy passing the lens lifts the camera
 *   over it (F-08); **rooms** (a ceiling over the character) use a closer, higher, narrower preset
 *   (F-31); a **conversation** (`hints.focus`, npc) frames a two-shot from the side — the character
 *   left, the speaker right, both heads above the dialogue box (`twoShot`, F-31).
 *
 * First person (`mode = 'first'`, settings „Kamera“) and the spirit view keep the old eye camera.
 * Pure maths over a small world interface (tests/camera.test.ts).
 *
 * **Photo mode** (src/systems/photo, additive; nothing changes while it is off): `setPhoto(true)`
 * puts the lens where the phone is held, at the eyes and a hand ahead of the face (`PHOTO_AHEAD`),
 * and hides the character (boom 0). `setPhotoBlend(k)` (TASK-005, the phone coming out) glides the
 * third-person camera into that lens: k < 1 places the camera as usual and then moves it k of the
 * way to the lens (the caller eases k), so the character stays in view until the end; first
 * person always cuts to the lens. `setFovScale(k)` narrows the field of view k-fold (the phone's
 * 2× zoom: the focal length doubles), eased unless reduced motion. `snapFov(camera)` ends the
 * zoom at once (a forced close: a cut scene, a fight, death): the base fov is written in the same
 * frame and the rig lets go of `camera.fov` — while the scale is 1 and nothing is easing, the rig
 * never writes the fov (a cinematic takeover captures and restores it). Tests: tests/camera-photo.test.ts.
 */
export type CameraMode = 'third' | 'first';

declare module '../debug/hooks' {
  interface KqHooks {
    /** Third-person camera rig (src/player/camera.ts): what it did last frame, for tests. */
    camera?: { state(): RigDebug & { mode: CameraMode; third: boolean; see: boolean; seeTarget: boolean; fightHints: number } };
  }
}

export interface DoorView {
  x: number;
  z: number;
  /** Unit normal into the hall. */
  nx: number;
  nz: number;
  width: number;
}

export interface CameraWorld {
  /** Ground height; `y` (optional) picks the storey near that height inside a walkable building. */
  heightAt(x: number, z: number, y?: number): number;
  /**
   * Is a circle (x, z, r) inside a wall, a building footprint, a prop or an interior wall? `y`
   * (optional): the height the lens passes at; a low prop whose top lies below it does not block
   * (a trough, a boulder, a knee-high wall: the boom goes over them).
   */
  blocked(x: number, z: number, r: number, y?: number): boolean;
  /**
   * Tree trunks near a point (kept for callers; round 10: the boom no longer collides with trunks,
   * they dither away instead).
   */
  trunks?(x: number, z: number, r: number, fn: (tx: number, tz: number, tr: number, top: number) => void): void;
  /** Highest the camera may be at the player's spot (a room's ceiling), or null outdoors. */
  ceiling?(x: number, z: number, feetY: number): number | null;
  /**
   * The walkable space a point belongs to at about feet height y: −1 outdoors, ≥ 0 a room, −2
   * inside a building but in no room (wall mass, a door's reveal). The boom never leaves the
   * character's space. Without it everything is one space.
   */
  space?(x: number, z: number, feetY: number): number;
  /** Third-person space can connect open archways to outdoors. */
  walkSpace?(x: number, z: number, feetY: number): number;
  /** Lintel height inside an open door passage, or null outside one. */
  doorCeiling?(x: number, z: number, feetY: number): number | null;
  /**
   * Is a point outside the room `space` in the view through one of its open double doors (the
   * passage and a few metres beyond it, inside the opening's width)? The boom may stay there:
   * walking through such a door the camera follows through it instead of being pressed into the
   * wall behind the character (round 22, the Festsaal's door from the Prunktreppe).
   */
  doorView?(x: number, z: number, feetY: number, space: number, view?: DoorView): boolean;
}

/** Written by systems each frame (one frame late is fine): what the camera should frame. */
export interface CameraHints {
  /** Enemies in the fight (x, z, body radius, top height above the feet); [] = no fight. */
  fight: { x: number; z: number; r: number; top: number }[];
  /** A conversation partner's head (npc): the camera frames a two-shot of the character and the speaker. */
  focus: { x: number; y: number; z: number } | null;
  /** A big body (boss) close by: raise the camera more. */
  boss: number;
  /** Big bodies (bosses) the boom may not pass through: it goes over them instead (x, z, r, top above ground). */
  bodies?: { x: number; z: number; r: number; top: number }[];
}

const NO_BODIES: NonNullable<CameraHints['bodies']> = [];

export const cameraHints: CameraHints = { fight: [], focus: null, boss: 0, bodies: [] };

export const ZOOM_MIN = 1.8;
export const ZOOM_MAX = 8;
/** Shoulder offset (m to the right of the pivot) and the camera's lift above the pivot. */
const SHOULDER = 0.62;
/**
 * Shoulder in a fight (playtest round 9: "the enemy I was fighting sat exactly behind the
 * surveyor's body" at 0.62 m): the character moves well left of the crosshair.
 */
export const SHOULDER_FIGHT = 1.1;
/** Third-person pitch range (rad: −55° … +35°) and the level it eases back to while walking. */
export const PITCH_MIN_3P = -0.96;
export const PITCH_MAX_3P = 0.61;
export const PITCH_REST_3P = -0.21;
const LIFT = 0.18;
/** Closest the camera may come to a wall / the ground (m). */
const CLEAR = 0.28;
const GROUND_CLEAR = CLEAR + 0.12;
/** Shortest boom: closer than this and the character's head would fill the view (it fades). */
export const BOOM_MIN = 0.55;
/** At short range the avatar fades and the view favours the player's aim over head framing. */
export const NEAR_COMFORT = 1.2;
const NEAR_PITCH_MIN = -0.6;
/** Highest the boom cranes up over rising ground behind the character (m). */
export const CRANE_MAX = 2.6;
/** Outdoor side clearance tested only when a ridge uses up the vertical crane. */
const RIDGE_SIDES = [-0.32, 0.32] as const;
/** Indoor preset (round 10, F-31): a closer, higher boom with a narrower shoulder. */
export const INDOOR_BOOM = 2.3;
const INDOOR_LIFT = 0.32;
const INDOOR_SHOULDER = 0.5;
/** An enemy closer than this to the lens (m from its body) lifts the camera over it (F-08). */
export const ENEMY_CLEAR = 1.3;
/**
 * Indoors the fight lifts raise the lens at most this much per metre it stands back from the head
 * (about 35°); the walking camera's own height stays (round 17).
 */
export const INDOOR_STEEP = 0.7;
/** Sweep step along the boom (m): thinner than twice the probe radius, so no wall slips through. */
const STEP = 0.25;
/** Keep phone sweeps within 10 m at the same spacing as the boom. */
const PHONE_SWEEP_MAX_STEPS = 40;
/** Photo mode: the phone a hand ahead of the eyes (m, horizontal) and a little below them. */
export const PHOTO_AHEAD = 0.32;
export const PHOTO_DROP = 0.06;

const _f = new Vector3();
const _r = new Vector3();
const _s = new Vector3();
const _c = new Vector3();
const _lens = new Vector3();
const _shot = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };

const smooth01 = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Ease `cur` towards `want` at `up` / `down` per second (instant when `snap`). */
function ease(cur: number, want: number, up: number, down: number, dt: number, snap: boolean): number {
  return snap ? want : cur + (want - cur) * Math.min(1, dt * (want > cur ? up : down));
}

/**
 * Keep a point in frame (pure; tested): the extra pitch (rad, < 0 tilts the view down) so that
 * the point (tx, ty, tz) seen from the camera (cx, cy, cz) with view yaw / pitch sits between
 * `low` and `high` in normalised screen height (−1 bottom … 1 top). `fovV` in degrees.
 */
export function frameTilt(cx: number, cy: number, cz: number, tx: number, ty: number, tz: number, yaw: number, pitch: number, fovV: number, low = -0.62, high = 0.85): number {
  const fwd = Math.max(0.05, (tx - cx) * -Math.sin(yaw) + (tz - cz) * -Math.cos(yaw));
  const e = Math.atan2(ty - cy, fwd);
  const tanH = Math.tan((fovV * Math.PI) / 360);
  const hi = e - Math.atan(low * tanH);
  const lo = e - Math.atan(high * tanH);
  const p = Math.min(hi, Math.max(lo, pitch));
  // NaN anywhere (a point at the lens, a broken fov): no tilt rather than a NaN view (F-15)
  return Number.isFinite(p - pitch) ? p - pitch : 0;
}

/**
 * A conversation's two-shot (pure; tested): the camera behind and to the side of the character
 * (head at p) so the character stands left and the speaker (head at s) right of the middle, both
 * heads above the centre (the dialogue box covers the lower third). `side` +1 = camera on the
 * right of the line from the character to the speaker, −1 = the mirror (character right).
 */
export function twoShot(px: number, py: number, pz: number, sx: number, sy: number, sz: number, side: number, fovV: number, out: { x: number; y: number; z: number; yaw: number; pitch: number }): typeof out {
  // nothing to frame: the caller keeps its last good camera (F-15)
  if (!Number.isFinite(px + py + pz)) return out;
  if (!Number.isFinite(sx + sy + sz)) {
    sx = px;
    sy = py;
    sz = pz - 1;
  }
  side = side < 0 ? -1 : 1;
  fovV = finiteOr(fovV, 70);
  let ux = sx - px;
  let uz = sz - pz;
  const L = Math.hypot(ux, uz);
  if (L > 1e-6) {
    ux /= L;
    uz /= L;
  } else {
    // the speaker on the character's spot: any line will do
    ux = 0;
    uz = -1;
  }
  const D = Math.max(0.6, L);
  const back = 1.0 + 0.1 * Math.min(4, D);
  const off = (1.25 + 0.15 * Math.min(4, D)) * side;
  // right of the line p → s is (−uz, ux)
  out.x = px - ux * back - uz * off;
  out.z = pz - uz * back + ux * off;
  out.y = Math.max(py, sy) + 0.3;
  const ax = px + ux * D * 0.5;
  const az = pz + uz * D * 0.5;
  const ay = (py + sy) / 2;
  out.yaw = Math.atan2(-(ax - out.x), -(az - out.z));
  const tanH = Math.tan((fovV * Math.PI) / 360);
  out.pitch = Math.atan2(ay - out.y, Math.hypot(ax - out.x, az - out.z)) - Math.atan(0.22 * tanH);
  return out;
}

export interface RigInput {
  /** Feet (interpolated). */
  x: number;
  y: number;
  z: number;
  /** Pivot height above the feet (the stance's eye height). */
  eye: number;
  yaw: number;
  pitch: number;
  dt: number;
  reducedMotion: boolean;
  /** Spirit view: fly as a free eye. */
  flying: boolean;
}

/** What the rig did last frame (debug hook `kq.camera`, e2e). */
export interface RigDebug {
  /** Boom length before the terrain crane (m). */
  distance: number;
  /** Lens to the character's head (m). */
  head: number;
  /** Crane over the ground and lift over a passing enemy (m). */
  crane: number;
  enemyLift: number;
  /** Extra pitch that keeps the head in frame (rad). */
  tilt: number;
  /** 0..1 indoor preset, 0..1 conversation two-shot. */
  indoor: number;
  focus: number;
  /** The character's walkable space (−1 outdoors) and the lens's. */
  space: number;
  lensSpace: number;
}

/** The boom length a new game starts with (m). */
export const ZOOM_REST = 3.6;

export class CameraRig {
  mode: CameraMode = 'third';
  /** Boom length the player chose (wheel). */
  private boomZoom = ZOOM_REST;
  get zoom(): number { return this.boomZoom; }
  set zoom(value: number) {
    this.boomZoom = Number.isFinite(value) ? Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, value)) : ZOOM_REST;
  }
  /** Current boom length after collision and smoothing (m; 0 in first person). */
  distance = 0;
  /** Outdoor sightline limit measured from the pivot after framing. Null while unrestricted. */
  private lensLimit: number | null = null;
  /** Smoothed fight pull-back (m) and lift (m). */
  private pull = 0;
  private lift = 0;
  /** Smoothed extra lift that carries the boom over a big body (m). */
  private bodyLift = 0;
  /** Smoothed shoulder offset (shrinks when a wall is at the right shoulder, and in a two-shot). */
  private shoulder = SHOULDER;
  private readonly pivot = new Vector3();
  private readonly door: DoorView = { x: 0, z: 0, nx: 0, nz: 0, width: 0 };
  private readonly boomSweep = { free: 0, craneK: 0 };
  private pivotInit = false;
  /** 0..1 how far a conversation's two-shot has taken over the view. */
  private focusMix = 0;
  /** The two-shot's side (+1 / −1, chosen when a conversation starts) and its smoothed camera. */
  private shotSide = 1;
  private readonly shot = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  private shotInit = false;
  /** Smoothed: terrain crane, lift over an enemy at the lens, keep-in-frame tilt, indoor preset. */
  private crane = 0;
  private enemyLift = 0;
  private tilt = 0;
  private indoor = 0;
  /** Effective mode last frame (the avatar hides in first person). */
  thirdPerson = false;
  readonly debug: RigDebug = { distance: 0, head: 0, crane: 0, enemyLift: 0, tilt: 0, indoor: 0, focus: 0, space: -1, lensSpace: -1 };
  /** The last camera placement that was finite (F-15: a NaN never reaches the camera). */
  private readonly good = new Vector3();
  private goodYaw = 0;
  private goodPitch = 0;
  private goodInit = false;
  /** Photo mode (src/systems/photo): the lens at the phone, the character hidden. */
  private photo = false;
  /** Photo input ends as soon as lowering starts, even while its camera glide is active. */
  photoInput = false;
  private lensPlaced = false;
  /** A gliding lens close enough to see through the avatar's near side. */
  photoNearBody = false;
  /** The forward lens position also needs space for the raised hand and phone. */
  photoHandBlocked = false;
  /** How far the camera has glided into the phone's lens (1 = there; TASK-005). */
  private photoBlend = 1;
  /** Wanted and current field-of-view narrowing (1 = the settings' fov, 2 = the phone's 2×). */
  private fovWant = 1;
  private fovK = 1;
  /** The fov the settings set (read back whenever someone else wrote camera.fov) and the one we set. */
  private fovBase = 0;
  private fovSet = -1;

  /**
   * Photo mode on / off (src/systems/photo). Off restores the boom from scratch. `glide` (the
   * phone coming out or going back, TASK-005): the third-person boom keeps running, because the
   * camera glides in from it (on) or has just glided out onto it (off).
   */
  setPhoto(on: boolean, glide = false): void {
    this.lensPlaced = false;
    this.photoNearBody = false;
    this.photoHandBlocked = false;
    this.photoInput = on;
    if (on === this.photo) return;
    this.photo = on;
    if (!glide) this.pivotInit = false;
  }

  /** How far (0..1, eased by the caller) the third-person camera has glided into the phone's lens. */
  setPhotoBlend(k: number): void {
    this.photoBlend = Number.isFinite(k) ? Math.max(0, Math.min(1, k)) : 1;
    if (this.photoBlend < 1) this.lensPlaced = false;
  }

  get photoGlide(): number {
    return this.photoBlend;
  }

  /** The finder has faded in once the raise reaches the lens. */
  get photoFinder(): boolean {
    return this.photo && this.photoBlend >= 1;
  }

  get photoLensPlaced(): boolean {
    return this.lensPlaced;
  }

  get photoMode(): boolean {
    return this.photo;
  }

  /** Narrow the field of view k-fold (≥ 1; photo zoom). 1 = the settings' fov. */
  setFovScale(k: number): void {
    this.fovWant = Number.isFinite(k) ? Math.max(1, Math.min(4, k)) : 1;
  }

  /**
   * End the fov narrowing now (photo mode's forced close): scale 1, the base (settings) fov
   * written to the camera in this call, no easing and no later writes. A camera the rig never
   * narrowed is left alone.
   */
  snapFov(camera: PerspectiveCamera): void {
    if (this.fovSet >= 0) {
      // somebody else (the settings) wrote the fov since our last write: that is the base
      if (camera.fov !== this.fovSet) this.fovBase = camera.fov;
      const base = this.fovBase || 70;
      if (camera.fov !== base) {
        camera.fov = base;
        camera.updateProjectionMatrix();
      }
    }
    this.fovWant = 1;
    this.fovK = 1;
    this.fovSet = -1;
  }

  get fovScale(): number {
    return this.fovK;
  }

  /** The narrowing asked for (setFovScale), before easing. */
  get fovWanted(): number {
    return this.fovWant;
  }

  /** Apply the fov narrowing (only while one is wanted or still easing back). */
  private applyFov(camera: PerspectiveCamera, dt: number, instant: boolean): void {
    if (this.fovWant === 1 && this.fovK === 1 && this.fovSet < 0) return;
    // somebody else (the settings) wrote the fov: that is the new base
    if (camera.fov !== this.fovSet) this.fovBase = camera.fov;
    this.fovK = instant ? this.fovWant : this.fovK + (this.fovWant - this.fovK) * Math.min(1, dt * 12);
    if (Math.abs(this.fovK - this.fovWant) < 0.002) this.fovK = this.fovWant;
    const base = this.fovBase || 70;
    const fov = this.fovK === 1 ? base : (2 * Math.atan(Math.tan((base * Math.PI) / 360) / this.fovK) * 180) / Math.PI;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    // back at the base: hand the fov back to the settings
    this.fovSet = this.fovK === 1 && this.fovWant === 1 ? -1 : camera.fov;
  }

  /** Find an eye-level phone position, trying in front of the face before the player's spot. */
  private lensSpot(o: RigInput, world: CameraWorld, out: Vector3, space: number): boolean {
    const eye = o.y + Math.max(0.5, o.eye - PHOTO_DROP);
    const dx = -Math.sin(o.yaw) * PHOTO_AHEAD;
    const dz = -Math.cos(o.yaw) * PHOTO_AHEAD;
    for (let ahead = 1; ahead >= 0; ahead--) {
      const x = o.x + dx * ahead;
      const z = o.z + dz * ahead;
      const floor = world.heightAt(x, z, o.y);
      const y = Math.max(eye, floor + CLEAR);
      // A doorway reveal shares the wall-mass marker. Check the destination's space there.
      const lensSpace = space === -2 ? world.space?.(x, z, o.y) ?? -1 : space;
      const lintel = lensSpace === -2 ? world.doorCeiling?.(x, z, o.y) ?? null : null;
      if (!this.photoClear(world, x, y, z, o.y, lensSpace, floor, lintel)) continue;
      // A clear destination can still sit past a wall or beneath a shallower part of a lintel.
      if (ahead && this.sweep(world, o.x, o.z, x, z, o.y, space, 0, eye, y, true) < 1) continue;
      out.set(x, y, z);
      return true;
    }
    return false;
  }

  private placePhoto(camera: PerspectiveCamera, o: RigInput): void {
    camera.position.copy(_lens);
    this.lensPlaced = true;
    camera.rotation.set(o.pitch, o.yaw, 0, 'YXZ');
    this.distance = 0;
    this.pivotInit = false;
    this.focusMix = 0;
    this.shotInit = false;
    this.good.copy(camera.position);
    this.goodYaw = o.yaw;
    this.goodPitch = o.pitch;
    this.goodInit = true;
    this.debug.distance = 0;
    this.debug.head = 0;
  }

  /** Wheel notches → zoom. */
  addZoom(notches: number): void {
    if (!notches || !Number.isFinite(notches)) return;
    // photo mode: the wheel is the phone's 1× / 2× (away from you = 2×); the boom keeps its length
    if (this.photoInput) {
      this.setFovScale(notches < 0 ? 2 : 1);
      return;
    }
    this.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, this.zoom * Math.pow(1.12, notches)));
  }

  /** Snap the smoothing (teleports, loads). */
  reset(): void {
    this.pivotInit = false;
    this.distance = 0;
  }

  /**
   * Snap the smoothing and drop what a fight or a tight spot left in it (a wake after a knockout):
   * no pull-back, lift or head-keeping tilt carried over, so the view does not open looking down
   * at the head. The player's chosen boom length stays.
   */
  settle(): void {
    this.reset();
    this.pull = this.lift = this.bodyLift = 0;
    this.crane = this.enemyLift = this.tilt = 0;
  }

  /**
   * Is (x, z) free for the lens: no wall, and in the character's walkable space? With `y` (the
   * height the lens passes at) a low prop that ends `CLEAR` below it does not count.
   */
  private free(world: CameraWorld, x: number, z: number, feetY: number, space0: number, photo = false, y?: number): boolean {
    if (world.blocked(x, z, CLEAR * 0.8, y === undefined ? undefined : y - CLEAR)) return false;
    const space = photo ? world.space : world.walkSpace ?? world.space;
    if (space && space0 !== -2 && space(x, z, feetY) !== space0 && !(!photo && world.doorView?.(x, z, feetY, space0))) return false;
    return true;
  }

  private photoClear(world: CameraWorld, x: number, y: number, z: number, feetY: number, space: number, floor = world.heightAt(x, z, feetY), lintel: number | null = null): boolean {
    if ((space === -2 && lintel === null) || !Number.isFinite(x + y + z)) return false;
    const ceiling = world.ceiling?.(x, z, feetY) ?? Infinity;
    return y >= floor + CLEAR && y <= Math.min(ceiling, lintel ?? Infinity) - CLEAR &&
      this.free(world, x, z, feetY, space, true);
  }

  private photoClearAt(world: CameraWorld, x: number, y: number, z: number, feetY: number, space: number): boolean {
    const at = space === -2 ? world.space?.(x, z, feetY) ?? -1 : space;
    const lintel = at === -2 ? world.doorCeiling?.(x, z, feetY) ?? null : null;
    return this.photoClear(world, x, y, z, feetY, at, undefined, lintel);
  }

  /** The shoulder offset for this boom length: shrinks as the boom gets short (a short boom at full
   *  offset would park the lens beside the ear). */
  private shoulderOffset(width: number, distance: number): number {
    return width * (0.45 + 0.55 * smooth01(BOOM_MIN, NEAR_COMFORT + 0.4, distance));
  }

  /** How far the lens may sit beside the pivot, up to `reach`. Sweeps outward from the pivot so a
   *  clear sample beyond a thin wall cannot hide the wall. */
  private shoulderRoom(world: CameraWorld, reach: number, feetY: number, space: number): number {
    return reach * this.sweep(world, this.pivot.x, this.pivot.z, this.pivot.x + _r.x * reach, this.pivot.z + _r.z * reach, feetY, space, 0, undefined, undefined, false, this.pivot.y);
  }

  private clearShoulder(world: CameraWorld, width: number, distance: number, feetY: number, space: number): number {
    const offset = this.shoulderOffset(width, distance);
    return Math.min(offset, this.shoulderRoom(world, offset, feetY, space));
  }

  /** The boom ends at walls, room boundaries or steep ridges, and cranes over smaller slopes. */
  private sweepBoom(world: CameraWorld, feetY: number, space: number, boom: number, side = 0): { free: number; craneK: number } {
    const result = this.boomSweep;
    result.free = boom;
    result.craneK = 0;
    const steps = Math.max(1, Math.ceil(boom / STEP));
    for (let i = 1; i <= steps; i++) {
      const t = (i / steps) * boom;
      const x = _s.x + (_r.x * side - _f.x) * t;
      const y = _s.y - _f.y * t;
      const z = _s.z + (_r.z * side - _f.z) * t;
      if (!this.free(world, x, z, feetY, space, false, y)) {
        result.free = Math.max(BOOM_MIN, t - 0.2);
        break;
      }
      if (t > 0.5) {
        const def = world.heightAt(x, z, feetY) + GROUND_CLEAR - y;
        if (def > 0) result.craneK = Math.max(result.craneK, def / t);
        if (result.craneK * t > CRANE_MAX) {
          result.free = Math.max(BOOM_MIN, Math.min(t - 0.2, CRANE_MAX / result.craneK));
          break;
        }
      }
    }
    return result;
  }

  /**
   * Free fraction (0..1) of a → b, with optional backoff and height checks. `over`: the height of a
   * level sweep without ay / by (the shoulder), for passing over low props.
   */
  private sweep(world: CameraWorld, ax: number, az: number, bx: number, bz: number, feetY: number, space0: number, backoff = STEP, ay?: number, by = ay, phone = false, over?: number): number {
    const L = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(L / (phone ? STEP / 2 : STEP)));
    if (phone && n > PHONE_SWEEP_MAX_STEPS) return 0;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const x = i === n ? bx : ax + (bx - ax) * t;
      const z = i === n ? bz : az + (bz - az) * t;
      const y = ay === undefined || by === undefined ? undefined : i === n ? by : ay + (by - ay) * t;
      const clear = phone && y !== undefined
        ? this.photoClearAt(world, x, y, z, feetY, space0)
        : this.free(world, x, z, feetY, space0, false, y ?? over) && (y === undefined || !(y < world.heightAt(x, z, feetY) + GROUND_CLEAR - 0.001));
      if (!clear) return Math.max(0, (i - 1) / n - backoff / Math.max(L, STEP));
    }
    return 1;
  }

  /** Back to the last good placement and restart every smoothed state (F-15). */
  private fallBack(camera: PerspectiveCamera): void {
    if (this.goodInit) {
      camera.position.copy(this.good);
      camera.rotation.set(this.goodPitch, this.goodYaw, 0, 'YXZ');
    }
    this.pivotInit = false;
    this.distance = this.zoom;
    this.pull = this.lift = this.bodyLift = 0;
    this.crane = this.enemyLift = this.tilt = this.indoor = 0;
    this.shoulder = SHOULDER;
    this.focusMix = 0;
    this.shotInit = false;
  }

  /** Place the camera. Returns true in third person. */
  update(camera: PerspectiveCamera, o: RigInput, world: CameraWorld, hints: CameraHints = cameraHints): boolean {
    const dt = safeDt(o.dt);
    const third = this.mode === 'third' && !o.flying;
    this.thirdPerson = third;
    this.lensPlaced = false;
    this.photoNearBody = false;
    this.photoHandBlocked = false;
    // a broken input (NaN feet or look): hold the last good camera rather than pass it on (F-15)
    if (!Number.isFinite(o.x + o.y + o.z + o.yaw + o.pitch + o.eye)) {
      this.fallBack(camera);
      return third;
    }
    this.applyFov(camera, dt, o.reducedMotion);
    // photo mode: the lens at the phone; while the phone comes out (third person) the camera glides
    // there from its usual spot below
    const playerSpace = (third || (this.photo && !o.flying)) ? world.space?.(o.x, o.z, o.y) ?? -1 : -1;
    const photoLensClear = this.photo && !o.flying && this.lensSpot(o, world, _lens, playerSpace);
    if (this.photo) this.photoHandBlocked = !photoLensClear || (_lens.x === o.x && _lens.z === o.z);
    if (photoLensClear && (!third || this.photoBlend >= 1)) {
      this.placePhoto(camera, o);
      return third;
    }
    camera.rotation.set(o.pitch, o.yaw, 0, 'YXZ');
    if (!third) {
      camera.position.set(o.x, o.y + o.eye, o.z);
      this.distance = 0;
      this.pivotInit = false;
      this.focusMix = 0;
      this.shotInit = false;
      this.good.copy(camera.position);
      this.goodYaw = o.yaw;
      this.goodPitch = o.pitch;
      this.goodInit = true;
      return false;
    }
    const snap = !this.pivotInit;
    // pivot: the head, smoothed a little in height only (steps and slopes do not jolt the view)
    const py = o.y + Math.max(0.55, o.eye * 0.94 + 0.08);
    if (!this.pivotInit || Math.abs(this.pivot.y - py) > 3 || Math.hypot(this.pivot.x - o.x, this.pivot.z - o.z) > 6) {
      this.pivot.set(o.x, py, o.z);
      this.pivotInit = true;
      this.distance = this.zoom;
      this.lensLimit = null;
      this.crane = this.enemyLift = this.tilt = 0;
    } else {
      this.pivot.x = o.x;
      this.pivot.z = o.z;
      this.pivot.y += (py - this.pivot.y) * Math.min(1, dt * 14);
    }
    const instant = o.reducedMotion || snap;
    // a room over the character: the closer, higher indoor preset (F-31)
    const walkSpace = world.walkSpace ?? world.space;
    const walkingSpace = walkSpace?.(o.x, o.z, o.y) ?? -1;
    const ceilAt = world.ceiling?.(o.x, o.z, o.y) ?? null;
    const ceil = ceilAt !== null && Number.isFinite(ceilAt) ? ceilAt : null;
    this.indoor = ease(this.indoor, ceil !== null && (!world.walkSpace || walkingSpace !== -1) ? 1 : 0, 3, 3, dt, instant);
    const ind = this.indoor;
    // the character's walkable space (a door's reveal counts as the side the boom comes from)
    let space0 = walkingSpace;
    // fight framing: pull back until every enemy near the player fits, and lift the view
    let wantPull = 0;
    let wantLift = 0;
    if (hints.fight.length) {
      let spread = 0;
      let top = 0;
      for (const e of hints.fight) {
        const d = Math.hypot(e.x - o.x, e.z - o.z) + e.r;
        if (!(d <= 16) || !Number.isFinite(e.top)) continue;
        spread = Math.max(spread, d);
        top = Math.max(top, e.top);
      }
      if (spread > 0) {
        wantPull = Math.min(3.4, 0.8 + Math.max(0, spread - 2.5) * 0.32 + Math.max(0, top - 2) * 0.35);
        wantLift = Math.min(1.0, 0.45 + Math.max(0, top - 2) * 0.12);
      }
    }
    if (hints.boss > 0 && Number.isFinite(hints.boss)) {
      wantPull = Math.max(wantPull, Math.min(4.5, 1.2 + hints.boss * 0.6));
      wantLift = Math.max(wantLift, Math.min(1.2, 0.35 + hints.boss * 0.15));
    }
    const hf = hints.focus;
    const focus = hf && Number.isFinite(hf.x + hf.y + hf.z) ? hf : null;
    if (focus) {
      wantPull = 0;
      wantLift = 0;
    }
    // rooms are small: a fight indoors pulls back less
    wantPull *= 1 - 0.6 * ind;
    const fe = o.reducedMotion ? 1 : Math.min(1, dt * (wantPull > this.pull ? 2.2 : 1.1));
    this.pull += (wantPull - this.pull) * fe;
    this.lift += (wantLift - this.lift) * fe;
    let boom = this.zoom + this.pull + (Math.min(this.zoom, INDOOR_BOOM) - this.zoom) * ind;
    let wantShoulder = hints.fight.length || hints.boss > 0 ? SHOULDER_FIGHT : SHOULDER;
    wantShoulder += (INDOOR_SHOULDER - wantShoulder) * ind;

    const cy = Math.cos(o.yaw);
    const sy = Math.sin(o.yaw);
    const cp = Math.cos(o.pitch);
    _f.set(-sy * cp, Math.sin(o.pitch), -cy * cp);
    _r.set(cy, 0, -sy);
    if (space0 === -2 && walkSpace) {
      // standing in a doorway: the side behind the character is the space the boom keeps to
      space0 = walkSpace(o.x + sy * 0.9, o.z + cy * 0.9, o.y);
    }
    // the shoulder: shrink it when a wall stands right beside the head, and as the boom gets short.
    // A shoulder wider than the wall allows is pulled in at once; widening eases.
    const offset = this.shoulderOffset(wantShoulder, this.distance);
    const allowed = this.shoulderRoom(world, Math.max(this.shoulder, offset), o.y, space0);
    const closeShoulder = Math.min(offset, allowed);
    this.shoulder = Math.min(this.shoulder, allowed);
    this.shoulder += (closeShoulder - this.shoulder) * Math.min(1, dt * 6);
    let shoulder = this.shoulder;
    let doorFraming = 0;
    const door = this.door;
    door.width = 0;
    if (!focus && space0 >= 0 &&
        world.doorView?.(o.x, o.z, o.y, space0, door) && door.width > 0) {
      const along = (o.x - door.x) * door.nx + (o.z - door.z) * door.nz;
      const into = _f.x * door.nx + _f.z * door.nz;
      if (into > 0.8) {
        const halfFov = Math.tan((camera.fov || 70) * Math.PI / 360) * camera.aspect;
        const maxBack = Math.min(0.9, (door.width / 2 - 0.08) / Math.max(0.8, halfFov * 0.9));
        const approach = smooth01(-2.2, 0, along);
        const overhang = boom * into - along;
        doorFraming = approach * (1 - smooth01(0, 0.5, -overhang));
        const through = Math.max(0.9, (along + maxBack) / into);
        boom -= Math.max(0, boom - through) * approach;
        const across = (o.x - _f.x * boom - door.x) * door.nz - (o.z - _f.z * boom - door.z) * door.nx;
        const right = _r.x * door.nz - _r.z * door.nx;
        shoulder += (-across / right - shoulder) * doorFraming;
      }
    }
    _s.copy(this.pivot).addScaledVector(_r, shoulder);
    _s.y += LIFT + this.lift + INDOOR_LIFT * ind;
    if (ceil !== null) _s.y = Math.min(_s.y, Math.max(this.pivot.y, ceil - CLEAR - 0.1));
    // a big body (a boss) between the lens and the character: the boom goes over it, not through
    // it (playtest round 9: the camera sat inside the Pikeur's ghost horse)
    let needLift = 0;
    for (const b of hints.bodies ?? NO_BODIES) {
      if (!Number.isFinite(b.x + b.z + b.r + b.top)) continue;
      for (let t = 0.6; t <= boom; t += 0.4) {
        const x = _s.x - _f.x * t;
        const z = _s.z - _f.z * t;
        if (Math.hypot(x - b.x, z - b.z) > b.r + 0.5) continue;
        const top = world.heightAt(b.x, b.z) + b.top + 0.4;
        const y = _s.y + this.bodyLift - _f.y * t;
        needLift = Math.max(needLift, finiteOr(Math.min(3, top - (y - this.bodyLift)), 0));
      }
    }
    this.bodyLift += (Math.max(0, needLift) - this.bodyLift) * Math.min(1, dt * (needLift > this.bodyLift ? 4 : 1.2));
    _s.y += this.bodyLift;
    let { free, craneK } = this.sweepBoom(world, o.y, space0, boom);
    if (!door.width && o.reducedMotion && free > this.distance) {
      // Extending widens the shoulder. Test the resulting path before cutting there so a
      // stationary corner cannot alternate between clearing the narrow boom and hitting the wide one.
      const extended = this.clearShoulder(world, wantShoulder, free, o.y, space0);
      const shift = extended - this.shoulder;
      _s.addScaledVector(_r, shift);
      const clearance = this.sweepBoom(world, o.y, space0, boom);
      if (clearance.free >= free) {
        this.shoulder = extended;
        craneK = clearance.craneK;
      } else {
        _s.addScaledVector(_r, -shift);
        free = this.distance;
      }
    }
    let side = 0;
    if (!doorFraming && space0 >= 0 && !focus && free < boom - 0.25 && this.shoulder > 0.05 &&
        world.doorView?.(this.pivot.x - _f.x * boom, this.pivot.z - _f.z * boom, o.y, space0)) {
      // The full boom straight behind the head ends in the view through an open double door, and
      // the shoulder's side of it ends at the jamb: swing the far end in behind the head (then to
      // the other shoulder), through the door.
      for (const k of [1, 2]) {
        const candidate = (-k * this.shoulder) / boom;
        const clearance = this.sweepBoom(world, o.y, space0, boom, candidate);
        if (clearance.free <= free + 0.5) continue;
        free = clearance.free;
        craneK = clearance.craneK;
        side = candidate;
        if (free >= boom) break;
      }
    } else if (space0 === -1 && !focus && free < NEAR_COMFORT && craneK * boom > CRANE_MAX) {
      // A sharp ridge can leave room on one side. Prefer a verified longer path at the
      // existing shoulder, and still sweep from the player's head to the final lens below.
      for (const candidate of RIDGE_SIDES) {
        const clearance = this.sweepBoom(world, o.y, space0, boom, candidate);
        if (clearance.free <= free + 0.5) continue;
        free = clearance.free;
        craneK = clearance.craneK;
        side = candidate;
        if (free >= boom) break;
      }
    }
    // Pull in at once. Normal motion eases out, reduced motion cuts to a verified position.
    this.distance = Math.min(free, ease(this.distance, free, 2.5, 2.5, dt, instant));
    this.crane = ease(this.crane, Math.min(CRANE_MAX, craneK * this.distance), 10, 2, dt, instant);
    _c.copy(_s).addScaledVector(_f, -this.distance).addScaledVector(_r, side * this.distance);
    _c.y += this.crane;
    // an enemy passing the lens: lift over it rather than look through its body (F-08)
    let wantEnemy = 0;
    for (const e of hints.fight) {
      const dh = Math.hypot(_c.x - e.x, _c.z - e.z) - e.r;
      if (!(dh <= ENEMY_CLEAR)) continue;
      const over = world.heightAt(e.x, e.z, o.y) + e.top + 0.5 - (_c.y + this.enemyLift);
      if (over > 0) wantEnemy = Math.max(wantEnemy, Math.min(1.3, this.enemyLift + over) * (1 - smooth01(0.5, ENEMY_CLEAR, dh)));
    }
    this.enemyLift = ease(this.enemyLift, wantEnemy, 7, 1.5, dt, instant);
    _c.y += this.enemyLift;
    // a room: the fight lift and the lift over an enemy may not climb a short boom into a view
    // from above (round 17: vestibule and Prunktreppe foot); the walking camera's own height stays
    if (ind > 0) {
      const hor = Math.hypot(_c.x - this.pivot.x, _c.z - this.pivot.z);
      const walking = _c.y - this.enemyLift - this.lift - this.bodyLift;
      const cap = Math.max(walking, this.pivot.y + hor * INDOOR_STEEP);
      if (_c.y > cap) _c.y -= (_c.y - cap) * ind;
    }
    // never below the ground (slopes behind you lift the camera instead), never through the ceiling
    const boomY = _c.y;
    const g = world.heightAt(_c.x, _c.z, o.y) + GROUND_CLEAR;
    if (_c.y < g) _c.y = g;
    if (ceil !== null && _c.y > ceil - CLEAR) _c.y = Math.max(o.y + 0.4, ceil - CLEAR);
    // the view: the player's look, tilted just enough to keep the head in frame
    const fov = camera.fov || 70;
    const headFraming = smooth01(BOOM_MIN, NEAR_COMFORT, this.distance);
    let wantTilt = headFraming * frameTilt(_c.x, _c.y, _c.z, this.pivot.x, this.pivot.y, this.pivot.z, o.yaw, o.pitch, fov, -0.5);
    if (doorFraming) {
      const feetTilt = frameTilt(_c.x, _c.y, _c.z, o.x, o.y, o.z, o.yaw, o.pitch, fov, -0.92);
      wantTilt += (Math.min(wantTilt, feetTilt) - wantTilt) * doorFraming;
    }
    this.tilt = ease(this.tilt, wantTilt, 10, 10, dt, instant);
    let yaw = o.yaw;
    const nearPitchMin = Math.min(o.pitch, NEAR_PITCH_MIN);
    const pitchMin = this.distance < NEAR_COMFORT ? nearPitchMin : PITCH_MIN_3P - 0.45;
    let pitch = Math.max(pitchMin, Math.min(PITCH_MAX_3P + 0.2, o.pitch + this.tilt));
    let px = _c.x;
    let pyC = _c.y;
    let pz = _c.z;
    // a conversation: a two-shot from the side, eased in and out (F-31)
    this.focusMix += ((focus ? 1 : 0) - this.focusMix) * (o.reducedMotion ? 1 : Math.min(1, dt * (focus ? 3 : 2)));
    if (focus) this.frameTwoShot(world, focus, o, space0, ceil, fov, dt);
    if (this.focusMix > 0.002 && this.shotInit) {
      const k = this.focusMix * this.focusMix * (3 - 2 * this.focusMix);
      px += (this.shot.x - px) * k;
      pyC += (this.shot.y - pyC) * k;
      pz += (this.shot.z - pz) * k;
      let dy = this.shot.yaw - yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      yaw += dy * k;
      pitch += (this.shot.pitch - pitch) * k;
    } else if (!focus) this.shotInit = false;
    // Shoulder offset, lift and the dialogue blend all move the lens after the boom sweep.
    // Check the sightline to that final spot, including a ridge between two clear endpoints.
    const roomEdge = walkingSpace >= 0 && !this.free(world, px, pz, o.y, walkingSpace, false, pyC);
    if (space0 === -1 || roomEdge || (walkingSpace >= 0 && this.lensLimit !== null)) {
      const P = this.pivot;
      const clear = this.sweep(world, P.x, P.z, px, pz, o.y, space0, roomEdge ? 0 : STEP, P.y, pyC);
      const reach = Math.hypot(px - P.x, pz - P.z);
      const freeReach = reach * clear;
      if (this.lensLimit !== null && freeReach > this.lensLimit) this.lensLimit = ease(this.lensLimit, freeReach, 2.5, 2.5, dt, instant);
      else this.lensLimit = clear < 1 ? freeReach : null;
      const limit = this.lensLimit ?? freeReach;
      if (clear === 1 && reach - limit < 0.001) this.lensLimit = null;
      if (this.lensLimit !== null) {
        const fraction = reach > 0 ? limit / reach : clear;
        px = P.x + (px - P.x) * fraction;
        pz = P.z + (pz - P.z) * fraction;
        const floorY = world.heightAt(px, pz, o.y) + GROUND_CLEAR;
        pyC = Math.max(P.y + (pyC - P.y) * fraction, floorY);
        if (ceil !== null) pyC = Math.min(pyC, ceil - CLEAR);
        // A room-edge probe can hit the higher stair floor behind the wall. Once pulled back,
        // try the boom height over the floor under the verified lens position.
        if (roomEdge && !this.shotInit && this.distance < NEAR_COMFORT) {
          const shoulderY = Math.max(P.y + (boomY - P.y) * fraction, floorY);
          if (shoulderY < pyC && this.sweep(world, P.x, P.z, px, pz, o.y, space0, 0, P.y, shoulderY) === 1) pyC = shoulderY;
        }
        if (!this.shotInit) {
          const pullFraming = smooth01(BOOM_MIN, NEAR_COMFORT, limit);
          const pullTilt = pullFraming * frameTilt(px, pyC, pz, P.x, P.y, P.z, yaw, o.pitch, fov, -0.5);
          const pullMin = limit < NEAR_COMFORT ? nearPitchMin : pitchMin;
          pitch = Math.max(pullMin, Math.min(PITCH_MAX_3P + 0.2, o.pitch + pullTilt));
        }
      }
    } else this.lensLimit = null;
    // The shoulder and the lens can both be clear with an obstacle between them.
    // Keep the shoulder framing during a blocked glide and cut to the lens at the end.
    const glide = this.photo ? this.photoBlend : 0;
    if (glide > 0 && glide < 1 && photoLensClear &&
        this.photoClearAt(world, px, pyC, pz, o.y, playerSpace) &&
        this.sweep(world, px, pz, _lens.x, _lens.z, o.y, playerSpace, 0, pyC, _lens.y, true) === 1) {
      const x = px + (_lens.x - px) * glide;
      const y = pyC + (_lens.y - pyC) * glide;
      const z = pz + (_lens.z - pz) * glide;
      // Also check the exact frame position, which may fall between sweep samples.
      if (this.photoClearAt(world, x, y, z, o.y, playerSpace)) {
        px = x;
        pyC = y;
        pz = z;
        this.photoNearBody = Math.hypot(px - o.x, pz - o.z) < BOOM_MIN + CLEAR / 2;
        const dy = o.yaw - yaw;
        yaw += Math.atan2(Math.sin(dy), Math.cos(dy)) * glide;
        pitch += (o.pitch - pitch) * glide;
      }
    }
    // a NaN that slipped through (the world's heights, a probe): keep the last good camera (F-15)
    if (!Number.isFinite(px + pyC + pz + pitch + yaw)) {
      this.fallBack(camera);
      return true;
    }
    camera.position.set(px, pyC, pz);
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    this.good.set(px, pyC, pz);
    this.goodYaw = yaw;
    this.goodPitch = pitch;
    this.goodInit = true;
    const d = this.debug;
    d.distance = this.distance;
    d.head = Math.hypot(px - this.pivot.x, pyC - this.pivot.y, pz - this.pivot.z);
    d.crane = this.crane;
    d.enemyLift = this.enemyLift;
    d.tilt = this.tilt;
    d.indoor = ind;
    d.focus = this.focusMix;
    d.space = space0;
    d.lensSpace = walkSpace?.(px, pz, o.y) ?? -1;
    return true;
  }

  /** Free fraction of the two-shot on one side (leaves the shot in `_shot`). */
  private shotRoom(world: CameraWorld, focus: { x: number; z: number }, fy: number, side: number, feetY: number, space0: number, fov: number): number {
    const P = this.pivot;
    twoShot(P.x, P.y, P.z, focus.x, fy, focus.z, side, fov, _shot);
    return this.sweep(world, P.x, P.z, _shot.x, _shot.z, feetY, space0, STEP, space0 === -1 ? P.y : undefined, _shot.y);
  }

  /** The conversation's camera (this.shot): the two-shot on the side with room, else over the shoulder. */
  private frameTwoShot(world: CameraWorld, focus: { x: number; y: number; z: number }, o: RigInput, space0: number, ceil: number | null, fov: number, dt: number): void {
    const P = this.pivot;
    const fy = Math.max(focus.y, o.y + 1.2);
    // the side: chosen when the conversation starts (the shoulder side unless the other has more room)
    if (!this.shotInit) {
      const a = this.shotRoom(world, focus, fy, 1, o.y, space0, fov);
      const b = this.shotRoom(world, focus, fy, -1, o.y, space0, fov);
      this.shotSide = a >= 0.95 || a >= b - 0.05 ? 1 : -1;
    }
    let f = this.shotRoom(world, focus, fy, this.shotSide, o.y, space0, fov);
    if (f < 0.55) {
      const other = this.shotRoom(world, focus, fy, -this.shotSide, o.y, space0, fov);
      if (other > f + 0.2) {
        this.shotSide = -this.shotSide;
        f = other;
      }
    }
    twoShot(P.x, P.y, P.z, focus.x, fy, focus.z, this.shotSide, fov, _shot);
    if (f < 0.55) {
      // no room for a two-shot (a narrow passage): over the shoulder, the speaker beyond the head
      const ux = focus.x - P.x;
      const uz = focus.z - P.z;
      const D = Math.max(0.6, Math.hypot(ux, uz));
      const rx = -uz / D;
      const rz = ux / D;
      _shot.x = P.x - (ux / D) * 1.7 + rx * 0.55 * this.shotSide;
      _shot.z = P.z - (uz / D) * 1.7 + rz * 0.55 * this.shotSide;
      _shot.y = P.y + 0.45;
      f = this.sweep(world, P.x, P.z, _shot.x, _shot.z, o.y, space0);
      const tx = focus.x - rx * 0.35 * this.shotSide;
      const tz = focus.z - rz * 0.35 * this.shotSide;
      _shot.yaw = Math.atan2(-(tx - _shot.x), -(tz - _shot.z));
      _shot.pitch = Math.atan2(fy - 0.15 - _shot.y, Math.hypot(tx - _shot.x, tz - _shot.z)) - 0.12;
    }
    // stop in front of what the sweep met (the view keeps its aim)
    const k = Math.max(0.35, Math.min(1, f));
    _shot.x = P.x + (_shot.x - P.x) * k;
    _shot.z = P.z + (_shot.z - P.z) * k;
    const g = world.heightAt(_shot.x, _shot.z, o.y) + GROUND_CLEAR;
    if (_shot.y < g) _shot.y = g;
    if (ceil !== null && _shot.y > ceil - CLEAR) _shot.y = Math.max(o.y + 0.4, ceil - CLEAR);
    const s = this.shot;
    if (!this.shotInit || o.reducedMotion) {
      s.x = _shot.x;
      s.y = _shot.y;
      s.z = _shot.z;
      s.yaw = _shot.yaw;
      s.pitch = _shot.pitch;
      this.shotInit = true;
      return;
    }
    const e = Math.min(1, dt * 4);
    s.x += (_shot.x - s.x) * e;
    s.y += (_shot.y - s.y) * e;
    s.z += (_shot.z - s.z) * e;
    let dy = _shot.yaw - s.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    s.yaw += dy * e;
    s.pitch += (_shot.pitch - s.pitch) * e;
  }
}

/** Unit forward of a yaw (0 = −z), for tests and the avatar. */
export function yawForward(yaw: number): { x: number; z: number } {
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
}
