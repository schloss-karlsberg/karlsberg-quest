/**
 * Fire threat controller (era 1793-07): schedule + sim (gameplay, fixed step) + visuals + 3D
 * audio + captions + smoke screen. Driven by 'threat:configure' {kind:'fire'}.
 */
import { Color, type Mesh, type ShaderMaterial, Vector3 } from 'three';
import type { Loop } from '../../../audio/synth';
import type { Source3D } from '../../../audio/audio';
import type { GameContext } from '../../../core/context';
import { actionLabel } from '../../../ui/actionLabel';
import { atmosphere } from '../../../world/atmosphere';
import { cough, crackle, fireRoar, rumble } from '../audio';
import { makeScreenPass, pointScale } from '../gl';
import type { Quality } from '../quality';
import type { FxUI } from '../ui';
import { ATMOS_GLSL } from '../../../world/atmosphere';
import { SRC_STRIDE, buildEmitters } from './emitters';
import { FireMap, rasterizeUnits } from './firemap';
import { PalaceFireGlow } from './palaceGlow';
import { PALACE_ROUTE_ROOMS, palaceFireRoute } from './palace-route';
import { FIRE_BASE_SECONDS, FIRE_CENTER, type FireUnit, createFireSchedule, sootAt } from './schedule';
import { type Exposure, FireSim, SMOKE_FIGHT_RANGE, SMOKE_RATES } from './sim';
import { FireVisuals } from './visuals';

const ESCAPE_IDLE_LIMIT = 60;
const ESCAPE_IDLE_WARNING_SECONDS = 8;
/** After the escape, overdue collapses on the marked routes follow one by one, not in one frame. */
const ROUTE_RELEASE_GAP = 1.2;

const SMOKE_SCREEN = /* glsl */ `
${ATMOS_GLSL}
uniform float uAmount;
varying vec2 vUv;
void main() {
  if (uAmount < 0.001) discard;
  vec2 q = vUv - 0.5;
  float r = length(q * vec2(1.5, 1.0));
  float n = kqFbm(vUv * vec2(3.0, 2.2) + vec2(uTime * 0.04, -uTime * 0.11));
  float n2 = kqFbm(vUv * 7.0 + vec2(-uTime * 0.07, -uTime * 0.2));
  float edge = smoothstep(0.75 - uAmount * 0.75, 1.05 - uAmount * 0.45, r + (n - 0.5) * 0.5);
  float a = clamp(edge * (0.4 + 0.6 * uAmount) + uAmount * uAmount * 0.55 * (0.7 + 0.3 * n2), 0.0, 0.97);
  vec3 col = mix(vec3(0.03, 0.026, 0.022), vec3(0.2, 0.09, 0.035), smoothstep(0.3, 0.8, n) * (1.0 - q.y));
  gl_FragColor = vec4(col, a);
}
`;

export interface FireConfig {
  seconds: number;
  center: { x: number; z: number };
  radius: number;
  /**
   * Scenery only: the fire night seen outside the staged K3 beat (`?era=1793-07`, a later visit).
   * Flames, smoke and glow, but no smoke meter and nobody is caught (playtest: an empty red courtyard).
   */
  ambient?: boolean;
}

export interface FireSlice {
  active: boolean;
  clock: number;
  seconds: number;
  cx: number;
  cz: number;
  radius: number;
}

