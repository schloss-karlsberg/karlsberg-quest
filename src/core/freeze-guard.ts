import type { Color } from 'three';
import type { GameContext } from './context';
import { ERA_INFO, type Era } from './era';
import type { GameSystem } from './systems';

/** Game seconds a crossing may go without a milestone while its effect is not running. */
export const SHIFT_STALL_SECONDS = 4;

type GuardCtx = Pick<GameContext, 'events' | 'era' | 'state' | 'post'> & {
  world?: Pick<GameContext['world'], 'palace'>;
  player: { frozen: boolean; lookLocked: boolean };
  save?: { hold(reason: string, on: boolean): void };
  cinematic?: Pick<GameContext['cinematic'], 'holdsFreeze' | 'releaseCamera'>;
};

export interface GuardRegistry {
  isLive(id: string): boolean;
  liveSystems(): GameSystem[];
  get(id: string): GameSystem | undefined;
  onDisabled(fn: (id: string) => void): () => void;
}

/**
 * Keeps a disabled system from leaving the player frozen (round 17 playtest).
 *
 * The era shift lives in the fx system, and its own stall watchdog runs in fx's update. When the
 * system runner disables fx after a throw, that watchdog stops with it: the crossing stays active,
 * the player stays frozen and the game clock keeps running. This guard sits beside the runner
 * (boot ticks it after `systems.update`), follows the crossing through its events and settles it
 * when fx is not running and the crossing has had no milestone for `SHIFT_STALL_SECONDS`: first it
 * asks the effect to finish ('shift:settle', whose handler survives a disabled update), and when
 * that does not end the crossing it switches the era, clears the warp and emits 'shift:done' itself.
 *
 * Other freeze owners say so through `GameSystem.holdsFreeze`. When the runner disables one that
 * held the freeze and no other live system or the cinematic camera still holds it, the player is free.
 */
export class FreezeGuard {
  private shift: { from: Era; to: Era; reason?: string; mid: boolean; quiet: number } | null = null;
  private readonly offs: (() => void)[];

  constructor(
    private readonly ctx: GuardCtx,
    private readonly systems: GuardRegistry,
    private readonly fxId = 'fx',
  ) {
    const ev = ctx.events;
    this.offs = [
      ev.on('shift:begin', ({ from, to, reason }) => {
        this.shift = { from, to, reason, mid: false, quiet: 0 };
      }),
      ev.on('shift:midpoint', ({ reason }) => {
        if (!this.shift) return;
        this.shift.mid = true;
        this.shift.quiet = 0;
        this.shift.reason ??= reason;
      }),
      ev.on('shift:done', () => (this.shift = null)),
      ev.on('shift:cancel', () => (this.shift = null)),
      systems.onDisabled((id) => this.disabled(id)),
    ];
  }

  /** True while a crossing has begun and not yet ended or been cancelled. */
  get shifting(): boolean {
    return this.shift !== null;
  }

  /** Fixed-step tick (game time; not called while paused). */
  tick(dt: number): void {
    const s = this.shift;
    if (!s) return;
    s.quiet += dt;
    this.ctx.player.frozen = true;
    // a running fx has its own watchdog on the effect clock (fx/shift/shift.ts tick)
    if (this.systems.isLive(this.fxId)) return;
    if (s.quiet >= SHIFT_STALL_SECONDS) this.settleShift();
  }

  private disabled(id: string): void {
    this.ctx.cinematic?.releaseCamera(id, 'disabled');
    const sys = this.systems.get(id);
    let held = false;
    try {
      held = sys?.holdsFreeze?.() === true;
    } catch {
      held = true; // it threw: assume the worst for the one that just failed
    }
    if (id === this.fxId && this.shift && this.shift.quiet >= SHIFT_STALL_SECONDS) this.settleShift();
    if (!held || !this.ctx.player.frozen || this.shift || this.heldElsewhere()) return;
    console.warn(`[freeze-guard] '${id}' was disabled while it froze the player: movement released`);
    this.ctx.player.frozen = false;
    this.ctx.player.lookLocked = false;
  }

  private heldElsewhere(): boolean {
    return this.ctx.cinematic?.holdsFreeze === true || liveSystemHoldsFreeze(this.systems);
  }

  /**
   * End a stalled crossing without the effect: the era it was heading for, the player free unless
   * another live freeze owner (an ending, the caught curtain) holds the player on purpose.
   */
  private settleShift(): void {
    const s = this.shift;
    if (!s) return;
    const ctx = this.ctx;
    console.warn(`[freeze-guard] the shift to ${s.to} stalled without its effect: settled`);
    ctx.events.emit('shift:settle', {});
    if (this.shift !== s) return; // the effect finished itself ('shift:done')
    this.shift = null;
    try {
      if (!s.mid || ctx.era.current !== s.to) {
        ctx.era.set(s.to);
        ctx.events.emit('shift:midpoint', { from: s.from, to: s.to, reason: s.reason });
      }
      ctx.world?.palace.setMode(ERA_INFO[s.to].palace);
      const pu = ctx.post?.uniforms;
      if (pu?.uShift) pu.uShift.value = 0;
      if (pu?.uDesaturate) pu.uDesaturate.value = 0;
      (pu?.uFlash?.value as Color | undefined)?.setRGB?.(0, 0, 0);
    } finally {
      ctx.player.frozen = this.heldElsewhere();
      if (s.reason !== 'caught') ctx.state.mutable.meta.shifts++;
      ctx.events.emit('shift:done', { from: s.from, to: s.to, reason: s.reason });
      if (!this.shift) {
        ctx.player.frozen = this.heldElsewhere();
        if (!ctx.player.frozen) ctx.player.lookLocked = false;
        ctx.save?.hold('shift', false);
      }
    }
  }

  dispose(): void {
    for (const off of this.offs.splice(0)) off();
    this.shift = null;
  }
}

/** A failed reporter is treated as holding until the runner disables it. */
export function liveSystemHoldsFreeze(registry: Pick<GuardRegistry, 'liveSystems'>): boolean {
  for (const system of registry.liveSystems()) {
    try {
      if (system.holdsFreeze?.()) return true;
    } catch {
      return true;
    }
  }
  return false;
}
