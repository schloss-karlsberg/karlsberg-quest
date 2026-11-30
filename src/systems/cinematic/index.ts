/**
 * In-game cinematics (contract C1, docs/design/tour/systems.md §2): short camera moves on game time,
 * no video. Request: `cinematic:play` (full spec, src/systems/cinematic/types.ts) or the story cue
 * `story:cue { id: 'cinematic', data: <spec> }` (bridge until the story's own action lands).
 *
 *  - The camera goes through `ctx.cinematic.takeCamera` (boot's override slot, takeover.ts): the shot
 *    runs after the rig every drawn frame, the character stays visible, the player is frozen
 *    (`lockInput`, default) and gets yaw / pitch back; the hand-back eases 0.4 s (a cut with reduced motion).
 *    With `face` (TASK-080) a shot that is played out or skipped hands the view back facing that
 *    target instead (the tour's deer shot ends on the doe).
 *  - The timeline runs on fixed steps: Esc (the pause menu) and any modal stop it.
 *  - Skip (skippable, default): any key / click / touch after a 0.5 s grace. Esc does not skip.
 *  - The HUD steps back (`html[data-kq-cinematic]`), subtitles and story lines stay; centre cards wait.
 *  - No autosave while it plays (`save.hold`); a save that holds a playing cinematic does not replay
 *    it: after the load / at game start the system emits `cinematic:end { skipped: true }`.
 *  - Reduced motion (`settings.reducedMotion`): 'stills' = the first and the last key with a dip
 *    through black, ≤ 3 s; 'skip' = start + end { skipped: true } at once.
 *  - A bad spec never hangs a beat: console.warn + `cinematic:end { skipped: true }`.
 *  - Ends early (skipped: true) on an era change, the player's death, a load, a camera error.
 *
 * Debug: `kq.cinematic` (play / skip / at / list / playing). Pure key maths: keys.ts.
 */
import { Color } from 'three';
import type { GameContext } from '../../core/context';
import { defineSystem } from '../../core/systems';
import { addStrings, t } from '../../i18n';
import { h } from '../../ui/dom';
import type { EraLook } from '../../world/eraPresets';
import './cinematic.css';
import { loadBundledCinematics } from './data';
import { type Env, type Plan, type Pose, type Snapshot, type Vec3, newPose, normalize, poseAt, stillsAt, stillsSeconds } from './keys';
import { registeredTarget } from './targets';
import type { CineTarget, CinematicFile, CinematicPlay } from './types';
import './types';

export type { CineTarget, CinematicFile, CinematicKey, CinematicOrbit, CinematicPlay } from './types';
export { registerTarget } from './targets';

addStrings('de', {
  'cinematic.skip.touch': 'Überspringen',
  'cinematic.skip': 'Zum Überspringen tippen oder eine Taste drücken',
});

export interface CinematicSlice {
  /** The cinematic playing when the state was saved (it is not replayed after a load). */
  playing: string | null;
}

declare module '../../core/state' {
  interface SystemStates {
    cinematic: CinematicSlice;
  }
}

/** Seconds after the start before a key / click / touch may skip. */
export const SKIP_GRACE = 0.5;
export const CAMERA_OWNER = 'cinematic';
/** Keys that never skip: Esc pauses (boot opens the menu), P pauses, F-keys are tools (F8 notes, F3 perf). */
const PASS_KEY = /^(Escape|KeyP|F\d+)$/;

const mixHex = (a: string, b: string, k: number) => '#' + new Color(a).lerp(new Color(b), Math.max(0, Math.min(1, k))).getHexString();

interface Playing {
  plan: Plan;
  /** Clock (s): the source clock, or the stills clock with reduced motion. */
  t: number;
  /** Length of this play's clock. */
  T: number;
  reduced: boolean;
  snap: Snapshot;
  hold: { yaw: number; pitch: number };
  pose: Pose;
  lastSrc?: number;
  holdAt: number | null;
  era: string;
  look0: EraLook | null;
  fade: number;
}

/** The cinematic player (one at a time). Exported for tests (a fake ctx works: no DOM needed). */
export class CinematicRuntime {
  private cur: Playing | null = null;
  private ui: { root: HTMLElement; fade: HTMLElement; skip: HTMLElement; touchSkip: HTMLButtonElement } | null = null;
  private hooked = false;
  private readonly env: Env;