export class FireController {
  sim: FireSim | null = null;
  visuals: FireVisuals | null = null;
  private glow: PalaceFireGlow | null = null;
  units: FireUnit[] = [];
  exposure: Exposure = { inside: -1, state: 'none', density: 0, heat: 0, nearest: Infinity };
  /** Camera heat 0..1 (shimmer). */
  heat = 0;
  /** 0..1 how much of the palace is ablaze (glow, audio). */
  blaze = 0;
  /** 0..1 orange flash of a collapse (decays; composed into post.uFlash by the system). */
  flash = 0;
  private cfg: FireConfig | null = null;
  private lastProgress = -1;
  private caughtCooldown = 0;
  private smokeHintFor = 0;
  private firstExposureSeconds = 0;
  private caughtBySmoke = false;
  private crouchPromptKey = '';
  private coughTimer = 2;
  private crackleTimer = 0;
  private audioTimer = 0;
  private roars: { src: Source3D; loop: Loop }[] = [];
  private shake = 0;
  private readonly screen: Mesh;
  private readonly glowBase = new Color('#ff5a14').multiplyScalar(1.5);
  private readonly tmp = new Vector3();
  private pendingCollapses: number[] = [];
  private escapeIdle = 0;
  private routeCheckIn = 0;
  private routeMissing = false;
  private readonly lastFeet = new Vector3();
  private idleWarned = false;
  /** Overdue route rooms still standing after the escape ended, in schedule order. */
  private releaseQueue: number[] = [];
  private readonly releaseHeld = new Set<string>();
  private releaseIn = 0;

  constructor(
    private readonly ctx: GameContext,
    private readonly ui: FxUI,
    private readonly quality: Quality,
  ) {
    this.screen = makeScreenPass(SMOKE_SCREEN, { ...atmosphere, uAmount: { value: 0 } }, 950);
    ctx.scene.add(this.screen);
  }

  get active(): boolean {
    return this.sim !== null;
  }

  get progress(): number {
    return this.sim?.progress ?? 0;
  }

  /** Start (or update) the fire. A running fire keeps its clock. */
  start(cfg: FireConfig, clock = 0): void {
    const sameArea = this.cfg && this.cfg.center.x === cfg.center.x && this.cfg.center.z === cfg.center.z && this.cfg.radius === cfg.radius && !!this.cfg.ambient === !!cfg.ambient;
    if (this.sim && sameArea) {
      this.sim.seconds = cfg.seconds;
      this.cfg = cfg;
      return;
    }
    this.stop(true);
    this.cfg = cfg;
    const d = this.ctx.data;
    this.units = createFireSchedule(d.rooms, d.footprints.buildings, cfg);
    this.sim = new FireSim(this.units, cfg.seconds);
    this.syncProtectedRooms();
    this.glow = new PalaceFireGlow(this.ctx.world.palace.material, new FireMap(rasterizeUnits(this.units)));
    this.buildVisuals();
    const changes = this.sim.setClock(clock);
    for (const c of changes) this.ctx.events.emit('fire:room', { roomId: c.unit.id, state: c.state });
    this.lastProgress = -1;
    this.startAudio();
    if (cfg.ambient) return;
    this.ui.setGauge('smoke', 0);
    this.ui.caption('fx.cap.fire', 2, 3500);
  }

  /** The scenery fire (no threat) is burning. */
  get ambient(): boolean {
    return !!this.sim && !!this.cfg?.ambient;
  }

  private buildVisuals(): void {
    if (this.visuals) {
      this.ctx.scene.remove(this.visuals.object);
      this.visuals.dispose();
    }
    const em = buildEmitters(this.units, this.ctx.data.footprints.buildings);
    this.visuals = new FireVisuals(em, this.units.length, this.quality.high, !this.glow?.ok);
    this.ctx.scene.add(this.visuals.object);
  }

  /** Quality changed: rebuild the particle buffers. */
  rebuild(): void {
    if (this.sim) this.buildVisuals();
  }

