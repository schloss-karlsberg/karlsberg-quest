/**
 * The party's runtime, headless (no three.js, no DOM, no GameContext): requests, people and dogs,
 * the set handle, the credits clock with its spotlights, the camera request, the save slice.
 * index.ts wires it to the game; tests/party.test.ts drives it with fakes.
 */
import type { CinematicKey, CinematicPlay } from '../cinematic/types';
import { type CreditsPlan, creditsPlan } from './credits';
import { type Activity, type GroupPicture, MARLENE_SPEC, MARLENE_STANDIN, SPOT_LAST, SPOT_ROUND, type PartyLayout, type Placement, TF01, type XZ, faceYaw, groupPicture, partyLayout } from './placements';
import type { PartySetHandle } from './set';
import { PARTY_VARIANTS, type PartySlice, type PartyVariant } from './types';

/** The cinematic id of the credits' camera way. */
export const SKIP_HINT_AT = 3;
export const SKIP_HOLD = 1;

export const CREDITS_CINEMATIC = 'party-credits';
/** The party exists only in this era (today's plateau). */
export const PARTY_ERA = 'today';
/** The 'world:quiet' reason the party holds (markers hidden, no survey point eingemessen). */
export const QUIET_REASON = 'party';
/** Seconds between two one-shot gestures of an `interact` person (seeded within). */
const INTERACT_EVERY: [number, number] = [4, 8];

export interface PartyBus {
  on(name: string, fn: (p: never) => void): void;
  emit(name: string, payload: unknown): void;
}

/** The parts of a people-API Person the party uses. */
export interface PersonLike {
  readonly id: string;
  readonly specId: string;
  readonly root: { position: { x: number; y: number; z: number } };
  play(clip: Activity | 'idle' | 'wave', o?: { loop?: boolean; fade?: number }): void;
  face(yaw: number, snap?: boolean): void;
  setVisible(v: boolean): void;
  dispose(): void;
}
export interface PeopleLike {
  spawn(specId: string, o: { x: number; z: number; y?: number; yaw?: number; seed?: number; name?: string; speaker?: string }): PersonLike;
  specs(): readonly string[];
}

/** The credits strip (DOM in the game, a fake in tests). */
export interface StripLike {
  show(lines: readonly string[], reduced: boolean): void;
  /** Crawl progress from 0 to 1. */
  render(crawl: number): void;
  skipHint?(visible: boolean): void;
  skipProgress?(fraction: number): void;
  hide(): void;
}

/** The player as the party reads it. */
export interface PartyPlayer extends XZ {
  yaw?: number;
  pitch?: number;
}

/** The last picture's hands on the game (index.ts): the player's place in the group, the camera. */
export interface LastPictureDeps {
  /** Stand the player at x / z facing `yaw` (rad, the player's convention). */
  placePlayer(x: number, z: number, yaw: number): void;
  /** Hold the camera on the group (false: the camera is not free, the picture is not taken). */
  takeCamera(shot: GroupPicture['camera']): boolean;
  releaseCamera(): void;
}

export interface PartyDeps {
  bus: PartyBus;
  people(): PeopleLike | undefined;
  /** Build the set for a layout (null: no scene, e.g. headless). */
  buildSet(layout: PartyLayout, variant: PartyVariant): PartySetHandle | null;
  world: {
    heightAt(x: number, z: number): number;
    player(): PartyPlayer;
    era(): string;
  };
  slice(): PartySlice;
  titleActive?(): boolean;
  defaultLines: readonly string[];
  reduced(): boolean;
  strip?: StripLike;
  cinematic: {
    /** The cinematic system is there (it answers cinematic:play). */
    available(): boolean;
  };
  /** Absent (headless, tests): the credits end without the group picture. */
  lastPicture?: LastPictureDeps;
  log?: (msg: string) => void;
}

interface Member {
  pl: Placement;
  spec: string;
  person: PersonLike | null;
  /** Seconds until the next interact one-shot (interact people only), and how many went out. */
  next: number;
  n: number;
  /** In a conversation (the npc system owns the body until it ends). */
  talking: boolean;
}

interface Party {
  variant: PartyVariant;
  layout: PartyLayout;
  set: PartySetHandle | null;
  members: Member[];
  dogs: string[];
  visible: boolean;
}

