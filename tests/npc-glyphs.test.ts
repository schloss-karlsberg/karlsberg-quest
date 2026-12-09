import { expect, it, vi } from 'vitest';
import { GiverGlyphs, glyphClearsPanel, touchGlyphPosition } from '../src/systems/npc/glyphs';
import { clearsHudPanel, placeWorldLabel } from '../src/ui/worldLabelPanels';
import { touchEyePosition } from '../src/ui/touch-eye';

const panels = [
  { left: 8, right: 510, top: 6, bottom: 105 },
  { left: 18, right: 208, top: 120, bottom: 285 },
];

it('places the entire eye glyph beside the dialogue and vitals on a landscape phone', () => {
  expect(touchGlyphPosition(90, 50, 50, 66, 844, 390, panels)).toEqual({ x: 212, y: 109 });
});

it('keeps a free position and clamps off-screen touch glyphs', () => {
  expect(touchGlyphPosition(610, 75, 50, 66, 844, 390, panels)).toEqual({ x: 610, y: 75 });
  expect(touchGlyphPosition(840, 380, 50, 66, 844, 390, panels)).toEqual({ x: 790, y: 320 });
});

it('places the eye inside asymmetric safe insets while still clearing the panels', () => {
  const safeArea = { left: 240, top: 24, right: 810, bottom: 368 };
  expect(touchEyePosition(212, 50, 50, 66, safeArea, panels)).toEqual({ x: 244, y: 109 });
  expect(touchEyePosition(790, 320, 50, 66, safeArea, panels)).toEqual({ x: 756, y: 298 });
});

it('hides an overlapping desktop glyph and moves its touch counterpart clear of the choice gauge', () => {
  const gauge = { left: 220, top: 108, right: 440, bottom: 134 };
  expect(glyphClearsPanel(360, 65, 50, 66, gauge)).toBe(false);
  expect(touchGlyphPosition(360, 65, 50, 66, 667, 375, [gauge])).toEqual({ x: 360, y: 38 });
});

it('makes the whole waypoint yield when its distance or text crosses a patrol chip', () => {
  const patrol = { left: 620, top: 148, right: 892, bottom: 184 };
  expect(clearsHudPanel(742, 110, 30, 30, patrol)).toBe(true);
  expect(clearsHudPanel(735, 144, 44, 18, patrol)).toBe(false);
  expect(clearsHudPanel(735, 188, 44, 18, patrol)).toBe(true);
});

it('keeps a world label inside a resized viewport and clear of the sound cue', () => {
  const cue = { left: 533, top: 170, right: 598, bottom: 192 };
  const place = placeWorldLabel(619, 179, 42, 19, 640, 360, [cue]);
  expect(place).toEqual({ x: 594, y: 196 });
  expect(placeWorldLabel(619, 179, 42, 19, 640, 360, [
    { left: 0, top: 0, right: 640, bottom: 360 },
  ])).toBeNull();
});

it('keeps projected question marks clear of the main HUD tracker on short keyboard screens', () => {
  const panel = { left: 28, right: 198, top: 39, bottom: 73 };
  const rect = { checkVisibility: () => true, getBoundingClientRect: () => panel };
  vi.stubGlobal('document', { querySelectorAll: (selector: string) => selector.includes('.kqq-main .kqq-lead') ? [rect] : [] });
  try {
    const layer = { classList: { add() {}, remove() {} }, style: {} } as unknown as HTMLElement;
    const glyphs = new GiverGlyphs(layer) as unknown as { hudPanels(w: number, h: number, touch: boolean): DOMRect[] };
    const nearby = glyphs.hudPanels(640, 360, false);
    expect(nearby.every((box) => glyphClearsPanel(173, 21, 41, 55, box))).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});
