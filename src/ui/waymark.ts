/**
 * The world waymark (playtest 2026-11-19, "always know what to do"): a glowing diamond over the
 * tracked objective with its distance, projected onto the screen. Off screen or behind you it
 * rides the screen edge with an arrow that points the way. It fades while you stand in the zone
 * and dims when it sits near the crosshair (the centre stays clear for the fight). The label (the
 * objective in a few words) shows when you look at it.
 *
 * DOM only; the quests system sets the target (`set`) and calls `frame` with the camera.
 */
import { type PerspectiveCamera, Vector3 } from 'three';
import { h, svg } from './dom';
import { clearsHudPanel, placeWorldLabel, visibleHudRects, worldLabelPanels } from './worldLabelPanels';

export interface WaymarkSpec {
  x: number;
  /** Ground height at x/z (the mark floats above it). */
  y: number;
  z: number;
  /** Zone radius: inside it the mark fades. */
  r: number;
  label: string;
  /** Icon: objective diamond, a person (talk), a pickup, a clue (magnifier). */
  kind: 'zone' | 'pickup' | 'clue' | 'npc' | 'dest';
  /** Main quest (gold) or side quest (silver). */
  main: boolean;
  /** Metres higher than usual (an animal: the distance never sits on it, TASK-080). */
  lift?: number;
  combatEnemy?: string;
}

const ICON: Record<WaymarkSpec['kind'], string> = {
  zone: '<svg viewBox="0 0 24 24"><path d="M12 2.5 21.5 12 12 21.5 2.5 12Z" class="o"/><path d="M12 7.5 16.5 12 12 16.5 7.5 12Z" class="i"/></svg>',
  dest: '<svg viewBox="0 0 24 24"><path d="M12 2.5 21.5 12 12 21.5 2.5 12Z" class="o"/><path d="M12 7.5 16.5 12 12 16.5 7.5 12Z" class="i"/></svg>',
  pickup: '<svg viewBox="0 0 24 24"><path d="M12 2.5 21.5 12 12 21.5 2.5 12Z" class="o"/><path d="M12 7v10M7 12h10" class="s"/></svg>',
  clue: '<svg viewBox="0 0 24 24"><path d="M12 2.5 21.5 12 12 21.5 2.5 12Z" class="o"/><circle cx="11.2" cy="11.2" r="3" class="s"/><path d="M13.4 13.4 16 16" class="s"/></svg>',
  npc: '<svg viewBox="0 0 24 24"><path d="M12 2.5 21.5 12 12 21.5 2.5 12Z" class="o"/><circle cx="12" cy="9.6" r="2.2" class="i"/><path d="M8.2 15.8c.8-2 2.2-3 3.8-3s3 1 3.8 3" class="s"/></svg>',
};

const ARROW = '<svg viewBox="0 0 24 24"><path d="M5 12h12M12 6l6 6-6 6" /></svg>';

const WAYMARK_PANELS = [
  // The compact consumable row can make the vital panels wider than their dock.
  '.kq-dock-vitals > *', '.kq-dock-feed > * > *', '.kq-minimap', '.kq-touch .kq-t-btn',
  '.kqq-tq-title', '.kqq-to', '.kq-fx-gauge:not(.off)', '.kq-subtitles .line',
  '.kq-prompt.show', '.kqs-bussole.kqs-show', '.kqp-card.kqp-in:not(.kqp-held, .kqp-out)', '.kq-hunt-arrow > :is(svg, span)',
  // A whole receipt outranks the mark's label (docs/e2e-ci-coverage.md, crowded screens).
  '.kq-toasts .kq-notice:not([hidden], .kq-notice-out)',
].join(', ');
/** Furthest a mark moves to clear a panel (CSS px); beyond it the mark hides until the way is clear. */
const WAYMARK_MAX_SHIFT = 160;

const _v = new Vector3();
const _f = new Vector3();

