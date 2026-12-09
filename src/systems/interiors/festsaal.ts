/**
 * The choice in the burning Festsaal (K3, W5) as things in the room, not a menu: Hanne holds out
 * the brass door handle, a ducat lies on a window ledge, the gilded clock with the alabaster
 * column ticks on a console, and the way out is the door you came in by (take nothing, out). Walk
 * up to one and press E: the room sets `festsaal.took` = 'tuergriff' | 'dukat' | 'uhr' | 'nichts'
 * (the story reacts: toast, charm item, `flag.k3_objekt`). Story cues: `festsaal:objects` {room}
 * places them, `festsaal:clear` removes them.
 *
 * Round 22 (R22-2): a thing is offered within `ITEM_REACH` from any side, with no facing test
 * (the handle is in Hanne's hand and the ducat on a ledge at the wall: nobody can stand on those
 * spots, and the old ±57° cone had to be aimed at a point inside a body or a wall). The way out is
 * offered only to a player who has been into the room and has turned to the door, so it is never
 * the first prompt on entry, and a thing in reach always wins over it.
 *
 * Each thing is marked so that it reads from the door through the smoke at the low tier: a warm
 * glint, a soft column of light above it and a ring on the floor where to step, all drawn after
 * the room's smoke (renderOrder above the smoke cards, no depth write). The column and the ring
 * are still; only the glint breathes (reduced flashing: steady).
 */
import {
  AdditiveBlending,
  BoxGeometry,
  type BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  RingGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
} from 'three';
import type { GameContext } from '../../core/context';
import type { Door, IRoom, Win } from './types';

export type FestsaalKey = 'tuergriff' | 'dukat' | 'uhr' | 'nichts';
export const FESTSAAL_FLAG = 'festsaal.took';
export const FESTSAAL_LABELS: Record<FestsaalKey, string> = {
  tuergriff: 'Den Türgriff aus Hannes Hand nehmen',
  dukat: 'Den Dukaten vom Fensterbrett nehmen',
  uhr: 'Die Uhr mit dem Alabaster nehmen',
  nichts: 'Nichts nehmen. Hinaus.',
};
/** A thing is offered within this distance (m, horizontal) from any side a player can stand on. */
export const ITEM_REACH = 1.5;
/** The way out is offered this close to the door (m)… */
export const EXIT_REACH = 1.5;
/** …to a player turned towards it (cos of the angle between the view and the way out)… */
export const EXIT_FACE = 0.35;
/** …who has been at least this far (m) from the door since the things were placed. */
export const EXIT_AFTER = 2.5;

/** The way out's spot lies this far (m) inside the room from the door's face. */
const EXIT_INSET = 0.25;

export interface FestsaalSpot {
  key: FestsaalKey;
  x: number;
  y: number;
  z: number;
  /** Yaw (radians) the object faces (into the room). */
  yaw: number;
  /** The room's floor under it. */
  floor: number;
  /** The way out only: the unit direction (x, z) out of the room through the door. */
  out?: [number, number];
  /** A thing at a wall: the unit direction (x, z) from it into the room (where its floor ring lies). */
  toRoom?: [number, number];
}

/**
 * Where the four things are, from the room's plan (pure; tests): the ducat on the sill of the
 * room's first window, the door handle at Hanne's hand by the centre, the clock on a console in
 * the far quarter, the way out on the threshold of the room's first inner door (in the palace's
 * Festsaal the door of the Prunktreppe, the way up). `anchors` (the dressed Festsaal) move the
 * three things to their console, ledge and Hanne's hand.
 */
