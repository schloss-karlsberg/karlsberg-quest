/**
 * DOM layer of the hunt (ctx.ui.layer('hunt')): the alert vignette that pulses with the
 * heartbeat, direction arrows at the screen edge for every threat sound (accessibility, bible
 * 09-ui-texte §6) and the "caught" black-out with its title. Field-book style: ink and ember.
 */
const CSS = `
.kq-hunt { position: fixed; inset: 0; pointer-events: none; overflow: hidden; }
.kq-hunt-vignette {
  position: absolute; inset: -2%;
  background: radial-gradient(ellipse at center, rgba(0,0,0,0) 68%, rgba(0,0,0,0.55) 86%, rgba(0,0,0,0.85) 100%);
  opacity: 0; will-change: opacity;
}
.kq-hunt-arrow {
  position: absolute; width: 0; height: 0; opacity: 0; transition: opacity 0.25s;
}
.kq-hunt-arrow svg { position: absolute; left: -22px; top: -22px; width: 44px; height: 44px; overflow: visible; filter: drop-shadow(0 1px 2px rgba(0,0,0,0.9)); }
.kq-hunt-arrow span {
  position: absolute; left: -60px; width: 120px; top: 20px; text-align: center;
  font-family: var(--hand); font-size: 18px; color: #efe6d2;
  text-shadow: 0 1px 2px rgba(0,0,0,0.9);
}
@media (max-width: 700px) and (max-height: 430px) {
  .kq-hunt-arrow span { left: -32px; width: 64px; }
}
html[data-kq-touch] .kq-hunt-arrow span { left: -32px; width: 64px; }
.kq-hunt-caught {
  position: absolute; inset: 0; opacity: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
  background: radial-gradient(ellipse at center, rgba(4,3,2,0.86) 0%, rgba(0,0,0,0.97) 60%, #000 100%);
}
.kq-hunt-caught h2 {
  font-family: var(--serif); font-style: italic; font-weight: normal; font-size: clamp(28px, 4.2vw, 54px);
  color: #e9dcc0; letter-spacing: 0.02em; margin: 0; opacity: 0; transform: translateY(6px);
  text-shadow: 0 0 18px rgba(200, 80, 20, 0.35);
}
.kq-hunt-caught p {
  font-family: var(--hand); font-size: clamp(18px, 2vw, 26px); color: #b9a57c; margin: 14px 0 0; opacity: 0;
}
.kq-hunt-blink { position: absolute; inset: 0; background: #000; opacity: 0; }
.kq-hunt-horn {
  position: absolute; left: 50%; top: 62%; transform: translateX(-50%); display: flex; gap: 12px;
  opacity: 0; transition: opacity 0.25s;
}
.kq-hunt-horn.show { opacity: 1; }
.kq-hunt-horn svg { width: 38px; height: 38px; filter: drop-shadow(0 1px 2px rgba(0,0,0,0.9)); }
.kq-hunt-horn circle { fill: none; stroke-width: 4; }
.kq-hunt-horn .bg { stroke: rgba(239, 230, 210, 0.3); }
.kq-hunt-horn .fg { stroke: #e3b964; stroke-linecap: round; }
.kq-hunt-horn .done .bg { fill: rgba(227, 185, 100, 0.85); stroke: #e3b964; }
.kq-hunt-caught .rule { width: min(420px, 50vw); height: 1px; margin-top: 18px; background: linear-gradient(90deg, transparent, rgba(185,165,124,0.6), transparent); opacity: 0; }
`;

const ARROW_SVG = (color: string) =>
  `<svg viewBox="-22 -22 44 44"><path d="M-11 6 L0 -12 L11 6" fill="none" stroke="${color}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M-6 13 L0 3 L6 13" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" opacity="0.65"/></svg>`;

export type ArrowKind = 'horn' | 'hound' | 'hooves';
const ARROW_COLOR: Record<ArrowKind, string> = { horn: '#e3b964', hound: '#e0602a', hooves: '#cfd6d8' };

