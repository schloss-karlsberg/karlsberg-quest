/**
 * Full-screen story overlays in the story layer: chapter title cards (field-book stamp), the
 * "caught" curtain (fade to black, a line of text, wake up at a checkpoint), timed choices
 * (a field-book modal or an inline card with a burning-down fuse; the fallback option is taken
 * when it runs out) and the story gauges (custom meters).
 *
 * A chapter's title card holds the opening beat (M-11, phone pass: card, banner and the first radio
 * line all landed in the first second): while it shows and fades (`holdsLines`) the story runtime
 * keeps the opening beat's timeline waiting, and the dialogue presenter's `held` keeps lines from
 * other sources (a quest offer's greeting, barks) queued.
 */
import { storyFadeSeconds } from '../../core/motion';
import { t } from '../../i18n';
import { h } from '../../ui/dom';
import '../court/court.css';
import type { Hud } from '../../ui/hud';
import type { ModalManager } from '../../ui/modal';
import type { ChoiceAction } from './types';

/** Seconds of the chapter card's fade (CSS 1.4 s) that still hold the lines: it has mostly gone. */
export const CARD_FADE_HOLD = 0.8;

/**
 * Which clock moves a title card (pure, tested): only the fixed update (game time). It stops behind
 * the pause menu, and a headless `kq.step(n)` moves the card n ticks. A rendered frame never does:
 * under `?manual` a frame is drawn only on request, so a card that also aged on frames went at a
 * time that depended on how fast the browser painted (src/ui/cards.ts has the same rule). Real play
 * keeps a wall-clock cap for chapter cards on very slow frames (`StoryOverlays.tickCard`).
 */
export function cardClockDt(source: 'update' | 'frame', _manual: boolean, _paused: boolean, dt: number): number {
  return source === 'update' ? dt : 0;
}

/** The chip gauge's hourglass (stroke only; `currentColor`). */
const HOURGLASS = `<svg viewBox="0 0 16 20" width="14" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 1.5h10M3 18.5h10M4 1.5v3.2c0 1.6 4 3.6 4 5.3s-4 3.7-4 5.3v3.2M12 1.5v3.2c0 1.6-4 3.6-4 5.3s4 3.7 4 5.3v3.2"/><path d="M6.2 16.5h3.6" stroke-width="2.2"/></svg>`;

/**
 * The title card's clock and its hold on the story (no DOM: unit-tested). `show` starts the card's
 * seconds (a chapter card holds, a place card does not); `tick` counts them down and says when the
 * card goes (its fade then still holds for CARD_FADE_HOLD); `drop` lets go at once (curtain, the
 * ending table).
 */
export class CardLineHold {
  private up = false;
  private fade = 0;
  private left = 0;
  private shown = false;
  private wallUntil = Infinity;
  private pausedAt: number | null = null;

  show(chapter: boolean, seconds = 5.5, now?: number): void {
    this.up = chapter;
    this.fade = 0;
    this.left = seconds;
    this.shown = true;
    this.wallUntil = chapter && now !== undefined ? (this.pausedAt ?? now) + seconds * 1000 : Infinity;
  }

  setPaused(paused: boolean, hidden: boolean, now: number): void {
    if (paused || hidden) this.pausedAt ??= now;
    else if (this.pausedAt !== null) {
      this.wallUntil += now - this.pausedAt;
      this.pausedAt = null;
    }
  }

  hide(now?: number, reducedMotion = false): void {
    if (this.up) this.fade = storyFadeSeconds(CARD_FADE_HOLD, reducedMotion);
    this.wallUntil = this.up && now !== undefined ? now + this.fade * 1000 : Infinity;
    this.up = false;
    this.shown = false;
  }

  drop(): void {
    this.up = false;
    this.fade = 0;
    this.shown = false;
    this.wallUntil = Infinity;
  }

  /** Advance by `dt` s; true when the card's time ran out now (the caller fades it out). */
  tick(dt: number, now?: number, reducedMotion = false): boolean {
    if (this.pausedAt !== null) return false;
    const wallElapsed = now !== undefined && now >= this.wallUntil;
    if (this.fade > 0) this.fade = wallElapsed ? 0 : Math.max(0, this.fade - dt);
    if (!this.shown) return false;
    this.left -= dt;
    if (this.left > 0 && !wallElapsed) return false;
    this.hide(now, reducedMotion);
    return true;
  }

  /** `present`: the card is still in the page (a test or screenshot helper may have removed it). */
  holding(present = true): boolean {
    return (this.up && present) || this.fade > 0;
  }
}

