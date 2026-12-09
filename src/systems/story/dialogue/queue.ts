/**
 * The waiting lines behind the one on screen (pure, no DOM: tests/story-flow.test.ts). Rules so
 * that Laub never lags behind a fast player:
 * - MAX_QUEUE is the waiting limit unless a playing sequence alone exceeds it; low-priority lines
 *   (barks, hints) are dropped first, then the
 *   oldest waiting ordinary line outside a sequence that has started, then urgent lines;
 * - required story lines and completing reactions can wait through any reading backlog;
 * - a low-priority line that waited longer than LOW_TTL seconds is dropped;
 * - when a beat begins, waiting lines of other beats retire: low ones at once, the rest get
 *   STALE_GRACE seconds to start (`retireBeat`); the event that completed a beat keeps its group;
 * - a sequence (same `group`) retains protection while it plays or is interrupted by an urgent line;
 * - `valid` (the host: is the player still near the place the line is about?) is asked when a
 *   line's turn comes;
 * - a line with `expired` (its `until` condition: the objective it explains is done, the beat it
 *   prepares has passed) is dropped once that holds;
 * - an explicit interruption can play immediately. Other 'now' lines queue ahead of ordinary
 *   lines. Low-priority
 *   lines outside protected sequences are dropped (playtest round 2: tips arrived 13 s late);
 * - playtest round 3 (lines 10 s late, lectures in fights): a beat's leftovers get STALE_GRACE (3 s);
 *   a normal line that has not started within NORMAL_TTL is dropped (its moment is gone); `lore`
 *   lines (history, long remarks) are HELD while the host says a fight is on (`held`), the lines
 *   behind them go first, and a lore line that waited longer than LORE_TTL is dropped.
 * - integration round 3: a beat's own (non-lore) line is queued ahead of lore lines that have not
 *   started (a quest's history said at turn-in must not push the beat's line past its moment).
 */

export interface QueuedLine {
  speaker?: string;
  /** Beat the line belongs to (null / undefined = chapter-wide). */
  beat?: string | null;
  priority?: 'low' | 'normal' | 'now';
  /** The line is no longer worth saying (checked while it waits, and while it shows). */
  expired?: () => boolean;
  /** A comment on a specific memory or clue. */
  aside?: boolean;
  /** Optional history or ambient material yields when talk is backing up. */
  optional?: boolean;
  /** Authored instructions and plot, protected from capacity eviction. */
  required?: boolean;
  /** True when a previously shown line waits to resume. */
  resuming?: boolean;
  /** Given a later turn because a quest completion owned the screen. */
  payoutDeferred?: boolean;
  turninQuest?: string;
  /** Queue clock when queued (set by `push`). */
  queuedAt?: number;
  startWithin?: number;
  /** Dropped if it has not started by this queue time. */
  staleAt?: number;
  /** Lines emitted together share a group (see above). */
  group?: number;
  /** The reaction to a completing event keeps its place through beat retirement. */
  completesBeat?: boolean;
  /** History / lore: held while a fight is on (see above), never a reason to lag. */
  lore?: boolean;
  /**
   * Something waits for this line to be said (a story `say` with `wait`: the rest of its action
   * list, e.g. the Festsaal's time limit). It is not dropped for having waited NORMAL_TTL: round
   * 22, third hosted run, Hanne's explanation of the choice was queued behind two of Laub's lines
   * about the hall (22 s) and never came on screen, and the limit started without it.
   */
  awaited?: boolean;
}

/** Waiting limit behind the current line. Protected continuations may exceed it. */
export const MAX_QUEUE = 6;
/** Seconds a low-priority line (bark, hint) may wait before it is dropped. */
export const LOW_TTL = 14;
/** Latest start for an optional memory comment, in game seconds. */
const ASIDE_TTL = 8;
const BACKLOG_LINES = 2;
/** Seconds a line of a beat that has ended may still wait for its turn. */
export const STALE_GRACE = 3;
/** Seconds a normal line may wait for its turn (its moment is gone after that). */
export const NORMAL_TTL = 20;
/** Seconds a lore line may wait (held through a fight), then it is dropped. */
export const LORE_TTL = 50;