interface Arrow {
  el: HTMLElement;
  svg: SVGSVGElement | null;
  label: HTMLElement;
  key: string;
  life: number;
  ttl: number;
  angle: number;
  kind: ArrowKind;
  width: number;
  height: number;
  opacity: number;
  crowded?: boolean;
}

function setArrowOpacity(arrow: Arrow, opacity: number): void {
  if (opacity === arrow.opacity) return;
  arrow.opacity = opacity;
  arrow.el.style.opacity = opacity.toFixed(2);
}

const COMPACT_ARROW_BLOCKERS = [
  '.kq-dock-vitals > *', '.kqq-tracker', '.kq-subtitles .line', '.kq-toasts > .kq-notice',
  '.kq-hunt-meter', '.kq-prompt.show', '.kqs-dlg.kqs-show', '.kq-minimap', '.kq-compass', '.kqs-bussole.kqs-show',
  // touch: the action buttons (a sound marker over Bannlicht hid the button, round 22 review)
  '.kq-touch .kq-t-btn', '.kq-t-stick-ghost', '.kq-dock-feed > * > *', '.kqs-wait',
  '.kqq-banner', '.kq-action-notice', '.kqc-boss', '.kqc-tell', '.kq-fx-gauge:not(.off)', '.kq-oil', '.kq-stance',
].join(', ');
type ArrowBlocker = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;
const ARROW_ABOVE = 34;
const ARROW_BELOW = 48;

function compactArrowPosition(x: number, y: number, width: number, height: number, side: number, blockers: readonly ArrowBlocker[]): { x: number; y: number; crowded: boolean } {
  // Reserve the rotated icon, its label and a four-pixel gap around both.
  const xs = [x, side, width - side, ...blockers.flatMap((box) => [box.left - side, box.right + side])];
  const ys = [y, ARROW_ABOVE, height - ARROW_BELOW, ...blockers.flatMap((box) => [box.top - ARROW_BELOW, box.bottom + ARROW_ABOVE])];
  let nearest = { x, y };
  let area = Infinity;
  let distance = Infinity;
  for (const px of xs) for (const py of ys) {
    if (px < side || px > width - side || py < ARROW_ABOVE || py > height - ARROW_BELOW) continue;
    // Prefer the original edge. If it is full, a cue can use the other edge and keep its bearing.
    const otherEdge = (px < width / 2) !== (x < width / 2);
    const cost = Math.hypot(1.3 * (px - x), py - y) + (otherEdge ? width : 0);
    const overlap = blockers.reduce((sum, box) => sum +
      Math.max(0, Math.min(px + side, box.right) - Math.max(px - side, box.left)) *
      Math.max(0, Math.min(py + ARROW_BELOW, box.bottom) - Math.max(py - ARROW_ABOVE, box.top)), 0);
    if (overlap > area || (overlap === area && cost >= distance)) continue;
    area = overlap;
    nearest = { x: px, y: py };
    distance = cost;
  }
  return { ...nearest, crowded: area > 0 };
}

export class HuntOverlay {
  readonly root: HTMLElement;
  private readonly vignette: HTMLElement;
  private readonly caughtEl: HTMLElement;
  private readonly caughtTitle: HTMLElement;
  private readonly caughtSub: HTMLElement;
  private readonly caughtRule: HTMLElement;
  private readonly arrows: Arrow[] = [];
  private blockerPollAt = 0;
  private blockerWidth = 0;
  private blockerHeight = 0;
  private blockerNodes: Element[] = [];
  private blockerBoxes: ArrowBlocker[] = [];
  private blockerDirty = false;
  private readonly blockerResize = typeof ResizeObserver === 'undefined' ? null :
    new ResizeObserver(() => { this.blockerDirty = true; });
  private compactArrowCount = 0;
  private pulse = 0;
  private vignetteOpacityThousandths = -1;
  private curtainOpacity = NaN;
  private titleOpacity = NaN;
  private readonly blinkEl: HTMLElement;
  /** Seconds into a fade-out-and-in (−1 = none). */
  private blinkT = -1;
  private readonly defaults: { caught: string; caughtSub: string };
  /** The horn's note rings (chapter 4): one per note, built on first use. */
  private hornEl: HTMLElement | null = null;
  private hornShown = '';

