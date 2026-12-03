import type { WalkRemark } from './types';

/** The same metre-mark trigger serves a walking NPC and the player's campaign walks. */
export function crossedRemark(remarks: readonly WalkRemark[], previous: number, current: number): WalkRemark | undefined {
  return remarks.findLast(({ at }) => previous < at && at <= current);
}