  constructor(
    private readonly ctx: GameContext,
    readonly files: Readonly<Record<string, CinematicFile>> = {},
  ) {
    this.env = {
      ground: (x, z) => {
        const g = ctx.world.heightAt(x, z);
        return Number.isFinite(g) ? g : (this.cur?.snap.y ?? 0);
      },
      target: (id) => this.target(id),
    };
  }

  init(): void {
    const ev = this.ctx.events;
    ev.on('cinematic:play', (p) => void this.play(p));
    // bridge until the story's own `cinematic` action dispatches cinematic:play
    ev.on('story:cue', ({ id, data }) => {
      if (id === 'cinematic') void this.play(data);
    });
    ev.on('cinematic:stop', (p) => {
      if (p && this.cur && this.cur.plan.id === p.id) this.end(true);
    });
    ev.on('game:title', () => this.suspend());
    ev.on('save:loaded', () => this.afterLoad());
    // the game started on a save that held a playing cinematic (a cinematic started by a
    // game:start handler before this one keeps playing)
    ev.on('game:start', () => {
      if (!this.cur) this.completeSavedShot();
    });
    ev.on('shift:done', () => this.end(true));
    ev.on('era:change', ({ restoring }) => {
      if (!restoring) this.end(true);
    });
    ev.on('player:died', () => this.end(true));
  }

  get playing(): string | null {
    return this.cur?.plan.id ?? null;
  }

  /** Seconds into the playing cinematic (its own clock), null when none plays. */
  get time(): number | null {
    return this.cur?.t ?? null;
  }

  private slice(): CinematicSlice {
    return this.ctx.state.slice('cinematic', () => ({ playing: null }));
  }

  /** Start a cinematic from a request (any JSON); false when rejected (cinematic:end skipped already emitted). */
  play(raw: unknown): boolean {
    const ctx = this.ctx;
    const n = normalize(raw, this.files);
    if (!n.ok) {
      console.warn(`[cinematic] '${n.id}' rejected: ${n.error}`);
      ctx.events.emit('cinematic:end', { id: n.id, skipped: true });
      return false;
    }
    const plan = n.plan;
    if (this.cur) this.end(true);
    const reduced = ctx.settings.state.reducedMotion === true;
    if (reduced && plan.reduced === 'skip') {
      ctx.events.emit('cinematic:start', { id: plan.id, seconds: 0 });
      this.faceTarget(plan.face);
      ctx.events.emit('cinematic:end', { id: plan.id, skipped: true });
      return true;
    }
    const pl = ctx.player;
    const cam = ctx.camera;
    const snap: Snapshot = {
      x: pl.position.x,
      y: pl.position.y,
      z: pl.position.z,
      yaw: pl.yaw,
      pitch: pl.pitch,
      eye: pl.eyeHeight > 0.3 ? pl.eyeHeight : 1.62,
      cam: { x: cam.position.x, y: cam.position.y, z: cam.position.z, fov: cam.fov },
    };
    const T = reduced ? stillsSeconds(plan) : plan.seconds;
    const cur: Playing = { plan, t: 0, T, reduced, snap, hold: { yaw: pl.yaw, pitch: pl.pitch }, pose: newPose(), holdAt: null, era: ctx.era.current, look0: null, fade: 0 };
    const took = ctx.cinematic.takeCamera(CAMERA_OWNER, (c) => this.shoot(c), {
      showAvatar: true,
      freeze: plan.lockInput,
      // the takeover let go on its own (era change, death, a load, an error in the shot)
      onRelease: (reason) => {
        if (reason !== 'release' && reason !== 'load' && this.cur === cur) this.end(true);
      },
    });
    if (!took) {
      console.warn(`[cinematic] '${plan.id}': the camera is held by '${ctx.cinematic.cameraOwner ?? 'another override'}'`);
      ctx.events.emit('cinematic:end', { id: plan.id, skipped: true });
      return false;
    }
    this.cur = cur;
    if (plan.keys?.some((k) => k.fog > 0 || k.sun > 0 || k.dark > 0)) cur.look0 = structuredClone(ctx.world.look);
    this.slice().playing = plan.id;
    ctx.save.hold('cinematic', true);
    ctx.ui.cards.hold('cinematic', true);
    ctx.ui.hud.busy('stage-cinematic', true);
    this.showUi(cur);
    ctx.events.emit('cinematic:start', { id: plan.id, seconds: T });
    return true;
  }

