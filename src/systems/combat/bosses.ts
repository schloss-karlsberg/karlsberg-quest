/**
 * The four bosses (docs/ACTION-RPG.md §5.2) — pure behaviour helpers used by sim.ts. Each boss has
 * three phases (thresholds in src/rpg/enemies.ts) and one mechanic the player learns:
 *
 *  - Das Schuldbuch: armoured by its seal; the Bannlicht breaks the seal open for 5.5 s.
 *  - Der Pikeur: never undone — at 12 % he blows "verloren" and rides into the fog; his charge
 *    balks at running water (lure him onto the overflow: a long stagger).
 *  - Der Strohmann: hard straw in front, soft at the back where the bundles are tied (×1.6); turns
 *    slowly, so walking round him pays.
 *  - Der Steinbrecher: frontal armour; hits on the joints (side / back) knock blocks loose that fly
 *    west, towards Homburg.
 */
import type { EnemyAttackDef } from '../../rpg/types';
import { isFrontal } from './rules';

export interface BossView {
  kind: string;
  x: number;
  z: number;
  heading: number;
  phase: number;
  sealOpen: number;
  exposed: number;
  stun: number;
  lastAttack: string | null;
  cd: Record<string, number>;
  attacks: readonly EnemyAttackDef[];
  /** Adds of this boss still standing. */
  adds: number;
  /** Pikeur only: room left within this phase’s reinforcement budget. */
  summonSlots?: number;
}

export const BOSS_TURN: Record<string, number> = { schuldbuch: 1.4, pikeur: 2.6, strohmann: 1.0, steinbrecher: 1.1 };

export const BOSS_OPENING = { seconds: [3.2, 2.7, 2.2], dodgeBonus: 1.2, dodgeLead: 0.32 } as const;
export const BOSS_BOUNCE_AFTER = 2;
/** Save flag: Laub's opening rule has been said once (at the first boss's first opening, or after glancing hits). */
export const BOSS_OPENING_TAUGHT = 'combat.bossOpeningTaught';
const OPEN_HIT = { mul: 1.25, weak: true, armored: false } as const;
const OPEN_STRAW = { ...OPEN_HIT, mul: 1.1 } as const;

export function bossOpeningTime(phase: number, dodged: boolean): number {
  return BOSS_OPENING.seconds[phase - 1]! + (dodged ? BOSS_OPENING.dodgeBonus : 0);
}

export function bossOpeningVisible(b: { state: string; exposed: number; sealOpen: number; knotClosed?: boolean }): boolean {
  if (b.knotClosed) return false;
  return b.exposed > 0 || (b.sealOpen > 0 && b.state !== 'roar' && b.state !== 'intro' && b.state !== 'dissolve');
}

/** Pick the boss's next attack for the player at distance `d` (null = keep closing in). */
export function chooseBossAttack(b: BossView, d: number): EnemyAttackDef | null {
  const ready = (id: string) => {
    const a = b.attacks.find((x) => x.id === id);
    return a && (b.cd[id] ?? 0) <= 0 ? a : null;
  };
  const maxAdds = b.phase + 1;
  const alternate = (near: string, far: string) => b.phase >= 2 && b.lastAttack === near ? ready(far) ?? ready(near) : ready(near) ?? ready(far);
  switch (b.kind) {
    case 'schuldbuch':
      if (b.adds < maxAdds && b.phase >= 2) {
        const s = ready('mahnung');
        if (s) return s;
      }
      if (d < 6.5) return alternate('seitenschlag', 'siegel');
      return ready('siegel') ?? (b.adds < maxAdds ? ready('mahnung') : null);
    case 'pikeur':
      if ((b.summonSlots ?? 0) > 0) {
        const s = ready('anblasen');
        if (s) return s;
      }
      if (d < 4.6) return ready('peitsche');
      if (d > (b.phase >= 3 ? 4.6 : 7)) return ready('anreiten');
      return null;
    case 'strohmann':
      if (b.adds < maxAdds) {
        const s = ready('glut');
        if (s && b.phase >= 2) return s;
      }
      if (d < 5.2) return alternate('garbe', 'funkenregen');
      return ready('funkenregen');
    case 'steinbrecher':
      if (b.adds < maxAdds + 1 && b.phase >= 2) {
        const s = ready('gruslinge');
        if (s) return s;
      }
      if (d < 6) return alternate('beben', 'quaderwurf');
      return ready('quaderwurf');
    default:
      return null;
  }
}