  constructor(layer: HTMLElement, text: { caught: string; caughtSub: string }) {
    if (!document.getElementById('kq-hunt-css')) {
      const st = document.createElement('style');
      st.id = 'kq-hunt-css';
      st.textContent = CSS;
      document.head.append(st);
    }
    layer.classList.remove('kq-hidden');
    layer.style.pointerEvents = 'none';
    this.root = document.createElement('div');
    this.root.className = 'kq-hunt';
    this.root.dataset.testid = 'hunt-overlay';
    this.vignette = document.createElement('div');
    this.vignette.className = 'kq-hunt-vignette';
    this.caughtEl = document.createElement('div');
    this.caughtEl.className = 'kq-hunt-caught';
    this.caughtEl.setAttribute('role', 'alert');
    this.caughtTitle = document.createElement('h2');
    this.caughtTitle.textContent = text.caught;
    this.caughtSub = document.createElement('p');
    this.caughtSub.textContent = text.caughtSub;
    this.caughtRule = document.createElement('div');
    this.caughtRule.className = 'rule';
    this.caughtEl.append(this.caughtTitle, this.caughtRule, this.caughtSub);
    this.root.append(this.vignette);
    for (let i = 0; i < 6; i++) {
      const el = document.createElement('div');
      el.className = 'kq-hunt-arrow';
      const label = document.createElement('span');
      el.append(label);
      this.root.append(el);
      this.arrows.push({ el, label, svg: null, key: '', life: 0, ttl: 1, angle: 0, kind: 'hound', width: -1, height: -1, opacity: NaN });
    }
    this.blinkEl = document.createElement('div');
    this.blinkEl.className = 'kq-hunt-blink';
    this.root.append(this.caughtEl, this.blinkEl);
    layer.append(this.root);
    this.defaults = { ...text };
  }

  /**
   * The horn the player blows (hornBlow.ts): one ring per note. A finished note is a filled disc,
   * the sounding one fills its rim (`note` 0..1). Shape and fill carry it, nothing blinks.
   */
  horn(state: { done: number; note: number; of: number } | null): void {
    const key = state ? `${state.of}|${state.done}|${Math.round(state.note * 50)}` : '';
    if (key === this.hornShown) return;
    this.hornShown = key;
    if (!state) {
      this.hornEl?.classList.remove('show');
      return;
    }
    if (!this.hornEl || this.hornEl.childElementCount !== state.of) {
      this.hornEl?.remove();
      this.hornEl = document.createElement('div');
      this.hornEl.className = 'kq-hunt-horn';
      this.hornEl.dataset.testid = 'hunt-horn-notes';
      this.hornEl.innerHTML = Array.from({ length: state.of }, () =>
        '<svg viewBox="0 0 44 44" aria-hidden="true"><circle class="bg" cx="22" cy="22" r="17"/><circle class="fg" cx="22" cy="22" r="17" stroke-dasharray="106.8" stroke-dashoffset="106.8" transform="rotate(-90 22 22)"/></svg>').join('');
      this.root.append(this.hornEl);
    }
    [...this.hornEl.children].forEach((ring, i) => {
      const fill = i < state.done ? 1 : i === state.done ? state.note : 0;
      ring.classList.toggle('done', i < state.done);
      ring.querySelector('.fg')?.setAttribute('stroke-dashoffset', String(106.8 * (1 - fill)));
    });
    this.hornEl.dataset.done = String(state.done);
    this.hornEl.classList.add('show');
  }

  /** Caught title/subtitle for the next sequence (null = the defaults). */
  setCaughtText(t: { caught: string; caughtSub: string } | null): void {
    const v = t ?? this.defaults;
    this.caughtTitle.textContent = v.caught;
    this.caughtSub.textContent = v.caughtSub;
  }