/** Metres → "42 m" / "1,2 km". */
export function waymarkDistance(m: number): string {
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(1).replace('.', ',')} km`;
}

export class Waymark {
  readonly el: HTMLElement;
  private readonly icon: HTMLElement;
  private readonly distEl: HTMLElement;
  private readonly labelEl: HTMLElement;
  private readonly arrow: HTMLElement;
  private spec: WaymarkSpec | null = null;
  private kind = '';
  private alpha = 0;
  private lastText = '';

  constructor() {
    this.icon = h('div.kq-wm-icon');
    this.distEl = h('div.kq-wm-dist');
    this.labelEl = h('div.kq-wm-label');
    this.arrow = h('div.kq-wm-arrow', svg(ARROW));
    this.el = h('div.kq-waymark', { 'data-testid': 'waymark', 'aria-hidden': 'true' }, [this.arrow, this.icon, this.distEl, this.labelEl]);
    this.el.style.opacity = '0';
  }

  private rects: DOMRect[] = [];
  private rectsAt = 0;
  private chipRects: DOMRect[] = [];
  private panelRects: DOMRect[] = [];
  private panelsAt = -Infinity;
  private frameAt = -Infinity;
  private panelsW = 0;
  private panelsH = 0;
  private box: { dx: number; dy: number; w: number; h: number; zoom: number } | null = null;
  private boxKey = '';

  private hudWatch: MutationObserver | null = null;
  private panelsDirty = false;

  /** A HUD element shown, hidden or restyled by class marks the cached panels stale (not per frame). */
  private watchHud(): void {
    if (this.hudWatch || typeof MutationObserver !== 'function' || typeof document === 'undefined' || !document.body) return;
    this.hudWatch = new MutationObserver((records) => {
      if (records.some((r) => !this.el.contains(r.target))) this.panelsDirty = true;
    });
    this.hudWatch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  }

  /** Chips and HUD panels the mark keeps clear of, re-measured four times a second or on resize. */
  private labelPanels(): { chips: DOMRect[]; panels: DOMRect[]; fresh: boolean } {
    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    // Frames on request (and a returning tab) arrive far apart: measure again after any long gap.
    this.watchHud();
    const fresh = this.panelsDirty || now - this.panelsAt >= 250 || now - this.frameAt > 100 ||
      window.innerWidth !== this.panelsW || window.innerHeight !== this.panelsH;
    this.frameAt = now;
    if (fresh) {
      this.panelsDirty = false;
      this.panelsAt = now;
      this.panelsW = window.innerWidth;
      this.panelsH = window.innerHeight;
      // The quest acceptance banner is a few seconds' stamp: the mark waits while it shows.
      this.chipRects = worldLabelPanels('.kqq-banner');
      this.panelRects = [...this.chipRects, ...visibleHudRects(WAYMARK_PANELS)];
    }
    return { chips: this.chipRects, panels: this.panelRects, fresh };
  }

  /** HUD panels the mark keeps out of (re-measured twice a second). */
  private safeRects(width: number): DOMRect[] {
    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    if (now - this.rectsAt < 500 || typeof document === 'undefined') return this.rects;
    this.rectsAt = now;
    this.rects = [];
    for (const el of document.querySelectorAll<HTMLElement>('[data-testid="quest-tracker"], [data-testid="combat-vitals"], [data-testid="hud-topleft"]')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.left < width / 2) this.rects.push(r);
    }
    return this.rects;
  }

  set(spec: WaymarkSpec | null): void {
    this.spec = spec;
    if (!spec) return;
    if (spec.kind !== this.kind) {
      this.kind = spec.kind;
      this.icon.replaceChildren(svg(ICON[spec.kind]));
    }
    this.el.classList.toggle('kq-wm-side', !spec.main);
    if (this.labelEl.textContent !== spec.label) this.labelEl.textContent = spec.label;
  }

  get target(): WaymarkSpec | null {
    return this.spec;
  }

  /** Per frame (real seconds). `px/pz`: the player (distance is measured on the ground). */
  frame(dt: number, camera: PerspectiveCamera, px: number, pz: number, width: number, height: number, enemyBarVisible?: (id: string) => boolean): void {
    const s = this.spec;
    this.el.classList.toggle('kq-wm-bar-priority', !!s?.combatEnemy && enemyBarVisible?.(s.combatEnemy) === true);
    let want = 0;
    let obstructed = false;
    if (s && width > 0) {
      const d = Math.hypot(s.x - px, s.z - pz);
      // inside the zone it is gone; close by it fades in again as you leave
      want = Math.max(0, Math.min(1, (d - s.r * 0.7) / Math.max(3, s.r * 0.8)));
      // the mark floats over the place: higher when far, so it clears trees and slopes
      _v.set(s.x, s.y + 2.2 + (s.lift ?? 0) + Math.min(10, d * 0.06), s.z);
      camera.getWorldDirection(_f);
      const toX = _v.x - camera.position.x;
      const toY = _v.y - camera.position.y;
      const toZ = _v.z - camera.position.z;
      const behind = toX * _f.x + toY * _f.y + toZ * _f.z < 0;
      _v.project(camera);
      let sx = (_v.x * 0.5 + 0.5) * width;
      let sy = (-_v.y * 0.5 + 0.5) * height;
      if (behind) {
        // behind you: on the left or right edge at mid height, the arrow pointing round (playtest
        // round 9: clamped to the bottom centre it read as "ahead")
        const right = toX * -_f.z + toZ * _f.x > 0;
        sx = right ? width * 4 : -width * 3;
        sy = height * 0.5;
      }
      const mx = 46;
      const top = 78;
      const bottom = height - 150;
      const onScreen = !behind && sx >= mx && sx <= width - mx && sy >= top && sy <= bottom;
      let ang = 0;
      if (!onScreen) {
        // clamp onto an inset rectangle along the ray from the centre
        const cx = width / 2;
        const cy = height / 2;
        let dx = sx - cx;
        let dy = sy - cy;
        if (Math.abs(dx) < 1e-3 && Math.abs(dy) < 1e-3) dy = 1;
        const kx = dx !== 0 ? (dx > 0 ? width - mx - cx : mx - cx) / dx : Infinity;
        const ky = dy !== 0 ? (dy > 0 ? bottom - cy : top - cy) / dy : Infinity;
        const k = Math.min(kx, ky);
        sx = cx + dx * k;
        sy = cy + dy * k;
        ang = Math.atan2(dy, dx);
        dx = 0;
        dy = 0;
      }
      // never under the HUD panels (playtest round 9: under the quest tracker, „30 m“ over the
      // „Lebenskraft“ label): pushed out sideways past the panel
      for (const r of this.safeRects(width)) {
        if (sx > r.left - 26 && sx < r.right + 26 && sy > r.top - 22 && sy < r.bottom + 22) sx = r.right + 34;
      }
      this.el.classList.toggle('kq-wm-edge', !onScreen);
      if (!onScreen) this.arrow.style.transform = `rotate(${ang.toFixed(3)}rad)`;
      // the centre stays clear: near the crosshair the mark dims (and its label shows: you look at it)
      const cdx = sx - width / 2;
      const cdy = sy - height / 2;
      const nearCentre = Math.hypot(cdx, cdy);
      const looking = onScreen && Math.abs(cdx) < width * 0.12 && Math.abs(cdy) < height * 0.3;
      this.el.classList.toggle('kq-wm-look', looking);
      if (onScreen && nearCentre < 70) want *= 0.35 + 0.65 * (nearCentre / 70);
      this.el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
      const text = waymarkDistance(d);
      if (text !== this.lastText) {
        this.lastText = text;
        this.distEl.textContent = text;
      }
      if ((want > 0 || this.alpha > 0.01) && typeof this.el.getBoundingClientRect === 'function') {
        const { chips, panels, fresh } = this.labelPanels();
        // Measure the mark's own box only when its content or layout changes, or with the panels.
        const key = `${onScreen}|${looking}|${text}|${s.label}|${s.main}|${s.kind}|${this.el.className}`;
        if (fresh || key !== this.boxKey || !this.box) {
          this.boxKey = key;
          const parts = [this.icon, this.arrow, this.distEl, this.labelEl]
            .map((part) => part.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
          const zoom = Number(getComputedStyle(this.el.closest('.kq-hud') ?? this.el).zoom) || 1;
          this.box = parts.length ? {
            dx: Math.min(...parts.map((r) => r.left)) - sx * zoom,
            dy: Math.min(...parts.map((r) => r.top)) - sy * zoom,
            w: Math.max(...parts.map((r) => r.right)) - Math.min(...parts.map((r) => r.left)),
            h: Math.max(...parts.map((r) => r.bottom)) - Math.min(...parts.map((r) => r.top)),
            zoom,
          } : null;
        }
        const box = this.box;
        if (box) {
          const left = sx * box.zoom + box.dx;
          const top = sy * box.zoom + box.dy;
          const { w, h } = box;
          obstructed = chips.some((panel) => !clearsHudPanel(left, top, w, h, panel));
          // During a resize the canvas can still have its previous dimensions.
          const viewportWidth = Math.min(width, window.innerWidth);
          const viewportHeight = Math.min(height, window.innerHeight);
          if (!obstructed && (left < 0 || top < 0 || left + w > viewportWidth || top + h > viewportHeight ||
              panels.some((p) => !clearsHudPanel(left, top, w, h, p)))) {
            const place = placeWorldLabel(left, top, w, h, viewportWidth, viewportHeight, panels);
            // Stay near the target: a mark that would have to jump across the screen waits instead.
            const near = place && Math.hypot(place.x - left, place.y - top) <= WAYMARK_MAX_SHIFT;
            if (place && near) {
              this.el.style.transform = `translate(${(sx + (place.x - left) / box.zoom).toFixed(1)}px, ${(sy + (place.y - top) / box.zoom).toFixed(1)}px)`;
            }
            obstructed = !near;
          }
        }
      }
    }
    this.alpha += (want - this.alpha) * Math.min(1, dt * 6);
    this.el.style.opacity = this.alpha.toFixed(3);
    this.el.style.visibility = !s || obstructed || this.alpha < 0.01 ? 'hidden' : '';
  }
}