/** Cooldown multiplier by phase (fights quicken as they go on). */
export function bossCooldown(base: number, phase: number): number {
  return base * (phase >= 3 ? 0.7 : phase === 2 ? 0.85 : 1);
}

/**
 * Damage multiplier of a staff hit on a boss and whether it struck the weak point.
 * `from` = the player.
 */
export function bossHitMul(b: BossView, from: { x: number; z: number }, kind: 'light' | 'heavy'): { mul: number; weak: boolean; armored: boolean } {
  if (b.exposed > 0) return b.kind === 'strohmann' ? OPEN_STRAW : OPEN_HIT;
  switch (b.kind) {
    case 'schuldbuch':
      if (b.sealOpen > 0) return OPEN_HIT;
      return { mul: kind === 'heavy' ? 0.5 : 0.3, weak: false, armored: true };
    case 'strohmann': {
      const front = isFrontal(b, from);
      if (!front) return { mul: 1.6, weak: true, armored: false };
      return { mul: kind === 'heavy' ? 0.55 : 0.35, weak: false, armored: true };
    }
    case 'steinbrecher': {
      const front = isFrontal(b, from);
      // the joints are at the sides and the back; from the front even a Wuchthieb mostly bounces
      if (!front) return { mul: 1.3, weak: true, armored: false };
      return { mul: kind === 'heavy' ? 0.35 : 0.25, weak: false, armored: true };
    }
    case 'pikeur': {
      if (b.stun > 0) return { mul: 1.5, weak: true, armored: false };
      const front = isFrontal(b, from);
      return { mul: front ? (kind === 'heavy' ? 0.65 : 0.45) : 1, weak: false, armored: front };
    }
    default:
      return { mul: 1, weak: false, armored: false };
  }
}

/** Pikeur reinforcements have one shared budget for the phase roar and the horn. */
export function pikeurSummonSlots(phase: number, fraction: number, living: number, spawned: number): number {
  if (phase < 2 || fraction <= 0.25) return 0;
  return Math.max(0, Math.min(2 - living, 2 - spawned));
}

/** What a boss summons (kind and how many) in its phase. */
export function summonOf(kind: string, phase: number): { kind: string; n: number } {
  switch (kind) {
    case 'schuldbuch':
      return { kind: 'mahnbrief', n: phase };
    case 'pikeur':
      return { kind: 'streuner', n: phase >= 3 ? 2 : 1 };
    case 'strohmann':
      return { kind: 'glutling', n: phase >= 3 ? 3 : 2 };
    case 'steinbrecher':
      return { kind: 'grusling', n: 1 + phase };
    default:
      return { kind: 'nebelling', n: 1 };
  }
}

/** Ground rings of the Strohmann's spark rain around the player (1 / 3 / 5 by phase). */
export function sparkRain(px: number, pz: number, phase: number, seed: number): { x: number; z: number }[] {
  const n = phase >= 3 ? 5 : phase === 2 ? 3 : 1;
  const out = [{ x: px, z: pz }];
  for (let i = 1; i < n; i++) {
    const a = seed * 6.283 + (i / (n - 1)) * Math.PI * 2;
    const r = 4.2 + (i % 2) * 1.6;
    out.push({ x: px + Math.cos(a) * r, z: pz + Math.sin(a) * r });
  }
  return out;
}

/** Number of seal bolts by phase (a fan). */
export function sealBolts(phase: number): number {
  return phase >= 3 ? 5 : phase === 2 ? 3 : 1;
}