  /** Fade to black and back (≈ 1.4 s; full black at 0.45–0.75 s). */
  blink(): void {
    this.blinkT = 0;
  }

  /** True while the blink is fully black (move the player then). */
  get blinkBlack(): boolean {
    return this.blinkT >= 0.45 && this.blinkT < 0.75;
  }

  /** Heartbeat: a pulse of the vignette (skipped in reduced motion). */
  beat(): void {
    this.pulse = 1;
  }

  /**
   * A sound came from `angleDeg` relative to the view (0 = ahead, 90 = right). Same `key`
   * refreshes the same arrow instead of adding one.
   */
  arrow(key: string, kind: ArrowKind, angleDeg: number, label: string, ttl = 1.8): void {
    let a = this.arrows.find((x) => x.key === key && x.life > 0);
    if (!a) a = this.arrows.reduce((m, x) => (x.life < m.life ? x : m), this.arrows[0]!);
    if (!a.svg || a.kind !== kind || a.key !== key) {
      a.svg?.remove();
      a.el.insertAdjacentHTML('afterbegin', ARROW_SVG(ARROW_COLOR[kind]));
      a.svg = a.el.querySelector('svg');
      a.width = -1;
      // A new cue can share the frame with a new HUD element before the regular poll.
      // All of that frame's cues share the same refreshed bounds.
      this.blockerPollAt = 0;
    }
    if (a.angle !== angleDeg) a.width = -1;
    a.key = key;
    a.kind = kind;
    a.life = ttl;
    a.ttl = ttl;
    a.angle = angleDeg;
    a.label.textContent = label;
  }

  /** Drop all direction arrows (a new pack starts, or the hunt is over). */
  clearArrows(): void {
    for (const a of this.arrows) {
      a.life = 0;
      a.key = '';
      setArrowOpacity(a, 0);
    }
  }

  private updateBlockers(w: number, h: number): boolean {
    const resized = w !== this.blockerWidth || h !== this.blockerHeight;
    // HUD layout can change while the visual game clock is held (Pause or a requested frame).
    const now = performance.now();
    if (!resized && now < this.blockerPollAt) return false;
    this.blockerPollAt = now + 250;
    // A caption already owns its box while it fades in. Reserve that box on the first frame.
    const visible = [...(document.querySelectorAll?.(COMPACT_ARROW_BLOCKERS) ?? [])].filter((el) => el.checkVisibility?.({ visibilityProperty: true }));
    const changed = visible.length !== this.blockerNodes.length || visible.some((el, i) => el !== this.blockerNodes[i]);
    if (changed) {
      this.blockerResize?.disconnect();
      for (const el of visible) this.blockerResize?.observe(el);
      this.blockerNodes = visible;
    }
    if (!resized && !changed && !this.blockerDirty) return false;
    this.blockerWidth = w;
    this.blockerHeight = h;
    this.blockerBoxes = visible.map((el) => el.getBoundingClientRect());
    this.blockerDirty = false;
    return true;
  }

