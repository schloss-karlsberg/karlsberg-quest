/**
 * Dialogue presenter: a queue of spoken lines shown as a field-book card with an etched portrait,
 * a typing effect and a voice: the line's recorded clip when one is ready (./voiceClips.ts; the
 * typing then paces itself to the clip), else the procedural murmur. Subtitles always show.
 * Enter / click / tap skips (finish typing → next line); skipping or advancing stops the clip.
 * The hint under the line reads „Enter weiter“, in touch mode „Tippen: weiter“ (read per line).
 * Driven by `update(dt)` from the system's fixed update (game time: stops while the game is
 * paused, and headless `kq.step` advances it deterministically).
 */
import { fillText } from '../../../content/triggers';
import { ERA_INFO } from '../../../core/era';
import { h, svg } from '../../../ui/dom';
import { t } from '../../../i18n';
import { ensurePortraitDefs, portraitSvg } from './portraits';
import type { SpeakerMeta } from './speakers';
import { LineQueue, type QueuedLine } from './queue';
import { type Voice, type VoiceClip, syllableStarts } from './voice';
import type { ClipProvider } from './voiceClips';

export { LORE_TTL, LOW_TTL, MAX_QUEUE, NORMAL_TTL, STALE_GRACE } from './queue';

export interface DialogueItem extends QueuedLine {
  interrupt?: boolean;
  /** A wind-up call has value only on the frame it was emitted. */
  windup?: boolean;
  /** Give a clue card triggered in the same tick a chance to open first. */
  deferStart?: boolean;
  afterClueCard?: string;
  /** A prompt the player can need to hear again after another attempt. */
  repeatable?: boolean;
  authored?: boolean;
  /** Beat of emission, including lines otherwise allowed to follow the visitor. */
  originBeat?: string | null;
  id?: string;
  speaker: string;
  text: string;
  ms?: number;
  /** Explicit fiction label (default from the speaker). */
  fiction?: boolean;
  /** Source label for historical quotes. */
  source?: string;
  /** The viewfinder stays down until the line finishes. */
  phoneDown?: boolean;
  /** Dock this scene's dialogue above the player. Radio speakers use the same layout. */
  raised?: boolean;
  /** The place the line is about: skipped if the player is far from it when its turn comes. */
  where?: { x: number; z: number; r: number } | null;
}

interface Active {
  item: DialogueItem;
  meta: SpeakerMeta;
  text: string;
  typed: number;
  hold: number;
  shownFor: number;
  starts: Set<number>;
  acc: number;
  /** Characters per second (the clip's pace when one plays). */
  rate: number;
  /** The recorded clip of this line (null: murmur). */
  clip: VoiceClip | null;
  /** This line became current while audio was paused. */
  voicePending: boolean;
  /** Put aside for a payout: the line restarts from its beginning, recording included. */
  restartVoice?: boolean;
  /** Clip length (s) and the game time the line has been up. */
  clipS: number;
  age: number;
  /** The pages a long line turns through (`subtitlePages`); one page for most lines. */
  pages: [number, number][];
  phonePage?: number;
  phoneWidth?: number;
  /** The player pressed on through the typing: the words were not heard, the full reading time applies. */
  skipped?: boolean;
}

/** Recorded-voice counters (tests / debug). */
export interface PresenterVoiceStats {
  /** Lines that started a clip. */
  clips: number;
  /** Lines that murmured. */
  murmured: number;
  /** The id of the line whose clip played last. */
  lastClip: string | null;
}

export interface PresenterOptions {
  layer: HTMLElement;
  meta: (speaker: string) => SpeakerMeta;
  voice: Voice | null;
  /** Recorded clips (none: murmur only). */
  clips?: ClipProvider | null;
  reducedMotion: () => boolean;
  /** Player name for {Name}. */
  name: () => string;
  /** Called when a line starts showing. */
  onShow?: (item: DialogueItem) => void;
  /** Is a queued line still worth saying (place, era …)? Checked when its turn comes. */
  valid?: (item: DialogueItem) => boolean;
  /** Must this line wait now (lore while a fight is on)? It stays queued; later lines go first. */
  held?: (item: DialogueItem) => boolean;
  /** A payout is queued, even if its screen slot is still clearing. */
  payoutPending?: () => boolean;
  /** Touch mode now (Settings → Touch-Steuerung can switch it at runtime): the hint says „Tippen“. */
  touch?: () => boolean;
}

