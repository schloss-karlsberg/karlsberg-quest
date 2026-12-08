/** Screen-space chips have priority over labels projected into the world. */
export function worldLabelPanels(extra = ''): DOMRect[] {
  return [...document.querySelectorAll(`.kqs-wait, .kqs-gauge, .kq-court-meter:not(.kq-court-off)${extra ? ', ' + extra : ''}`)]
    .filter((el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
    .map((el) => el.getBoundingClientRect());
}

type Panel = Pick<DOMRectReadOnly, 'left' | 'right' | 'top' | 'bottom'>;

export function clearsHudPanel(x: number, y: number, width: number, height: number, panel: Panel, gap = 4): boolean {
  return x >= panel.right + gap || x + width <= panel.left - gap ||
    y >= panel.bottom + gap || y + height <= panel.top - gap;
}