  stop(silent = false): void {
    if (!this.sim) return;
    this.sim = null;
    this.pendingCollapses.length = 0;
    this.escapeIdle = 0;
    this.routeCheckIn = 0;
    this.routeMissing = false;
    this.idleWarned = false;
    this.releaseQueue.length = 0;
    this.releaseHeld.clear();
    if (this.visuals) {
      this.ctx.scene.remove(this.visuals.object);
      this.visuals.dispose();
      this.visuals = null;
    }
    for (const r of this.roars) {
      r.loop.stop(1.5);
      setTimeout(() => r.src.dispose(), 2000);
    }
    this.roars = [];
    this.glow?.dispose();
    this.glow = null;
    this.ctx.world.palace.uniforms.uChar!.value = 0;
    this.screen.visible = false;
    this.ui.setGauge('smoke', null);
    this.smokeHintFor = 0;
    this.firstExposureSeconds = 0;
    this.syncCrouchPrompt(false);
    this.ui.setSmokeHint(null);
    this.heat = 0;
    this.blaze = 0;
    // give the era its own glow back
    const L = this.ctx.world.look.glow;
    atmosphere.uGlowColor.value.set(L.color).multiplyScalar(L.intensity);
    atmosphere.uGlowPos.value.set(1262, 360, -1126);
    if (!silent) this.cfg = null;
  }

  /** A slot supplies its own clock and room states, including during an in-play load. */
  restore(saved: FireSlice | null | undefined): void {
    this.stop();
    this.ctx.events.emit('fire:reset', {});
    this.caughtCooldown = 0;
    if (saved?.active && this.ctx.era.current === '1793-07') {
      this.start({ seconds: saved.seconds, center: { x: saved.cx, z: saved.cz }, radius: saved.radius }, saved.clock);
    }
  }

  /**
   * The marked routes stand while the July escape runs (k3_3 to k3_5). A load applies the
   * protection of the saved beat at once. When play moves past k3_5, the overdue route rooms
   * come down one at a time behind the visitor (`dt` > 0), not all in the same frame.
   */
  private syncProtectedRooms(dt = 0): void {
    const sim = this.sim;
    if (!sim || this.ambient) return;
    if (palaceFireRoute(this.ctx.state.state.systems.story)) {
      this.releaseQueue.length = 0;
      this.releaseHeld.clear();
      sim.protectedRooms = PALACE_ROUTE_ROOMS;
      return;
    }
    if (sim.protectedRooms === PALACE_ROUTE_ROOMS && dt > 0) {
      const k = sim.seconds / FIRE_BASE_SECONDS;
      this.releaseQueue = this.units.flatMap((unit, i) =>
        PALACE_ROUTE_ROOMS.has(unit.id) && unit.collapse !== null && unit.collapse * k <= sim.clock && sim.states[i] !== 'collapsed' ? [i] : [])
        .sort((a, b) => this.units[a]!.collapse! - this.units[b]!.collapse!);
      this.releaseHeld.clear();
      for (const i of this.releaseQueue) this.releaseHeld.add(this.units[i]!.id);
      this.releaseIn = 0;
    }
    if (dt > 0 && this.releaseQueue.length) {
      this.releaseIn -= dt;
      if (this.releaseIn <= 0) {
        this.releaseHeld.delete(this.units[this.releaseQueue.shift()!]!.id);
        this.releaseIn = ROUTE_RELEASE_GAP;
      }
    } else if (dt === 0) {
      this.releaseQueue.length = 0;
      this.releaseHeld.clear();
    }
    sim.protectedRooms = this.releaseHeld.size ? this.releaseHeld : undefined;
  }

  setClock(t: number): void {
    if (!this.sim) return;
    this.syncProtectedRooms();
    const changes = this.sim.setClock(t);
    this.handleChanges(changes);
  }

  /**
   * Re-announce every room that is not 'none' (`fire:room`): systems that were not listening when
   * a saved fire resumed during init (interiors) catch up at game:start.
   */
  replay(): void {
    if (!this.sim) return;
    this.sim.states.forEach((s, i) => {
      if (s !== 'none') this.ctx.events.emit('fire:room', { roomId: this.units[i]!.id, state: s });
    });
  }

  setHold(hold: boolean): void {
    if (this.sim) this.sim.hold = hold;
  }

  slice(): FireSlice | null {
    if (!this.sim || !this.cfg || this.cfg.ambient) return null;
    return { active: true, clock: this.sim.clock, seconds: this.sim.seconds, cx: this.cfg.center.x, cz: this.cfg.center.z, radius: this.cfg.radius };
  }

