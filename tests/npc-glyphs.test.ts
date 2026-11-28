import { expect, it } from 'vitest';
import { touchGlyphPosition } from '../src/systems/npc/glyphs';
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