export class LineQueue<T extends QueuedLine> {
  private readonly items: T[] = [];
  /** Queue clock (game seconds, advanced by `tick`). */
  clock = 0;
  /** Lines dropped (cap, stale, invalid): tests / debug. */
  dropped = 0;

  constructor(
    /** Whether a group is playing or waiting to resume after an urgent line. */
    private readonly protectsGroup: (group: number) => boolean,
    private readonly valid?: (item: T) => boolean,
  ) {}

  get length(): number {
    return this.items.length;
  }

  some(test: (item: T) => boolean): boolean {
    return this.items.some(test);
  }

  tick(dt: number): void {
    this.clock += dt;
  }

  /** Return an interrupted line ahead of other ordinary lines, keeping its original age. */
  resume(item: T): void {
    item.resuming = true;
    let at = 0;
    while (item.priority !== 'now' && at < this.items.length && this.items[at]!.priority === 'now') at++;
    this.items.splice(at, 0, item);
  }

  /** Queue a line, or return an urgent line that the presenter can play immediately. */
  push(item: T, playImmediately = false): T | undefined {
    item.queuedAt = this.clock;
    // One speaker's lines of one tick keep their order. Urgent lines ('now') are exempt: a dodge
    // lesson must not wait behind a remark that a fight or a payout holds.
    const afterSpeaker = item.speaker === undefined || item.priority === 'now' ? 0 : this.items.findLastIndex(
      (waiting) => waiting.speaker === item.speaker && waiting.queuedAt === item.queuedAt,
    ) + 1;
    if (item.priority === 'now') {
      // Queue behind other urgent lines and clear unstarted barks.
      for (let i = this.items.length - 1; i >= 0; i--) {
        const waiting = this.items[i]!;
        if (!waiting.required && waiting.priority === 'low' && !this.started(waiting)) {
          this.items.splice(i, 1);
          this.dropped++;
        }
      }
      let at = 0;
      while (at < this.items.length && this.items[at]!.priority === 'now') at++;
      at = Math.max(at, afterSpeaker);
      if (playImmediately && at === 0) {
        if (this.fresh(item)) return item;
        this.dropped++;
        return undefined;
      }
      this.items.splice(at, 0, item);
    } else if (item.priority !== 'low' && !item.lore && item.beat) {
      // a beat's own line goes ahead of waiting lore (a quest's history must not make the beat's
      // line miss its moment: K4 echo, integration round 3)
      let after = this.items.findLastIndex((waiting) => waiting.completesBeat) + 1;
      after = Math.max(after, afterSpeaker);
      if (item.group !== undefined) after = Math.max(after, this.items.findLastIndex((q) => q.group === item.group) + 1);
      const at = this.items.findIndex((q, i) => i >= after && q.lore && q.priority !== 'now' && !this.started(q));
      if (at < 0) this.items.push(item);
      else this.items.splice(at, 0, item);
    } else this.items.push(item);
    this.prune();
    while (this.items.length > BACKLOG_LINES) {
      const i = this.items.findIndex((q) => this.optional(q) && !this.started(q));
      if (i < 0) break;
      this.items.splice(i, 1);
      this.dropped++;
    }
    while (this.items.length > MAX_QUEUE) {
      let i = this.items.findIndex((q) => !q.required && q.priority === 'low' && !this.started(q));
      if (i < 0) i = this.items.findIndex((q) => !q.required && q.priority !== 'now' && q !== item && !this.started(q));
      if (i < 0 && !item.required && item.priority !== 'now' && !this.started(item)) i = this.items.indexOf(item);
      if (i < 0) i = this.items.findIndex((q) => !q.required && !this.started(q));
      if (i < 0) break; // only required lines and already-started sequences remain
      this.items.splice(i, 1);
      this.dropped++;
    }
    return undefined;
  }

  keepForPayout(): void {
    for (const item of this.items) {
      if (item.required && !item.turninQuest && item.priority !== 'now') item.payoutDeferred = true;
    }
  }