  /**
   * End the playing cinematic (once): give the camera and the look back, emit cinematic:end.
   * `face`: the shot was played out or the player skipped it, so a plan's `face` target applies.
   */
  end(skipped: boolean, face = false): void {
    const c = this.cur;
    if (!c) return;
    this.cur = null;
    this.teardown(c);
    if (face) this.faceTarget(c.plan.face);
    this.completeShot(c.plan.id, skipped);
  }

  private completeShot(id: string, skipped: boolean): void {
    this.ctx.save.hold('cinematic', true);
    this.slice().playing = null;
    try {
      this.ctx.events.emit('cinematic:end', { id, skipped });
      this.ctx.save.autosave('cinematic-end', true);
    } finally {
      // A handoff may have started another shot synchronously.
      if (!this.cur) this.ctx.save.hold('cinematic', false);
    }
  }

  private teardown(c: Playing, restoring = false): void {
    const ctx = this.ctx;
    ctx.cinematic.releaseCamera(CAMERA_OWNER);
    // the look back, unless the era changed under the shot (the new era set its own)
    if (!restoring && c.look0 && ctx.era.current === c.era) {
      ctx.world.look = c.look0;
      ctx.world.applyLook();
    }
    ctx.ui.cards.hold('cinematic', false);
    ctx.ui.hud.busy('stage-cinematic', false, 0);
    this.showUi(null);
  }

  /**
   * The view handed back facing `id` (after the takeover put the old look back, so the hand-back
   * eases onto the new one). An unknown target, or one at the player's feet, keeps the old look.
   */
  private faceTarget(id: CineTarget | null): void {
    if (!id || id === 'player') return;
    const p = this.target(id);
    if (!p) return;
    const pl = this.ctx.player;
    const at = pl.renderPos ?? pl.position;
    const dx = p.x - at.x;
    const dz = p.z - at.z;
    const flat = Math.hypot(dx, dz);
    if (!(flat > 0.5) || !Number.isFinite(p.y)) return;
    const eye = at.y + (pl.eyeHeight > 0.3 ? pl.eyeHeight : 1.62);
    pl.yaw = Math.atan2(-dx, -dz);
    pl.pitch = Math.atan2(p.y - eye, flat);
    pl.clampPitch();
  }

  private afterLoad(): void {
    const outgoing = this.cur;
    this.cur = null;
    if (outgoing) this.teardown(outgoing, true);
    this.ctx.save.hold('cinematic', false);
    // On the title the story has yet to resume the saved beat.
    if (!this.ctx.pause.reasons.has('title')) this.completeSavedShot();
  }

  private completeSavedShot(): void {
    const id = this.slice().playing;
    if (id) this.completeShot(id, true);
  }

  /** A player's key / click / touch: skips after the grace (if skippable). */
  userSkip(): boolean {
    const c = this.cur;
    if (!c || !c.plan.skippable || c.t < SKIP_GRACE) return false;
    if (this.ctx.ui.modals.count > 0 || this.ctx.pause.paused) return false;
    this.end(true, true);
    return true;
  }

  /** Hold the picture of `id` at t (starting it from content/cinematics when another / none plays); t < 0 runs on. */
  at(id: string, t: number): void {
    if (this.cur?.plan.id !== id && !this.play({ id, ref: id })) return;
    const c = this.cur!;
    if (!Number.isFinite(t) || t < 0) {
      c.holdAt = null;
      return;
    }
    c.holdAt = Math.min(c.T, t);
    c.t = c.holdAt;
  }

  update(dt: number): void {
    this.installHooks();
    const c = this.cur;
    if (!c) return;
    if (c.holdAt !== null) {
      c.t = c.holdAt;
      return;
    }
    c.t += Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    if (c.t >= c.T) this.end(false, true);
  }