export function festsaalSpots(room: IRoom, doors: Door[], windows: Win[], anchors?: FestsaalAnchors): FestsaalSpot[] {
  const f = room.frame;
  const at = (u: number, v: number) => ({ x: f.ox + f.ux * u * f.L + f.vx * v * f.W, z: f.oz + f.uz * u * f.L + f.vz * v * f.W });
  const y0 = room.floor;
  const out: FestsaalSpot[] = [];
  // the door: prefer an inner door of this room (the way you came up)
  const door = doors.find((d) => (d.a === room.index || d.b === room.index) && d.kind !== 'outer') ?? doors.find((d) => d.a === room.index || d.b === room.index);
  let doorP = at(0.04, 0.5);
  let outward: [number, number] = [-f.ux, -f.uz];
  if (door) {
    // room a's outward normal points out of room a: a quarter metre inside the room's face
    const s = door.a === room.index ? -1 : 1;
    doorP = { x: door.cx + door.nx * s * EXIT_INSET, z: door.cz + door.nz * s * EXIT_INSET };
    outward = [-door.nx * s, -door.nz * s];
  }
  out.push({ key: 'nichts', x: doorP.x, y: y0 + 1.1, z: doorP.z, yaw: Math.atan2(-outward[0], -outward[1]), floor: y0, out: outward });
  // Hanne stands at the centre: the handle in her outstretched hand, towards the door
  const c = { x: room.cx, z: room.cz };
  const dd = Math.hypot(doorP.x - c.x, doorP.z - c.z) || 1;
  out.push({ key: 'tuergriff', x: c.x + ((doorP.x - c.x) / dd) * 0.55, y: y0 + 1.08, z: c.z + ((doorP.z - c.z) / dd) * 0.55, yaw: Math.atan2(-(doorP.x - c.x), -(doorP.z - c.z)), floor: y0 });
  // the ducat on a window sill (the window nearest the room's middle third)
  const wins = windows.filter((w) => w.room === room.index);
  const win = wins.sort((a, b) => Math.hypot(a.cx - c.x, a.cz - c.z) - Math.hypot(b.cx - c.x, b.cz - c.z))[0];
  if (win) {
    out.push({ key: 'dukat', x: win.cx - win.nx * 0.18, y: win.y0 + 0.02, z: win.cz - win.nz * 0.18, yaw: Math.atan2(win.nx, win.nz), floor: y0 });
  } else {
    const p = at(0.6, 0.06);
    out.push({ key: 'dukat', x: p.x, y: y0 + 0.95, z: p.z, yaw: Math.atan2(f.vx, f.vz), floor: y0 });
  }
  // the clock on a console against the far long wall (away from the door)
  const far = Math.hypot(at(0.85, 0.5).x - doorP.x, at(0.85, 0.5).z - doorP.z) > Math.hypot(at(0.15, 0.5).x - doorP.x, at(0.15, 0.5).z - doorP.z) ? 0.84 : 0.16;
  const side = win && (win.cx - c.x) * f.vx + (win.cz - c.z) * f.vz < 0 ? 0.93 : 0.07;
  const cp = at(far, side);
  out.push({ key: 'uhr', x: cp.x, y: y0 + 0.92, z: cp.z, yaw: Math.atan2(side > 0.5 ? f.vx : -f.vx, side > 0.5 ? f.vz : -f.vz), floor: y0 });
  // the dressed room (scenery worldsets: the pier glass over the console, the window ledge, Hanne
  // by the door her handle came from) has fixed places: the things you can take are exactly
  // there, so there is one clock and one ducat in the room, not a prop and a pickup side by side
  if (anchors) {
    const towards = (x: number, z: number) => Math.atan2(c.x - x, c.z - z);
    for (const s of out) {
      if (s.key === 'uhr' && anchors.uhr) {
        [s.x, s.z] = anchors.uhr;
        s.y = y0 + 0.92;
        s.yaw = towards(s.x, s.z);
      } else if (s.key === 'dukat' && anchors.dukat) {
        [s.x, s.z] = anchors.dukat;
        s.y = y0 + 0.975;
        s.yaw = towards(s.x, s.z);
      } else if (s.key === 'tuergriff' && anchors.griff) {
        [s.x, s.z] = anchors.griff;
        s.y = y0 + 1.08;
        s.yaw = towards(s.x, s.z);
      }
    }
  }
  // the clock and the ducat stand at a wall: a step towards the room's middle is where to stand
  for (const s of out) {
    if (s.key !== 'uhr' && s.key !== 'dukat') continue;
    const l = Math.hypot(c.x - s.x, c.z - s.z) || 1;
    s.toRoom = [(c.x - s.x) / l, (c.z - s.z) / l];
  }
  return out;
}

/** Fixed (x, z) places in a dressed room: the clock (console), the ducat (ledge), the handle (Hanne's hand). */
export interface FestsaalAnchors {
  uhr?: [number, number];
  dukat?: [number, number];
  griff?: [number, number];
}

/**
 * What the room offers a player standing at (x, z) on the things' storey with the view's forward
 * direction (fx, fz) (pure; tests): the nearest thing within `ITEM_REACH`, whichever way the
 * player looks; else the way out, for a player who has been into the room (`beenIn`), stands at
 * the door and looks towards it; else nothing.
 */