  private handleChanges(changes: ReturnType<FireSim['advance']>): void {
    const ctx = this.ctx;
    for (const c of changes) {
      ctx.events.emit('fire:room', { roomId: c.unit.id, state: c.state });
      if (c.state === 'collapsed') {
        this.pendingCollapses.push(c.index);
        // a roof coming down on the player: a lungful of smoke and dust
        if (this.sim && this.exposure.inside === c.index) this.sim.hit();
      }
    }
  }

  private syncCrouchPrompt(show: boolean): void {
    const { ctx } = this;
    const key = show ? actionLabel(ctx.input, 'crouch', 0, 'KeyC') : '';
    if (this.crouchPromptKey === key) return;
    this.crouchPromptKey = key;
    if (key) ctx.ui.hud.prompt(key, ctx.t('fx.smoke.crouch'), 'smoke-crouch', { low: true });
    else ctx.ui.hud.prompt(null, undefined, 'smoke-crouch');
  }

  /** Fixed step: clock, rooms, the player's smoke meter. Returns true if the player was caught. */
  update(dt: number): boolean {
    const sim = this.sim;
    if (!sim) return false;
    const ctx = this.ctx;
    const pl = ctx.player.position;
    if (this.smokeHintFor > 0) {
      this.smokeHintFor -= dt;
      if (this.smokeHintFor <= 0) this.ui.setSmokeHint(null);
    }
    this.syncProtectedRooms(dt);
    const before = sim.smoke;
    this.exposure = sim.exposure(pl.x, pl.y, pl.z);
    this.handleChanges(sim.advance(dt));
    const p = Math.floor(sim.progress * 100);
    if (p !== this.lastProgress) {
      this.lastProgress = p;
      ctx.events.emit('fire:progress', { t: sim.progress });
    }
    this.exposure = sim.exposure(pl.x, pl.y, pl.z);
    if (this.cfg?.ambient) {
      sim.smoke = 0;
      return false;
    }
    if (this.caughtCooldown > 0) {
      this.caughtCooldown -= dt;
      sim.smoke = Math.max(0, sim.smoke - dt / 3);
      return false;
    }
    // The fall animation can delay the combat curtain. Combat already owns this knockout.
    if (ctx.combatKnockedOut?.()) return false;
    const low = ctx.player.stance !== 'stand';
    const flags = ctx.state.mutable.flags;
    const retry = this.exposure.building && `fire.smokeRetry.${this.exposure.building}`;
    const fighting = ctx.combatTargets?.().some((e) =>
      Math.hypot(e.x - pl.x, e.z - pl.z) < SMOKE_FIGHT_RANGE && Math.abs(e.y - pl.y) < 3) === true;
    const story = ctx.state.state.systems.story;
    const climbing = story?.active && story.chapter === 'k3' && story.beat === 'k3_3';
    if (climbing && flags['interior.room'] === 'B01.1.eg-prunktreppe' && this.exposure.state === 'none') {
      // The vestibule is already burning. Its smoke reaches the staircase before it ignites.
      const inside = this.units.findIndex((unit) => unit.id === 'KB-B01/B01.1.eg-prunktreppe');
      this.exposure = { ...this.exposure, inside, state: 'smoke', density: 0.1, building: 'KB-B01' };
    }
    const choosing = story?.active && story.chapter === 'k3' && story.beat === 'k3_4';
    const sheltered = sim.hold && (!choosing || flags['interior.room'] === 'B01.2.og-festsaal');
    const exposed = !sheltered && (this.exposure.state !== 'none' || this.exposure.nearest < 6);
    const needsCrouch = exposed && !low && this.exposure.state !== 'none';
    if (needsCrouch && !this.crouchPromptKey) this.ui.setGauge('smoke', before);
    this.syncCrouchPrompt(needsCrouch);
    const escape = story?.active && story.chapter === 'k3' && story.beat === 'k3_5';
    if (escape && typeof flags['interior.building'] === 'string') {
      // Paused play (Pause, cards, documents, conversations, a hidden tab) runs no fixed step.
      // A held visitor (frozen) or one in a fight is not standing about.
      const moving = this.lastFeet.distanceToSquared(pl) > (0.05 * dt) ** 2;
      if (moving) this.escapeIdle = 0;
      else if (!ctx.player.frozen && !fighting) this.escapeIdle += dt;
      this.lastFeet.copy(pl);
    } else this.escapeIdle = 0;
    const idleWarning = this.escapeIdle > ESCAPE_IDLE_LIMIT - ESCAPE_IDLE_WARNING_SECONDS;
    // The crouch prompt does not apply to a crouched visitor: the warning says to get out.
    if (idleWarning && !this.idleWarned) this.ui.caption('fx.smoke.warning', 0, ESCAPE_IDLE_WARNING_SECONDS * 1000);
    this.idleWarned = idleWarning;
    if (escape && low) sim.smoke = Math.max(0, before - dt * SMOKE_RATES.recover);
    else sim.breathe(dt, this.exposure, low, ctx.settings.state.gentleMode, !!retry && flags[retry] === true, fighting, sheltered);
    if (climbing) sim.smoke = Math.min(sim.smoke, before + dt / 20);
    // A collapse can accelerate the meter as the visitor enters. Give the first exposure
    // window eight seconds even in a collapsed room. Later catches use the existing rates.
    if (!this.caughtBySmoke) {
      this.firstExposureSeconds = exposed ? this.firstExposureSeconds + dt : 0;
      sim.smoke = Math.min(sim.smoke, Math.max(before, (this.firstExposureSeconds + 1e-8) / 8));
    }
    if (sim.smoke > before && flags['fire.smokeTaught'] !== true) {
      flags['fire.smokeTaught'] = true;
      this.smokeHintFor = 7;
      const key = actionLabel(ctx.input, 'crouch', 0, 'KeyC');
      this.ui.setSmokeHint(ctx.t(ctx.input.touchMode ? 'fx.smoke.hintTouch' : 'fx.smoke.hint', { key }));
    }
    // Give a crouched visitor the existing gauge warning before still air ends the attempt.
    const idleSmoke = 1 - (ESCAPE_IDLE_LIMIT - this.escapeIdle) / ESCAPE_IDLE_WARNING_SECONDS;
    sim.smoke = Math.max(sim.smoke, Math.min(1, idleSmoke));
    if (sim.smoke >= 1 || this.stranded(dt)) {
      this.caughtBySmoke = true;
      this.syncCrouchPrompt(false);
      if (retry) flags[retry] = true;
      this.caughtCooldown = 6;
      ctx.events.emit('player:caught', { by: 'fire' });
      // the story shows its own caught curtain; the card is only for a game without one
      if (!ctx.systems.get('story')) this.ui.showCard(ctx.t('fx.caught.fire'));
      return true;
    }
    return false;
  }

