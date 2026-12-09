/**
 * Blowing the hunt off at the Zwinger (chapter 4, beat `k4_horn`; playtest round 22): Jost holds
 * out the horn and the player blows three long notes. A pure state machine: the hunt system feeds
 * it the held key and plays, shows and tells what it reports.
 *
 *  - A note sounds while the key is down and counts once it was held for `note` seconds.
 *  - Letting go early breaks that note off. It does not count and is blown again; the notes
 *    already finished stay.
 *  - After a finished note comes a breath. Each new note needs another press.
 *  - Nobody is stuck: after `nudge` seconds without the key Jost says how, and `auto` seconds after
 *    his line finishes the horn sounds by itself. The idle clock restarts whenever the key goes down and waits
 *    while a line is spoken.
 */
export const HORN_BLOW = {
  notes: 3,
  /** Seconds a note is held. */
  note: 2.2,
  /** Seconds between a finished note and the next. */
  breath: 0.6,
  /** Idle seconds until Jost's prompt. */
  nudge: 25,
  /** Idle seconds from the end of Jost’s prompt until the horn sounds by itself. */
  auto: 12,
} as const;

export type HornBlowEvent =
  /** Note `n` (1-based) begins. */
  | { type: 'start'; n: number }
  /** Note `n` was held to its end. */
  | { type: 'end'; n: number }
  /** Note `n` was let go early. */
  | { type: 'broken'; n: number }
  | { type: 'nudge' }
  | { type: 'auto' }
  | { type: 'done' };

export class HornBlow {
  /** Finished notes. */
  done = 0;
  /** A note is sounding. */
  sounding = false;
  /** Seconds into the sounding note. */
  held = 0;
  /** Seconds without the key (not counted while a note sounds). */
  idle = 0;
  nudged = false;
  /** The horn sounds by itself (the fallback has taken over). */
  auto = false;
  finished = false;
  private breath = 0;
  private needsRelease = false;

  /** 0..1 of the sounding note (the prompt's ring). */
  get noteProgress(): number {
    return this.sounding ? Math.min(1, this.held / HORN_BLOW.note) : 0;
  }

  /** 0..1 over all notes (the hounds settle by it). */
  get progress(): number {
    return Math.min(1, (this.done + this.noteProgress) / HORN_BLOW.notes);
  }

  /**
   * Advance by `dt` seconds of game time with the key `down` or not. `spoken`: a line is being
   * spoken, so the idle clock waits (25 s of doing nothing start when the talking is over).
   */
  step(dt: number, down: boolean, spoken = false): HornBlowEvent[] {
    const out: HornBlowEvent[] = [];
    if (this.finished) return out;
    if (!down) this.needsRelease = false;
    if (!this.auto) {
      if (down) this.idle = 0;
      else if (!this.sounding && !spoken) {
        this.idle += dt;
        if (!this.nudged && this.idle >= HORN_BLOW.nudge) {
          this.nudged = true;
          this.idle = 0;
          out.push({ type: 'nudge' });
        } else if (this.nudged && this.idle >= HORN_BLOW.auto) {
          this.auto = true;
          out.push({ type: 'auto' });
        }
      }
    }
    const blowing = down || this.auto;
    if (this.sounding) {
      if (!blowing) {
        this.sounding = false;
        this.held = 0;
        out.push({ type: 'broken', n: this.done + 1 });
        return out;
      }
      this.held += dt;
      if (this.held + 1e-8 >= HORN_BLOW.note) {
        this.sounding = false;
        this.held = 0;
        this.done++;
        this.breath = HORN_BLOW.breath;
        this.needsRelease = down;
        out.push({ type: 'end', n: this.done });
        if (this.done >= HORN_BLOW.notes) {
          this.finished = true;
          out.push({ type: 'done' });
        }
      }
    } else if (this.breath > 0) this.breath -= dt;
    else if (this.auto || (down && !this.needsRelease)) {
      this.sounding = true;
      this.held = dt;
      out.push({ type: 'start', n: this.done + 1 });
    }
    return out;
  }
}

/**
 * The resting hounds while the horn is blown: `lie` 0..1 and `dim` 0..1 (eyes out) of hound `k` of
 * `count` at overall progress `p`. They prop themselves up to listen when the horn is raised and
 * settle one after another as the notes go, the last with the last note. With reduced motion they
 * stay down and only their eyes go out, each at once.
 */
export function hornSettle(k: number, count: number, p: number, reducedMotion: boolean): { lie: number; dim: number } {
  const n = Math.max(1, count);
  // hound k settles over its own slice of the progress
  const a = Math.max(0, Math.min(1, p * n - k));
  if (reducedMotion) return { lie: 1, dim: a >= 1 ? 1 : 0.35 };
  return { lie: 0.62 + 0.38 * a, dim: 0.35 + 0.65 * a };
}
