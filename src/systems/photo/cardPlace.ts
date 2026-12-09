/**
 * Where the photo result card goes when its CSS place is taken (round twenty-one, R21-7).
 *
 * The card sits bottom right (photo.css). At 842 × 596 the dialogue card that follows a shot
 * („Schön geworden. Danke!“) covered its left edge for about two seconds, and with touch controls
 * the thumb arc (Aktion, crouch, sprint, lantern) covered it. The card now keeps its CSS place
 * while that is free; otherwise it moves up its own column, the right edge, the left edge, then across the
 * screen from right to left, and shrinks a little (CARD_SCALES) before it gives up and stays
 * where CSS put it.
 * Pure: the photo system feeds it rectangles from the page (exported for the unit test).
 */

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface CardPlace {
  left: number;
  top: number;
  scale: number;
}

/** Card sizes tried in turn. */
export const CARD_SCALES = [1, 0.85, 0.72, 0.64] as const;
/** Gap to the screen edge and to anything else on screen, px. */
export const CARD_GAP = 8;
const STEP = 4;

const hits = (a: Box, b: Box, gap: number) =>
  a.left < b.right + gap && a.right > b.left - gap && a.top < b.bottom + gap && a.bottom > b.top - gap;

/**
 * `card` is the card's own CSS box (unscaled), `blockers` what it must not cover, `view` the
 * viewport (with its safe-area insets already taken off). Returns the card's top-left corner and
 * scale (transform origin: top left), or null when the CSS place is free.
 */
export function placePhotoCard(card: Box, blockers: readonly Box[], view: Box): CardPlace | null {
  const live = blockers.filter((b) => b.right > b.left && b.bottom > b.top);
  const free = (b: Box) =>
    b.left >= view.left && b.top >= view.top && b.right <= view.right && b.bottom <= view.bottom && !live.some((x) => hits(b, x, CARD_GAP));
  if (!live.some((x) => hits(card, x, 0))) return null;
  const w0 = card.right - card.left;
  const h0 = card.bottom - card.top;
  for (const scale of CARD_SCALES) {
    const w = w0 * scale;
    const h = h0 * scale;
    // the card's own column first (shrunk towards its right edge), then the screen's edges, then across
    const ownX = Math.min(card.left + w0 - w, view.right - CARD_GAP - w);
    const rightX = view.right - CARD_GAP - w;
    const leftX = view.left + CARD_GAP;
    const xs = [ownX, rightX, leftX];
    for (let x = rightX - 2 * STEP; x > leftX; x -= 2 * STEP) xs.push(x);
    for (const x of xs) {
      // from the card's own bottom edge upwards
      for (let y = Math.min(card.bottom, view.bottom - CARD_GAP) - h; y >= view.top + CARD_GAP; y -= STEP) {
        const b = { left: x, top: y, right: x + w, bottom: y + h };
        if (free(b)) return { left: Math.round(x), top: Math.round(y), scale };
      }
    }
  }
  return null;
}