interface OpenChoice {
  id: string;
  modal: boolean;
  el: HTMLElement;
  left: number;
  total: number;
  fuse: HTMLElement;
  label: HTMLElement;
  note: HTMLElement | null;
  fallback: () => void;
  pick: (i: number) => boolean;
  close: () => void;
  dispose: () => void;
}

export class StoryOverlays {
  private cardEl: HTMLElement | null = null;
  private fadeEl: HTMLElement | null = null;
  /** Seconds the title card has left on screen (game time: it waits while the game is paused). */
  private readonly hold = new CardLineHold();
  readonly curtain: HTMLElement;
  private readonly curtainText: HTMLElement;
  private readonly curtainSub: HTMLElement;
  private curtainTimer: number | undefined;
  private choice: OpenChoice | null = null;
  private readonly gauges = new Map<string, { el: HTMLElement; fill: HTMLElement; chip: boolean; text: HTMLElement | null; shown: string }>();
  private readonly gaugeBox: HTMLElement;

  constructor(
    private readonly layer: HTMLElement,
    private readonly modals: ModalManager,
    private readonly inlineChoiceChanged: (open: boolean) => void,
    private readonly hud?: Hud,
    private readonly reducedMotion: () => boolean = () => false,
    /** Real play caps a chapter card on wall time too; `?manual` stepping counts game time only. */
    private readonly wallCap: () => boolean = () => true,
  ) {
    this.curtainText = h('p.kqs-curtain-text');
    this.curtainSub = h('p.kqs-curtain-sub');
    this.curtain = h('div.kqs-curtain', { 'data-testid': 'story-curtain' }, [this.curtainText, this.curtainSub]);
    this.gaugeBox = h('div.kqs-gauges', { 'data-testid': 'story-gauges' });
    // gauges stack under the objective in the HUD's top-left column (no overlap at any size)
    if (hud) hud.stack(this.gaugeBox, 40);
    layer.append(...(hud ? [] : [this.gaugeBox]), this.curtain);
  }

  /** Chapter / place card: "Kapitel 1 · heute, ein Novembernachmittag". `chapter`: it holds the opening beat while it shows. */
  card(title: string, sub?: string, note?: string, seconds = 5.5, chapter = false): void {
    this.cardEl?.remove();
    const el = h('div.kqs-card', { 'data-testid': 'story-card' }, [
      sub ? h('div.kqs-card-sub', sub) : null,
      h('div.kqs-card-title', title),
      h('div.kqs-card-rule'),
      note ? h('div.kqs-card-note', note) : null,
    ]);
    this.layer.append(el);
    this.cardEl = el;
    requestAnimationFrame(() => el.classList.add('kqs-show'));
    this.hold.show(chapter, seconds, this.wallCap() ? performance.now() : undefined);
  }

  /** Let the title card go now (the ending table opens: the chapter card must not return after the credits). */
  dropCard(): void {
    this.hideCard();
    this.hold.drop();
  }

  /**
   * Advance the title card by game time, with a wall-clock cap for chapter cards during slow frames.
   * Both clocks suspend while the game is paused or the document is hidden.
   */
  tickCard(dt: number, now?: number): void {
    if (this.hold.tick(dt, now, this.reducedMotion())) this.hideCard();
    // the faded card also leaves on game time (the wall-clock timer may not have run yet: steps
    // driven faster than real time), so the card slot's hold on `.kqs-card` ends with the fade
    if (this.fadingCard && (this.fadingLeft -= dt) <= 0) {
      this.fadingCard.remove();
      this.fadingCard = null;
    }
  }

  setCardPaused(paused: boolean, hidden: boolean): void {
    this.hold.setPaused(paused, hidden, performance.now());
  }

  private fadingCard: HTMLElement | null = null;
  private fadingLeft = 0;

  private hideCard(): void {
    const el = this.cardEl;
    if (!el) return;
    el.classList.remove('kqs-show');
    const fade = storyFadeSeconds(1.4, this.reducedMotion());
    window.setTimeout(() => el.remove(), fade * 1000);
    this.fadingCard?.remove();
    this.fadingCard = el;
    this.fadingLeft = fade;
    this.cardEl = null;
  }

  get cardVisible(): boolean {
    return !!this.cardEl;
  }

  /** A chapter card is up (or still fading): the opening beat's timeline and other lines wait for it. */
  get holdsLines(): boolean {
    return this.hold.holding(this.cardEl?.isConnected ?? false);
  }