const REPEAT_GAP_S = 30;
const AMBIENT_REPEAT_GAP_S = 180;

function spokenKey(item: DialogueItem): string {
  return `${item.speaker}:${item.text.toLocaleLowerCase('de').replace(/[\p{P}\s]+/gu, ' ').trim()}`;
}

const CHARS_PER_S = 42;
const MIN_READ_S = 2.2;
/** Bridge a pause transition without starting a recording over subtitles already in progress. */
const VOICE_START_GRACE_S = 0.5;
/** The breath a mid-line „…“ takes (s). */
const PAUSE_S = 0.6;

/** Placeholders: {Name}/{name}, {jahre:1793}, {jahr} (see content/triggers.ts fillText). */
export function substituteName(text: string, name: string, year: number | null = Number(ERA_INFO.today.terrain)): string {
  return fillText(text, { name, year, fallbackName: t('story.name.default') });
}

/** Longest stretch of a line the card shows at once (characters): a longer line turns pages. */
export const PAGE_CHARS = 120;

/**
 * The pages of a long line: whole sentences, gathered up to PAGE_CHARS each (round twenty, R20-7:
 * one three-sentence subtitle stood for 25 s). `[start, end)` offsets into the text; a line that
 * fits, or has no sentence break, is one page. The recording, the id and the text stay one line.
 */
