import { expect, type Page } from '@playwright/test';

const HUD = [
  '.kq-minimap', '.kq-t-btn', '.kq-t-chip', '.kq-t-stick', '.kq-t-stick-ghost', '.kq-compass-clip',
  '.kq-tl > .kq-era-label', '.kq-tl > .kq-status', '.kq-tl > .kqt-room', '.kqs-objective',
  '.kqq-tq-title', '.kqq-to:not(.kqq-folding)', '.kqq-hint', '.kqq-via', '.kqq-turnin',
  '.kq-dock-vitals > *', '.kqp-xp', '.kqp-talent-chip', '.kq-oil', '.kq-stance', '.kq-prompt.show',
  '.kq-subtitles .line', '.kqs-dlg.kqs-show .kqs-dlg-body', '.kq-toasts > .kq-notice:not(.kq-notice-out)',
  '.kq-dock-feed > * > *', '.kq-action-notice:not(.kq-notice-out)', '.kqs-bussole.kqs-show',
  '.kq-court-meter', '.kqs-wait', '.kqs-gauge', '.kqc-boss',
  '.kq-fx-gauge:not(.off) > :is(.kq-fx-gauge-tube, .kq-fx-gauge-label)',
  '.kqc-tell > :not(.gone)', '.kqp-card', '.kqk-card',
  '.kq-wm-dist', '.kq-wm-label', '.kqn-glyph', '.kq-hunt-arrow > :is(svg, span)',
  '.kq-photo-status', '.kq-photo-zoom button', '.kq-photo-card',
  '.kqq-banner', '.kqf-throw-hint', '.kq-fx-smoke-hint',
].join(', ');

/** Boxes whose text must stay inside their own border box (a pill, chip, card or caption line). */
const CONTAINED = [
  '.kq-t-btn.interact', '.kqp-talent-chip', '.kq-prompt.show', '.kq-toasts > .kq-notice', '.kq-action-notice', '.kq-court-meter',
  '.kqs-wait', '.kqp-card', '.kqk-card', '.kqq-banner', '.kq-subtitles .line', '.kq-photo-card',
].join(', ');

/** Each pair deliberately shares space. Keep this list scoped to the elements that need it. */
const STACKS = [
  // The compass strip intentionally scrolls and fades at its edges.
  ['.kq-compass-clip', '.kq-wm-dist, .kq-wm-label, .kqn-glyph'],
  // These are projected over the world. The top-centre chips still take priority.
  ['.kq-wm-dist, .kq-wm-label, .kqn-glyph', '.kq-wm-dist, .kq-wm-label, .kqn-glyph, .kq-photo-card, .kqs-dlg-body'],
  // The few seconds' acceptance stamp lies over the world. The giver's mark keeps its place in the
  // world under it; hiding the mark made it vanish for as long as the stamp held (review of #237).
  ['.kqn-glyph', '.kqq-banner'],
];

export async function expectHudLayout(page: Page, state: string): Promise<void> {
  const issues = await page.evaluate(({ selector, stacks, contained }) => {
    // Subpixel borders and font metrics can extend a little past their line boxes.
    const tolerance = 2;
    const report: string[] = [];
    // The full-screen menu owns the surface while open.
    if (document.querySelector('.kq-modal')?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return report;
    const viewport = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
    type Edges = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;
    const box = ({ left, top, right, bottom }: Edges) => JSON.stringify([left, top, right, bottom].map((n) => Math.round(n * 10) / 10));
    const exceedsX = (a: Edges, b: Edges) => a.left < b.left - tolerance || a.right > b.right + tolerance;
    const exceedsY = (a: Edges, b: Edges) => a.top < b.top - tolerance || a.bottom > b.bottom + tolerance;
    const name = (el: Element) => (el.getAttribute('data-testid') ?? el.getAttribute('class') ?? el.tagName) +
      (el.textContent?.trim() ? ` “${el.textContent.trim().slice(0, 85)}”` : '');
    const nodes = [...document.querySelectorAll<HTMLElement>(selector)]
      .filter((el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      .map((el) => ({ el, r: el.getBoundingClientRect() })).filter(({ r }) => r.width > 0 && r.height > 0);
    const ancestorClips = new Map<HTMLElement, { x: boolean; y: boolean; mask: boolean; box: DOMRect | null }>();
    const clipFor = (el: HTMLElement) => {
      const cached = ancestorClips.get(el);
      if (cached) return cached;
      const style = getComputedStyle(el);
      const x = style.overflowX !== 'visible';
      const y = style.overflowY !== 'visible';
      const clip = { x, y, mask: style.maskImage !== 'none', box: x || y ? el.getBoundingClientRect() : null };
      ancestorClips.set(el, clip);
      return clip;
    };
    for (const { el, r } of nodes) {
      const id = name(el);
      if (exceedsX(r, viewport) || exceedsY(r, viewport)) report.push(`${id} ${box(r)} outside viewport ${box(viewport)}`);
      if (el.matches('.kq-compass-clip')) continue;
      const text = el.textContent?.trim();
      const textBox = [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
      const bounds = [r];
      // Dialogue has its own user-scrollable reading panel. Its viewport must still fit.
      const scrollableDialogue = el.matches('.kqs-dlg-body');
      if (text && !scrollableDialogue) {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (!node.textContent?.trim() || !(node.parentElement instanceof HTMLElement) ||
              node.parentElement.closest('.kqk-stamp') ||
              !node.parentElement.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
          range.selectNodeContents(node);
          bounds.push(...range.getClientRects());
        }
      }
      if (el.matches(contained)) {
        const spill = bounds.slice(1).find((b) => b.width > 0 && (exceedsX(b, r) || exceedsY(b, r)));
        if (spill) report.push(`${id} ${box(r)} text spills out of its box (at ${box(spill)})`);
      }
      for (let p: HTMLElement | null = el; p; p = p.parentElement) {
        const { x, y, mask, box: clip } = clipFor(p);
        if (text && mask) report.push(`${id} ${box(r)} masked by ${name(p)}`);
        if (!clip) continue;
        const outside = bounds.find((b) => (x && exceedsX(b, clip)) || (y && exceedsY(b, clip)));
        if (outside ||
            (p === el && textBox && !scrollableDialogue && ((x && p.scrollWidth > p.clientWidth + tolerance) ||
             (y && p.scrollHeight > p.clientHeight + tolerance)))) {
          report.push(`${id} ${box(r)} clipped by ${name(p)} ${box(clip)} (overflow at ${box(outside ?? r)})`);
        }
      }
    }
    for (const [i, a] of nodes.entries()) for (let j = i + 1; j < nodes.length; j++) {
      const b = nodes[j]!;
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      // The angled SVG and word are parts of one directional cue.
      if (a.el.parentElement === b.el.parentElement && a.el.parentElement?.matches('.kq-hunt-arrow')) continue;
      if (Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) <= tolerance ||
          Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) <= tolerance) continue;
      if (stacks.some(([x, y]) => (a.el.matches(x!) && b.el.matches(y!)) || (b.el.matches(x!) && a.el.matches(y!)))) continue;
      report.push(`${name(a.el)} ${box(a.r)} overlaps ${name(b.el)} ${box(b.r)}`);
    }
    return report;
  }, { selector: HUD, stacks: STACKS, contained: CONTAINED });
  expect.soft(issues, state).toEqual([]);
}