export function festsaalOffer(spots: readonly FestsaalSpot[], x: number, z: number, fx: number, fz: number, beenIn: boolean): FestsaalKey | null {
  let best: FestsaalKey | null = null;
  let bestD = ITEM_REACH;
  let exit: FestsaalSpot | null = null;
  for (const spot of spots) {
    if (spot.key === 'nichts') {
      exit = spot;
      continue;
    }
    const d = Math.hypot(spot.x - x, spot.z - z);
    if (d <= bestD) {
      bestD = d;
      best = spot.key;
    }
  }
  if (best || !exit || !beenIn) return best;
  const o = exit.out;
  if (Math.hypot(exit.x - x, exit.z - z) > EXIT_REACH) return null;
  return !o || fx * o[0] + fz * o[1] >= EXIT_FACE ? 'nichts' : null;
}

function glintTexture(): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (!g) return null;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,240,200,1)');
  r.addColorStop(0.25, 'rgba(255,190,110,0.55)');
  r.addColorStop(1, 'rgba(255,140,60,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  // a four-pointed star (the glint)
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = 'rgba(255,240,210,0.7)';
  g.fillRect(31, 4, 2, 56);
  g.fillRect(4, 31, 56, 2);
  return new CanvasTexture(c);
}

function buildObject(key: FestsaalKey): Object3D {
  const g = new Group();
  const brass = new MeshStandardMaterial({ color: 0xc9a14a, metalness: 0.9, roughness: 0.32, emissive: 0x7a4a14, emissiveIntensity: 0.9 });
  const gold = new MeshStandardMaterial({ color: 0xe6c25a, metalness: 1, roughness: 0.25, emissive: 0x9a6a1c, emissiveIntensity: 1.0 });
  if (key === 'tuergriff') {
    // a lever handle with its rose
    const lever = new Mesh(new BoxGeometry(0.13, 0.022, 0.026), brass);
    lever.position.x = 0.06;
    const neck = new Mesh(new CylinderGeometry(0.012, 0.012, 0.05, 10), brass);
    neck.rotation.x = Math.PI / 2;
    neck.position.z = -0.025;
    const rose = new Mesh(new CylinderGeometry(0.03, 0.03, 0.008, 18), brass);
    rose.rotation.x = Math.PI / 2;
    rose.position.z = -0.05;
    g.add(lever, neck, rose);
  } else if (key === 'dukat') {
    const coin = new Mesh(new CylinderGeometry(0.022, 0.022, 0.003, 24), gold);
    coin.rotation.z = 0.25;
    g.add(coin);
  } else if (key === 'uhr') {
    // console (dark wood), gilt case, alabaster column, white dial
    // a little of its own light: the scene's lights do not reach it, and unlit it was a black block (round 22)
    const wood = new MeshStandardMaterial({ color: 0x3b2416, roughness: 0.7, emissive: 0x3b2416, emissiveIntensity: 0.55 });
    const alab = new MeshStandardMaterial({ color: 0xece4d4, roughness: 0.45, emissive: 0x6a6258, emissiveIntensity: 0.7 });
    const top = new Mesh(new BoxGeometry(0.7, 0.04, 0.34), wood);
    top.position.y = -0.02;
    const leg = (x: number) => {
      const l = new Mesh(new BoxGeometry(0.04, 0.9, 0.04), wood);
      l.position.set(x, -0.47, 0);
      return l;
    };
    const base = new Mesh(new BoxGeometry(0.26, 0.05, 0.14), gold);
    base.position.y = 0.025;
    const col1 = new Mesh(new CylinderGeometry(0.022, 0.026, 0.24, 12), alab);
    col1.position.set(-0.08, 0.17, 0);
    const col2 = col1.clone();
    col2.position.x = 0.08;
    const caseM = new Mesh(new BoxGeometry(0.16, 0.16, 0.1), gold);
    caseM.position.y = 0.35;
    const dial = new Mesh(new CylinderGeometry(0.055, 0.055, 0.006, 24), new MeshStandardMaterial({ color: 0xf6f0e2, roughness: 0.4, emissive: 0x403a30, emissiveIntensity: 0.5 }));
    dial.rotation.x = Math.PI / 2;
    dial.position.set(0, 0.35, 0.052);
    const urn = new Mesh(new SphereGeometry(0.035, 12, 8), gold);
    urn.position.y = 0.46;
    g.add(top, leg(-0.31), leg(0.31), base, col1, col2, caseM, dial, urn);
  } else {
    // the way out: a faint ring of light on the door frame (smoke lit from the stair)
    const ring = new Mesh(new TorusGeometry(0.42, 0.012, 6, 40), new MeshStandardMaterial({ color: 0x000000, emissive: 0xffc890, emissiveIntensity: 0.9, transparent: true, opacity: 0.45 }));
    ring.scale.y = 1.6;
    g.add(ring);
    const haze = new Mesh(new PlaneGeometry(0.9, 1.8), new MeshStandardMaterial({ color: 0x000000, emissive: 0xffd6a0, emissiveIntensity: 0.35, transparent: true, opacity: 0.18, depthWrite: false }));
    g.add(haze);
  }
  return g;
}