export function subtitlePages(text: string): [number, number][] {
  if (text.length <= PAGE_CHARS) return [[0, text.length]];
  const ends: number[] = [];
  const stop = /[.!?…][“”"»)]*\s+/gu;
  for (let m = stop.exec(text); m; m = stop.exec(text)) ends.push(m.index + m[0].length);
  ends.push(text.length);
  const pages: [number, number][] = [];
  let start = 0;
  let last = 0;
  for (const end of ends) {
    if (end - start > PAGE_CHARS && last > start) {
      pages.push([start, last]);
      start = last;
    }
    last = end;
  }
  if (start < text.length) pages.push([start, text.length]);
  return pages;
}

/** Wrap the text to the radio's measured width and group two complete rows per page. */
export function phoneSubtitlePages(text: string, width: number, measure: (text: string) => number): [number, number][] {
  const rows: [number, number][] = [];
  let from = 0;
  let to = 0;
  for (const word of text.matchAll(/\S+\s*/gu)) {
    const end = word.index + word[0].length;
    if (to > from && measure(text.slice(from, end).trimEnd()) > width) {
      rows.push([from, to]);
      from = to;
    }
    while (measure(text.slice(from, end).trimEnd()) > width && from < end - 1) {
      let split = from + 1;
      while (split < end && measure(text.slice(from, split + 1)) <= width) split++;
      rows.push([from, split]);
      from = split;
    }
    to = end;
  }
  rows.push([from, text.length]);
  return rows.flatMap(([start, end], i) => i % 2 === 0 ? [[start, rows[i + 1]?.[1] ?? end]] as [number, number][] : []);
}

/** Seconds a line stays after its recording has spoken it to the end (the last page's characters). */
export function voicedTail(chars: number): number {
  return Math.min(2.6, 1 + chars * 0.016);
}

/** Seconds a finished page of a murmured line stays before the next page types. */
function pageTurnSeconds(chars: number): number {
  return 0.8 + chars * 0.03;
}

/** Seconds a fully typed line stays (reading time). */
export function holdSeconds(text: string, ms?: number): number {
  if (ms !== undefined) return ms / 1000;
  return Math.min(9, Math.max(MIN_READ_S, 1.4 + text.length * 0.045));
}

export class DialoguePresenter {
  readonly el: HTMLElement;
  private readonly portraitEl: HTMLElement;
  private readonly whoEl: HTMLElement;
  private readonly tagEl: HTMLElement;
  private readonly typedEl: HTMLElement;
  private readonly restEl: HTMLElement;
  private readonly textBox: HTMLElement;
  private measureContext: CanvasRenderingContext2D | null = null;
  private phoneObserver: ResizeObserver | null = null;
  private readonly srcEl: HTMLElement;
  private readonly skipEl: HTMLElement;
  private readonly goalEl: HTMLElement;
  private goal: string | null = null;
  private skipTouch: boolean | null = null;
  /** Waiting lines (cap, stale and place rules: ./queue.ts). */
  private readonly queue: LineQueue<DialogueItem>;
  private readonly recentLines = new Map<string, { item: DialogueItem; at: number }>();
  private readonly pausedLines = new WeakMap<DialogueItem, Active>();
  private readonly interruptedGroups = new Set<number>();
  private cur: Active | null = null;
  private hideTimer = 0;
  private mouthTimer = 0;
  private lastPortrait = '';
  private prune = 0;
  private requiredAt = -Infinity;
  private paused = false;
  private suspended = false;
  readonly voiceStats: PresenterVoiceStats = { clips: 0, murmured: 0, lastClip: null };
  constructor(private readonly o: PresenterOptions) {
    this.queue = new LineQueue<DialogueItem>(
      (group) => this.cur?.item.group === group || this.interruptedGroups.has(group),
      o.valid,
    );
    ensurePortraitDefs();
    this.portraitEl = h('div.kqs-portrait');
    this.whoEl = h('span.kqs-who');
    this.tagEl = h('span.kqs-tag');
    this.typedEl = h('span.kqs-typed');
    this.restEl = h('span.kqs-rest');
    this.textBox = h('div.kqs-dlg-text', { 'aria-live': 'polite' }, [this.typedEl, this.restEl]);
    this.srcEl = h('span.kqs-src');
    this.goalEl = h('span.kqs-dlg-goal', { 'data-testid': 'dialogue-goal' });
    this.skipEl = h('button.kqs-skip', { type: 'button', 'aria-label': t('story.dialogue.next'), onclick: () => this.skip() });
    this.skipHint();
    this.el = h('div.kqs-dlg', { 'data-testid': 'dialogue', role: 'status' }, [
      this.portraitEl,
      h('div.kqs-dlg-body', [
        h('div.kqs-dlg-head', [this.whoEl, this.tagEl]),
        this.textBox,
        h('div.kqs-dlg-foot', [this.goalEl, this.srcEl, this.skipEl]),
      ]),
    ]);
    // a click, and on a phone a tap (its compatibility mousedown), advances
    this.el.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      if (e.target instanceof Node && this.skipEl.contains(e.target)) return;
      this.skip();
    });
    o.layer.append(this.el);
    if (typeof ResizeObserver !== 'undefined') {
      this.phoneObserver = new ResizeObserver(() => {
        if (this.cur && this.layoutPhone(this.cur)) this.render();
      });
      this.phoneObserver.observe(this.textBox);
    }
  }

  get busy(): boolean {
    return this.cur !== null || this.queue.length > 0;
  }

  get current(): DialogueItem | null {
    return this.cur?.item ?? null;
  }

  /** The current line as heard, with the visitor's name and date filled. */
  get currentText(): string | null {
    return this.cur?.text ?? null;
  }

  get reading(): boolean {
    const current = this.cur;
    return !!current && (current.phonePage !== undefined || (!this.o.reducedMotion() && current.typed < current.text.length)
      || current.shownFor < current.hold);
  }

  turninPending(id: string): boolean {
    return this.cur?.item.turninQuest === id || this.queue.some((item) => item.turninQuest === id);
  }

  /** Claim only after ordinary speech has stepped aside, even on its last reading tick. */
  get payoutReady(): boolean {
    return !this.cur || this.cur.item.priority === 'now';
  }

  private get hasReadingWindow(): boolean {
    return !this.cur || this.cur.age >= Math.max(1.5, this.cur.hold / 3);
  }

  deferForPayout(): void {
    this.queue.keepForPayout();
    // A quest's own hand-in line and an urgent call keep the screen beside the payout.
    if (this.cur && this.hasReadingWindow && !this.cur.item.turninQuest && this.cur.item.priority !== 'now') {
      this.cur.item.payoutDeferred = true;
      const line = this.cur;
      this.cur = null;
      this.putAside(line);
      this.el.classList.remove('kqs-show', 'kqs-speaking');
    }
  }

  private putAside(line: Active): void {
    const readingProgress = line.age / (line.hold + (this.o.reducedMotion() ? 0 : line.text.length / CHARS_PER_S));
    const voiceProgress = line.clip?.done ? 1 : line.clip?.progress ?? 0;
    const progress = Math.max(readingProgress, voiceProgress);
    line.clip?.stop();
    // A situational line whose step, place or phase has already passed is not brought back. One
    // that still applies restarts like any other line: it may carry the only instruction.
    if (this.routine(line.item) || line.item.expired?.() === true || (progress >= 2 / 3 &&
        !line.item.required && !line.item.awaited && !line.item.completesBeat && !line.item.turninQuest)) return;

    // Restart from the beginning. If most of the line was already heard, give the reader its
    // complete text without replaying the recording.
    const heard = progress >= 2 / 3;
    Object.assign(line, { clip: null, typed: heard ? line.text.length : 0, acc: 0, shownFor: 0,
      age: 0, clipS: 0, skipped: heard, restartVoice: !heard });
    if (line.item.group !== undefined) this.interruptedGroups.add(line.item.group);
    this.pausedLines.set(line.item, line);
    this.queue.resume(line.item);
  }

  get pending(): number {
    return this.queue.length;
  }

  get authoredSpeech(): boolean {
    return this.cur?.item.authored === true || this.queue.some((item) => item.authored === true);
  }

  get needsPhoneDown(): boolean {
    return this.cur?.item.phoneDown === true || this.queue.some((item) => item.phoneDown === true);
  }

  hasLine(id: string, beat: string | null): boolean {
    const matches = (item: DialogueItem) => item.id === id && item.beat === beat;
    return (this.cur !== null && matches(this.cur.item)) || this.queue.some(matches);
  }

  /** Lines dropped as stale, invalid or over the cap (tests / debug). */
  get dropped(): number {
    return this.queue.dropped;
  }

  /** Is the current line's clip audible right now? */
  get clipPlaying(): boolean {
    return !!this.cur?.clip?.playing;
  }

  /** Coalesce duplicate radio deliveries, with a longer cooldown for optional chatter. */
  private repeated(item: DialogueItem): boolean {
    if (item.repeatable) return false;
    const previous = this.recentLines.get(spokenKey(item));
    if (!previous || previous.item === item) return false;
    const gap = item.priority === 'low' ? AMBIENT_REPEAT_GAP_S : REPEAT_GAP_S;
    return this.queue.clock - previous.at < gap;
  }

  private awaitingPayout(item: DialogueItem): boolean {
    return item.authored === true && item.expired !== undefined && !item.turninQuest && !item.awaited &&
      item.priority !== 'now' && this.queue.clock - (item.queuedAt ?? this.queue.clock) < 1.5 &&
      this.o.payoutPending?.() === true;
  }

  private readonly held = (item: DialogueItem): boolean =>
    (item.deferStart === true && item.queuedAt === this.queue.clock) ||
    this.awaitingPayout(item) || this.o.held?.(item) === true;

  /**
   * The next memory or clue retires optional comments on the previous one: waiting asides are
   * dropped, and so is a current aside that has not shown a word yet or is already fully shown.
   * A line in the middle of typing finishes whole. Without this, an aside frozen by the echo came
   * back under the next memory's card (round 17b review, Kabinett).
   */
  retireAsides(): void {
    this.queue.prune((item) => item.aside === true && !item.resuming);
    const c = this.cur;
    if (!c || c.item.aside !== true) return;
    const typed = this.o.reducedMotion() ? c.text.length : c.typed;
    if (typed > 0 && typed < c.text.length) return;
    this.stopClip();
    this.next();
  }

  private routine(item: DialogueItem): boolean {
    return item.optional === true && !item.required && !item.awaited && !item.turninQuest && item.priority !== 'now';
  }

  private canInterrupt(item: DialogueItem): boolean {
    const current = this.cur?.item;
    // A close forced by a player action (such as a caught throw) needs its answer
    // when the viewfinder closes, before world reactions can make it stale.
    return (this.hasReadingWindow || item.phoneDown === true) &&
      !this.suspended && item.priority === 'now' && current?.priority !== 'now' &&
      item.interrupt === true && !item.deferStart && !this.held(item);
  }

  enqueue(item: DialogueItem): void {
    if (item.expired?.() || this.repeated(item)) return;
    if (item.windup) {
      // The HUD already captions the attack. Keep required speech and never queue a dodge call
      // that could outlive the wind-up.
      if (this.suspended || this.held(item) || (this.cur && !this.routine(this.cur.item))) return;
      this.next(item);
      return;
    }
    if (this.routine(item)) {
      if (this.requiredAt === this.queue.clock) return;
      item.deferStart = true;
    } else {
      this.requiredAt = this.queue.clock;
      this.queue.prune((waiting) => waiting.queuedAt === this.queue.clock && this.routine(waiting));
    }
    const canInterrupt = this.canInterrupt(item);
    const interrupt = this.queue.push(item, canInterrupt);
    // the clip is hashed over the raw template ({Name} …); the displayed text is tried too
    if (this.o.clips) this.o.clips.preload([{ id: item.id, text: [item.text, substituteName(item.text, this.o.name())], speaker: this.o.meta(item.speaker).id }]);
    if (this.suspended) return;
    if (interrupt) this.next(interrupt);
    else if (!this.cur) this.next();
    else if (canInterrupt && this.queue.urgent) {
      const waiting = this.queue.take(this.held, (line) => this.canInterrupt(line));
      if (waiting) this.next(waiting);
    }
  }

  /** An examine's saved turn-in must speak before a radio aside about the same find. */
  turninForCluePending(clue: string): boolean {
    const matches = (item: DialogueItem) => !!item.turninQuest && item.afterClueCard === clue;
    return (this.cur !== null && matches(this.cur.item)) || this.queue.some(matches);
  }

  /** A beat began: waiting lines of other beats retire (./queue.ts). */
  retireBeat(beat: string): void {
    this.queue.retireBeat(beat);
  }

  keepCompletingGroup(group: number): void {
    if (this.cur?.item.group === group) this.cur.item.completesBeat = true;
    this.queue.keepCompletingGroup(group);
  }

  dispose(): void {
    this.phoneObserver?.disconnect();
    this.clear();
  }

  clear(keepCompleting = false): void {
    this.queue.clear(keepCompleting);
    this.requiredAt = -Infinity;
    this.interruptedGroups.clear();
    if (keepCompleting && this.cur?.item.completesBeat) return;
    this.stopClip();
    this.cur = null;
    this.el.classList.remove('kqs-show', 'kqs-speaking');
  }

  resetHistory(): void {
    this.recentLines.clear();
  }

  /** Finish typing, or advance to the next line. */
  skip(): void {
    if (this.suspended || !this.cur) return;
    this.cur.voicePending = false;
    this.stopClip();
    if (this.cur.phonePage !== undefined) {
      this.advancePhone(this.cur);
      return;
    }
    if (!this.o.reducedMotion() && this.cur.typed < this.cur.text.length) {
      // A paged line turns one page per press; the recording has stopped, so it types on.
      const c = this.cur;
      c.skipped = true;
      const [, end] = this.page(c);
      c.typed = c.typed < end ? end : this.page(c, c.typed + 1)[1];
      c.rate = Math.max(c.rate, CHARS_PER_S);
      const [from, to] = this.page(c);
      c.acc = c.typed < c.text.length ? -pageTurnSeconds(to - from) * c.rate : 0;
      this.render();
    } else this.next();
  }

  /**
   * The game is paused (pause menu, an echo holding the presenter): the clip pauses with the
   * typing and resumes where it stopped. A suspended audio context (hidden tab) freezes it anyway.
   */
  /**
   * The current goal as a one-line strip in the card's footer (TASK-085). Only the short touch
   * layout shows it (touch.css): there the card lies over the HUD's top-left column and the tracker
   * steps back while a line is up.
   */
  setGoal(text: string | null): void {
    if (text === this.goal) return;
    this.goal = text;
    this.goalEl.textContent = text ?? '';
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    const line = this.cur;
    if (!paused && !this.suspended && line?.voicePending) {
      line.voicePending = false;
      if (line.item.expired?.()) this.expire();
      else if (line.age <= VOICE_START_GRACE_S && this.o.valid?.(line.item) !== false) this.startVoice(line);
    }
    this.syncClip();
  }

  /** The viewfinder hides the presenter. Freeze the current line and leave new lines queued. */
  setSuspended(suspended: boolean): void {
    const wasSuspended = this.suspended;
    this.suspended = suspended;
    if (wasSuspended && !suspended && this.cur && this.cur.item.priority !== 'now') {
      const interrupt = this.queue.take(this.held, (line) => this.canInterrupt(line));
      if (interrupt) this.next(interrupt);
    }
    this.syncClip();
  }

  private syncClip(): void {
    const clip = this.cur?.clip;
    if (!clip || clip.done) return;
    if (this.paused || this.suspended) clip.pause();
    else if (!clip.playing) clip.start(); // no-op until the context runs again
  }

  private stopClip(): void {
    this.cur?.clip?.stop();
  }

  /** Complete the current line instantly (tests / screenshots). */
  finishTyping(): void {
    if (this.cur) {
      this.cur.typed = this.cur.text.length;
      this.render();
    }
  }

  /** An explicit item preempts the current line. Otherwise it has finished or the card is idle. */
  private next(interrupt?: DialogueItem): void {
    const item = interrupt ?? this.queue.take(this.held);
    const previous = this.cur;
    if (interrupt?.interrupt && previous && previous.item.priority !== 'now') {
      if (!this.reading && !previous.clip?.playing) this.stopClip();
      else this.putAside(previous);
    } else this.stopClip();
    if (item?.group !== undefined) this.interruptedGroups.delete(item.group);
    if (item?.priority !== 'now') {
      for (const group of this.interruptedGroups) {
        if (!this.queue.some((q) => q.group === group)) this.interruptedGroups.delete(group);
      }
    }
    if (!item) {
      this.cur = null;
      this.el.classList.remove('kqs-speaking');
      this.hideTimer = 0.35;
      return;
    }
    const paused = this.pausedLines.get(item);
    const meta = paused?.meta ?? this.o.meta(item.speaker);
    if (paused) {
      this.pausedLines.delete(item);
      this.cur = paused;
      if (paused.restartVoice) {
        paused.restartVoice = false;
        if (this.paused) paused.voicePending = true;
        else this.startVoice(paused);
      }
      this.syncClip();
    } else {
      const text = substituteName(item.text, this.o.name());
      const pages = subtitlePages(text);
      // A paged line holds its last page for that page's reading time: the rest was read on the way.
      const hold = holdSeconds(text.slice(pages[pages.length - 1]![0]), item.ms);
      this.cur = { item, meta, text, typed: 0, hold, shownFor: 0, starts: syllableStarts(text), acc: 0, rate: CHARS_PER_S, clip: null, voicePending: this.paused, clipS: 0, age: 0, pages };
      if (!this.paused) this.startVoice(this.cur);
    }
    this.hideTimer = 0;
    if (this.lastPortrait !== meta.portrait + meta.id) {
      this.lastPortrait = meta.portrait + meta.id;
      this.portraitEl.replaceChildren(svg(portraitSvg(meta.portrait)));
      this.portraitEl.classList.remove('kqs-pop');
      void this.portraitEl.offsetWidth;
      this.portraitEl.classList.add('kqs-pop');
    }
    this.el.dataset.speaker = meta.id;
    this.el.dataset.portrait = meta.portrait;
    this.el.classList.toggle('kqs-dlg-raised', item.raised === true || meta.portrait === 'radio');
    this.whoEl.textContent = meta.name;
    const fiction = item.fiction ?? !meta.historical;
    this.tagEl.textContent = meta.historical ? t('story.tag.historical') : meta.echo ? t('story.tag.echo') : fiction ? t('story.tag.fiction') : '';
    this.tagEl.className = `kqs-tag ${meta.historical ? 'hist' : meta.echo ? 'echo' : 'fic'}`;
    this.srcEl.textContent = item.source ? `${t('story.source')}: ${item.source}` : '';
    this.el.classList.add('kqs-show', 'kqs-speaking');
    this.el.classList.toggle('kqs-echo', meta.echo);
    this.skipHint();
    this.layoutPhone(this.cur);
    this.render();
    if (paused) return;
    for (const [key, previous] of this.recentLines) {
      if (this.queue.clock - previous.at >= AMBIENT_REPEAT_GAP_S) this.recentLines.delete(key);
    }
    // Every shown line counts as said, so an ambient remark with the same words stays quiet.
    this.recentLines.set(spokenKey(item), { item, at: this.queue.clock });
    this.queue.prune((waiting) => this.repeated(waiting));
    this.o.onShow?.(item);
  }

  private startVoice(line: Active): void {
    line.voicePending = false;
    const { item, meta, text } = line;
    const ready = this.o.clips?.take(item.id, [item.text, text], meta.id);
    const clip = ready && this.o.voice?.playClip(ready.buffer, meta.voice);
    if (clip && ready) {
      line.clip = clip;
      line.clipS = ready.seconds;
      // An authored caption time is a reading window, even if the recording speaks slowly.
      line.rate = Math.max(item.ms === undefined ? 4 : CHARS_PER_S, text.length / Math.max(0.3, ready.seconds));
      this.voiceStats.clips++;
      this.voiceStats.lastClip = ready.id;
    } else this.voiceStats.murmured++;
  }

  /** Put the active line back in the queue, preserving its place in the recording. */
  deferCurrent(): void {
    if (!this.cur) return;
    const line = this.cur;
    line.clip?.pause();
    this.pausedLines.set(line.item, line);
    this.queue.resume(line.item);
    this.cur = null;
    this.el.classList.remove('kqs-show', 'kqs-speaking');
  }

  /** Drop instructions as soon as they stop applying, including when a shift starts. */
  expire(discard?: (item: DialogueItem) => boolean): void {
    this.queue.prune(discard);
    const item = this.cur?.item;
    if (!item || (!discard?.(item) && (!item.expired?.() || (this.routine(item) && this.cur!.age < 1.5)))) return;
    this.stopClip();
    this.cur = null;
    this.el.classList.remove('kqs-show', 'kqs-speaking');
  }

  /** „Enter weiter“, or „Tippen: weiter“ in touch mode (rebuilt only when the mode changed). */
  private skipHint(): void {
    const touch = this.o.touch?.() === true;
    if (touch === this.skipTouch) return;
    this.skipTouch = touch;
    if (touch) this.skipEl.replaceChildren(t('story.dialogue.tap'));
    else this.skipEl.replaceChildren(h('kbd', 'Enter'), ` ${t('story.dialogue.next')}`);
  }

  /** The page that holds the typing position (a finished page stays until the next one starts). */
  private page(c: Active, typed = c.typed): [number, number] {
    return c.pages.find(([, end]) => typed <= end) ?? c.pages[c.pages.length - 1]!;
  }

  private layoutPhone(c: Active): boolean {
    const phone = this.o.touch?.() && typeof window !== 'undefined' && window.innerHeight <= 500 && typeof getComputedStyle === 'function';
    if (!phone) {
      this.el.classList.remove('kqs-two-rows');
      if (c.phonePage === undefined) return false;
      c.phonePage = c.phoneWidth = undefined;
      c.pages = subtitlePages(c.text);
      return true;
    }
    const width = this.textBox.clientWidth - 2;
    if (width <= 0 || width === c.phoneWidth) return false;
    const style = getComputedStyle(this.textBox);
    const measure = this.measureContext ??= document.createElement('canvas').getContext('2d');
    if (!measure) return false;
    measure.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const length = (text: string) => measure.measureText(text).width;
    const twoRows = length(c.text) > width;
    this.el.classList.toggle('kqs-two-rows', twoRows);
    const previousStart = c.phonePage === undefined ? 0 : c.pages[c.phonePage]![0];
    c.pages = phoneSubtitlePages(c.text, width, length);
    c.phonePage = c.pages.findIndex(([, end]) => end > previousStart);
    if (c.phonePage < 0) c.phonePage = c.pages.length - 1;
    c.phoneWidth = width;
    return true;
  }

  private advancePhone(c: Active): void {
    if (c.phonePage! >= c.pages.length - 1) {
      this.next();
      return;
    }
    c.phonePage = c.phonePage! + 1;
    c.shownFor = 0;
    this.render();
  }

  private render(): void {
    const c = this.cur;
    if (!c) return;
    if (c.phonePage !== undefined) {
      const [from, to] = c.pages[c.phonePage]!;
      this.typedEl.textContent = c.text.slice(from, to).trim();
      this.restEl.textContent = '';
      this.el.classList.remove('kqs-unstarted');
      return;
    }
    const still = this.o.reducedMotion();
    const typed = still ? c.text.length : c.typed;
    // Reduced motion shows the whole line at once, as before.
    const [from, to] = still ? [0, c.text.length] : this.page(c);
    const prefix = c.text.slice(from, typed);
    const rest = c.text.slice(typed, to);
    if (this.typedEl.textContent !== prefix) this.typedEl.textContent = prefix;
    if (this.restEl.textContent !== rest) this.restEl.textContent = rest;
    this.el.classList.toggle('kqs-speaking', typed < c.text.length);
    // not a word typed yet (a page opened as the line came up, the game holds it): the card waits
    // unseen instead of an empty „Quirin Laub“ box under the page's dim (round thirteen R13-12)
    this.el.classList.toggle('kqs-unstarted', typed === 0 && c.text.length > 0);
  }

  /** Advance typing / hold (seconds of game time). */
  update(dt: number): void {
    if (this.suspended) return;
    this.queue.tick(dt);
    this.prune += dt;
    if (this.prune >= 0.25) {
      this.prune = 0;
      this.expire();
    }
    if (this.mouthTimer > 0) {
      this.mouthTimer -= dt;
      if (this.mouthTimer <= 0) this.portraitEl.classList.remove('kqs-m');
    }
    // a line held back (lore in a fight) may play once the fight is over
    if (!this.cur && this.queue.length > 0 && this.queue.heldCount(this.held) < this.queue.length) {
      this.next();
      if (this.cur) return;
    }
    if (!this.cur) {
      if (this.hideTimer > 0) {
        this.hideTimer -= dt;
        if (this.hideTimer <= 0) this.el.classList.remove('kqs-show');
      }
      return;
    }
    const c = this.cur;
    c.age += dt;
    if (this.queue.urgent && this.hasReadingWindow) {
      const interrupt = this.queue.take(this.held, (line) => this.canInterrupt(line));
      if (interrupt) {
        this.next(interrupt);
        return;
      }
    }
    if (c.phonePage !== undefined) {
      const [from, to] = c.pages[c.phonePage]!;
      c.shownFor += dt;
      const duration = c.item.ms === undefined
        ? (c.clip ? Math.max(pageTurnSeconds(to - from), (to - from) / c.rate) : holdSeconds(c.text.slice(from, to)))
        : Math.max(1.5, (c.item.ms / 1000) * (to - from) / c.text.length);
      const last = c.phonePage === c.pages.length - 1;
      if (c.shownFor >= duration && (!last || !c.clip?.playing || c.age >= c.clipS + 1)) this.advancePhone(c);
      return;
    }
    const still = this.o.reducedMotion();
    if (still) c.shownFor += dt;
    // the clip ended before the typing did (a slow frame, a hitch): the words are all said
    if (c.clip?.done && c.typed < c.text.length) {
      c.typed = c.text.length;
      this.render();
    }
    if (c.typed < c.text.length) {
      const before = c.typed;
      c.acc += dt * c.rate;
      const n = Math.max(0, Math.floor(c.acc));
      c.acc -= n;
      c.typed = Math.min(c.text.length, c.typed + n);
      // Without a recording keeping the pace, a full page stays to be read before the next begins.
      const [pageStart, pageEnd] = this.page(c, before);
      if (!c.clip && !still && pageEnd < c.text.length && before < pageEnd && c.typed >= pageEnd) {
        c.typed = pageEnd;
        c.acc = -pageTurnSeconds(pageEnd - pageStart) * c.rate;
      }
      // a pause in the line („…“ mid-sentence): the typing stops for a breath (playtest round 5:
      // no „(Pause.)“ written into a subtitle any more)
      const dots = c.text.indexOf('…', before);
      if (!c.clip && dots >= 0 && dots < c.typed && dots > 0 && dots < c.text.length - 1) {
        c.typed = dots + 1;
        c.acc = -PAUSE_S * CHARS_PER_S;
      }
      for (let i = before; i < c.typed; i++) {
        if (c.starts.has(i)) {
          const prev = c.text[i - 1];
          const stress = i === 0 || prev === undefined || /[.!?]\s*$/.test(c.text.slice(Math.max(0, i - 3), i)) ? 1 : /[A-ZÄÖÜ]/.test(c.text[i]!) ? 0.5 : 0;
          if (!c.clip && !c.voicePending) this.o.voice?.blip(c.meta.voice, stress);
          if (!still) {
            this.portraitEl.classList.add('kqs-m');
            this.mouthTimer = 0.085;
          }
          break;
        }
      }
      this.render();
      if (!still || (!c.clip && c.item.ms === undefined && c.typed < c.text.length)) return;
    }
    if (!still) c.shownFor += dt;
    // a clip still speaking keeps its line up (bounded: a stalled context never pins it)
    const speaking = !!c.clip?.playing && c.age < c.clipS + 1;
    // A recording typed the line at its own pace and was heard out: the tail after it is short
    // (round twenty, R20-1: the full reading time after every spoken line made the stops drag).
    const hold = c.clip && !c.skipped && c.item.ms === undefined ? Math.min(c.hold, voicedTail(c.text.length - c.pages[c.pages.length - 1]![0])) : c.hold;
    if (c.shownFor >= hold && !speaking) this.next();

  }
}