  /** Fade to black with a line (the caller moves the player meanwhile and lifts it). */
  curtainDown(text: string, sub: string): void {
    window.clearTimeout(this.curtainTimer);
    this.curtainText.textContent = text;
    this.curtainSub.textContent = sub;
    // above any title card
    this.cardEl?.remove();
    this.cardEl = null;
    this.hold.drop();
    this.layer.append(this.curtain);
    this.curtain.classList.remove('kqs-up');
    this.curtain.classList.add('kqs-down');
  }

  curtainUp(text?: string, sub?: string): void {
    if (text) {
      this.curtainText.textContent = text;
      this.curtainSub.textContent = sub ?? '';
    }
    this.curtain.classList.add('kqs-up');
    window.clearTimeout(this.curtainTimer);
    this.curtainTimer = window.setTimeout(() => this.clearCurtain(), 2600);
  }

  clearCurtain(): void {
    window.clearTimeout(this.curtainTimer);
    this.curtainTimer = undefined;
    this.curtain.classList.remove('kqs-down', 'kqs-up');
  }

  /**
   * A plain fade to black (`to` 1) or back (0) over `seconds` (the tour's transitions, „Zur
   * Gruppe“). No text; prepended to the layer, so subtitles and cards stay readable on top.
   */
  fade(to: 0 | 1, seconds: number): void {
    let el = this.fadeEl;
    if (!el) {
      el = this.fadeEl = h('div.kqs-fade', { 'data-testid': 'story-fade' });
      this.layer.prepend(el);
    }
    el.style.transition = `opacity ${storyFadeSeconds(seconds, this.reducedMotion())}s linear`;
    // the transition needs a frame between append and the new value
    void el.offsetWidth;
    el.style.opacity = String(to);
    el.dataset['to'] = String(to);
  }

  get curtainIsDown(): boolean {
    return this.curtain.classList.contains('kqs-down');
  }

  // ---- story gauges (custom meters) --------------------------------------------------------

  /**
   * Show / update a gauge (0..1); null removes it. With `left` (seconds left) it is a chip in the
   * HUD's top-centre dock instead of the small bar under the tracker (a `prominent` meter): an
   * hourglass, a bar that drains and „Hanne wartet · 42“. It looks like the court and patrol
   * chips and stays at the top centre at every keyboard size (`.kqs-wait`, story.css). Nothing in
   * it moves but the bar; the last quarter is told by a hatched bar and a bold label, not by
   * colour alone.
   */
  gauge(id: string, label: string, value: number | null, left?: number | null): void {
    let g = this.gauges.get(id);
    if (value === null) {
      if (g) {
        g.el.remove();
        this.gauges.delete(id);
      }
      return;
    }
    const chip = left !== undefined;
    if (g && g.chip !== chip) {
      g.el.remove();
      this.gauges.delete(id);
      g = undefined;
    }
    if (!g) {
      if (chip) {
        const fill = h('div.kq-court-fill');
        const text = h('div.kq-court-label');
        const glass = h('div.kqs-wait-glass', { 'aria-hidden': 'true' });
        glass.innerHTML = HOURGLASS;
        const el = h('div.kqs-wait', { 'data-testid': `gauge-${id}`, 'data-meter': id, role: 'status' }, [glass, h('div.kq-court-bar', fill), text]);
        if (this.hud) this.hud.dock('boss', el, 4);
        else this.gaugeBox.append(el);
        g = { el, fill, chip, text, shown: '' };
      } else {
        const fill = h('div.kqs-gauge-fill');
        const el = h('div.kqs-gauge', { 'data-testid': `gauge-${id}`, 'data-meter': id }, [h('span.kqs-gauge-label', label), h('div.kqs-gauge-bar', fill)]);
        this.gaugeBox.append(el);
        g = { el, fill, chip, text: null, shown: '' };
      }
      this.gauges.set(id, g);
    }
    const v = Math.max(0, Math.min(1, value));
    if (!chip) {
      g.fill.style.transform = `scaleX(${v.toFixed(3)})`;
      g.el.classList.toggle('kqs-warn', v > 0.75);
      return;
    }
    // written only when it changes: the bar in whole per cent, the number in whole seconds
    const copy = left === null ? label : `${label} · ${Math.ceil(left)}`;
    const shown = `${Math.round((1 - v) * 100)}|${copy}`;
    if (shown === g.shown) return;
    g.shown = shown;
    g.fill.style.width = `${Math.round((1 - v) * 100)}%`;
    if (g.text) g.text.textContent = copy;
    if (v > 0.75) g.el.dataset.warn = '';
    else delete g.el.dataset.warn;
  }

  // ---- choices -----------------------------------------------------------------------------