  /** The source time shown now. */
  private srcTime(c: Playing): number {
    return c.reduced ? stillsAt(c.plan, c.t).src : c.t;
  }

  /** The camera shot (the takeover calls it every drawn frame after the rig). */
  private shoot(cam: GameContext['camera']): void {
    const c = this.cur;
    if (!c) return;
    const src = this.srcTime(c);
    const p = c.pose;
    if (!c.reduced || src !== c.lastSrc) {
      poseAt(c.plan, src, c.snap, this.env, c.hold, p);
      c.lastSrc = src;
    }
    c.hold.yaw = p.yaw;
    c.hold.pitch = p.pitch;
    cam.position.set(p.x, p.y, p.z);
    cam.rotation.set(p.pitch, p.yaw, 0, 'YXZ');
    if (Math.abs(cam.fov - p.fov) > 1e-4) {
      cam.fov = p.fov;
      cam.updateProjectionMatrix();
    }
    c.fade = Math.max(p.fade, c.reduced ? stillsAt(c.plan, c.t).dip : 0);
  }

  frame(): void {
    this.installHooks();
    const c = this.cur;
    if (!c) return;
    if (this.ui) {
      this.ui.fade.style.opacity = c.fade.toFixed(3);
      const canSkip = c.plan.skippable && c.t >= SKIP_GRACE;
      this.ui.skip.classList.toggle('on', canSkip);
      this.ui.touchSkip.hidden = !canSkip;
    }
    if (c.look0) this.applyLook(c, c.look0);
  }

  /** The look keys (fog thicker, a low warm sun, night) over the look the cinematic started in. */
  private applyLook(c: Playing, L0: EraLook): void {
    const { fog, sun, dark } = c.pose;
    const L = structuredClone(L0);
    const f = 1 + 2.2 * fog;
    L.fog.density = L0.fog.density * f;
    L.fog.ground = L0.fog.ground * f;
    L.fog.heightDensity = L0.fog.heightDensity * f;
    if (sun > 0) {
      L.sun.elevation = L0.sun.elevation + (14 - L0.sun.elevation) * sun;
      L.sun.color = mixHex(L0.sun.color, '#ffd9a8', sun);
      L.sky.horizon = mixHex(L0.sky.horizon, '#f0c7a0', sun * 0.6);
      L.grade.exposure *= 1 + 0.12 * sun;
    }
    if (dark > 0) {
      L.fog.color = mixHex(L.fog.color, '#0b0e16', dark);
      L.fog.sunColor = mixHex(L.fog.sunColor, '#05060a', dark);
      L.sky.zenith = mixHex(L.sky.zenith, '#010204', dark);
      L.sky.horizon = mixHex(L.sky.horizon, '#10131c', dark);
      L.sun.intensity *= 1 - 0.6 * dark;
      L.ambient.intensity *= 1 - 0.5 * dark;
      L.grade.vignette = Math.min(0.9, L.grade.vignette + 0.35 * dark);
    }
    this.ctx.world.look = L;
    this.ctx.world.applyLook();
  }

  /** A look target's world point now (null: unknown, the view holds). */
  private target(id: CineTarget): Vec3 | null {
    const ctx = this.ctx;
    if (id === 'player') {
      const p = ctx.player.renderPos ?? ctx.player.position;
      return { x: p.x, y: p.y + (ctx.player.eyeHeight > 0.3 ? ctx.player.eyeHeight : 1.62) * 0.92, z: p.z };
    }
    const reg = registeredTarget(id);
    if (reg && Number.isFinite(reg.x) && Number.isFinite(reg.z)) return { x: reg.x, z: reg.z, y: reg.y ?? this.env.ground(reg.x, reg.z) + 0.6 };
    if (id.startsWith('npc:')) {
      const npc = id.slice(4);
      const live = typeof window !== 'undefined' ? window.kq?.npc?.list().find((n) => n.npc === npc) : undefined;
      if (live) return { x: live.x, y: live.y + 1.5, z: live.z };
      const placed = (ctx.state.state.systems as { npc?: { placed?: Record<string, { x?: number; z?: number; y?: number }> } }).npc?.placed?.[npc];
      if (placed && Number.isFinite(placed.x) && Number.isFinite(placed.z)) return { x: placed.x!, z: placed.z!, y: (placed.y ?? this.env.ground(placed.x!, placed.z!)) + 1.5 };
    }
    return null;
  }

