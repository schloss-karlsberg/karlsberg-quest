/**
 * Quest glyphs over the ghosts' heads (quests → npc:marker). Shape-coded, never colour alone:
 *   offer       "!"            (gold)
 *   offer-main  "!" in a ring  (gold, brass ring) — a main-story task
 *   ready       "?"            (bright gold, a soft halo that breathes) — turn in here
 *   active      "?" grey       (dashed outline) — the task runs, come back later
 * DOM overlay projected from the head (crisp at any distance, readable in fog), sized by
 * distance, bobbing gently (still with reduced motion). Hidden behind the camera, beyond 70 m and
 * while that NPC's conversation is open.
 */
import { type Camera, Vector3 } from 'three';
import { EYE_SVG, h, svg } from '../../ui/dom';
import type { GiverMark } from '../../rpg/types';

const SVG_NS = 'http://www.w3.org/2000/svg';
const MAX_D = 70;
type NpcGlyph = GiverMark | 'caught';

function glyphSvg(mark: Exclude<GiverMark, null>): SVGSVGElement {
  const s = document.createElementNS(SVG_NS, 'svg');
  s.setAttribute('viewBox', '0 0 48 64');
  s.setAttribute('aria-hidden', 'true');
  const ch = mark === 'ready' || mark === 'active' ? '?' : '!';
  const ring = mark === 'offer-main' ? '<circle class="ring" cx="24" cy="30" r="21"/><circle class="ring2" cx="24" cy="30" r="16.5"/>' : '';
  const halo = mark === 'ready' ? '<circle class="halo" cx="24" cy="30" r="20"/>' : '';
  s.innerHTML = `${halo}${ring}<text class="ch" x="24" y="44" text-anchor="middle">${ch}</text>`;
  return s;
}

type Panel = Pick<DOMRectReadOnly, 'left' | 'right' | 'top' | 'bottom'>;

export function glyphClearsPanel(x: number, y: number, width: number, height: number, panel: Panel, gap = 4): boolean {
  return x >= panel.right + gap || x + width <= panel.left - gap ||
    y >= panel.bottom + gap || y + height <= panel.top - gap;
}

/** Find the nearest on-screen position where the whole glyph clears the touch HUD panels. */
export function touchGlyphPosition(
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
    if (panels.some((p) => !glyphClearsPanel(left, top, width, height, p, gap))) continue;
    const distance = (left - x) ** 2 + (top - y) ** 2;
    if (distance >= bestDistance) continue;
    bestDistance = distance;
    best = { x: left, y: top };
  }
  return best;
}

interface Glyph {
  el: HTMLElement;
  mark: NpcGlyph;
  t: number;
  shown: boolean;
}

export class GiverGlyphs {
  private readonly list = new Map<string, Glyph>();
  private readonly v = new Vector3();
  private time = 0;

  constructor(private readonly layer: HTMLElement) {
    layer.classList.remove('kq-hidden');
    layer.classList.add('kqn-glyphs');
    layer.style.pointerEvents = 'none';
  }

  set(npc: string, mark: NpcGlyph): void {
    let g = this.list.get(npc);
    if (!mark) {
      if (g) {
        g.el.remove();
        this.list.delete(npc);
      }
      return;
    }
    if (g && g.mark === mark) return;
    const el = h(`div.kqn-glyph.kqn-glyph-${mark}`, { dataset: { npc, mark, testid: `npc-glyph-${npc}` } }, [mark === 'caught' ? svg(EYE_SVG) : glyphSvg(mark)]);
    el.style.display = 'none';
    if (g) {
      g.el.replaceWith(el);
      g.el = el;
      g.mark = mark;
      g.shown = false;
      // a change of state pops (scale-in) once
      el.classList.add('kqn-pop');
    } else {
      this.layer.append(el);
      g = { el, mark, t: Math.random() * 6, shown: false };
      this.list.set(npc, g);
    }
  }

  shown(npc: string): boolean {
    return !!this.list.get(npc)?.shown;
  }

  frame(dt: number, cam: Camera, figs: { npc: string; x: number; y: number; z: number; visible: boolean }[], p: { x: number; y: number; z: number }, reducedMotion: boolean, touch: boolean): void {
    this.time += dt;
    const w = window.innerWidth;
    const hgt = window.innerHeight;
    const gauge = '[data-testid^="gauge-"]';
    const panels = this.list.size
      ? [...document.querySelectorAll<HTMLElement>(touch ? `${gauge}, .kqs-dlg.kqs-show, [data-testid="hud-vitals"]` : gauge)]
        .filter((el) => getComputedStyle(el).visibility === 'visible')
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.height > 0)
      : [];
    for (const [npc, g] of this.list) {
      const f = figs.find((x) => x.npc === npc);
      const d = f ? Math.hypot(f.x - p.x, f.z - p.z, f.y - p.y) : Infinity;
      let show = !!f && f.visible && d < MAX_D;
      if (show && f) {
        g.t += dt;
        const bob = reducedMotion ? 0 : Math.sin(g.t * 2.1) * 0.06;
        this.v.set(f.x, f.y + 2.3 + bob, f.z).project(cam);
        if (this.v.z > 1 || this.v.z < -1 || Math.abs(this.v.x) > 1.2 || Math.abs(this.v.y) > 1.2) show = false;
        else {
          const sx = (this.v.x * 0.5 + 0.5) * w;
          const sy = (-this.v.y * 0.5 + 0.5) * hgt;
          // ~56 px at 6 m, never smaller than 26 px, never larger than 72 px
          const size = Math.max(26, Math.min(72, (6 / Math.max(1, d)) * 50 + 20));
          const fade = d > MAX_D - 15 ? (MAX_D - d) / 15 : 1;
          const height = size * 1.33;
          const position = { x: sx - size / 2, y: sy - height };
          const placed = touch ? touchGlyphPosition(position.x, position.y, size, height, w, hgt, panels)
            : panels.every((panel) => glyphClearsPanel(position.x, position.y, size, height, panel)) ? position : null;
          if (placed) {
            g.el.style.transform = `translate(${placed.x}px, ${placed.y}px)`;
            g.el.style.width = `${size}px`;
            g.el.style.height = `${height}px`;
            g.el.style.opacity = String(Math.max(0, Math.min(1, fade)));
          } else show = false;
        }
      }
      if (show !== g.shown) {
        g.shown = show;
        g.el.style.display = show ? '' : 'none';
      }
    }
  }

  dispose(): void {
    for (const g of this.list.values()) g.el.remove();
    this.list.clear();
  }
}
