/** Screen-space chips have priority over labels projected into the world. */
export function worldLabelPanels(extra?: string): DOMRect[] {
  return visibleHudRects(['.kqs-wait', '.kqs-gauge', '.kq-court-meter:not(.kq-court-off)', '.kqq-banner', extra].filter(Boolean).join(', '));
}

export function visibleHudRects(selector: string): DOMRect[] {
  return [...document.querySelectorAll(selector)]
    .filter((el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
    .map((el) => el.getBoundingClientRect());
}

type Panel = Pick<DOMRectReadOnly, 'left' | 'right' | 'top' | 'bottom'>;

export function clearsHudPanel(x: number, y: number, width: number, height: number, panel: Panel, gap = 4): boolean {
  return x >= panel.right + gap || x + width <= panel.left - gap ||
    y >= panel.bottom + gap || y + height <= panel.top - gap;
}

/** Find the nearest on-screen position where the whole label clears the HUD panels. */
export function placeWorldLabel(
  x: number, y: number, width: number, height: number, viewportWidth: number, viewportHeight: number,
  panels: readonly Panel[],
): { x: number; y: number } | null {
  const gap = 4;
  const maxX = viewportWidth - width - gap;
  const maxY = viewportHeight - height - gap;
  const xs = [Math.max(gap, Math.min(x, maxX))];
  const ys = [Math.max(gap, Math.min(y, maxY))];
  for (const panel of panels) {
    xs.push(panel.left - width - gap, panel.right + gap);
    ys.push(panel.top - height - gap, panel.bottom + gap);
  }
  let best: { x: number; y: number } | null = null;
  let bestDistance = Infinity;
  for (const left of xs) for (const top of ys) {
    if (left < gap || left > maxX || top < gap || top > maxY) continue;
    if (panels.some((p) => !clearsHudPanel(left, top, width, height, p, gap))) continue;
    const distance = (left - x) ** 2 + (top - y) ** 2;
    if (distance >= bestDistance) continue;
    bestDistance = distance;
    best = { x: left, y: top };
  }
  return best;
}
