import { touchGlyphPosition } from '../systems/npc/glyphs';

type Bounds = Pick<DOMRectReadOnly, 'left' | 'top' | 'right' | 'bottom'>;

/** Use the projected eye and HUD panels in safe-area coordinates, then return to screen coordinates. */
export function touchEyePosition(
  x: number, y: number, width: number, height: number, safe: Bounds, panels: readonly Bounds[],
): { x: number; y: number } | null {
  const relative = panels.map((panel) => ({
    left: panel.left - safe.left,
    right: panel.right - safe.left,
    top: panel.top - safe.top,
    bottom: panel.bottom - safe.top,
  }));
  const pos = touchGlyphPosition(x - safe.left, y - safe.top, width, height,
    safe.right - safe.left, safe.bottom - safe.top, relative);
  return pos && { x: pos.x + safe.left, y: pos.y + safe.top };
}

/** Apply the device insets after NPC glyph projection without changing the underlying projection. */
export function fitTouchEyes(root: HTMLElement): void {
  const eyes = root.querySelectorAll<HTMLElement>('.kqn-glyph-caught');
  if (!eyes.length) return;
  const style = getComputedStyle(document.documentElement);
  const left = parseFloat(style.getPropertyValue('--kq-safe-l')) || 0;
  const top = parseFloat(style.getPropertyValue('--kq-safe-t')) || 0;
  const right = window.innerWidth - (parseFloat(style.getPropertyValue('--kq-safe-r')) || 0);
  const bottom = window.innerHeight - (parseFloat(style.getPropertyValue('--kq-safe-b')) || 0);
  const safe = { left, top, right, bottom };
  const hasInsets = left > 0 || top > 0 || right < window.innerWidth || bottom < window.innerHeight;
  const panels = hasInsets
    ? [...root.querySelectorAll('.kqs-dlg.kqs-show, [data-testid="hud-vitals"]')]
      .filter((el) => getComputedStyle(el).visibility === 'visible')
      .map((el) => el.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.height > 0)
    : [];

  for (const eye of eyes) {
    if (eye.style.display === 'none') continue;
    if (!hasInsets) {
      eye.style.removeProperty('--kq-eye-offset');
      eye.style.removeProperty('--kq-eye-visibility');
      continue;
    }
    const { e: x, f: y } = new DOMMatrixReadOnly(eye.style.transform);
    const pos = touchEyePosition(x, y, parseFloat(eye.style.width), parseFloat(eye.style.height), safe, panels);
    eye.style.setProperty('--kq-eye-offset', pos ? `${pos.x - x}px ${pos.y - y}px` : 'none');
    eye.style.setProperty('--kq-eye-visibility', pos ? 'visible' : 'hidden');
  }
}