/** The floor ring of a thing at a wall lies this far (m) into the room from it. */
const RING_STEP = 0.45;

/** The marks of one thing: the breathing glint, the still column of light and the ring on the floor. */
interface Marks {
  glint: Sprite | null;
  beam: Sprite | null;
  ring: Mesh | null;
}

export class FestsaalObjects {
  readonly group = new Group();
  private items: ({ spot: FestsaalSpot; obj: Object3D } & Marks)[] = [];
  /** The spots of `items`, kept as a list: the fixed step reads them without allocating. */
  private spotList: FestsaalSpot[] = [];
  private tex: CanvasTexture | null = null;
  /** Shared by the three things, built with them and freed with them. */
  private beamMat: SpriteMaterial | null = null;
  private ringMat: MeshBasicMaterial | null = null;
  private ringGeo: RingGeometry | null = null;
  private promptOn: FestsaalKey | null = null;
  /** The player has been into the room since the things were placed (the way out may be offered). */
  private beenIn = false;
  private time = 0;
  taken: FestsaalKey | null = null;

  constructor(private readonly ctx: GameContext) {
    this.group.name = 'festsaal-objects';
  }

  get active(): boolean {
    return this.items.length > 0;
  }

  /** What the E prompt offers now (null: nothing in reach). */
  get offered(): FestsaalKey | null {
    return this.promptOn;
  }

  spots(): FestsaalSpot[] {
    return this.spotList.slice();
  }

  show(spots: FestsaalSpot[]): void {
    this.clear();
    this.taken = null;
    this.beenIn = false;
    this.tex ??= glintTexture();
    if (this.tex) {
      this.beamMat = new SpriteMaterial({ map: this.tex, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.42 });
      // pale gold: the hall is lit orange by the fire, a warmer ring would sink into the floor
      this.ringMat = new MeshBasicMaterial({ color: 0xfff2d0, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 });
      this.ringGeo = new RingGeometry(0.44, 0.52, 40);
      this.ringGeo.rotateX(-Math.PI / 2);
    }
    for (const spot of spots) {
      const obj = buildObject(spot.key);
      obj.position.set(spot.x, spot.y, spot.z);
      obj.rotation.y = spot.yaw;
      const marks: Marks = { glint: null, beam: null, ring: null };
      if (this.tex && this.beamMat && this.ringMat && this.ringGeo && spot.key !== 'nichts') {
        // drawn after the smoke cards (renderOrder 4/5 in flames.ts), no depth write
        const top = spot.y + (spot.key === 'uhr' ? 0.38 : 0.05);
        marks.glint = new Sprite(new SpriteMaterial({ map: this.tex, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 }));
        marks.glint.renderOrder = 12;
        marks.glint.scale.setScalar(0.5);
        marks.glint.position.set(spot.x, top, spot.z);
        // a soft column of light above the thing: the mark that reads from the door
        marks.beam = new Sprite(this.beamMat);
        marks.beam.renderOrder = 12;
        marks.beam.scale.set(0.55, 2.2, 1);
        marks.beam.position.set(spot.x, top + 0.95, spot.z);
        // the ring on the floor, a step into the room from a thing that stands at a wall
        marks.ring = new Mesh(this.ringGeo, this.ringMat);
        marks.ring.renderOrder = 12;
        const step = spot.toRoom ?? [0, 0];
        marks.ring.position.set(spot.x + step[0] * RING_STEP, spot.floor + 0.03, spot.z + step[1] * RING_STEP);
        this.group.add(marks.glint, marks.beam, marks.ring);
      }
      // the way out's light comes up with its offer: on the way in the player walks through that
      // spot, and a ring round the character there reads as a prompt to something
      if (spot.key === 'nichts') obj.visible = false;
      this.group.add(obj);
      this.items.push({ spot, obj, ...marks });
      this.spotList.push(spot);
    }
    if (!this.group.parent) this.ctx.scene.add(this.group);
  }