  /** A collapsed side room can isolate a detour even while the marked corridors stand. */
  private stranded(dt: number): boolean {
    const { state, player, world } = this.ctx;
    const objective = state.state.systems.story?.objective;
    const room = state.state.flags['interior.room'];
    const building = state.state.flags['interior.building'];
    if (!this.sim?.protectedRooms || typeof room !== 'string' || typeof building !== 'string' ||
        PALACE_ROUTE_ROOMS.has(`${building}/${room}`) || !objective ||
        (objective.id !== 'k3.festsaal' && objective.id !== 'k3.hinaus') ||
        objective.x === undefined || objective.z === undefined) {
      this.routeMissing = false;
      this.routeCheckIn = 0;
      return false;
    }
    this.routeCheckIn -= dt;
    if (this.routeCheckIn > 0) return false;
    this.routeCheckIn = 0.25;
    const hall = 'B01.2.og-festsaal';
    const target = objective.id === 'k3.festsaal' ? hall : null;
    const { x, y, z } = player.position;
    // The passages use a ground leg to the exit. A doorway reveal can last one room-tracking tick.
    const missing = this.sim.states.includes('collapsed') && room !== target && !(target === null && room.endsWith('-durchfahrt')) &&
      (world.spaceAt?.(x, z, y) ?? -1) >= 0 && !world.routeTo?.(objective.x, objective.z, x, z, y, target);
    const stranded = missing && this.routeMissing;
    this.routeMissing = missing;
    return stranded;
  }

