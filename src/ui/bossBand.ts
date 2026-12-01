/**
 * The boss band on a landscape phone (touch.css, docs/ACTION-RPG.md „Boss band on a landscape
 * phone“): the boss bar, one slot under it for a telegraph caption or a notice, and the Aktion pill
 * low beside the thumb arc. Two things there need measured boxes (round thirteen):
 *
 * - a refusal already up when a telegraph caption comes stays whole and moves under the caption:
 *   the caption's bottom edge is published as `--kq-tell-bottom` while a caption is up;
 * - a pinned lesson of three or more lines (or a caption with a notice under it) can run past the
 *   pill's top at 640×360: then the pill steps back while they are up (`data-kq-band-full`).
 *
 * Desktop and taller layouts never set either: the CSS reads them only in the phone band.
 */
export class BossBand {
  private tell: HTMLElement | null = null;
  private readonly observer: ResizeObserver | null;
  private queued = false;

  constructor(
    private readonly notice: HTMLElement,
    private readonly root: () => ParentNode = () => document,
  ) {
    this.observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.fit()) : null;
    this.observer?.observe(notice);
    if (typeof window !== 'undefined') window.addEventListener('resize', () => this.queue());
  }

  /** The combat caption column (`.kqc-tell`); its size changes with every caption that comes or goes. */
  watch(tell: HTMLElement): void {
    this.tell = tell;
    this.observer?.observe(tell);
    this.fit();
  }

  /** Measure on the next frame (the boss bar moved, the window turned). */
  queue(): void {
    if (this.queued || typeof requestAnimationFrame !== 'function') return;
    this.queued = true;
    requestAnimationFrame(() => {
      this.queued = false;
      this.fit();
    });
  }

  fit(): void {
    if (typeof document === 'undefined') return;
    const doc = document.documentElement;
    const tell = this.tell;
    const captions = tell ? [...tell.children].some((c) => !c.classList.contains('gone')) : false;
    if (tell && captions) doc.style.setProperty('--kq-tell-bottom', `${Math.ceil(tell.getBoundingClientRect().bottom)}px`);
    else doc.style.removeProperty('--kq-tell-bottom');
    doc.toggleAttribute('data-kq-band-full', this.bandActive() && this.reachesPill());
  }

  private bandActive(): boolean {
    const doc = document.documentElement;
    if (!doc.hasAttribute('data-kq-touch') || typeof matchMedia !== 'function') return false;
    if (!matchMedia('(max-height: 500px)').matches) return false;
    return !!this.root().querySelector(".kq-dock-boss .kqc-boss:not([style*='display: none'])");
  }

  /** The caption column or the notice runs into the Aktion pill. */
  private reachesPill(): boolean {
    const pill = this.root().querySelector('[data-testid="touch-interact"]');
    if (!pill) return false;
    const p = pill.getBoundingClientRect();
    if (p.width === 0 || p.height === 0) return false;
    const boxes: DOMRect[] = [];
    if (this.tell) for (const c of this.tell.children) if (!c.classList.contains('gone')) boxes.push(c.getBoundingClientRect());
    if (!this.notice.hidden) boxes.push(this.notice.getBoundingClientRect());
    return boxes.some((b) => b.width > 0 && b.height > 0 &&
      Math.min(b.right, p.right) - Math.max(b.left, p.left) > 0 && b.bottom + 4 > p.top && b.top < p.bottom);
  }
}