  keepCompletingGroup(group: number): void {
    for (const item of this.items) if (item.group === group) item.completesBeat = true;
  }

  /** A beat began: waiting lines of other beats are stale (see above). */
  retireBeat(beat: string): void {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const q = this.items[i]!;
      if (q.beat === undefined || q.beat === null || q.beat === beat || q.required || q.completesBeat || q.payoutDeferred || this.started(q)) continue;
      if (q.priority === 'low') {
        this.items.splice(i, 1);
        this.dropped++;
      } else q.staleAt = Math.min(q.staleAt ?? Infinity, this.clock + STALE_GRACE);
    }
  }

  /**
   * The next line still worth saying (stale / invalid ones are dropped on the way). `held`: lines
   * that must wait now (lore in a fight) stay in the queue. An optional filter limits selection
   * when looking for an interruption while a line is still active.
   */
  take(held?: (item: T) => boolean, matches?: (item: T) => boolean): T | undefined {
    const heldGroups = new Set<number>();
    const heldSpeakers = new Set<string>();
    for (let i = 0; i < this.items.length; ) {
      const item = this.items[i]!;
      if (matches && !matches(item)) {
        i++;
        continue;
      }
      if (!this.fresh(item)) {
        this.items.splice(i, 1);
        this.dropped++;
        continue;
      }
      const speakerFrame = item.speaker === undefined ? null : `${item.speaker}/${item.queuedAt}`;
      // A payout may be waiting on its own turn-in while it holds earlier radio lines.
      if (held?.(item) || (item.group !== undefined && heldGroups.has(item.group)) || (speakerFrame && !item.turninQuest && item.priority !== 'now' && heldSpeakers.has(speakerFrame))) {
        if (item.group !== undefined) heldGroups.add(item.group);
        if (speakerFrame) heldSpeakers.add(speakerFrame);
        i++;
        continue;
      }
      this.items.splice(i, 1);
      return item;
    }
    return undefined;
  }

  /** Lines waiting that may not play now (`held`). */
  heldCount(held: (item: T) => boolean): number {
    return this.items.filter(held).length;
  }

  clear(keepCompleting = false): void {
    if (!keepCompleting) {
      this.items.length = 0;
      return;
    }
    for (let i = this.items.length - 1; i >= 0; i--) {
      if (!this.items[i]!.completesBeat) this.items.splice(i, 1);
    }
  }

  /** The line belongs to a sequence that is playing or waiting to resume. */
  private started(q: T): boolean {
    return q.group !== undefined && this.protectsGroup(q.group);
  }

  /** Drop waiting lines whose `until` holds now (called every tick by the presenter). */
  prune(discard?: (item: T) => boolean): void {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const q = this.items[i]!;
      if (q.expired?.() || this.expiredAside(q) || discard?.(q)) {
        this.items.splice(i, 1);
        this.dropped++;
      }
    }
  }

  /** The next waiting line has priority over ordinary lines. */
  get urgent(): boolean {
    return this.items[0]?.priority === 'now';
  }

  private optional(q: T): boolean {
    return q.priority !== 'now' && (q.aside === true || q.optional === true);
  }

  private expiredAside(q: T): boolean {
    return this.optional(q) && !q.resuming && this.clock - (q.queuedAt ?? this.clock) >= ASIDE_TTL;
  }

  private fresh(q: T): boolean {
    if (q.expired?.() || this.expiredAside(q)) return false;
    if (q.completesBeat || q.awaited || q.required) return true;
    if (q.startWithin !== undefined && !q.resuming && this.clock - (q.queuedAt ?? this.clock) > q.startWithin) return false;
    if (this.valid?.(q) === false) return false;
    if (this.started(q)) return true;
    if (q.payoutDeferred) return true;
    if (q.staleAt !== undefined && this.clock > q.staleAt) return false;
    const waited = this.clock - (q.queuedAt ?? this.clock);
    if (q.priority === 'low' && waited > LOW_TTL) return false;
    if (q.lore ? waited > LORE_TTL : q.priority !== 'now' && q.beat !== null && !q.awaited && waited > NORMAL_TTL) return false;
    return true;
  }
}