  private startAudio(): void {
    const am = this.ctx.audio;
    this.ctx.audio.onUnlock(() => {
      if (!this.sim || this.roars.length) return;
      for (let i = 0; i < 3; i++) {
        const src = am.createSource3D('sfx', { refDistance: 14, rolloff: 0.9 });
        if (!src) return;
        this.roars.push({ src, loop: fireRoar(am, src.input) });
      }
    });
  }

  /** Per frame: visuals, glow, audio, overlay. */
  frame(dt: number): void {
    const sim = this.sim;
    const vis = this.visuals;
    if (!sim || !vis) return;
    const ctx = this.ctx;
    const now = atmosphere.uTime.value;
    // collapses queued by the fixed step: sparks, rumble, caption, shake
    for (const i of this.pendingCollapses) {
      const u = this.units[i]!;
      vis.collapse(i, u.cx, u.eaves + 1, u.cz, now, this.ctx.settings.state.reducedFlash ? 0.2 : 1);
      const d = this.tmp.set(u.cx, u.eaves, u.cz).distanceTo(ctx.camera.position);
      const src = ctx.audio.createSource3D('sfx', { refDistance: 25, rolloff: 0.7 });
      if (src) {
        src.setPosition(u.cx, u.eaves, u.cz);
        rumble(ctx.audio, src.input, 1);
        setTimeout(() => src.dispose(), 5000);
      }
      if (d < (this.cfg?.ambient ? 110 : 260)) {
        this.ui.caption('fx.cap.collapse', 4, 2800);
        this.shake = Math.max(this.shake, Math.max(0, 1 - d / 160));
        this.flash = Math.max(this.flash, Math.max(0.2, 1 - d / 200) * (this.ctx.settings.state.reducedFlash ? 0.25 : 1));
      }
    }
    this.pendingCollapses.length = 0;
    // per-room look + glow centroid
    let sum = 0;
    let gx = 0;
    let gy = 0;
    let gz = 0;
    let hottest = Infinity;
    const cam = ctx.camera.position;
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i]!;
      const I = sim.intensity(i);
      vis.setUnit(i, I, sim.smokeOf(i));
      if (I > 0) {
        const w = I * (u.top ? 1.5 : 1);
        sum += w;
        gx += u.cx * w;
        gy += u.eaves * w;
        gz += u.cz * w;
        hottest = Math.min(hottest, Math.hypot(u.cx - cam.x, u.cz - cam.z) / Math.max(0.3, I));
      }
    }
    vis.frame(dt, pointScale(ctx.camera, ctx.renderer));
    if (this.glow) {
      const k = sim.clock;
      this.glow.update((i) => sim.intensity(i), (i) => sootAt(this.units[i]!, k, sim.seconds), 1);
    }
    this.blaze = Math.min(1, sum / 30);
    const flick = 0.82 + 0.1 * Math.sin(now * 7.3) + 0.08 * Math.sin(now * 13.1 + 1.3) + 0.06 * Math.sin(now * 2.1);
    if (sum > 0) {
      atmosphere.uGlowPos.value.set(gx / sum, gy / sum + 6, gz / sum);
      atmosphere.uGlowColor.value.copy(this.glowBase).multiplyScalar((0.2 + 0.7 * this.blaze) * flick);
    } else {
      atmosphere.uGlowColor.value.copy(this.glowBase).multiplyScalar(0.12);
    }
    // heat shimmer near the flames (also from the camera, e.g. spirit view)
    this.heat = sum > 0 ? Math.max(0, Math.min(1, 1 - (hottest - 15) / 90)) : 0;
    // smoke screen
    const amount = Math.max(0, sim.smoke * 1.05 - 0.05);
    this.screen.visible = amount > 0.001;
    (this.screen.material as ShaderMaterial).uniforms.uAmount!.value = amount;
    if (!this.cfg?.ambient) this.ui.setGauge('smoke', this.exposure.state !== 'none' || sim.smoke > 0.01 ? sim.smoke : 0, this.idleWarned);
    // camera shake (not with reduced motion)
    if (this.shake > 0.001 && !ctx.settings.state.reducedMotion) {
      const s = this.shake * 0.12;
      ctx.camera.position.x += (Math.random() - 0.5) * s;
      ctx.camera.position.y += (Math.random() - 0.5) * s;
      ctx.camera.position.z += (Math.random() - 0.5) * s;
    }
    this.shake = Math.max(0, this.shake - dt * 1.2);
    this.flash = Math.max(0, this.flash - dt * 1.6);
    this.frameAudio(dt);
  }

  private frameAudio(dt: number): void {
    const ctx = this.ctx;
    const sim = this.sim!;
    const em = this.visuals!.emitters;
    if (!ctx.audio.unlocked || !this.roars.length) return;
    this.audioTimer -= dt;
    const cam = ctx.camera.position;
    if (this.audioTimer <= 0) {
      this.audioTimer = 0.5;
      // the three loudest sources near the listener
      const cands: { i: number; x: number; y: number; z: number; v: number }[] = [];
      for (let s = 0; s < em.counts.sources; s++) {
        const o = s * SRC_STRIDE;
        const I = sim.intensity(em.sources[o + 4]!);
        if (I <= 0) continue;
        const x = em.sources[o]!;
        const y = em.sources[o + 1]!;
        const z = em.sources[o + 2]!;
        const d = Math.hypot(x - cam.x, z - cam.z);
        cands.push({ i: s, x, y, z, v: I / (1 + d / 40) });
      }
      cands.sort((a, b) => b.v - a.v);
      this.roars.forEach((r, k) => {
        const c = cands[k];
        if (!c) {
          r.loop.setIntensity(0);
          return;
        }
        r.src.setPosition(c.x, c.y, c.z);
        r.loop.setIntensity(Math.min(1, sim.intensity(em.sources[c.i * SRC_STRIDE + 4]!) * 1.1));
      });
      if (cands.length && this.heat > 0.55) this.ui.caption('fx.cap.fireNear', 12, 2600);
      else if (cands.length) this.ui.caption('fx.cap.fire', 20, 2600);
    }
    this.crackleTimer -= dt;
    if (this.crackleTimer <= 0) {
      this.crackleTimer = 0.12 + Math.random() * 0.3;
      const r = this.roars[Math.floor(Math.random() * this.roars.length)]!;
      crackle(ctx.audio, r.src.input, 0.4 + this.blaze * 0.6);
    }
    // coughing when the smoke gets thick
    this.coughTimer -= dt;
    if (sim.smoke > 0.35 && this.coughTimer <= 0) {
      this.coughTimer = 2.2 + Math.random() * 2.5 - sim.smoke;
      cough(ctx.audio, ctx.audio.bus('sfx'));
      this.ui.caption('fx.cap.cough', 6, 1800);
    }
  }

  dispose(): void {
    this.stop();
    this.ctx.scene.remove(this.screen);
  }
}

/** Default fire config for a 'threat:configure' payload. */
export function fireConfig(p: { center?: { x: number; z: number }; radius?: number; seconds?: number }, gentle: boolean): FireConfig {
  const base = p.seconds ?? FIRE_BASE_SECONDS;
  return { seconds: gentle ? base * 1.5 : base, center: p.center ?? { ...FIRE_CENTER }, radius: p.radius ?? 110 };
}