  /**
   * `handoff`: a story system shows its own caught curtain (title + wake-up) from CAUGHT_EMIT on;
   * the overlay then only fades to black and leaves the words to the story.
   */
  frame(o: { dt: number; alert: number; reducedMotion: boolean; caught: number; showArrows: boolean; handoff?: boolean }): void {
    const dt = Math.min(0.1, o.dt);
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const b = this.blinkT;
      const op = b < 0.45 ? b / 0.45 : b < 0.75 ? 1 : Math.max(0, 1 - (b - 0.75) / 0.65);
      this.blinkEl.style.opacity = op.toFixed(3);
      if (b > 1.4) {
        this.blinkT = -1;
        this.blinkEl.style.opacity = '0';
      }
    }
    this.pulse = Math.max(0, this.pulse - dt * 3.2);
    const base = Math.max(0, (o.alert - 0.25) / 0.75) * 0.75;
    const p = o.reducedMotion ? 0 : this.pulse * this.pulse * 0.35 * Math.min(1, o.alert * 1.5);
    const vignette = Math.round((base + p) * 1000);
    if (vignette !== this.vignetteOpacityThousandths) {
      this.vignette.style.opacity = (vignette / 1000).toFixed(3);
      this.vignetteOpacityThousandths = vignette;
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    const touch = document.documentElement?.hasAttribute('data-kq-touch');
    const side = touch || (w <= 700 && h <= 430) ? 36 : 64;
    const active = o.showArrows ? this.arrows.filter((a) => a.life > dt) : [];
    const countChanged = active.length !== this.compactArrowCount;
    if (countChanged && !this.compactArrowCount) this.blockerPollAt = 0;
    this.compactArrowCount = active.length;
    const blockersChanged = active.length > 0 && this.updateBlockers(w, h);
    const blockers = active.length && (blockersChanged || countChanged ||
      active.some((a) => a.width !== w || a.height !== h)) ? [...this.blockerBoxes] : null;
    for (const a of this.arrows) {
      if (a.life <= dt || !o.showArrows) {
        if (a.life <= dt) a.life = 0;
        setArrowOpacity(a, 0);
        continue;
      }
      a.life -= dt;
      if (a.width !== w || a.height !== h || blockers) {
        a.width = w;
        a.height = h;
        const r = (a.angle * Math.PI) / 180;
        const x = w / 2 + Math.sin(r) * w * 0.4;
        const y = h / 2 - Math.cos(r) * h * 0.36;
        const position = compactArrowPosition(x, y, w, h, side, blockers ?? this.blockerBoxes);
        const crowded = !!touch && w <= 700 && h <= 390 && position.crowded;
        if (!!a.crowded !== crowded) {
          a.crowded = crowded;
          // A fading cue would still pass over the controls while the layout moves it.
          a.el.style.visibility = crowded ? 'hidden' : '';
        }
        a.el.style.left = `${position.x.toFixed(1)}px`;
        a.el.style.top = `${position.y.toFixed(1)}px`;
        // Keep the next indication from sharing the slot already occupied by this icon and label.
        if (!a.crowded) blockers?.push({ left: position.x - side, right: position.x + side, top: position.y - ARROW_ABOVE, bottom: position.y + ARROW_BELOW });
        if (a.svg) a.svg.style.transform = `rotate(${a.angle.toFixed(1)}deg)`;
      }
      setArrowOpacity(a, a.crowded ? 0 : Math.max(0, Math.min(1, (a.life / a.ttl) * 2)));
    }
    // caught: t in seconds since caught (−1 = none). 0..1.0 nothing, then black + title.
    const t = o.caught;
    const black = t < 0.9 ? 0 : t < 1.7 ? (t - 0.9) / 0.8 : t < 3.4 || o.handoff ? 1 : Math.max(0, 1 - (t - 3.4) / 1.2);
    if (black !== this.curtainOpacity) {
      this.caughtEl.style.opacity = black.toFixed(3);
      this.curtainOpacity = black;
    }
    if (t < 0) return;
    const title = o.handoff ? 0 : t < 1.3 ? 0 : t < 1.9 ? (t - 1.3) / 0.6 : t < 3.3 ? 1 : Math.max(0, 1 - (t - 3.3) / 0.9);
    if (title === this.titleOpacity) return;
    this.titleOpacity = title;
    this.caughtTitle.style.opacity = title.toFixed(3);
    this.caughtTitle.style.transform = o.reducedMotion ? 'none' : `translateY(${((1 - Math.min(1, title)) * 6).toFixed(1)}px)`;
    this.caughtRule.style.opacity = (title * 0.9).toFixed(3);
    this.caughtSub.style.opacity = (Math.max(0, title - 0.3) / 0.7).toFixed(3);
  }

  dispose(): void {
    this.blockerResize?.disconnect();
    this.root.remove();
  }
}
