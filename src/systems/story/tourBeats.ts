/**
 * The tour's beats in 1789: the crossing (`t18`), the guided first fight (`t19`) and the
 * completion notices (`t20`), up to the hand-over to „Der Hof“ (round twenty, R20-3 / R20-14).
 * Rules of the arrival hold through all three: no way back yet, no lantern, no ambient barks.
 */
const ARRIVAL_BEATS: ReadonlySet<string> = new Set(['t18', 't19', 't20']);

export function inTourArrival(story: { active?: boolean; chapter?: string | null; beat?: string | null } | undefined): boolean {
  return !!story?.active && story.chapter === 'tour' && typeof story.beat === 'string' && ARRIVAL_BEATS.has(story.beat);
}