interface Credits {
  owner: PartySlice;
  plan: CreditsPlan;
  t: number;
  /** Index of the next spotlight to emit. */
  spot: number;
  /** The camera: asked for, playing, or not (rejected / ended / no cinematic system). */
  cam: 'pending' | 'on' | 'off';
  cameraId: string;
  reduced: boolean;
  nextPass: number;
  skipHeld: number | null;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export class PartyRuntime {
  party: Party | null = null;
  credits: Credits | null = null;
  /** Spotlights emitted in the current / last credits run (who, in order). */
  readonly spotlights: string[] = [];
  /** The party holds 'world:quiet' (from party:set until party:clear or the end of the credits). */
  quiet = false;
  private readonly log: (m: string) => void;

  constructor(private readonly deps: PartyDeps) {
    this.log = deps.log ?? ((m) => console.warn(m));
    const bus = deps.bus;
    bus.on('party:set', (p: unknown) => void this.set(p));
    bus.on('party:credits', (p: unknown) => void this.startCredits(p));
    bus.on('party:skip', () => this.skip());
    bus.on('party:clear', () => this.clear());
    bus.on('story:cue', (c: { id?: string; data?: unknown }) => {
      if (!c || typeof c.id !== 'string') return;
      if (c.id === 'party:set') this.set(c.data);
      else if (c.id === 'party:credits') this.startCredits(c.data ?? {});
      else if (c.id === 'party:clear') this.clear();
    });
    bus.on('cinematic:start', (p: { id: string }) => {
      const c = this.credits;
      if (c?.cam !== 'pending' || p?.id !== c.cameraId) return;
      c.cam = 'on';
    });
    bus.on('cinematic:end', (p: { id: string; skipped: boolean }) => {
      const c = this.credits;
      if (!c || p?.id !== c.cameraId) return;
      const was = c.cam;
      c.cam = 'off';
      // Rejected before it started (the camera is held): the strip runs on. Ended under us while
      // on (era change, death): the credits end skipped.
      if (was !== 'on') return;
      if (p.skipped) this.finish(true);
      else {
        const keys = c.plan.encore[c.nextPass++];
        if (keys) this.playCamera(c, keys);
      }
    });
    bus.on('npc:conversation', (p: { npc: string; open: boolean }) => this.conversation(p?.npc, p?.open === true));
    bus.on('era:change', () => this.applyVisible());
    bus.on('game:title', () => this.stopCredits());
    bus.on('game:start', () => this.resumeCheck());
    bus.on('save:loaded', () => this.afterLoad());
  }

  private get slice(): PartySlice {
    return this.deps.slice();
  }

  // ---- party:set ------------------------------------------------------------------------------

  /** Build the party for an ending variant; false when the request is bad. */
  set(raw: unknown): boolean {
    const variant = isObj(raw) ? raw.variant : undefined;
    if (typeof variant !== 'string' || !PARTY_VARIANTS.includes(variant as PartyVariant)) {
      this.log(`[party] bad party:set ${JSON.stringify(raw)}`);
      return false;
    }
    const v = variant as PartyVariant;
    const atRaw = isObj(raw) && isObj(raw.at) ? raw.at : null;
    const at: XZ = atRaw && fin(atRaw.x) && fin(atRaw.z) ? { x: atRaw.x, z: atRaw.z } : TF01;
    this.dropParty();
    const layout = partyLayout(v, at);
    let set: PartySetHandle | null = null;
    try {
      set = this.deps.buildSet(layout, v);
    } catch (err) {
      this.log(`[party] the set failed: ${String(err)}`);
    }
    const party: Party = { variant: v, layout, set, members: [], dogs: [], visible: true };
    this.party = party;
    const people = this.deps.people();
    const specs = people ? new Set(people.specs()) : new Set<string>();
    const player = this.deps.world.player();
    for (const pl of layout.people) {
      let spec = pl.spec;
      let seed = pl.seed ?? hash(pl.who);
      if (spec === MARLENE_SPEC && !specs.has(MARLENE_SPEC)) {
        spec = MARLENE_STANDIN.spec;
        seed = MARLENE_STANDIN.seed;
      }
      const m: Member = { pl, spec, person: null, next: this.interval(pl.who, 0), n: 0, talking: false };
      if (people) {
        try {
          m.person = people.spawn(spec, { x: pl.x, z: pl.z, y: this.deps.world.heightAt(pl.x, pl.z), yaw: faceYaw(pl, layout, player), seed, name: `party:${pl.who}`, speaker: pl.speaker });
          this.cue(m);
        } catch (err) {
          this.log(`[party] people.spawn failed for '${pl.who}': ${String(err)}`);
        }
      }
      party.members.push(m);
    }
    // the dogs (animals system): A by Jost, B far from the fire asleep, C at the player's feet with a glint
    const d = layout.dogs;
    const jost = layout.people.find((p) => p.who === 'double.jost');
    ['diane', 'bijou'].forEach((id, i) => {
      const spot = d.at?.[i] ?? (d.follow === 'player' ? { x: player.x + (i ? 0.8 : -0.8), z: player.z + 0.9 } : { x: (jost?.x ?? at.x) + (i ? 1.1 : -0.9), z: (jost?.z ?? at.z) + 0.9 });
      this.deps.bus.emit('animal:request', { op: 'spawn', kind: 'hund', look: id, id, x: spot.x, z: spot.z, era: 'today' });
      this.deps.bus.emit('animal:request', d.at ? { op: 'lie', id, x: spot.x, z: spot.z } : { op: 'lie', id, follow: d.follow });
      if (d.shine > 0) this.deps.bus.emit('animal:request', { op: 'shine', id, k: d.shine });
      party.dogs.push(id);
    });
    if (v === 'burn') set?.burst();
    this.slice.variant = v;
    this.applyVisible();
    // a party re-issued after the credits (a resume into the free play) leaves the world awake
    this.setQuiet(this.slice.credits !== 'done');
    this.deps.bus.emit('party:ready', { variant: v });
    return true;
  }

  private interval(who: string, n: number): number {
    const [a, b] = INTERACT_EVERY;
    return a + ((hash(`${who}:${n}`) % 1000) / 1000) * (b - a);
  }

  /** Put a member's looping clip on (interact people idle between their one-shots). */
  private cue(m: Member): void {
    const p = m.person;
    if (!p || m.talking) return;
    const a = m.pl.activity;
    if (a === 'interact') {
      p.play('idle');
      p.play('interact');
    } else p.play(a);
  }

  private conversation(npc: string | undefined, open: boolean): void {
    const m = this.party?.members.find((q) => q.pl.speaker && q.pl.speaker === npc);
    if (!m) return;
    m.talking = open;
    // the npc system plays 'idle' at the end; the party's activity takes the body back
    if (!open) this.cue(m);
  }

  /**
   * The world holds still while the party stands and the credits roll: no tripod beam behind the
   * clearing, no "Vermessungspunkt eingemessen" for the Ehrenhof tripod next to it.
   */
  private setQuiet(on: boolean): void {
    if (this.quiet === on) return;
    this.quiet = on;
    this.deps.bus.emit('world:quiet', { on, reason: QUIET_REASON });
  }

  private applyVisible(): void {
    const p = this.party;
    if (!p) return;
    const on = this.deps.world.era() === PARTY_ERA;
    p.visible = on;
    p.set?.setVisible(on);
    for (const m of p.members) m.person?.setVisible(on);
  }

  // ---- party:clear ----------------------------------------------------------------------------

  /** Remove everything (credits still running end skipped). */
  clear(): void {
    if (this.credits) this.finish(true, false);
    this.dropParty();
    this.slice.variant = null;
    this.slice.credits = 'none';
    this.setQuiet(false);
  }

  private dropParty(): void {
    const p = this.party;
    if (!p) return;
    if (this.picture) {
      this.picture = null;
      this.deps.lastPicture?.releaseCamera();
    }
    this.party = null;
    for (const m of p.members) m.person?.dispose();
    p.set?.dispose();
    for (const id of p.dogs) this.deps.bus.emit('animal:request', { op: 'despawn', id });
  }

  // ---- party:credits --------------------------------------------------------------------------

  /** Start the credits; false when they already run or the request is bad. */
  startCredits(raw: unknown): boolean {
    if (this.credits) {
      this.log('[party] credits already running');
      return false;
    }
    const override = isObj(raw) && Array.isArray(raw.lines)
      ? raw.lines.filter((line): line is string => typeof line === 'string' && line.trim().length > 0).map((line) => line.trim())
      : [];
    const lines = override.length ? override : this.deps.defaultLines;
    const ppl = this.party?.layout.people ?? [];
    const spot = (spec: string) => ppl.filter((p) => p.spec === spec).map((p) => ({ who: p.spec, x: p.x, z: p.z }));
    const round = SPOT_ROUND.flatMap(spot);
    const last = spot(SPOT_LAST)[0];
    const centre = this.party?.layout.centre ?? TF01;
    const plan = creditsPlan(centre, round, lines.length, last);
    const reduced = this.deps.reduced();
    const c: Credits = { owner: this.slice, plan, t: 0, spot: 0, cam: 'off', cameraId: CREDITS_CINEMATIC, reduced, nextPass: 0, skipHeld: null };
    this.credits = c;
    this.spotlights.length = 0;
    c.owner.credits = 'playing';
    this.setQuiet(true);
    this.deps.strip?.show(lines, reduced);
    if (!reduced) this.deps.strip?.render(0);
    this.deps.bus.emit('credits:start', { seconds: plan.seconds });
    if (this.credits === c && !reduced && this.deps.cinematic.available() && plan.keys.length >= 2) {
      this.playCamera(c, plan.keys);
    }
    return true;
  }

  private playCamera(c: Credits, keys: CinematicKey[]): void {
    c.cam = 'pending';
    c.cameraId = c.nextPass ? `${CREDITS_CINEMATIC}-encore-${c.nextPass}` : CREDITS_CINEMATIC;
    // the camera way takes the game as every cinematic does: the player stands, movement and look
    // wait (a key held from the walk in cannot cancel it); holding Enter, Escape or the button skip
    const spec: CinematicPlay = { id: c.cameraId, keys, skippable: false, lockInput: true };
    this.deps.bus.emit('cinematic:play', spec);
    if (this.credits === c && c.cam === 'pending') c.cam = 'off';
  }

  setSkipHeld(held: boolean): boolean {
    const c = this.credits;
    if (!c || c.t < SKIP_HINT_AT) return false;
    c.skipHeld = held ? 0 : null;
    this.deps.strip?.skipProgress?.(0);
    return true;
  }

  /** Skip the credits (keyboard, button or debug hook). */
  skip(): void {
    if (this.credits) this.finish(true);
  }

  // ---- the last picture ----------------------------------------------------------------------

  /** The group stands for the closing card (set by `lastPicture(true)`). */
  private picture: { back: { m: Member; x: number; z: number; yaw: number }[]; spot: { x: number; z: number; yaw: number } } | null = null;

  get pictured(): boolean {
    return this.picture !== null;
  }

  /**
   * The game's last frame (the closing card opens over it): everybody steps together in two rows
   * before the table and the lights, facing the camera, the player in the middle of the front row,
   * the dogs at their feet. `false` (the card closed): the camera goes back, the guests return to
   * their places and the player stays where the picture was taken, facing the party.
   */
  lastPicture(on: boolean): boolean {
    const lp = this.deps.lastPicture;
    const p = this.party;
    if (!on) {
      const pic = this.picture;
      if (!pic) return false;
      this.picture = null;
      lp?.releaseCamera();
      for (const b of pic.back) {
        const person = b.m.person;
        if (!person) continue;
        person.root.position.x = b.x;
        person.root.position.z = b.z;
        person.root.position.y = this.deps.world.heightAt(b.x, b.z);
        person.face(b.yaw, true);
        this.cue(b.m);
      }
      // the dogs go back to where this ending has them (at the player's feet, by Jost, far from the fire)
      if (p) {
        const d = p.layout.dogs;
        p.dogs.forEach((id, i) => {
          const at = d.at?.[i];
          this.deps.bus.emit('animal:request', at ? { op: 'lie', id, x: at.x, z: at.z } : { op: 'lie', id, follow: d.follow });
        });
      }
      // the player stays where the picture was taken and turns round to the party
      lp?.placePlayer(pic.spot.x, pic.spot.z, pic.spot.yaw + Math.PI);
      return true;
    }
    if (this.picture || !lp || !p?.visible) return false;
    const g = groupPicture(p.layout);
    if (!lp.takeCamera(g.camera)) return false;
    const back: { m: Member; x: number; z: number; yaw: number }[] = [];
    for (const m of p.members) {
      const person = m.person;
      const spot = g.people[m.pl.who];
      if (!person || !spot || m.talking) continue;
      back.push({ m, x: person.root.position.x, z: person.root.position.z, yaw: faceYaw(m.pl, p.layout, this.deps.world.player()) });
      person.root.position.x = spot.x;
      person.root.position.z = spot.z;
      person.root.position.y = this.deps.world.heightAt(spot.x, spot.z);
      person.face(g.yaw, true);
      person.play('idle');
      if (spot.wave) person.play('wave');
    }
    lp.placePlayer(g.player.x, g.player.z, g.yaw);
    g.dogs.forEach((spot, i) => {
      const id = p.dogs[i];
      if (id) this.deps.bus.emit('animal:request', { op: 'lie', id, x: spot.x, z: spot.z });
    });
    this.picture = { back, spot: { x: g.player.x, z: g.player.z, yaw: g.yaw } };
    return true;
  }

  private stopCredits(): Credits | null {
    const c = this.credits;
    if (!c) return null;
    this.credits = null;
    this.deps.strip?.hide();
    if (c.cam !== 'off') {
      c.cam = 'off';
      this.deps.bus.emit('cinematic:stop', { id: c.cameraId });
    }
    this.setQuiet(false);
    return c;
  }

  private finish(skipped: boolean, offerExit = true): void {
    const c = this.stopCredits();
    if (!c || c.owner !== this.slice) return;
    c.owner.credits = 'done';
    this.deps.bus.emit('credits:done', { skipped });
    if (offerExit) this.deps.bus.emit('credits:exit', {});
  }

  // ---- save / resume --------------------------------------------------------------------------

  /** The game started on a save whose credits were playing: they are not replayed. */
  private resumeCheck(): void {
    const saved = this.slice;
    if (this.credits || saved.credits !== 'playing') return;
    saved.credits = 'done';
    if (saved.variant) this.set({ variant: saved.variant });
    this.deps.bus.emit('credits:done', { skipped: true });
  }

  /** Discard the live run; only credits recorded in the loaded slot count as skipped. */
  private afterLoad(): void {
    this.stopCredits();
    const s = this.slice;
    if (this.party && this.party.variant !== s.variant) {
      this.dropParty();
      this.setQuiet(false);
    }
    if (!this.deps.titleActive?.()) this.resumeCheck();
  }

  // ---- step -----------------------------------------------------------------------------------

  /** Fixed step: gestures, the credits clock, spotlights, the natural end. */
  update(dt: number): void {
    const d = fin(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    const p = this.party;
    if (p?.visible) {
      for (const m of p.members) {
        if (m.pl.activity !== 'interact' || !m.person || m.talking) continue;
        m.next -= d;
        if (m.next <= 0) {
          m.person.play('interact');
          m.next = this.interval(m.pl.who, ++m.n);
        }
      }
    }
    const c = this.credits;
    if (!c) return;
    const previous = c.t;
    c.t += d;
    if (previous < SKIP_HINT_AT && c.t >= SKIP_HINT_AT) this.deps.strip?.skipHint?.(true);
    if (c.skipHeld !== null) {
      c.skipHeld += d;
      this.deps.strip?.skipProgress?.(Math.min(1, c.skipHeld / SKIP_HOLD));
      if (c.skipHeld >= SKIP_HOLD) {
        this.finish(true);
        return;
      }
    }
    const spots = c.plan.spots;
    while (c.spot < spots.length && spots[c.spot]!.t <= c.t) {
      const s = spots[c.spot]!;
      c.spot++;
      this.spotlights.push(s.who);
      this.deps.bus.emit('party:spotlight', { who: s.who, i: s.i });
      if (this.credits !== c) return;
    }
    if (!c.reduced && c.t >= c.plan.seconds) this.finish(false);
  }

  /** Drawn frame: the set's flames, the strip. */
  frame(dt: number): void {
    this.party?.set?.update(dt);
    const c = this.credits;
    if (c && !c.reduced) this.deps.strip?.render(Math.min(c.t / c.plan.seconds, 1));
  }

  /** Drop everything without party events (system dispose); the world is given back its markers. */
  dispose(): void {
    if (this.credits) {
      this.credits = null;
      this.deps.strip?.hide();
    }
    this.dropParty();
    this.setQuiet(false);
  }
}