  clear(): void {
    const geometries = new Set<BufferGeometry>();
    const materials = new Set<Material>();
    for (const i of this.items) {
      i.obj.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        geometries.add(o.geometry);
        for (const mat of Array.isArray(o.material) ? o.material : [o.material]) materials.add(mat);
      });
      i.obj.removeFromParent();
      i.glint?.material.dispose();
      i.glint?.removeFromParent();
      i.beam?.removeFromParent();
      i.ring?.removeFromParent();
    }
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    this.beamMat?.dispose();
    this.ringMat?.dispose();
    this.ringGeo?.dispose();
    this.beamMat = this.ringMat = this.ringGeo = null;
    this.items = [];
    this.spotList = [];
    this.setPrompt(null);
  }

  private get explained(): boolean {
    const { flags, systems } = this.ctx.state.state;
    return systems.story?.beat !== 'k3_4' || flags['festsaal.erklaert'] === true;
  }

  /** The player took `key` with E. The story's time limit sets the flag directly. */
  take(key: FestsaalKey): boolean {
    // „Nichts“ at the stair door is open at once; the three things wait for the explanation.
    if ((key !== 'nichts' && !this.explained) || this.taken || !this.items.some((i) => i.spot.key === key)) return false;
    this.taken = key;
    const it = this.items.find((i) => i.spot.key === key)!;
    if (key !== 'nichts') {
      it.obj.visible = false;
      for (const mark of [it.glint, it.beam, it.ring]) if (mark) mark.visible = false;
    }
    this.ctx.state.update((st) => {
      st.flags[FESTSAAL_FLAG] = key;
    }, 'interiors');
    this.setPrompt(null);
    return true;
  }

  private setPrompt(k: FestsaalKey | null): void {
    if (k === this.promptOn) return;
    this.promptOn = k;
    if (k) this.ctx.ui.hud.prompt('E', FESTSAAL_LABELS[k], 'festsaal', { objective: true });
    else this.ctx.ui.hud.prompt(null, undefined, 'festsaal');
    // while a thing is in front of you, E is ours (the Chronik leaves the clue under it alone)
    const flags = this.ctx.state.mutable.flags;
    if (k) flags['e.owner'] = 'festsaal';
    else if (flags['e.owner'] === 'festsaal') delete flags['e.owner'];
  }

  /** Fixed step: what is in reach gets the E prompt (`festsaalOffer`); E takes it. */
  update(): void {
    if (!this.items.length) return;
    const flag = this.ctx.state.state.flags[FESTSAAL_FLAG];
    if (!this.taken && typeof flag === 'string' && flag in FESTSAAL_LABELS) this.taken = flag as FestsaalKey;
    if (this.taken) return this.setPrompt(null);
    const pl = this.ctx.player;
    const p = pl.position;
    // on the things' storey (the hall is on the upper floor; the Kabinett lies under it)
    const here = Math.abs(this.items[0]!.spot.floor - p.y) <= 1.6;
    if (here && !this.beenIn) {
      const exit = this.items.find((i) => i.spot.key === 'nichts');
      if (!exit || Math.hypot(exit.spot.x - p.x, exit.spot.z - p.z) > EXIT_AFTER) {
        this.beenIn = true;
        if (exit) exit.obj.visible = true;
      }
    }
    if (!here || pl.frozen || pl.flying || this.ctx.input.enabled === false || this.ctx.ui.modals.count > 0) {
      this.setPrompt(null);
      return;
    }
    const spots = this.explained ? this.spotList : this.spotList.filter((spot) => spot.key === 'nichts');
    const best = festsaalOffer(spots, p.x, p.z, -Math.sin(pl.yaw), -Math.cos(pl.yaw), this.beenIn);
    this.setPrompt(best);
    if (best && this.ctx.input.consumePress('listen')) this.take(best);
  }

  frame(dt: number): void {
    if (!this.items.length) return;
    this.time += dt;
    const steady = this.ctx.settings.state.reducedFlash;
    for (const [n, i] of this.items.entries()) {
      if (!i.glint || !i.glint.visible) continue;
      const k = steady ? 0.7 : 0.55 + 0.35 * Math.max(0, Math.sin(this.time * 2.1 + n * 1.7)) ** 3;
      i.glint.material.opacity = k * (this.promptOn === i.spot.key ? 1.3 : 1);
    }
  }

  dispose(): void {
    this.clear();
    this.group.removeFromParent();
    this.tex?.dispose();
  }
}