  /**
   * A choice. Modal (default): field-book card, pauses the game, click or keys 1–n. Inline
   * (`modal: false`): a card in the story layer while the game runs on, resolved by the host
   * (option conditions) or `pickChoice`. `apply` receives the chosen option's index.
   * The fuse runs on the clock passed to `tickChoice` (game time; see StoryRuntime.uiTick).
   */
  openChoice(a: ChoiceAction, apply: (index: number) => void, noteText = a.note): void {
    this.closeChoice();
    let done = false;
    const modal = a.modal !== false;
    const interactive = modal || a.options.every((option) => !option.when);
    const fuse = h('div.kqs-fuse-fill');
    const label = h('span.kqs-fuse-label');
    let close: () => void = () => {};
    const pick = (i: number): boolean => {
      if (done || i < 0 || i >= a.options.length) return false;
      done = true;
      const c = this.choice;
      this.choice = null;
      c?.dispose();
      close();
      if (!modal) this.inlineChoiceChanged(false);
      apply(i);
      return true;
    };
    const options = a.options.map((o, i) =>
      h(`${interactive ? 'button.kq-btn' : 'div'}.kqs-choice-btn`, { 'data-testid': `choice-${i}`, onclick: interactive ? () => pick(i) : undefined }, [h('span.kqs-choice-n', { 'aria-hidden': 'true' }, interactive ? String(i + 1) : '•'), o.label]),
    );
    const note = noteText ? h('p.kqs-choice-note', noteText) : null;
    const body = h(`div.kqs-choice${modal ? '' : '.kqs-choice-inline'}`, [
      h('p.kqs-choice-prompt', a.prompt),
      note,
      a.seconds ? h('div.kqs-fuse', [fuse, label]) : null,
      h('div.kqs-choice-options', options),
    ]);
    let el: HTMLElement;
    if (modal) {
      const m = this.modals.open({ body, closable: false, className: 'kqs-choice-modal' });
      m.el.setAttribute('aria-label', a.prompt);
      m.el.dataset.testid = 'story-choice';
      close = () => m.close();
      el = m.el;
    } else {
      el = h('div.kqs-choice-card', { 'data-testid': 'story-choice' }, body);
      this.layer.append(el);
      requestAnimationFrame(() => el.classList.add('kqs-show'));
      close = () => {
        el.removeAttribute('data-testid');
        el.classList.remove('kqs-show');
        window.setTimeout(() => el.remove(), 600);
      };
    }
    const keys = (e: KeyboardEvent) => {
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      const n = /^(Digit|Numpad)(\d)$/.exec(e.code);
      const i = n ? Number(n[2]) - 1 : -1;
      if (i < 0 || i >= a.options.length) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      pick(i);
    };
    if (interactive) window.addEventListener('keydown', keys, true);
    this.choice = {
      id: a.id,
      modal,
      el,
      left: a.seconds ?? 0,
      total: a.seconds ?? 0,
      fuse,
      label,
      note,
      fallback: () => pick(Math.min(a.options.length - 1, Math.max(0, a.fallback ?? 0))),
      pick,
      close: () => {
        done = true;
        close();
      },
      dispose: () => window.removeEventListener('keydown', keys, true),
    };
    if (!modal) this.inlineChoiceChanged(true);
    this.tickChoice(0);
  }

  setChoiceNote(text: string | undefined): void {
    const note = this.choice?.note;
    if (note && text !== undefined && note.textContent !== text) note.textContent = text;
  }

  get choiceOpen(): boolean {
    return !!this.choice;
  }

  /** Id of the open choice (inline or modal). */
  get choiceId(): string | null {
    return this.choice?.id ?? null;
  }

  get choiceInline(): boolean {
    return !!this.choice && !this.choice.modal;
  }

  /** Advance the fuse (seconds of game time, or real time while a modal pauses the game). */
  tickChoice(dt: number): void {
    const c = this.choice;
    if (!c || c.total <= 0) return;
    c.left = Math.max(0, c.left - dt);
    c.fuse.style.transform = `scaleX(${(c.left / c.total).toFixed(3)})`;
    c.label.textContent = t('story.choice.timer', { s: Math.ceil(c.left) });
    if (c.left <= 0) c.fallback();
  }

  /** Pick an option programmatically (tests / debug / inline conditions). */
  pickChoice(i: number): boolean {
    return this.choice?.pick(i) ?? false;
  }

  /** Close an open choice without an answer (caught, chapter switch). */
  closeChoice(): void {
    const c = this.choice;
    if (!c) return;
    this.choice = null;
    c.dispose();
    c.close();
    if (!c.modal) this.inlineChoiceChanged(false);
  }

  clear(): void {
    this.cardEl?.remove();
    this.cardEl = null;
    this.clearCurtain();
  }
}
