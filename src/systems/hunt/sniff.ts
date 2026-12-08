import type { XZ } from './sim';

export const PATROL_SNIFF = {
  enabled: true,
  range: 14,
  warning: 1.25,
  firstWarning: 2.5,
  duration: 2.5,
  gentleDuration: 1.5,
  gap: 7,
  gentleGap: 14,
  jitter: 2,
  approachJitter: 0.6,
  limit: 2,
  fightQuiet: 4,
  /** Seconds of movement inside one sniff before the nose growls (a stop 0.6 s late is safe). */
  moveNeeded: 0.8,
} as const;

export interface PatrolNose {
  hound: number;
  single?: boolean;
  /** A short side beat the nose walks while the player is sneaking. */
  beat?: { a: XZ; b: XZ };
  quietFight?: XZ & { radius: number };
}

/** One sentry per shipped sneak, indexed in the authored threat's beats. */
export function patrolNose(era: string, center: XZ): PatrolNose | undefined {
  const { x, z } = center;
  if (era === '1789' && x === 1856 && z === 289) return { hound: 0, single: true, beat: { a: { x: 1848, z: 282 }, b: { x: 1848, z: 292 } } };
  if (era === '1793-02' && x === 1488 && z === -572) return { hound: 0, single: true, beat: { a: { x: 1473, z: -570 }, b: { x: 1477, z: -573 } } };
  if (era === '1793-07' && x === 1305 && z === -1237) return { hound: 1, beat: { a: { x: 1299, z: -1228 }, b: { x: 1301, z: -1232 } } };
  if (era === '1793-07' && x === 1285 && z === -1468) return {
    hound: 0,
    beat: { a: { x: 1273, z: -1460 }, b: { x: 1276, z: -1462 } },
    // The main quest fight's approach, including room for the Streuner to run north.
    quietFight: { x: 1263, z: -1520, radius: 32 },
  };
}