  // ---- DOM (letterbox, fade, skip hint, input) — absent in the node tests

  private readonly onKey = (e: KeyboardEvent): void => {
    const c = this.cur;
    if (!c || PASS_KEY.test(e.code) || this.ctx.ui.modals.count > 0) return;
    // input frozen: the key does not reach the game (E, attack, jump …)
    if (c.plan.lockInput) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    if (!e.repeat) this.userSkip();
  };

  private readonly onPointer = (): void => {
    if (this.ctx.input.touchMode) return;
    this.userSkip();
  };

  private showUi(c: Playing | null): void {
    if (typeof document === 'undefined') return;
    if (c) {
      document.documentElement.setAttribute('data-kq-cinematic', c.plan.lockInput ? 'locked' : 'free');
      if (!this.ui) {
        const fade = h('div.kq-cine-fade', { 'data-testid': 'cinematic-fade' });
        const skip = h('div.kq-cine-skip', { 'data-testid': 'cinematic-skip' }, t('cinematic.skip'));
        const root = h('div.kq-cine', { 'data-testid': 'cinematic' }, [h('div.kq-cine-bar.top'), h('div.kq-cine-bar.bottom'), fade, skip]);
        const touchSkip = h('button.kq-cine-touch-skip', {
          type: 'button', hidden: true, 'data-testid': 'cinematic-touch-skip', onclick: () => this.userSkip(),
        }, t('cinematic.skip.touch'));
        this.ui = { root, fade, skip, touchSkip };
      }
      this.ui.root.dataset.id = c.plan.id;
      this.ui.fade.style.opacity = '0';
      this.ui.skip.classList.remove('on');
      this.ui.touchSkip.hidden = true;
      this.ctx.ui.root.append(this.ui.touchSkip);
      document.body.appendChild(this.ui.root);
      void this.ui.root.offsetWidth;
      this.ui.root.classList.add('on');
      window.addEventListener('keydown', this.onKey, true);
      window.addEventListener('pointerdown', this.onPointer, true);
    } else {
      document.documentElement.removeAttribute('data-kq-cinematic');
      this.ui?.root.classList.remove('on');
      this.ui?.root.remove();
      this.ui?.touchSkip.remove();
      window.removeEventListener('keydown', this.onKey, true);
      window.removeEventListener('pointerdown', this.onPointer, true);
    }
  }

  private installHooks(): void {
    if (this.hooked || typeof window === 'undefined' || !window.kq) return;
    this.hooked = true;
    window.kq.cinematic = {
      play: (spec) => {
        if (typeof spec === 'string') {
          if (!Object.prototype.hasOwnProperty.call(this.files, spec)) {
            console.warn(`[cinematic] no content/cinematics/${spec}.json`);
            return false;
          }
          return this.play({ id: spec, ref: spec } satisfies CinematicPlay);
        }
        return this.play(spec);
      },
      skip: () => this.end(true, true),
      at: (id, t) => this.at(id, t),
      list: () => Object.keys(this.files).sort(),
      playing: () => this.playing,
    };
  }

  /** Park the story's completion marker in the checkpoint while dropping the live shot. */
  private suspend(): void {
    const c = this.cur;
    if (!c) return;
    this.cur = null;
    this.teardown(c);
    this.ctx.save.hold('cinematic', false);
  }

  dispose(): void {
    // Teardown has no completed hand-back to persist. Retain the last checkpoint.
    if (this.cur) this.ctx.save.clearPendingAutosaves();
    this.suspend();
  }
}

let runtime: CinematicRuntime | null = null;

export default defineSystem({
  id: 'cinematic',
  init(ctx) {
    runtime = new CinematicRuntime(ctx, loadBundledCinematics());
    runtime.init();
  },
  update(dt) {
    runtime?.update(dt);
  },
  frame() {
    runtime?.frame();
  },
  dispose() {
    runtime?.dispose();
    runtime = null;
  },
});
